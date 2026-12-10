#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

command -v docker >/dev/null 2>&1 || { echo "Docker ist nicht installiert." >&2; exit 1; }
docker compose config --quiet
docker compose exec -T db sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null

BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
BACKUP_FILE="${1:-$BACKUP_DIR/zeitlotse-$(date -u +%Y%m%dT%H%M%SZ).dump}"

if [[ -e "$BACKUP_FILE" ]]; then
  echo "Backup-Datei existiert bereits: $BACKUP_FILE" >&2
  exit 1
fi

umask 077
TMP_FILE="$BACKUP_FILE.tmp"
trap 'rm -f "$TMP_FILE"' EXIT

echo "Erstelle PostgreSQL-Custom-Format-Backup ..."
docker compose exec -T db sh -c 'pg_dump --format=custom --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$TMP_FILE"
[[ -s "$TMP_FILE" ]] || { echo "Backup ist leer." >&2; exit 1; }
mv "$TMP_FILE" "$BACKUP_FILE"
chmod 600 "$BACKUP_FILE"
trap - EXIT

echo "Backup erfolgreich: $BACKUP_FILE"
echo "Wichtig: .env separat und sicher sichern; Backup zusätzlich extern aufbewahren."
