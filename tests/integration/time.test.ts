import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import * as absences from "@/app/api/v1/absences/route";
import * as adjustments from "@/app/api/v1/balance-adjustments/route";
import * as calendar from "@/app/api/v1/calendar/route";
import * as clock from "@/app/api/v1/clock/route";
import * as corrections from "@/app/api/v1/corrections/route";
import * as profile from "@/app/api/v1/profile/route";
import * as schoolDays from "@/app/api/v1/school-days/route";
import * as standbyDays from "@/app/api/v1/standby-days/route";
import * as templates from "@/app/api/v1/school-templates/route";
import * as generate from "@/app/api/v1/school-templates/generate/route";
import * as summary from "@/app/api/v1/summary/route";
import * as entries from "@/app/api/v1/time-entries/manual/route";
import * as schedules from "@/app/api/v1/work-schedules/route";
import * as workdays from "@/app/api/v1/workdays/route";
import { POST as close } from "@/app/api/v1/workdays/close/route";
import { zonedDateTimeToIso } from "@/domain/time/zoned-date-time";
import { call, createUser, day, pool, type TestUser } from "./helpers";

let user: TestUser;
beforeEach(async () => { user = await createUser(); });

const at = (offset: number, time: string) => zonedDateTimeToIso(day(offset) + "T" + time, "Europe/Berlin");
const entryBody = (from: string, to: string, entryType = "work") => ({ entryType, startsAt: from, endsAt: to, reason: "Nachtrag im Test", idempotencyKey: randomUUID() });
const addEntry = (from: string, to: string, entryType = "work") => call(entries.POST, user, "POST", entryBody(from, to, entryType));
const closeDay = (offset: number) => call(close, user, "POST", { localDate: day(offset) });
const report = async (from: number, to: number) => (await call(summary.GET, user, "GET", undefined, `?from=${day(from)}&to=${day(to)}`)).body;
const balance = async () => (await report(0, 0)).lifetimeBalanceMinutes as number;
const addAbsence = (from: number, to: number, extra = {}) => call(calendar.POST, user, "POST", { kind: "vacation", startsOn: day(from), endsOn: day(to), idempotencyKey: randomUUID(), ...extra });
const calendarEntries = async (from: number, to: number) => (await call(calendar.GET, user, "GET", undefined, `?from=${day(from)}&to=${day(to)}`)).body.entries as Array<{ id: string; startsOn: string; endsOn: string }>;
const listAbsences = async () => (await calendarEntries(-10, 10)).map((item) => [item.startsOn, item.endsOn]);
const schedule = (name: string, validFrom: string, validUntil: string | null, minutes: number) => ({
  name, validFrom, validUntil, mondayMinutes: minutes, tuesdayMinutes: minutes, wednesdayMinutes: minutes, thursdayMinutes: minutes,
  fridayMinutes: minutes, saturdayMinutes: minutes, sundayMinutes: minutes,
});

