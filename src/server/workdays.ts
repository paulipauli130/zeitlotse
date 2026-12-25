import type { Pool, PoolClient } from "pg";
import { ApiError } from "@/server/api";

type Queryable = Pool | PoolClient;

export type DayFigures = {
  localDate: string;
  scheduleId: string | null;
  /** Hours of the work schedule; null when none is valid on that day. */
  scheduledMinutes: number | null;
  /** Decides whether the day counts, e.g. as vacation: a closed day keeps its hours when the schedule changes later. */
  countedMinutes: number | null;
  /** The schedule's hours, except on unpaid leave: then only what was worked counts, so nothing is owed. */
  targetMinutes: number | null;
  workedMinutes: number;
  creditMinutes: number;
  hasWork: boolean;
  hasCredit: boolean;
  hasOpenEntry: boolean;
};

/**
 * The one place that calculates a day: target, work minus breaks, and credits. Work is cut at local
 * midnight, and overlapping breaks count once because they are merged before being subtracted.
 * A flex day earns no credit, so its target is taken from the flextime account. Standby adds only the
 * credited part of its hours and may coincide with work or an absence. Unpaid leave lowers the target.
 * Half a day of vacation credits half the target, so the other half is still to be worked.
 */
export async function calculateDays(db: Queryable, userId: string, from: string, to: string): Promise<DayFigures[]> {
  const result = await db.query(
    `WITH days AS (
       SELECT d::date AS local_date,
         tstzrange(d::date::timestamp AT TIME ZONE u.timezone, (d::date + 1)::timestamp AT TIME ZONE u.timezone) AS span,
         -- No entry can reach into the day from further back, so each day reads only the entries around it.
         (d::date - 1)::timestamp AT TIME ZONE u.timezone
           - (SELECT COALESCE(max(COALESCE(ends_at, now()) - starts_at), '0') FROM time_entries WHERE user_id = $1) AS since
       FROM app_users u, generate_series($2::date, $3::date, interval '1 day') AS d
       WHERE u.id = $1
     ), work AS (
       SELECT day.local_date, bool_or(e.ends_at IS NULL) AS has_open,
         count(*) FILTER (WHERE e.entry_type = 'work' AND e.ends_at IS NOT NULL) > 0 AS has_work,
         (COALESCE(range_agg(tstzrange(e.starts_at, e.ends_at)) FILTER (WHERE e.entry_type = 'work' AND e.ends_at IS NOT NULL), '{}')
          - COALESCE(range_agg(tstzrange(e.starts_at, e.ends_at)) FILTER (WHERE e.entry_type = 'break' AND e.ends_at IS NOT NULL), '{}'))
          * tstzmultirange(day.span) AS intervals
       FROM days day 
       JOIN time_entries e ON e.user_id = $1 AND e.entry_type IN ('work', 'break')
         AND e.starts_at > day.since
         AND e.starts_at < upper(day.span) AND COALESCE(e.ends_at, GREATEST(now(), e.starts_at + interval '1 minute')) > lower(day.span)
       GROUP BY day.local_date, day.span
     )
     SELECT day.local_date, s.id AS schedule_id, s.target_minutes,
       COALESCE((SELECT sum(EXTRACT(EPOCH FROM upper(part) - lower(part)) / 60) FROM unnest(w.intervals) AS part), 0)::int AS worked_minutes,
       COALESCE(school.credit_minutes, CASE WHEN absence.absence_type NOT IN ('flex_day', 'leave_unpaid') THEN COALESCE(absence.partial_credit_minutes, CASE WHEN absence.half_day THEN (s.target_minutes + 1) / 2 ELSE s.target_minutes END, 0) END, 0)::int + COALESCE(standby.credit_minutes, 0) AS credit_minutes,
       (school.id IS NULL AND absence.absence_type IS NOT DISTINCT FROM 'leave_unpaid') AS unpaid,
       closed.target_minutes AS closed_minutes,
       COALESCE(w.has_work, false) AS has_work, COALESCE(w.has_open, false) AS has_open,
       (school.id IS NOT NULL OR absence.id IS NOT NULL OR standby.credit_minutes > 0) AS has_credit
     FROM days day
     LEFT JOIN work w ON w.local_date = day.local_date
     LEFT JOIN LATERAL (
       SELECT id, CASE EXTRACT(ISODOW FROM day.local_date)
         WHEN 1 THEN monday_minutes WHEN 2 THEN tuesday_minutes WHEN 3 THEN wednesday_minutes
         WHEN 4 THEN thursday_minutes WHEN 5 THEN friday_minutes WHEN 6 THEN saturday_minutes
         ELSE sunday_minutes END AS target_minutes
       FROM work_schedules
       WHERE user_id = $1 AND valid_from <= day.local_date AND (valid_until IS NULL OR valid_until > day.local_date)
       ORDER BY valid_from DESC LIMIT 1
     ) s ON true
     LEFT JOIN school_days school ON school.user_id = $1 AND school.local_date = day.local_date AND school.status <> 'cancelled'
     LEFT JOIN LATERAL (
       SELECT id, absence_type, partial_credit_minutes, half_day FROM absences
       WHERE user_id = $1 AND status = 'confirmed' AND starts_on <= day.local_date AND ends_on >= day.local_date
       ORDER BY created_at LIMIT 1
     ) absence ON true
     LEFT JOIN workdays closed ON closed.user_id = $1 AND closed.local_date = day.local_date AND closed.status = 'closed'
     LEFT JOIN standby_days standby ON standby.user_id = $1 AND standby.local_date = day.local_date
     ORDER BY day.local_date`,
    [userId, from, to],
  );
  return result.rows.map((row) => ({
    localDate: row.local_date,
    scheduleId: row.schedule_id,
    scheduledMinutes: row.target_minutes,
    // Closing a day of unpaid leave stores the lowered target, which says nothing about its hours.
    countedMinutes: row.unpaid ? row.target_minutes : row.closed_minutes ?? row.target_minutes,
    targetMinutes: row.unpaid && row.target_minutes !== null ? Math.min(row.target_minutes, row.worked_minutes) : row.target_minutes,
    workedMinutes: row.worked_minutes,
    creditMinutes: row.credit_minutes,
    hasWork: row.has_work,
    hasCredit: row.has_credit,
    hasOpenEntry: row.has_open,
  }));
}

