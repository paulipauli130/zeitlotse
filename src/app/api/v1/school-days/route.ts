import { z } from "zod";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit, writeRoute } from "@/server/api";
import { assertDaysOpen, assertNoDayConflict, ensureWorkday, removeEmptyWorkdays, reopenWorkdays } from "@/server/workdays";

export const runtime = "nodejs";

const status = z.enum(["scheduled", "attended", "cancelled"]);
const minutes = z.number().int().min(0).max(1440);
const updateSchema = z.object({ id: z.string().uuid(), localDate: calendarDateSchema, status, creditMinutes: minutes });
const idSchema = z.object({ id: z.string().uuid() });

const DAY_CLOSED = "Dieser Arbeitstag ist bereits abgeschlossen. Lösche den Berufsschultag, um den Tag wieder zu öffnen, oder korrigiere den Tagessaldo in den Auswertungen.";
const ABSENCE_CONFLICT = "Für diesen Tag ist bereits eine Abwesenheit eingetragen.";

export const PATCH = writeRoute({ schema: updateSchema, invalid: "Ungültiger Berufsschultag.", failed: "Berufsschultag konnte nicht geändert werden." }, async ({ client, userId, value }) => {
  const day = (await client.query("SELECT * FROM school_days WHERE id = $1 AND user_id = $2 FOR UPDATE", [value.id, userId])).rows[0];
  if (!day) throw new ApiError("Berufsschultag nicht gefunden.", 404);
  for (const date of new Set([day.local_date as string, value.localDate])) await assertDaysOpen(client, userId, date, date, DAY_CLOSED);
  const duplicate = await client.query("SELECT 1 FROM school_days WHERE user_id = $1 AND local_date = $2 AND id <> $3", [userId, value.localDate, value.id]);
  if (duplicate.rowCount) throw new ApiError("Für das neue Datum existiert bereits ein Berufsschuleintrag.");
  if (value.status !== "cancelled") await assertNoDayConflict(client, userId, value.localDate, value.localDate, ABSENCE_CONFLICT, { schoolDays: true });
  const credit = value.status === "cancelled" ? 0 : value.creditMinutes;
  const updated = (await client.query(
    "UPDATE school_days SET local_date = $3, status = $4, credit_minutes = $5, updated_at = now() WHERE id = $1 AND user_id = $2 RETURNING *",
    [value.id, userId, value.localDate, value.status, credit],
  )).rows[0];
  if (value.status !== "cancelled") await ensureWorkday(client, userId, value.localDate);
  await removeEmptyWorkdays(client, userId, day.local_date, day.local_date);
  await audit(client, userId, {
    action: "school_day.updated", entityType: "school_day", entityId: value.id,
    details: { previous: { localDate: day.local_date, status: day.status, creditMinutes: day.credit_minutes }, localDate: value.localDate, status: value.status, creditMinutes: credit },
  });
  return { body: updated };
});

export const DELETE = writeRoute({ schema: idSchema, invalid: "Ungültige Berufsschultag-ID.", failed: "Berufsschultag konnte nicht gelöscht werden." }, async ({ client, userId, value }) => {
  const day = (await client.query("SELECT * FROM school_days WHERE id = $1 AND user_id = $2 FOR UPDATE", [value.id, userId])).rows[0];
  if (!day) throw new ApiError("Berufsschultag nicht gefunden.", 404);
  const reopenedDates = await reopenWorkdays(client, userId, day.local_date, day.local_date, "Berufsschultag gelöscht");
  await client.query("DELETE FROM school_days WHERE id = $1 AND user_id = $2", [value.id, userId]);
  await removeEmptyWorkdays(client, userId, day.local_date, day.local_date);
  await audit(client, userId, { action: "school_day.deleted", entityType: "school_day", entityId: value.id, details: { localDate: day.local_date, status: day.status, creditMinutes: day.credit_minutes } });
  return { body: { success: true, reopenedDates } };
});
