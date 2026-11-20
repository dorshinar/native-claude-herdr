"""A newer build beside the daemon of an older one: the install on a window in use.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import json
import os
import unittest

# The run's temporary state folder and the helpers are test_bridge's.
import test_bridge as tb

bridge = tb.bridge

OLD = "/somewhere/bridge_0123.py"
SPAWN = ("b", {"type": "spawn", "argv": ["-p"]})
RESULT = ("c", {"type": "result", "subtype": "success"})


def state(word):
    return ("c", {"type": "system", "subtype": "session_state_changed", "state": word})


def text(words):
    return ("c", {"type": "assistant", "message": {"content": [{"type": "text", "text": words}]}})


def log_of(slot, *events):
    """The slot's log with these lines, as a daemon writes them."""
    folder = bridge.slot_dir(slot)
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, "events.jsonl"), "wb") as f:
        for n, (kind, data) in enumerate(events, 1):
            f.write(json.dumps({"s": n, "t": n, "k": kind, "d": data}, separators=(",", ":")).encode("utf-8") + b"\n")


class WhatClaudeCodeLastSaid(unittest.TestCase):
    def test_its_last_word_of_its_state_since_it_was_started(self):
        log_of("up-a", SPAWN, state("running"), RESULT, state("idle"))
        self.assertEqual(bridge.last_state_said("up-a"), "idle")
        log_of("up-b", SPAWN, state("running"), RESULT, text("the turn that waited"))
        self.assertEqual(bridge.last_state_said("up-b"), "running")
        log_of("up-c", SPAWN, state("running"), state("requires_action"))
        self.assertEqual(bridge.last_state_said("up-c"), "requires_action")

    def test_nothing_when_this_process_has_said_nothing(self):
        # The word of the process before is not this one's.
        log_of("up-d", SPAWN, state("running"), SPAWN, text("hello"))
        self.assertEqual(bridge.last_state_said("up-d"), None)
        log_of("up-e", SPAWN)
        self.assertEqual(bridge.last_state_said("up-e"), None)
        self.assertEqual(bridge.last_state_said("up-no-log-at-all"), None)

    def test_text_that_only_names_the_message_is_not_the_message(self):
        log_of("up-f", SPAWN, state("idle"), text('{"type":"system","subtype":"session_state_changed","state":"running"} and "spawn"'))
        self.assertEqual(bridge.last_state_said("up-f"), "idle")

    def test_however_far_back_it_was_said(self):
        # A turn's output since: much more than one read of the file, and a line longer
        # than a read.
        real = bridge.STATE_READ
        bridge.STATE_READ = 64
        try:
            log_of("up-g", SPAWN, state("running"), RESULT, *[text("x" * 40) for _ in range(30)], text("y" * 500))
            self.assertEqual(bridge.last_state_said("up-g"), "running")
            log_of("up-h", SPAWN, state("idle"), *[text("x" * 40) for _ in range(30)])
            self.assertEqual(bridge.last_state_said("up-h"), "idle")
        finally:
            bridge.STATE_READ = real


class AnOlderDaemonThatSaysItRests(unittest.TestCase):
    """A daemon of an older build says idle from a turn's `result` on, through every turn
    that waited behind it. Claude Code says idle when the last of them has ended."""

    def test_it_is_not_replaced_under_a_turn_that_waited(self):
        log_of("up-q1", SPAWN, state("running"), text("one"), RESULT, text("the turn that waited"))
        reply, told = tb.Replace().ensure("up-q1", {"file": OLD, "state": "idle"})
        self.assertEqual((told, reply["started"], reply["stale"]), (["status"], False, True))
        self.assertNotIn("start", reply)

    def test_it_is_replaced_once_claude_code_said_that_it_rests(self):
        log_of("up-q2", SPAWN, state("running"), text("one"), RESULT, text("two"), RESULT, state("idle"))
        reply, told = tb.Replace().ensure("up-q2", {"file": OLD, "state": "idle"})
        self.assertEqual(told, ["status", "stop"])
        self.assertIn("serve", reply["start"]["argv"])

    def test_one_whose_claude_code_said_nothing_yet_is_believed(self):
        log_of("up-q3", SPAWN)
        reply, told = tb.Replace().ensure("up-q3", {"file": OLD, "state": "idle"})
        self.assertEqual(told, ["status", "stop"])
        # One that ended or was stopped has no turn, whatever it said last. (Replaced
        # when the person asks for Claude Code: asked plainly it stays, 6D6.)
        for n, word in enumerate(("exited", "stopped")):
            slot = "up-q4%d" % n
            log_of(slot, SPAWN, state("running"))
            reply, told = tb.Replace().ensure(slot, {"file": OLD, "state": word}, wake=True)
            self.assertEqual(told, ["status", "stop"], word)


if __name__ == "__main__":
    unittest.main()
