"""26T24: tools/test.sh: every signal at every moment, and what is left (the tests lens' 111 scenes).

The script itself (a byte copy, in a tree of the test's own with one test file that
sleeps) under sh, dash and bash; TERM, INT, HUP, QUIT and KILL, to the script alone or
to its whole group, at six moments:

  mktemp      while the run's folder is made (before the script ran anything)
  launch      between the start of what it runs and the keeping of that number
  run         while the test sleeps
  run-noterm  while a test sleeps that takes no TERM
  sweep       while the script's last step looks for the run's strays (the run ended by itself)
  rm          while that step removes the run's folders

The moments inside the script are reached by programs of the same names before the
real ones on the PATH (`mktemp`, `python3`, `rm`: each says that it is there and sleeps a
moment where the scene asks); `launch` needs one line in the copy (the script signals
itself there).

The oracle is the caller's: a signal the script can take ends it within seconds with the
signal's code (while it already leaves: with the run's own code), and NOTHING is left: not
what it ran, not the stray in a session of its own, not the run's folders in /tmp, not the
script's own folder. KILL cannot be taken: what the script leaves then is said here as it
is (and ended by this test).

Found red (26T24), 60 of the 111: a signal while the last step swept or removed skipped
the rest of that step; TERM and HUP while the folder was made left it, and INT or QUIT
there was not taken under bash at all: the whole run followed.

One scene is not the script's to decide, and is held to its two outcomes (BASH_DROPS):
bash drops an INT that came to it ALONE while it waited for a command in its foreground
that did not die of it (its own rule for Ctrl+C: the trap is not run either; at any
command of any script), so an INT for the script's number alone in the milliseconds of
`mktemp` is either taken (130, nothing left) or dropped, and then the run goes on as if
none had come: which of the two is bash's moment (it was both, run after run). A Ctrl+C
at a terminal goes to the whole group, `mktemp` with it, and is always taken (the scene
beside it). dash takes both.

Every process is started here and ended here; every folder is this test's own (the
script's sweep goes by the name of the folder that very script made).
Run: timeout 120 python3 -m unittest discover -s test -p 'test_d26b_sh.py' -v
"""
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "..", "tools", "test.sh")
SLEEP_S = "0.6"  # how long a stand-in stays at its moment
BACK_S = 12.0
DROPPED_S = 3.0  # …and how long the one scene bash drops is looked at
BASH_DROPS = ["the child", "the stray", "the run's folder", "the script's own folder", "THE SCRIPT"]

