import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import * as absences from "@/app/api/v1/absences/route";
import * as account from "@/app/api/v1/account/route";
import * as calendar from "@/app/api/v1/calendar/route";
import * as clock from "@/app/api/v1/clock/route";
import * as notes from "@/app/api/v1/day-notes/route";
import * as notifications from "@/app/api/v1/notifications/route";
import * as exportRoute from "@/app/api/v1/privacy/export/route";
import * as profile from "@/app/api/v1/profile/route";
import * as summary from "@/app/api/v1/summary/route";
import * as entries from "@/app/api/v1/time-entries/manual/route";
import * as vacation from "@/app/api/v1/vacation/route";
import * as workdays from "@/app/api/v1/workdays/route";
import { POST as close } from "@/app/api/v1/workdays/close/route";
import { zonedDateTimeToIso } from "@/domain/time/zoned-date-time";
import { planAccount, stillApplies } from "@/server/notifications";
import { loadDayDetails } from "@/server/report-details";
import { call, createUser, day, PASSWORD, pool, signIn, type TestUser } from "./helpers";

let user: TestUser;
beforeEach(async () => { user = await createUser(); });

const add = (kind: string, startsOn: string, endsOn = startsOn, extra = {}) => call(calendar.POST, user, "POST", { kind, startsOn, endsOn, idempotencyKey: randomUUID(), ...extra });
const at = (date: string, time: string) => zonedDateTimeToIso(date + "T" + time, "Europe/Berlin");
const work = (date: string, from: string, to: string, entryType = "work") => call(entries.POST, user, "POST", { entryType, startsAt: at(date, from), endsAt: at(date, to), reason: "Nachtrag im Test", idempotencyKey: randomUUID() });
const report = async (from: string, to: string) => (await call(summary.GET, user, "GET", undefined, `?from=${from}&to=${to}`)).body;
const snapshot = async () => (await call(clock.GET, user, "GET")).body;

describe("vacation", () => {
  const year = Number(day(0).slice(0, 4)) + 1;
  const show = async (shown = year, who = user) => (await call(vacation.GET, who, "GET", undefined, "?year=" + shown)).body.account;
  const save = (body: object) => call(vacation.POST, user, "POST", body);

  it("counts whole and half days and carries the rest over", async () => {
    expect(await show()).toBeNull();
    expect((await save({ year, days: 30, carriedDays: 2.5 })).status).toBe(200);
    await add("public_holiday", year + "-03-03");
    await add("vacation", year + "-03-01", year + "-03-05");
    expect((await add("vacation", year + "-03-08", undefined, { halfDay: true })).status).toBe(201);
    expect(await show()).toEqual({ year, days: 30, carried: 2.5, automatic: false, taken: 0, planned: 4.5, remaining: 28 });
    expect(await show(year + 1)).toMatchObject({ days: 30, carried: 28, automatic: true, remaining: 58 });
    expect(await show(year - 1)).toBeNull();
    expect(await show(year, await createUser())).toBeNull();
  });

  it("separates taken from planned days and skips days without hours", async () => {
    await pool.query("UPDATE work_schedules SET sunday_minutes = 0, saturday_minutes = 0 WHERE user_id = $1", [user.id]);
    const own = Number(day(0).slice(0, 4));
    await save({ year: own, days: 10, carriedDays: null });
    // Any seven days in a row hold five working days.
    await pool.query("INSERT INTO absences (user_id, absence_type, starts_on, ends_on, idempotency_key) VALUES ($1, 'vacation', $2, $3, gen_random_uuid())", [user.id, own + "-01-02", own + "-01-08"]);
    const { taken, planned, remaining } = await show(own);
    expect(taken + planned).toBe(5);
    expect(remaining).toBe(5);
  });

  it("rejects unusable values", async () => {
    for (const body of [{ year, days: 30.3, carriedDays: null }, { year, days: -1, carriedDays: null }, { year: year + 20, days: 30, carriedDays: null }]) expect((await save(body)).status).toBe(400);
    expect((await call(vacation.GET, user, "GET", undefined, "?year=1900")).status).toBe(400);
    expect((await call(vacation.GET, null, "GET", undefined, "?year=" + year)).status).toBe(401);
  });
});

