import { pool } from "@/lib/db-pool";

/**
 * Only names known to both PostgreSQL and the runtime. Offsets such as "+02:00" pass Intl, but
 * PostgreSQL reads them with the opposite sign and would book times on the wrong day.
 */
export async function isKnownTimezone(name: string): Promise<boolean> {
  try { new Intl.DateTimeFormat("de-DE", { timeZone: name }); } catch { return false; }
  return Boolean((await pool.query("SELECT 1 FROM pg_timezone_names WHERE name = $1", [name])).rowCount);
}