# The python suite's stand-in: a folder of the run's own name under /tmp (as
# test_bridge.py makes one) with a pid file, a stray in a session of its own that works
# there (a "!" line's job), and a test that sleeps (`noterm`: and takes no TERM; `quick`:
# the run ends by itself on the spot, as at its own limit, with the stray still there).
SLEEPS = '''
import json, os, signal, subprocess, tempfile, time, unittest

RUN = "".join(c for c in os.environ.get("MC_TEST_RUN") or "" if c.isalnum())[:12]
FOLDER = tempfile.mkdtemp(prefix="mc-t-%s-" % RUN, dir="/tmp")
with open(os.path.join(FOLDER, "pid"), "w") as f:
    f.write(str(os.getpid()))
STRAY = subprocess.Popen(["sleep", "60"], cwd=FOLDER, start_new_session=True)
MODE = os.environ["D26B_MODE"]
with open(os.environ["D26B_MARK"] + ".info.tmp", "w") as f:
    json.dump({"pid": os.getpid(), "folder": FOLDER, "stray": STRAY.pid, "run": os.environ.get("MC_TEST_RUN")}, f)
os.rename(os.environ["D26B_MARK"] + ".info.tmp", os.environ["D26B_MARK"] + ".info")


class Sleeps(unittest.TestCase):
    def test_it(self):
        if MODE == "noterm":
            signal.signal(signal.SIGTERM, signal.SIG_IGN)
        if MODE == "quick":
            os._exit(0)
        time.sleep(40)
'''
MKTEMP = '''#!/bin/sh
out=$("$D26B_REAL_MKTEMP" "$@") || exit $?
echo "$out"
if [ -n "${D26B_SLOW_MK:-}" ]; then
  echo "$out" > "$D26B_MARK.mk"
  exec 1>&-
  sleep "$D26B_SLOW_MK"
fi
'''
PYTHON3 = '''#!/bin/sh
case "${4:-}" in
  *readlink*)
    echo "$5" > "$D26B_MARK.prefix"
    if [ -n "${D26B_SLOW_SWEEP:-}" ]; then
      : > "$D26B_MARK.sweep"
      sleep "$D26B_SLOW_SWEEP"
    fi
    ;;
esac
exec "$D26B_REAL_PY" "$@"
'''
RM = '''#!/bin/sh
if [ "${1:-}" = "-rf" ] && [ -n "${D26B_SLOW_RM:-}" ]; then
  : > "$D26B_MARK.rm"
  sleep "$D26B_SLOW_RM"
fi
exec "$D26B_REAL_RM" "$@"
'''
# The script started as at a terminal: INT and QUIT as they are by default (a shell
# cannot trap what it found ignored, and a suite started with `&` finds both ignored).
AS_AT_A_TERMINAL = "import os, signal, sys\nsignal.signal(signal.SIGINT, signal.SIG_DFL)\nsignal.signal(signal.SIGQUIT, signal.SIG_DFL)\nos.execvp(sys.argv[1], sys.argv[1:])"
CODES = {"HUP": 129, "INT": 130, "QUIT": 131, "TERM": 143}
MOMENTS = ("mktemp", "launch", "run", "run-noterm", "sweep", "rm")
# What a KILL of the script leaves, by the moment (it has no last step; what it ran is
# in a group of its own and lives on; a sweep or an `rm` under way goes on by itself).
KILLED = {"mktemp": ["the script's own folder"],
          "run": ["the child", "the stray", "the run's folder", "the script's own folder"],
          "run-noterm": ["the child", "the stray", "the run's folder", "the script's own folder"],
          "sweep": ["the run's folder", "the script's own folder"],
          "rm": []}


def alive(pid):
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    try:
        with open("/proc/%d/stat" % pid) as f:
            return f.read().rsplit(")", 1)[1].split()[0] != "Z"
    except OSError:
        return True


def until(what, seconds):
    end = time.time() + seconds
    while time.time() < end:
        if what():
            return True
        time.sleep(0.02)
    return bool(what())