export type TodayProgress = { today: string; working: boolean; onBreak: boolean; liveMinutes: number; /** Work needed to reach today's target; null when nothing is owed. */ neededMinutes: number | null };

/** Today including the running booking. */
export async function loadTodayProgress(db: Queryable, userId: string): Promise<TodayProgress> {
  const row = (await db.query(
    `SELECT (now() AT TIME ZONE u.timezone)::date AS today,
       EXISTS (SELECT 1 FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND ends_at IS NULL) AS working,
       EXISTS (SELECT 1 FROM time_entries WHERE user_id = $1 AND entry_type = 'break' AND ends_at IS NULL) AS on_break,
       (SELECT COALESCE(sum(EXTRACT(EPOCH FROM upper(part) - lower(part)) / 60), 0)::int FROM unnest((
         SELECT COALESCE(range_agg(span) FILTER (WHERE entry_type = 'work'), '{}') - COALESCE(range_agg(span) FILTER (WHERE entry_type = 'break'), '{}')
         FROM (
           SELECT entry_type, tstzrange(starts_at, GREATEST(starts_at, COALESCE(ends_at, date_trunc('minute', now()))))
             * tstzrange(date_trunc('day', now() AT TIME ZONE u.timezone) AT TIME ZONE u.timezone, NULL) AS span
           FROM time_entries WHERE user_id = $1 AND entry_type IN ('work', 'break') AND COALESCE(ends_at, now()) > now() - interval '2 days'
         ) entries
       )) AS part) AS live_minutes
     FROM app_users u WHERE u.id = $1`,
    [userId],
  )).rows[0];
  const [day] = await calculateDays(db, userId, row.today, row.today);
  const needed = day.targetMinutes === null || day.targetMinutes !== day.scheduledMinutes ? 0 : day.targetMinutes - day.creditMinutes;
  return { today: row.today, working: row.working, onBreak: row.on_break, liveMinutes: row.live_minutes, neededMinutes: needed > 0 ? needed : null };
}

