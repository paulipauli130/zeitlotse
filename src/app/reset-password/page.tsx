import { Suspense } from "react";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata = { title: "Passwort zurücksetzen – Zeitlotse" };
export default function ResetPasswordPage() {
  return <Suspense fallback={<main className="p-8 text-center">Lade Passwortformular …</main>}><ResetPasswordForm /></Suspense>;
}
