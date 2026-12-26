# Zeitlotse

Selbst gehostete Arbeitszeiterfassung: Next.js 16 (App Router), React 19, TypeScript, PostgreSQL 17, Better Auth, Tailwind 4, PWA. Oberfläche, Fehlermeldungen und Doku sind deutsch.

## Befehle

- `npm ci`, `npm run dev`
- `npm run lint`, `npm run typecheck`, `npm test` (schnell, ohne Datenbank; vor jedem Commit)
- Einzelner Test: `npx vitest run src/domain/time/zoned-date-time.test.ts`
- `npm run test:integration` (echte Route-Handler gegen PostgreSQL, braucht `TEST_DATABASE_URL`; legt eine eigene Wegwerf-Datenbank an)
- `npm run test:e2e` (Playwright, startet den Dev-Server auf Port 3100; Tests mit Anmeldung nur mit `TEST_DATABASE_URL`)
- `npm run build`; `npm run db:migrate` (braucht `DATABASE_URL`)

## Struktur

- `src/domain/`: reine Fachlogik ohne Framework- oder DB-Importe, Tests liegen daneben
- `src/app/api/v1/*/route.ts`: API, überwiegend mit direktem SQL über `pool` (`pg`)
- `src/app/<seite>/`: `page.tsx` plus zugehörige `*-client.tsx` oder `*-form.tsx`; Startseite ist `src/app/dashboard.tsx`
- `src/components/app-shell.tsx`: Navigation um jede Seite mit Anmeldung. Farben nur über die Variablen in `globals.css`, dort je Design einmal gepflegt; Hauptbuttons mit `--action`
- `src/server/`: serverseitige Helfer (Stempeln, Admin, Origin-Prüfung); `src/lib/`: Auth, DB-Pool, Offline-Queue, Validierung
- `src/server/notifications.ts`, `notification-worker.ts`: Benachrichtigungen per E-Mail und Push (`push.ts`) über Outbox, siehe `docs/notifications.md`. E-Mails nur mit `renderMail` aus `src/lib/mail-layout.ts` gestalten
- `public/sw.js`: Service Worker, gehört zu `src/lib/offline-queue.ts`
- `database/init/` und `database/migrations/`: Schema

## Regeln

- Schreibende API-Routen: zuerst `isTrustedRequestOrigin`, dann Session, dann Zod-Validierung, dann DB-Transaktion. Das übernimmt `writeRoute` aus `src/server/api.ts` (sperrt zuerst die Benutzerzeile). Muster: `src/app/api/v1/workdays/close/route.ts`. Admin-Routen nutzen `adminWriteRoute`/`adminReadRoute` und geben nie Namen, E-Mails oder Zeitdaten anderer Konten aus. Einzige Ausnahme für fremde Daten sind die Routen unter `/api/v1/employer/` über `employerReadRoute` und `employerWriteRoute`. Erwartete Fehler als `ApiError`, alles andere wird protokolliert und ergibt 500.
- Tagessummen nur über `calculateDays` in `src/server/workdays.ts` berechnen. `ledger_entries` nie ändern oder löschen, Tage über `reopenWorkdays` öffnen.
- `user_id` nur aus der Session ableiten. Jede fachliche Abfrage filtert danach, auch bei bekannter Datensatz-ID. Nur `employerReadRoute` und `employerWriteRoute` nehmen eine fremde Konto-ID an und geben sie erst nach bestandener Rechteprüfung weiter.
- Arbeitgebermodus: Mitarbeitende ändern nichts außer auf Routen, die ausdrücklich dafür freigegeben sind; neue Schreibrouten sind gesperrt. Administratoren lesen und ändern fremde Daten nur bei aktivem Modus, für zugeordnete Konten und ab dem Tag der Zuordnung. Jeder Zugriff und jede Änderung wird in derselben Transaktion in `audit_events` protokolliert, mit dem Administrator als `actor_user_id`. Ausgegeben werden nur Felder der Positivliste in `docs/employer-mode.md`, nie private Notizen. Die Rechteprüfung liegt in `src/domain/` und hat Tests.
- Dauern sind Integer-Minuten, Zeitpunkte UTC. Angezeigt werden Dauern mit `useHours` (Client) oder `formatHours`, nie direkt mit `formatMinutes`, damit die Stundenanzeige des Kontos gilt. Den lokalen Tag bestimmt die Zeitzone des Kontos, nicht Browser oder Server.
- Wiederholbare Schreiboperationen (Offline-Sync) bleiben über Idempotency Keys idempotent.
- Von Nutzern eingegebene Adressen nur über `src/server/public-fetch.ts` abrufen.
- Schemaänderung: neue nummerierte Datei in `database/migrations/`. Bestehende nie ändern, der Runner prüft Checksummen.
- Geänderte Laufzeit-Pakete: `node scripts/third-party-notices.mjs` ausführen.
- Bei geändertem Verhalten Tests, passende Doku und `llms.txt` mitziehen.
- Es gibt nur zwei Branches: `main` und `dev`. Immer auf `dev` entwickeln, keine weiteren Branches anlegen, auch nicht durch Dependabot-Versions-Updates. Nach `main` erst übernehmen, wenn alles geprüft ist und der Nutzer zustimmt. Danach sofort `dev` per `git merge --ff-only main` nachziehen und pushen, sonst scheitert `update.sh --dev` auf Servern mit dem Stand von `main`.

## Arbeitsweise

Bei Programmieraufgaben den Skill `ponytail` nutzen (`.claude/skills/`, Version 5.4.0 von github.com/DietrichGebert/ponytail, MIT). Die Regeln oben haben Vorrang. `ponytail-task-to-pr` fehlt absichtlich, weil er eigene Branches anlegt.

## Token sparen

- Nicht komplett lesen: `package-lock.json`, `LICENSE`, `THIRD_PARTY_NOTICES.md`. `llms.txt` und `docs/installation.md` nur bei Installationsthemen.
- In großen Dateien erst suchen, dann Ausschnitte lesen: `settings-client.tsx`, `dashboard.tsx`, `reports-client.tsx`, `globals.css`.
- Bei Bedarf nachschlagen: Berechnungsregeln in `docs/domain-model.md`, Architektur und Sicherheit in `docs/architecture.md`.
