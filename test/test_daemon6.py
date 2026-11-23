"""The daemon after the fourth pass of the reviews: a turn that is over while Claude Code
still says that it runs, the context's size asked at each turn's end, a message the turn
took in while it ran, agents' steps read back within bounds, what a conversation read back
from its file says as it said live.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import json
import os
import re
import tempfile
import threading
import time
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon4 as t4
import test_daemon5 as t5
import test_feat1 as f1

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
        self.assertFalse(bridge.should_reap(3600, d.state, d.pending, d.background, d.wakes.scheduled, time.time()))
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
        self.assertEqual(d.handle({"op": "user", "text": "and now?", "uuid": "next", "person": True}), {"ok": True})
        self.assertEqual([m.get("uuid") for m in claude.got if m.get("type") == "user"][-1], "next")
        self.assertEqual((d.turn, said_of(d)), (True, ("running", "running")))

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
        self.assertEqual([line.get("type") for _, line, _ in d.each], ["result"])

    def test_a_turns_end_does_not_wait_for_another_write_that_is_in_the_way(self):
        # (It is read by the thread that reads Claude Code, which must go on reading.)
        talk = t4.Talk("d6p1c")
        d, claude = talk.d, talk.claude
        talk.begins()
        talk.answers()
        asked = len(claude.asked("get_context_usage"))
        with mock.patch.object(bridge, "STUCK_S", 0.05), d.stdin_lock:
            talk.ends()
        self.assertEqual(([t4.what(e) for e in talk.lines()][-2:], len(claude.asked("get_context_usage")), d.sent.get("mc-1-%d" % d.rid)),
                         (["c result success", "c system session_state_changed"], asked, None))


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
        self.assertEqual(d.handle({"op": "rewind", "uuid": "sent-1", "conversation": True}), {"ok": True, "text": "and one more thing"})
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


def wrote(n, agent="aa11bb", size=0):
    """The nth message of an agent: a few words, or a call's long answer."""
    if not size:
        return f1.thought("%s-t%d" % (agent, n), "%s-t%d" % (agent, n - 1) if n else None, "thought %d" % n)
    return dict(f1.answer("%s-t%d" % (agent, n), "%s-t%d" % (agent, n - 1) if n else None, "toolu_%s_%d" % (agent, n), "x" * size), isSidechain=True)


def agent_lines(logged):
    return [e for e in logged if e.get("parent_tool_use_id")]


