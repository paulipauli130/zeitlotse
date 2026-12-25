import { NextResponse } from "next/server";
import { z } from "zod";
import { notificationEvents } from "@/domain/notification/rules";
import { eventName } from "@/domain/notification/texts";
import { audit, NO_STORE, serverError, withUserTransaction } from "@/server/api";
import { turnOffNotifications } from "@/server/notifications";
import { readJson } from "@/server/request-body";
import { isTrustedRequestOrigin } from "@/server/security";
import { readUnsubscribeToken } from "@/server/unsubscribe";

export const runtime = "nodejs";
const schema = z.object({ token: z.string().max(300), all: z.boolean().default(false) });
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/**
 * The only write without a session: the signed link from the mail takes its place. It can do no more
 * than turn off mails. The link itself changes nothing, because mail scanners open links on their own.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isTrustedRequestOrigin(request)) return json({ error: "Ungültiger Request-Ursprung." }, 403);
  const parsed = schema.safeParse(await readJson(request));
  const link = parsed.success ? readUnsubscribeToken(parsed.data.token) : null;
  if (!parsed.success || !link) return json({ error: "Dieser Abmeldelink ist ungültig." }, 400);
  const events = parsed.data.all ? notificationEvents : [link.event];
  try {
    await withUserTransaction(link.userId, async (client) => {
      if (!(await client.query("SELECT 1 FROM app_users WHERE id = $1", [link.userId])).rowCount) return;
      await turnOffNotifications(client, link.userId, events);
      await audit(client, link.userId, { action: "notifications.unsubscribed", entityType: "notification_settings", details: { events } });
    });
    return json({ success: true, name: parsed.data.all ? null : eventName(link.event) });
  } catch (error) {
    return serverError(link.userId, request, error, "Die Abmeldung ist fehlgeschlagen. Versuche es später erneut.");
  }
}
