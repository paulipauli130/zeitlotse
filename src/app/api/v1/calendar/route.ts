import { randomUUID } from "node:crypto";
import { z } from "zod";
import { absenceKinds, eachDay, freePeriods, isoWeekday } from "@/domain/calendar/entries";
import { daysBetween } from "@/domain/time/calendar";
import { pool } from "@/lib/auth";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit, readRoute, writeRoute } from "@/server/api";
import { calculateDays, ensureWorkday } from "@/server/workdays";

export const runtime = "nodejs";

const rangeSchema = z.object({ from: calendarDateSchema, to: calendarDateSchema }).refine((value) => value.to >= value.from);
const createSchema = z.object({
  kind: z.enum([...absenceKinds, "school"]),
  startsOn: calendarDateSchema,
  endsOn: calendarDateSchema,
  description: z.string().trim().max(200).nullable().optional(),
  // Only for vocational school: ISO weekdays used within a longer period, and the credit per day.
  weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7).optional(),
  creditMinutes: z.number().int().min(0).max(1440).optional(),
  idempotencyKey: z.string().uuid(),
});

/** Everything the calendar page shows: absences and school days as one list, plus the state of each day. */
export const GET = readRoute("Kalender konnte nicht geladen werden.", async ({ userId, query }) => {
  const range = rangeSchema.safeParse({ from: query.get("from"), to: query.get("to") });
  if (!range.success) throw new ApiError("Bitte einen gültigen Zeitraum mit from und to angeben.", 400);
  const { from, to } = range.data;
  if (daysBetween(from, to) > 400) throw new ApiError("Der Kalenderzeitraum darf höchstens 401 Tage umfassen.", 400);
  const [entries, closed, figures] = await Promise.all([
    pool.query(
      `SELECT id, absence_type AS kind, starts_on AS "startsOn", ends_on AS "endsOn", description, partial_credit_minutes AS "creditMinutes", status
         FROM absences WHERE user_id = $1 AND starts_on <= $3::date AND ends_on >= $2::date
       UNION ALL
       SELECT id, 'school', local_date, local_date, NULL, credit_minutes, status
         FROM school_days WHERE user_id = $1 AND local_date BETWEEN $2::date AND $3::date
       ORDER BY 3, 2`,
      [userId, from, to],
    ),
    pool.query("SELECT local_date FROM workdays WHERE user_id = $1 AND status = 'closed' AND local_date BETWEEN $2::date AND $3::date", [userId, from, to]),
    calculateDays(pool, userId, from, to),
  ]);
  const closedDates = new Set(closed.rows.map((row) => row.local_date as string));
  return {
    entries: entries.rows,
    days: figures.map((day) => ({ date: day.localDate, targetMinutes: day.targetMinutes, closed: closedDates.has(day.localDate) })),
  };
});

/** Enters a period and leaves days alone that are already taken, e.g. holidays within a vacation. */
export const POST = writeRoute({ schema: createSchema, invalid: "Ungültiger Kalendereintrag.", failed: "Eintrag konnte nicht gespeichert werden." }, async ({ client, userId, value }) => {
  const { kind, startsOn, endsOn, idempotencyKey } = value;
  if (endsOn < startsOn) throw new ApiError("Das Enddatum liegt vor dem Startdatum.", 400);
  if (daysBetween(startsOn, endsOn) > 366) throw new ApiError("Ein Eintrag darf höchstens 367 Kalendertage umfassen.", 400);

  // A repeated request must not fill days that were freed in the meantime.
  const repeated = await client.query(
    "SELECT 1 FROM absences WHERE user_id = $1 AND idempotency_key = $2 UNION ALL SELECT 1 FROM school_days WHERE user_id = $1 AND idempotency_key = $2",
    [userId, idempotencyKey],
  );
  if (repeated.rowCount) return { body: { repeated: true, dates: [], skipped: [] } };

  const occupied = await client.query(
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
    [userId, startsOn, endsOn, kind],
  );
  const taken = new Set(occupied.rows.map((row) => row.date as string));
  let dates: string[];
  let skipped = occupied.rows as Array<{ date: string; reason: string }>;

  if (kind === "school") {
    const wanted = new Set(value.weekdays ?? (startsOn === endsOn ? [isoWeekday(startsOn)] : [1, 2, 3, 4, 5]));
    const matches = eachDay(startsOn, endsOn).filter((date) => wanted.has(isoWeekday(date)));
    if (!matches.length) throw new ApiError("Im Zeitraum liegt keiner der gewählten Wochentage.", 400);
    skipped = skipped.filter((day) => matches.includes(day.date));
    dates = matches.filter((date) => !taken.has(date));
    for (const [index, date] of dates.entries()) {
      await client.query(
        `INSERT INTO school_days (user_id, local_date, status, credit_minutes, idempotency_key)
         SELECT $1, $2::date, CASE WHEN $2::date <= (now() AT TIME ZONE timezone)::date THEN 'attended' ELSE 'scheduled' END, $3, $4 FROM app_users WHERE id = $1`,
        [userId, date, value.creditMinutes ?? 480, index ? randomUUID() : idempotencyKey],
      );
    }
  } else {
    const periods = freePeriods(startsOn, endsOn, taken);
    dates = periods.flatMap((period) => eachDay(period.startsOn, period.endsOn));
    for (const [index, period] of periods.entries()) {
      await client.query(
        "INSERT INTO absences (user_id, absence_type, starts_on, ends_on, description, idempotency_key) VALUES ($1, $2, $3, $4, $5, $6)",
        [userId, kind, period.startsOn, period.endsOn, value.description || null, index ? randomUUID() : idempotencyKey],
      );
    }
  }
  if (!dates.length) throw new ApiError("Alle gewählten Tage sind bereits belegt oder abgeschlossen. Lösche zuerst den vorhandenen Eintrag.");
  for (const date of dates) await ensureWorkday(client, userId, date);
  await audit(client, userId, {
    action: "calendar.entries_created", entityType: kind === "school" ? "school_day" : "absence",
    details: { kind, startsOn, endsOn, created: dates.length, skipped: skipped.length },
  });
  return { body: { repeated: false, dates, skipped }, status: 201 };
});
