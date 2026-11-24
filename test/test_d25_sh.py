"""25H3: tools/test.sh is ended by a signal at once, with what it runs.

`timeout 110 tools/test.sh node` came back after 220 s: the script trapped TERM, and sh
takes a trapped signal only once the command in its foreground has ended, which under an
inner `timeout` of its own (a process group of its own) the outer one's signal never
reached. So no caller's bound held: the briefs said `timeout -k 10 N` and the script's own
MC_NODE_LIMIT_S instead.
Now what the script runs runs beside it in a process group of its own and is waited for:
at TERM (HUP, INT) the script tells that group to end, makes it after two seconds, and
leaves with the signal's code; its run's folder in /tmp goes then, never under the run
(what the trap was there for).

Pass 25's second wave (25T23, 25T24, 25T27, 25T28): QUIT ends it as TERM does (131; it
was not trapped: bash went on with the run, dash died and left it); under `timeout -k 2`
a test that takes no TERM is still made to end (the script's own wait was as long as the
caller's patience); a child of a test that takes no TERM goes with the group; every
process of the group is told; a second signal changes nothing; what a run started in a
session of its own, working in the run's own folder, is ended with it; and the run's
own folders in /tmp go.

Here the script itself (a copy, in a tree of the test's own with a lint that says yes and
one test file that sleeps), in a session of its own, so that nothing of the suite that
runs this file is in its group. Every process is started here and ended here.
Run: timeout 120 python3 -m unittest discover -s test -p 'test_d25_sh.py' -v
"""
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "..", "tools", "test.sh")
BACK_S = 15.0  # the script is back within this long of its signal (it took the sleeping test's whole time: 25 to 60 s)

# A python test that sleeps for a minute. It says its number and its run's name, and, told
# to end, whether its run's folder was still there (then it leaves). `deaf`: it takes no TERM.
# D25_KIND: `deafchild`, `toldchild`: it has a child in its own group (child.py) that takes
# no TERM, or says that it was told; `strays`: it starts two `sleep 60` in sessions of
# their own, one working in the run's own folder under /tmp, one in D25_ELSEWHERE.
# What it started, and how it found QUIT, is in the file D25_PID + ".more".
PY_SLEEPS = """
import json, os, signal, subprocess, sys, time, unittest

RUN = os.environ.get("MC_TEST_RUN") or ""
KIND = os.environ.get("D25_KIND") or ""
HERE = os.path.dirname(os.path.abspath(__file__))


def told(_sig, _frame):
    with open(os.environ["D25_TOLD"], "w") as f:
        f.write("there" if os.path.isdir("/tmp/mc-t-" + RUN) else "gone")
    os._exit(1)


class Sleeps(unittest.TestCase):
    def test_sleeps(self):
        signal.signal(signal.SIGTERM, signal.SIG_IGN if os.environ.get("D25_DEAF") else told)
        more = {"quit": "ignored" if signal.getsignal(signal.SIGQUIT) == signal.SIG_IGN else "default"}
        # (A folder of the run's own, as the python tests keep theirs: test_bridge.py.)
        own = "/tmp/mc-t-%s-left" % RUN
        os.makedirs(own, exist_ok=True)
        if KIND in ("deafchild", "toldchild"):
            ready = os.environ["D25_PID"] + ".child"
            more["child"] = subprocess.Popen([sys.executable, os.path.join(HERE, "child.py"), KIND, ready]).pid
            while not os.path.exists(ready):
                time.sleep(0.01)
        if KIND == "strays":
            more["stray"] = subprocess.Popen(["sleep", "60"], cwd=own, start_new_session=True).pid
            more["elsewhere"] = subprocess.Popen(["sleep", "60"], cwd=os.environ["D25_ELSEWHERE"], start_new_session=True).pid
        with open(os.environ["D25_PID"] + ".more", "w") as f:
            json.dump(more, f)
        with open(os.environ["D25_PID"] + ".part", "w") as f:
            f.write("%d %s %s" % (os.getpid(), RUN, "ignored" if signal.getsignal(signal.SIGINT) == signal.SIG_IGN else "default"))
        os.rename(os.environ["D25_PID"] + ".part", os.environ["D25_PID"])
        time.sleep(60)
"""
# A child of the sleeping test, in the test's own group (no test file: the loader does not take it).
CHILD = """
import os, signal, sys, time


def told(_sig, _frame):
    open(sys.argv[2] + "told", "w").close()
    os._exit(0)


signal.signal(signal.SIGTERM, signal.SIG_IGN if sys.argv[1] == "deafchild" else told)
open(sys.argv[2], "w").close()
time.sleep(60)
"""
# The script started as at a terminal: INT and QUIT as they are by default (a shell
# cannot trap what it found ignored, and a suite started with `&` finds both ignored).
AS_AT_A_TERMINAL = "import os, signal, sys\nsignal.signal(signal.SIGINT, signal.SIG_DFL)\nsignal.signal(signal.SIGQUIT, signal.SIG_DFL)\nos.execvp(sys.argv[1], sys.argv[1:])"
NODE_SLEEPS = """
import { renameSync, writeFileSync } from 'node:fs';
import test from 'node:test';
test('sleeps', async () => {
  writeFileSync(process.env.D25_PID + '.part', `${process.pid} ${process.env.MC_TEST_RUN || ''} -`);
  renameSync(process.env.D25_PID + '.part', process.env.D25_PID);
  await new Promise(resolve => setTimeout(resolve, 25000));
});
"""
PY_ENDS = """
import os, unittest


class Ends(unittest.TestCase):
    def test_ends(self):
        self.assertEqual(os.environ.get("D25_FAILS"), None)
"""
# The script as its caller's last word, with a process of the caller's in its own group
# beside it: `sleep 60 &` in a shell that has no job control stays in the shell's group.
BESIDE = 'sleep 60 & echo $! > "$D25_BY"; exec "$@"'


