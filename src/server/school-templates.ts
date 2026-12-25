import type { PoolClient } from "pg";
import { z } from "zod";
import { daysBetween } from "@/domain/time/calendar";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit } from "@/server/api";
import { ensureWorkday } from "@/server/workdays";

export const templateFields = z.object({
  weekday: z.number().int().min(1).max(7),
  validFrom: calendarDateSchema,
  validUntil: calendarDateSchema.nullable().optional(),
  creditMinutes: z.number().int().min(0).max(1440).default(480),
});

export async function checkTemplate(client: PoolClient, userId: string, value: z.infer<typeof templateFields>, id: string | null) {
  if (value.validUntil && value.validUntil <= value.validFrom) throw new ApiError("Das Enddatum muss nach dem Startdatum liegen.", 400);
  const overlap = await client.query(
    `SELECT 1 FROM school_day_templates WHERE user_id = $1 AND id IS DISTINCT FROM $2::uuid AND active AND weekday = $3
       AND valid_from < COALESCE($5::date, 'infinity') AND COALESCE(valid_until, 'infinity') > $4::date LIMIT 1`,
    [userId, id, value.weekday, value.validFrom, value.validUntil ?? null],
  );
  if (overlap.rowCount) throw new ApiError("Für diesen Wochentag existiert bereits eine überlappende Vorlage.");
}

export async function createTemplate(client: PoolClient, userId: string, value: z.infer<typeof templateFields>) {
  await checkTemplate(client, userId, value, null);
  const created = (await client.query(
    "INSERT INTO school_day_templates (user_id, weekday, valid_from, valid_until, credit_minutes) VALUES ($1, $2, $3, $4, $5) RETURNING *",
    [userId, value.weekday, value.validFrom, value.validUntil ?? null, value.creditMinutes],
  )).rows[0];
  await audit(client, userId, { action: "school_template.created", entityType: "school_template", entityId: created.id, details: value });
  return created;
}

/** Turns the templates into single days; days already taken or closed stay as they are. */
export async function generateSchoolDays(client: PoolClient, userId: string, value: { startsOn: string; endsOn: string }): Promise<number> {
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
  return result.rowCount ?? 0;
}
