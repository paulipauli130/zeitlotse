import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as accessLog } from "@/app/api/v1/access-log/route";
import { POST as employees } from "@/app/api/v1/admin/employees/route";
import { PATCH as config } from "@/app/api/v1/admin/config/route";
import { POST as changeMode } from "@/app/api/v1/admin/mode/route";
import { GET as adminUsers, POST as changeUser } from "@/app/api/v1/admin/users/route";
import { POST as answer } from "@/app/api/v1/assignment/route";
import { POST as addEntry } from "@/app/api/v1/calendar/route";
import { POST as clock } from "@/app/api/v1/clock/route";
import { POST as saveNote } from "@/app/api/v1/day-notes/route";
import { DELETE as deleteAccount, GET as readAccount, POST as writeAccount } from "@/app/api/v1/employer/[id]/[...path]/route";
import { GET as listEmployees } from "@/app/api/v1/employer/employees/route";
import { GET as overview } from "@/app/api/v1/employer/overview/route";
import { GET as exportData } from "@/app/api/v1/privacy/export/route";
import { PATCH as profile } from "@/app/api/v1/profile/route";
import { GET as ownSummary } from "@/app/api/v1/summary/route";
import { POST as redeem } from "@/app/api/invitation/route";
import { accountCode } from "@/lib/account-code";
import { loadDayDetails } from "@/server/report-details";
import { emptyPrivacyDetails } from "@/lib/privacy-details";
import { authRequest, call, configureSmtp, createUser, day, mails, PASSWORD, pool, signIn, type TestUser } from "./helpers";