def alive(pid):
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    try:
        with open("/proc/%d/stat" % pid) as f:
            return f.read().rsplit(")", 1)[1].split()[0] != "Z"
    except OSError:
        return True  # (no /proc: there, as far as the system says)


def until(test, seconds):
    deadline = time.time() + seconds
    while not test() and time.time() < deadline:
        time.sleep(0.02)
    return test()


@unittest.skipUnless(os.path.exists(SCRIPT) and shutil.which("sh"), "no tools/test.sh, or no sh")
class TheSuitesScriptIsEndedAtOnce(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix="mc-d25sh-")
        self.addCleanup(shutil.rmtree, self.root, True)
        os.makedirs(os.path.join(self.root, "tools"))
        os.makedirs(os.path.join(self.root, "test"))
        shutil.copy(SCRIPT, os.path.join(self.root, "tools", "test.sh"))
        self.lint("exit 0")
        self.env = dict(os.environ, D25_PID=os.path.join(self.root, "pid"), D25_TOLD=os.path.join(self.root, "told"),
                        D25_BY=os.path.join(self.root, "beside"))
        self.mine = []  # the numbers of what this test started, or had started: ended when it is over

    def lint(self, text):
        with open(os.path.join(self.root, "tools", "lint.sh"), "w") as f:
            f.write("#!/bin/sh\n%s\n" % text)
        os.chmod(os.path.join(self.root, "tools", "lint.sh"), 0o755)

    def a_file(self, name, text):
        with open(os.path.join(self.root, "test", name), "w") as f:
            f.write(text)

    def started(self, what, before=(), shell="sh", **env):
        """The script, in a session of its own (its group is this test's to end)."""
        proc = subprocess.Popen([sys.executable, "-I", "-S", "-c", AS_AT_A_TERMINAL] + list(before) + [shell, os.path.join(self.root, "tools", "test.sh")] + what,
                                env=dict(self.env, **env), stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
        self.addCleanup(self.put_away, proc)
        return proc

    def more(self):
        """What the sleeping test said besides: how it found QUIT, and what it started (ended when this test is over)."""
        with open(self.env["D25_PID"] + ".more") as f:
            more = json.load(f)
        self.mine += [more[name] for name in ("child", "stray", "elsewhere") if name in more]
        return more

    def anew(self):
        """For one more run in the same test: what the run before said is gone."""
        for name in os.listdir(self.root):
            if name.startswith(("pid", "told")):
                os.unlink(os.path.join(self.root, name))

    def put_away(self, proc):
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except OSError:
            pass
        for pid in self.mine:
            if alive(pid):
                try:
                    os.kill(pid, signal.SIGKILL)
                except OSError:
                    pass
        proc.wait()
        proc.stdout.close()

    def sleeping(self, proc):
        """The sleeping test's number, its run's name and what it says of SIGINT, once it sleeps."""
        self.assertTrue(until(lambda: os.path.exists(self.env["D25_PID"]) or proc.poll() is not None, 60), "the test never began")
        if proc.poll() is not None:  # (what it printed is read only then: the read waits for its end)
            self.fail("the script ended before its test slept: %r" % (proc.stdout.read()[-600:],))
        with open(self.env["D25_PID"]) as f:
            pid, run, sigint = f.read().split()
        self.mine.append(int(pid))
        return int(pid), run, sigint

    def back(self, proc, code, since):
        try:
            got = proc.wait(BACK_S)
        except subprocess.TimeoutExpired:
            self.fail("the script was still there %d s after it was told to end" % BACK_S)
        self.assertEqual(got, code)
        return time.time() - since

    def over(self, pid, run):
        """Nothing is left of the run: its test is gone, and its folder in /tmp."""
        self.assertTrue(until(lambda: not alive(pid), 5), "what the script ran lives on")
        self.assertTrue(run)
        self.assertFalse(os.path.isdir("/tmp/mc-t-" + run), "the run's folder stayed")
        # …and what the run kept in folders of its own name (a python run that is ended
        # hard has no last step to remove its own).
        self.assertEqual([name for name in os.listdir("/tmp") if name.startswith("mc-t-%s-" % run)], [])

    def ended_by_term(self, what, shell="sh", **env):
        proc = self.started(what, shell=shell, **env)
        pid, run, sigint = self.sleeping(proc)
        self.assertTrue(os.path.isdir("/tmp/mc-t-" + run))
        since = time.time()
        os.kill(proc.pid, signal.SIGTERM)  # the script alone, as whoever holds only its number
        took = self.back(proc, 143, since)
        self.over(pid, run)
        return took, sigint

    def test_python(self):
        self.a_file("test_sleeps.py", PY_SLEEPS)
        took, sigint = self.ended_by_term(["py"])
        self.assertLess(took, BACK_S)
        # Its folder was there when the run was told to end: nothing is removed under a run.
        with open(self.env["D25_TOLD"]) as f:
            self.assertEqual(f.read(), "there")
        # (What runs beside the script has INT as it is by default: sh has such a command ignore it.)
        self.assertEqual(sigint, "default")
        # (…and QUIT: everything the tests start would take none.)
        self.assertEqual(self.more()["quit"], "default")

    @unittest.skipUnless(shutil.which("dash"), "no dash here")
    def test_python_under_dash(self):
        # (Each sh spells a group's signal its own way: `kill -TERM -- -PID` is refused by dash.)
        self.a_file("test_sleeps.py", PY_SLEEPS)
        self.ended_by_term(["py"], shell="dash")
        with open(self.env["D25_TOLD"]) as f:
            self.assertEqual(f.read(), "there")

    def test_a_test_that_takes_no_term_is_made_to_end(self):
        self.a_file("test_sleeps.py", PY_SLEEPS)
        took, _sigint = self.ended_by_term(["py"], D25_DEAF="1")
        # (A second for it to leave by itself, then it is made to.)
        self.assertGreater(took, 0.9)

    def test_a_quit_ends_it_as_a_term_does(self):
        # 25T23, under each sh there is: Ctrl+\ at a terminal is for the script's group, and
        # what the script runs is in another.
        self.a_file("test_sleeps.py", PY_SLEEPS)
        for shell in ("sh", "dash", "bash"):
            if not shutil.which(shell):
                continue
            self.anew()
            proc = self.started(["py"], shell=shell)
            pid, run, _sigint = self.sleeping(proc)
            os.kill(proc.pid, signal.SIGQUIT)
            self.back(proc, 131, time.time())
            self.over(pid, run)
            with open(self.env["D25_TOLD"]) as f:
                self.assertEqual(f.read(), "there", shell)

    @unittest.skipUnless(shutil.which("timeout"), "no timeout here")
    def test_under_timeout_k_2_a_test_that_takes_no_term_is_still_made_to_end(self):
        # 25T24: the caller ends the script hard two seconds after its TERM. The script
        # is done before that: the test is gone, and so is the run's folder (the script
        # left by itself; 124 is timeout's word for "it took the TERM", 137 for "I made it").
        self.a_file("test_sleeps.py", PY_SLEEPS)
        proc = self.started(["py"], before=["timeout", "-k", "2", "4"], D25_DEAF="1")
        pid, run, _sigint = self.sleeping(proc)
        try:
            code = proc.wait(4 + BACK_S)
        except subprocess.TimeoutExpired:
            self.fail("timeout itself did not come back")
        self.over(pid, run)
        self.assertEqual(code, 124)

    def test_a_child_of_a_test_that_takes_no_term_goes_with_the_group(self):
        # 25T28: the test itself leaves at TERM, a child of it does not, and is no
        # leader of the group: it is made to end, and the script says "gone" only
        # when nobody of the group is left.
        self.a_file("test_sleeps.py", PY_SLEEPS)
        self.a_file("child.py", CHILD)
        proc = self.started(["py"], D25_KIND="deafchild")
        pid, run, _sigint = self.sleeping(proc)
        child = self.more()["child"]
        self.assertEqual(os.getpgid(child), os.getpgid(pid))
        self.assertNotEqual(child, os.getpgid(pid))
        os.kill(proc.pid, signal.SIGTERM)
        took = self.back(proc, 143, time.time())
        self.assertFalse(alive(child), "a child that takes no TERM outlived the script")
        self.over(pid, run)
        self.assertGreater(took, 0.9)  # (it was waited for, a second, before it was made to)

    def test_every_process_of_the_group_is_told(self):
        self.a_file("test_sleeps.py", PY_SLEEPS)
        self.a_file("child.py", CHILD)
        proc = self.started(["py"], D25_KIND="toldchild")
        pid, run, _sigint = self.sleeping(proc)
        child = self.more()["child"]
        os.kill(proc.pid, signal.SIGTERM)
        self.back(proc, 143, time.time())
        self.over(pid, run)
        self.assertFalse(alive(child))
        self.assertTrue(os.path.exists(self.env["D25_PID"] + ".childtold"), "a child in the group was made to end and never told")

    def test_a_second_signal_while_it_ends_changes_nothing(self):
        # Ctrl+C a second time, at a test that takes no TERM: the script's word is the first signal's.
        self.a_file("test_sleeps.py", PY_SLEEPS)
        proc = self.started(["py"], D25_DEAF="1")
        pid, run, _sigint = self.sleeping(proc)
        since = time.time()
        os.kill(proc.pid, signal.SIGTERM)
        time.sleep(0.3)
        for sig in (signal.SIGINT, signal.SIGHUP, signal.SIGQUIT, signal.SIGTERM):
            os.kill(proc.pid, sig)
        self.back(proc, 143, since)
        self.over(pid, run)

    @unittest.skipUnless(os.path.isdir("/proc/self"), "no /proc here: such a job lives out its seconds")
    def test_what_a_run_started_in_a_session_of_its_own_goes_with_it(self):
        # A "!" line's job of a daemon's test: in a session of its own, working in the
        # run's own folder. And the twin: one that works elsewhere is not the run's by
        # anything the script can see, and lives on.
        self.a_file("test_sleeps.py", PY_SLEEPS)
        elsewhere = os.path.join(self.root, "mc-t-another-run")
        os.makedirs(elsewhere)
        proc = self.started(["py"], D25_KIND="strays", D25_ELSEWHERE=elsewhere)
        pid, run, _sigint = self.sleeping(proc)
        more = self.more()
        self.assertEqual({os.getsid(more["stray"]), os.getsid(more["elsewhere"])} & {os.getsid(pid)}, set())
        os.kill(proc.pid, signal.SIGTERM)
        self.back(proc, 143, time.time())
        self.over(pid, run)
        self.assertTrue(until(lambda: not alive(more["stray"]), 3), "a job in a session of its own outlived the run")
        self.assertTrue(alive(more["elsewhere"]), "a process that does not work in the run's folder was ended")

    def test_the_usage_says_how_a_run_is_bounded(self):
        proc = self.started(["nothing"])
        out = proc.communicate(timeout=60)[0].decode("utf-8", "replace")
        self.assertEqual(proc.returncode, 2)
        self.assertIn("timeout -k 5 N tools/test.sh", out)
        self.assertIn("tools/test.sh node [files", out)

    @unittest.skipUnless(shutil.which("node"), "no node here")
    def test_node(self):
        self.a_file("sleeps.test.mjs", NODE_SLEEPS)
        self.ended_by_term(["node"])

    @unittest.skipUnless(shutil.which("node"), "no node here")
    def test_all_three_end_at_the_first(self):
        self.a_file("sleeps.test.mjs", NODE_SLEEPS)
        self.a_file("test_sleeps.py", PY_SLEEPS)
        self.ended_by_term([])
        # (The python tests never began: the node test's number was the one written.)
        self.assertFalse(os.path.exists(self.env["D25_TOLD"]))

    @unittest.skipUnless(shutil.which("node") and shutil.which("timeout"), "no node or no timeout here")
    def test_under_timeout_the_bound_holds(self):
        # The finding itself: `timeout N tools/test.sh node` with a test longer than N.
        self.a_file("sleeps.test.mjs", NODE_SLEEPS)
        since = time.time()
        proc = self.started(["node"], before=["timeout", "8"])
        pid, run, _sigint = self.sleeping(proc)
        took = self.back(proc, 124, since)
        self.assertLess(took, 8 + BACK_S)
        self.over(pid, run)

    def test_only_what_it_runs_is_ended_not_its_own_group(self):
        # A process of the caller's in the script's own group lives on: the signal goes
        # to the group of what the script runs, never to the script's.
        self.a_file("test_sleeps.py", PY_SLEEPS)
        proc = subprocess.Popen(["sh", "-c", BESIDE, "sh", "sh", os.path.join(self.root, "tools", "test.sh"), "py"], env=self.env,
                                stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
        self.addCleanup(self.put_away, proc)
        pid, run, _sigint = self.sleeping(proc)
        with open(self.env["D25_BY"]) as f:
            beside = int(f.read())
        self.mine.append(beside)
        self.assertEqual(os.getpgid(beside), proc.pid)
        self.assertNotEqual(os.getpgid(pid), proc.pid)
        os.kill(proc.pid, signal.SIGTERM)
        self.back(proc, 143, time.time())
        self.over(pid, run)
        self.assertTrue(alive(beside), "the script ended a process of its own group")

    def test_a_hang_up_and_an_interrupt_end_it_the_same_way(self):
        for sig, code in ((signal.SIGHUP, 129), (signal.SIGINT, 130)):
            self.a_file("test_sleeps.py", PY_SLEEPS)
            self.anew()
            proc = self.started(["py"])
            pid, run, _sigint = self.sleeping(proc)
            os.kill(proc.pid, sig)
            self.back(proc, code, time.time())
            self.over(pid, run)

    def test_a_run_that_ends_by_itself_says_how(self):
        # (The twins: what a run says when nobody ends it is the script's word, as it was.)
        self.a_file("test_ends.py", PY_ENDS)
        for what, env, lint, code in ((["py"], {}, "exit 0", 0), (["py"], {"D25_FAILS": "1"}, "exit 0", 1), (["lint"], {}, "exit 0", 0),
                                      (["lint"], {}, "exit 3", 3), (["nothing"], {}, "exit 0", 2)):
            self.lint(lint)
            proc = self.started(what, **env)
            out = proc.communicate(timeout=120)[0].decode("utf-8", "replace")
            self.assertEqual(proc.returncode, code, (what, env, lint, out[-400:]))
        # …and its run's folder goes with it.
        self.assertEqual([name for name in os.listdir(self.root) if name.startswith("mc-t-")], [])

    @unittest.skipUnless(shutil.which("node"), "no node here")
    def test_all_three_say_their_counts(self):
        self.a_file("test_ends.py", PY_ENDS)
        self.a_file("ends.test.mjs", "import test from 'node:test';\ntest('ends', () => {});\n")
        proc = self.started([])
        out = proc.communicate(timeout=120)[0].decode("utf-8", "replace")
        self.assertEqual(proc.returncode, 0, out[-600:])
        self.assertIn("ℹ tests 1", out)
        self.assertIn("ℹ pass 1", out)
        self.assertIn("OK", out)
        # A lint that says no ends it there, with the lint's code.
        self.lint("echo no; exit 4")
        proc = self.started([])
        out = proc.communicate(timeout=120)[0].decode("utf-8", "replace")
        self.assertEqual((proc.returncode, "ℹ tests" in out), (4, False), out[-600:])


if __name__ == "__main__":
    unittest.main()
