import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { DiagnosticsClient } from "./diagnostics-client";

export const metadata = { title: "Fehlerbericht – Zeitlotse" };

export default async function DiagnosticsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <DiagnosticsClient />;
}
