import type { PoolClient } from "pg";
import { z } from "zod";
import { pool } from "@/lib/auth";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit, readRoute, writeRoute } from "@/server/api";

export const runtime = "nodejs";

const minutes = z.number().int().min(0).max(1440);
const fields = z.object({
  name: z.string().trim().min(2).max(100),
  validFrom: calendarDateSchema,
  validUntil: calendarDateSchema.nullable().optional(),
  mondayMinutes: minutes, tuesdayMinutes: minutes, wednesdayMinutes: minutes, thursdayMinutes: minutes,
  fridayMinutes: minutes, saturdayMinutes: minutes, sundayMinutes: minutes,
});
const updateSchema = fields.extend({ id: z.string().uuid() });
const idSchema = z.object({ id: z.string().uuid() });

const values = (value: z.infer<typeof fields>) => [
  value.name, value.validFrom, value.validUntil || null, value.mondayMinutes, value.tuesdayMinutes, value.wednesdayMinutes,
  value.thursdayMinutes, value.fridayMinutes, value.saturdayMinutes, value.sundayMinutes,
];

function checkRange(value: { validFrom: string; validUntil?: string | null }) {
  if (value.validUntil && value.validUntil <= value.validFrom) throw new ApiError("Das Enddatum muss nach dem Startdatum liegen.", 400);
}

const COPIED = "name, monday_minutes, tuesday_minutes, wednesday_minutes, thursday_minutes, friday_minutes, saturday_minutes, sunday_minutes";

/** Ends the model valid at the start; a temporary model gives way to it again afterwards. */
async function interruptPredecessor(client: PoolClient, userId: string, validFrom: string, validUntil: string | null) {
  const previous = (await client.query(
    "SELECT id, valid_until FROM work_schedules WHERE user_id = $1 AND valid_from < $2::date AND (valid_until IS NULL OR valid_until > $2::date) FOR UPDATE",
    [userId, validFrom],
  )).rows[0];
  if (!previous) return;
  await client.query("UPDATE work_schedules SET valid_until = $3 WHERE id = $1 AND user_id = $2", [previous.id, userId, validFrom]);
  if (validUntil && (previous.valid_until === null || previous.valid_until > validUntil)) {
    await client.query(
      `INSERT INTO work_schedules (user_id, valid_from, valid_until, ${COPIED}) SELECT user_id, $3, $4, ${COPIED} FROM work_schedules WHERE id = $1 AND user_id = $2`,
      [previous.id, userId, validUntil, previous.valid_until],
    );
  }
}

export const GET = readRoute("Arbeitszeitmodelle konnten nicht geladen werden.", async ({ userId }) =>
  (await pool.query("SELECT * FROM work_schedules WHERE user_id = $1 ORDER BY valid_from DESC", [userId])).rows);

export const POST = writeRoute({ schema: fields, invalid: "Ungültige Sollzeitangaben.", failed: "Arbeitszeitmodell konnte nicht gespeichert werden." }, async ({ client, userId, value }) => {
  checkRange(value);
  const conflict = await client.query(
    "SELECT 1 FROM work_schedules WHERE user_id = $1 AND valid_from >= $2::date AND valid_from < COALESCE($3::date, 'infinity') LIMIT 1",
    [userId, value.validFrom, value.validUntil || null],
  );
  if (conflict.rowCount) throw new ApiError("Der Gültigkeitszeitraum überschneidet sich mit einem vorhandenen Arbeitszeitmodell.");
  await interruptPredecessor(client, userId, value.validFrom, value.validUntil || null);
  const created = (await client.query(
    `INSERT INTO work_schedules (user_id, name, valid_from, valid_until, monday_minutes, tuesday_minutes, wednesday_minutes, thursday_minutes, friday_minutes, saturday_minutes, sunday_minutes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
    [userId, ...values(value)],
  )).rows[0];
  await audit(client, userId, { action: "work_schedule.created", entityType: "work_schedule", entityId: created.id, details: value });
  return { body: created, status: 201 };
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
