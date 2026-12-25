#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

log() { printf '\n[Zeitlotse] %s\n' "$*"; }
fail() { printf '\n[Zeitlotse] FEHLER: %s\n' "$*" >&2; exit 1; }

as_root() {
  if [[ "$EUID" -eq 0 ]]; then "$@";
  elif command -v sudo >/dev/null 2>&1; then sudo "$@";
  else fail "Root-Rechte erforderlich. Bitte als root oder mit sudo ausführen."; fi
}

[[ "$(uname -s)" == "Linux" ]] || fail "Dieses Installationsskript ist für Linux-Server vorgesehen."

# Install Docker Engine and Compose v2 on Debian when they are not already available.
if ! command -v docker >/dev/null 2>&1; then
  [[ -f /etc/os-release ]] || fail "Linux-Distribution konnte nicht erkannt werden."
  . /etc/os-release
  [[ "${ID:-}" == "debian" ]] || fail "Die automatische Docker-Installation ist aktuell für Debian vorgesehen (erkannt: ${ID:-unbekannt})."
  log "Docker Engine/Compose fehlen. Installiere die offiziellen Docker-Pakete für Debian."
  as_root apt-get update
  as_root apt-get install -y ca-certificates curl gnupg
  as_root install -m 0755 -d /etc/apt/keyrings
  # Published by Docker for its Debian packages ("Docker Release (CE deb)").
  DOCKER_KEY_FINGERPRINT="9DC858229FC7DD38854AE2D88D81803C0EBFCD88"
  DOCKER_KEY_FILE="$(mktemp)"
  trap 'rm -f "$DOCKER_KEY_FILE"' EXIT
  curl -fsSL https://download.docker.com/linux/debian/gpg -o "$DOCKER_KEY_FILE"
  KEY_FINGERPRINTS="$(gpg --batch --show-keys --with-colons "$DOCKER_KEY_FILE" | awk -F: '$1 == "pub" { primary = 1 } $1 == "fpr" && primary { print $10; primary = 0 }')"
  [[ "$KEY_FINGERPRINTS" == "$DOCKER_KEY_FINGERPRINT" ]] || fail "Der Docker-Paketschlüssel hat nicht den erwarteten Fingerabdruck. Es wurde nichts installiert."
  as_root install -m 0644 "$DOCKER_KEY_FILE" /etc/apt/keyrings/docker.asc
  CODENAME="${VERSION_CODENAME:-}"
  [[ -n "$CODENAME" ]] || fail "Debian-Codename fehlt; Docker-Repository wurde nicht konfiguriert."
  printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian %s stable\n' "$(dpkg --print-architecture)" "$CODENAME" | as_root tee /etc/apt/sources.list.d/docker.list >/dev/null
  as_root apt-get update
  as_root apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  as_root systemctl enable --now docker
elif ! docker compose version >/dev/null 2>&1; then
  fail "Docker ist bereits installiert, aber Docker Compose v2 fehlt. Die bestehende Docker-Installation wird aus Sicherheitsgründen nicht ersetzt. Installiere das Compose-Plugin passend zu deiner vorhandenen Docker-Installation und starte erneut."
fi

# If the current account cannot access the daemon, retry the whole installer as root.
if ! docker info >/dev/null 2>&1; then
  if [[ "$EUID" -ne 0 ]] && command -v sudo >/dev/null 2>&1; then
    log "Docker-Daemon benötigt erhöhte Rechte; starte Installation erneut mit sudo."
    exec sudo -E bash "$0" "$@"
  fi
  fail "Kein Zugriff auf den Docker-Daemon. Docker-Dienst und Benutzerrechte prüfen."
fi

if ! command -v openssl >/dev/null 2>&1 || ! command -v curl >/dev/null 2>&1 || ! command -v gpg >/dev/null 2>&1; then
  log "Installiere fehlende Hilfsprogramme openssl/curl/gpg."
  as_root apt-get update
  as_root apt-get install -y openssl curl gnupg
fi

if [[ -e .env ]]; then
  log "Vorhandene .env erkannt – bestehende Zugangsdaten werden nicht überschrieben."
else
  log "Erzeuge lokale Konfiguration und kryptografisch zufällige Zugangsdaten."
  umask 077
  POSTGRES_PASSWORD="$(openssl rand -hex 32)"
  APP_DB_PASSWORD="$(openssl rand -hex 32)"
  AUTH_SECRET="$(openssl rand -hex 48)"
  BACKUP_ENCRYPTION_PASSPHRASE="$(openssl rand -hex 32)"
  ADMIN_SETUP_KEY="$(openssl rand -hex 32)"
  cat > .env <<EOF
APP_PORT=3180
APP_TIMEZONE=Europe/Berlin
POSTGRES_DB=zeitlotse
POSTGRES_USER=zeitlotse
POSTGRES_PASSWORD=$POSTGRES_PASSWORD
AUTH_SECRET=$AUTH_SECRET
APP_DB_PASSWORD=$APP_DB_PASSWORD
BACKUP_ENCRYPTION_PASSPHRASE=$BACKUP_ENCRYPTION_PASSPHRASE
BOOTSTRAP_TOKEN=$ADMIN_SETUP_KEY
BETTER_AUTH_URL=http://localhost:3180
WEBAUTHN_RP_ID=localhost
TRUSTED_ORIGINS=
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=Zeitlotse <noreply@example.invalid>
EOF
  chmod 600 .env
  if [[ -n "${SUDO_UID:-}" && -n "${SUDO_GID:-}" ]]; then
    chown "${SUDO_UID}:${SUDO_GID}" .env
  fi
fi

