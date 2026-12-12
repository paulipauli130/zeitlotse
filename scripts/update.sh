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

log "Erstelle vor dem Update ein PostgreSQL-Backup."
BACKUP_FILE="$(bash "$APP_DIR/scripts/backup.sh" | sed -n 's/^Backup erfolgreich: //p' | tail -n 1)"
[[ -n "$BACKUP_FILE" && -s "$BACKUP_FILE" ]] || fail "Datenbank-Backup konnte nicht bestätigt werden. Update abgebrochen."
log "Backup erstellt: $BACKUP_FILE"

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
