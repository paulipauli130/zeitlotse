import { z } from "zod";
import { ApiError, readRoute, writeRoute } from "@/server/api";
import { applyClockAction, getClockSnapshot } from "@/server/clock";

export const runtime = "nodejs";

const schema = z.object({
  action: z.enum(["clock_in", "clock_out", "break_start", "break_end"]),
  idempotencyKey: z.string().uuid(),
  occurredAt: z.string().datetime().optional(),
  /** The account the page was opened with. Pages from before 0.5.4 do not send it. */
  accountId: z.string().uuid().optional(),
});

export const GET = readRoute("Stempelstatus konnte nicht geladen werden.", ({ userId }) => getClockSnapshot(userId));

export const POST = writeRoute({ employees: true, schema, invalid: "Ungültige Eingabe.", failed: "Buchung konnte aufgrund eines Serverfehlers nicht verarbeitet werden." },
  async ({ client, userId, value }) => {
    // 403 keeps a waiting booking in its queue until its own account is signed in again.
    if (value.accountId && value.accountId !== userId) throw new ApiError("In diesem Browser ist inzwischen ein anderes Konto angemeldet. Es wurde nichts gebucht.", 403);
    return { body: await applyClockAction(client, userId, value.action, value.idempotencyKey, value.occurredAt) };
  });
