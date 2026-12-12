# Installationsanleitung – Zeitlotse auf Debian

Diese Anleitung beschreibt die Installation auf einem eigenen Debian-Server. Zeitlotse läuft in separaten Docker-Containern. Die Anwendung und PostgreSQL werden automatisch eingerichtet; PostgreSQL wird nicht an einen öffentlichen Host-Port gebunden.

> **Entwicklungsstand:** Zeitlotse befindet sich noch in aktiver Entwicklung. Das Installationsskript stellt die Container-Infrastruktur und das Datenbankschema bereit. Die Anmeldung, MFA-Grundfunktionen und erste persistente Zeitbuchungen sind implementiert. Die Anwendung befindet sich dennoch in aktiver Entwicklung; vor produktiver Nutzung sind insbesondere Tests, Kontoverwaltung, Abwesenheiten, vollständige Auswertungen und ein Sicherheitsreview abzuschließen.

## 1. Voraussetzungen

- Debian 12 oder neuer (amd64/arm64; Docker unterstützt die jeweilige Architektur).
- SSH-Zugang und ein Benutzer mit `sudo`-Rechten oder Root-Zugang.
- Internetzugang für Paketinstallation und Container-Images.
- Mindestens 2 GB freier Arbeitsspeicher empfohlen.
- Ausreichend freier Speicher für Docker-Images und die PostgreSQL-Daten.
- Ein freier lokaler Port, standardmäßig TCP 3180.
- Git wird für den Checkout benötigt.

Das Skript installiert Docker Engine und Compose v2 aus dem offiziellen Docker-APT-Repository, wenn Docker noch nicht installiert ist. Eine vorhandene Docker-Installation wird nicht ersetzt. Wenn Docker vorhanden ist, aber Compose v2 fehlt, bricht das Skript ab und gibt einen Hinweis aus.

## 2. Auf dem Server anmelden

Von deinem Rechner aus:

```bash
ssh BENUTZER@SERVER-IP
```

System aktualisieren und Git installieren:

```bash
sudo apt update
sudo apt install -y git
```

Wenn du bereits als Root angemeldet bist, lässt du `sudo` weg.

## 3. Repository herunterladen

```bash
git clone https://github.com/paulipauli130/zeitlotse.git
cd zeitlotse
```

Das Repository ist privat. Falls GitHub beim Klonen nach Zugangsdaten fragt, verwende eine von GitHub unterstützte Authentifizierung (beispielsweise SSH-Key oder einen dafür eingerichteten GitHub-Token). Ein GitHub-Passwort funktioniert für Git-HTTPS nicht.

## 4. Installation starten

```bash
bash install.sh
```

Das Skript führt die Einrichtung aus:

1. Prüft Betriebssystem und Voraussetzungen.
2. Installiert bei Bedarf Docker Engine, Buildx und Docker Compose v2.
3. Startet den Docker-Dienst.
4. Erstellt beim ersten Durchlauf eine geschützte `.env`-Datei mit zufälligem Datenbankpasswort und Anwendungsschlüssel.
5. Prüft die Docker-Compose-Konfiguration.
6. Baut den Zeitlotse-Anwendungscontainer.
7. Startet Anwendung und PostgreSQL.
8. Initialisiert bei einem neuen Datenbank-Volume das SQL-Grundschema.
9. Prüft den lokalen Health-Endpunkt.

Die erzeugte Datei `.env` enthält Zugangsdaten und darf nicht veröffentlicht oder in Git eingecheckt werden. Ihre Dateirechte sind auf den Eigentümer beschränkt. Sichere sie bei Backups mit entsprechendem Schutz.

### Erstes Benutzerkonto

Wenn das Installationsskript erfolgreich startet, gibt es den einmaligen Ersteinrichtungscode im Terminal aus. Kopiere ihn sofort und bewahre ihn sicher auf. Der Code wird in der Datei .env gespeichert und nur akzeptiert, solange noch kein Benutzerkonto existiert. Die erste Registrierung benötigt den Installationscode. Danach können weitere Benutzer über `/register` eigene Konten anlegen. Jede Registrierung muss die E-Mail-Adresse bestätigen. Die Daten aller Benutzer werden anhand ihrer Konto-ID getrennt.

