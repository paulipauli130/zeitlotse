import { z } from "zod";
import { MODE_WORDS } from "@/domain/employer/access";
import { missingPrivacyDetails } from "@/lib/privacy-details";
import { lockAdminChanges } from "@/server/admin";
import { adminWriteRoute } from "@/server/admin-api";
import { getAdminSettings, getRuntimeSmtpConfig } from "@/server/admin-settings";
import { ApiError, audit, withTransaction } from "@/server/api";
import { actAs, getOperationMode, tellEmployees } from "@/server/employer";

export const runtime = "nodejs";

const schema = z.object({ mode: z.enum(["single", "employer"]), confirmation: z.string().max(40), currentPassword: z.string().min(1).max(128) })
  .refine((value) => value.confirmation.trim().toUpperCase() === MODE_WORDS[value.mode]);

/** The only way to change the mode; saving the general settings never does. */
export const POST = adminWriteRoute({ schema, invalid: "Bitte tippe das Bestätigungswort genau ab.", failed: "Der Modus konnte nicht gewechselt werden. Es wurde nichts geändert." }, async ({ userId, value: { mode } }) => {
  if (mode === "employer") {
    if (!await getRuntimeSmtpConfig()) throw new ApiError("Richte zuerst den E-Mail-Versand ein. Mitarbeitende erhalten ihren Zugang per E-Mail.");
    const missing = missingPrivacyDetails((await getAdminSettings()).privacy);
    if (missing.length) throw new ApiError("Ergänze zuerst die Angaben für die Datenschutzseite: " + missing.join(", ") + ".");
  }
  return withTransaction(async (client) => {
    await lockAdminChanges(client);
    if (await getOperationMode(client) === mode) throw new ApiError("Dieser Modus ist bereits aktiv.");
    // Whoever knows the password of an account without a second factor could set up their own and pass the check.
    if (mode === "employer" && (await client.query("SELECT 1 FROM app_users WHERE role = 'admin' AND NOT two_factor_enabled LIMIT 1")).rowCount) {
      throw new ApiError("Alle Administratoren brauchen zuerst einen zweiten Faktor. Richte deinen unter „Sicherheit“ ein. Wem er noch fehlt, zeigt die Nutzerverwaltung.");
    }
    await actAs(client, userId);
    // Before the assignments are cleared, so that everyone concerned finds it in their log.
    await tellEmployees(client, "employer.mode_changed", { mode });
    if (mode === "single") await client.query("UPDATE app_users SET employer_from = NULL, employer_informed_at = NULL, employer_requested_at = NULL, password_reset_at = NULL WHERE employer_from IS NOT NULL OR employer_requested_at IS NOT NULL");
    // Registration also stays closed after switching back, until someone opens it.
    await client.query(
      `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('operation_mode', $1, now(), $2), ('registration_enabled', 'false', now(), $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`,
      [mode, userId],
    );
    await audit(client, userId, { action: "admin.mode_changed", entityType: "app_settings", details: { mode } });
    return { success: true, mode };
  });
});
