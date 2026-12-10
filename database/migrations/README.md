# Datenbankmigrationen

- Jede Schemaänderung erhält eine neue, aufsteigend nummerierte SQL-Datei.
- Bereits angewendete Dateien werden niemals bearbeitet.
- `scripts/migrate.mjs` führt Migrationen in Dateinamen-Reihenfolge aus und protokolliert SHA-256-Prüfsummen in `schema_migrations`.
- Jede einzelne Migration und ihr Eintrag im Migrationsjournal laufen in einer Transaktion.
- Vor Produktionsupdates ist ein Datenbankbackup erforderlich.
