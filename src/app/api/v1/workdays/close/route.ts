import { z } from "zod";
import { calendarDateSchema } from "@/lib/date-validation";
import { writeRoute } from "@/server/api";
import { closeWorkday } from "@/server/close-workday";

export const runtime = "nodejs";

const schema = z.object({ localDate: calendarDateSchema });

export const POST = writeRoute({ schema, invalid: "Ungültiges Datum.", failed: "Tagesabschluss fehlgeschlagen." }, async ({ client, userId, value: { localDate } }) =>
  ({ body: { success: true, ...await closeWorkday(client, userId, localDate) } }));
