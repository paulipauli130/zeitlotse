import { z } from "zod";
import { MAX_CALENDAR_BYTES } from "@/domain/calendar/ical";
import { pool } from "@/lib/auth";
import { ApiError, postRoute } from "@/server/api";
import { AttemptLimiter } from "@/server/attempt-limiter";
import { fetchPublicText } from "@/server/public-fetch";
import { decryptSecret } from "@/server/secrets";

export const runtime = "nodejs";
const requests = new AttemptLimiter(30, 15 * 60_000);

/** Loads the calendar behind a stored link. The browser evaluates it, as it does with a chosen file. */
export const POST = postRoute({ schema: z.object({ id: z.string().uuid() }), invalid: "Ungültiger Kalenderlink.", failed: "Kalender konnte nicht abgerufen werden." }, async ({ userId, value: { id } }) => {
  const link = (await pool.query("SELECT encrypted_url FROM calendar_links WHERE id = $1 AND user_id = $2", [id, userId])).rows[0];
  if (!link) throw new ApiError("Kalenderlink nicht gefunden.", 404);
  if (requests.isBlocked(userId)) throw new ApiError("Zu viele Abrufe. Versuche es in 15 Minuten erneut.", 429);
  requests.record(userId);
  let url: string;
  try { url = decryptSecret(link.encrypted_url); } catch { throw new ApiError("Der gespeicherte Link ist nicht mehr lesbar. Lösche ihn und lege ihn neu an."); }
  const content = await fetchPublicText(url, MAX_CALENDAR_BYTES).catch(() => {
    // One message for all causes: the answer must not reveal anything about the server's network.
    throw new ApiError("Der Kalender konnte nicht abgerufen werden. Prüfe, ob der Link öffentlich erreichbar und noch gültig ist.", 502);
  });
  if (!content.trimStart().replace(/^\uFEFF/, "").toUpperCase().startsWith("BEGIN:VCALENDAR")) throw new ApiError("Unter diesem Link liegt kein iCal-Kalender.", 502);
  return { body: { content } };
});
