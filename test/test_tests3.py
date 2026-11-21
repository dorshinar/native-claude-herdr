"""Single-line breaks of the daemon that no test noticed (pass 4's table), each with the
assertion that now does.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import json
import os
import tempfile
import threading
import unittest
from unittest import mock

# The run's temporary state folder and the helpers are test_bridge's; a conversation with
# agents is made as test_feat1 makes one.
import test_bridge as tb
import test_feat1 as f1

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


# -- agents read back ---------------------------------------------------------------------------

TWO_AGENTS = [
    tb.said_by("user", "u1", None, "Use two agents"),
    f1.call("a1", "u1", "toolu_one", description="The first", prompt="Look around"),
    f1.answer("u2", "a1", "toolu_one", "Two files.", agentId="aa11", status="completed"),
    f1.call("a2", "u2", "toolu_two", description="The second", prompt="Look again"),
    f1.answer("u3", "a2", "toolu_two", "Still two.", agentId="bb22", status="completed"),
    tb.said_by("assistant", "a3", "u3", "Done."),
]


class EveryAgentOfAConversationIsReadBack(unittest.TestCase):
    def test_two_agents_with_a_file_each_both_have_their_steps_under_their_own_call(self):
        _d, _path, logged = f1.picked_up("t3-two", TWO_AGENTS, {"aa11": f1.steps_of("aa11"), "bb22": f1.steps_of("bb22")})
        own = [e["uuid"] for e in logged if not e.get("parent_tool_use_id")]
        self.assertEqual(own, ["u1", "a1", "u2", "a2", "u3", "a3"])
        steps = {}
        for e in logged:
            if e.get("parent_tool_use_id"):
                steps.setdefault(e["parent_tool_use_id"], []).append(e["uuid"])
        self.assertEqual(steps, {
            "toolu_one": ["aa11-t", "aa11-c", "aa11-r", "aa11-a"],
            "toolu_two": ["bb22-t", "bb22-c", "bb22-r", "bb22-a"],
        })

    def test_a_sessions_folder_reached_through_a_link_is_read_all_the_same(self):
        # A linked ~/.claude, a CLAUDE_CONFIG_DIR that is a link, macOS's /var: the folder
        # is named one way and is another. The agent's file is inside it either way.
        real = tempfile.mkdtemp(prefix="mc-test-real-")
        session = os.path.join(real, "projects", "p", "sess-1.jsonl")
        os.makedirs(os.path.dirname(session))
        f1.agent_file(session, "aa11bb", f1.steps_of("aa11bb"))
        linked = os.path.join(tempfile.mkdtemp(prefix="mc-test-link-"), "claude")
        os.symlink(real, linked)
        folder = os.path.join(linked, "projects", "p", "sess-1")
        self.assertNotEqual(os.path.realpath(folder), folder)
        got = bridge.agent_history(folder, "aa11bb", "toolu_agent")
        self.assertEqual([e["uuid"] for e in got], ["aa11bb-t", "aa11bb-c", "aa11bb-r", "aa11bb-a"])
        self.assertEqual({e["parent_tool_use_id"] for e in got}, {"toolu_agent"})


# -- the conversation's last message --------------------------------------------------------------

def says(uuid, parent=None, text="words"):
    return {"type": "assistant", "uuid": uuid, "parent_tool_use_id": parent,
            "message": {"id": "msg-" + uuid, "role": "assistant", "model": "claude-x", "content": [{"type": "text", "text": text}]}}


class WhatATurnsEndStandsBehind(unittest.TestCase):
    def test_an_agents_step_is_not_the_conversations_last_message(self):
        # A turn's end is written again behind the conversation's message it came after
        # when the log starts over. An agent's steps are forwarded while it runs, and are
        # in no file of the conversation: an end kept behind one would have no place.
        d, claude = tb.running("t3-last")
        d.handle({"op": "user", "text": "work", "uuid": "u1"})
        claude.says(says("a1"))
        claude.says(says("step1", parent="toolu_agent"))
        claude.says({"type": "user", "uuid": "step2", "parent_tool_use_id": "toolu_agent",
                     "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_ls", "content": "a.txt"}]}})
        claude.says({"type": "result", "subtype": "success", "uuid": "r1", "num_turns": 1})
        # (What a line leaves with the daemon is kept just after the line is written:
        # waited for by itself, not by the line.)
        self.assertTrue(tb.until(lambda: d.each))
        self.assertEqual(d.last_said, "a1")
        self.assertEqual([(behind, line.get("type")) for behind, line, _at in d.each], [("a1", "result")])


# -- the start that tells Claude Code of a folder's trust ---------------------------------------------

class GoneWithItsOutputOpen(tb.Records):
    """The start that is told of the trust ends as soon as it is told, and something it
    started still holds its output: nothing more is said there, and the output does not
    close. (The conversation's own start, of the same kind, answers as ever.)"""

    def write(self, raw):
        if b'"mc-vouch"' not in raw:
            return super().write(raw)
        tb.StandIn.write(self, raw)
        self.code = 1
        self.done.set()

    def let_go(self):
        os.close(self.mouth)
        os.close(self.err)


class ATrustStartThatDies(unittest.TestCase):
    def test_one_that_is_gone_is_not_waited_for_though_its_output_stays_open(self):
        d = tb.asked_first("t3-vouch", GoneWithItsOutputOpen)
        d.spawn(None)
        # (Not its patience with one that says nothing: that it is gone is what ends the wait.)
        with mock.patch.object(bridge, "VOUCH_S", 60):
            answering = threading.Thread(target=d.handle, args=({"op": "trust", "cwd": d.cwd},), daemon=True)
            answering.start()
            answering.join(20)
            self.assertFalse(answering.is_alive(), "still waiting for the answer of a process that has ended")
        told, conversation = d.started
        self.addCleanup(told.let_go)
        self.assertEqual((len(told.asked("initialize")), told.poll()), (1, 1))
        # The conversation's own Claude Code is told then, as when no answer came.
        self.assertEqual(tb.hello(conversation).get("workspaceTrust"), {"accepted": True, "directory": os.path.realpath(d.cwd)})


if __name__ == "__main__":
    unittest.main()
