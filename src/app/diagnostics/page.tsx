import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { auth } from "@/lib/auth";
import { isAdmin } from "@/server/admin";
import { DiagnosticsClient } from "./diagnostics-client";

export const metadata = { title: "Fehlerbericht – Zeitlotse" };

export default async function DiagnosticsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <AppShell isAdmin={await isAdmin(session.user.id)}><DiagnosticsClient /></AppShell>;
}
