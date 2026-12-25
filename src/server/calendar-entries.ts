import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { eachDay, entryKinds, freePeriods, isoWeekday } from "@/domain/calendar/entries";
import { daysBetween } from "@/domain/time/calendar";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError } from "@/server/api";
import { ensureWorkday } from "@/server/workdays";

export const calendarEntrySchema = z.object({
  kind: z.enum(entryKinds),
  startsOn: calendarDateSchema,
  endsOn: calendarDateSchema,
  description: z.string().trim().max(200).nullable().optional(),
  /** Only for a single day of vacation. */
  halfDay: z.boolean().optional(),
  // Only for school and standby: ISO weekdays used within a longer period, and the minutes per day.
  weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7).optional(),
  creditMinutes: z.number().int().min(0).max(1440).optional(),
  durationMinutes: z.number().int().min(1).max(1440).optional(),
});
type NewEntry = z.infer<typeof calendarEntrySchema> & { idempotencyKey: string };
export type EntryResult = { repeated: boolean; dates: string[]; skipped: Array<{ date: string; reason: string }> };

/** Days of the period that cannot take an entry of this kind, with the reason. */
async function occupiedDays(client: PoolClient, userId: string, entry: NewEntry): Promise<EntryResult["skipped"]> {
  if (entry.kind === "standby") {
    // Standby without credit does not change the figures of a day, so closed days may take it.
    return (await client.query(
      `SELECT day::date AS date, CASE WHEN s.id IS NOT NULL THEN 'standby' ELSE 'closed' END AS reason
       FROM generate_series($2::date, $3::date, interval '1 day') AS day
       LEFT JOIN standby_days s ON s.user_id = $1 AND s.local_date = day::date
       LEFT JOIN workdays w ON w.user_id = $1 AND w.local_date = day::date AND w.status = 'closed' AND $4::integer > 0
       WHERE s.id IS NOT NULL OR w.id IS NOT NULL ORDER BY day`,
      [userId, entry.startsOn, entry.endsOn, entry.creditMinutes ?? 0],
    )).rows;
  }
  return (await client.query(
    `SELECT day::date AS date,
       CASE WHEN w.id IS NOT NULL THEN 'closed' WHEN s.id IS NOT NULL THEN 'school' ELSE a.absence_type END AS reason
     FROM generate_series($2::date, $3::date, interval '1 day') AS day
     LEFT JOIN workdays w ON w.user_id = $1 AND w.local_date = day::date AND w.status = 'closed'
     -- A cancelled school day only blocks another school day, because there is one record per date.
     LEFT JOIN school_days s ON s.user_id = $1 AND s.local_date = day::date AND (s.status <> 'cancelled' OR $4 = 'school')
     LEFT JOIN LATERAL (
       SELECT absence_type FROM absences
       WHERE user_id = $1 AND status = 'confirmed' AND starts_on <= day::date AND ends_on >= day::date LIMIT 1
     ) a ON true
     WHERE w.id IS NOT NULL OR s.id IS NOT NULL OR a.absence_type IS NOT NULL
     ORDER BY day`,
    [userId, entry.startsOn, entry.endsOn, entry.kind],
  )).rows;
}

/** Adds an entry to all free days of its period. The first record keeps the idempotency key. */
export async function addCalendarEntry(client: PoolClient, userId: string, entry: NewEntry): Promise<EntryResult> {
  const { kind, startsOn, endsOn, idempotencyKey } = entry;
  if (endsOn < startsOn) throw new ApiError("Das Enddatum liegt vor dem Startdatum.", 400);
  if (daysBetween(startsOn, endsOn) > 366) throw new ApiError("Ein Eintrag darf höchstens 367 Kalendertage umfassen.", 400);
  if (entry.halfDay && (kind !== "vacation" || startsOn !== endsOn)) throw new ApiError("Halbtags geht nur bei einem einzelnen Urlaubstag.", 400);
  const credit = entry.creditMinutes ?? (kind === "school" ? 480 : 0);
  if (kind === "standby" && !entry.durationMinutes) throw new ApiError("Bitte die Stunden der Bereitschaft angeben.", 400);
  if (kind === "standby" && credit > entry.durationMinutes!) throw new ApiError("Es können nicht mehr Stunden angerechnet werden, als die Bereitschaft dauert.", 400);

  const repeated = await client.query(
    `SELECT 1 FROM absences WHERE user_id = $1 AND idempotency_key = $2
     UNION ALL SELECT 1 FROM school_days WHERE user_id = $1 AND idempotency_key = $2
     UNION ALL SELECT 1 FROM standby_days WHERE user_id = $1 AND idempotency_key = $2`,
    [userId, idempotencyKey],
  );
  if (repeated.rowCount) return { repeated: true, dates: [], skipped: [] };

  let skipped = await occupiedDays(client, userId, entry);
  const taken = new Set(skipped.map((day) => day.date));
  let dates: string[];

  if (kind === "school" || kind === "standby") {
    const usual = kind === "standby" || startsOn === endsOn ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5];
    const wanted = new Set(entry.weekdays ?? usual);
    const matches = eachDay(startsOn, endsOn).filter((date) => wanted.has(isoWeekday(date)));
    if (!matches.length) throw new ApiError("Im Zeitraum liegt keiner der gewählten Wochentage.", 400);
    skipped = skipped.filter((day) => matches.includes(day.date));
    dates = matches.filter((date) => !taken.has(date));
    for (const [index, date] of dates.entries()) {
      const key = index ? randomUUID() : idempotencyKey;
      if (kind === "standby") {
        await client.query(
          "INSERT INTO standby_days (user_id, local_date, duration_minutes, credit_minutes, description, idempotency_key) VALUES ($1, $2, $3, $4, $5, $6)",
          [userId, date, entry.durationMinutes, credit, entry.description || null, key],
        );
      } else {
        await client.query(
          `INSERT INTO school_days (user_id, local_date, status, credit_minutes, idempotency_key)
           SELECT $1, $2::date, CASE WHEN $2::date <= (now() AT TIME ZONE timezone)::date THEN 'attended' ELSE 'scheduled' END, $3, $4 FROM app_users WHERE id = $1`,
          [userId, date, credit, key],
        );
      }
    }
  } else {
    const periods = freePeriods(startsOn, endsOn, taken);
    dates = periods.flatMap((period) => eachDay(period.startsOn, period.endsOn));
    for (const [index, period] of periods.entries()) {
      await client.query(
        "INSERT INTO absences (user_id, absence_type, starts_on, ends_on, description, idempotency_key, half_day) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        [userId, kind, period.startsOn, period.endsOn, entry.description || null, index ? randomUUID() : idempotencyKey, entry.halfDay ?? false],
      );
    }
  }
  // Standby without credit is only a note and must not leave a day that has to be closed.
  if (kind !== "standby" || credit > 0) for (const date of dates) await ensureWorkday(client, userId, date);
  return { repeated: false, dates, skipped };
}
