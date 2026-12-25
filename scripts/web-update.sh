#!/usr/bin/env bash
# Started by the systemd service "zeitlotse-update" after a request from the web interface.
# The app only chooses between two fixed calls: scripts/update.sh, or scripts/update.sh --dev if the
# empty file "request/dev" exists. The content of the request is never read.
set -Eeuo pipefail

APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"
STATUS_DIR="update-bridge/status"

set_state() {
  printf '%s %s\n' "$1" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$STATUS_DIR/state.new"
  mv "$STATUS_DIR/state.new" "$STATUS_DIR/state"
}

main() {
  local before source=()
  if [[ -e update-bridge/request/dev ]]; then source=(--dev); fi
  before="$(git rev-parse HEAD)"
  : > "$STATUS_DIR/update.log"
  chmod 644 "$STATUS_DIR/update.log"
  set_state running
  if bash scripts/update.sh --yes "${source[@]}" >> "$STATUS_DIR/update.log" 2>&1; then
    if [[ "$(git rev-parse HEAD)" == "$before" ]]; then set_state current; else set_state success; fi
  else
    set_state failed
    return 1
  fi
}

# Everything is parsed before the update replaces this file.
main "$@"
exit
