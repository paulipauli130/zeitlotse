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

Das Repository ist öffentlich. Du kannst es ohne GitHub-Anmeldung klonen. Für spätere Updates ist ebenfalls kein persönlicher GitHub-Token erforderlich, solange das Repository öffentlich bleibt.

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

### Erstes Administratorkonto

Wenn das Installationsskript erfolgreich startet, zeigt es den einmaligen Admin-Einrichtungsschlüssel im Terminal an. Kopiere ihn sofort und bewahre ihn sicher auf. Der Schlüssel wird nur als SHA-256-Hash in PostgreSQL gespeichert und kann genau einmal verwendet werden. Bei einem erneuten Installationslauf wird er erneut angezeigt, solange noch kein Konto erstellt wurde.

Öffne anschließend über einen SSH-Tunnel die Anwendung:

```bash
ssh -L 3180:127.0.0.1:3180 BENUTZER@SERVER-IP
```

Rufe im Browser `http://localhost:3180/setup` auf und gib Name, E-Mail-Adresse, ein Passwort mit mindestens 12 Zeichen sowie den einmaligen Einrichtungsschlüssel ein. Das erste Konto erhält Administratorrechte und wird durch den Schlüssel bestätigt. Dafür ist noch kein SMTP erforderlich.

Melde dich anschließend unter `http://localhost:3180/login` an. Ein Assistent führt dich durch Zeitzone, E-Mail-Versand, Vorgaben für neue Konten, Nutzung (Einzelnutzung oder [Arbeitgeber](guide.md#arbeitgebermodus)) und Registrierung. Alle Werte lassen sich später unter `/admin` ändern. SMTP-Passwörter werden verschlüsselt in der Datenbank gespeichert. Danach können Passwort-Reset und E-Mail-MFA verwendet werden. Weitere Konten bleiben zunächst gesperrt; der Administrator kann die Registrierung in `/admin` ausdrücklich freischalten. Für neue Konten ist ein funktionierender SMTP-Versand erforderlich.

### SMTP für Passwort-Reset, Registrierung und E-Mail-MFA

Die Absenderadresse ist standardmäßig noreply@example.invalid. Eine E-Mail-Adresse allein reicht nicht zum Versenden. Du benötigst die SMTP-Zugangsdaten deines Mailanbieters. Trage sie in .env ein:

```dotenv
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=Zeitlotse <noreply@example.invalid>
```

Setze SMTP_SECURE=true, wenn dein Anbieter direkte TLS-Verbindungen auf Port 465 verlangt. Für STARTTLS auf Port 587 ist üblicherweise SMTP_SECURE=false richtig. Die konkreten Angaben müssen zu deinem Mailanbieter passen. Danach:

```bash
docker compose up -d
```

Die erste Admin-Einrichtung benötigt kein SMTP. SMTP kann anschließend in `/admin` hinterlegt werden. Alternativ kann es vor dem Start in `.env` gesetzt werden. Die Datenbank-Konfiguration aus `/admin` wird für ausgehende E-Mails verwendet. Speichern verlangt dein aktuelles Passwort. Authentifizierungs-URL, Passkey-RP-ID und Trusted Origins stehen dagegen nur in der `.env`.

### Authentifizierungs-URL und Passkeys

BETTER_AUTH_URL muss exakt der Origin entsprechen, unter der du die Anwendung im Browser aufrufst. Für den oben beschriebenen lokalen SSH-Tunnel ist das zunächst:

```dotenv
BETTER_AUTH_URL=http://localhost:3180
WEBAUTHN_RP_ID=localhost
```

Wenn später die Domain mit HTTPS eingerichtet wird, müssen BETTER_AUTH_URL auf die vollständige HTTPS-Adresse und WEBAUTHN_RP_ID auf den Domainnamen gesetzt werden. Danach `docker compose up -d` ausführen. Passkeys funktionieren nur bei sicheren Browser-Kontexten (HTTPS; localhost ist für lokale Tests ausgenommen).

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
| Änderungen an `.env` übernehmen | `docker compose up -d` |
| App-Logs verfolgen | `docker compose logs -f app` |
| Datenbank-Logs verfolgen | `docker compose logs -f db` |
| Ressourcen anzeigen | `docker stats zeitlotse-app zeitlotse-db` |

`docker compose restart` liest die `.env` nicht neu ein. Geänderte Werte gelten erst nach `docker compose up -d`.

**Wichtig:** `docker compose down` entfernt Container und Netzwerk, aber nicht das Datenbank-Volume. Verwende im normalen Betrieb niemals `docker compose down -v`, denn damit wird das Datenbank-Volume gelöscht.

## 8. Updates installieren

Du musst das Repository nach der Erstinstallation nicht erneut klonen und keine Konfiguration neu einrichten. Im bestehenden Projektverzeichnis genügt:

```bash
bash scripts/update.sh
```

Das Skript zeigt die neuen Commits und fragt nach, bevor es etwas ändert. Für geplante Aufrufe ohne Terminal gibt es `bash scripts/update.sh --yes`. Ablauf:

1. Prüft Branch `main`, die GitHub-Adresse, dass keine lokalen Änderungen vorliegen und mindestens 2 GB frei sind.
2. Erstellt ein verschlüsseltes Datenbank-Backup.
3. Übernimmt den neuen Stand per Fast-Forward, lädt das festgelegte PostgreSQL-Image und baut die App.
4. Wartet auf den Health-Check. Bei einem Fehler oder Abbruch kehrt es zum vorherigen Commit zurück.

Die `.env` bleibt erhalten; fehlende neue Zufallswerte werden ergänzt. Datenbankmigrationen werden beim Zurücksetzen nicht rückgängig gemacht; dafür nennt das Skript das passende Backup.

### Entwicklungsversion installieren

`bash scripts/update.sh --dev` installiert statt `main` den neuesten Stand des Branches `dev`, mit demselben Ablauf. Dieser Stand ist nicht fertig geprüft. Der lokale Branch bleibt `main`. Ein normales Update bricht danach mit einem Hinweis ab, bis `main` den installierten Stand enthält; so wird nie eine ältere Version über eine neuere Datenbank installiert.

### Update über die Weboberfläche

Administratoren können Updates auch unter **Administration → Version und Updates** starten. Dafür ist einmalig nötig:

```bash
sudo bash scripts/enable-web-update.sh
```

Das Skript richtet die systemd-Units `zeitlotse-update.path` und `zeitlotse-update.service` ein. Die App hat weiterhin keinen Zugriff auf Docker oder den Server. Sie kann nur leere Dateien in `update-bridge/request` ablegen. Der Dienst auf dem Server bemerkt das und startet `scripts/update.sh --yes`, also denselben Ablauf mit Backup, Prüfung und Rückfall. Inhalte aus der Anforderung werden nicht ausgewertet. Installiert wird der Stand von `main`, oder von `dev`, wenn zusätzlich die Datei `dev` vorhanden ist; das verlangt in der Weboberfläche eine eigene Bestätigung. Den Ordner `update-bridge/status` kann die App nur lesen.

- Voraussetzung ist ein Linux-Server mit systemd.
- Der Dienst läuft unter dem Konto, dem das Projektverzeichnis gehört, wenn es Docker nutzen darf, sonst als root.
- Protokoll: `update-bridge/status/update.log` und `journalctl -u zeitlotse-update`
- Abschalten: `sudo bash scripts/enable-web-update.sh --disable`

**Auf Update prüfen** fragt die öffentliche Liste der Änderungen bei `api.github.com` ab. Daten dieser Installation werden dabei nicht übermittelt.

## 9. Datenbank-Backup

Im Projektverzeichnis:

```bash
bash scripts/backup.sh
```

Das Skript prüft die Compose-Konfiguration und die Erreichbarkeit von PostgreSQL, legt bei Bedarf `backups/` mit restriktiven Rechten an und erstellt ein PostgreSQL-Custom-Format-Backup. Dieses wird mit OpenPGP und AES-256 verschlüsselt (`.dump.gpg`) und erhält Dateirechte 0600. Der Installationsvorgang erzeugt dafür `BACKUP_ENCRYPTION_PASSPHRASE` in `.env`. Bewahre diese Passphrase getrennt und sicher auf; ohne sie ist das Backup nicht wiederherstellbar. Ein eigener Dateipfad muss auf `.gpg` enden:

```bash
bash scripts/backup.sh /sicherer/pfad/zeitlotse.dump.gpg
```

### Automatisch jede Nacht

```bash
sudo bash scripts/enable-auto-backup.sh
```

Das Skript erstellt sofort ein Backup und richtet danach einen systemd-Timer für etwa 3:15 Uhr ein. War der Server aus, wird das Backup nachgeholt. Backups in `backups/`, die älter als 90 Tage sind, werden nach jedem erfolgreichen neuen Backup gelöscht, auch von Hand und vor Updates erstellte. Die sieben neuesten bleiben immer erhalten. Eine andere Frist trägst du in `.env` ein, zum Beispiel `BACKUP_KEEP_DAYS=30`. Dateien in anderen Ordnern bleiben unberührt.

Unter **Administration → Version und Updates** steht das letzte Backup. Fehlt es länger als 36 Stunden, erscheint dort eine Warnung. Die Ursache zeigt `journalctl -u zeitlotse-backup`. Abschalten: `sudo bash scripts/enable-auto-backup.sh --disable`.

Warnt das Skript, dass der Dienst als root läuft, das Verzeichnis aber einem anderen Konto gehört: Wer in dieses Konto gelangt, könnte die Skripte ändern und damit den ganzen Server übernehmen. Die Warnung nennt den Befehl, der das Verzeichnis root übergibt. Danach verwaltest du Zeitlotse mit `sudo`, zum Beispiel `sudo bash scripts/update.sh`. Dasselbe gilt für `scripts/enable-web-update.sh`.

### Kopien außerhalb des Servers

Backups zusätzlich außerhalb des Servers aufbewahren (beispielsweise verschlüsselt auf einem anderen System). Ein Backup auf derselben Festplatte schützt nicht vor dem Ausfall des Servers oder Datenträgers. Die `.env`-Datei separat und sicher sichern; sie enthält die zur Datenbank passenden Zugangsdaten und den Anwendungsschlüssel. `backups/` ist in Git ignoriert.

## 10. Datenbank wiederherstellen

Eine Wiederherstellung kann aktuelle Daten überschreiben. Zuerst ein aktuelles Sicherheitsbackup erstellen und den gewünschten Backup-Dateinamen prüfen.

```bash
bash scripts/backup.sh
bash scripts/restore.sh backups/zeitlotse-JJJJMMDDTHHMMSSZ.dump.gpg
```

Das Skript verlangt die Eingabe von `RESTORE` (oder `--yes` ohne Terminal) und arbeitet so:

1. Das Backup wird entschlüsselt und vollständig in eine **neue** Datenbank eingelesen. Scheitert das, bleibt die bisherige Datenbank unverändert.
2. Die App wird kurz gestoppt. Alle Anmeldungen aus dem Backup werden entfernt, und Konten, die heute gesperrt sind, bleiben gesperrt. Danach werden die Datenbanken per Umbenennung getauscht.
3. App und Migrationen starten neu; ältere Backups erhalten dabei das aktuelle Schema.
4. Wird die App nicht gesund, wechselt das Skript automatisch zur bisherigen Datenbank zurück.

Passwörter, Passkeys und Administratorrechte gelten danach wieder wie zum Zeitpunkt des Backups. Seitdem gelöschte Konten sind wieder da; lösche sie erneut. Hat jemand sein Passwort wegen eines Missbrauchs geändert, muss das ebenfalls wiederholt werden.

Der vorherige Stand bleibt als `zeitlotse_before_…` erhalten. Die App kann ihn nicht lesen. Das Skript nennt den Befehl zum Löschen, sobald du das Ergebnis geprüft hast.

## 11. Domain, HTTPS und Reverse Proxy (später)

Die Erstinstallation öffnet Zeitlotse absichtlich nicht öffentlich. Es werden keine bestehenden Caddy-Konfigurationen, DNS-Einträge oder Firewallregeln verändert.

Wenn die Anwendung später über eine Domain erreichbar werden soll:

1. Zuerst den bestehenden Server und die aktuelle Caddy-Konfiguration vollständig prüfen.
2. Einen freien internen Upstream-Port und den gewünschten Hostnamen festlegen.
3. Eine eigene, isolierte Caddy-Site-Konfiguration ergänzen, ohne bestehende Sites zu überschreiben.
4. DNS auf den Server zeigen lassen und HTTPS-Zertifikat automatisiert beziehen.
5. Zugriff, TLS, Weiterleitungen und Health-Check testen.

Diese Schritte sind **nicht** Teil von `install.sh` und werden erst nach einer separaten Server-Bestandsaufnahme durchgeführt.

### Client-IP hinter dem Reverse Proxy

Anmeldeversuche werden pro IP-Adresse und zusätzlich pro Konto begrenzt. Für die Begrenzung pro IP muss der Proxy die echte Client-IP weitergeben:

| Aufbau | Einstellung in `.env` |
|---|---|
| Caddy direkt am Internet | Keine. Caddy setzt `X-Forwarded-For` selbst und verwirft gefälschte Werte. |
| Cloudflare → Caddy | `CLIENT_IP_HEADER=cf-connecting-ip`. Der Server darf dann nur von Cloudflare erreichbar sein, sonst ist der Header fälschbar. |
| Mehrere eigene Proxys | `TRUSTED_PROXIES` mit deren IPs oder CIDR-Bereichen, kommagetrennt. |

Danach `docker compose up -d` ausführen.

Zeitlotse sendet HSTS nur für den eigenen Host. `includeSubDomains` und `preload` betreffen die ganze Domain; ergänze sie bei Bedarf bewusst im Reverse Proxy.

## 12. PWA auf iPhone oder Desktop installieren (später)

Die Anwendung besitzt bereits ein Web-App-Manifest und einen Service Worker. Die Installation als App auf iPhone, iPad oder Desktop ist erst sinnvoll, wenn Zeitlotse über eine erreichbare HTTPS-Adresse bereitgestellt wird.

Am einfachsten geht es über **Einstellungen → Zeitlotse als App → Zum Startbildschirm hinzufügen**. Von Hand:

- **iPhone/iPad:** Seite in Safari öffnen → Teilen → „Zum Home-Bildschirm“.
- **Android/Chromium:** Browsermenü öffnen → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.
- **Desktop:** Installationssymbol in der Adressleiste oder Browsermenü verwenden, sofern der Browser es anbietet.

Unter Android sowie in Chrome und Edge am Computer bringt die installierte App die Shortcuts **Kommen** und **Gehen** mit (langes Drücken oder Rechtsklick auf das Symbol). Auf dem Server ist dafür nichts einzurichten. iOS unterstützt sie für Web-Apps nicht; die Alternative steht im [Benutzerhandbuch](guide.md#kommen-und-gehen-vom-startbildschirm-app-shortcuts).

Zeitbuchungen können bei fehlender Verbindung lokal in IndexedDB vorgemerkt und später idempotent synchronisiert werden. Unterstützte Browser verwenden zusätzlich die Background-Sync-API; auf iOS erfolgt die Synchronisierung, sobald die App wieder geöffnet ist und eine Verbindung besteht. Abgelehnte Buchungen bleiben zur Prüfung in der Warteschlange.

## 13. Fehlerbehebung

Alle folgenden Befehle im Verzeichnis `zeitlotse` ausführen. Bei Problemen zuerst den Ist-Zustand prüfen:

```bash
docker compose ps -a
docker compose config --quiet
docker compose logs --tail=200 app
docker compose logs --tail=200 db
curl -i http://127.0.0.1:3180/api/health
```

Wenn in `.env` ein anderer `APP_PORT` gesetzt ist, ersetze `3180` in der Health-URL durch diesen Port. Poste Logs niemals ungeprüft öffentlich: Sie können interne Hostnamen, E-Mail-Adressen oder andere Betriebsinformationen enthalten. Zugangsdaten und Secrets dürfen nicht weitergegeben werden.

### Installationsskript bricht ab oder Docker fehlt

Das Skript kann Docker automatisch nur auf Debian installieren, wenn der Docker-Befehl noch nicht vorhanden ist. Auf anderen Distributionen musst du Docker Engine und Compose v2 vorher passend zur Distribution installieren.

Prüfe bei Debian:

```bash
cat /etc/os-release
command -v docker
sudo systemctl status docker
```

Wenn Docker installiert, aber gestoppt ist:

```bash
sudo systemctl enable --now docker
docker info
docker compose version
```

Danach `bash install.sh` erneut ausführen. Das Skript überschreibt eine vorhandene Docker-Installation nicht.

### „Permission denied“ beim Zugriff auf den Docker-Daemon

Prüfe, ob der Dienst läuft und ob der aktuelle Benutzer Zugriff hat:

```bash
sudo systemctl status docker
sudo docker info
```

Wenn `sudo docker info` funktioniert, der Aufruf ohne `sudo` aber nicht, fehlen dem Benutzer die Docker-Berechtigungen. Führe die Installation mit Root-Rechten bzw. über `sudo` aus. Die Mitgliedschaft in der Gruppe `docker` ist weitreichend und praktisch mit Root-Rechten gleichzusetzen; füge Benutzer daher nicht unüberlegt hinzu.

### „Docker Compose v2 fehlt“

Zeitlotse benötigt das Compose-v2-Unterkommando:

```bash
docker compose version
```

Es muss eine Ausgabe mit einer Compose-Version erscheinen. Wenn Docker bereits installiert ist, aber dieses Plugin fehlt, installiert das Zeitlotse-Skript es absichtlich nicht automatisch nach. Installiere das Compose-Plugin passend zu deiner bestehenden Docker-Installation und starte den Installationsvorgang danach erneut.

### Repository kann nicht geklont werden

Das Repository ist öffentlich, ein GitHub-Konto ist zum Klonen nicht nötig. Prüfe Internetzugang, DNS und Schreibweise der Adresse.

```bash
git ls-remote https://github.com/paulipauli130/zeitlotse.git
```

Bei SSH-Zugriff stattdessen die konfigurierte SSH-Remote verwenden und den SSH-Key testen. Zugangstoken niemals in die Remote-URL eintragen, in Shell-Verläufen speichern oder in Support-Ausgaben veröffentlichen.

### Port 3180 ist belegt oder die Seite ist nicht erreichbar

Prüfe, welcher Prozess den Port belegt:

```bash
sudo ss -ltnp 'sport = :3180'
```

Ändere bei Bedarf in `.env` beispielsweise auf:

```dotenv
APP_PORT=3181
```

Dann:

```bash
docker compose up -d
curl -i http://127.0.0.1:3181/api/health
```

Zeitlotse veröffentlicht den Port ausschließlich auf `127.0.0.1`. Für den Zugriff vom eigenen Rechner brauchst du den SSH-Tunnel mit demselben Port, zum Beispiel `ssh -L 3181:127.0.0.1:3181 BENUTZER@SERVER-IP`. PostgreSQL hat absichtlich keinen veröffentlichten Host-Port.

### App-Container startet nicht oder liefert HTTP-Fehler

Prüfe Konfiguration, Status und App-Logs:

```bash
docker compose config
docker compose ps -a
docker compose logs --tail=200 app
```

Wenn du gerade den Quellcode aktualisiert hast, prüfe zusätzlich den Build. Ein erneuter Build kann so gestartet werden:

```bash
docker compose up -d --build
```

Wenn das Problem bleibt, notiere die erste konkrete Fehlermeldung aus den App-Logs sowie den Zeitpunkt des Fehlers. Nicht wiederholt Container oder Volumes löschen – das behebt keine fehlerhafte Konfiguration und kann Daten gefährden.

### Health-Endpunkt meldet `degraded` oder Datenbank ist nicht erreichbar

Der Health-Endpunkt prüft auch die Datenbankverbindung. Bei `503` oder `database: unavailable`:

```bash
docker compose ps -a
docker compose logs --tail=200 db
docker compose exec db sh -lc 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Prüfe, ob der Datenbankcontainer `healthy` ist und ob `POSTGRES_DB`, `POSTGRES_USER` und `POSTGRES_PASSWORD` in `.env` noch zu dem bestehenden Datenbank-Volume passen. Das Ändern der Variablen in `.env` ändert nicht automatisch Benutzername oder Passwort innerhalb einer bereits initialisierten PostgreSQL-Datenbank. Setze das Datenbank-Volume nicht zurück, um einen Verbindungsfehler zu umgehen.

### Datenbankmigration schlägt fehl

Der einmalige Dienst `migrate` führt vor jedem App-Start die versionierten SQL-Migrationen aus. Prüfe:

```bash
docker compose logs --tail=200 migrate
docker compose logs --tail=200 db
```

Jede bereits angewendete Migration ist über ihren Dateinamen und SHA-256-Prüfsumme registriert. Wurde eine bereits angewendete SQL-Datei nachträglich geändert, stoppt der Migrationsprozess absichtlich. Bearbeite diese Datei nicht zurück und lösche nicht die Tabelle `schema_migrations`. Lege stattdessen eine neue, aufsteigend nummerierte Migration an. Vor Schemaänderungen und jedem Produktivupdate ist ein Backup anzulegen.

### Ersteinrichtung oder Registrierung ist nicht möglich

Die erste Kontoerstellung erfordert:
- eine erreichbare und initialisierte Datenbank,
- den einmaligen Admin-Einrichtungsschlüssel aus der Ausgabe von `install.sh`,
- ein Passwort mit mindestens 12 Zeichen.

SMTP ist für das erste Admin-Konto nicht erforderlich. Der Schlüssel wird in der Datenbank nur als Hash gespeichert und nach erfolgreicher Kontoerstellung verbraucht. Ist bereits ein Konto vorhanden, ist `/setup` geschlossen. Weitere Konten können nur angelegt werden, wenn der Administrator die Registrierung in `/admin` freischaltet und SMTP korrekt konfiguriert ist.

### Bestätigungs-, Reset- oder MFA-E-Mail kommt nicht an

Prüfe die SMTP-Werte unter `/admin` und die Logs. Dort gespeicherte Werte haben Vorrang vor `.env`:

```bash
docker compose logs --tail=200 app
```

- Port 587 mit STARTTLS verwendet üblicherweise `SMTP_SECURE=false`.
- Port 465 mit direktem TLS verwendet üblicherweise `SMTP_SECURE=true`.
- Host, Port, Benutzername und Passwort müssen exakt zu deinem Mailanbieter passen.
- STARTTLS ist Pflicht. Bietet der Server kein TLS an, wird nichts versendet. Nur für ein Mail-Relay auf demselben Host gibt es `SMTP_ALLOW_PLAINTEXT=true` in `.env`.
- `SMTP_FROM` muss eine vom Mailanbieter erlaubte Absenderadresse sein.
- Spam-/Junk-Ordner und eventuelle Versandbeschränkungen des Anbieters prüfen.

Nach Änderungen an `.env`:

```bash
docker compose up -d
```

Ein vorhandenes Postfach oder eine Absenderadresse allein stellt noch keine SMTP-Verbindung her.

### Anmeldung, Cookies oder Passkeys funktionieren nach Domainwechsel nicht

Prüfe die zusammengehörigen Werte in `.env`:

```dotenv
BETTER_AUTH_URL=https://zeit.example.de
WEBAUTHN_RP_ID=zeit.example.de
TRUSTED_ORIGINS=
```

`BETTER_AUTH_URL` muss der exakten Origin entsprechen, die im Browser verwendet wird (Schema, Host und gegebenenfalls Port). `WEBAUTHN_RP_ID` ist nur der Hostname, nicht die vollständige URL. Passkeys benötigen HTTPS; `localhost` ist für lokale Tests ausgenommen. Alte Passkeys können nach einem Wechsel der Domain nicht automatisch für eine andere RP-ID verwendet werden.

Diese drei Werte gelten ausschließlich aus der `.env`; `/admin` zeigt sie nur an. Hast du sie in einer älteren Version unter `/admin` geändert, bleibt der dort gespeicherte Wert aktiv, bis du den Eintrag in der `.env` änderst. Darauf weist eine Warnung im App-Log hin.

Nach Änderungen `docker compose up -d` ausführen. Öffne anschließend die Anwendung über genau die konfigurierte Domain und prüfe, ob Proxy und HTTPS korrekt funktionieren.

### API meldet „Ungültiger Request-Ursprung“ (HTTP 403)

Die Origin des Browser-Requests ist nicht in der erlaubten Liste. Setze `BETTER_AUTH_URL` auf die öffentliche Origin und ergänze weitere tatsächlich verwendete Origins bei Bedarf kommasepariert in `TRUSTED_ORIGINS`, zum Beispiel:

```dotenv
BETTER_AUTH_URL=https://zeit.example.de
TRUSTED_ORIGINS=https://zeit.example.de
```

Verwende nur Origins mit Schema und Host, keine Pfade. Führe danach `docker compose up -d` aus. Trage keine fremden oder nicht benötigten Domains ein.

### Offline-Buchungen werden nicht synchronisiert

Die Offline-Warteschlange liegt lokal im Browserprofil des Geräts, auf dem die Buchungen erstellt wurden. Stelle auf diesem Gerät die Verbindung wieder her, öffne Zeitlotse erneut und melde dich bei Bedarf wieder an. Kontrolliere die angezeigte Synchronisationsmeldung und danach den Buchungsverlauf.

Wenn eine Buchung vom Server abgelehnt wird, bleibt sie zur Prüfung in der Warteschlange. Mögliche Gründe sind eine Zeitüberschneidung, falsche zeitliche Reihenfolge, ein bereits abgeschlossener Arbeitstag oder ein fehlender Login. Prüfe die Meldung, bevor du Buchungen erneut manuell einträgst, damit keine Doppelbuchung entsteht. Browserdaten/Website-Speicher nicht löschen, solange dort noch ungesendete Aktionen liegen.

### Tagesabschluss oder manuelle Buchung wird abgelehnt

Beim Tagesabschluss darf kein Arbeits- oder Pausenintervall mehr offen sein. Beende zuerst die Arbeitszeit und eine eventuell laufende Pause. Ein bereits abgeschlossener Tag kann nicht erneut abgeschlossen werden.

Für manuelle Buchungen müssen Beginn und Ende auf volle Minuten fallen, das Ende nach dem Beginn und in der Vergangenheit liegen. Eine Pause muss vollständig innerhalb einer bereits erfassten Arbeitszeit liegen. Überschneidungen sind nicht zulässig. Manuelle Nachträge können nur an noch offenen Tagen gespeichert werden. Für abgeschlossene Tage gibt es stattdessen die Gleitzeitkorrektur in den Auswertungen.

### Abwesenheit oder Berufsschultag lässt sich nicht speichern oder ändern

Fehlt eine Art wie Freistellung oder Bereitschaft im Kalender, ist sie unter **Einstellungen → Vorlagen im Kalender** abgewählt.

Prüfe, ob am Datum bereits eine andere bestätigte Abwesenheit oder ein Berufsschuleintrag existiert. Abwesenheitszeiträume müssen chronologisch stimmen. Wiederkehrende Berufsschulvorlagen dürfen sich für denselben Wochentag nicht überschneiden.

Ein abgeschlossener Tag ist für Änderungen über die Verwaltungsbereiche gesperrt. Korrigiere in diesem Fall bei Bedarf den Journal-Saldo über **Auswertungen → Korrigieren**. Die Korrektur benötigt eine Begründung.

### Gleitzeitsaldo weicht von deiner Erwartung ab

Kontrolliere in dieser Reihenfolge:
1. Zeitzone im Profil.
2. Arbeitszeitmodell und dessen Gültigkeitszeitraum für den betreffenden Tag.
3. Arbeits- und Pausenintervalle sowie manuelle Nachträge.
4. Abwesenheits- oder Berufsschulgutschriften.
5. Ob der Tag bereits abgeschlossen wurde.

Die Jahresübersicht enthält nur Buchungen, die zu einem Tag gehören; Startsaldo und Anpassungen des Gleitzeitkontos stehen dort nur im Gesamtsaldo.

Der voraussichtliche Feierabend auf der Übersicht ist eine Prognose und bucht nichts. Fehlt er trotz laufender Arbeitszeit, gibt es für heute kein Arbeitszeitmodell, keine offene Sollzeit oder das Soll läge erst nach Mitternacht.

Laufende Arbeitszeit wird live angezeigt, ist aber noch nicht endgültig in das Journal übernommen. Ob die Auswertung Stunden und Minuten oder Dezimalstunden zeigt, legt jede Person unter **Einstellungen → Stundenanzeige** fest.

### Update-Skript bricht ab

Das Update muss im ursprünglichen Projektverzeichnis, auf `main` und mit einem sauberen Git-Arbeitsverzeichnis laufen. Es benötigt GitHub-Zugriff, Docker und Compose v2. Prüfe die konkrete Fehlermeldung sowie:

```bash
git status --short --branch
git remote -v
docker compose ps
docker compose logs --tail=200 app
```

Das Skript erstellt vor dem Update ein verschlüsseltes PostgreSQL-Backup. Bei Build- oder Health-Fehlern setzt es den Anwendungscode auf den vorherigen Commit zurück und prüft, ob dieser wieder läuft. Wurde ein Update hart unterbrochen, setzt der nächste Aufruf es fort. Bereits ausgeführte Datenbankmigrationen werden dabei nicht automatisch rückgängig gemacht. Sichere das Backup und die Logs, bevor du weitere Versuche unternimmst.

### Backup kann nicht entschlüsselt oder wiederhergestellt werden

Prüfe:
- Ist es die richtige Datei mit der Endung `.dump.gpg`?
- Ist die Datei vollständig übertragen worden?
- Ist die ursprüngliche `BACKUP_ENCRYPTION_PASSPHRASE` aus der gesicherten `.env` verfügbar?
- Ist GnuPG installiert?

Die Passphrase lässt sich nicht aus der Backup-Datei rekonstruieren. Ohne sie kann das Backup nicht entschlüsselt werden. Der bisherige Stand bleibt bei einer Wiederherstellung als eigene Datenbank erhalten. Das Restore-Skript verlangt zur Bestätigung die Eingabe `RESTORE`.

### Problem bleibt bestehen

Sammle für eine gezielte Analyse die Ausgabe von `docker compose ps -a`, den relevanten Ausschnitt aus `docker compose logs --tail=200 app` und – falls Datenbankprobleme vorliegen – die entsprechenden DB-Logs. Entferne vorher Passwörter, Tokens, private E-Mail-Adressen und andere vertrauliche Werte. Führe keine destruktiven Befehle wie `docker compose down -v` aus, solange kein geprüftes und extern gesichertes Backup existiert.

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

### Konto löschen

Jede Person löscht ihr Konto selbst unter **Einstellungen → Konto löschen**, Administratoren löschen andere Konten in der Nutzerverwaltung. Im Arbeitgebermodus löschen nur Administratoren die Konten von Mitarbeitenden; dabei verschwindet auch das Zugriffsprotokoll. Prüfe vorher deine Aufbewahrungspflichten und sichere die Nachweise. Ist beides nicht möglich, entfernt der Betreiber ein Konto mit allen zugehörigen Daten unwiderruflich über die Datenbank. Vorher ein Backup erstellen und die Adresse genau prüfen:

```bash
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "DELETE FROM app_users WHERE email = '"'"'person@example.de'"'"' RETURNING email"'
```

Einzelne Journalbuchungen lassen sich weiterhin nicht löschen. In älteren Backups bleiben die Daten bis zu deren Löschung enthalten.

## 16. Verschlüsselung ruhender Daten

Die Datenbank läuft in einem nicht veröffentlichten Docker-Netzwerk und ist nicht direkt aus dem Internet erreichbar. Das schützt nicht vor einem kompromittierten Host oder einem gestohlenen Datenträger. Für echte Verschlüsselung der PostgreSQL-Daten auf dem Server muss das Host-Dateisystem bzw. der Datenträger, auf dem das Docker-Volume `zeitlotse-postgres` liegt, mit LUKS/dm-crypt verschlüsselt sein. Das kann nicht sicher nachträglich aus der Web-App aktiviert werden: Es erfordert eine geplante Serverwartung, ein geprüftes Backup, Migration des Volumes auf ein verschlüsseltes Dateisystem und einen Restore-Test. Die Anwendung nimmt diese Änderung nicht automatisch vor.

Backups werden mit OpenPGP/AES-256 verschlüsselt. `BACKUP_ENCRYPTION_PASSPHRASE` liegt in `.env` (Dateirechte 0600); eine zusätzliche Kopie muss getrennt vom Server und verschlüsselt aufbewahrt werden. Wer sowohl Server als auch `.env` erlangt, könnte damit lokale Backups entschlüsseln – deshalb ist die getrennte Schlüsselverwahrung zwingend.

## 17. Datenschutz und Betreiberpflichten

Zeitlotse stellt technische Schutzmaßnahmen bereit, garantiert aber nicht automatisch DSGVO-Konformität. Vor öffentlichem Betrieb muss der Betreiber insbesondere Verantwortlichen und Kontakt, Rechtsgrundlage, Aufbewahrungsfristen, Auftragsverarbeitungsverträge, Hosting-/E-Mail-Anbieter, Löschkonzept, Auskunfts- und Exportprozesse sowie gegebenenfalls eine Datenschutz-Folgenabschätzung prüfen und dokumentieren. Die Seite `/privacy` beschreibt die technische Verarbeitung. Die Betreiberangaben trägst du unter **Administration → Angaben für die Datenschutzseite** ein; ob der Text insgesamt ausreicht, muss rechtlich geprüft werden. Für den Arbeitgebermodus gelten weitere [offene rechtliche Punkte](architecture.md#offene-rechtliche-punkte). Ihre Daten laden Nutzer selbst als JSON-Datei herunter (**Einstellungen → Datenschutz und Datenexport**), du musst dafür nichts einrichten.

## 18. Sicherheits- und Betriebsgrenzen

- `.env` niemals committen, veröffentlichen oder unverschlüsselt weitergeben.
- PostgreSQL nicht öffentlich freigeben. Die App nutzt die eingeschränkte Rolle `zeitlotse_app` (`APP_DB_PASSWORD`); nur Migrationen laufen mit Eigentümerrechten.
- Backups regelmäßig erstellen und außerhalb des Servers aufbewahren.
- Vor Updates und Migrationen ein Backup erstellen.
- Niemals das Datenbank-Volume als Update-Methode löschen.
- Keine öffentliche Erreichbarkeit ohne HTTPS und geprüfte Reverse-Proxy-Konfiguration.
- Vor Produktivbetrieb Authentifizierung, Autorisierung, Migrationen, Backup-Wiederherstellung und Sicherheitskonzept vollständig prüfen.
