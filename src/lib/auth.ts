
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { hashPassword, verifyPassword } from "@/lib/password";
import { randomUUID } from "node:crypto";
import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import { pool } from "@/lib/db-pool";
import { applyAccountDefaults } from "@/server/account-defaults";
import { getAdminSettings, getRuntimeSmtpConfig } from "@/server/admin-settings";
import { renderMail } from "@/lib/mail-layout";
import { sendMail } from "@/server/mail";
import { authPolicy } from "@/lib/auth-policy";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL ist nicht konfiguriert.");
if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) {
  throw new Error("AUTH_SECRET muss mindestens 32 Zeichen lang sein.");
}

export { pool };

const kysely = new Kysely({
  dialect: new PostgresDialect({ pool }),
  plugins: [new CamelCasePlugin()],
});

const baseURL = process.env.BETTER_AUTH_URL || "http://localhost:3000";
const list = (value: string | undefined) => (value || "").split(",").map((item) => item.trim()).filter(Boolean);
const trustedOrigins = [
  baseURL,
  // Better Auth would interpret wildcards as patterns; only exact origins are supported.
  ...list(process.env.TRUSTED_ORIGINS).filter((origin) => !/[*?]/.test(origin)),
];
const trustedProxies = list(process.env.TRUSTED_PROXIES);

export const auth = betterAuth({
  appName: "Zeitlotse",
  baseURL,
  secret: process.env.AUTH_SECRET,
  trustedOrigins,
  database: {
    db: kysely,
    type: "postgres",
    casing: "snake",
  },
  advanced: {
    database: {
      generateId: () => randomUUID(),
    },
    useSecureCookies: baseURL.startsWith("https://"),
    ipAddress: {
      // Rate limits are bucketed by client IP, see "Reverse Proxy" in docs/installation.md.
      ipAddressHeaders: [(process.env.CLIENT_IP_HEADER || "x-forwarded-for").trim().toLowerCase()],
      ...(trustedProxies.length ? { trustedProxies } : {}),
    },
    // Do not reveal through response times whether an account exists.
    backgroundTasks: { handler: (task) => { void task; } },
  },
  // It returns session tokens to scripts; the app uses /api/v1/sessions, which does not.
  disabledPaths: ["/list-sessions"],
  user: { modelName: "app_users" },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    password: { hash: hashPassword, verify: verifyPassword },
    // Shown to employees at the next sign-in: someone else could have intercepted the mail.
    onPasswordReset: async ({ user }) => { await pool.query("UPDATE app_users SET password_reset_at = now() WHERE id = $1 AND employer_from IS NOT NULL", [user.id]); },
    sendResetPassword: async ({ user, url }) => {
      await sendMail(user.email, renderMail({
        subject: "Passwort zurücksetzen", title: "Passwort zurücksetzen",
        text: ["Du möchtest ein neues Passwort für dein Zeitlotse-Konto festlegen. Der Link ist nur kurz gültig."],
        action: { label: "Neues Passwort festlegen", url },
        note: "Hast du das nicht angefordert, ignoriere diese Nachricht. Dein Passwort bleibt dann unverändert.",
      }));
    },
  },
  verification: {
    // Store only a one-way hash of reset tokens, OTP challenge identifiers and
    // other short-lived verification identifiers in PostgreSQL.
    storeIdentifier: "hashed",
  },
  emailVerification: {
    sendVerificationEmail: async ({ user, url }) => {
      // The first admin proves host possession with the one-time setup key.
      // SMTP can be configured later through the admin web interface.
      if (!(await getRuntimeSmtpConfig())) return;
      const link = new URL(url);
      link.searchParams.set("callbackURL", "/email-confirmed");
      await sendMail(user.email, renderMail({
        subject: "E-Mail-Adresse bestätigen", title: "Willkommen bei Zeitlotse",
        text: ["Bestätige deine E-Mail-Adresse, dann kannst du dich anmelden und loslegen."],
        action: { label: "E-Mail-Adresse bestätigen", url: link.href },
        note: "Wenn du dich nicht registriert hast, ignoriere diese Nachricht.",
      }));
    },
    sendOnSignUp: true,
    // An expired link is replaced as soon as the person signs in with the right password.
    sendOnSignIn: true,
    autoSignInAfterVerification: false,
  },
  plugins: [
    twoFactor({
      issuer: "Zeitlotse",
      twoFactorTable: "two_factor",
      allowPasswordless: true,
      backupCodeOptions: {
        storeBackupCodes: "encrypted",
      },
      otpOptions: {
        storeOTP: "encrypted",
        async sendOTP({ user, otp }) {
          await sendMail(user.email, renderMail({
            subject: "Dein Anmeldecode", title: "Dein Anmeldecode", text: ["Gib diesen Code bei der Anmeldung ein. Er ist nur kurz gültig."],
            code: { label: "Dein Zeitlotse-Anmeldecode lautet", value: otp },
            note: "Gib den Code niemals an andere Personen weiter. Hast du dich nicht angemeldet, ändere dein Passwort.",
          }));
        },
      },
    }),
    passkey({
      rpID: process.env.WEBAUTHN_RP_ID || "localhost",
      origin: baseURL,
      authenticatorSelection: { userVerification: "required" },
      // CamelCasePlugin returns credential_id as "credentialId".
      schema: { passkey: { fields: { credentialID: "credentialId" } } },
    }),
    authPolicy(),
  ],
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-up/email") return;
      if (!(await getRuntimeSmtpConfig())) {
        throw new APIError("BAD_REQUEST", { message: "Die Registrierung ist derzeit nicht verfügbar, da kein SMTP-Dienst konfiguriert ist." });
      }
      const result = await pool.query("SELECT EXISTS (SELECT 1 FROM app_users) AS initialized");
      if (!result.rows[0]?.initialized) {
        throw new APIError("FORBIDDEN", { message: "Das erste Administratorkonto muss über die geschützte Ersteinrichtung angelegt werden." });
      }
      // Closed in employer mode regardless of the stored value.
      if (!(await getAdminSettings()).allowRegistration) {
        throw new APIError("FORBIDDEN", { message: "Die Registrierung ist durch den Administrator deaktiviert." });
      }
    }),
  },
  databaseHooks: {
    session: {
      create: {
        // Covers every way of signing in: password, passkey, second factor and e-mail verification.
        before: async (session) => {
          const account = await pool.query("SELECT locked_at FROM app_users WHERE id = $1", [session.userId]);
          if (account.rows[0]?.locked_at) throw new APIError("FORBIDDEN", { message: "Dieses Konto ist gesperrt. Wende dich an den Betreiber." });
        },
      },
    },
    user: {
      create: {
        after: async (user) => {
          await applyAccountDefaults(pool, user.id);
        },
      },
    },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 3 },
      "/request-password-reset": { window: 60, max: 3 },
      "/two-factor/verify-totp": { window: 60, max: 5 },
      "/two-factor/verify-otp": { window: 60, max: 5 },
    },
  },
});