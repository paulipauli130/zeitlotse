import { z } from "zod";
import { adminReadRoute, adminWriteRoute } from "@/server/admin-api";
import { audit, withUserTransaction } from "@/server/api";
import { checkForUpdate, getUpdateStatus, installedVersion, requestUpdate } from "@/server/updates";

export const runtime = "nodejs";

/** Installed version and progress. GitHub is contacted only with ?check=1. */
export const GET = adminReadRoute("Versionsstand konnte nicht geladen werden.", async ({ query }) => ({
  ...installedVersion(),
  ...(query.get("check") === "1" ? { check: await checkForUpdate() } : {}),
  update: await getUpdateStatus(),
}));

export const POST = adminWriteRoute({ schema: z.object({ currentPassword: z.string().min(1).max(128) }), invalid: "Bitte dein aktuelles Passwort eingeben.", failed: "Update konnte nicht gestartet werden." }, async ({ userId }) => {
  await requestUpdate();
  await withUserTransaction(userId, (client) => audit(client, userId, { action: "admin.update_requested", entityType: "installation", details: { from: installedVersion().commit } }));
  return { update: await getUpdateStatus() };
});
