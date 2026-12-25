import { z } from "zod";
import { adminReadRoute, adminWriteRoute } from "@/server/admin-api";
import { audit, withUserTransaction } from "@/server/api";
import { checkForUpdate, getBackupStatus, getUpdateStatus, installedVersion, requestUpdate } from "@/server/updates";

export const runtime = "nodejs";

/** Installed version and progress. GitHub is contacted only with ?check=main or ?check=dev. */
export const GET = adminReadRoute("Versionsstand konnte nicht geladen werden.", async ({ query }) => ({
  ...installedVersion(),
  ...(query.has("check") ? { check: await checkForUpdate(query.get("check") === "dev" ? "dev" : "main") } : {}),
  update: await getUpdateStatus(),
  backup: await getBackupStatus(),
}));

const schema = z.object({
  currentPassword: z.string().min(1).max(128),
  source: z.enum(["main", "dev"]).default("main"),
  confirmDevelopment: z.boolean().default(false),
}).refine((value) => value.source === "main" || value.confirmDevelopment);

export const POST = adminWriteRoute({ schema, invalid: "Bitte gib dein aktuelles Passwort ein und bestätige bei einer Entwicklungsversion den Hinweis.", failed: "Update konnte nicht gestartet werden." }, async ({ userId, value }) => {
  await requestUpdate(value.source);
  await withUserTransaction(userId, (client) => audit(client, userId, { action: "admin.update_requested", entityType: "installation", details: { source: value.source, from: installedVersion().commit } }));
  return { update: await getUpdateStatus() };
});