describe("half days of vacation", () => {
  it("credit half the hours and need work for the rest", async () => {
    await add("vacation", day(-2), undefined, { halfDay: true });
    await work(day(-2), "08:00", "12:30");
    expect((await call(close, user, "POST", { localDate: day(-2) })).body).toMatchObject({ targetMinutes: 480, actualMinutes: 510, balanceMinutes: 30 });
    expect((await loadDayDetails(user.id, day(-2), day(-2))).get(day(-2))).toMatchObject({ kind: "vacation", halfDay: true });
  });

  it("exist only for a single day of vacation", async () => {
    expect((await add("vacation", day(1), day(2), { halfDay: true })).status).toBe(400);
    expect((await add("sickness", day(1), undefined, { halfDay: true })).status).toBe(400);
    await add("vacation", day(1), undefined, { halfDay: true });
    const { id, halfDay } = (await call(calendar.GET, user, "GET", undefined, `?from=${day(1)}&to=${day(1)}`)).body.entries[0];
    expect(halfDay).toBe(true);
    const change = (body: object) => call(absences.PATCH, user, "PATCH", { id, ...body });
    expect((await change({ endsOn: day(2) })).status).toBe(400);
    expect((await change({ absenceType: "day_off" })).status).toBe(400);
    expect((await change({ absenceType: "day_off", halfDay: false })).body).toMatchObject({ absence_type: "day_off", half_day: false });
  });
});

describe("working time hints", () => {
  it("cover breaks, daily hours and rest, and can be switched off", async () => {
    await work(day(-3), "10:00", "23:00");
    await work(day(-3), "15:00", "15:30", "break");
    await work(day(-2), "08:00", "12:00");
    const kinds = async (from = -5) => (await report(day(from), day(0))).hints.map((hint: { date: string; kind: string }) => [hint.date, hint.kind]);
    expect(await kinds()).toEqual([[day(-3), "break"], [day(-3), "daily"], [day(-2), "rest"]]);
    // The shift before the range still counts for the rest.
    expect(await kinds(-2)).toEqual([[day(-2), "rest"]]);
    await call(profile.PATCH, user, "PATCH", { labourHints: false });
    expect(await kinds()).toEqual([]);
  });

  it("use the stricter rules before the 18th birthday without logging it", async () => {
    await work(day(-2), "08:00", "13:00");
    expect((await report(day(-2), day(-2))).hints).toEqual([]);
    expect((await call(profile.PATCH, user, "PATCH", { minorUntil: day(200) })).status).toBe(200);
    expect((await report(day(-2), day(-2))).hints).toEqual([{ date: day(-2), kind: "break", minutes: 0, limit: 30 }]);
    // Other changes leave it alone.
    await call(profile.PATCH, user, "PATCH", { employer: "Test" });
    expect((await call(profile.GET, user, "GET")).body).toMatchObject({ minor_until: day(200), labour_hints: true });
    expect(JSON.stringify((await pool.query("SELECT details FROM audit_events WHERE user_id = $1", [user.id])).rows)).not.toContain(day(200));
  });
});