class AgentsStepsWithinBounds(unittest.TestCase):
    """What the agents of a conversation did is read back from their own files at every
    daemon's start and each time the log starts over, and it was most of the log: 11
    agents wrote 29.8 MB for a conversation of 0.09 MB (300 messages an agent, 16,000
    characters a string, every line of every file parsed). Now an agent's last sixty
    messages, cut short, from its file's end; each file once (4T2, 4S7)."""

    def test_an_agents_last_messages_are_logged_and_their_long_strings_cut_short(self):
        many = [wrote(n, size=20000 if n % 2 else 0) for n in range(300)]
        d, _path, logged = f1.picked_up("d6t2a", f1.CONVERSATION, {"aa11bb": many})
        steps = agent_lines(logged)
        self.assertEqual(([e["uuid"] for e in steps][0], [e["uuid"] for e in steps][-1], len(steps)),
                         ("aa11bb-t%d" % (300 - bridge.AGENT_STEPS), "aa11bb-t299", bridge.AGENT_STEPS))
        longest = max(len(e["message"]["content"][0].get("content") or "") for e in steps)
        self.assertLess(longest, bridge.AGENT_STRING + 60)
        self.assertGreater(longest, bridge.AGENT_STRING)  # (cut, and saying by how much)
        self.assertLess(sum(len(json.dumps(e)) for e in steps), 100000)
        # The conversation's own messages are cut where they always were.
        entries = list(f1.CONVERSATION)
        entries[3] = tb.said_by("assistant", "a2", "u2", "y" * 30000)
        _d, _path, logged = f1.picked_up("d6t2b", entries, {})
        self.assertGreater(len(logged[3]["message"]["content"][0]["text"]), 16000)

    def test_only_the_end_of_a_long_file_is_read(self):
        # (Counted in lines of Python run, not timed: test_bridge.py `steps`.)
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-d6t2c", cwd, f1.CONVERSATION)
        folder = os.path.splitext(path)[0]
        f1.agent_file(path, "short", [wrote(n, "short") for n in range(100)])
        f1.agent_file(path, "long", [wrote(n, "long") for n in range(6000)])
        short = tb.steps(lambda: bridge.agent_history(folder, "short", "toolu_1"))
        long = tb.steps(lambda: bridge.agent_history(folder, "long", "toolu_1"))
        self.assertLess(long, short * 1.5, "%d steps for 6000 lines, %d for 100" % (long, short))
        self.assertEqual([e["uuid"] for e in bridge.agent_history(folder, "long", "toolu_1")][-1], "long-t5999")
        # Of a file whose messages are large, no more than its end: fewer messages then.
        f1.agent_file(path, "large", [wrote(n, "large", size=3000) for n in range(100)])
        with mock.patch.object(bridge, "AGENT_TAIL", 20000):
            got = [e["uuid"] for e in bridge.agent_history(folder, "large", "toolu_1")]
        self.assertEqual((got[-1], 4 <= len(got) <= 6), ("large-t99", True), got)

    def test_what_is_not_a_message_does_not_count_among_the_last_ones(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-d6t2d", cwd, f1.CONVERSATION)
        lines = []
        for n in range(bridge.AGENT_STEPS + 5):
            lines += [wrote(n), {"type": "progress", "uuid": "p%d" % n}, {"type": "attachment", "uuid": "x%d" % n, "attachment": {"type": "note"}}]
        f1.agent_file(path, "aa11bb", lines)
        got = bridge.agent_history(os.path.splitext(path)[0], "aa11bb", "toolu_1")
        self.assertEqual(([e["uuid"] for e in got][0], len(got)), ("aa11bb-t5", bridge.AGENT_STEPS))

    def test_a_file_is_read_once_however_often_it_is_named(self):
        # An agent's file that says it started itself (each of its messages could): it
        # was read once, three hundred times and ninety thousand times, three deep.
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-d6s7b", cwd, f1.CONVERSATION)
        loop = f1.steps_of("aa11bb")
        for n in range(3):
            loop += [dict(f1.call("aa11bb-ic%d" % n, "aa11bb-a", "toolu_again%d" % n, description="Again", prompt="Again"), isSidechain=True),
                     dict(f1.answer("aa11bb-ir%d" % n, "aa11bb-ic%d" % n, "toolu_again%d" % n, "Again.", agentId="aa11bb"), isSidechain=True)]
        f1.agent_file(path, "aa11bb", loop)
        reads = []
        real = bridge.opened_read  # (17S2: an agent's file is opened by it, no longer by `open`)

        def opened(file, *how, **more):
            if str(file).endswith("agent-aa11bb.jsonl"):
                reads.append(file)
            return real(file, *how, **more)

        with mock.patch.object(bridge, "opened_read", opened):
            got = bridge.agent_history(os.path.splitext(path)[0], "aa11bb", "toolu_agent")
        self.assertEqual((len(reads), len(got)), (1, 10))

    def test_agents_that_start_agents_are_read_so_deep_and_no_deeper(self):
        def starting(agent, inner):
            return f1.steps_of(agent) + [
                dict(f1.call(agent + "-ic", agent + "-a", "toolu_in_" + inner, description="Dig", prompt="Dig"), isSidechain=True),
                dict(f1.answer(agent + "-ir", agent + "-ic", "toolu_in_" + inner, "Dug.", agentId=inner), isSidechain=True)]

        files = {"aa11bb": starting("aa11bb", "bb"), "bb": starting("bb", "cc"), "cc": starting("cc", "dd"), "dd": f1.steps_of("dd")}
        _d, _path, logged = f1.picked_up("d6t2e", f1.CONVERSATION, files)
        parents = [e["parent_tool_use_id"] for e in agent_lines(logged)]
        self.assertEqual(parents, ["toolu_agent"] * 6 + ["toolu_in_bb"] * 6 + ["toolu_in_cc"] * 6)
        self.assertEqual(bridge.AGENT_DEPTH, 3)

    def test_of_very_many_agents_the_last_ones_are_read_and_no_more_files_than_the_bound(self):
        entries = [tb.said_by("user", "u1", None, "Use agents")]
        files = {}
        for n in range(8):
            entries += [f1.call("c%d" % n, entries[-1]["uuid"], "toolu_%d" % n, description="Look", prompt="Look"),
                        f1.answer("r%d" % n, "c%d" % n, "toolu_%d" % n, "ok", agentId="ag%d" % n)]
            files["ag%d" % n] = f1.steps_of("ag%d" % n)
        with mock.patch.object(bridge, "AGENTS_READ", 5), mock.patch.object(bridge, "AGENTS_ALL", 3):
            _d, _path, logged = f1.picked_up("d6t2f", entries, files)
        # The newest first: when there are too many files, the oldest go unread.
        self.assertEqual(sorted({e["parent_tool_use_id"] for e in agent_lines(logged)}), ["toolu_5", "toolu_6", "toolu_7"])

    def test_the_log_does_not_start_over_for_what_was_read_back(self):
        # What a daemon reads back as it starts is what a log that starts over would
        # hold again: it is not what the log grew by. (The log began at nothing, so a
        # long conversation read back made it start over at the first rest, and every
        # pane read all of it twice.)
        d, _path, logged = f1.picked_up("d6t2g", f1.CONVERSATION, {"aa11bb": f1.steps_of("aa11bb")})
        read_back = sum(len(json.dumps(e)) for e in logged)
        self.assertGreater(read_back, 500)
        grown = d.log.size - d.log.began
        self.assertLess(grown, 1200)  # the daemon's few own lines around it
        self.assertGreater(d.log.began, read_back)
        # A conversation picked up later in the same daemon: what the log held before
        # it is what a start-over would drop, and counts.
        size = d.log.size
        d.started[-1].working = False
        self.assertEqual(d.handle({"op": "restart", "resume": True})["ok"], True)
        self.assertGreaterEqual(d.log.size - d.log.began, size)
        self.assertLess(d.log.size - d.log.began, size + 1500)  # (and the new start's own lines)

    def test_a_start_over_that_was_given_up_leaves_what_the_log_began_with(self):
        # (Something was written while the conversation was read: the log stays as it is.)
        talk = t4.Talk("d6t2h")
        d = talk.d
        talk.turn()
        d.log.began = 777
        with t4.quiet(), mock.patch.object(d.log, "again", return_value=False):
            self.assertFalse(d.log_over())
        self.assertEqual(d.log.began, 777)


class AnAgentWhoseCallWasNotReadBack(unittest.TestCase):
    """Of a long conversation the last six hundred entries are read back, of an agent its
    last sixty messages. Where the cut falls between a call that started an agent and
    the call's answer, the agent is known by the answer alone and its call has no row:
    its steps stood under the conversation's last answer, as if Claude had written
    them (4Q1). Such an agent's steps are not logged."""

    def test_an_agent_whose_call_fell_out_of_the_conversation_read_back(self):
        entries = [tb.said_by("user", "u1", None, "Use an agent"),
                   f1.call("a1", "u1", "toolu_agent", description="Look around", prompt="Look around")]
        for n in range(610):
            entries.append(tb.said_by("assistant", "f%d" % n, entries[-1]["uuid"], "filler"))
        entries += [f1.answer("u2", entries[-1]["uuid"], "toolu_agent", "Two files.", agentId="aa11bb", status="completed"),
                    f1.call("a2", "u2", "toolu_later", description="Again", prompt="Again"),
                    f1.answer("u3", "a2", "toolu_later", "Three.", agentId="cc22dd", status="completed")]
        _d, _path, logged = f1.picked_up("d6q1a", entries, {"aa11bb": f1.steps_of("aa11bb"), "cc22dd": f1.steps_of("cc22dd")})
        self.assertEqual((logged[0]["uuid"], len([e for e in logged if not e.get("parent_tool_use_id")])), ("history-cut", 601))
        self.assertEqual({e["parent_tool_use_id"] for e in agent_lines(logged)}, {"toolu_later"})

    def test_an_agents_own_agent_whose_call_is_not_among_its_last_messages(self):
        outer = [dict(f1.call("aa11bb-ic", None, "toolu_inner", description="Dig", prompt="Dig"), isSidechain=True)]
        outer += [wrote(n) for n in range(bridge.AGENT_STEPS)]
        outer += [dict(f1.answer("aa11bb-ir", outer[-1]["uuid"], "toolu_inner", "Dug.", agentId="cc22dd"), isSidechain=True)]
        _d, _path, logged = f1.picked_up("d6q1b", f1.CONVERSATION, {"aa11bb": outer, "cc22dd": f1.steps_of("cc22dd")})
        self.assertEqual({e["parent_tool_use_id"] for e in agent_lines(logged)}, {"toolu_agent"})


def after(said, line):
    """The lines of a log (in few words, see test_daemon4.what) from this one on."""
    return said[said.index(line):]


INTERRUPTED = "[Request interrupted by user]"


class WhatAConversationReadBackSaysAsItSaidLive(unittest.TestCase):
    """Two things a row said live and not once the conversation was read back from its
    file, at a daemon's start or when the log started over: how a "!" command ended
    ("exit 3", in red), and that a turn was cut for a message sent now and by no Stop of
    the person's. The file has neither: the daemon says each again behind the message
    it is about (4Q5)."""

    def a_command_of_the_persons(self, slot):
        talk = t4.Talk(slot)
        d = talk.d
        talk.turn()
        d.handle({"op": "bash", "command": "echo printed; exit 3", "uuid": "sh1"})
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells))
        done = tb.notes(d, "bash_done")[0]
        self.assertEqual((done["code"], done["stdout"]), (3, "printed\n"))
        # Claude Code keeps what it was told of the command in its file with the next turn.
        talk.begins()
        first = talk.file.pop()
        talk.file += [t4.entry("user", "sh1", "a1", "<bash-input>echo printed; exit 3</bash-input>"),
                      t4.entry("user", done["out"], "sh1", "<bash-stdout>printed\n</bash-stdout><bash-stderr></bash-stderr>")]
        talk.written(dict(first, parentUuid=done["out"]))
        talk.answers()
        talk.ends()
        return talk, done

    def test_how_a_command_of_the_persons_ended_is_said_again_when_the_log_starts_over(self):
        talk, done = self.a_command_of_the_persons("d6q5a")
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        lines = talk.lines()
        said = [t4.what(e) for e in lines]
        self.assertEqual(after(said, "h user " + done["out"])[:3], ["h user " + done["out"], "b bash_done sh1", "h user u2"])
        # How it ended, and not what it printed: the file has that.
        self.assertEqual(lines[said.index("b bash_done sh1")]["d"], {"type": "bash_done", "uuid": "sh1", "out": done["out"], "code": 3, "ms": done["ms"]})
        # And once more, as often as the log starts over.
        talk.turn()
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        self.assertEqual([t4.what(e) for e in talk.lines()].count("b bash_done sh1"), 1)

    def test_the_next_daemon_says_it_too(self):
        talk, done = self.a_command_of_the_persons("d6q5b")
        d = talk.d
        kept = [(uuid, line) for uuid, line, _ in bridge.each_in(d.log.path) if line.get("type") == "bash_done"]
        self.assertEqual(kept, [(done["out"], {"type": "bash_done", "uuid": "sh1", "out": done["out"], "code": 3, "ms": done["ms"]})])
        # (As a daemon's start reads it back.)
        d.each = bridge.each_in(d.log.path)
        lines = []
        d.replay_history(talk.session, put=lambda kind, data, limit=None, t=None: lines.append("%s %s" % (kind, data.get("type") if kind == "b" else data.get("uuid"))),
                         after=d.behind())
        self.assertEqual(after(lines, "h " + done["out"])[:2], ["h " + done["out"], "b bash_done"])

    def a_turn_cut(self, slot, send_now):
        talk = t4.Talk(slot)
        d, claude = talk.d, talk.claude
        talk.turn()
        talk.begins()
        talk.says({"type": "system", "subtype": "init", "session_id": talk.session, "model": "claude-x", "capabilities": [bridge.SENDS_NOW]})
        claude.deaf = True  # (the test says what Claude Code answers)
        d.handle({"op": "user", "text": "now this", "uuid": "t2", "person": True})
        d.handle({"op": "interrupt", "send_now": True, "message_uuid": "t2"} if send_now else {"op": "interrupt"})
        tb.answer_to(d, claude, "interrupt", {"still_queued": [], "send_now": "stopped"} if send_now else {})
        talk.says({"type": "user", "uuid": "int-1", "parent_tool_use_id": None, "message": {"role": "user", "content": [{"type": "text", "text": INTERRUPTED}]}})
        talk.written(t4.entry("user", "int-1", "u2", INTERRUPTED))
        talk.says({"type": "result", "subtype": "error_during_execution", "is_error": True, "uuid": "r-cut"},
                  lifecycle("t2", "cancelled"), {"type": "system", "subtype": "session_state_changed", "state": "idle"})
        return talk

    def test_a_turn_cut_for_a_message_sent_now_says_so_behind_its_interrupted_line(self):
        talk = self.a_turn_cut("d6q5c", send_now=True)
        d = talk.d
        said = [t4.what(e) for e in talk.lines()]
        self.assertEqual(after(said, "c user int-1")[:3], ["c user int-1", "b for_message int-1", "c result error_during_execution"])
        with t4.quiet():
            self.assertTrue(d.log_over())
        said = [t4.what(e) for e in talk.lines()]
        self.assertEqual(after(said, "h user int-1")[:3], ["h user int-1", "b for_message int-1", "c result error_during_execution"])
        # The next daemon reads it from this log, as it reads how the turns ended.
        self.assertEqual([(uuid, line) for uuid, line, _ in bridge.each_in(d.log.path) if line.get("type") == "for_message"],
                         [("int-1", {"type": "for_message", "uuid": "int-1"})])

    def test_a_stop_of_the_persons_says_nothing_of_a_message(self):
        talk = self.a_turn_cut("d6q5d", send_now=False)
        self.assertEqual(tb.notes(talk.d, "for_message"), [])
        # Nor does a turn that ended by itself after a Send now that cut nothing
        # (`delivering`), or one that begins after one that was cut.
        talk = self.a_turn_cut("d6q5e", send_now=True)
        talk.begins()
        talk.says({"type": "user", "uuid": "int-2", "parent_tool_use_id": None, "message": {"role": "user", "content": [{"type": "text", "text": INTERRUPTED}]}})
        self.assertEqual([note["uuid"] for note in tb.notes(talk.d, "for_message")], ["int-1"])

    def test_one_cut_names_one_line(self):
        d, claude = tb.running("d6q5f")
        d.cut_for = True
        for uuid in ("int-a", "int-b"):
            d.on_message({"type": "user", "uuid": uuid, "parent_tool_use_id": None, "message": {"role": "user", "content": [{"type": "text", "text": INTERRUPTED}]}})
        self.assertEqual([note["uuid"] for note in tb.notes(d, "for_message")], ["int-a"])


