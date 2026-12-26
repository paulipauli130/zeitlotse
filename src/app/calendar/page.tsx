import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountShell } from "@/components/account-shell";
import { TimeFormatProvider } from "@/components/time-format";
import { auth } from "@/lib/auth";
import { getAccountCalendarSettings, getTimeFormat } from "@/server/account";
import { CalendarClient } from "./calendar-client";

export const metadata = { title: "Kalender – Zeitlotse" };

export default async function CalendarPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <TimeFormatProvider value={await getTimeFormat(session.user.id)}><AccountShell userId={session.user.id}><CalendarClient {...await getAccountCalendarSettings(session.user.id)} /></AccountShell></TimeFormatProvider>;
}
