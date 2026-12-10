import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import postgres from "postgres";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL fehlt.");
const sql = postgres(connectionString, { max: 1, connect_timeout: 10 });
const migrationDir = resolve(process.cwd(), "database/migrations");

try {
  await sql`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY,
    checksum text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`;
  const files = (await readdir(migrationDir)).filter((file) => file.endsWith(".sql")).sort();
  for (const name of files) {
    const content = await readFile(resolve(migrationDir, name), "utf8");
    const checksum = createHash("sha256").update(content).digest("hex");
    const existing = await sql`SELECT checksum FROM schema_migrations WHERE name = ${name}`;
    if (existing.length) {
      if (existing[0].checksum !== checksum) throw new Error("Migration " + name + " wurde nach Anwendung verändert. Neue Migration anlegen.");
      continue;
    }
    console.info("[Zeitlotse] Migration wird ausgeführt: " + name);
    await sql.begin(async (transaction) => {
      await transaction.unsafe(content);
      await transaction`INSERT INTO schema_migrations (name, checksum) VALUES (${name}, ${checksum})`;
    });
  }
  console.info("[Zeitlotse] Datenbankmigrationen vollständig.");
} finally {
  await sql.end({ timeout: 5 });
}
