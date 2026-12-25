import { z } from "zod";
import { daysBetween } from "@/domain/time/calendar";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit, writeRoute } from "@/server/api";
import { ensureWorkday } from "@/server/workdays";

export const runtime = "nodejs";

const schema = z.object({ startsOn: calendarDateSchema, endsOn: calendarDateSchema }).refine((value) => value.endsOn >= value.startsOn);

export const POST = writeRoute({ schema, invalid: "Ungültiger Zeitraum.", failed: "Berufsschultage konnten nicht erzeugt werden." }, async ({ client, userId, value }) => {
  if (daysBetween(value.startsOn, value.endsOn) > 366) throw new ApiError("Vorlagen dürfen höchstens für 367 Kalendertage auf einmal erzeugt werden.", 400);
  const result = await client.query(
    `INSERT INTO school_days (user_id, local_date, status, credit_minutes, template_id, idempotency_key)
     SELECT $1, days.day::date, 'scheduled', t.credit_minutes, t.id, gen_random_uuid()
     FROM generate_series($2::date, $3::date, interval '1 day') AS days(day)
     JOIN school_day_templates t ON t.user_id = $1 AND t.active
       AND t.weekday = EXTRACT(ISODOW FROM days.day)::int
       AND t.valid_from <= days.day::date
       AND (t.valid_until IS NULL OR t.valid_until > days.day::date)
     WHERE NOT EXISTS (
       SELECT 1 FROM absences a WHERE a.user_id = $1 AND a.status = 'confirmed'
         AND a.starts_on <= days.day::date AND a.ends_on >= days.day::date
     )
     AND NOT EXISTS (
       SELECT 1 FROM workdays w WHERE w.user_id = $1 AND w.local_date = days.day::date AND w.status = 'closed'
     )
     ON CONFLICT (user_id, local_date) DO NOTHING
     RETURNING local_date`,
    [userId, value.startsOn, value.endsOn],
  );
  for (const row of result.rows) await ensureWorkday(client, userId, row.local_date);
  await audit(client, userId, { action: "school_days.generated", entityType: "school_day", details: { ...value, created: result.rowCount } });
  return { body: { created: result.rowCount ?? 0 } };
});
