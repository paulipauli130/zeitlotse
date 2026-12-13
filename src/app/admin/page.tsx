import { requireAdmin } from "@/server/admin";
import { getAdminSettings } from "@/server/admin-settings";
import { AdminClient } from "./admin-client";

export const metadata = { title: "Administration – Zeitlotse" };

export default async function AdminPage() {
  await requireAdmin();
  const settings = await getAdminSettings();
  return <AdminClient initialSettings={settings} />;
}
