import { z } from "zod";
import { pool } from "@/lib/auth";
import { ApiError, audit, readRoute, writeRoute } from "@/server/api";
import { checkRange, createSchedule, scheduleFields as fields, scheduleValues as values } from "@/server/schedules";

export const runtime = "nodejs";

const updateSchema = fields.extend({ id: z.string().uuid() });
const idSchema = z.object({ id: z.string().uuid() });

export const GET = readRoute("Arbeitszeitmodelle konnten nicht geladen werden.", async ({ userId, employer }) =>
  (await pool.query("SELECT * FROM work_schedules WHERE user_id = $1 AND ($2::date IS NULL OR valid_until IS NULL OR valid_until > $2::date) ORDER BY valid_from DESC", [userId, employer?.from ?? null])).rows);

export const POST = writeRoute({ schema: fields, invalid: "Ungültige Sollzeitangaben.", failed: "Arbeitszeitmodell konnte nicht gespeichert werden." }, async ({ client, userId, value }) => {
  return { body: await createSchedule(client, userId, value), status: 201 };
});

export const PATCH = writeRoute({ schema: updateSchema, invalid: "Ungültige Modelldaten.", failed: "Arbeitszeitmodell konnte nicht geändert werden." }, async ({ client, userId, value: { id, ...value } }) => {
  checkRange(value);
  const previous = (await client.query("SELECT * FROM work_schedules WHERE id = $1 AND user_id = $2 FOR UPDATE", [id, userId])).rows[0];
  if (!previous) throw new ApiError("Arbeitszeitmodell nicht gefunden.", 404);
  const overlap = await client.query(
    "SELECT 1 FROM work_schedules WHERE user_id = $1 AND id <> $2 AND valid_from < COALESCE($4::date, 'infinity') AND COALESCE(valid_until, 'infinity') > $3::date LIMIT 1",
    [userId, id, value.validFrom, value.validUntil || null],
  );
  if (overlap.rowCount) throw new ApiError("Der Gültigkeitszeitraum überschneidet sich mit einem anderen Modell.");
  const updated = (await client.query(
    `UPDATE work_schedules SET name = $3, valid_from = $4, valid_until = $5, monday_minutes = $6, tuesday_minutes = $7, wednesday_minutes = $8,
       thursday_minutes = $9, friday_minutes = $10, saturday_minutes = $11, sunday_minutes = $12
     WHERE id = $1 AND user_id = $2 RETURNING *`,
    [id, userId, ...values(value)],
  )).rows[0];
  await audit(client, userId, { action: "work_schedule.updated", entityType: "work_schedule", entityId: id, details: { previous, ...value } });
  return { body: updated };
});

export const DELETE = writeRoute({ schema: idSchema, invalid: "Ungültige Modell-ID.", failed: "Arbeitszeitmodell konnte nicht gelöscht werden." }, async ({ client, userId, value }) => {
  const schedule = (await client.query("SELECT * FROM work_schedules WHERE id = $1 AND user_id = $2 FOR UPDATE", [value.id, userId])).rows[0];
  if (!schedule) throw new ApiError("Arbeitszeitmodell nicht gefunden.", 404);
  const used = await client.query("SELECT 1 FROM workdays WHERE user_id = $1 AND schedule_id = $2 AND status = 'closed' LIMIT 1", [userId, value.id]);
  if (used.rowCount) throw new ApiError("Mit diesem Modell wurden bereits Arbeitstage abgeschlossen, deshalb kann es nicht gelöscht werden. Setze stattdessen ein Enddatum.");
  await client.query("DELETE FROM work_schedules WHERE id = $1 AND user_id = $2", [value.id, userId]);
  // Close the gap: the model that ended where this one began continues.
  await client.query("UPDATE work_schedules SET valid_until = $3 WHERE user_id = $1 AND valid_until = $2", [userId, schedule.valid_from, schedule.valid_until]);
  await audit(client, userId, { action: "work_schedule.deleted", entityType: "work_schedule", entityId: value.id, details: { previous: schedule } });
  return { body: { success: true } };
});
