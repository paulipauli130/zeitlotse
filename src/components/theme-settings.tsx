"use client";

import { useThemePreference, type ThemePreference } from "./theme-provider";

const options: Array<{ value: ThemePreference; label: string; description: string }> = [
  { value: "dark", label: "Dunkel", description: "Das dunkle Zeitlotse-Design dauerhaft verwenden." },
  { value: "light", label: "Hell", description: "Das helle Zeitlotse-Design dauerhaft verwenden." },
  { value: "system", label: "Systemeinstellung verwenden", description: "Automatisch dem Erscheinungsbild deines Geräts folgen." },
];

export function ThemeSettings() {
  const { preference, setPreference } = useThemePreference();

  return (
    <section className="zeit-theme-settings mt-6 rounded-2xl border border-[var(--line)] bg-white p-5">
      <div>
        <h2 className="text-lg font-bold">Darstellung</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">Wähle, wie Zeitlotse auf diesem Gerät aussehen soll. Die Auswahl wird lokal gespeichert.</p>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Darstellung auswählen">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={preference === option.value}
            onClick={() => setPreference(option.value)}
            className={`zeit-theme-option rounded-xl border p-3 text-left transition ${preference === option.value ? "is-selected" : ""}`}
          >
            <span className="block text-sm font-bold">{option.label}</span>
            <span className="mt-1 block text-xs leading-relaxed opacity-75">{option.description}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
