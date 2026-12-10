import type { PoolClient } from "pg";

export async function ensureWorkday(client: PoolClient, userId: string, localDate: string) {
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
    [userId, localDate],
  );
}
