"""What no test held of the daemon's reading of Claude Code's messages, found when
`Daemon.on_message` was taken apart by type (struct8b): single lines that could be broken
with every test passing. Nothing here is new behaviour: each test passes on the daemon
as it was before.
Run: python3 -m unittest discover -s test -p 'test_struct8b.py'
"""
import os
import threading
import unittest

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon6 as t6
import test_daemon7 as t7

bridge = tb.bridge


def kept(d):
    """What the slot's file says, as whoever starts the next daemon reads it."""
    return bridge.read_json(os.path.join(d.dir, "meta.json"))


class WhatAMessageLeavesInTheSlotsFile(unittest.TestCase):
    """The slot's file is written again when a message changed what it says, and not
    only at the next turn's end: a pane that opens reads the title and the mode from it."""

    def test_a_title_claude_code_gives_the_session_is_kept_at_once(self):
        d, _ = tb.running("s8t1")
        d.on_message({"type": "system", "subtype": "session_title_changed", "title": "Two questions"})
        self.assertEqual((d.title, kept(d)["title"]), ("Two questions", "Two questions"))
        # One that names none leaves the title that stood.
        d.on_message({"type": "system", "subtype": "session_title_changed"})
        self.assertEqual((d.title, kept(d)["title"]), ("Two questions", "Two questions"))

    def test_a_mode_claude_code_says_is_kept_at_once_as_the_persons_choice(self):
        d, _ = tb.running("s8t2")
        d.on_message({"type": "system", "subtype": "status", "status": None, "permissionMode": "plan"})
        self.assertEqual((d.mode, kept(d)["mode"], kept(d)["opts"].get("mode")), ("plan", "plan", "plan"))

    def test_a_question_claude_code_takes_back_is_out_of_the_slots_file_at_once(self):
        d, _ = tb.running("s8t3")
        d.on_message({"type": "control_request", "request_id": "q1", "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": {"command": "ls"}}})
        self.assertEqual((kept(d)["pending"], kept(d)["state"]), (["q1"], "requires_action"))
        d.on_message({"type": "control_cancel_request", "request_id": "q1"})
        self.assertEqual((kept(d)["pending"], kept(d)["state"]), ([], "idle"))


def delta(kind, index=0, parent=None, **said):
    """A piece of a block, as Claude Code says it on the wire."""
    return {"type": "stream_event", "parent_tool_use_id": parent, "event": {"type": "content_block_delta", "index": index, "delta": dict({"type": kind}, **said)}}


def written(d):
    """What the log has of an answer under way: each line's event (a piece: what it says)."""
    events = [e["d"]["event"] for e in tb.log_of(d) if e["d"].get("type") == "stream_event"]
    return [ev.get("delta") if ev["type"] == "content_block_delta" else ev["type"] for ev in events]


class PiecesOfAnAnswerAreHeld(unittest.TestCase):
    """Claude Code says an answer a few letters at a time. The daemon holds the pieces
    and writes those of one block as one line, a moment later or when anything else is
    said (`holds_back`, `flush_deltas`): a pane reads a line for each, and a log of
    single letters is long. A daemon that no process runs holds them until it is told."""

    def test_the_pieces_of_a_block_are_one_line_written_once_when_something_else_is_said(self):
        d = tb.a_daemon("s8h1")
        for word in ("Half ", "an ", "answer"):
            d.on_message(delta("text_delta", text=word))
        d.on_message(delta("text_delta", index=1, parent="toolu_1", text="the agent's"))
        self.assertEqual(written(d), [])
        d.on_message({"type": "stream_event", "parent_tool_use_id": None, "event": {"type": "content_block_stop", "index": 0}})
        self.assertEqual(written(d), [{"type": "text_delta", "text": "Half an answer"}, {"type": "text_delta", "text": "the agent's"}, "content_block_stop"])

    def test_a_piece_of_a_signature_is_not_written_at_all(self):
        d = tb.a_daemon("s8h2")
        d.on_message(delta("signature_delta", signature="c2ln"))
        d.on_message(delta("thinking_delta", thinking="hm"))
        d.flush_deltas()
        self.assertEqual(written(d), [{"type": "thinking_delta", "thinking": "hm"}])

    def test_the_count_of_the_thinkings_tokens_is_written_as_it_last_was(self):
        d = tb.a_daemon("s8h3")
        for count in (10, 250):
            d.on_message({"type": "system", "subtype": "thinking_tokens", "estimated_tokens": count, "session_id": "s"})
        self.assertEqual(tb.log_of(d), [])
        d.flush_deltas()
        self.assertEqual([e["d"] for e in tb.log_of(d)], [{"type": "system", "subtype": "thinking_tokens", "estimated_tokens": 250}])

    def test_a_piece_of_a_kind_the_daemon_does_not_know_is_written_as_it_comes(self):
        d = tb.a_daemon("s8h4")
        d.on_message(delta("citations_delta", citation={"n": 1}))
        self.assertEqual(written(d), [{"type": "citations_delta", "citation": {"n": 1}}])


