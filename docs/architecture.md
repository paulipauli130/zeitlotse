# Architektur und technische Leitplanken

## Zielarchitektur
Modularer Next.js-Monolith mit klar getrennten Schichten:
1. Presentation: responsive React-Oberfläche, mobile-first, installierbare PWA.
2. Application: Use Cases für Kommen, Gehen, Pause, Tagesabschluss, Korrektur und Abwesenheit.
3. Domain: reine TypeScript-Fachlogik ohne Framework- oder Datenbankabhängigkeiten.
4. Infrastructure: PostgreSQL mit parametrisierten `pg`-Abfragen, Better Auth, SMTP und Offline-Synchronisation.

Kalender-, Zeitzonen- und Abschlussregeln ohne Datenbankbezug liegen in Domain-Modulen mit eigenen Tests. Die Tagesberechnung (Soll, Arbeitszeit, Pausen, Gutschriften) steht an genau einer Stelle in SQL: `calculateDays` in `src/server/workdays.ts`, genutzt von Abschluss und Auswertung. Integrationstests in `tests/integration/` prüfen sie über die echten Route-Handler gegen PostgreSQL.

## Vorgesehener Stack
- Next.js, TypeScript und React
- Tailwind CSS und projektspezifische React-Komponenten
- PostgreSQL mit `pg`; Better Auth nutzt Kysely
- Better Auth für Authentifizierung, Sessions, E-Mail-OTP, TOTP und Passkeys/WebAuthn
- Zod für Eingabevalidierung
- Vitest für Unit-/Integrationstests
- Playwright für Ende-zu-Ende-Tests
- Docker Compose für reproduzierbare Umgebungen
- PWA mit Offline-Queue und idempotenter Synchronisation

Bestehende Technologie wird nicht ohne technischen Grund ersetzt.

## Mehrbenutzerbetrieb und Mandantentrennung
- Jedes Konto ist ein eigener logischer Mandant.
- Alle fachlichen Tabellen tragen `user_id`; Eindeutigkeitsregeln sind benutzerbezogen.
- API-Endpunkte leiten die Benutzer-ID ausschließlich aus der authentifizierten Sitzung ab.
- Fremde Datensatz-IDs müssen stets zusammen mit `user_id` abgefragt werden.
- Datenbank-Constraints und Trigger verhindern insbesondere die Verknüpfung eines Berufsschultags mit einer Vorlage eines anderen Kontos.
- Kontoübergreifende Zugriffe gibt es nur an zwei Stellen: im Arbeitgebermodus (siehe unten) und in der Nutzerverwaltung. Die Nutzerverwaltung (`/api/v1/admin/users`) liefert ausschließlich Kontokennung, Rolle, Sperre und Schutzmerkmale, keine Namen, E-Mail-Adressen oder Zeitdaten.

### Arbeitgebermodus
Der Modus steht als `operation_mode` in `app_settings` (`single` oder `employer`, fehlend gilt als `single`) und wird nur bei der Ersteinrichtung oder über `/api/v1/admin/mode` mit Bestätigungswort und Passwort gewechselt. Konzept und Feldliste: [employer-mode.md](employer-mode.md).
- **Zuordnung:** `app_users.employer_from` ist der erste sichtbare Tag, leer heißt privat. `employer_informed_at` hält fest, wann die Person den Hinweis bestätigt hat; vorher ist nichts sichtbar.
- **Rechteprüfung:** `refuseEmployerAccess` (`src/domain/employer/access.ts`) entscheidet an einer Stelle über Modus, Rolle, zweiten Faktor, Zuordnung und ersten Tag. Unbekannte und private Konten bekommen dieselbe Antwort. Einschalten des Modus und Ernennen von Administratoren setzen deren zweiten Faktor voraus, und Administratoren können ihn dort nicht abschalten. Sonst könnte ihn einrichten, wer nur das Passwort kennt.
- **Routen:** `/api/v1/employer/[id]/…` führt nur die dort aufgelisteten eigenen Routen für ein zugeordnetes Konto aus. `employerReadRoute` gibt nur Felder einer Positivliste aus und lädt Daten erst, wenn der Protokolleintrag gespeichert ist. `employerWriteRoute` verlangt das Passwort und prüft auch den Tag des betroffenen Datensatzes; Änderung und Protokoll liegen in einer Transaktion.
- **Sperre:** `postRoute` und `writeRoute` lehnen Mitarbeitende ab, solange die Route sie nicht mit `employees` freigibt. Neue Schreibrouten sind damit automatisch gesperrt.
- **Protokoll:** `audit_events.user_id` ist das betroffene Konto, `actor_user_id` der Administrator, sein Name steht zusätzlich in `details`. `actAs` setzt beides für die laufende Transaktion.
- **Grenzen:** Zugriffe auf Server, Datenbank und Backups erfasst das Protokoll nicht. Wird ein Konto gelöscht, verschwindet auch sein Protokoll. Änderungen von Administratoren an ihren eigenen Zeiten stehen nur in ihrem eigenen Datenexport.

