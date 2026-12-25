"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export function SetupForm() {
  const router = useRouter();
  const [available, setAvailable] = useState<boolean | null>(null);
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
        const data = (await response.json()) as { setupAvailable: boolean };
        setAvailable(data.setupAvailable);
      })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Einrichtung nicht verfügbar."));
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    let response: Response;
    try {
      response = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, setupKey: token }),
      });
    } catch {
      setBusy(false);
      setMessage("Verbindung fehlgeschlagen. Bitte versuche es erneut.");
      return;
    }
    const result = await response.json() as { error?: string; message?: string };
    setBusy(false);
    if (!response.ok) {
      setMessage(result.error || "Admin-Konto konnte nicht angelegt werden.");
      return;
    }
    setMessage(result.message || "Admin-Konto angelegt. Du kannst dich jetzt anmelden.");
    setToken("");
    setAvailable(false);
  }

  return (
    <main className="zeit-login-page flex min-h-screen items-center justify-center px-4 py-10">
      <section className="zeit-login-card w-full max-w-md rounded-2xl border border-[var(--line)] bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-semibold text-[var(--brand)]">ZEITLOTSE · ERSTEINRICHTUNG</p>
        <h1 className="mt-3 text-2xl font-bold">Dein Konto einrichten</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">Der einmalige Admin-Schlüssel wird vom Installationsskript in der Shell ausgegeben. Das erste Konto erhält damit Administratorrechte. SMTP richtest du anschließend in der Administration ein.</p>
        {available === false ? (
          <div className="mt-6 rounded-xl bg-slate-50 p-4 text-sm">
            Die Ersteinrichtung wurde bereits abgeschlossen. <button className="font-semibold text-[var(--brand)] underline" onClick={() => router.push("/login")}>Zur Anmeldung</button>
          </div>
        ) : (
       <form onSubmit={submit} className="mt-6 space-y-4">
            <label className="block text-sm font-medium">Name<input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
            <label className="block text-sm font-medium">E-Mail-Adresse<input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
            <label className="block text-sm font-medium">Passwort (mindestens 12 Zeichen)<input required minLength={12} maxLength={128} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
            <label className="block text-sm font-medium">Einmaliger Installationscode<input required type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
            <button disabled={busy || available === null} className="w-full rounded-xl bg-[var(--action)] px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? "Konto wird angelegt …" : "Konto erstellen"}</button>
          </form>
        )}
        {message && <p role="status" className="mt-4 rounded-xl bg-slate-50 p-3 text-sm">{message}</p>}
        <p className="mt-6 text-xs leading-5 text-[var(--muted)]">Der einmalige Admin-Schlüssel wird nach der ersten erfolgreichen Registrierung verbraucht. Ohne vorab eingerichtetes SMTP wird das erste Admin-Konto direkt bestätigt, damit du SMTP anschließend hier in der Weboberfläche konfigurieren kannst.</p>
      </section>
    </main>
  );
}
