# Roadmap

## Phase 0 – Projektgrundlage
- [x] Privates GitHub-Repository angelegt.
- [x] Produktname und Repositoryname festgelegt.
- [x] Fachliche Kernregeln dokumentiert.
- [x] Architektur- und Sicherheitsleitplanken dokumentiert.
- [ ] Projektgerüst und lokale Entwicklungsumgebung aufsetzen.

## Phase 1 – Domänenkern
- [ ] Zeit-/Dauer-Utilities auf Integer-Minuten-Basis.
- [ ] Arbeitszeitmodell und Gültigkeitszeiträume.
- [ ] Intervall- und Pausenberechnung inkl. Mitternacht und DST.
- [ ] Tagesabschluss und unveränderliches Gleitzeit-Ledger.
- [ ] Abwesenheits- und Berufsschulgutschriften mit Idempotenz.
- [ ] Unit- und Grenzfalltests.

## Phase 2 – Anwendung
- [ ] Authentifizierung und Benutzerprofil.
- [ ] Dashboard mit Kommen/Gehen und Live-Zeit.
- [ ] Tages-, Wochen- und Monatsübersicht.
- [ ] Manuelle Korrekturen mit Änderungsgrund.
- [ ] Arbeitszeitmodelle verwalten.
- [ ] Urlaub, Krankheit, Feiertage und Berufsschule erfassen.

## Phase 3 – PWA und Robustheit
- [ ] Installierbarkeit und iPhone-optimierte Bedienung.
- [ ] Offline-Erfassung und idempotente Synchronisation.
- [ ] Konfliktbehandlung und Statusanzeige.
- [ ] Playwright-End-to-End-Tests.
- [ ] Accessibility- und Responsive-Tests.

## Phase 4 – Betrieb
- [ ] Server-Bestandsaufnahme.
- [ ] Docker-Deployment isoliert von bestehenden Diensten.
- [ ] Caddy-Routing und HTTPS nach Prüfung.
- [ ] Backup-/Restore-Test und Monitoring.
- [ ] Sicherheitsreview vor Produktivbetrieb.

## Qualitätskriterien
- Keine doppelte Pausenabziehung oder doppelte Gutschrift.
- Wiederholte Requests erzeugen keine Duplikate.
- Abgeschlossene Kontostände bleiben durch Korrekturbuchungen nachvollziehbar.
- Historische Sollzeiten ändern sich nicht rückwirkend.
- DST- und Mitternachtsfälle sind automatisiert getestet.
- Keine Serveränderung ohne dokumentierten Ausgangszustand und Rollback.
