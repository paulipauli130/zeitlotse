import { emptyPrivacyDetails, missingPrivacyDetails } from "@/lib/privacy-details";
import { getAdminSettings } from "@/server/admin-settings";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as adminSetup from "@/app/api/v1/admin/setup/route";
import * as testMail from "@/app/api/v1/admin/test-mail/route";
import * as config from "@/app/api/v1/admin/config/route";
import * as diagnostics from "@/app/api/v1/diagnostics/route";
import * as exportRoute from "@/app/api/v1/privacy/export/route";
import * as sessions from "@/app/api/v1/sessions/route";
import { POST as setup } from "@/app/api/setup/route";
import { authRequest, call, configureSmtp, createUser, mails, ORIGIN, PASSWORD, pool, signIn } from "./helpers";

const settings = {
  smtpHost: "mail.example.test", smtpPort: 587, smtpSecure: false, smtpUser: "mailer", smtpFrom: "Zeitlotse <a@example.test>",
  allowRegistration: false, defaultTimezone: "Europe/Berlin", currentPassword: PASSWORD,
};
const cleanup = () => pool.query("DELETE FROM app_settings WHERE key LIKE 'smtp_%'");
beforeEach(cleanup);
afterEach(cleanup);

describe("first setup", () => {
  it("creates the administrator once, without a second password copy", async () => {
    // Other test files create accounts in the same database.
    await pool.query("DELETE FROM app_users");
    const key = "k".repeat(64);
    await pool.query("INSERT INTO installation_bootstrap (id, token_hash) VALUES (1, encode(sha256($1::bytea), 'hex')) ON CONFLICT (id) DO UPDATE SET token_hash = EXCLUDED.token_hash, consumed_at = NULL", [Buffer.from(key)]);
    await pool.query("UPDATE app_settings SET value = 'Europe/Vienna' WHERE key = 'app_timezone'");
    const body = { name: "Erste Person", email: "erste@example.test", password: PASSWORD, setupKey: key };
    expect((await call(setup, null, "POST", { ...body, setupKey: "f".repeat(64) })).status).toBe(403);
    expect((await call(setup, null, "POST", body)).status).toBe(201);
    const row = await pool.query("SELECT password_hash, timezone, role FROM app_users");
    expect(row.rows).toEqual([{ password_hash: null, timezone: "Europe/Vienna", role: "admin" }]);
    expect((await signIn(body.email)).status).toBe(200);
    // Answers before parsing the body.
    expect((await setup(new Request(ORIGIN, { method: "POST", headers: { Origin: ORIGIN }, body: "{" }))).status).toBe(409);
    await pool.query("UPDATE app_settings SET value = 'Europe/Berlin' WHERE key = 'app_timezone'");
  });
});

