import type { PoolClient } from "pg";
import { z } from "zod";
import { pool } from "@/lib/auth";
import { absenceKinds, type AbsenceKind } from "@/domain/calendar/entries";
import { addDays, daysBetween } from "@/domain/time/calendar";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit, readRoute, writeRoute } from "@/server/api";
import { assertDaysOpen, assertNoDayConflict, calculateDays, ensureWorkday, removeEmptyWorkdays, reopenWorkdays } from "@/server/workdays";

export const runtime = "nodejs";

const absenceType = z.enum(absenceKinds);
const partialCreditMinutes = z.number().int().min(0).max(1440).nullable().optional();
const description = z.string().trim().max(200).nullable().optional();
const halfDay = z.boolean().optional();
const createSchema = z.object({ absenceType, startsOn: calendarDateSchema, endsOn: calendarDateSchema, partialCreditMinutes, halfDay, description, idempotencyKey: z.string().uuid() });
// Only an id cancels the absence; any further field edits it.
const updateSchema = z.object({ id: z.string().uuid(), absenceType: absenceType.optional(), startsOn: calendarDateSchema.optional(), endsOn: calendarDateSchema.optional(), partialCreditMinutes, halfDay, description });
const idSchema = z.object({ id: z.string().uuid() });

type Period = { absenceType: AbsenceKind; startsOn: string; endsOn: string; partialCreditMinutes: number | null; halfDay: boolean };

/** The rules are the same for creating and editing. */
async function checkPeriod(client: PoolClient, userId: string, period: Period, absenceId?: string) {
  if (period.endsOn < period.startsOn) throw new ApiError("Das Enddatum liegt vor dem Startdatum.", 400);
  if (daysBetween(period.startsOn, period.endsOn) > 366) throw new ApiError("Eine Abwesenheit darf höchstens 367 Kalendertage umfassen.", 400);
  if (period.halfDay && (period.absenceType !== "vacation" || period.startsOn !== period.endsOn || period.partialCreditMinutes !== null)) throw new ApiError("Halbtags geht nur bei einem einzelnen Urlaubstag.", 400);
  if (period.partialCreditMinutes !== null) {
    if (period.absenceType === "flex_day" || period.absenceType === "leave_unpaid") throw new ApiError("Gleittage und unbezahlte Freistellungen werden nicht gutgeschrieben, eine Teilgutschrift ist deshalb nicht möglich.", 400);
    if (period.startsOn !== period.endsOn) throw new ApiError("Eine Teilgutschrift ist nur für einen einzelnen Abwesenheitstag zulässig.", 400);
    const [day] = await calculateDays(client, userId, period.startsOn, period.startsOn);
    if (period.partialCreditMinutes > (day.scheduledMinutes ?? 0)) throw new ApiError("Die Teilgutschrift darf die tägliche Sollzeit nicht überschreiten.", 400);
  }
  await assertDaysOpen(client, userId, period.startsOn, period.endsOn, "Der Zeitraum enthält mindestens einen bereits abgeschlossenen Arbeitstag.");
  await assertNoDayConflict(client, userId, period.startsOn, period.endsOn, "Der Zeitraum überschneidet sich mit einer anderen Abwesenheit oder Berufsschule.", { absenceId });
}

async function ensureWorkdays(client: PoolClient, userId: string, period: Period) {
  for (let date = period.startsOn; date <= period.endsOn; date = addDays(date, 1)) await ensureWorkday(client, userId, date);
}

export const GET = readRoute("Abwesenheiten konnten nicht geladen werden.", async ({ userId }) =>
  (await pool.query("SELECT * FROM absences WHERE user_id = $1 ORDER BY starts_on DESC", [userId])).rows);

export const POST = writeRoute({ schema: createSchema, invalid: "Ungültige Abwesenheit.", failed: "Abwesenheit konnte nicht gespeichert werden." }, async ({ client, userId, value }) => {
  const period: Period = { absenceType: value.absenceType, startsOn: value.startsOn, endsOn: value.endsOn, partialCreditMinutes: value.partialCreditMinutes ?? null, halfDay: value.halfDay ?? false };
  const existing = (await client.query("SELECT * FROM absences WHERE user_id = $1 AND idempotency_key = $2", [userId, value.idempotencyKey])).rows[0];
  if (existing) {
    const same = existing.absence_type === value.absenceType && existing.starts_on === period.startsOn && existing.ends_on === period.endsOn && existing.partial_credit_minutes === period.partialCreditMinutes && existing.half_day === period.halfDay;
    if (!same) throw new ApiError("Der Buchungsschlüssel wurde bereits für eine andere Abwesenheit verwendet.");
    return { body: existing };
  }
  await checkPeriod(client, userId, period);
  const inserted = (await client.query(
    "INSERT INTO absences (user_id, absence_type, starts_on, ends_on, partial_credit_minutes, description, idempotency_key, half_day) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *",
    [userId, value.absenceType, period.startsOn, period.endsOn, period.partialCreditMinutes, value.description ?? null, value.idempotencyKey, period.halfDay],
  )).rows[0];
  await ensureWorkdays(client, userId, period);
  await audit(client, userId, { action: "absence.created", entityType: "absence", entityId: inserted.id, details: period });
  return { body: inserted, status: 201 };
});