Öffne anschließend über einen SSH-Tunnel die Anwendung:

```bash
ssh -L 3180:127.0.0.1:3180 BENUTZER@SERVER-IP
```

Im Browser http://localhost:3180/setup aufrufen und Name, E-Mail, ein Passwort mit mindestens 12 Zeichen sowie den Ersteinrichtungscode eingeben. Die Registrierung wird erst nach Bestätigung der E-Mail-Adresse abgeschlossen. Weitere Benutzer registrieren sich anschließend unter http://localhost:3180/register; für sie ist kein Bootstrap-Code erforderlich.

### SMTP für E-Mail-Bestätigung und E-Mail-MFA

Die Absenderadresse ist standardmäßig noreply@paulbuettner.de. Eine E-Mail-Adresse allein reicht nicht zum Versenden. Du benötigst die SMTP-Zugangsdaten deines Mailanbieters. Trage sie in .env ein:

```dotenv
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=Zeitlotse <noreply@paulbuettner.de>
```

Setze SMTP_SECURE=true, wenn dein Anbieter direkte TLS-Verbindungen auf Port 465 verlangt. Für STARTTLS auf Port 587 ist üblicherweise SMTP_SECURE=false richtig. Die konkreten Angaben müssen zu deinem Mailanbieter passen. Danach:

```bash
docker compose up -d
```

Ohne SMTP-Konfiguration funktionieren weder E-Mail-Bestätigung noch E-Mail-Zweitfaktor. Die Anwendung zeigt in diesem Fall einen Fehler und behauptet nicht, eine Nachricht versendet zu haben.

### Authentifizierungs-URL und Passkeys

BETTER_AUTH_URL muss exakt der Origin entsprechen, unter der du die Anwendung im Browser aufrufst. Für den oben beschriebenen lokalen SSH-Tunnel ist das zunächst:

```dotenv
BETTER_AUTH_URL=http://localhost:3180
WEBAUTHN_RP_ID=localhost
```

Wenn später die Domain mit HTTPS eingerichtet wird, müssen BETTER_AUTH_URL auf die vollständige HTTPS-Adresse und WEBAUTHN_RP_ID auf den Domainnamen gesetzt werden. Danach Container neu starten. Passkeys funktionieren nur bei sicheren Browser-Kontexten (HTTPS; localhost ist für lokale Tests ausgenommen).

Nach der Anmeldung erreichst du unter /security die Verwaltung von Passkeys, Authenticator-App (TOTP) und E-Mail-Einmalcodes. Recovery-Codes bei der Einrichtung sicher und offline speichern.

## 5. Installation prüfen

```bash
docker compose ps
docker compose logs --tail=100 app
docker compose logs --tail=100 db
```

Der lokale Health-Endpunkt lautet standardmäßig:

```text
http://127.0.0.1:3180/api/health
```

Ein erfolgreicher Status meldet `status: ok` und `database: ok`. Der Health-Endpunkt ist nur lokal auf dem Server erreichbar, solange keine spätere Reverse-Proxy-Konfiguration eingerichtet wurde.

Du kannst die Seite von deinem Rechner aus testweise über einen SSH-Tunnel öffnen:

```bash
ssh -L 3180:127.0.0.1:3180 BENUTZER@SERVER-IP
```

Danach im Browser auf deinem Rechner `http://127.0.0.1:3180` öffnen.

## 6. Port ändern

Standardmäßig verwendet Zeitlotse den Host-Port `3180`, gebunden ausschließlich an `127.0.0.1`.

Wenn dieser Port bereits belegt ist, ändere in der Datei `.env`:

```dotenv
APP_PORT=3181
```

Danach neu erstellen:

```bash
docker compose up -d
```

Die Anwendung bleibt an localhost gebunden. PostgreSQL erhält weiterhin keinen veröffentlichten Host-Port.

## 7. Starten, stoppen und Logs

Alle Befehle im Verzeichnis `zeitlotse` ausführen:

