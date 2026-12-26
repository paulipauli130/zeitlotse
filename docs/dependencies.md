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
| `kysely` | Datenbankschicht von Better Auth, setzt auf dem `pg`-Pool auf. |
| `pg` | node-postgres für alle Abfragen der Anwendung und der Startskripte `scripts/migrate.mjs` und `scripts/start.mjs`. |
| `nodemailer` | Versand von Verifizierungs-, Passwort-Reset- und E-Mail-OTP-Nachrichten über SMTP. |
| `pdfmake` | Erzeugung des Arbeitszeitnachweises als PDF auf dem Server, mit den mitgelieferten Roboto-Schriften. |
| `ical.js` | Lesen von iCal-Kalendern einschließlich Serienterminen, nur im Browser. |
| `qrcode` | Erzeugung von QR-Codes für die Einrichtung eines TOTP-Authenticators. |
| `zod` | Serverseitige Validierung von API-Eingaben und Datenstrukturen. |

### Warum zwei PostgreSQL-Treiber?

Die Anwendung nutzt ausschließlich den `pg`-Pool aus `src/lib/db-pool.ts`. Die kurzlebigen Startskripte vor der Anwendung öffnen je eine eigene Verbindung mit demselben Paket; im Docker-Image liegt es im Standalone-Ausgabeordner von Next.js.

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
| `@types/pdfmake` | TypeScript-Typdefinitionen für `pdfmake`. |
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
| Git | Installation und Updates | Klonen des öffentlichen Repositories und Fast-Forward-Updates. |
| OpenSSL, curl | Installation und Updates | Erzeugen der Zufallswerte, Health-Check und Docker-Paketschlüssel. |
| Docker Engine | Serverbetrieb | Ausführung der App- und Datenbankcontainer. |
| Docker Compose v2 | Serverbetrieb | Orchestrierung der Container und Volumes. |
| PostgreSQL 17 (Docker-Image `postgres:17-alpine`) | Serverbetrieb | Persistente Speicherung; per Digest festgelegt, `scripts/update.sh` lädt es bei Änderungen neu. |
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
| `APP_DB_PASSWORD` | Passwort der eingeschränkten Datenbankrolle `zeitlotse_app` | Wird von `install.sh`/`update.sh` erzeugt. Fehlt es, gilt übergangsweise `POSTGRES_PASSWORD`. |
| `AUTH_SECRET` | Signierung/Verschlüsselung der Authentifizierung | Mindestens 32 Zeichen; als starkes Secret generieren. |
| `BOOTSTRAP_TOKEN` | Schutz der allerersten Registrierung | Nur für die Ersteinrichtung; nicht öffentlich weitergeben. |
| `BETTER_AUTH_URL` | Öffentliche Origin der Authentifizierung | Muss exakt zur Browser-Origin passen. |
| `WEBAUTHN_RP_ID` | WebAuthn-Relying-Party-ID | Im Produktivbetrieb Domainname ohne Schema oder Port. |
| `TRUSTED_ORIGINS` | Zusätzliche vertrauenswürdige Origins | Kommagetrennte Liste exakter Origins; Platzhalter werden ignoriert. |
| `CLIENT_IP_HEADER`, `TRUSTED_PROXIES` | Client-IP hinter einem Reverse Proxy | Siehe [Installationsanleitung](installation.md#client-ip-hinter-dem-reverse-proxy). |
| `SMTP_ALLOW_PLAINTEXT` | SMTP ohne TLS erlauben | Standard `false`; nur für ein Relay auf demselben Host. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | SMTP-Versand | SMTP_HOST, SMTP_USER und SMTP_PASSWORD sind für Registrierung und Mailversand nötig. |
| `APP_PORT` | Host-Port der Web-App | Standard: 3180; Bindung bleibt auf localhost. |
| `APP_TIMEZONE` | Zeitzone neuer Konten | Vorgabe bis zur Änderung unter `/admin`; Standard `Europe/Berlin`. |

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

# Integrationstests; legen auf dem angegebenen Server eine eigene Wegwerf-Datenbank an
TEST_DATABASE_URL=postgresql://postgres:PASSWORT@127.0.0.1:5432/postgres npm run test:integration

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

- Updates werden regelmäßig von Hand auf `dev` eingespielt (`npm outdated`, `npm audit`). Automatische Versions-Updates durch Dependabot sind bewusst nicht eingerichtet, weil sie für jedes Update einen eigenen Branch anlegen. Images sind per Digest und Actions per Commit-SHA festgelegt.
- Pakete für die Anmeldung (`better-auth`, `@better-auth/passkey`, `kysely`) sind exakt festgelegt und werden bewusst aktualisiert.
- ESLint bleibt auf Version 9, bis die von `eslint-config-next` eingebundenen Plugins Version 10 unterstützen.
- `better-call` ist zweimal installiert, weil `better-auth` und `@better-auth/passkey` unterschiedliche Versionen fest vorgeben. Eine erzwungene gemeinsame Version wäre von beiden Paketen ungetestet; die Dopplung entfällt, sobald sie dieselbe Version verlangen.
- Nach geänderten Laufzeit-Paketen `node scripts/third-party-notices.mjs` ausführen; die CI prüft `THIRD_PARTY_NOTICES.md`.

Die Tabellen oben dokumentieren die direkten Projekt-Abhängigkeiten. Transitive npm-Pakete werden nicht einzeln aufgelistet, da sie aus den Abhängigkeiten der direkten Pakete entstehen und im Lockfile vollständig festgehalten sind.

## 7. Nicht als npm-Abhängigkeit benötigte Funktionen

Die fachliche Zeitberechnung, Offline-Warteschlange, Service Worker und PWA-Grundfunktionen liegen im Projektcode bzw. in nativen Browser-APIs. Dafür ist aktuell kein zusätzliches npm-Paket wie ein separates Datums-, Offline- oder Service-Worker-Framework erforderlich.
