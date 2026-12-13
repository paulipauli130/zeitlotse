import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { auth, pool } from "@/lib/auth";
import { calendarDateSchema } from "@/lib/date-validation";

export const runtime = "nodejs";
const schema = z.object({
  weekday: z.number().int().min(1).max(7),
  validFrom: calendarDateSchema,
  validUntil: calendarDateSchema.nullable().optional(),
  creditMinutes: z.number().int().min(0).max(1440).default(480),
});

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const result = await pool.query("SELECT * FROM school_day_templates WHERE user_id = $1 ORDER BY weekday, valid_from DESC", [session.user.id]);
  return NextResponse.json(result.rows, { headers: { "Cache-Control": "no-store, private" } });
}

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Vorlage.", details: parsed.error.flatten() }, { status: 400 });
  const value = parsed.data;
  if (value.validUntil && value.validUntil <= value.validFrom) return NextResponse.json({ error: "Das Enddatum muss nach dem Startdatum liegen." }, { status: 400 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR UPDATE", [session.user.id]);
    const overlap = await client.query(
      "SELECT 1 FROM school_day_templates WHERE user_id = $1 AND weekday = $2 AND active = true AND valid_from < COALESCE($4::date, 'infinity'::date) AND COALESCE(valid_until, 'infinity'::date) > $3::date LIMIT 1",
      [session.user.id, value.weekday, value.validFrom, value.validUntil || null],
    );
    if (overlap.rowCount) throw new Error("TEMPLATE_OVERLAP");
    const result = await client.query(
      "INSERT INTO school_day_templates (user_id, weekday, valid_from, valid_until, credit_minutes) VALUES ($1,$2,$3,$4,$5) RETURNING *",
      [session.user.id, value.weekday, value.validFrom, value.validUntil || null, value.creditMinutes],
    );
    await client.query("COMMIT");
    return NextResponse.json(result.rows[0], { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: code === "TEMPLATE_OVERLAP" ? "Für diesen Wochentag existiert bereits eine überlappende Vorlage." : "Vorlage konnte nicht gespeichert werden." }, { status: code === "TEMPLATE_OVERLAP" ? 409 : 400 });
  } finally { client.release(); }
}
