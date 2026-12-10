# Roadmap

## Phase 0 – Projektgrundlage
- [x] Privates GitHub-Repository angelegt.
- [x] Produktname und Repositoryname festgelegt.
- [x] Fachliche Kernregeln dokumentiert.
- [x] Architektur- und Sicherheitsleitplanken dokumentiert.
- [x] Next.js-/TypeScript-Projektgerüst und CI eingerichtet.
- [x] Docker-Compose-Deployment und Debian-Installationsskript erstellt.
- [x] PostgreSQL-Grundschema und Drizzle-Verbindung eingerichtet.

## Phase 1 – Domänenkern
- [x] Zeit-/Dauer-Utilities auf Integer-Minuten-Basis.
- [x] Arbeitszeitmodell und Gültigkeitszeiträume.
- [x] Intervall- und Pausenberechnung inkl. DST und Vermeidung doppelter Pausenabzüge.
- [x] Kommen-/Gehen-/Pausen-Zustandsautomat und Live-Berechnung offener Intervalle.
- [x] Abwesenheits- und Berufsschulgutschriften (inkl. Standard 480 Minuten und Ausfall ohne Gutschrift).
- [ ] Tagesabschluss und unveränderliches Gleitzeit-Ledger.
- [ ] Vollständige Mitternachtszuordnung, Idempotenz-Use-Cases und erweiterte Grenzfalltests.

## Phase 2 – Anwendung
- [ ] Authentifizierung und Benutzerprofil.
- [ ] MFA: E-Mail-OTP, Passkeys/WebAuthn und TOTP-Authenticator-Apps inkl. Recovery-Codes.
- [ ] Dashboard mit persistenten Kommen-/Gehen-Aktionen und Live-Zeit.
- [ ] Tages-, Wochen- und Monatsübersicht.
- [ ] Manuelle Korrekturen mit Änderungsgrund.
- [ ] Arbeitszeitmodelle verwalten.
- [ ] Urlaub, Krankheit, Feiertage und Berufsschule erfassen.

## Phase 3 – PWA und Robustheit
- [x] PWA-Grundgerüst mit Web-App-Manifest, Service Worker und Offline-Fallback.
- [ ] Installationsprüfung und iPhone-optimierte Bedienung.
- [ ] Offline-Erfassung und idempotente Synchronisation.
- [ ] Konfliktbehandlung und Statusanzeige.
- [ ] Playwright-End-to-End-Tests.
- [ ] Accessibility- und Responsive-Tests.

## Phase 4 – Betrieb
- [ ] Server-Bestandsaufnahme.
- [ ] Docker-Deployment auf dem Zielserver (isoliert von bestehenden Diensten).
- [ ] Caddy-Routing, Domain und HTTPS nach Prüfung.
- [ ] Backup-/Restore-Test und Monitoring.
- [ ] Sicherheitsreview vor Produktivbetrieb.

## Qualitätskriterien
- Keine doppelte Pausenabziehung oder doppelte Gutschrift.
- Wiederholte Requests erzeugen keine Duplikate.
- Abgeschlossene Kontostände bleiben durch Korrekturbuchungen nachvollziehbar.
- Historische Sollzeiten ändern sich nicht rückwirkend.
- DST- und Mitternachtsfälle sind automatisiert getestet.
- Keine Serveränderung ohne dokumentierten Ausgangszustand und Rollback.
