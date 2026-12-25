import type { PoolClient } from "pg";
import { z } from "zod";
import { pool } from "@/lib/auth";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit, readRoute, writeRoute } from "@/server/api";

export const runtime = "nodejs";

const fields = z.object({
  weekday: z.number().int().min(1).max(7),
  validFrom: calendarDateSchema,
  validUntil: calendarDateSchema.nullable().optional(),
  creditMinutes: z.number().int().min(0).max(1440).default(480),
});
const updateSchema = fields.extend({ id: z.string().uuid() });
const idSchema = z.object({ id: z.string().uuid() });

async function checkTemplate(client: PoolClient, userId: string, value: z.infer<typeof fields>, id: string | null) {
  if (value.validUntil && value.validUntil <= value.validFrom) throw new ApiError("Das Enddatum muss nach dem Startdatum liegen.", 400);
  const overlap = await client.query(
    `SELECT 1 FROM school_day_templates WHERE user_id = $1 AND id IS DISTINCT FROM $2::uuid AND active AND weekday = $3
       AND valid_from < COALESCE($5::date, 'infinity') AND COALESCE(valid_until, 'infinity') > $4::date LIMIT 1`,
    [userId, id, value.weekday, value.validFrom, value.validUntil ?? null],
  );
  if (overlap.rowCount) throw new ApiError("Für diesen Wochentag existiert bereits eine überlappende Vorlage.");
}

export const GET = readRoute("Vorlagen konnten nicht geladen werden.", async ({ userId }) =>
  (await pool.query("SELECT * FROM school_day_templates WHERE user_id = $1 ORDER BY weekday, valid_from DESC", [userId])).rows);

export const POST = writeRoute({ schema: fields, invalid: "Ungültige Vorlage.", failed: "Vorlage konnte nicht gespeichert werden." }, async ({ client, userId, value }) => {
  await checkTemplate(client, userId, value, null);
  const created = (await client.query(
    "INSERT INTO school_day_templates (user_id, weekday, valid_from, valid_until, credit_minutes) VALUES ($1, $2, $3, $4, $5) RETURNING *",
    [userId, value.weekday, value.validFrom, value.validUntil ?? null, value.creditMinutes],
  )).rows[0];
  await audit(client, userId, { action: "school_template.created", entityType: "school_template", entityId: created.id, details: value });
  return { body: created, status: 201 };
});

export const PATCH = writeRoute({ schema: updateSchema, invalid: "Ungültige Vorlagendaten.", failed: "Vorlage konnte nicht geändert werden." }, async ({ client, userId, value: { id, ...value } }) => {
  const current = (await client.query("SELECT * FROM school_day_templates WHERE id = $1 AND user_id = $2 AND active FOR UPDATE", [id, userId])).rows[0];
  if (!current) throw new ApiError("Berufsschulvorlage nicht gefunden.", 404);
  // A client that does not know the end date must not remove it silently.
  const next = { ...value, validUntil: value.validUntil === undefined ? current.valid_until as string | null : value.validUntil };
  await checkTemplate(client, userId, next, id);
  const updated = (await client.query(
    "UPDATE school_day_templates SET weekday = $3, valid_from = $4, valid_until = $5, credit_minutes = $6 WHERE id = $1 AND user_id = $2 RETURNING *",
    [id, userId, next.weekday, next.validFrom, next.validUntil, next.creditMinutes],
  )).rows[0];
  await audit(client, userId, {
    action: "school_template.updated", entityType: "school_template", entityId: id,
    details: { previous: { weekday: current.weekday, validFrom: current.valid_from, validUntil: current.valid_until, creditMinutes: current.credit_minutes }, ...next },
  });
  return { body: updated };
});

export const DELETE = writeRoute({ schema: idSchema, invalid: "Ungültige Vorlagen-ID.", failed: "Vorlage konnte nicht gelöscht werden." }, async ({ client, userId, value }) => {
  const removed = await client.query("UPDATE school_day_templates SET active = false WHERE id = $1 AND user_id = $2 AND active RETURNING id", [value.id, userId]);
  if (!removed.rowCount) throw new ApiError("Berufsschulvorlage nicht gefunden.", 404);
  await audit(client, userId, { action: "school_template.deleted", entityType: "school_template", entityId: value.id });
  return { body: { success: true } };
});