## API
Versionierter Präfix: /api/v1. Schreiboperationen erhalten Idempotency Keys, werden serverseitig validiert und in Datenbanktransaktionen ausgeführt. `writeRoute` (`src/server/api.ts`) übernimmt Ursprungsprüfung, Sitzung, Validierung, Transaktion und Fehlerbehandlung und sperrt zuerst die Benutzerzeile, damit parallele Änderungen eines Kontos nacheinander laufen. Je Konto laufen höchstens zwei Anfragen gleichzeitig, weitere warten; so kann ein Konto die übrigen nicht ausbremsen. Unerwartete Fehler werden mit Fehler-ID protokolliert und mit HTTP 500 beantwortet.

## Datenintegrität
- PostgreSQL-Constraints für Eindeutigkeit und referenzielle Integrität.
- Transaktionen für Tagesabschluss und Ledger-Buchungen.
- Idempotenzschlüssel für wiederholbare Schreiboperationen.
- Ledger-Buchungen werden nie geändert oder gelöscht; ein wieder geöffneter Tag erhält Gegenbuchungen. Einzige Ausnahme ist die Löschung des gesamten Kontos. Dieses Recht hat auch die Datenbankrolle der App, der Schutz gilt also einzelnen Buchungen.
- Zeitpunkte als UTC-Instant; fachliche Tageszuordnung mit expliziter IANA-Zeitzone.
- Integer-Minuten für alle Dauern.

