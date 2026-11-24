"""Pass 21, the tests lens' daemon half: what its mutants lived through (21T8, 21T9, 21T11)."""
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb
import test_d21 as d21

bridge = tb.bridge


class TheWordBehindTheJobsEnd(d21.Jobs):
    """21T8: `shells_ended` is the daemon's word only behind `end_shells` (test_d21 looks
    at the file where the jobs' end begins: the file is not written between the two, so
    a word set before the jobs' end passes there)."""

    def test_the_daemon_says_ended_of_itself_only_behind_the_jobs_end(self):
        d = tb.a_daemon("t21t8")
        d.env["SHELL"] = "/bin/sh"
        thread = threading.Thread(target=d.run, daemon=True)
        thread.start()
        self.addCleanup(thread.join, 20)
        self.addCleanup(d.ending.set)
        self.addCleanup(setattr, d, "stopping", True)
        self.assertTrue(tb.until(lambda: d.started and d.started[-1].asked("initialize"), 5))
        tb.answer_to(d, d.started[-1], "initialize", {})
        d.state, d.at_rest = "idle", True
        self.leaves(d)
        seen = []
        real = d.end_shells

        def end_shells():
            seen.append(d.meta()["shells_ended"])  # (what a save inside the jobs' end would write)
            real()

        d.end_shells = end_shells
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        thread.join(20)
        self.assertFalse(thread.is_alive())
        self.assertEqual(seen, [False])
        self.assertIs(d.meta()["shells_ended"], True)


class FiveLinesAtMost(unittest.TestCase):
    """The sixth line is the first that is counted, not named."""

    def test_the_sixth(self):
        six = ["a%d &" % n for n in range(6)]
        five = "What `!a0 &`, `!a1 &`, `!a2 &`, `!a3 &`, `!a4 &`"
        self.assertEqual(bridge.left_ended(six[:5]), five + " left running ended with Claude Code.")
        self.assertEqual(bridge.left_ended(six), five + " and 1 more left running ended with Claude Code.")


class NotWaitedForByAHeldMoment(d21.Jobs):
    """21T11: "not waited for" with the moment made long, so that a loaded machine's
    half second is no failure (test_d21 asks for under 0.5 s of a real clock)."""

    def test_a_job_of_another_user_is_not_waited_for(self):
        d = self.resting("t21t11")
        _line, _job, group = self.leaves(d)
        real = bridge.os.killpg

        def killpg(to, sig):
            if to == group:
                raise PermissionError(1, "Operation not permitted")
            return real(to, sig)

        began = time.time()
        with mock.patch.object(bridge, "SHELL_ENDS_S", 30.0), mock.patch.object(bridge.os, "killpg", killpg):
            d.end_shells()
        self.assertLess(time.time() - began, 10.0, "waited for a job it may not end")


class TheSecondRowThatNamesALine(unittest.TestCase):
    """21T9: "... ran, but Claude was not told: ..." names the line as `fenced` writes
    it (test_d21 holds the "was not run" row alone)."""

    def test_a_line_that_ran_and_was_not_told_is_named_the_same_way(self):
        d, _claude = tb.running("t21t9")
        d.env["SHELL"] = "/bin/sh"

        def refuses(msg, to=None):
            raise bridge.Shut("gone")

        d.write = refuses
        d.shell({"timeout": 10}, "echo `echo a` #\n# b", "s1", "s1-out")
        self.assertEqual([note["text"] for note in tb.notes(d, "error")][-1:], ["``!echo `echo a` #⏎# b`` ran, but Claude was not told: gone"])


if __name__ == "__main__":
    unittest.main()
