import { z } from "zod";
import { calendarDateSchema } from "@/lib/date-validation";
import { audit, writeRoute } from "@/server/api";

export const runtime = "nodejs";

const schema = z.object({ localDate: calendarDateSchema, note: z.string().trim().max(200) });

/** A note changes no figures, so closed days take one as well. An empty text removes it. */
export const POST = writeRoute({ employees: true, schema, invalid: "Eine Notiz darf höchstens 200 Zeichen lang sein.", failed: "Notiz konnte nicht gespeichert werden." }, async ({ client, userId, value: { localDate, note } }) => {
  if (note) await client.query("INSERT INTO day_notes (user_id, local_date, note) VALUES ($1, $2, $3) ON CONFLICT (user_id, local_date) DO UPDATE SET note = EXCLUDED.note, updated_at = now()", [userId, localDate, note]);
  else await client.query("DELETE FROM day_notes WHERE user_id = $1 AND local_date = $2", [userId, localDate]);
  // Without the text: the log cannot be deleted from, a note can.
  await audit(client, userId, { action: note ? "day_note.saved" : "day_note.deleted", entityType: "day_note", details: { localDate } });
  return { body: { success: true, note: note || null } };
});
