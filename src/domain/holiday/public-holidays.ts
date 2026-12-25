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

export type PublicHoliday = { date: string; name: string };

/** Validates the external response strictly and keeps only public holidays of the requested year and state. */
export function selectPublicHolidays(payload: unknown, year: number, federalState: string): PublicHoliday[] {
  const byDate = new Map<string, PublicHoliday>();
  for (const entry of responseSchema.parse(payload)) {
    if (!entry.date.startsWith(year + "-") || !entry.holidayTypes?.includes("Public")) continue;
    if (!entry.nationalHoliday && !entry.subdivisionCodes?.includes("DE-" + federalState)) continue;
    const name = (entry.localName || entry.name || "Gesetzlicher Feiertag").trim().slice(0, 200);
    if (!byDate.has(entry.date)) byDate.set(entry.date, { date: entry.date, name });
  }
  return [...byDate.values()];
}
