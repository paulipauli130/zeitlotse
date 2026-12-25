#!/usr/bin/env bash
# Restores into a new database and switches only after success. The current data stays available.
set -Eeuo pipefail
APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
fail() { echo "FEHLER: $*" >&2; exit 1; }

BACKUP_FILE="${1:-}"
[[ -n "$BACKUP_FILE" ]] || { echo "Aufruf: $0 backups/zeitlotse-YYYYMMDDTHHMMSSZ.dump.gpg [--yes]" >&2; exit 2; }
if [[ ! -f "$BACKUP_FILE" && -f "$APP_DIR/$BACKUP_FILE" ]]; then BACKUP_FILE="$APP_DIR/$BACKUP_FILE"; fi
[[ -s "$BACKUP_FILE" ]] || fail "Backup-Datei fehlt oder ist leer: $BACKUP_FILE"
BACKUP_FILE="$(realpath "$BACKUP_FILE")"
cd "$APP_DIR"
command -v docker >/dev/null 2>&1 || fail "Docker ist nicht installiert."
docker compose config --quiet

# An update or backup must not run in between.
mkdir -p backups
exec 9> backups/.update.lock
flock -n 9 || fail "Es läuft gerade ein Update oder Backup. Versuche es danach erneut."

echo "Die Datenbank wird durch den Stand aus diesem Backup ersetzt: $BACKUP_FILE"
if [[ "${2:-}" != "--yes" ]]; then
  read -r -p 'Zum Fortfahren exakt RESTORE eingeben: ' confirmation
  [[ "$confirmation" == "RESTORE" ]] || { echo "Abgebrochen."; exit 1; }
fi

db_shell() { docker compose exec -T db sh -c "$1"; }
# Maintenance statements run in the "postgres" database, because connected databases cannot be renamed.
admin_sql() { docker compose exec -T db sh -c 'psql -X -At -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres'; }
db_shell 'pg_isready -U "$POSTGRES_USER" -d postgres' >/dev/null || fail "PostgreSQL ist nicht bereit."
DB_NAME="$(db_shell 'printf %s "$POSTGRES_DB"')"
[[ "$DB_NAME" =~ ^[A-Za-z0-9_-]+$ ]] || fail "Unerwarteter Datenbankname."
STAMP="$(date -u +%Y%m%d%H%M%S)"
NEW_DB="${DB_NAME}_restore_$STAMP"
OLD_DB="${DB_NAME}_before_$STAMP"

RESTORE_FILE="$BACKUP_FILE"
TMP_FILE=""
SWITCHED=0
APP_STOPPED=0
cleanup() {
  local status=$?
  trap - EXIT
  [[ -z "$TMP_FILE" ]] || rm -f "$TMP_FILE"
  if [[ "$status" -ne 0 && "$SWITCHED" -eq 0 ]]; then
    printf 'DROP DATABASE IF EXISTS "%s" WITH (FORCE);\n' "$NEW_DB" | admin_sql >/dev/null 2>&1 || true
    if [[ "$APP_STOPPED" -eq 1 ]]; then docker compose start app || true; fi
    echo "Wiederherstellung fehlgeschlagen. Die bisherige Datenbank wurde nicht verändert." >&2
  fi
  exit "$status"
}
trap cleanup EXIT

