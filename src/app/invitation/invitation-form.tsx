"use client";

import { useState } from "react";
import Link from "next/link";
import { inputClass, primaryButton } from "@/app/settings/ui";
import { ErrorBox } from "@/components/assistant";
import { BrandLogo } from "@/components/brand";
import { apiFetch, errorText } from "@/lib/api-client";

export function InvitationForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(token ? "" : "Der Link ist unvollständig. Öffne ihn bitte direkt aus der E-Mail.");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try { await apiFetch("/api/invitation", { method: "POST", body: { token, password } }); setDone(true); }
    catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  return (
    <main className="zeit-login-page flex min-h-screen items-center justify-center px-4 py-10">
      <section className="zeit-login-card w-full max-w-md rounded-2xl border border-[var(--line)] bg-white p-6 sm:p-8">
        <div className="mb-7"><BrandLogo variant="full" /></div>
        <h1 className="text-2xl font-extrabold tracking-tight">{done ? "Passwort gespeichert" : "Passwort festlegen"}</h1>
        {done ? <p className="mt-3 leading-7">Du kannst dich jetzt mit deiner E-Mail-Adresse anmelden.</p> : token && (
          <form onSubmit={submit} className="mt-4 space-y-4">
            <label className="block text-sm font-medium">Passwort (mindestens 12 Zeichen)<input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className={inputClass} /></label>
            <p className="text-xs text-[var(--muted)]">Nur du kennst dieses Passwort. Dein Arbeitgeber sieht es nicht. <Link href="/privacy" className="underline">Datenschutzhinweise</Link></p>
            <button disabled={busy} className={"w-full " + primaryButton}>{busy ? "Wird gespeichert …" : "Passwort speichern"}</button>
          </form>
        )}
        {error && <ErrorBox>{error}</ErrorBox>}
        <p className="mt-5"><Link href="/login" className="font-semibold text-[var(--brand)] underline">Zur Anmeldung</Link></p>
      </section>
    </main>
  );
}
