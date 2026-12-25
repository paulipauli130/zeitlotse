import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { pool } from "@/lib/db-pool";

export type AdminSettings = {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPasswordConfigured: boolean;
  smtpFrom: string;
  /** Start-critical values come from .env only and are shown read-only. */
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
    allowRegistration: (values.get("registration_enabled") ?? "false") === "true",
    defaultTimezone: values.get("app_timezone") ?? DEFAULTS.defaultTimezone,
  };
}

function decryptAdminSecret(value: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET ist nicht ausreichend konfiguriert.");
  const [prefix, version, ivValue, tagValue, encryptedValue] = value.split(":");
  if (prefix !== "enc" || version !== "v1" || !ivValue || !tagValue || !encryptedValue) {
    throw new Error("Das gespeicherte SMTP-Passwort hat ein ungültiges Verschlüsselungsformat.");
  }
  const key = createHash("sha256").update(secret).digest();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivValue, "base64"));
  decipher.setAuthTag(Buffer.from(tagValue, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedValue, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

export type RuntimeSmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  from: string;
};

export async function getRuntimeSmtpConfig(): Promise<RuntimeSmtpConfig | null> {
  const result = await pool.query(
    "SELECT key, value FROM app_settings WHERE key = ANY($1::text[])",
    [["smtp_host", "smtp_port", "smtp_secure", "smtp_user", "smtp_password", "smtp_from"]],
  );
  const values = new Map<string, string>(result.rows.map((row) => [row.key, row.value]));
  const host = values.get("smtp_host") ?? process.env.SMTP_HOST ?? "";
  const user = values.get("smtp_user") ?? process.env.SMTP_USER ?? "";
  const storedPassword = values.get("smtp_password");
  const password = storedPassword
    ? decryptAdminSecret(storedPassword)
    : process.env.SMTP_PASSWORD ?? "";
  if (!host || !user || !password) return null;

  const port = Number(values.get("smtp_port") ?? process.env.SMTP_PORT ?? 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Der gespeicherte SMTP-Port ist ungültig.");
  }

  return {
    host,
    port,
    secure: (values.get("smtp_secure") ?? process.env.SMTP_SECURE ?? "false") === "true",
    user,
    password,
    from: values.get("smtp_from") ?? process.env.SMTP_FROM ?? "Zeitlotse <noreply@example.invalid>",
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
  changedFields: string[] = [],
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
    if (changedFields.length) {
      // Only field names are logged, never values.
      await client.query(
        "INSERT INTO audit_events (user_id, actor_user_id, action, entity_type, details) VALUES ($1, $1, 'admin_settings.updated', 'app_settings', $2::jsonb)",
        [updatedBy, JSON.stringify({ fields: changedFields })],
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
