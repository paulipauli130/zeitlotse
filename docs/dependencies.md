# Abhängigkeiten und Systemvoraussetzungen

Diese Datei beschreibt die direkten Software-Abhängigkeiten von Zeitlotse sowie die zusätzlich benötigte Laufzeit- und Betriebsumgebung. Grundlage sind `package.json`, `package-lock.json`, die Imports im Quellcode, Docker-Konfiguration und CI-Workflow.

## 1. Laufzeit-Abhängigkeiten (npm `dependencies`)

Diese Pakete werden für den Betrieb der Anwendung benötigt.

| Paket | Zweck in Zeitlotse |
|---|---|
| `next` | Next.js-Anwendungsserver, App Router, API-Routen und Produktions-Build. |
| `react`, `react-dom` | React-Komponenten und clientseitige Oberflächen. |
| `better-auth` | Authentifizierung, Sitzungen, E-Mail-Verifizierung, Passwort-Reset und Zwei-Faktor-Funktionen. |
| `@better-auth/passkey` | Passkey-/WebAuthn-Integration als Better-Auth-Plugin. |
| `@node-rs/argon2` | Argon2id-Passwort-Hashing und Passwortprüfung. |
| `drizzle-orm` | TypeScript-ORM und typisierte Datenbankzugriffe auf PostgreSQL. |
| `postgres` | postgres.js-Treiber für Drizzle sowie den versionierten SQL-Migrationsrunner. |
| `pg` | node-postgres-Pool für Better Auth und zusätzliche Authentifizierungs-/Kontodatenbankabfragen. |
| `nodemailer` | Versand von Verifizierungs-, Passwort-Reset- und E-Mail-OTP-Nachrichten über SMTP. |
| `qrcode` | Erzeugung von QR-Codes für die Einrichtung eines TOTP-Authenticators. |
| `zod` | Serverseitige Validierung von API-Eingaben und Datenstrukturen. |

### Warum zwei PostgreSQL-Treiber?

Die beiden Treiber sind derzeit bewusst parallel vorhanden und erfüllen unterschiedliche Aufgaben:

- `postgres` (postgres.js) wird von Drizzle und `scripts/migrate.mjs` verwendet.
- `pg` (node-postgres) stellt den Connection-Pool bereit, den Better Auth verwendet; darüber laufen auch explizite Authentifizierungs- und Kontenabfragen.

Eine Zusammenführung wäre eine Architekturänderung und sollte erst nach Prüfung der Better-Auth-Adapter-Kompatibilität und vollständigen Integrationstests erfolgen.

## 2. Entwicklungs- und Test-Abhängigkeiten (npm `devDependencies`)

Diese Pakete sind für Entwicklung, Typprüfung, Linting, Tests oder CSS-Build erforderlich. Sie gehören nicht zum eigenständigen fachlichen Laufzeitumfang.

| Paket | Zweck |
|---|---|
| `typescript` | TypeScript-Compiler und statische Typprüfung. |
| `@types/node` | TypeScript-Typdefinitionen für Node.js-APIs. |
| `@types/react`, `@types/react-dom` | TypeScript-Typdefinitionen für React und React DOM. |
| `@types/pg` | TypeScript-Typdefinitionen für den `pg`-Treiber. |
| `@types/qrcode` | TypeScript-Typdefinitionen für `qrcode`. |
| `@types/nodemailer` | TypeScript-Typdefinitionen für Nodemailer. |
| `eslint` | Statische Codeanalyse und Linting. |
| `eslint-config-next` | Next.js-spezifische ESLint-Regeln (Core Web Vitals und TypeScript). |
| `tailwindcss` | Utility-CSS-Framework; die Styles werden über `@import "tailwindcss"` eingebunden. |
| `@tailwindcss/postcss` | Tailwind-CSS-Verarbeitung im PostCSS-Build. |
| `vitest` | Unit- und ausgewählte Integrationstests. |
| `@playwright/test` | Browserbasierte Ende-zu-Ende-Tests. |

## 3. Externe System- und Laufzeitabhängigkeiten

Diese Komponenten werden nicht über npm installiert, sind aber für Installation, Betrieb oder bestimmte Funktionen erforderlich.

| Komponente | Erforderlichkeit | Verwendung |
|---|---|---|
| Node.js 22 | Build und lokale Entwicklung; im Dockerfile als Basisimage | Next.js, TypeScript-Build, Migrationen und npm-Skripte. |
| npm | Build und Entwicklung | Installation anhand des Lockfiles, Skripte und Dependency-Audit. |
| Git | Installation und Updates | Klonen des privaten Repositories und Fast-Forward-Updates. |
| Docker Engine | Serverbetrieb | Ausführung der App- und Datenbankcontainer. |
| Docker Compose v2 | Serverbetrieb | Orchestrierung der Container und Volumes. |
| PostgreSQL 17 (Docker-Image `postgres:17-alpine`) | Serverbetrieb | Persistente Speicherung; das Datenbank-Image wird separat von Docker bezogen. |
| GnuPG (`gpg`) | Für verschlüsselte Backups/Wiederherstellungen | OpenPGP-/AES-256-Verschlüsselung und Entschlüsselung der Datenbank-Backups. |
| SMTP-Server und Zugangsdaten | Für Registrierung und E-Mail-Funktionen erforderlich | E-Mail-Verifizierung, Passwort-Reset und E-Mail-OTP. Ohne SMTP-Konfiguration wird die Registrierung bewusst abgewiesen. |
| Browser mit WebAuthn-Unterstützung | Für Passkeys | Passkey-Registrierung und -Anmeldung; im Produktivbetrieb ist HTTPS erforderlich. |

