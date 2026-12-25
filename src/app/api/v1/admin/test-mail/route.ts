import { z } from "zod";
import { pool } from "@/lib/auth";
import { adminWriteRoute } from "@/server/admin-api";
import { getRuntimeSmtpConfig } from "@/server/admin-settings";
import { ApiError } from "@/server/api";
import { mailProblem, sendMail } from "@/server/mail";

export const runtime = "nodejs";
const schema = z.object({ currentPassword: z.string().min(1).max(128) });

/** Uses the stored settings and writes only to the administrator's own address. */
export const POST = adminWriteRoute({ schema, invalid: "Bitte gib dein aktuelles Passwort ein.", failed: "Die Testmail konnte nicht verschickt werden." }, async ({ userId }) => {
  if (!await getRuntimeSmtpConfig()) throw new ApiError("Der E-Mail-Versand ist noch nicht vollständig eingerichtet.");
  const { email } = (await pool.query("SELECT email FROM app_users WHERE id = $1", [userId])).rows[0];
  const text = "Der E-Mail-Versand deiner Zeitlotse-Installation funktioniert.";
  try { await sendMail(email, "Zeitlotse – Testmail", text, "<p>" + text + "</p>", 10_000); }
  catch (error) { throw new ApiError(mailProblem(error), 502); }
  return { email };
});
