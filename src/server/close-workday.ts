import type { PoolClient } from "pg";
import { hasCloseEvidence, isClosableDate } from "@/domain/workday/guards";
import { addDays } from "@/domain/time/calendar";
import { ApiError, audit } from "@/server/api";
import { enqueueNotification } from "@/server/notifications";
import { calculateDays, ensureWorkday } from "@/server/workdays";

/** Fixes the figures of a day and books its balance on the flexitime account. */
export async function closeWorkday(client: PoolClient, userId: string, localDate: string) {
  const today = (await client.query("SELECT (now() AT TIME ZONE timezone)::date AS today FROM app_users WHERE id = $1", [userId])).rows[0].today as string;
  if (!isClosableDate(localDate, today)) throw new ApiError("Ein zukünftiger Arbeitstag kann noch nicht abgeschlossen werden.", 400);

  const day = await ensureWorkday(client, userId, localDate);
  if (day.status === "closed") throw new ApiError("Dieser Arbeitstag wurde bereits abgeschlossen.");
  // Target and credits are taken now, not from the day's creation: schedules may have changed since.
  const [figures] = await calculateDays(client, userId, localDate, localDate);
  if (figures.hasOpenEntry) throw new ApiError("Es gibt noch eine offene Arbeits- oder Pausenbuchung.");
  if (figures.targetMinutes === null) throw new ApiError("Für diesen Tag gilt kein Arbeitszeitmodell, deshalb ist die Sollzeit unbekannt. Lege in den Einstellungen ein Modell für diesen Zeitraum an.");
  if (!hasCloseEvidence(localDate, today, figures.hasWork || figures.hasCredit, figures.targetMinutes)) {
    throw new ApiError("Für heute gibt es noch keine abgeschlossene Arbeitszeit oder Zeitgutschrift. Erfasse zuerst Arbeitszeit, Berufsschule oder Abwesenheit.");
  }

  const targetMinutes = figures.targetMinutes;
  const actualMinutes = figures.workedMinutes + figures.creditMinutes;
  const balanceMinutes = actualMinutes - targetMinutes;
  await client.query(
    "UPDATE workdays SET target_minutes = $3, schedule_id = $4, actual_minutes = $5, balance_minutes = $6, status = 'closed', closed_at = now(), updated_at = now() WHERE id = $1 AND user_id = $2",
    [day.id, userId, targetMinutes, figures.scheduleId, actualMinutes, balanceMinutes],
  );
  // A reopened day gets a new key per closing; the unique constraint still prevents double booking.
  const closings = (await client.query("SELECT count(*)::int AS n FROM ledger_entries WHERE user_id = $1 AND workday_id = $2 AND entry_type = 'daily_balance'", [userId, day.id])).rows[0].n as number;
  await client.query(
    "INSERT INTO ledger_entries (user_id, workday_id, entry_type, amount_minutes, source_key) VALUES ($1, $2, 'daily_balance', $3, $4)",
    [userId, day.id, balanceMinutes, "daily:" + localDate + (closings ? ":" + (closings + 1) : "")],
  );
  await audit(client, userId, { action: "workday.closed", entityType: "workday", entityId: day.id, details: { localDate, targetMinutes, actualMinutes, balanceMinutes } });
  // Only noted here, in the same transaction. The worker sends it later, if the account wants it.
  // Catching up on older days must not flood the outbox that all accounts share.
  if (localDate >= addDays(today, -1)) await enqueueNotification(client, userId, "day_closed", localDate);
  return { localDate, actualMinutes, targetMinutes, balanceMinutes };
}

/** Closes every past day of the period that has something to close, and names the days that cannot be closed yet. */
export async function closeWorkdays(client: PoolClient, userId: string, from: string, to: string) {
  const today = (await client.query("SELECT (now() AT TIME ZONE timezone)::date AS today FROM app_users WHERE id = $1", [userId])).rows[0].today as string;
  const closed = new Set((await client.query("SELECT local_date FROM workdays WHERE user_id = $1 AND status = 'closed' AND local_date BETWEEN $2::date AND $3::date", [userId, from, to])).rows.map((row) => row.local_date as string));
  const dates: string[] = [];
  const skipped: Array<{ date: string; reason: string }> = [];
  // Never today: whoever is on a break could not clock in again.
  for (const day of await calculateDays(client, userId, from, to < today ? to : addDays(today, -1))) {
    if (closed.has(day.localDate) || !(day.hasWork || day.hasCredit || day.hasOpenEntry || day.targetMinutes)) continue;
    try { await closeWorkday(client, userId, day.localDate); dates.push(day.localDate); }
    // Thrown before anything is booked, so the other days can still be closed.
    catch (error) { if (!(error instanceof ApiError)) throw error; skipped.push({ date: day.localDate, reason: error.message }); }
  }
  return { dates, skipped };
}
