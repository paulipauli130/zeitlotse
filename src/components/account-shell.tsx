import { redirect } from "next/navigation";
import { OwnAccount } from "@/components/account";
import { AppShell } from "@/components/app-shell";
import { getEmployerStatus } from "@/server/employer";
import { getAdminSettings } from "@/server/admin-settings";

/** Navigation and account state around every page with a session. */
export async function AccountShell({ userId, children }: { userId: string; children: React.ReactNode }) {
  const status = await getEmployerStatus(userId);
  // Nothing may happen to the data before the person knows who sees it.
  if (status.from && !status.informed) redirect("/assignment");
  const { privacy } = await getAdminSettings();
  return (
    <AppShell isAdmin={status.admin} employer={status.mode === "employer"} notice={status.requested ? "request" : status.passwordReset ? "password" : null}>
      <OwnAccount managedBy={status.managed && status.from ? { name: privacy.name, contact: privacy.email, since: status.from } : null}>{children}</OwnAccount>
    </AppShell>
  );
}
