import Link from "next/link";
import { useHours } from "@/components/time-format";
import { hintText, type LabourHint } from "@/domain/workday/labour-law";
import { formatCalendarDate } from "@/lib/format";

export function LabourHints({ hints }: { hints: LabourHint[] }) {
  const hours = useHours();
  if (!hints.length) return null;
  return (
    <section aria-label="Hinweise zum Arbeitszeitgesetz" className="zeit-labour-hints mt-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
      <h2 className="font-bold">Hinweise zum Arbeitszeitgesetz</h2>
      <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
        {hints.map((hint) => <li key={hint.date + hint.kind + hint.minutes}><strong>{formatCalendarDate(hint.date)}:</strong> {hintText(hint, hours)}</li>)}
      </ul>
      <p className="mt-2 text-xs">Nur zur Orientierung, deine Zeiten ändern sich dadurch nicht. Für manche Berufe und Tarifverträge gelten Ausnahmen. <Link href="/settings#labour-hints" className="underline">Einstellen</Link></p>
    </section>
  );
}