class AMessageOfATypeNoMethodTakes(unittest.TestCase):
    """A message is handed to the method of its type, a `system` one to that of its
    subtype (Daemon.ON, ON_SYSTEM). Any other is written as it comes; so is one whose
    type or subtype is no word at all (a table cannot be asked for a list)."""

    def test_it_is_written_as_it_comes(self):
        d = tb.a_daemon("s8n1")
        for odd in ({"type": ["system"], "n": 1}, {"type": "system", "subtype": {"init": 1}, "n": 2}, {"type": "system", "n": 3}, {"n": 4},
                    {"type": "message", "n": 5}, {"type": "rate_limit_event", "n": 6}):
            d.on_message(odd)
        self.assertEqual([e["d"]["n"] for e in tb.log_of(d)], [1, 2, 3, 4, 5, 6])


class WhatWaitsAndWhatWakes(unittest.TestCase):
    def test_a_message_of_the_persons_that_begins_a_turn_ends_no_schedule(self):
        # (Only a turn that Claude Code began by itself is a schedule's: `wakeup_source`.)
        d, _ = tb.running("s8w1")
        soon = bridge.now_ms() + 30000
        d.on_message(t7.call("CronCreate", "toolu_c1", cron="30 14 28 2 *", prompt="remind me", recurring=False))
        d.on_message(t7.answered("toolu_c1", {"id": "0a0a0a00", "humanSchedule": "once", "recurring": False, "nextFireAt": soon}))
        for state in ("queued", "started", "completed"):
            d.on_message(t6.lifecycle("u1", state))
        self.assertEqual(d.wakes.until, {"0a0a0a00": soon})
        d.on_message(t7.woke("schedule_wakeup"))
        self.assertEqual(d.wakes.until, {})

    def test_a_message_said_again_as_a_turn_takes_it_in_waits_no_more(self):
        d, _ = tb.running("s8w2")
        d.ahead.add("u1")
        # (An agent's step is no message of the conversation's, whatever its name.)
        d.on_message({"type": "user", "uuid": "u1", "parent_tool_use_id": "toolu_1", "message": {"role": "user", "content": "a step"}})
        self.assertEqual(d.ahead, {"u1"})
        d.on_message({"type": "user", "uuid": "u1", "parent_tool_use_id": None, "message": {"role": "user", "content": "hello"}})
        self.assertEqual(d.ahead, set())


class ADaemonThatIsEndingAnswersAtOnce(unittest.TestCase):
    """A daemon that is being stopped tells a command that would start Claude Code, or
    run a command of the person's, to come again (`going`), and says so before it looks
    anything up or changes anything. What starts nothing is answered as ever."""

    def test_a_restart_on_a_name_that_is_no_conversation_is_told_to_come_again_all_the_same(self):
        d, _ = tb.running("s8g1")
        no_such = {"op": "restart", "resume": "no-such-conversation"}
        self.assertIn("there is no conversation", d.handle(dict(no_such))["error"])
        d.stopping = True
        self.assertEqual(d.handle(dict(no_such)), {"ok": False, "error": bridge.GOING})

    def test_a_yes_to_the_folder_is_not_kept(self):
        d = tb.a_daemon("s8g2", trusted=False)
        d.spawn(None)
        here = os.path.realpath(d.cwd)
        self.assertEqual((d.wants_trust, here in tb.pane_list()), (True, False))
        d.stopping = True
        self.assertEqual(d.handle({"op": "trust", "cwd": d.cwd}), {"ok": False, "error": bridge.GOING})
        self.assertEqual((d.wants_trust, here in tb.pane_list(), d.started), (True, False, []))

    def test_a_command_of_the_persons_does_not_wait_for_a_message_that_is_being_taken(self):
        d, _ = tb.running("s8g3")
        d.stopping = True
        said = []
        asking = threading.Thread(target=lambda: said.append(d.handle({"op": "bash", "command": "echo x", "uuid": "sh1"})))
        with d.sending:
            asking.start()
            asking.join(2)
            self.assertEqual(said, [{"ok": False, "error": bridge.GOING}])
        asking.join(5)

    def test_what_starts_nothing_is_answered_as_ever(self):
        d, claude = tb.running("s8g4")
        d.stopping = True
        self.assertEqual(d.handle({"op": "status"})["meta"]["stopping"], True)
        self.assertEqual(d.handle({"op": "detach"}), {"ok": True})
        self.assertEqual(d.handle({"op": "interrupt"})["ok"], True)
        self.assertEqual(len(claude.asked("interrupt")), 1)
