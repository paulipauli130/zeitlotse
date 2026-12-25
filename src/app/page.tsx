import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { Dashboard } from "./dashboard";
import { needsOnboarding } from "@/server/account";
import { isAdmin } from "@/server/admin";

export default async function Home() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  if (await needsOnboarding(session.user.id)) redirect("/welcome");
  return <Dashboard userId={session.user.id} isAdmin={await isAdmin(session.user.id)} />;
}