describe("closed days", () => {
  it("books the balance once and reopens by reversal when an entry is deleted", async () => {
    const entry = await addEntry(at(-2, "08:00"), at(-2, "18:00"));
    expect(entry.status).toBe(201);
    expect((await closeDay(-2)).body).toMatchObject({ actualMinutes: 600, targetMinutes: 480, balanceMinutes: 120 });
    expect((await closeDay(-2)).status).toBe(409);
    expect(await balance()).toBe(120);

    const removed = await call(entries.DELETE, user, "DELETE", { id: entry.body.id });
    expect(removed).toMatchObject({ status: 200, body: { reopenedDates: [day(-2)] } });
    expect(await balance()).toBe(0);
    await addEntry(at(-2, "08:00"), at(-2, "17:00"));
    expect((await closeDay(-2)).body.balanceMinutes).toBe(60);
    expect(await balance()).toBe(60);
    const ledger = await pool.query("SELECT entry_type, amount_minutes FROM ledger_entries WHERE user_id = $1 ORDER BY created_at", [user.id]);
    expect(ledger.rows.map((row) => row.amount_minutes)).toEqual([120, -120, 60]);
  });

  it("deletes a closed and corrected day and allows recording it again", async () => {
    await addEntry(at(-2, "08:00"), at(-2, "18:00"));
    await closeDay(-2);
    expect((await call(corrections.POST, user, "POST", { localDate: day(-2), correctedBalanceMinutes: 30, reason: "Pause vergessen" })).body.deltaMinutes).toBe(-90);
    expect(await balance()).toBe(30);
    expect((await call(workdays.DELETE, user, "DELETE", { localDate: day(-2) })).status).toBe(200);
    expect(await balance()).toBe(0);
    expect((await call(entries.GET, user, "GET")).body).toEqual([]);
    expect((await addEntry(at(-2, "09:00"), at(-2, "17:00"))).status).toBe(201);
    expect((await closeDay(-2)).status).toBe(200);
    expect(await balance()).toBe(0);
  });

  it("deletes absences and school days on closed days", async () => {
    await addAbsence(-3, -2);
    const [absence] = await calendarEntries(-3, -2);
    await closeDay(-3);
    expect((await call(absences.DELETE, user, "DELETE", { id: absence.id })).body.reopenedDates).toEqual([day(-3)]);
    await addAbsence(-3, -3, { kind: "school" });
    const [school] = await calendarEntries(-3, -3);
    await closeDay(-3);
    expect((await call(schoolDays.PATCH, user, "PATCH", { id: school.id, localDate: day(-3), status: "cancelled", creditMinutes: 0 })).status).toBe(409);
    expect((await call(schoolDays.DELETE, user, "DELETE", { id: school.id })).status).toBe(200);
    expect(await balance()).toBe(0);
  });

  it("reopens the following day when a night shift is deleted, including its breaks", async () => {
    const shift = await addEntry(at(-3, "22:00"), at(-2, "06:00"));
    await addEntry(at(-2, "01:00"), at(-2, "01:30"), "break");
    expect((await closeDay(-2)).body.actualMinutes).toBe(330);
    expect((await closeDay(-3)).body.actualMinutes).toBe(120);
    const removed = await call(entries.DELETE, user, "DELETE", { id: shift.body.id });
    expect(removed.body).toMatchObject({ removedEntries: 2 });
    expect(removed.body.reopenedDates.sort()).toEqual([day(-3), day(-2)]);
    expect(await balance()).toBe(0);
  });

  it("keeps accounts apart and allows deleting an account with journal entries", async () => {
    const entry = await addEntry(at(-2, "08:00"), at(-2, "18:00"));
    await closeDay(-2);
    const other = await createUser();
    expect((await call(entries.DELETE, other, "DELETE", { id: entry.body.id })).status).toBe(404);
    expect((await call(workdays.DELETE, other, "DELETE", { localDate: day(-2) })).status).toBe(404);
    expect(await balance()).toBe(120);
    await pool.query("DELETE FROM app_users WHERE id = $1", [user.id]);
    expect((await pool.query("SELECT 1 FROM ledger_entries WHERE user_id = $1", [user.id])).rowCount).toBe(0);
  });
});

describe("target and schedules", () => {
  it("refuses to close without a schedule and takes the target valid at closing", async () => {
    user = await createUser({ schedule: false });
    await addEntry(at(-2, "08:00"), at(-2, "16:00"));
    expect((await closeDay(-2)).status).toBe(409);
    expect((await report(-2, -2)).days[0]).toMatchObject({ targetMinutes: null, actualMinutes: 480 });
    await call(schedules.POST, user, "POST", schedule("Teilzeit", day(-30), null, 240));
    expect((await closeDay(-2)).body).toMatchObject({ targetMinutes: 240, balanceMinutes: 240 });
  });

  it("continues the previous model after a temporary one", async () => {
    expect((await call(schedules.POST, user, "POST", schedule("Ferien", day(-10), day(-5), 60))).status).toBe(201);
    const list = (await call(schedules.GET, user, "GET")).body;
    expect(list.map((item: Record<string, unknown>) => [item.name, item.valid_from, item.valid_until])).toEqual([
      ["Standard", day(-5), null], ["Ferien", day(-10), day(-5)], ["Standard", "2020-01-01", day(-10)],
    ]);
    expect((await closeDay(-10)).body.targetMinutes).toBe(60);
    expect((await closeDay(-5)).body.targetMinutes).toBe(480);
    expect((await call(schedules.DELETE, user, "DELETE", { id: list[1].id })).status).toBe(409);
  });

  it("closes the gap when an unused model is deleted", async () => {
    const created = await call(schedules.POST, user, "POST", schedule("Neu", day(-3), null, 60));
    expect((await call(schedules.DELETE, user, "DELETE", { id: created.body.id })).status).toBe(200);
    expect((await closeDay(-2)).body.targetMinutes).toBe(480);
  });
});

