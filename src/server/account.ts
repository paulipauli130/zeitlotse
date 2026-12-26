import { offeredKinds, type EntryKind } from "@/domain/calendar/entries";
import { pool } from "@/lib/db-pool";
import type { TimeFormat } from "@/lib/format";
import { getAdminSettings } from "@/server/admin-settings";
import { findUntouchedDefault } from "@/server/schedules";

/** Pages pass this to their client component, so dates do not depend on the browser's time zone. */
export async function getAccountTimezone(userId: string): Promise<string> {
  return (await pool.query("SELECT timezone FROM app_users WHERE id = $1", [userId])).rows[0]?.timezone ?? "Europe/Berlin";
}

export async function getAccountCalendarSettings(userId: string): Promise<{ timezone: string; federalState: string | null; offered: EntryKind[] }> {
  const account = (await pool.query("SELECT timezone, federal_state, entry_kinds FROM app_users WHERE id = $1", [userId])).rows[0];
  return { timezone: account?.timezone ?? "Europe/Berlin", federalState: account?.federal_state ?? null, offered: offeredKinds(account?.entry_kinds ?? null) };
}

/** How this account wants to see durations; pages hand it to TimeFormatProvider. */
export async function getTimeFormat(userId: string): Promise<TimeFormat> {
  return (await pool.query("SELECT time_format FROM app_users WHERE id = $1", [userId])).rows[0]?.time_format ?? "clock";
}

export async function needsOnboarding(userId: string): Promise<boolean> {
  return (await pool.query("SELECT onboarded_at IS NULL AS open FROM app_users WHERE id = $1", [userId])).rows[0]?.open ?? false;
}

export type OnboardingAccount = {
  name: string; timezone: string; federalState: string | null; employer: string | null; personnelNumber: string | null; timeCardNumber: string | null;
  timeFormat: TimeFormat; admin: boolean; hasSchedule: boolean; hasWorkdays: boolean; hasLedger: boolean; hasTemplates: boolean; defaultWeekMinutes: number;
  /** Null while a new account has not chosen yet; the assistant then suggests a few. */
  offered: EntryKind[] | null;
};

/** What the setup assistant fills in beforehand, and what it must not ask for again. */
export async function getOnboardingAccount(userId: string): Promise<OnboardingAccount> {
  const account = (await pool.query(
    `SELECT name, timezone, federal_state AS "federalState", employer, personnel_number AS "personnelNumber", time_card_number AS "timeCardNumber", time_format AS "timeFormat", role = 'admin' AS admin, entry_kinds, onboarded_at IS NOT NULL AS onboarded,
       EXISTS (SELECT 1 FROM work_schedules WHERE user_id = $1) AS "hasSchedule", EXISTS (SELECT 1 FROM workdays WHERE user_id = $1) AS "hasWorkdays",
       EXISTS (SELECT 1 FROM ledger_entries WHERE user_id = $1) AS "hasLedger", EXISTS (SELECT 1 FROM school_day_templates WHERE user_id = $1 AND active) AS "hasTemplates"
     FROM app_users WHERE id = $1`,
    [userId],
  )).rows[0];
  // The model every account starts with does not count: the assistant replaces it.
  const { entry_kinds: chosen, onboarded, ...rest } = account;
  return { ...rest, offered: chosen || onboarded ? offeredKinds(chosen) : null, hasSchedule: account.hasSchedule && !await findUntouchedDefault(pool, userId), defaultWeekMinutes: (await getAdminSettings()).defaultWeekMinutes };
}
