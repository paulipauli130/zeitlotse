import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit } from "@/server/api";

const minutes = z.number().int().min(0).max(1440);
export const scheduleFields = z.object({
  name: z.string().trim().min(2).max(100),
  validFrom: calendarDateSchema,
  validUntil: calendarDateSchema.nullable().optional(),
  mondayMinutes: minutes, tuesdayMinutes: minutes, wednesdayMinutes: minutes, thursdayMinutes: minutes,
  fridayMinutes: minutes, saturdayMinutes: minutes, sundayMinutes: minutes,
});

export const scheduleValues = (value: z.infer<typeof scheduleFields>) => [
  value.name, value.validFrom, value.validUntil || null, value.mondayMinutes, value.tuesdayMinutes, value.wednesdayMinutes,
  value.thursdayMinutes, value.fridayMinutes, value.saturdayMinutes, value.sundayMinutes,
];

export function checkRange(value: { validFrom: string; validUntil?: string | null }) {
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

/** Adds a model; the one valid until then ends at its start. */
export async function createSchedule(client: PoolClient, userId: string, value: z.infer<typeof scheduleFields>) {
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
    [userId, ...scheduleValues(value)],
  )).rows[0];
  await audit(client, userId, { action: "work_schedule.created", entityType: "work_schedule", entityId: created.id, details: value });
  return created;
}

/** The model an account started with, as long as it is the only one, nobody edited it and no day was closed with it. */
export async function findUntouchedDefault(db: Pool | PoolClient, userId: string): Promise<string | null> {
  return (await db.query(
    // Everything done by a person leaves an audit event; the model created with the account does not.
    `SELECT id FROM work_schedules s WHERE user_id = $1 AND name LIKE 'Standard – % Stunden' AND valid_until IS NULL
       AND NOT EXISTS (SELECT 1 FROM audit_events WHERE user_id = $1 AND entity_type = 'work_schedule' AND entity_id = s.id)
       AND NOT EXISTS (SELECT 1 FROM work_schedules WHERE user_id = $1 AND id <> s.id)
       AND NOT EXISTS (SELECT 1 FROM workdays WHERE user_id = $1 AND status = 'closed')`,
    [userId],
  )).rows[0]?.id ?? null;
}