| Aufgabe | Befehl |
|---|---|
| Status anzeigen | `docker compose ps` |
| Anwendung starten | `docker compose up -d` |
| Anwendung stoppen | `docker compose down` |
| Anwendung neu starten | `docker compose restart app` |
| App-Logs verfolgen | `docker compose logs -f app` |
| Datenbank-Logs verfolgen | `docker compose logs -f db` |
| Ressourcen anzeigen | `docker stats zeitlotse-app zeitlotse-db` |

**Wichtig:** `docker compose down` entfernt Container und Netzwerk, aber nicht das Datenbank-Volume. Verwende im normalen Betrieb niemals `docker compose down -v`, denn damit wird das Datenbank-Volume gelöscht.

## 8. Updates installieren

Du musst das Repository nach der Erstinstallation nicht erneut klonen und keine Konfiguration neu einrichten. Im bestehenden Projektverzeichnis genügt:

```bash
bash scripts/update.sh
```

Das Update-Skript:
1. Prüft, ob du dich im originalen Repository auf dem Branch `main` befindest und keine lokalen Änderungen vorhanden sind.
2. Holt den aktuellen Stand von GitHub und erkennt, ob überhaupt ein Update verfügbar ist.
3. Erstellt automatisch ein PostgreSQL-Backup unter `backups/`.
4. Übernimmt neue Commits ausschließlich per Fast-Forward.
5. Prüft die Compose-Konfiguration, baut den App-Container neu und startet ihn.
6. Wartet auf einen erfolgreichen Health-Check.

Die vorhandene `.env`-Datei, der PostgreSQL-Docker-Volume und damit deine Zugangsdaten und Daten bleiben erhalten. Das Skript ersetzt keine Konfiguration und löscht keine Volumes. Bei einem fehlgeschlagenen Build oder Health-Check setzt es den Anwendungscode auf den vorherigen Commit zurück. Das Datenbank-Backup bleibt für eine nötige manuelle Wiederherstellung erhalten; bereits ausgeführte Datenbankmigrationen werden nicht automatisch rückgängig gemacht.

**Wichtig:** Das Skript muss auf dem Debian-Server im Projektverzeichnis ausgeführt werden. Der Server benötigt weiterhin GitHub-Zugriff auf das private Repository. Bei SSH-Deploy-Key oder GitHub-Token bleiben die bestehenden Git-Zugangsdaten unverändert. Die Aktualisierung wird absichtlich nicht aus der Weboberfläche heraus gestartet, da die App dafür keinen Zugriff auf Docker-Socket oder Root-Rechte erhalten soll.

Bei zukünftigen Datenbankänderungen müssen versionierte Migrationen ausgeführt werden. Das initiale SQL-Skript unter `database/init` wird vom PostgreSQL-Image nur beim Erstellen eines leeren Datenbank-Volumes ausgeführt. Änderungen an dieser Datei aktualisieren keine bereits installierte Datenbank. Lösche das Volume nicht, um ein Update zu erzwingen.

## 9. Datenbank-Backup

Im Projektverzeichnis:

```bash
bash scripts/backup.sh
```

Das Skript prüft die Compose-Konfiguration und die Erreichbarkeit von PostgreSQL, legt bei Bedarf `backups/` mit restriktiven Rechten an und erstellt ein PostgreSQL-Custom-Format-Backup. Dieses wird mit OpenPGP und AES-256 verschlüsselt (`.dump.gpg`) und erhält Dateirechte 0600. Der Installationsvorgang erzeugt dafür `BACKUP_ENCRYPTION_PASSPHRASE` in `.env`. Bewahre diese Passphrase getrennt und sicher auf; ohne sie ist das Backup nicht wiederherstellbar. Ein eigener Dateipfad muss auf `.gpg` enden:

```bash
bash scripts/backup.sh /sicherer/pfad/zeitlotse.dump.gpg
```

Backups zusätzlich außerhalb des Servers aufbewahren (beispielsweise verschlüsselt auf einem anderen System). Ein Backup auf derselben Festplatte schützt nicht vor dem Ausfall des Servers oder Datenträgers. Die `.env`-Datei separat und sicher sichern; sie enthält die zur Datenbank passenden Zugangsdaten und den Anwendungsschlüssel. `backups/` ist in Git ignoriert.

