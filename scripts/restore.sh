#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

BACKUP_FILE="${1:-}"
[[ -n "$BACKUP_FILE" ]] || { echo "Aufruf: $0 backups/zeitlotse-YYYYMMDDTHHMMSSZ.dump" >&2; exit 2; }
[[ -f "$BACKUP_FILE" && -s "$BACKUP_FILE" ]] || { echo "Backup-Datei fehlt oder ist leer: $BACKUP_FILE" >&2; exit 1; }
command -v docker >/dev/null 2>&1 || { echo "Docker ist nicht installiert." >&2; exit 1; }

echo "WARNUNG: Die Wiederherstellung ersetzt Datenbankobjekte und kann aktuelle Daten überschreiben."
echo "Backup: $BACKUP_FILE"
read -r -p 'Zum Fortfahren exakt RESTORE eingeben: ' confirmation
[[ "$confirmation" == "RESTORE" ]] || { echo "Abgebrochen."; exit 1; }

docker compose config --quiet
docker compose exec -T db sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null

echo "Stelle Datenbank wieder her ..."
docker compose exec -T db sh -c 'pg_restore --clean --if-exists --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$BACKUP_FILE"
echo "Wiederherstellung abgeschlossen. App-Logs und Daten bitte prüfen: docker compose logs --tail=100 app"
