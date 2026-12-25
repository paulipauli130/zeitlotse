import { AppShell } from "@/components/app-shell";
import { requireAdmin } from "@/server/admin";
import { getAdminSettings } from "@/server/admin-settings";
import { AdminClient } from "./admin-client";

export const metadata = { title: "Administration – Zeitlotse" };

export default async function AdminPage() {
  await requireAdmin();
  const settings = await getAdminSettings();
  return <AppShell isAdmin><AdminClient initialSettings={settings} /></AppShell>;
}
