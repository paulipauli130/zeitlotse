import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { auth, pool } from "@/lib/auth";
import { assertWorkdayHasCloseEvidence, assertWorkdayNotFuture } from "@/domain/workday/guards";
import { calendarDateSchema } from "@/lib/date-validation";

export const runtime = "nodejs";
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Ungültiges Kalenderdatum.");
const bodySchema = z.object({ localDate: calendarDateSchema });

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültiges Datum." }, { status: 400 });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const localDate = parsed.data.localDate;
    const user = await client.query(
      "SELECT timezone, (now() AT TIME ZONE timezone)::date::text AS local_today FROM app_users WHERE id = $1 FOR UPDATE",
      [session.user.id],
    );
    const timezone = user.rows[0]?.timezone as string | undefined;
    if (!timezone) throw new Error("USER_NOT_FOUND");
    const localToday = String(user.rows[0].local_today);
    assertWorkdayNotFuture(localDate, localToday);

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
    const day = await client.query("SELECT id, target_minutes, status FROM workdays WHERE user_id = $1 AND local_date = $2 FOR UPDATE", [session.user.id, localDate]);
    if (!day.rowCount) throw new Error("WORKDAY_NOT_FOUND");
    if (day.rows[0].status === "closed") throw new Error("ALREADY_CLOSED");

    const open = await client.query(
      "SELECT 1 FROM time_entries WHERE user_id = $1 AND ends_at IS NULL AND (starts_at AT TIME ZONE $2)::date <= $3::date LIMIT 1",
      [session.user.id, timezone, localDate],
    );
    if (open.rowCount) throw new Error("OPEN_INTERVAL");

    if (Number(day.rows[0].target_minutes) > 0) {
      const closeEvidence = await client.query(
        `SELECT (
          EXISTS (
            SELECT 1 FROM time_entries e
            WHERE e.user_id = $1 AND e.entry_type = 'work' AND e.ends_at IS NOT NULL
              AND e.starts_at < (($2::date + 1)::timestamp AT TIME ZONE $3)
              AND e.ends_at > ($2::date::timestamp AT TIME ZONE $3)
          )
          OR EXISTS (
            SELECT 1 FROM school_days s
            WHERE s.user_id = $1 AND s.local_date = $2::date AND s.status <> 'cancelled'
          )
          OR EXISTS (
            SELECT 1 FROM absences a
            WHERE a.user_id = $1 AND a.status = 'confirmed'
              AND a.starts_on <= $2::date AND a.ends_on >= $2::date
          )
        ) AS has_evidence`,
        [session.user.id, localDate, timezone],
      );
      assertWorkdayHasCloseEvidence(
        localDate,
        localToday,
        Boolean(closeEvidence.rows[0]?.has_evidence),
        Number(day.rows[0].target_minutes),
      );
    }

    const work = await client.query(
      `WITH work_segments AS (
         SELECT d.day::date AS local_date,
           GREATEST(w.starts_at, d.day::date::timestamp AT TIME ZONE $2) AS segment_start,
           LEAST(w.ends_at, (d.day::date + 1)::timestamp AT TIME ZONE $2) AS segment_end
         FROM time_entries w
         CROSS JOIN LATERAL generate_series(
           (w.starts_at AT TIME ZONE $2)::date::timestamp,
           ((w.ends_at - interval '1 microsecond') AT TIME ZONE $2)::date::timestamp,
           interval '1 day'
         ) AS d(day)
         WHERE w.user_id = $1 AND w.entry_type = 'work' AND w.ends_at IS NOT NULL
       )
       SELECT COALESCE(SUM(
         GREATEST(0, EXTRACT(EPOCH FROM (segment_end - segment_start)) / 60)
         - COALESCE((
           SELECT SUM(GREATEST(0, EXTRACT(EPOCH FROM (
             LEAST(ws.segment_end, b.ends_at) - GREATEST(ws.segment_start, b.starts_at)
           )) / 60))
           FROM time_entries b
           WHERE b.user_id = $1 AND b.entry_type = 'break' AND b.ends_at IS NOT NULL
             AND b.starts_at < ws.segment_end AND b.ends_at > ws.segment_start
         ), 0)
       ), 0)::int AS minutes
       FROM work_segments ws WHERE ws.local_date = $3::date`,
      [session.user.id, timezone, localDate],
    );
    const credit = await client.query(
      `SELECT CASE
        WHEN sd.credit_minutes IS NOT NULL THEN sd.credit_minutes
        WHEN a.id IS NOT NULL THEN COALESCE(a.partial_credit_minutes, $3::int)
        ELSE 0 END::int AS credit_minutes
       FROM (SELECT $2::date AS local_date) d
       LEFT JOIN LATERAL (
         SELECT credit_minutes FROM school_days
         WHERE user_id = $1 AND local_date = d.local_date AND status <> 'cancelled' LIMIT 1
       ) sd ON true
       LEFT JOIN LATERAL (
         SELECT id, partial_credit_minutes FROM absences
         WHERE user_id = $1 AND status = 'confirmed'
           AND starts_on <= d.local_date AND ends_on >= d.local_date
         ORDER BY created_at LIMIT 1
       ) a ON sd.credit_minutes IS NULL`,
      [session.user.id, localDate, day.rows[0].target_minutes],
    );
    const actualMinutes = Number(work.rows[0]?.minutes || 0) + Number(credit.rows[0]?.credit_minutes || 0);
    const targetMinutes = Number(day.rows[0].target_minutes);
    const balanceMinutes = actualMinutes - targetMinutes;
    await client.query("UPDATE workdays SET actual_minutes = $2, balance_minutes = $3, status = 'closed', closed_at = now(), updated_at = now() WHERE id = $1", [day.rows[0].id, actualMinutes, balanceMinutes]);
    await client.query(
      "INSERT INTO ledger_entries (user_id, workday_id, entry_type, amount_minutes, source_key) VALUES ($1, $2, 'daily_balance', $3, $4)",
      [session.user.id, day.rows[0].id, balanceMinutes, "daily:" + localDate],
    );
    await client.query("COMMIT");
    return NextResponse.json({ success: true, localDate, actualMinutes, targetMinutes, balanceMinutes });
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "UNKNOWN";
    const messages: Record<string, string> = {
      USER_NOT_FOUND: "Benutzerkonto nicht gefunden.",
      WORKDAY_NOT_FOUND: "Für diesen Tag existiert noch kein Arbeitstag.",
      ALREADY_CLOSED: "Dieser Arbeitstag wurde bereits abgeschlossen.",
      FUTURE_WORKDAY: "Ein zukünftiger Arbeitstag kann noch nicht abgeschlossen werden.",
      DAY_NOT_STARTED: "Für heute gibt es noch keine abgeschlossene Arbeitszeit oder Zeitgutschrift. Erfasse zuerst Arbeitszeit, Berufsschule oder Abwesenheit.",
      OPEN_INTERVAL: "Es gibt noch eine offene Arbeits- oder Pausenbuchung.",
    };
    return NextResponse.json({ error: messages[code] || "Tagesabschluss fehlgeschlagen." }, { status: code === "FUTURE_WORKDAY" ? 400 : 409 });
  } finally {
    client.release();
  }
}
