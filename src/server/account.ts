import { pool } from "@/lib/db-pool";

/** Pages pass this to their client component, so dates do not depend on the browser's time zone. */
export async function getAccountTimezone(userId: string): Promise<string> {
  return (await pool.query("SELECT timezone FROM app_users WHERE id = $1", [userId])).rows[0]?.timezone ?? "Europe/Berlin";
}
