"""FB6: the daemon runs no status line. The person's settings may still name a
`statusLine` command (the terminal's own): the daemon never runs it and says nothing of
it to the pane. A pane of the build before still asks for it (`op: "statusline"`, at
every turn's end, for as long as it stays open after an install): it is answered at
once, as any command the daemon does not know, and that pane drops the answer. (The
pane's side: test/sl17-gone.test.mjs.)"""
import os
import tempfile
import unittest

import test_bridge as tb

bridge = tb.bridge

UNKNOWN = {"ok": False, "error": "unknown op 'statusline'"}
# What that pane sent with it: what Claude Code would feed the command.
INPUT = {"model": {"id": "claude-haiku-9", "display_name": "Haiku 9"}, "cwd": "/w", "context_window": {"used_percentage": 12}}


def a_status_line():
    """A `statusLine` setting whose command leaves a file behind when it runs: (the
    setting, that file)."""
    mark = os.path.join(tempfile.mkdtemp(prefix="mc-test-sl17-"), "ran")
    return {"type": "command", "command": "touch '%s'; echo main" % mark}, mark


class TheStatusLineIsGone(unittest.TestCase):
    def with_one_set(self, slot):
        d, claude = tb.running(slot)
        setting, mark = a_status_line()
        tb.answer_to(d, claude, "get_settings", {"effective": {"statusLine": setting, "outputStyle": "plain"}, "applied": {}})
        return d, mark

    def ran(self, d, mark):
        return os.path.exists(mark) or bool(tb.notes(d, "statusline"))

    def test_the_settings_are_told_to_the_pane_without_a_word_of_it(self):
        d, mark = self.with_one_set("sl17a")
        said = tb.notes(d, "settings")[-1]
        self.assertEqual((said["outputStyle"], "statusLine" in said), ("plain", False))
        self.assertFalse(tb.until(lambda: self.ran(d, mark), 0.3))

    def test_an_older_panes_asking_is_a_command_the_daemon_does_not_know(self):
        d, mark = self.with_one_set("sl17b")
        self.assertEqual(d.handle({"op": "statusline", "input": dict(INPUT)}), UNKNOWN)
        # Nothing is run for it, and nothing is written for the pane.
        self.assertFalse(tb.until(lambda: self.ran(d, mark), 0.5))
        # Asked again and again, as that pane does: the same, and the daemon goes on.
        self.assertEqual([d.handle({"op": "statusline", "input": dict(INPUT)}) for _ in range(3)], [UNKNOWN] * 3)
        self.assertEqual((d.handle({"op": "status"})["meta"]["slot"], d.running()), ("sl17b", True))
        self.assertFalse(self.ran(d, mark))

    def test_through_its_socket_the_answer_comes_at_once_and_the_daemon_stays(self):
        with tb.Served("sl17c") as d:
            self.assertEqual(bridge.talk("sl17c", {"op": "statusline", "input": dict(INPUT)}, timeout=10), UNKNOWN)
            self.assertEqual(bridge.talk("sl17c", {"op": "status"}, timeout=10)["meta"]["slot"], "sl17c")
            self.assertEqual(tb.notes(d, "statusline"), [])

    def test_a_log_that_starts_over_would_keep_no_line_of_it(self):
        # (A daemon's log is its own, begun anew at its start: no line of an earlier
        # daemon's is in it. This is how such a line would go, as any line not named.)
        self.assertNotIn("b statusline", bridge.KEPT)
        self.assertEqual(bridge.kept("b", {"type": "statusline", "text": "main | 12%"}), (bridge.OVER, "b statusline"))


if __name__ == "__main__":
    unittest.main()
