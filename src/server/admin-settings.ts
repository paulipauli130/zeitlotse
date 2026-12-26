import type { Pool, PoolClient } from "pg";
import type { OperationMode } from "@/domain/employer/access";
import { pool } from "@/lib/db-pool";
import type { TimeFormat } from "@/lib/format";
import { emptyPrivacyDetails, type PrivacyDetails } from "@/lib/privacy-details";
import { actAs, tellEmployees } from "@/server/employer";
import { decryptSecret, encryptSecret } from "@/server/secrets";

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
  /** Changed only through /api/v1/admin/mode. */
  operationMode: OperationMode;
  /** Always false in employer mode, whatever is stored. */
  allowRegistration: boolean;
  defaultTimezone: string;
  /** Values every new account starts with; empty means no default. */
  defaultEmployer: string;
  defaultFederalState: string;
  defaultWeekMinutes: number;
  defaultTimeFormat: TimeFormat;
  /** Shown to everyone on the privacy page. */
  privacy: PrivacyDetails;
  /** The administrator finished or skipped the assistant for the installation. */
  setupCompleted: boolean;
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
  operationMode: "single",
  allowRegistration: false,
  defaultTimezone: process.env.APP_TIMEZONE || "Europe/Berlin",
  defaultEmployer: "",
  defaultFederalState: "",
  defaultWeekMinutes: 2400,
  defaultTimeFormat: "clock",
  privacy: emptyPrivacyDetails,
  setupCompleted: false,
};

export async function getAdminSettings(db: Pool | PoolClient = pool): Promise<AdminSettings> {
  const result = await db.query("SELECT key, value FROM app_settings");
  const values = new Map<string, string>(result.rows.map((row) => [row.key, row.value]));
  const operationMode = values.get("operation_mode") === "employer" ? "employer" : "single";
  return {
    ...DEFAULTS,
    operationMode,
    smtpHost: values.get("smtp_host") ?? DEFAULTS.smtpHost,
    smtpPort: Number(values.get("smtp_port") ?? DEFAULTS.smtpPort),
    smtpSecure: (values.get("smtp_secure") ?? String(DEFAULTS.smtpSecure)) === "true",
    smtpUser: values.get("smtp_user") ?? DEFAULTS.smtpUser,
    smtpPasswordConfigured: Boolean(values.get("smtp_password") || DEFAULTS.smtpPasswordConfigured),
    smtpFrom: values.get("smtp_from") ?? DEFAULTS.smtpFrom,
    allowRegistration: operationMode === "single" && (values.get("registration_enabled") ?? "false") === "true",
    defaultTimezone: values.get("app_timezone") ?? DEFAULTS.defaultTimezone,
    defaultEmployer: values.get("default_employer") ?? DEFAULTS.defaultEmployer,
    defaultFederalState: values.get("default_federal_state") ?? DEFAULTS.defaultFederalState,
    defaultWeekMinutes: Number(values.get("default_week_minutes") ?? DEFAULTS.defaultWeekMinutes),
    defaultTimeFormat: values.get("default_time_format") === "decimal" ? "decimal" : "clock",
    privacy: { ...emptyPrivacyDetails, ...JSON.parse(values.get("privacy_details") ?? "{}") },
    setupCompleted: values.get("setup_completed") === "true",
  };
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
    ? decryptSecret(storedPassword)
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
      const storedValue = key === "smtp_password" ? encryptSecret(value) : value;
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
    // Whoever controls the mail server could intercept a password reset.
    if (changedFields.some((field) => ["smtpHost", "smtpPort", "smtpSecure", "smtpUser", "smtpPassword"].includes(field))) {
      await actAs(client, updatedBy);
      await tellEmployees(client, "employer.mail_server_changed");
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
