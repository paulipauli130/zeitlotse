import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL fehlt.");
const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000 });
const migrationDir = resolve(process.cwd(), "database/migrations");

try {
  await client.connect();
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY,
    checksum text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  const files = (await readdir(migrationDir)).filter((file) => file.endsWith(".sql")).sort();
  for (const name of files) {
    const content = await readFile(resolve(migrationDir, name), "utf8");
    const checksum = createHash("sha256").update(content).digest("hex");
    const existing = (await client.query("SELECT checksum FROM schema_migrations WHERE name = $1", [name])).rows;
    if (existing.length) {
      if (existing[0].checksum !== checksum) throw new Error("Migration " + name + " wurde nach Anwendung verändert. Neue Migration anlegen.");
      continue;
    }
    console.info("[Zeitlotse] Migration wird ausgeführt: " + name);
    await inTransaction(async () => {
      await client.query(content);
      await client.query("INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)", [name, checksum]);
    });
  }
  await configureAppRole();
  console.info("[Zeitlotse] Datenbankmigrationen vollständig.");
} finally {
  await client.end();
}

/** An error ends the script and with it the connection, which rolls the transaction back. */
async function inTransaction(work) {
  await client.query("BEGIN");
  await work();
  await client.query("COMMIT");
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
  const [{ owner, database, exists }] = (await client.query(`
    SELECT current_user AS owner, current_database() AS database,
      EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1) AS exists`, [role])).rows;
  if (new URL(connectionString).password === encodeURIComponent(password)) console.warn("[Zeitlotse] WARNUNG: APP_DB_PASSWORD fehlt in .env oder gleicht POSTGRES_PASSWORD. Die Anwendung kennt damit das Eigentümerpasswort der Datenbank. bash scripts/update.sh ergänzt fehlende Werte.");
  if (owner === role) throw new Error("APP_DB_USER muss sich vom Datenbankeigentümer unterscheiden.");
  await inTransaction(async () => {
    // Utility statements accept no bind parameters, hence the quoting by PostgreSQL itself.
    const [{ quoted }] = (await client.query("SELECT quote_literal($1::text) AS quoted", [password])).rows;
    await client.query(`${exists ? "ALTER" : "CREATE"} ROLE "${role}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD ${quoted}`);
    const name = '"' + database.replaceAll('"', '""') + '"';
    await client.query(`
      GRANT CONNECT ON DATABASE ${name} TO "${role}";
      GRANT USAGE ON SCHEMA public TO "${role}";
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "${role}";
      REVOKE UPDATE, DELETE ON ledger_entries, audit_events FROM "${role}";
      REVOKE ALL ON schema_migrations FROM "${role}";
    `);
  });
}