class WhatALogThatStartsOverKeeps(unittest.TestCase):
    """What becomes of each kind of line when the log starts over, where breaking the
    daemon's code a line at a time left every test passing (found before the lists of
    what is kept became one table, 4H4)."""

    def test_of_the_panes_requests_only_those_that_say_how_the_session_stands(self):
        # The model it chose stands (the box names it); a mode asked for, or a Stop,
        # is over once it was answered (the mode is said anew, as it is).
        talk = t4.Talk("d6h4a")
        d, claude = talk.d, talk.claude
        talk.turn()
        d.handle({"op": "control", "request": {"subtype": "set_permission_mode", "mode": "plan"}})
        tb.answer_to(d, claude, "set_permission_mode", {"mode": "plan"})
        d.handle({"op": "control", "request": {"subtype": "set_model", "model": "haiku"}})
        tb.answer_to(d, claude, "set_model", {"model": "claude-haiku"})
        claude.deaf = True
        d.handle({"op": "interrupt"})
        tb.answer_to(d, claude, "interrupt", {})
        talk.says({"type": "system", "subtype": "session_state_changed", "state": "idle"})
        with t4.quiet():
            self.assertTrue(d.log_over())
        asked = [e["d"]["request"]["subtype"] for e in talk.lines() if e["k"] == "u" and e["d"].get("type") == "control_request"]
        self.assertEqual(asked, ["initialize", "set_model"])
        answers = [e["d"]["response"]["request_id"] for e in talk.lines() if e["d"].get("type") == "control_response"]
        self.assertEqual(len(answers), 2)

    def test_the_goal_and_a_limit_that_names_no_window_are_two_subjects(self):
        talk = t4.Talk("d6h4b")
        d = talk.d
        talk.turn()
        limit = {"type": "rate_limit_event", "rate_limit_info": {"status": "allowed_warning", "utilization": 0.9}}
        talk.says(limit, t5.GOAL)
        self.assertEqual([line["type"] for _, line, _ in d.topics], ["rate_limit_event", "active_goal"])
        # The last word on each takes the place of the one before, and of no other.
        talk.says(dict(limit, rate_limit_info={"status": "rejected"}), t5.LIMIT, dict(t5.GOAL, value=None))
        self.assertEqual([(line["type"], (line.get("rate_limit_info") or {}).get("status"), line.get("value", "-")) for _, line, _ in d.topics],
                         [("rate_limit_event", "rejected", "-"), ("rate_limit_event", "allowed_warning", "-"), ("active_goal", None, None)])

    def test_a_log_written_to_a_moment_ago_waits(self):
        # (Claude Code writes its session file a moment after it speaks.)
        talk = t4.Talk("d6h4e")
        d = talk.d
        talk.turn()
        d.log.written -= 60
        d.note("statusline", text="just now")
        self.assertFalse(d.log_over())
        d.log.written -= 60
        self.assertTrue(d.log_over())

    def test_a_suggestion_for_a_turn_that_has_ended_is_not_kept(self):
        talk = t4.Talk("d6h4f")
        d = talk.d
        talk.turn()
        talk.says({"type": "prompt_suggestion", "suggestion": "ask a second"})
        talk.turn()
        with t4.quiet():
            self.assertTrue(d.log_over())
        self.assertEqual([e for e in talk.lines() if e["d"].get("type") == "prompt_suggestion"], [])

    def test_an_answer_that_comes_late_to_the_claude_code_before_is_not_this_ones(self):
        talk = t4.Talk("d6h4g")
        d, old = talk.d, talk.claude
        talk.turn()
        d.handle({"op": "control", "request": {"subtype": "set_model", "model": "haiku"}})
        late = old.asked("set_model")[-1]["request_id"]
        old.working = False
        self.assertEqual(d.handle({"op": "restart", "resume": True})["ok"], True)
        # (Its answer, written by the reader of the one before as that one ended.)
        d.log.append("c", {"type": "control_response", "response": {"subtype": "success", "request_id": late, "response": {"model": "claude-haiku"}}})
        self.assertEqual([name for name in d.log.stands if "set_model" in name], [])

    def test_a_note_of_the_daemons_that_a_crash_left_half_written_is_passed_over(self):
        log = os.path.join(tempfile.mkdtemp(prefix="mc-test-log-"), "events.jsonl")
        with open(log, "wb") as f:
            f.write(b'{"s":1,"t":1,"k":"b","d":{"out":"half","code":1,"type":"bash_done"')  # (its end is missing)
            f.write(b'\n{"s":2,"t":2,"k":"b","d":{"uuid":"x","out":"y","code":1,"ms":2,"type":"bash_done"}}\n')
            f.write(b'{"s":3,"t":3,"k":"b","d":{"out":"half","type":"bash_done","stdout":"it printed')
        self.assertEqual(bridge.each_in(log), [("y", {"uuid": "x", "out": "y", "code": 1, "ms": 2, "type": "bash_done"}, 2)])
        # And a line of Claude Code's, where it is the log's first.
        with open(log, "wb") as f:
            f.write(b'{"s":1,"t":1,"k":"c","d":{"type":"result","uuid":"half\n')
            f.write(b'{"s":2,"t":2,"k":"h","d":{"type":"user","uuid":"u1"}}\n{"s":3,"t":3,"k":"c","d":{"type":"result","uuid":"r1"}}\n')
        self.assertEqual(bridge.each_in(log), [("u1", {"type": "result", "uuid": "r1"}, 3)])

    def test_what_stands_behind_a_message_comes_in_the_order_it_was_said(self):
        # (A word on the limits is kept apart from how the turns ended.)
        talk = t4.Talk("d6h4h")
        d = talk.d
        talk.begins()
        talk.answers()
        talk.says(t5.LIMIT)
        time.sleep(0.01)
        talk.ends()
        with t4.quiet():
            self.assertTrue(d.log_over())
        said = [t4.what(e) for e in talk.lines()]
        self.assertEqual(after(said, "h assistant a1")[:3], ["h assistant a1", "c rate_limit_event", "c result success"])

    def test_how_the_turns_ended_is_kept_for_the_last_six_hundred(self):
        d, claude = tb.running("d6h4i")
        for n in range(620):
            d.on_message({"type": "result", "subtype": "success", "uuid": "r%d" % n})
        self.assertEqual((len(d.each), d.each[0][1]["uuid"]), (600, "r20"))
        # A note about a message is one of them.
        d.cut_for = True
        d.on_message({"type": "user", "uuid": "int-1", "parent_tool_use_id": None, "message": {"role": "user", "content": [{"type": "text", "text": INTERRUPTED}]}})
        self.assertEqual((len(d.each), d.each[0][1]["uuid"], d.each[-1][1]["type"]), (600, "r21", "for_message"))

    def test_no_mode_is_said_where_none_is_known_and_the_slots_file_has_the_new_logs_size(self):
        talk = t4.Talk("d6h4o")
        d = talk.d
        talk.turn()
        d.mode = None
        with t4.quiet():
            self.assertTrue(d.log_over())
        self.assertEqual([e["d"] for e in talk.lines() if e["d"].get("subtype") == "status"], [])
        meta = bridge.read_json(os.path.join(d.dir, "meta.json"))
        self.assertEqual((meta["size"], meta["seq"]), (d.log.size, d.log.seq))

    def test_a_conversation_whose_file_is_gone_says_so_and_nothing_more(self):
        d, claude = tb.running("d6h4j")
        lines = []
        d.replay_history("sess-nowhere", put=lambda kind, data, limit=None, t=None: lines.append((kind, data)))
        self.assertEqual(lines, [("b", {"type": "history", "session_id": "sess-nowhere", "found": False, "count": 0})])


