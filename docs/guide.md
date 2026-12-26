# Zeitlotse – Guide und Benutzerhandbuch

**Deine Zeit. Dein Überblick.**

Dieser Guide beschreibt die Bedienung und die vorhandenen Funktionen von Zeitlotse. Er richtet sich an Benutzer und Betreiber einer eigenen Installation.

> **Projektstatus:** Zeitlotse befindet sich in aktiver Entwicklung. Die beschriebenen Funktionen sind im aktuellen Quellcode von `main` vorhanden. Vor einem produktiven Einsatz müssen die Betriebsumgebung, E-Mail-Zustellung, Backups, Wiederherstellung und Sicherheitsmaßnahmen auf dem konkreten Server geprüft werden. Zeitlotse ist kein zertifiziertes Lohnabrechnungs- oder Zeiterfassungssystem und ersetzt keine arbeitsrechtliche Prüfung.

## Schnellnavigation

- [Installation auf Debian](installation.md)
- [Funktionen und Bedienung](#funktionen-und-bedienung)
- [Arbeitszeit richtig einrichten](#arbeitszeit-richtig-einrichten)
- [Arbeitszeit erfassen](#arbeitszeit-erfassen)
- [Auswertungen und Korrekturen](#auswertungen-und-korrekturen)
- [Einstellungen und Stammdaten](#einstellungen-und-stammdaten)
- [Arbeitgebermodus](#arbeitgebermodus)
- [Sicherheit und Anmeldung](#sicherheit-und-anmeldung)
- [Offline-Nutzung und PWA](#offline-nutzung-und-pwa)
- [Fehlerbehebung](#fehlerbehebung)
- [Bekannte Grenzen](#bekannte-grenzen-und-nicht-implementierte-funktionen)
- [Technische Dokumentation](architecture.md) · [Abhängigkeiten](dependencies.md) · [Domänenmodell](domain-model.md)

---

## Funktionen und Bedienung

Nach der Anmeldung öffnet sich die **Übersicht**. Die Hauptnavigation enthält fünf Bereiche:

| Bereich | Zweck |
|---|---|
| Übersicht | Aktueller Arbeitstag, Stempeluhr, Live-Zeit, Gleitzeitsaldo und letzte Buchungen |
| Kalender | Urlaub, Krankheit, Feiertage, freie Tage, Gleittage, Freistellungen, Berufsschule und Bereitschaft eintragen, iCal-Termine übernehmen |
| Auswertungen | Tagesjournal, Zeitraumsauswertung, Jahresübersicht, PDF- und CSV-Export, Tagesabschluss und Gleitzeitkorrekturen |
| Einstellungen | Zeitzone, Arbeitszeitmodelle, manuelle Buchungen, Angaben für den Arbeitszeitnachweis, Darstellung und Datenexport |
| Sicherheit | Passkeys, Authenticator-App (TOTP), E-Mail-Einmalcodes und Recovery-Codes |

Die Oberfläche ist responsiv gestaltet. Die Navigation ist auf jeder Seite sichtbar: am Computer als Seitenleiste, am Handy als Leiste am unteren Rand. Dort stehen Sicherheit, Fehlerbericht und Administration unter **Mehr**, **Abmelden** oben rechts.

## Erstes Konto und Anmeldung

### Erstes Administratorkonto

1. Der Betreiber installiert und startet Zeitlotse gemäß [Installationsanleitung](installation.md).
2. Das Installationsskript zeigt einen einmaligen Admin-Einrichtungsschlüssel an. Er wird nur als SHA-256-Hash gespeichert und kann genau einmal verwendet werden.
3. Öffne `/setup` und gib Name, E-Mail-Adresse, ein Passwort mit mindestens 12 Zeichen sowie den Einrichtungsschlüssel ein.
4. Das erste Konto erhält Administratorrechte und wird durch den Besitz des Einrichtungsschlüssels bestätigt. SMTP ist dafür noch nicht erforderlich.
5. Melde dich unter `/login` an. Ein Assistent führt dich durch die Einrichtung der Installation.

### Installation einrichten

Der Assistent erscheint dem Administrator einer neuen Installation nach der ersten Anmeldung, noch vor der Einrichtung des eigenen Kontos:

| Schritt | Was eingestellt wird |
|---|---|
| Adresse und Zeitzone | Zeigt die hinterlegte Adresse und warnt, wenn sie nicht zur geöffneten passt oder nicht verschlüsselt ist; Zeitzone für neue Konten |
| E-Mail-Versand | Zugangsdaten des Mailservers (SMTP), auf Wunsch später |
| Vorgaben für neue Konten | Wochenstunden, Bundesland, Arbeitgeber und Stundenanzeige |
| Nutzung und Registrierung | **Einzelnutzung** oder **Arbeitgeber**. Bei Einzelnutzung: ob sich weitere Personen selbst registrieren dürfen. Bei Arbeitgeber: die Pflichtangaben für die Datenschutzseite, siehe [Arbeitgebermodus](#arbeitgebermodus). Für beides ist der E-Mail-Versand nötig |
| Prüfen | Übersicht; gespeichert wird erst hier, mit deinem aktuellen Passwort |

Danach kannst du dir eine Testmail schicken. Die Vorgaben gelten für Konten, die danach entstehen, und für dein eigenes, solange du es noch nicht eingerichtet hast. Jede Person kann sie für sich ändern, außer im Arbeitgebermodus. Mit **Später einrichten** überspringst du den Assistenten, es gilt dann Einzelnutzung. Du findest ihn und alle Werte jederzeit unter **Administration**.

Unter **Administration → Angaben für die Datenschutzseite** trägst du Name, Anschrift und Kontakt des Betreibers, Rechtsgrundlage, Speicherdauer und eingesetzte Dienstleister ein, auf Wunsch auch Telefon, Datenschutzbeauftragte, Aufsichtsbehörde und zusätzliche Schutzmaßnahmen wie einen verschlüsselten Server-Datenträger. Die Angaben stehen öffentlich unter `/privacy`. Solange etwas Nötiges fehlt, nennt die Seite es. Hinweise zu Privatsphäre und Verschlüsselung stehen dort bereits. Ob der Text für deinen Einsatz ausreicht, musst du rechtlich selbst prüfen.

SMTP-Zugangsdaten können in der Administration hinterlegt werden. Das SMTP-Passwort wird verschlüsselt in PostgreSQL gespeichert und für Passwort-Resets sowie E-Mail-MFA verwendet. Weitere Benutzerkonten sind standardmäßig deaktiviert. Wenn du die Registrierung in `/admin` freischaltest, benötigen neue Konten einen funktionierenden SMTP-Versand und eine E-Mail-Bestätigung.

### Einrichtungsassistent

Nach der ersten Anmeldung führt dich ein Assistent durch die wichtigsten Angaben:

| Schritt | Was eingetragen wird |
|---|---|
| Arbeitszeit | Wochenstunden und Arbeitstage, auf Wunsch mit eigenen Stunden je Tag |
| Feiertage | Gesetzliche Feiertage deines Bundeslands für dieses und das nächste Jahr |
| Ausbildung | Nur für Azubis: feste Berufsschultage pro Woche bis zum Ende des Schuljahrs |
| Kalender | Welche Vorlagen (Urlaub, Krankheit, Freistellung …) du zum Eintragen brauchst |
| Startwerte | Bisheriger Gleitzeitsaldo, Stundenanzeige und Angaben für den Arbeitszeitnachweis |
| Prüfen | Übersicht; erst hier wird alles zusammen gespeichert |

Mit **Später einrichten** überspringst du den Assistenten. Du findest ihn jederzeit oben in den **Einstellungen**. Bis dahin gilt für neue Konten ein Standardmodell von Montag bis Freitag mit den Wochenstunden aus der Administration (ab Werk 40), das der Assistent ersetzt. Ein eigenes Arbeitszeitmodell und ein bereits benutztes Gleitzeitkonto ändert er nicht. Feiertage und Schultage werden ab dem Tag eingetragen, ab dem deine Arbeitszeit gilt. Schulferien kennt Zeitlotse nicht; diese Tage löschst du im Kalender. Ist der Feiertagsdienst nicht erreichbar, wird alles andere trotzdem gespeichert.

### Weiteres Konto registrieren

Tippe auf der Anmeldeseite auf **Registrieren**. Danach bekommst du eine E-Mail mit einem Bestätigungslink. Der Link meldet dich nicht an, sondern bestätigt nur deine Adresse. Die Seite kannst du danach schließen und dich in Zeitlotse anmelden. Ist der Link abgelaufen, melde dich mit E-Mail-Adresse und Passwort an; dann kommt automatisch ein neuer.

### Anmelden und Passwort zurücksetzen

Melde dich unter `/login` mit E-Mail-Adresse und Passwort an. Über **Passwort vergessen?** kannst du eine Reset-E-Mail anfordern. Der Link ist zeitlich begrenzt. Ein neues Passwort muss mindestens 12 Zeichen lang sein.

Ist Mehrfaktor-Authentifizierung aktiviert, folgt nach dem Passwort ein zweiter Schritt. Je nach eingerichteter Methode verwendest du einen TOTP-Code, einen E-Mail-Code oder einen Recovery-Code. Alternativ ist die Anmeldung mit einem registrierten Passkey möglich.

## Die Übersicht / das Dashboard

Das Dashboard zeigt:

- **Arbeitszeit heute:** bereits geleistete Arbeitszeit des laufenden Arbeitseintrags, abzüglich erfasster Pausen.
- **Gleitzeitkonto:** den fortlaufenden Saldo aus dem Gleitzeitjournal.
- **Monat bisher:** Ist-Zeit und Soll-Zeit des laufenden Monats sowie den prozentualen Fortschritt.
- **Dein Arbeitstag:** aktueller Zustand – nicht eingestempelt, Arbeitszeit läuft oder Pause läuft. Während der Arbeit steht dort dein voraussichtlicher Feierabend, siehe unten.
- **Notiz zum Tag:** zum Beispiel Homeoffice oder Dienstreise, siehe [Auswertungen](#notiz-zum-tag).
- **Letzte Buchungen:** die letzten Arbeits- und Pausenintervalle.

Die Anzeige wird regelmäßig aktualisiert. Der Dashboard-Status zeigt außerdem, ob der Browser online oder offline ist.

### Voraussichtlicher Feierabend

Solange eine Arbeitszeit läuft, zeigt **Dein Arbeitstag**:

- um wie viel Uhr du dein Tagessoll frühestens erreichst. Erfasste Pausen sind darin schon berücksichtigt, spätere Pausen verschieben die Uhrzeit.
- wann Feierabend ist, wenn du die noch vorgeschriebene Pause machst. Diese Zeile erscheint nur, wenn bis dahin noch Pause fehlt.
- eine Warnung, wenn du bis dahin über die Höchstarbeitszeit kämst (10 Stunden, unter 18 Jahren 8 Stunden). Bei mehr als 8 Stunden steht dort, dass du sie im Durchschnitt wieder ausgleichen musst. Ob der Ausgleich gelingt, prüft Zeitlotse nicht.

Liegt das Soll erst nach Mitternacht, siehst du stattdessen die noch fehlenden Stunden, denn spätere Arbeit zählt zum nächsten Tag. Ohne gültiges Arbeitszeitmodell gibt es keine Prognose. Pausen und Warnungen richten sich nach den [Hinweisen zum Arbeitszeitgesetz](#hinweise-zum-arbeitszeitgesetz) und verschwinden, wenn du diese abschaltest.

### Schnell stempeln mit QR-Code oder NFC

Unter **Einstellungen → Schnell stempeln** erzeugst du einen QR-Code zum Ausdrucken oder kopierst den Link für einen NFC-Aufkleber. Er öffnet die Übersicht direkt bei **Kommen** und **Gehen**. Gebucht wird erst, wenn du auf den Knopf tippst. Der Link ist für alle Konten gleich und enthält keine persönlichen Daten. Auf dem iPhone öffnet er sich in Safari, nicht in der App auf dem Home-Bildschirm; dort meldest du dich einmal an.

### Kommen und Gehen vom Startbildschirm (App-Shortcuts)

Ist Zeitlotse als App installiert, öffnet langes Drücken auf das Symbol (am Computer ein Rechtsklick) die Einträge **Kommen** und **Gehen**. Zeitlotse fragt dann **Jetzt einstempeln?** oder **Jetzt ausstempeln?** und bucht erst, wenn du bestätigst. Mit **Nicht buchen** verwirfst du die Aktion. Bist du nicht angemeldet, meldest du dich zuerst an und siehst danach dieselbe Rückfrage.

Shortcuts gibt es auf Android sowie in Chrome und Edge am Computer. Nach einem Update kann es etwas dauern, bis sie erscheinen. **iPhone und iPad** unterstützen sie für Web-Apps nicht, ebenso wenig Widgets auf dem Home- oder Sperrbildschirm. Lege dort stattdessen in der Apple-App **Kurzbefehle** einen Kurzbefehl **URL öffnen** mit `https://deine-adresse/?stempeln=kommen` oder `?stempeln=gehen` an und füge ihn zum Home-Bildschirm hinzu. Er öffnet Safari, dort meldest du dich einmal an.

### Kommen, Gehen und Pausen

1. Klicke zu Arbeitsbeginn auf **Kommen**.
2. Wenn du eine Pause beginnst, klicke auf **Pause starten**.
3. Nach der Pause klickst du auf **Pause beenden**.
4. Nach Arbeitsende klickst du auf **Gehen**.

Die Anwendung verhindert unplausible Abläufe: Du kannst nicht ein zweites Mal kommen, wenn bereits eine Arbeitszeit läuft. Eine Pause muss innerhalb einer laufenden Arbeitszeit liegen. Vor **Gehen** muss eine offene Pause beendet werden.

Zeitpunkte werden auf volle Minuten erfasst. Mit Verbindung zählt die Uhr des Servers, ohne Verbindung die deines Geräts. Geht sie mehr als drei Minuten falsch, steht ein Hinweis auf der Übersicht. Normale Stempelaktionen sind für höchstens sieben Tage zurückliegende Offline-Zeitpunkte vorgesehen; zukünftige Buchungen sind nicht zulässig.

### Arbeitstag abschließen

Ein abgeschlossener Arbeitstag wird in das Gleitzeitjournal übernommen. Der Abschluss ist möglich, wenn keine Arbeits- oder Pausenbuchung mehr offen ist.

Für den laufenden Tag mit positiver Sollzeit muss zusätzlich mindestens eine abgeschlossene Arbeitszeit oder eine gültige Abwesenheits-/Berufsschulgutschrift vorhanden sein. So kann ein Arbeitstag nicht versehentlich schon morgens ohne Erfassung mit dem kompletten Soll als Minusstunden abgeschlossen werden. Tage mit 0 Minuten Sollzeit (z. B. ein arbeitsfreier Samstag) sowie vergangene Tage können auch ohne Buchungen abgeschlossen werden. Gilt für einen Tag kein Arbeitszeitmodell, lehnt Zeitlotse den Abschluss ab, weil die Sollzeit unbekannt ist.

Du kannst den Abschluss im Dashboard ausführen, wenn du nicht mehr eingestempelt bist, oder in **Auswertungen** beim jeweiligen offenen Tag. Vor dem Abschluss prüft Zeitlotse die erfasste Arbeitszeit, Pausen, Sollzeit und vorhandene Zeitgutschriften.

**Wichtig:** Ein abgeschlossener Tag nimmt keine neuen Buchungen und Änderungen mehr an. Ist nur der Saldo falsch, verwende **Korrigieren** in den Auswertungen. Sind die erfassten Daten falsch, lösche die betreffende Buchung, Abwesenheit oder den Berufsschultag: Der Tag wird dadurch wieder geöffnet, und du kannst ihn nach der Berichtigung erneut abschließen. Vorhandene Journalbuchungen werden dabei nie überschrieben, sondern durch Gegenbuchungen ausgeglichen.

## Arbeitszeit richtig einrichten

### Zeitzone festlegen

Öffne **Einstellungen → Profil und Zeitzone**. Für Deutschland ist in der Regel `Europe/Berlin` passend. Verwendet wird eine gültige IANA-Zeitzone.

Die Zeitzone beeinflusst, welchem lokalen Kalendertag Zeitbuchungen zugeordnet werden und wie Uhrzeiten angezeigt werden. Stelle sie vor der ersten regulären Erfassung korrekt ein.

**Wichtig:** Sobald für dein Konto der erste Arbeitstag, eine Abwesenheit oder ein Berufsschultag angelegt wurde, ist ein Wechsel der Zeitzone gesperrt. Eine nachträgliche Änderung könnte vorhandene Zeitstempel anderen Kalendertagen zuordnen und damit historische Soll-/Ist-Werte verfälschen. Prüfe die Einstellung deshalb vor dem ersten Eintrag sorgfältig.

### Arbeitszeitmodell anlegen

Unter **Einstellungen → Arbeitszeitmodelle** legst du fest, wie viele Stunden pro Wochentag gelten.

1. Vergib eine Bezeichnung.
2. Setze **Gültig ab** auf den ersten Tag, an dem das Modell gelten soll.
3. Optional kannst du **Gültig bis** setzen. Dieses Enddatum ist exklusiv: Das Modell gilt nicht mehr ab diesem Tag.
4. Trage für Montag bis Sonntag die täglichen Stunden ein, zum Beispiel `7:42` oder `7,7`.
5. Speichere das Arbeitszeitmodell.

Bei einem neuen Konto wird automatisch ein Standardmodell mit 8 Stunden von Montag bis Freitag angelegt; Samstag und Sonntag haben zunächst keine Sollzeit.

Arbeitszeitmodelle sind historisch. Lege für eine Änderung ein neues Modell mit einem passenden Gültigkeitsbeginn an, statt alte Zeiträume nachträglich umzuschreiben. Überlappende Gültigkeitszeiträume werden abgelehnt. Abgeschlossene Tage behalten ihre Sollzeit. Für offene Tage zählt das Modell, das beim Abschluss gilt. Nach einem befristeten Modell gilt automatisch wieder das vorherige.

## Manuelle Zeitbuchungen

Unter **Einstellungen → Manuelle Zeitbuchung** kannst du vergessene oder nachzutragende Arbeits- und Pausenzeiten ergänzen.

Erforderlich sind:
- Art: Arbeitszeit oder Pause
- Beginn und Ende mit minutengenauer Zeit
- Eine Begründung mit mindestens fünf Zeichen

Das Ende muss nach dem Beginn liegen und darf nicht in der Zukunft liegen. Eine einzelne manuelle Buchung darf höchstens sieben Tage dauern. Arbeitszeitintervalle dürfen sich nicht überschneiden. Eine manuelle Pause muss vollständig innerhalb eines vorhandenen Arbeitszeitintervalls liegen.

Manuelle Nachträge sind nur für noch offene Arbeitstage möglich. Für bereits abgeschlossene Tage gibt es stattdessen die Gleitzeitkorrektur im Journal.

## Kalender

Unter **Kalender** trägst du alles ein, was kein normaler Arbeitstag ist:

| Art | Wirkung auf das Gleitzeitkonto |
|---|---|
| Urlaub, Krankheit, Feiertag | Die Sollzeit des Tages wird gutgeschrieben |
| Freier Tag | Bezahlt frei, zum Beispiel Sonderurlaub: Die Sollzeit wird gutgeschrieben |
| Gleittag | Keine Gutschrift: Die Sollzeit wird vom Gleitzeitkonto abgezogen |
| Freistellung bezahlt | Die Sollzeit des Tages wird gutgeschrieben |
| Freistellung unbezahlt | Die Sollzeit entfällt, das Gleitzeitkonto bleibt gleich. Arbeitest du an dem Tag trotzdem, zählt nur Arbeit über die normale Sollzeit hinaus als Plus |
| Berufsschule | Die eingetragenen Stunden werden gutgeschrieben |
| Bereitschaft | Nur der Teil, den du als Arbeitszeit anrechnest; kann zusätzlich zu Arbeitstag, Urlaub oder Schule bestehen |

### Eintragen

1. Tippe im Kalender auf einen Tag. Für mehrere Tage tippst du danach auf den letzten Tag. Alternativ füllst du **Von** und **Bis** aus.
2. Wähle die Art und bei Bedarf eine Bezeichnung.
3. Tippe auf **… eintragen**. Daneben steht, wie viele Arbeitstage der Eintrag umfasst.

Bereits belegte oder abgeschlossene Tage innerhalb des Zeitraums bleiben unverändert und werden nach dem Speichern genannt. Ein Feiertag mitten im Urlaub zählt deshalb nicht als Urlaubstag. An Tagen ohne Sollzeit entsteht keine Gutschrift. Ein Eintrag darf höchstens 367 Kalendertage umfassen.

### Vorlagen auswählen

Du bestimmst selbst, welche Arten der Kalender zum Eintragen anbietet: bei der Einrichtung im Schritt **Kalender** und später jederzeit unter **Einstellungen → Vorlagen im Kalender**. Neuen Konten schlägt der Assistent Urlaub, Krankheit, Feiertag und Gleittag vor, Azubis zusätzlich Berufsschule. Wer den Assistenten überspringt oder schon vorher ein Konto hatte, sieht alle Arten, bis er eine Auswahl trifft.

Die Auswahl gilt nur für dein Konto und nur für das Angebot im Kalender und beim iCal-Import. Vorhandene Einträge einer abgewählten Art bleiben sichtbar, lassen sich bearbeiten und zählen weiter. Ohne Urlaub, Feiertag oder Berufsschule sind auch **Dein Urlaub**, der Feiertagsimport und die Vorlagen für Schultage ausgeblendet; ihre Daten bleiben erhalten.

### Halber Urlaubstag

Bei einem einzelnen Urlaubstag wählst du **Nur ein halber Tag**. Die halbe Sollzeit wird gutgeschrieben, die andere Hälfte arbeitest du. Der Tag zählt überall als 0,5 Urlaubstage.

### Resturlaub

Unter **Dein Urlaub** trägst du deinen Jahresanspruch ein und siehst Anspruch, Übertrag, genommene, geplante und übrige Tage. Der Anspruch gilt auch für die Folgejahre, bis du ihn änderst. Der Rest des Vorjahrs wird automatisch übernommen, wenn dort ein Anspruch bekannt ist; sonst trägst du den Übertrag selbst ein. Ob Resturlaub verfällt, prüft Zeitlotse nicht. Gezählt werden nur Tage mit Sollzeit.

### Ändern und löschen

Tippe auf einen belegten Tag oder nutze die Liste unter dem Kalender. Bearbeiten ist möglich, solange keiner der betroffenen Tage abgeschlossen ist. Löschen öffnet abgeschlossene Tage wieder.

**Dein Jahr** zählt die Tage je Art. Gezählt werden Tage mit Sollzeit, ohne Arbeitszeitmodell Montag bis Freitag.

### Berufsschule

Die Gutschrift gibst du in Stunden an, zum Beispiel `8:00`, `7:30` oder `7,5`. Voreingestellt sind 8 Stunden. Bei einem längeren Zeitraum kreuzt du die Wochentage an, an denen Unterricht ist. Zusatzunterricht erhöht die Gutschrift nicht automatisch.

| Status | Bedeutung |
|---|---|
| Geplant | Der Schultag liegt in der Zukunft und wird bei der Tagesberechnung berücksichtigt |
| Besucht | Voreinstellung für heutige und vergangene Tage |
| Ausgefallen | Keine Zeitgutschrift; über **Bearbeiten** einstellbar |

### Bereitschaft

Für Rufbereitschaft oder Winterdienst trägst du die Stunden pro Tag frei ein, zum Beispiel `15:00`. Im Feld **Davon als Arbeitszeit angerechnet** legst du fest, wie viel davon auf dein Gleitzeitkonto zählt. Bei `0:00` wird die Bereitschaft nur dokumentiert. Welche Anrechnung gilt, richtet sich nach deinem Arbeits- oder Tarifvertrag; Zeitlotse macht dazu keine Vorgabe.

Einsätze während der Bereitschaft stempelst du wie normale Arbeitszeit. Dauert eine Schicht über Mitternacht, gehört sie zu dem Tag, an dem sie beginnt. Das PDF nennt die Bereitschaftsstunden in der Bemerkung und als Summe.

### Termine aus anderen Kalendern (iCal)

Unter **Termine aus einem anderen Kalender übernehmen** liest du eine `.ics`-Datei ein oder speicherst einen iCal-Link (`https://` oder `webcal://`), zum Beispiel aus Google, Apple, Outlook oder vom Kalender deiner Schule.

1. Wähle oben im Kalender das Jahr, für das du Termine übernehmen möchtest.
2. Öffne die Datei oder tippe beim gespeicherten Link auf **Termine abrufen**.
3. Lege in der Vorschau fest, als was jeder Termin eingetragen wird. Bekannte Bezeichnungen wie „Urlaub“, „Berufsschule“ oder „Rufbereitschaft“ sind vorausgewählt, alles andere wird nicht übernommen.

Belegte Tage bleiben unverändert. Links werden verschlüsselt gespeichert und nur abgerufen, wenn du es anforderst. Es gibt keinen automatischen Abgleich: Ändert sich der fremde Kalender, rufst du ihn erneut ab. Möglich sind höchstens 10 Links, 2 MB je Kalender und 400 Termine je Vorschau. Kalender im eigenen Heim- oder Firmennetz sind über einen Link aus Sicherheitsgründen nicht erreichbar; nutze dafür die Datei.

### Feiertage und Vorlagen

Unter dem Kalender kannst du die gesetzlichen Feiertage deines Bundeslands für ein Jahr übernehmen und wiederkehrende Berufsschultage als Vorlage speichern. Einzelheiten stehen in der [Verwaltung von Arbeitszeitmodellen, Berufsschule und Feiertagen](settings-management.md).

## Auswertungen und Korrekturen

Öffne **Auswertungen**, um dein Tagesjournal für einen Zeitraum anzusehen.

- Wähle **Von** und **Bis**.
- Die Seite zeigt Ist-Zeit, Soll-Zeit, Tageswerte und den fortlaufenden Gesamtsaldo.
- Der Auswertungszeitraum darf höchstens 366 Kalendertage umfassen.
- Vergangene Arbeitstage ohne jede Erfassung erscheinen als **Ohne Buchung**. Sie belasten das Gleitzeitkonto erst, wenn du sie abschließt.
- Offene Tage zeigen den bisher erfassten Stand, der Tagessaldo wird erst mit dem Abschluss gebucht.
- **Dieser Monat** und **Letzter Monat** setzen den Zeitraum mit einem Klick.
- Über **PDF zum Ausdrucken** lädst du einen Arbeitszeitnachweis im Format A4 herunter, siehe unten.
- Über **CSV exportieren** lädst du die angezeigten Tagesdaten herunter. Der Tagessaldo enthält auch spätere Korrekturen.

### Jahresübersicht

**Auswertungen → Jahresübersicht** zeigt für jeden Monat eines Jahres Ist-Zeit, Soll-Zeit, Gleitzeitsaldo sowie Urlaubs-, Krankheits- und Schultage, darunter die Jahressumme. Mit den beiden Jahresknöpfen wechselst du das Jahr.

- Das laufende Jahr reicht bis heute. Geplanter Urlaub zählt deshalb noch nicht als verbraucht.
- Halbe Urlaubstage zählen als 0,5. Tage ohne Sollzeit, zum Beispiel ein freies Wochenende, zählen nicht als Urlaubs- oder Krankheitstag.
- Der Saldo enthält nur abgeschlossene Tage samt Korrekturen. Startsaldo und Anpassungen des Gleitzeitkontos gehören zu keinem Tag und fehlen in der Jahressumme. Das gesamte Gleitzeitkonto steht darunter.

### Notiz zum Tag

Über **Notiz** in der Tabelle schreibst du bis zu 200 Zeichen zu einem Tag, auch wenn er abgeschlossen ist. Für heute geht das auch auf der Übersicht. Notizen stehen im PDF in der Spalte Bemerkung und in der CSV-Datei. Ein leeres Feld löscht die Notiz. Tage, an denen nur eine Notiz steht, erscheinen als **Nur Notiz** und zählen nicht als offen.

### Hinweise zum Arbeitszeitgesetz

Zeitlotse weist auf der Übersicht und in den Auswertungen auf mögliche Verstöße hin:

| Regel | Ab 18 | Unter 18 |
|---|---|---|
| Pause | 30 Minuten bei mehr als 6 Stunden, 45 Minuten bei mehr als 9 Stunden | 30 Minuten bei mehr als 4,5 Stunden, 60 Minuten bei mehr als 6 Stunden |
| Am Stück ohne Pause | höchstens 6 Stunden | höchstens 4,5 Stunden |
| Arbeitszeit am Tag | höchstens 10 Stunden | höchstens 8 Stunden |
| Ruhezeit bis zum nächsten Arbeitsbeginn | 11 Stunden | 12 Stunden |

Als Pause zählen Unterbrechungen ab 15 Minuten, auch Ausstempeln. Nachtschichten werden als Ganzes betrachtet. Die Hinweise sind unverbindlich: Es wird nichts abgezogen, und im PDF stehen sie nicht. Nicht geprüft werden Ausnahmen aus Tarifverträgen, der Ausgleich auf durchschnittlich 8 Stunden, Wochengrenzen, Nacht-, Sonn- und Feiertagsarbeit sowie Berufsschulzeiten. Unter **Einstellungen → Hinweise zum Arbeitszeitgesetz** schaltest du sie ab oder trägst für die Regeln unter 18 deinen 18. Geburtstag ein.

### Arbeitszeitnachweis als PDF

Das PDF enthält für den angezeigten Zeitraum jeden Kalendertag mit Kommen, Gehen, Pause, Ist, Soll, Saldo und Bemerkung, dazu die Summen und den Stand des Gleitzeitkontos. Der linke Rand ist breit genug zum Lochen und Abheften. Bei längeren Zeiträumen beginnt jeder Monat auf einer neuen Seite. Hat ein Tag mehr als zwölf Buchungen, stehen dort nur die erste und die letzte Zeit mit einem Hinweis.

Im Kopf stehen dein Name, der Arbeitgeber, die Personalnummer und die Zeitausweisnummer. Die letzten drei trägst du unter **Einstellungen → Angaben für den Arbeitszeitnachweis** ein; alle sind freiwillig. Noch nicht abgeschlossene Tage sind gekennzeichnet, ihre Werte sind vorläufig. Buchungen über Mitternacht werden auf beide Tage aufgeteilt und enden am ersten Tag um 24:00.

### Tagesabschluss aus dem Journal

Offene Tage können direkt aus der Tabelle abgeschlossen werden. Nach erfolgreichem Abschluss wird der Tag als abgeschlossen markiert. Normale Zeitbuchungen und nachträgliche Änderungen sind danach gesperrt.

### Arbeitstag löschen

**Löschen** entfernt die Zeitbuchungen und den Berufsschultag dieses Tages. Eine mehrtägige Abwesenheit wird nur um diesen Tag gekürzt. War der Tag abgeschlossen, gleicht eine Gegenbuchung den Saldo aus; die alten Werte bleiben im Journal und im Änderungsprotokoll nachvollziehbar.

### Gleitzeitkorrektur

Bei einem abgeschlossenen Tag kannst du **Korrigieren** auswählen. Trage den gewünschten endgültigen Tagessaldo in Stunden, zum Beispiel `-1:30`, sowie eine nachvollziehbare Begründung ein.

Zeitlotse berechnet daraus die Differenz zum bisherigen Journalstand und fügt eine neue Korrekturbuchung hinzu. Die vorhandenen Buchungen bleiben bestehen. Die Korrektur ist damit nachvollziehbar und nicht als direktes Überschreiben des alten Werts ausgeführt. Wird der Tag später wieder geöffnet, gleicht Zeitlotse auch die Korrektur aus.

Unter **Gleitzeitkonto bearbeiten** buchst du eine Anpassung ohne Tagesbezug, zum Beispiel einen Übertrag. Bisherige Anpassungen sind dort aufgelistet.

## Wie Zeitlotse rechnet

Zeitwerte werden intern als ganze Minuten gespeichert. Ob Dauern als `8:15` oder als `8,25` erscheinen, legst du mit der [Stundenanzeige](#stundenanzeige) fest. Gerechnet wird immer mit Minuten; Dezimalstunden sind auf zwei Stellen gerundet, deshalb kann die Summe angezeigter Werte um ein Hundertstel abweichen.

- **Ist-Zeit:** abgeschlossene Arbeitsintervalle abzüglich der Pausen. Überschneiden sich Pausen, zählt die gemeinsame Zeit nur einmal.
- **Soll-Zeit:** Tages-Soll aus dem Arbeitszeitmodell, das am betreffenden Tag gültig ist.
- **Tagessaldo:** Ist-Zeit einschließlich anrechenbarer Gutschriften minus Soll-Zeit.
- **Gleitzeitkonto:** Summe der Buchungen im Gleitzeitjournal einschließlich späterer Korrekturen.

Laufende Intervalle werden auf dem Dashboard live dargestellt. Sie werden erst beim Tagesabschluss in das abgeschlossene Tageskonto übernommen. Die Berechnung verwendet die konfigurierte Zeitzone und berücksichtigt lokale Tagesgrenzen einschließlich Sommer- und Winterzeit.

## Einstellungen und Stammdaten

### Benachrichtigungen

Unter **Einstellungen → Benachrichtigungen** schaltest du Hinweise einzeln ein: für Tage ohne Erfassung, eine sehr lange laufende Arbeitszeit, Grenzwerte beim Gleitzeitkonto, das erreichte Tagessoll (Feierabend) und jeden Tagesabschluss. Anfangs ist alles aus. Sie kommen per E-Mail und als Push-Nachricht auf jedes Gerät, auf dem du Push einschaltest. Auf dem iPhone geht das nur in der App auf dem Home-Bildschirm. Die Nachrichten enthalten keine Zeiten oder Salden. [Mehr dazu](notifications.md)

### Darstellung

Unter **Einstellungen → Darstellung** wählst du:
- Dunkel
- Hell
- Systemeinstellung

Die Auswahl wird lokal in diesem Browser gespeichert. Sie ist geräte- bzw. browserbezogen und nicht Teil des Benutzerprofils.

### Stundenanzeige

Unter **Einstellungen → Stundenanzeige** wählst du jederzeit zwischen **Normale Stunden und Minuten** (`7:30`) und **Dezimalstunden (Industriestunden)** (`7,50`). Die Auswahl gilt für dein Konto auf allen Geräten, auch in PDF und CSV. Uhrzeiten wie Kommen und Gehen bleiben Uhrzeiten. In Eingabefeldern für Stunden kannst du immer beide Formen verwenden.

### Datenexport

Unter **Einstellungen → Datenschutz und Datenexport** kannst du **Meine Daten exportieren (JSON)** aufrufen. Der Export enthält die deinem Konto zugeordneten Profildaten einschließlich Arbeitgeber, Personal- und Zeitausweisnummer, Arbeitszeitmodelle, Arbeitstage, Zeitbuchungen, Abwesenheiten, Berufsschulvorlagen und -tage, Bereitschaften, Journalbuchungen samt Korrekturen, Urlaubsansprüche, Notizen, Benachrichtigungseinstellungen und versendete Hinweise, Sitzungen, Passkeys und Push-Geräte sowie Audit-Ereignisse. Die Datei ist maschinenlesbar und eignet sich für die Datenübertragung nach Art. 20 DSGVO.

Geheimnisse fehlen absichtlich: Passwort-Hash, Schlüssel für den zweiten Faktor, Recovery-Codes, Sitzungs-Tokens und die Schlüssel und Adressen der Push-Geräte. Von gespeicherten iCal-Links steht nur der Name im Export, weil die Adresse oft ein Zugangsgeheimnis enthält.

Der Export ist ein Datenabzug und keine vollständige Server-Sicherung.

### Konto löschen

Ganz unten in den Einstellungen löschst du dein Konto mit deinem Passwort. Verwaltet dein Arbeitgeber das Konto, wende dich an ihn. Alle Daten sind sofort und endgültig weg, lade vorher Export und Nachweise herunter. Der einzige Administrator muss zuerst ein anderes Konto zum Administrator machen. In Backups des Betreibers bleiben die Daten, bis diese gelöscht werden.

### Software aktualisieren

Die installierte Version steht unten auf der Startseite und unter **Einstellungen → Version und Updates**.

Administratoren sehen unter **Administration → Version und Updates** die installierte Version und prüfen mit **Auf Update prüfen**, ob es eine neue gibt. Ist das Web-Update auf dem Server [eingerichtet](installation.md#update-über-die-weboberfläche), startet **Jetzt aktualisieren** nach Eingabe des Passworts die Installation. Sonst wird das Update auf dem Server im Projektverzeichnis ausgeführt:

```bash
bash scripts/update.sh
```

Der Ablauf prüft den Git-Stand, erstellt vor der Aktualisierung ein verschlüsseltes PostgreSQL-Backup, übernimmt neue Commits per Fast-Forward, baut den App-Container neu und prüft den Health-Endpunkt. Die Anwendung selbst führt das Update nicht aus und erhält keinen Zugriff auf den Docker-Socket; sie kann es nur anfordern.

Mit **Entwicklungsversion prüfen** installierst du auf Wunsch den neuesten Stand des Branches `dev`. Er enthält Neuerungen früher, ist aber nicht fertig geprüft und muss deshalb eigens bestätigt werden. Normale Updates gibt es danach erst wieder, wenn die normale Version diesen Stand enthält.

Details, Voraussetzungen und Rückfallverhalten stehen in der [Installationsanleitung](installation.md#updates-installieren).

### Nutzerverwaltung

Unter **Administration → Nutzerverwaltung** sehen Administratoren alle Konten, aber keine Namen, E-Mail-Adressen, Arbeitszeiten oder Anmeldezeitpunkte. Jedes Konto hat eine kurze Kennung, die jede Person in den eigenen Einstellungen findet. Angezeigt werden außerdem Rolle, Monat der Anlage, Bestätigung der E-Mail, zusätzlicher Anmeldeschutz und Sperre.

| Aktion | Wirkung |
|---|---|
| Überall abmelden | Beendet alle Sitzungen des Kontos |
| Sperren / Entsperren | Meldet das Konto ab und verhindert neue Anmeldungen; die Daten bleiben erhalten |
| Adminrechte geben / entziehen | Ändert die Rolle |
| Löschen | Entfernt das Konto mit allen Daten endgültig |

Jede Aktion verlangt dein aktuelles Passwort und wird protokolliert. Das eigene Konto lässt sich dort nicht ändern, damit immer ein Administrator übrig bleibt. Neue Konten entstehen über die Registrierung, im Arbeitgebermodus unter **Mitarbeitende**. Wer Zugriff auf Server und Datenbank hat, kann gespeicherte Daten technisch weiterhin einsehen.

## Arbeitgebermodus

Im Arbeitgebermodus verwaltet ein Betrieb die Zeiten seiner Mitarbeitenden. Ob du ihn so einsetzen darfst, zum Beispiel wegen Datenschutz, Mitbestimmung und Aufbewahrungsfristen, musst du vorher rechtlich prüfen lassen.

### Einschalten und ausschalten

Du wählst den Modus bei der Ersteinrichtung oder später unter **Administration → Nutzung**. Dort tippst du zur Bestätigung ein Wort ab und gibst dein Passwort ein. Nötig sind ein eingerichteter E-Mail-Versand, die Pflichtangaben für die Datenschutzseite und ein zweiter Faktor bei allen Administratoren. Fehlt er dir bei der Ersteinrichtung noch, wähle dort die Einzelnutzung und wechsle später. Beim Einschalten schließt sich die Registrierung.

Wechselst du zurück zur Einzelnutzung, endet jeder Zugriff sofort und alle verwalten ihr Konto wieder selbst. Zeiten und Protokoll bleiben erhalten.

### Konten anlegen

Unter **Mitarbeitende** legst du Konten mit Name und E-Mail-Adresse an, auf Wunsch mit Personalnummer und Wochenstunden. Die Person bekommt einen Link, der sieben Tage gilt, und legt ihr Passwort selbst fest. Den Link kannst du erneut senden. Bei der ersten Anmeldung sieht sie, wer ihre Daten sehen kann. Erst nachdem sie das bestätigt hat, sind ihre Zeiten für dich sichtbar.

Wer Zeitlotse schon privat nutzt, nennt dir die Kontokennung aus den Einstellungen. Du stellst damit eine Anfrage, die Person stimmt zu oder lehnt ab. Alles vor dem Tag der Zustimmung bleibt privat. Abwesenheiten und Berufsschulvorlagen, die über diesen Tag reichen, werden dort geteilt; den Teil ab der Zustimmung verwaltest du.

Weitere Administratoren, zum Beispiel aus der Personalabteilung, ernennst du in der [Nutzerverwaltung](#nutzerverwaltung). Sie müssen vorher einen zweiten Faktor eingerichtet haben. Abschalten können Administratoren ihn in diesem Modus nicht. Alle haben dieselben Rechte, auch für Server-Einstellungen und Updates.

### Zeiten ansehen und ändern

Für den Zugriff brauchst du einen zweiten Faktor (Authenticator-App oder E-Mail-Code). Ein Passkey allein genügt nicht, weil die Anmeldung nur mit Passwort dann weiter möglich ist. Unter **Mitarbeitende** siehst du für einen Zeitraum Ist, Soll, Kontostand und offene Tage aller Personen und schließt mit **Zeitraum für alle abschließen** die Tage bis gestern gesammelt ab. Der heutige Tag bleibt offen, damit alle weiter stempeln können. Tage, die sich noch nicht abschließen lassen, werden genannt. Bei Arbeitstagen ohne Buchung zieht der Abschluss die volle Sollzeit ab.

Ein Klick auf den Namen öffnet Auswertung mit PDF und CSV, Jahresübersicht, Kalender, Buchungen und Angaben zur Person samt Arbeitszeitmodell. Änderungen bestätigst du einmal je geöffneter Seite mit deinem Passwort. Beim Nachtragen und Löschen von Zeiten und bei Korrekturen ist eine Begründung nötig. Der Kontostand zählt erst ab der Zuordnung; ein früheres Guthaben trägst du als Anpassung mit Begründung ein.

### Wer was darf

| | Mitarbeitende | Administratoren |
|---|---|---|
| Stempeln, auch offline | Ja | Nur für sich |
| Zeiten nachtragen, ändern, löschen und Tage abschließen | Nein | Ja |
| Urlaub, Krankheit und andere Einträge im Kalender | Nur ansehen | Ja |
| Arbeitszeitmodell, Salden, Name, E-Mail-Adresse | Nur ansehen | Ja |
| Passwort, Passkeys, Geräte, Benachrichtigungen, Darstellung | Ja | Nur überall abmelden |
| Notizen | Ja, nur für sich | Nein, auch nicht sichtbar |

### Wenn dein Arbeitgeber dein Konto verwaltet

Unter **Einstellungen → Zugriffe auf meine Daten** siehst du, wer wann welchen Bereich geöffnet oder was geändert hat, mit Begründung. Nachgetragene Zeiten sind mit dem Namen gekennzeichnet, Buchungen mit der Uhr deines Geräts mit dem Zeitpunkt des Eingangs. Stimmt etwas nicht, wende dich an die Adresse oben in den Einstellungen. Zugriffe direkt auf dem Server oder in der Datenbank erfasst das Protokoll nicht.

## Sicherheit und Anmeldung

Unter **Sicherheit** findest du folgende Möglichkeiten:

### Passkeys

Passkeys ermöglichen eine Anmeldung beispielsweise mit Face ID, Touch ID, Windows Hello oder einem FIDO2-Sicherheitsschlüssel. Du kannst registrierte Passkeys hinzufügen und einzeln entfernen. Zum Hinzufügen gibst du oben auf der Seite dein aktuelles Passwort ein.

Passkeys benötigen einen geeigneten Browser und einen sicheren Ursprung (HTTPS). Für lokale Tests ist `localhost` eine Browser-Ausnahme.

### Authenticator-App (TOTP)

Du kannst eine kompatible Authenticator-App verbinden. Zeitlotse zeigt dazu einen QR-Code und Recovery-Codes an. Scanne den QR-Code mit deiner Authenticator-App und bestätige die Einrichtung mit einem aktuellen sechsstelligen Code.

Behandle QR-Code und Recovery-Codes vertraulich. Speichere die Recovery-Codes sicher und getrennt vom Gerät, das du zur Anmeldung verwendest.

### E-Mail-Einmalcodes

Alternativ kann E-Mail-MFA aktiviert werden. Dazu müssen SMTP und eine bestätigte E-Mail-Adresse funktionieren. Nach der Eingabe deines Passworts kommt der Code automatisch per E-Mail. Über **E-Mail-Code erneut senden** forderst du einen neuen an. Der Code ist nur kurz gültig.

### MFA deaktivieren

Für das Deaktivieren der Zwei-Faktor-Authentifizierung wird das aktuelle Passwort verlangt. Bewahre alternative Anmeldemöglichkeiten auf, bevor du eine MFA-Methode entfernst oder deaktivierst.

## Offline-Nutzung und PWA

Zeitlotse bringt ein Web-App-Manifest und einen Service Worker mit. Nach Bereitstellung über HTTPS kann die Anwendung auf unterstützten Geräten zum Startbildschirm hinzugefügt werden.

Die Offline-Funktion ist gezielt begrenzt:
- Kommen, Gehen und Pausenaktionen können bei fehlender Verbindung lokal im Browser vorgemerkt werden.
- Jede Aktion besitzt einen eindeutigen Schlüssel, damit eine erneute Übertragung nicht versehentlich dieselbe Buchung doppelt anlegt.
- Sobald die Verbindung zurückkehrt, versucht Zeitlotse die Warteschlange zu synchronisieren.
- Unterstützt der Browser Background Sync, kann die Synchronisierung im Hintergrund angestoßen werden. Andernfalls erfolgt sie beim erneuten Öffnen der App bzw. bei wiederhergestellter Verbindung.
- Das Dashboard bietet auch ohne Verbindung die passende nächste Aktion an, zum Beispiel **Gehen** nach einem vorgemerkten **Kommen**.
- Fehlt die Anmeldung oder ist der Server nicht erreichbar, bleibt die Buchung vorgemerkt und wird erneut gesendet.
- Ist inzwischen ein anderes Konto angemeldet, wird nichts gebucht. Die Buchung wartet, bis du dich wieder anmeldest.
- Lehnt der Server eine Buchung endgültig ab, erscheint sie unter **Nicht übernommene Buchungen**. Spätere Buchungen werden trotzdem übertragen.

**Offline bedeutet nicht, dass die gesamte Anwendung offline verfügbar ist.** Auswertungen, Einstellungen und Datenbankänderungen benötigen eine Serververbindung. Melde dich nach einer Offline-Phase wieder an und prüfe, ob alle vorgemerkten Buchungen synchronisiert wurden.

### Als App installieren

Unter **Einstellungen → Zeitlotse als App** tippst du auf **Zum Startbildschirm hinzufügen**. Auf Android sowie in Chrome und Edge am Computer öffnet sich der Installationsdialog des Browsers. Bietet der Browser keinen an, zum Beispiel auf dem iPhone, zeigt Zeitlotse dir die nötigen Schritte. In der installierten App ist der Abschnitt ausgeblendet. Voraussetzung ist eine HTTPS-Adresse.

Von Hand geht es so:

- **iPhone/iPad:** Zeitlotse in Safari über eine HTTPS-Adresse öffnen → Teilen → **Zum Home-Bildschirm**. **Abmelden** steht dort oben rechts. Zeigt eine ältere Installation noch ein falsches Symbol, entferne sie vom Home-Bildschirm und füge sie neu hinzu.
- **Android:** Browsermenü öffnen → **App installieren** bzw. **Zum Startbildschirm hinzufügen**.
- **Desktop:** Installationssymbol in der Adressleiste oder das Browsermenü verwenden, sofern der Browser die Installation anbietet.

Die Installation auf dem Gerät ersetzt keine Serverinstallation. Der Dienst und die Datenbank müssen weiterhin auf dem Server laufen.

## Fehlerbehebung

Für Betreiber: zuerst im Projektverzeichnis den Zustand und die Logs prüfen:

```bash
docker compose ps
docker compose logs --tail=200 app
docker compose logs --tail=200 db
curl -i http://127.0.0.1:3180/api/health
```

Wenn du einen anderen `APP_PORT` verwendest, ersetze `3180` durch diesen Port. Die vollständige serverseitige Fehlerbehebung steht auch in der [Installationsanleitung](installation.md#fehlerbehebung).

### „Datenbank ist noch nicht bereit“ oder Health-Check meldet `degraded`

1. Prüfe `docker compose ps` und die Datenbank-Logs.
2. Warte, bis PostgreSQL den Status `healthy` meldet.
3. Prüfe, ob die Werte für `POSTGRES_DB`, `POSTGRES_USER` und `POSTGRES_PASSWORD` in `.env` noch zu dem bereits initialisierten Datenbank-Volume passen.
4. Starte die Anwendung nach Behebung mit `docker compose up -d` neu.

Änderungen an `POSTGRES_PASSWORD` in `.env` ändern nicht automatisch das Passwort eines bestehenden PostgreSQL-Volumes.

### Registrierung lässt sich nicht starten oder SMTP-Hinweis erscheint

Die erste Admin-Ersteinrichtung benötigt kein SMTP. Für zusätzliche Benutzerkonten muss die Registrierung zuerst in `/admin` freigeschaltet und ein funktionierender SMTP-Dienst eingerichtet werden. Hinterlege Host, Port, TLS-Modus, Benutzername, Absender und Passwort in der Administration. Das Passwort wird verschlüsselt gespeichert; beim nächsten App-Neustart übernimmt der Startprozess die gespeicherten Einstellungen. Alternativ kannst du die Werte in `.env` konfigurieren.

Kontrolliere bei Versandproblemen die SMTP-Vorgaben deines Mailanbieters und Spam-/Junk-Ordner. Zeitlotse kann ohne SMTP keine Verifizierungs-, Passwort-Reset- oder E-Mail-MFA-Nachrichten versenden.

### „Für das erste Benutzerkonto wird der einmalige Installationscode benötigt“

Verwende den Installationscode, den `install.sh` nach dem ersten Start im Terminal ausgibt. Falls die Ausgabe nicht mehr verfügbar ist, lies den Wert von `BOOTSTRAP_TOKEN` direkt auf dem Server aus der geschützten Datei `.env`. Gib ihn nicht weiter. Sobald das erste Konto existiert, wird dieser Code nicht mehr für Registrierungen verwendet.

### Anmeldung funktioniert, Passkey oder MFA aber nicht

- Für Passkeys muss `BETTER_AUTH_URL` genau zur verwendeten Origin passen (Schema, Host und Port).
- `WEBAUTHN_RP_ID` muss der Domainname sein, nicht die vollständige URL. Beispiel: `zeit.example.de`.
- Passkeys benötigen HTTPS; `localhost` ist für lokale Tests ausgenommen.
- TOTP-Codes müssen aktuell sein. Prüfe die Uhrzeit des Mobilgeräts.
- E-Mail-MFA benötigt SMTP und eine bestätigte E-Mail-Adresse.
- Verwende bei Verlust des zweiten Faktors einen vorher gesicherten Recovery-Code.

Änderungen in `.env` werden erst nach einem Neustart der Container wirksam.

### API antwortet mit „Ungültiger Request-Ursprung“ (HTTP 403)

Der Browser-Origin wird nicht als vertrauenswürdig erkannt. Setze `BETTER_AUTH_URL` auf die exakte öffentliche Origin, z. B. `https://zeit.example.de`. Zusätzliche Origins können kommasepariert in `TRUSTED_ORIGINS` stehen. Keine Pfade oder Zugangsdaten eintragen, sondern nur Origins mit Schema und Host. Danach `docker compose up -d` ausführen.

### Offline-Buchungen bleiben offen

Stelle eine Internetverbindung her, öffne Zeitlotse erneut und melde dich bei Bedarf wieder an. Warte auf die Synchronisationsmeldung und kontrolliere anschließend den Buchungsverlauf. Eine vom Server abgelehnte Buchung wird nicht stillschweigend verworfen, sondern im Dashboard mit Grund angezeigt. Trage die Zeit bei Bedarf unter **Einstellungen → Manuelle Zeitbuchung** nach und entferne den Eintrag danach mit **Verwerfen**.

### Tagesabschluss wird abgelehnt

Prüfe, ob noch eine Arbeits- oder Pausenbuchung offen ist. Beende zuerst die Arbeitszeit und alle Pausen. Ein bereits abgeschlossener Tag kann nicht erneut abgeschlossen werden. Fehlt ein Arbeitszeitmodell für das Datum, lege in den Einstellungen eines für diesen Zeitraum an oder ziehe den Beginn des vorhandenen vor. Wenn du einen abgeschlossenen Tag berichtigen musst, nutze **Auswertungen → Korrigieren**.

### Manuelle Zeitbuchung wird abgelehnt

Prüfe:
- Der Arbeitstag ist noch offen.
- Das Ende liegt nach dem Beginn und nicht in der Zukunft.
- Beide Zeitpunkte liegen auf vollen Minuten.
- Arbeitszeiten überschneiden sich nicht.
- Eine Pause liegt vollständig innerhalb einer vorhandenen Arbeitszeit.
- Eine Begründung mit mindestens fünf Zeichen ist eingetragen.

### Berufsschul- oder Abwesenheitseintrag wird abgelehnt

Prüfe, ob für dasselbe Datum bereits eine kollidierende Abwesenheit oder Berufsschule erfasst ist. Ein Zeitraum muss chronologisch korrekt sein. Einträge an bereits abgeschlossenen Tagen lassen sich nicht bearbeiten. Lösche den Eintrag, um den Tag wieder zu öffnen, oder verwende eine Journal-Korrektur.

### Gleitzeitsaldo weicht von deiner Erwartung ab

Kontrolliere zuerst das am jeweiligen Tag gültige Arbeitszeitmodell, die Zeitzone, Pausen, Abwesenheits- und Schul-Gutschriften sowie den Status des Tages. Laufende Zeiten sind noch nicht endgültig in das Journal übernommen. Öffne nach dem Tagesabschluss das Journal und vergleiche Ist, Soll und Journal-Saldo.

### Update bricht ab

Das Update-Skript verlangt:
- den ursprünglichen Checkout des Repositorys,
- den Branch `main`,
- ein sauberes Arbeitsverzeichnis ohne lokale Änderungen,
- Zugriff auf GitHub sowie Docker Compose v2.

Lies die ausgegebene Fehlermeldung. Das Skript erstellt vor dem Update ein verschlüsseltes Datenbank-Backup. Bei Build- oder Health-Fehlern setzt es den Anwendungscode auf den vorherigen Commit zurück. Bereits ausgeführte Datenbankmigrationen werden dabei nicht automatisch zurückgesetzt. Sichere Logs und Backup, bevor du weitere Änderungen ausführst.

### Backup kann nicht entschlüsselt oder wiederhergestellt werden

Prüfe, ob die richtige `BACKUP_ENCRYPTION_PASSPHRASE` aus der gesicherten `.env` verwendet wird und ob die Datei vollständig übertragen wurde. Die Passphrase ist nicht aus der Backup-Datei rekonstruierbar. Ohne sie kann das verschlüsselte Backup nicht entschlüsselt werden. Vor einem Restore immer ein aktuelles Backup erstellen; die Wiederherstellung kann den aktuellen Datenbankbestand überschreiben.

## Bekannte Grenzen und nicht implementierte Funktionen

- iCal-Links werden nicht automatisch abgeglichen, und Zeitlotse stellt selbst keinen iCal-Kalender bereit.
- Nach dem Tagesabschluss sind neue Buchungen und Änderungen gesperrt. Möglich sind dann eine Journal-Korrektur oder das Löschen eines Eintrags, das den Tag wieder öffnet.
- Offline werden Zeitaktionen gepuffert, nicht sämtliche Bereiche der Anwendung.
- Der JSON-Export ist kein vollständiges Datenbank- oder Server-Backup.
- Verschlüsselte Datenbank-Backups schützen nicht automatisch die aktive Datenbank auf dem Server. Für Verschlüsselung ruhender Daten ist zusätzlich ein geeignet verschlüsseltes Host-Dateisystem erforderlich.
- Eine technische Trennung der Benutzerkonten bedeutet nicht automatisch DSGVO-Konformität. Betreiber müssen Datenschutzinformationen, Rechtsgrundlagen, Aufbewahrung, Löschung, Hosting und E-Mail-Dienstleister selbst prüfen und vervollständigen.

---

## Für Betreiber: weitere Dokumente

| Dokument | Inhalt |
|---|---|
| [Installationsanleitung](installation.md) | Debian-Installation, Erstkonto, SMTP, Domain, Betrieb, Updates, Backup und Restore |
| [Architektur und Sicherheit](architecture.md) | Systemaufbau, Datenflüsse und Sicherheitsmaßnahmen |
| [Abhängigkeiten](dependencies.md) | Laufzeitpakete, Entwicklungswerkzeuge und externe Systemvoraussetzungen |
| [Benachrichtigungen](notifications.md) | Push und E-Mail, Ereignisse, Grenzwerte, Abmeldung und Technik |
| [Domänenmodell](domain-model.md) | Fachliche Datenobjekte und Berechnungsregeln |
| [Datenbankmigrationen](../database/migrations/README.md) | Regeln für Schemaänderungen und Migrationen |
| [Roadmap](roadmap.md) | Geplante und noch offene Arbeiten |
