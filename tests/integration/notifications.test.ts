import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as notifications from "@/app/api/v1/notifications/route";
import { POST as unsubscribe } from "@/app/api/v1/notifications/unsubscribe/route";
import { POST as close } from "@/app/api/v1/workdays/close/route";
import * as exportRoute from "@/app/api/v1/privacy/export/route";
import { MAX_ATTEMPTS } from "@/domain/notification/rules";
import { deliverNotifications, planNotifications, runNotifications } from "@/server/notification-worker";
import { planAccount, type NotificationSettings } from "@/server/notifications";
import { call, configureSmtp, createUser, day, mails, ORIGIN, pool, type TestUser } from "./helpers";

const off: NotificationSettings = { missingDay: false, openInterval: false, openIntervalMinutes: 600, balance: false, balanceAboveMinutes: 1200, balanceBelowMinutes: -600, dayClosed: false, targetReached: false, email: true };
const noon = (date: string) => new Date(date + "T12:00:00Z");
const outbox = async (user: TestUser) => (await pool.query("SELECT event, local_date, status, attempts, last_error FROM notification_outbox WHERE user_id = $1 ORDER BY event, local_date", [user.id])).rows;
const save = async (user: TestUser, value: Partial<NotificationSettings>) => { const result = await call(notifications.PATCH, user, "PATCH", { ...off, ...value }); expect(result.status).toBe(200); };
const enqueue = (user: TestUser, count = 1) => pool.query("INSERT INTO notification_outbox (user_id, event, local_date) SELECT $1, 'day_closed', '2027-01-01'::date + n FROM generate_series(1, $2::int) AS n", [user.id, count]);
const due = () => pool.query("UPDATE notification_outbox SET next_attempt_at = now() WHERE status = 'pending'");
const link = (text: string) => /unsubscribe#(\S+)/.exec(text)![1];

let user: TestUser;
beforeEach(async () => {
  vi.stubEnv("SMTP_PASSWORD", "test");
  await configureSmtp();
  await pool.query("DELETE FROM notification_settings");
  await pool.query("DELETE FROM notification_outbox");
  mails.length = 0;
  user = await createUser();
});
afterAll(() => pool.query("DELETE FROM app_settings WHERE key LIKE 'smtp_%'"));

describe("settings", () => {
  it("are off by default, validated and kept per account", async () => {
    expect((await call(notifications.GET, user, "GET")).body).toEqual({ settings: off, timeFormat: "clock", mailConfigured: true, pushKey: expect.any(String), pushEndpoints: [] });
    expect((await call(notifications.GET, null, "GET")).status).toBe(401);
    for (const wrong of [{ openIntervalMinutes: 59 }, { openIntervalMinutes: 2881 }, { balanceAboveMinutes: -600 }, { balance: true, balanceAboveMinutes: null, balanceBelowMinutes: null }]) {
      expect((await call(notifications.PATCH, user, "PATCH", { ...off, ...wrong })).status).toBe(400);
    }
    await save(user, { balance: true, balanceBelowMinutes: null, openIntervalMinutes: 540 });
    expect((await call(notifications.GET, user, "GET")).body.settings).toEqual({ ...off, balance: true, balanceBelowMinutes: null, openIntervalMinutes: 540 });
    expect((await call(notifications.GET, await createUser(), "GET")).body.settings).toEqual(off);
    expect((await call(exportRoute.GET, user, "GET")).body.notificationSettings).toMatchObject({ balance: true });
  });
});

