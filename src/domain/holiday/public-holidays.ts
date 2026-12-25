import { z } from "zod";
import { calendarDateSchema } from "../../lib/date-validation";

const entrySchema = z.object({
  date: calendarDateSchema,
  localName: z.string().max(500).nullish(),
  name: z.string().max(500).nullish(),
  nationalHoliday: z.boolean(),
  subdivisionCodes: z.array(z.string().max(20)).max(50).nullish(),
  holidayTypes: z.array(z.string().max(50)).max(20).nullish(),
});
const responseSchema = z.array(entrySchema).max(200);

/** The service names German holidays in English only. */
const germanNames: Record<string, string> = {
  "New Year's Day": "Neujahr", "Epiphany": "Heilige Drei Könige", "International Women's Day": "Internationaler Frauentag",
  "Good Friday": "Karfreitag", "Easter Sunday": "Ostersonntag", "Easter Monday": "Ostermontag", "Labour Day": "Tag der Arbeit",
  "Ascension Day": "Christi Himmelfahrt", "Pentecost": "Pfingstsonntag", "Whit Monday": "Pfingstmontag", "Corpus Christi": "Fronleichnam",
  "Assumption Day": "Mariä Himmelfahrt", "World Children's Day": "Weltkindertag", "German Unity Day": "Tag der Deutschen Einheit",
  "Reformation Day": "Reformationstag", "All Saints' Day": "Allerheiligen", "Repentance and Prayer Day": "Buß- und Bettag",
  "Christmas Day": "Erster Weihnachtstag", "St. Stephen's Day": "Zweiter Weihnachtstag",
};

export type PublicHoliday = { date: string; name: string };

/** Validates the external response strictly and keeps only public holidays of the requested year and state. */
export function selectPublicHolidays(payload: unknown, year: number, federalState: string): PublicHoliday[] {
  const byDate = new Map<string, PublicHoliday>();
  for (const entry of responseSchema.parse(payload)) {
    if (!entry.date.startsWith(year + "-") || !entry.holidayTypes?.includes("Public")) continue;
    if (!entry.nationalHoliday && !entry.subdivisionCodes?.includes("DE-" + federalState)) continue;
    const name = (entry.localName || germanNames[entry.name ?? ""] || entry.name || "Gesetzlicher Feiertag").trim().slice(0, 200);
    if (!byDate.has(entry.date)) byDate.set(entry.date, { date: entry.date, name });
  }
  return [...byDate.values()];
}
