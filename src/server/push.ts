import type { PoolClient } from "pg";
import { generateRequestDetails, generateVAPIDKeys } from "web-push";
import { pool } from "@/lib/db-pool";
import { postPublic } from "@/server/public-fetch";
import { decryptSecret, encryptSecret } from "@/server/secrets";

export type PushSubscriptionData = { endpoint: string; p256dh: string; auth: string };
export type PushMessage = { title: string; body: string; tag: string };
type Post = typeof postPublic;

const MAX_DEVICES = 10;
const TIMEOUT_MS = 15_000;
/** How long the push service keeps a message for a phone that is switched off. */
const TTL_SECONDS = 24 * 60 * 60;

/** Key pair that identifies this installation at the push services. It is created on first use. */
export async function getVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const read = async () => (await pool.query("SELECT value FROM app_settings WHERE key = 'vapid_keys'")).rows[0]?.value as string | undefined;
  let stored = await read();
  if (!stored) {
    await pool.query("INSERT INTO app_settings (key, value) VALUES ('vapid_keys', $1) ON CONFLICT (key) DO NOTHING", [encryptSecret(JSON.stringify(generateVAPIDKeys()))]);
    // Read again: another request may have been faster.
    stored = (await read())!;
  }
  return JSON.parse(decryptSecret(stored));
}

export const listPushEndpoints = async (userId: string): Promise<string[]> =>
  (await pool.query("SELECT endpoint FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at", [userId])).rows.map((row) => row.endpoint);

export async function savePushSubscription(client: PoolClient, userId: string, { endpoint, p256dh, auth }: PushSubscriptionData): Promise<void> {
  // Someone else used this browser before. Deleting also drops messages still waiting for that account.
  await client.query("DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id <> $2", [endpoint, userId]);
  await client.query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)
     ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth WHERE push_subscriptions.user_id = EXCLUDED.user_id`,
    [userId, endpoint, p256dh, auth],
  );
  await client.query("DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint <> $2 AND id NOT IN (SELECT id FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT $3)", [userId, endpoint, MAX_DEVICES]);
}

/** Removes one device or, without an address, all devices of the account. */
export async function deletePushSubscriptions(client: PoolClient, userId: string, endpoint?: string): Promise<void> {
  await client.query("DELETE FROM push_subscriptions WHERE user_id = $1 AND ($2::text IS NULL OR endpoint = $2)", [userId, endpoint ?? null]);
}

/**
 * Sends one encrypted message; the push service cannot read it. Returns false if the device no longer
 * exists there, in which case it has been removed here as well.
 */
export async function sendPush({ endpoint, p256dh, auth }: PushSubscriptionData, message: PushMessage, post: Post = postPublic): Promise<boolean> {
  const keys = await getVapidKeys();
  const appUrl = process.env.BETTER_AUTH_URL ?? "";
  const details = generateRequestDetails({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), {
    TTL: TTL_SECONDS,
    vapidDetails: { subject: appUrl.startsWith("https://") ? new URL(appUrl).origin : "mailto:noreply@example.invalid", ...keys },
  });
  const status = await post(endpoint, details.headers as Record<string, string | number>, details.body as Buffer, TIMEOUT_MS);
  if (status === 404 || status === 410) {
    await pool.query("DELETE FROM push_subscriptions WHERE endpoint = $1", [endpoint]);
    return false;
  }
  if (status < 200 || status > 299) throw Object.assign(new Error("Der Push-Dienst hat die Nachricht abgelehnt."), { code: "PUSH", responseCode: status });
  return true;
}
