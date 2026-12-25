import { z } from "zod";
import { isAdmin } from "@/server/admin";
import { saveAdminSettings } from "@/server/admin-settings";
import { ApiError, postRoute } from "@/server/api";

export const runtime = "nodejs";

/** Puts the assistant aside. It asks for no password, because it changes no setting; saving uses /admin/config. */
export const POST = postRoute({ schema: z.object({}), invalid: "Ungültige Anfrage.", failed: "Das konnte nicht gespeichert werden." }, async ({ userId }) => {
  if (!await isAdmin(userId)) throw new ApiError("Admin-Berechtigung erforderlich.", 403);
  await saveAdminSettings({ setup_completed: "true" }, userId, ["setupCompleted"]);
  return { body: { success: true } };
});
