#!/usr/bin/env bash
# Keep the bar's ON CALL screen visible while an app is running. macOS only: run it on the Mac you take calls on.
#
#   tools/oncall.sh [--app <app-folder-or-id>] [--on-after S] [--off-after S] [--dry-run]
#   tools/oncall.sh --check          print whether this Mac's microphone is in use, then exit
#
# The bar shows ON CALL (sent by the BUSY desktop app) only when no JS app is running. If a call starts while an app
# is running, the app keeps the screen. This watches the microphone: when it comes on, it quits the running app so
# ON CALL shows; when it goes off, it launches --app again (only if it had to quit one). The bar can't report which
# app was running, so --app (or BUSYBAR_ONCALL_APP) names the one to bring back. Without it, apps stay closed.
#
# Config (env vars or the git-ignored .env, like tools/deploy.sh): BUSYBAR_ADDR, BUSYBAR_TOKEN, BUSYBAR_ONCALL_APP.
# See docs/INSTALLING.md#keep-on-call-visible-while-an-app-runs, which also shows how to run it at login.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

usage() { sed -n '2,4p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }

APP="${BUSYBAR_ONCALL_APP:-}"
ON_AFTER=2
OFF_AFTER=5
DRY_RUN=0
CHECK=0
while [ $# -gt 0 ]; do
  case "$1" in
    --app) [ $# -ge 2 ] || usage; APP="$2"; shift 2 ;;
    --on-after) [ $# -ge 2 ] || usage; ON_AFTER="$2"; shift 2 ;;
    --off-after) [ $# -ge 2 ] || usage; OFF_AFTER="$2"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    --check) CHECK=1; shift ;;
    *) usage ;;
  esac
done

[ "$(uname -s)" = Darwin ] || { echo "tools/oncall.sh runs on macOS (it reads the Mac's microphone state)." >&2; exit 1; }

# An app folder under apps/ resolves to its manifest ID; anything else is taken as an app ID.
if [ -n "$APP" ] && [ -d "$REPO_ROOT/apps/$APP" ]; then
  resolve_app "$APP"
  APP="$APP_ID"
fi

# Build the watcher on first use, and again whenever its source changes.
SRC="$REPO_ROOT/tools/oncall/micwatch.swift"
BIN="$REPO_ROOT/tools/oncall/.build/micwatch"
if [ ! -x "$BIN" ] || [ "$SRC" -nt "$BIN" ]; then
  command -v swiftc >/dev/null || { echo "swiftc not found. Install the Xcode Command Line Tools: xcode-select --install" >&2; exit 1; }
  echo "==> Building $BIN" >&2
  mkdir -p "$(dirname "$BIN")"
  swiftc -O -o "$BIN" "$SRC"
fi

if [ "$CHECK" = 1 ]; then
  echo "microphone: $("$BIN" --once)"
  exit 0
fi

log() { echo "$(date '+%H:%M:%S') $*"; }

# post <path>  ->  prints the HTTP status ("000" if the bar can't be reached). With --dry-run, only logs.
post() {
  if [ "$DRY_RUN" = 1 ]; then log "(dry run) POST /api/$1" >&2; echo 200; return; fi
  curl_bar -s -m 10 -o /dev/null -w '%{http_code}' -X POST "http://$BAR_ADDR/api/$1" || true
}

quit_app() {
  local code
  code=$(post "apps/quit")
  case "$code" in
    200) log "quit the running app so ON CALL can show"; STOPPED=1 ;;
    409) log "no app running; ON CALL shows by itself" ;;
    *)   log "could not quit the app (HTTP $code); is the bar reachable at $BAR_ADDR?" ;;
  esac
}

relaunch_app() {
  [ "$STOPPED" = 1 ] || return 0
  STOPPED=0
  if [ -z "$APP" ]; then log "call ended; no --app set, so nothing to relaunch"; return 0; fi
  local code tries=0
  while [ $tries -lt 3 ]; do
    code=$(post "apps/launch?app_id=$APP")
    case "$code" in
      200) log "call ended; launched $APP"; return 0 ;;
      404) log "call ended; $APP isn't installed on the bar"; return 0 ;;
    esac
    tries=$((tries + 1))
    log "launch of $APP failed (HTTP $code); retrying"
    sleep 5
  done
  log "gave up launching $APP"
}

STOPPED=0
log "watching the microphone (bar $BAR_ADDR, relaunch: ${APP:-none}$([ "$DRY_RUN" = 1 ] && echo ', dry run'))"
# micwatch prints the current state first, then each settled change, and exits if this script goes away.
"$BIN" --on-after "$ON_AFTER" --off-after "$OFF_AFTER" | while read -r state; do
  case "$state" in
    on)  log "microphone on"; quit_app ;;
    off) log "microphone off"; relaunch_app ;;
  esac
done
