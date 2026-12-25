import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { TimeFormatProvider } from "@/components/time-format";
import { auth } from "@/lib/auth";
import { Dashboard } from "./dashboard";
import { getTimeFormat, needsOnboarding } from "@/server/account";
import { isAdmin } from "@/server/admin";
import { getAdminSettings } from "@/server/admin-settings";

export default async function Home() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const admin = await isAdmin(session.user.id);
  // First the installation, then the administrator's own account.
  if (admin && !(await getAdminSettings()).setupCompleted) redirect("/admin/setup");
  if (await needsOnboarding(session.user.id)) redirect("/welcome");
  return <TimeFormatProvider value={await getTimeFormat(session.user.id)}><AppShell isAdmin={admin}><Dashboard userId={session.user.id} /></AppShell></TimeFormatProvider>;
}
