import { z } from "zod";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit, writeRoute } from "@/server/api";
import { assertDaysOpen, ensureWorkday, removeEmptyWorkdays, reopenWorkdays } from "@/server/workdays";

export const runtime = "nodejs";

const updateSchema = z.object({
  id: z.string().uuid(),
  localDate: calendarDateSchema,
  durationMinutes: z.number().int().min(1).max(1440),
  creditMinutes: z.number().int().min(0).max(1440),
  description: z.string().trim().max(200).nullable(),
}).refine((value) => value.creditMinutes <= value.durationMinutes);

export const PATCH = writeRoute({ schema: updateSchema, invalid: "Ungültige Bereitschaft. Es können nicht mehr Stunden angerechnet werden, als sie dauert.", failed: "Bereitschaft konnte nicht geändert werden." }, async ({ client, userId, value, employer }) => {
  const current = (await client.query("SELECT local_date, duration_minutes, credit_minutes, description, description_private FROM standby_days WHERE id = $1 AND user_id = $2 FOR UPDATE", [value.id, userId])).rows[0];
  if (!current) throw new ApiError("Bereitschaft nicht gefunden.", 404);
  if (value.localDate !== current.local_date || value.creditMinutes !== current.credit_minutes) {
    const message = "Der Tag ist bereits abgeschlossen. Lösche den Eintrag, um den Tag wieder zu öffnen.";
    if (current.credit_minutes) await assertDaysOpen(client, userId, current.local_date, current.local_date, message);
    if (value.creditMinutes) await assertDaysOpen(client, userId, value.localDate, value.localDate, message);
  }
  const taken = await client.query("SELECT 1 FROM standby_days WHERE user_id = $1 AND local_date = $2 AND id <> $3", [userId, value.localDate, value.id]);
  if (taken.rowCount) throw new ApiError("An diesem Tag ist bereits eine Bereitschaft eingetragen.");
  // As with absences: an empty field must not delete a text the employer is not shown.
  const keepText = Boolean(employer && current.description_private && !value.description);
  await client.query(
    "UPDATE standby_days SET local_date = $3, duration_minutes = $4, credit_minutes = $5, description = $6, description_private = $7, updated_at = now() WHERE id = $1 AND user_id = $2",
    [value.id, userId, value.localDate, value.durationMinutes, value.creditMinutes, keepText ? current.description : value.description || null, keepText],
  );
  if (value.creditMinutes) await ensureWorkday(client, userId, value.localDate);
  await removeEmptyWorkdays(client, userId, current.local_date, current.local_date);
  const { id, ...details } = value;
  const previous = { localDate: current.local_date, durationMinutes: current.duration_minutes, creditMinutes: current.credit_minutes };
  await audit(client, userId, { action: "standby.updated", entityType: "standby_day", entityId: id, details: { previous, ...details } });
  return { body: { success: true } };
});

export const DELETE = writeRoute({ schema: z.object({ id: z.string().uuid() }), invalid: "Ungültige Bereitschaft.", failed: "Bereitschaft konnte nicht gelöscht werden." }, async ({ client, userId, value: { id } }) => {
  const removed = (await client.query("DELETE FROM standby_days WHERE id = $1 AND user_id = $2 RETURNING local_date, duration_minutes, credit_minutes", [id, userId])).rows[0];
  if (!removed) throw new ApiError("Bereitschaft nicht gefunden.", 404);
  const reopenedDates = removed.credit_minutes ? await reopenWorkdays(client, userId, removed.local_date, removed.local_date, "Bereitschaft gelöscht") : [];
  await removeEmptyWorkdays(client, userId, removed.local_date, removed.local_date);
  await audit(client, userId, { action: "standby.deleted", entityType: "standby_day", entityId: id, details: { localDate: removed.local_date, durationMinutes: removed.duration_minutes, creditMinutes: removed.credit_minutes } });
  return { body: { success: true, reopenedDates } };
});
