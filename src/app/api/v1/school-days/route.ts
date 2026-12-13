import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { auth, pool } from "@/lib/auth";
import { ensureWorkday } from "@/server/workdays";
import { calendarDateSchema } from "@/lib/date-validation";

export const runtime = "nodejs";
const schema = z.object({
  localDate: calendarDateSchema,
  status: z.enum(["scheduled", "attended", "cancelled"]),
  creditMinutes: z.number().int().min(0).max(1440).optional(),
  idempotencyKey: z.string().uuid(),
});

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const result = await pool.query("SELECT * FROM school_days WHERE user_id = $1 ORDER BY local_date DESC", [session.user.id]);
  return NextResponse.json(result.rows, { headers: { "Cache-Control": "no-store, private" } });
}


const updateSchema = z.object({
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["scheduled", "attended", "cancelled"]),
  creditMinutes: z.number().int().min(0).max(1440).optional(),
});

export async function PATCH(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültiger Berufsschultag." }, { status: 400 });
  const value = parsed.data;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR UPDATE", [session.user.id]);
    const day = await client.query("SELECT * FROM school_days WHERE user_id = $1 AND local_date = $2 FOR UPDATE", [session.user.id, value.localDate]);
    if (!day.rowCount) throw new Error("NOT_FOUND");
    const workday = await client.query("SELECT status FROM workdays WHERE user_id = $1 AND local_date = $2 FOR UPDATE", [session.user.id, value.localDate]);
    if (workday.rows[0]?.status === "closed") throw new Error("DAY_CLOSED");
    if (value.status !== "cancelled") {
      const absence = await client.query("SELECT 1 FROM absences WHERE user_id = $1 AND status = 'confirmed' AND starts_on <= $2::date AND ends_on >= $2::date LIMIT 1", [session.user.id, value.localDate]);
      if (absence.rowCount) throw new Error("ABSENCE_CONFLICT");
    }
    let previousCredit = Number(day.rows[0].credit_minutes);
    if (day.rows[0].status === "cancelled" && value.status !== "cancelled") {
      if (day.rows[0].template_id) {
        const template = await client.query("SELECT credit_minutes FROM school_day_templates WHERE id = $1", [day.rows[0].template_id]);
        previousCredit = Number(template.rows[0]?.credit_minutes ?? 480);
      } else previousCredit = 480;
    }
    const credit = value.status === "cancelled" ? 0 : (value.creditMinutes ?? previousCredit);
    const updated = await client.query("UPDATE school_days SET status = $3, credit_minutes = $4, updated_at = now() WHERE id = $1 AND user_id = $2 RETURNING *", [day.rows[0].id, session.user.id, value.status, credit]);
    await client.query(
      "INSERT INTO audit_events (user_id, actor_user_id, action, entity_type, entity_id, details) VALUES ($1,$1,'school_day.updated','school_day',$2,$3::jsonb)",
      [session.user.id, day.rows[0].id, JSON.stringify({ status: value.status, creditMinutes: credit })],
    );
    await client.query("COMMIT");
    return NextResponse.json(updated.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, string> = {
      NOT_FOUND: "Berufsschultag nicht gefunden.",
      DAY_CLOSED: "Ein abgeschlossener Tag kann nicht verändert werden. Nutze eine Gleitzeitkorrektur.",
      ABSENCE_CONFLICT: "Für diesen Tag ist eine Abwesenheit eingetragen.",
    };
    return NextResponse.json({ error: messages[code] || "Berufsschultag konnte nicht geändert werden." }, { status: code === "NOT_FOUND" ? 404 : 409 });
  } finally { client.release(); }
}

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültiger Berufsschultag.", details: parsed.error.flatten() }, { status: 400 });
  const value = parsed.data;
  const credit = value.status === "cancelled" ? 0 : (value.creditMinutes ?? 480);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR UPDATE", [session.user.id]);
    const existingKey = await client.query("SELECT * FROM school_days WHERE user_id = $1 AND idempotency_key = $2", [session.user.id, value.idempotencyKey]);
    if (existingKey.rowCount) {
      const row = existingKey.rows[0];
      if (row.local_date !== value.localDate || row.status !== value.status || Number(row.credit_minutes) !== credit) throw new Error("IDEMPOTENCY_CONFLICT");
      await client.query("COMMIT");
      return NextResponse.json(row);
    }
    const workday = await client.query(
      "SELECT status FROM workdays WHERE user_id = $1 AND local_date = $2 FOR UPDATE",
      [session.user.id, value.localDate],
    );
    if (workday.rows[0]?.status === "closed") throw new Error("DAY_CLOSED");

    const conflict = await client.query(
      "SELECT 1 FROM absences WHERE user_id = $1 AND status = 'confirmed' AND starts_on <= $2::date AND ends_on >= $2::date LIMIT 1",
      [session.user.id, value.localDate],
    );
    if (conflict.rowCount) throw new Error("DATE_CONFLICT");
    const result = await client.query(
      "INSERT INTO school_days (user_id, local_date, status, credit_minutes, idempotency_key) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id, local_date) DO NOTHING RETURNING *",
      [session.user.id, value.localDate, value.status, credit, value.idempotencyKey],
    );
    if (!result.rowCount) throw new Error("DATE_EXISTS");
    await ensureWorkday(client, session.user.id, value.localDate);
    await client.query("COMMIT");
    return NextResponse.json(result.rows[0], { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, string> = {
      DATE_CONFLICT: "Für diesen Tag ist bereits eine Abwesenheit hinterlegt.",
      DAY_CLOSED: "Dieser Arbeitstag ist bereits abgeschlossen und kann nicht mehr geändert werden.",
      DATE_EXISTS: "Für diesen Tag existiert bereits ein Berufsschuleintrag.",
      IDEMPOTENCY_CONFLICT: "Der Buchungsschlüssel wurde bereits für einen anderen Berufsschultag verwendet.",
    };
    return NextResponse.json({ error: messages[code] || "Berufsschultag konnte nicht gespeichert werden." }, { status: code === "DATE_CONFLICT" || code === "DATE_EXISTS" || code === "IDEMPOTENCY_CONFLICT" || code === "DAY_CLOSED" ? 409 : 400 });
  } finally { client.release(); }
}
