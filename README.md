# Zeitlotse

**Deine Zeit. Dein Überblick.**

Zeitlotse ist eine persönliche, mobile-first Arbeitszeitverwaltung. Sie bildet Arbeitszeiten, Pausen, Gleitzeit, Urlaub, Krankheit, Feiertage und Berufsschule nachvollziehbar ab. Ziel ist eine installierbare Progressive Web App (PWA) für iPhone und Desktop.

> **Status:** frühe Entwicklungsphase. Die Infrastruktur, Authentifizierung mit MFA, persistente Zeitbuchungen, Tagesabschluss, Gleitzeitjournal, Abwesenheiten, Berufsschule und Auswertungen sind implementiert. Die Anwendung bleibt bis zu vollständigen Integrations-/End-to-End-Tests und einem Sicherheitsreview in der Entwicklungsphase.

## Kernfunktionen
- Schnelle Kommen-/Gehen-Erfassung mit Live-Anzeige.
- Gleitzeitkonto mit Tages-, Wochen- und Monatsübersicht.
- Arbeitszeitmodelle mit Gültigkeitszeiträumen und unveränderter Historie.
- Manuelle und automatische Pausenerfassung ohne Doppelabzug.
- Urlaub, Krankheit, Feiertage und Berufsschule als eigene Zeitarten.
- Nachvollziehbare Korrekturen und idempotente Offline-Synchronisation.

## Verbindliche Fachregeln
- Dauern werden intern ausschließlich als ganze Minuten gespeichert und berechnet.
- Dezimalstunden sind eine Anzeige-/Exportdarstellung: 8:15 h = 495 min = 8,25 h.
- Laufende Intervalle werden live angezeigt, aber erst beim Tagesabschluss ins abgeschlossene Konto übernommen.
- Mitternacht und Sommer-/Winterzeit müssen korrekt behandelt werden.
- Sollzeiten richten sich nach dem am jeweiligen Tag gültigen Arbeitszeitmodell.
- Berufsschule schreibt standardmäßig 480 Minuten gut. Zusatzunterricht ändert diese Gutschrift nicht; Ausfall wird nicht gutgeschrieben.
- Wiederkehrende Vorlagen erzeugen unabhängige Tagesdatensätze.

## Installation auf Debian
Die vollständige Anleitung mit Voraussetzungen, Installation, Updates, Backups, Wiederherstellung und Fehlerbehebung findest du unter [Installationsanleitung](docs/installation.md).

Kurzinstallation: Debian-Server mit SSH-Zugriff, sudo-Rechten und Internetverbindung. Das Installationsskript richtet bei Bedarf Docker Engine und Compose v2 ein, erzeugt sichere Zugangsdaten und startet App sowie PostgreSQL.

```bash
git clone https://github.com/paulipauli130/zeitlotse.git
cd zeitlotse
bash install.sh
```

Das Skript bindet die Webanwendung standardmäßig nur an `127.0.0.1:3180`. Es richtet absichtlich noch keine Domain, öffentliche Portfreigabe, TLS-Konfiguration oder Änderungen an einem bestehenden Caddy-Server ein. Das erfolgt später nach einer Bestandsaufnahme des Zielservers.

Nützliche Befehle im Projektverzeichnis:

```bash
docker compose ps
docker compose logs -f app
bash scripts/backup.sh
# Nur nach Prüfung und mit passender Backup-Datei:
bash scripts/restore.sh backups/zeitlotse-JJJJMMTTHHMMSSZ.dump
docker compose down
```

`docker compose down` entfernt Container und Netzwerk, lässt das Datenbank-Volume aber bestehen. **Nicht** `docker compose down -v` verwenden, wenn die Daten erhalten bleiben sollen. Die erzeugte `.env` enthält Secrets und darf nicht veröffentlicht werden.

## PWA-Installation
Die Anwendung stellt ein Web-App-Manifest bereit. Sobald sie später über eine HTTPS-Domain erreichbar ist, kann sie auf unterstützten Geräten zum Startbildschirm hinzugefügt werden. Domain, HTTPS und Reverse Proxy werden bewusst erst bei der späteren Servereinrichtung konfiguriert.

## Geplanter Stack
Next.js, TypeScript, React, Tailwind CSS, PostgreSQL, Drizzle ORM, Better Auth, Argon2id, WebAuthn, TOTP, Nodemailer, Zod, Vitest, Playwright, Docker Compose und PWA.

## Dokumentation
- Fachliches Domänenmodell: `docs/domain-model.md`
- Architektur und Sicherheit: `docs/architecture.md`
- Roadmap: `docs/roadmap.md`
- Installation und Betrieb: `docs/installation.md`

## Qualitätsprinzipien
Fachlogik wird zentral und unabhängig von UI/API implementiert. Datenbanktransaktionen und Constraints sichern Invarianten. Abgeschlossene Buchungen werden nicht still überschrieben, sondern über referenzierte Korrekturen angepasst. Secrets werden niemals committed.

## Sicherheit und Mehrfaktor-Authentifizierung
Für die Anmeldung sind drei MFA-Verfahren vorgesehen: E-Mail-Einmalcodes an die verifizierte Adresse (Absender: `noreply@paulbuettner.de`), Passkeys nach WebAuthn/FIDO2 sowie zeitbasierte Codes aus Authenticator-Apps wie Google Authenticator (TOTP). Die Verfahren werden erst nach vollständiger Implementierung, Recovery-Konzept und Sicherheitstests als verfügbar ausgewiesen. SMTP-Zugangsdaten werden später ausschließlich als Server-Secrets konfiguriert.
