import { useCallback, useEffect, useState } from "react";
import { Field, primaryButton, secondaryButton, Section } from "@/app/settings/ui";
import { apiFetch, errorText } from "@/lib/api-client";
import type { BackupStatus, UpdateCheck, UpdateSource, UpdateState, UpdateStatus } from "@/server/updates";

type Version = { version: string; commit: string | null; check?: UpdateCheck; update: UpdateStatus; backup: BackupStatus };

const stateTexts: Record<UpdateState, string> = {
  idle: "",
  requested: "Update angefordert. Der Server beginnt gleich …",
  running: "Update läuft. Das dauert einige Minuten, Zeitlotse ist dabei kurz nicht erreichbar. Du kannst die Seite offen lassen.",
  success: "Das letzte Update war erfolgreich.",
  current: "Beim letzten Update war Zeitlotse bereits aktuell.",
  failed: "Das letzte Update ist fehlgeschlagen. Den Grund findest du unten im Protokoll. Vor jeder Installation wird ein Backup angelegt; ist das Update schon vorher abgebrochen, wurde nichts verändert.",
  unresponsive: "Der Update-Dienst auf dem Server reagiert nicht. Prüfe ihn mit: systemctl status zeitlotse-update.path",
};
const active = (state?: UpdateState) => state === "requested" || state === "running";

