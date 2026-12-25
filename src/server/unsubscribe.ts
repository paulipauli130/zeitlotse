import { createHmac, timingSafeEqual } from "node:crypto";
import { notificationEvents, type NotificationEvent } from "@/domain/notification/rules";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function sign(payload: string): Buffer {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET ist nicht ausreichend konfiguriert.");
  // The prefix keeps this signature from ever being valid for another purpose of the same secret.
  return createHmac("sha256", secret).update("zeitlotse:unsubscribe:v1:" + payload).digest();
}

/** Allows exactly one thing: turning off e-mails of this account. It does not expire, like the mail it is in. */
export function createUnsubscribeToken(userId: string, event: NotificationEvent): string {
  const payload = Buffer.from(event + ":" + userId).toString("base64url");
  return payload + "." + sign(payload).toString("base64url");
}

export function readUnsubscribeToken(token: string): { userId: string; event: NotificationEvent } | null {
  const [payload, signature, rest] = token.split(".");
  if (!payload || !signature || rest !== undefined) return null;
  const expected = sign(payload);
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  const [event, userId] = Buffer.from(payload, "base64url").toString("utf8").split(":");
  const known = notificationEvents.find((name) => name === event);
  return known && UUID.test(userId ?? "") ? { userId, event: known } : null;
}

/** The token follows "#", which browsers never send: it cannot end up in the logs of a server or proxy. */
export const unsubscribeUrl = (baseUrl: string, userId: string, event: NotificationEvent) =>
  new URL("/unsubscribe", baseUrl).href + "#" + createUnsubscribeToken(userId, event);
