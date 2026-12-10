#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

log() { printf '\n[Zeitlotse] %s\n' "$*"; }
fail() { printf '\n[Zeitlotse] FEHLER: %s\n' "$*" >&2; exit 1; }

[[ "$(uname -s)" == "Linux" ]] || fail "Dieses Installationsskript ist für Linux-Server vorgesehen."
command -v docker >/dev/null 2>&1 || fail "Docker fehlt. Bitte Docker Engine und das Compose-Plugin installieren und install.sh erneut starten."
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 fehlt (docker compose)."
docker info >/dev/null 2>&1 || fail "Kein Zugriff auf den Docker-Daemon. Benutzerrechte bzw. Docker-Dienst prüfen."
command -v openssl >/dev/null 2>&1 || fail "openssl wird zum sicheren Erzeugen der Secrets benötigt."

if [[ -e .env ]]; then
  log "Vorhandene .env erkannt – bestehende Zugangsdaten werden nicht überschrieben."
else
  log "Erzeuge neue lokale Konfiguration und zufällige Zugangsdaten."
  umask 077
  POSTGRES_PASSWORD="$(openssl rand -hex 32)"
  AUTH_SECRET="$(openssl rand -hex 48)"
  cat > .env <<EOF
APP_PORT=3000
APP_TIMEZONE=Europe/Berlin
POSTGRES_DB=zeitlotse
POSTGRES_USER=zeitlotse
POSTGRES_PASSWORD=$POSTGRES_PASSWORD
AUTH_SECRET=$AUTH_SECRET
EOF
  chmod 600 .env
fi

if [[ ! -f .env.example ]]; then fail ".env.example fehlt – Installation abgebrochen."; fi

log "Prüfe Compose-Konfiguration."
docker compose config --quiet

log "Baue Zeitlotse und starte ausschließlich die Compose-Dienste dieses Projekts."
docker compose up -d --build

log "Warte auf den lokalen HTTP-Endpunkt."
APP_PORT_VALUE="$(awk -F= '$1 == "APP_PORT" {print $2}' .env | tail -n1)"
APP_PORT_VALUE="${APP_PORT_VALUE:-3000}"
for attempt in $(seq 1 60); do
  if curl --fail --silent --output /dev/null "http://127.0.0.1:${APP_PORT_VALUE}/api/health"; then
    log "Zeitlotse wurde gestartet."
    printf 'Lokaler Status: http://127.0.0.1:%s/api/health\n' "$APP_PORT_VALUE"
    printf 'App-Port: %s (nur an localhost gebunden)\n' "$APP_PORT_VALUE"
    printf 'Logs: docker compose logs -f app\n'
    printf 'Status: docker compose ps\n'
    printf 'Stoppen: docker compose down\n'
    exit 0
  fi
  sleep 2
done

docker compose ps
log "Der Start dauert länger als erwartet. Bitte Logs prüfen: docker compose logs --tail=100 app"
exit 1
