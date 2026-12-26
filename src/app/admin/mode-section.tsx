import { useState } from "react";
import { useRouter } from "next/navigation";
import { Field, Hint, primaryButton, Section } from "@/app/settings/ui";
import { MODE_WORDS, type OperationMode } from "@/domain/employer/access";
import { apiFetch, errorText } from "@/lib/api-client";

export function ModeSection({ mode }: { mode: OperationMode }) {
  const router = useRouter();
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const next: OperationMode = mode === "employer" ? "single" : "employer";

  async function change(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiFetch("/api/v1/admin/mode", { method: "POST", body: { mode: next, confirmation, currentPassword: password } });
      setConfirmation("");
      setPassword("");
      router.refresh();
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  return (
    <Section title="Nutzung" id="mode">
      <p className="mt-2 text-sm">Diese Installation läuft als <strong>{mode === "employer" ? "Arbeitgeber" : "Einzelnutzung"}</strong>.</p>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold">{next === "employer" ? "Zum Arbeitgebermodus wechseln" : "Zur Einzelnutzung wechseln"}</summary>
        {next === "employer" ? <ul className="mt-3 list-disc space-y-1 pl-5">
          <li>Nur Administratoren legen Konten an, die Registrierung wird geschlossen.</li>
          <li>Administratoren sehen und verwalten Zeiten, Salden, Urlaub und Abwesenheiten der zugeordneten Personen. Diese stempeln nur noch selbst.</li>
          <li>Jeder Zugriff wird protokolliert und ist für die Person sichtbar.</li>
          <li>Bestehende Konten bleiben privat, bis die jeweilige Person zustimmt.</li>
          <li>Alle Administratoren müssen vorher einen zweiten Faktor eingerichtet haben und können ihn dann nicht mehr abschalten. Ein Passkey allein genügt nicht.</li>
          <li>Voraussetzung sind der E-Mail-Versand und die Pflichtangaben für die Datenschutzseite. Ob du den Modus so einsetzen darfst, zum Beispiel wegen Mitbestimmung oder Datenschutz, musst du rechtlich prüfen lassen.</li>
        </ul> : <ul className="mt-3 list-disc space-y-1 pl-5">
          <li>Administratoren verlieren sofort jeden Zugriff auf fremde Zeiten, alle Zuordnungen werden aufgehoben.</li>
          <li>Alle Personen verwalten ihr Konto wieder selbst. Zeiten und Protokoll bleiben erhalten.</li>
          <li>Die Registrierung bleibt geschlossen, bis du sie öffnest.</li>
          <li>Willst du später zurück, muss jede Person neu zustimmen. Sichere vorher die Nachweise, die du aufbewahren musst.</li>
        </ul>}
        <form onSubmit={change} className="mt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={"Zur Bestätigung " + MODE_WORDS[next] + " eintippen"} required autoComplete="off" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
            <Field label="Dein aktuelles Passwort" type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </div>
          {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-red-800">{error}</p>}
          <button disabled={busy || confirmation.trim().toUpperCase() !== MODE_WORDS[next]} className={"mt-3 " + primaryButton}>Modus wechseln</button>
        </form>
      </details>
      {mode === "employer" && <Hint>Konten legst du unter „Mitarbeitende“ an.</Hint>}
    </Section>
  );
}
