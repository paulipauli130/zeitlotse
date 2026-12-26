import type { LabourHint } from "@/domain/workday/labour-law";

export type Day = {
  local_date: string;
  /** "missing" marks a past working day without any booking. */
  status: "open" | "closed" | "missing" | "note";
  /** Null when no work schedule is valid on that day. */
  targetMinutes: number | null;
  /** Hours of the work schedule; differs from the target only on unpaid leave. */
  scheduledMinutes: number | null;
  actualMinutes: number;
  balanceMinutes: number | null;
  ledgerMinutes: number;
  note: string | null;
};

export type Summary = {
  from: string;
  to: string;
  today: string;
  days: Day[];
  totals: { targetMinutes: number; actualMinutes: number; balanceMinutes: number };
  lifetimeBalanceMinutes: number;
  /** Never part of the printed time sheet, which may go to the employer. */
  hints: LabourHint[];
};

export type YearFigures = { targetMinutes: number; actualMinutes: number; balanceMinutes: number; vacationDays: number; sickDays: number; schoolDays: number };

export type YearSummary = {
  year: number;
  /** Last day included: today in the current year. */
  to: string;
  months: Array<YearFigures & { month: string }>;
  totals: YearFigures;
  lifetimeBalanceMinutes: number;
};
