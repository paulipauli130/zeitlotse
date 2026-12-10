# Zeitlotse

**Deine Zeit. Dein Überblick.**

Zeitlotse ist eine persönliche, mobile-first Arbeitszeitverwaltung. Sie bildet Arbeitszeiten, Pausen, Gleitzeit, Urlaub, Krankheit, Feiertage und Berufsschule nachvollziehbar ab. Ziel ist eine installierbare Progressive Web App (PWA) für iPhone und Desktop.

> Status: Projekt angelegt; fachliche und technische Grundlage wird aufgebaut. Noch kein produktiver Einsatz.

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

## Geplanter Stack
Next.js, TypeScript, React, Tailwind CSS, shadcn/ui, PostgreSQL, Drizzle ORM, Auth.js, Zod, Vitest, Playwright, Docker Compose und PWA.

## Dokumentation
- Fachliches Domänenmodell: `docs/domain-model.md`
- Architektur und Sicherheit: `docs/architecture.md`
- Roadmap: `docs/roadmap.md`

## Qualitätsprinzipien
Fachlogik wird zentral und unabhängig von UI/API implementiert. Datenbanktransaktionen und Constraints sichern Invarianten. Abgeschlossene Buchungen werden nicht still überschrieben, sondern über referenzierte Korrekturen angepasst. Secrets werden niemals committed.

## Deployment
Ziel ist der vorhandene Debian-Rootserver. Vor jeder Serveränderung werden Container, Netzwerke, Volumes, Ports, Caddy-Konfiguration und Backups geprüft. Bestehende Dienste dürfen nicht beeinträchtigt werden.
