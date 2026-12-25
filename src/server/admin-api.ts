import { headers } from "next/headers";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { auth, pool } from "@/lib/auth";
import { ApiError, NO_STORE, serverError } from "@/server/api";
import { confirmPassword } from "@/server/reauth";
import { readJson } from "@/server/request-body";
import { isTrustedRequestOrigin } from "@/server/security";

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

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });
const failure = (userId: string, request: Request, error: unknown, message: string) =>
  error instanceof ApiError ? json({ error: error.message }, error.status) : serverError(userId, request, error, message);

export function adminReadRoute(failed: string, handler: (context: { userId: string; query: URLSearchParams }) => Promise<unknown>) {
  return async (request: Request): Promise<Response> => {
    const admin = await requireAdminApi();
    if (!admin) return json({ error: "Admin-Berechtigung erforderlich." }, 403);
    try { return json(await handler({ userId: admin.userId, query: new URL(request.url).searchParams })); }
    catch (error) { return failure(admin.userId, request, error, failed); }
  };
}

/** Origin, admin role, validation and the current password: a stolen session alone changes nothing. */
export function adminWriteRoute<S extends z.ZodType<{ currentPassword: string }>>(options: { schema: S; invalid: string; failed: string }, handler: (context: { userId: string; value: z.infer<S> }) => Promise<unknown>) {
  return async (request: Request): Promise<Response> => {
    if (!isTrustedRequestOrigin(request)) return json({ error: "Ungültiger Request-Ursprung." }, 403);
    const admin = await requireAdminApi();
    if (!admin) return json({ error: "Admin-Berechtigung erforderlich." }, 403);
    const parsed = options.schema.safeParse(await readJson(request));
    if (!parsed.success) return json({ error: options.invalid }, 400);
    const confirmation = await confirmPassword(admin.userId, parsed.data.currentPassword);
    if (confirmation === "blocked") return json({ error: "Zu viele falsche Passworteingaben. Versuche es in 15 Minuten erneut." }, 429);
    if (confirmation === "invalid") return json({ error: "Das aktuelle Passwort ist falsch." }, 403);
    try { return json(await handler({ userId: admin.userId, value: parsed.data })); }
    catch (error) { return failure(admin.userId, request, error, options.failed); }
  };
}
