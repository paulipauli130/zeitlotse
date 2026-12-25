import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { PoolClient } from "pg";
import { auth, pool } from "@/lib/auth";

/** One change at a time, so that two administrators cannot remove each other and leave none. */
export const lockAdminChanges = (client: PoolClient) => client.query("SELECT pg_advisory_xact_lock(hashtext('zeitlotse.admin_users'))");

export async function requireAdmin() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const result = await pool.query("SELECT role FROM app_users WHERE id = $1", [session.user.id]);
  if (result.rows[0]?.role !== "admin") redirect("/");
  return { session, userId: session.user.id };
}

export async function isAdmin(userId: string): Promise<boolean> {
  const result = await pool.query("SELECT role = 'admin' AS is_admin FROM app_users WHERE id = $1", [userId]);
  return Boolean(result.rows[0]?.is_admin);
}
