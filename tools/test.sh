#!/bin/sh
# Everything that must pass before a change goes anywhere: the lint, the node tests (a
# test that hangs is ended after 30 s instead of staying for ever) and the python tests
# (a run that hangs ends itself after five minutes, or MC_TEST_LIMIT_S seconds, and says
# where each thread stood: see the top of test/test_bridge.py).
#
#   tools/test.sh            all three
#   tools/test.sh node [files…]   |   tools/test.sh py   |   tools/test.sh lint
set -eu
cd "$(dirname "$0")/.."
what=${1:-all}
[ $# -gt 0 ] && shift
# A loop inside the code under test that never lets go of the thread is beyond node's own
# limit for a test: the whole run is ended after 15 minutes (MC_NODE_LIMIT_S seconds).
limit() { if command -v timeout > /dev/null; then timeout -k 10 "${MC_NODE_LIMIT_S:-900}" "$@"; else "$@"; fi; }
# Test files run six at a time (MC_NODE_JOBS), not one for each core: several runs at once
# with a type check beside them brought the machine's memory guard down on a terminal.
node_tests() { limit node --test --test-concurrency="${MC_NODE_JOBS:-6}" --test-timeout=30000 "${@:-test/}"; }
py_tests() { python3 -m unittest discover -s test -p 'test_*.py'; }
case "$what" in
  lint) tools/lint.sh ;;
  node) node_tests "$@" ;;
  py) py_tests ;;
  all)
    tools/lint.sh
    out=$(mktemp)
    trap 'rm -f "$out"' EXIT
    if node_tests > "$out" 2>&1; then
      grep -E '^ℹ (tests|pass|fail)' "$out"
    else
      grep -E '^(ℹ (tests|pass|fail)|✖)' "$out"
      exit 1
    fi
    if py_tests > "$out" 2>&1; then tail -3 "$out"; else tail -30 "$out"; exit 1; fi
    ;;
  *) sed -n '2,8p' "$0"; exit 2 ;;
esac
