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
  await configureAppRole();
  console.info("[Zeitlotse] Datenbankmigrationen vollständig.");
} finally {
  await sql.end({ timeout: 5 });
}

/**
 * Gives the web app its own role without ownership. Grants are repeated on every start, because
 * new migrations add tables and restored backups contain no privileges.
 */
async function configureAppRole() {
  const role = process.env.APP_DB_USER;
  const password = process.env.APP_DB_PASSWORD;
  if (!role || !password) return;
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(role)) throw new Error("APP_DB_USER ist ungültig.");
  const [{ owner, database, exists }] = await sql`
    SELECT current_user AS owner, current_database() AS database,
      EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${role}) AS exists`;
  if (new URL(connectionString).password === encodeURIComponent(password)) console.warn("[Zeitlotse] WARNUNG: APP_DB_PASSWORD fehlt in .env oder gleicht POSTGRES_PASSWORD. Die Anwendung kennt damit das Eigentümerpasswort der Datenbank. bash scripts/update.sh ergänzt fehlende Werte.");
  if (owner === role) throw new Error("APP_DB_USER muss sich vom Datenbankeigentümer unterscheiden.");
  await sql.begin(async (transaction) => {
    // Utility statements accept no bind parameters, hence the quoting by PostgreSQL itself.
    const [{ quoted }] = await transaction`SELECT quote_literal(${password}::text) AS quoted`;
    await transaction.unsafe(`${exists ? "ALTER" : "CREATE"} ROLE "${role}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD ${quoted}`);
    const name = '"' + database.replaceAll('"', '""') + '"';
    await transaction.unsafe(`
      GRANT CONNECT ON DATABASE ${name} TO "${role}";
      GRANT USAGE ON SCHEMA public TO "${role}";
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "${role}";
      REVOKE UPDATE, DELETE ON ledger_entries, audit_events FROM "${role}";
      REVOKE ALL ON schema_migrations FROM "${role}";
    `);
  });
}
