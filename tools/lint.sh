#!/bin/sh
# Names that do not exist, things imported and never used, a key written twice.
# The linter is borrowed from another checkout: without it this says so and passes.
set -eu
cd "$(dirname "$0")/.."
LINT=${OXLINT:-$HOME/wiz-sec/wiz/web/node_modules/.bin/oxlint}
[ -x "$LINT" ] || { echo "no oxlint at $LINT: skipped"; exit 0; }
exec "$LINT" -c .oxlintrc.json --format unix mod/ test/
