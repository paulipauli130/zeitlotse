import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth, pool } from "@/lib/auth";

export const runtime = "nodejs";
const schema = z.object({
  weekday: z.number().int().min(1).max(7),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  creditMinutes: z.number().int().min(0).max(1440).default(480),
});

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const result = await pool.query("SELECT * FROM school_day_templates WHERE user_id = $1 ORDER BY weekday, valid_from DESC", [session.user.id]);
  return NextResponse.json(result.rows, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Vorlage.", details: parsed.error.flatten() }, { status: 400 });
  const v = parsed.data;
  if (v.validUntil && v.validUntil <= v.validFrom) return NextResponse.json({ error: "Das Enddatum muss nach dem Startdatum liegen." }, { status: 400 });
  const overlap = await pool.query(
    "SELECT 1 FROM school_day_templates WHERE user_id = $1 AND weekday = $2 AND active = true AND valid_from < COALESCE($4::date, 'infinity'::date) AND COALESCE(valid_until, 'infinity'::date) > $3::date LIMIT 1",
    [session.user.id, v.weekday, v.validFrom, v.validUntil || null],
  );
  if (overlap.rowCount) return NextResponse.json({ error: "Für diesen Wochentag existiert bereits eine überlappende Vorlage." }, { status: 409 });
  const result = await pool.query(
    "INSERT INTO school_day_templates (user_id, weekday, valid_from, valid_until, credit_minutes) VALUES ($1,$2,$3,$4,$5) RETURNING *",
    [session.user.id, v.weekday, v.validFrom, v.validUntil || null, v.creditMinutes],
  );
  return NextResponse.json(result.rows[0], { status: 201 });
}
