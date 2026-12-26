import type { TimeFormat } from "@/lib/format";
import type { EntryKind } from "@/domain/calendar/entries";
import { pool } from "@/lib/auth";
import type { EmployerView } from "@/server/api";

export type Person = { name: string; employer: string | null; personnelNumber: string | null; timeCardNumber: string | null; timezone: string; timeFormat: TimeFormat };
export type DayDetail = {
  /** Work within the local day, e.g. ["07:00", "15:30"]. The end is null while the entry is running. */
  intervals: Array<[start: string, end: string | null]>;
  breakMinutes: number;
  kind: EntryKind | null;
  description: string | null;
  halfDay: boolean;
  note: string | null;
  /** Hours on call, whether or not they count as working time. */
  standbyMinutes: number;
};

export async function loadPerson(userId: string): Promise<Person> {
  return (await pool.query(
    `SELECT name, employer, personnel_number AS "personnelNumber", time_card_number AS "timeCardNumber", timezone, time_format AS "timeFormat" FROM app_users WHERE id = $1`,
    [userId],
  )).rows[0];
}

/** Clock times, breaks and the reason for absence of each day, for the printed time sheet. The employer gets no private texts. */
export async function loadDayDetails(userId: string, from: string, to: string, employer?: EmployerView): Promise<Map<string, DayDetail>> {
  const result = await pool.query(
    `WITH days AS (
       SELECT d::date AS local_date, u.timezone,
         tstzrange(d::date::timestamp AT TIME ZONE u.timezone, (d::date + 1)::timestamp AT TIME ZONE u.timezone) AS span,
         -- As in calculateDays: no entry can reach into the day from further back.
         (d::date - 1)::timestamp AT TIME ZONE u.timezone
           - (SELECT COALESCE(max(COALESCE(ends_at, now()) - starts_at), '0') FROM time_entries WHERE user_id = $1) AS since
       FROM app_users u, generate_series($2::date, $3::date, interval '1 day') AS d
       WHERE u.id = $1
     )
     SELECT day.local_date, work.intervals, COALESCE(breaks.minutes, 0)::int AS break_minutes,
       CASE WHEN school.id IS NOT NULL THEN 'school' ELSE absence.absence_type END AS kind, CASE WHEN $4 AND absence.description_private THEN NULL ELSE absence.description END AS description, COALESCE(absence.half_day, false) AS half_day, CASE WHEN $4 THEN NULL ELSE note.note END AS note, COALESCE(standby.duration_minutes, 0) AS standby_minutes
     FROM days day
     LEFT JOIN LATERAL (
       SELECT json_agg(json_build_array(
           to_char(GREATEST(e.starts_at, lower(day.span)) AT TIME ZONE day.timezone, 'HH24:MI'),
           CASE WHEN e.ends_at IS NULL THEN NULL WHEN e.ends_at >= upper(day.span) THEN '24:00' ELSE to_char(e.ends_at AT TIME ZONE day.timezone, 'HH24:MI') END
         ) ORDER BY e.starts_at) AS intervals,
         range_agg(tstzrange(e.starts_at, e.ends_at)) FILTER (WHERE e.ends_at IS NOT NULL) AS worked
       FROM time_entries e
       WHERE e.user_id = $1 AND e.entry_type = 'work' AND e.starts_at > day.since AND e.starts_at < upper(day.span)
         AND COALESCE(e.ends_at, GREATEST(now(), e.starts_at + interval '1 minute')) > lower(day.span)
     ) work ON true
     LEFT JOIN LATERAL (
       SELECT sum(EXTRACT(EPOCH FROM upper(part) - lower(part)) / 60) AS minutes
       FROM unnest((SELECT range_agg(tstzrange(b.starts_at, b.ends_at)) FROM time_entries b
         WHERE b.user_id = $1 AND b.entry_type = 'break' AND b.starts_at > day.since AND b.starts_at < upper(day.span) AND b.ends_at IS NOT NULL AND tstzrange(b.starts_at, b.ends_at) && day.span)
         * work.worked * tstzmultirange(day.span)) AS part
     ) breaks ON true
     LEFT JOIN school_days school ON school.user_id = $1 AND school.local_date = day.local_date AND school.status <> 'cancelled'
     LEFT JOIN LATERAL (
       SELECT absence_type, description, description_private, half_day FROM absences
       WHERE user_id = $1 AND status = 'confirmed' AND starts_on <= day.local_date AND ends_on >= day.local_date
       ORDER BY created_at LIMIT 1
     ) absence ON true
     LEFT JOIN standby_days standby ON standby.user_id = $1 AND standby.local_date = day.local_date
     LEFT JOIN day_notes note ON note.user_id = $1 AND note.local_date = day.local_date`,
    [userId, from, to, Boolean(employer)],
  );
  return new Map(result.rows.map((row) => [row.local_date as string, {
    intervals: row.intervals ?? [], breakMinutes: row.break_minutes, kind: row.kind, description: row.description, halfDay: row.half_day, note: row.note, standbyMinutes: row.standby_minutes,
  }]));
}
