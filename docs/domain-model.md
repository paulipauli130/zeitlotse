# Fachliches Domänenmodell

## Zeitrepräsentation
- Persistierte Dauerwerte sind Integer-Minuten. Dezimalstunden sind ausschließlich Anzeige-/Exportwerte.
- Beispiel: 08:15 Dauer = 495 Minuten = 8,25 Dezimalstunden.
- Zeitpunkte werden als eindeutige UTC-Instants gespeichert. Die fachliche Tageszuordnung nutzt eine explizite IANA-Zeitzone.
- Keine Gleitkomma-Arithmetik für Zeitdauern; Rundungsregeln müssen explizit definiert und getestet werden.

## Zentrale Entitäten

### User
Besitzer des persönlichen Arbeitszeitkontos und seiner Einstellungen.

### WorkSchedule
Arbeitszeitmodell mit Gültigkeitszeitraum, täglicher Sollzeit je Wochentag, Pausenregeln und Zeitzone. Historische Tage referenzieren das damals gültige Modell oder einen Snapshot der angewandten Sollzeit.

### Workday
Lokaler Kalendertag mit Status (offen/abgeschlossen), Sollzeit-Snapshot und aggregierten Ergebnissen. Pro Benutzer und lokalem Datum höchstens ein Datensatz.

### TimeEntry
Zeitintervall mit Typ (Arbeit, manuelle Pause, Berufsschule, Urlaub, Krankheit, Feiertag), Start/Ende, Quelle und Status. Offene Intervalle besitzen kein Ende. Überlappungen werden validiert.

### LedgerEntry
Unveränderlicher Buchungssatz für abgeschlossene Tagesdifferenzen und Gutschriften. Korrekturen erfolgen über referenzierte Gegen-/Korrekturbuchungen; abgeschlossene Buchungen werden nicht still überschrieben.

### Absence und SchoolDay
Abwesenheiten besitzen Typ, Zeitraum und optionalen Teil-Tagesanteil. Berufsschule ist eine eigenständige Zeitart und schreibt standardmäßig 480 Minuten gut. Zusatzunterricht ändert diese Gutschrift nicht; ausgefallener Unterricht wird nicht gutgeschrieben.

### AuditEvent
Protokolliert relevante Änderungen mit Akteur, Aktion, Objekt, Zeitpunkt und Änderungsgrund. Keine Passwörter, Tokens oder unnötigen sensiblen Inhalte protokollieren.

## Verbindliche Berechnungsregeln
1. Arbeitsdauer ist die Summe gültiger Arbeitsintervalle minus anrechenbarer Pausen.
2. Automatische und manuelle Pausen laufen durch dieselbe zentrale Berechnungslogik; ein Zeitraum darf nie doppelt abgezogen werden.
3. Offene Intervalle werden für die Live-Anzeige bis jetzt berechnet, gehören aber nicht zum abgeschlossenen Konto.
4. Beim Tagesabschluss werden Sollzeit, Istzeit, Differenz und Gutschriften atomar festgeschrieben.
5. Tagesdifferenz in Minuten = anrechenbare Istzeit minus Sollzeit.
6. Urlaub, Krankheit und Feiertage schreiben die für den Tag gültige Sollzeit gut, sofern keine abweichende Regel definiert ist.
7. Berufsschule schreibt standardmäßig 480 Minuten gut, unabhängig von Zusatzunterricht; Ausfall schreibt 0 Minuten gut.
8. Jede Gutschrift erhält einen eindeutigen fachlichen Schlüssel, damit Wiederholungen keine Doppelbuchung erzeugen.
9. Intervalle über Mitternacht werden anhand lokaler Kalendertage fachlich korrekt zugeordnet.
10. DST-Tage können 23 oder 25 Stunden haben. Dauerberechnung erfolgt aus Zeitinstants; Sollzeit bleibt eine lokale Kalender-/Arbeitszeitregel.

## Tagesabschluss und Korrekturen
- Vor Tagesabschluss gelten reguläre Bearbeitungs- und Validierungsregeln.
- Nach Tagesabschluss werden Änderungen als Korrektur mit Grund und Auditspur verarbeitet.
- Tagesabschluss muss transaktional und idempotent sein.
- Wiederholte Requests (Doppeltippen oder Offline-Synchronisation) dürfen keine doppelten Einträge oder Ledger-Buchungen erzeugen.
- Offene Intervalle, Überlappungen oder fehlende Sollzeitkonfiguration müssen klar behandelt werden.

## Vor Produktivsetzung zu spezifizieren
Konkrete Pausenregel(n), Rundung, Schicht-/Nachtarbeitszuordnung, Feiertage je Bundesland, halbe Urlaubstage, untertägige Krankheit, mehrtägige Intervalle, Zeitzonenwechsel, Export und Aufbewahrung.