describe("notes", () => {
  const save = (localDate: string, note: string, who: TestUser | null = user) => call(notes.POST, who, "POST", { localDate, note });

  it("can be added to closed days, changed, exported and removed", async () => {
    await call(close, user, "POST", { localDate: day(-2) });
    expect((await save(day(-2), " Dienstreise ")).body.note).toBe("Dienstreise");
    await save(day(-2), "Homeoffice");
    await save(day(0), "Büro");
    expect((await report(day(-2), day(-2))).days[0]).toMatchObject({ note: "Homeoffice", status: "closed" });
    expect((await loadDayDetails(user.id, day(-2), day(-2))).get(day(-2))?.note).toBe("Homeoffice");
    expect((await snapshot()).note).toBe("Büro");
    expect((await call(exportRoute.GET, user, "GET")).body.dayNotes).toHaveLength(2);
    expect((await save(day(-2), "")).body.note).toBeNull();
    expect((await report(day(-2), day(-2))).days[0].note).toBeNull();
    expect(JSON.stringify((await pool.query("SELECT details FROM audit_events WHERE user_id = $1", [user.id])).rows)).not.toContain("Homeoffice");
  });

  it("are limited, private and go with a deleted day", async () => {
    expect((await save(day(0), "x".repeat(201))).status).toBe(400);
    expect((await save(day(0), "x", null)).status).toBe(401);
    await work(day(-1), "08:00", "09:00");
    await save(day(-1), "Büro");
    expect((await call(clock.GET, await createUser(), "GET")).body.note).toBeNull();
    await call(workdays.DELETE, user, "DELETE", { localDate: day(-1) });
    expect((await pool.query("SELECT 1 FROM day_notes WHERE user_id = $1", [user.id])).rowCount).toBe(0);
  });
});

describe("end of work", () => {
  /** Clocked in for some minutes today; the test skips the minutes around midnight, when that would touch two days. */
  const clockIn = async (minutes: number) => {
    const workday = (await pool.query("INSERT INTO workdays (user_id, local_date, target_minutes) VALUES ($1, $2, 480) RETURNING id", [user.id, day(0)])).rows[0].id;
    await pool.query("INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, idempotency_key) VALUES ($1, $2, 'work', date_trunc('minute', now()) - make_interval(mins => $3), gen_random_uuid())", [user.id, workday, minutes]);
  };
  const target = (minutes: number) => pool.query("UPDATE work_schedules SET monday_minutes = $2, tuesday_minutes = $2, wednesday_minutes = $2, thursday_minutes = $2, friday_minutes = $2, saturday_minutes = $2, sunday_minutes = $2 WHERE user_id = $1", [user.id, minutes]);
  const settings = { missingDay: false, openInterval: false, openIntervalMinutes: 600, balance: false, balanceAboveMinutes: null, balanceBelowMinutes: null, dayClosed: false, targetReached: true, email: true };
  const planned = async () => (await pool.query("SELECT event FROM notification_outbox WHERE user_id = $1", [user.id])).rows.map((row) => row.event);

  it("is forecast while working and reported once when reached", async () => {
    const midnight = new Date(at(day(0), "00:00")).getTime();
    const elapsed = Math.floor((Date.now() - midnight) / 60_000);
    if (elapsed < 5 || elapsed > 1370) return;
    await target(60);
    await clockIn(2);
    const running = await snapshot();
    expect(running).toMatchObject({ live_work_minutes: expect.any(Number), missing_minutes: 60 - running.live_work_minutes });
    expect(Math.abs(new Date(running.forecast.targetAt).getTime() - Date.now() - 58 * 60_000)).toBeLessThan(120_000);
    await call(notifications.PATCH, user, "PATCH", settings);
    await planAccount(user.id);
    expect(await planned()).toEqual([]);

    await target(2);
    expect(await snapshot()).toMatchObject({ forecast: null });
    await planAccount(user.id);
    await planAccount(user.id);
    expect(await planned()).toEqual(["target_reached"]);
    expect(await stillApplies(user.id, "target_reached", day(0))).toBe(true);
    await pool.query("UPDATE time_entries SET ends_at = date_trunc('minute', now()) WHERE user_id = $1", [user.id]);
    expect(await stillApplies(user.id, "target_reached", day(0))).toBe(false);
  });

  it("takes breaks off once and judges the limits only while hints are wanted", async () => {
    // A time zone where it is three in the morning keeps midnight away whenever the test runs.
    const shift = (3 - new Date().getUTCHours() + 36) % 24 - 12;
    await pool.query("UPDATE app_users SET timezone = $2 WHERE id = $1", [user.id, "Etc/GMT" + (shift > 0 ? "-" : "+") + Math.abs(shift)]);
    await target(90);
    await clockIn(60);
    await pool.query(`INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, ends_at, idempotency_key)
      SELECT user_id, workday_id, 'break', starts_at + interval '10 minutes', starts_at + interval '30 minutes', gen_random_uuid() FROM time_entries WHERE user_id = $1`, [user.id]);
    const running = await snapshot();
    expect(running.missing_minutes).toBe(90 - running.live_work_minutes);
    expect(Math.abs(new Date(running.forecast.targetAt).getTime() - Date.now() - 50 * 60_000)).toBeLessThan(120_000);
    expect(running.forecast).toMatchObject({ breakMinutes: 0, withBreakAt: running.forecast.targetAt, warning: null });

    await target(700);
    expect((await snapshot()).forecast).toMatchObject({ breakMinutes: 25, warning: "daily", limitMinutes: 600 });
    await call(profile.PATCH, user, "PATCH", { labourHints: false });
    expect((await snapshot()).forecast).toMatchObject({ breakMinutes: 0, warning: null });
  });

  it("is unknown without a work schedule", async () => {
    await pool.query("DELETE FROM work_schedules WHERE user_id = $1", [user.id]);
    await clockIn(1);
    expect(await snapshot()).toMatchObject({ missing_minutes: null, forecast: null });
  });

  it("is left out when nothing is owed", async () => {
    await add("vacation", day(0));
    expect((await snapshot()).missing_minutes).toBeNull();
  });
});

