import type { PoolClient } from "pg";
import { forecastDayEnd } from "@/domain/workday/forecast";
import { pool } from "@/lib/auth";
import { ApiError } from "@/server/api";
import { loadLabourRules, loadSpans } from "@/server/labour-hints";
import { assertDaysOpen, ensureWorkday, loadTodayProgress, localDateSpan } from "@/server/workdays";

export type ClockAction = "clock_in" | "clock_out" | "break_start" | "break_end";

const MAX_AGE_DAYS = 7;

/** Books one clock action. The caller holds the user row, so parallel actions run one after another. */
export async function applyClockAction(client: PoolClient, userId: string, action: ClockAction, idempotencyKey: string, occurredAt?: string) {
  const previous = (await client.query("SELECT operation, response FROM api_idempotency WHERE user_id = $1 AND idempotency_key = $2", [userId, idempotencyKey])).rows[0];
  if (previous) {
    if (previous.operation !== action || !previous.response) throw new ApiError("Dieser Buchungsschlüssel wurde bereits für eine andere Aktion verwendet.");
    return previous.response;
  }

  const at = occurredAt ? new Date(occurredAt) : new Date(Math.floor(Date.now() / 60_000) * 60_000);
  if (!Number.isFinite(at.getTime()) || at.getTime() % 60_000 !== 0) throw new ApiError("Zeitpunkt muss auf eine volle Minute fallen.", 400);
  if (at.getTime() > Date.now() + 60_000) throw new ApiError("Der Zeitpunkt liegt in der Zukunft. Bitte prüfe die Uhr deines Geräts.", 400);
  if (at.getTime() < Date.now() - MAX_AGE_DAYS * 86_400_000) throw new ApiError("Offline-Buchungen dürfen höchstens sieben Tage zurückliegen.", 400);

  const open = (await client.query("SELECT id, entry_type, workday_id, starts_at FROM time_entries WHERE user_id = $1 AND entry_type IN ('work', 'break') AND ends_at IS NULL FOR UPDATE", [userId])).rows;
  const openWork = open.find((entry) => entry.entry_type === "work");
  const openBreak = open.find((entry) => entry.entry_type === "break");
  const assertAfter = (startsAt: Date) => {
    if (at <= startsAt) throw new ApiError("Der Buchungszeitpunkt muss nach dem Beginn des laufenden Intervalls liegen.", 400);
  };

  const { to: localDate } = await localDateSpan(client, userId, at, at);
  const workday = await ensureWorkday(client, userId, localDate);
  const firstDate = openWork ? (await localDateSpan(client, userId, openWork.starts_at, openWork.starts_at)).from : localDate;
  await assertDaysOpen(client, userId, firstDate < localDate ? firstDate : localDate, localDate, "Der betroffene Arbeitstag ist bereits abgeschlossen. Die Buchung wurde nicht übernommen.");

  // A time from the device is marked: updated_at then tells when it arrived.
  const start = async (type: "work" | "break", workdayId: string) => (await client.query(
    "INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, source, idempotency_key) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
    [userId, workdayId, type, at, occurredAt ? "offline_sync" : "web", idempotencyKey],
  )).rows[0].id as string;
  const finish = async (entryId: string) => {
    await client.query("UPDATE time_entries SET ends_at = $3, source = CASE WHEN $4 THEN 'offline_sync' ELSE source END, updated_at = now() WHERE id = $1 AND user_id = $2", [entryId, userId, at, Boolean(occurredAt)]);
    return entryId;
  };

  let entryId: string;
  if (action === "clock_in") {
    if (openWork) throw new ApiError("Du bist bereits eingestempelt.", 400);
    const later = await client.query("SELECT 1 FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND ends_at > $2 LIMIT 1", [userId, at]);
    if (later.rowCount) throw new ApiError("Der Zeitpunkt liegt vor dem Ende einer bereits erfassten Arbeitszeit.", 400);
    entryId = await start("work", workday.id);
  } else if (action === "clock_out") {
    if (!openWork) throw new ApiError("Du bist aktuell nicht eingestempelt.", 400);
    assertAfter(openWork.starts_at);
    if (openBreak) throw new ApiError("Beende zuerst deine laufende Pause.", 400);
    const later = await client.query("SELECT 1 FROM time_entries WHERE user_id = $1 AND entry_type = 'break' AND starts_at >= $2 AND ends_at > $3 LIMIT 1", [userId, openWork.starts_at, at]);
    if (later.rowCount) throw new ApiError("Der Zeitpunkt liegt vor dem Ende einer bereits erfassten Pause.", 400);
    entryId = await finish(openWork.id);
  } else if (action === "break_start") {
    if (!openWork) throw new ApiError("Du bist aktuell nicht eingestempelt.", 400);
    assertAfter(openWork.starts_at);
    if (openBreak) throw new ApiError("Es läuft bereits eine Pause.", 400);
    entryId = await start("break", openWork.workday_id);
  } else {
    if (!openBreak) throw new ApiError("Es läuft keine Pause.", 400);
    assertAfter(openBreak.starts_at);
    entryId = await finish(openBreak.id);
  }

  const response = { success: true, action, entryId, timestamp: at.toISOString() };
  await client.query("INSERT INTO api_idempotency (user_id, idempotency_key, operation, response) VALUES ($1, $2, $3, $4::jsonb)", [userId, idempotencyKey, action, JSON.stringify(response)]);
  // Older actions are rejected by their timestamp, so their keys are no longer needed.
  await client.query("DELETE FROM api_idempotency WHERE user_id = $1 AND created_at < now() - interval '30 days'", [userId]);
  return response;
}

export async function getClockSnapshot(userId: string) {
  const [result, progress] = await Promise.all([pool.query(
    `SELECT
       (SELECT row_to_json(w) FROM (SELECT id, starts_at FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND ends_at IS NULL LIMIT 1) w) AS open_work,
       (SELECT row_to_json(b) FROM (SELECT id, starts_at FROM time_entries WHERE user_id = $1 AND entry_type = 'break' AND ends_at IS NULL LIMIT 1) b) AS open_break,
       u.timezone,
       (SELECT note FROM day_notes WHERE user_id = $1 AND local_date = (now() AT TIME ZONE u.timezone)::date) AS note,
       (SELECT COALESCE(SUM(amount_minutes), 0)::int FROM ledger_entries WHERE user_id = $1) AS balance_minutes,
       (SELECT json_agg(row_to_json(e)) FROM (SELECT id, entry_type, starts_at, ends_at, note FROM time_entries WHERE user_id = $1 ORDER BY starts_at DESC LIMIT 10) e) AS recent_entries
     FROM app_users u WHERE u.id = $1`,
    [userId],
  ), loadTodayProgress(pool, userId)]);
  const { timezone } = result.rows[0];
  const missing = progress.neededMinutes === null ? null : progress.neededMinutes - progress.liveMinutes;
  const rules = progress.working ? await loadLabourRules(userId) : null;
  const spans = rules ? await loadSpans(userId, progress.today, progress.today, timezone) : { work: [], breaks: [] };
  return {
    ...result.rows[0],
    account_id: userId,
    server_time: new Date().toISOString(),
    today: progress.today,
    live_work_minutes: progress.liveMinutes,
    /** Work left until today's target; zero or less once it is reached, null when nothing is owed. */
    missing_minutes: missing,
    /** When today's work can end; null while nothing is running. */
    forecast: progress.working ? forecastDayEnd({
      now: Math.floor(Date.now() / 60_000), timeZone: timezone, neededMinutes: progress.neededMinutes, workedToday: progress.liveMinutes, ...spans, rules,
    }) : null,
  };
}
