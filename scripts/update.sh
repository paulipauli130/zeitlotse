#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

log() { printf '\n[Zeitlotse-Update] %s\n' "$*"; }
fail() { printf '\n[Zeitlotse-Update] FEHLER: %s\n' "$*" >&2; exit 1; }
env_value() { sed -n "s/^$1=//p" .env | tail -n 1; }

# Exists from the moment the code changes until the new version is healthy.
PENDING_FILE="backups/.update-pending"
PREVIOUS_COMMIT=""
BACKUP_FILE=""

wait_healthy() {
  local port
  port="$(env_value APP_PORT)"
  for _ in $(seq 1 60); do
    if curl --fail --silent --max-time 3 "http://127.0.0.1:${port:-3180}/api/health" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  return 1
}

rollback() {
  trap - ERR INT TERM
  set +e
  log "Setze den Anwendungscode auf den vorherigen Commit zurück."
  if git reset --hard "$PREVIOUS_COMMIT" && docker compose up -d --build --remove-orphans && wait_healthy; then
    rm -f "$PENDING_FILE"
    log "Die vorherige Version läuft wieder."
  else
    docker compose ps
    log "ACHTUNG: Auch die vorherige Version ist nicht gesund. Logs prüfen: docker compose logs --tail=100"
  fi
  printf 'Backup von vor dem Update: %s\n' "$BACKUP_FILE" >&2
  printf 'Falls die Datenbank zurückgesetzt werden muss: bash scripts/restore.sh %q\n' "$BACKUP_FILE" >&2
  fail "Update fehlgeschlagen."
}

