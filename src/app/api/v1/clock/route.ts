import { z } from "zod";
import { readRoute, writeRoute } from "@/server/api";
import { applyClockAction, getClockSnapshot } from "@/server/clock";

export const runtime = "nodejs";

const schema = z.object({
  action: z.enum(["clock_in", "clock_out", "break_start", "break_end"]),
  idempotencyKey: z.string().uuid(),
  occurredAt: z.string().datetime().optional(),
});

export const GET = readRoute("Stempelstatus konnte nicht geladen werden.", ({ userId }) => getClockSnapshot(userId));

export const POST = writeRoute({ schema, invalid: "Ungültige Eingabe.", failed: "Buchung konnte aufgrund eines Serverfehlers nicht verarbeitet werden." },
  async ({ client, userId, value }) => ({ body: await applyClockAction(client, userId, value.action, value.idempotencyKey, value.occurredAt) }));
