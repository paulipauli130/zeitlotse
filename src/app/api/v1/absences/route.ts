import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { readJson } from "@/server/request-body";
import { auth, pool } from "@/lib/auth";
import { ensureWorkday } from "@/server/workdays";
import { calendarDateSchema } from "@/lib/date-validation";

export const runtime = "nodejs";
const schema = z.object({
  absenceType: z.enum(["vacation", "sickness", "public_holiday"]),
  description: z.string().trim().max(200).nullable().optional(),
  startsOn: calendarDateSchema,
  endsOn: calendarDateSchema,
  partialCreditMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  idempotencyKey: z.string().uuid(),
});

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const result = await pool.query("SELECT * FROM absences WHERE user_id = $1 ORDER BY starts_on DESC", [session.user.id]);
  return NextResponse.json(result.rows, { headers: { "Cache-Control": "no-store, private" } });
}


const cancelSchema = z.object({ id: z.string().uuid(), absenceType: z.enum(["vacation", "sickness", "public_holiday"]).optional(), startsOn: calendarDateSchema.optional(), endsOn: calendarDateSchema.optional(), description: z.string().trim().max(200).nullable().optional() });

export async function PATCH(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = cancelSchema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Abwesenheit." }, { status: 400 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR UPDATE", [session.user.id]);
    const absence = await client.query("SELECT * FROM absences WHERE user_id = $1 AND id = $2 FOR UPDATE", [session.user.id, parsed.data.id]);
    if (!absence.rowCount) throw new Error("NOT_FOUND");
    if (absence.rows[0].status === "cancelled") {
      await client.query("COMMIT");
      return NextResponse.json(absence.rows[0]);
    }
    const isEdit = parsed.data.startsOn !== undefined || parsed.data.endsOn !== undefined || parsed.data.absenceType !== undefined || parsed.data.description !== undefined;
    if (isEdit) {
      const startsOn = parsed.data.startsOn ?? String(absence.rows[0].starts_on).slice(0, 10);
      const endsOn = parsed.data.endsOn ?? String(absence.rows[0].ends_on).slice(0, 10);
      if (endsOn < startsOn) throw new Error("INVALID_RANGE");
      const closedDays = await client.query("SELECT 1 FROM workdays WHERE user_id=$1 AND status='closed' AND local_date BETWEEN $2::date AND $3::date LIMIT 1", [session.user.id, startsOn, endsOn]);
      if (closedDays.rowCount) throw new Error("DAY_CLOSED");
      const conflict = await client.query(
        "SELECT 1 FROM absences WHERE user_id=$1 AND id<>$4 AND status='confirmed' AND starts_on <= $3::date AND ends_on >= $2::date UNION ALL SELECT 1 FROM school_days WHERE user_id=$1 AND status<>'cancelled' AND local_date BETWEEN $2::date AND $3::date LIMIT 1",
        [session.user.id, startsOn, endsOn, parsed.data.id],
      );
      if (conflict.rowCount) throw new Error("DATE_CONFLICT");
      const updated = await client.query(
        "UPDATE absences SET absence_type=COALESCE($3,absence_type), starts_on=$4, ends_on=$5, description=CASE WHEN $6::boolean THEN $7 ELSE description END WHERE id=$1 AND user_id=$2 RETURNING *",
        [parsed.data.id, session.user.id, parsed.data.absenceType ?? null, startsOn, endsOn, parsed.data.description !== undefined, parsed.data.description ?? null],
      );
      await client.query("INSERT INTO audit_events(user_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$1,'absence.updated','absence',$2,$3::jsonb)", [session.user.id, parsed.data.id, JSON.stringify({ startsOn, endsOn, absenceType: parsed.data.absenceType ?? absence.rows[0].absence_type })]);
      await client.query("COMMIT");
      return NextResponse.json(updated.rows[0]);
    }
    const closed = await client.query(
      "SELECT 1 FROM workdays WHERE user_id = $1 AND status = 'closed' AND local_date BETWEEN $2::date AND $3::date LIMIT 1",
      [session.user.id, absence.rows[0].starts_on, absence.rows[0].ends_on],
    );
    if (closed.rowCount) throw new Error("DAY_CLOSED");
    const updated = await client.query("UPDATE absences SET status = 'cancelled' WHERE user_id = $1 AND id = $2 RETURNING *", [session.user.id, parsed.data.id]);
    await client.query(
      "INSERT INTO audit_events (user_id, actor_user_id, action, entity_type, entity_id, details) VALUES ($1,$1,'absence.cancelled','absence',$2,$3::jsonb)",
      [session.user.id, parsed.data.id, JSON.stringify({ absenceType: absence.rows[0].absence_type })],
    );
    await client.query("COMMIT");
    return NextResponse.json(updated.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, string> = {
      NOT_FOUND: "Abwesenheit nicht gefunden.",
      INVALID_RANGE: "Das Enddatum liegt vor dem Startdatum.",
      DATE_CONFLICT: "Der Zeitraum überschneidet sich mit einer anderen Abwesenheit oder Berufsschule.",
      DAY_CLOSED: "Mindestens ein Tag ist bereits abgeschlossen. Korrigiere das Gleitzeitkonto über die Auswertungen.",
    };
    return NextResponse.json({ error: messages[code] || "Abwesenheit konnte nicht storniert werden." }, { status: code === "NOT_FOUND" ? 404 : 409 });
  } finally { client.release(); }
}

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Abwesenheit.", details: parsed.error.flatten() }, { status: 400 });
  const value = parsed.data;
  if (value.endsOn < value.startsOn) return NextResponse.json({ error: "Das Enddatum liegt vor dem Startdatum." }, { status: 400 });
  const daysApart = (Date.parse(value.endsOn + "T00:00:00Z") - Date.parse(value.startsOn + "T00:00:00Z")) / 86_400_000;
  if (daysApart > 366) return NextResponse.json({ error: "Eine Abwesenheit darf höchstens 367 Kalendertage umfassen." }, { status: 400 });
  if (value.partialCreditMinutes != null && value.startsOn !== value.endsOn) {
    return NextResponse.json({ error: "Eine Teilgutschrift ist nur für einen einzelnen Abwesenheitstag zulässig." }, { status: 400 });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR UPDATE", [session.user.id]);
    const existingKey = await client.query("SELECT * FROM absences WHERE user_id = $1 AND idempotency_key = $2", [session.user.id, value.idempotencyKey]);
    if (existingKey.rowCount) {
      const row = existingKey.rows[0];
      if (row.absence_type !== value.absenceType || row.starts_on !== value.startsOn || row.ends_on !== value.endsOn || row.partial_credit_minutes !== (value.partialCreditMinutes ?? null)) throw new Error("IDEMPOTENCY_CONFLICT");
      await client.query("COMMIT");
      return NextResponse.json(row);
    }
    if (value.partialCreditMinutes != null) {
      const target = await client.query(
        `SELECT COALESCE(CASE EXTRACT(ISODOW FROM $2::date)
          WHEN 1 THEN monday_minutes WHEN 2 THEN tuesday_minutes
          WHEN 3 THEN wednesday_minutes WHEN 4 THEN thursday_minutes
          WHEN 5 THEN friday_minutes WHEN 6 THEN saturday_minutes WHEN 7 THEN sunday_minutes
        END, 0)::int AS target_minutes
        FROM work_schedules WHERE user_id = $1 AND valid_from <= $2::date
          AND (valid_until IS NULL OR valid_until > $2::date)
        ORDER BY valid_from DESC LIMIT 1 FOR UPDATE`,
        [session.user.id, value.startsOn],
      );
      const targetMinutes = Number(target.rows[0]?.target_minutes || 0);
      if (value.partialCreditMinutes > targetMinutes) throw new Error("PARTIAL_CREDIT_TOO_HIGH");
    }

    const closedDay = await client.query(
      "SELECT local_date FROM workdays WHERE user_id = $1 AND status = 'closed' AND local_date BETWEEN $2::date AND $3::date ORDER BY local_date LIMIT 1 FOR UPDATE",
      [session.user.id, value.startsOn, value.endsOn],
    );
    if (closedDay.rowCount) throw new Error("DAY_CLOSED");

    const overlap = await client.query(
      "SELECT 1 FROM absences WHERE user_id = $1 AND status = 'confirmed' AND starts_on <= $3::date AND ends_on >= $2::date UNION ALL SELECT 1 FROM school_days WHERE user_id = $1 AND status <> 'cancelled' AND local_date BETWEEN $2::date AND $3::date LIMIT 1",
      [session.user.id, value.startsOn, value.endsOn],
    );
    if (overlap.rowCount) throw new Error("DATE_CONFLICT");
    const inserted = await client.query(
      "INSERT INTO absences (user_id, absence_type, starts_on, ends_on, partial_credit_minutes, description, idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (user_id, idempotency_key) DO NOTHING RETURNING *",
      [session.user.id, value.absenceType, value.startsOn, value.endsOn, value.partialCreditMinutes ?? null, value.description ?? null, value.idempotencyKey],
    );
    if (!inserted.rowCount) {
      const existing = await client.query("SELECT * FROM absences WHERE user_id = $1 AND idempotency_key = $2", [session.user.id, value.idempotencyKey]);
      await client.query("COMMIT");
      return NextResponse.json(existing.rows[0]);
    }
    const dates = await client.query(
      "SELECT day::date AS local_date FROM generate_series($1::date, $2::date, interval '1 day') AS days(day)",
      [value.startsOn, value.endsOn],
    );
    for (const day of dates.rows) await ensureWorkday(client, session.user.id, day.local_date);
    await client.query("COMMIT");
    return NextResponse.json(inserted.rows[0], { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: code === "PARTIAL_CREDIT_TOO_HIGH" ? "Die Teilgutschrift darf die tägliche Sollzeit nicht überschreiten." : code === "DAY_CLOSED" ? "Der Zeitraum enthält mindestens einen bereits abgeschlossenen Arbeitstag." : code === "DATE_CONFLICT" ? "Der Zeitraum überschneidet sich mit einer bestehenden Abwesenheit oder Berufsschule." : "Abwesenheit konnte nicht gespeichert werden." }, { status: code === "DATE_CONFLICT" || code === "IDEMPOTENCY_CONFLICT" || code === "DAY_CLOSED" ? 409 : 400 });
  } finally { client.release(); }
}

