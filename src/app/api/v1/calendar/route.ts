import { z } from "zod";
import { daysBetween } from "@/domain/time/calendar";
import { pool } from "@/lib/auth";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit, readRoute, writeRoute } from "@/server/api";
import { addCalendarEntry, calendarEntrySchema } from "@/server/calendar-entries";
import { calculateDays } from "@/server/workdays";

export const runtime = "nodejs";

const rangeSchema = z.object({ from: calendarDateSchema, to: calendarDateSchema }).refine((value) => value.to >= value.from);

/** Everything the calendar page shows: absences, school and standby days as one list, plus the state of each day. */
export const GET = readRoute("Kalender konnte nicht geladen werden.", async ({ userId, query, employer }) => {
  const range = rangeSchema.safeParse({ from: query.get("from"), to: query.get("to") });
  if (!range.success) throw new ApiError("Bitte einen gültigen Zeitraum mit from und to angeben.", 400);
  const { from, to } = range.data;
  if (daysBetween(from, to) > 400) throw new ApiError("Der Kalenderzeitraum darf höchstens 401 Tage umfassen.", 400);
  const [entries, closed, figures] = await Promise.all([
    pool.query(
      `SELECT id, absence_type AS kind, starts_on AS "startsOn", ends_on AS "endsOn", CASE WHEN $4 AND description_private THEN NULL ELSE description END AS description, partial_credit_minutes AS "creditMinutes", NULL::integer AS "durationMinutes", status, half_day AS "halfDay"
         FROM absences WHERE user_id = $1 AND starts_on <= $3::date AND ends_on >= $2::date
       UNION ALL
       SELECT id, 'school', local_date, local_date, NULL, credit_minutes, NULL, status, false
         FROM school_days WHERE user_id = $1 AND local_date BETWEEN $2::date AND $3::date
       UNION ALL
       SELECT id, 'standby', local_date, local_date, CASE WHEN $4 AND description_private THEN NULL ELSE description END, credit_minutes, duration_minutes, 'confirmed', false
         FROM standby_days WHERE user_id = $1 AND local_date BETWEEN $2::date AND $3::date
       ORDER BY 3, 2`,
      [userId, from, to, Boolean(employer)],
    ),
    pool.query("SELECT local_date FROM workdays WHERE user_id = $1 AND status = 'closed' AND local_date BETWEEN $2::date AND $3::date", [userId, from, to]),
    calculateDays(pool, userId, from, to),
  ]);
  const closedDates = new Set(closed.rows.map((row) => row.local_date as string));
  return {
    // The employer must not learn when an absence began before the account was assigned.
    entries: employer ? entries.rows.map((entry) => ({ ...entry, startsOn: entry.startsOn < employer.from ? employer.from : entry.startsOn })) : entries.rows,
    days: figures.map((day) => ({ date: day.localDate, targetMinutes: day.countedMinutes, closed: closedDates.has(day.localDate) })),
  };
});

/** Enters a period and leaves days alone that are already taken, e.g. holidays within a vacation. */
export const POST = writeRoute({ schema: calendarEntrySchema.extend({ idempotencyKey: z.string().uuid() }), invalid: "Ungültiger Kalendereintrag.", failed: "Eintrag konnte nicht gespeichert werden." }, async ({ client, userId, value }) => {
  const result = await addCalendarEntry(client, userId, value);
  // A repeated request must not fill days that were freed in the meantime.
  if (result.repeated) return { body: result };
  if (!result.dates.length) throw new ApiError("Alle gewählten Tage sind bereits belegt oder abgeschlossen. Lösche zuerst den vorhandenen Eintrag.");
  await audit(client, userId, {
    action: "calendar.entries_created", entityType: "calendar",
    details: { kind: value.kind, startsOn: value.startsOn, endsOn: value.endsOn, created: result.dates.length, skipped: result.skipped.length },
  });
  return { body: result, status: 201 };
});
