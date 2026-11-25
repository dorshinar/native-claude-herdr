"""25A6's hook: what the daemon says of a conversation that went to a terminal.

An agent that asks about a pane (`hc`'s status of a my-claude pane) has to be told that
the conversation is in a terminal, not that the pane is idle. This file holds what that
answer can be read from, through everything the pane's way back does since pass 26
(builtins.js "BY THE FACT, NOT THE MEMORY": the pane asks the daemon for the start, and
the daemon refuses it beside a Claude Code that has the conversation):

  THE FIELD: `bridge.py status SLOT` answers {"alive", "log", "meta", "start"}, and
  `meta.handed_off` is "terminal" from the hand-over until Claude Code runs here again,
  null before and after. (The same value stands in the slot's meta.json, which that
  verb reads, and a living daemon answers it to the op `status` as `meta.handed_off`.
  The log says it too: a `handed_off` line with `to: "terminal"`, and a `spawn` line
  when Claude Code runs here again. The value may also be "another Claude Code": a
  conversation another program of that name holds.)

  - set with the answer to the stop that hands over, not only with the daemon's end;
  - still set after every start the daemon refused beside the terminal's Claude Code
    (asked once or many times: the pane asks ever more rarely while it is looked at);
  - cleared by the start that runs Claude Code here again, and by no other.

Nothing of the daemon was changed for this: these are pins for the agent's side.
Run: timeout 300 python3 -m unittest discover -s test -p 'test_term26_a6.py' -v
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

import test_bridge as tb

bridge = tb.bridge
BRIDGE = os.path.join(tb.HERE, "..", "mod", "bridge.py")


class TheSlotSaysWhereTheConversationIs(unittest.TestCase):
    def conversation(self, name):
        session = "sess-%s-%d" % (name, os.getpid())
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript(session, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        return session, cwd

    def status(self, d):
        """`bridge.py status SLOT`, in a process of its own, as the pane and an agent ask it."""
        root = os.path.dirname(os.path.dirname(os.path.dirname(d.dir)))
        self.assertEqual(os.path.join(root, "my-claude", "slots", d.slot), d.dir)
        done = subprocess.run([sys.executable, BRIDGE, "status", d.slot], capture_output=True, text=True, env=dict(os.environ, XDG_STATE_HOME=root), timeout=30)
        return json.loads(done.stdout)

    def handed(self, d):
        return self.status(d)["meta"].get("handed_off")

    def a_terminal_with(self, session):
        """A Claude Code that has the conversation open, as a terminal's does."""
        script = os.path.join(tempfile.mkdtemp(prefix="mc-test-bin-"), "claude", "versions", "2.1.331")
        os.makedirs(os.path.dirname(script))
        with open(script, "w") as f:
            f.write("import time\ntime.sleep(120)\n")
        run = tb.a_process("--resume", session, script=script)
        self.addCleanup(run.wait)
        self.addCleanup(run.kill)
        self.assertEqual((bridge.holder_of(session) or (None,))[0], run.pid)
        return run

    def handed_over(self, slot, session, cwd):
        """Claude Code ran here with the conversation and was ended for a terminal; the
        daemon is gone. What it said on the way."""
        with mock.patch.object(bridge, "holder_of", lambda _session: None):
            with tb.Served(slot, cwd=cwd, resume=session) as d:
                self.assertTrue(tb.until(lambda: d.started))
                d.session_id = session
                d.save()
                self.assertIsNone(self.handed(d), "Claude Code runs here")
                self.assertIsNone(d.handle({"op": "status"})["meta"].get("handed_off"))
                reply = d.handle({"op": "stop", "wait": True, "handoff": "terminal"})
                self.assertEqual((reply.get("gone"), reply.get("handed_off")), (True, "terminal"))
                self.assertEqual(self.handed(d), "terminal", "with the answer to the stop")
        return d

    def test_from_the_hand_over_until_claude_code_runs_here_again(self):
        session, cwd = self.conversation("t26a6a")
        d = self.handed_over("t26a6a", session, cwd)
        said = self.status(d)
        self.assertEqual((said["alive"], said["meta"]["handed_off"], said["meta"]["session_id"]), (False, "terminal", session))
        self.assertEqual([(note["to"], note["session_id"]) for note in tb.notes(d, "handed_off")], [("terminal", session)])
        # Asked again and again while nothing starts: it stays (nothing writes it off).
        for _ in range(3):
            self.assertEqual(self.handed(d), "terminal")
        # The terminal's Claude Code has ended, and the pane's way back asked for the start.
        with mock.patch.object(bridge, "holder_of", lambda _session: None):
            with tb.Served("t26a6a", cwd=cwd) as again:
                self.assertTrue(tb.until(lambda: again.started))
                self.assertTrue(tb.until(lambda: self.handed(again) is None), "cleared by the start")
                self.assertIsNone(again.handle({"op": "status"})["meta"].get("handed_off"))
                here = [kind for kind in tb.kinds(again) if kind in ("handed_off", "spawn")]
                self.assertEqual(here[-1], "spawn", "the log's last word of the two")
        # …and stays cleared when that daemon ends as any other does.
        self.assertIsNone(self.handed(again))

    def test_a_start_the_daemon_refuses_beside_the_terminal_leaves_it_set(self):
        session, cwd = self.conversation("t26a6b")
        self.handed_over("t26a6b", session, cwd)
        run = self.a_terminal_with(session)
        # The pane's way back asks for the start (`ensure --wake`): a new daemon over the
        # slot, which starts nothing beside the Claude Code that has the conversation.
        asked = tb.a_daemon("t26a6b", cwd=cwd, resume=session)
        for nth in (1, 2, 3):
            self.assertFalse(asked.spawn(asked.session_id), nth)
            self.assertEqual((asked.started, asked.held_by, asked.meta()["handed_off"]), ([], "terminal", "terminal"), nth)
            asked.save()
            self.assertEqual(self.handed(asked), "terminal", nth)
        self.assertEqual({note["to"] for note in tb.notes(asked, "handed_off")}, {"terminal"})
        self.assertNotIn("spawn", tb.kinds(asked))
        # It has quit: the next asking starts Claude Code here, and the word is gone.
        run.kill()
        run.wait()
        self.assertTrue(tb.until(lambda: bridge.holder_of(session) is None, 10))
        self.assertTrue(asked.spawn(asked.session_id))
        self.assertEqual((len(asked.started), asked.held_by, asked.meta()["handed_off"]), (1, None, None))
        self.assertTrue(tb.until(lambda: self.handed(asked) is None))
        self.assertEqual([kind for kind in tb.kinds(asked) if kind in ("handed_off", "spawn")][-1], "spawn")

    def test_a_slot_that_never_handed_over_says_nothing(self):
        with mock.patch.object(bridge, "holder_of", lambda _session: None):
            with tb.Served("t26a6c") as d:
                self.assertTrue(tb.until(lambda: d.started))
                d.save()
                self.assertIsNone(self.handed(d))
                # A plain stop is no hand-over.
                self.assertEqual(d.handle({"op": "stop", "wait": True}).get("handed_off"), None)
        said = self.status(d)
        self.assertEqual((said["alive"], said["meta"].get("handed_off")), (False, None))


if __name__ == "__main__":
    unittest.main()
