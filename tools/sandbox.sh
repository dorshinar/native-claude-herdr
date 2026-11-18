#!/bin/sh
# A private Herdr app for testing my-claude, on this machine, never Dor's live window:
# its own app home, its own herdr-core session, its own X display (Xvfb + software Vulkan).
#
#   tools/sandbox.sh up            start Xvfb and the app (idempotent)
#   tools/sandbox.sh down          quit the app, stop the core session and Xvfb
#   tools/sandbox.sh app <args>    herdr-app <args> against the sandbox (do, status, ls, check, shot)
#   tools/sandbox.sh hc <args>     hc <args> against the sandbox core
#   tools/sandbox.sh shot [name]   screenshot into shots/<name>.png and print the path
#   tools/sandbox.sh sync          copy mod/ into the sandbox home (hot reload)
#   tools/sandbox.sh log [n]       the app's last output lines
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
# A checkout with its own sandbox (a second worktree, working beside the first) says so in
# .sandbox-env: MC_SANDBOX (folder), MC_DISPLAY (X display number), MC_HC_SESSION.
[ -f "$ROOT/.sandbox-env" ] && . "$ROOT/.sandbox-env"
SB=${MC_SANDBOX:-$HOME/.cache/my-claude-sandbox}
APP="$SB/app/herdr-app/herdr-app"
DISPLAY_NUM=${MC_DISPLAY:-97}
SIZE=${MC_SIZE:-1500x980}

export HERDR_APP_HOME="$SB/home"
export HC_SESSION=${MC_HC_SESSION:-mc-sandbox}
export RUST_BACKTRACE=1

x_env() {
  export DISPLAY=":$DISPLAY_NUM"
  # The display takes only clients that hold its cookie (other users of the machine could
  # otherwise watch and type into the sandbox app).
  [ -f "$SB/run/xauth" ] && export XAUTHORITY="$SB/run/xauth"
  unset WAYLAND_DISPLAY
  export VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/lvp_icd.json
  export VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.json
  export LIBGL_ALWAYS_SOFTWARE=1
}

cmd=${1:-}
[ $# -gt 0 ] && shift
x_env

case "$cmd" in
  up)
    mkdir -p "$SB/home" "$SB/run"
    if ! [ -e "/tmp/.X11-unix/X$DISPLAY_NUM" ]; then
      rm -f "$SB/run/xauth"
      xauth -f "$SB/run/xauth" add ":$DISPLAY_NUM" . "$(mcookie)" 2>/dev/null
      export XAUTHORITY="$SB/run/xauth"
      setsid nohup Xvfb ":$DISPLAY_NUM" -screen 0 "${SIZE}x24" -nolisten tcp -auth "$SB/run/xauth" >"$SB/run/xvfb.log" 2>&1 &
      echo $! >"$SB/run/xvfb.pid"
      sleep 1
    fi
    if ! "$APP" status >/dev/null 2>&1; then
      setsid nohup "$APP" >"$SB/run/app.log" 2>&1 &
      echo $! >"$SB/run/app.pid"
      i=0
      while [ $i -lt 40 ]; do
        "$APP" status >/dev/null 2>&1 && break
        i=$((i + 1))
        sleep 0.5
      done
    fi
    "$APP" status 2>&1 | head -20
    ;;
  down)
    "$APP" do app.quit >/dev/null 2>&1 || true
    sleep 1
    [ -f "$SB/run/app.pid" ] && kill "$(cat "$SB/run/app.pid")" 2>/dev/null || true
    hc server stop >/dev/null 2>&1 || true
    [ -f "$SB/run/xvfb.pid" ] && kill "$(cat "$SB/run/xvfb.pid")" 2>/dev/null || true
    rm -f "$SB/run/app.pid" "$SB/run/xvfb.pid"
    echo down
    ;;
  app) exec "$APP" "$@" ;;
  hc) exec hc "$@" ;;
  shot)
    name=${1:-shot}
    mkdir -p "$ROOT/shots"
    out="$ROOT/shots/$name.png"
    "$APP" shot "$out" >/dev/null
    echo "$out"
    ;;
  sync)
    mkdir -p "$HERDR_APP_HOME/mods/my-claude"
    rsync -a --delete --exclude '__pycache__' --exclude 'jsconfig.json' --exclude '*.d.ts' "$ROOT/mod/" "$HERDR_APP_HOME/mods/my-claude/"
    echo synced
    ;;
  log) tail -n "${1:-60}" "$SB/run/app.log" ;;
  *)
    sed -n '2,12p' "$0"
    exit 2
    ;;
esac