class WhatIsReadBackBesideTheMessages(unittest.TestCase):
    """The conversation's title, and a workflow's run from the file beside the
    session's: read back with the messages, and no test read either."""

    def read_back(self, slot, more):
        d, claude = tb.running(slot)
        asked = t4.entry("user", "u1", None, "review it")
        path = tb.transcript("sess-" + slot, d.cwd, [asked] + more)
        lines = []
        d.replay_history("sess-" + slot, put=lambda kind, data, limit=None, t=None: lines.append((kind, data)))
        return d, path, lines

    def test_the_title_the_person_gave_comes_before_the_one_claude_code_made(self):
        d, _, lines = self.read_back("d6h4k", [{"type": "ai-title", "aiTitle": "Made up"}])
        self.assertEqual((d.title, lines[-1][1]["title"]), ("Made up", "Made up"))
        d, _, lines = self.read_back("d6h4l", [{"type": "custom-title", "customTitle": "Mine"}, {"type": "ai-title", "aiTitle": "Made up"}])
        self.assertEqual((d.title, lines[-1][1]["type"], lines[-1][1]["title"]), ("Mine", "history_end", "Mine"))
        # A file that has none leaves the title as it is.
        d, _, lines = self.read_back("d6h4m", [])
        self.assertEqual((d.title, lines[-1][1]["title"]), (None, None))
        d.title = "As it was"
        d.replay_history("sess-d6h4m", put=lambda *a, **k: None)
        self.assertEqual(d.title, "As it was")

    def test_a_workflows_run_is_told_from_the_file_beside_the_sessions(self):
        ran = dict(t4.entry("user", "w-out", "u1", ""), toolUseResult={"taskType": "local_workflow", "taskId": "wf1", "runId": "run-1"})
        ran["message"]["content"] = [{"type": "tool_result", "tool_use_id": "toolu_w", "content": "started"}]
        d, path, lines = self.read_back("d6h4n", [ran])
        self.assertEqual([data.get("subtype") for kind, data in lines if kind == "c"], [])  # (no file of the run: nothing)
        folder = os.path.join(os.path.splitext(path)[0], "workflows")
        os.makedirs(folder)
        with open(os.path.join(folder, "run-1.json"), "w") as f:
            # (A row as Claude Code writes one: this was {"type": "phase"}, a kind no run
            # has, and it went through. What a run's file tells besides: test_wf15.py.)
            json.dump({"workflowName": "review", "summary": "Reviews the diff", "status": "completed",
                       "workflowProgress": [{"type": "workflow_phase", "index": 1, "title": "Read"}, {"type": "phase", "title": "No such row"}]}, f)
        lines.clear()
        d.replay_history("sess-d6h4n", put=lambda kind, data, limit=None, t=None: lines.append((kind, data)))
        told = [data for kind, data in lines if kind == "c"]
        self.assertEqual([(one["subtype"], one["task_id"], one["tool_use_id"]) for one in told],
                         [("task_started", "wf1", "toolu_w"), ("task_progress", "wf1", "toolu_w"), ("task_updated", "wf1", "toolu_w"),
                          ("task_notification", "wf1", "toolu_w")])
        self.assertEqual((told[0]["workflow_name"], told[1]["workflow_progress"], told[2]["patch"], told[3]["status"]),
                         ("review", [{"type": "workflow_phase", "index": 1, "title": "Read"}], {"status": "completed"}, "completed"))


