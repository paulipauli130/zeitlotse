import { z } from "zod";
import { hasCloseEvidence, isClosableDate } from "@/domain/workday/guards";
import { addDays } from "@/domain/time/calendar";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit, writeRoute } from "@/server/api";
import { enqueueNotification } from "@/server/notifications";
import { calculateDays, ensureWorkday } from "@/server/workdays";

export const runtime = "nodejs";

const schema = z.object({ localDate: calendarDateSchema });

export const POST = writeRoute({ schema, invalid: "Ungültiges Datum.", failed: "Tagesabschluss fehlgeschlagen." }, async ({ client, userId, value: { localDate } }) => {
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
  return { body: { success: true, localDate, actualMinutes, targetMinutes, balanceMinutes } };
});