class Scenes:
    """The copies of the script, each in a tree of its own, and one scene after another in them."""

    def __init__(self):
        self.root = tempfile.mkdtemp(prefix="mc-test-d26b-sh-")
        self.marks = os.path.join(self.root, "marks")
        os.makedirs(self.marks)
        self.shim = os.path.join(self.root, "shim")
        os.makedirs(self.shim)
        for name, text in (("mktemp", MKTEMP), ("python3", PYTHON3), ("rm", RM)):
            with open(os.path.join(self.shim, name), "w") as f:
                f.write(text)
            os.chmod(os.path.join(self.shim, name), 0o755)
        with open(SCRIPT, encoding="utf-8") as f:
            real = f.read()
        planted = real.replace("  child=$!\n  launching=\n", "  kill -s \"$D26B_SELF\" $$\n  child=$!\n  launching=\n")
        assert planted != real
        self.trees = {}
        for which, text in (("real", real), ("launch", planted)):
            tree = os.path.join(self.root, which)
            os.makedirs(os.path.join(tree, "tools"))
            os.makedirs(os.path.join(tree, "test"))
            with open(os.path.join(tree, "tools", "test.sh"), "w", encoding="utf-8") as f:
                f.write(text)
            with open(os.path.join(tree, "test", "test_sleeps.py"), "w") as f:
                f.write(SLEEPS)
            self.trees[which] = tree
        self.real = {"D26B_REAL_PY": shutil.which("python3"), "D26B_REAL_RM": shutil.which("rm"), "D26B_REAL_MKTEMP": shutil.which("mktemp")}
        self.started = []
        self.lock = threading.Lock()
        # (Which of the shells is bash: `sh` is, on this machine and on a Mac.)
        self.bash = [shell for shell in ("sh", "dash", "bash") if shutil.which(shell)
                     and subprocess.run([shell, "-c", "echo ${BASH_VERSION:-}"], stdout=subprocess.PIPE, text=True, timeout=20).stdout.strip()]

    def scene(self, tag, shell, sig, moment, to):
        mark = os.path.join(self.marks, tag)
        dropped = (sig, moment, to) == ("INT", "mktemp", "pid") and shell in self.bash
        env = dict(os.environ, D26B_MARK=mark, PATH=self.shim + os.pathsep + os.environ["PATH"], MC_TEST_LIMIT_S="60", PYTHONDONTWRITEBYTECODE="1", **self.real)
        env.pop("MC_TEST_RUN", None)  # (the script makes its own name: never another run's)
        env["D26B_MODE"] = {"run-noterm": "noterm", "sweep": "quick", "rm": "quick"}.get(moment, "sleep")
        slow = {"sweep": "D26B_SLOW_SWEEP", "rm": "D26B_SLOW_RM", "mktemp": "D26B_SLOW_MK"}.get(moment)
        if slow:
            env[slow] = SLEEP_S
        if moment == "launch":
            env["D26B_SELF"] = sig
        with open(mark + ".out", "w") as out:
            p = subprocess.Popen([sys.executable, "-c", AS_AT_A_TERMINAL, shell, "tools/test.sh", "py"], cwd=self.trees["launch" if moment == "launch" else "real"],
                                 env=env, stdout=out, stderr=subprocess.STDOUT, start_new_session=True)
            with self.lock:
                self.started.append(p)
            there = {"run": ".info", "run-noterm": ".info", "sweep": ".sweep", "rm": ".rm", "mktemp": ".mk"}.get(moment)
            reached = until(lambda: os.path.exists(mark + there), 20) if there else True
            if moment in ("run", "run-noterm"):
                time.sleep(0.3)  # (the test is in its sleep, the script in its wait)
            at = time.time()
            if moment != "launch" and reached:
                try:
                    (os.killpg if to == "group" else os.kill)(p.pid, getattr(signal, "SIG" + sig))
                except OSError:
                    pass
            try:
                code = p.wait(DROPPED_S if dropped else BACK_S)
            except subprocess.TimeoutExpired:
                code = "still there"
            took = time.time() - at
        info = {}
        if os.path.exists(mark + ".info"):
            with open(mark + ".info") as f:
                info = json.load(f)
        made = None
        if os.path.exists(mark + ".mk"):
            with open(mark + ".mk") as f:
                made = f.read().strip()
        run = info.get("run")
        own = made or ("/tmp/mc-t-%s" % run if run else None)

        def left():
            found = []
            if info.get("pid") and alive(info["pid"]):
                found.append("the child")
            if info.get("stray") and alive(info["stray"]):
                found.append("the stray")
            if info.get("folder") and os.path.exists(info["folder"]):
                found.append("the run's folder")
            if own and os.path.isdir(own):
                found.append("the script's own folder")
            if not isinstance(code, int):
                found.append("THE SCRIPT")
            return found

        want = KILLED[moment] if sig == "KILL" else BASH_DROPS if dropped and not isinstance(code, int) else []
        # (What goes, goes within a moment of the script's end; what a KILL leaves is looked at once a sweep or an `rm` under way is over.)
        if sig == "KILL":
            time.sleep(float(SLEEP_S) + 0.7)
        until(lambda: left() == want, 3)
        found = left()
        self.put_away(p, info, own)
        return {"tag": tag, "shell": shell, "sig": sig, "moment": moment, "to": to, "reached": reached, "code": code, "took": round(took, 2), "left": found}

    def put_away(self, p, info, own):
        """Everything a scene started is ended here, and its folders go: the stand-in's
        own number and its stray's (both written by it), the script's whole session."""
        for pid in (info.get("pid"), info.get("stray")):
            if pid and alive(pid):
                try:
                    os.kill(pid, signal.SIGKILL)
                except OSError:
                    pass
        try:
            os.killpg(p.pid, signal.SIGKILL)
        except OSError:
            pass
        try:
            p.wait(5)
        except subprocess.TimeoutExpired:
            pass
        for folder in (info.get("folder"), own):
            if folder and folder.startswith("/tmp/mc-t-") and len(folder) > len("/tmp/mc-t-") + 4 and os.path.isdir(folder):
                shutil.rmtree(folder, ignore_errors=True)


