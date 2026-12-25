import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { auth } from "@/lib/auth";
import { isAdmin } from "@/server/admin";
import { SecuritySettings } from "./security-settings";

export const metadata = { title: "Sicherheit – Zeitlotse" };

export default async function SecurityPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <AppShell isAdmin={await isAdmin(session.user.id)}><SecuritySettings email={session.user.email} /></AppShell>;
}
