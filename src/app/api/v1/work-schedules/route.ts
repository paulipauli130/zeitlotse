import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { calendarDateSchema } from "@/lib/date-validation";
import { isTrustedRequestOrigin } from "@/server/security";
import { auth, pool } from "@/lib/auth";

export const runtime = "nodejs";
const schema = z.object({
  name: z.string().trim().min(2).max(100),
  validFrom: calendarDateSchema,
  validUntil: calendarDateSchema.nullable().optional(),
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
  return NextResponse.json(result.rows, { headers: { "Cache-Control": "no-store, private" } });
}

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Sollzeitangaben.", details: parsed.error.flatten() }, { status: 400 });
  const value = parsed.data;
  if (value.validUntil && value.validUntil <= value.validFrom) return NextResponse.json({ error: "Das Enddatum muss nach dem Startdatum liegen." }, { status: 400 });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR UPDATE", [session.user.id]);
    const futureConflict = await client.query(
      "SELECT id FROM work_schedules WHERE user_id = $1 AND valid_from >= $2::date AND valid_from < COALESCE($3::date, 'infinity'::date) LIMIT 1",
      [session.user.id, value.validFrom, value.validUntil || null],
    );
    if (futureConflict.rowCount) throw new Error("SCHEDULE_OVERLAP");
    await client.query(
      "UPDATE work_schedules SET valid_until = $2 WHERE user_id = $1 AND valid_from < $2::date AND (valid_until IS NULL OR valid_until > $2::date)",
      [session.user.id, value.validFrom],
    );
    const result = await client.query(
      `INSERT INTO work_schedules
        (user_id, name, valid_from, valid_until, monday_minutes, tuesday_minutes, wednesday_minutes, thursday_minutes, friday_minutes, saturday_minutes, sunday_minutes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [session.user.id, value.name, value.validFrom, value.validUntil || null, value.mondayMinutes, value.tuesdayMinutes, value.wednesdayMinutes, value.thursdayMinutes, value.fridayMinutes, value.saturdayMinutes, value.sundayMinutes],
    );
    await client.query("COMMIT");
    return NextResponse.json(result.rows[0], { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: code === "SCHEDULE_OVERLAP" ? "Der Gültigkeitszeitraum überschneidet sich mit einem vorhandenen Arbeitszeitmodell." : "Arbeitszeitmodell konnte nicht gespeichert werden." }, { status: code === "SCHEDULE_OVERLAP" ? 409 : 400 });
  } finally { client.release(); }
}
