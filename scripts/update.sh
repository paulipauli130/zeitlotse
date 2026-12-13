#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

log() { printf '\n[Zeitlotse-Update] %s\n' "$*"; }
fail() { printf '\n[Zeitlotse-Update] FEHLER: %s\n' "$*" >&2; exit 1; }

command -v git >/dev/null 2>&1 || fail "Git ist nicht installiert."
command -v docker >/dev/null 2>&1 || fail "Docker ist nicht installiert."
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 ist nicht verfügbar."
[[ -f .env ]] || fail ".env fehlt. Bitte zuerst die Installation ausführen."
[[ -f docker-compose.yml && -f Dockerfile ]] || fail "Projektdateien fehlen."

# Prepare encrypted backup support before invoking the backup helper.
if ! command -v gpg >/dev/null 2>&1; then
  log "Installiere GnuPG für verschlüsselte Datenbank-Backups."
  if [[ "$EUID" -eq 0 ]]; then
    apt-get update && apt-get install -y gnupg
  elif command -v sudo >/dev/null 2>&1; then
    sudo apt-get update && sudo apt-get install -y gnupg
  else
    fail "GnuPG fehlt. Installiere gnupg mit Root-Rechten und starte das Update erneut."
  fi
fi
if ! grep -q '^BACKUP_ENCRYPTION_PASSPHRASE=.' .env; then
  command -v openssl >/dev/null 2>&1 || fail "OpenSSL fehlt zum Erzeugen des Backup-Schlüssels."
  printf 'BACKUP_ENCRYPTION_PASSPHRASE=%s\n' "$(openssl rand -hex 32)" >> .env
  chmod 600 .env
  log "Schlüssel für verschlüsselte Backups wurde in .env erzeugt. Sichere ihn zusätzlich außerhalb des Servers."
fi

# .env is the persistent source of truth; do not rely on shell exports.
BACKUP_ENCRYPTION_PASSPHRASE="$(sed -n 's/^BACKUP_ENCRYPTION_PASSPHRASE=//p' .env | tail -n 1)"
[[ -n "$BACKUP_ENCRYPTION_PASSPHRASE" ]] || fail "BACKUP_ENCRYPTION_PASSPHRASE fehlt oder ist leer in .env."

BRANCH="$(git branch --show-current)"
[[ "$BRANCH" == "main" ]] || fail "Update nur auf dem Branch main möglich (aktuell: $BRANCH)."
REMOTE_URL="$(git remote get-url origin 2>/dev/null || true)"
case "$REMOTE_URL" in
  https://github.com/paulipauli130/zeitlotse.git|https://github.com/paulipauli130/zeitlotse|git@github.com:paulipauli130/zeitlotse.git|ssh://git@github.com/paulipauli130/zeitlotse.git) ;;
  *) fail "Unerwartetes origin-Repository: $REMOTE_URL" ;;
esac

if [[ -n "$(git status --porcelain --untracked-files=normal)" ]]; then
  fail "Das Arbeitsverzeichnis enthält lokale Änderungen. Sichere oder committe diese zuerst; das Update überschreibt keine lokalen Änderungen."
fi

log "Prüfe die Verbindung zu GitHub und suche nach Updates."
git fetch --prune origin main
git merge-base --is-ancestor HEAD origin/main || fail "Lokaler Stand und GitHub sind auseinander gelaufen. Es wird nichts überschrieben."
BEHIND="$(git rev-list --count HEAD..origin/main)"
if [[ "$BEHIND" -eq 0 ]]; then
  log "Zeitlotse ist bereits aktuell."
  exit 0
fi
log "$BEHIND neuer Commit(s) gefunden."

log "Prüfe die bestehende Compose-Konfiguration."
docker compose config --quiet
PREVIOUS_COMMIT="$(git rev-parse HEAD)"

log "Erstelle vor dem Update ein verschlüsseltes PostgreSQL-Backup."
BACKUP_DIR="$APP_DIR/backups"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
BACKUP_FILE="$BACKUP_DIR/zeitlotse-update-$(date -u +%Y%m%dT%H%M%SZ).dump.gpg"
TMP_FILE="$(mktemp "$BACKUP_DIR/.zeitlotse-update.XXXXXX")"
TMP_ENCRYPTED="$BACKUP_FILE.tmp"
cleanup_backup() { rm -f "$TMP_FILE" "$TMP_ENCRYPTED"; }
trap cleanup_backup EXIT
docker compose exec -T db sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null || fail "PostgreSQL ist nicht bereit; Update abgebrochen."
docker compose exec -T db sh -c 'pg_dump --format=custom --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$TMP_FILE"
[[ -s "$TMP_FILE" ]] || fail "Datenbank-Backup ist leer; Update abgebrochen."
gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 --output "$TMP_ENCRYPTED" "$TMP_FILE" 3<<<"$BACKUP_ENCRYPTION_PASSPHRASE"
[[ -s "$TMP_ENCRYPTED" ]] || fail "Verschlüsseltes Backup konnte nicht erstellt werden."
mv "$TMP_ENCRYPTED" "$BACKUP_FILE"
chmod 600 "$BACKUP_FILE"
rm -f "$TMP_FILE"
trap - EXIT
log "Verschlüsseltes Backup erstellt: $BACKUP_FILE"

log "Übernehme den neuen Stand (Fast-Forward, ohne lokale Konfiguration anzufassen)."
git merge --ff-only origin/main
docker compose config --quiet

log "Baue die neue Anwendung und starte die Container neu."
if ! docker compose up -d --build --remove-orphans; then
  log "Build/Start fehlgeschlagen. Setze den Anwendungscode auf den vorherigen Commit zurück."
  git reset --hard "$PREVIOUS_COMMIT"
  docker compose up -d --build || true
  fail "Update fehlgeschlagen. Anwendungscode wurde zurückgesetzt. Datenbank-Backup: $BACKUP_FILE. Falls eine Migration begonnen hat, Datenbankzustand prüfen, bevor du den Dienst wieder verwendest."
fi

APP_PORT_VALUE="$(sed -n 's/^APP_PORT=//p' .env | tail -n 1)"
APP_PORT_VALUE="${APP_PORT_VALUE:-3180}"
HEALTHY=0
log "Warte auf den Health-Check."
for attempt in $(seq 1 60); do
  if curl --fail --silent --show-error --max-time 3 "http://127.0.0.1:${APP_PORT_VALUE}/api/health" >/dev/null 2>&1; then
    HEALTHY=1
    break
  fi
  sleep 2
done

if [[ "$HEALTHY" -ne 1 ]]; then
  log "Health-Check fehlgeschlagen. Setze den Anwendungscode auf den vorherigen Commit zurück."
  git reset --hard "$PREVIOUS_COMMIT"
  docker compose up -d --build || true
  docker compose ps
  fail "Update wurde zurückgerollt. Datenbank-Backup: $BACKUP_FILE. Bei bereits ausgeführten Migrationen kann eine manuelle Datenbankwiederherstellung erforderlich sein."
fi

log "Update erfolgreich abgeschlossen."
printf 'Version: %s\n' "$(git rev-parse --short HEAD)"
printf 'Backup: %s\n' "$BACKUP_FILE"
docker compose ps