export const PATCH = writeRoute({ schema: updateSchema, invalid: "Ungültige Abwesenheit.", failed: "Abwesenheit konnte nicht geändert werden." }, async ({ client, userId, value, employer }) => {
  const absence = (await client.query("SELECT * FROM absences WHERE user_id = $1 AND id = $2 FOR UPDATE", [userId, value.id])).rows[0];
  if (!absence) throw new ApiError("Abwesenheit nicht gefunden.", 404);
  if (absence.status === "cancelled") return { body: absence };
  const previous = { absenceType: absence.absence_type, startsOn: absence.starts_on, endsOn: absence.ends_on, partialCreditMinutes: absence.partial_credit_minutes, halfDay: absence.half_day };
  // Closed days already contain the credit of this absence.
  await assertDaysOpen(client, userId, previous.startsOn, previous.endsOn, "Mindestens ein Tag dieser Abwesenheit ist bereits abgeschlossen. Lösche die Abwesenheit, um ihre Tage wieder zu öffnen, oder korrigiere den Tagessaldo in den Auswertungen.");

  if (Object.keys(value).length === 1) {
    const cancelled = (await client.query("UPDATE absences SET status = 'cancelled' WHERE user_id = $1 AND id = $2 RETURNING *", [userId, value.id])).rows[0];
    await removeEmptyWorkdays(client, userId, previous.startsOn, previous.endsOn);
    await audit(client, userId, { action: "absence.cancelled", entityType: "absence", entityId: value.id, details: previous });
    return { body: cancelled };
  }

  const next: Period = {
    absenceType: value.absenceType ?? previous.absenceType,
    startsOn: value.startsOn ?? previous.startsOn,
    endsOn: value.endsOn ?? previous.endsOn,
    partialCreditMinutes: value.partialCreditMinutes === undefined ? previous.partialCreditMinutes : value.partialCreditMinutes,
    halfDay: value.halfDay ?? previous.halfDay,
  };
  await checkPeriod(client, userId, next, value.id);
  // The employer is not shown a private text, so leaving the field empty does not mean deleting it.
  const keepText = value.description === undefined || Boolean(employer && absence.description_private && !value.description);
  const updated = (await client.query(
    "UPDATE absences SET absence_type = $3, starts_on = $4, ends_on = $5, partial_credit_minutes = $6, description = $7, half_day = $8, description_private = $9 WHERE id = $1 AND user_id = $2 RETURNING *",
    [value.id, userId, next.absenceType, next.startsOn, next.endsOn, next.partialCreditMinutes, keepText ? absence.description : value.description, next.halfDay, keepText && absence.description_private],
  )).rows[0];
  await ensureWorkdays(client, userId, next);
  await removeEmptyWorkdays(client, userId, previous.startsOn, previous.endsOn);
  await audit(client, userId, { action: "absence.updated", entityType: "absence", entityId: value.id, details: { previous, ...next } });
  return { body: updated };
});

export const DELETE = writeRoute({ schema: idSchema, invalid: "Ungültige Abwesenheits-ID.", failed: "Abwesenheit konnte nicht gelöscht werden." }, async ({ client, userId, value }) => {
  const absence = (await client.query("SELECT * FROM absences WHERE user_id = $1 AND id = $2 FOR UPDATE", [userId, value.id])).rows[0];
  if (!absence) throw new ApiError("Abwesenheit nicht gefunden.", 404);
  const reopenedDates = absence.status === "cancelled" ? [] : await reopenWorkdays(client, userId, absence.starts_on, absence.ends_on, "Abwesenheit gelöscht");
  await client.query("DELETE FROM absences WHERE user_id = $1 AND id = $2", [userId, value.id]);
  await removeEmptyWorkdays(client, userId, absence.starts_on, absence.ends_on);
  await audit(client, userId, {
    action: "absence.deleted", entityType: "absence", entityId: value.id,
    details: { absenceType: absence.absence_type, startsOn: absence.starts_on, endsOn: absence.ends_on, status: absence.status, halfDay: absence.half_day, partialCreditMinutes: absence.partial_credit_minutes },
  });
  return { body: { success: true, reopenedDates } };
});
