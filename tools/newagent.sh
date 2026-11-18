#!/bin/sh
# A checkout and a sandbox app of its own for one more agent working beside the others.
#
#   tools/newagent.sh NAME DISPLAY      e.g. tools/newagent.sh cards 101
#   tools/newagent.sh NAME --remove     the sandbox down, the worktree and its branch gone
#
# Makes ~/Code/herdr-my-claude-wt/NAME (branch agent/NAME, from main), a sandbox home
# copied from the first one, .sandbox-env in the worktree, /tmp/mc-NAME (a small git repo),
# starts the app, and opens a space with a fixture tab.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
NAME=${1:?name}
WT="$HOME/Code/herdr-my-claude-wt/$NAME"
SB="$HOME/.cache/my-claude-sandbox-$NAME"
BASE="$HOME/.cache/my-claude-sandbox"

if [ "${2:-}" = "--remove" ]; then
  [ -d "$WT" ] && (cd "$WT" && tools/sandbox.sh down >/dev/null 2>&1 || true)
  git -C "$ROOT" worktree remove --force "$WT" 2>/dev/null || true
  git -C "$ROOT" branch -D "agent/$NAME" 2>/dev/null || true
  rm -rf "$SB"
  echo "removed $NAME"
  exit 0
fi

DISPLAY_NUM=${2:?display number}
git -C "$ROOT" worktree add -q -b "agent/$NAME" "$WT" main
# What the checkout does not carry: the kit's declarations (the tests read them).
cp "$ROOT/ref/gpui-kit.d.ts" "$WT/ref/"
mkdir -p "$SB/run" && chmod 700 "$SB"
ln -sfn "$BASE/app" "$SB/app"
rsync -a --exclude herdr-app.sock --exclude 'data/my-claude' --exclude telemetry "$BASE/home/" "$SB/home/"
printf 'MC_SANDBOX=%s\nMC_DISPLAY=%s\nMC_HC_SESSION=mc-sandbox-%s\n' "$SB" "$DISPLAY_NUM" "$NAME" > "$WT/.sandbox-env"
mkdir -p "/tmp/mc-$NAME" && chmod 700 "/tmp/mc-$NAME"
[ -d "/tmp/mc-$NAME/.git" ] || (cd "/tmp/mc-$NAME" && git init -q && echo "# $NAME" > README.md && git add -A && git -c user.name=mc -c user.email=mc@example.invalid commit -qm start)
cd "$WT"
tools/sandbox.sh up >/dev/null 2>&1 || true
tools/sandbox.sh sync >/dev/null
tools/sandbox.sh app do space.new --name "$NAME" --folder "/tmp/mc-$NAME" >/dev/null 2>&1 || true
tools/sandbox.sh app do tab.new --name fixture --mod my-claude --props "{\"fixture\":\"$WT/fixtures/tools.jsonl\"}" >/dev/null 2>&1 || true
tools/sandbox.sh app status | grep -E '"(space|tab|errors)"' || true
echo "$WT"
