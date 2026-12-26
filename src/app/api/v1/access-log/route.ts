import { pool } from "@/lib/auth";
import { readRoute } from "@/server/api";

export const runtime = "nodejs";

/** What others looked at or changed in the own account. The same view on one day is counted, not repeated. */
export const GET = readRoute("Zugriffe konnten nicht geladen werden.", async ({ userId }) =>
  (await pool.query(
    `SELECT action, entity_type AS area, actor, day, "from", "to", reason, count(*)::int AS count, max(created_at) AS at
     FROM (
       SELECT a.action, a.entity_type, a.reason, a.created_at, a.details->>'actorName' AS actor, (a.created_at AT TIME ZONE u.timezone)::date AS viewed_on,
         COALESCE(a.details->>'localDate', left(a.details->>'startsAt', 10)) AS day,
         COALESCE(a.details->>'from', a.details->>'startsOn', a.details->>'validFrom') AS "from", COALESCE(a.details->>'to', a.details->>'endsOn') AS "to",
         -- A change is always listed on its own.
         CASE WHEN a.action = 'employer.viewed' THEN NULL ELSE a.id END AS single
       FROM audit_events a JOIN app_users u ON u.id = a.user_id
       WHERE a.user_id = $1 AND a.details ? 'actorName' AND a.action NOT LIKE 'admin.%'
     ) events
     GROUP BY action, entity_type, actor, day, "from", "to", reason, viewed_on, single
     ORDER BY at DESC LIMIT 300`,
    [userId],
  )).rows);
