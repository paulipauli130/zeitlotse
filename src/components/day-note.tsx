"use client";

import { useState } from "react";
import { useAccount } from "@/components/account";
import { apiFetch, errorText } from "@/lib/api-client";
import { formatCalendarDate } from "@/lib/format";

/** Edits the note of one day. A newer note or another day is taken over only when nothing unsaved would be lost. */
export function DayNote({ localDate, note, onSaved }: { localDate: string; note: string | null; onSaved: (localDate: string, note: string | null) => void }) {
  const { managedBy } = useAccount();
  const [seen, setSeen] = useState({ localDate, note });
  const [saved, setSaved] = useState(note ?? "");
  const [value, setValue] = useState(note ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  if (!busy && value.trim() === saved && (seen.localDate !== localDate || seen.note !== note)) {
    setSeen({ localDate, note });
    setSaved(note ?? "");
    setValue(note ?? "");
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const result = await apiFetch<{ note: string | null }>("/api/v1/day-notes", { method: "POST", body: { localDate: seen.localDate, note: value } });
      // Whatever was typed in the meantime stays.
      setValue((current) => current === value ? result.note ?? "" : current);
      setSaved(result.note ?? "");
      if (seen.localDate === localDate) setSeen({ localDate, note });
      setMessage(result.note ? "Notiz gespeichert." : "Notiz gelöscht.");
      onSaved(seen.localDate, result.note);
    } catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={(event) => void save(event)} className="text-sm">
      <label htmlFor={"note-" + seen.localDate} className="font-semibold">{seen.localDate === localDate ? "Notiz zum Tag" : "Notiz zum " + formatCalendarDate(seen.localDate)}</label>
      <div className="mt-1 flex gap-2">
        <input id={"note-" + seen.localDate} list="day-note-ideas" autoComplete="off" maxLength={200} placeholder="z. B. Homeoffice" value={value} onChange={(event) => { setValue(event.target.value); setMessage(""); }} className="min-w-0 flex-1 rounded-xl border border-[var(--line)] px-3 py-2" />
        <datalist id="day-note-ideas">{["Homeoffice", "Büro", "Dienstreise", "Fortbildung", "Kundentermin"].map((idea) => <option key={idea} value={idea} />)}</datalist>
        <button disabled={busy || value.trim() === saved} className="rounded-xl border border-[var(--line)] px-4 py-2 font-semibold disabled:opacity-50">Speichern</button>
      </div>
      <p role="status" className="mt-1 text-xs text-[var(--muted)]">{message || (managedBy ? "Nur für dich. Steht nur in deinem eigenen PDF und deiner CSV-Datei." : "Steht auch im PDF und in der CSV-Datei.")}</p>
    </form>
  );
}
