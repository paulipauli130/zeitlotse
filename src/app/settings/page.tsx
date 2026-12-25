import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { TimeFormatProvider } from "@/components/time-format";
import { auth } from "@/lib/auth";
import { getAccountTimezone, getTimeFormat } from "@/server/account";
import { isAdmin } from "@/server/admin";
import { SettingsClient } from "./settings-client";

export const metadata = { title: "Einstellungen – Zeitlotse" };

export default async function SettingsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <TimeFormatProvider value={await getTimeFormat(session.user.id)}><AppShell isAdmin={await isAdmin(session.user.id)}><SettingsClient timezone={await getAccountTimezone(session.user.id)} /></AppShell></TimeFormatProvider>;
}
