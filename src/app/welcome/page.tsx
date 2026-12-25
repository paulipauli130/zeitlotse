import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getOnboardingAccount } from "@/server/account";
import { WelcomeClient } from "./welcome-client";

export const metadata = { title: "Einrichtung – Zeitlotse" };

export default async function WelcomePage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <WelcomeClient account={await getOnboardingAccount(session.user.id)} />;
}
