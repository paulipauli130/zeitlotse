import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { auth } from "@/lib/auth";
import { isAdmin } from "@/server/admin";
import { NotificationsClient } from "./notifications-client";

export const metadata = { title: "Benachrichtigungen – Zeitlotse" };

export default async function NotificationsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <AppShell isAdmin={await isAdmin(session.user.id)}><NotificationsClient email={session.user.email} /></AppShell>;
}