describe("absences and school days", () => {
  it("removes only the deleted day from a longer absence", async () => {
    await addAbsence(-6, -2);
    expect((await call(workdays.DELETE, user, "DELETE", { localDate: day(-4) })).status).toBe(200);
    expect(await listAbsences()).toEqual([[day(-6), day(-5)], [day(-3), day(-2)]]);
    await call(workdays.DELETE, user, "DELETE", { localDate: day(-6) });
    await call(workdays.DELETE, user, "DELETE", { localDate: day(-2) });
    expect(await listAbsences()).toEqual([[day(-5), day(-5)], [day(-3), day(-3)]]);
    await call(workdays.DELETE, user, "DELETE", { localDate: day(-3) });
    expect(await listAbsences()).toEqual([[day(-5), day(-5)]]);
    const audit = await pool.query("SELECT details FROM audit_events WHERE user_id = $1 AND action = 'workday.deleted' ORDER BY created_at LIMIT 1", [user.id]);
    expect(audit.rows[0].details.absences[0]).toMatchObject({ startsOn: day(-6), endsOn: day(-2) });
  });

  it("applies the same rules to editing as to creating", async () => {
    await addAbsence(-3, -2);
    const [absence] = await calendarEntries(-3, -2);
    const edit = (body: object) => call(absences.PATCH, user, "PATCH", { id: absence.id, ...body });
    expect((await edit({ endsOn: day(500) })).status).toBe(400);
    expect((await edit({ partialCreditMinutes: 100 })).status).toBe(400);
    expect((await edit({ startsOn: day(-3), endsOn: day(-3), partialCreditMinutes: 900 })).status).toBe(400);
    expect((await edit({ startsOn: day(-3), endsOn: day(4) })).body).toMatchObject({ starts_on: day(-3), ends_on: day(4) });
    expect((await pool.query("SELECT count(*)::int AS n FROM workdays WHERE user_id = $1", [user.id])).rows[0].n).toBe(8);
    await closeDay(-3);
    // Moving it away would leave a credit in the journal without an absence.
    expect((await edit({ startsOn: day(1), endsOn: day(4) })).status).toBe(409);
  });

  it("moves and cancels school days", async () => {
    const template = await call(templates.POST, user, "POST", { weekday: 1, validFrom: day(-30), validUntil: day(300), creditMinutes: 400 });
    expect((await call(templates.PATCH, user, "PATCH", { id: template.body.id, weekday: 2, validFrom: day(-30), creditMinutes: 400 })).body.valid_until).toBe(day(300));
    expect((await call(generate.POST, user, "POST", { startsOn: day(1), endsOn: day(28) })).body.created).toBe(4);
    const list = await calendarEntries(1, 7);
    expect(list).toHaveLength(1);
    const changed = await call(schoolDays.PATCH, user, "PATCH", { id: list[0].id, localDate: day(-2), status: "cancelled", creditMinutes: 480 });
    expect(changed).toMatchObject({ status: 200, body: { local_date: day(-2), credit_minutes: 0 } });
    expect((await call(entries.GET, user, "GET", undefined, "?from=gestern")).status).toBe(400);
  });
});

it("leaves no empty day behind when school or standby moves or is cancelled", async () => {
  const days = async () => (await pool.query("SELECT local_date FROM workdays WHERE user_id = $1 ORDER BY local_date", [user.id])).rows.map((row) => row.local_date);
  await addAbsence(3, 3, { kind: "school" });
  const [school] = await calendarEntries(3, 3);
  const move = (offset: number, status: string) => call(schoolDays.PATCH, user, "PATCH", { id: school.id, localDate: day(offset), status, creditMinutes: 480 });
  await move(5, "scheduled");
  expect(await days()).toEqual([day(5)]);
  await move(6, "cancelled");
  expect(await days()).toEqual([]);
  await addAbsence(3, 3, { kind: "standby", durationMinutes: 600, creditMinutes: 60 });
  const [duty] = await calendarEntries(3, 3);
  expect((await call(standbyDays.PATCH, user, "PATCH", { id: duty.id, localDate: day(5), durationMinutes: 600, creditMinutes: 60, description: null })).status).toBe(200);
  expect(await days()).toEqual([day(5)]);
});

