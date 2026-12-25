# Mitwirken an Zeitlotse

Danke für dein Interesse an Zeitlotse! Fehlerberichte, Verbesserungsvorschläge, Dokumentation und Codebeiträge sind willkommen.

## Vor dem Start

- Lies die [README](README.md), den [Benutzer-Guide](docs/guide.md) und – bei technischen Änderungen – die [Architektur-Dokumentation](docs/architecture.md).
- Prüfe bestehende Issues und Pull Requests, damit keine Arbeit doppelt entsteht.
- Für größere Änderungen oder neue Funktionen eröffne zuerst ein Issue und stimme den Umfang ab.

## Fehler melden und Funktionen vorschlagen

Erstelle ein GitHub-Issue mit einer aussagekräftigen Überschrift und möglichst konkreten Angaben.

Bei Fehlern helfen insbesondere:
- erwartetes und tatsächliches Verhalten;
- reproduzierbare Schritte;
- betroffene Version beziehungsweise Commit;
- relevante, zuvor bereinigte Fehlermeldungen.

Entferne vor dem Teilen von Logs oder Screenshots immer Passwörter, Tokens, E-Mail-Adressen, personenbezogene Daten, interne Hostnamen und andere vertrauliche Informationen.

Sicherheitslücken gehören **nicht** in öffentliche Issues. Melde sie vertraulich über die Kontaktmöglichkeit auf dem [GitHub-Profil des Projektverantwortlichen](https://github.com/paulipauli130).

## Entwicklungsumgebung

Zeitlotse verwendet Node.js 22, npm, PostgreSQL und Docker Compose. Für die vollständigen Ende-zu-Ende-Tests wird zusätzlich Playwright Chromium benötigt.

1. Repository klonen:
   ```bash
   git clone https://github.com/paulipauli130/zeitlotse.git
   cd zeitlotse
   ```
2. Abhängigkeiten installieren:
   ```bash
   npm ci
   ```
3. Für Datenbank- und Anwendungstests eine lokale Entwicklungsumgebung gemäß [Installationsanleitung](docs/installation.md) und den vorhandenen Projektkonfigurationen einrichten.

Verwende ausschließlich Testdaten. Übernimm niemals echte Zugangsdaten, produktive Datenbank-Dumps oder persönliche Arbeitszeitdaten in deine Entwicklungsumgebung oder in einen Beitrag.

## Änderungen entwickeln

Der zentrale Entwicklungsbranch des Projekts ist `dev`. Die laufende interne Entwicklung findet dort statt. `main` bleibt der freigegebene Release-Branch und wird nur über geprüfte Zusammenführungen aus `dev` aktualisiert.

- Externe oder parallel entwickelte Beiträge starten von `dev` und verwenden einen eigenen Feature-Branch.
- Halte Änderungen fokussiert und vermeide sachfremde Refactorings.
- Orientiere dich an der bestehenden Architektur, Namensgebung und Formatierung.
- Ergänze oder aktualisiere Tests für geändertes Verhalten.
- Bei Datenbankänderungen: Erstelle eine neue, fortlaufend nummerierte Migration. Bereits angewendete Migrationen dürfen nicht nachträglich verändert werden.
- Aktualisiere die Dokumentation und `llms.txt`, wenn sich Installation, Konfiguration, Betrieb, Schnittstellen oder fachliches Verhalten ändern.
- Füge keine Secrets, lokalen `.env`-Dateien, Backups, Datenbank-Dumps oder personenbezogenen Daten hinzu.
- Behaupte keine Produktionsreife oder rechtliche Konformität, die nicht nachgewiesen wurde.

## Qualitätsprüfungen

Führe vor dem Pull Request die relevanten Prüfungen aus. Die vollständige CI-Prüfung verwendet:

```bash
npm ci
npm run lint
npm run typecheck
npm test
# benötigt eine PostgreSQL-Instanz, siehe docs/dependencies.md
npm run test:integration
npm run test:e2e
npm run build
```

Die Ende-zu-Ende-Tests benötigen eine installierte Playwright-Browserumgebung. Die GitHub-Actions-CI führt darüber hinaus unter anderem Shell-Prüfungen, Datenbank-/Migrationsprüfungen, Dependency-Audit, Docker-Compose-Validierung und einen Installer-Smoke-Test aus.

Führe keine Tests gegen einen produktiven Server oder eine produktive Datenbank aus.

## Pull Requests

Externe Feature-Branches werden per Pull Request in `dev` eingebracht. Der Projektverantwortliche erstellt nach erfolgreicher Prüfung einen separaten Pull Request von `dev` nach `main`. `main` wird nicht direkt programmiert und enthält ausschließlich freigegebene Stände. Beschreibe im Pull Request:

- welches Problem gelöst wird und warum;
- was konkret geändert wurde;
- wie die Änderung getestet wurde;
- ob Datenbankmigrationen, Konfigurationsänderungen oder zusätzliche Betriebsschritte erforderlich sind;
- relevante Screenshots bei Änderungen an der Oberfläche.

Halte Commits nachvollziehbar und Änderungen reviewbar. Ein Pull Request kann erst zusammengeführt werden, wenn die erforderlichen CI-Prüfungen erfolgreich sind und offene Review-Punkte geklärt wurden.

## Lizenz deiner Beiträge

Zeitlotse wird unter der **GNU Affero General Public License v3.0 (AGPL-3.0-only)** veröffentlicht. Mit dem Einreichen eines Beitrags erklärst du, dass du berechtigt bist, ihn unter dieser Lizenz zur Verfügung zu stellen, und dass dein Beitrag unter denselben Lizenzbedingungen in Zeitlotse aufgenommen werden darf.

Du behältst das Urheberrecht an deinen eigenen Beiträgen. Du räumst den Projektverantwortlichen und allen Empfängern des Projekts die Rechte ein, die sich aus der AGPL-3.0 ergeben. Reiche keine fremden oder anderweitig inkompatibel lizenzierten Inhalte ein, wenn du nicht die erforderlichen Rechte dafür besitzt.

Die vollständigen Bedingungen stehen in der Datei [LICENSE](LICENSE).
