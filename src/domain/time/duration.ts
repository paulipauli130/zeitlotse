/** Domain durations are always integer minutes. Decimal hours are presentation only. */
export type Minutes = number & { readonly __brand: "Minutes" };

export function minutes(value: number): Minutes {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError("Dauer muss eine nicht-negative ganze Minutenzahl sein.");
  }
  return value as Minutes;
}

export function addMinutes(...values: Minutes[]): Minutes {
  return minutes(values.reduce((sum, value) => sum + value, 0));
}

export function subtractMinutes(total: Minutes, deduction: Minutes): Minutes {
  if (deduction > total) throw new RangeError("Abzug darf die Gesamtdauer nicht überschreiten.");
  return minutes(total - deduction);
}

export function toDecimalHours(value: Minutes): number {
  return value / 60;
}

export function formatDuration(value: Minutes): string {
  const hours = Math.floor(value / 60);
  const remainder = value % 60;
  return `${hours}:${String(remainder).padStart(2, "0")} h`;
}

export function formatDecimalHours(value: Minutes): string {
  return toDecimalHours(value).toFixed(2).replace(".", ",") + " h";
}
