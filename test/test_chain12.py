"""Pass 7, the protocol lens and what the fixers before left: the daemon reads a session's
file as Claude Code's own loader does (7Q1-7Q4), the options of a start (7Q5, 7Q6), a
start asked of a slot whose daemon is ending or gone (7R4, 7C4b, 7D8), a replaced
process's stderr (7D10), the lists the pane needs whole (6P10), what a one-shot call
imports (7P4).

What Claude Code 2.1.328 does with each file here was asked of the program itself: started
as the daemon starts it, with `--resume-session-at <uuid>` and no message, it leaves with
"No message found with message.uuid of: …" exactly when its loader does not have the row
(the cases are named beside each test: A1 … R5).
Run: python3 -m unittest discover -s test -p 'test_chain12.py'
"""
import unittest

import test_bridge as tb

bridge = tb.bridge


class TheModeAStartIsGiven(unittest.TestCase):
    """7Q5: "Bypass permissions" chosen in a pane is not kept for the next daemon. The
    pane's own mode went with it: a pane opened with plan started in Claude Code's
    default mode once bypass had been chosen in it."""

    def test_a_kept_bypass_gives_way_to_the_mode_the_pane_was_opened_with(self):
        kept = {"session_id": "S", "opts": {"mode": "bypassPermissions", "model": "a"}}
        self.assertEqual(bridge.start_opts(kept, {"mode": "plan"}), {"mode": "plan", "model": "a"})
        self.assertEqual(bridge.start_opts(kept, {"mode": "acceptEdits"})["mode"], "acceptEdits")
        # (A slot with no conversation yet: the same.)
        self.assertEqual(bridge.start_opts({"opts": {"mode": "bypassPermissions"}}, {"mode": "plan"}), {"mode": "plan"})

    def test_with_no_mode_named_by_the_pane_there_is_none(self):
        kept = {"session_id": "S", "opts": {"mode": "bypassPermissions", "model": "a"}}
        self.assertEqual(bridge.start_opts(kept, {}), {"model": "a"})
        self.assertEqual(bridge.start_opts(kept, {"mode": ""}), {"model": "a"})

    def test_a_pane_that_asks_for_bypass_gets_it_and_any_other_kept_mode_stays(self):
        kept = {"session_id": "S", "opts": {"mode": "bypassPermissions"}}
        self.assertEqual(bridge.start_opts(kept, {"mode": "bypassPermissions"}), {"mode": "bypassPermissions"})
        self.assertEqual(bridge.start_opts({"session_id": "S", "opts": {"mode": "acceptEdits"}}, {"mode": "plan"}), {"mode": "acceptEdits"})


if __name__ == "__main__":
    unittest.main()
