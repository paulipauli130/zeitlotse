import type { Pool, PoolClient } from "pg";
import { addDays } from "@/domain/time/calendar";
import { balanceZone, entersZone, isOpenTooLong, localClock, missingDays, MISSING_DAY_LOOKBACK, type BalanceZone, type NotificationEvent } from "@/domain/notification/rules";
import { pool } from "@/lib/db-pool";
import { withUserTransaction } from "@/server/api";
import { calculateDays, loadTodayProgress, type TodayProgress } from "@/server/workdays";

type Queryable = Pool | PoolClient;

export type NotificationSettings = {
  missingDay: boolean;
  openInterval: boolean;
  openIntervalMinutes: number;
  balance: boolean;
  /** Null switches off this direction. */
  balanceAboveMinutes: number | null;
  balanceBelowMinutes: number | null;
  dayClosed: boolean;
  targetReached: boolean;
  /** Send by e-mail. Devices with push messages are independent of this. */
  email: boolean;
};

const DEFAULTS: NotificationSettings = {
  missingDay: false, openInterval: false, openIntervalMinutes: 600, balance: false, balanceAboveMinutes: 1200, balanceBelowMinutes: -600, dayClosed: false, targetReached: false, email: true,
};

export async function getNotificationSettings(db: Queryable, userId: string): Promise<NotificationSettings> {
  return (await db.query(
    `SELECT missing_day AS "missingDay", open_interval AS "openInterval", open_interval_minutes AS "openIntervalMinutes", balance,
       balance_above_minutes AS "balanceAboveMinutes", balance_below_minutes AS "balanceBelowMinutes", day_closed AS "dayClosed", target_reached AS "targetReached", email
     FROM notification_settings WHERE user_id = $1`,
    [userId],
  )).rows[0] ?? DEFAULTS;
}

export async function saveNotificationSettings(client: PoolClient, userId: string, value: NotificationSettings): Promise<void> {
  await client.query(
    `INSERT INTO notification_settings AS s (user_id, missing_day, missing_day_since, open_interval, open_interval_minutes, balance, balance_above_minutes, balance_below_minutes, day_closed, email, target_reached)
     SELECT id, $2, (now() AT TIME ZONE timezone)::date, $3, $4, $5, $6, $7, $8, $9, $10 FROM app_users WHERE id = $1
     ON CONFLICT (user_id) DO UPDATE SET
       missing_day_since = CASE WHEN s.missing_day THEN s.missing_day_since ELSE EXCLUDED.missing_day_since END,
       balance_zone = CASE WHEN s.balance AND (s.balance_above_minutes, s.balance_below_minutes) IS NOT DISTINCT FROM (EXCLUDED.balance_above_minutes, EXCLUDED.balance_below_minutes)
         THEN s.balance_zone ELSE 'inside' END,
       missing_day = EXCLUDED.missing_day, open_interval = EXCLUDED.open_interval, open_interval_minutes = EXCLUDED.open_interval_minutes, balance = EXCLUDED.balance,
       balance_above_minutes = EXCLUDED.balance_above_minutes, balance_below_minutes = EXCLUDED.balance_below_minutes, day_closed = EXCLUDED.day_closed, email = EXCLUDED.email, target_reached = EXCLUDED.target_reached, updated_at = now()`,
    [userId, value.missingDay, value.openInterval, value.openIntervalMinutes, value.balance, value.balanceAboveMinutes, value.balanceBelowMinutes, value.dayClosed, value.email, value.targetReached],
  );
}

/** Column of the switch per event. Only these fixed names ever reach the SQL text. */
const switches: Record<NotificationEvent, string> = { missing_day: "missing_day", open_interval: "open_interval", balance: "balance", day_closed: "day_closed", target_reached: "target_reached" };

export async function turnOffNotifications(client: PoolClient, userId: string, events: readonly NotificationEvent[]): Promise<void> {
  await client.query("UPDATE notification_settings SET " + events.map((event) => switches[event] + " = false").join(", ") + ", updated_at = now() WHERE user_id = $1", [userId]);
}

/**
 * Puts an event that is turned on into the outbox: once for the e-mail and once for each device. The
 * locked user row makes this repeatable, and a device added later is not told about old events. Only
 * entries that were dropped unsent may be used again.
 */
