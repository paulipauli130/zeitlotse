# Fehlerdiagnose und Supportbericht

Zeitlotse enthält eine integrierte Diagnosefunktion. Öffne nach einem Fehler **Fehlerbericht** in der Hauptnavigation oder direkt `/diagnostics`.

## Fehlerbericht erstellen

1. Reproduziere den Fehler möglichst einmal, ohne weitere Buchungen auszulösen.
2. Öffne `/diagnostics`.
3. Warte, bis App- und Datenbankstatus geprüft wurden.
4. Wähle **Fehlerbericht herunterladen**.
5. Prüfe die JSON-Datei vor dem Weitergeben und hänge sie an das GitHub-Issue oder die Supportanfrage an.

Der Export enthält:
- App-Version und technische Laufzeitinformationen;
- Browser, Sprache, Zeitzone, Viewport und Netzwerkstatus;
- fehlgeschlagene API-Aufrufe mit Methode, Pfad, HTTP-Status, Dauer und – soweit vorhanden – Request-ID;
- erfasste JavaScript-Fehler und unbehandelte Promise-Rejections samt Stacktrace;
- zuletzt protokollierte Serverfehler des angemeldeten Benutzerkontos aus dem laufenden App-Prozess;
- Status der App- und Datenbankverbindung.

## Datenschutz

Der Diagnoseexport enthält absichtlich keine Arbeitszeitbuchungen, Pausen, Salden, Notizen, Namen, E-Mail-Adressen, Request-Bodies, Cookies, Passwörter, Tokens, Datenbankinhalte oder Verbindungszeichenfolgen. Typische E-Mail-Adressen und Zugangsdatenmuster werden zusätzlich aus Fehlertexten entfernt.

Browserereignisse werden lokal im Browser (localStorage) gespeichert und nicht automatisch an den Server übertragen. Serverseitige Diagnoseereignisse liegen nur im Arbeitsspeicher des App-Prozesses und werden nach Benutzerkonto getrennt abgefragt. Ein Neustart des App-Containers löscht diesen flüchtigen Serverpuffer. Die normalen Docker-Logs bleiben davon unabhängig.

Prüfe den Bericht vor dem Teilen trotzdem selbst. Browser- und Server-Stacktraces können technische Pfade oder andere Umgebungsdetails enthalten.

## Zusätzliche Docker-Logs

Wenn der Fehlerbericht auf einen Serverfehler oder eine fehlende Request-ID hinweist, sichere zusätzlich die App-Logs direkt auf dem Server:

```bash
cd /opt/zeitlotse
docker compose logs --no-color --since=2h app > zeitlotse-app-logs.txt
```

Wenn die Datenbank betroffen sein könnte:

```bash
docker compose logs --no-color --since=2h db > zeitlotse-db-logs.txt
```

Vor dem Teilen Logs auf Zugangsdaten, E-Mail-Adressen, Tokens, interne Hostnamen und personenbezogene Daten prüfen und diese redigieren. Niemals `.env`, Datenbank-Dumps oder Backup-Dateien an einen Fehlerbericht anhängen.

## Technische Grenzen

Der Serverpuffer ist pro Node.js-Prozess und auf die letzten Ereignisse begrenzt. Er ist nicht persistent und übersteht keinen Container-Neustart. Bei mehreren App-Instanzen sind die Ereignisse nicht instanzübergreifend zusammengeführt. Für vollständige Langzeitbeobachtung sind zentrale, zugriffsgeschützte Serverlogs erforderlich.
