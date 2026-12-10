import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { auth, pool } from "@/lib/auth";

export const runtime = "nodejs";
const schema = z.object({ timezone: z.string().min(1).max(100) });

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const result = await pool.query("SELECT id, name, email, timezone, created_at FROM app_users WHERE id = $1", [session.user.id]);
  return NextResponse.json(result.rows[0] || null, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Zeitzone." }, { status: 400 });
  try {
    new Intl.DateTimeFormat("de-DE", { timeZone: parsed.data.timezone });
  } catch {
    return NextResponse.json({ error: "Diese IANA-Zeitzone ist nicht gültig." }, { status: 400 });
  }
  await pool.query("UPDATE app_users SET timezone = $2, updated_at = now() WHERE id = $1", [session.user.id, parsed.data.timezone]);
  return NextResponse.json({ success: true, timezone: parsed.data.timezone });
}
