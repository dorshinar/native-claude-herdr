"""Single-line breaks of the daemon that no test noticed (pass 4's table), each with the
assertion that now does.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import json
import os
import unittest

# The run's temporary state folder and the helpers are test_bridge's.
import test_bridge as tb

bridge = tb.bridge

SPAWN = ("b", {"type": "spawn", "argv": ["-p"]})


def state(word, kind="c", type_="system"):
    return (kind, {"type": type_, "subtype": "session_state_changed", "state": word})


def log_of(slot, *events):
    """The slot's log with these lines, as a daemon writes them."""
    folder = bridge.slot_dir(slot)
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, "events.jsonl"), "wb") as f:
        for n, (kind, data) in enumerate(events, 1):
            f.write(json.dumps({"s": n, "t": n, "k": kind, "d": data}, separators=(",", ":")).encode("utf-8") + b"\n")


class WhatClaudeCodeLastSaidOfItsState(unittest.TestCase):
    """bridge.last_state_said: only Claude Code's own message is its word, and only the
    daemon's own note is a start (see test_upgrade.py for the rest)."""

    def test_a_line_of_another_kind_with_the_same_fields_is_not_its_word(self):
        # Read back from the session's file, or noted by the daemon: not said by this process.
        log_of("t3-s1", SPAWN, state("idle"), state("running", kind="h"), state("running", kind="b"),
               state("running", type_="note"))
        self.assertEqual(bridge.last_state_said("t3-s1"), "idle")

    def test_only_the_daemons_note_of_a_start_is_a_start(self):
        log_of("t3-s2", SPAWN, state("running"), ("c", {"type": "spawn"}), ("h", {"type": "spawn"}))
        self.assertEqual(bridge.last_state_said("t3-s2"), "running")


if __name__ == "__main__":
    unittest.main()
