import { z } from "zod";
import { ApiError, postRoute } from "@/server/api";
import { rememberConfirmation } from "@/server/confirmation";
import { confirmPassword } from "@/server/reauth";

export const runtime = "nodejs";

const schema = z.object({ currentPassword: z.string().min(1).max(128) });

/** Unlocks adding a passkey in this session for a few minutes. */
export const POST = postRoute({ employees: true, schema, invalid: "Bitte gib dein aktuelles Passwort ein.", failed: "Passwort konnte nicht geprüft werden." }, async ({ userId, sessionId, value }) => {
  const confirmed = await confirmPassword(userId, value.currentPassword);
  if (confirmed === "blocked") throw new ApiError("Zu viele falsche Passworteingaben. Versuche es in 15 Minuten erneut.", 429);
  if (confirmed === "invalid") throw new ApiError("Das aktuelle Passwort ist falsch.", 403);
  rememberConfirmation(sessionId);
  return { body: { success: true } };
});
