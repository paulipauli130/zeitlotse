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
Arbeitszeitmodell mit Gültigkeitszeitraum, täglicher Sollzeit je Wochentag, Pausenregeln und Zeitzone. Abgeschlossene Tage speichern die angewandte Sollzeit und das Modell. Ein befristetes Modell unterbricht das vorherige nur.

### Workday
Lokaler Kalendertag mit Status (offen/abgeschlossen), Sollzeit und aggregierten Ergebnissen. Maßgeblich ist die beim Abschluss ermittelte Sollzeit; vorher ist sie vorläufig. Pro Benutzer und lokalem Datum höchstens ein Datensatz.

### TimeEntry
Zeitintervall mit Typ (Arbeit, manuelle Pause, Berufsschule, Urlaub, Krankheit, Feiertag), Start/Ende, Quelle und Status. Offene Intervalle besitzen kein Ende. Überlappungen werden validiert.

### LedgerEntry
Unveränderlicher Buchungssatz für abgeschlossene Tagesdifferenzen und Gutschriften. Korrekturen erfolgen über referenzierte Gegen-/Korrekturbuchungen; abgeschlossene Buchungen werden nicht still überschrieben.

### Absence und SchoolDay
Abwesenheiten besitzen Typ, Zeitraum und optionalen Teil-Tagesanteil. Berufsschule ist eine eigenständige Zeitart und schreibt standardmäßig 480 Minuten gut. Zusatzunterricht ändert diese Gutschrift nicht; ausgefallener Unterricht wird nicht gutgeschrieben.

### AuditEvent
Protokolliert relevante Änderungen mit Akteur, Aktion, Objekt, Zeitpunkt und Änderungsgrund. Keine Passwörter, Tokens oder unnötigen sensiblen Inhalte protokollieren. Im Arbeitgebermodus entsteht auch für jedes Ansehen durch Administratoren ein Eintrag beim betroffenen Konto.

## Verbindliche Berechnungsregeln
1. Arbeitsdauer ist die Summe gültiger Arbeitsintervalle minus anrechenbarer Pausen.
2. Automatische und manuelle Pausen laufen durch dieselbe zentrale Berechnungslogik; ein Zeitraum darf nie doppelt abgezogen werden.
3. Offene Intervalle werden für die Live-Anzeige bis jetzt berechnet, gehören aber nicht zum abgeschlossenen Konto.
4. Beim Tagesabschluss werden Sollzeit, Istzeit, Differenz und Gutschriften atomar festgeschrieben.
5. Tagesdifferenz in Minuten = anrechenbare Istzeit minus Sollzeit.
6. Urlaub, Krankheit, Feiertage und bezahlte freie Tage (`day_off`) und bezahlte Freistellungen (`leave_paid`) schreiben die für den Tag gültige Sollzeit gut, sofern keine abweichende Regel definiert ist. Ein Gleittag (`flex_day`) schreibt nichts gut und belastet das Gleitzeitkonto mit der Sollzeit; eine Teilgutschrift ist dafür nicht möglich. Bei unbezahlter Freistellung (`leave_unpaid`) gibt es ebenfalls keine Gutschrift, die Sollzeit sinkt aber auf die tatsächlich geleistete Arbeit, höchstens auf den Wert des Arbeitszeitmodells. Der Tag belastet das Gleitzeitkonto deshalb nie.
7. Berufsschule schreibt standardmäßig 480 Minuten gut, unabhängig von Zusatzunterricht; Ausfall schreibt 0 Minuten gut.
8. Jede Gutschrift erhält einen eindeutigen fachlichen Schlüssel, damit Wiederholungen keine Doppelbuchung erzeugen.
9. Intervalle über Mitternacht werden anhand lokaler Kalendertage fachlich korrekt zugeordnet.
10. DST-Tage können 23 oder 25 Stunden haben. Dauerberechnung erfolgt aus Zeitinstants; Sollzeit bleibt eine lokale Kalender-/Arbeitszeitregel.

