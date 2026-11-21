"""Pass 7, the tests' own weaknesses (pass 6's tests lens, 6T7-6T12): what a test leaves
running, what a run leaves behind, and the daemon's lines no test held
(tools/reviews/mutations-pass7.tsv).
Run: python3 -m unittest discover -s test -p 'test_tests12.py'
"""
import glob
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon11 as t11

bridge = tb.bridge


class AShellATestLeftWaiting(unittest.TestCase):
    """6T9: test_daemon11's "!" line that is sent again while it runs waited in a loop of
    its own (`while [ ! -e gate ]`), and only the test's last lines opened the gate. An
    assertion that failed before them left the shell looping: until the daemon's two
    minutes for a command were over, or for good where the run ended first (two such
    shells were found after five hours). It waits by the suite's own line now, which
    the test lets go as it ends, however it ends (test_daemon9a `a_command_that_waits`)."""

    def test_the_line_sent_again_while_it_runs_is_let_go_by_a_test_that_fails_before_its_gate(self):
        made, real, until = [], tb.running, tb.until

        def running(slot, **opts):
            d, claude = real("t12t9a", **opts)
            took = d.handle
            # (Ten seconds for the command, not two minutes: a loop nobody lets go is
            # ended by the daemon then, with another code, and this test still fails.)
            d.handle = lambda cmd: took(dict(cmd, timeout=10) if cmd.get("op") == "bash" else cmd)
            made.append(d)
            return d, claude

        result = unittest.TestResult()
        # It fails where it looks for what the command wrote: before it lets the command go.
        with mock.patch.object(tb, "running", running), mock.patch.object(tb, "until", lambda *a, **k: False):
            t11.AShellLineSentAgain("test_nor_while_it_still_runs").run(result)
        self.assertEqual((len(result.failures), result.errors), (1, []))
        d = made[0]
        self.assertTrue(until(lambda: not d.shells, 30))
        # Let go, not ended by the daemon: the command came to its own end.
        self.assertEqual([note["code"] for note in tb.notes(d, "bash_done")], [0])

    def test_no_other_test_starts_a_loop_of_its_own(self):
        # A shell loop in a test's source: each one here was looked at and has an end of
        # its own. A new one fails this until it has one too (or waits by the suite's
        # line) and is named here.
        ends_by_itself = {
            # Until its gate opens, its run's folder is gone, or its time is over.
            ("test_daemon9a.py", "while [ -d %s ] && [ ! -e %s ] && [ $n -lt %d ]; do"),
            # Over its own arguments, one fewer at each round.
            ("test_daemon9a.py", 'while [ $# -gt 0 ] && [ "$1" != "--" ]; do'),
        }
        loops = set()
        for path in sorted(glob.glob(os.path.join(tb.HERE, "test_*.py"))):
            if os.path.samefile(path, __file__):
                continue
            with open(path, encoding="utf-8") as f:
                loops |= {(os.path.basename(path), loop) for loop in re.findall(r"\b(?:while|until)\b[^\n;]*;\s*do\b", f.read())}
        self.assertEqual(loops, ends_by_itself)


class ADaemonOfTheTestsAsksNoGit(unittest.TestCase):
    """The daemon looks at the folder's branch off to the side, on a thread, when Claude
    Code has said its settings and at every turn's end: a real git, whose line is
    written when it has answered. The tests' daemons did that too, and the line came
    between any two lines of the test: a log that was to start over while it came did
    not (`Log.again` refuses when anything was written since: test_link11's
    `log_over()` was false in most runs), and tests stubbed the look only after the
    start had set it off. `a_daemon` gives every daemon the stand-in from the start."""

    def set_off(self, d, claude):
        """What sets the look off, and every thread that started meanwhile, run to its end."""
        started, ran, real = [], [], threading.Thread.start

        def start(thread):
            started.append(thread)
            return real(thread)

        def run(argv, **how):
            ran.append(list(argv))
            return subprocess.CompletedProcess(argv, 0, b"main\n", b"")

        with mock.patch.object(threading.Thread, "start", start), mock.patch.object(bridge.subprocess, "run", run):
            tb.answer_to(d, claude, "get_settings", {"effective": {}, "applied": {}})
            d.on_message({"type": "result", "subtype": "success", "num_turns": 1})
            d.moved_to(d.cwd, noted=False)
            for thread in started:
                thread.join(10)
        return [argv for argv in ran if "branch" in argv]

    def test_no_branch_is_asked_for_and_none_is_noted(self):
        d, claude = tb.running("t12t10a")
        self.assertEqual((self.set_off(d, claude), tb.notes(d, "branch")), ([], []))

    def test_a_test_of_the_look_itself_gets_the_real_one(self):
        d, claude = tb.running("t12t10b")
        del d.note_branch
        self.assertEqual((len(self.set_off(d, claude)), [note["name"] for note in tb.notes(d, "branch")]), (3, ["main"]))


