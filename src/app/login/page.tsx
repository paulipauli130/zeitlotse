import { Suspense } from "react";
import { getAdminSettings } from "@/server/admin-settings";
import { LoginForm } from "./login-form";

export const metadata = { title: "Anmelden – Zeitlotse" };

// Administrators open and close the registration at any time.
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  // Without the database nobody can sign in either; the page then stays as it is.
  const registration = await getAdminSettings().then((settings) => settings.allowRegistration, () => true);
  return <Suspense fallback={<main className="p-8 text-center">Anmeldung wird geladen …</main>}><LoginForm registration={registration} /></Suspense>;
}
