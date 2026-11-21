"""Pass 11, the daemon: a message that waited on one Claude Code never goes to the
next; the layer's red line can be said again once the rule was taken; what is no
slot's name under `slots/` is nobody's; a Claude Code that ended before it was asked.

python3 -B -m unittest discover -s test -p 'test_main11.py'
"""
import json
import os
import sys
import threading
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_bridge as tb  # noqa: E402
import test_main10 as m10  # noqa: E402

bridge = tb.bridge  # (the tests' own: its state folder is the run's, never the person's)


class AMessageIsForOneClaudeCode(unittest.TestCase):
    def test_a_message_that_waited_on_the_layer_does_not_go_to_the_next_claude_code(self):
        """11D1: the wait ended silently when Claude Code was replaced, and the write
        waited for the new start: the message was the new one's first input, ahead of
        `initialize` and of the rule, and after a /clear in another conversation."""
        d = tb.a_daemon("m11a", args=["--settings", json.dumps(m10.OWN)])
        d.spawn(None)
        first = d.started[-1]
        answer = []

        def sends():
            # (As the daemon's socket answers what `handle` raises.)
            try:
                answer.append(d.handle({"op": "user", "text": "for the first", "uuid": "m1"}))
            except bridge.Shut as e:
                answer.append({"ok": False, "error": str(e)})
        sending = threading.Thread(target=sends, daemon=True)
        sending.start()
        time.sleep(0.2)
        self.assertEqual(answer, [], "it waits for the first's answer to the layer")
        d.spawn(None)
        second = d.started[-1]
        self.assertIsNot(first, second)
        sending.join(5)
        self.assertEqual(len(answer), 1)
        self.assertFalse(answer[0].get("ok"), answer[0])
        self.assertIn(bridge.STARTED_AGAIN, answer[0].get("error") or "")
        time.sleep(0.2)
        self.assertEqual(m10.users(first), [])
        self.assertEqual(m10.users(second), [])
        self.assertNotIn("m1", d.written, "it can be sent again under its name")
        self.assertEqual([e for e in tb.log_of(d) if e["k"] == "u" and e["d"].get("type") == "user"], [], "no row of it")
        # The next message waits on the second's own answer, and goes to it.
        m10.answers(second, "apply_flag_settings")
        self.assertTrue(d.handle({"op": "user", "text": "for the second", "uuid": "m2"})["ok"])
        self.assertEqual(len(m10.users(second)), 1)

    def test_a_write_for_one_claude_code_goes_to_no_other(self):
        """…and where the layer was answered, in the moment between the wait and the write."""
        d = tb.a_daemon("m11b")
        d.spawn(None)
        first = d.proc
        self.assertIs(d.kept_out(), first)
        d.spawn(None)
        self.assertIsNot(d.proc, first)
        with self.assertRaises(bridge.Shut) as raised:
            d.write({"type": "user"}, to=first)
        self.assertEqual(str(raised.exception), bridge.STARTED_AGAIN)
        self.assertEqual(m10.users(d.started[-1]), [])
        d.write({"type": "user"}, to=d.proc)
        self.assertTrue(tb.until(lambda: len(m10.users(d.started[-1])) == 1))


class TheLineIsTrueAgain(unittest.TestCase):
    def test_after_the_rule_was_taken_a_later_claude_code_that_does_not_answer_is_said_again(self):
        """11D2: "…took the rule after all" stood as the last line over a later Claude
        Code that had not; its message went without the rule and nothing was said."""
        with mock.patch.object(bridge, "GUARD_S", 0.2):
            d = tb.a_daemon("m11c", args=["--settings", json.dumps(m10.OWN)])
            d.spawn(None)
            first = d.started[-1]
            d.handle({"op": "user", "text": "one", "uuid": "m1"})
            self.assertEqual(len(tb.notes(d, "error")), 1)
            m10.answers(first, "apply_flag_settings")
            self.assertTrue(tb.until(lambda: tb.notes(d, "said")))
            d.spawn(None)
            d.handle({"op": "user", "text": "two", "uuid": "m2"})
            self.assertEqual([note["text"] for note in tb.notes(d, "error")], [bridge.NOT_YET_KEPT_OUT % (bridge.STATE, 0.2)] * 2)
            self.assertEqual(len(tb.notes(d, "said")), 1)

    def test_a_refusal_after_a_plain_yes_is_said(self):
        refusal = {"subtype": "error", "error": "no"}
        d = tb.a_daemon("m11d", args=["--settings", json.dumps(m10.OWN)])
        d.spawn(None)
        m10.answers(d.started[-1], "apply_flag_settings", response=refusal)
        self.assertTrue(tb.until(lambda: len(tb.notes(d, "error")) == 1))
        d.spawn(None)
        m10.answers(d.started[-1], "apply_flag_settings")
        self.assertTrue(tb.until(d.guard.answered.is_set))
        d.spawn(None)
        m10.answers(d.started[-1], "apply_flag_settings", response=refusal)
        self.assertTrue(tb.until(lambda: len(tb.notes(d, "error")) == 2), "said again: it was in force in between")


class NoSlotsName(unittest.TestCase):
    def test_a_file_that_is_no_slot_does_not_end_the_tidying(self):
        """11D3: `.DS_Store` under `slots/` (Finder opened the folder) was asked after
        as a slot: SystemExit, which ended the tidy thread at every daemon's start."""
        root = os.path.join(bridge.STATE, "slots")
        os.makedirs(root, exist_ok=True)
        strays = [os.path.join(root, name) for name in (".DS_Store", "A Folder")]
        open(strays[0], "w").close()
        os.makedirs(strays[1], exist_ok=True)
        old = os.path.join(root, "zz-m11-old")
        os.makedirs(old, exist_ok=True)
        for name in ("meta.json", "log.jsonl"):
            with open(os.path.join(old, name), "w") as f:
                f.write("{}")
            long_ago = time.time() - bridge.OLD_SLOT_S - 60
            os.utime(os.path.join(old, name), (long_ago, long_ago))
        try:
            bridge.tidy_state("m11-keep")
            self.assertEqual(sorted(set(os.listdir(old)) - {"lock"}), ["meta.json"], "the old slot behind the strays is tidied")
            self.assertTrue(all(os.path.exists(stray) for stray in strays), "what is no slot is left alone")
        finally:
            os.unlink(strays[0])
            os.rmdir(strays[1])


class EndedBeforeItWasAsked(unittest.TestCase):
    def test_a_claude_code_that_ended_before_initialize_does_not_raise_out_of_the_start(self):
        """11D4: from the daemon's own thread that was a traceback, no word in the log,
        its pid and socket left."""
        d = tb.a_daemon("m11e", args=["--settings", json.dumps(m10.OWN)])
        launch = d.launch

        def ends_at_once(argv, env):
            claude = launch(argv, env)
            claude.end(1)
            deadline = time.time() + 5
            while claude.poll() is None and time.time() < deadline:
                time.sleep(0.01)
            return claude
        d.launch = ends_at_once
        self.assertTrue(d.spawn(None))
        self.assertTrue(tb.until(lambda: tb.notes(d, "exit")))


if __name__ == "__main__":
    unittest.main()
