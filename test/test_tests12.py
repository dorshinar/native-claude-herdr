"""Pass 7, the tests' own weaknesses (pass 6's tests lens, 6T7-6T12): what a test leaves
running, what a run leaves behind, and the daemon's lines no test held
(tools/reviews/mutations-pass7.tsv).
Run: python3 -m unittest discover -s test -p 'test_tests12.py'
"""
import glob
import os
import re
import subprocess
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


if __name__ == "__main__":
    unittest.main()
