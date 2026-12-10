# Installation und Betrieb

## Zielbild
Ein einzelner Aufruf von `bash install.sh` soll die Anwendung auf einem frischen Debian-Server vorbereiten. Das Setup verwendet Docker Compose und isoliert seine Dienste in einem eigenen Netzwerk.

## Was das Installationsskript aktuell erledigt
1. Prüft Linux/Debian und die benötigten Systemwerkzeuge.
2. Installiert auf einem frischen Debian-System bei Bedarf Docker Engine, Buildx und Docker Compose v2 aus dem offiziellen Docker-APT-Repository. Ist Docker bereits vorhanden, wird die bestehende Installation nicht ersetzt; fehlt nur das Compose-Plugin, bricht das Skript mit einem konkreten Hinweis ab.
3. Startet den Docker-Dienst.
4. Erstellt beim ersten Lauf eine lokale `.env` mit kryptografisch zufälligem PostgreSQL-Passwort und AUTH_SECRET (Dateirechte 0600).
5. Validiert die Compose-Konfiguration.
6. Baut den Next.js-Produktionscontainer und startet App und PostgreSQL.
7. Initialisiert bei einem neuen Datenbank-Volume das Grundschema aus `database/init/001_initial_schema.sql`.
8. Prüft den lokalen Health-Endpunkt.

## Netzwerk und Isolation
- App: Host-Bindung standardmäßig nur auf `127.0.0.1:3180`.
- PostgreSQL: kein veröffentlichter Host-Port; nur im Compose-Netzwerk erreichbar.
- Persistenz: benanntes Docker-Volume `zeitlotse-postgres`.
- Container und Netzwerk verwenden eindeutige Zeitlotse-Namen.
- Es werden keine bestehenden Caddy-Konfigurationen, DNS-Einträge, Firewallregeln oder anderen Compose-Projekte verändert.

## Datenbankschema
Das SQL-Init-Skript wird vom offiziellen PostgreSQL-Image ausschließlich beim erstmaligen Initialisieren eines leeren Datenbank-Volumes ausgeführt. Es legt Benutzer, Arbeitszeitmodelle, Arbeitstage, Zeitintervalle, Abwesenheiten, Berufsschultage samt wiederkehrenden Vorlagen, Gleitzeitbuchungen und Audit-Ereignisse an.

Spätere Schemaänderungen müssen als versionierte Migrationen ergänzt werden. Eine Änderung an `001_initial_schema.sql` aktualisiert keine bereits initialisierte Datenbank. Das Löschen des Datenbank-Volumes ist keine zulässige Update-Methode.

## Konfiguration
Die Datei `.env` wird beim ersten Start generiert. Bestehende Werte werden nicht überschrieben. `APP_PORT` kann vor der Installation angepasst werden. Die Datenbank-Zugangsdaten sollten nach der Initialisierung nicht ohne geplante PostgreSQL-Rotation geändert werden, da das bereits initialisierte Datenbank-Volume das ursprüngliche Passwort behält.

## Betrieb
- Status: `docker compose ps`
- App-Logs: `docker compose logs -f app`
- Datenbank-Logs: `docker compose logs -f db`
- Start: `docker compose up -d`
- Stop: `docker compose down`

Das Datenbank-Volume bleibt bei `docker compose down` erhalten. `docker compose down -v` löscht persistente Daten und darf nicht als regulärer Stop-Befehl verwendet werden.

## Noch nicht enthalten
- Öffentliche Domain und DNS.
- Reverse Proxy / Caddy-Integration und TLS-Zertifikate.
- Automatische Backups und Restore-Automatisierung.
- Versionierte Datenbankmigrationen nach dem initialen Schema.
- Benutzerregistrierung und Authentifizierung.
- Persistente Kommen-/Gehen-Erfassung und vollständige Offline-Synchronisation.

Diese Funktionen werden schrittweise ergänzt. Die spätere Serverinstallation beginnt mit einer Bestandsaufnahme, damit vorhandene Dienste nicht gestört werden.
