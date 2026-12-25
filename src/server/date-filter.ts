import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError } from "@/server/api";

/** Reads the optional list filters `from` and `to` (both inclusive, YYYY-MM-DD). */
export function parseDateFilter(query: URLSearchParams): { from: string | null; to: string | null } {
  const [from, to] = ["from", "to"].map((name) => {
    const value = query.get(name);
    if (value && !calendarDateSchema.safeParse(value).success) throw new ApiError("Bitte gültige Daten für from und to angeben (JJJJ-MM-TT).", 400);
    return value || null;
  });
  if (from && to && to < from) throw new ApiError("Das Ende des Zeitraums liegt vor dem Beginn.", 400);
  return { from, to };
}
