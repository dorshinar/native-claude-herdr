"""Pass 7, the tests' own weaknesses (pass 6's tests lens, 6T7-6T12): what a test leaves
running, what a run leaves behind, and the daemon's lines no test held
(tools/reviews/mutations-pass7.tsv).
Run: python3 -m unittest discover -s test -p 'test_tests12.py'
"""
import glob
import os
import re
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


if __name__ == "__main__":
    unittest.main()
