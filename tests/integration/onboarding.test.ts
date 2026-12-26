import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as importHolidays } from "@/app/api/v1/holidays/import/route";
import { POST as onboard } from "@/app/api/v1/onboarding/route";
import { POST as addEntry } from "@/app/api/v1/calendar/route";
import { GET as getProfile, PATCH as updateProfile } from "@/app/api/v1/profile/route";
import { defaultScheduleName } from "@/domain/schedule/week";
import { getAccountCalendarSettings, getOnboardingAccount, getTimeFormat, needsOnboarding } from "@/server/account";
import { call, createUser, pool, type TestUser } from "./helpers";

const schedule = { name: "Arbeitszeitmodell", validFrom: "2027-01-01", mondayMinutes: 480, tuesdayMinutes: 480, wednesdayMinutes: 480, thursdayMinutes: 480, fridayMinutes: 300, saturdayMinutes: 0, sundayMinutes: 0 };
const holiday = (date: string, name: string, state?: string) => ({ date, localName: name, name, nationalHoliday: !state, subdivisionCodes: state ? [state] : null, holidayTypes: ["Public"] });
const count = async (table: string, id: string) => Number((await pool.query(`SELECT count(*) FROM ${table} WHERE user_id = $1`, [id])).rows[0].count);

let user: TestUser;
beforeEach(async () => {
  user = await createUser({ schedule: false });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const year = url.slice(-4);
    return Response.json([holiday(year + "-01-01", "Neujahr"), holiday(year + "-01-06", "Heilige Drei Könige", "DE-BY"), holiday(year + "-05-01", "Tag der Arbeit"), holiday(year + "-11-01", "Allerheiligen", "DE-NW")]);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

const full = () => ({
  idempotencyKey: randomUUID(), startsOn: "2027-01-04", profile: { timezone: "Europe/Vienna", federalState: "BY", employer: " Bauhof ", timeFormat: "decimal" }, schedule: { ...schedule, validFrom: "2027-01-04" },
  holidays: true, school: { weekdays: [3], creditMinutes: 420, endsOn: "2027-01-27" }, balanceMinutes: -90,
});

describe("kinds of entries", () => {
  const offered = async (who = user) => (await getAccountCalendarSettings(who.id)).offered;
  const save = (kinds: unknown) => call(updateProfile, user, "PATCH", { entryKinds: kinds });

  it("are chosen in the assistant and changed later, for the own account only", async () => {
    const other = await createUser();
    expect((await getOnboardingAccount(user.id)).offered).toBeNull();
    expect((await call(onboard, user, "POST", { idempotencyKey: randomUUID(), startsOn: "2027-01-04", profile: { entryKinds: ["school", "vacation"] } })).status).toBe(200);
    expect(await offered()).toEqual(["vacation", "school"]);
    expect((await getOnboardingAccount(user.id)).offered).toEqual(["vacation", "school"]);
    expect((await save(["sickness"])).status).toBe(200);
    // Other settings leave the choice alone.
    await call(updateProfile, user, "PATCH", { employer: "Test" });
    expect((await call(getProfile, user, "GET")).body.entry_kinds).toEqual(["sickness"]);
    expect(await offered(other)).toHaveLength(9);
    // The choice is about what is offered, it does not forbid anything.
    expect((await call(addEntry, user, "POST", { kind: "vacation", startsOn: "2027-02-01", endsOn: "2027-02-01", idempotencyKey: randomUUID() })).status).toBe(201);
  });

  it("are all offered without a choice, and at least one is needed", async () => {
    await call(onboard, user, "POST", { idempotencyKey: randomUUID(), startsOn: "2027-01-04" });
    expect((await getOnboardingAccount(user.id)).offered).toHaveLength(9);
    for (const wrong of [[], ["party"], "vacation"]) expect((await save(wrong)).status).toBe(400);
    const all = await offered();
    expect((await save(["vacation"])).status).toBe(200);
    expect((await save(all)).status).toBe(200);
    expect((await pool.query("SELECT entry_kinds FROM app_users WHERE id = $1", [user.id])).rows[0].entry_kinds).toBeNull();
  });
});

describe("onboarding", () => {
  it("saves everything at once and only once", async () => {
    expect(await needsOnboarding(user.id)).toBe(true);
    const body = full();
    const first = await call(onboard, user, "POST", body);
    expect(first.status).toBe(200);
    // 6 January is a holiday in Bavaria, so school starts a week later.
    expect(first.body).toMatchObject({ schedule: true, holidaysFailed: false, schoolDays: 3, balanceMinutes: -90 });
    expect((await call(onboard, user, "POST", body)).body).toEqual(first.body);
    expect(await needsOnboarding(user.id)).toBe(false);

    const account = (await pool.query("SELECT timezone, federal_state, employer FROM app_users WHERE id = $1", [user.id])).rows[0];
    expect(account).toEqual({ timezone: "Europe/Vienna", federal_state: "BY", employer: "Bauhof" });
    expect(await getTimeFormat(user.id)).toBe("decimal");
    expect((await call(updateProfile, user, "PATCH", { timeFormat: "sekunden" })).status).toBe(400);
    expect((await call(updateProfile, user, "PATCH", { timeFormat: "clock" })).body).toMatchObject({ timeFormat: "clock", employer: "Bauhof" });
    const absences = (await pool.query("SELECT starts_on, description FROM absences WHERE user_id = $1 ORDER BY starts_on LIMIT 2", [user.id])).rows;
    expect(absences).toEqual([{ starts_on: "2027-01-06", description: "Heilige Drei Könige" }, { starts_on: "2027-05-01", description: "Tag der Arbeit" }]);
    expect((await pool.query("SELECT target_minutes FROM workdays WHERE user_id = $1 AND local_date = '2027-01-06'", [user.id])).rows[0].target_minutes).toBe(480);
    expect((await pool.query("SELECT weekday, credit_minutes, valid_until FROM school_day_templates WHERE user_id = $1", [user.id])).rows).toEqual([{ weekday: 3, credit_minutes: 420, valid_until: "2027-01-28" }]);
    expect((await pool.query("SELECT amount_minutes, reason FROM ledger_entries WHERE user_id = $1", [user.id])).rows).toEqual([{ amount_minutes: -90, reason: "Startsaldo bei der Einrichtung" }]);
    expect(await count("work_schedules", user.id)).toBe(1);
  });

  it("replaces the model every account starts with, but no other one", async () => {
    const insert = (id: string, friday: number) => pool.query("INSERT INTO work_schedules (user_id, name, valid_from, monday_minutes, tuesday_minutes, wednesday_minutes, thursday_minutes, friday_minutes) VALUES ($1, $2, '2027-01-01', 480, 480, 480, 480, $3)", [id, defaultScheduleName(2400), friday]);
    await insert(user.id, 480);
    expect((await getOnboardingAccount(user.id)).hasSchedule).toBe(false);
    // Starts on the same day as the placeholder.
    expect((await call(onboard, user, "POST", { idempotencyKey: randomUUID(), startsOn: "2027-01-01", schedule })).status).toBe(200);
    expect((await pool.query("SELECT name, friday_minutes FROM work_schedules WHERE user_id = $1", [user.id])).rows).toEqual([{ name: "Arbeitszeitmodell", friday_minutes: 300 }]);

    const other = await createUser({ schedule: false });
    await insert(other.id, 360);
    // Editing a model in the settings leaves this entry.
    await pool.query("INSERT INTO audit_events (user_id, actor_user_id, action, entity_type, entity_id) SELECT user_id, user_id, 'work_schedule.updated', 'work_schedule', id FROM work_schedules WHERE user_id = $1", [other.id]);
    expect((await getOnboardingAccount(other.id)).hasSchedule).toBe(true);
    expect((await call(onboard, other, "POST", { idempotencyKey: randomUUID(), startsOn: "2027-01-01", schedule })).status).toBe(409);
  });

  it("can be skipped without leaving anything behind", async () => {
    expect((await call(onboard, user, "POST", { idempotencyKey: randomUUID(), startsOn: "2027-01-04" })).status).toBe(200);
    expect(await needsOnboarding(user.id)).toBe(false);
    for (const table of ["work_schedules", "workdays", "ledger_entries"]) expect(await count(table, user.id)).toBe(0);
  });

  it("saves the rest when the holiday service is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
    expect((await call(onboard, user, "POST", full())).body).toMatchObject({ schedule: true, holidays: 0, holidaysFailed: true, schoolDays: 4 });
    expect((await call(importHolidays, user, "POST", { federalState: "BY", year: 2027 })).status).toBe(502);
  });

  it("rolls everything back on a conflict", async () => {
    await call(onboard, user, "POST", full());
    const again = await call(onboard, user, "POST", { idempotencyKey: randomUUID(), startsOn: "2027-02-01", profile: { employer: "Neu" }, balanceMinutes: 60 });
    expect(again.status).toBe(409);
    expect((await pool.query("SELECT employer FROM app_users WHERE id = $1", [user.id])).rows[0].employer).toBe("Bauhof");
    expect(await count("ledger_entries", user.id)).toBe(1);
  });

  it("rejects incomplete data and strangers", async () => {
    const base = { idempotencyKey: randomUUID(), startsOn: "2027-01-04" };
    expect((await call(onboard, user, "POST", { ...base, holidays: true })).status).toBe(400);
    expect((await call(onboard, user, "POST", { ...base, school: { weekdays: [1], creditMinutes: 480, endsOn: "2027-01-01" } })).status).toBe(400);
    expect((await call(onboard, null, "POST", base)).status).toBe(401);
    expect(await needsOnboarding(user.id)).toBe(true);
  });

  it("still imports holidays from the calendar", async () => {
    expect((await call(importHolidays, user, "POST", { federalState: "NW", year: 2027 })).body).toMatchObject({ created: 3, skipped: 0, dates: ["2027-01-01", "2027-05-01", "2027-11-01"] });
    expect((await call(importHolidays, user, "POST", { federalState: "NW", year: 2027 })).body).toMatchObject({ created: 0, skipped: 3 });
  });
});
