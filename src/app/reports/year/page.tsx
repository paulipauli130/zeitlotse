import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountShell } from "@/components/account-shell";
import { TimeFormatProvider } from "@/components/time-format";
import { auth } from "@/lib/auth";
import { todayIn } from "@/lib/format";
import { getAccountTimezone, getTimeFormat } from "@/server/account";
import { YearClient } from "./year-client";

export const metadata = { title: "Jahresübersicht – Zeitlotse" };

export default async function YearPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <TimeFormatProvider value={await getTimeFormat(session.user.id)}><AccountShell userId={session.user.id}><YearClient currentYear={Number(todayIn(await getAccountTimezone(session.user.id)).slice(0, 4))} /></AccountShell></TimeFormatProvider>;
}
