# Verwaltung von Arbeitszeitmodellen, Berufsschule und Feiertagen

## Arbeitszeitmodelle

Unter **Einstellungen → Arbeitszeitmodelle** kannst du ein vorhandenes Modell bearbeiten oder löschen.
- Beim Bearbeiten werden Name, Gültigkeitszeitraum und Sollminuten je Wochentag geändert.
- Gültigkeitszeiträume dürfen sich nicht mit anderen Modellen überschneiden.
- Ein Modell kann nicht gelöscht werden, wenn bereits Arbeitstage darauf verweisen. So bleiben historische Zuordnungen erhalten.
- Beim Anlegen eines Folgemodells wird das vorherige offene Modell wie bisher automatisch am neuen Startdatum beendet.

## Berufsschultage und Vorlagen

Unter **Einstellungen → Berufsschule** kannst du einzelne Berufsschultage bearbeiten (Datum, Status und Gutschrift) oder löschen.
- Abgeschlossene Arbeitstage sind unveränderlich.
- Ein neuer Termin darf nicht mit einem vorhandenen Berufsschultag, einer Abwesenheit oder einem abgeschlossenen Arbeitstag kollidieren.
- Wiederkehrende Vorlagen können bearbeitet oder deaktiviert werden. Bereits aus Vorlagen erzeugte Berufsschultage bleiben bei der Deaktivierung erhalten.

## Gesetzliche Feiertage nach Bundesland

Unter **Einstellungen → Gesetzliche Feiertage automatisch eintragen**:
1. Bundesland auswählen.
2. Zieljahr eingeben.
3. **Gesetzliche Feiertage eintragen** anklicken.

Zeitlotse ruft die Feiertage für Deutschland vom Dienst Nager.Date ab und übernimmt bundesweite sowie für das ausgewählte Bundesland geltende Einträge des Typs „Public“. Die Auswahl des Bundeslands wird im Benutzerprofil gespeichert.

Bereits durch eine Abwesenheit, Berufsschule oder einen abgeschlossenen Arbeitstag belegte Daten werden übersprungen. Vorhandene Einträge werden nicht überschrieben. Jeder importierte Feiertag wird als eigene geplante Feiertags-Abwesenheit mit seinem Namen gespeichert und kann anschließend in der Abwesenheitsliste bearbeitet oder storniert werden.

**Grenzen:** Feiertage, die nur in einzelnen Gemeinden gelten (z. B. lokale Sonderregelungen), werden durch die Bundesland-Auswahl nicht abgedeckt. Die Datenübernahme benötigt eine Internetverbindung zum Feiertagsdienst. Wenn dieser nicht erreichbar ist, wird der Import abgebrochen, ohne Einträge anzulegen.
