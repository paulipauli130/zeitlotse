import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { TimeFormatProvider } from "@/components/time-format";
import { auth } from "@/lib/auth";
import { Dashboard } from "./dashboard";
import { getTimeFormat, needsOnboarding } from "@/server/account";
import { isAdmin } from "@/server/admin";

export default async function Home() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  if (await needsOnboarding(session.user.id)) redirect("/welcome");
  return <TimeFormatProvider value={await getTimeFormat(session.user.id)}><Dashboard userId={session.user.id} isAdmin={await isAdmin(session.user.id)} /></TimeFormatProvider>;
}
