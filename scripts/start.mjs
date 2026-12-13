import { createDecipheriv, createHash } from "node:crypto";
import { spawn } from "node:child_process";
import pg from "pg";

const { Pool } = pg;
const databaseUrl = process.env.DATABASE_URL;
const authSecret = process.env.AUTH_SECRET;

if (!databaseUrl || !authSecret) {
  throw new Error("DATABASE_URL und AUTH_SECRET müssen für den App-Start gesetzt sein.");
}

function decryptSetting(value) {
  if (!value?.startsWith("enc:v1:")) return value;
  const [, , ivText, tagText, encryptedText] = value.split(":");
  if (!ivText || !tagText || !encryptedText) throw new Error("Verschlüsselter Admin-Wert hat ein ungültiges Format.");
  const key = createHash("sha256").update(authSecret).digest();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64"));
  decipher.setAuthTag(Buffer.from(tagText, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedText, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

const pool = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 10_000 });
try {
  const result = await pool.query("SELECT key, value FROM app_settings");
  const values = new Map(result.rows.map((row) => [row.key, row.value]));
  const envMap = {
    SMTP_HOST: "smtp_host",
    SMTP_PORT: "smtp_port",
    SMTP_SECURE: "smtp_secure",
    SMTP_USER: "smtp_user",
    SMTP_PASSWORD: "smtp_password",
    SMTP_FROM: "smtp_from",
    BETTER_AUTH_URL: "better_auth_url",
    WEBAUTHN_RP_ID: "webauthn_rp_id",
    TRUSTED_ORIGINS: "trusted_origins",
    APP_TIMEZONE: "app_timezone",
  };

  for (const [environmentName, settingName] of Object.entries(envMap)) {
    const value = values.get(settingName);
    if (value !== undefined) {
      process.env[environmentName] = settingName === "smtp_password" ? decryptSetting(value) : value;
    }
  }
} finally {
  await pool.end();
}

const child = spawn(process.execPath, ["server.js"], {
  stdio: "inherit",
  env: process.env,
});

child.on("error", (error) => {
  console.error("[Zeitlotse] Next.js-Server konnte nicht gestartet werden:", error);
  process.exit(1);
});

process.on("SIGTERM", () => {
  if (!child.killed) child.kill("SIGTERM");
});

process.on("SIGINT", () => {
  if (!child.killed) child.kill("SIGINT");
});

child.on("exit", (code, signal) => {
  if (signal === "SIGTERM") process.exit(143);
  if (signal === "SIGINT") process.exit(130);
  process.exit(code ?? 1);
});