describe("planning", () => {
  it("does nothing while everything is off", async () => {
    await pool.query("INSERT INTO ledger_entries (user_id, entry_type, amount_minutes, source_key) VALUES ($1, 'manual_adjustment', 5000, 'a')", [user.id]);
    await planNotifications();
    expect((await call(close, user, "POST", { localDate: day(-1) })).status).toBe(200);
    expect(await outbox(user)).toEqual([]);
  });

  it("reminds once of each missing day, but not of recorded, closed or older ones", async () => {
    await save(user, { missingDay: true });
    await planAccount(user.id, noon(day(0)));
    expect(await outbox(user)).toEqual([]);
    await pool.query("UPDATE notification_settings SET missing_day_since = $2 WHERE user_id = $1", [user.id, day(-4)]);
    await pool.query("INSERT INTO absences (user_id, absence_type, starts_on, ends_on, idempotency_key) VALUES ($1, 'vacation', $2, $2, gen_random_uuid())", [user.id, day(-3)]);
    expect((await call(close, user, "POST", { localDate: day(-2) })).status).toBe(200);
    // Parallel and repeated checks share one key.
    await Promise.all([1, 2, 3].map(() => planAccount(user.id, noon(day(0)))));
    expect((await outbox(user)).map((row) => row.local_date)).toEqual([day(-4), day(-1)]);
    // Saving again must not move the beginning.
    await save(user, { missingDay: true, dayClosed: true });
    expect((await pool.query("SELECT missing_day_since FROM notification_settings WHERE user_id = $1", [user.id])).rows[0].missing_day_since).toBe(day(-4));
  });

  it("reports a long interval once, even past midnight", async () => {
    await save(user, { openInterval: true });
    const workday = (await pool.query("INSERT INTO workdays (user_id, local_date, target_minutes) VALUES ($1, $2, 480) RETURNING id", [user.id, day(-1)])).rows[0].id;
    await pool.query("INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, idempotency_key) VALUES ($1, $2, 'work', $3, gen_random_uuid())", [user.id, workday, noon(day(-1))]);
    const at = (minutes: number) => new Date(noon(day(-1)).getTime() + minutes * 60_000);
    await planAccount(user.id, at(599));
    expect(await outbox(user)).toEqual([]);
    await planAccount(user.id, at(600));
    await planAccount(user.id, at(1000));
    expect(await outbox(user)).toMatchObject([{ event: "open_interval", local_date: day(-1), status: "pending" }]);
    // Clocked out in the meantime: the mail would be wrong now.
    await pool.query("UPDATE time_entries SET ends_at = starts_at + interval '8 hours' WHERE user_id = $1", [user.id]);
    await deliverNotifications();
    expect(mails).toHaveLength(0);
    expect(await outbox(user)).toMatchObject([{ status: "cancelled" }]);
  });

  it("reports the balance only when it leaves the range", async () => {
    await save(user, { balance: true });
    const book = (minutes: number, key: string) => pool.query("INSERT INTO ledger_entries (user_id, entry_type, amount_minutes, source_key) VALUES ($1, 'manual_adjustment', $2, $3)", [user.id, minutes, key]);
    const dates = async () => (await outbox(user)).map((row) => row.local_date);
    await book(1200, "a");
    await planAccount(user.id, noon("2027-01-10"));
    expect(await dates()).toEqual([]);
    await book(1, "b");
    await planAccount(user.id, noon("2027-01-10"));
    await planAccount(user.id, noon("2027-01-11"));
    expect(await dates()).toEqual(["2027-01-10"]);
    await book(-1, "c");
    await planAccount(user.id, noon("2027-01-12"));
    await book(-2000, "d");
    await planAccount(user.id, noon("2027-01-12"));
    // The second crossing of a day is not lost, but follows on the next one.
    await book(5000, "e");
    await planAccount(user.id, noon("2027-01-12"));
    expect(await dates()).toEqual(["2027-01-10", "2027-01-12"]);
    await planAccount(user.id, noon("2027-01-13"));
    expect(await dates()).toEqual(["2027-01-10", "2027-01-12", "2027-01-13"]);
  });
});

