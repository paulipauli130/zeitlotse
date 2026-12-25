import { formatPlainHours } from "../../lib/format";

/** Name of the model every new account starts with, e.g. "Standard – 38,5 Stunden". */
export const defaultScheduleName = (weekMinutes: number) => "Standard – " + formatPlainHours(weekMinutes) + " Stunden";

/** Spreads weekly minutes evenly over the chosen ISO weekdays (1 = Monday). Spare minutes go to the first days. */
export function splitWeek(weekMinutes: number, weekdays: number[]): number[] {
  const days = [...new Set(weekdays)].sort((a, b) => a - b);
  const base = days.length ? Math.floor(weekMinutes / days.length) : 0;
  const spare = weekMinutes - base * days.length;
  return Array.from({ length: 7 }, (_, index) => {
    const position = days.indexOf(index + 1);
    return position < 0 ? 0 : base + (position < spare ? 1 : 0);
  });
}