/** Removes days that hold nothing any more, so that a deleted entry leaves no trace in reports or profile. */
export async function removeEmptyWorkdays(client: PoolClient, userId: string, from: string, to: string) {
  await client.query(
    `DELETE FROM workdays w WHERE w.user_id = $1 AND w.local_date BETWEEN $2::date AND $3::date AND w.status = 'open'
       AND NOT EXISTS (SELECT 1 FROM time_entries e WHERE e.user_id = $1 AND e.workday_id = w.id)
       AND NOT EXISTS (SELECT 1 FROM ledger_entries l WHERE l.user_id = $1 AND l.workday_id = w.id)
       AND NOT EXISTS (SELECT 1 FROM absences a WHERE a.user_id = $1 AND a.status <> 'cancelled' AND a.starts_on <= w.local_date AND a.ends_on >= w.local_date)
       AND NOT EXISTS (SELECT 1 FROM school_days s WHERE s.user_id = $1 AND s.status <> 'cancelled' AND s.local_date = w.local_date)
       AND NOT EXISTS (SELECT 1 FROM standby_days s WHERE s.user_id = $1 AND s.local_date = w.local_date)`,
    [userId, from, to],
  );
}

/** Creates the day if needed. The stored target is provisional; closing the day fixes the final value. */
export async function ensureWorkday(client: PoolClient, userId: string, localDate: string): Promise<{ id: string; status: "open" | "closed" }> {
  const [figures] = await calculateDays(client, userId, localDate, localDate);
  await client.query(
    "INSERT INTO workdays (user_id, local_date, target_minutes, schedule_id) VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, local_date) DO NOTHING",
    [userId, localDate, figures?.targetMinutes ?? 0, figures?.scheduleId ?? null],
  );
  const day = await client.query("SELECT id, status FROM workdays WHERE user_id = $1 AND local_date = $2 FOR UPDATE", [userId, localDate]);
  return day.rows[0];
}

/** Calendar days an interval touches in the account's time zone; an end at midnight does not count. */
export async function localDateSpan(client: PoolClient, userId: string, startsAt: Date, endsAt: Date | null): Promise<{ from: string; to: string }> {
  const result = await client.query(
    `SELECT ($2::timestamptz AT TIME ZONE timezone)::date AS from_date,
       (GREATEST($2::timestamptz, COALESCE($3::timestamptz, now()) - interval '1 microsecond') AT TIME ZONE timezone)::date AS to_date
     FROM app_users WHERE id = $1`,
    [userId, startsAt, endsAt],
  );
  return { from: result.rows[0].from_date, to: result.rows[0].to_date };
}

export async function assertDaysOpen(client: PoolClient, userId: string, from: string, to: string, message: string) {
  const closed = await client.query(
    "SELECT 1 FROM workdays WHERE user_id = $1 AND status = 'closed' AND local_date BETWEEN $2::date AND $3::date LIMIT 1",
    [userId, from, to],
  );
  if (closed.rowCount) throw new ApiError(message);
}

/**
 * Reopens the closed days of a range. The journal is append-only, so the booked amounts stay and
 * are neutralised by reversal entries. Returns the reopened dates.
 */
