"use client";

import { useEffect } from "react";
import Link from "next/link";
import { recordClientDiagnostic } from "@/lib/diagnostics";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    recordClientDiagnostic({
      type: "runtime_error",
      message: error.message || "Fehler beim Rendern einer Seite",
      path: window.location.pathname,
      errorName: error.name || "ApplicationError",
      stack: error.stack,
    });
  }, [error]);

  return (
    <main className="zeit-app flex min-h-screen items-center justify-center px-5 py-12">
      <section className="w-full max-w-lg rounded-2xl border border-[var(--line)] bg-white p-7 shadow-sm">
        <p className="text-xs font-bold tracking-widest text-rose-600">ZEITLOTSE · FEHLER</p>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">Diese Seite konnte nicht geladen werden.</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">Der Fehler wurde lokal für deinen Diagnosebericht erfasst. Deine Zeitbuchungen werden durch diesen Bericht nicht verändert.</p>
        {error.digest && <p className="mt-3 text-xs text-slate-400">Fehlerkennung: {error.digest}</p>}
        <div className="mt-6 flex flex-wrap gap-3">
          <button onClick={() => reset()} className="rounded-lg bg-[var(--action)] px-4 py-2.5 text-sm font-semibold text-white">Erneut versuchen</button>
          <Link href="/diagnostics" className="rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-slate-700">Fehlerbericht erstellen</Link>
        </div>
      </section>
    </main>
  );
}
