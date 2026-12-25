import { z } from "zod";
import { pool } from "@/lib/auth";
import { ApiError, audit, readRoute, writeRoute } from "@/server/api";
import { parsePublicUrl } from "@/server/public-fetch";
import { decryptSecret, encryptSecret } from "@/server/secrets";

export const runtime = "nodejs";
const MAX_LINKS = 10;

/** Shows only the server of a link: the full address often contains a secret token. */
function hostOf(encrypted: string): string | null {
  try { return new URL(decryptSecret(encrypted)).hostname; } catch { return null; }
}

export const GET = readRoute("Kalenderlinks konnten nicht geladen werden.", async ({ userId }) => {
  const links = await pool.query("SELECT id, name, encrypted_url FROM calendar_links WHERE user_id = $1 ORDER BY name", [userId]);
  return links.rows.map((link) => ({ id: link.id, name: link.name, host: hostOf(link.encrypted_url) }));
});

const createSchema = z.object({ name: z.string().trim().min(1).max(80), url: z.string().trim().min(1).max(2000) });

export const POST = writeRoute({ schema: createSchema, invalid: "Bitte einen Namen und einen Link angeben.", failed: "Kalenderlink konnte nicht gespeichert werden." }, async ({ client, userId, value }) => {
  const url = parsePublicUrl(value.url);
  if (!url) throw new ApiError("Der Link ist ungültig. Erlaubt sind öffentliche Adressen, die mit https:// oder webcal:// beginnen.", 400);
  const existing = (await client.query("SELECT count(*)::int AS links, count(*) FILTER (WHERE name = $2)::int AS same FROM calendar_links WHERE user_id = $1", [userId, value.name])).rows[0];
  if (existing.same) throw new ApiError("Ein Kalenderlink mit diesem Namen ist bereits vorhanden.");
  if (existing.links >= MAX_LINKS) throw new ApiError("Es sind höchstens " + MAX_LINKS + " Kalenderlinks möglich.");
  const created = await client.query("INSERT INTO calendar_links (user_id, name, encrypted_url) VALUES ($1, $2, $3) RETURNING id", [userId, value.name, encryptSecret(url.href)]);
  await audit(client, userId, { action: "calendar_link.created", entityType: "calendar_link", entityId: created.rows[0].id });
  return { body: { id: created.rows[0].id, name: value.name, host: url.hostname }, status: 201 };
});

export const DELETE = writeRoute({ schema: z.object({ id: z.string().uuid() }), invalid: "Ungültiger Kalenderlink.", failed: "Kalenderlink konnte nicht gelöscht werden." }, async ({ client, userId, value: { id } }) => {
  const removed = await client.query("DELETE FROM calendar_links WHERE id = $1 AND user_id = $2", [id, userId]);
  if (!removed.rowCount) throw new ApiError("Kalenderlink nicht gefunden.", 404);
  await audit(client, userId, { action: "calendar_link.deleted", entityType: "calendar_link", entityId: id });
  return { body: { success: true } };
});
