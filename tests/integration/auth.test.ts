import { createHmac } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { auth } from "@/lib/auth";
import { POST as confirmPasskey } from "@/app/api/v1/passkey-confirm/route";
import { authRequest, call, configureSmtp, createUser, mails, PASSWORD, pool, signIn } from "./helpers";

function base32Decode(value: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...value.replace(/=+$/, "")].map((char) => alphabet.indexOf(char).toString(2).padStart(5, "0")).join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

function totp(uri: string): string {
  const key = base32Decode(new URL(uri).searchParams.get("secret")!);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  const offset = digest[19] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 150));

beforeAll(async () => {
  process.env.SMTP_PASSWORD = "test";
  await configureSmtp();
});

describe("password login", () => {
  it("throttles failed logins per account even when every request uses another IP", async () => {
    const user = await createUser();
    const other = await createUser();
    for (let attempt = 0; attempt < 20; attempt++) expect((await signIn(user.email, "falsches-passwort-123")).status).toBe(401);
    expect((await signIn(user.email)).status).toBe(429);
    expect((await signIn(other.email)).status).toBe(200);
  });
});

describe("two-factor authentication", () => {
  it("does not let an e-mail code replace a configured authenticator app", async () => {
    const user = await createUser();
    const second = await signIn(user.email);
    const setup = await authRequest("/two-factor/enable", { password: PASSWORD, method: "totp" }, { cookie: user.cookie });
    expect(setup.status).toBe(200);
    const confirmed = await authRequest("/two-factor/verify-totp", { code: totp(setup.body.totpURI) }, { cookie: setup.cookie });
    expect(confirmed.status).toBe(200);

    // Older sessions end, the session that made the change continues.
    expect((await authRequest("/get-session", undefined, { cookie: second.cookie, method: "GET" })).body).toBeNull();
    expect((await authRequest("/get-session", undefined, { cookie: confirmed.cookie, method: "GET" })).body.user.id).toBe(user.id);

    const login = await signIn(user.email);
    expect(login.body).toMatchObject({ twoFactorRedirect: true, twoFactorMethods: ["totp"] });
    mails.length = 0;
    expect((await authRequest("/two-factor/send-otp", {}, { cookie: login.cookie })).status).toBe(403);
    expect((await authRequest("/two-factor/verify-otp", { code: "000000" }, { cookie: login.cookie })).status).toBe(403);
    await flush();
    expect(mails).toHaveLength(0);
    const done = await authRequest("/two-factor/verify-totp", { code: totp(setup.body.totpURI) }, { cookie: login.cookie });
    expect(done.status).toBe(200);
    // Completing a login must not sign out other devices.
    expect((await authRequest("/get-session", undefined, { cookie: confirmed.cookie, method: "GET" })).body.user.id).toBe(user.id);

    const recovery = await signIn(user.email);
    expect((await authRequest("/two-factor/verify-backup-code", { code: setup.body.backupCodes[0] }, { cookie: recovery.cookie })).status).toBe(200);
  });

  it("still supports e-mail codes for accounts without an authenticator app and limits requests", async () => {
    const user = await createUser();
    expect((await authRequest("/two-factor/enable", { password: PASSWORD, method: "otp" }, { cookie: user.cookie })).status).toBe(200);
    const login = await signIn(user.email);
    expect(login.body.twoFactorMethods).toEqual(["otp"]);
    mails.length = 0;
    expect((await authRequest("/two-factor/send-otp", {}, { cookie: login.cookie })).status).toBe(200);
    await flush();
    expect(mails[0]).toMatchObject({ to: user.email, options: { secure: false, requireTLS: true } });
    const code = /lautet: (\d{6})/.exec(mails[0].text)![1];
    expect((await authRequest("/two-factor/verify-otp", { code }, { cookie: login.cookie })).status).toBe(200);

    const again = await signIn(user.email);
    for (let request = 0; request < 4; request++) expect((await authRequest("/two-factor/send-otp", {}, { cookie: again.cookie })).status).toBe(200);
    expect((await authRequest("/two-factor/send-otp", {}, { cookie: again.cookie })).status).toBe(429);
  });
});

describe("passkeys", () => {
  it("offers registration of a second passkey and excludes the existing one", async () => {
    const user = await createUser();
    await pool.query("INSERT INTO passkey (id, public_key, user_id, credential_id, device_type) VALUES ($1, 'cHVibGlj', $2, 'Y3JlZGVudGlhbA', 'singleDevice')", [user.id, user.id]);
    expect((await call(confirmPasskey, user, "POST", { currentPassword: PASSWORD })).status).toBe(200);
    const options = await authRequest("/passkey/generate-register-options", undefined, { cookie: user.cookie, method: "GET" });
    expect(options.status).toBe(200);
    expect(options.body.excludeCredentials).toMatchObject([{ id: "Y3JlZGVudGlhbA" }]);
    const login = await authRequest("/passkey/generate-authenticate-options", undefined, { cookie: user.cookie, method: "GET" });
    expect(login.status).toBe(200);
  });
});

describe("registration and password reset", () => {
  it("rejects overlong names", async () => {
    await pool.query("UPDATE app_settings SET value = 'true' WHERE key = 'registration_enabled'");
    const body = { email: "neu@example.test", password: PASSWORD };
    expect((await authRequest("/sign-up/email", { ...body, name: "x".repeat(20_000) })).status).toBe(400);
    expect((await authRequest("/sign-up/email", { ...body, name: "Neue Person" })).status).toBe(200);
    await pool.query("UPDATE app_settings SET value = 'false' WHERE key = 'registration_enabled'");
  });

  it("confirms an address without signing in and replaces a lost link", async () => {
    await pool.query("UPDATE app_settings SET value = 'true' WHERE key = 'registration_enabled'");
    const email = "bestaetigung@example.test";
    const open = async (link: string) => {
      const response = await auth.handler(new Request(link));
      return { target: response.headers.get("location"), cookies: response.headers.getSetCookie().filter((cookie) => cookie.includes("session_token")) };
    };
    const linkIn = (text: string) => /https?:\/\/\S+verify-email\S+/.exec(text)![0];
    mails.length = 0;
    expect((await authRequest("/sign-up/email", { email, password: PASSWORD, name: "Neue Person" })).status).toBe(200);
    await flush();
    expect((await signIn(email)).status).toBe(403);
    await flush();
    expect(mails.map((mail) => mail.to)).toEqual([email, email]);

    const link = linkIn(mails[1].text);
    expect((await open(link.replace(/token=[^&]+/, "token=ungueltig"))).target).toMatch(/^\/email-confirmed\?error=/);
    expect(await open(link)).toEqual({ target: "/email-confirmed", cookies: [] });
    expect((await signIn(email)).status).toBe(200);
    await pool.query("UPDATE app_settings SET value = 'false' WHERE key = 'registration_enabled'");
  });

  it("answers identically for known and unknown accounts and still sends the mail", async () => {
    const user = await createUser();
    mails.length = 0;
    const known = await authRequest("/request-password-reset", { email: user.email, redirectTo: "/reset-password" });
    const unknown = await authRequest("/request-password-reset", { email: "unbekannt@example.test", redirectTo: "/reset-password" });
    expect(known).toMatchObject({ status: unknown.status, body: unknown.body });
    await flush();
    expect(mails.map((mail) => mail.to)).toEqual([user.email]);
  });
});
