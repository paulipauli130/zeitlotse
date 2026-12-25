import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getAccountCalendarSettings } from "@/server/account";
import { CalendarClient } from "./calendar-client";

export const metadata = { title: "Kalender – Zeitlotse" };

export default async function CalendarPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <CalendarClient {...await getAccountCalendarSettings(session.user.id)} />;
}
