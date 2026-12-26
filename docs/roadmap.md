# Roadmap

## Phase 0 – Projektgrundlage
- [x] GitHub-Repository angelegt.
- [x] Produktname und Repositoryname festgelegt.
- [x] Fachliche Kernregeln dokumentiert.
- [x] Architektur- und Sicherheitsleitplanken dokumentiert.
- [x] Next.js-/TypeScript-Projektgerüst und CI eingerichtet.
- [x] Docker-Compose-Deployment und Debian-Installationsskript erstellt.
- [x] PostgreSQL-Grundschema und Datenbankverbindung eingerichtet.

## Phase 1 – Domänenkern
- [x] Zeit-/Dauer-Utilities auf Integer-Minuten-Basis.
- [x] Arbeitszeitmodell und Gültigkeitszeiträume.
- [x] Intervall- und Pausenberechnung inkl. DST und Vermeidung doppelter Pausenabzüge.
- [x] Kommen-/Gehen-/Pausen-Zustandsautomat und Live-Berechnung offener Intervalle.
- [x] Abwesenheits- und Berufsschulgutschriften (inkl. Standard 480 Minuten und Ausfall ohne Gutschrift).
- [x] Tagesabschluss und append-only Gleitzeit-Ledger mit unveränderlichen Korrekturbuchungen.
- [x] API-/PostgreSQL-Integrationstests für Mitternachtszuordnung, Idempotenz, Tagesabschluss und Ledger-Aggregation.
- [x] Manuelle Zeitintervalle prüfen den vollständigen lokalen Datumsbereich mit halboffener Intervallgrenze (Ende exklusiv).
- [x] Strikte Kalenderdatum-Validierung für Datums- und manuelle ISO-Zeitstempel.

