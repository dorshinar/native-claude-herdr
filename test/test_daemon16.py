"""Pass 9, the daemon's side (9D1, 9D2 = 9S3, 9S4, 9S1's code step, 9D3, 9S6, 9S2's part
in bridge.py).
Run: python3 -B -m unittest discover -s test -p 'test_daemon16.py'
"""
import base64
import json
import os
import signal
import stat
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb
from test_daemon13 import checkpoint, row

bridge = tb.bridge


def words(d):
    """The conversation as the daemon's log last read it back: each message's words."""
    log = tb.log_of(d)
    begun = max(n for n, e in enumerate(log) if e["d"].get("type") == "history_begin")
    out = []
    for e in log[begun:]:
        if e["k"] == "h":
            content = e["d"]["message"]["content"]
            out.append(content if isinstance(content, str) else content[0]["text"])
    return out


class ARefusalReadsTheConversationBackAsAStartWould(unittest.TestCase):
    """9D1: a daemon started for a command that it then refused read the conversation
    back by the slot's cut without looking whether the cut still holds. After "Go back",
    a "!" line and sleep (Claude Code's last checkpoint then names the line), the pane
    was shown the conversation without the "!" rows until the next wake."""

    def held(self, slot, entries, **cut):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        sid = "sess-%s-%d" % (slot, os.getpid())
        tb.transcript(sid, cwd, entries)
        os.makedirs(bridge.slot_dir(slot), exist_ok=True)
        open(os.path.join(bridge.slot_dir(slot), "events.jsonl"), "a").close()
        bridge.write_json(os.path.join(bridge.slot_dir(slot), "meta.json"),
                          {"session_id": sid, "cwd": cwd, "stopping": True, "opts": dict({"cwd": cwd, "resume": sid}, **cut)})
        argv = tb.said(bridge.cmd_ensure, slot, {"cwd": cwd, "wake": True, "hold": True})["start"]["argv"]
        d = tb.a_daemon(slot, **json.loads(base64.b64decode(argv[argv.index("--opts") + 1])))
        thread = threading.Thread(target=d.run)
        thread.start()

        def stop():
            d.stopping = True
            d.ending.set()
            thread.join(20)

        self.addCleanup(stop)

        def answers():
            try:
                return bridge.talk(slot, {"op": "status"}, timeout=5)["ok"]
            except OSError:
                return False

        self.assertTrue(tb.until(answers))
        return d, thread

    BEFORE = [row("user", "u1", None, "first"), row("attachment", "t1", "u1"), checkpoint("t1"),
              row("assistant", "a1", "t1", "answer one"), row("attachment", "t2", "a1"), checkpoint("t2"),
              row("user", "u2", "t2", "second"), row("attachment", "t3", "u2"), checkpoint("t3", "second"),
              row("assistant", "a2", "t3", "answer two"), row("attachment", "t4", "a2"), checkpoint("t4", "second")]
    LINE = [row("user", "b1", "t2", "<bash-input>ls</bash-input>"),
            row("user", "b2", "b1", "<bash-stdout>notes.txt\n</bash-stdout><bash-stderr></bash-stderr>")]

    def refused(self, d, thread):
        with mock.patch.object(bridge, "HOLD_S", 5.0):
            self.assertFalse(bridge.talk(d.slot, {"op": "restart", "resume": "no-such-conversation", "reason": "resume"}, timeout=10)["ok"])
            thread.join(10)
        self.assertFalse(thread.is_alive())
        self.assertEqual(d.started, [])

    def test_a_line_said_after_go_back_is_shown_once_the_file_moved_past_the_cut(self):
        # ("Go back" to before `second`: cut t2, the file ended t4. Then "! ls", and
        # Claude Code left by itself: its checkpoint names the line's last row.)
        d, thread = self.held("d16d1a", self.BEFORE + self.LINE + [checkpoint("b2", "! ls")], at="t2", at_end="t4")
        self.refused(d, thread)
        shown = words(d)
        self.assertEqual(shown, ["first", "answer one", "<bash-input>ls</bash-input>",
                                 "<bash-stdout>notes.txt\n</bash-stdout><bash-stderr></bash-stderr>"])
        # The next start shows the same: the cut is taken out there, and it says so.
        d.lock.close()
        argv = tb.said(bridge.cmd_ensure, d.slot, {"cwd": d.cwd, "wake": True})["start"]["argv"]
        after = tb.a_daemon(d.slot, **json.loads(base64.b64decode(argv[argv.index("--opts") + 1])))
        after.spawn(after.session_id)
        self.assertEqual(words(after), shown)

    def test_a_cut_that_holds_is_still_read_by(self):
        d, thread = self.held("d16d1b", self.BEFORE, at="t2", at_end="t4")
        self.refused(d, thread)
        self.assertEqual(words(d), ["first", "answer one"])


if __name__ == "__main__":
    unittest.main()
