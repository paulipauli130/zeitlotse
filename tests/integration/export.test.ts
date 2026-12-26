import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/v1/privacy/export/route";
import { call, createUser, pool, type TestUser } from "./helpers";

const SECRET = "darf-nicht-im-export-stehen";

/** Where the rows of each table appear. Null: no content of its own, only secrets or technical keys. */
const exported: Record<string, string | null> = {
  work_schedules: "workSchedules", workdays: "workdays", time_entries: "timeEntries", absences: "absences", school_day_templates: "schoolDayTemplates",
  school_days: "schoolDays", standby_days: "standbyDays", ledger_entries: "ledgerEntries", audit_events: "auditEvents", calendar_links: "calendarLinks",
  notification_settings: "notificationSettings", notification_outbox: "notifications", push_subscriptions: "pushDevices",
  vacation_entitlements: "vacationEntitlements", day_notes: "dayNotes", session: "sessions", passkey: "passkeys",
  account_invitations: null, account: null, two_factor: null, api_idempotency: null,
};

/** One row in every table; the mark tells the two accounts apart. */
async function fill({ id }: TestUser, mark: string) {
  const add = (sql: string, ...values: unknown[]) => pool.query(sql, [id, ...values]);
  await add("UPDATE app_users SET name = $2, employer = $2, password_hash = $3 WHERE id = $1", mark, SECRET);
  const workday = (await add("INSERT INTO workdays (user_id, local_date, target_minutes) VALUES ($1, '2026-03-02', 480) RETURNING id")).rows[0].id;
  await add("INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, ends_at, idempotency_key, note) VALUES ($1, $2, 'work', '2026-03-02T08:00Z', '2026-03-02T16:00Z', gen_random_uuid(), $3)", workday, mark);
  await add("INSERT INTO absences (user_id, absence_type, starts_on, ends_on, description, idempotency_key) VALUES ($1, 'vacation', '2026-03-03', '2026-03-03', $2, gen_random_uuid())", mark);
  await add("INSERT INTO school_day_templates (user_id, weekday, valid_from) VALUES ($1, 1, '2026-01-01')");
  await add("INSERT INTO school_days (user_id, local_date, status, idempotency_key) VALUES ($1, '2026-03-04', 'attended', gen_random_uuid())");
  await add("INSERT INTO standby_days (user_id, local_date, duration_minutes, description, idempotency_key) VALUES ($1, '2026-03-05', 60, $2, gen_random_uuid())", mark);
  await add("INSERT INTO ledger_entries (user_id, workday_id, entry_type, amount_minutes, source_key, reason) VALUES ($1, $2, 'manual_adjustment', 30, 'test', $3)", workday, mark);
  await add("INSERT INTO audit_events (user_id, action, entity_type, reason) VALUES ($1, 'test', 'test', $2)", mark);
  await add("INSERT INTO calendar_links (user_id, name, encrypted_url) VALUES ($1, $2, $3)", mark, SECRET);
  await add("INSERT INTO notification_settings (user_id, balance) VALUES ($1, true)");
  await add("INSERT INTO notification_outbox (user_id, event, local_date) VALUES ($1, 'day_closed', '2026-03-02')");
  await add("INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $3)", SECRET + mark, SECRET);
  await add("INSERT INTO vacation_entitlements (user_id, year, days) VALUES ($1, 2026, 30)");
  await add("INSERT INTO day_notes (user_id, local_date, note) VALUES ($1, '2026-03-02', $2)", mark);
  await add("INSERT INTO passkey (id, name, public_key, user_id, credential_id, device_type) VALUES ($2, $3, $4, $1, $2, 'singleDevice')", SECRET + mark, mark, SECRET);
  await add("INSERT INTO two_factor (id, user_id, secret, backup_codes) VALUES ($2, $1, $3, $3)", mark, SECRET);
  await add("INSERT INTO api_idempotency (user_id, idempotency_key, operation) VALUES ($1, gen_random_uuid(), 'test')");
}

it("contains every table of the own account, no secrets and nothing of another account", async () => {
  const [user, other] = [await createUser(), await createUser()];
  await fill(user, "eigenes-konto");
  await fill(other, "fremdes-konto");
  const { status, body } = await call(GET, user, "GET");
  expect(status).toBe(200);

  const tables = (await pool.query("SELECT c.table_name FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name) WHERE c.table_schema = 'public' AND c.column_name = 'user_id' AND t.table_type = 'BASE TABLE'")).rows.map((row) => row.table_name);
  // Fails for a new table until someone decides whether it belongs in the export.
  expect(tables.sort()).toEqual(Object.keys(exported).sort());
  for (const [table, key] of Object.entries(exported)) if (key) expect([table, [body[key]].flat().length]).toEqual([table, 1]);
  expect(body.profile).toMatchObject({ id: user.id, email: user.email, name: "eigenes-konto", employer: "eigenes-konto" });
  expect(body.timeEntries[0]).toMatchObject({ note: "eigenes-konto", starts_at: "2026-03-02T08:00:00.000Z" });
  expect(body.ledgerEntries[0]).toMatchObject({ entry_type: "manual_adjustment", amount_minutes: 30, reason: "eigenes-konto" });

  const text = JSON.stringify(body);
  for (const foreign of ["fremdes-konto", other.id, other.email]) expect(text).not.toContain(foreign);
  const stored = (await pool.query("SELECT s.token, a.password FROM session s JOIN account a USING (user_id) WHERE user_id = $1", [user.id])).rows[0];
  for (const secret of [SECRET, stored.token, stored.password]) expect(text).not.toContain(secret);
});

it("is a download, needs a session and hides the cause of a failure", async () => {
  const user = await createUser();
  expect((await call(GET, null, "GET")).status).toBe(401);
  // Leaves the session headers of this user in place for the direct call.
  await call(GET, user, "GET");
  const response = await GET(new Request("http://localhost:3180/api/v1/privacy/export"));
  expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="zeitlotse-datenexport.json"');
  expect(response.headers.get("Cache-Control")).toContain("no-store");

  const query = pool.query.bind(pool);
  const spy = vi.spyOn(pool, "query").mockImplementation(((...args: Parameters<typeof query>) => String(args[0]).includes("FROM day_notes") ? Promise.reject(new Error("interne Ursache")) : query(...args)) as typeof pool.query);
  const failed = await call(GET, user, "GET").finally(() => spy.mockRestore());
  expect(failed).toMatchObject({ status: 500, body: { error: "Der Datenexport konnte nicht erstellt werden.", requestId: expect.any(String) } });
  expect(JSON.stringify(failed.body)).not.toContain("interne Ursache");
});
