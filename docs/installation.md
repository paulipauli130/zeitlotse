# Installationsanleitung – Zeitlotse auf Debian

Diese Anleitung beschreibt die Installation auf einem eigenen Debian-Server. Zeitlotse läuft in separaten Docker-Containern. Die Anwendung und PostgreSQL werden automatisch eingerichtet; PostgreSQL wird nicht an einen öffentlichen Host-Port gebunden.

> **Entwicklungsstand:** Zeitlotse befindet sich noch in aktiver Entwicklung. Das Installationsskript stellt die Container-Infrastruktur und das Datenbankschema bereit. Anmeldung, produktive Zeiterfassung und alle fachlichen Funktionen sind noch nicht vollständig fertig. Noch keine produktive Arbeitszeiterfassung damit führen.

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

Vor jedem Update ein Backup erstellen (siehe Abschnitt 9). Danach:

```bash
cd zeitlotse
git pull --ff-only
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

Bei zukünftigen Datenbankänderungen müssen versionierte Migrationen ausgeführt werden. Das initiale SQL-Skript unter `database/init` wird vom PostgreSQL-Image nur beim Erstellen eines leeren Datenbank-Volumes ausgeführt. Änderungen an dieser Datei aktualisieren keine bereits installierte Datenbank. Lösche das Volume nicht, um ein Update zu erzwingen.

## 9. Datenbank-Backup

Ein komprimiertes SQL-Backup lässt sich direkt mit PostgreSQL erstellen:

```bash
mkdir -p backups
chmod 700 backups
BACKUP="backups/zeitlotse-$(date +%Y%m%d-%H%M%S).sql.gz"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' | gzip > "$BACKUP"
chmod 600 "$BACKUP"
echo "Backup erstellt: $BACKUP"
```

Prüfe, dass die Datei existiert und nicht leer ist:

```bash
ls -lh backups/
gzip -t "$BACKUP"
```

Bewahre Backups zusätzlich außerhalb des Servers auf (beispielsweise verschlüsselt auf einem anderen System). Ein Backup auf derselben Festplatte schützt nicht vor dem Ausfall des Servers oder Datenträgers. Die `.env`-Datei separat und sicher sichern; sie enthält die zur Datenbank passenden Zugangsdaten und den Anwendungsschlüssel.

## 10. Datenbank wiederherstellen

Eine Wiederherstellung überschreibt Daten und sollte nur nach Prüfung des richtigen Backups erfolgen. Zuerst eine Sicherheitskopie des aktuellen Zustands erstellen. Danach den gewünschten Backup-Dateinamen einsetzen:

```bash
BACKUP="backups/zeitlotse-JJJJMMTT-HHMMSS.sql.gz"
gzip -t "$BACKUP"
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' < <(gzip -dc "$BACKUP")
```

Dieses einfache SQL-Importverfahren eignet sich für ein leeres bzw. passend vorbereitetes Datenbankschema. Es ist kein automatisches Überschreiben einer bestehenden Datenbank: Bei bereits vorhandenen Tabellen können Konflikte auftreten. Eine sichere, automatisierte Restore-Routine mit Wartungsmodus und getesteter Rücksicherung wird vor einem Produktivbetrieb ergänzt.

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

Die Offline-Fallback-Seite ist noch keine vollständige Offline-Zeiterfassung. Zeitbuchungen werden aktuell nicht offline gespeichert oder synchronisiert.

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

## 15. Sicherheits- und Betriebsgrenzen

- `.env` niemals committen, veröffentlichen oder unverschlüsselt weitergeben.
- PostgreSQL nicht öffentlich freigeben.
- Backups regelmäßig erstellen und außerhalb des Servers aufbewahren.
- Vor Updates und Migrationen ein Backup erstellen.
- Niemals das Datenbank-Volume als Update-Methode löschen.
- Keine öffentliche Erreichbarkeit ohne HTTPS und geprüfte Reverse-Proxy-Konfiguration.
- Vor Produktivbetrieb Authentifizierung, Autorisierung, Migrationen, Backup-Wiederherstellung und Sicherheitskonzept vollständig prüfen.