def scenes_of(shells):
    todo = []
    for shell in shells:
        for sig in ("TERM", "INT", "HUP", "QUIT", "KILL"):
            for moment in MOMENTS:
                if moment == "launch" and sig == "KILL":
                    continue
                # (To the script alone; to its whole group too while its last step runs,
                # and for an INT while the folder is made: a terminal's Ctrl+C.)
                for to in (("pid", "group") if (moment in ("sweep", "rm") and sig != "KILL") or (sig, moment) == ("INT", "mktemp") else ("pid",)):
                    todo.append(("%s-%s-%s-%s" % (shell, sig, moment, to), shell, sig, moment, to))
    return todo


def expected(sig, moment, dropped=False):
    """The script's code and what is left. (`dropped`: the INT bash did not take.)"""
    if sig == "KILL":
        return -9, KILLED[moment]
    if dropped:
        return "still there", BASH_DROPS
    # (While its last step runs the script has ended already: the run's own code, here 0.)
    return (0 if moment in ("sweep", "rm") else CODES[sig]), []


class EverySignalAtEveryMoment(unittest.TestCase):
    maxDiff = None

    def test_the_table(self):
        shells = [shell for shell in ("sh", "dash", "bash") if shutil.which(shell)]
        self.assertIn("sh", shells)
        todo = scenes_of(shells)
        self.assertEqual(len(todo), 38 * len(shells))  # (the lens' 37 for each, and the Ctrl+C beside the one bash drops)
        scenes = Scenes()
        self.addCleanup(shutil.rmtree, scenes.root, True)
        try:
            with ThreadPoolExecutor(24) as pool:
                rows = list(pool.map(lambda one: scenes.scene(*one), todo))
        finally:
            for p in scenes.started:
                if p.poll() is None:
                    try:
                        os.killpg(p.pid, signal.SIGKILL)
                    except OSError:
                        pass
                    p.wait(5)
        path = os.environ.get("MC_D26B_SH")
        if path:
            with open(path, "w") as f:
                json.dump(rows, f, indent=1)
        self.assertEqual([row["tag"] for row in rows if not row["reached"]], [], "a moment that was not reached")
        wrong = ["%s: code %s, left: %s (%.2f s)" % (row["tag"], row["code"], ", ".join(row["left"]) or "nothing", row["took"]) for row in rows
                 if (row["code"], row["left"]) != expected(row["sig"], row["moment"], (row["sig"], row["moment"], row["to"]) == ("INT", "mktemp", "pid")
                                                           and row["shell"] in scenes.bash and not isinstance(row["code"], int))]
        self.assertEqual(wrong, [], "%d of %d scenes" % (len(wrong), len(rows)))
        # …and each that the script can take is back within seconds.
        self.assertEqual([row["tag"] for row in rows if row["sig"] != "KILL" and row["took"] > 6], [])


# -- 26T8: the walks' fresh seeds are a step of their own --------------------------------------

