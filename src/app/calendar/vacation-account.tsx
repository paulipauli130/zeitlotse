import { useCallback, useEffect, useState } from "react";
import type { Run } from "@/app/settings/types";
import { editLink, Field, Hint, primaryButton, secondaryButton, Section } from "@/app/settings/ui";
import { useAccount } from "@/components/account";
import { errorText } from "@/lib/api-client";
import { formatDays } from "@/lib/format";
import type { VacationAccount as Account } from "@/server/vacation";
import type { CalendarData } from "./types";

/** Whole or half days, also negative; null when unreadable. */
function parseDays(text: string): number | null {
  const days = /^[-−]?\d{1,3}([.,][05])?$/.test(text.trim()) ? Number(text.trim().replace("−", "-").replace(",", ".")) : NaN;
  return Math.abs(days) <= 366 ? days : null;
}

/** Give it the year as key. The entitlement is counted again whenever the calendar has changed. */
export function VacationAccount({ year, data, busy, run }: { year: string; data: CalendarData; busy: boolean; run: Run }) {
  const { api, employer, managedBy } = useAccount();
  const [account, setAccount] = useState<Account | null>();
  const [error, setError] = useState("");
  const [form, setForm] = useState<{ days: string; carried: string } | null>(null);
  const load = useCallback(() => api<{ account: Account | null }>("/api/v1/vacation?year=" + year).then((result) => { setAccount(result.account); setError(""); }, (reason: unknown) => setError(errorText(reason))), [api, year]);
  useEffect(() => { void load(); }, [load, data]);

  const days = form && parseDays(form.days);
  const carried = form && (form.carried.trim() ? parseDays(form.carried) : null);
  const valid = days !== null && days >= 0 && (!form?.carried.trim() || carried !== null);
  const save = () => run(async () => {
    await api("/api/v1/vacation", { method: "POST", body: { year: Number(year), days, carriedDays: carried } });
    setForm(null);
    await load();
    return "Urlaubsanspruch für " + year + " gespeichert.";
  });

  return (
    <Section title={(employer ? "Urlaub " : "Dein Urlaub ") + year} id="vacation">
      {error ? <Hint>{error}</Hint> : account === undefined ? <Hint>Wird geladen …</Hint> : account ? <>
        <p className="mt-3 text-3xl font-bold tabular-nums">{formatDays(account.remaining)} <span className="text-sm font-medium text-[var(--muted)]">{account.remaining === 1 ? "Tag" : "Tage"} übrig</span></p>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {([["Anspruch", account.days], ["Übertrag", account.carried], ["Genommen", account.taken], ["Geplant", account.planned]] as const).map(([name, value]) => <div key={name}><dt className="text-[var(--muted)]">{name}</dt><dd className="font-semibold tabular-nums">{formatDays(value)}</dd></div>)}
        </dl>
      </> : <Hint>{managedBy ? "Dein Arbeitgeber hat noch keinen Urlaubsanspruch eingetragen." : "Trage ein, wie viele Urlaubstage " + (employer ? "die Person" : "du") + " im Jahr " + (employer ? "hat" : "hast") + ". Dann steht hier, wie viele noch übrig sind."}</Hint>}
      {!managedBy && !form && !error && account !== undefined && <button type="button" onClick={() => setForm({ days: account ? formatDays(account.days) : "", carried: account && !account.automatic ? formatDays(account.carried) : "" })} className={"mt-4 text-sm " + (account ? editLink : secondaryButton)}>{account ? "Anspruch ändern" : "Urlaubsanspruch eintragen"}</button>}
      {form && (
        <form className="mt-4" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={"Urlaubstage " + year} required inputMode="decimal" placeholder="z. B. 30" value={form.days} onChange={(event) => setForm({ ...form, days: event.target.value })} />
            <Field label="Übertrag aus dem Vorjahr (optional)" placeholder={account?.automatic ? "automatisch: " + formatDays(account.carried) : "automatisch"} value={form.carried} onChange={(event) => setForm({ ...form, carried: event.target.value })} />
          </div>
          <p className="mt-2 text-xs text-[var(--muted)]">Der Anspruch gilt auch für die folgenden Jahre, bis du ihn änderst. Ohne eigene Angabe wird der Rest des Vorjahrs übernommen, sofern dort ein Anspruch eingetragen ist. Ob und wann Resturlaub verfällt, prüft Zeitlotse nicht: Trage dann den verbliebenen Übertrag selbst ein.</p>
          <div className="mt-3 flex gap-2"><button disabled={busy || !valid} className={primaryButton}>Speichern</button><button type="button" onClick={() => setForm(null)} className={secondaryButton}>Abbrechen</button></div>
        </form>
      )}
    </Section>
  );
}
