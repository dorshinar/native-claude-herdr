#!/bin/sh
# Backs the repository up to GitHub: github.com/dorshinar/native-claude-herdr (private).
#
# What goes there is a copy of the history made for the purpose, not this repository's own
# objects: every commit's author and committer are Dor's personal identity (the work in
# here was committed under the machine's default one), and the screenshots that early
# commits carried under shots/ are left out (pictures of his screen). The copy is made the
# same way every time, so the same commit here is the same commit there and a push sends
# only what is new. This repository has no remote of its own on purpose: a plain
# `git push` from it would send the history as it is.
#
#   tools/backup.sh           copy, check, push main (never forced) and the agents' branches
#   tools/backup.sh --check   copy and check only; nothing is sent
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
REMOTE=git@github.com:dorshinar/native-claude-herdr.git
NAME='Dor Shinar'
EMAIL='dors718@gmail.com'
work=$(mktemp -d /tmp/mc-backup.XXXXXX)
trap 'rm -rf "$work"' EXIT
git init -q --bare --ref-format=files "$work/copy.git"
git -C "$ROOT" fast-export --all --signed-tags=strip |
  python3 "$ROOT/tools/backup_filter.py" "$NAME" "$EMAIL" |
  git --git-dir="$work/copy.git" fast-import --quiet
copy() { git --git-dir="$work/copy.git" "$@"; }
# What must hold before anything is sent: one identity, no screenshots, the same files.
who=$(copy log --all --format='%an <%ae>%n%cn <%ce>' | sort -u)
[ "$who" = "$NAME <$EMAIL>" ] || { echo "identities in the copy: $who" >&2; exit 1; }
shots=$(copy rev-list --all --objects | grep -c ' shots/' || true)
[ "$shots" = 0 ] || { echo "$shots screenshots are still in the copy" >&2; exit 1; }
[ "$(copy rev-parse 'main^{tree}')" = "$(git -C "$ROOT" rev-parse 'main^{tree}')" ] ||
  { echo "the copy's main does not hold the same files as main here" >&2; exit 1; }
[ "$(copy rev-list --count main)" = "$(git -C "$ROOT" rev-list --count main)" ] ||
  { echo "the copy's main has another number of commits" >&2; exit 1; }
echo "copy: $(copy rev-list --count --all) commits, main $(copy rev-parse --short main) (here $(git -C "$ROOT" rev-parse --short main)), $(copy for-each-ref --format='%(refname:short)' | wc -l) branches"
[ "${1:-}" = "--check" ] && exit 0
copy push -q "$REMOTE" main
# The agents' branches are scratch: forced, and gone there once they are gone here.
if copy for-each-ref --format='%(refname)' 'refs/heads/agent' | grep -q .; then
  copy push -q --force --prune "$REMOTE" 'refs/heads/agent/*:refs/heads/agent/*'
else
  copy push -q --prune "$REMOTE" 'refs/heads/agent/*:refs/heads/agent/*' 2>/dev/null || true
fi
echo "pushed to $REMOTE"
