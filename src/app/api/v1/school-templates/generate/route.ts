import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth, pool } from "@/lib/auth";

export const runtime = "nodejs";
const schema = z.object({
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || parsed.data.endsOn < parsed.data.startsOn) return NextResponse.json({ error: "Ungültiger Zeitraum." }, { status: 400 });
  const result = await pool.query(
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
     ON CONFLICT (user_id, local_date) DO NOTHING
     RETURNING id`,
    [session.user.id, parsed.data.startsOn, parsed.data.endsOn],
  );
  return NextResponse.json({ created: result.rowCount || 0 });
}
