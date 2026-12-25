import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth, pool } from "@/lib/auth";
import { isTrustedRequestOrigin } from "@/server/security";
import { readJson } from "@/server/request-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.union([z.object({ id: z.string().min(1).max(100) }), z.object({ allOthers: z.literal(true) })]);

/** Lists signed-in devices without exposing session tokens to the browser. */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const result = await pool.query(
    "SELECT id, created_at, updated_at, user_agent, id = $2 AS current FROM session WHERE user_id = $1 AND expires_at > now() ORDER BY updated_at DESC",
    [session.user.id, session.session.id],
  );
  return NextResponse.json(result.rows, { headers: { "Cache-Control": "no-store, private" } });
}

export async function DELETE(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Sitzung." }, { status: 400 });
  const id = "id" in parsed.data ? parsed.data.id : null;
  const result = await pool.query(
    "DELETE FROM session WHERE user_id = $1 AND id <> $2 AND ($3::text IS NULL OR id = $3)",
    [session.user.id, session.session.id, id],
  );
  if (id && !result.rowCount) return NextResponse.json({ error: "Sitzung nicht gefunden." }, { status: 404 });
  return NextResponse.json({ success: true, revoked: result.rowCount });
}
