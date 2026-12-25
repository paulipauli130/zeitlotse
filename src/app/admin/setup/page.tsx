import { requireAdmin } from "@/server/admin";
import { getAdminSettings } from "@/server/admin-settings";
import { SetupAssistant } from "./setup-assistant";

export const metadata = { title: "Installation einrichten – Zeitlotse" };

export default async function AdminSetupPage() {
  const { session } = await requireAdmin();
  return <SetupAssistant settings={await getAdminSettings()} email={session.user.email} />;
}
