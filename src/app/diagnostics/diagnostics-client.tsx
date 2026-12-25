"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { readClientDiagnostics, type ClientDiagnosticEvent } from "@/lib/diagnostics";
import { useOnline } from "@/lib/use-online";

type ServerEvent = {
  timestamp: string;
  requestId: string;
  method: string;
  path: string;
  status: number;
  errorName: string;
  errorCode: string | null;
  message: string;
  stack: string | null;
};

type ServerInfo = {
  app?: { name: string; version: string };
  server?: { runtime: string; nodeVersion?: string };
  database?: { status: string; versionMajor: number | null };
  recentErrors?: ServerEvent[];
  generatedAt?: string;
};

type HealthInfo = { status?: string; service?: string; database?: string; timestamp?: string };

export function DiagnosticsClient() {
  const online = useOnline();
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [clientEvents, setClientEvents] = useState<ClientDiagnosticEvent[]>([]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setServerError("");
    let nextServerInfo: ServerInfo | null = null;
    let nextHealth: HealthInfo | null = null;
    let nextServerError = "";
    const [diagnosticsResult, healthResult] = await Promise.allSettled([
      fetch("/api/v1/diagnostics", { cache: "no-store" }),
      fetch("/api/health", { cache: "no-store" }),
    ]);

    if (diagnosticsResult.status === "fulfilled") {
      try {
        const body = await diagnosticsResult.value.json() as ServerInfo & { error?: string; requestId?: string };
        if (!diagnosticsResult.value.ok) throw new Error(body.error || "Serverdiagnose nicht verfügbar.");
        nextServerInfo = body;
        setServerInfo(body);
      } catch (error) {
        nextServerError = error instanceof Error ? error.message : "Serverdiagnose nicht verfügbar.";
        setServerInfo(null);
        setServerError(nextServerError);
      }
    } else {
      nextServerError = diagnosticsResult.reason instanceof Error ? diagnosticsResult.reason.message : "Serverdiagnose nicht erreichbar.";
      setServerInfo(null);
      setServerError(nextServerError);
    }

    if (healthResult.status === "fulfilled") {
      try {
        nextHealth = await healthResult.value.json() as HealthInfo;
        setHealth(nextHealth);
      } catch {
        nextHealth = { status: "unbekannt" };
        setHealth(nextHealth);
      }
    } else {
      nextHealth = { status: "nicht erreichbar" };
      setHealth(nextHealth);
    }

    setClientEvents(readClientDiagnostics());
    setLoading(false);
    return { serverInfo: nextServerInfo, health: nextHealth, serverError: nextServerError };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  async function exportReport() {
    setExporting(true);
    const refreshed = await refresh();
    const report = {
      format: "zeitlotse-diagnostic-report",
      formatVersion: 1,
      generatedAt: new Date().toISOString(),
      privacy: {
        note: "Dieser Bericht enthält technische Diagnosedaten und bereinigte Fehlermeldungen. Er enthält absichtlich keine Arbeitszeitbuchungen, Namen, E-Mail-Adressen, Passwörter, Tokens, Cookies, Request-Bodies oder Datenbankinhalte.",
        reviewBeforeSharing: "Prüfe die Datei vor dem Teilen trotzdem auf vertrauliche Informationen.",
      },
      client: {
        currentPath: window.location.pathname,
        userAgent: navigator.userAgent,
        language: navigator.language,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        online: navigator.onLine,
        serviceWorkerControlled: Boolean(navigator.serviceWorker?.controller),
        viewport: { width: window.innerWidth, height: window.innerHeight, devicePixelRatio: window.devicePixelRatio },
        screen: { width: window.screen.width, height: window.screen.height },
      },
      app: refreshed.serverInfo?.app ?? { name: "Zeitlotse", version: "unbekannt" },
      server: refreshed.serverInfo?.server ?? null,
      database: refreshed.serverInfo?.database ?? { status: "Diagnose nicht verfügbar" },
      health: refreshed.health,
      serverDiagnosticEvents: refreshed.serverInfo?.recentErrors ?? [],
      clientDiagnosticEvents: readClientDiagnostics(),
      serverDiagnosticError: refreshed.serverError || null,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = "zeitlotse-fehlerbericht-" + new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-") + ".json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(objectUrl);
    setExporting(false);
    setClientEvents(readClientDiagnostics());
  }

  return (
    <main className="zeit-app min-h-screen px-4 py-7 sm:px-8">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="text-xs font-semibold text-[var(--brand-dark)] hover:underline">← Zur Übersicht</Link>
        <p className="mt-6 text-[10px] font-extrabold tracking-[.18em] text-slate-400">ZEITLOTSE / SUPPORT</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[var(--foreground)]">Diagnose & Fehlerbericht</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">Erstelle eine technische Datei, mit der Fehler in Zeitlotse systematisch analysiert werden können.</p>

        <section className="mt-6 rounded-xl border border-[var(--line)] bg-white p-5 shadow-sm">
          <h2 className="font-bold text-slate-800">Erfasste Diagnosedaten</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Browserereignisse</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-800">{clientEvents.length}</p>
              <p className="mt-1 text-xs text-slate-500">Fehler und fehlgeschlagene API-Aufrufe</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Serverfehler</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-800">{serverInfo?.recentErrors?.length ?? "–"}</p>
              <p className="mt-1 text-xs text-slate-500">Fehler dieses Benutzerkontos im aktuellen Serverprozess</p>
            </div>
          </div>

          <div className="mt-4 space-y-2 text-sm">
            <p className="flex items-center justify-between gap-4"><span className="text-slate-500">App-Verbindung</span><strong className="text-slate-800">{health?.status ?? (loading ? "Wird geprüft …" : "Unbekannt")}</strong></p>
            <p className="flex items-center justify-between gap-4"><span className="text-slate-500">Datenbank</span><strong className="text-slate-800">{health?.database ?? serverInfo?.database?.status ?? "Unbekannt"}</strong></p>
            <p className="flex items-center justify-between gap-4"><span className="text-slate-500">Netzwerk im Browser</span><strong className="text-slate-800">{online ? "Online" : "Offline"}</strong></p>
            {serverInfo?.app && <p className="flex items-center justify-between gap-4"><span className="text-slate-500">App-Version</span><strong className="text-slate-800">{serverInfo.app.version}</strong></p>}
          </div>
          {serverError && <p role="status" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{serverError} Der Bericht enthält trotzdem alle lokal verfügbaren Browserdaten.</p>}

          <div className="mt-6 flex flex-wrap gap-3">
            <button onClick={() => void exportReport()} disabled={exporting || loading} className="rounded-lg bg-[#102b4b] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#17436f] disabled:opacity-50">{exporting ? "Bericht wird erstellt …" : "Fehlerbericht herunterladen ↓"}</button>
            <button onClick={() => void refresh()} disabled={loading} className="rounded-lg border border-[var(--line)] px-4 py-3 text-sm font-semibold text-slate-700 disabled:opacity-50">{loading ? "Prüfe …" : "Diagnose aktualisieren"}</button>
          </div>
        </section>

        <section className="mt-5 rounded-xl border border-[var(--line)] bg-white p-5">
          <h2 className="font-bold text-slate-800">Datenschutz und Inhalt</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-xs leading-5 text-slate-600">
            <li>Es werden keine Arbeitszeitbuchungen, Pausen, Salden oder Notizen exportiert.</li>
            <li>Es werden keine Passwörter, Tokens, Cookies, Request-Bodies oder Datenbankinhalte erfasst.</li>
            <li>Fehlertexte werden vor dem Speichern um typische E-Mail- und Zugangsdaten bereinigt.</li>
            <li>Browserereignisse bleiben lokal in diesem Browser gespeichert; Serverfehler werden nur im Arbeitsspeicher des laufenden App-Prozesses gehalten.</li>
            <li>Prüfe den fertigen Bericht vor dem Hochladen oder Teilen trotzdem kurz selbst.</li>
          </ul>
        </section>

        <p className="mt-5 text-xs leading-5 text-slate-400">Hinweis: Serverdiagnosen im Arbeitsspeicher gehen bei einem Neustart des App-Containers verloren. Für ältere Fehler sind dann die Docker-Containerlogs zusätzlich erforderlich.</p>
      </div>
    </main>
  );
}
