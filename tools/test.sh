#!/bin/sh
# Everything that must pass before a change goes anywhere: the lint, the node tests (a
# test that hangs is ended after 30 s instead of staying for ever) and the python tests
# (a run that hangs ends itself after fifteen minutes, or MC_TEST_LIMIT_S seconds, and says
# where each thread stood: see the top of test/test_bridge.py).
#
#   tools/test.sh            all three
#   tools/test.sh node [files…]   |   tools/test.sh py   |   tools/test.sh lint
#   timeout -k 5 N tools/test.sh …   a bound: N seconds and about one more (-k 2 at the least: see `ended`)
#   tools/test.sh fresh      the walks' seeds drawn from the clock, about MC_FRESH_S seconds (120): in none of the three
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
# Nothing is removed under a run: a signal ends what runs here first (see `ended`).
tmp=/tmp
[ -d "$tmp" ] || tmp=${TMPDIR:-.}
# (Made further down, behind the traps: see `got`. Until then there is nothing of this
# run's to remove or to sweep, and `name`, by which both go, is this script's own word:
# never one that came with the environment, which may be another run's.)
mark=
name=
out=
# What a run started in sessions of its own (a "!" line's job of a daemon's test, thirty
# seconds of `sleep`) is in no group of this script's, and outlived a run that was ended.
# Known by where it works: in a folder under /tmp that has this run's own name, which no
# other run has (see `mark`), so it is this run's and nobody else's: a path that BEGINS
# with the run's folder name and its dash, nothing that only holds it or is one letter
# longer. Looked for once what ran here is gone (nothing starts more), at every end of
# the script (see `over`): a run that ended at its own limit (MC_NODE_LIMIT_S, the python
# suite's own) left them as one that was signalled did. Only where the system says where
# a process works (/proc: not on a Mac, where such a job lives out its seconds as before).
strays='import os, signal, sys
for name in os.listdir("/proc"):
    if name.isdigit() and int(name) != os.getpid():
        try:
            if os.readlink("/proc/%s/cwd" % name).startswith(sys.argv[1]):
                os.kill(int(name), signal.SIGKILL)
        except OSError:
            pass'
