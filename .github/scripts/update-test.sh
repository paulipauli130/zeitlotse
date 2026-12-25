#!/usr/bin/env bash
# Installs the last release before the hardened Compose setup, updates it with its own update.sh to
# the checked-out commit, and then tests a failing and a normal update with the current script.
# Needs Docker and the full git history. Only for disposable CI machines.
set -Eeuo pipefail

OLD_RELEASE=3ea691f988663a24d90e36d1e2fbad793b6bdbb4
SOURCE="$(git rev-parse --show-toplevel)"
COMMIT="$(git rev-parse HEAD)"
WORK="$(mktemp -d)"
SERVER="$WORK/server"
UPSTREAM="$WORK/upstream.git"
REAL_GIT="$(command -v git)"
export REAL_GIT UPSTREAM
export GIT_AUTHOR_NAME=CI GIT_AUTHOR_EMAIL=ci@example.test GIT_COMMITTER_NAME=CI GIT_COMMITTER_EMAIL=ci@example.test

finish() {
  status=$?
  if [[ "$status" -ne 0 ]]; then docker compose ps -a || true; docker compose logs --no-color --tail=100 || true; fi
  docker compose down -v --remove-orphans >/dev/null 2>&1 || true
  exit "$status"
}
step() { printf '\n=== %s\n' "$*"; }
sql() { docker compose exec -T db psql -X -At -v ON_ERROR_STOP=1 -U zeitlotse -d zeitlotse -c "$1"; }
healthy() { grep -q '"status":"ok"' <<<"$(curl --fail --silent --show-error --max-time 10 http://127.0.0.1:3180/api/health)"; }
publish() { git push --quiet --force "$UPSTREAM" "$1:refs/heads/${2:-main}"; }

# The update scripts insist on the official origin; only the fetch is redirected to a local copy.
mkdir "$WORK/bin"
cat > "$WORK/bin/git" <<'SHIM'
#!/usr/bin/env bash
if [[ "${1:-}" == "fetch" ]]; then exec "$REAL_GIT" fetch --quiet "$UPSTREAM" "+refs/heads/*:refs/remotes/origin/*"; fi
exec "$REAL_GIT" "$@"
SHIM
chmod +x "$WORK/bin/git"

git init --quiet --bare "$UPSTREAM"
git clone --quiet "$SOURCE" "$SERVER"
cd "$SERVER"
trap finish EXIT
git checkout --quiet -B main "$OLD_RELEASE"
git remote set-url origin https://github.com/paulipauli130/zeitlotse.git
# Like a merged pull request: main moves on from the old release to a merge with the tested commit.
git checkout --quiet --detach
git merge --quiet --no-ff --no-edit "$COMMIT"
TARGET="$(git rev-parse HEAD)"
publish "$TARGET"
git checkout --quiet main
export PATH="$WORK/bin:$PATH"

step "Install the old release"
bash install.sh > "$WORK/install.log" 2>&1 || { tail -50 "$WORK/install.log"; exit 1; }
healthy
user=00000000-0000-4000-8000-000000000001
day=00000000-0000-4000-8000-000000000002
sql "INSERT INTO app_users (id, email, name) VALUES ('$user', 'ci@example.test', 'CI');
     INSERT INTO workdays (id, user_id, local_date, target_minutes, status, closed_at) VALUES ('$day', '$user', '2026-12-01', 480, 'closed', now());
     INSERT INTO ledger_entries (user_id, workday_id, entry_type, amount_minutes, source_key) VALUES ('$user', '$day', 'daily_balance', 60, 'daily:2026-12-01');"

step "Update with the old script"
bash scripts/update.sh
[[ "$(git rev-parse HEAD)" == "$TARGET" ]]
healthy
[[ "$(sql 'SELECT sum(amount_minutes) FROM ledger_entries')" == "60" ]]
[[ "$(docker compose exec -T app node -e 'console.log(new URL(process.env.DATABASE_URL).username)')" == "zeitlotse_app" ]]

step "A failing update restores the previous version"
git checkout --quiet --detach
printf '\nRUN false\n' >> Dockerfile
git commit --quiet --all --message "Broken build"
publish HEAD
git checkout --quiet main
if bash scripts/update.sh --yes; then echo "A broken update was reported as successful"; exit 1; fi
[[ "$(git rev-parse HEAD)" == "$TARGET" ]]
healthy

