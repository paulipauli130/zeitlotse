import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { addDays } from "@/domain/time/calendar";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit, writeRoute } from "@/server/api";
import { calculateDays, removeTimeEntries, reopenWorkdays } from "@/server/workdays";

export const runtime = "nodejs";

const schema = z.object({ localDate: calendarDateSchema });

/** Takes one day out of an absence and keeps the rest of the period. */
async function removeDayFromAbsences(client: PoolClient, userId: string, localDate: string) {
  const absences = (await client.query(
    "SELECT * FROM absences WHERE user_id = $1 AND status <> 'cancelled' AND starts_on <= $2::date AND ends_on >= $2::date FOR UPDATE",
    [userId, localDate],
  )).rows;
  for (const absence of absences) {
    const before = absence.starts_on < localDate;
    const after = absence.ends_on > localDate;
    if (before && after) {
      await client.query("UPDATE absences SET ends_on = $3 WHERE id = $1 AND user_id = $2", [absence.id, userId, addDays(localDate, -1)]);
      await client.query(
        "INSERT INTO absences (user_id, absence_type, starts_on, ends_on, description, status, idempotency_key, description_private) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
        [userId, absence.absence_type, addDays(localDate, 1), absence.ends_on, absence.description, absence.status, randomUUID(), absence.description_private],
      );
    } else if (before) {
      await client.query("UPDATE absences SET ends_on = $3 WHERE id = $1 AND user_id = $2", [absence.id, userId, addDays(localDate, -1)]);
    } else if (after) {
      await client.query("UPDATE absences SET starts_on = $3 WHERE id = $1 AND user_id = $2", [absence.id, userId, addDays(localDate, 1)]);
    } else {
      await client.query("DELETE FROM absences WHERE id = $1 AND user_id = $2", [absence.id, userId]);
    }
  }
  return absences.map((absence) => ({ id: absence.id, absenceType: absence.absence_type, startsOn: absence.starts_on, endsOn: absence.ends_on, description: absence.description }));
}

/** Removes everything recorded for one day. Booked amounts stay in the journal and are reversed. */
export const DELETE = writeRoute({ schema, invalid: "Ungültiges Datum.", failed: "Arbeitstag konnte nicht gelöscht werden." }, async ({ client, userId, value: { localDate }, employer }) => {
  const day = (await client.query("SELECT id FROM workdays WHERE user_id = $1 AND local_date = $2 FOR UPDATE", [userId, localDate])).rows[0];
  if (!day) throw new ApiError("Für diesen Tag existiert kein Arbeitstag.", 404);
  const reopened = await reopenWorkdays(client, userId, localDate, localDate, "Arbeitstag gelöscht");
  const entries = (await client.query("SELECT id FROM time_entries WHERE user_id = $1 AND workday_id = $2", [userId, day.id])).rows;
  const removal = await removeTimeEntries(client, userId, entries.map((entry) => entry.id), "Arbeitstag gelöscht");
  const absences = await removeDayFromAbsences(client, userId, localDate);
  const schoolDays = (await client.query("DELETE FROM school_days WHERE user_id = $1 AND local_date = $2 RETURNING id, status, credit_minutes", [userId, localDate])).rows;
  const standby = (await client.query("DELETE FROM standby_days WHERE user_id = $1 AND local_date = $2 RETURNING id, duration_minutes, credit_minutes", [userId, localDate])).rows;
  // The employer does not see private notes, so it must not remove them unnoticed.
  if (!employer) await client.query("DELETE FROM day_notes WHERE user_id = $1 AND local_date = $2", [userId, localDate]);
  // A day with journal entries has to stay because the journal refers to it.
  await client.query("DELETE FROM workdays w WHERE w.id = $1 AND w.user_id = $2 AND NOT EXISTS (SELECT 1 FROM ledger_entries l WHERE l.user_id = w.user_id AND l.workday_id = w.id)", [day.id, userId]);
  await audit(client, userId, {
    action: "workday.deleted", entityType: "workday", entityId: day.id,
    details: { localDate, timeEntries: removal.removed.map((entry) => ({ entryType: entry.entry_type, startsAt: entry.starts_at, endsAt: entry.ends_at })), absences, schoolDays, standby },
  });
  const [left] = await calculateDays(client, userId, localDate, localDate);
  return { body: { success: true, remainingWork: left.hasWork || left.hasOpenEntry, reopenedDates: [...reopened, ...removal.reopened].filter((date) => date !== localDate) } };
});
