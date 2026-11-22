"""Pass 14, the daemon's lens (14D): a folder added to a Claude Code that ends under the
question, a second name of a file of the person's under a name in a slot, and a message
stored anew as Claude Code's own loader gives it back."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_bridge as tb  # noqa: E402
import test_daemon24 as t24  # noqa: E402
import test_main10 as m10  # noqa: E402

bridge = tb.bridge  # (the tests' own: its state folder is the run's, never the person's)


class AFolderAddedToAClaudeCodeThatEndsUnderTheQuestion(unittest.TestCase):
    """14D3: a Claude Code that ended while it was asked, with none started after it,
    was "no answer" from the one that runs: the pane was told "Claude Code did not take
    the folder" (or "…is not running") and the folder was not kept, where the same
    /add-dir a moment later is kept for the next start."""

    def asked(self, slot):
        d = tb.a_daemon(slot)
        d.spawn(None)
        claude = d.started[-1]
        extra = t24.a_folder()
        adding, added = t24.asks(d, {"op": "adddir", "path": extra})
        self.assertTrue(tb.until(lambda: claude.asked("apply_flag_settings")))
        return d, claude, extra, adding, added

    def test_one_that_leaves_by_itself_under_the_question(self):
        d, claude, extra, adding, added = self.asked("d25a")
        claude.end(1)
        adding.join(5)
        self.assertEqual(added, [{"ok": True, "dirs": [extra], "path": extra}])
        self.assertEqual((d.opts.get("add_dirs"), len(d.started)), ([extra], 1))
        # (As one added while none runs: the next start has it among its arguments.)
        self.assertTrue(tb.until(lambda: not d.running()))
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        self.assertEqual(tb.flag(d.started[-1].argv, "--add-dir"), extra)

    def test_one_that_is_gone_before_it_is_written_to(self):
        d = tb.a_daemon("d25b")
        d.spawn(None)
        claude = d.started[-1]
        extra = t24.a_folder()
        ask = d.ask

        def gone_first(*a, **k):
            claude.end(1)  # (it ran at the look under the lock, and is gone at the write)
            return ask(*a, **k)
        d.ask = gone_first
        self.assertEqual(d.handle({"op": "adddir", "path": extra}), {"ok": True, "dirs": [extra], "path": extra})
        self.assertEqual((d.opts.get("add_dirs"), claude.asked("apply_flag_settings")), ([extra], []))

    def test_its_own_no_stands_though_it_left_right_after(self):
        """(Asked only whether it still runs, a folder Claude Code refused was kept for
        the next start.)"""
        d = tb.a_daemon("d25c")
        d.spawn(None)
        claude = d.started[-1]
        ask = d.ask

        def then_gone(*a, **k):
            out = ask(*a, **k)
            claude.end(1)
            return out
        d.ask = then_gone
        m10.answers(claude, "apply_flag_settings", response={"subtype": "error", "error": "not that folder"})
        self.assertEqual(d.handle({"op": "adddir", "path": t24.a_folder()}), {"ok": False, "error": "not that folder"})
        self.assertIsNone(d.opts.get("add_dirs"))

    def test_one_that_runs_and_gives_no_answer_is_a_no_as_ever(self):
        d, claude, extra, adding, added = self.asked("d25d")
        for sent in list(d.sent.values()):
            sent.answered.set()  # (the fifteen seconds are over)
        adding.join(5)
        self.assertEqual(added, [{"ok": False, "error": "Claude Code did not take the folder"}])
        self.assertEqual((d.opts.get("add_dirs"), d.running()), (None, True))

    def test_one_started_under_the_question_is_asked_as_ever(self):
        d, claude, extra, adding, added = self.asked("d25e")
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        new = d.started[-1]
        m10.answers(new, "apply_flag_settings")
        adding.join(5)
        self.assertEqual(added, [{"ok": True, "dirs": [extra], "path": extra}])
        self.assertEqual((t24.layers(new), d.opts["add_dirs"]), ([[extra]], [extra]))


if __name__ == "__main__":
    unittest.main()
