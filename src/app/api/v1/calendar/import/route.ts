import { createHash } from "node:crypto";
import { z } from "zod";
import { daysBetween } from "@/domain/time/calendar";
import { ApiError, audit, writeRoute } from "@/server/api";
import { addCalendarEntry, calendarEntrySchema } from "@/server/calendar-entries";

export const runtime = "nodejs";

const schema = z.object({ items: z.array(calendarEntrySchema).min(1).max(400), idempotencyKey: z.string().uuid() });

/** A stable key per item, so that a repeated import is recognised item by item. */
function itemKey(key: string, index: number): string {
  const hash = createHash("sha256").update(key + ":" + index).digest("hex");
  return [hash.slice(0, 8), hash.slice(8, 12), "8" + hash.slice(13, 16), "8" + hash.slice(17, 20), hash.slice(20, 32)].join("-");
}

/** Takes over the events chosen from an iCal calendar. Days that are already taken stay unchanged. */
export const POST = writeRoute({ schema, invalid: "Die ausgewählten Termine sind ungültig.", failed: "Termine konnten nicht übernommen werden. Es wurden keine Änderungen gespeichert.", maxBytes: 256 * 1024 }, async ({ client, userId, value }) => {
  const total = value.items.reduce((sum, item) => sum + Math.max(0, daysBetween(item.startsOn, item.endsOn)) + 1, 0);
  if (total > 1000) throw new ApiError("Die Auswahl umfasst mehr als 1000 Tage. Übernimm die Termine bitte in mehreren Schritten.", 400);
  let created = 0;
  let skipped = 0;
  for (const [index, item] of value.items.entries()) {
    const result = await addCalendarEntry(client, userId, { ...item, idempotencyKey: itemKey(value.idempotencyKey, index) });
    created += result.dates.length;
    skipped += result.skipped.length;
  }
  await audit(client, userId, { action: "calendar.imported", entityType: "calendar", details: { events: value.items.length, created, skipped } });
  return { body: { created, skipped } };
});
