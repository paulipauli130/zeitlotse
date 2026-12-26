import { useState } from "react";
import { useAccount } from "@/components/account";
import type { SectionProps } from "@/app/settings/types";
import { Field, Hint, primaryButton, Select } from "@/app/settings/ui";

export const federalStates = [
  ["BW", "Baden-Württemberg"], ["BY", "Bayern"], ["BE", "Berlin"], ["BB", "Brandenburg"], ["HB", "Bremen"], ["HH", "Hamburg"], ["HE", "Hessen"],
  ["MV", "Mecklenburg-Vorpommern"], ["NI", "Niedersachsen"], ["NW", "Nordrhein-Westfalen"], ["RP", "Rheinland-Pfalz"], ["SL", "Saarland"],
  ["SN", "Sachsen"], ["ST", "Sachsen-Anhalt"], ["SH", "Schleswig-Holstein"], ["TH", "Thüringen"],
] as const;

/** Remount with a new key to start with another year. */
export function HolidayImport({ busy, run, federalState, initialYear, onImported }: Omit<SectionProps, "timezone"> & { federalState: string | null; initialYear: number; onImported: () => void }) {
  const { api } = useAccount();
  const [chosenState, setChosenState] = useState<string | null>(null);
  const [year, setYear] = useState(initialYear);
  const state = chosenState ?? federalState ?? "BW";

  const importHolidays = () => run(async () => {
    const { created, skipped } = await api<{ created: number; skipped: number }>("/api/v1/holidays/import", { method: "POST", body: { federalState: state, year } });
    onImported();
    return created + " Feiertag(e) eingetragen" + (skipped ? ", " + skipped + " übersprungen, weil die Tage schon belegt oder abgeschlossen sind." : ".");
  });

  return (
    <>
      <Hint>Wähle Bundesland und Zieljahr. Bundesweite und landesweit geltende Feiertage werden eingetragen. Bereits belegte Tage bleiben unverändert.</Hint>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Select label="Bundesland" value={state} onChange={(event) => setChosenState(event.target.value)} options={[...federalStates]} />
        <Field label="Zieljahr" type="number" min="2000" max="2100" value={year} onChange={(event) => setYear(Number(event.target.value))} />
      </div>
      <button disabled={busy || year < 2000 || year > 2100} onClick={() => void importHolidays()} className={"mt-4 " + primaryButton}>Gesetzliche Feiertage eintragen</button>
      <p className="mt-3 text-xs text-[var(--muted)]">Ortsbezogene Sonderfeiertage einzelner Gemeinden sind nicht enthalten. Die Feiertagsdaten werden beim Import vom Dienst Nager.Date abgerufen.</p>
    </>
  );
}
