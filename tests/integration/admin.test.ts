import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as config from "@/app/api/v1/admin/config/route";
import * as diagnostics from "@/app/api/v1/diagnostics/route";
import * as exportRoute from "@/app/api/v1/privacy/export/route";
import * as sessions from "@/app/api/v1/sessions/route";
import { POST as setup } from "@/app/api/setup/route";
import { authRequest, call, createUser, ORIGIN, PASSWORD, pool, signIn } from "./helpers";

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
