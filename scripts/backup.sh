#!/usr/bin/env bash
set -Eeuo pipefail
APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"
command -v docker >/dev/null 2>&1 || { echo "Docker ist nicht installiert." >&2; exit 1; }
command -v gpg >/dev/null 2>&1 || { echo "GnuPG fehlt. Installiere gpg auf dem Server." >&2; exit 1; }
docker compose config --quiet
docker compose exec -T db sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null
if [[ -z "${BACKUP_ENCRYPTION_PASSPHRASE:-}" && -f .env ]]; then
  BACKUP_ENCRYPTION_PASSPHRASE="$(sed -n 's/^BACKUP_ENCRYPTION_PASSPHRASE=//p' .env | tail -n 1)"
fi
[[ -n "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]] || { echo "BACKUP_ENCRYPTION_PASSPHRASE fehlt in .env." >&2; exit 1; }
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
BACKUP_FILE="${1:-$BACKUP_DIR/zeitlotse-$(date -u +%Y%m%dT%H%M%SZ).dump.gpg}"
[[ "$BACKUP_FILE" == *.gpg ]] || { echo "Verschlüsselte Backups müssen auf .gpg enden." >&2; exit 1; }
[[ ! -e "$BACKUP_FILE" ]] || { echo "Backup-Datei existiert bereits: $BACKUP_FILE" >&2; exit 1; }
umask 077
TMP_FILE="$(mktemp "$BACKUP_DIR/.zeitlotse-backup.XXXXXX")"
TMP_ENCRYPTED="$BACKUP_FILE.tmp"
cleanup() { rm -f "$TMP_FILE" "$TMP_ENCRYPTED"; }
trap cleanup EXIT
echo "Erstelle PostgreSQL-Custom-Format-Backup ..."
docker compose exec -T db sh -c 'pg_dump --format=custom --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$TMP_FILE"
[[ -s "$TMP_FILE" ]] || { echo "Backup ist leer." >&2; exit 1; }
echo "Verschlüssele Backup mit OpenPGP/AES-256 ..."
gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 --output "$TMP_ENCRYPTED" "$TMP_FILE" 3<<<"$BACKUP_ENCRYPTION_PASSPHRASE"
[[ -s "$TMP_ENCRYPTED" ]] || { echo "Verschlüsseltes Backup ist leer." >&2; exit 1; }
mv "$TMP_ENCRYPTED" "$BACKUP_FILE"; chmod 600 "$BACKUP_FILE"; rm -f "$TMP_FILE"; trap - EXIT
echo "Verschlüsseltes Backup erfolgreich: $BACKUP_FILE"
echo "Wichtig: .env separat und sicher sichern. Ohne BACKUP_ENCRYPTION_PASSPHRASE ist das Backup nicht wiederherstellbar."
