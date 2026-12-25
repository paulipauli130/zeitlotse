"use client";

import { useState } from "react";
import { apiFetch, errorText } from "@/lib/api-client";

/** Edits the note of one day. Give it the date as key, so that another day starts with its own text. */
export function DayNote({ localDate, note, onSaved }: { localDate: string; note: string | null; onSaved: (note: string | null) => void }) {
  const [value, setValue] = useState(note ?? "");
  const [saved, setSaved] = useState(note ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const result = await apiFetch<{ note: string | null }>("/api/v1/day-notes", { method: "POST", body: { localDate, note: value } });
      setValue(result.note ?? "");
      setSaved(result.note ?? "");
      setMessage(result.note ? "Notiz gespeichert." : "Notiz gelöscht.");
      onSaved(result.note);
    } catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={(event) => void save(event)} className="text-sm">
      <label htmlFor={"note-" + localDate} className="font-semibold">Notiz zum Tag</label>
      <div className="mt-1 flex gap-2">
        <input id={"note-" + localDate} list="day-note-ideas" autoComplete="off" maxLength={200} placeholder="z. B. Homeoffice" value={value} onChange={(event) => { setValue(event.target.value); setMessage(""); }} className="min-w-0 flex-1 rounded-xl border border-[var(--line)] px-3 py-2" />
        <datalist id="day-note-ideas">{["Homeoffice", "Büro", "Dienstreise", "Fortbildung", "Kundentermin"].map((idea) => <option key={idea} value={idea} />)}</datalist>
        <button disabled={busy || value.trim() === saved} className="rounded-xl border border-[var(--line)] px-4 py-2 font-semibold disabled:opacity-50">Speichern</button>
      </div>
      <p role="status" className="mt-1 text-xs text-[var(--muted)]">{message || "Steht auch im PDF und in der CSV-Datei."}</p>
    </form>
  );
}
