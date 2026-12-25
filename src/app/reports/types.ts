export type Day = {
  local_date: string;
  /** "missing" marks a past working day without any booking. */
  status: "open" | "closed" | "missing";
  /** Null when no work schedule is valid on that day. */
  targetMinutes: number | null;
  /** Hours of the work schedule; differs from the target only on unpaid leave. */
  scheduledMinutes: number | null;
  actualMinutes: number;
  balanceMinutes: number | null;
  ledgerMinutes: number;
};

export type Summary = {
  from: string;
  to: string;
  today: string;
  days: Day[];
  totals: { targetMinutes: number; actualMinutes: number; balanceMinutes: number };
  lifetimeBalanceMinutes: number;
};
