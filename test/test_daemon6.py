"""The daemon after the fourth pass of the reviews: a turn that is over while Claude Code
still says that it runs, the context's size asked at each turn's end, a message the turn
took in while it ran, agents' steps read back within bounds, what a conversation read back
from its file says as it said live.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import os
import tempfile
import threading
import time
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon4 as t4
import test_daemon5 as t5

bridge = tb.bridge


class ASlotsNameToItsEnd(unittest.TestCase):
    """A name is a name to its last character: `$` also holds before a line's end, and
    "name\\n" was taken (4S7)."""

    def test_a_name_that_ends_in_a_new_line_is_no_name(self):
        for name in ("abc\n", "a-b_1\n", "\n"):
            with self.assertRaises(SystemExit, msg=repr(name)):
                bridge.slot_dir(name)

    def test_such_a_name_is_not_asked_where_its_claude_code_keeps_its_files(self):
        # (A folder under that very name, with a state file that must not be read.)
        for name in ("d6s7a", "d6s7a\n"):
            folder = os.path.join(bridge.STATE, "slots", name)
            os.makedirs(folder, exist_ok=True)
            bridge.write_json(os.path.join(folder, "meta.json"), {"config_dir": "/elsewhere/claude"})
        self.assertEqual(bridge.slot_env("d6s7a", {})["CLAUDE_CONFIG_DIR"], "/elsewhere/claude")
        self.assertNotIn("CLAUDE_CONFIG_DIR", bridge.slot_env("d6s7a\n", {}))


AGENT = {"type": "system", "subtype": "background_tasks_changed", "tasks": [{"id": "ag1", "type": "local_agent"}]}
NO_WORK = {"type": "system", "subtype": "background_tasks_changed", "tasks": []}


def lifecycle(uuid, state):
    return {"type": "command_lifecycle", "command_uuid": uuid, "state": state}


def said_of(d):
    """How the conversation stands for whoever asks: the daemon's answer, the slot's file."""
    return d.handle({"op": "status"})["meta"]["state"], bridge.read_json(os.path.join(d.dir, "meta.json"))["state"]


class ATurnThatIsOverWhileClaudeCodeSaysItRuns(unittest.TestCase):
    """Claude Code says `idle` when nothing of the session is under way, and so not while
    an agent or a workflow that a turn left in the background runs on: the turn's `result`
    comes, the answer stands, and its word stays `running`. The daemon keeps that word
    (the log starts over and a daemon is replaced by it alone) and knows beside it
    whether a turn is under way: from a message handed over or a turn's `init` to the
    `result` that no message waits behind (4P2)."""

    def a_turn_that_left_an_agent_running(self, slot, kind=None):
        talk = t4.Talk(slot, **({"served": kind} if kind else {}))
        told = t5.told_to_herdr(talk.d)
        talk.begins()
        talk.says(lifecycle("u1", "queued"), lifecycle("u1", "started"), AGENT)
        talk.answers()
        talk.ends(rests=False)
        talk.says(lifecycle("u1", "completed"))
        talk.claude.working = False  # (the stand-in is not told that its turn ended)
        return talk, told

    def test_whoever_asks_is_told_that_the_turn_is_over(self):
        talk, told = self.a_turn_that_left_an_agent_running("d6p2a")
        d = talk.d
        self.assertEqual((d.state, d.at_rest, d.turn), ("running", False, False))
        # What a pane that is not shown asks, the slot's file, herdr-core.
        self.assertEqual((said_of(d), told), (("idle", "idle"), ["working", "idle"]))
        # The agent's own steps are no turn of the conversation's.
        talk.says({"type": "stream_event", "parent_tool_use_id": "toolu_agent", "event": {"type": "message_start", "message": {"id": "ag"}}},
                  {"type": "assistant", "uuid": "ag-1", "parent_tool_use_id": "toolu_agent",
                   "message": {"id": "ag", "role": "assistant", "content": [{"type": "text", "text": "a step"}]}})
        self.assertEqual((d.turn, said_of(d), told), (False, ("idle", "idle"), ["working", "idle"]))
        # It is neither put to sleep nor replaced under the agent, and its log does not start over.
        self.assertFalse(bridge.should_reap(3600, d.state, d.pending, d.background, d.scheduled, time.time()))
        reply, asked = tb.Replace().ensure("d6p2a-e", dict(d.meta(), file="/somewhere/bridge_0123.py"))
        self.assertEqual((asked, reply["started"]), (["status"], False))
        with t4.quiet():
            self.assertFalse(d.log_over())
        # The agent is done: Claude Code starts a turn by itself to say so, and then rests.
        talk.says({"type": "system", "subtype": "init", "session_id": talk.session, "model": "claude-x", "permissionMode": "default"},
                  {"type": "system", "subtype": "status", "status": "requesting"})
        self.assertEqual((d.turn, said_of(d), told), (True, ("running", "running"), ["working", "idle", "working"]))
        talk.n += 1
        talk.answers()
        talk.ends(rests=False)
        self.assertEqual((d.turn, said_of(d), told), (False, ("idle", "idle"), ["working", "idle", "working", "idle"]))
        talk.says(NO_WORK, {"type": "system", "subtype": "session_state_changed", "state": "idle"})
        self.assertEqual((d.state, d.at_rest, d.turn, said_of(d)), ("idle", True, False, ("idle", "idle")))

    def test_a_message_handed_over_then_begins_a_turn_as_any_first_message(self):
        talk, told = self.a_turn_that_left_an_agent_running("d6p2b")
        d, claude = talk.d, talk.claude
        # It opens a turn: not marked as typed into one (see user_frame).
        self.assertEqual(d.handle({"op": "user", "text": "and now?", "uuid": "next", "person": True}), {"ok": True})
        self.assertNotIn("origin", [m for m in claude.got if m.get("type") == "user"][-1])
        self.assertEqual((d.turn, said_of(d)), (True, ("running", "running")))
        # One typed while that turn runs is.
        d.handle({"op": "user", "text": "one more", "uuid": "more", "person": True})
        self.assertEqual([m for m in claude.got if m.get("type") == "user"][-1]["origin"], {"kind": "human"})

    def test_a_message_that_waits_behind_the_turn_keeps_the_daemon_at_work(self):
        # (3Z3: between two turns of a queue. The message may have been handed over so
        # late that Claude Code has not said `queued` when the turn ends.)
        for n, said_queued in enumerate((True, False)):
            talk = t4.Talk("d6p2c%d" % n)
            d = talk.d
            talk.begins()
            talk.says(lifecycle("u1", "queued"), lifecycle("u1", "started"), AGENT)
            talk.answers()
            d.handle({"op": "user", "text": "typed ahead", "uuid": "ahead"})
            if said_queued:
                talk.says(lifecycle("ahead", "queued"))
            talk.ends(rests=False)
            talk.says(lifecycle("u1", "completed"))
            self.assertEqual((d.turn, said_of(d)), (True, ("running", "running")), said_queued)
            # Its turn, and the end of that one with nothing behind it.
            talk.says(lifecycle("ahead", "queued"), lifecycle("ahead", "started"),
                      {"type": "system", "subtype": "init", "session_id": talk.session, "model": "claude-x", "permissionMode": "default"})
            talk.n += 1
            talk.answers()
            self.assertEqual((d.turn, said_of(d)), (True, ("running", "running")), said_queued)
            talk.ends(rests=False)
            self.assertEqual((d.turn, said_of(d)), (False, ("idle", "idle")), said_queued)

    def test_a_message_given_back_does_not_wait_any_more(self):
        talk = t4.Talk("d6p2d")
        d = talk.d
        talk.begins()
        talk.says(lifecycle("u1", "queued"), lifecycle("u1", "started"), AGENT)
        d.handle({"op": "user", "text": "typed ahead", "uuid": "ahead"})
        talk.says(lifecycle("ahead", "queued"), lifecycle("ahead", "cancelled"))
        talk.answers()
        talk.ends(rests=False)
        self.assertEqual((d.turn, said_of(d)), (False, ("idle", "idle")))

    def test_ending_claude_code_then_does_not_wait_for_a_turn_to_end(self):
        # /clear, /resume, a rewind, /terminal: the interrupt ends no turn, and no
        # `result` comes. (It was waited for, five seconds each time.)
        talk, _ = self.a_turn_that_left_an_agent_running("d6p2e")
        d, claude = talk.d, talk.claude
        waits = []
        real = d.rested.wait
        d.rested.wait = lambda seconds=None: waits.append(seconds) or real(seconds)
        claude.deaf = True  # (it does not even say that it heard: the longest wait)
        started = time.time()
        with mock.patch.object(bridge, "HEARD_S", 0.05), mock.patch.object(bridge, "TURN_END_S", 30.0):
            self.assertEqual(d.handle({"op": "restart", "resume": False, "reason": "clear"})["ok"], True)
        self.assertLess(time.time() - started, 15)
        self.assertEqual((waits, claude.asked("interrupt")[-1]["request"]), ([], {"subtype": "interrupt", "cancel_queued": True}))

    def test_a_turn_under_way_is_still_waited_for(self):
        talk = t4.Talk("d6p2f")
        d, claude = talk.d, talk.claude
        talk.begins()
        talk.says(lifecycle("u1", "queued"), lifecycle("u1", "started"))
        claude.turn_ends = threading.Event()
        with mock.patch.object(bridge, "HEARD_S", 0.05), mock.patch.object(bridge, "TURN_END_S", 20.0):
            ending = tb.apart(lambda: d.handle({"op": "restart", "resume": False, "reason": "clear"}))
            self.assertTrue(tb.until(lambda: claude.asked("interrupt")))
            time.sleep(0.3)  # longer than a Claude Code with no turn is given to say that it heard
            closed = claude.closed.is_set()
            claude.turn_ends.set()
            self.assertEqual(ending()[0]["ok"], True)
        self.assertEqual(closed, False)

    def test_a_question_of_the_agent_after_the_turn_is_a_question_and_no_turn(self):
        talk, told = self.a_turn_that_left_an_agent_running("d6p2g")
        d = talk.d
        talk.says({"type": "control_request", "request_id": "q1", "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": {"command": "ls"}}})
        self.assertEqual((d.turn, said_of(d), told[-1]), (False, ("requires_action", "requires_action"), "blocked"))
        d.handle({"op": "respond", "request_id": "q1", "response": {"behavior": "allow"}})
        self.assertEqual((d.state, d.turn, said_of(d), told[-1]), ("running", False, ("idle", "idle"), "idle"))
        # (Claude Code says that it runs again: it does, the agent. No turn.)
        talk.says({"type": "system", "subtype": "session_state_changed", "state": "running"})
        self.assertEqual((d.turn, said_of(d), told[-1]), (False, ("idle", "idle"), "idle"))

    def test_claude_code_that_rested_and_says_that_it_runs_has_begun_a_turn(self):
        # A turn nobody typed (a schedule, a watch that saw something): at work from
        # Claude Code's own word, before the turn's `init`.
        talk = t4.Talk("d6p2h")
        d = talk.d
        told = t5.told_to_herdr(d)
        talk.turn()
        self.assertEqual((d.turn, said_of(d)), (False, ("idle", "idle")))
        talk.says({"type": "system", "subtype": "session_state_changed", "state": "running"})
        self.assertEqual((d.turn, said_of(d), told[-1]), (True, ("running", "running"), "working"))


class TheContextsSizeAtEachTurnsEnd(unittest.TestCase):
    """How much fits into the context is what Claude Code compacts at, which its answer to
    `get_context_usage` says (maxTokens), and not the model's own window, which a turn's
    `result` names: the meter said "of 600k" until a turn ended and "of 1M" after it.
    Asked at each turn's end, so that the pane always has Claude Code's number (4P1)."""

    def test_it_is_asked_at_each_turns_end_and_noted_behind_it(self):
        talk = t4.Talk("d6p1a")
        d, claude = talk.d, talk.claude
        for n in (1, 2):
            before = len(claude.asked("get_context_usage"))
            talk.turn()
            asked = claude.asked("get_context_usage")
            self.assertEqual((len(asked), asked[-1]["request"]), (before + 1, {"subtype": "get_context_usage", "detail": "summary"}))
            tb.answer_to(d, claude, "get_context_usage", {"totalTokens": 41000 * n, "maxTokens": 600000, "percentage": 7 * n})
            self.assertEqual(tb.notes(d, "context")[-1], {"type": "context", "totalTokens": 41000 * n, "maxTokens": 600000})
        said = [t4.what(e) for e in talk.lines()]
        self.assertEqual(said[-3:], ["c result success", "c system session_state_changed", "b context"])
        # The daemon's own question: neither it nor its answer is in the log.
        self.assertEqual([e for e in said if "get_context_usage" in e], [])
        self.assertEqual([e for e in talk.lines() if e["d"].get("type") == "control_response" and "maxTokens" in str(e["d"])], [])

    def test_a_turn_that_ends_as_claude_code_is_ended_is_in_the_log_all_the_same(self):
        talk = t4.Talk("d6p1b")
        d, claude = talk.d, talk.claude
        talk.begins()
        talk.answers()
        d.shut = claude  # its input was closed: nothing can be asked of it any more
        asked = len(claude.asked("get_context_usage"))
        talk.ends()
        self.assertEqual(([t4.what(e) for e in talk.lines()][-2:], len(claude.asked("get_context_usage")), tb.notes(d, "error")),
                         (["c result success", "c system session_state_changed"], asked, []))
        # (And how the turn ended is kept for a log that starts over, as ever.)
        self.assertEqual([line.get("type") for _, line, _ in d.turns], ["result"])


def taken_in(uuid, parent, source, text="and one more thing", **more):
    """A message the turn took in while it ran, as Claude Code 2.1.328 writes it into the
    session's file: an attachment under a number of its own, the sender's beside it."""
    return {"type": "attachment", "uuid": uuid, "parentUuid": parent, "sessionId": "s", "timestamp": "2026-11-19T13:38:30.548Z",
            "attachment": dict({"type": "queued_command", "prompt": [{"type": "text", "text": text}], "source_uuid": source,
                                "delivery_id": "dd8045eb", "commandMode": "prompt", "origin": {"kind": "human"}, "humanTurn": True}, **more)}


class AMessageTheTurnTookIn(unittest.TestCase):
    """A message handed over while a turn runs that the turn takes in (every Send now that
    Claude Code answers `delivering`) is in the session's file as an attachment with a
    number Claude Code made, and the number the pane sent it under beside it
    (attachment.source_uuid). The pane's row has the pane's number: asked to go back to
    before it, the daemon said for good "that message is not in the conversation's file
    yet" (4P3)."""

    def a_file(self, session):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        called = {"type": "assistant", "uuid": "a1", "parentUuid": "u1", "sessionId": "s",
                  "message": {"id": "msg_1", "role": "assistant", "content": [{"type": "tool_use", "id": "toolu_1", "name": "Bash", "input": {}}]}}
        answered = {"type": "user", "uuid": "r1", "parentUuid": "a1", "sessionId": "s",
                    "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_1", "content": "moved to the background"}]}}
        path = tb.transcript(session, cwd, [
            tb.said_by("user", "u1", None, "a long one"), called, answered,
            taken_in("minted-1", "r1", "sent-1"),
            tb.said_by("assistant", "a2", "minted-1", "five"),
            # (One from before Claude Code wrote the sender's number, and one of its own.)
            taken_in("minted-2", "a2", None, "an older one", origin=None),
            taken_in("minted-3", "minted-2", "sent-3", "a reminder", isMeta=True),
            tb.said_by("assistant", "a3", "minted-3", "done")])
        return cwd, path

    def test_it_is_found_by_the_number_the_pane_sent_it_under(self):
        _, path = self.a_file("sess-d6p3a")
        self.assertEqual((bridge.parent_of(path, "sent-1"), bridge.parent_of(path, "minted-1")), ("r1", "r1"))
        self.assertEqual(bridge.parent_of(path, "u1"), None)  # (the first: nothing is before it)
        self.assertIs(bridge.parent_of(path, "sent-9"), False)

    def test_read_back_its_row_has_the_panes_number_and_says_who_wrote_it(self):
        _, path = self.a_file("sess-d6p3b")
        entries, _ = bridge.read_history(path)
        self.assertEqual([(e["type"], e["uuid"]) for e in entries],
                         [("user", "u1"), ("assistant", "a1"), ("user", "r1"), ("user", "sent-1"), ("assistant", "a2"),
                          ("user", "minted-2"), ("assistant", "a3")])
        mine = entries[3]
        self.assertEqual((mine["message"], mine["origin"], mine["timestamp"]),
                         ({"role": "user", "content": [{"type": "text", "text": "and one more thing"}]}, {"kind": "human"}, "2026-11-19T13:38:30.548Z"))
        self.assertNotIn("origin", entries[5])

    def test_the_daemon_goes_back_to_before_it(self):
        cwd, _ = self.a_file("sess-d6p3c")
        d = tb.a_daemon("d6p3c", cwd=cwd, resume="sess-d6p3c")
        d.spawn(d.session_id)
        # The row a pane has of it live, and the one it has once the file was read back.
        self.assertEqual([e["d"]["uuid"] for e in tb.log_of(d) if e["k"] == "h"][3], "sent-1")
        self.assertEqual(d.handle({"op": "rewind", "uuid": "sent-1", "conversation": True}), {"ok": True})
        argv = d.started[-1].argv
        self.assertEqual((len(d.started), tb.flag(argv, "--resume"), tb.flag(argv, "--resume-session-at")), (2, "sess-d6p3c", "r1"))

    def test_what_the_log_has_behind_it_stands_behind_it_when_the_log_starts_over(self):
        # (Live the message is said again under the pane's number: a turn's end that
        # came after it is kept by that number, and had no row to stand behind.)
        cwd, _ = self.a_file("sess-d6p3d")
        d = tb.a_daemon("d6p3d", cwd=cwd, resume="sess-d6p3d")
        lines = []
        d.replay_history("sess-d6p3d", put=lambda kind, data, limit=None, t=None: lines.append((kind, data.get("uuid") or data.get("type"))),
                         after={"sent-1": [("c", {"type": "result", "uuid": "res-1"}, 5)]})
        self.assertEqual(lines[4:6], [("h", "sent-1"), ("c", "res-1")])


if __name__ == "__main__":
    unittest.main()