export async function DELETE(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = z.object({ id: z.string().uuid() }).safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Abwesenheits-ID." }, { status: 400 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const absence = await client.query("SELECT * FROM absences WHERE user_id=$1 AND id=$2 FOR UPDATE", [session.user.id, parsed.data.id]);
    if (!absence.rowCount) throw new Error("NOT_FOUND");
    const startsOn = String(absence.rows[0].starts_on).slice(0, 10);
    const endsOn = String(absence.rows[0].ends_on).slice(0, 10);
    const days = await client.query("SELECT id FROM workdays WHERE user_id=$1 AND local_date BETWEEN $2::date AND $3::date FOR UPDATE", [session.user.id, startsOn, endsOn]);
    for (const day of days.rows) {
      await client.query("WITH doomed AS (SELECT id FROM ledger_entries WHERE user_id=$1 AND workday_id=$2) UPDATE ledger_entries SET reverses_entry_id=NULL WHERE user_id=$1 AND (workday_id=$2 OR reverses_entry_id IN (SELECT id FROM doomed))", [session.user.id, day.id]);
      await client.query("DELETE FROM ledger_entries WHERE user_id=$1 AND workday_id=$2", [session.user.id, day.id]);
    }
    await client.query("UPDATE workdays SET status='open', closed_at=NULL, actual_minutes=0, balance_minutes=0, updated_at=now() WHERE user_id=$1 AND local_date BETWEEN $2::date AND $3::date", [session.user.id, startsOn, endsOn]);
    await client.query("DELETE FROM absences WHERE user_id=$1 AND id=$2", [session.user.id, parsed.data.id]);
    await client.query("INSERT INTO audit_events(user_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$1,'absence.deleted','absence',$2,$3::jsonb)", [session.user.id, parsed.data.id, JSON.stringify({ startsOn, endsOn, absenceType: absence.rows[0].absence_type })]);
    await client.query("COMMIT");
    return NextResponse.json({ success: true });
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: code === "NOT_FOUND" ? "Abwesenheit nicht gefunden." : "Abwesenheit konnte nicht gelöscht werden." }, { status: code === "NOT_FOUND" ? 404 : 400 });
  } finally { client.release(); }
}
