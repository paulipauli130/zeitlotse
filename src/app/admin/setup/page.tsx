import { requireAdmin } from "@/server/admin";
import { pool } from "@/lib/db-pool";
import { getAdminSettings } from "@/server/admin-settings";
import { isSecured } from "@/server/employer";
import { SetupAssistant } from "./setup-assistant";

export const metadata = { title: "Installation einrichten – Zeitlotse" };

export default async function AdminSetupPage() {
  const { session, userId } = await requireAdmin();
  return <SetupAssistant settings={await getAdminSettings()} email={session.user.email} secured={await isSecured(pool, userId)} />;
}
