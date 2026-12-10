import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth, pool } from "@/lib/auth";

export const runtime = "nodejs";
const schema = z.object({
  name: z.string().trim().min(2).max(100),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  mondayMinutes: z.number().int().min(0).max(1440),
  tuesdayMinutes: z.number().int().min(0).max(1440),
  wednesdayMinutes: z.number().int().min(0).max(1440),
  thursdayMinutes: z.number().int().min(0).max(1440),
  fridayMinutes: z.number().int().min(0).max(1440),
  saturdayMinutes: z.number().int().min(0).max(1440),
  sundayMinutes: z.number().int().min(0).max(1440),
});

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const result = await pool.query("SELECT * FROM work_schedules WHERE user_id = $1 ORDER BY valid_from DESC", [session.user.id]);
  return NextResponse.json(result.rows, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Sollzeitangaben.", details: parsed.error.flatten() }, { status: 400 });
  const value = parsed.data;
  if (value.validUntil && value.validUntil <= value.validFrom) return NextResponse.json({ error: "Das Enddatum muss nach dem Startdatum liegen." }, { status: 400 });

  const conflict = await pool.query(
    "SELECT id FROM work_schedules WHERE user_id = $1 AND valid_from < COALESCE($3::date, 'infinity'::date) AND COALESCE(valid_until, 'infinity'::date) > $2::date LIMIT 1",
    [session.user.id, value.validFrom, value.validUntil || null],
  );
  if (conflict.rowCount) return NextResponse.json({ error: "Der Gültigkeitszeitraum überschneidet sich mit einem vorhandenen Arbeitszeitmodell." }, { status: 409 });

  const result = await pool.query(
    `INSERT INTO work_schedules
      (user_id, name, valid_from, valid_until, monday_minutes, tuesday_minutes, wednesday_minutes, thursday_minutes, friday_minutes, saturday_minutes, sunday_minutes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [session.user.id, value.name, value.validFrom, value.validUntil || null, value.mondayMinutes, value.tuesdayMinutes, value.wednesdayMinutes, value.thursdayMinutes, value.fridayMinutes, value.saturdayMinutes, value.sundayMinutes],
  );
  return NextResponse.json(result.rows[0], { status: 201 });
}