describe("admin configuration", () => {
  it("is restricted to administrators and requires the current password", async () => {
    const user = await createUser();
    const admin = await createUser({ role: "admin" });
    expect((await call(config.PATCH, user, "PATCH", settings)).status).toBe(403);
    expect((await call(config.PATCH, admin, "PATCH", { ...settings, currentPassword: "falsch-falsch-1" })).status).toBe(403);
    expect((await call(config.PATCH, admin, "PATCH", { ...settings, smtpPassword: "geheim" })).status).toBe(200);
    const audit = await pool.query("SELECT details FROM audit_events WHERE user_id = $1 AND action = 'admin_settings.updated'", [admin.id]);
    expect(audit.rows[0].details.fields).toContain("smtpHost");
    expect(JSON.stringify(audit.rows)).not.toContain("geheim");
  });

  it("stores the operator's details for the privacy page and keeps them when other values are saved", async () => {
    const admin = await createUser({ role: "admin" });
    const privacy = { ...emptyPrivacyDetails, name: "Beispiel GmbH", address: "Musterweg 1\n12345 Musterstadt", email: "datenschutz@example.test" };
    const patch = (value: object) => call(config.PATCH, admin, "PATCH", { ...settings, smtpPassword: "geheim", ...value });
    expect((await patch({ privacy: { ...privacy, email: "keine Adresse" } })).status).toBe(400);
    expect((await patch({ privacy: { ...privacy, name: "x".repeat(201) } })).status).toBe(400);
    expect((await patch({ privacy })).status).toBe(200);
    expect((await patch({})).status).toBe(200);
    expect((await getAdminSettings()).privacy).toEqual(privacy);
    expect(missingPrivacyDetails(privacy)).toEqual(["Rechtsgrundlage der Verarbeitung", "Speicherdauer und Löschung", "Eingesetzte Dienstleister"]);
    const audit = await pool.query("SELECT details FROM audit_events WHERE user_id = $1 AND action = 'admin_settings.updated'", [admin.id]);
    expect(audit.rows.filter((row) => row.details.fields.includes("privacy"))).toHaveLength(1);
    expect(JSON.stringify(audit.rows)).not.toContain("Musterweg");
    await pool.query("DELETE FROM app_settings WHERE key = 'privacy_details'");
  });

  it("does not send the stored SMTP password to a new server", async () => {
    const admin = await createUser({ role: "admin" });
    await call(config.PATCH, admin, "PATCH", { ...settings, smtpPassword: "geheim" });
    expect((await call(config.PATCH, admin, "PATCH", { ...settings, smtpHost: "evil.example.test" })).status).toBe(400);
    expect((await call(config.PATCH, admin, "PATCH", { ...settings, smtpFrom: "Neu <neu@example.test>" })).status).toBe(200);
  });

  it("ignores attempts to change the login address and blocks password guessing", async () => {
    const admin = await createUser({ role: "admin" });
    await call(config.PATCH, admin, "PATCH", { ...settings, betterAuthUrl: "https://evil.example.test" });
    expect((await call(config.GET, admin, "GET")).body.betterAuthUrl).toBe(ORIGIN);
    for (let attempt = 0; attempt < 5; attempt++) await call(config.PATCH, admin, "PATCH", { ...settings, currentPassword: "falsch" });
    expect((await call(config.PATCH, admin, "PATCH", settings)).status).toBe(429);
  });
});

describe("installation assistant", () => {
  const defaults = { defaultEmployer: "Bauhof", defaultFederalState: "BY", defaultWeekMinutes: 2310, defaultTimeFormat: "decimal", completeSetup: true };
  const account = async (email: string) => (await pool.query("SELECT u.id, employer, federal_state, time_format, monday_minutes, saturday_minutes, s.name AS model FROM app_users u JOIN work_schedules s ON s.user_id = u.id WHERE email = $1", [email])).rows;
  const reset = () => pool.query("DELETE FROM app_settings WHERE key LIKE 'default_%' OR key = 'setup_completed'").then(() => pool.query("UPDATE app_settings SET value = 'false' WHERE key = 'registration_enabled'"));
  beforeEach(reset);
  afterEach(reset);

  it("applies the defaults to the unused administrator account and to new accounts", async () => {
    const admin = await createUser({ role: "admin", schedule: false });
    await pool.query("INSERT INTO work_schedules (user_id, name, valid_from, monday_minutes) VALUES ($1, 'Standard – 40 Stunden', '2027-01-01', 480)", [admin.id]);
    const saved = await call(config.PATCH, admin, "PATCH", { ...settings, smtpPassword: "geheim", allowRegistration: true, ...defaults });
    expect(saved.status).toBe(200);
    const expected = { employer: "Bauhof", federal_state: "BY", time_format: "decimal", monday_minutes: 462, saturday_minutes: 0, model: "Standard – 38,5 Stunden" };
    expect(await account(admin.email)).toEqual([{ id: admin.id, ...expected }]);
    expect(await getAdminSettings()).toMatchObject({ setupCompleted: true, defaultWeekMinutes: 2310 });
    const email = "neu-" + admin.id + "@example.test";
    expect((await authRequest("/sign-up/email", { name: "Neu", email, password: PASSWORD })).status).toBe(200);
    expect(await account(email)).toMatchObject([expected]);
    // Saving without the new fields keeps them.
    expect((await call(config.PATCH, admin, "PATCH", settings)).status).toBe(200);
    expect(await getAdminSettings()).toMatchObject({ defaultEmployer: "Bauhof", defaultTimeFormat: "decimal" });
    expect((await call(config.PATCH, admin, "PATCH", { ...settings, defaultFederalState: "XX" })).status).toBe(400);
  });

  it("keeps an administrator account that is already in use", async () => {
    const admin = await createUser({ role: "admin" });
    await pool.query("UPDATE app_users SET onboarded_at = now() WHERE id = $1", [admin.id]);
    const before = await account(admin.email);
    expect((await call(config.PATCH, admin, "PATCH", { ...settings, ...defaults })).status).toBe(200);
    expect(await account(admin.email)).toEqual(before);
  });

  it("can be put aside by administrators only", async () => {
    expect((await call(adminSetup.POST, await createUser(), "POST", {})).status).toBe(403);
    expect((await getAdminSettings()).setupCompleted).toBe(false);
    expect((await call(adminSetup.POST, await createUser({ role: "admin" }), "POST", {})).status).toBe(200);
    expect((await getAdminSettings()).setupCompleted).toBe(true);
  });

  it("sends a test mail to the administrator's own address", async () => {
    const admin = await createUser({ role: "admin" });
    const send = (user = admin, currentPassword = PASSWORD) => call(testMail.POST, user, "POST", { currentPassword, email: "fremd@example.test" });
    expect((await send(await createUser())).status).toBe(403);
    expect((await send(admin, "falsch-falsch-1")).status).toBe(403);
    expect((await send()).status).toBe(409);
    await configureSmtp();
    await call(config.PATCH, admin, "PATCH", { ...settings, smtpPassword: "geheim" });
    mails.length = 0;
    expect((await send()).body).toEqual({ email: admin.email });
    expect(mails.map((mail) => mail.to)).toEqual([admin.email]);
  });
});

