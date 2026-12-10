import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata = { title: "Anmelden – Zeitlotse" };

export default function LoginPage() {
  return <Suspense fallback={<main className="p-8 text-center">Anmeldung wird geladen …</main>}><LoginForm /></Suspense>;
}