export function UpdateSection() {
  const [data, setData] = useState<Version | null>(null);
  const [check, setCheck] = useState<UpdateCheck | null>(null);
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const state = data?.update.state;

  const backup = data?.backup;
  const lastBackup = backup?.lastAt ? "Letztes Backup: " + new Date(backup.lastAt).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" }) + " Uhr." : "";

  const load = useCallback(() => apiFetch<Version>("/api/v1/admin/update").then(setData), []);
  useEffect(() => { load().catch((error: unknown) => setMessage(errorText(error))); }, [load]);
  useEffect(() => {
    if (!active(state)) return;
    // While the containers restart the server does not answer; the next attempt gets the result.
    const timer = window.setInterval(() => { load().catch(() => undefined); }, 4000);
    return () => window.clearInterval(timer);
  }, [state, load]);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try { await task(); } catch (error) { setMessage(errorText(error)); } finally { setBusy(false); }
  }
  const search = (source: UpdateSource) => run(async () => {
    setCheck(null);
    setConfirmed(false);
    const result = await apiFetch<Version>("/api/v1/admin/update?check=" + source);
    setData(result);
    setCheck(result.check ?? null);
  });
  const start = () => run(async () => {
    const result = await apiFetch<{ update: UpdateStatus }>("/api/v1/admin/update", { method: "POST", body: { currentPassword: password, source: check?.source ?? "main", confirmDevelopment: confirmed } });
    setData((current) => current && { ...current, update: result.update });
    setPassword("");
    setCheck(null);
    setConfirmed(false);
  });
  const development = check?.source === "dev";

  return (
    <Section title="Version und Updates" id="updates">
      <p className="mt-2 text-sm">Installiert: <strong>{data ? data.version : "…"}</strong>{data?.commit && <span className="text-[var(--muted)]"> · Stand {data.commit.slice(0, 7)}</span>}</p>
      {data && state && stateTexts[state] && (
        <div role="status" className="mt-4 rounded-xl border border-[var(--line)] p-4 text-sm">
          <p className="font-semibold">{stateTexts[state]}</p>
          {data.update.changedAt && <p className="mt-1 text-xs text-[var(--muted)]">{new Date(data.update.changedAt).toLocaleString("de-DE")}</p>}
          {(active(state) || state === "failed") && data.update.log.length > 0 && <ul className="mt-2 space-y-1 text-xs text-[var(--muted)]">{data.update.log.map((line, index) => <li key={index}>{line}</li>)}</ul>}
          {state === "success" && <button onClick={() => window.location.reload()} className={"mt-3 text-sm " + secondaryButton}>Seite neu laden</button>}
        </div>
      )}
      {!active(state) && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button disabled={busy} onClick={() => void search("main")} className={"text-sm " + secondaryButton}>Auf Update prüfen</button>
          <button disabled={busy} onClick={() => void search("dev")} className={"text-sm " + secondaryButton}>Entwicklungsversion prüfen</button>
        </div>
      )}
      {message && <p role="status" className="mt-4 rounded-xl border border-[var(--line)] p-3 text-sm">{message}</p>}

      {check?.state === "current" && <p role="status" className="mt-4 text-sm font-semibold">{development ? "Du hast bereits die neueste Entwicklungsversion." : "Zeitlotse ist aktuell."}</p>}
      {check?.state === "development" && <p role="status" className="mt-4 rounded-xl border border-[var(--line)] p-4 text-sm">Installiert ist eine Entwicklungsversion, die neuer ist als die normale Version. Normale Updates gibt es wieder, sobald dieser Stand darin enthalten ist. Bis dahin bekommst du Neuerungen über <strong>Entwicklungsversion prüfen</strong>.</p>}
      {check && check.state !== "current" && check.state !== "development" && (
        <div className="mt-4 rounded-xl border border-[var(--line)] p-4 text-sm">
          <p className="font-semibold">{check.state === "available" ? development ? "Eine neuere Entwicklungsversion ist verfügbar." : "Ein Update ist verfügbar." : "Der installierte Stand wurde unter den letzten 100 Änderungen nicht gefunden. Er ist vermutlich älter oder selbst angepasst."}</p>
          {check.changes.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--muted)]">{check.changes.slice(0, 15).map((change, index) => <li key={index}>{change.title}</li>)}</ul>}
          {data?.update.enabled ? (
            <form onSubmit={(event) => { event.preventDefault(); void start(); }} className="mt-4">
              {development && (
                <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
                  <p className="font-semibold">Das ist eine Entwicklungsversion</p>
                  <p className="mt-1">Sie enthält Neuerungen, die noch nicht fertig geprüft sind, und kann Fehler haben. Zurück auf die normale Version geht es erst, wenn diese den Stand enthält, oder mit dem Backup direkt auf dem Server.</p>
                  <label className="mt-3 flex items-start gap-2"><input type="checkbox" required checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1" /><span>Ich habe das verstanden und möchte die Entwicklungsversion installieren.</span></label>
                </div>
              )}
              <div className="grid sm:max-w-sm"><Field label="Dein aktuelles Passwort zur Bestätigung" type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></div>
              <button disabled={busy || !password || (development && !confirmed)} className={"mt-3 " + primaryButton}>{development ? "Entwicklungsversion installieren" : "Jetzt aktualisieren"}</button>
              <p className="mt-2 text-xs text-[var(--muted)]">Vorher wird ein verschlüsseltes Datenbank-Backup erstellt. Startet die neue Version nicht, stellt der Server die bisherige wieder her.</p>
            </form>
          ) : (
            <p className="mt-3">Auf dem Server im Zeitlotse-Verzeichnis: <code className="select-all">{development ? "bash scripts/update.sh --dev" : "bash scripts/update.sh"}</code></p>
          )}
        </div>
      )}
      {backup && (backup.overdue
        ? <p role="alert" className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Seit mehr als 36 Stunden gab es kein automatisches Backup. {lastBackup} Ursache auf dem Server ansehen: <code className="select-all">journalctl -u zeitlotse-backup</code></p>
        : backup.automatic ? <p className="mt-4 text-sm">Automatische Backups sind eingeschaltet. {lastBackup}</p>
        : <p className="mt-4 text-xs text-[var(--muted)]">Automatische Backups sind nicht eingerichtet. {lastBackup} Für ein tägliches Backup führe einmalig auf dem Server im Zeitlotse-Verzeichnis aus: <code className="select-all">sudo bash scripts/enable-auto-backup.sh</code></p>)}
      {data && !data.update.enabled && (
        <p className="mt-4 text-xs text-[var(--muted)]">Damit du Updates hier starten kannst, führe einmalig auf dem Server im Zeitlotse-Verzeichnis aus: <code className="select-all">sudo bash scripts/enable-web-update.sh</code>. Die Weboberfläche erhält dadurch keinen Zugriff auf Docker oder den Server, sie kann nur das Update anfordern.</p>
      )}
    </Section>
  );
}
