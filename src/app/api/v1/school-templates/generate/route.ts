import { z } from "zod";
import { calendarDateSchema } from "@/lib/date-validation";
import { writeRoute } from "@/server/api";
import { generateSchoolDays } from "@/server/school-templates";

export const runtime = "nodejs";

const schema = z.object({ startsOn: calendarDateSchema, endsOn: calendarDateSchema }).refine((value) => value.endsOn >= value.startsOn);

export const POST = writeRoute({ schema, invalid: "Ungültiger Zeitraum.", failed: "Berufsschultage konnten nicht erzeugt werden." }, async ({ client, userId, value }) => {
  return { body: { created: await generateSchoolDays(client, userId, value) } };
});
