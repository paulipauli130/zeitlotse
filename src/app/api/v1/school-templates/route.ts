import { z } from "zod";
import { pool } from "@/lib/auth";
import { ApiError, audit, readRoute, writeRoute } from "@/server/api";
import { checkTemplate, createTemplate, templateFields as fields } from "@/server/school-templates";

export const runtime = "nodejs";

const updateSchema = fields.extend({ id: z.string().uuid() });
const idSchema = z.object({ id: z.string().uuid() });

export const GET = readRoute("Vorlagen konnten nicht geladen werden.", async ({ userId, employer }) =>
  (await pool.query("SELECT * FROM school_day_templates WHERE user_id = $1 AND ($2::date IS NULL OR valid_until IS NULL OR valid_until > $2::date) ORDER BY weekday, valid_from DESC", [userId, employer?.from ?? null])).rows);

export const POST = writeRoute({ schema: fields, invalid: "Ungültige Vorlage.", failed: "Vorlage konnte nicht gespeichert werden." }, async ({ client, userId, value }) => {
  return { body: await createTemplate(client, userId, value), status: 201 };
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