describe("work time", () => {
  const minute = (offset: number) => new Date(Math.floor(Date.now() / 60_000) * 60_000 + offset * 60_000).toISOString();
  const stamp = (action: string, offset: number, idempotencyKey: string = randomUUID()) => call(clock.POST, user, "POST", { action, occurredAt: minute(offset), idempotencyKey });

  it("counts overlapping breaks once", async () => {
    await addEntry(at(-2, "08:00"), at(-2, "16:00"));
    await addEntry(at(-2, "12:00"), at(-2, "12:30"), "break");
    // Late offline clocking can produce an overlap that manual entries reject.
    await pool.query("INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, ends_at, idempotency_key) SELECT user_id, workday_id, 'break', $2, $3, gen_random_uuid() FROM time_entries WHERE user_id = $1 LIMIT 1", [user.id, at(-2, "12:15"), at(-2, "12:45")]);
    expect((await closeDay(-2)).body.actualMinutes).toBe(435);
  });

  it("books a clocked day and repeats idempotently", async () => {
    const key = randomUUID();
    const first = await stamp("clock_in", -90, key);
    expect(first.status).toBe(200);
    expect((await stamp("clock_in", -90, key)).body).toEqual(first.body);
    expect((await stamp("clock_out", -90, key)).status).toBe(409);
    expect((await stamp("clock_in", -80)).status).toBe(400);
    await stamp("break_start", -60);
    expect((await stamp("clock_out", -40)).status).toBe(400);
    await stamp("break_end", -45);
    expect((await call(clock.GET, user, "GET")).body.open_work).not.toBeNull();
    expect((await stamp("clock_out", -30)).status).toBe(200);
    const span = await report(-1, 0);
    expect(span.totals.actualMinutes).toBe(45);
  });

  it("serialises parallel clock actions without deadlocks", async () => {
    for (let round = 0; round < 5; round++) {
      const results = await Promise.all(Array.from({ length: 6 }, () => stamp("clock_in", -50 + round * 5)));
      expect(results.map((item) => item.status).sort()).toEqual([200, 400, 400, 400, 400, 400]);
      expect((await stamp("clock_out", -48 + round * 5)).status).toBe(200);
    }
  });

  it("removes the running break together with running work", async () => {
    await stamp("clock_in", -30);
    await stamp("break_start", -20);
    const running = (await call(entries.GET, user, "GET")).body.find((item: { entry_type: string }) => item.entry_type === "work");
    expect((await call(entries.DELETE, user, "DELETE", { id: running.id })).body.removedEntries).toBe(2);
    expect((await call(clock.GET, user, "GET")).body).toMatchObject({ open_work: null, open_break: null });
  });
});

describe("journal and reports", () => {
  it("shows past working days without any booking", async () => {
    await pool.query("UPDATE app_users SET created_at = now() - interval '4 days' WHERE id = $1", [user.id]);
    const data = await report(-10, 3);
    expect(data.days.map((item: Record<string, unknown>) => [item.local_date, item.status])).toEqual([-4, -3, -2, -1, 0].map((offset) => [day(offset), "missing"]));
    expect((await closeDay(-3)).body.balanceMinutes).toBe(-480);
    expect((await report(-3, -3)).days[0]).toMatchObject({ status: "closed", ledgerMinutes: -480 });
  });

  it("books an account adjustment once and lists it", async () => {
    const body = { amountMinutes: 120, reason: "Übertrag Vorjahr", idempotencyKey: randomUUID() };
    expect((await call(adjustments.POST, user, "POST", body)).status).toBe(201);
    expect((await call(adjustments.POST, user, "POST", body)).status).toBe(200);
    expect(await balance()).toBe(120);
    expect((await call(adjustments.GET, user, "GET")).body).toMatchObject([{ amount_minutes: 120, reason: "Übertrag Vorjahr" }]);
  });

  it("accepts only time zone names", async () => {
    expect((await call(profile.PATCH, user, "PATCH", { timezone: "+02:00" })).status).toBe(400);
    expect((await call(profile.PATCH, user, "PATCH", { timezone: "Europe/Vienna" })).status).toBe(200);
    await addAbsence(1, 1);
    expect((await call(profile.PATCH, user, "PATCH", { timezone: "Europe/Berlin" })).status).toBe(409);
  });

  it("logs unexpected errors and answers with a request id", async () => {
    await pool.query("ALTER TABLE absences ADD CONSTRAINT test_failure CHECK (description IS DISTINCT FROM 'kaputt')");
    try {
      const failed = await addAbsence(1, 1, { description: "kaputt" });
      expect(failed.status).toBe(500);
      expect(failed.body.requestId).toBeTruthy();
      expect(JSON.stringify(failed.body)).not.toContain("test_failure");
    } finally {
      await pool.query("ALTER TABLE absences DROP CONSTRAINT test_failure");
    }
  });
});
