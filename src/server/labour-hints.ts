import { localClock } from "@/domain/notification/rules";
import { labourHints, type LabourHint, type Span } from "@/domain/workday/labour-law";
import { pool } from "@/lib/db-pool";

type Account = { timezone: string; minorUntil: string | null };

/** The account's rules; null when the hints are switched off. */
export async function loadLabourRules(userId: string): Promise<Account | null> {
  return (await pool.query(`SELECT timezone, minor_until AS "minorUntil" FROM app_users WHERE id = $1 AND labour_hints`, [userId])).rows[0] ?? null;
}

/** Work and breaks around the days of a range; running ones end now. */
export async function loadSpans(userId: string, from: string, to: string, timezone: string): Promise<{ work: Span[]; breaks: Span[] }> {
  // Two days more on either side: the rest before the first shift, and all of a shift that ends later.
  const rows = (await pool.query(
    `SELECT entry_type, starts_at, COALESCE(ends_at, date_trunc('minute', now())) AS ends_at FROM time_entries
     WHERE user_id = $1 AND entry_type IN ('work', 'break') AND starts_at < COALESCE(ends_at, date_trunc('minute', now()))
       AND starts_at < ($3::date + 2)::timestamp AT TIME ZONE $4 AND COALESCE(ends_at, now()) > ($2::date - 2)::timestamp AT TIME ZONE $4`,
    [userId, from, to, timezone],
  )).rows;
  const spans = (type: string) => rows.filter((row) => row.entry_type === type).map((row): Span => [row.starts_at.getTime() / 60_000, row.ends_at.getTime() / 60_000]);
  return { work: spans("work"), breaks: spans("break") };
}

/** Hints on the general working time rules for the days of a range; empty when switched off. */
export async function loadLabourHints(userId: string, from: string, to: string): Promise<LabourHint[]> {
  const account = await loadLabourRules(userId);
  if (!account) return [];
  const { work, breaks } = await loadSpans(userId, from, to, account.timezone);
  return labourHints(work, breaks, (minute) => localClock(new Date(minute * 60_000), account.timezone).date, account.minorUntil)
    .filter((hint) => hint.date >= from && hint.date <= to);
}
