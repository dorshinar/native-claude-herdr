#!/bin/sh
# The same sandbox idea on dorshinar-mac, for what only macOS and a real ssh hop can show.
# Its own app home and its own core session there; the cloudtop is added to that core as
# machine "cloudtop", pointing at the cloudtop's own sandbox session. Never the live window.
#
#   tools/mac.sh setup        copy Dor's layouts/mods/keys into the sandbox home, write the wrapper
#   tools/mac.sh up           open the sandbox window (in a kept hc terminal on the Mac)
#   tools/mac.sh sync         copy mod/ into the sandbox home's mods/my-claude
#   tools/mac.sh app <args>   herdr-app <args> against the sandbox window
#   tools/mac.sh shot [name]  screenshot into shots/mac-<name>.png
#   tools/mac.sh sh '<cmd>'   a shell line on the Mac with the sandbox's environment
#   tools/mac.sh down         quit it and stop its core session
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
M=dorshinar-mac
# Under the home folder there, not in a shared /tmp: `up` runs a script from it.
SB=/Users/dorshinar/.cache/herdr-my-claude-test
run() { hc exec --on "$M" -- sh -c "$1"; }
cmd=${1:-}
[ $# -gt 0 ] && shift
case "$cmd" in
  setup)
    run "mkdir -p $SB && chmod 700 $SB && cd ~/.config/herdr-app && rsync -aL --delete --exclude gpui-kit.d.ts --exclude jsconfig.json layouts mods themes $SB/ 2>/dev/null; cp keys.json settings.json $SB/ 2>/dev/null; [ -f programs.json ] && cp programs.json $SB/; printf '%s' '{\"layout\":\"my-layout\",\"frame.welcomed\":\"skipped\",\"workspace.panels\":[]}' > $SB/shared.json; printf '%s\n' '#!/bin/sh' 'export HERDR_APP_HOME=$SB HC_SESSION=mc-sandbox RUST_BACKTRACE=1' 'exec \"\$HOME/Applications/Herdr.app/Contents/MacOS/Herdr\" \"\$@\"' > $SB/run.sh; chmod +x $SB/run.sh; ls $SB; cat $SB/run.sh"
    ;;
  up)
    hc run --on "$M" --bg --name mc-sandbox-app --outlive-parent -- "$SB/run.sh" >/dev/null 2>&1 || true
    sleep 4
    run "$SB/run.sh status | head -20"
    ;;
  sync)
    # A name of its own: a fixed one in a shared /tmp could be someone else's file.
    pack=$(mktemp /tmp/mc-mod.XXXXXX.tgz)
    tar czf "$pack" -C "$ROOT/mod" --exclude __pycache__ .
    hc file write --on "$M" "$SB/mod.tgz" < "$pack" >/dev/null
    rm -f "$pack"
    run "mkdir -p $SB/mods/my-claude && cd $SB/mods/my-claude && tar xzf $SB/mod.tgz 2>/dev/null && rm -f $SB/mod.tgz && touch main.js && echo synced"
    ;;
  app) run "$SB/run.sh $*" ;;
  sh) run "export HERDR_APP_HOME=$SB HC_SESSION=mc-sandbox; $1" ;;
  shot)
    name=${1:-shot}
    mkdir -p "$ROOT/shots"
    run "cd /tmp && $SB/run.sh shot mc-shot.png >/dev/null 2>&1 && sips -Z 1800 mc-shot.png --out mc-small.png >/dev/null && base64 -i mc-small.png" | base64 -d > "$ROOT/shots/mac-$name.png"
    echo "$ROOT/shots/mac-$name.png"
    ;;
  down)
    run "$SB/run.sh do app.quit >/dev/null 2>&1; sleep 1; HC_SESSION=mc-sandbox hc server stop >/dev/null 2>&1; echo down" || true
    hc rm "$M/mc-sandbox-app" >/dev/null 2>&1 || true
    ;;
  *) sed -n '2,13p' "$0"; exit 2 ;;
esac
