import { spawn } from "node:child_process";
import postgres from "postgres";
import { resolveStartSettings } from "./start-settings.mjs";

if (!process.env.DATABASE_URL || !process.env.AUTH_SECRET) {
  throw new Error("DATABASE_URL und AUTH_SECRET müssen für den App-Start gesetzt sein.");
}

// SMTP settings are read at runtime. Only URL, RP-ID and origins matter here, and they belong to .env.
const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 10 });
try {
  const rows = await sql`SELECT key, value FROM app_settings`;
  const { environment, store, remove, warnings } = resolveStartSettings(process.env, new Map(rows.map((row) => [row.key, row.value])));
  Object.assign(process.env, environment);
  for (const [key, value] of Object.entries(store)) {
    await sql`INSERT INTO app_settings (key, value) VALUES (${key}, ${value})
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  }
  if (remove.length) await sql`DELETE FROM app_settings WHERE key IN ${sql(remove)}`;
  for (const warning of warnings) console.warn("[Zeitlotse] " + warning);
} catch (error) {
  // The settings only refine .env, so a problem here must not keep the app from starting.
  console.error("[Zeitlotse] Gespeicherte Starteinstellungen konnten nicht gelesen werden:", error instanceof Error ? error.message : error);
} finally {
  await sql.end({ timeout: 5 });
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