swept=
sweep() {
  if [ -z "$swept" ] && [ -n "$name" ] && [ -d /proc/self ] && command -v python3 > /dev/null; then
    swept=1
    python3 -I -S -c "$strays" "$tmp/mc-t-$name-" || :
  fi
}
# The script's last step, however it ends. No signal ends it half-way: one that came
# while it swept or removed ran the signal's trap, which left at once, and the rest of
# this was skipped (the run's folder and its pid file stayed; signalled as a group, the
# sweep itself was ended and the stray lived on). Ignored from its first line, and so by
# what it starts: the sweep and `rm` take a group's signal no more either.
over() {
  trap '' HUP INT QUIT TERM
  if [ -z "$mark" ]; then return 0; fi
  # (By the folder itself: a signal for the whole group ends `mktemp` too, and the
  # script leaves at that line, the folder made and `name` not yet said.)
  name=${mark##*/mc-t-}
  sweep
  if [ -n "$out" ]; then rm -f "$out"; fi
  rm -rf "$mark" "$tmp"/mc-t-"$name"-*
}
# What this script runs (the lint, node, python) runs beside it, in a process group of
# its own, and is waited for with `wait`: a signal for the script is then taken at once.
# With the command in the foreground sh takes a signal only once that command has ended,
# so `timeout 110 tools/test.sh node` came back after 220 s, when node had ended by
# itself: no bound at all. (The group is made by a line of python: `set -m` wants a
# terminal, and there is no `setsid` on a Mac. It also gives INT and QUIT back what they
# do by default: sh has a command beside it ignore both, and everything the tests start
# would inherit that. Without python3 it is the one process, as sh starts it.)
child=
# (`launching`, `before`: from right before a command is started beside the script until
# its number is kept in `child`. A signal in between found `child` empty, ended nothing
# and left with the run alive, its folder removed under it: the trap then takes the
# number from the shell's own word for what it started last, `$!`, where that changed.)
launching=
before=
group='import os, signal, sys
os.setpgid(0, 0)
signal.signal(signal.SIGINT, signal.SIG_DFL)
signal.signal(signal.SIGQUIT, signal.SIG_DFL)
os.execvp(sys.argv[1], sys.argv[1:])'
run() {
  before=${!:-}
  launching=1
  if command -v python3 > /dev/null; then python3 -I -S -c "$group" "$@" & else "$@" & fi
  child=$!
  launching=
  code=0
  wait "$child" || code=$?
  child=
  return "$code"
}
# Whether what runs here is still there: its process, or anybody left in its group.
# (`kill -s NAME -- -PID` is the one spelling of a group's signal that bash and dash
# both take: dash refuses `kill -NAME -- -PID`.)
there() { kill -s 0 "$child" 2> /dev/null || kill -s 0 -- "-$child" 2> /dev/null; }
# …and whether it is gone, looked at for one second at most.
gone() {
  n=0
  while there && [ "$n" -lt 10 ]; do
    sleep 0.1
    n=$((n + 1))
  done
  ! there
}
# A signal: what runs here is told to end (its group, and only that one: this script's
# own is its caller's too), made to after one second, and then the script leaves with
# the signal's code, which runs `over`: after the run, never under it.
# (One second, not two: `timeout -k 2 N` ends this script hard two seconds after its
# TERM, and with a wait of two the script was gone before it had made a test end that
# takes no TERM: the run lived on with nobody, its folder too. A second is enough for
# what leaves at TERM: python at once, the lint at once; node's runner takes a second
# and a half and is made to. `-k 1` is still too short: say `-k 5`.)
ended() {
  trap '' HUP INT QUIT TERM
  if [ -z "$child" ] && [ -n "$launching" ] && [ "${!:-}" != "$before" ]; then child=$!; fi
  if [ -n "$child" ]; then
    kill -s TERM -- "-$child" 2> /dev/null || kill -s TERM "$child" 2> /dev/null || :
    if ! gone; then
      kill -s KILL -- "-$child" 2> /dev/null || :
      kill -s KILL "$child" 2> /dev/null || :
      gone || :
    fi
    sweep
  fi
  exit "$1"
}
# The traps first, the run's folder behind them. Made before any trap stood, a signal
# while `mktemp` ran left an empty folder (TERM, HUP: the script died of it with no last
# step), or was not taken at all (INT, QUIT under bash: it waits for the command in its
# foreground and goes on where that one did not die of the signal: the whole run
# followed). While the folder is made a signal is only noted (`got`): the shell takes it
# once `mktemp` is back, and the script leaves by it as soon as the folder has its name
# here, so `over` removes it.
got=
trap 'got=129' HUP
trap 'got=130' INT
trap 'got=143' TERM
trap 'got=131' QUIT
trap over EXIT
mark=$(mktemp -d "$tmp/mc-t-XXXXXXXX")
name=${mark##*/mc-t-}
export MC_TEST_RUN="$name"
trap 'ended 129' HUP
trap 'ended 130' INT
trap 'ended 143' TERM
# (QUIT too, Ctrl+\ at a terminal: what runs here is in a group of its own and takes
# QUIT as it is by default, see `group`, so the terminal's does not reach it. Untrapped,
# bash went on with the run and dash died and left it.)
trap 'ended 131' QUIT
if [ -n "$got" ]; then ended "$got"; fi
# A loop inside the code under test that never lets go of the thread is beyond node's own
# limit for a test: the whole run is ended after 15 minutes (MC_NODE_LIMIT_S seconds).
# Test files run six at a time (MC_NODE_JOBS), not one for each core: several runs at once
# with a type check beside them brought the machine's memory guard down on a terminal.
node_tests() {
  if command -v timeout > /dev/null; then
    run timeout -k 10 "${MC_NODE_LIMIT_S:-900}" node --test --test-concurrency="${MC_NODE_JOBS:-6}" --test-timeout=30000 "${@:-test/}"
  else
    run node --test --test-concurrency="${MC_NODE_JOBS:-6}" --test-timeout=30000 "${@:-test/}"
  fi
}
py_tests() { run python3 -m unittest discover -s test -p 'test_*.py'; }
# The walks' FRESH seeds, a step of its own. Four walks draw seeds from the clock, others
# at every run: each found real faults, and each such find reddened a whole run of a tree
# nobody had changed (and then went unseen: a second run drew other seeds and was green).
# The three above walk the NAMED seeds only, the same ones in every run; here the fresh
# ones, for about MC_FRESH_S seconds (two minutes): the daemon's walk for a third of that,
# then the pane's three, each for its own seconds (it draws anew at every start), round
# after round while time is left (one round at the least, twenty at the most). A seed
# that fails is said at the end as it is written into that walk's named list, and the
# step answers 1. (MC_FRESH_S is the one word all four read: without it none draws.)
fresh_one() {
  # $1: the walk's file, $2: the seconds it is given; then what runs it.
  file=$1
  given=$2
  shift 2
  tried=$((tried + 1))
  log=$mark/fresh.$tried
  if run env MC_FRESH_S="$given" "$@" > "$log" 2>&1; then
    echo "fresh: $file: $(grep -oE '[0-9]+ fresh (walks|scenarios)[^)]*' "$log" | head -1 || :)"
  else
    # (A node walk says `(seeds 1 2)`, the daemon's `seed 1, the end took …`.)
    seeds=$(grep -oE '\(seeds [0-9 ]+\)|^seed [0-9]+' "$log" | tr -cs '0-9' '\n' | sort -un | tr '\n' ' ' || :)
    if [ -n "${seeds# }" ]; then
      echo "fresh: $file: FOUND:$(for seed in $seeds; do printf ' %s,' "$seed"; done)"
      echo "  $file:$(for seed in $seeds; do printf ' %s,' "$seed"; done)" >> "$mark/found"
    else
      echo "fresh: $file: FAILED, and named no seed:"
      echo "  $file: (no seed named: see above)" >> "$mark/found"
    fi
    grep -vE '^[[:space:]]*$' "$log" | tail -25 | cut -c1-600
  fi
}
fresh_tests() {
  bound=${MC_FRESH_S:-120}
  case "$bound" in '' | *[!0-9]*) bound=120 ;; esac
  began=$(date +%s)
  tried=0
  : > "$mark/found"
  third=$((bound / 3))
  if [ "$third" -lt 1 ]; then third=1; fi
  fresh_one test/test_walk24.py "$third" python3 -m unittest discover -s test -p 'test_walk24.py' -k test_3_fresh_walks
  round=0
  while [ "$round" -lt 20 ]; do
    round=$((round + 1))
    for walk in test/a24-walk.test.mjs test/a24-newwalk.test.mjs test/cards24-walk.test.mjs; do
      if command -v timeout > /dev/null; then
        fresh_one "$walk" "$bound" timeout -k 10 300 node --test --test-name-pattern='fresh seeds for' "$walk"
      else
        fresh_one "$walk" "$bound" node --test --test-name-pattern='fresh seeds for' "$walk"
      fi
    done
    if [ "$(($(date +%s) - began))" -ge "$bound" ]; then break; fi
  done
  echo "fresh: $(($(date +%s) - began)) s, $round round(s) of the pane's walks"
  if [ -s "$mark/found" ]; then
    echo "fresh: FOUND. For the walks' named lists:"
    cat "$mark/found"
    return 1
  fi
  echo "fresh: nothing found"
}
case "$what" in
  lint) run tools/lint.sh ;;
  node) node_tests "$@" ;;
  py) py_tests ;;
  fresh) fresh_tests ;;
  all)
    run tools/lint.sh
    out=$(mktemp)
    if node_tests > "$out" 2>&1; then
      grep -E '^ℹ (tests|pass|fail)' "$out"
    else
      grep -E '^(ℹ (tests|pass|fail)|✖)' "$out"
      exit 1
    fi
    if py_tests > "$out" 2>&1; then tail -3 "$out"; else tail -30 "$out"; exit 1; fi
    ;;
  *) sed -n '2,10p' "$0"; exit 2 ;;
esac
