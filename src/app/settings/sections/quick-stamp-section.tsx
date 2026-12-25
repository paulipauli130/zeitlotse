import { useState } from "react";
import type { SectionProps } from "../types";
import { Hint, primaryButton, secondaryButton, Section } from "../ui";

/** The link opens the start page at the stamp buttons. It books nothing by itself, so nobody can stamp for others with it. */
const stampLink = () => window.location.origin + "/#stempeln";

export function QuickStampSection({ busy, run }: SectionProps) {
  const [code, setCode] = useState("");
  return (
    <Section title="Schnell stempeln mit QR-Code oder NFC" id="quick-stamp">
      <Hint>Klebe einen QR-Code oder NFC-Aufkleber an deinen Arbeitsplatz. Handy dranhalten, dann sind die Knöpfe für Kommen und Gehen sofort da. Der Code ist für alle gleich und enthält keine persönlichen Daten.</Hint>
      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <button type="button" disabled={busy} onClick={() => void run(async () => {
          // Loaded on demand: hardly anyone opens this more than once.
          const { toDataURL } = await import("qrcode");
          setCode(await toDataURL(stampLink(), { width: 800, margin: 2, errorCorrectionLevel: "M" }));
          return "QR-Code erstellt.";
        })} className={primaryButton}>QR-Code anzeigen</button>
        <button type="button" disabled={busy} onClick={() => void run(async () => {
          try { await navigator.clipboard.writeText(stampLink()); }
          catch { throw new Error("Der Browser erlaubt das Kopieren nicht. Der Link lautet: " + stampLink()); }
          return "Link kopiert.";
        })} className={secondaryButton}>Link für NFC kopieren</button>
      </div>
      {code && <div className="mt-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- generated in the browser */}
        <img src={code} alt="QR-Code zum Stempeln" width={200} height={200} className="rounded-xl border border-[var(--line)]" />
        <a href={code} download="zeitlotse-stempeln.png" className="mt-2 inline-block text-sm text-[var(--brand)] underline">Bild zum Ausdrucken herunterladen</a>
      </div>}
      <p className="mt-3 text-xs text-[var(--muted)]">Für NFC schreibst du den kopierten Link mit einer App wie „NFC Tools“ als Webadresse auf den Aufkleber. Auf dem iPhone öffnet er sich in Safari, dort meldest du dich einmal an.</p>
    </Section>
  );
}