main() {
  local assume_yes=0 source=main argument branch remote_url behind answer
  for argument in "$@"; do
    case "$argument" in
      --yes) assume_yes=1 ;;
      --dev) source=dev ;;
      *) echo "Aufruf: $0 [--dev] [--yes]" >&2; exit 2 ;;
    esac
  done

  local tool
  for tool in git docker curl gpg openssl flock; do
    command -v "$tool" >/dev/null 2>&1 || fail "$tool ist nicht installiert. Führe zuerst bash install.sh aus oder installiere das Paket."
  done
  docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 ist nicht verfügbar."
  [[ -f .env ]] || fail ".env fehlt. Bitte zuerst die Installation ausführen."
  mkdir -p backups && chmod 700 backups
  # The web interface and the command line must not update at the same time.
  exec 9> backups/.update.lock
  flock -n 9 || fail "Es läuft bereits ein Update."

  branch="$(git branch --show-current)"
  [[ "$branch" == "main" ]] || fail "Update nur auf dem Branch main möglich (aktuell: $branch)."
  remote_url="$(git remote get-url origin 2>/dev/null || true)"
  case "$remote_url" in
    https://github.com/paulipauli130/zeitlotse.git|https://github.com/paulipauli130/zeitlotse|git@github.com:paulipauli130/zeitlotse.git|ssh://git@github.com/paulipauli130/zeitlotse.git) ;;
    *) fail "Unerwartetes origin-Repository: $remote_url" ;;
  esac
  [[ -z "$(git status --porcelain --untracked-files=normal)" ]] || fail "Das Arbeitsverzeichnis enthält lokale Änderungen. Sichere oder committe diese zuerst; das Update überschreibt keine lokalen Änderungen."

  log "Prüfe die Verbindung zu GitHub und suche nach Updates."
  # The local branch stays "main" either way, so a later normal update continues from the installed commit.
  git fetch --prune origin main
  # Fetched by full name, because a clone of a single branch does not know dev.
  git fetch origin "+refs/heads/dev:refs/remotes/origin/dev" || [[ "$source" == "main" ]] || fail "Der Branch dev konnte nicht geladen werden."
  if [[ "$source" == "main" ]] && ! git merge-base --is-ancestor HEAD origin/main && git merge-base --is-ancestor HEAD origin/dev 2>/dev/null; then
    fail "Installiert ist eine Entwicklungsversion, die neuer ist als main. Ein normales Update ist wieder möglich, sobald ihr Stand in main enthalten ist. Neuere Entwicklungsversion installieren: bash scripts/update.sh --dev"
  fi
  git merge-base --is-ancestor HEAD "origin/$source" || fail "Lokaler Stand und GitHub sind auseinander gelaufen. Es wird nichts überschrieben."
  behind="$(git rev-list --count HEAD..origin/$source)"
  if [[ "$behind" -eq 0 && ! -e "$PENDING_FILE" ]]; then
    log "Zeitlotse ist bereits aktuell."
    exit 0
  fi

  PREVIOUS_COMMIT="$(git rev-parse HEAD)"
  if [[ -e "$PENDING_FILE" ]]; then
    PREVIOUS_COMMIT="$(cat "$PENDING_FILE")"
    git cat-file -e "$PREVIOUS_COMMIT^{commit}" 2>/dev/null || fail "$PENDING_FILE enthält keinen gültigen Commit."
    log "Das letzte Update wurde nicht abgeschlossen und wird jetzt fortgesetzt."
  fi
  if [[ "$source" == "dev" ]]; then
    log "ACHTUNG: Entwicklungsversion. Sie ist nicht fertig geprüft und lässt sich nicht einfach auf eine ältere Version zurücksetzen."
  fi
  log "Diese Änderungen werden installiert:"
  git --no-pager log --no-decorate --format='  %h %ad %an: %s' --date=short "$PREVIOUS_COMMIT..origin/$source"
  if [[ "$assume_yes" -ne 1 ]]; then
    [[ -t 0 ]] || fail "Ohne Terminal ist die Option --yes nötig."
    read -r -p 'Jetzt installieren? [j/N] ' answer
    [[ "$answer" == [jJ]* ]] || { log "Abgebrochen. Es wurde nichts geändert."; exit 0; }
  fi

  # A full disk in the middle of a build can also stop the database.
  local free
  free="$(df -Pk . | awk 'NR == 2 { print $4 }')"
  [[ "$free" -ge 2097152 ]] || fail "Auf dem Server sind nur noch $((free / 1024)) MB frei, für ein Update werden 2 GB gebraucht. Belegung ansehen: docker system df"

  ensure_env_secrets

  BACKUP_FILE="backups/zeitlotse-update-$(date -u +%Y%m%dT%H%M%SZ).dump.gpg"
  log "Erstelle vor dem Update ein verschlüsseltes PostgreSQL-Backup."
  bash scripts/backup.sh "$BACKUP_FILE"

  printf '%s\n' "$PREVIOUS_COMMIT" > "$PENDING_FILE"
  trap rollback ERR INT TERM
  log "Übernehme den neuen Stand (Fast-Forward, ohne lokale Konfiguration anzufassen)."
  git merge --ff-only "origin/$source"
  docker compose config --quiet
  log "Lade das festgelegte Datenbank-Image und baue die Anwendung."
  docker compose pull db
  docker compose up -d --build --remove-orphans
  log "Warte auf den Health-Check."
  wait_healthy
  trap - ERR INT TERM
  rm -f "$PENDING_FILE"
  # Every update leaves the replaced image behind. Images of other projects stay.
  docker image prune --force --filter "label=com.docker.compose.project=$(docker compose config | sed -n 's/^name: //p')" >/dev/null 2>&1 || true

  log "Update erfolgreich abgeschlossen."
  printf 'Version: %s\nBackup: %s\n' "$(git rev-parse --short HEAD)" "$BACKUP_FILE"
  docker compose ps
}

ensure_env_secrets() {
  local key
  for key in BACKUP_ENCRYPTION_PASSPHRASE APP_DB_PASSWORD; do
    if [[ -z "$(env_value "$key")" ]]; then
      printf '\n%s=%s\n' "$key" "$(openssl rand -hex 32)" >> .env
      chmod 600 .env
      log "$key wurde in .env erzeugt. Sichere die .env zusätzlich außerhalb des Servers."
    fi
  done
}

# Everything is parsed before the merge replaces this file.
main "$@"
exit
