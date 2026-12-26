import { AccountShell } from "@/components/account-shell";
import { requireAdmin } from "@/server/admin";
import { getAdminSettings } from "@/server/admin-settings";
import { AdminClient } from "./admin-client";

export const metadata = { title: "Administration – Zeitlotse" };

export default async function AdminPage() {
  const { userId } = await requireAdmin();
  const settings = await getAdminSettings();
  return <AccountShell userId={userId}><AdminClient key={settings.operationMode} initialSettings={settings} /></AccountShell>;
}
