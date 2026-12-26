import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountShell } from "@/components/account-shell";
import { auth } from "@/lib/auth";
import { DiagnosticsClient } from "./diagnostics-client";

export const metadata = { title: "Fehlerbericht – Zeitlotse" };

export default async function DiagnosticsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <AccountShell userId={session.user.id}><DiagnosticsClient /></AccountShell>;
}
