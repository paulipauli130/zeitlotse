import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { pool } from "@/lib/auth";

export type AdminSettings = {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPasswordConfigured: boolean;
  smtpFrom: string;
  betterAuthUrl: string;
  webauthnRpId: string;
  trustedOrigins: string;
  allowRegistration: boolean;
  defaultTimezone: string;
};

const DEFAULTS: AdminSettings = {
  smtpHost: process.env.SMTP_HOST || "",
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpSecure: process.env.SMTP_SECURE === "true",
  smtpUser: process.env.SMTP_USER || "",
  smtpPasswordConfigured: Boolean(process.env.SMTP_PASSWORD),
  smtpFrom: process.env.SMTP_FROM || "Zeitlotse <noreply@example.invalid>",
  betterAuthUrl: process.env.BETTER_AUTH_URL || "http://localhost:3180",
  webauthnRpId: process.env.WEBAUTHN_RP_ID || "localhost",
  trustedOrigins: process.env.TRUSTED_ORIGINS || "",
  allowRegistration: false,
  defaultTimezone: process.env.APP_TIMEZONE || "Europe/Berlin",
};

export async function getAdminSettings(): Promise<AdminSettings> {
  const result = await pool.query("SELECT key, value FROM app_settings");
  const values = new Map<string, string>(result.rows.map((row) => [row.key, row.value]));
  return {
    ...DEFAULTS,
    smtpHost: values.get("smtp_host") ?? DEFAULTS.smtpHost,
    smtpPort: Number(values.get("smtp_port") ?? DEFAULTS.smtpPort),
    smtpSecure: (values.get("smtp_secure") ?? String(DEFAULTS.smtpSecure)) === "true",
    smtpUser: values.get("smtp_user") ?? DEFAULTS.smtpUser,
    smtpPasswordConfigured: Boolean(values.get("smtp_password") || DEFAULTS.smtpPasswordConfigured),
    smtpFrom: values.get("smtp_from") ?? DEFAULTS.smtpFrom,
    betterAuthUrl: values.get("better_auth_url") ?? DEFAULTS.betterAuthUrl,
    webauthnRpId: values.get("webauthn_rp_id") ?? DEFAULTS.webauthnRpId,
    trustedOrigins: values.get("trusted_origins") ?? DEFAULTS.trustedOrigins,
    allowRegistration: (values.get("registration_enabled") ?? "false") === "true",
    defaultTimezone: values.get("app_timezone") ?? DEFAULTS.defaultTimezone,
  };
}

function encryptAdminSecret(value: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET ist nicht ausreichend konfiguriert.");
  const key = createHash("sha256").update(secret).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [
    "enc",
    "v1",
    iv.toString("base64"),
    cipher.getAuthTag().toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

export async function saveAdminSettings(
  values: Record<string, string>,
  updatedBy: string,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const [key, value] of Object.entries(values)) {
      if (!/^[a-z_]+$/.test(key) || key === "smtp_password" && !value) continue;
      const storedValue = key === "smtp_password" ? encryptAdminSecret(value) : value;
      await client.query(
        `INSERT INTO app_settings (key, value, updated_at, updated_by)
         VALUES ($1, $2, now(), $3)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value,
           updated_at = now(), updated_by = EXCLUDED.updated_by`,
        [key, storedValue, updatedBy],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
