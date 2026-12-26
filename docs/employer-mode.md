# Arbeitgebermodus: Konzept

**Status:** Freigegeben und auf `dev` umgesetzt, Stand 26.12.2026. Vor der Übernahme nach `main` steht noch die [rechtliche Prüfung](architecture.md#offene-rechtliche-punkte) aus. Bestandsaufnahme, Vorschläge und offene Fragen unten zeigen den Stand vor der Umsetzung; wie es heute funktioniert, steht in [architecture.md](architecture.md#arbeitgebermodus) und im [Guide](guide.md#arbeitgebermodus). Noch nicht umgesetzt sind Anträge auf Urlaub und Korrekturen, Hinweise zum Arbeitszeitgesetz für den Arbeitgeber sowie alles zu Lizenz und Vermarktung. Alle Aussagen zu Recht sind Arbeitsannahmen und ersetzen keine Rechtsberatung.

## Kurzfassung

**Bereits entschieden:**

- Mitarbeitende können im Arbeitgebermodus nichts ändern. Der Administrator legt alles fest.
- Administratoren können weitere Administratoren bestimmen, zum Beispiel in der Personalabteilung. Alle Administratoren haben dieselben Rechte.

Damit wird der Modus größer als ein reiner Lesezugriff: Administratoren brauchen für fremde Konten alle Eingaben, die heute jede Person für sich selbst macht. Die Rechenlogik lässt sich weiterverwenden, weil sie schon mit einer übergebenen Konto-ID arbeitet.

**Empfohlen wird:**

1. **Sperre als Grundeinstellung:** Im Arbeitgebermodus lehnt der Server jede Änderung durch Mitarbeitende ab, außer sie steht auf einer kurzen Erlaubnisliste.
2. **Nur zugeordnete Mitarbeitende, und nur ab dem Tag der Zuordnung.** Bestehende Konten bleiben privat, bis die Person zustimmt.
3. **Eigene Routen** unter `/api/v1/employer/` zum Lesen und Schreiben. Die Admin-Routen bleiben so datensparsam wie heute.
4. **Kein Zugriff und keine Änderung ohne Protokoll.** Die betroffene Person sieht beides.
5. **Private Notizen bleiben privat.**

Die Vorschläge zu den [offenen Fragen](#9-offene-fragen) wurden mit der Freigabe übernommen.

## 1. Bestandsaufnahme

### Rollen heute

`app_users.role` kennt `admin` und `user`. Das erste Konto wird Administrator, weitere Administratoren ernennt ein Administrator. Jedes Konto ist ein eigener Mandant, eine Firma oder ein Team gibt es im Datenmodell nicht.

### Zugriffe über das eigene Konto hinaus

| Stelle | Wer | Was |
|---|---|---|
| `GET /api/v1/admin/users` | Admin | Liest alle Konten: ID, Kennung, Rolle, Sperre, E-Mail bestätigt, Anmeldeschutz, Monat der Anlage. Keine Namen, E-Mails oder Zeiten; ein Integrationstest sichert das ab |
| `POST /api/v1/admin/users` | Admin | Ändert fremde Konten: sperren, entsperren, abmelden, Rolle ändern, löschen. Protokolliert, aber nur beim Administrator, nicht bei der betroffenen Person |
| `/api/v1/admin/config`, `setup`, `test-mail`, `update` | Admin | Einstellungen der Installation, keine Daten anderer Konten. Vorgaben wirken auf neue Konten |
| `/admin`, `/admin/setup` | Admin | Oberfläche zu diesen Routen |
| `src/server/notification-worker.ts` | System | Liest Zeitdaten aller Konten mit eingeschalteten Hinweisen und benachrichtigt nur das jeweilige Konto |
| `POST /api/setup`, `GET /api/setup/status` | ohne Anmeldung | Prüfen nur, ob schon ein Konto existiert |

Alle übrigen fachlichen Routen leiten die Konto-ID aus der Sitzung ab. Auch Administratoren sehen dort nur ihre eigenen Daten.

### Zugriffe außerhalb der Anwendung

- Wer Server oder Datenbank betreibt, kann alles lesen. Das steht so auch in den Datenschutzhinweisen.
- **Umweg über das Zurücksetzen von Passwörtern:** Ein Administrator kann einen eigenen Mailserver eintragen. Kennt er die E-Mail-Adresse einer Person, kann er ihr Passwort zurücksetzen lassen, die Mail abfangen und sich als sie anmelden. Heute kennt er die Adressen aus Zeitlotse nicht, im Arbeitgebermodus schon. Dieser Weg umginge das Zugriffsprotokoll. Ein zweiter Faktor per Authenticator-App schützt davor, ein E-Mail-Code nicht. Siehe [Abschnitt 5](#5-missbrauchsschutz).

### Was im Arbeitgebermodus nicht mehr passt

- **Mitarbeitende bestimmen ihr Konto selbst:** Sie ändern Sollzeit, Urlaubsanspruch und Gleitzeitsaldo, löschen Buchungen und öffnen abgeschlossene Tage. Im Arbeitgebermodus müssen diese Wege gesperrt und für Administratoren neu gebaut werden.
- **Mitarbeitende löschen ihr Konto samt allen Zeiten sofort und endgültig.** Das kann Aufbewahrungspflichten des Arbeitgebers verletzen.
- **Stempeln nimmt frühere Zeitpunkte an:** Für Offline-Buchungen akzeptiert `/api/v1/clock` Zeitpunkte bis zu sieben Tage zurück und kennzeichnet sie nicht. Über einen direkten API-Aufruf ließe sich damit eine Zeit nachtragen, obwohl Änderungen gesperrt sind.
- **Das Protokoll hängt am Konto:** Wird das Konto gelöscht, verschwinden auch die Einträge in `audit_events`.
- **Neue Konten entstehen nur über die Registrierung.** Ein Weg zur Anlage durch Administratoren fehlt.
- **Der Einrichtungsassistent ist überspringbar** (`POST /api/v1/admin/setup`). Ohne Auswahl muss „Einzelnutzung“ gelten.
- **Die Anmeldeseite zeigt „Registrieren“ immer**, auch bei geschlossener Registrierung.

## 2. Rollenmodell

### Rollen im Arbeitgebermodus

Es bleibt bei den zwei vorhandenen Rollen. Arbeitgeber-Verwaltung und Administrator sind dieselbe Rolle.

| Rolle | Darf | Darf nicht |
|---|---|---|
| **Administrator** (Arbeitgeber, Personalabteilung) | Installation einstellen, Konten anlegen, weitere Administratoren bestimmen, Daten aller zugeordneten Mitarbeitenden sehen und ändern | Notizen und Anmeldedaten anderer sehen |
| **Mitarbeitende** | Stempeln, eigene Daten und Zugriffe darauf ansehen, Nachweis und Datenexport laden | Etwas festlegen oder ändern, fremde Daten sehen |

Folgen, die du kennen solltest:

- Wer in der Personalabteilung Administrator ist, kann auch Mailserver, Updates und den Modus ändern. Umgekehrt sieht jede technische Betreuung mit Administratorrechten alle Zeiten. Ein getrenntes Recht ließe sich später ergänzen.
- Administratoren können auch ihre **eigenen** Zeiten ändern. In kleinen Betrieben mit nur einem Administrator geht es nicht anders. Es wird protokolliert und ist für andere Administratoren sichtbar.
- Es gibt nur einen Arbeitgeber je Installation. Vorgesetzte, die nur ihr Team sehen, sind nicht enthalten.

### Wer was ändern darf

| Bereich | Mitarbeitende | Administrator |
|---|---|---|
| Kommen, Gehen, Pause stempeln | Ja (Annahme, [Frage 5](#9-offene-fragen)) | Für sich selbst |
| Zeiten nachtragen, ändern, löschen | Nein | Ja |
| Tage abschließen, öffnen, löschen | Nein | Ja, auch gesammelt für einen Zeitraum bis gestern |
| Arbeitszeitmodell, Zeitzone, Bundesland | Nein | Ja |
| Urlaubsanspruch und Übertrag | Nein | Ja |
| Urlaub, Krankheit, Feiertage, freie Tage, Berufsschule, Bereitschaft, iCal-Import | Nein | Ja |
| Startsaldo und Saldokorrekturen | Nein | Ja, mit Begründung |
| Name, E-Mail, Arbeitgeber, Personal- und Zeitausweisnummer, Volljährigkeit | Nein | Ja |
| Konto löschen | Nein | Ja, mit Warnung vor laufenden Aufbewahrungsfristen |
| Passwort, zweiter Faktor, Passkeys, Sitzungen | Ja | Nur überall abmelden |
| Benachrichtigungen, Stundenanzeige, Hinweise | Ja | Nein |
| Private Tagesnotizen | Ja | Nein, auch nicht sichtbar |

Die letzten drei Zeilen betreffen nur Sicherheit und Darstellung, nicht die Arbeitszeit. Passwörter und zweite Faktoren dürfen Administratoren nicht festlegen, sonst könnten sie sich als die Person anmelden.

**Umsetzung:** `writeRoute` und `postRoute` lehnen Änderungen im Arbeitgebermodus ab, sofern die Route nicht ausdrücklich freigegeben ist. So bleibt eine vergessene oder neue Route gesperrt statt offen. Das betrifft auch die Namensänderung über Better Auth (`/update-user`). Die Oberfläche blendet gesperrte Eingaben aus, maßgeblich ist aber der Server. Der persönliche Einrichtungsassistent entfällt für Mitarbeitende; an seine Stelle tritt der Hinweis aus [Abschnitt 4](#4-transparenz).

**Fehler melden:** Wer nichts ändern kann, muss falsche Zeiten beanstanden können, auch wegen des Rechts auf Berichtigung (Art. 16 DSGVO). Vorschlag für Version 1: ein sichtbarer Kontakt neben den eigenen Zeiten. Anträge für Korrekturen und Urlaub mit Genehmigung wären ein eigener Schritt.

### Welche Felder der Arbeitgeber sieht

Empfohlen ist eine feste Positivliste. Alles, was nicht darauf steht, ist gesperrt, auch später hinzugefügte Felder.

| Daten | Für Administratoren sichtbar | Begründung |
|---|---|---|
| Name, E-Mail, Personalnummer, Zeitausweisnummer | Ja | Zuordnung und Kontoverwaltung |
| Kommen, Gehen, Pausen | Ja | Kern der Arbeitszeiterfassung |
| Tagesstatus, Soll, Ist, Saldo | Ja | Ausdrücklich gewünscht |
| Arbeitszeitmodell | Ja | Ohne Sollzeit ist der Saldo nicht nachvollziehbar |
| Saldokorrekturen mit Betrag, Zeitpunkt und Begründung | Ja | Bucht der Administrator. Die betroffene Person sieht sie ebenfalls |
| Urlaub, Anspruch, Rest | Ja | Ausdrücklich gewünscht |
| Freie Tage, Gleittage, Freistellungen, Berufsschule, Bereitschaft (Stunden) | Ja | Beeinflussen Soll und Saldo |
| Krankheit als Art der Abwesenheit | **Entscheidung** | Der Arbeitgeber braucht sie meist für die Entgeltfortzahlung, sie ist aber ein Gesundheitsdatum (Art. 9 DSGVO). Vorschlag: in der Einzelansicht sichtbar, in Übersichten nur „abwesend“ |
| Beschreibungen von Abwesenheiten und Bereitschaft | Nur vom Administrator eingetragene | Vor der Zuordnung selbst geschriebene Texte bleiben privat. Beim Eintragen weist die App darauf hin, keine Diagnosen zu notieren |
| Tagesnotizen, Notizen an Buchungen | Nein | Wurden als private Notizen geschrieben |
| Hinweise zum Arbeitszeitgesetz | **Entscheidung** | Für den verantwortlichen Arbeitgeber nützlich, wirkt aber schnell wie eine Leistungskontrolle. Vorschlag: vorerst nein |
| Datum der Volljährigkeit (`minor_until`) | Ja | Der Administrator pflegt es für die strengeren Regeln bei Minderjährigen. Entspricht dem Geburtsdatum, daher nur in der Einzelansicht |
| iCal-Links, Benachrichtigungen, Geräte, Sitzungen, IP-Adressen, Passkeys, Diagnose | Nein | Für den Zweck nicht nötig |

Das vorhandene PDF enthält Tagesnotizen und Beschreibungen, die Auswertung enthält Tagesnotizen. Beide dürfen deshalb nicht unverändert weitergegeben werden.

## 3. Datenschutz

Die folgenden Punkte muss der jeweilige Betreiber rechtlich prüfen lassen. Die Kurzliste steht in [architecture.md](architecture.md#offene-rechtliche-punkte).

### Rechtsgrundlage

- **§ 26 Abs. 1 BDSG** ist die naheliegende, aber unsichere Grundlage. Der EuGH hat zu einer fast gleichlautenden hessischen Vorschrift entschieden, dass nationale Regeln nach **Art. 88 DSGVO** spezifischer sein müssen als die DSGVO selbst ([C-34/21](https://curia.europa.eu/juris/liste.jsf?num=C-34/21), Einordnung bei [CMS](https://cms.law/de/deu/legal-updates/eugh-keine-generalklauseln-im-beschaeftigtendatenschutz)). Ein pauschaler Verweis auf § 26 BDSG genügt daher voraussichtlich nicht.
- Als Alternative kommt **Art. 6 Abs. 1 DSGVO** infrage: Buchstabe c (gesetzliche Pflicht zur Zeiterfassung), b (Arbeitsvertrag) und f (berechtigtes Interesse).
- **Krankheit** fällt unter Art. 9 DSGVO und braucht eine zusätzliche Grundlage, etwa Art. 9 Abs. 2 Buchstabe b DSGVO mit § 26 Abs. 3 BDSG.
- **Einwilligung** trägt im Arbeitsverhältnis selten, weil sie freiwillig sein muss. Die Zustimmung zur Zuordnung ist deshalb als Schutz bestehender Konten gedacht, nicht als Rechtsgrundlage.
- **Im Wandel:** Ein Beschäftigtendatengesetz und eine Reform des Arbeitszeitgesetzes waren 2026 in Diskussion. Den Stand zum Jahresende konnte ich nicht verlässlich klären. Vor der Veröffentlichung erneut prüfen.

### Änderungen an der Datenschutzseite

Mehrere Aussagen in `src/app/privacy/page.tsx` wären im Arbeitgebermodus **falsch** und müssen vom Modus abhängen:

| Abschnitt | Heute | Im Arbeitgebermodus nötig |
|---|---|---|
| 2 | Nummern und Arbeitgeber sind freiwillig | Herkunft der Daten: Arbeitgeber legt Konto mit Name und E-Mail an |
| 3 | „ausschließlich der persönlichen Arbeitszeitverwaltung“, kein Zugriff durch andere, Administratoren sehen nur Kennungen | Zwecke des Arbeitgebers, einsehbare Felder, Protokoll |
| 4 | „Andere Nutzer sehen deine Zeiten nicht.“ | Wer lesen darf und was privat bleibt |
| 5 | Nur technische Dienstleister | Stellen beim Arbeitgeber, die Daten erhalten, etwa die Lohnabrechnung |
| 6 | Allgemeiner Hinweis | Konkrete Fristen des Arbeitgebers |
| 7 | Konto selbst löschen | Löschung und Berichtigung über den Arbeitgeber |

Die Betreiberangaben in `src/lib/privacy-details.ts` haben schon Felder für Rechtsgrundlage, Fristen und Dienstleister. Neu wäre ein Feld für interne Empfänger. Auch die Texte in `/admin` und der Guide sind anzupassen.

### Aufbewahrung und Löschung

Zeitlotse löscht Zeitdaten heute nie automatisch. Für den Arbeitgebermodus stehen sich zwei Pflichten gegenüber:

- **Mindestens aufbewahren:** Nach [§ 16 Abs. 2 ArbZG](https://www.gesetze-im-internet.de/arbzg/__16.html) sind Nachweise mindestens zwei Jahre aufzubewahren. Je nach Betrieb kommen Fristen aus Mindestlohn-, Steuer- und Handelsrecht hinzu.
- **Nicht länger als nötig:** Danach verlangt die DSGVO ein Löschkonzept.

Vorschlag für Version 1: keine automatische Löschung, aber eine Pflichtangabe zur Speicherdauer vor dem Einschalten. Ein automatisches Löschen nach Frist wäre ein eigenes Vorhaben, weil Journal und Protokoll absichtlich unveränderlich sind. Backups werden standardmäßig nach 90 Tagen entfernt, die sieben neuesten bleiben immer. Gelöschte Personen können dort also länger enthalten sein.

**Austritt:** Konto sperren, Nachweise bleiben bis zum Fristende, danach löscht ein Administrator das Konto. Mitarbeitende können ihr Konto nicht selbst löschen, sondern wenden sich an den Arbeitgeber.

### Auftragsverarbeitung

- Betreibt der Arbeitgeber Zeitlotse selbst, ist er Verantwortlicher. Mit Hosting- und Mailanbieter braucht er in der Regel Verträge nach Art. 28 DSGVO.
- Betreibt jemand anderes die Installation für ihn, zum Beispiel du, ist diese Person Auftragsverarbeiter. Dann braucht es einen Vertrag, eine Beschreibung der technischen und organisatorischen Maßnahmen und eine Liste der Unterauftragnehmer.
- Das Projekt, das nur die Software bereitstellt, verarbeitet keine Daten. Das gilt nicht mehr, sobald Fernwartung oder Support Einblick in echte Daten geben.

### Weitere Prüfpunkte

- **Betriebsrat:** § 87 Abs. 1 Nr. 6 BetrVG betrifft technische Einrichtungen, die Verhalten oder Leistung überwachen können, Nr. 1 und 2 betreffen Ordnung und Lage der Arbeitszeit. Das BAG hat nur ein *Initiativrecht* zur Einführung elektronischer Zeiterfassung verneint ([1 ABR 22/21](https://www.bundesarbeitsgericht.de/entscheidung/1-abr-22-21/)). Bei der Ausgestaltung ist weiter mit Mitbestimmung zu rechnen. Im öffentlichen Dienst gilt Personalvertretungsrecht.
- **Datenschutz-Folgenabschätzung** nach Art. 35 DSGVO: prüfen, besonders wegen Krankheitsdaten und möglicher Überwachung.
- **Verzeichnis der Verarbeitungstätigkeiten** nach Art. 30 DSGVO und gegebenenfalls Datenschutzbeauftragte nach § 38 BDSG.

## 4. Transparenz

Information muss vor dem ersten Zugriff ankommen, nicht erst auf Nachfrage. Vorgeschlagen sind vier Stellen:

1. **Einladungsmail:** nennt Arbeitgeber und Einsehbarkeit, mit Link zu den Datenschutzhinweisen.
2. **Erste Anmeldung:** Hinweis vor dem Einrichtungsassistenten. Die Person bestätigt die Kenntnisnahme, der Zeitpunkt wird gespeichert. Das ist keine Einwilligung.
3. **Dauerhaft:** kurze Zeile auf der Startseite und ein Abschnitt in den Einstellungen.
4. **An den Daten:** von einem Administrator eingetragene oder geänderte Zeiten sind gekennzeichnet, mit Person, Zeitpunkt und Begründung. Bei Notizen steht „Nur für dich“.

Textvorschlag für die erste Anmeldung:

> **Dein Arbeitgeber verwaltet deine Arbeitszeiten**
>
> Dieses Konto wurde von **[Arbeitgeber]** angelegt. Die Administratoren dort sehen und verwalten ab dem **[Datum]** deine Buchungen, Pausen, Tagesabschlüsse, Salden, dein Arbeitszeitmodell sowie Urlaub und Abwesenheiten.
>
> Du stempelst selbst. Änderungen nimmt dein Arbeitgeber vor. Stimmt etwas nicht, wende dich an **[Kontakt]**.
>
> Deine Notizen und Anmeldedaten sehen die Administratoren in Zeitlotse nicht. Jeder Zugriff und jede Änderung wird protokolliert. Unter **Einstellungen → Zugriffe auf meine Daten** siehst du, wer wann was geöffnet oder geändert hat.
>
> [Datenschutzhinweise lesen] [Verstanden]

„In Zeitlotse“ ist bewusst gewählt: Wer die Datenbank betreibt, kann technisch weiterhin alles lesen.

### Auskunftsrecht

- **Selbstauskunft:** Der vorhandene JSON-Export bleibt für alle verfügbar und enthält künftig auch die Zugriffe. Heute fehlt darin, wer ein Ereignis ausgelöst hat.
- **Zugriffsliste:** Zeitpunkt, Person, Bereich und Zeitraum, neueste zuerst.
- **Ohne Zugang zum Konto,** etwa nach dem Austritt: Auskunft über den Kontakt in den Datenschutzhinweisen. Der Arbeitgeber braucht dafür einen Export, der ebenfalls protokolliert wird. Er enthielte mehr als die Positivliste, deshalb offen in [Frage 8](#9-offene-fragen).
- **Name oder Funktion:** Protokolldaten können unter das Auskunftsrecht fallen (EuGH [C-579/21](https://curia.europa.eu/jcms/upload/docs/application/pdf/2023-06/cp230107de.pdf)). Ob auch der Name der zugreifenden Person offenzulegen ist, muss geprüft werden. Vorschlag: Namen zeigen und die Berechtigten vorher informieren.

## 5. Missbrauchsschutz

### Bedingungen für jeden Zugriff und jede Änderung

Alle Bedingungen müssen gelten, sonst liefert und ändert der Server nichts:

1. Der Arbeitgebermodus ist aktiv.
2. Das anfragende Konto ist Administrator und nicht gesperrt.
3. Das Zielkonto ist zugeordnet und die Person informiert.
4. Der Zeitraum beginnt frühestens am Tag der Zuordnung.
5. Der Protokolleintrag wurde geschrieben.

Die Regeln 1 bis 4 gehören als reine Funktion nach `src/domain/`. Prüfung, Protokoll und Abfrage laufen in einer Transaktion. Nicht zugeordnete und unbekannte Konten erhalten dieselbe Antwort (404).

### Protokoll

Empfohlen wird die vorhandene Tabelle `audit_events`: `user_id` ist die betroffene, `actor_user_id` die zugreifende Person. Für die App-Datenbankrolle ist sie bereits nur anfügbar.

- **Inhalt:** Bereich (zum Beispiel Auswertung, Urlaub, PDF), Zeitraum, Zeitpunkt und Name der zugreifenden Person zu diesem Zeitpunkt. Der Name ist nötig, weil `actor_user_id` beim Löschen ihres Kontos leer wird. Keine abgerufenen Werte.
- **Änderungen:** vorheriger und neuer Wert, Person, Zeitpunkt und eine Begründung, wenn erfasste Zeiten, abgeschlossene Tage oder der Saldo betroffen sind. Erfasste Zeiten verschwinden so nie unbemerkt.
- **Übersichten** mit Zeitdaten mehrerer Personen erzeugen einen Eintrag je Person. Eine reine Namensliste ohne Zeitdaten nicht.
- **Anzeige:** Gleiche Zugriffe eines Tages werden zusammengefasst, gespeichert bleibt jeder einzelne.
- **Ebenfalls sichtbar:** Ernennung und Entzug von Administratoren, Moduswechsel sowie Sperren, Abmelden und Rollenänderungen am eigenen Konto.

### Weitere Maßnahmen

- Anzeige von Daten verlangt kein Passwort, da reine Lesezugriffe sonst unbenutzbar werden. Änderungen verlangen es wie bei `adminWriteRoute`. Die Oberfläche fragt es einmal je geöffneter Seite ab, wie heute in der Nutzerverwaltung.
- **Offline gestempelte Zeiten** werden gekennzeichnet, mit Zeitpunkt des Eingangs. Alternativ nimmt der Server im Arbeitgebermodus nur die aktuelle Uhrzeit an; dann entfällt das Stempeln ohne Netz.
- **Zweiter Faktor als Pflicht** für Administratoren. Ein Passkey allein genügt nicht, weil die Anmeldung nur mit Passwort daneben möglich bleibt. Ein gestohlenes Passwort öffnet sonst die Daten der ganzen Belegschaft.
- **Gegen den Umweg über Passwort-Mails:** Nach jedem Zurücksetzen zeigt Zeitlotse der Person bei der nächsten Anmeldung einen Hinweis. Änderungen am Mailserver werden allen Mitarbeitenden angezeigt. Ganz verhindern lässt sich der Umweg nicht.

### Grenzen

Zugriffe über Server, Datenbank und Backups erscheinen nicht im Protokoll. Wer dort Zugang hat, kann es auch verändern. Mit der Löschung des Kontos verschwindet das Protokoll. Diese Grenzen gehören in die Datenschutzhinweise.

## 6. Einrichtung, Moduswechsel und Migration

### Einstellung

Neuer Schlüssel `operation_mode` in `app_settings` mit `single` (Einzelnutzung) oder `employer`. Fehlt er, gilt `single`.

- **Ersteinrichtung:** Die Auswahl erscheint als Schritt im Assistenten `/admin/setup`. Bei „Arbeitgeber“ entfällt der Schritt zur Registrierung. Wer den Assistenten überspringt, erhält Einzelnutzung.
- **Voraussetzungen für „Arbeitgeber“:** eingerichteter E-Mail-Versand und vollständige Angaben für die Datenschutzseite.
- **Späterer Wechsel:** eigene Aktion mit Passwort, Erklärung der Folgen und eingetipptem Bestätigungswort. Das allgemeine Speichern der Konfiguration kann den Modus nicht ändern.
- **Registrierung:** Im Arbeitgebermodus lehnt der Server sie ab, unabhängig vom gespeicherten Wert `registration_enabled`. Beim Zurückwechseln bleibt sie geschlossen, bis ein Administrator sie öffnet.

### Konten anlegen

Der Administrator gibt Name und E-Mail an, auf Wunsch Personalnummer und Arbeitszeitmodell. Die Person erhält einen Link und legt ihr Passwort selbst fest. Der Administrator kennt es nie.

Zu beachten: Der vorhandene Link zum Zurücksetzen gilt nur eine Stunde und bestätigt die E-Mail-Adresse nicht. Ohne Bestätigung ist keine Anmeldung möglich. Einladungen brauchen deshalb eine längere Gültigkeit, eine Bestätigung beim Einlösen und eine Funktion zum erneuten Senden.

### Bestehende Installationen

| Fall | Verhalten |
|---|---|
| Update ohne Zutun | Bleibt Einzelnutzung. Registrierung und alle Konten unverändert, keine Daten werden sichtbar |
| Administrator wechselt in den Arbeitgebermodus | Registrierung schließt. Vorhandene Konten bleiben nutzbar und **privat** |
| Vorhandenes Konto soll zu Mitarbeitenden gehören | Administrator schickt über die Kontokennung eine Anfrage, die Person nimmt sie in der App an. Einsehbar und änderbar ist nur die Zeit ab Annahme, ab dann entfallen die eigenen Änderungsrechte. Frühere Zeiten kann die Person nur noch ansehen. Abwesenheiten und Berufsschulvorlagen, die über den Tag der Annahme reichen, werden dort geteilt |
| Person lehnt ab | Konto bleibt privat. Der Arbeitgeber kann ein neues Konto mit anderer E-Mail-Adresse anlegen |
| Wechsel zurück zur Einzelnutzung | Zugriff endet sofort, Zuordnungen werden aufgehoben, Zeiten und Protokoll bleiben. Alle verwalten ihr Konto wieder selbst. Vorher Nachweise exportieren |

Technisch genügt dafür voraussichtlich je Konto ein Datum „zugeordnet ab“; ist es leer, bleibt das Konto privat. Es ist zugleich die Grenze für den einsehbaren Zeitraum. Ein Zeitraum aus einer früheren Zuordnung wäre nach Rück- und erneutem Wechsel nicht mehr einsehbar.

Der Gesamtsaldo enthält auch Zeiten vor der Zuordnung. Vorschlag: nur die Veränderung ab der Zuordnung zeigen. Einen Übertrag bucht der Administrator nach Absprache mit Begründung.

Das Schema bekommt eine neue Migration `022_…`, bestehende Dateien bleiben unverändert.

## 7. Lizenz und Vermarktung

Nur Bestandsaufnahme, nichts wurde geändert.

### Ausgangslage

- Zeitlotse steht unter **AGPL-3.0-only**. Verkauf, kostenpflichtiges Hosting und Support sind damit erlaubt. Auch andere dürfen das, und niemand kann es ihnen verbieten.
- Wer eine **veränderte** Version über ein Netzwerk anbietet, muss den Nutzern nach Abschnitt 13 den Quellcode anbieten. Die Oberfläche enthält heute keinen Link dorthin.
- Ein zusätzliches Angebot unter **anderer Lizenz** kann nur machen, wer die Rechte am gesamten Code hat. Laut [CONTRIBUTING.md](../CONTRIBUTING.md) behalten Beitragende ihr Urheberrecht und erlauben nur die AGPL. Je mehr fremde Beiträge, desto schwerer wird dieser Weg. Eine Regelung dafür sollte vor dem ersten größeren fremden Beitrag stehen.
- Große Teile der Commits stammen laut Git-Verlauf von einem KI-Werkzeug. Was das für Urheberrecht und eine zweite Lizenz bedeutet, sollte geprüft werden.

### Betroffene Dateien

| Datei | Warum |
|---|---|
| `LICENSE`, `package.json` (`license`), `README.md` | Nur bei einer anderen oder zweiten Lizenz |
| `CONTRIBUTING.md` | Rechte an Beiträgen, falls eine zweite Lizenz geplant ist |
| `THIRD_PARTY_NOTICES.md`, `scripts/third-party-notices.mjs` | Lizenztexte müssen bei Weitergabe beiliegen. Besonders beachten: `ical.js` und `web-push` (MPL-2.0), `caniuse-lite` (CC-BY-4.0) |
| `src/app/privacy/page.tsx`, `src/lib/privacy-details.ts` | Rollen von Verantwortlichem und Auftragsverarbeiter |
| `docs/installation.md`, `docs/guide.md`, `llms.txt`, `docs/index.html` | Beschreiben heute den Selbstbetrieb |
| `src/server/updates.ts`, `scripts/update.sh` | Updates kommen fest aus diesem Repository |

### Was es noch nicht gibt

- Nutzungsbedingungen, Preis- und Supportvereinbarung, Haftungsregelung
- Vertrag zur Auftragsverarbeitung mit technischen und organisatorischen Maßnahmen und Liste der Unterauftragnehmer
- Impressum und Quellcode-Link in der Oberfläche
- Regeln für Name und Logo „Zeitlotse“, einschließlich Markenprüfung
- Geprüfte Bedingungen des Feiertagsdienstes Nager.Date für gewerbliche Nutzung
- Die in der [Roadmap](roadmap.md) offene externe Sicherheitsprüfung

**Vorbereitung ohne Umsetzung:** eine Installation je Kunde. Zeitlotse trennt Konten, aber keine Firmen. Mehrere Arbeitgeber in einer Installation wären ein eigenes, großes Vorhaben. Lizenzschlüssel, Bezahlfunktionen oder gesperrte Funktionen werden in Phase B nicht eingebaut.

## 8. Vorschlag für die CLAUDE.md

**Deine Entscheidung.** Da Administratoren jetzt auch schreiben, reicht die Änderung weiter als zunächst vorgeschlagen. Die CLAUDE.md ist unverändert. Ohne diese Änderung ist Phase B ein Regelverstoß.

Die Admin-Regel kann im Kern bestehen bleiben, wenn Zeitdaten nur über eigene Arbeitgeber-Routen laufen. Auch das Anlegen über `adminWriteRoute` hält sie ein: Name und E-Mail gehen hinein, die Antwort enthält nur die Kennung.

### Regel zu schreibenden Routen und Administration

Heute:

> Admin-Routen nutzen `adminWriteRoute`/`adminReadRoute` und geben nie Namen, E-Mails oder Zeitdaten anderer Konten aus.

Neu:

> Admin-Routen nutzen `adminWriteRoute`/`adminReadRoute` und geben nie Namen, E-Mails oder Zeitdaten anderer Konten aus. **Einzige Ausnahme für fremde Daten sind die Routen unter `/api/v1/employer/` über `employerReadRoute` und `employerWriteRoute`.**

### Regel zu `user_id`

Heute:

> `user_id` nur aus der Session ableiten. Jede fachliche Abfrage filtert danach, auch bei bekannter Datensatz-ID.

Neu:

> `user_id` nur aus der Session ableiten. Jede fachliche Abfrage filtert danach, auch bei bekannter Datensatz-ID. **Nur `employerReadRoute` und `employerWriteRoute` nehmen eine fremde Konto-ID an und geben sie erst nach bestandener Rechteprüfung weiter.**

### Neue Regel

> Arbeitgebermodus: Mitarbeitende ändern nichts außer auf Routen, die ausdrücklich dafür freigegeben sind; neue Schreibrouten sind gesperrt. Administratoren lesen und ändern fremde Daten nur bei aktivem Modus, für zugeordnete Konten und ab dem Tag der Zuordnung. Jeder Zugriff und jede Änderung wird in derselben Transaktion in `audit_events` protokolliert, mit dem Administrator als `actor_user_id`. Ausgegeben werden nur Felder der Positivliste in `docs/employer-mode.md`, nie private Notizen. Die Rechteprüfung liegt in `src/domain/` und hat Tests.

**Alternative:** Regeln unverändert lassen. Dann ist nur ein eingeschränkter Modus möglich, in dem der Administrator Konten anlegt und Mitarbeitende ihre Nachweise selbst als PDF weitergeben. Einblick und Verwaltung durch den Arbeitgeber entfallen.

## 9. Offene Fragen

### Entschieden

- **Rollen:** Administrator und Arbeitgeber sind dieselbe Rolle. Administratoren bestimmen weitere, etwa in der Personalabteilung.
- **Änderungen:** Mitarbeitende können nichts ändern, der Administrator legt alles fest. Daraus folgt, dass sie ihr Konto auch nicht selbst löschen können.

### Nötig für den Beginn von Phase B

Zu jeder Frage steht mein Vorschlag. „Alles wie vorgeschlagen“ genügt als Antwort.

1. **Regeln:** Gibst du die Änderungen aus [Abschnitt 8](#8-vorschlag-für-die-claudemd) frei? *Vorschlag: ja, ich trage sie dann zu Beginn von Phase B ein.*
2. **Umfang:** Phase B sah nur Lesezugriff und Kontoanlage vor. Soll sie um das Schreiben für Administratoren wachsen? *Vorschlag: ja, in drei Schritten: Modus, Kontoanlage und Sperre; dann Einsicht mit Protokoll; dann Verwaltung. Der Modus wird erst wählbar, wenn alle drei fertig sind, sonst könnte niemand Fehler berichtigen.*
3. **Krankheit:** Wo ist die Art „Krankheit“ sichtbar? *Vorschlag: in der Einzelansicht, in Übersichten nur „abwesend“.*
4. **Bestehende Konten:** Erst nach Annahme durch die Person und nur ab diesem Tag einsehbar? *Vorschlag: ja.*
5. **Stempeln:** Stempeln Mitarbeitende Kommen, Gehen und Pause weiterhin selbst, auch ohne Netz? *Vorschlag: ja, offline gestempelte Zeiten werden gekennzeichnet.*
6. **Tagesabschluss:** Wer schließt Tage ab? *Vorschlag: der Administrator, gesammelt für einen Zeitraum. Ein automatischer Abschluss könnte später folgen.*
7. **Konten ohne E-Mail:** Müssen Mitarbeitende ohne E-Mail-Adresse oder Installationen ohne Mailserver unterstützt werden? *Vorschlag: nein, Einladung nur per E-Mail.*
8. **Export durch den Arbeitgeber:** Soll er neben dem PDF einen vollständigen Export für Auskunftsersuchen erhalten, auch mit privaten Notizen? *Vorschlag: vorerst nur das PDF ohne Notizen.*
9. **Protokoll:** Sollen Mitarbeitende den Namen der zugreifenden Person sehen? *Vorschlag: ja.*
10. **Zweiter Faktor:** Pflicht für Administratoren im Arbeitgebermodus? *Vorschlag: ja, zweiter Faktor. Ein Passkey allein schützt nicht vor einem gestohlenen Passwort.*

### Kann später entschieden werden

11. **Hinweise zum Arbeitszeitgesetz** für den Arbeitgeber anzeigen? *Vorschlag: vorerst nein.*
12. **Anträge:** Sollen Mitarbeitende Urlaub und Korrekturen in der App beantragen können? *Vorschlag: als eigener Schritt nach Phase B.*
13. **Vermarktung:** Hosting durch dich, Support oder zweite Lizenz? *Davon hängt ab, ob `CONTRIBUTING.md` bald eine Regelung braucht.*
14. **Rechtsprüfung:** Wer prüft Datenschutztext, Hinweise und Verträge, bevor der Modus in `main` erscheint? *Vorschlag: vorher eine Fachperson beauftragen und den Modus bis dahin nur auf `dev` anbieten.*
