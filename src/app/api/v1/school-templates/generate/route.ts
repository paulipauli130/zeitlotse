import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { auth, pool } from "@/lib/auth";
import { ensureWorkday } from "@/server/workdays";

export const runtime = "nodejs";
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => { const date = new Date(value + "T00:00:00.000Z"); return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value; }, "Ungültiges Kalenderdatum.");
const schema = z.object({ startsOn: calendarDate, endsOn: calendarDate });

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || parsed.data.endsOn < parsed.data.startsOn) return NextResponse.json({ error: "Ungültiger Zeitraum." }, { status: 400 });
  const rangeDays = (Date.parse(parsed.data.endsOn + "T00:00:00Z") - Date.parse(parsed.data.startsOn + "T00:00:00Z")) / 86_400_000;
  if (rangeDays > 366) return NextResponse.json({ error: "Vorlagen dürfen höchstens für 367 Kalendertage auf einmal erzeugt werden." }, { status: 400 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR UPDATE", [session.user.id]);
    const result = await client.query(
      `INSERT INTO school_days (user_id, local_date, status, credit_minutes, template_id, idempotency_key)
       SELECT $1, days.day::date, 'scheduled', t.credit_minutes, t.id, gen_random_uuid()
       FROM generate_series($2::date, $3::date, interval '1 day') AS days(day)
       JOIN school_day_templates t ON t.user_id = $1 AND t.active = true
         AND t.weekday = EXTRACT(ISODOW FROM days.day)::int
         AND t.valid_from <= days.day::date
         AND (t.valid_until IS NULL OR t.valid_until > days.day::date)
       WHERE NOT EXISTS (
         SELECT 1 FROM absences a WHERE a.user_id = $1 AND a.status = 'confirmed'
           AND a.starts_on <= days.day::date AND a.ends_on >= days.day::date
       )
       AND NOT EXISTS (
         SELECT 1 FROM workdays w WHERE w.user_id = $1
           AND w.local_date = days.day::date AND w.status = 'closed'
       )
       ON CONFLICT (user_id, local_date) DO NOTHING
       RETURNING id, local_date`,
      [session.user.id, parsed.data.startsOn, parsed.data.endsOn],
    );
    for (const row of result.rows) await ensureWorkday(client, session.user.id, row.local_date);
    await client.query("COMMIT");
    return NextResponse.json({ created: result.rowCount || 0 });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json({ error: "Berufsschultage konnten nicht erzeugt werden." }, { status: 400 });
  } finally { client.release(); }
}
