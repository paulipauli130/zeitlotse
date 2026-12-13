#!/usr/bin/env bash
set -Eeuo pipefail
APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"
BACKUP_FILE="${1:-}"
[[ -n "$BACKUP_FILE" ]] || { echo "Aufruf: $0 backups/zeitlotse-YYYYMMDDTHHMMSSZ.dump.gpg" >&2; exit 2; }
[[ -f "$BACKUP_FILE" && -s "$BACKUP_FILE" ]] || { echo "Backup-Datei fehlt oder ist leer: $BACKUP_FILE" >&2; exit 1; }
command -v docker >/dev/null 2>&1 || { echo "Docker ist nicht installiert." >&2; exit 1; }
echo "WARNUNG: Die Wiederherstellung ersetzt Datenbankobjekte und kann aktuelle Daten überschreiben."
echo "Backup: $BACKUP_FILE"
read -r -p 'Zum Fortfahren exakt RESTORE eingeben: ' confirmation
[[ "$confirmation" == "RESTORE" ]] || { echo "Abgebrochen."; exit 1; }
docker compose config --quiet
docker compose exec -T db sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null
RESTORE_FILE="$BACKUP_FILE"; TMP_FILE=""
if [[ "$BACKUP_FILE" == *.gpg ]]; then
  command -v gpg >/dev/null 2>&1 || { echo "GnuPG fehlt. Installiere gpg auf dem Server." >&2; exit 1; }
  if [[ -z "${BACKUP_ENCRYPTION_PASSPHRASE:-}" && -f .env ]]; then
    BACKUP_ENCRYPTION_PASSPHRASE="$(sed -n 's/^BACKUP_ENCRYPTION_PASSPHRASE=//p' .env | tail -n 1)"
  fi
  [[ -n "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]] || { echo "BACKUP_ENCRYPTION_PASSPHRASE fehlt in .env." >&2; exit 1; }
  umask 077; TMP_FILE="$(mktemp "$APP_DIR/.zeitlotse-restore.XXXXXX.dump")"
  trap 'rm -f "$TMP_FILE"' EXIT
  echo "Entschlüssele Backup temporär ..."
  gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 --decrypt --output "$TMP_FILE" "$BACKUP_FILE" 3<<<"$BACKUP_ENCRYPTION_PASSPHRASE"
  [[ -s "$TMP_FILE" ]] || { echo "Entschlüsseltes Backup ist leer." >&2; exit 1; }
  RESTORE_FILE="$TMP_FILE"
fi
echo "Prüfe zuerst, ob das Backup ein lesbares PostgreSQL-Archiv ist ..."
if ! docker compose exec -T db pg_restore --list < "$RESTORE_FILE" >/dev/null; then
  echo "Backup ist kein lesbares PostgreSQL-Custom-Format-Archiv. Die Datenbank wurde nicht verändert." >&2
  exit 1
fi

APP_WAS_RUNNING=0
if docker compose ps --status running --services app | grep -Fxq "app"; then
  APP_WAS_RUNNING=1
fi

if [[ "$APP_WAS_RUNNING" -eq 1 ]]; then
  echo "Stoppe die Anwendung, damit während der Wiederherstellung keine neuen Daten geschrieben werden ..."
  docker compose stop app
fi

echo "Stelle Datenbank wieder her ..."
if ! docker compose exec -T db sh -c 'pg_restore --clean --if-exists --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$RESTORE_FILE"; then
  echo "Wiederherstellung fehlgeschlagen. Die Anwendung bleibt aus Sicherheitsgründen gestoppt."
  echo "Datenbankzustand prüfen und bei Bedarf das vorherige Backup wiederherstellen."
  exit 1
fi

if [[ "$APP_WAS_RUNNING" -eq 1 ]]; then
  echo "Starte die Anwendung wieder ..."
  docker compose start app
fi

echo "Wiederherstellung abgeschlossen. App-Logs und Health-Endpunkt bitte prüfen:"
echo "docker compose logs --tail=100 app"
echo "curl -i http://127.0.0.1:${APP_PORT:-3180}/api/health"