## 10. Datenbank wiederherstellen

Eine Wiederherstellung kann aktuelle Daten überschreiben. Zuerst ein aktuelles Sicherheitsbackup erstellen und den gewünschten Backup-Dateinamen prüfen.

```bash
bash scripts/backup.sh
bash scripts/restore.sh backups/zeitlotse-JJJJMMDDTHHMMSSZ.dump.gpg
```

Das Restore-Skript zeigt eine Warnung und verlangt die ausdrückliche Eingabe von `RESTORE`. Es verwendet `pg_restore --clean --if-exists`, um Datenbankobjekte aus dem gewählten Backup wiederherzustellen. Die Anwendung sollte währenddessen nicht aktiv verwendet werden. Nach der Wiederherstellung App-Logs, Health-Endpunkt und Datenbestand kontrollieren.

## 11. Domain, HTTPS und Reverse Proxy (später)

Die Erstinstallation öffnet Zeitlotse absichtlich nicht öffentlich. Es werden keine bestehenden Caddy-Konfigurationen, DNS-Einträge oder Firewallregeln verändert.

Wenn die Anwendung später über eine Domain erreichbar werden soll:

1. Zuerst den bestehenden Server und die aktuelle Caddy-Konfiguration vollständig prüfen.
2. Einen freien internen Upstream-Port und den gewünschten Hostnamen festlegen.
3. Eine eigene, isolierte Caddy-Site-Konfiguration ergänzen, ohne bestehende Sites zu überschreiben.
4. DNS auf den Server zeigen lassen und HTTPS-Zertifikat automatisiert beziehen.
5. Zugriff, TLS, Weiterleitungen und Health-Check testen.

Diese Schritte sind **nicht** Teil von `install.sh` und werden erst nach einer separaten Server-Bestandsaufnahme durchgeführt.

## 12. PWA auf iPhone oder Desktop installieren (später)

Die Anwendung besitzt bereits ein Web-App-Manifest und einen Service Worker. Die Installation als App auf iPhone, iPad oder Desktop ist erst sinnvoll, wenn Zeitlotse über eine erreichbare HTTPS-Adresse bereitgestellt wird.

- **iPhone/iPad:** Seite in Safari öffnen → Teilen → „Zum Home-Bildschirm“.
- **Android/Chromium:** Browsermenü öffnen → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.
- **Desktop:** Installationssymbol in der Adressleiste oder Browsermenü verwenden, sofern der Browser es anbietet.

Zeitbuchungen können bei fehlender Verbindung lokal in IndexedDB vorgemerkt und später idempotent synchronisiert werden. Unterstützte Browser verwenden zusätzlich die Background-Sync-API; auf iOS erfolgt die Synchronisierung, sobald die App wieder geöffnet ist und eine Verbindung besteht. Abgelehnte Buchungen bleiben zur Prüfung in der Warteschlange.

## 13. Fehlerbehebung

**Docker-Befehl nicht gefunden**

```bash
sudo systemctl status docker
sudo systemctl enable --now docker
```

**Docker Compose v2 fehlt**

Installiere das Compose-Plugin passend zu deiner vorhandenen Docker-Installation. Das Installationsskript ersetzt eine vorhandene Docker-Installation absichtlich nicht.

**Port 3180 ist belegt**

Setze einen anderen Wert für `APP_PORT` in `.env` und starte mit `docker compose up -d` neu.

**Anwendung startet nicht**

```bash
docker compose ps
docker compose logs --tail=200 app
docker compose logs --tail=200 db
docker compose config
```

**Datenbank ist nicht erreichbar**

Prüfe, ob der Datenbankcontainer gesund ist und ob `.env` unverändert die gleichen Zugangsdaten enthält, mit denen das Datenbank-Volume initialisiert wurde:

```bash
docker compose exec db pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"
```

Wenn du Zugangsdaten in `.env` änderst, werden die Zugangsdaten eines bestehenden PostgreSQL-Volumes dadurch nicht automatisch geändert.

## 14. Deinstallation

