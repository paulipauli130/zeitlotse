import { createHash, timingSafeEqual } from "node:crypto";
import { Pool } from "pg";
import nodemailer from "nodemailer";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { hashPassword, verifyPassword } from "@/lib/password";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL ist nicht konfiguriert.");
if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) {
  throw new Error("AUTH_SECRET muss mindestens 32 Zeichen lang sein.");
}

export const pool = new Pool({
  connectionString,
  max: 10,
  idleTimeoutMillis: 20_000,
  connectionTimeoutMillis: 10_000,
});

const mailTransport = () => {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const password = process.env.SMTP_PASSWORD;
  if (!host || !user || !password) {
    throw new Error("SMTP ist nicht konfiguriert. SMTP_HOST, SMTP_USER und SMTP_PASSWORD fehlen.");
  }
  return nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: { user, pass: password },
  });
};

async function sendMail(to: string, subject: string, text: string, html: string) {
  await mailTransport().sendMail({
    from: process.env.SMTP_FROM || "Zeitlotse <noreply@paulbuettner.de>",
    to,
    subject,
    text,
    html,
  });
}

function safeTokenMatch(candidate: string | null, expected: string | undefined) {
  if (!candidate || !expected) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const baseURL = process.env.BETTER_AUTH_URL || "http://localhost:3000";
const trustedOrigins = [
  baseURL,
  ...(process.env.TRUSTED_ORIGINS || "").split(",").map((origin) => origin.trim()).filter(Boolean),
];

export const auth = betterAuth({
  appName: "Zeitlotse",
  baseURL,
  secret: process.env.AUTH_SECRET,
  trustedOrigins,
  database: pool,
  advanced: {
    database: {
      generateId: "uuid",
      casing: "snake_case",
    },
    useSecureCookies: baseURL.startsWith("https://"),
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
      if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASSWORD) return;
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
    }),
  ],
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-up/email") return;
      const supplied = ctx.headers?.get("x-zeitlotse-bootstrap") ?? null;
      const tokenHash = supplied ? createHash("sha256").update(supplied).digest("hex") : "";
      const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD);

      if (tokenHash) {
        const client = await pool.connect();
        try {
          await client.query("SELECT pg_advisory_lock(72420261213)");
          const [result, tokenResult] = await Promise.all([
            client.query("SELECT EXISTS (SELECT 1 FROM app_users) AS initialized"),
            client.query("SELECT token_hash FROM installation_bootstrap WHERE id = 1 AND consumed_at IS NULL"),
          ]);
          const expected = tokenResult.rows[0]?.token_hash as string | undefined;
          if (result.rows[0]?.initialized || !expected || !safeTokenMatch(tokenHash, expected)) {
            throw new APIError("FORBIDDEN", { message: "Der einmalige Admin-Einrichtungsschlüssel ist ungültig oder wurde bereits verwendet." });
          }
          await client.query("SELECT pg_advisory_unlock(72420261213)");
          return;
        } finally {
          // A session lock is also released when the dedicated connection closes.
          client.release();
        }
      }

      const result = await pool.query("SELECT EXISTS (SELECT 1 FROM app_users) AS initialized");
      if (!result.rows[0]?.initialized) {
        throw new APIError("FORBIDDEN", { message: "Das erste Benutzerkonto muss über den einmaligen Admin-Einrichtungsschlüssel angelegt werden." });
      }
      if (!smtpConfigured) {
        throw new APIError("BAD_REQUEST", { message: "Die Registrierung ist derzeit nicht verfügbar, da kein SMTP-Dienst konfiguriert ist." });
      }
      const settings = await pool.query("SELECT value FROM app_settings WHERE key = 'registration_enabled'");
      if (settings.rows[0]?.value !== "true") {
        throw new APIError("FORBIDDEN", { message: "Die Registrierung ist durch den Administrator deaktiviert." });
      }
    }),
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          const client = await pool.connect();
          try {
            await client.query("BEGIN");
            await client.query(
              `INSERT INTO work_schedules (user_id, name, valid_from, monday_minutes, tuesday_minutes, wednesday_minutes, thursday_minutes, friday_minutes)
               SELECT $1, 'Standard – 40 Stunden', (now() AT TIME ZONE timezone)::date, 480, 480, 480, 480, 480
               FROM app_users WHERE id = $1
               ON CONFLICT (user_id, valid_from) DO NOTHING`,
              [user.id],
            );
            const consumed = await client.query(
              `UPDATE installation_bootstrap
               SET consumed_at = now(), consumed_by = $1
               WHERE id = 1 AND consumed_at IS NULL
                 AND token_hash = $2`,
              [user.id, createHash("sha256").update(process.env.BOOTSTRAP_TOKEN || "").digest("hex")],
            );
            if (consumed.rowCount) {
              await client.query(
                "UPDATE app_users SET role = 'admin', email_verified = CASE WHEN $2::boolean THEN email_verified ELSE true END WHERE id = $1",
                [user.id, Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD)],
              );
            }
            await client.query("COMMIT");
          } catch (error) {
            await client.query("ROLLBACK");
            throw error;
          } finally {
            client.release();
          }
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