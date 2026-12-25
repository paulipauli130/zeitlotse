"use client";
import { useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { authRequest } from "@/lib/auth-request";

export function ResetPasswordForm() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function request(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const result = await authRequest(() => authClient.requestPasswordReset({ email, redirectTo: window.location.origin + "/reset-password" }), "Anfrage fehlgeschlagen.");
    setBusy(false);
    setMessage(result.error ?? "Wenn das Konto existiert, wurde eine E-Mail mit einem zeitlich begrenzten Link versendet.");
  }
  async function reset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setBusy(true); setMessage("");
    const result = await authRequest(() => authClient.resetPassword({ newPassword: password, token }), "Passwort konnte nicht geändert werden.");
    setBusy(false);
    if (result.error) setMessage(result.error);
    else { setMessage("Passwort geändert. Du kannst dich jetzt anmelden."); setTimeout(() => router.replace("/login"), 1200); }
  }

  return <main className="zeit-login-page flex min-h-screen items-center justify-center px-4 py-10"><section className="zeit-login-card w-full max-w-md rounded-2xl border border-[var(--line)] bg-white p-6 shadow-sm sm:p-8"><a href="/login" className="text-sm text-[var(--brand)] underline">← Zur Anmeldung</a><h1 className="mt-5 text-2xl font-bold">Passwort zurücksetzen</h1>{token ? <form onSubmit={reset} className="mt-6 space-y-4"><label className="block text-sm font-medium">Neues Passwort (mindestens 12 Zeichen)<input required minLength={12} maxLength={128} type="password" autoComplete="new-password" value={password} onChange={(e)=>setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3"/></label><button disabled={busy} className="w-full rounded-xl bg-[var(--action)] px-4 py-3 font-semibold text-white">Passwort speichern</button></form> : <form onSubmit={request} className="mt-6 space-y-4"><label className="block text-sm font-medium">E-Mail-Adresse<input required type="email" autoComplete="email" value={email} onChange={(e)=>setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3"/></label><button disabled={busy} className="w-full rounded-xl bg-[var(--action)] px-4 py-3 font-semibold text-white">Reset-Link anfordern</button></form>}{message && <p role="status" className="mt-4 rounded-xl bg-slate-50 p-3 text-sm">{message}</p>}</section></main>;
}
