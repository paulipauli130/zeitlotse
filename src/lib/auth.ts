
import { DEFAULT_SCHEDULE_NAME } from "@/domain/schedule/week";
import nodemailer from "nodemailer";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { hashPassword, verifyPassword } from "@/lib/password";
import { randomUUID } from "node:crypto";
import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import { pool } from "@/lib/db-pool";
import { getAdminSettings, getRuntimeSmtpConfig } from "@/server/admin-settings";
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

async function sendMail(to: string, subject: string, text: string, html: string) {
  const smtp = await getRuntimeSmtpConfig();
  if (!smtp) throw new Error("SMTP ist nicht konfiguriert. Hinterlege die Zugangsdaten in der Administration.");
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    // Without direct TLS, STARTTLS is mandatory: credentials, reset links and codes must never
    // travel in clear text. Only a local relay may opt out explicitly.
    requireTLS: !smtp.secure && process.env.SMTP_ALLOW_PLAINTEXT !== "true",
    auth: { user: smtp.user, pass: smtp.password },
  });
  await transport.sendMail({
    from: smtp.from,
    to,
    subject,
    text,
    html,
  });
}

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
  user: { modelName: "app_users" },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    password: { hash: hashPassword, verify: verifyPassword },
    sendResetPassword: async ({ user, url }) => {
      await sendMail(user.email, "Zeitlotse – Passwort zurücksetzen", "Setze dein Passwort zurück: " + url, '<p>Setze dein Passwort zurück:</p><p><a href="' + url + '">Passwort zurücksetzen</a></p>');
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
      await sendMail(
        user.email,
        "Zeitlotse – E-Mail-Adresse bestätigen",
        "Bestätige deine E-Mail-Adresse: " + url + "\n\nWenn du diese Anmeldung nicht gestartet hast, ignoriere diese Nachricht.",
        '<p>Bestätige deine E-Mail-Adresse:</p><p><a href="' + url + '">E-Mail-Adresse bestätigen</a></p><p>Wenn du diese Anmeldung nicht gestartet hast, ignoriere diese Nachricht.</p>',
      );
    },
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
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
          await sendMail(
            user.email,
            "Zeitlotse – Dein Anmeldecode",
            "Dein Zeitlotse-Anmeldecode lautet: " + otp + "\n\nDer Code ist nur kurz gültig. Gib ihn niemals an andere Personen weiter.",
            '<p>Dein Zeitlotse-Anmeldecode:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">' + otp + "</p><p>Der Code ist nur kurz gültig. Gib ihn niemals an andere Personen weiter.</p>",
          );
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
      const settings = await pool.query("SELECT value FROM app_settings WHERE key = 'registration_enabled'");
      if (settings.rows[0]?.value !== "true") {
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
          await pool.query("UPDATE app_users SET timezone = $2 WHERE id = $1", [user.id, (await getAdminSettings()).defaultTimezone]);
          await pool.query(
            `INSERT INTO work_schedules (user_id, name, valid_from, monday_minutes, tuesday_minutes, wednesday_minutes, thursday_minutes, friday_minutes)
             SELECT $1, $2, (now() AT TIME ZONE timezone)::date, 480, 480, 480, 480, 480
             FROM app_users WHERE id = $1
             ON CONFLICT (user_id, valid_from) DO NOTHING`,
            [user.id, DEFAULT_SCHEDULE_NAME],
          );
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