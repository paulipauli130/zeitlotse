import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { NotificationsClient } from "./notifications-client";

export const metadata = { title: "Benachrichtigungen – Zeitlotse" };

export default async function NotificationsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <NotificationsClient email={session.user.email} />;
}