## Sicherheit
- Argon2id für lokale Passwort-Hashes (64 MiB Speicher, drei Iterationen, vier Lanes).
- Mehrfaktor-Authentifizierung (MFA) mit einzeln verwaltbaren Faktoren: E-Mail-OTP, Passkeys/WebAuthn und TOTP-Authenticator-Apps (RFC 6238, kompatibel mit Google Authenticator).
- E-Mail-OTP: verifizierte E-Mail-Adresse, kurze Ablaufzeit, Einmalverwendung, verschlüsselte Speicherung des Codes, begrenzte Fehlversuche, Account-Lockout und Rate-Limits.
- SMTP-Konfiguration über `/admin` (Passwort verschlüsselt gespeichert) oder Umgebungsvariablen. TLS ist Pflicht; eine Änderung des Mailservers verlangt die erneute Eingabe des SMTP-Passworts.
- E-Mail-Codes gelten nur für Konten ohne eingerichtete Authenticator-App. Bei Verlust der App dienen Recovery-Codes als Ersatz.
- Änderungen in der Administration verlangen das aktuelle Passwort. Änderungen an Passwort oder MFA melden alle anderen Geräte ab.
- Passkeys: serverseitig validierte WebAuthn-Challenges mit Origin-/RP-ID-Prüfung, User Verification und Einmalverwendung; nur Credential Public Key und Metadaten speichern. Hinzufügen verlangt eine höchstens fünf Minuten alte Passwortbestätigung in derselben Sitzung (`POST /api/v1/passkey-confirm`).
- TOTP-Secrets nach Enrollment-Verifikation verschlüsselt speichern; Better Auth verwendet dafür das Auth-Secret.
- E-Mail-OTP-Codes und Recovery-Codes werden mit dem Auth-Secret verschlüsselt in PostgreSQL abgelegt. Verifikationskennungen (u. a. Passwort-Reset- und MFA-Challenge-IDs) werden vor der Speicherung gehasht.
- Einmalig verwendbare Recovery-Codes; Better Auth speichert diese verschlüsselt, nicht als Passwort-Hashes. Änderungen und Deaktivierung von MFA verlangen bei Konten mit Passwort eine erneute Passwortprüfung.
- Die Anwendung besitzt Audit-Ereignisse für fachliche Datenänderungen. Eine vollständige Auditierung sämtlicher Better-Auth-MFA-Faktoränderungen ist derzeit noch nicht durchgängig implementiert und bleibt eine offene Härtungsaufgabe.
- Sichere HttpOnly-, Secure- und SameSite-Cookies für Sessions.
- CSRF-Schutz für cookie-authentifizierte schreibende Requests über Origin-Prüfung; Anfragen ohne Origin werden nur bei explizitem `Sec-Fetch-Site: same-origin` akzeptiert.
- Rate-Limits pro Client-IP und zusätzlich pro Konto für Login, E-Mail-Codes und Passwortbestätigung. Die Kontolimits liegen im Arbeitsspeicher und gelten für genau einen App-Prozess.
- Content Security Policy mit Nonce je Seitenaufruf (`src/proxy.ts`).
- Eigene Datenbankrolle ohne Eigentümerrechte für die App; Journal und Audit-Ereignisse sind für sie nur anfügbar.
- Gesperrte Konten (`locked_at`) erhalten über keinen Anmeldeweg eine Sitzung; der Hook sitzt auf der Sitzungserstellung, ein Datenbank-Trigger schließt die Lücke bei gleichzeitiger Sperre und Anmeldung.
- Von Nutzern eingegebene iCal-Links ruft nur `src/server/public-fetch.ts` ab: nur HTTPS auf Port 443, Prüfung der tatsächlich verbundenen Adresse gegen private Netze (SSRF), auch bei Weiterleitungen, mit Größen-, Zeit- und Abruflimit. Kalender werden im Browser ausgewertet, nicht auf dem Server.
- Web-Updates laufen über einen Dienst auf dem Host. Die App kann nur leere Anforderungsdateien ablegen (Update auf `main` oder nach Bestätigung auf `dev`) und den Status lesen.
- Push-Adressen kommen vom Browser und werden wie iCal-Links nur über `src/server/public-fetch.ts` angesprochen. Der Inhalt ist Ende-zu-Ende für das Gerät verschlüsselt.
- Benachrichtigungen laufen über eine Outbox und einen Worker im App-Prozess ([Details](notifications.md)). Abmeldelinks sind signiert und können nur Benachrichtigungen abschalten; `POST /api/v1/notifications/unsubscribe` ist die einzige schreibende Route unter `/api/v1` ohne Sitzung.
- Container laufen ohne Linux-Capabilities und mit schreibgeschütztem Dateisystem.
- Serverseitige Zod-Validierung; Clientdaten gelten nie als vertrauenswürdig.
- Audit Events für relevante Änderungen.
- Secrets ausschließlich über Umgebungsvariablen oder Secret Stores.
- HTTPS im produktiven Betrieb.
- Regelmäßige PostgreSQL-Backups und überprüfte Restore-Tests.

## PWA und Offline
- Offline-Erfassung wird lokal als ausstehende Operation gespeichert und an die angemeldete Benutzer-ID gebunden. Der Service Worker überträgt nur Einträge dieses Kontos; ältere Einträge ohne Kontozuordnung werden nicht automatisch synchronisiert.
- Jede Operation besitzt eine stabile UUID/Idempotency Key.
- Jede Buchung nennt das Konto, für das sie gedacht ist (`accountId`); der Server lehnt sie mit 403 ab, wenn ein anderes angemeldet ist. Als erledigt gilt sie nur bei der JSON-Antwort der App, nicht bei Antworten von Proxys oder WLAN-Anmeldeseiten.
- Synchronisation ist wiederholbar und serverseitig idempotent. Die Reihenfolge folgt Zeitpunkt und laufender Nummer; endgültig abgelehnte Einträge bleiben zur Klärung gespeichert und halten die übrigen nicht auf.
- Konflikte werden sichtbar gemacht und nicht stillschweigend überschrieben.
- Synchronisationsstatus wird im Client eindeutig dargestellt.