export async function enqueueNotification(client: PoolClient, userId: string, event: NotificationEvent, localDate: string, mail = true): Promise<boolean> {
  const result = await client.query(
    `INSERT INTO notification_outbox AS o (user_id, event, local_date, subscription_id)
     SELECT s.user_id, $2, $3::date, target.id FROM notification_settings s
     CROSS JOIN LATERAL (SELECT NULL::uuid AS id WHERE s.email AND $4::boolean UNION ALL SELECT id FROM push_subscriptions p WHERE p.user_id = s.user_id) target
     WHERE s.user_id = $1 AND s.${switches[event]}
       AND NOT EXISTS (SELECT 1 FROM notification_outbox x WHERE x.user_id = $1 AND x.event = $2 AND x.local_date = $3::date AND x.status <> 'cancelled')
     ON CONFLICT (user_id, event, local_date, subscription_id) DO UPDATE
       SET status = 'pending', attempts = 0, next_attempt_at = now(), last_error = NULL, created_at = now(), finished_at = NULL
       WHERE o.status = 'cancelled'`,
    [userId, event, localDate, mail],
  );
  return Boolean(result.rowCount);
}

/** Missing days as the report shows them, limited to the given range. */
async function findMissingDays(db: Queryable, userId: string, from: string, to: string, clock: { date: string; hour: number }, since: string): Promise<string[]> {
  const [figures, closed] = [
    await calculateDays(db, userId, from, to),
    await db.query("SELECT local_date FROM workdays WHERE user_id = $1 AND status = 'closed' AND local_date BETWEEN $2::date AND $3::date", [userId, from, to]),
  ];
  const closedDates = new Set(closed.rows.map((row) => row.local_date as string));
  return missingDays(figures.map((day) => ({
    localDate: day.localDate, targetMinutes: day.targetMinutes, recorded: day.hasWork || day.hasCredit || day.hasOpenEntry, closed: closedDates.has(day.localDate),
  })), clock, since);
}

const openWork = async (db: Queryable, userId: string): Promise<Date | null> =>
  (await db.query("SELECT starts_at FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND ends_at IS NULL", [userId])).rows[0]?.starts_at ?? null;

const targetReached = (progress: TodayProgress) => progress.working && !progress.onBreak && progress.neededMinutes !== null && progress.liveMinutes >= progress.neededMinutes;

/** Checks one account and fills its outbox. The user row is locked, so parallel workers take turns. */
export function planAccount(userId: string, now = new Date(), mail = true): Promise<void> {
  return withUserTransaction(userId, async (client) => {
    const row = (await client.query("SELECT s.*, u.timezone FROM notification_settings s JOIN app_users u ON u.id = s.user_id WHERE s.user_id = $1", [userId])).rows[0];
    if (!row) return;
    const clock = localClock(now, row.timezone);

    if (row.missing_day) {
      for (const date of await findMissingDays(client, userId, addDays(clock.date, -MISSING_DAY_LOOKBACK), addDays(clock.date, -1), clock, row.missing_day_since)) {
        await enqueueNotification(client, userId, "missing_day", date, mail);
      }
    }
    if (row.open_interval) {
      const startsAt = await openWork(client, userId);
      // Dated by its beginning: passing midnight does not make it a new event.
      if (startsAt && isOpenTooLong(startsAt, now, row.open_interval_minutes)) await enqueueNotification(client, userId, "open_interval", localClock(startsAt, row.timezone).date, mail);
    }
    if (row.target_reached) {
      const progress = await loadTodayProgress(client, userId);
      if (targetReached(progress)) await enqueueNotification(client, userId, "target_reached", progress.today, mail);
    }
    if (row.balance) {
      const { balance } = (await client.query("SELECT COALESCE(SUM(amount_minutes), 0)::int AS balance FROM ledger_entries WHERE user_id = $1", [userId])).rows[0];
      const previous = row.balance_zone as BalanceZone;
      const zone = balanceZone(balance, row.balance_above_minutes, row.balance_below_minutes);
      // A second crossing on the same day stays unmarked, so it is reported the next day if it still applies.
      if (zone !== previous && (!entersZone(previous, zone) || await enqueueNotification(client, userId, "balance", clock.date, mail))) {
        await client.query("UPDATE notification_settings SET balance_zone = $2 WHERE user_id = $1", [userId, zone]);
      }
    }
  });
}

/** Asked right before sending: the switch may be off by now, or the reason gone. */
export async function stillApplies(userId: string, event: NotificationEvent, localDate: string): Promise<boolean> {
  const row = (await pool.query(`SELECT u.timezone FROM notification_settings s JOIN app_users u ON u.id = s.user_id WHERE s.user_id = $1 AND s.${switches[event]}`, [userId])).rows[0];
  if (!row) return false;
  if (event === "missing_day") return (await findMissingDays(pool, userId, localDate, localDate, { date: addDays(localDate, 1), hour: 23 }, localDate)).length > 0;
  if (event === "open_interval") {
    const startsAt = await openWork(pool, userId);
    return startsAt !== null && localClock(startsAt, row.timezone).date === localDate;
  }
  if (event === "target_reached") {
    const progress = await loadTodayProgress(pool, userId);
    return progress.today === localDate && targetReached(progress);
  }
  return true;
}