const setMode = (mode: string) => pool.query("INSERT INTO app_settings (key, value) VALUES ('operation_mode', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [mode]);
const PRIVACY = JSON.stringify({ ...emptyPrivacyDetails, name: "Beispiel GmbH", address: "Weg 1", email: "ds@example.test", legalBasis: "x", retention: "x", providers: "x" });

let admin: TestUser;
let person: TestUser;

async function createAdmin() {
  const user = await createUser({ role: "admin" });
  await pool.query("UPDATE app_users SET two_factor_enabled = true WHERE id = $1", [user.id]);
  return user;
}
const assign = (user: TestUser, from = day(-10)) => pool.query("UPDATE app_users SET employer_from = $2, employer_informed_at = now(), onboarded_at = now() WHERE id = $1", [user.id, from]);

/** One request of an administrator to an assigned account. */
function employer(path: string, method = "GET", body?: object, { as = admin, id = person.id }: { as?: TestUser | null; id?: string } = {}) {
  const [route, query = ""] = path.split("?");
  const handler = method === "GET" ? readAccount : method === "DELETE" ? deleteAccount : writeAccount;
  return call((request) => handler(request, { params: Promise.resolve({ id, path: route.split("/") }) }), as, method, body && { currentPassword: PASSWORD, ...body }, query && "?" + query);
}
const events = async (user: TestUser, action: string) => (await pool.query("SELECT * FROM audit_events WHERE user_id = $1 AND action = $2 ORDER BY created_at", [user.id, action])).rows;
const at = (date: string, time: string) => date + "T" + time + ":00Z";
const booking = (date: string) => ({ entryType: "work", startsAt: at(date, "08:00"), endsAt: at(date, "16:00"), reason: "Nachtrag vom Büro", idempotencyKey: randomUUID() });

beforeAll(async () => {
  await configureSmtp();
  await pool.query("INSERT INTO app_settings (key, value) VALUES ('privacy_details', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [PRIVACY]);
  await pool.query("INSERT INTO app_settings (key, value) VALUES ('smtp_password', '') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value");
  process.env.SMTP_PASSWORD = "geheim";
});
beforeEach(async () => {
  await setMode("employer");
  // Lists cover the whole installation, so every test starts without the staff of the one before.
  await pool.query("UPDATE app_users SET employer_from = NULL, employer_informed_at = NULL, employer_requested_at = NULL, role = 'user'");
  [admin, person] = [await createAdmin(), await createUser()];
  await assign(person);
});
afterAll(async () => {
  delete process.env.SMTP_PASSWORD;
  await pool.query("DELETE FROM app_settings WHERE key = 'operation_mode' OR key = 'privacy_details' OR key LIKE 'smtp_%'");
});

describe("who gets access", () => {
  const range = "summary?from=" + day(-5) + "&to=" + day(0);

  it("only administrators with a second factor, only in the mode, only assigned accounts", async () => {
    expect((await employer(range)).status).toBe(200);
    expect((await employer(range, "GET", undefined, { as: null })).status).toBe(401);
    const other = await createUser();
    await assign(other);
    expect((await employer(range, "GET", undefined, { as: other })).status).toBe(403);
    expect((await employer(range, "GET", undefined, { as: await createUser({ role: "admin" }) })).status).toBe(403);
    await setMode("single");
    expect((await employer(range)).status).toBe(403);
    expect((await call(listEmployees, admin, "GET")).status).toBe(403);
    expect((await call(overview, admin, "GET", undefined, "?from=" + day(-5) + "&to=" + day(0))).status).toBe(403);
  });

  it("does not count a passkey, because the password alone still signs in", async () => {
    const passkeyOnly = await createUser({ role: "admin" });
    await pool.query("INSERT INTO passkey (id, name, public_key, user_id, credential_id, device_type) VALUES ($1, 'Test', 'x', $2, $1, 'singleDevice')", [randomUUID(), passkeyOnly.id]);
    expect((await employer("profile", "GET", undefined, { as: passkeyOnly })).status).toBe(403);
  });

  it("answers the same for unknown, private and uninformed accounts and logs nothing", async () => {
    const [hidden, uninformed] = [await createUser(), await createUser()];
    await pool.query("UPDATE app_users SET employer_from = current_date - 5 WHERE id = $1", [uninformed.id]);
    const answers = await Promise.all([hidden.id, uninformed.id, randomUUID(), "x"].map((id) => employer(range, "GET", undefined, { id })));
    for (const result of answers) expect(result).toEqual({ status: 404, body: { error: "Mitarbeitende Person nicht gefunden." } });
    expect(await events(hidden, "employer.viewed")).toHaveLength(0);
  });

  it("lets nobody see or change anything of a colleague", async () => {
    const colleague = await createUser();
    await assign(colleague);
    for (const as of [colleague, person]) {
      expect((await employer(range, "GET", undefined, { as })).status).toBe(403);
      expect((await employer("time-entries/manual", "POST", booking(day(-2)), { as })).status).toBe(403);
      expect((await call(listEmployees, as, "GET")).status).toBe(403);
    }
  });
});

describe("what employees may still do", () => {
  const released = ["access-log", "assignment", "clock", "day-notes", "diagnostics", "notifications", "notifications/push", "notifications/push/test", "notifications/unsubscribe", "passkey-confirm", "sessions"];

  it("refuses every write route that is not released, also new ones", async () => {
    const root = "src/app/api/v1";
    const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith("route.ts")).map((file) => file.replace(/\/route\.ts$/, ""));
    const refused: string[] = [];
    for (const path of files.filter((file) => !/^(admin|employer)\//.test(file) && !released.includes(file))) {
      const route = await import(/* @vite-ignore */ resolve(root, path, "route.ts")) as Record<string, (request: Request) => Promise<Response>>;
      for (const method of ["POST", "PATCH", "PUT", "DELETE"].filter((name) => route[name])) {
        const { status, body } = await call(route[method], person, method, path === "profile" ? { personnelNumber: "1" } : {});
        expect([path, method, status, body.error]).toEqual([path, method, 403, expect.stringContaining("Arbeitgeber")]);
        refused.push(path);
      }
    }
    expect(refused.length).toBeGreaterThan(20);
  });

  it("keeps clocking, notes and the display to themselves", async () => {
    expect((await call(clock, person, "POST", { action: "clock_in", idempotencyKey: randomUUID() })).status).toBe(200);
    expect((await call(saveNote, person, "POST", { localDate: day(0), note: "Homeoffice" })).status).toBe(200);
    expect((await call(profile, person, "PATCH", { timeFormat: "decimal" })).status).toBe(200);
    expect((await call(profile, person, "PATCH", { timeFormat: "clock", personnelNumber: "1" })).status).toBe(403);
    expect((await authRequest("/update-user", { name: "Anderer Name" }, { cookie: person.cookie })).status).toBe(403);
  });

  it("leaves private accounts and administrators alone", async () => {
    const outsider = await createUser();
    const entry = () => ({ kind: "day_off", startsOn: day(3), endsOn: day(3), idempotencyKey: randomUUID() });
    expect((await call(addEntry, outsider, "POST", entry())).status).toBe(201);
    expect((await call(addEntry, admin, "POST", entry())).status).toBe(201);
    expect((await call(addEntry, person, "POST", entry())).status).toBe(403);
    await setMode("single");
    expect((await call(addEntry, person, "POST", entry())).status).toBe(201);
  });
});

describe("what the employer sees", () => {
  it("starts at the day of the assignment", async () => {
    await setMode("single");
    for (const date of [day(-12), day(-3)]) await pool.query("INSERT INTO workdays (user_id, local_date, target_minutes, actual_minutes, balance_minutes, status, closed_at) VALUES ($1, $2, 480, 540, 60, 'closed', now())", [person.id, date]);
    await pool.query("INSERT INTO ledger_entries (user_id, workday_id, entry_type, amount_minutes, source_key) SELECT user_id, id, 'daily_balance', 60, 'daily:' || local_date FROM workdays WHERE user_id = $1", [person.id]);
    await setMode("employer");
    const { body } = await employer("summary?from=" + day(-30) + "&to=" + day(0));
    expect(body.from).toBe(day(-10));
    expect(body.lifetimeBalanceMinutes).toBe(60);
    expect(body.days.map((row: { local_date: string }) => row.local_date).sort()[0] >= day(-10)).toBe(true);
    expect((await employer("summary?from=" + day(-30) + "&to=" + day(-11))).status).toBe(403);
    expect((await call(ownSummary, person, "GET", undefined, "?from=" + day(-30) + "&to=" + day(0))).body.lifetimeBalanceMinutes).toBe(120);
  });

  it("contains only listed fields, never notes or texts from before", async () => {
    await call(saveNote, person, "POST", { localDate: day(-2), note: "GEHEIM Tagesnotiz" });
    const workday = (await pool.query("INSERT INTO workdays (user_id, local_date, target_minutes) VALUES ($1, $2, 480) RETURNING id", [person.id, day(-2)])).rows[0].id;
    await pool.query("INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, ends_at, idempotency_key, note) VALUES ($1, $2, 'work', $3, $4, gen_random_uuid(), 'GEHEIM Buchung')", [person.id, workday, at(day(-2), "08:00"), at(day(-2), "12:00")]);
    await pool.query("INSERT INTO absences (user_id, absence_type, starts_on, ends_on, description, description_private, idempotency_key) VALUES ($1, 'vacation', $2, $2, 'GEHEIM Urlaub', true, gen_random_uuid())", [person.id, day(4)]);
    const range = "from=" + day(-10) + "&to=" + day(10);
    const paths = ["summary?" + range, "calendar?" + range, "time-entries/manual?" + range, "vacation?year=" + day(0).slice(0, 4), "summary/year?year=" + day(0).slice(0, 4), "balance-adjustments", "work-schedules", "school-templates", "profile"];
    const bodies = [];
    for (const path of paths) { const result = await employer(path); expect([path, result.status]).toEqual([path, 200]); bodies.push(result.body); }
    expect(JSON.stringify(bodies)).not.toContain("GEHEIM");
    // The PDF is compressed, so its data is checked: the same call without the employer shows the texts exist.
    await expect(employer("summary/pdf?" + range)).rejects.toThrow("%PDF"); // call() reads JSON
    expect(await events(person, "employer.viewed")).toContainEqual(expect.objectContaining({ entity_type: "pdf" }));
    const texts = async (view?: { from: string }) => JSON.stringify([...(await loadDayDetails(person.id, day(-10), day(10), view)).values()]);
    expect(await texts()).toContain("GEHEIM");
    expect(await texts({ from: day(-10) })).not.toContain("GEHEIM");
    const [summary, calendar, times] = bodies;
    expect(Object.keys(summary).sort()).toEqual(["days", "from", "hints", "lifetimeBalanceMinutes", "to", "today", "totals"]);
    expect(Object.keys(summary.days[0]).sort()).toEqual(["actualMinutes", "balanceMinutes", "ledgerMinutes", "local_date", "scheduledMinutes", "status", "targetMinutes"]);
    expect(Object.keys(calendar.entries[0]).sort()).toEqual(["creditMinutes", "description", "durationMinutes", "endsOn", "halfDay", "id", "kind", "startsOn", "status"]);
    expect(Object.keys(times[0]).sort()).toEqual(["ends_at", "entered_by", "entry_type", "id", "source", "starts_at", "updated_at"]);
    for (const path of ["privacy/export", "calendar/links", "notifications", "sessions", "day-notes", "access-log", "constructor"]) expect((await employer(path)).status).toBe(404);
  });

  it("logs every single view for the person, with the name of the administrator", async () => {
    await employer("summary?from=" + day(-5) + "&to=" + day(0));
    await employer("summary?from=" + day(-5) + "&to=" + day(0));
    const views = await events(person, "employer.viewed");
    expect(views).toHaveLength(2);
    expect(views[0]).toMatchObject({ actor_user_id: admin.id, entity_type: "summary", details: { actorName: "Test Person", from: day(-5), to: day(0) } });
    const { body } = await call(accessLog, person, "GET");
    expect(body).toMatchObject([{ action: "employer.viewed", area: "summary", actor: "Test Person", count: 2 }]);
    expect((await call(exportData, person, "GET")).body.auditEvents[0]).toMatchObject({ actor: "Test Person" });
  });

  it("answers nothing when the log cannot be written", async () => {
    await pool.query("ALTER TABLE audit_events ADD CONSTRAINT test_no_log CHECK (action <> 'employer.viewed') NOT VALID");
    try { expect((await employer("summary?from=" + day(-5) + "&to=" + day(0))).status).toBe(500); }
    finally { await pool.query("ALTER TABLE audit_events DROP CONSTRAINT test_no_log"); }
  });

  it("shows sickness in the overview only as absent, with one log entry per person", async () => {
    const colleague = await createUser();
    await assign(colleague, day(-1));
    await pool.query("INSERT INTO absences (user_id, absence_type, starts_on, ends_on, idempotency_key) VALUES ($1, 'sickness', $2, $2, gen_random_uuid())", [person.id, day(0)]);
    const { body, status } = await call(overview, admin, "GET", undefined, "?from=" + day(-5) + "&to=" + day(0));
    expect(status).toBe(200);
    expect(body.people).toHaveLength(2);
    expect(body.people.find((row: { id: string }) => row.id === person.id).today).toBe("absent");
    expect(body.people.find((row: { id: string }) => row.id === colleague.id).from).toBe(day(-1));
    expect(JSON.stringify(body)).not.toContain("sick");
    for (const who of [person, colleague]) expect(await events(who, "employer.viewed")).toHaveLength(1);
  });
});

describe("what the employer changes", () => {
  it("enters, closes, corrects and deletes with reason, recorded as done by the administrator", async () => {
    const date = day(-2);
    expect((await employer("time-entries/manual", "POST", { ...booking(date), currentPassword: "falsch-falsch" })).status).toBe(403);
    expect((await employer("time-entries/manual", "POST", booking(date))).status).toBe(201);
    const [created] = await events(person, "time_entry.manual_created");
    expect(created).toMatchObject({ actor_user_id: admin.id, reason: "Nachtrag vom Büro", details: { actorName: "Test Person" } });
    expect((await employer("time-entries/manual?from=" + date + "&to=" + date)).body[0].entered_by).toBe("Test Person");
    expect((await employer("workdays/close", "POST", { localDate: date })).status).toBe(200);
    expect((await employer("corrections", "POST", { localDate: date, correctedBalanceMinutes: 30, reason: "Pause vergessen" })).status).toBe(200);
    expect((await employer("balance-adjustments", "POST", { amountMinutes: 90, reason: "Übertrag aus dem Vorjahr", idempotencyKey: randomUUID() })).status).toBe(201);

    await call(saveNote, person, "POST", { localDate: date, note: "bleibt" });
    expect((await employer("workdays", "DELETE", { localDate: date })).body.error).toContain("Begründung");
    expect((await pool.query("SELECT status FROM workdays WHERE user_id = $1 AND local_date = $2", [person.id, date])).rows[0].status).toBe("closed");
    const removed = await employer("workdays", "DELETE", { localDate: date, changeReason: "Falscher Tag" });
    expect(removed).toMatchObject({ status: 200, body: { success: true, reopenedDates: [] } });
    expect((await events(person, "workday.deleted"))[0]).toMatchObject({ actor_user_id: admin.id, reason: "Falscher Tag" });
    expect((await events(person, "workday.reopened"))[0]).toMatchObject({ actor_user_id: admin.id, reason: "Falscher Tag" });
    expect((await pool.query("SELECT note FROM day_notes WHERE user_id = $1", [person.id])).rows).toEqual([{ note: "bleibt" }]);
  });

  it("does not touch days before the assignment, neither by date nor by record", async () => {
    const before = day(-11);
    for (const [path, body] of [
      ["time-entries/manual", booking(before)], ["workdays/close", { localDate: before }], ["workdays/close-range", { from: before, to: day(0) }],
      ["calendar", { kind: "vacation", startsOn: before, endsOn: day(0), idempotencyKey: randomUUID() }],
      ["calendar/import", { items: [{ kind: "vacation", startsOn: day(2), endsOn: day(2) }, { kind: "vacation", startsOn: before, endsOn: before }], idempotencyKey: randomUUID() }],
      ["work-schedules", { name: "Neu", validFrom: before, mondayMinutes: 1, tuesdayMinutes: 1, wednesdayMinutes: 1, thursdayMinutes: 1, fridayMinutes: 1, saturdayMinutes: 0, sundayMinutes: 0 }],
      ["vacation", { year: Number(before.slice(0, 4)) - 1, days: 30, carriedDays: null }],
    ] as const) expect([path, (await employer(path, "POST", body)).status]).toEqual([path, 403]);
    const old = (await pool.query("INSERT INTO absences (user_id, absence_type, starts_on, ends_on, idempotency_key) VALUES ($1, 'vacation', $2, $3, gen_random_uuid()) RETURNING id", [person.id, before, day(-9)])).rows[0].id;
    expect((await employer("absences", "DELETE", { id: old })).status).toBe(403);
    expect((await employer("calendar?from=" + day(-30) + "&to=" + day(0))).body.entries).toMatchObject([{ id: old, startsOn: day(-10), endsOn: day(-9) }]);
    const foreign = await createUser();
    const theirs = (await pool.query("INSERT INTO absences (user_id, absence_type, starts_on, ends_on, idempotency_key) VALUES ($1, 'vacation', $2, $2, gen_random_uuid()) RETURNING id", [foreign.id, day(2)])).rows[0].id;
    expect((await employer("absences", "DELETE", { id: theirs })).status).toBe(404);
    expect((await pool.query("SELECT 1 FROM absences WHERE id = ANY($1::uuid[])", [[old, theirs]])).rowCount).toBe(2);
  });

  it("keeps a private text the employer cannot see when the entry is edited", async () => {
    const id = (await pool.query("INSERT INTO absences (user_id, absence_type, starts_on, ends_on, description, description_private, idempotency_key) VALUES ($1, 'vacation', $2, $2, 'privat', true, gen_random_uuid()) RETURNING id", [person.id, day(5)])).rows[0].id;
    const edited = await employer("absences", "PATCH", { id, startsOn: day(6), endsOn: day(6), description: null });
    expect(edited.status).toBe(200);
    expect(JSON.stringify(edited.body)).not.toContain("privat");
    expect((await pool.query("SELECT description, description_private FROM absences WHERE id = $1", [id])).rows).toEqual([{ description: "privat", description_private: true }]);
  });

  it("closes a whole period and names the days it had to skip", async () => {
    await employer("time-entries/manual", "POST", booking(day(-3)));
    await pool.query("INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, idempotency_key) SELECT $1, id, 'work', $2, gen_random_uuid() FROM workdays WHERE user_id = $1 LIMIT 1", [person.id, at(day(-1), "08:00")]);
    const { status, body } = await employer("workdays/close-range", "POST", { from: day(-4), to: day(0) });
    expect(status).toBe(200);
    expect(body.dates).toEqual([day(-4), day(-3), day(-2)]);
    expect(body.skipped).toMatchObject([{ date: day(-1) }]);
    expect((await employer("workdays/close-range", "POST", { from: day(-4), to: day(-1) })).body.dates).toEqual([]);
  });

  it("leaves today open when closing a period, so that people can clock in again after a break", async () => {
    const workday = (await pool.query("INSERT INTO workdays (user_id, local_date, target_minutes) VALUES ($1, $2, 480) RETURNING id", [person.id, day(0)])).rows[0].id;
    await pool.query("INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, ends_at, idempotency_key) VALUES ($1, $2, 'work', now() - interval '20 minutes', now() - interval '10 minutes', gen_random_uuid())", [person.id, workday]);
    expect((await employer("workdays/close-range", "POST", { from: day(0), to: day(0) })).body).toMatchObject({ dates: [], skipped: [] });
    expect((await call(clock, person, "POST", { action: "clock_in", idempotencyKey: randomUUID() })).status).toBeLessThan(300);
  });

  it("changes personal details and tells the old address", async () => {
    mails.length = 0;
    const email = randomUUID() + "@example.test";
    expect((await employer("profile", "PATCH", { name: "Neuer Name", email, personnelNumber: "4711" })).status).toBe(200);
    expect((await employer("profile")).body).toMatchObject({ name: "Neuer Name", email, personnel_number: "4711" });
    await expect.poll(() => mails.map((mail) => mail.to)).toContain(person.email);
    expect((await pool.query("SELECT email_verified FROM app_users WHERE id = $1", [person.id])).rows[0].email_verified).toBe(false);
    expect((await employer("profile", "PATCH", { email: admin.email })).status).toBe(409);
  });
});

describe("accounts", () => {
  const act = (body: object, as = admin) => call(employees, as, "POST", { currentPassword: PASSWORD, ...body });
  const newcomer = () => ({ action: "create", name: "Neue Person", email: randomUUID() + "@example.test", personnelNumber: "7", weekMinutes: 1200 });
  const token = () => /invitation\?token=([\w-]+)/.exec(mails.at(-1)!.text)![1];

  it("are created by the administrator, who never learns the password", async () => {
    const value = newcomer();
    expect((await act(value, person)).status).toBe(403);
    const created = await act(value);
    expect(Object.keys(created.body).sort()).toEqual(["code", "mailSent", "success"]);
    expect(mails.at(-1)).toMatchObject({ to: value.email, text: expect.stringContaining("Beispiel GmbH") });
    expect((await act(value)).status).toBe(409);
    const list = (await call(listEmployees, admin, "GET")).body.employees as Array<{ id: string; name: string; state: string }>;
    const { id } = list.find((row) => row.name === "Neue Person")!;
    expect(list.find((row) => row.id === id)!.state).toBe("invited");

    const first = token();
    expect((await act({ action: "invite_again", userId: id })).body.mailSent).toBe(true);
    expect((await call(redeem, null, "POST", { token: first, password: PASSWORD })).status).toBe(410);
    const second = token();
    expect((await call(redeem, null, "POST", { token: second, password: "zu kurz" })).status).toBe(400);
    expect((await call(redeem, null, "POST", { token: second, password: PASSWORD })).status).toBe(200);
    expect((await call(redeem, null, "POST", { token: second, password: PASSWORD })).status).toBe(410);
    expect((await act({ action: "invite_again", userId: id })).status).toBe(404);

    const login = await signIn(value.email);
    expect(login.status).toBe(200);
    const fresh = { id, email: value.email, cookie: login.cookie };
    // Nothing is visible before the person has read the notice.
    expect((await employer("profile", "GET", undefined, { id })).status).toBe(404);
    expect((await call(answer, fresh, "POST", { action: "acknowledge" })).status).toBe(200);
    expect((await employer("profile", "GET", undefined, { id })).body).toMatchObject({ personnel_number: "7" });
    expect((await employer("work-schedules", "GET", undefined, { id })).body[0]).toMatchObject({ monday_minutes: 240, valid_from: day(0) });
  });

  it("refuses expired invitations", async () => {
    await act(newcomer());
    await pool.query("UPDATE account_invitations SET expires_at = now() - interval '1 minute'");
    expect((await call(redeem, null, "POST", { token: token(), password: PASSWORD })).status).toBe(410);
  });

  it("that already exist join only with consent, and only from that day on", async () => {
    const existing = await createUser();
    await pool.query("INSERT INTO absences (user_id, absence_type, starts_on, ends_on, description, idempotency_key) VALUES ($1, 'vacation', $2, $2, 'privat', gen_random_uuid())", [existing.id, day(5)]);
    expect((await call(answer, existing, "POST", { action: "accept" })).status).toBe(409);
    expect((await act({ action: "request", code: accountCode(existing.id) })).status).toBe(200);
    expect((await call(listEmployees, admin, "GET")).body.requested).toEqual([accountCode(existing.id)]);
    expect((await employer("profile", "GET", undefined, { id: existing.id })).status).toBe(404);
    expect((await call(answer, existing, "POST", { action: "decline" })).status).toBe(200);
    expect((await call(answer, existing, "POST", { action: "accept" })).status).toBe(409);
    await act({ action: "request", code: accountCode(existing.id) });
    expect((await call(answer, existing, "POST", { action: "accept" })).status).toBe(200);
    const calendar = await employer("calendar?from=" + day(-30) + "&to=" + day(10), "GET", undefined, { id: existing.id });
    expect(calendar.body.days[0].date).toBe(day(0));
    expect(calendar.body.entries).toMatchObject([{ kind: "vacation", description: null }]);
    expect((await call(addEntry, existing, "POST", { kind: "day_off", startsOn: day(3), endsOn: day(3), idempotencyKey: randomUUID() })).status).toBe(403);
  });

  it("split what reaches over the day of the consent, so that the employer can change the rest", async () => {
    const existing = await createUser();
    const until = day(20);
    await pool.query("INSERT INTO absences (user_id, absence_type, starts_on, ends_on, description, idempotency_key) VALUES ($1, 'vacation', $2, $3, 'privat', gen_random_uuid())", [existing.id, day(-5), day(5)]);
    await pool.query("INSERT INTO school_day_templates (user_id, weekday, valid_from, valid_until) VALUES ($1, 1, $2, $3), ($1, 2, $2, NULL)", [existing.id, day(-30), until]);
    await act({ action: "request", code: accountCode(existing.id) });
    expect((await call(answer, existing, "POST", { action: "accept" })).status).toBe(200);
    const absences = (await pool.query("SELECT id, starts_on, ends_on, description_private FROM absences WHERE user_id = $1 ORDER BY starts_on", [existing.id])).rows;
    expect(absences).toMatchObject([{ starts_on: day(-5), ends_on: day(-1), description_private: true }, { starts_on: day(0), ends_on: day(5), description_private: true }]);
    const templates = (await pool.query("SELECT id, valid_from, valid_until FROM school_day_templates WHERE user_id = $1 ORDER BY weekday, valid_from", [existing.id])).rows;
    expect(templates).toMatchObject([
      { valid_from: day(-30), valid_until: day(0) }, { valid_from: day(0), valid_until: until },
      { valid_from: day(-30), valid_until: day(0) }, { valid_from: day(0), valid_until: null },
    ]);
    for (const [path, old, rest] of [["absences", absences[0], absences[1]], ["school-templates", templates[0], templates[1]]]) {
      expect((await employer(path, "DELETE", { id: old.id }, { id: existing.id })).status).toBe(403);
      expect((await employer(path, "DELETE", { id: rest.id }, { id: existing.id })).status).toBe(200);
    }
  });

  it("show in the log when someone becomes administrator or the account is locked", async () => {
    const colleague = await createUser();
    await assign(colleague);
    const change = (action: string) => call(changeUser, admin, "POST", { userId: colleague.id, action, currentPassword: PASSWORD });
    expect((await change("make_admin")).body.error).toContain("zweiten Faktor");
    await pool.query("UPDATE app_users SET two_factor_enabled = true WHERE id = $1", [colleague.id]);
    expect((await change("make_admin")).status).toBe(200);
    expect((await events(person, "employer.admin_added"))[0]).toMatchObject({ actor_user_id: admin.id, details: { person: "Test Person" } });
    expect((await change("lock")).status).toBe(200);
    expect(await events(colleague, "account.lock")).toHaveLength(1);
    expect(await events(person, "account.lock")).toHaveLength(0);
    expect(JSON.stringify((await call(adminUsers, admin, "GET")).body)).not.toContain(person.email);
  });

  it("say that the password was reset", async () => {
    const { auth } = await import("@/lib/auth");
    await auth.options.emailAndPassword.onPasswordReset({ user: { id: person.id } as never });
    const seen = async () => (await pool.query("SELECT password_reset_at IS NULL AS seen FROM app_users WHERE id = $1", [person.id])).rows[0].seen;
    expect(await seen()).toBe(false);
    await call(answer, person, "POST", { action: "password_seen" });
    expect(await seen()).toBe(true);
  });
});

describe("the mode", () => {
  const change = (mode: string, confirmation: string, as = admin) => call(changeMode, as, "POST", { mode, confirmation, currentPassword: PASSWORD });

  it("changes only with the typed word and complete settings", async () => {
    await setMode("single");
    expect((await change("employer", "ja")).status).toBe(400);
    expect((await change("employer", "ARBEITGEBER", person)).status).toBe(403);
    await pool.query("UPDATE app_settings SET value = '{}' WHERE key = 'privacy_details'");
    expect((await change("employer", "ARBEITGEBER")).body.error).toContain("Datenschutzseite");
    await pool.query("UPDATE app_settings SET value = $1 WHERE key = 'privacy_details'", [PRIVACY]);
    delete process.env.SMTP_PASSWORD;
    expect((await change("employer", "ARBEITGEBER")).body.error).toContain("E-Mail-Versand");
    process.env.SMTP_PASSWORD = "geheim";
    const unsecured = await createUser({ role: "admin" });
    expect((await change("employer", "ARBEITGEBER")).body.error).toContain("zweiten Faktor");
    await pool.query("UPDATE app_users SET two_factor_enabled = true WHERE id = $1", [unsecured.id]);
    expect((await change("employer", "arbeitgeber")).status).toBe(200);
    expect((await change("employer", "ARBEITGEBER")).status).toBe(409);
  });

  it("keeps administrators from turning off their second factor", async () => {
    const disable = (user: TestUser) => authRequest("/two-factor/disable", { password: PASSWORD }, { cookie: user.cookie });
    expect((await disable(admin)).status).toBe(403);
    expect((await disable(person)).status).toBe(200);
    await setMode("single");
    expect((await disable(admin)).status).toBe(200);
  });

  it("closes the registration, whatever is stored", async () => {
    const register = () => authRequest("/sign-up/email", { name: "Neu Hier", email: randomUUID() + "@example.test", password: PASSWORD });
    await pool.query("INSERT INTO app_settings (key, value) VALUES ('registration_enabled', 'true') ON CONFLICT (key) DO UPDATE SET value = 'true'");
    expect((await register()).status).toBe(403);
    const settings = { smtpHost: "mail.example.test", smtpPort: 587, smtpSecure: false, smtpUser: "mailer", smtpPassword: "geheim", smtpFrom: "Zeitlotse <a@example.test>", allowRegistration: true, defaultTimezone: "Europe/Berlin", currentPassword: PASSWORD };
    expect((await call(config, admin, "PATCH", settings)).status).toBe(409);
    expect((await call(config, admin, "PATCH", { ...settings, smtpHost: "neu.example.test", allowRegistration: false, operationMode: "single" })).status).toBe(200);
    expect(await events(person, "employer.mail_server_changed")).toHaveLength(1);
    expect((await change("single", "EINZELNUTZUNG")).status).toBe(200);
    expect((await register()).status).toBe(403);
  });

  it("ends every access when switched back, and keeps times and log", async () => {
    await employer("time-entries/manual", "POST", booking(day(-2)));
    expect((await change("single", "EINZELNUTZUNG")).status).toBe(200);
    expect((await pool.query("SELECT employer_from, employer_informed_at FROM app_users WHERE id = $1", [person.id])).rows).toEqual([{ employer_from: null, employer_informed_at: null }]);
    expect((await pool.query("SELECT 1 FROM time_entries WHERE user_id = $1", [person.id])).rowCount).toBe(1);
    expect(await events(person, "employer.mode_changed")).toHaveLength(1);
    await change("employer", "ARBEITGEBER");
    expect((await employer("profile")).status).toBe(404);
  });
});

it("marks bookings with a time from the device", async () => {
  const minute = new Date(Math.floor(Date.now() / 60_000) * 60_000 - 3_600_000).toISOString();
  await call(clock, person, "POST", { action: "clock_in", idempotencyKey: randomUUID(), occurredAt: minute });
  await call(clock, person, "POST", { action: "clock_out", idempotencyKey: randomUUID() });
  await call(clock, person, "POST", { action: "clock_in", idempotencyKey: randomUUID() });
  const sources = (await pool.query("SELECT source FROM time_entries WHERE user_id = $1 ORDER BY starts_at", [person.id])).rows.map((row) => row.source);
  expect(sources).toEqual(["offline_sync", "web"]);
});
