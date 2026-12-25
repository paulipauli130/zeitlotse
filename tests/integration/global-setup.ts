import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import pg from "pg";

/** Creates an empty database next to the configured one, so existing data is never touched. */
export default async function setup() {
  const base = process.env.TEST_DATABASE_URL;
  if (!base) throw new Error("TEST_DATABASE_URL fehlt. Beispiel: postgresql://postgres:postgres@127.0.0.1:5432/postgres");
  const name = "zeitlotse_test_" + process.pid;
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);

  const url = new URL(base);
  url.pathname = "/" + name;
  const database = new pg.Client({ connectionString: url.href });
  await database.connect();
  await database.query(readFileSync("database/init/001_initial_schema.sql", "utf8"));
  await database.end();
  execFileSync(process.execPath, ["scripts/migrate.mjs"], { env: { ...process.env, DATABASE_URL: url.href }, stdio: "pipe" });
  process.env.ZEITLOTSE_TEST_DATABASE_URL = url.href;

  return async () => {
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.end();
  };
}
