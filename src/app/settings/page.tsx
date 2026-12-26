import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountShell } from "@/components/account-shell";
import { TimeFormatProvider } from "@/components/time-format";
import { auth } from "@/lib/auth";
import { getAccountTimezone, getTimeFormat } from "@/server/account";
import { SettingsClient } from "./settings-client";

export const metadata = { title: "Einstellungen – Zeitlotse" };

export default async function SettingsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <TimeFormatProvider value={await getTimeFormat(session.user.id)}><AccountShell userId={session.user.id}><SettingsClient timezone={await getAccountTimezone(session.user.id)} /></AccountShell></TimeFormatProvider>;
}
