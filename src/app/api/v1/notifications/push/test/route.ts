import { z } from "zod";
import { pool } from "@/lib/auth";
import { ApiError, postRoute } from "@/server/api";
import { AttemptLimiter } from "@/server/attempt-limiter";
import { sendPush } from "@/server/push";

export const runtime = "nodejs";
const tests = new AttemptLimiter(10, 15 * 60_000);

/** Sends a sample to one device of the own account. */
export const POST = postRoute({ employees: true, schema: z.object({ endpoint: z.string().max(2000) }), invalid: "Ungültiges Gerät.", failed: "Die Testnachricht konnte nicht gesendet werden." }, async ({ userId, value }) => {
  const device = (await pool.query("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2", [userId, value.endpoint])).rows[0];
  if (!device) throw new ApiError("Dieses Gerät ist nicht angemeldet. Schalte Push-Nachrichten erneut ein.", 404);
  if (tests.isBlocked(userId)) throw new ApiError("Zu viele Testnachrichten. Versuche es in 15 Minuten erneut.", 429);
  tests.record(userId);
  const sent = await sendPush(device, { title: "Zeitlotse", body: "Push-Nachrichten funktionieren auf diesem Gerät.", tag: "test" }).catch(() => {
    throw new ApiError("Der Push-Dienst hat die Nachricht nicht angenommen. Prüfe, ob der Server ins Internet darf, und versuche es später erneut.", 502);
  });
  if (!sent) throw new ApiError("Dieses Gerät ist beim Push-Dienst nicht mehr angemeldet. Schalte Push-Nachrichten erneut ein.", 410);
  return { body: { success: true } };
});
