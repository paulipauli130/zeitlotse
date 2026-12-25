export type Entitlement = { year: number; days: number; /** Null: carry over what is left of the previous year. */ carriedDays: number | null };
export type VacationYear = { days: number; carried: number; /** False when the carried days were entered by hand. */ automatic: boolean };

/** Entitlement of a year. Years without their own entry follow from the last one before; null if there is none. */
export function vacationYear(entitlements: readonly Entitlement[], used: (year: number) => number, year: number): VacationYear | null {
  const byYear = new Map(entitlements.map((entry) => [entry.year, entry]));
  const first = Math.min(...byYear.keys());
  if (!(first <= year)) return null;
  let days = 0;
  let carried = 0;
  for (let current = first; current <= year; current++) {
    const left = current === first ? 0 : days + carried - used(current - 1);
    const own = byYear.get(current);
    carried = own?.carriedDays ?? left;
    days = own?.days ?? days;
  }
  return { days, carried, automatic: byYear.get(year)?.carriedDays == null };
}