PROTOCOL =os.path.join(tb.HERE, "..", "ref", "protocol")
# Messages that carry no session id in the protocol's schemas, and are messages all the same.
WITHOUT_AN_ENVELOPE = ("user", "control_request", "control_response", "control_cancel_request", "keep_alive", "transcript_mirror")


def schemas(family):
    """The names the protocol's schemas have in one family (ref/protocol/<family>.<name>.txt), with each one's text."""
    found = {}
    for name in os.listdir(PROTOCOL):
        if name.startswith(family + ".") and name.endswith(".txt"):
            with open(os.path.join(PROTOCOL, name), encoding="utf-8") as f:
                found[name[len(family) + 1:-len(".txt")]] = f.read()
    return found


def messages_of_the_protocol():
    """Every kind of message Claude Code may write, as the table names kinds: each system
    subtype, and each type that is a whole message (it carries the session's id, or is
    one of the few that go without)."""
    return {"c system " + sub for sub in schemas("system")} | \
           {"c " + name for name, text in schemas("type").items() if "session_id:" in text or name in WITHOUT_AN_ENVELOPE}


def lines_of_the_daemon():
    """Every kind of line the daemon writes of its own, and of what the pane sent: read from its source."""
    with open(os.path.join(tb.MOD, "bridge.py"), encoding="utf-8") as f:
        source = f.read()
    own = set(re.findall(r'\bnote\("(\w+)"', source)) | set(re.findall(r'put\("b", \{"type": "(\w+)"', source))
    sent = set(re.findall(r'log\.append\("u", \{"type": "(\w+)"', source))
    return {"b " + kind for kind in own} | {"u " + kind for kind in sent}


