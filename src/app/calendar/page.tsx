import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { TimeFormatProvider } from "@/components/time-format";
import { auth } from "@/lib/auth";
import { getAccountCalendarSettings, getTimeFormat } from "@/server/account";
import { isAdmin } from "@/server/admin";
import { CalendarClient } from "./calendar-client";

export const metadata = { title: "Kalender – Zeitlotse" };

export default async function CalendarPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <TimeFormatProvider value={await getTimeFormat(session.user.id)}><AppShell isAdmin={await isAdmin(session.user.id)}><CalendarClient {...await getAccountCalendarSettings(session.user.id)} /></AppShell></TimeFormatProvider>;
}
