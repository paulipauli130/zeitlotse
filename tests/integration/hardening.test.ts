import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import * as absences from "@/app/api/v1/absences/route";
import * as calendar from "@/app/api/v1/calendar/route";
import * as clock from "@/app/api/v1/clock/route";
import * as notes from "@/app/api/v1/day-notes/route";
import { POST as confirmPasskey } from "@/app/api/v1/passkey-confirm/route";
import * as profile from "@/app/api/v1/profile/route";
import * as summary from "@/app/api/v1/summary/route";
import * as manual from "@/app/api/v1/time-entries/manual/route";
import * as vacation from "@/app/api/v1/vacation/route";
import * as schedules from "@/app/api/v1/work-schedules/route";
import * as workdays from "@/app/api/v1/workdays/route";
import { POST as close } from "@/app/api/v1/workdays/close/route";
import { zonedDateTimeToIso } from "@/domain/time/zoned-date-time";
import { auth } from "@/lib/auth";
import { ApiError, takeTurn } from "@/server/api";
import { authRequest, call, createUser, day, ORIGIN, PASSWORD, pool, signIn, type TestUser } from "./helpers";

let user: TestUser;
beforeEach(async () => { user = await createUser(); });

const at = (offset: number, time: string) => zonedDateTimeToIso(day(offset) + "T" + time, "Europe/Berlin");
const report = async (from: number, to: number) => (await call(summary.GET, user, "GET", undefined, `?from=${day(from)}&to=${day(to)}`)).body;
const addEntry = (startsAt: string, endsAt: string, entryType = "work") => call(manual.POST, user, "POST", { entryType, startsAt, endsAt, reason: "Nachtrag im Test", idempotencyKey: randomUUID() });
const addAbsence = (from: number, to: number) => call(calendar.POST, user, "POST", { kind: "vacation", startsOn: day(from), endsOn: day(to), idempotencyKey: randomUUID() });

describe("bookings", () => {
  it("are refused for another account than the one the page was opened with", async () => {
    const other = await createUser();
    const book = (accountId?: string) => call(clock.POST, user, "POST", { action: "clock_in", idempotencyKey: randomUUID(), accountId });
    expect((await book(other.id)).status).toBe(403);
    expect((await pool.query("SELECT 1 FROM time_entries WHERE user_id = $1", [user.id])).rowCount).toBe(0);
    expect((await book(user.id)).status).toBe(200);
    expect((await call(clock.GET, user, "GET")).body.account_id).toBe(user.id);
  });

  it("cannot end before a break that is already recorded", async () => {
    await pool.query("WITH w AS (INSERT INTO workdays (user_id, local_date, target_minutes) VALUES ($1, $2, 480) RETURNING id) INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, ends_at, source, idempotency_key) SELECT $1, w.id, kind, s, e, 'web', gen_random_uuid() FROM w, (VALUES ('work', $3::timestamptz, NULL), ('break', $4::timestamptz, $5::timestamptz)) AS v(kind, s, e)", [user.id, day(-1), at(-1, "08:00"), at(-1, "12:00"), at(-1, "12:30")]);
    const out = (time: string) => call(clock.POST, user, "POST", { action: "clock_out", idempotencyKey: randomUUID(), occurredAt: at(-1, time) });
    expect((await out("12:10")).status).toBe(400);
    expect((await out("12:30")).status).toBe(200);
  });
});

describe("load of one account", () => {
  it("runs two requests at a time, lets others wait and refuses a flood", async () => {
    let running = 0;
    let most = 0;
    const releases: Array<() => void> = [];
    const work = async () => { most = Math.max(most, ++running); await new Promise<void>((resolve) => releases.push(resolve)); running--; };
    const all = Array.from({ length: 32 }, () => takeTurn("load-test", work));
    await expect(takeTurn("load-test", work)).rejects.toBeInstanceOf(ApiError);
    await takeTurn("someone-else", async () => undefined);
    let done = false;
    void Promise.all(all).then(() => { done = true; });
    while (!done) { releases.splice(0).forEach((release) => release()); await new Promise((resolve) => setTimeout(resolve)); }
    expect(most).toBe(2);
    // A failure gives the place back as well.
    for (let i = 0; i < 4; i++) await expect(takeTurn("load-test", async () => { throw new Error("x"); })).rejects.toThrow("x");
  });
});

