# Zeitlotse

**Deine Zeit. Dein Überblick.**

Zeitlotse ist eine persönliche, mobile-first Arbeitszeitverwaltung. Sie bildet Arbeitszeiten, Pausen, Gleitzeit, Urlaub, Krankheit, Feiertage und Berufsschule nachvollziehbar ab. Ziel ist eine installierbare Progressive Web App (PWA) für iPhone und Desktop.

> Status: frühe Entwicklungsphase. Die Oberfläche und Zeitberechnungs-Grundlagen existieren; Authentifizierung und persistente Zeiterfassung sind noch nicht produktiv nutzbar.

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
Voraussetzungen: Debian-Server mit SSH-Zugriff und Internetverbindung. Das Installationsskript installiert bei Bedarf Docker Engine und das Docker-Compose-Plugin aus dem offiziellen Docker-APT-Repository. Danach erzeugt es sichere zufällige Zugangsdaten, erstellt die Compose-Umgebung, baut die Anwendung und startet App und PostgreSQL.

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
docker compose down
```

`docker compose down` entfernt Container und Netzwerk, lässt das Datenbank-Volume aber bestehen. **Nicht** `docker compose down -v` verwenden, wenn die Daten erhalten bleiben sollen. Die erzeugte `.env` enthält Secrets und darf nicht veröffentlicht werden.

## PWA-Installation
Die Anwendung stellt ein Web-App-Manifest bereit. Sobald sie später über eine HTTPS-Domain erreichbar ist, kann sie auf unterstützten Geräten zum Startbildschirm hinzugefügt werden. Domain, HTTPS und Reverse Proxy werden bewusst erst bei der späteren Servereinrichtung konfiguriert.

## Geplanter Stack
Next.js, TypeScript, React, Tailwind CSS, shadcn/ui, PostgreSQL, Drizzle ORM, Auth.js, Zod, Vitest, Playwright, Docker Compose und PWA.

## Dokumentation
- Fachliches Domänenmodell: `docs/domain-model.md`
- Architektur und Sicherheit: `docs/architecture.md`
- Roadmap: `docs/roadmap.md`
- Installation und Betrieb: `docs/installation.md`

## Qualitätsprinzipien
Fachlogik wird zentral und unabhängig von UI/API implementiert. Datenbanktransaktionen und Constraints sichern Invarianten. Abgeschlossene Buchungen werden nicht still überschrieben, sondern über referenzierte Korrekturen angepasst. Secrets werden niemals committed.
