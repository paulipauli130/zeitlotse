// Starts the dev server with a throwaway database next to the configured one, for tests that sign in.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";

const NAME = "zeitlotse_e2e";
const admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
await admin.connect();
await admin.query("DROP DATABASE IF EXISTS " + NAME + " WITH (FORCE)");
await admin.query("CREATE DATABASE " + NAME);
await admin.end();

const url = new URL(process.env.TEST_DATABASE_URL);
url.pathname = "/" + NAME;
const env = { ...process.env, DATABASE_URL: url.href };
const database = new pg.Client({ connectionString: url.href });
await database.connect();
await database.query(readFileSync("database/init/001_initial_schema.sql", "utf8"));
execFileSync(process.execPath, ["scripts/migrate.mjs"], { env, stdio: "pipe" });
await database.query("INSERT INTO installation_bootstrap (id, token_hash) VALUES (1, $1)", [createHash("sha256").update(process.env.E2E_SETUP_KEY).digest("hex")]);
await database.end();

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", ...process.argv.slice(2)], { env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill(signal));
server.on("exit", (code) => process.exit(code ?? 0));
