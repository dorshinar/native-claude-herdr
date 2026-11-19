"""The last small things the fifth pass left in the daemon: what herdr-core is told when
Claude Code says how it stands (5D9).
Run: python3 -B -m unittest test.test_small9   (or: discover -s test -p 'test_small9.py')
"""
import re
import types
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon4 as t4

bridge = tb.bridge


def told_to_herdr(d):
    """Makes a test's daemon tell herdr-core how it stands, as a real one does (test_daemon5
    has the same with the state alone); answers the list of what it was told, each as
    (the state, what it waits for or "")."""
    told = []
    out = types.SimpleNamespace(write=lambda text: told.extend(re.findall(r"state=(\w+):app=claude-code(?::kind=(\w+))?", text)),
                                flush=lambda: None)

    def report(state, kind=None):
        with mock.patch.object(bridge.sys, "stdout", out):
            bridge.Daemon.report(d, state, kind)

    d.report = report
    return told


def says_state(talk, *state):
    """Claude Code's word on its state: `session_state_changed`, with that state or none."""
    talk.says(dict({"type": "system", "subtype": "session_state_changed"}, **({"state": state[0]} if state else {})))


def asks(talk, rid, tool="Bash"):
    talk.says({"type": "control_request", "request_id": rid, "request": {"subtype": "can_use_tool", "tool_name": tool, "input": {"command": "ls"}}})


class WhatHerdrCoreIsToldWhenClaudeCodeSaysHowItStands(unittest.TestCase):
    """Claude Code says `idle`, `running` or `requires_action` (`session_state_changed`: by
    its schema of 2.1.328 the state is one of those three and is never left out), and the
    daemon tells herdr-core "idle", "working" or "blocked" for it: what `hc ls` shows and
    `hc wait` waits on. Anything else was told as "blocked": a word with no state in it,
    and so would a state of a later Claude Code that the daemon has no word for. And
    `running` or `idle` said while a question still waited for the person (the second of
    two, an agent's) was told as "working" or "idle", with the card still up in the pane,
    which goes by the question first (agentabsent.js `daemonSays`). Not seen from a real
    Claude Code, either of them (5D9)."""

    def at_work(self, slot):
        talk = t4.Talk(slot)
        told = told_to_herdr(talk.d)
        talk.begins()
        self.assertEqual(told, [("working", "")])
        return talk, told

    def test_a_word_that_names_no_state_changes_nothing(self):
        talk, told = self.at_work("s9d9a")
        d = talk.d
        for word in ((), (None,), ("",)):
            says_state(talk, *word)
            self.assertEqual((d.state, d.turn, told), ("running", True, [("working", "")]), word)
        # At rest the same: it stays at rest for whoever asks.
        talk.answers()
        talk.ends()
        self.assertEqual((d.state, told), ("idle", [("working", ""), ("idle", "")]))
        says_state(talk)
        self.assertEqual((d.state, d.at_rest, told), ("idle", True, [("working", ""), ("idle", "")]))
        # And with a question waiting: blocked as it was, by the question's own word.
        talk.begins()
        asks(talk, "q1", "AskUserQuestion")
        says_state(talk)
        self.assertEqual((d.state, told[2:]), ("requires_action", [("working", ""), ("blocked", "question")]))

    def test_a_state_the_daemon_has_no_word_for_is_not_told_as_blocked(self):
        talk, told = self.at_work("s9d9b")
        says_state(talk, "compacting")
        self.assertEqual(told, [("working", "")])
        # Nor as anything else: the next word it knows is told as ever.
        says_state(talk, "idle")
        self.assertEqual(told, [("working", ""), ("idle", "")])
        says_state(talk, "paused")
        self.assertEqual(told, [("working", ""), ("idle", "")])
        says_state(talk, "requires_action")
        self.assertEqual(told, [("working", ""), ("idle", ""), ("blocked", "permission")])

    def test_while_a_question_waits_the_conversation_is_blocked_whatever_claude_code_says_beside_it(self):
        talk, told = self.at_work("s9d9c")
        d = talk.d
        asks(talk, "q1")
        asks(talk, "q2")
        says_state(talk, "requires_action")
        self.assertEqual(told, [("working", ""), ("blocked", "permission")])
        # One is answered and Claude Code says that it runs again: the other still waits.
        self.assertEqual(d.handle({"op": "respond", "request_id": "q1", "response": {"behavior": "allow"}}), {"ok": True})
        says_state(talk, "running")
        self.assertEqual((list(d.pending), told), (["q2"], [("working", ""), ("blocked", "permission")]))
        # So with `idle`, should it ever be said over a question (one an MCP server asks, say).
        says_state(talk, "idle")
        self.assertEqual((list(d.pending), told), (["q2"], [("working", ""), ("blocked", "permission")]))
        # The last one answered: what holds then is told, by the answer itself.
        self.assertEqual(d.handle({"op": "respond", "request_id": "q2", "response": {"behavior": "allow"}}), {"ok": True})
        self.assertEqual(told[2:], [("idle", "")])

    def test_a_question_taken_back_lets_the_next_word_through(self):
        talk, told = self.at_work("s9d9d")
        asks(talk, "q1")
        says_state(talk, "requires_action")
        talk.says({"type": "control_cancel_request", "request_id": "q1"})
        says_state(talk, "running")
        self.assertEqual(told, [("working", ""), ("blocked", "permission"), ("working", "")])

    def test_its_three_words_are_told_as_they_were(self):
        talk, told = self.at_work("s9d9e")
        d = talk.d
        # It waits for the person, said before any question came: for a permission, as far as anyone knows.
        says_state(talk, "requires_action")
        self.assertEqual((d.state, told[-1]), ("requires_action", ("blocked", "permission")))
        says_state(talk, "running")
        self.assertEqual(told[-1], ("working", ""))
        talk.answers()
        talk.ends(rests=False)
        says_state(talk, "idle")
        self.assertEqual((d.state, told[-1]), ("idle", ("idle", "")))
        # `running` with no turn under way is an agent in the background: at rest for
        # whoever asks. (Here the daemon rested, so its word begins a turn: test_daemon6.)
        says_state(talk, "running")
        self.assertEqual((d.turn, told[-1]), (True, ("working", "")))
        talk.says({"type": "result", "subtype": "success", "num_turns": 1})
        self.assertEqual((d.state, d.turn, told[-1]), ("running", False, ("idle", "")))
        says_state(talk, "requires_action")
        says_state(talk, "running")
        self.assertEqual((d.turn, told[-2:]), (False, [("blocked", "permission"), ("idle", "")]))


if __name__ == "__main__":
    unittest.main()
