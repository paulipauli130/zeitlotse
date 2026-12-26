import { z } from "zod";
import { audit, writeRoute } from "@/server/api";
import { parsePublicUrl } from "@/server/public-fetch";
import { deletePushSubscriptions, savePushSubscription } from "@/server/push";

export const runtime = "nodejs";

const endpoint = z.string().max(2000).refine((value) => parsePublicUrl(value) !== null);
const base64url = (length: number) => z.string().regex(/^[\w-]+$/).length(length);
// Fixed lengths: an uncompressed P-256 point has 65 bytes, the shared secret 16.
const subscription = z.object({ endpoint, p256dh: base64url(87), auth: base64url(22) });

export const POST = writeRoute({ employees: true, schema: subscription, invalid: "Dieser Browser hat keine gültigen Push-Daten geliefert.", failed: "Push-Nachrichten konnten nicht eingeschaltet werden." }, async ({ client, userId, value }) => {
  await savePushSubscription(client, userId, value);
  await audit(client, userId, { action: "notifications.push_enabled", entityType: "push_subscription" });
  return { body: { success: true }, status: 201 };
});

export const DELETE = writeRoute({ employees: true, schema: z.object({ endpoint: z.string().max(2000).optional() }), invalid: "Ungültiges Gerät.", failed: "Push-Nachrichten konnten nicht ausgeschaltet werden." }, async ({ client, userId, value }) => {
  await deletePushSubscriptions(client, userId, value.endpoint);
  await audit(client, userId, { action: "notifications.push_disabled", entityType: "push_subscription", details: { all: !value.endpoint } });
  return { body: { success: true } };
});
