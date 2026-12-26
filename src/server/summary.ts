import { z } from "zod";
import type { Day, Summary } from "@/app/reports/types";
import { daysBetween } from "@/domain/time/calendar";
import { pool } from "@/lib/auth";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, type EmployerView } from "@/server/api";
import { loadLabourHints } from "@/server/labour-hints";
import { calculateDays } from "@/server/workdays";

const rangeSchema = z.object({ from: calendarDateSchema, to: calendarDateSchema }).refine((value) => value.to >= value.from);

export function parseReportRange(query: URLSearchParams): { from: string; to: string } {
  const range = rangeSchema.safeParse({ from: query.get("from"), to: query.get("to") });
  if (!range.success) throw new ApiError("Bitte einen gültigen Zeitraum mit from und to angeben.", 400);
  if (daysBetween(range.data.from, range.data.to) > 365) throw new ApiError("Der Auswertungszeitraum darf höchstens 366 Kalendertage umfassen.", 400);
  return range.data;
}

/** The figures of the report page; the PDF time sheet uses the same ones. The employer gets no notes or hints, and only the balance since the assignment. */
export async function loadSummary(userId: string, from: string, to: string, employer?: EmployerView): Promise<Summary> {
  const [figures, stored, account, notes, hints] = await Promise.all([
    calculateDays(pool, userId, from, to),
    pool.query(
      `SELECT w.local_date, w.target_minutes, w.actual_minutes, w.balance_minutes, w.status,
         COALESCE((SELECT SUM(l.amount_minutes) FROM ledger_entries l WHERE l.user_id = w.user_id AND l.workday_id = w.id), 0)::int AS ledger_minutes
       FROM workdays w WHERE w.user_id = $1 AND w.local_date BETWEEN $2::date AND $3::date`,
      [userId, from, to],
    ),
    pool.query(
      `SELECT (now() AT TIME ZONE u.timezone)::date AS today,
         LEAST((u.created_at AT TIME ZONE u.timezone)::date, (SELECT MIN(local_date) FROM workdays WHERE user_id = u.id AND status = 'closed'),
           (SELECT (MIN(starts_at) AT TIME ZONE u.timezone)::date FROM time_entries WHERE user_id = u.id)) AS first_day,
         (SELECT COALESCE(SUM(l.amount_minutes), 0)::int FROM ledger_entries l LEFT JOIN workdays w ON w.id = l.workday_id AND w.user_id = l.user_id
           WHERE l.user_id = u.id AND ($2::date IS NULL OR COALESCE(w.local_date, (l.created_at AT TIME ZONE u.timezone)::date) >= $2::date)) AS balance
       FROM app_users u WHERE u.id = $1`,
      [userId, employer?.from ?? null],
    ),
    employer ? { rows: [] } : pool.query("SELECT local_date, note FROM day_notes WHERE user_id = $1 AND local_date BETWEEN $2::date AND $3::date", [userId, from, to]),
    employer ? [] : loadLabourHints(userId, from, to),
  ]);
  const { today, first_day: firstDay, balance } = account.rows[0];
  const noteOf = new Map(notes.rows.map((row) => [row.local_date as string, row.note as string]));
  const byDate = new Map(stored.rows.map((row) => [row.local_date as string, row]));

  const days = figures.flatMap((day): Day[] => {
    const row = byDate.get(day.localDate);
    if (row?.status === "closed") {
      return [{ local_date: day.localDate, status: "closed", targetMinutes: row.target_minutes, scheduledMinutes: day.scheduledMinutes, actualMinutes: row.actual_minutes, balanceMinutes: row.balance_minutes, ledgerMinutes: row.ledger_minutes, note: noteOf.get(day.localDate) ?? null }];
    }
    const recorded = day.hasWork || day.hasCredit || day.hasOpenEntry;
    // Past working days without any booking still owe their target, so they must be visible.
    const missing = day.localDate >= firstDay && day.localDate <= today && (day.targetMinutes ?? 0) > 0;
    const note = noteOf.get(day.localDate) ?? null;
    if (!recorded && !missing) {
      // Otherwise a note could neither be read nor deleted again.
      return note === null ? [] : [{ local_date: day.localDate, status: "note", targetMinutes: null, scheduledMinutes: day.scheduledMinutes, actualMinutes: 0, balanceMinutes: null, ledgerMinutes: row?.ledger_minutes ?? 0, note }];
    }
    const actualMinutes = day.workedMinutes + day.creditMinutes;
    return [{
      local_date: day.localDate, status: recorded ? "open" : "missing", targetMinutes: day.targetMinutes, scheduledMinutes: day.scheduledMinutes, actualMinutes,
      balanceMinutes: day.targetMinutes === null ? null : actualMinutes - day.targetMinutes, ledgerMinutes: row?.ledger_minutes ?? 0, note,
    }];
  });
  const totals = days.reduce((sum, day) => ({
    targetMinutes: sum.targetMinutes + (day.targetMinutes ?? 0),
    actualMinutes: sum.actualMinutes + day.actualMinutes,
    balanceMinutes: sum.balanceMinutes + day.ledgerMinutes,
  }), { targetMinutes: 0, actualMinutes: 0, balanceMinutes: 0 });
  return { from, to, today, days, totals, lifetimeBalanceMinutes: balance, hints };
}