class ADaemonWhoseProcessIsGone(unittest.TestCase):
    """6T10: a test says that a daemon's process has ended by closing its lock, and makes
    the slot's next daemon, which starts the log over. The first daemon is an object
    that lives on in the test's process: a thread of it that ended late wrote its line
    through its own handle, at its own place in the file, and the line stood behind a
    gap of NUL bytes that `log_of` broke on. An artifact of the tests: a real daemon
    holds its slot until its process ends (a second one leaves: test_bridge's
    `test_a_daemon_starts_although_a_reader_is_asking_that_moment`), and says nothing
    after its last word (test_lastword)."""

    def test_it_writes_nothing_into_the_log_the_next_daemon_started_over(self):
        d, _claude = tb.running("t12t10c")
        d.handle({"op": "stop", "wait": True})
        d.lock.close()
        after = tb.a_daemon("t12t10c")
        # A thread of the first that got its answer only now (a command, a look at git).
        self.assertIsNone(d.note("branch", name="late"))
        after.note("branch", name="the next one's")
        with open(after.log.path, "rb") as f:
            self.assertNotIn(b"\0", f.read())
        self.assertEqual([note["name"] for note in tb.notes(after, "branch")], ["the next one's"])

    def test_one_that_still_holds_its_slot_goes_on_writing(self):
        # (The second leaves before it touches anything, and the first is not silenced for it.)
        d, _claude = tb.running("t12t10d")
        with mock.patch.object(bridge, "LOCK_WAIT_S", 0), self.assertRaises(SystemExit):
            tb.a_daemon("t12t10d")
        self.assertIsNotNone(d.note("branch", name="still here"))
        self.assertEqual([note["name"] for note in tb.notes(d, "branch")], ["still here"])


class ACommandSentTheMomentTheSocketIsThere(unittest.TestCase):
    """test_bridge's StartingOver sends a restart "the moment the socket is there". It
    looked for the socket's file and connected once: the file is there from `bind` on,
    and nobody is let in before `listen`. Where the daemon's thread was slow between
    the two the sender was refused, nothing waited for the start under way, and the
    test failed ten seconds later: three times in whole runs beside other work, never
    alone. It sends as the pane's sender does now, which tries until it is let in."""

    def test_it_holds_for_a_daemon_that_is_slow_between_bind_and_listen(self):
        refused, waited, talk, chmod = threading.Event(), [], bridge.talk, os.chmod

        def talks(slot, cmd, timeout=130):
            try:
                return talk(slot, cmd, timeout=timeout)
            except ConnectionRefusedError:
                refused.set()
                raise

        def slow(path, mode, *more, **how):
            # (Not before the sender came and was refused once: the order that failed.)
            if str(path).endswith("/sock"):
                waited.append(refused.wait(10))
            return chmod(path, mode, *more, **how)

        result = unittest.TestResult()
        with mock.patch.object(bridge, "talk", talks), mock.patch.object(bridge.os, "chmod", slow):
            tb.StartingOver("test_a_daemon_serving_its_socket_starts_one_claude_code_for_a_restart_that_comes_at_once").run(result)
        self.assertEqual((waited, result.failures, result.errors), ([True], [], []))


# A run of the suite, as far as its folder goes: it says where the folder is and which
# process waits beside it, and stays for as long as the test says.
A_RUN = "import test_bridge, time; print(test_bridge._RUN, test_bridge._BESIDE.pid, flush=True); time.sleep(float(%r))"
# In python's place for tools/test.sh: it leaves a folder named for the run, says the
# run's name, and where told to has the script that started it ended.
LEAVES_A_FOLDER = ('#!/bin/sh\nmkdir "/tmp/mc-t-$MC_TEST_RUN-left" && printf %s "$MC_TEST_RUN" > "$MC_TEST_SAID"\n'
                   'if [ -n "${MC_TEST_ENDS:-}" ]; then kill -TERM "$PPID"; fi\n')