## Datenschutz und Verschlüsselung
- Passwörter werden mit Argon2id gehasht, nicht reversibel gespeichert.
- Sitzungen verwenden sichere Cookies und sensible API-Antworten `Cache-Control: no-store`. Better Auth speichert Session-Bearer-Tokens in der PostgreSQL-Session-Tabelle; ein unbefugter Datenbankzugriff kann daher aktive Sitzungen gefährden.
- PostgreSQL wird nicht auf einen Host-Port veröffentlicht.
- Datenbank-Backups werden mit OpenPGP/AES-256 verschlüsselt; Schlüsselmaterial liegt außerhalb der Backup-Dateien.
- Verschlüsselung der Live-Datenbank im Ruhezustand erfordert ein LUKS/dm-crypt-verschlüsseltes Host-Dateisystem. Docker-Volume und Dateirechte allein sind keine Verschlüsselung. Bis diese Host-Verschlüsselung eingerichtet ist, ist physischer Datenträgerzugriff bzw. ein unbefugter Zugriff auf das Datenbank-Volume ein relevantes Restrisiko.
- Die lokale PWA-Offline-Warteschlange enthält ausstehende Aktionen im Browser-IndexedDB-Speicher. Gerätesperre und vollständige Geräteverschlüsselung sind deshalb wichtig.
- Keine Behauptung automatischer DSGVO-Konformität: Betreiberangaben, Rechtsgrundlagen, Löschfristen, AV-Verträge und Betroffenenrechte sind deployment-spezifisch.

## Offene rechtliche Punkte
Diese Punkte betreffen den [Arbeitgebermodus](employer-mode.md). Er bleibt auf `dev`, bis sie rechtlich geprüft sind. Die Liste ist keine Rechtsberatung; der Betreiber muss sie für seinen Fall prüfen lassen.
- **Rechtsgrundlage:** Trägt § 26 BDSG nach dem EuGH-Urteil C-34/21 zu Art. 88 DSGVO noch, oder ist Art. 6 Abs. 1 DSGVO maßgeblich? Für Krankheitsdaten gilt zusätzlich Art. 9 DSGVO.
- **Informationspflichten:** Reichen Datenschutzseite und Hinweis bei der ersten Anmeldung nach Art. 13 und 14 DSGVO aus? Die Seite passt ihre Aussagen an den Modus an, der Text ist aber nicht juristisch geprüft.
- **Löschfristen:** Welche Aufbewahrungspflichten gelten (mindestens zwei Jahre nach § 16 Abs. 2 ArbZG, je nach Betrieb weitere), und wann ist zu löschen? Zeitlotse löscht Zeitdaten nicht automatisch, und Backups haben einen eigenen Zyklus.
- **Löschung und Berichtigung:** Im Arbeitgebermodus können Mitarbeitende weder Zeiten ändern noch ihr Konto löschen. Wie werden ihre Rechte nach Art. 16 und 17 DSGVO trotzdem erfüllt, und welche Aufbewahrungspflichten stehen einer Löschung entgegen?
- **Auftragsverarbeitung:** Welche Verträge nach Art. 28 DSGVO sind mit Hosting- und Mailanbieter nötig, und welche, wenn Dritte die Installation betreiben?
- **Mitbestimmung:** Welche Rechte hat ein Betriebs- oder Personalrat, insbesondere nach § 87 Abs. 1 Nr. 1, 2 und 6 BetrVG?
- **Folgenabschätzung und Dokumentation:** Sind eine Datenschutz-Folgenabschätzung (Art. 35 DSGVO), ein Verarbeitungsverzeichnis (Art. 30 DSGVO) oder Datenschutzbeauftragte (§ 38 BDSG) erforderlich?
- **Auskunft:** Welche Angaben aus dem Zugriffsprotokoll, auch Namen der Zugreifenden, sind nach Art. 15 DSGVO offenzulegen (EuGH C-579/21)?
- **Gesetzgebung:** Stand von Beschäftigtendatengesetz und Reform des Arbeitszeitgesetzes vor der Einführung prüfen.

## Deployment-Leitplanken
Zielumgebung ist ein vorhandener Debian-Rootserver mit Docker, PostgreSQL, Caddy und Cloudflare. Vor jeder Änderung werden Container, Compose-Projekte, Netzwerke, Volumes, Ports, Reverse-Proxy-Konfiguration und Backups erfasst. Port- und Namenskonflikte sind zu vermeiden. Bestehende Dienste müssen unverändert weiterlaufen. Keine pauschalen Firewall-, Docker-, Caddy- oder PostgreSQL-Änderungen ohne Bestandsaufnahme und Rollback-Plan.
