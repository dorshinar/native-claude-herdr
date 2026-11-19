#!/bin/sh
# Names that do not exist, things imported and never used, a key written twice.
# The linter is borrowed from another checkout (OXLINT names another). Without one this
# fails, so that nobody takes a missing linter for a clean result; LINT_OPTIONAL=1 passes.
set -eu
cd "$(dirname "$0")/.."
LINT=${OXLINT:-$HOME/wiz-sec/wiz/web/node_modules/.bin/oxlint}
if ! [ -x "$LINT" ]; then
  echo "no oxlint at $LINT" >&2
  [ "${LINT_OPTIONAL:-}" = 1 ] && exit 0
  exit 1
fi
exec "$LINT" -c .oxlintrc.json --format unix mod/ test/
