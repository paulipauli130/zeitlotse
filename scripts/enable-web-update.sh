#!/usr/bin/env bash
# Allows administrators to start updates in the web interface. Run once as root.
set -Eeuo pipefail

APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"
UNIT_DIR=/etc/systemd/system
BRIDGE="$APP_DIR/update-bridge"
# User id of the app inside the container, see Dockerfile.
APP_UID=1001

log() { printf '\n[Zeitlotse] %s\n' "$*"; }
fail() { printf '\n[Zeitlotse] FEHLER: %s\n' "$*" >&2; exit 1; }

[[ "$EUID" -eq 0 ]] || fail "Bitte mit Root-Rechten ausführen: sudo bash scripts/enable-web-update.sh"
[[ -d /run/systemd/system ]] || fail "Für das Update über die Weboberfläche wird systemd benötigt."

case "${1:-}" in
  "") ;;
  --disable)
    systemctl disable --now zeitlotse-update.path >/dev/null 2>&1 || true
    rm -f "$UNIT_DIR/zeitlotse-update.path" "$UNIT_DIR/zeitlotse-update.service" "$BRIDGE/status/enabled"
    systemctl daemon-reload
    log "Das Update über die Weboberfläche ist abgeschaltet."
    exit 0
    ;;
  *) echo "Aufruf: $0 [--disable]" >&2; exit 2 ;;
esac

[[ "$APP_DIR" =~ ^[A-Za-z0-9/._-]+$ ]] || fail "Der Pfad $APP_DIR enthält Zeichen, die in einer systemd-Unit nicht unterstützt werden."
[[ -f .env ]] || fail ".env fehlt. Bitte zuerst die Installation ausführen."
grep -q 'update-bridge' docker-compose.yml || fail "docker-compose.yml ist veraltet. Führe zuerst bash scripts/update.sh aus."

# Updates run as the owner of the directory if that account may use Docker, otherwise as root.
RUN_USER="$(stat -c %U "$APP_DIR")"
if [[ "$RUN_USER" == "UNKNOWN" ]] || ! runuser -u "$RUN_USER" -- docker info >/dev/null 2>&1; then RUN_USER=root; fi

# The services run scripts from this directory. If root runs them, whoever may write here is root as well.
OWNER="$(stat -c %U "$APP_DIR")"
if [[ "$RUN_USER" == "root" && "$OWNER" != "root" ]]; then
  log "WARNUNG: Der Dienst läuft als root, das Verzeichnis gehört aber $OWNER. Wer in dieses Konto gelangt, kann damit den ganzen Server übernehmen."
  printf 'Abhilfe, wenn du Zeitlotse künftig mit sudo verwaltest: sudo chown -R root:root %s && sudo chown 1001:1001 %s/update-bridge/request\n' "$APP_DIR" "$APP_DIR"
fi

# The app may only write to "request". It can read "status", which belongs to the update account.
install -d -m 0755 "$BRIDGE"
install -d -m 0755 -o "$APP_UID" -g "$APP_UID" "$BRIDGE/request"
install -d -m 0755 -o "$RUN_USER" "$BRIDGE/status"
rm -rf "$BRIDGE/request/update"

cat > "$UNIT_DIR/zeitlotse-update.service" <<UNIT
[Unit]
Description=Zeitlotse aktualisieren
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=$RUN_USER
WorkingDirectory=$APP_DIR
Environment=GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=safe.directory GIT_CONFIG_VALUE_0=$APP_DIR
# The request belongs to the app, so root removes it. This also ends the trigger.
ExecStartPre=+/bin/rm -rf -- $BRIDGE/request/update
ExecStart=/bin/bash $APP_DIR/scripts/web-update.sh
TimeoutStartSec=50min
UNIT

cat > "$UNIT_DIR/zeitlotse-update.path" <<UNIT
[Unit]
Description=Update-Anforderung aus der Zeitlotse-Weboberfläche

[Path]
PathExists=$BRIDGE/request/update

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable zeitlotse-update.path >/dev/null 2>&1
systemctl restart zeitlotse-update.path
install -m 0644 -o "$RUN_USER" /dev/null "$BRIDGE/status/enabled"

log "Fertig. Updates lassen sich jetzt unter Administration → Version und Updates starten."
printf 'Ausführendes Konto: %s\n' "$RUN_USER"
printf 'Protokoll: %s/status/update.log\n' "$BRIDGE"
printf 'Abschalten: sudo bash scripts/enable-web-update.sh --disable\n'
