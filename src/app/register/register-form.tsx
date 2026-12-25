"use client";

import { useState } from "react";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { authRequest } from "@/lib/auth-request";

export function RegisterForm() {
  const [name,setName]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [accepted,setAccepted]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [sent,setSent]=useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accepted) { setMessage("Bitte bestätige, dass du die Datenschutzhinweise gelesen hast."); return; }
    setBusy(true); setMessage("");
    const result=await authRequest(()=>authClient.signUp.email({name,email,password}), "Registrierung fehlgeschlagen.");
    setBusy(false);
    if(result.error){setMessage(result.error);return;}
    setSent(true);
  }

  return <main className="zeit-login-page flex min-h-screen items-center justify-center px-4 py-10">
    <section className="zeit-login-card w-full max-w-md rounded-2xl border border-[var(--line)] bg-white p-6 sm:p-8">
      <p className="text-sm font-semibold text-[var(--brand)]">ZEITLOTSE · BENUTZERKONTO</p>
      <h1 className="mt-3 text-2xl font-extrabold tracking-tight">{sent ? "E-Mail bestätigen" : "Konto erstellen"}</h1>
      {sent ? <div className="mt-5 space-y-4 text-sm leading-6">
        <p>Dein Konto wurde angelegt. Öffne den Bestätigungslink in deiner E-Mail. Erst nach der Bestätigung kannst du dich anmelden.</p>
        <Link href="/login" className="inline-block font-semibold text-[var(--brand)] underline">Zur Anmeldung</Link>
      </div> : <>
        <p className="mt-2 text-sm text-[var(--muted)]">Erstelle dein persönliches Konto. Deine Arbeitszeiten und Auswertungen sind nur deinem Benutzerkonto zugeordnet.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-sm font-medium">Name<input required minLength={2} maxLength={100} autoComplete="name" value={name} onChange={e=>setName(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3"/></label>
          <label className="block text-sm font-medium">E-Mail-Adresse<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3"/></label>
          <label className="block text-sm font-medium">Passwort (mindestens 12 Zeichen)<input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3"/></label>
          <label className="flex items-start gap-2 text-xs leading-5 text-[var(--muted)]"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)} className="mt-1"/>Ich habe die <Link href="/privacy" className="font-semibold text-[var(--brand)] underline">Datenschutzhinweise</Link> gelesen.</label>
          <button disabled={busy || !accepted} className="w-full rounded-xl bg-[var(--action)] px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? "Konto wird angelegt …" : "Konto erstellen"}</button>
        </form>
        {message && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{message}</p>}
        <p className="mt-5 text-center text-sm text-[var(--muted)]">Bereits registriert? <Link href="/login" className="font-semibold text-[var(--brand)] underline">Anmelden</Link></p>
      </>}
    </section>
  </main>;
}