describe("accounts", () => {
  it("get a passkey only after the password was confirmed in the same session", async () => {
    const register = (cookie: string) => authRequest("/passkey/generate-register-options", undefined, { cookie, method: "GET" });
    expect((await register(user.cookie)).status).toBe(403);
    expect((await call(confirmPasskey, user, "POST", { currentPassword: "falsches-passwort-1" })).status).toBe(403);
    expect((await register(user.cookie)).status).toBe(403);
    expect((await call(confirmPasskey, user, "POST", { currentPassword: PASSWORD })).status).toBe(200);
    expect((await register(user.cookie)).status).toBe(200);
    expect((await register((await signIn(user.email)).cookie)).status).toBe(403);
  });

  it("cannot get a session while they are being locked", async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("UPDATE app_users SET locked_at = now() WHERE id = $1", [user.id]);
      const insert = pool.query("INSERT INTO session (id, user_id, token, expires_at) VALUES ($1, $2, $1, now() + interval '1 day')", [randomUUID(), user.id]);
      const refused = expect(insert).rejects.toThrow("account is locked");
      await new Promise((resolve) => setTimeout(resolve, 100));
      await client.query("COMMIT");
      await refused;
    } finally { client.release(); }
  });

  it("neither list session tokens nor take names with line breaks", async () => {
    expect((await auth.handler(new Request(ORIGIN + "/api/auth/list-sessions", { headers: { Cookie: user.cookie } }))).status).toBe(404);
    expect((await authRequest("/update-user", { name: "Anna\r\nBcc: x" }, { cookie: user.cookie })).status).toBe(400);
    expect((await authRequest("/update-user", { name: "Zoë Müller-Łukasz" }, { cookie: user.cookie })).status).toBe(200);
  });
});

describe("reports", () => {
  it("keep closed vacation days when the schedule changes later", async () => {
    await call(vacation.POST, user, "POST", { year: Number(day(-3).slice(0, 4)), days: 30, carriedDays: 0 });
    await addAbsence(-3, -3);
    expect((await call(close, user, "POST", { localDate: day(-3) })).status).toBe(200);
    const free = { name: "Frei", validFrom: day(-4), validUntil: null, mondayMinutes: 0, tuesdayMinutes: 0, wednesdayMinutes: 0, thursdayMinutes: 0, fridayMinutes: 0, saturdayMinutes: 0, sundayMinutes: 0 };
    expect((await call(schedules.POST, user, "POST", free)).status).toBe(201);
    expect((await call(vacation.GET, user, "GET", undefined, "?year=" + day(-3).slice(0, 4))).body.account.taken).toBe(1);
    const shown = (await call(calendar.GET, user, "GET", undefined, `?from=${day(-3)}&to=${day(-2)}`)).body.days;
    expect(shown.map((item: { targetMinutes: number }) => item.targetMinutes)).toEqual([480, 0]);
  });

  it("forget a deleted absence completely", async () => {
    await addAbsence(-20, -19);
    const [absence] = (await call(calendar.GET, user, "GET", undefined, `?from=${day(-20)}&to=${day(-19)}`)).body.entries;
    expect((await call(absences.DELETE, user, "DELETE", { id: absence.id })).status).toBe(200);
    expect((await report(-20, -10)).days).toEqual([]);
    // Nothing is recorded any more, so the time zone can be chosen again.
    expect((await call(profile.PATCH, user, "PATCH", { timezone: "Europe/Lisbon" })).status).toBe(200);
  });

  it("show days that hold only a note without counting them", async () => {
    await call(notes.POST, user, "POST", { localDate: day(-40), note: "Umzug" });
    expect(await report(-41, -39)).toMatchObject({ days: [{ local_date: day(-40), status: "note", note: "Umzug" }], totals: { targetMinutes: 0, actualMinutes: 0 } });
  });

  it("say when work from the previous day remains on a deleted day", async () => {
    await addEntry(at(-3, "22:00"), at(-2, "06:00"));
    await addEntry(at(-2, "20:00"), at(-2, "21:00"));
    expect((await call(workdays.DELETE, user, "DELETE", { localDate: day(-2) })).body.remainingWork).toBe(true);
    expect((await call(workdays.DELETE, user, "DELETE", { localDate: day(-3) })).body.remainingWork).toBe(false);
  });
});
