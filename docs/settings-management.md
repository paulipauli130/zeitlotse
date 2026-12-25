# Verwaltung von Arbeitszeitmodellen, Berufsschule und Feiertagen

## Arbeitszeitmodelle

Unter **Einstellungen → Arbeitszeitmodelle** kannst du ein vorhandenes Modell bearbeiten oder löschen.
- Beim Bearbeiten werden Name, Gültigkeitszeitraum und Sollstunden je Wochentag geändert.
- Gültigkeitszeiträume dürfen sich nicht mit anderen Modellen überschneiden.
- Ein Modell kann nicht gelöscht werden, wenn damit bereits Arbeitstage abgeschlossen wurden. So bleiben historische Zuordnungen erhalten. Wird ein unbenutztes Modell gelöscht, gilt das vorherige weiter.
- Abgeschlossene Tage behalten ihre Sollzeit, offene Tage übernehmen Änderungen.
- Beim Anlegen eines Folgemodells wird das vorherige offene Modell automatisch am neuen Startdatum beendet. Hat das neue Modell ein Enddatum, gilt danach wieder das vorherige.

## Berufsschultage und Vorlagen

Unter **Kalender** trägst du Berufsschultage ein und kannst sie bearbeiten (Datum, Status und Gutschrift) oder löschen.
- An abgeschlossenen Arbeitstagen sind Änderungen gesperrt. Das Löschen eines Schultags öffnet den Tag wieder.
- Beim Bearbeiten darf ein neuer Termin nicht mit einem vorhandenen Berufsschultag, einer Abwesenheit oder einem abgeschlossenen Arbeitstag kollidieren.
- Wiederkehrende Vorlagen findest du unter **Kalender → Vorlagen für wiederkehrende Berufsschultage**. Sie werden für einen Zeitraum von höchstens 367 Tagen in einzelne Schultage umgewandelt; belegte Tage bleiben unverändert. Vorlagen können ein exklusives Enddatum haben. Sie können bearbeitet oder deaktiviert werden. Bereits aus Vorlagen erzeugte Berufsschultage bleiben bei der Deaktivierung erhalten.

## Gesetzliche Feiertage nach Bundesland

Unter **Kalender → Gesetzliche Feiertage automatisch eintragen**:
1. Bundesland auswählen.
2. Zieljahr eingeben.
3. **Gesetzliche Feiertage eintragen** anklicken.

Zeitlotse ruft die Feiertage für Deutschland vom Dienst Nager.Date ab und übernimmt bundesweite sowie für das ausgewählte Bundesland geltende Einträge des Typs „Public“. Die Auswahl des Bundeslands wird im Benutzerprofil gespeichert.

Bereits durch eine Abwesenheit, Berufsschule oder einen abgeschlossenen Arbeitstag belegte Daten werden übersprungen. Vorhandene Einträge werden nicht überschrieben. Jeder importierte Feiertag wird als eigene geplante Feiertags-Abwesenheit mit seinem Namen gespeichert und kann anschließend im Kalender bearbeitet oder gelöscht werden. Nach dem Import nennt Zeitlotse die Zahl der eingetragenen und übersprungenen Feiertage.

**Grenzen:** Feiertage, die nur in einzelnen Gemeinden gelten (z. B. lokale Sonderregelungen), werden durch die Bundesland-Auswahl nicht abgedeckt. Die Datenübernahme benötigt eine Internetverbindung zum Feiertagsdienst. Wenn dieser nicht erreichbar ist, wird der Import abgebrochen, ohne Einträge anzulegen.