describe("worker", () => {
  it("sends the confirmation of a closed day outside the request and only once", async () => {
    await save(user, { dayClosed: true });
    expect((await call(close, user, "POST", { localDate: day(-1) })).status).toBe(200);
    expect((await call(close, user, "POST", { localDate: day(-1) })).status).toBe(409);
    // Catching up on older days sends nothing.
    expect((await call(close, user, "POST", { localDate: day(-2) })).status).toBe(200);
    expect(mails).toHaveLength(0);
    await runNotifications();
    await runNotifications();
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe(user.email);
    expect(mails[0].text).not.toContain(day(-1));
    expect(await outbox(user)).toMatchObject([{ status: "sent", attempts: 1 }]);
  });

  it("hands every mail to exactly one of several workers", async () => {
    await save(user, { dayClosed: true });
    await enqueue(user, 20);
    const sent: string[] = [];
    const send = vi.fn(async (...args: unknown[]) => { await new Promise((resolve) => setTimeout(resolve, 5)); sent.push((args[2] as { messageId: string }).messageId); });
    await Promise.all([1, 2, 3, 4].map(() => deliverNotifications(send)));
    expect(sent).toHaveLength(20);
    expect(new Set(sent).size).toBe(20);
  });

  it("waits after a failure, gives up in the end and logs neither address nor link", async () => {
    await save(user, { dayClosed: true });
    await enqueue(user);
    const output = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const send = vi.fn(async () => { throw Object.assign(new Error("550 <" + user.email + "> rejected"), { code: "EENVELOPE", responseCode: 550 }); });
    try {
      await deliverNotifications(send);
      await deliverNotifications(send);
      expect(send).toHaveBeenCalledTimes(1);
      const wait = (await pool.query("SELECT EXTRACT(EPOCH FROM next_attempt_at - now()) / 60 AS minutes FROM notification_outbox")).rows[0].minutes;
      expect(Number(wait)).toBeGreaterThan(4);
      expect(Number(wait)).toBeLessThanOrEqual(5);
      for (let attempt = 2; attempt <= MAX_ATTEMPTS + 2; attempt++) { await due(); await deliverNotifications(send); }
      expect(send).toHaveBeenCalledTimes(MAX_ATTEMPTS);
      expect(await outbox(user)).toMatchObject([{ status: "failed", attempts: MAX_ATTEMPTS, last_error: "EENVELOPE 550" }]);
      const logged = JSON.stringify(output.mock.calls);
      expect(logged).toContain("EENVELOPE");
      expect(logged).not.toMatch(/@|unsubscribe/);
    } finally { output.mockRestore(); }
  });

  it("takes over the mail of a worker that disappeared", async () => {
    await save(user, { dayClosed: true });
    await enqueue(user);
    await pool.query("UPDATE notification_outbox SET attempts = 1, next_attempt_at = now() + interval '10 minutes'");
    await deliverNotifications();
    expect(mails).toHaveLength(0);
    await due();
    await deliverNotifications();
    expect(mails).toHaveLength(1);
    // The same during the last attempt: it must not stay open for ever.
    await pool.query("UPDATE notification_outbox SET status = 'pending', finished_at = NULL, attempts = $1, next_attempt_at = now()", [MAX_ATTEMPTS]);
    await deliverNotifications();
    expect(await outbox(user)).toMatchObject([{ status: "failed", last_error: "INTERRUPTED" }]);
  });

  it("drops mails that are outdated, switched off or belong to a locked account", async () => {
    await save(user, { dayClosed: true });
    const check = async (change: string) => {
      await pool.query("DELETE FROM notification_outbox");
      await enqueue(user);
      await pool.query(change, [user.id]);
      await deliverNotifications();
      expect(await outbox(user)).toMatchObject([{ status: "cancelled" }]);
    };
    await check("UPDATE notification_outbox SET created_at = now() - interval '49 hours' WHERE user_id = $1");
    await check("UPDATE app_users SET locked_at = now() WHERE id = $1");
    await pool.query("UPDATE app_users SET locked_at = NULL WHERE id = $1", [user.id]);
    await check("UPDATE notification_settings SET day_closed = false WHERE user_id = $1");
    expect(mails).toHaveLength(0);
  });

  it("keeps mails while no mail server is set up", async () => {
    await save(user, { dayClosed: true });
    await enqueue(user);
    await pool.query("DELETE FROM app_settings WHERE key = 'smtp_host'");
    await runNotifications();
    expect(await outbox(user)).toMatchObject([{ status: "pending", attempts: 0 }]);
  });
});

describe("unsubscribe link", () => {
  it("works without a session, for one event or all", async () => {
    await save(user, { dayClosed: true, missingDay: true });
    await enqueue(user);
    await deliverNotifications();
    const token = link(mails[0].text);
    expect(mails[0].text).toContain(ORIGIN + "/unsubscribe#");
    const settings = async () => (await call(notifications.GET, user, "GET")).body.settings;

    expect((await call(unsubscribe, null, "POST", { token: token.slice(0, -3) + "AAA" })).status).toBe(400);
    expect((await settings()).dayClosed).toBe(true);
    expect((await unsubscribe(new Request(ORIGIN, { method: "POST", headers: { Origin: "https://evil.example.test" }, body: JSON.stringify({ token }) }))).status).toBe(403);
    expect((await call(unsubscribe, null, "POST", { token })).body).toEqual({ success: true, name: "Tagesabschluss" });
    expect(await settings()).toMatchObject({ dayClosed: false, missingDay: true });
    expect((await call(unsubscribe, null, "POST", { token, all: true })).body.name).toBeNull();
    expect(await settings()).toEqual(off);
    // Repeating it is harmless, also after the account is gone.
    await pool.query("DELETE FROM app_users WHERE id = $1", [user.id]);
    expect((await call(unsubscribe, null, "POST", { token })).status).toBe(200);
  });
});
