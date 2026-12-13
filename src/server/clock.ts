import { pool } from "@/lib/auth";
import { assertWorkdaysOpen } from "@/domain/workday/guards";

export type ClockAction = "clock_in" | "clock_out" | "break_start" | "break_end";

export async function applyClockAction(userId: string, action: ClockAction, idempotencyKey: string, occurredAt?: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      "INSERT INTO api_idempotency (user_id, idempotency_key, operation) VALUES ($1, $2, $3) ON CONFLICT (user_id, idempotency_key) DO NOTHING RETURNING idempotency_key",
      [userId, idempotencyKey, action],
    );
    if (inserted.rowCount === 0) {
      const previous = await client.query(
        "SELECT operation, response FROM api_idempotency WHERE user_id = $1 AND idempotency_key = $2 FOR UPDATE",
        [userId, idempotencyKey],
      );
      const record = previous.rows[0];
      if (!record || record.operation !== action || !record.response) throw new Error("IDEMPOTENCY_CONFLICT");
      await client.query("COMMIT");
      return record.response;
    }

    const now = occurredAt ? new Date(occurredAt) : new Date();
    if (!Number.isFinite(now.getTime()) || now.getUTCSeconds() !== 0 || now.getUTCMilliseconds() !== 0) throw new Error("INVALID_TIMESTAMP");
    const realNow = Date.now();
    if (now.getTime() > realNow + 60_000 || now.getTime() < realNow - 7 * 24 * 60 * 60 * 1000) throw new Error("TIMESTAMP_OUT_OF_RANGE");
    const tzResult = await client.query("SELECT timezone FROM app_users WHERE id = $1 FOR UPDATE", [userId]);
    const timezone = tzResult.rows[0]?.timezone as string | undefined;
    if (!timezone) throw new Error("USER_NOT_FOUND");

    const dayResult = await client.query(
      `INSERT INTO workdays (user_id, local_date, target_minutes, schedule_id)
       SELECT $1, d.local_date,
         COALESCE(CASE EXTRACT(ISODOW FROM d.local_date)
           WHEN 1 THEN s.monday_minutes WHEN 2 THEN s.tuesday_minutes
           WHEN 3 THEN s.wednesday_minutes WHEN 4 THEN s.thursday_minutes
           WHEN 5 THEN s.friday_minutes WHEN 6 THEN s.saturday_minutes WHEN 7 THEN s.sunday_minutes
         END, 0), s.id
       FROM (SELECT ($2::timestamptz AT TIME ZONE $3)::date AS local_date) d
       LEFT JOIN LATERAL (
         SELECT * FROM work_schedules WHERE user_id = $1 AND valid_from <= d.local_date
           AND (valid_until IS NULL OR valid_until > d.local_date)
         ORDER BY valid_from DESC LIMIT 1
       ) s ON true
       ON CONFLICT (user_id, local_date) DO NOTHING
       RETURNING id`,
      [userId, now, timezone],
    );
    const workdayResult = dayResult.rowCount
      ? dayResult
      : await client.query(
          "SELECT id FROM workdays WHERE user_id = $1 AND local_date = ($2::timestamptz AT TIME ZONE $3)::date",
          [userId, now, timezone],
        );
    const currentWorkdayId = workdayResult.rows[0]?.id as string | undefined;
    if (!currentWorkdayId) throw new Error("WORKDAY_NOT_FOUND");

    const openWork = await client.query(
      "SELECT id, workday_id, starts_at FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND ends_at IS NULL FOR UPDATE",
      [userId],
    );
    const openBreak = await client.query(
      "SELECT id, starts_at, workday_id FROM time_entries WHERE user_id = $1 AND entry_type = 'break' AND ends_at IS NULL FOR UPDATE",
      [userId],
    );

    const affectedWorkdayIds = [...new Set([
      currentWorkdayId,
      openWork.rows[0]?.workday_id as string | undefined,
      openBreak.rows[0]?.workday_id as string | undefined,
    ].filter((id): id is string => Boolean(id)))];
    const affectedWorkdays = await client.query(
      "SELECT id, status FROM workdays WHERE user_id = $1 AND id = ANY($2::uuid[]) FOR UPDATE",
      [userId, affectedWorkdayIds],
    );
    if (affectedWorkdays.rowCount !== affectedWorkdayIds.length) throw new Error("DAY_CLOSED");
    assertWorkdaysOpen(affectedWorkdays.rows.map((day) => day.status));

    let entryId: string | null = null;
    if (action === "clock_in") {
      if (openWork.rowCount) throw new Error("ALREADY_CLOCKED_IN");
      const latest = await client.query("SELECT MAX(ends_at) AS latest_end FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND ends_at IS NOT NULL", [userId]);
      if (latest.rows[0]?.latest_end && now.getTime() < new Date(latest.rows[0].latest_end).getTime()) throw new Error("EVENT_OUT_OF_ORDER");
      const overlap = await client.query(
        "SELECT 1 FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND starts_at <= $2 AND (ends_at IS NULL OR ends_at > $2) LIMIT 1",
        [userId, now],
      );
      if (overlap.rowCount) throw new Error("WORK_INTERVAL_OVERLAP");
      const result = await client.query(
        "INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, source, idempotency_key) VALUES ($1, $2, 'work', $3, 'web', $4) RETURNING id",
        [userId, currentWorkdayId, now, idempotencyKey],
      );
      entryId = result.rows[0].id as string;
    } else if (action === "clock_out") {
      if (!openWork.rowCount) throw new Error("NOT_CLOCKED_IN");
      if (now.getTime() <= new Date(openWork.rows[0].starts_at).getTime()) throw new Error("INVALID_INTERVAL_ORDER");
      if (openBreak.rowCount) throw new Error("BREAK_STILL_OPEN");
      const overlap = await client.query("SELECT 1 FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND id <> $2 AND starts_at < $3 AND ends_at > $4 LIMIT 1", [userId, openWork.rows[0].id, now, openWork.rows[0].starts_at]);
      if (overlap.rowCount) throw new Error("WORK_INTERVAL_OVERLAP");
      const result = await client.query("UPDATE time_entries SET ends_at = $2, updated_at = $2 WHERE id = $1 RETURNING id", [openWork.rows[0].id, now]);
      entryId = result.rows[0].id as string;
    } else if (action === "break_start") {
      if (!openWork.rowCount) throw new Error("NOT_CLOCKED_IN");
      if (now.getTime() <= new Date(openWork.rows[0].starts_at).getTime()) throw new Error("INVALID_INTERVAL_ORDER");
      if (openBreak.rowCount) throw new Error("BREAK_ALREADY_OPEN");
      const result = await client.query(
        "INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, source, idempotency_key) VALUES ($1, $2, 'break', $3, 'web', $4) RETURNING id",
        [userId, openWork.rows[0].workday_id, now, idempotencyKey],
      );
      entryId = result.rows[0].id as string;
    } else {
      if (!openBreak.rowCount) throw new Error("NO_OPEN_BREAK");
      if (now.getTime() <= new Date(openBreak.rows[0].starts_at).getTime()) throw new Error("INVALID_INTERVAL_ORDER");
      const result = await client.query("UPDATE time_entries SET ends_at = $2, updated_at = $2 WHERE id = $1 RETURNING id", [openBreak.rows[0].id, now]);
      entryId = result.rows[0].id as string;
    }

    const response = { success: true, action, entryId, timestamp: now.toISOString() };
    await client.query("UPDATE api_idempotency SET response = $3::jsonb WHERE user_id = $1 AND idempotency_key = $2", [userId, idempotencyKey, JSON.stringify(response)]);
    await client.query("COMMIT");
    return response;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getClockSnapshot(userId: string) {
  const result = await pool.query(
    `SELECT
       (SELECT row_to_json(w) FROM (SELECT id, starts_at FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND ends_at IS NULL LIMIT 1) w) AS open_work,
       (SELECT row_to_json(b) FROM (SELECT id, starts_at FROM time_entries WHERE user_id = $1 AND entry_type = 'break' AND ends_at IS NULL LIMIT 1) b) AS open_break,
       (SELECT GREATEST(0, FLOOR(COALESCE(EXTRACT(EPOCH FROM (now() - w.starts_at)) / 60
         - COALESCE((SELECT SUM(EXTRACT(EPOCH FROM (COALESCE(b.ends_at, now()) - b.starts_at)) / 60)
           FROM time_entries b WHERE b.user_id = $1 AND b.entry_type = 'break' AND b.starts_at >= w.starts_at), 0), 0))::int)
         FROM time_entries w WHERE w.user_id = $1 AND w.entry_type = 'work' AND w.ends_at IS NULL LIMIT 1) AS live_work_minutes,
       (SELECT timezone FROM app_users WHERE id = $1) AS timezone,
       (SELECT COALESCE(SUM(amount_minutes), 0)::int FROM ledger_entries WHERE user_id = $1) AS balance_minutes,
       (SELECT json_agg(row_to_json(e)) FROM (SELECT id, entry_type, starts_at, ends_at, note FROM time_entries WHERE user_id = $1 ORDER BY starts_at DESC LIMIT 10) e) AS recent_entries`,
    [userId],
  );
  return result.rows[0];
}
