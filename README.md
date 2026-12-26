<div align="center">

<img src="public/icon.svg" width="104" height="104" alt="Zeitlotse Kompass-Logo">

# Zeitlotse

## Deine Zeit. Dein Überblick.

**Persönliche Arbeitszeitverwaltung. Klar erfasst. Nachvollziehbar ausgewertet.**

<p><a href="docs/guide.md"><strong>📘 GUIDE ÖFFNEN · BENUTZERHANDBUCH</strong></a></p>

[Funktionsübersicht](#funktionen) · [Dokumentation](#dokumentation) · [Installation](docs/installation.md) · [Roadmap](docs/roadmap.md) · [Mitwirken](CONTRIBUTING.md) · [Verhaltenskodex](CODE_OF_CONDUCT.md) · [Lizenz](LICENSE)

</div>

---

<div align="center">

| ZEITERFASSUNG | GLEITZEIT | ABWESENHEITEN | MOBILE FIRST |
|:---:|:---:|:---:|:---:|
| Kommen, Gehen & Pausen | Tages- und Gesamtsaldo | Urlaub, Krankheit & Schule | Installierbare PWA |

</div>

## Auf einen Blick

Zeitlotse ist eine persönliche, mobile-first Arbeitszeitverwaltung. Arbeitszeiten, Pausen, Gleitzeit, Urlaub, Krankheit, Feiertage und Berufsschule werden strukturiert erfasst und nachvollziehbar ausgewertet. Die Anwendung ist für iPhone und Desktop konzipiert.

> **Entwicklungsstatus:** Die zentralen Funktionen und die technische Basis sind implementiert. Vor einem Produktiveinsatz stehen noch weitergehende Integrations- und Sicherheitstests sowie die Einrichtung auf dem Zielserver an. Zeitlotse ist derzeit noch nicht als produktiver Dienst freigegeben.

## Funktionen

| <img src="public/favicon.svg" width="22" alt=""> Arbeitszeit | Gleitzeitkonto |
|---|---|
| Kommen-/Gehen-Buchungen, Live-Anzeige, Pausenerfassung, Feierabend-Anzeige und Tagesabschluss. | Tages-, Wochen-, Monats- und Jahresauswertung, Gesamtsaldo und nachvollziehbare Korrekturen. |
| **Abwesenheiten & Berufsschule** | **Sicherheit & Verfügbarkeit** |
| Kalender für Urlaub, Krankheit, Feiertage, freie Tage und Berufsschule mit passenden Zeitgutschriften und Resturlaub. | Argon2id, E-Mail-Codes, TOTP, Passkeys (WebAuthn/FIDO2) und Offline-Warteschlange. |

## Fachliche Grundsätze

- **Minutengenau:** Intern werden ausschließlich ganze Minuten gespeichert und berechnet. Beispiel: 8:15 h = 495 Minuten = 8,25 Dezimalstunden.
- **Keine vorzeitige Kontobuchung:** Laufende Intervalle werden live angezeigt und erst beim Tagesabschluss in das abgeschlossene Konto übernommen.
- **Historisch korrekt:** Es gilt das Arbeitszeitmodell, das am jeweiligen Arbeitstag gültig war.
- **Pausen ohne Doppelabzug:** Pausenintervalle werden mit Arbeitsintervallen verrechnet.
- **Zeitlich robust:** Mitternacht sowie Sommer- und Winterzeit werden berücksichtigt.
- **Berufsschule:** Standardmäßig 480 Minuten Gutschrift; Zusatzunterricht ändert diese nicht, Ausfall wird nicht gutgeschrieben.

## Mehrbenutzerbetrieb und Datenschutz

Zeitlotse unterstützt getrennte Benutzerkonten. Arbeitszeitdaten werden kontoabhängig gespeichert und über die angemeldete Benutzer-ID isoliert. Im optionalen [Arbeitgebermodus](docs/guide.md#arbeitgebermodus) legen Administratoren die Konten an und verwalten die Zeiten der Mitarbeitenden; jeder Zugriff ist für die Person sichtbar. E-Mail-Verifizierung und Argon2id-Passworthashes schützen die Konten. Datenbank-Backups werden verschlüsselt gespeichert. Für Verschlüsselung der Live-Datenbank auf dem Server ist zusätzlich ein LUKS-verschlüsseltes Host-Dateisystem erforderlich. Die technische Umsetzung allein stellt keine automatische DSGVO-Konformität her; Betreiberpflichten und Datenschutzhinweise müssen vor dem Produktiveinsatz vervollständigt werden.

## Technologie

| Bereich | Technologie |
|---|---|
| Web-App | Next.js, React, TypeScript |
| Oberfläche | Tailwind CSS |
| Datenbank | PostgreSQL |
| Authentifizierung | Better Auth, Argon2id, WebAuthn, TOTP |
| Qualität | Vitest, Playwright, GitHub Actions |
| Betrieb | Docker Compose, Debian, PWA |

## Installation

Zeitlotse ist für die Installation auf einem Debian-Server vorbereitet. Das Installationsskript richtet bei Bedarf Docker Engine und Compose v2 ein, erzeugt lokale Secrets und startet Web-App sowie PostgreSQL.

```bash
git clone https://github.com/paulipauli130/zeitlotse.git
cd zeitlotse
bash install.sh
```

Für spätere Updates im Projektverzeichnis genügt `bash scripts/update.sh`. Nach einmaligem `sudo bash scripts/enable-web-update.sh` startest du Updates auch in der Administration. Die vorhandene Konfiguration und Datenbank bleiben erhalten.

Die Anwendung bindet standardmäßig ausschließlich an `127.0.0.1:3180`. Domain, TLS und Reverse Proxy werden separat nach Prüfung der Zielserver-Konfiguration eingerichtet.

**Wichtig:** Vor einem produktiven Betrieb müssen SMTP-Zugangsdaten als Server-Secrets hinterlegt und die noch offenen Sicherheits- und Wiederherstellungstests abgeschlossen werden. Die lokale `.env` enthält vertrauliche Zugangsdaten und gehört niemals ins Repository.

## Dokumentation

- [Verwaltung von Arbeitszeitmodellen, Berufsschule und Feiertagen](docs/settings-management.md)
- [Fehlerdiagnose](docs/diagnostics.md)
- [📘 Guide – vollständiges Benutzerhandbuch und Fehlerbehebung](docs/guide.md)
- [Installations- und Betriebsanleitung](docs/installation.md)
- [Architektur und Sicherheit](docs/architecture.md)
- [Abhängigkeiten und Systemvoraussetzungen](docs/dependencies.md)
- [Fachliches Domänenmodell](docs/domain-model.md)
- [E-Mail-Benachrichtigungen](docs/notifications.md)
- [Roadmap](docs/roadmap.md)
- [Fehlerdiagnose und Supportbericht](docs/diagnostics.md)

## Community und Lizenz

- [Mitwirken / Contribution Guidelines](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Lizenz: GNU Affero General Public License v3.0 (AGPL-3.0-only)](LICENSE)

Zeitlotse ist freie Software unter AGPL-3.0-only. Die Lizenz erlaubt Nutzung, Veränderung und Weitergabe unter ihren Bedingungen. Wenn eine veränderte Version als Netzwerkdienst angeboten wird, gelten insbesondere die Quellcode-Angebotspflichten aus Abschnitt 13 der AGPL. Details stehen in der [Lizenzdatei](LICENSE).

---

<div align="center">
<img src="public/favicon.svg" width="22" alt="Zeitlotse"><br>
**Zeitlotse** · Deine Zeit. Dein Überblick.<br>
<sub>Entwicklungsbranch: dev · Release-Branch: main</sub>
</div>
