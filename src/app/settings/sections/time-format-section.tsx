import { useRouter } from "next/navigation";
import { useTimeFormat } from "@/components/time-format";
import { apiFetch } from "@/lib/api-client";
import type { TimeFormat } from "@/lib/format";
import type { SectionProps } from "../types";
import { Hint, Section } from "../ui";

const options: Array<{ value: TimeFormat; label: string; description: string }> = [
  { value: "clock", label: "Normale Stunden und Minuten", description: "Siebeneinhalb Stunden erscheinen als 7:30 h." },
  { value: "decimal", label: "Dezimalstunden (Industriestunden)", description: "Siebeneinhalb Stunden erscheinen als 7,50 h." },
];

export function TimeFormatSection({ busy, run }: SectionProps) {
  const router = useRouter();
  const current = useTimeFormat();
  const choose = (timeFormat: TimeFormat) => void run(async () => {
    await apiFetch("/api/v1/profile", { method: "PATCH", body: { timeFormat } });
    // The setting reaches the components from the server.
    router.refresh();
    return "Stundenanzeige geändert.";
  });
  return (
    <Section title="Stundenanzeige">
      <Hint>Gilt für dein Konto auf allen Geräten, auch in PDF und CSV. Uhrzeiten wie Kommen und Gehen bleiben Uhrzeiten. Eingeben kannst du Stunden immer in beiden Formen.</Hint>
      <div className="mt-4 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Stundenanzeige auswählen">
        {options.map((option) => (
          <button key={option.value} type="button" role="radio" aria-checked={current === option.value} disabled={busy} onClick={() => choose(option.value)} className={"zeit-theme-option rounded-xl border p-3 text-left transition " + (current === option.value ? "is-selected" : "")}>
            <span className="block text-sm font-bold">{option.label}</span>
            <span className="mt-1 block text-xs leading-relaxed opacity-75">{option.description}</span>
          </button>
        ))}
      </div>
    </Section>
  );
}
