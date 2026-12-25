#!/usr/bin/env bash
# Creates a daily encrypted backup and deletes backups older than BACKUP_KEEP_DAYS (default 90). Run once as root.
set -Eeuo pipefail

APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"
UNIT_DIR=/etc/systemd/system
STATUS_DIR="$APP_DIR/update-bridge/status"

log() { printf '\n[Zeitlotse] %s\n' "$*"; }
fail() { printf '\n[Zeitlotse] FEHLER: %s\n' "$*" >&2; exit 1; }

[[ "$EUID" -eq 0 ]] || fail "Bitte mit Root-Rechten ausführen: sudo bash scripts/enable-auto-backup.sh"
[[ -d /run/systemd/system ]] || fail "Für automatische Backups wird systemd benötigt."

case "${1:-}" in
  "") ;;
  --disable)
    systemctl disable --now zeitlotse-backup.timer >/dev/null 2>&1 || true
    rm -f "$UNIT_DIR/zeitlotse-backup.timer" "$UNIT_DIR/zeitlotse-backup.service" "$STATUS_DIR/auto-backup"
    systemctl daemon-reload
    log "Automatische Backups sind abgeschaltet. Vorhandene Backups bleiben erhalten."
    exit 0
    ;;
  *) echo "Aufruf: $0 [--disable]" >&2; exit 2 ;;
esac

[[ "$APP_DIR" =~ ^[A-Za-z0-9/._-]+$ ]] || fail "Der Pfad $APP_DIR enthält Zeichen, die in einer systemd-Unit nicht unterstützt werden."
[[ -f .env ]] || fail ".env fehlt. Bitte zuerst die Installation ausführen."
command -v gpg >/dev/null 2>&1 || fail "GnuPG fehlt. Installiere es mit: apt-get install gnupg"

# Backups run as the owner of the directory if that account may use Docker, otherwise as root.
RUN_USER="$(stat -c %U "$APP_DIR")"
if [[ "$RUN_USER" == "UNKNOWN" ]] || ! runuser -u "$RUN_USER" -- docker info >/dev/null 2>&1; then RUN_USER=root; fi

# The services run scripts from this directory. If root runs them, whoever may write here is root as well.
OWNER="$(stat -c %U "$APP_DIR")"
if [[ "$RUN_USER" == "root" && "$OWNER" != "root" ]]; then
  log "WARNUNG: Der Dienst läuft als root, das Verzeichnis gehört aber $OWNER. Wer in dieses Konto gelangt, kann damit den ganzen Server übernehmen."
  printf 'Abhilfe, wenn du Zeitlotse künftig mit sudo verwaltest: sudo chown -R root:root %s && sudo chown 1001:1001 %s/update-bridge/request\n' "$APP_DIR" "$APP_DIR"
fi

install -d -m 0755 "$APP_DIR/update-bridge"
install -d -m 0755 -o "$RUN_USER" "$STATUS_DIR"
[[ -d backups ]] || install -d -m 0700 -o "$RUN_USER" backups
# A file left by another account would keep its old time.
rm -f "$STATUS_DIR/backup"

cat > "$UNIT_DIR/zeitlotse-backup.service" <<UNIT
[Unit]
Description=Zeitlotse sichern
After=docker.service
Wants=docker.service

[Service]
Type=oneshot
User=$RUN_USER
WorkingDirectory=$APP_DIR
# Waits for a running update, which uses the same lock.
ExecStart=/usr/bin/flock -w 3600 backups/.update.lock /bin/bash $APP_DIR/scripts/backup.sh --prune
TimeoutStartSec=3h
UNIT

cat > "$UNIT_DIR/zeitlotse-backup.timer" <<UNIT
[Unit]
Description=Tägliches Zeitlotse-Backup

[Timer]
OnCalendar=*-*-* 03:15:00
RandomizedDelaySec=10min
# Catches up after the server was switched off.
Persistent=true

[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
log "Erstelle das erste Backup. So zeigt sich gleich, ob alles funktioniert."
systemctl start zeitlotse-backup.service || fail "Das Backup ist fehlgeschlagen, der Zeitplan ist nicht aktiv. Ursache: journalctl -u zeitlotse-backup"
systemctl enable --now zeitlotse-backup.timer >/dev/null 2>&1
install -m 0644 -o "$RUN_USER" /dev/null "$STATUS_DIR/auto-backup"

log "Fertig. Ab jetzt entsteht jede Nacht gegen 3:15 Uhr ein Backup in $APP_DIR/backups."
printf 'Aufbewahrung: 90 Tage, änderbar mit BACKUP_KEEP_DAYS in .env\n'
printf 'Ausführendes Konto: %s\n' "$RUN_USER"
printf 'Letzter Lauf: journalctl -u zeitlotse-backup\n'
printf 'Abschalten: sudo bash scripts/enable-auto-backup.sh --disable\n'
printf 'Wichtig: Kopiere Backups und .env zusätzlich auf ein anderes Gerät. Ein Serverausfall trifft sonst beides.\n'
