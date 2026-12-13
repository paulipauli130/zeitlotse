import { headers } from "next/headers";
import { auth, pool } from "@/lib/auth";

export async function requireAdminApi(): Promise<{ userId: string } | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const result = await pool.query(
    "SELECT role FROM app_users WHERE id = $1",
    [session.user.id],
  );
  if (result.rows[0]?.role !== "admin") return null;
  return { userId: session.user.id };
}