class WhatARunLeavesInTmp(unittest.TestCase):
    """6T12: everything a run of the python tests makes is under one folder in /tmp,
    removed as the run ends (`atexit`). A run that was ended by a signal or by its own
    time limit never came to that: 202 such folders, 79 MB, had gathered. A process
    beside the run removes the folder once the run is gone, whatever ended it, and
    tools/test.sh removes what its own run still left, by the run's name."""

    def a_run(self, stays, **env):
        environment = dict({k: v for k, v in os.environ.items() if k != "MC_TEST_RUN"}, **dict({"MC_TEST_LIMIT_S": "30"}, **env))
        run = subprocess.Popen([sys.executable, "-B", "-c", A_RUN % stays], cwd=tb.HERE, env=environment, stdout=subprocess.PIPE,
                               stderr=subprocess.DEVNULL, text=True, start_new_session=True)
        self.addCleanup(run.stdout.close)
        self.addCleanup(run.wait, 10)
        self.addCleanup(run.kill)
        folder, beside = run.stdout.readline().split()
        self.addCleanup(shutil.rmtree, folder, True)
        self.assertTrue(os.path.isdir(folder) and os.path.basename(folder).startswith("mc-t-"), folder)
        return run, folder, int(beside)

    def test_the_folder_goes_when_the_run_is_ended_by_a_signal(self):
        for sig in (signal.SIGTERM, signal.SIGHUP, signal.SIGKILL):
            run, folder, _ = self.a_run(60)
            os.killpg(run.pid, sig)  # (to its whole group, as `timeout` ends a run: the one that waits beside it is not in it)
            self.assertEqual(run.wait(10), -sig)
            self.assertTrue(tb.until(lambda: not os.path.exists(folder), 20), sig)

    def test_and_when_its_time_limit_ends_it(self):
        run, folder, _ = self.a_run(60, MC_TEST_LIMIT_S="1")
        self.assertEqual(run.wait(10), 1)
        self.assertTrue(tb.until(lambda: not os.path.exists(folder), 20))

    def test_a_run_that_ends_by_itself_removes_it_and_leaves_nothing_waiting(self):
        run, folder, beside = self.a_run(0)
        self.assertEqual(run.wait(20), 0)
        self.assertFalse(os.path.exists(folder))
        if os.path.isdir("/proc/self"):
            self.assertFalse(os.path.exists("/proc/%d" % beside))

    def test_a_copy_of_the_run_that_a_test_forked_does_not_take_the_folder_with_it(self):
        # (The copy's last steps are run by hand: it has no thread for the time limit, and
        # python's own end waits for that thread.)
        forks = ("import atexit, os, test_bridge\npid = os.fork()\nif pid == 0:\n    atexit._run_exitfuncs()\n    os._exit(0)\n"
                 "os.waitpid(pid, 0)\nprint(os.path.isdir(test_bridge._RUN))\n")
        done = subprocess.run([sys.executable, "-B", "-c", forks], cwd=tb.HERE, capture_output=True, text=True, timeout=30,
                              env=dict(os.environ, MC_TEST_LIMIT_S="30"))
        self.assertEqual((done.returncode, done.stdout.strip()), (0, "True"), done.stderr[-500:])

    def test_the_folder_is_named_for_the_run_that_the_script_started(self):
        _, folder, _ = self.a_run(0, MC_TEST_RUN="ab12CD34")
        self.assertTrue(os.path.basename(folder).startswith("mc-t-ab12CD34-"), folder)
        # (A name is letters and digits: nothing else of it reaches the path.)
        _, folder, _ = self.a_run(0, MC_TEST_RUN="../so/me*")
        self.assertTrue(os.path.basename(folder).startswith("mc-t-some-"), folder)

    def script(self, **env):
        """tools/test.sh with a stand-in for python: how it ended, and its run's name."""
        if not os.path.isdir("/tmp"):
            self.skipTest("no /tmp here")
        bin = tempfile.mkdtemp(prefix="mc-test-bin-")
        said = os.path.join(bin, "said")
        with open(os.path.join(bin, "python3"), "w") as f:
            f.write(LEAVES_A_FOLDER)
        os.chmod(os.path.join(bin, "python3"), 0o755)
        done = subprocess.run([os.path.join(tb.HERE, "..", "tools", "test.sh"), "py"], capture_output=True, timeout=60,
                              env=dict(os.environ, PATH=bin + os.pathsep + os.environ.get("PATH", ""), MC_TEST_SAID=said, **env))
        with open(said) as f:
            name = f.read()
        for left in glob.glob("/tmp/mc-t-%s*" % name):
            self.addCleanup(shutil.rmtree, left, True)
        return done.returncode, name

    def test_the_script_removes_what_its_own_run_left_and_nothing_of_another(self):
        others = [tempfile.mkdtemp(prefix=prefix, dir="/tmp") for prefix in ("mc-t-", "mc-t-zzzzzzzz-")] if os.path.isdir("/tmp") else []
        for other in others:
            self.addCleanup(shutil.rmtree, other, True)
        code, name = self.script(MC_TEST_RUN="zzzzzzzz")  # (its own name, whatever it is started with)
        self.assertEqual((code, len(name), name.isalnum(), name == "zzzzzzzz"), (0, 8, True, False))
        self.assertEqual(glob.glob("/tmp/mc-t-%s*" % name), [])
        self.assertEqual([os.path.isdir(other) for other in others], [True, True])

    def test_and_when_it_is_told_to_end(self):
        code, name = self.script(MC_TEST_ENDS="1")
        self.assertEqual((code, glob.glob("/tmp/mc-t-%s*" % name)), (143, []))


if __name__ == "__main__":
    unittest.main()
