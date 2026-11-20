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
import json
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


class ListsThePaneNeedsWhole(unittest.TestCase):
    """6P10: a line of the log over a megabyte has its long lists cut to their ends. So had
    Claude Code's answer to `initialize`: of 3,000 commands the "/" list got the first
    and the last 200, and a string between them where it reads a command."""

    def commands(self, count):
        return [{"name": "skill-%04d" % n, "description": "what the skill does, " + "in some words " * 25, "argumentHint": ""} for n in range(count)]

    def test_the_commands_claude_code_answers_initialize_with_are_all_there(self):
        d, _claude = tb.running("c12p10a")
        answer = {"type": "control_response", "response": {"subtype": "success", "request_id": "r1", "response": {
            "commands": self.commands(3000), "models": [{"value": "default"}], "agents": [{"name": "a%d" % n} for n in range(900)]}}}
        line = d.log.line("c", answer)
        self.assertGreater(len(line), bridge.LINE_MOST)
        said = json.loads(line)["d"]["response"]["response"]
        self.assertEqual(([c["name"] for c in said["commands"]], len(said["agents"])), (["skill-%04d" % n for n in range(3000)], 900))

    def test_so_are_the_lists_a_claude_code_says_of_itself_as_it_starts_and_when_its_commands_change(self):
        d, _claude = tb.running("c12p10b")
        names = ["a-command-with-a-long-name-%05d-%s" % (n, "x" * 40) for n in range(20000)]
        for said in ({"type": "system", "subtype": "init", "slash_commands": names, "tools": names[:500], "skills": names[:900]},
                     {"type": "system", "subtype": "commands_changed", "commands": self.commands(3000)}):
            line = d.log.line("c", said)
            self.assertGreater(len(line), bridge.LINE_MOST)
            self.assertEqual(json.loads(line)["d"], said)

    def test_any_other_line_is_cut_as_it_was(self):
        d, _claude = tb.running("c12p10c")
        # A tool's answer with a list of the same name, and an answer of Claude Code's that has no commands.
        for said in ({"type": "user", "tool_use_result": {"commands": self.commands(3000)}},
                     {"type": "control_response", "response": {"subtype": "success", "request_id": "r2", "response": {"files": self.commands(3000)}}}):
            line = d.log.line("c", said)
            self.assertLess(len(line), bridge.LINE_MOST)
            self.assertIn("items cut", line.decode())


if __name__ == "__main__":
    unittest.main()
