import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { SecuritySettings } from "./security-settings";

export const metadata = { title: "Sicherheit – Zeitlotse" };

export default async function SecurityPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <SecuritySettings email={session.user.email} />;
}