## Tagesabschluss und Korrekturen
- Vor Tagesabschluss gelten reguläre Bearbeitungs- und Validierungsregeln.
- Ohne gültiges Arbeitszeitmodell ist die Sollzeit unbekannt (nicht 0) und der Abschluss nicht möglich.
- Nach Tagesabschluss sind neue Buchungen und Bearbeitungen gesperrt. Der Saldo lässt sich mit Grund und Auditspur korrigieren.
- Das Löschen einer Buchung, Abwesenheit, eines Berufsschultags oder Arbeitstags öffnet jeden davon berührten abgeschlossenen Tag wieder. Alle Ledger-Buchungen des Tages, auch Korrekturen, erhalten dabei Gegenbuchungen (`reversal`). Der nächste Abschluss bucht neu.
- Bereitschaft (`standby_days`) hat höchstens einen Eintrag je Datum und schließt andere Einträge nicht aus. `duration_minutes` dokumentiert die Stunden, nur `credit_minutes` zählt zur Ist-Zeit. Ohne Anrechnung verändert sie keinen Tag und ist deshalb auch an abgeschlossenen Tagen möglich.
- Kalendereinträge über mehrere Tage lassen belegte und abgeschlossene Tage aus. Der Zeitraum wird dafür in Teilzeiträume zerlegt.
- Wird ein Tag aus einer mehrtägigen Abwesenheit gelöscht, bleibt der übrige Zeitraum erhalten.
- Vergangene Tage mit Sollzeit, aber ohne Erfassung, werden ausgewiesen und erst durch den Abschluss gebucht.
- Ein halber Urlaubstag (`absences.half_day`) gilt nur für einen einzelnen Tag und schreibt die halbe Sollzeit gut, bei ungeraden Minuten aufgerundet.
- Urlaubsanspruch (`vacation_entitlements`): Ohne eigene Zeile gelten die Tage des letzten Jahres davor. Ist `carried_days` leer, ist der Übertrag der Rest des Vorjahrs, der auch negativ sein kann. Gezählt werden bestätigte Urlaubstage mit Sollzeit. An abgeschlossenen Tagen entscheidet die gespeicherte Sollzeit, ein später geändertes Arbeitszeitmodell ändert die Zählung nicht.
- Hinweise zum Arbeitszeitgesetz (`src/domain/workday/labour-law.ts`) werden nur angezeigt und nie gespeichert. Sie prüfen Schichten statt Kalendertage: Eine Unterbrechung unter drei Stunden oder am selben Kalendertag gehört zur Schicht.
- Die Feierabend-Prognose (`src/domain/workday/forecast.ts`) übernimmt Sollzeit und Netto-Arbeitszeit von heute aus `loadTodayProgress` und zieht Pausen deshalb nicht erneut ab. Fehlende Pausen und Höchstarbeitszeit prüft sie mit den Regeln aus `labour-law.ts` an der bis zum Soll verlängerten Schicht. Sie wird nur angezeigt.
- Notizen (`day_notes`) ändern keine Berechnung und sind deshalb auch an abgeschlossenen Tagen möglich.
- `app_users.time_format` bestimmt nur die Darstellung von Dauern (`clock` oder `decimal`). Gespeichert und gerechnet wird immer in Minuten.
- `app_users.entry_kinds` bestimmt nur, welche Arten der Kalender anbietet; leer (`NULL`) bedeutet alle. Die API nimmt weiterhin jede Art an, und Berechnungen berücksichtigen alle Einträge.
- Der Einrichtungsassistent (`POST /api/v1/onboarding`) speichert alle Angaben in einer Transaktion und ist über seinen Idempotency Key wiederholbar. Den Startsaldo bucht er nur, solange das Gleitzeitkonto leer ist. `app_users.onboarded_at` merkt sich, dass er abgeschlossen oder übersprungen wurde.
- Tagesabschluss muss transaktional und idempotent sein.
- Wiederholte Requests (Doppeltippen oder Offline-Synchronisation) dürfen keine doppelten Einträge oder Ledger-Buchungen erzeugen.

## Vor Produktivsetzung zu spezifizieren
Konkrete Pausenregel(n), Rundung, Schicht-/Nachtarbeitszuordnung, Feiertage je Bundesland, untertägige Krankheit, mehrtägige Intervalle, Zeitzonenwechsel, Export und Aufbewahrung.
