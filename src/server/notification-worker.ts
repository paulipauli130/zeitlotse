import { MAX_AGE_HOURS, MAX_ATTEMPTS, retryDelay, type NotificationEvent } from "@/domain/notification/rules";
import { notificationMail, notificationPush } from "@/domain/notification/texts";
import { pool } from "@/lib/db-pool";
import { getRuntimeSmtpConfig } from "@/server/admin-settings";
import { errorCode, sendMail } from "@/server/mail";
import { planAccount, stillApplies } from "@/server/notifications";
import { sendPush } from "@/server/push";
import { unsubscribeUrl } from "@/server/unsubscribe";

const INTERVAL_MS = 60_000;
const SMTP_TIMEOUT_MS = 20_000;
/** Longer than sending can take. After a crash another worker takes over the mail when it ends. */
const LEASE_MINUTES = 10;
const MAX_PER_RUN = 50;
const KEEP_DAYS = 90;

type Sender = typeof sendMail;

const log = (message: string, details: Record<string, unknown>) =>
  console.error(JSON.stringify({ level: "error", source: "zeitlotse-notifications", timestamp: new Date().toISOString(), message, ...details }));

/** An unreadable stored password must not keep push messages back. */
const mailConfigured = async () => Boolean(await getRuntimeSmtpConfig().catch((error) => { log("Mailserver-Einstellungen sind nicht lesbar.", { error: errorCode(error) }); return null; }));

export async function planNotifications(now = new Date(), mail = true): Promise<void> {
  const users = await pool.query(
    `SELECT s.user_id FROM notification_settings s JOIN app_users u ON u.id = s.user_id
     WHERE (s.missing_day OR s.open_interval OR s.balance OR s.target_reached) AND u.email_verified AND u.locked_at IS NULL
       AND (s.email AND $1::boolean OR EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = s.user_id)) ORDER BY s.user_id`,
    [mail],
  );
  for (const { user_id: userId } of users.rows) {
    // One broken account must not keep the others from being checked.
    try { await planAccount(userId, now, mail); }
    catch (error) { log("Benachrichtigungen konnten nicht geprüft werden.", { error: errorCode(error) }); }
  }
}

/** Takes the next due message, e-mails only with a mail server. SKIP LOCKED and the lease keep parallel workers from getting the same one. */
async function claim(mail: boolean): Promise<{ id: string; user_id: string; subscription_id: string | null; event: NotificationEvent; local_date: string; attempts: number } | undefined> {
  return (await pool.query(
    `UPDATE notification_outbox SET attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => $1)
     WHERE id = (SELECT id FROM notification_outbox WHERE status = 'pending' AND next_attempt_at <= now() AND (subscription_id IS NOT NULL OR $2) ORDER BY next_attempt_at, id LIMIT 1 FOR UPDATE SKIP LOCKED)
     RETURNING id, user_id, subscription_id, event, local_date, attempts`,
    [LEASE_MINUTES, mail],
  )).rows[0];
}

export async function deliverNotifications(send: Sender = sendMail, push: typeof sendPush = sendPush): Promise<void> {
  // Mails that are out of date, and those whose worker disappeared during the last attempt.
  await pool.query("UPDATE notification_outbox SET status = 'cancelled', finished_at = now() WHERE status = 'pending' AND next_attempt_at <= now() AND created_at < now() - make_interval(hours => $1)", [MAX_AGE_HOURS]);
  await pool.query("UPDATE notification_outbox SET status = 'failed', finished_at = now(), last_error = COALESCE(last_error, 'INTERRUPTED') WHERE status = 'pending' AND next_attempt_at <= now() AND attempts >= $1", [MAX_ATTEMPTS]);
  const mailReady = await mailConfigured();
  const baseUrl = process.env.BETTER_AUTH_URL || "http://localhost:3180";
  for (let count = 0; count < MAX_PER_RUN; count++) {
    const mail = await claim(mailReady);
    if (!mail) return;
    // The number of attempts identifies this claim: a worker that lost its lease changes nothing.
    const finish = (status: "sent" | "failed" | "cancelled", error: string | null = null) =>
      pool.query("UPDATE notification_outbox SET status = $3, last_error = $4, finished_at = now() WHERE id = $1 AND attempts = $2 AND status = 'pending'", [mail.id, mail.attempts, status, error]);
    try {
      const user = (await pool.query(
        `SELECT u.email, s.email AS by_mail FROM app_users u JOIN notification_settings s ON s.user_id = u.id WHERE u.id = $1 AND u.email_verified AND u.locked_at IS NULL`,
        [mail.user_id],
      )).rows[0];
      if (!user || !await stillApplies(mail.user_id, mail.event, mail.local_date)) { await finish("cancelled"); continue; }
      if (mail.subscription_id) {
        const device = (await pool.query("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE id = $1", [mail.subscription_id])).rows[0];
        // Removed in the meantime, either here or at the push service: its entry is gone as well.
        if (!device || !await push(device, { ...notificationPush(mail.event), tag: mail.id })) continue;
        await finish("sent");
        continue;
      }
      if (!user.by_mail) { await finish("cancelled"); continue; }
      const content = notificationMail(mail.event, baseUrl, unsubscribeUrl(baseUrl, mail.user_id, mail.event));
      // The same Message-ID for every attempt lets mail programs recognise a repetition after a crash.
      await send(user.email, content, { timeoutMs: SMTP_TIMEOUT_MS, messageId: "<" + mail.id + "@" + new URL(baseUrl).hostname + ">" });
    } catch (error) {
      const delay = retryDelay(mail.attempts);
      const code = errorCode(error);
      if (delay === null) await finish("failed", code);
      else await pool.query("UPDATE notification_outbox SET next_attempt_at = now() + make_interval(mins => $3), last_error = $4 WHERE id = $1 AND attempts = $2 AND status = 'pending'", [mail.id, mail.attempts, delay, code]);
      log(delay === null ? "Benachrichtigung endgültig fehlgeschlagen." : "Benachrichtigung fehlgeschlagen, neuer Versuch folgt.", { id: mail.id, attempt: mail.attempts, error: code });
      continue;
    }
    // Outside the try block: a mail that was sent must never be scheduled again because of this update.
    await finish("sent");
  }
}

export async function runNotifications(): Promise<void> {
  // Without a mail server no mails are planned, or they would all go out once one is set up.
  await planNotifications(new Date(), await mailConfigured());
  await deliverNotifications();
  await pool.query("DELETE FROM notification_outbox WHERE status <> 'pending' AND finished_at < now() - make_interval(days => $1)", [KEEP_DAYS]);
}

type WorkerGlobal = typeof globalThis & { __zeitlotseNotificationWorker?: boolean };

/** Runs inside the app process. Further processes are safe, because the database hands out the mails. */
export function startNotificationWorker(): void {
  const root = globalThis as WorkerGlobal;
  if (root.__zeitlotseNotificationWorker) return;
  root.__zeitlotseNotificationWorker = true;
  let lastError = "";
  const run = async () => {
    try { await runNotifications(); lastError = ""; }
    catch (error) {
      const code = errorCode(error);
      // A lasting problem, e.g. an unreachable database, is logged once instead of every minute.
      if (code !== lastError) log("Benachrichtigungen sind gestört.", { error: code });
      lastError = code;
    }
    setTimeout(run, INTERVAL_MS).unref();
  };
  setTimeout(run, 10_000).unref();
}
