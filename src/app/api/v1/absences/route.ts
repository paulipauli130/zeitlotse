import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth, pool } from "@/lib/auth";

export const runtime = "nodejs";
const schema = z.object({
  absenceType: z.enum(["vacation", "sickness", "public_holiday"]),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  partialCreditMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  idempotencyKey: z.string().uuid(),
});

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const result = await pool.query("SELECT * FROM absences WHERE user_id = $1 ORDER BY starts_on DESC", [session.user.id]);
  return NextResponse.json(result.rows, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Abwesenheit.", details: parsed.error.flatten() }, { status: 400 });
  const value = parsed.data;
  if (value.endsOn < value.startsOn) return NextResponse.json({ error: "Das Enddatum liegt vor dem Startdatum." }, { status: 400 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const overlap = await client.query(
      "SELECT 1 FROM absences WHERE user_id = $1 AND status = 'confirmed' AND starts_on <= $3::date AND ends_on >= $2::date UNION ALL SELECT 1 FROM school_days WHERE user_id = $1 AND status <> 'cancelled' AND local_date BETWEEN $2::date AND $3::date LIMIT 1",
      [session.user.id, value.startsOn, value.endsOn],
    );
    if (overlap.rowCount) throw new Error("DATE_CONFLICT");
    const inserted = await client.query(
      "INSERT INTO absences (user_id, absence_type, starts_on, ends_on, partial_credit_minutes, idempotency_key) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (user_id, idempotency_key) DO NOTHING RETURNING *",
      [session.user.id, value.absenceType, value.startsOn, value.endsOn, value.partialCreditMinutes ?? null, value.idempotencyKey],
    );
    if (!inserted.rowCount) {
      const existing = await client.query("SELECT * FROM absences WHERE user_id = $1 AND idempotency_key = $2", [session.user.id, value.idempotencyKey]);
      await client.query("COMMIT");
      return NextResponse.json(existing.rows[0]);
    }
    await client.query("COMMIT");
    return NextResponse.json(inserted.rows[0], { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: code === "DATE_CONFLICT" ? "Der Zeitraum überschneidet sich mit einer bestehenden Abwesenheit oder Berufsschule." : "Abwesenheit konnte nicht gespeichert werden." }, { status: code === "DATE_CONFLICT" ? 409 : 400 });
  } finally { client.release(); }
}
