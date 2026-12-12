"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function SetupForm() {
  const router = useRouter();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetch("/api/setup/status", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Datenbank ist noch nicht bereit.");
        const data = (await response.json()) as { setupAvailable: boolean; smtpConfigured: boolean };
        setAvailable(data.setupAvailable);
        setSmtpConfigured(data.smtpConfigured);
      })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Einrichtung nicht verfügbar."));
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const result = await authClient.signUp.email(
      { name, email, password, fetchOptions: { headers: { "x-zeitlotse-bootstrap": token } } },
    );
    setBusy(false);
    if (result.error) {
      setMessage(result.error.message || "Konto konnte nicht angelegt werden.");
      return;
    }
    setMessage("Konto angelegt. Bitte bestätige deine E-Mail-Adresse über den Link in deinem Postfach.");
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <section className="w-full max-w-md rounded-3xl border border-[var(--line)] bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-semibold text-[var(--brand)]">ZEITLOTSE · ERSTEINRICHTUNG</p>
        <h1 className="mt-3 text-2xl font-bold">Dein Konto einrichten</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">Der Installationscode wird ausschließlich für das erste Benutzerkonto benötigt. Danach können weitere Benutzer eigene Konten über die Registrierungsseite anlegen.</p>
        {available === false ? (
          <div className="mt-6 rounded-xl bg-slate-50 p-4 text-sm">
            Die Ersteinrichtung wurde bereits abgeschlossen. <button className="font-semibold text-[var(--brand)] underline" onClick={() => router.push("/login")}>Zur Anmeldung</button>
          </div>
        ) : !smtpConfigured ? (
          <div className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">SMTP ist noch nicht eingerichtet. Trage SMTP_HOST, SMTP_USER und SMTP_PASSWORD in der Serverdatei .env ein und starte die Anwendung mit docker compose up -d neu. Erst dann kann die E-Mail-Adresse sicher bestätigt werden.</div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <label className="block text-sm font-medium">Name<input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
            <label className="block text-sm font-medium">E-Mail-Adresse<input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
            <label className="block text-sm font-medium">Passwort (mindestens 12 Zeichen)<input required minLength={12} maxLength={128} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
            <label className="block text-sm font-medium">Einmaliger Installationscode<input required type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
            <button disabled={busy || available === null} className="w-full rounded-xl bg-[var(--brand)] px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? "Konto wird angelegt …" : "Konto erstellen"}</button>
          </form>
        )}
        {message && <p role="status" className="mt-4 rounded-xl bg-slate-50 p-3 text-sm">{message}</p>}
        <p className="mt-6 text-xs leading-5 text-[var(--muted)]">Für die E-Mail-Bestätigung muss SMTP eingerichtet sein. Der Installationscode wird nach erfolgreicher Ersteinrichtung nicht mehr akzeptiert.</p>
      </section>
    </main>
  );
}