describe("sessions", () => {
  it("lists and revokes only own sessions without exposing tokens", async () => {
    const user = await createUser();
    const other = await createUser();
    const second = await signIn(user.email);
    const list = await call(sessions.GET, user, "GET");
    expect(list.body).toHaveLength(2);
    expect(JSON.stringify(list.body)).not.toContain("token");
    const foreign = (await call(sessions.GET, other, "GET")).body[0].id;
    expect((await call(sessions.DELETE, user, "DELETE", { id: foreign })).status).toBe(404);
    const target = list.body.find((item: { current: boolean }) => !item.current).id;
    expect((await call(sessions.DELETE, user, "DELETE", { id: target })).status).toBe(200);
    expect((await authRequest("/get-session", undefined, { cookie: second.cookie, method: "GET" })).body).toBeNull();
  });

  it("ends other sessions when the password changes", async () => {
    const user = await createUser();
    const second = await signIn(user.email);
    const changed = await authRequest("/change-password", { currentPassword: PASSWORD, newPassword: PASSWORD + "-neu", revokeOtherSessions: true }, { cookie: user.cookie });
    expect(changed.status).toBe(200);
    expect((await authRequest("/get-session", undefined, { cookie: second.cookie, method: "GET" })).body).toBeNull();
    expect((await authRequest("/get-session", undefined, { cookie: changed.cookie, method: "GET" })).body.user.id).toBe(user.id);
  });
});

describe("diagnostics and export", () => {
  it("shows the Node.js version only to administrators", async () => {
    expect((await call(diagnostics.GET, await createUser(), "GET")).body.server.nodeVersion).toBeUndefined();
    expect((await call(diagnostics.GET, await createUser({ role: "admin" }), "GET")).body.server.nodeVersion).toBe(process.version);
  });

  it("exports sessions without tokens", async () => {
    const user = await createUser();
    const result = await call(exportRoute.GET, user, "GET");
    expect(result.body.sessions).toHaveLength(1);
    expect(result.body.sessions[0]).not.toHaveProperty("token");
  });
});

describe("account deletion", () => {
  it("removes an account with ledger entries while single rows stay immutable", async () => {
    const user = await createUser();
    const entry = await pool.query("INSERT INTO ledger_entries (user_id, entry_type, amount_minutes, source_key) VALUES ($1, 'manual_adjustment', 5, 'a') RETURNING id", [user.id]);
    await pool.query("INSERT INTO ledger_entries (user_id, entry_type, amount_minutes, source_key, reverses_entry_id) VALUES ($1, 'reversal', -5, 'b', $2)", [user.id, entry.rows[0].id]);
    await expect(pool.query("DELETE FROM ledger_entries WHERE user_id = $1", [user.id])).rejects.toThrow(/immutable/);
    await pool.query("DELETE FROM app_users WHERE id = $1", [user.id]);
    expect((await pool.query("SELECT 1 FROM ledger_entries WHERE user_id = $1", [user.id])).rowCount).toBe(0);
  });
});
