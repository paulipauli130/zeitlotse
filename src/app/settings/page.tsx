import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { SettingsClient } from "./settings-client";

export const metadata = { title: "Einstellungen – Zeitlotse" };

export default async function SettingsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <SettingsClient />;
}
