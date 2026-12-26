import { useCallback, useEffect, useState } from "react";
import { addDays } from "@/domain/time/calendar";
import { useAccount } from "@/components/account";
import { errorText } from "@/lib/api-client";
import { formatCalendarDate, todayIn } from "@/lib/format";

export const inputClass = "mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2";
export const primaryButton = "rounded-xl bg-[var(--action)] px-4 py-3 font-semibold text-white disabled:opacity-50";
export const secondaryButton = "rounded-xl border border-[var(--line)] px-4 py-3 font-semibold disabled:opacity-50";
export const editLink = "text-[var(--brand)] underline";
export const deleteLink = "text-red-700 underline disabled:opacity-50";
export const listClass = "mt-3 divide-y divide-[var(--line)] text-sm";
export const rowClass = "flex flex-wrap items-center justify-between gap-2 py-2";

export const weekdays = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

export function Section({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

export const Hint = ({ children }: { children: React.ReactNode }) => <p className="mt-1 text-sm text-[var(--muted)]">{children}</p>;

export function Field({ label, ...input }: { label: string } & React.ComponentPropsWithRef<"input">) {
  return <label className="text-sm">{label}<input {...input} className={inputClass} /></label>;
}

export function Select({ label, options, ...select }: { label: string; options: Array<readonly [string | number, string]> } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <label className="text-sm">{label}<select {...select} className={inputClass}>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>;
}

/** Extra functions that most people rarely need stay collapsed. */
export function Disclosure({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
      <summary className="cursor-pointer font-bold">{title}</summary>
      {children}
    </details>
  );
}

export const reopenedText = (dates: string[]) => dates.length
  ? " Wieder geöffnet und erneut abzuschließen: " + dates.map(formatCalendarDate).join(", ") + "."
  : "";

/** Loads a list and shows a failed request instead of passing an error body on as a list. Without a path it stays empty. */
export function useList<T>(path: string | null) {
  const { api } = useAccount();
  const [items, setItems] = useState<T[]>([]);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!path) return;
    try { setItems(await api<T[]>(path)); setError(""); }
    catch (reason) { setError(errorText(reason)); }
  }, [api, path]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  return { items, load, error: error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p> };
}

/** Date range for long lists. An empty or reversed range falls back to the last valid one. */
export function useDateRange(timezone: string, before: number, after: number) {
  const [range, setRange] = useState(() => { const today = todayIn(timezone); return { from: addDays(today, -before), to: addDays(today, after) }; });
  const [applied, setApplied] = useState(range);
  const change = (next: typeof range) => {
    setRange(next);
    if (next.from && next.to && next.from <= next.to) setApplied(next);
  };
  return {
    query: "?from=" + applied.from + "&to=" + applied.to,
    inputs: (
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Anzeigen von" type="date" value={range.from} onChange={(event) => change({ ...range, from: event.target.value })} />
        <Field label="Anzeigen bis" type="date" value={range.to} onChange={(event) => change({ ...range, to: event.target.value })} />
      </div>
    ),
  };
}