class EveryKindOfLineIsNamed(unittest.TestCase):
    """What becomes of a log line when the log starts over is said in one table, by the
    line's kind (bridge.KEPT). There were three lists and some lines written by hand, and
    a kind that nobody had put in any was lost without a word: the usage limits and the
    goal, then "Model changed" and the hooks' warnings. Every message of the protocol
    and every line of the daemon's own is held against the table here: a new one fails
    until somebody has said what becomes of it (4H4)."""

    WAYS = ("LAST", "ANSWER", "EACH", "TOPIC", "NOW", "FILE", "OVER")

    def test_every_message_of_the_protocol_is_named(self):
        protocol = messages_of_the_protocol()
        self.assertGreater(len(protocol), 95)  # (69 system subtypes and some thirty types)
        self.assertEqual(sorted(protocol - set(bridge.KEPT)), [])

    def test_every_line_of_the_daemons_own_is_named(self):
        own = lines_of_the_daemon()
        self.assertTrue({"b spawn", "b bash_done", "b bridge", "u user", "u control_request"} <= own, sorted(own))
        self.assertEqual(sorted(own - set(bridge.KEPT)), [])

    def test_nothing_is_named_that_is_no_kind_of_line(self):
        requests = {"u control_request " + sub for sub in schemas("control")}
        types = {"c " + name for name in schemas("type")}
        known = messages_of_the_protocol() | lines_of_the_daemon() | requests | types
        self.assertEqual(sorted(set(bridge.KEPT) - known), [])

    def test_each_goes_one_of_the_seven_ways(self):
        ways = {getattr(bridge, name) for name in self.WAYS}
        self.assertEqual(len(ways), 7)
        for kind, how in bridge.KEPT.items():
            self.assertIn(how({}) if callable(how) else how, ways, kind)

    def test_a_line_is_known_by_whose_it_is_its_type_and_what_tells_its_kind_apart(self):
        named = [bridge.kept(kind, d) for kind, d in (
            ("b", {"type": "spawn"}), ("c", {"type": "system", "subtype": "init"}), ("c", {"type": "result", "subtype": "success"}),
            ("u", {"type": "control_request", "request": {"subtype": "set_model"}}),
            ("u", {"type": "control_request", "request": {"subtype": "interrupt"}}),
            ("c", {"type": "system", "subtype": "ui_status", "plugin": "word-count"}),
            ("c", {"type": "rate_limit_event", "rate_limit_info": {"rateLimitType": "five_hour"}}),
            ("c", {"type": "system", "subtype": "hook_response", "outcome": "error"}),
            ("c", {"type": "system", "subtype": "hook_response", "outcome": "success"}),
            ("c", {"type": "system", "subtype": "one_that_is_new"}), ("c", {"type": "one_that_is_new"}), ("b", {"type": "result"}))]
        self.assertEqual(named, [
            (bridge.LAST, "b spawn"), (bridge.LAST, "c system init"), (bridge.EACH, "c result"),
            (bridge.LAST, "u control_request set_model"), (bridge.OVER, "u control_request"),
            (bridge.LAST, "c system ui_status word-count"), (bridge.TOPIC, "c rate_limit_event five_hour"),
            (bridge.EACH, "c system hook_response"), (bridge.OVER, "c system hook_response"),
            # One that nobody has named is of the moment.
            (bridge.OVER, "c system one_that_is_new"), (bridge.OVER, "c one_that_is_new"), (bridge.OVER, "b result")])

    def test_a_log_that_started_over_holds_what_the_table_says_and_nothing_of_the_moment(self):
        talk = t5.course("d6h4d")
        d = talk.d
        d.handle({"op": "control", "request": {"subtype": "set_permission_mode", "mode": "plan"}})
        tb.answer_to(d, talk.claude, "set_permission_mode", {"mode": "plan"})
        talk.says({"type": "system", "subtype": "status", "status": None, "permissionMode": "plan"})
        with t4.quiet():
            self.assertTrue(d.log_over())
        tb.answer_to(d, talk.claude, "get_context_usage", {"totalTokens": 1234, "maxTokens": 200000})
        after = [e for e in talk.lines() if e["k"] != "h"]
        ways = {}
        for e in after:
            how, name = bridge.kept(e["k"], e["d"])
            ways.setdefault(how, set()).add(bridge.kind_of(e["k"], e["d"]))
        self.assertNotIn(bridge.OVER, ways)
        # What the daemon says anew, as it is now: all of it, written by hand in log_over.
        self.assertEqual(ways[bridge.NOW], {kind for kind, how in bridge.KEPT.items() if how == bridge.NOW})
        self.assertEqual(ways[bridge.TOPIC], {"c rate_limit_event", "c active_goal"})
        self.assertEqual(ways[bridge.EACH], {"c result"})
        self.assertEqual(ways[bridge.ANSWER], {"c control_response"})
        self.assertTrue({"b spawn", "b settings", "b branch", "u control_request initialize", "c system init", "c system ui_status"} <= ways[bridge.LAST])
        self.assertEqual(ways[bridge.FILE], {"b history_begin", "b history_end"})


if __name__ == "__main__":
    unittest.main()