Vor der Deinstallation zuerst ein Datenbank-Backup erstellen und außerhalb des Servers sichern.

Container und Netzwerk entfernen:

```bash
docker compose down
```

Das Datenbank-Volume bleibt dabei bestehen. Wenn du Zeitlotse vollständig einschließlich aller Daten löschen möchtest, ist das eine irreversible Aktion:

```bash
docker compose down -v
```

Anschließend kann das Projektverzeichnis entfernt werden. Docker Engine wird nicht automatisch deinstalliert, da sie möglicherweise von anderen Anwendungen auf dem Server verwendet wird. Das Installationsskript entfernt oder verändert keine bestehenden Serverdienste.

## 15. Mehrere Benutzer und Datentrennung

Jede Person verwendet ein eigenes Konto mit eigener E-Mail-Adresse und eigenem Passwort. Die E-Mail-Adresse muss bestätigt werden. Arbeitszeitmodelle, Arbeitstage, Buchungen, Gleitzeitkonto, Abwesenheiten, Berufsschule und Audit-Ereignisse werden mit einer Benutzer-ID gespeichert. API-Abfragen müssen ausschließlich die ID aus der authentifizierten Sitzung verwenden; eine vom Browser übermittelte Benutzer-ID darf niemals als Berechtigungsgrundlage dienen. Ein Benutzer kann keine anderen Benutzerkonten verwalten oder deren Daten einsehen.

## 16. Verschlüsselung ruhender Daten

Die Datenbank läuft in einem nicht veröffentlichten Docker-Netzwerk und ist nicht direkt aus dem Internet erreichbar. Das schützt nicht vor einem kompromittierten Host oder einem gestohlenen Datenträger. Für echte Verschlüsselung der PostgreSQL-Daten auf dem Server muss das Host-Dateisystem bzw. der Datenträger, auf dem das Docker-Volume `zeitlotse-postgres` liegt, mit LUKS/dm-crypt verschlüsselt sein. Das kann nicht sicher nachträglich aus der Web-App aktiviert werden: Es erfordert eine geplante Serverwartung, ein geprüftes Backup, Migration des Volumes auf ein verschlüsseltes Dateisystem und einen Restore-Test. Die Anwendung nimmt diese Änderung nicht automatisch vor.

Backups werden mit OpenPGP/AES-256 verschlüsselt. `BACKUP_ENCRYPTION_PASSPHRASE` liegt in `.env` (Dateirechte 0600); eine zusätzliche Kopie muss getrennt vom Server und verschlüsselt aufbewahrt werden. Wer sowohl Server als auch `.env` erlangt, könnte damit lokale Backups entschlüsseln – deshalb ist die getrennte Schlüsselverwahrung zwingend.

## 17. Datenschutz und Betreiberpflichten

Zeitlotse stellt technische Schutzmaßnahmen bereit, garantiert aber nicht automatisch DSGVO-Konformität. Vor öffentlichem Betrieb muss der Betreiber insbesondere Verantwortlichen und Kontakt, Rechtsgrundlage, Aufbewahrungsfristen, Auftragsverarbeitungsverträge, Hosting-/E-Mail-Anbieter, Löschkonzept, Auskunfts- und Exportprozesse sowie gegebenenfalls eine Datenschutz-Folgenabschätzung prüfen und dokumentieren. Die Seite `/privacy` ist ein technischer Hinweistext und muss mit den tatsächlichen Betreiberangaben vervollständigt werden.

## 18. Sicherheits- und Betriebsgrenzen

- `.env` niemals committen, veröffentlichen oder unverschlüsselt weitergeben.
- PostgreSQL nicht öffentlich freigeben.
- Backups regelmäßig erstellen und außerhalb des Servers aufbewahren.
- Vor Updates und Migrationen ein Backup erstellen.
- Niemals das Datenbank-Volume als Update-Methode löschen.
- Keine öffentliche Erreichbarkeit ohne HTTPS und geprüfte Reverse-Proxy-Konfiguration.
- Vor Produktivbetrieb Authentifizierung, Autorisierung, Migrationen, Backup-Wiederherstellung und Sicherheitskonzept vollständig prüfen.
