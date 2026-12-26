import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountShell } from "@/components/account-shell";
import { TimeFormatProvider } from "@/components/time-format";
import { auth } from "@/lib/auth";
import { getTimeFormat } from "@/server/account";
import { refuseEmployer } from "@/server/employer-api";
import { Refused } from "../refused";
import { EmployeeClient } from "./employee-client";

export const metadata = { title: "Mitarbeitende – Zeitlotse" };

/** Renders no data of the person itself; everything comes through the logged routes. */
export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const refusal = await refuseEmployer(session.user.id);
  return <TimeFormatProvider value={await getTimeFormat(session.user.id)}><AccountShell userId={session.user.id}>{refusal ? <Refused text={refusal} /> : <EmployeeClient id={(await params).id} />}</AccountShell></TimeFormatProvider>;
}
