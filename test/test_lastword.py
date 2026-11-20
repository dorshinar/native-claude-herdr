"""The daemon's last line is "bridge_exit": what a late thread would still note is not written."""
import unittest

import test_bridge as tb


class TheLastWord(unittest.TestCase):
    def test_nothing_is_noted_after_the_daemon_said_it_is_gone(self):
        with tb.Served("lw1") as d:
            del d.note_branch  # (the real look: see test_bridge's a_daemon)
            d.note_branch()
        self.assertEqual(tb.kinds(d)[-1], "bridge_exit")
        # A thread that asked git for the branch before the stop and got its answer after.
        d.branch = None
        d.note("branch", name="late")
        d.note("status_line", text="late")
        self.assertEqual(tb.kinds(d)[-1], "bridge_exit")
        self.assertEqual(tb.kinds(d).count("bridge_exit"), 1)


if __name__ == "__main__":
    unittest.main()
