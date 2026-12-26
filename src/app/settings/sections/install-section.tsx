import { useState, useSyncExternalStore } from "react";
import type { SectionProps } from "../types";
import { Hint, primaryButton, Section } from "../ui";

/** Chromium only. The script in layout.tsx keeps the event, because it can arrive before this page is ready. */
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
const store = () => window as typeof window & { zeitlotseInstall?: InstallEvent };

const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** What to tap where the browser offers no dialog of its own. */
function manualSteps(): string {
  if (!window.isSecureContext) return "Installieren geht nur über eine sichere Adresse, die mit https:// beginnt.";
  // iPads pretend to be Macs, but no Mac has a touch screen.
  if (/iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return "Tippe in Safari auf „Teilen“ (Quadrat mit Pfeil nach oben) und dann auf „Zum Home-Bildschirm“.";
  if (/Android/.test(navigator.userAgent)) return "Öffne das Menü des Browsers (drei Punkte) und tippe auf „App installieren“ oder „Zum Startbildschirm hinzufügen“. Fehlt der Eintrag, ist Zeitlotse vielleicht schon installiert.";
  return "Klicke auf das Installationssymbol in der Adressleiste oder wähle „App installieren“ im Menü des Browsers. Nicht jeder Browser am Computer bietet das an, Chrome und Edge schon.";
}

export function InstallSection({ busy, run }: SectionProps) {
  const installed = useSyncExternalStore(() => () => undefined, isInstalled, () => false);
  const [steps, setSteps] = useState("");
  if (installed) return null;
  return (
    <Section title="Zeitlotse als App" id="install">
      <Hint>Mit einem Symbol auf dem Startbildschirm öffnet sich Zeitlotse wie eine normale App, auf Android, iPhone und am Computer.</Hint>
      <button type="button" disabled={busy} onClick={() => {
        const event = store().zeitlotseInstall;
        if (!event) { setSteps(manualSteps()); return; }
        // The browser accepts each event only once and sends a new one when it may ask again.
        delete store().zeitlotseInstall;
        void run(async () => {
          await event.prompt();
          return (await event.userChoice).outcome === "accepted" ? "Zeitlotse wird installiert." : "Installation abgebrochen.";
        });
      }} className={"mt-4 text-sm " + primaryButton}>Zum Startbildschirm hinzufügen</button>
      {steps && <p role="status" className="mt-3 rounded-xl border p-3 text-sm">{steps}</p>}
    </Section>
  );
}