# Stand-ins for the four walks that draw seeds from the clock, under their own names: each
# says whether it was given the word (MC_FRESH_S), and its fresh part fails as the real
# one does, with the seeds in the real one's words, where D26B_FINDS says so.
PY_WALK = '''
import os, sys, unittest


class TheDaemonsWalk(unittest.TestCase):
    def test_1_named(self):
        with open(os.environ["D26B_SAW"], "a") as f:
            f.write("py named %s\\n" % (os.environ.get("MC_FRESH_S") or "-"))

    def test_3_fresh_walks(self):
        if not os.environ.get("MC_FRESH_S"):
            self.skipTest("a step of its own")
        with open(os.environ["D26B_SAW"], "a") as f:
            f.write("py fresh %s\\n" % os.environ["MC_FRESH_S"])
        sys.stderr.write("(test_walk24: 96 fresh walks, seeds 10000 to 10048, 9 s since the class began) ")
        if os.environ.get("D26B_FINDS") == "all":
            self.assertEqual(2, 0, "2 of 96 walks:\\nseed 10007 (wide), the end took 0.3 s: ALIVE\\n    acts\\nseed 10031, the end took 0.2 s: ALIVE")
'''
JS_WALK = '''
import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import test from 'node:test';
test('named seeds', () => appendFileSync(process.env.D26B_SAW, `NAME named ${process.env.MC_FRESH_S || '-'}\\n`));
(process.env.MC_FRESH_S ? test : test.skip)('WORDS: fresh seeds for some seconds', t => {
  appendFileSync(process.env.D26B_SAW, `NAME fresh ${process.env.MC_FRESH_S}\\n`);
  t.diagnostic('40 fresh walks from 777');
  if (process.env.D26B_FINDS === 'NAME' || process.env.D26B_FINDS === 'all')
    assert.equal(2, 0, '2 of 40 walks have a flag (seeds SEEDS):\\nseed 1: something');
});
'''
JS_WALKS = {"a24-walk": "811 77", "a24-newwalk": "5", "cards24-walk": "1500000001 1500000002"}