if ! grep -q '^BOOTSTRAP_TOKEN=.' .env; then
  ADMIN_SETUP_KEY="$(openssl rand -hex 32)"
  printf '\nBOOTSTRAP_TOKEN=%s\n' "$ADMIN_SETUP_KEY" >> .env
else
  # Read only the hex token value; never source the .env file as shell code.
  ADMIN_SETUP_KEY="$(awk -F= '$1 == "BOOTSTRAP_TOKEN" { print $2; exit }' .env)"
fi

if grep -Eq '^(POSTGRES_PASSWORD|APP_DB_PASSWORD|AUTH_SECRET|BACKUP_ENCRYPTION_PASSPHRASE|BOOTSTRAP_TOKEN)=(replace-me|generated-by-installer)' .env; then
  fail "Die .env enthält noch Platzhalter aus .env.example. Diese Werte kennt jeder. Bei einer Neuinstallation: .env löschen und das Skript erneut starten. Läuft Zeitlotse schon damit, sichere zuerst die Daten und lösche die .env nicht."
fi

append_env_default() {
  local key="$1"
  local value="$2"
  if ! grep -q "^${key}=" .env; then
    printf '%s=%s\n' "$key" "$value" >> .env
  fi
}
append_env_default BETTER_AUTH_URL "http://localhost:3180"
append_env_default WEBAUTHN_RP_ID "localhost"
append_env_default TRUSTED_ORIGINS ""
append_env_default SMTP_HOST ""
append_env_default SMTP_PORT "587"
append_env_default SMTP_SECURE "false"
append_env_default SMTP_USER ""
append_env_default SMTP_PASSWORD ""
append_env_default SMTP_FROM "Zeitlotse <noreply@example.invalid>"
if ! grep -q '^APP_DB_PASSWORD=.' .env; then
  printf 'APP_DB_PASSWORD=%s\n' "$(openssl rand -hex 32)" >> .env
fi
if ! grep -q '^BACKUP_ENCRYPTION_PASSPHRASE=.' .env; then
  printf 'BACKUP_ENCRYPTION_PASSPHRASE=%s\n' "$(openssl rand -hex 32)" >> .env
fi

chmod 600 .env

[[ -f docker-compose.yml ]] || fail "docker-compose.yml fehlt."
[[ -f Dockerfile ]] || fail "Dockerfile fehlt."

log "Validiere die Compose-Konfiguration."
docker compose config --quiet

log "Baue Zeitlotse und starte App sowie PostgreSQL."
docker compose up -d --build

log "Warte auf den lokalen HTTP-Endpunkt."
APP_PORT_VALUE="$(awk -F= '$1 == "APP_PORT" {print $2}' .env | tail -n1)"
APP_PORT_VALUE="${APP_PORT_VALUE:-3180}"
for _ in $(seq 1 60); do
  if curl --fail --silent --output /dev/null "http://127.0.0.1:${APP_PORT_VALUE}/api/health"; then
    log "Zeitlotse wurde gestartet."
    # The migration runner executes before the health endpoint becomes available.
    # Persist only a SHA-256 digest; the raw one-time key is never stored in PostgreSQL.
    if [[ -n "${ADMIN_SETUP_KEY:-}" ]]; then
      ADMIN_SETUP_KEY_HASH="$(printf '%s' "$ADMIN_SETUP_KEY" | openssl dgst -sha256 | awk '{print $NF}')"
      docker compose exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<SQL
INSERT INTO installation_bootstrap (id, token_hash)
VALUES (1, '$ADMIN_SETUP_KEY_HASH')
ON CONFLICT (id) DO NOTHING;
SQL
      BOOTSTRAP_STATUS="$(docker compose exec -T db sh -c 'psql -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT CASE WHEN EXISTS (SELECT 1 FROM app_users) THEN '\''complete'\'' WHEN EXISTS (SELECT 1 FROM installation_bootstrap WHERE id = 1 AND consumed_at IS NULL) THEN '\''ready'\'' ELSE '\''complete'\'' END"')"
    else
      BOOTSTRAP_STATUS="complete"
    fi
    printf 'Lokaler Status: http://127.0.0.1:%s/api/health\n' "$APP_PORT_VALUE"
    printf 'App-Port: %s (nur an localhost gebunden)\n' "$APP_PORT_VALUE"
    printf 'Logs: docker compose logs -f app\n'
    printf 'Updates: bash scripts/update.sh\n'
    printf 'Status: docker compose ps\n'
    printf 'Stoppen: docker compose down (Datenbank-Volume bleibt erhalten)\n'
    if [[ "$BOOTSTRAP_STATUS" == "ready" ]]; then
      printf '\n============================================================\n'
      printf ' EINMALIGER ADMIN-EINRICHTUNGSSCHLÜSSEL\n'
      printf ' Kopiere ihn jetzt und bewahre ihn sicher auf.\n'
      printf ' Er kann genau einmal für das erste Admin-Konto\n'
      printf ' verwendet werden. Vor der Einlösung wird er erneut angezeigt.\n'
      printf '\n %s\n' "$ADMIN_SETUP_KEY"
      printf '============================================================\n'
      printf 'Ersteinrichtung: http://127.0.0.1:%s/setup\n' "$APP_PORT_VALUE"
    else
      printf '\nDie Ersteinrichtung ist bereits abgeschlossen; es wird kein Setup-Schlüssel ausgegeben.\n'
    fi
    printf 'SMTP für E-Mails richtest du nach der Anmeldung unter Administration ein.\n'
    exit 0
  fi
  sleep 2
done

docker compose ps
log "Der Start dauert länger als erwartet. Logs prüfen: docker compose logs --tail=100 app"
exit 1
