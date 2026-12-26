import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountShell } from "@/components/account-shell";
import { TimeFormatProvider } from "@/components/time-format";
import { auth } from "@/lib/auth";
import { getAccountTimezone, getTimeFormat } from "@/server/account";
import { refuseEmployer } from "@/server/employer-api";
import { EmployerClient } from "./employer-client";
import { Refused } from "./refused";

export const metadata = { title: "Mitarbeitende – Zeitlotse" };

export default async function EmployerPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const { id } = session.user;
  const refusal = await refuseEmployer(id);
  return <TimeFormatProvider value={await getTimeFormat(id)}><AccountShell userId={id}>{refusal ? <Refused text={refusal} /> : <EmployerClient timezone={await getAccountTimezone(id)} />}</AccountShell></TimeFormatProvider>;
}