## Phase 2 – Anwendung
- [x] Passwortanmeldung, E-Mail-Verifizierung, Ersteinrichtung mit einmaligem Installationscode und geschützte Session.
- [x] Argon2id-Passworthashes und Passwort-Reset per E-Mail.
- [x] MFA-Grundfunktionen: E-Mail-OTP, TOTP/Authenticator-App und WebAuthn-Passkeys.
- [ ] Externe Sicherheitsprüfung sowie vollständige Auth-/MFA-Integrations- und Recovery-Tests.
- [x] MFA-Grundfunktionen und Faktorverwaltung: E-Mail-OTP, Passkeys/WebAuthn, TOTP und Recovery-Codes.
- [x] OTP-/Recovery-Code-Verschlüsselung und Hashing kurzlebiger Verifikationskennungen.
- [x] Dashboard mit persistenten Kommen-/Gehen-/Pausen-Aktionen.
- [x] Eigenständiges responsives Dashboard-Design mit Desktop-Navigation, mobiler Navigation, Live-Uhr und Verbindungsstatus.
- [x] CSV-Export der Tagesauswertung mit deutschem Excel-kompatiblem Trennzeichen.
- [x] Arbeitszeitnachweis als PDF (A4 mit Heftrand) mit Arbeitgeber, Personal- und Zeitausweisnummer.
- [x] Kalender für Urlaub, Krankheit, Feiertage, freie Tage, Gleittage, Freistellungen (bezahlt und unbezahlt) und Berufsschule.
- [x] Vorlagen im Kalender je Konto auswählbar, bei der Einrichtung und in den Einstellungen.
- [x] Bereitschaft mit freien Stunden und eigener Anrechnung.
- [x] iCal-Import aus Dateien und gespeicherten Links mit Vorschau.
- [x] Stundenanzeige wahlweise in Stunden und Minuten oder Dezimalstunden.
- [x] Einrichtungsassistent für neue Konten.
- [x] Einrichtungsassistent für die Installation mit Vorgaben für neue Konten und Testmail.
- [x] Push-Nachrichten je Gerät, auch ohne Mailserver ([Details](notifications.md)).
- [x] E-Mail-Benachrichtigungen mit Outbox, Schwellenwerten und Abmeldelink ([Details](notifications.md)).
- [x] Resturlaub mit Übertrag und halbe Urlaubstage.
- [x] Hinweise zum Arbeitszeitgesetz, auch für unter 18-Jährige.
- [x] Feierabend-Anzeige mit Benachrichtigung, Notizen zum Tag, QR-Code und NFC-Link zum Stempeln.
- [x] Prognose des Feierabends mit fehlender Pause und Warnung vor der Höchstarbeitszeit.
- [x] Eigenes Konto löschen.
- [x] Datenexport des eigenen Kontos als JSON (Art. 20 DSGVO), Vollständigkeit und Kontotrennung getestet.
- [x] Nutzerverwaltung ohne personenbezogene Daten.
- [x] Arbeitgebermodus: Konten anlegen, Zeiten der Mitarbeitenden ansehen und verwalten, Zugriffsprotokoll ([Konzept](employer-mode.md)).
- [ ] Rechtliche Prüfung des Arbeitgebermodus, vorher keine Übernahme nach `main` ([offene Punkte](architecture.md#offene-rechtliche-punkte)).
- [ ] Anträge von Mitarbeitenden auf Urlaub und Zeitkorrekturen.
- [x] Versionsprüfung und Update über die Weboberfläche, auf Wunsch auf die Entwicklungsversion.
- [x] Datumsbereich-Auswertung mit Ist-/Sollzeiten und Gleitzeitsaldo (Monat, Woche oder eigener Zeitraum).
- [x] Jahresübersicht je Monat mit Jahressumme.
- [x] Gleitzeitkorrekturen mit Begründung und append-only Journal.
- [x] Arbeitszeitmodelle mit Gültigkeitszeiträumen anlegen.
- [x] Urlaub, Krankheit, Feiertage und Berufsschultage erfassen.
- [x] Wiederkehrende Berufsschulvorlagen in unabhängige Tagesdatensätze umwandeln.

## Phase 3 – PWA und Robustheit
- [x] PWA-Grundgerüst mit Web-App-Manifest, Service Worker und Offline-Fallback.
- [x] Button zum Hinzufügen zum Startbildschirm, auf iPhones mit Anleitung.
- [x] App-Shortcuts für Kommen und Gehen mit Rückfrage, auch nach einer Anmeldung.
- [ ] Installationsprüfung und iPhone-optimierte Bedienung.
- [x] Mobile Bedienoberfläche für Dashboard, Auswertungen, Einstellungen und Sicherheitsverwaltung.
- [x] Offline-Warteschlange für Zeitaktionen mit stabilen Idempotency Keys und serverseitiger Wiederholung.
- [x] Offline-Aktionen an Benutzerkonten binden; Background Sync überträgt ausschließlich Aktionen der aktiven Sitzung.
- [x] Zeitzonenfeste manuelle Zeitbuchungen mit DST-Prüfung; historische Profilzeitzone nach vorhandenen Zeitdaten gesperrt.
- [x] Tagesabschluss verhindert zukünftige Tage und verfrühte Abschlüsse von Tagen mit positiver Sollzeit.
- [x] Background Sync API für unterstützte Browser; Online-Event als Fallback.
- [x] Statusanzeige für wartende und Verwerfen abgelehnter Offline-Buchungen.
- [x] Playwright-Smoke-Tests für Login, Passwort-Reset und SMTP-geschützte Ersteinrichtung.
- [ ] Vollständige Auth-/MFA-Integrationstests und authentifizierte Zeiterfassungs-End-to-End-Tests (die vorhandenen Playwright-Tests sind UI-Smoke-Tests für öffentliche Auth-Seiten).
- [ ] Accessibility- und Responsive-Tests.

## Phase 4 – Betrieb
- [ ] Server-Bestandsaufnahme.
- [ ] Docker-Deployment auf dem Zielserver (isoliert von bestehenden Diensten).
- [ ] Caddy-Routing, Domain und HTTPS nach Prüfung.
- [x] Backup- und Restore-Skripte, tägliches Backup mit Aufbewahrungsfrist.
- [ ] Automatisierter Restore-Test, Monitoring und Sicherheitsreview.
- [ ] Sicherheitsreview vor Produktivbetrieb.

## Qualitätskriterien
- Keine doppelte Pausenabziehung oder doppelte Gutschrift.
- Wiederholte Requests erzeugen keine Duplikate.
- Abgeschlossene Kontostände bleiben durch Korrekturbuchungen nachvollziehbar.
- Historische Sollzeiten ändern sich nicht rückwirkend.
- DST- und Mitternachtsfälle sind automatisiert getestet.
- Keine Serveränderung ohne dokumentierten Ausgangszustand und Rollback.
