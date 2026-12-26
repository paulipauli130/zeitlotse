import type { YearFigures, YearSummary } from "@/app/reports/types";
import { countDays } from "@/domain/calendar/count";
import { eachDay } from "@/domain/calendar/entries";
import { todayIn } from "@/lib/format";
import { getAccountTimezone } from "@/server/account";
import { ApiError, type EmployerView } from "@/server/api";
import { loadDayDetails } from "@/server/report-details";
import { loadSummary } from "@/server/summary";

/** The report's figures per month. The current year ends today, so planned days do not count yet. */
export async function loadYear(userId: string, yearText: string | null, employer?: EmployerView): Promise<YearSummary> {
  const today = todayIn(await getAccountTimezone(userId));
  if (!/^2\d{3}$/.test(yearText ?? "") || yearText! > today.slice(0, 4)) throw new ApiError("Bitte ein Jahr von 2000 bis heute angeben.", 400);
  const from = [yearText + "-01-01", employer?.from ?? ""].sort()[1];
  const to = [yearText + "-12-31", today].sort()[0];
  const [summary, details] = await Promise.all([loadSummary(userId, from, to, employer), loadDayDetails(userId, from, to, employer)]);

  const figures = (days: typeof summary.days): YearFigures => ({
    targetMinutes: days.reduce((sum, day) => sum + (day.targetMinutes ?? 0), 0),
    actualMinutes: days.reduce((sum, day) => sum + day.actualMinutes, 0),
    balanceMinutes: days.reduce((sum, day) => sum + day.ledgerMinutes, 0),
    vacationDays: countDays(days, details, "vacation"),
    sickDays: countDays(days, details, "sickness"),
    schoolDays: countDays(days, details, "school"),
  });
  const months = [...new Set(eachDay(from, to).map((date) => date.slice(0, 7)))];
  return {
    year: Number(yearText), to,
    months: months.map((month) => ({ month, ...figures(summary.days.filter((day) => day.local_date.startsWith(month))) })),
    totals: figures(summary.days),
    lifetimeBalanceMinutes: summary.lifetimeBalanceMinutes,
  };
}
