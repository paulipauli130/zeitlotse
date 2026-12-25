#!/usr/bin/env bash
set -Eeuo pipefail
APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"
# --prune: afterwards delete backups in the backup folder that are older than BACKUP_KEEP_DAYS.
PRUNE=0
if [[ "${1:-}" == "--prune" ]]; then PRUNE=1; shift; fi
command -v docker >/dev/null 2>&1 || { echo "Docker ist nicht installiert." >&2; exit 1; }
command -v gpg >/dev/null 2>&1 || { echo "GnuPG fehlt. Installiere gpg auf dem Server." >&2; exit 1; }
docker compose config --quiet
docker compose exec -T db sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null
if [[ -z "${BACKUP_ENCRYPTION_PASSPHRASE:-}" && -f .env ]]; then
  BACKUP_ENCRYPTION_PASSPHRASE="$(sed -n 's/^BACKUP_ENCRYPTION_PASSPHRASE=//p' .env | tail -n 1)"
fi
if [[ -z "${BACKUP_KEEP_DAYS:-}" && -f .env ]]; then BACKUP_KEEP_DAYS="$(sed -n 's/^BACKUP_KEEP_DAYS=//p' .env | tail -n 1)"; fi
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-90}"
[[ "$BACKUP_KEEP_DAYS" =~ ^[1-9][0-9]{0,3}$ ]] || { echo "BACKUP_KEEP_DAYS muss eine ganze Zahl von 1 bis 9999 sein." >&2; exit 1; }
[[ -n "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]] || { echo "BACKUP_ENCRYPTION_PASSPHRASE fehlt in .env." >&2; exit 1; }
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
BACKUP_FILE="${1:-$BACKUP_DIR/zeitlotse-$(date -u +%Y%m%dT%H%M%SZ).dump.gpg}"
[[ "$BACKUP_FILE" == *.gpg ]] || { echo "Verschlüsselte Backups müssen auf .gpg enden." >&2; exit 1; }
[[ ! -e "$BACKUP_FILE" ]] || { echo "Backup-Datei existiert bereits: $BACKUP_FILE" >&2; exit 1; }
umask 077
# Left behind if an earlier run was killed; older versions wrote the first of these unencrypted.
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name '.zeitlotse-backup.*' -o -name 'zeitlotse-*.dump.gpg.tmp' \) -mmin +1440 -delete
TMP_ENCRYPTED="$BACKUP_FILE.tmp"
trap 'rm -f "$TMP_ENCRYPTED"' EXIT
echo "Erstelle Backup und verschlüssele es mit OpenPGP/AES-256 ..."
# Encrypted on the way, so the data never reaches the disk in plain text. pipefail reports a failed dump.
docker compose exec -T db sh -c 'pg_dump --format=custom --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  | gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 --output "$TMP_ENCRYPTED" 3<<<"$BACKUP_ENCRYPTION_PASSPHRASE"
[[ -s "$TMP_ENCRYPTED" ]] || { echo "Verschlüsseltes Backup ist leer." >&2; exit 1; }
mv "$TMP_ENCRYPTED" "$BACKUP_FILE"; chmod 600 "$BACKUP_FILE"; trap - EXIT
echo "Verschlüsseltes Backup erfolgreich: $BACKUP_FILE"
# The administration page shows the time of this file. Without the right to write there it stays as it is.
touch update-bridge/status/backup 2>/dev/null || true
if [[ "$PRUNE" -eq 1 ]]; then
  # Only reached after a complete new backup, so a failing one never removes the last good ones.
  # The seven newest always stay, e.g. after a wrong system clock or a long pause.
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'zeitlotse-*.dump.gpg' -printf '%T@ %p\n' | sort -rn | tail -n +8 | cut -d' ' -f2- | while IFS= read -r file; do
    find "$file" -mmin "+$((BACKUP_KEEP_DAYS * 1440))" -printf 'Altes Backup gelöscht: %p\n' -delete
  done
fi
echo "Wichtig: .env separat und sicher sichern. Ohne BACKUP_ENCRYPTION_PASSPHRASE ist das Backup nicht wiederherstellbar."
