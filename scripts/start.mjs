import { spawn } from "node:child_process";
import pg from "pg";
import { resolveStartSettings } from "./start-settings.mjs";

if (!process.env.DATABASE_URL || !process.env.AUTH_SECRET) {
  throw new Error("DATABASE_URL und AUTH_SECRET müssen für den App-Start gesetzt sein.");
}

// SMTP settings are read at runtime. Only URL, RP-ID and origins matter here, and they belong to .env.
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10_000 });
// Without a listener, a lost connection would end the process instead of reaching the catch below.
client.on("error", () => {});
try {
  await client.connect();
  const { rows } = await client.query("SELECT key, value FROM app_settings");
  const { environment, store, remove, warnings } = resolveStartSettings(process.env, new Map(rows.map((row) => [row.key, row.value])));
  Object.assign(process.env, environment);
  for (const [key, value] of Object.entries(store)) {
    await client.query("INSERT INTO app_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()", [key, value]);
  }
  if (remove.length) await client.query("DELETE FROM app_settings WHERE key = ANY($1::text[])", [remove]);
  for (const warning of warnings) console.warn("[Zeitlotse] " + warning);
} catch (error) {
  // The settings only refine .env, so a problem here must not keep the app from starting.
  console.error("[Zeitlotse] Gespeicherte Starteinstellungen konnten nicht gelesen werden:", error instanceof Error ? error.message : error);
} finally {
  await client.end().catch(() => {});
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
