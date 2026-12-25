import { useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { todayIn } from "@/lib/format";
import type { SectionProps } from "../types";
import { Field, Hint, primaryButton, Section, Select } from "../ui";

const states = [
  ["BW", "Baden-Württemberg"], ["BY", "Bayern"], ["BE", "Berlin"], ["BB", "Brandenburg"], ["HB", "Bremen"], ["HH", "Hamburg"], ["HE", "Hessen"],
  ["MV", "Mecklenburg-Vorpommern"], ["NI", "Niedersachsen"], ["NW", "Nordrhein-Westfalen"], ["RP", "Rheinland-Pfalz"], ["SL", "Saarland"],
  ["SN", "Sachsen"], ["ST", "Sachsen-Anhalt"], ["SH", "Schleswig-Holstein"], ["TH", "Thüringen"],
] as const;

export function HolidaySection({ timezone, busy, run, federalState, onImported }: SectionProps & { federalState: string | null; onImported: () => void }) {
  const [chosenState, setChosenState] = useState<string | null>(null);
  const [year, setYear] = useState(() => Number(todayIn(timezone).slice(0, 4)));
  const state = chosenState ?? federalState ?? "BW";

  const importHolidays = () => run(async () => {
    const { created, skipped } = await apiFetch<{ created: number; skipped: number }>("/api/v1/holidays/import", { method: "POST", body: { federalState: state, year } });
    onImported();
    return created + " Feiertag(e) eingetragen" + (skipped ? ", " + skipped + " übersprungen, weil die Tage schon belegt oder abgeschlossen sind." : ".");
  });

  return (
    <Section title="Gesetzliche Feiertage automatisch eintragen">
      <Hint>Wähle Bundesland und Zieljahr. Bundesweite und landesweit geltende Feiertage werden als Abwesenheit eingetragen. Bereits belegte Tage bleiben unverändert.</Hint>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Select label="Bundesland" value={state} onChange={(event) => setChosenState(event.target.value)} options={[...states]} />
        <Field label="Zieljahr" type="number" min="2000" max="2100" value={year} onChange={(event) => setYear(Number(event.target.value))} />
      </div>
      <button disabled={busy || year < 2000 || year > 2100} onClick={() => void importHolidays()} className={"mt-4 " + primaryButton}>Gesetzliche Feiertage eintragen</button>
      <p className="mt-3 text-xs text-[var(--muted)]">Ortsbezogene Sonderfeiertage einzelner Gemeinden sind nicht enthalten. Die Feiertagsdaten werden beim Import vom Dienst Nager.Date abgerufen.</p>
    </Section>
  );
}