**Server-Grundlage:** Die Installationsanleitung sieht Debian 12 oder neuer (amd64/arm64), SSH- und sudo-/Root-Zugriff, Internetzugang, Git sowie mindestens 2 GB freien Arbeitsspeicher als Empfehlung vor. Der Host-Port ist standardmäßig TCP 3180 und wird ausschließlich an `127.0.0.1` gebunden. PostgreSQL veröffentlicht keinen Host-Port.

**Nicht Bestandteil der Anwendung:** Domain, DNS, TLS-Zertifikate und Reverse Proxy (beispielsweise Caddy) werden separat bereitgestellt und konfiguriert. Cloudflare ist keine zwingende Anwendungsabhängigkeit.

## 4. Umgebungsvariablen und Konfiguration

Die vollständige Vorlage liegt in [`.env.example`](../.env.example). Die tatsächliche `.env`-Datei enthält Geheimnisse und darf weder committet noch öffentlich geteilt werden.

| Variable | Zweck | Hinweis |
|---|---|---|
| `DATABASE_URL` | PostgreSQL-Verbindung | Wird im Compose-Betrieb aus den PostgreSQL-Variablen zusammengesetzt; für lokale Entwicklung separat setzen. |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Datenbankinitialisierung | Passwort muss zum bestehenden PostgreSQL-Volume passen. |
| `AUTH_SECRET` | Signierung/Verschlüsselung der Authentifizierung | Mindestens 32 Zeichen; als starkes Secret generieren. |
| `BOOTSTRAP_TOKEN` | Schutz der allerersten Registrierung | Nur für die Ersteinrichtung; nicht öffentlich weitergeben. |
| `BETTER_AUTH_URL` | Öffentliche Origin der Authentifizierung | Muss exakt zur Browser-Origin passen. |
| `WEBAUTHN_RP_ID` | WebAuthn-Relying-Party-ID | Im Produktivbetrieb Domainname ohne Schema oder Port. |
| `TRUSTED_ORIGINS` | Zusätzliche vertrauenswürdige Origins | Kommagetrennte Liste; nur tatsächlich benötigte Origins eintragen. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | SMTP-Versand | SMTP_HOST, SMTP_USER und SMTP_PASSWORD sind für Registrierung und Mailversand nötig. |
| `APP_PORT` | Host-Port der Web-App | Standard: 3180; Bindung bleibt auf localhost. |
| `APP_TIMEZONE` | Standard-Zeitzone des Betriebs | Standard: `Europe/Berlin`. |

Zusätzliche Backup-Konfiguration wie `BACKUP_ENCRYPTION_PASSPHRASE` wird vom Installations-/Backup-Skript verwaltet und muss getrennt vom verschlüsselten Backup sicher verwahrt werden.

## 5. Installations- und Prüfkommandos

Im Repository-Verzeichnis:

```bash
# Exakt die im package-lock.json fixierte Abhängigkeitsstruktur installieren
npm ci

# Sicherheitsprüfung der npm-Abhängigkeiten
npm audit --audit-level=moderate

# Statische Prüfungen und Tests
npm run lint
npm run typecheck
npm test
npm run test:e2e

# Produktions-Build
npm run build
```

Die CI führt diese Prüfungen ebenfalls aus. Playwright benötigt zusätzlich einen installierten Browser; in CI wird Chromium über `npx playwright install --with-deps chromium` eingerichtet.

Für den Serverbetrieb werden die Abhängigkeiten im mehrstufigen Docker-Build installiert. Der finale Container enthält das Next.js-Standalone-Artefakt, statische Assets, Migrationen und den Migrationsrunner; Entwicklungswerkzeuge und Testabhängigkeiten werden nicht als eigenständige Produktionsdienste gestartet.

## 6. Lockfile und Versionspflege

- `package.json` definiert die direkten Abhängigkeiten und zulässigen Versionsbereiche.
- `package-lock.json` fixiert den konkreten aufgelösten Abhängigkeitsbaum einschließlich transitiver Pakete und Integritätsinformationen.
- `npm ci` installiert reproduzierbar anhand des Lockfiles und schlägt fehl, wenn Manifest und Lockfile nicht zusammenpassen.
- Änderungen an direkten Abhängigkeiten müssen gemeinsam mit dem aktualisierten `package-lock.json` committet werden.
- Nach Updates sind `npm audit`, Linting, Typprüfung, Unit-Tests, E2E-Tests und Produktions-Build auszuführen.

Die Tabellen oben dokumentieren die direkten Projekt-Abhängigkeiten. Transitive npm-Pakete werden nicht einzeln aufgelistet, da sie aus den Abhängigkeiten der direkten Pakete entstehen und im Lockfile vollständig festgehalten sind.

## 7. Nicht als npm-Abhängigkeit benötigte Funktionen

Die fachliche Zeitberechnung, Offline-Warteschlange, Service Worker und PWA-Grundfunktionen liegen im Projektcode bzw. in nativen Browser-APIs. Dafür ist aktuell kein zusätzliches npm-Paket wie ein separates Datums-, Offline- oder Service-Worker-Framework erforderlich.
