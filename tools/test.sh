#!/bin/sh
# Everything that must pass before a change goes anywhere: the lint, the node tests (a
# test that hangs is ended after 30 s instead of staying for ever) and the python tests
# (a run that hangs ends itself after fifteen minutes, or MC_TEST_LIMIT_S seconds, and says
# where each thread stood: see the top of test/test_bridge.py).
#
#   tools/test.sh            all three
#   tools/test.sh node [files…]   |   tools/test.sh py   |   tools/test.sh lint
set -eu
cd "$(dirname "$0")/.."
what=${1:-all}
[ $# -gt 0 ] && shift
# The python tests keep all they make in one folder under /tmp, named for the run that
# started them (MC_TEST_RUN: see the top of test/test_bridge.py), and it goes with the
# run. What a run that was ended hard still left goes here, as this script ends: by this
# run's own name, never by age or by the pattern alone (another run may be going). The
# name is that of a folder made here, so no other run has it (this script's number is
# not one: under a sandbox every run's is the same small number).
# A signal is taken once what runs here has ended: nothing is removed under a run.
tmp=/tmp
[ -d "$tmp" ] || tmp=${TMPDIR:-.}
mark=$(mktemp -d "$tmp/mc-t-XXXXXXXX")
export MC_TEST_RUN="${mark##*/mc-t-}"
out=
over() {
  if [ -n "$out" ]; then rm -f "$out"; fi
  rm -rf "$mark" "$tmp"/mc-t-"$MC_TEST_RUN"-*
}
trap over EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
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
