import { Pool, types } from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL ist nicht konfiguriert.");

// A DATE is a calendar day without a time zone. Keep "YYYY-MM-DD" instead of letting pg build a
// JavaScript Date in the server's time zone.
const DATE_OID = 1082;
types.setTypeParser(DATE_OID, (value) => value);

export const pool = new Pool({
  connectionString,
  max: 10,
  idleTimeoutMillis: 20_000,
  connectionTimeoutMillis: 10_000,
  // Compiling a query costs more than it saves for the few rows of one account.
  options: "-c jit=off",
  // No single query or forgotten transaction may keep a connection from everyone else.
  statement_timeout: 20_000,
  idle_in_transaction_session_timeout: 60_000,
});

// Without a listener, a lost idle connection (e.g. a database restart) would end the process.
pool.on("error", (error) => {
  console.error(JSON.stringify({ level: "error", source: "zeitlotse", timestamp: new Date().toISOString(), message: "Datenbankverbindung verloren: " + error.message }));
});
