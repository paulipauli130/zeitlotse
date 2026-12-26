"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { primaryButton, secondaryButton } from "@/app/settings/ui";
import { ErrorBox } from "@/components/assistant";
import { apiFetch, errorText } from "@/lib/api-client";

export function AssignmentClient({ kind, employer, contact, from }: { kind: "created" | "request"; employer: string; contact: string; from: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const asked = kind === "request";

  async function answer(action: "acknowledge" | "accept" | "decline") {
    setBusy(true);
    setError("");
    try {
      await apiFetch("/api/v1/assignment", { method: "POST", body: { action } });
      router.replace("/");
      router.refresh();
    } catch (reason) { setError(errorText(reason)); setBusy(false); }
  }

  return (
    <main className="zeit-app zeit-settings-page mx-auto min-h-screen max-w-2xl px-4 py-8 sm:px-8">
      <section className="space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5 leading-7">
        <h1 className="text-2xl font-bold">{asked ? "Dein Arbeitgeber möchte deine Arbeitszeiten verwalten" : "Dein Arbeitgeber verwaltet deine Arbeitszeiten"}</h1>
        <p>{asked ? <><strong>{employer}</strong> fragt, ob dein Konto dazugehören soll. Stimmst du zu, sehen und verwalten die Administratoren dort ab heute, dem <strong>{from}</strong>,</> : <>Dieses Konto wurde von <strong>{employer}</strong> angelegt. Die Administratoren dort sehen und verwalten ab dem <strong>{from}</strong></>} deine Buchungen, Pausen, Tagesabschlüsse, Salden, dein Arbeitszeitmodell sowie Urlaub und Abwesenheiten, auch Krankheitstage.</p>
        {asked && <p>Alles vor diesem Tag bleibt privat. Du kannst es weiter ansehen und exportieren, aber nicht mehr ändern. Lehnst du ab, ändert sich nichts.</p>}
        <p>Du stempelst selbst. Änderungen nimmt dein Arbeitgeber vor. Stimmt etwas nicht, wende dich an <a href={"mailto:" + contact} className="text-[var(--brand)] underline">{contact}</a>.</p>
        <p>Deine Notizen und Anmeldedaten sehen die Administratoren in Zeitlotse nicht. Jeder Zugriff und jede Änderung wird protokolliert. Unter <strong>Einstellungen → Zugriffe auf meine Daten</strong> siehst du, wer wann was geöffnet oder geändert hat.</p>
        <p><Link href="/privacy" className="text-[var(--brand)] underline">Datenschutzhinweise lesen</Link></p>
        {error && <ErrorBox>{error}</ErrorBox>}
        <div className="flex flex-wrap gap-2">
          {asked ? <>
            <button disabled={busy} onClick={() => void answer("accept")} className={primaryButton}>Zustimmen</button>
            <button disabled={busy} onClick={() => void answer("decline")} className={secondaryButton}>Ablehnen</button>
            <Link href="/" className={secondaryButton}>Später entscheiden</Link>
          </> : <button disabled={busy} onClick={() => void answer("acknowledge")} className={primaryButton}>Verstanden</button>}
        </div>
      </section>
    </main>
  );
}