describe("deleting the own account", () => {
  const remove = (who: TestUser | null, currentPassword = PASSWORD) => call(account.DELETE, who, "DELETE", { currentPassword });

  it("needs the password and removes everything", async () => {
    await call(close, user, "POST", { localDate: day(-2) });
    await add("vacation", day(-5), day(-4));
    await call(close, user, "POST", { localDate: day(-4) });
    await call(workdays.DELETE, user, "DELETE", { localDate: day(-4) });
    await call(notes.POST, user, "POST", { localDate: day(0), note: "Büro" });
    const other = await createUser();
    expect((await remove(null)).status).toBe(401);
    expect((await remove(user, "falsch")).status).toBe(403);
    expect((await call(profile.GET, user, "GET")).status).toBe(200);
    expect((await remove(user)).body).toEqual({ success: true });
    const columns = (await pool.query("SELECT c.table_name FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name) WHERE c.table_schema = 'public' AND c.column_name = 'user_id' AND t.table_type = 'BASE TABLE'")).rows;
    expect(columns.length).toBeGreaterThan(10);
    for (const { table_name: table } of columns) expect([table, (await pool.query(`SELECT 1 FROM "${table}" WHERE user_id::text = $1`, [user.id])).rowCount]).toEqual([table, 0]);
    expect((await call(profile.GET, user, "GET")).status).toBe(401);
    expect((await signIn(user.email)).status).toBe(401);
    expect((await call(profile.GET, other, "GET")).status).toBe(200);
  });

  it("keeps the last administrator", async () => {
    await pool.query("UPDATE app_users SET role = 'user' WHERE role = 'admin'");
    const first = await createUser({ role: "admin" });
    expect((await remove(first)).status).toBe(409);
    const second = await createUser({ role: "admin" });
    // Both at the same time: one of them has to stay.
    expect((await Promise.all([call(account.DELETE, first, "DELETE", { currentPassword: PASSWORD }), remove(second)])).map((result) => result.status).sort()).not.toEqual([200, 200]);
    expect((await pool.query("SELECT 1 FROM app_users WHERE role = 'admin'")).rowCount).toBe(1);
  });
});
