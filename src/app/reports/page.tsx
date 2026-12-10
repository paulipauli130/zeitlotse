import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { ReportsClient } from "./reports-client";

export const metadata = { title: "Auswertungen – Zeitlotse" };

export default async function ReportsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <ReportsClient />;
}