class TheFreshStep(unittest.TestCase):
    maxDiff = None

    def tree(self):
        root = tempfile.mkdtemp(prefix="mc-test-d26b-fresh-")
        self.addCleanup(shutil.rmtree, root, True)
        os.makedirs(os.path.join(root, "tools"))
        os.makedirs(os.path.join(root, "test"))
        shutil.copyfile(SCRIPT, os.path.join(root, "tools", "test.sh"))
        with open(os.path.join(root, "test", "test_walk24.py"), "w") as f:
            f.write(PY_WALK)
        for name, seeds in JS_WALKS.items():
            with open(os.path.join(root, "test", name + ".test.mjs"), "w") as f:
                f.write(JS_WALK.replace("NAME", name).replace("SEEDS", seeds).replace("WORDS", name))
        return root

    def run_it(self, root, what, **env):
        saw = os.path.join(root, "saw")
        if os.path.exists(saw):
            os.unlink(saw)
        env = dict(os.environ, D26B_SAW=saw, PYTHONDONTWRITEBYTECODE="1", **env)
        done = subprocess.run(["sh", "tools/test.sh"] + what, cwd=root, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=120,
                              start_new_session=True)
        said = []
        if os.path.exists(saw):
            with open(saw) as f:
                said = sorted(set(f.read().split("\n")[:-1]))  # (a second round says the same again)
        return done.returncode, done.stdout, said

    def found(self, out):
        """The lines behind the step's last heading, each once."""
        behind = out[out.index("fresh: FOUND. For the walks' named lists:"):].split("\n")[1:]
        self.assertEqual([line for line in behind if line and not line.startswith("  test/")], [])
        return sorted(set(line for line in behind if line))

    def clean(self):
        """The suite's own environment without the words this test gives itself."""
        for name in ("MC_TEST_RUN", "MC_FRESH_S", "D26B_FINDS", "MC_WALK24_S", "MC_WALK24_SEEDS"):
            if name in os.environ:
                value = os.environ.pop(name)
                self.addCleanup(os.environ.__setitem__, name, value)

    @unittest.skipUnless(shutil.which("node"), "no node here")
    def test_the_plain_runs_draw_none_and_the_step_draws_them_all(self):
        self.clean()
        root = self.tree()
        code, out, said = self.run_it(root, ["py"])
        self.assertEqual((code, said), (0, ["py named -"]), out)
        code, out, said = self.run_it(root, ["node"])
        self.assertEqual((code, said), (0, ["a24-newwalk named -", "a24-walk named -", "cards24-walk named -"]), out)
        # The step: every walk's fresh part and nothing else (the daemon's walk for a
        # third of the seconds), and nothing found.
        code, out, said = self.run_it(root, ["fresh"], MC_FRESH_S="3")
        self.assertEqual((code, said), (0, ["a24-newwalk fresh 3", "a24-walk fresh 3", "cards24-walk fresh 3", "py fresh 1"]), out)
        self.assertIn("fresh: nothing found", out)
        self.assertIn("fresh: test/test_walk24.py: 96 fresh walks, seeds 10000 to 10048", out)
        self.assertIn("fresh: test/a24-walk.test.mjs: 40 fresh walks from 777", out)

    @unittest.skipUnless(shutil.which("node"), "no node here")
    def test_a_find_is_said_as_the_named_lists_take_it_and_the_step_answers_one(self):
        self.clean()
        root = self.tree()
        code, out, _said = self.run_it(root, ["fresh"], MC_FRESH_S="3", D26B_FINDS="all")
        self.assertEqual(code, 1, out)
        # (Each round of the pane's walks says its own finds: these stand-ins find the same again.)
        self.assertEqual(self.found(out), ["  test/a24-newwalk.test.mjs: 5,", "  test/a24-walk.test.mjs: 77, 811,",
                                           "  test/cards24-walk.test.mjs: 1500000001, 1500000002,", "  test/test_walk24.py: 10007, 10031,"])
        # One walk's find alone: the others say nothing, the step still answers 1.
        code, out, _said = self.run_it(root, ["fresh"], MC_FRESH_S="3", D26B_FINDS="a24-newwalk")
        self.assertEqual(code, 1, out)
        self.assertEqual(self.found(out), ["  test/a24-newwalk.test.mjs: 5,"])

    def test_the_real_walks_draw_from_the_clock_only_at_the_word(self):
        # Every test file that draws a seed from the clock is one of the four, and each
        # of the four draws only where MC_FRESH_S (or its own word for more seeds) is given.
        import glob
        import re
        clock = re.compile(r"timeOrigin|Math\.random\(\) \*|randomInt\(")
        drawn = []
        for path in sorted(glob.glob(os.path.join(HERE, "*.test.mjs"))):
            with open(path, encoding="utf-8") as f:
                if clock.search(f.read()):
                    drawn.append(os.path.basename(path))
        self.assertEqual(drawn, ["a24-newwalk.test.mjs", "a24-walk.test.mjs", "cards24-walk.test.mjs"])
        for name in drawn:
            with open(os.path.join(HERE, name), encoding="utf-8") as f:
                source = f.read()
            gates = re.findall(r"\(process\.env\.MC_FRESH_S \? test : test\.skip\)\(\n\s+[`\"]([^\n]*)", source)
            self.assertEqual(len(gates), 1, name)
            self.assertIn("fresh seeds for", gates[0], name)
            # (The seed the clock gives is read by that test and by the one behind `if (MORE)`: the file's own word.)
            self.assertEqual(len(re.findall(r"^test\(\n\s+[`\"][^\n]*fresh", source, re.M)), 0, name)
        with open(os.path.join(HERE, "test_walk24.py"), encoding="utf-8") as f:
            walk = f.read()
        self.assertIn('BUDGET = float(os.environ.get("MC_WALK24_S") or os.environ.get("MC_FRESH_S") or 0)', walk)
        self.assertIn('        if not BUDGET and not MORE:\n            self.skipTest(', walk)
        self.assertEqual(len(re.findall(r"\bFROM\b", walk[walk.index("class TheDaemonsWalk"):walk.index("def test_9_nothing_is_left_behind")])),
                         len(re.findall(r"\bFROM\b", walk[walk.index("def test_3_fresh_walks"):walk.index("def test_9_nothing_is_left_behind")])))


if __name__ == "__main__":
    unittest.main()