export async function reopenWorkdays(client: PoolClient, userId: string, from: string, to: string, reason: string): Promise<string[]> {
  const days = await client.query(
    "SELECT id, local_date, target_minutes, actual_minutes, balance_minutes FROM workdays WHERE user_id = $1 AND status = 'closed' AND local_date BETWEEN $2::date AND $3::date ORDER BY local_date FOR UPDATE",
    [userId, from, to],
  );
  for (const day of days.rows) {
    const reversed = await client.query(
      `INSERT INTO ledger_entries (user_id, workday_id, entry_type, amount_minutes, source_key, reverses_entry_id, reason)
       SELECT l.user_id, l.workday_id, 'reversal', -l.amount_minutes, 'reversal:' || l.id, l.id, $3
       FROM ledger_entries l
       WHERE l.user_id = $1 AND l.workday_id = $2 AND l.entry_type <> 'reversal'
         AND NOT EXISTS (SELECT 1 FROM ledger_entries r WHERE r.user_id = $1 AND r.reverses_entry_id = l.id)
       RETURNING amount_minutes`,
      [userId, day.id, reason],
    );
    await client.query(
      "UPDATE workdays SET status = 'open', closed_at = NULL, actual_minutes = 0, balance_minutes = 0, updated_at = now() WHERE id = $1 AND user_id = $2",
      [day.id, userId],
    );
    await client.query(
      "INSERT INTO audit_events (user_id, actor_user_id, action, entity_type, entity_id, reason, details) VALUES ($1, $1, 'workday.reopened', 'workday', $2, $3, $4::jsonb)",
      [userId, day.id, reason, JSON.stringify({
        localDate: day.local_date, targetMinutes: day.target_minutes, actualMinutes: day.actual_minutes, balanceMinutes: day.balance_minutes,
        reversedMinutes: reversed.rows.reduce((sum, row) => sum - row.amount_minutes, 0),
      })],
    );
  }
  return days.rows.map((day) => day.local_date);
}

type RemovedEntry = { id: string; entry_type: string; starts_at: Date; ends_at: Date | null };

/** Removes bookings; breaks inside removed work go with it. Closed days they touch are reopened. */
export async function removeTimeEntries(client: PoolClient, userId: string, ids: string[], reason: string): Promise<{ removed: RemovedEntry[]; reopened: string[] }> {
  const entries = await client.query(
    `SELECT e.id, e.entry_type, e.starts_at, e.ends_at FROM time_entries e
     WHERE e.user_id = $1 AND (e.id = ANY($2::uuid[]) OR (e.entry_type = 'break' AND EXISTS (
       SELECT 1 FROM time_entries w WHERE w.user_id = $1 AND w.id = ANY($2::uuid[]) AND w.entry_type = 'work'
         AND e.starts_at >= w.starts_at AND e.starts_at < COALESCE(w.ends_at, 'infinity')
     ))) ORDER BY e.starts_at FOR UPDATE`,
    [userId, ids],
  );
  const reopened: string[] = [];
  for (const entry of entries.rows) {
    const span = await localDateSpan(client, userId, entry.starts_at, entry.ends_at);
    reopened.push(...await reopenWorkdays(client, userId, span.from, span.to, reason));
  }
  await client.query("DELETE FROM time_entries WHERE user_id = $1 AND id = ANY($2::uuid[])", [userId, entries.rows.map((entry) => entry.id)]);
  return { removed: entries.rows, reopened };
}

/** Rejects a period that overlaps another confirmed absence or a school day. */
export async function assertNoDayConflict(client: PoolClient, userId: string, from: string, to: string, message: string, ignore: { absenceId?: string; schoolDays?: boolean } = {}) {
  const conflict = await client.query(
    `SELECT 1 FROM absences WHERE user_id = $1 AND status = 'confirmed' AND starts_on <= $3::date AND ends_on >= $2::date AND id IS DISTINCT FROM $4::uuid
     UNION ALL
     SELECT 1 FROM school_days WHERE NOT $5::boolean AND user_id = $1 AND status <> 'cancelled' AND local_date BETWEEN $2::date AND $3::date
     LIMIT 1`,
    [userId, from, to, ignore.absenceId ?? null, ignore.schoolDays ?? false],
  );
  if (conflict.rowCount) throw new ApiError(message);
}
