import { createECDH, randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as notifications from "@/app/api/v1/notifications/route";
import * as pushRoute from "@/app/api/v1/notifications/push/route";
import { POST as testPush } from "@/app/api/v1/notifications/push/test/route";
import * as exportRoute from "@/app/api/v1/privacy/export/route";
import { deliverNotifications, planNotifications, runNotifications } from "@/server/notification-worker";
import { enqueueNotification } from "@/server/notifications";
import { getVapidKeys, sendPush, type PushMessage, type PushSubscriptionData } from "@/server/push";
import { withUserTransaction } from "@/server/api";
import { call, configureSmtp, createUser, day, mails, pool, type TestUser } from "./helpers";

// The library that the sender uses as well; here it plays the part of the browser.
const ece = createRequire(import.meta.url)("http_ece") as { decrypt(data: Buffer, options: Record<string, unknown>): Buffer };

const settings = { missingDay: false, openInterval: false, openIntervalMinutes: 600, balance: false, balanceAboveMinutes: 1200, balanceBelowMinutes: -600, dayClosed: true, email: false };
function device() {
  const keys = createECDH("prime256v1");
  const auth = randomBytes(16);
  return { keys, auth, data: { endpoint: "https://push.example.com/" + randomUUID(), p256dh: keys.generateKeys().toString("base64url"), auth: auth.toString("base64url") } };
}
const add = async (user: TestUser, data: PushSubscriptionData) => expect((await call(pushRoute.POST, user, "POST", data)).status).toBe(201);
const endpoints = async (user: TestUser) => (await call(notifications.GET, user, "GET")).body.pushEndpoints;
const enqueue = (user: TestUser, date = day(-1)) => withUserTransaction(user.id, (client) => enqueueNotification(client, user.id, "day_closed", date));
const rows = async (user: TestUser) => (await pool.query("SELECT status, attempts, last_error, subscription_id IS NOT NULL AS push FROM notification_outbox WHERE user_id = $1 ORDER BY push, status", [user.id])).rows;
/** Collects what would be sent. */
function recorder(status: (endpoint: string) => number = () => 201) {
  const sent: Array<{ endpoint: string; message: PushMessage }> = [];
  const push = vi.fn(async (target: PushSubscriptionData, message: PushMessage) => sendPush(target, message, async (endpoint) => {
    const code = status(endpoint);
    if (code < 300) sent.push({ endpoint, message });
    return code;
  }));
  return { sent, push };
}

let user: TestUser;
beforeEach(async () => {
  await pool.query("DELETE FROM notification_settings");
  await pool.query("DELETE FROM notification_outbox");
  await pool.query("DELETE FROM push_subscriptions");
  await pool.query("DELETE FROM app_settings WHERE key LIKE 'smtp_%'");
  mails.length = 0;
  user = await createUser();
  expect((await call(notifications.PATCH, user, "PATCH", settings)).status).toBe(200);
});

describe("devices", () => {
  it("are validated and belong to one account", async () => {
    const { data } = device();
    expect((await call(pushRoute.POST, null, "POST", data)).status).toBe(401);
    for (const wrong of [{ endpoint: "https://127.0.0.1/x" }, { endpoint: "https://db/x" }, { endpoint: "http://push.example.com/x" }, { endpoint: "https://push.example.com:5432/x" }, { p256dh: "short" }, { auth: "a b" }]) {
      expect((await call(pushRoute.POST, user, "POST", { ...data, ...wrong })).status).toBe(400);
    }
    await add(user, data);
    await add(user, data);
    expect(await endpoints(user)).toEqual([data.endpoint]);

    const other = await createUser();
    expect(await endpoints(other)).toEqual([]);
    expect((await call(testPush, other, "POST", { endpoint: data.endpoint })).status).toBe(404);
    expect((await call(pushRoute.DELETE, other, "DELETE", { endpoint: data.endpoint })).status).toBe(200);
    expect((await call(pushRoute.DELETE, other, "DELETE", {})).status).toBe(200);
    expect(await endpoints(user)).toEqual([data.endpoint]);

    const exported = (await call(exportRoute.GET, user, "GET")).body;
    expect(exported.pushDevices).toHaveLength(1);
    expect(JSON.stringify(exported)).not.toContain(data.endpoint);
  });

  it("move to the next account of the same browser without waiting messages", async () => {
    const { data } = device();
    await add(user, data);
    await enqueue(user);
    const next = await createUser();
    await add(next, data);
    expect(await endpoints(user)).toEqual([]);
    expect(await endpoints(next)).toEqual([data.endpoint]);
    expect(await rows(user)).toEqual([]);
  });

  it("are limited to the ten newest", async () => {
    const all = Array.from({ length: 12 }, () => device().data);
    for (const data of all) await add(user, data);
    expect(await endpoints(user)).toEqual(all.slice(2).map((data) => data.endpoint));
  });
});

describe("sending", () => {
  it("encrypts for the device and signs with the same installation key", async () => {
    const { keys, auth, data } = device();
    const [first, second] = await Promise.all([getVapidKeys(), getVapidKeys()]);
    expect(second).toEqual(first);
    expect((await pool.query("SELECT value FROM app_settings WHERE key = 'vapid_keys'")).rows[0].value).not.toContain(first.publicKey);
    const message = { title: "Titel", body: "Überblick", tag: "1" };
    const post = vi.fn(async (...args: [string, Record<string, string | number>, Buffer, number]) => { void args; return 201; });
    expect(await sendPush(data, message, post)).toBe(true);
    const [endpoint, headers, body] = post.mock.calls[0];
    expect(endpoint).toBe(data.endpoint);
    expect(headers["Content-Encoding"]).toBe("aes128gcm");
    expect(headers.Authorization).toContain(first.publicKey);
    expect(body.toString("latin1")).not.toContain("Titel");
    expect(JSON.parse(ece.decrypt(body, { version: "aes128gcm", privateKey: keys, authSecret: auth.toString("base64url") }).toString())).toEqual(message);
  });

  it("works without a mail server, once per device and event", async () => {
    const devices = [device().data, device().data];
    for (const data of devices) await add(user, data);
    await enqueue(user);
    const { sent, push } = recorder();
    await deliverNotifications(undefined, push);
    expect(sent.map((item) => item.endpoint).sort()).toEqual(devices.map((data) => data.endpoint).sort());
    expect(sent[0].message.title).toBe("Arbeitstag abgeschlossen");
    // Neither a repeated check nor a device added later brings the event up again.
    await add(user, device().data);
    expect(await enqueue(user)).toBe(false);
    await deliverNotifications(undefined, push);
    expect(sent).toHaveLength(2);
  });

  it("goes out next to the e-mail, and each can be turned off", async () => {
    await configureSmtp();
    vi.stubEnv("SMTP_PASSWORD", "test");
    await add(user, device().data);
    expect((await call(notifications.PATCH, user, "PATCH", { ...settings, email: true })).status).toBe(200);
    await enqueue(user);
    const { sent, push } = recorder();
    await deliverNotifications(undefined, push);
    expect([sent.length, mails.length]).toEqual([1, 1]);
    await enqueue(user, day(0));
    expect((await call(notifications.PATCH, user, "PATCH", settings)).status).toBe(200);
    await deliverNotifications(undefined, push);
    expect([sent.length, mails.length]).toEqual([2, 1]);
  });

  it("retries a failure only for the device concerned and removes a device that is gone", async () => {
    const [good, broken, gone] = [device().data, device().data, device().data];
    for (const data of [good, broken, gone]) await add(user, data);
    await enqueue(user);
    const output = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { sent, push } = recorder((endpoint) => endpoint === good.endpoint ? 201 : endpoint === gone.endpoint ? 410 : 503);
      await deliverNotifications(undefined, push);
      expect(sent).toHaveLength(1);
      expect(await rows(user)).toEqual([{ status: "pending", attempts: 1, last_error: "PUSH 503", push: true }, { status: "sent", attempts: 1, last_error: null, push: true }]);
      expect(await endpoints(user)).toEqual([good.endpoint, broken.endpoint]);
      expect(JSON.stringify(output.mock.calls)).not.toContain("push.example.com");
    } finally { output.mockRestore(); }
  });

  it("plans reminders for push without a mail server, but no mails", async () => {
    expect((await call(notifications.PATCH, user, "PATCH", { ...settings, email: true, missingDay: true })).status).toBe(200);
    await pool.query("UPDATE notification_settings SET missing_day_since = $2 WHERE user_id = $1", [user.id, day(-2)]);
    const noon = new Date(day(0) + "T12:00:00Z");
    await planNotifications(noon, false);
    expect(await rows(user)).toEqual([]);
    await add(user, device().data);
    await planNotifications(noon, false);
    const planned = await rows(user);
    expect(planned).toHaveLength(2);
    expect(planned.every((row) => row.push)).toBe(true);
    await call(pushRoute.DELETE, user, "DELETE", {});
    await runNotifications();
    expect(await rows(user)).toEqual([]);
  });
});
