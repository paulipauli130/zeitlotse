import { z } from "zod";
import { pool } from "@/lib/auth";
import { getRuntimeSmtpConfig } from "@/server/admin-settings";
import { getTimeFormat } from "@/server/account";
import { audit, readRoute, writeRoute } from "@/server/api";
import { getVapidKeys, listPushEndpoints } from "@/server/push";
import { getNotificationSettings, saveNotificationSettings } from "@/server/notifications";

export const runtime = "nodejs";

const threshold = z.number().int().min(-60_000).max(60_000).nullable();
const schema = z.object({
  missingDay: z.boolean(),
  openInterval: z.boolean(),
  openIntervalMinutes: z.number().int().min(60).max(2880),
  balance: z.boolean(),
  balanceAboveMinutes: threshold,
  balanceBelowMinutes: threshold,
  dayClosed: z.boolean(),
  // Pages opened before the update do not send it yet.
  targetReached: z.boolean().default(false),
  email: z.boolean(),
}).refine((value) => !value.balance || value.balanceAboveMinutes !== null || value.balanceBelowMinutes !== null)
  .refine((value) => value.balanceAboveMinutes === null || value.balanceBelowMinutes === null || value.balanceBelowMinutes < value.balanceAboveMinutes);

export const GET = readRoute("Benachrichtigungen konnten nicht geladen werden.", async ({ userId }) => ({
  settings: await getNotificationSettings(pool, userId),
  timeFormat: await getTimeFormat(userId),
  // An unreadable stored password means the same for this page: nothing can be sent.
  mailConfigured: Boolean(await getRuntimeSmtpConfig().catch(() => null)),
  pushKey: await getVapidKeys().then((keys) => keys.publicKey, () => null),
  pushEndpoints: await listPushEndpoints(userId),
}));

export const PATCH = writeRoute({ employees: true, schema, invalid: "Bitte prüfe die Grenzwerte.", failed: "Benachrichtigungen konnten nicht gespeichert werden." }, async ({ client, userId, value }) => {
  await saveNotificationSettings(client, userId, value);
  await audit(client, userId, { action: "notifications.updated", entityType: "notification_settings", details: value });
  return { body: { success: true, settings: value } };
});
