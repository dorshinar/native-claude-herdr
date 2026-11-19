"""A daemon that gives `ensure` no answer. No answer is not yet "hung": on a loaded
machine a daemon in the middle of a turn can take longer than the question waits. One was
ended so on 2026-11-19 (a pane that connected again asked, ten seconds passed, the daemon
was told to end, and the command Claude Code was running for the person went with it).
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import json
import os
import signal
import time
import unittest

import test_bridge as tb
from test_daemon9a import ensure

bridge = tb.bridge


def slot_with(slot, meta, wrote=None):
    """The slot's folder as a daemon leaves it: its state file, and a log last written
    `wrote` seconds ago (None: no log)."""
    folder = bridge.slot_dir(slot)
    os.makedirs(folder, exist_ok=True)
    bridge.write_json(os.path.join(folder, "meta.json"), meta)
    if wrote is not None:
        log = os.path.join(folder, "events.jsonl")
        with open(log, "w") as f:
            f.write(json.dumps({"s": 1, "t": 1, "k": "b", "d": {"type": "spawn"}}) + "\n")
        at = time.time() - wrote
        os.utime(log, (at, at))


class ADaemonThatGivesNoAnswer(unittest.TestCase):
    def test_one_at_a_turn_is_left_as_it_is(self):
        for n, meta in enumerate((
            {"state": "running"},
            {"state": "requires_action"},
            {"state": "idle", "pending": ["r1"]},
            {"state": "idle", "background": 1},
            {"state": "idle", "shells": 1},
        )):
            slot = "sil-a%d" % n
            # Its log is quiet for an hour: a long command says nothing while it runs.
            slot_with(slot, dict(meta, session_id="S"), wrote=3600)
            reply, told, signals = ensure(slot, {}, silent=True)
            self.assertEqual(signals, [], meta)
            self.assertEqual(reply, {"started": False, "silent": True, "meta": dict(meta, session_id="S")}, meta)
            self.assertNotIn("start", reply)

    def test_one_that_wrote_its_log_a_moment_ago_is_left_too(self):
        slot_with("sil-b", {"state": "idle", "session_id": "S"}, wrote=5)
        reply, told, signals = ensure("sil-b", {}, silent=True)
        self.assertEqual((signals, reply.get("silent"), "start" in reply), ([], True, False))

    def test_one_at_rest_that_wrote_nothing_for_a_while_is_asked_again_and_then_told_to_end(self):
        slot_with("sil-c", {"state": "idle", "session_id": "S"}, wrote=bridge.QUIET_S + 30)
        reply, told, signals = ensure("sil-c", {}, silent=True)
        self.assertEqual([cmd["op"] for cmd in told], ["status", "status"])
        self.assertEqual(signals, [(4242, signal.SIGTERM)])
        self.assertIn("serve", reply["start"]["argv"])
        # One that never wrote a log, or left no state at all: the same.
        slot_with("sil-d", {"state": "idle"})
        reply, told, signals = ensure("sil-d", {}, silent=True)
        self.assertEqual((signals, "start" in reply), ([(4242, signal.SIGTERM)], True))
        reply, told, signals = ensure("sil-e", {}, silent=True)
        self.assertEqual((signals, "start" in reply), ([(4242, signal.SIGTERM)], True))

    def test_the_log_s_age_is_the_bound(self):
        slot_with("sil-f", {"state": "idle"}, wrote=bridge.QUIET_S - 20)
        self.assertEqual(ensure("sil-f", {}, silent=True)[2], [])
        slot_with("sil-g", {"state": "idle"}, wrote=bridge.QUIET_S + 20)
        self.assertEqual(ensure("sil-g", {}, silent=True)[2], [(4242, signal.SIGTERM)])


if __name__ == "__main__":
    unittest.main()
