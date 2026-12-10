import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { auth, pool } from "@/lib/auth";

export const runtime = "nodejs";
const schema = z.object({
  entryType: z.enum(["work", "break"]),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  reason: z.string().trim().min(5).max(500),
  idempotencyKey: z.string().uuid(),
});

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Zeitbuchung.", details: parsed.error.flatten() }, { status: 400 });
  const value = parsed.data;
  const startsAt = new Date(value.startsAt);
  const endsAt = new Date(value.endsAt);
  if (startsAt.getTime() >= endsAt.getTime() || startsAt.getUTCSeconds() !== 0 || endsAt.getUTCSeconds() !== 0 || startsAt.getUTCMilliseconds() !== 0 || endsAt.getUTCMilliseconds() !== 0) {
    return NextResponse.json({ error: "Beginn und Ende müssen auf volle Minuten fallen; das Ende muss nach dem Beginn liegen." }, { status: 400 });
  }
  if (endsAt.getTime() > Date.now()) return NextResponse.json({ error: "Manuelle Zeitbuchungen dürfen nicht in der Zukunft enden." }, { status: 400 });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR UPDATE", [session.user.id]);
    const existing = await client.query("SELECT * FROM time_entries WHERE user_id = $1 AND idempotency_key = $2", [session.user.id, value.idempotencyKey]);
    if (existing.rowCount) {
      const row = existing.rows[0];
      if (row.entry_type !== value.entryType || new Date(row.starts_at).getTime() !== startsAt.getTime() || new Date(row.ends_at).getTime() !== endsAt.getTime()) throw new Error("IDEMPOTENCY_CONFLICT");
      await client.query("COMMIT");
      return NextResponse.json(row);
    }

    const timezoneResult = await client.query("SELECT timezone FROM app_users WHERE id = $1", [session.user.id]);
    const timezone = timezoneResult.rows[0]?.timezone as string;
    const localDateResult = await client.query("SELECT ($1::timestamptz AT TIME ZONE $2)::date AS local_date", [startsAt, timezone]);
    const localDate = localDateResult.rows[0].local_date;
    await client.query(
      `INSERT INTO workdays (user_id, local_date, target_minutes, schedule_id)
       SELECT $1, d.local_date,
         COALESCE(CASE EXTRACT(ISODOW FROM d.local_date)
           WHEN 1 THEN s.monday_minutes WHEN 2 THEN s.tuesday_minutes
           WHEN 3 THEN s.wednesday_minutes WHEN 4 THEN s.thursday_minutes
           WHEN 5 THEN s.friday_minutes WHEN 6 THEN s.saturday_minutes WHEN 7 THEN s.sunday_minutes
         END, 0), s.id
       FROM (SELECT $2::date AS local_date) d
       LEFT JOIN LATERAL (
         SELECT * FROM work_schedules WHERE user_id = $1 AND valid_from <= d.local_date
           AND (valid_until IS NULL OR valid_until > d.local_date)
         ORDER BY valid_from DESC LIMIT 1
       ) s ON true
       ON CONFLICT (user_id, local_date) DO NOTHING`,
      [session.user.id, localDate],
    );
    const workday = await client.query("SELECT id, status FROM workdays WHERE user_id = $1 AND local_date = $2 FOR UPDATE", [session.user.id, localDate]);
    if (!workday.rowCount || workday.rows[0].status !== "open") throw new Error("DAY_CLOSED");

    let workdayId = workday.rows[0].id as string;
    if (value.entryType === "work") {
      const overlap = await client.query(
        "SELECT 1 FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND starts_at < $3 AND COALESCE(ends_at, 'infinity'::timestamptz) > $2 LIMIT 1",
        [session.user.id, startsAt, endsAt],
      );
      if (overlap.rowCount) throw new Error("INTERVAL_OVERLAP");
    } else {
      const parent = await client.query(
        "SELECT id, workday_id FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND starts_at <= $2 AND COALESCE(ends_at, 'infinity'::timestamptz) >= $3 ORDER BY starts_at DESC LIMIT 1 FOR UPDATE",
        [session.user.id, startsAt, endsAt],
      );
      if (!parent.rowCount) throw new Error("BREAK_OUTSIDE_WORK");
      workdayId = parent.rows[0].workday_id as string;
      const parentDay = await client.query("SELECT status FROM workdays WHERE id = $1 FOR UPDATE", [workdayId]);
      if (parentDay.rows[0]?.status !== "open") throw new Error("DAY_CLOSED");
      const overlap = await client.query(
        "SELECT 1 FROM time_entries WHERE user_id = $1 AND entry_type = 'break' AND starts_at < $3 AND COALESCE(ends_at, 'infinity'::timestamptz) > $2 LIMIT 1",
        [session.user.id, startsAt, endsAt],
      );
      if (overlap.rowCount) throw new Error("BREAK_OVERLAP");
    }

    const result = await client.query(
      "INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, ends_at, source, idempotency_key, note) VALUES ($1,$2,$3,$4,$5,'manual',$6,$7) RETURNING *",
      [session.user.id, workdayId, value.entryType, startsAt, endsAt, value.idempotencyKey, value.reason],
    );
    await client.query(
      "INSERT INTO audit_events (user_id, actor_user_id, action, entity_type, entity_id, reason, details) VALUES ($1,$1,'time_entry.manual_created','time_entry',$2,$3,$4::jsonb)",
      [session.user.id, result.rows[0].id, value.reason, JSON.stringify({ entryType: value.entryType, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() })],
    );
    await client.query("COMMIT");
    return NextResponse.json(result.rows[0], { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, string> = {
      IDEMPOTENCY_CONFLICT: "Der Buchungsschlüssel wurde bereits für einen anderen Eintrag verwendet.",
      DAY_CLOSED: "Abgeschlossene Tage können nicht nachträglich verändert werden. Nutze dafür eine Gleitzeitkorrektur.",
      INTERVAL_OVERLAP: "Die Arbeitszeit überschneidet sich mit einer bestehenden Arbeitszeit.",
      BREAK_OUTSIDE_WORK: "Eine manuelle Pause muss vollständig innerhalb einer Arbeitszeit liegen.",
      BREAK_OVERLAP: "Die Pause überschneidet sich mit einer bestehenden Pause.",
    };
    return NextResponse.json({ error: messages[code] || "Manuelle Zeitbuchung fehlgeschlagen." }, { status: messages[code] ? 409 : 400 });
  } finally { client.release(); }
}