if [[ "$BACKUP_FILE" == *.gpg ]]; then
  command -v gpg >/dev/null 2>&1 || fail "GnuPG fehlt. Installiere gpg auf dem Server."
  if [[ -z "${BACKUP_ENCRYPTION_PASSPHRASE:-}" && -f .env ]]; then
    BACKUP_ENCRYPTION_PASSPHRASE="$(sed -n 's/^BACKUP_ENCRYPTION_PASSPHRASE=//p' .env | tail -n 1)"
  fi
  [[ -n "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]] || fail "BACKUP_ENCRYPTION_PASSPHRASE fehlt in .env."
  umask 077
  # Left behind unencrypted if an earlier run was killed.
  find "$APP_DIR" -maxdepth 1 -type f -name '.zeitlotse-restore.*' -mmin +1440 -delete
  TMP_FILE="$(mktemp "$APP_DIR/.zeitlotse-restore.XXXXXX")"
  echo "Entschlüssele Backup temporär ..."
  gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt --output "$TMP_FILE" "$BACKUP_FILE" 3<<<"$BACKUP_ENCRYPTION_PASSPHRASE"
  RESTORE_FILE="$TMP_FILE"
fi
docker compose exec -T db pg_restore --list < "$RESTORE_FILE" >/dev/null || fail "Backup ist kein lesbares PostgreSQL-Archiv."

echo "Stelle das Backup in einer neuen Datenbank wieder her ..."
printf 'CREATE DATABASE "%s" TEMPLATE template0;\n' "$NEW_DB" | admin_sql >/dev/null
db_shell "pg_restore --exit-on-error --single-transaction --no-owner --no-acl -U \"\$POSTGRES_USER\" -d '$NEW_DB'" < "$RESTORE_FILE"
ACCOUNTS="$(db_shell "psql -X -At -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" -d '$NEW_DB' -c 'SELECT count(*) FROM app_users'")"
echo "Backup vollständig eingelesen ($ACCOUNTS Konto/Konten)."

if [[ -n "$(docker compose ps --status running --quiet app)" ]]; then
  echo "Stoppe die Anwendung für den Wechsel ..."
  docker compose stop app
  APP_STOPPED=1
fi

# Old logins must not come back to life, and whoever is locked today stays locked.
new_sql() { db_shell "psql -X -At -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" -d '$NEW_DB'"; }
echo 'DELETE FROM "session"; DELETE FROM verification;' | new_sql >/dev/null
LOCKED="$(db_shell 'psql -X -At -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT id FROM app_users WHERE locked_at IS NOT NULL"' 2>/dev/null | grep -E '^[0-9a-f-]{36}$' || true)"
if [[ -n "$LOCKED" ]]; then
  # The column is missing in backups from before the user management; the migration repeats this harmlessly.
  { echo "ALTER TABLE app_users ADD COLUMN IF NOT EXISTS locked_at timestamptz;"
    while read -r id; do echo "UPDATE app_users SET locked_at = COALESCE(locked_at, now()) WHERE id = '$id';"; done <<<"$LOCKED"
  } | new_sql >/dev/null
fi

switch_databases() { # current-name parked-name new-name
  admin_sql >/dev/null <<SQL
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('$1', '$3') AND pid <> pg_backend_pid();
BEGIN;
ALTER DATABASE "$1" RENAME TO "$2";
ALTER DATABASE "$3" RENAME TO "$1";
COMMIT;
SQL
}
switch_databases "$DB_NAME" "$OLD_DB" "$NEW_DB"
SWITCHED=1

echo "Starte die Anwendung (ältere Backups werden dabei auf das aktuelle Schema gebracht) ..."
PORT="$(sed -n 's/^APP_PORT=//p' .env | tail -n 1)"
healthy() {
  for _ in $(seq 1 60); do
    if curl --fail --silent --max-time 3 "http://127.0.0.1:${PORT:-3180}/api/health" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  return 1
}
if ! { docker compose up -d --force-recreate migrate app && healthy; }; then
  echo "Die Anwendung startet mit dem Backup nicht. Wechsle zurück zur bisherigen Datenbank ..." >&2
  docker compose logs --tail=50 migrate app >&2 || true
  docker compose stop app || true
  switch_databases "$DB_NAME" "$NEW_DB" "$OLD_DB"
  docker compose up -d --force-recreate migrate app || true
  if healthy; then fail "Wiederherstellung abgebrochen. Die bisherige Datenbank ist wieder aktiv; das eingelesene Backup liegt in \"$NEW_DB\"."; fi
  fail "Auch mit der bisherigen Datenbank ist die Anwendung nicht gesund. Logs prüfen: docker compose logs --tail=100"
fi

# The app needs the current database only. The owner keeps access.
printf 'REVOKE CONNECT ON DATABASE "%s" FROM PUBLIC;\n' "$OLD_DB" | admin_sql >/dev/null || true
printf 'SELECT format($$REVOKE CONNECT ON DATABASE %%I FROM zeitlotse_app$$, $$%s$$) WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $$zeitlotse_app$$) \\gexec\n' "$OLD_DB" | admin_sql >/dev/null || true

echo "Wiederherstellung abgeschlossen."
echo "Alle Personen müssen sich neu anmelden. Heute gesperrte Konten bleiben gesperrt."
echo "Bitte prüfen: Es gelten wieder Passwörter, Passkeys und Administratorrechte vom Zeitpunkt des Backups, und seitdem gelöschte Konten sind wieder da."
echo "Der vorherige Stand liegt noch in der Datenbank \"$OLD_DB\". Nach deiner Prüfung kannst du ihn löschen:"
echo "docker compose exec db sh -c 'dropdb -U \"\$POSTGRES_USER\" \"$OLD_DB\"'"
