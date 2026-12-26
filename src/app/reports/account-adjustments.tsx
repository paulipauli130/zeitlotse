"use client";

import { useCallback, useEffect, useState } from "react";
import { parseSignedHours } from "@/lib/format";
import { useHours } from "@/components/time-format";
import { useAccount } from "@/components/account";
import { errorText } from "@/lib/api-client";

type Adjustment = { id: string; amount_minutes: number; reason: string | null; created_at: string };

const inputClass = "mt-1.5 w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-sm";

export function AccountAdjustments({ timezone, onChanged, onMessage }: { timezone: string; onChanged: () => Promise<void>; onMessage: (text: string) => void }) {
  const { api, employer, managedBy } = useAccount();
  const hours = useHours();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [items, setItems] = useState<Adjustment[]>([]);
  const [busy, setBusy] = useState(false);
  // Kept until the server confirmed, so sending again after a lost answer books only once.
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const amountMinutes = parseSignedHours(amount, 599_999);
  const valid = Boolean(amountMinutes) && reason.trim().length >= 5;

  const load = useCallback(async () => setItems(await api<Adjustment[]>("/api/v1/balance-adjustments")), [api]);
  useEffect(() => { void Promise.resolve().then(load).catch((error: unknown) => onMessage(errorText(error))); }, [load, onMessage]);

  async function save() {
    const key = idempotencyKey ?? crypto.randomUUID();
    setIdempotencyKey(key);
    setBusy(true);
    onMessage("");
    try {
      await api("/api/v1/balance-adjustments", { method: "POST", body: { amountMinutes, reason: reason.trim(), idempotencyKey: key } });
      setAmount("");
      setReason("");
      setIdempotencyKey(null);
      onMessage("Gleitzeitkonto wurde geändert.");
      await Promise.all([load(), onChanged()]);
    } catch (error) {
      onMessage(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  if (managedBy && !items.length) return null;
  return (
    <section className="mt-5 rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm">
      <h2 className="font-bold text-slate-800">{managedBy ? "Anpassungen des Gleitzeitkontos" : "Gleitzeitkonto bearbeiten"}</h2>
      {!managedBy && <>
      <p className="mt-1 text-xs text-slate-500">Gib Stunden ein, zum Beispiel 2:30 oder 2,5. Mit einem Minus davor wird die Zeit abgezogen. Eine falsche Anpassung gleichst du mit einer Gegenbuchung aus.{employer && " Hier zählt nur, was seit der Zuordnung gebucht wurde. Ein früheres Guthaben trägst du mit Begründung als Übertrag ein."}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end">
        <label className="text-xs font-semibold text-slate-600">Stunden, z. B. -1:30
          <input value={amount} onChange={(event) => { setAmount(event.target.value); setIdempotencyKey(null); }} className={inputClass} />
        </label>
        <label className="text-xs font-semibold text-slate-600">Begründung
          <input value={reason} onChange={(event) => { setReason(event.target.value); setIdempotencyKey(null); }} minLength={5} maxLength={500} className={inputClass} />
        </label>
        <button onClick={() => void save()} disabled={busy || !valid} className="rounded-lg bg-[var(--action)] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">Saldo speichern</button>
      </div>
      </>}
      {items.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-slate-600">Bisherige Anpassungen ({items.length})</summary>
          <ul className="mt-2 divide-y divide-[var(--line)]">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{new Date(item.created_at).toLocaleDateString("de-DE", { timeZone: timezone })} · {item.reason || "Ohne Begründung"}</span>
                <strong className="tabular-nums">{hours(item.amount_minutes)} h</strong>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