step "A normal update succeeds afterwards"
git checkout --quiet --detach
git commit --quiet --allow-empty --message "Next version"
next="$(git rev-parse HEAD)"
publish HEAD
git checkout --quiet main
bash scripts/update.sh --yes
[[ "$(git rev-parse HEAD)" == "$next" ]]
healthy
[[ "$(sql 'SELECT sum(amount_minutes) FROM ledger_entries')" == "60" ]]
step "An update requested by the app"
sudo bash scripts/enable-web-update.sh
# The service must use the same local copy of the repository as the calls above.
sudo mkdir -p /etc/systemd/system/zeitlotse-update.service.d
printf '[Service]\nEnvironment="PATH=%s" "REAL_GIT=%s" "UPSTREAM=%s"\n' "$PATH" "$REAL_GIT" "$UPSTREAM" | sudo tee /etc/systemd/system/zeitlotse-update.service.d/ci.conf >/dev/null
sudo systemctl daemon-reload
git checkout --quiet --detach
git commit --quiet --allow-empty --message "Requested version"
next="$(git rev-parse HEAD)"
publish HEAD
git checkout --quiet main
if docker compose exec -T app touch update-bridge/status/state; then echo "The app may write the update status"; exit 1; fi
docker compose exec -T app touch update-bridge/request/update
wait_requested() {
  for _ in $(seq 1 120); do
    if [[ ! -e update-bridge/request/update ]] && grep -Eqs '^(success|failed|current) ' update-bridge/status/state; then break; fi
    sleep 3
  done
  cat update-bridge/status/state
  if ! grep -q '^success ' update-bridge/status/state; then tail -50 update-bridge/status/update.log; sudo journalctl -u zeitlotse-update --no-pager | tail -30; exit 1; fi
}
wait_requested
[[ "$(git rev-parse HEAD)" == "$next" ]]
healthy
[[ -z "$(git status --porcelain)" ]]
docker compose exec -T app grep -rlq "$next" .next/server

step "Automatic backups"
mkdir -p backups
touch -d '91 days ago' backups/zeitlotse-old.dump.gpg backups/eigene-datei.txt
touch -d '89 days ago' backups/zeitlotse-recent.dump.gpg
# The seven newest are always kept, so only an eighth old one may go.
for number in 1 2 3 4 5 6 7; do touch -d "$number days ago" "backups/zeitlotse-daily$number.dump.gpg"; done
# A failing backup must not delete anything.
if BACKUP_ENCRYPTION_PASSPHRASE=x bash scripts/backup.sh --prune /nonexistent/x.dump.gpg; then echo "An impossible backup was reported as successful"; exit 1; fi
[[ -e backups/zeitlotse-old.dump.gpg ]]
sudo bash scripts/enable-auto-backup.sh || { sudo journalctl -u zeitlotse-backup --no-pager | tail -30; exit 1; }
[[ ! -e backups/zeitlotse-old.dump.gpg && -e backups/eigene-datei.txt && -e backups/zeitlotse-recent.dump.gpg ]]
[[ -n "$(find backups -name 'zeitlotse-2*.dump.gpg' -mmin -5 -size +0)" ]]
systemctl is-active zeitlotse-backup.timer
docker compose exec -T app sh -c 'test -e update-bridge/status/auto-backup && test -e update-bridge/status/backup'
[[ -z "$(git status --porcelain)" ]]
sudo bash scripts/enable-auto-backup.sh --disable
if systemctl is-active zeitlotse-backup.timer; then echo "The timer is still active"; exit 1; fi

step "The development version is installed only on request"
git checkout --quiet --detach
git commit --quiet --allow-empty --message "Development version"
development="$(git rev-parse HEAD)"
publish HEAD dev
git checkout --quiet main
bash scripts/update.sh --yes
[[ "$(git rev-parse HEAD)" == "$next" ]]
sudo rm -f update-bridge/status/state
docker compose exec -T app touch update-bridge/request/dev update-bridge/request/update
wait_requested
[[ "$(git rev-parse HEAD)" == "$development" ]]
[[ "$(git branch --show-current)" == "main" ]]
healthy

step "Back to normal updates once main contains the development version"
if bash scripts/update.sh --yes > "$WORK/older.log" 2>&1; then echo "A newer development version was replaced"; exit 1; fi
grep -q "Entwicklungsversion" "$WORK/older.log"
git checkout --quiet --detach "$next"
git merge --quiet --no-ff --no-edit "$development"
release="$(git rev-parse HEAD)"
publish HEAD
git checkout --quiet main
bash scripts/update.sh --yes
[[ "$(git rev-parse HEAD)" == "$release" ]]
healthy
sudo bash scripts/enable-web-update.sh --disable
echo "Update from the old release, rollback, normal, requested and development updates passed."
