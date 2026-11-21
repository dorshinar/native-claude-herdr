"""Pass 8, the link's far side (8H3, 8P1).
Run: python3 -m unittest discover -s test -p 'test_link14.py'
"""
import os
import re
import signal
import socket
import tempfile
import unittest
from unittest import mock

import test_bridge as tb

bridge = tb.bridge


def what_the_pane_gives():
    """Seconds the pane gives one `ensure` and tells it with `--within`, read from the
    pane's own code (transport.js `ENSURE_MS`)."""
    with open(os.path.join(tb.MOD, "transport.js"), encoding="utf-8") as f:
        source = f.read()
    given = re.findall(r"^const ENSURE_MS = (\d+);", source, re.M)
    assert len(given) == 1, given
    # (And it is that number the pane both tells and waits by.)
    assert "'--within', String(ENSURE_MS / 1000)" in source, "the pane does not tell what it gives"
    assert "bridgeJson(this.machine, args, ENSURE_MS)" in source, "the pane waits by another number"
    return int(given[0]) / 1000


class WhatEnsureIsGiven(unittest.TestCase):
    """8H3: `ensure` waits for a daemon up to four times before it answers (for an
    answer, for its word that it stops, for an answer once more, for its end), each wait
    with a length written where it stands, and the pane gave the whole call sixty
    seconds, written in transport.js. They added up to those sixty once (8R2: the answer
    never arrived), and on one branch still did. Now the pane says what it gives
    (`--within`), and the waits are taken from that."""

    def hung(self, slot, within, stops=None):
        """`ensure` on a slot whose daemon rests, holds the slot and never ends. `stops`:
        it still answers `status` and goes silent at the word to stop (None: it answers
        nothing at all). The answer, every wait in order, and the signals sent."""
        pid = 4242
        left = {"state": "idle", "session_id": "S", "pid": pid, "file": "/an/older/bridge.py" if stops else os.path.abspath(bridge.__file__)}
        os.makedirs(bridge.slot_dir(slot), exist_ok=True)
        bridge.write_json(os.path.join(bridge.slot_dir(slot), "meta.json"), left)
        waited, signals = [], []

        def talk(_slot, cmd, timeout=130):
            if stops and cmd["op"] == "status" and not any(w[0] == "stop" for w in waited):
                waited.append(("status", timeout))  # (answered, at the last moment)
                return {"ok": True, "meta": left}
            waited.append((cmd["op"], timeout))
            raise socket.timeout("timed out")

        with mock.patch.object(bridge, "daemon_pid", lambda _slot: pid), mock.patch.object(bridge, "talk", talk), \
                mock.patch.object(bridge, "is_daemon", lambda number, _slot: number == pid), mock.patch.object(bridge, "is_stopped", lambda number: False), \
                mock.patch.object(bridge, "wrote_lately", lambda *a, **k: False), \
                mock.patch.object(bridge.time, "sleep", lambda seconds: waited.append(("end", seconds))), \
                mock.patch.object(bridge.os, "kill", lambda number, sig: signals.append((number, sig, len(waited)))):
            args = {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")}
            if within is not None:
                args["within"] = str(within)
            reply = tb.said(bridge.cmd_ensure, slot, args)
        return reply, waited, signals

    def test_its_waits_are_taken_from_what_the_caller_gives(self):
        for n, within in enumerate((45, 60, 90, 300)):
            reply, waited, signals = self.hung("l14h3a%d" % n, within)
            self.assertEqual((reply.get("ending"), [s[:2] for s in signals]), (True, [(4242, signal.SIGTERM)]), within)
            # (Five seconds for python to start there and for the answer's way back.)
            self.assertLessEqual(round(sum(w[1] for w in waited), 6), within - 5, (within, waited[:3]))

    def test_with_what_the_pane_gives_it_answers_in_time_on_every_branch(self):
        given = what_the_pane_gives()
        # It answers nothing; and it answers, then goes silent at the word to stop (ten
        # seconds more before the same three waits: sixty in all).
        for n, stops in enumerate((None, True)):
            reply, waited, _signals = self.hung("l14h3b%d" % n, given, stops)
            self.assertEqual(reply.get("ending"), True, stops)
            self.assertEqual([w[0] for w in waited if w[0] != "end"], ["status", "stop", "status"] if stops else ["status", "status"])
            self.assertLessEqual(round(sum(w[1] for w in waited), 6), given - 5, (stops, waited[:4]))

    def test_what_is_given_beyond_the_least_goes_to_the_second_question_and_the_end_keeps_its_time(self):
        _reply, tight, _ = self.hung("l14h3c0", 45)
        _reply, wide, _ = self.hung("l14h3c1", 90)
        asked = lambda waited: [w[1] for w in waited if w[0] == "status"]  # noqa: E731
        ends = lambda waited: round(sum(w[1] for w in waited if w[0] == "end"), 6)  # noqa: E731
        self.assertEqual((asked(tight), ends(tight)), ([10, 10], bridge.ENDS_S))
        # ("Once more, for longer": thirty seconds, where they are there.)
        self.assertEqual((asked(wide), ends(wide)), ([10, 30], bridge.ENDS_S))

    def test_a_daemon_is_never_taken_for_hung_sooner_because_little_was_given(self):
        # Whatever the caller gives, a daemon has ten seconds to answer, and ten once
        # more, before it is told to end: a short patience must not end a turn.
        for n, within in enumerate((0, 8, 20)):
            reply, waited, signals = self.hung("l14h3d%d" % n, within)
            self.assertEqual([w for w in waited if w[0] == "status"], [("status", 10), ("status", 10)], within)
            self.assertEqual([(s[0], s[1], s[2]) for s in signals], [(4242, signal.SIGTERM, 2)], within)
            self.assertEqual(reply.get("ending"), True)

    def test_a_caller_that_says_nothing_is_given_a_minute(self):
        _reply, said, _ = self.hung("l14h3e0", 60)
        _reply, unsaid, _ = self.hung("l14h3e1", None)
        _reply, odd, _ = self.hung("l14h3e2", "soon")
        self.assertEqual((unsaid, odd), (said, said))
