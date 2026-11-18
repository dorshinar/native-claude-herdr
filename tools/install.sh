#!/bin/sh
# Copies mod/ to dorshinar-mac next to my-composer and links it into the live mods folder.
# The mod's mod.json says "place": "none": nothing shows until a pane is opened with it.
# Open panes pick the new code up (hot reload) after the touch.
#
#   tools/install.sh           install or update
#   tools/install.sh --check   only run herdr-app check on what is installed
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
M=dorshinar-mac
if [ "${1:-}" != "--check" ]; then
  # Names of their own on both machines: a fixed name in a shared /tmp could be someone
  # else's file.
  pack=$(mktemp /tmp/mc-mod.XXXXXX.tgz)
  tar czf "$pack" -C "$ROOT/mod" --exclude __pycache__ .
  hc file write --on "$M" Code/dotfiles/herdr-app/mods/.my-claude.tgz < "$pack" >/dev/null
  rm -f "$pack"
fi
hc exec --on "$M" -- sh -c '
  set -e
  D=$HOME/Code/dotfiles/herdr-app/mods/my-claude
  L=$HOME/.config/herdr-app/mods/my-claude
  if [ "$1" != "--check" ]; then
    mkdir -p "$D" && cd "$D" && tar xzf "$D/../.my-claude.tgz" && rm -f "$D/../.my-claude.tgz"
    [ -e "$L" ] || ln -s "$D" "$L"
    touch -h "$L"
  fi
  "$HOME/Applications/Herdr.app/Contents/MacOS/Herdr" check "$D" 2>&1 | tail -1
  sleep 2
  "$HOME/Applications/Herdr.app/Contents/MacOS/Herdr" status | grep -A6 "\"errors\""
' sh "${1:-}"
