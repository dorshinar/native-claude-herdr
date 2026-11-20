"""The daemon after what the fourth pass's fixers found and left: an agent's steps read on
demand, a detached call's late result, a schedule that ended, the folder and the rows a log
that starts over keeps, the files of a message a turn took in, the context asked at a turn
of Claude's, a file's name with a blank, a "!" line that wakes Claude Code, a turn's cost
read back as it was said, the sender's words.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import io
import json
import os
import re
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stdout
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon4 as t4
import test_daemon5 as t5
import test_daemon6 as t6
import test_feat1 as f1

bridge = tb.bridge
send = tb.send


def asked(case, d, claude, cmd, subtype):
    """The command on a thread of its own, once Claude Code has its question; answers a
    function that waits for the command's reply."""
    before = len(claude.asked(subtype))
    reply = tb.apart(lambda: d.handle(cmd))
    case.assertTrue(tb.until(lambda: len(claude.asked(subtype)) > before))
    return lambda: reply()[0]


class AFileWithABlankInItsName(unittest.TestCase):
    """A file attached to a message is named to Claude Code as a mention. Bare, a name
    with a blank in it is two mentions, and the first names no file (4E1)."""

    def test_it_is_written_as_one_mention(self):
        d, _ = tb.running("d7e1a")
        frame = d.user_frame({"text": "look", "files": ["/w/a.txt", "/w/my notes.md", "/w/tab\there.md"]})
        self.assertEqual(frame["message"]["content"][-1]["text"], 'look\n\n@/w/a.txt\n@"/w/my notes.md"\n@"/w/tab\there.md"')
        # Files alone are a message too.
        frame = d.user_frame({"files": ["/w/my notes.md"]})
        self.assertEqual(frame["message"]["content"], [{"type": "text", "text": '@"/w/my notes.md"'}])


class TheSendersWords(unittest.TestCase):
    """What send.py says when there is no daemon, or none that answers, is shown in the
    pane: in the pane's word for the daemon, "the pane's helper" (4D7)."""

    def sent(self, *argv):
        out = io.StringIO()
        with redirect_stdout(out):
            code = send.main(list(argv))
        return code, json.loads(out.getvalue())

    def test_no_daemon_is_said_in_the_panes_words_and_still_as_dead(self):
        tb.a_slot("d7d7a")
        code, reply = self.sent("d7d7a", "e30=")
        self.assertEqual((code, reply["ok"], reply["dead"]), (0, False, True))
        self.assertTrue(reply["error"].startswith("the pane's helper is not running: "), reply["error"])

    def test_so_is_one_that_does_not_answer(self):
        with tb.Served("d7d7b") as d:
            with mock.patch.object(d, "handle", lambda cmd: time.sleep(0.5) or {"ok": True}), mock.patch.object(send, "socket", t5.Hasty(send.socket)):
                _, reply = self.sent("d7d7b", "eyJvcCI6InN0YXR1cyJ9")  # {"op":"status"}
        self.assertTrue(reply["error"].startswith("the pane's helper did not answer: "), reply["error"])
        self.assertNotIn("dead", reply)

    def test_nothing_it_says_names_the_bridge_or_a_daemon(self):
        with open(os.path.join(tb.MOD, "send.py"), encoding="utf-8") as f:
            said = re.findall(r'\bsay\("([^"]*)"', f.read())
        self.assertGreaterEqual(len(said), 4)
        self.assertEqual([text for text in said if re.search(r"bridge|daemon", text)], [])


class TheNamesTestsGiveTheirProcesses(unittest.TestCase):
    """The daemon looks for whoever holds a conversation among all of this user's
    processes: a test that starts a process under a session's name every run of the
    suite uses finds another run's process (two worktrees at once), or has its own
    ended by it (4D9)."""

    def test_a_process_that_stands_for_a_claude_code_names_a_session_of_this_run(self):
        found = {}
        for name in sorted(os.listdir(tb.HERE)):
            if name.startswith("test_") and name.endswith(".py"):
                with open(os.path.join(tb.HERE, name), encoding="utf-8") as f:
                    literal = re.findall(r'a_process\([^)\n]*"--resume",\s*"([^"]*)"', f.read())
                if literal:
                    found[name] = literal
        self.assertEqual(found, {})


class TheContextIsAskedAtATurnOfClaudes(unittest.TestCase):
    """How full the context is, is asked at a turn's end. A "!" line of the person's is
    told to Claude Code in two messages, and each makes a `result` of its own with no
    turn of Claude's in it (num_turns 0, seen with 2.1.328): two requests for nothing,
    at every command (4K5)."""

    def test_a_command_of_the_persons_asks_nothing(self):
        talk = t4.Talk("d7k5a")
        d, claude = talk.d, talk.claude
        talk.turn()
        before = len(claude.asked("get_context_usage"))
        for uuid, text in (("sh1", "<bash-input>echo hi</bash-input>"), ("sh1-out", "<bash-stdout>hi\n</bash-stdout><bash-stderr></bash-stderr>")):
            talk.says({"type": "system", "subtype": "session_state_changed", "state": "running"},
                      {"type": "system", "subtype": "init", "session_id": talk.session, "model": "claude-x", "permissionMode": "default"},
                      {"type": "user", "uuid": uuid, "parent_tool_use_id": None, "isReplay": True, "message": {"role": "user", "content": text}},
                      {"type": "result", "subtype": "success", "uuid": "r-" + uuid, "num_turns": 0, "duration_api_ms": 0, "total_cost_usd": 0.5})
        talk.says({"type": "system", "subtype": "session_state_changed", "state": "idle"})
        self.assertEqual(len(claude.asked("get_context_usage")), before)
        # (The command's two results are turns' ends all the same: rows, and rest.)
        self.assertEqual(([line.get("uuid") for _, line, _ in d.each][-2:], d.state), (["r-sh1", "r-sh1-out"], "idle"))
        talk.turn()
        self.assertEqual(len(claude.asked("get_context_usage")), before + 1)

    def test_a_compaction_is_no_turn_of_claudes_and_asks_all_the_same(self):
        # (/compact ends with a `result` of no turn, and the context is another after it.)
        talk = t4.Talk("d7k5b")
        d, claude = talk.d, talk.claude
        talk.turn()
        before = len(claude.asked("get_context_usage"))
        talk.says({"type": "system", "subtype": "status", "status": "compacting"},
                  {"type": "system", "subtype": "compact_boundary", "uuid": "cb1", "compact_metadata": {"trigger": "manual", "pre_tokens": 24000}},
                  {"type": "result", "subtype": "success", "uuid": "r-compact", "num_turns": 0, "duration_api_ms": 0, "total_cost_usd": 0.6})
        self.assertEqual(len(claude.asked("get_context_usage")), before + 1)
        # Once: a command of the person's after it asks nothing again.
        talk.says({"type": "result", "subtype": "success", "uuid": "r-sh", "num_turns": 0, "duration_api_ms": 0, "total_cost_usd": 0.6})
        self.assertEqual(len(claude.asked("get_context_usage")), before + 1)


def checkpoint(message):
    """The file checkpoint Claude Code keeps where a turn begins, as it is in the session's file."""
    return {"type": "file-history-snapshot", "messageId": message, "isSnapshotUpdate": False,
            "snapshot": {"messageId": message, "trackedFileBackups": {}, "timestamp": "2026-11-19T15:20:11.584Z"}}


# What Claude Code 2.1.328 answers when it has no checkpoint for a message: an answer, not a refusal.
NO_CHECKPOINT = {"canRewind": False, "error": "No file checkpoint found for this message."}


class TheFilesOfAMessageATurnTookIn(unittest.TestCase):
    """Claude Code keeps a file checkpoint where a turn begins, and nowhere else. A
    message handed over while a turn ran and taken in by it has none: asked to put the
    files back to before it, Claude Code says "No file checkpoint found", under the
    number the pane sent the message under and under the one Claude Code made for it
    alike (seen with 2.1.328). The daemon says why, and which message has the checkpoint
    (4K4)."""

    def a_conversation(self, slot):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        called = {"type": "assistant", "uuid": "a1", "parentUuid": "u1", "sessionId": "s",
                  "message": {"id": "msg_1", "role": "assistant", "content": [{"type": "tool_use", "id": "toolu_1", "name": "Write", "input": {}}]}}
        answered = {"type": "user", "uuid": "r1", "parentUuid": "a1", "sessionId": "s",
                    "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_1", "content": "written"}]}}
        path = tb.transcript("sess-" + slot, cwd, [
            tb.said_by("user", "u0", None, "an earlier turn"), checkpoint("u0"), tb.said_by("assistant", "a0", "u0", "yes"),
            tb.said_by("user", "u1", "a0", "a long one"), checkpoint("u1"), called, answered,
            t6.taken_in("minted-1", "r1", "sent-1"),
            tb.said_by("assistant", "a2", "minted-1", "five"),
            tb.said_by("user", "u2", "a2", "and then"), checkpoint("u2"),
            tb.said_by("assistant", "a3", "u2", "done")])
        d = tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot)
        d.spawn(d.session_id)
        return d, d.started[-1], path

    def test_the_file_says_which_turn_took_a_message_in(self):
        _, _, path = self.a_conversation("d7k4a")
        self.assertEqual((bridge.turn_that_took_in(path, "sent-1"), bridge.turn_that_took_in(path, "minted-1")), ("u1", "u1"))
        # A message that began a turn, one of Claude's, one the file does not have.
        self.assertEqual([bridge.turn_that_took_in(path, uuid) for uuid in ("u1", "u2", "a2", "nowhere")], [None] * 4)

    def test_asked_which_files_would_change_the_answer_says_why_none_and_where_the_checkpoint_is(self):
        d, claude, _ = self.a_conversation("d7k4b")
        for uuid in ("sent-1", "minted-1"):
            reply = asked(self, d, claude, {"op": "rewind", "uuid": uuid, "dry": True}, "rewind_files")
            self.assertEqual(claude.asked("rewind_files")[-1]["request"], {"subtype": "rewind_files", "user_message_id": uuid, "dry_run": True})
            tb.answer_to(d, claude, "rewind_files", NO_CHECKPOINT)
            self.assertEqual(reply(), {"ok": True, "kept": {uuid: True}, "files": NO_CHECKPOINT, "files_error": bridge.TAKEN_IN, "began": "u1"}, uuid)
        self.assertIn("while Claude worked", bridge.TAKEN_IN)

    def test_a_message_that_began_a_turn_says_what_claude_code_said(self):
        d, claude, _ = self.a_conversation("d7k4c")
        reply = asked(self, d, claude, {"op": "rewind", "uuid": "u2", "dry": True}, "rewind_files")
        tb.answer_to(d, claude, "rewind_files", NO_CHECKPOINT)
        self.assertEqual(reply(), {"ok": True, "kept": {"u2": True}, "files": NO_CHECKPOINT, "files_error": NO_CHECKPOINT["error"]})
        # (And files that can go back are answered as ever.)
        files = {"canRewind": True, "filesChanged": ["a.py"], "insertions": 3, "deletions": 1}
        reply = asked(self, d, claude, {"op": "rewind", "uuid": "u2", "dry": True}, "rewind_files")
        tb.answer_to(d, claude, "rewind_files", files)
        self.assertEqual(reply(), {"ok": True, "kept": {"u2": True}, "files": files})

    def test_files_that_cannot_go_back_fail_the_rewind_and_the_conversation_stays(self):
        # (Claude Code's "no" is an answer: the conversation was rewound behind it,
        # with the files as they were.)
        d, claude, _ = self.a_conversation("d7k4d")
        for uuid, why in (("sent-1", bridge.TAKEN_IN), ("u2", NO_CHECKPOINT["error"])):
            reply = asked(self, d, claude, {"op": "rewind", "uuid": uuid, "code": True, "conversation": True}, "rewind_files")
            self.assertEqual(claude.asked("rewind_files")[-1]["request"]["dry_run"], False)
            tb.answer_to(d, claude, "rewind_files", NO_CHECKPOINT)
            self.assertEqual(reply(), {"ok": False, "error": why}, uuid)
            self.assertEqual((len(d.started), tb.notes(d, "reset")), (1, []), uuid)


class ACommandThatWakesClaudeCode(unittest.TestCase):
    """A "!" line sent to a daemon whose Claude Code has ended (it left by itself; the
    pane says the next message starts it again) ran, and Claude Code was never told:
    the row stood above the conversation, which the next message's start read back,
    and was gone. It wakes Claude Code as a message does, and stands after the
    conversation that is read back, where the person typed it (4E3)."""

    def a_conversation(self, slot, **opts):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-" + slot, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        return tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot, **opts)

    def order(self, d):
        return [e["d"]["type"] for e in tb.log_of(d) if e["d"].get("type") in ("reset", "history_end", "spawn", "bash", "bash_done", "error", "exit")]

    def test_its_row_stands_after_the_conversation_and_claude_code_is_told(self):
        d = self.a_conversation("d7e3a")
        d.spawn(d.session_id)
        d.started[-1].end(0)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        d.run_shell({"command": "echo now", "uuid": "sh1"})
        self.assertEqual(self.order(d), ["history_end", "spawn", "exit", "reset", "history_end", "spawn", "bash", "bash_done"])
        self.assertEqual((len(d.started), tb.notes(d, "reset")[-1]["reason"], tb.flag(d.started[-1].argv, "--resume")), (2, "wake", "sess-d7e3a"))
        self.assertEqual([m["message"]["content"][:12] for m in d.started[-1].got if m.get("type") == "user"], ["<bash-input>", "<bash-stdout"])

    def test_two_at_once_start_one_claude_code(self):
        d = self.a_conversation("d7e3b")
        d.spawn(d.session_id)
        d.started[-1].end(0)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        tb.apart(lambda: d.run_shell({"command": "echo one", "uuid": "sh1"}), lambda: d.run_shell({"command": "echo two", "uuid": "sh2"}))()
        self.assertEqual((len(d.started), len(tb.notes(d, "bash_done")), tb.notes(d, "error")), (2, 2, []))

    def test_a_folder_nobody_trusted_starts_nothing(self):
        # (Nor does the command run there: a message would not be taken. See test_daemon8, 4V4.)
        d = self.a_conversation("d7e3c", trusted=False)
        d.spawn(d.session_id)
        self.assertEqual((d.state, d.wants_trust), ("stopped", "sess-d7e3c"))
        d.run_shell({"command": "echo now", "uuid": "sh1"})
        self.assertEqual((d.started, [kind for kind in self.order(d) if kind.startswith("bash")], d.wants_trust), ([], [], "sess-d7e3c"))

    def test_a_claude_code_that_runs_is_not_started_again(self):
        d = self.a_conversation("d7e3d")
        d.spawn(d.session_id)
        d.run_shell({"command": "echo now", "uuid": "sh1"})
        self.assertEqual((len(d.started), tb.notes(d, "reset")), (1, []))


def call(name, tool_id, **given):
    """A message of Claude's that makes one call."""
    return {"type": "assistant", "uuid": "c-" + tool_id, "parent_tool_use_id": None,
            "message": {"id": "msg-" + tool_id, "role": "assistant", "model": "claude-x", "content": [{"type": "tool_use", "id": tool_id, "name": name, "input": given}]}}


def answered(tool_id, result, text="ok"):
    """The call's answer as Claude Code says it on the wire: its words for Claude, and what the tool gave."""
    return {"type": "user", "uuid": "r-" + tool_id, "parent_tool_use_id": None, "tool_use_result": result,
            "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": tool_id, "content": text}]}}


def woke(source, **more):
    return dict({"type": "command_lifecycle", "command_uuid": "w-%s" % len(more), "state": "started", "wakeup_source": source}, **more)


class ASessionThatWakesByItself(unittest.TestCase):
    """A session with a loop or a schedule wakes by itself, and those live in Claude
    Code's process: its daemon is not put to sleep after half an hour, and no newer
    build replaces it. The daemon only ever set that: after "End loop", or a schedule
    that had ended, it stayed for a day unread and was never replaced. What the wire
    says (2.1.328): the answer to ScheduleWakeup names the time of the next wake-up
    (`scheduledFor`), or says `stopped`; the wake-up itself says the time it was set
    for (`command_lifecycle`, `scheduled_for`); the answers to CronCreate, CronDelete
    and CronList name the schedules that stand (4G3)."""

    def at_rest(self, d, slot):
        """Whether the daemon would be put to sleep after an hour unread, and whether a newer build replaces it."""
        reply, told = tb.Replace().ensure(slot + "-e", dict(d.meta(), file="/somewhere/bridge_0123.py"))
        return bridge.should_reap(3600, d.state, d.pending, d.background, d.wakes.scheduled), told == ["status", "stop"]

    def a_turn(self, talk, *said):
        talk.begins()
        talk.says(*said)
        talk.answers()
        talk.ends()

    def test_a_loop_holds_the_daemon_until_it_is_ended(self):
        talk = t4.Talk("d7g3a")
        d = talk.d
        talk.turn()
        self.assertEqual((d.wakes.scheduled, d.meta()["scheduled"], self.at_rest(d, "d7g3a")), (False, False, (True, True)))
        at = bridge.now_ms() + 71000
        self.a_turn(talk, call("ScheduleWakeup", "toolu_w1", delaySeconds=60, reason="again in a minute", prompt="/loop check"),
                    answered("toolu_w1", {"scheduledFor": at, "clampedDelaySeconds": 60, "wasClamped": False}))
        self.assertEqual((d.wakes.scheduled, d.meta()["scheduled"], self.at_rest(d, "d7g3a")), (True, True, (False, False)))
        # The wake-up comes, and its turn sets the next one.
        talk.says(woke("loop_wakeup", scheduled_for=at))
        later = at + 60000
        self.a_turn(talk, call("ScheduleWakeup", "toolu_w2", delaySeconds=60, reason="once more", prompt="/loop check"),
                    answered("toolu_w2", {"scheduledFor": later, "clampedDelaySeconds": 60, "wasClamped": False}))
        self.assertEqual((d.wakes.scheduled, self.at_rest(d, "d7g3a")), (True, (False, False)))
        # "End loop".
        talk.says(woke("loop_wakeup", scheduled_for=later))
        self.a_turn(talk, call("ScheduleWakeup", "toolu_w3", stop=True),
                    answered("toolu_w3", {"scheduledFor": 0, "clampedDelaySeconds": 0, "wasClamped": False, "stopped": True, "cancelledWakeups": 0}))
        self.assertEqual((d.wakes.scheduled, d.meta()["scheduled"], self.at_rest(d, "d7g3a")), (False, False, (True, True)))

    def test_a_wake_up_whose_turn_sets_no_other_was_the_loops_last(self):
        d, _ = tb.running("d7g3b")
        at = bridge.now_ms() + 71000
        d.on_message(call("ScheduleWakeup", "toolu_w1", delaySeconds=60))
        self.assertFalse(d.wakes.scheduled)  # (asked for, and not answered yet: Claude Code may refuse it)
        d.on_message(answered("toolu_w1", {"scheduledFor": at, "clampedDelaySeconds": 60, "wasClamped": False}))
        self.assertTrue(d.wakes.scheduled)
        d.on_message(woke("loop_wakeup", scheduled_for=at))
        self.assertFalse(d.wakes.scheduled)

    def test_a_wake_up_set_for_another_time_meanwhile_still_stands(self):
        # (While the first one waited in the queue a turn set a newer one: see the protocol's `scheduled_for`.)
        d, _ = tb.running("d7g3c")
        at = bridge.now_ms() + 71000
        for n, when in enumerate((at, at + 600000)):
            d.on_message(call("ScheduleWakeup", "toolu_w%d" % n, delaySeconds=60))
            d.on_message(answered("toolu_w%d" % n, {"scheduledFor": when, "clampedDelaySeconds": 60, "wasClamped": False}))
        d.on_message(woke("loop_wakeup", scheduled_for=at))
        self.assertTrue(d.wakes.scheduled)
        d.on_message(woke("loop_wakeup", scheduled_for=at + 600000))
        self.assertFalse(d.wakes.scheduled)

    def test_a_wake_up_that_does_not_come_is_not_waited_for_for_good(self):
        d, _ = tb.running("d7g3d")
        at = bridge.now_ms() + 71000
        d.on_message(call("ScheduleWakeup", "toolu_w1", delaySeconds=60))
        d.on_message(answered("toolu_w1", {"scheduledFor": at, "clampedDelaySeconds": 60, "wasClamped": False}))
        with mock.patch.object(bridge, "now_ms", lambda: at + bridge.WAKE_LATE_S * 1000 - 1000):
            self.assertTrue(d.wakes.scheduled)
        with mock.patch.object(bridge, "now_ms", lambda: at + bridge.WAKE_LATE_S * 1000 + 1000):
            self.assertEqual((d.wakes.scheduled, d.meta()["scheduled"]), (False, False))

    def test_a_call_that_scheduled_nothing_holds_nothing(self):
        d, _ = tb.running("d7g3e")
        # Refused (its answer is an error's words), or answered with no time.
        d.on_message(call("ScheduleWakeup", "toolu_w1", delaySeconds=5))
        d.on_message(answered("toolu_w1", "Error: ScheduleWakeup refused", text="<tool_use_error>refused</tool_use_error>"))
        d.on_message(call("ScheduleWakeup", "toolu_w2", delaySeconds=60))
        d.on_message(answered("toolu_w2", {"scheduledFor": 0, "clampedDelaySeconds": 0, "wasClamped": False}))
        d.on_message(call("CronCreate", "toolu_c1", cron="bad"))
        d.on_message(answered("toolu_c1", "Error: invalid cron"))
        # Another tool's answer that happens to have such members.
        d.on_message(call("Bash", "toolu_b1", command="echo"))
        d.on_message(answered("toolu_b1", {"scheduledFor": bridge.now_ms() + 71000, "id": "x", "recurring": True}))
        self.assertEqual((d.wakes.scheduled, d.wakes.until), (False, {}))

    def test_a_schedule_holds_the_daemon_until_it_is_cancelled(self):
        d, _ = tb.running("d7g3f")
        d.on_message(call("CronCreate", "toolu_c1", cron="*/5 * * * *", prompt="check"))
        d.on_message(answered("toolu_c1", {"id": "ab12cd34", "humanSchedule": "every 5 minutes", "recurring": True, "durable": False}))
        self.assertTrue(d.wakes.scheduled)
        # It comes, again and again.
        d.on_message(woke("schedule_wakeup"))
        self.assertTrue(d.wakes.scheduled)
        # Cancelling another one leaves it; cancelling it ends it.
        for n, (cron, still) in enumerate((("ffffffff", True), ("ab12cd34", False))):
            d.on_message(call("CronDelete", "toolu_d%d" % n, id=cron))
            d.on_message(answered("toolu_d%d" % n, {"id": cron}))
            self.assertEqual(d.wakes.scheduled, still, cron)

    def test_a_loop_ended_by_cancelling_its_wake_up_holds_nothing_more(self):
        # (5M4. The answer to a CronDelete that ended the loop's next wake-up says so,
        # `endedLoopWakeup`. Not heard, the daemon stayed "scheduled" until that time and
        # ten minutes: not put to sleep, not replaced by a newer build.)
        d, _ = tb.running("t8m4a")
        at = bridge.now_ms() + 71000
        d.on_message(call("ScheduleWakeup", "toolu_w1", delaySeconds=60))
        d.on_message(answered("toolu_w1", {"scheduledFor": at, "clampedDelaySeconds": 60, "wasClamped": False}))
        self.assertEqual((d.wakes.scheduled, self.at_rest(d, "t8m4a")), (True, (False, False)))
        # Cancelling a schedule that is not the loop's leaves the loop's wake-up.
        d.on_message(call("CronDelete", "toolu_d0", id="ffffffff"))
        d.on_message(answered("toolu_d0", {"id": "ffffffff"}))
        self.assertEqual((d.wakes.scheduled, sorted(d.wakes.until)), (True, ["loop"]))
        d.on_message(call("CronDelete", "toolu_d1", id="1c1c1c1c"))
        d.on_message(answered("toolu_d1", {"id": "1c1c1c1c", "endedLoopWakeup": True}))
        self.assertEqual((d.wakes.scheduled, d.wakes.until, d.meta()["scheduled"], self.at_rest(d, "t8m4a")), (False, {}, False, (True, True)))

    def test_a_schedule_for_one_time_is_over_once_it_came(self):
        d, _ = tb.running("d7g3g")
        at = bridge.now_ms() + 30000
        d.on_message(call("CronCreate", "toolu_c1", cron="30 14 28 2 *", prompt="remind me", recurring=False))
        d.on_message(answered("toolu_c1", {"id": "0a0a0a0a", "humanSchedule": "Feb 28 at 2:30pm", "recurring": False, "nextFireAt": at}))
        self.assertTrue(d.wakes.scheduled)
        with mock.patch.object(bridge, "now_ms", lambda: at + 500):
            d.on_message(woke("schedule_wakeup"))
            self.assertFalse(d.wakes.scheduled)

    def test_the_list_of_schedules_is_what_stands(self):
        d, _ = tb.running("d7g3h")
        d.on_message(call("CronCreate", "toolu_c1", cron="*/5 * * * *", prompt="check"))
        d.on_message(answered("toolu_c1", {"id": "ab12cd34", "humanSchedule": "every 5 minutes", "recurring": True}))
        d.on_message(call("CronList", "toolu_l1"))
        d.on_message(answered("toolu_l1", {"jobs": [{"id": "77777777", "cron": "0 9 * * *", "humanSchedule": "daily", "prompt": "p", "recurring": True}]}))
        self.assertEqual((d.wakes.scheduled, sorted(d.wakes.until)), (True, ["77777777"]))
        d.on_message(call("CronList", "toolu_l2"))
        d.on_message(answered("toolu_l2", {"jobs": []}))
        self.assertEqual((d.wakes.scheduled, d.wakes.until), (False, {}))

    def test_a_schedule_nobody_told_this_daemon_of_holds_nothing(self):
        # (One the folder's file keeps, made in another conversation, or the one word
        # about schedules that were missed. It was believed for a day from each time it
        # came; the conversation's own are known from its file: see test_daemon8, 4V2.)
        d, _ = tb.running("d7g3i")
        d.on_message(woke("schedule_wakeup"))
        self.assertFalse(d.wakes.scheduled)

    def test_a_new_claude_code_has_no_schedule(self):
        d, _ = tb.running("d7g3j")
        d.on_message(call("CronCreate", "toolu_c1", cron="*/5 * * * *", prompt="check"))
        d.on_message(answered("toolu_c1", {"id": "ab12cd34", "humanSchedule": "every 5 minutes", "recurring": True}))
        d.on_message(call("ScheduleWakeup", "toolu_w1", delaySeconds=60))
        d.started[-1].working = False
        self.assertEqual(d.handle({"op": "restart", "resume": False, "reason": "clear"})["ok"], True)
        self.assertEqual((d.wakes.scheduled, d.wakes.until, d.wakes.calls), (False, {}, {}))


class TheFolderWhenTheLogStartsOver(unittest.TestCase):
    """/cd and /add-dir are said in the log when they happen, and the next turn's `init`
    names the folder and the folders added. A log that started over before that turn
    held the last turn's `init` and the start's line, which name the folder as it was:
    the pane's header and "@" list were the old folder's. The daemon says both anew,
    as they are; the notes themselves stand behind their message, as rows (4K2)."""

    def folders(self, lines):
        """The lines of a log that say where the session works, from the conversation's end on."""
        said = [t4.what(e) for e in lines]
        rest = lines[said.index("b history_end"):]
        return [(e["d"]["type"], e["d"].get("subtype"), e["d"].get("cwd"), e["d"].get("dirs"), e["d"].get("again"))
                for e in rest if e["d"].get("type") in ("moved", "dirs", "spawn") or e["d"].get("subtype") == "init"]

    def test_a_change_of_folder_with_no_turn_since_is_said_as_it_is(self):
        talk = t4.Talk("d7k2a")
        d, was = talk.d, talk.d.cwd
        talk.turn()
        there = tempfile.mkdtemp(prefix="mc-test-there-")
        d.moved_to(there)
        with t4.quiet():
            self.assertTrue(d.log_over())
        lines = talk.lines()
        self.assertEqual(self.folders(lines), [("spawn", None, was, None, None), ("system", "init", was, None, None), ("moved", None, there, None, True)])
        # The note as it was said is a row behind the conversation's last message.
        said = [t4.what(e) for e in lines]
        self.assertEqual(said[said.index("h assistant a1"):said.index("b history_end")], ["h assistant a1", "c result success", "b moved"])
        self.assertEqual([e["d"] for e in lines if e["d"].get("type") == "moved"][0], {"type": "moved", "cwd": there})
        # The next turn's `init` names the folder: nothing is said anew after it, and the row stays.
        talk.turn()
        with t4.quiet():
            self.assertTrue(d.log_over())
        lines = talk.lines()
        self.assertEqual(self.folders(lines), [("spawn", None, was, None, None), ("system", "init", there, None, None)])
        self.assertEqual([t4.what(e) for e in lines].count("b moved"), 1)

    def test_a_folder_added_with_no_turn_since_is_said_as_it_is(self):
        talk = t4.Talk("d7k2b")
        d, claude = talk.d, talk.claude
        talk.turn()
        extra = tempfile.mkdtemp(prefix="mc-test-extra-")
        reply = asked(self, d, claude, {"op": "adddir", "path": extra}, "apply_flag_settings")
        tb.answer_to(d, claude, "apply_flag_settings", {})
        self.assertEqual(reply()["ok"], True)
        extra = os.path.realpath(extra)
        with t4.quiet():
            self.assertTrue(d.log_over())
        lines = talk.lines()
        self.assertEqual(self.folders(lines)[-1], ("dirs", None, None, [extra], True))
        self.assertEqual([e["d"] for e in lines if e["d"].get("type") == "dirs"][0], {"type": "dirs", "dirs": [extra], "added": extra})

    def test_the_next_daemon_reads_the_rows_and_not_what_was_said_anew(self):
        talk = t5.Course("d7k2c")
        d = talk.d
        talk.turn()
        there = tempfile.mkdtemp(prefix="mc-test-there-")
        d.moved_to(there)
        with t4.quiet():
            self.assertTrue(d.log_over())
        kept = [(uuid, line) for uuid, line, _ in bridge.each_in(d.log.path) if line.get("type") == "moved"]
        self.assertEqual(kept, [("a1", {"type": "moved", "cwd": there})])
        again = talk.again()
        self.assertEqual(t5.history(tb.log_of(again)), ["h user u1", "h assistant a1", "c result success", "b moved"])
        # (Its own start names the folder it starts in.)
        self.assertEqual(tb.notes(again, "spawn")[-1]["cwd"], there)

    def test_what_becomes_of_the_two_notes(self):
        for kind in ("moved", "dirs"):
            self.assertEqual((bridge.kept("b", {"type": kind})[0], bridge.kept("b", {"type": kind, "again": True})[0]), (bridge.EACH, bridge.NOW), kind)


def system(subtype, uuid, session, **more):
    return dict({"type": "system", "subtype": subtype, "uuid": uuid, "session_id": session}, **more)


class TheRowsALogThatStartsOverKeeps(unittest.TestCase):
    """What a log that starts over dropped, with one rule for each: what the person
    would miss when he scrolls back after a restart stands behind its message; what was
    only of the moment goes (4K3).
      kept, each behind its message: the daemon's own errors (a picture that could not
        be read, a command Claude Code was not told of), Claude Code's notes
        (`informational`), "Background agents were stopped", a retry after a permission;
      the last one, while its Claude Code runs: the warning that the instruction files
        are large (Claude Code says it once in its life);
      of the moment: a summary of tool calls (the calls are read back themselves), and
        the word of a start that found the conversation held elsewhere (the start that
        finds it so says it)."""

    KEPT_EACH = ["b error", "c system agents_killed", "c system informational", "c system permission_retry"]

    def a_turn_with_everything(self, slot):
        talk = t5.Course(slot)
        d = talk.d
        talk.begins()
        talk.says(system("instruction_size_warning", "w1", talk.session, total_chars=90000, total_limit_chars=40000, file_count=3),
                  system("informational", "i1", talk.session, content="A Stop hook kept Claude going", level="notice"),
                  system("permission_retry", "p1", talk.session, content="Retrying with ls", commands=["ls"]),
                  {"type": "tool_use_summary", "summary": "Read two files", "preceding_tool_use_ids": ["toolu_1"], "uuid": "s1", "session_id": talk.session})
        talk.answers()
        talk.says(system("agents_killed", "k1", talk.session))
        d.note("error", text="cannot read picture /x.png: gone")
        talk.ends()
        return talk

    def test_what_the_person_would_miss_stands_behind_its_message(self):
        talk = self.a_turn_with_everything("d7k3a")
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        said = t5.history(talk.lines())
        behind_u1, behind_a1 = said[1:said.index("h assistant a1")], said[said.index("h assistant a1") + 1:]
        self.assertEqual((said[0], sorted(behind_u1), sorted(behind_a1)),
                         ("h user u1", ["c system informational", "c system instruction_size_warning", "c system permission_retry"],
                          ["b error", "c result success", "c system agents_killed"]))
        self.assertEqual([e for e in talk.lines() if e["d"].get("type") == "tool_use_summary"], [])
        # Once, as often as the log starts over.
        talk.turn()
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        said = [t4.what(e) for e in talk.lines()]
        self.assertEqual([said.count(kind) for kind in self.KEPT_EACH + ["c system instruction_size_warning"]], [1] * 5)

    def test_the_next_daemon_says_them_too_and_leaves_the_warning_to_its_own_claude_code(self):
        talk = self.a_turn_with_everything("d7k3b")
        again = talk.again()
        said = t5.history(tb.log_of(again))
        self.assertEqual(sorted(said), sorted(["h user u1", "h assistant a1", "c result success"] + self.KEPT_EACH))
        self.assertEqual((said[0], said.index("c system informational") < said.index("h assistant a1") < said.index("b error")), ("h user u1", True))

    def test_a_note_the_sessions_file_has_itself_is_said_once(self):
        # (A terminal's conversation keeps Claude Code's notes in its file, under the same number.)
        talk = t4.Talk("d7k3c")
        talk.begins()
        note = system("informational", "i1", talk.session, content="A Stop hook kept Claude going", level="notice")
        talk.says(note)
        talk.written(dict(note, parentUuid="u1", timestamp="2026-11-19T09:00:00.000Z"))
        talk.answers()
        talk.file[-1] = dict(talk.file[-1], parentUuid="i1")  # (Claude's answer hangs on the note)
        tb.transcript(talk.session, talk.d.cwd, talk.file)
        talk.ends()
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        self.assertEqual([t4.what(e) for e in talk.lines() if e["d"].get("subtype") == "informational"], ["h system informational"])

    def test_a_warning_said_before_the_first_message_is_said_once(self):
        d, claude = tb.running("d7k3d")
        talk = t4.Talk("d7k3d", served=d)
        d.on_message(system("instruction_size_warning", "w1", talk.session, total_chars=90000, total_limit_chars=40000, file_count=1))
        talk.turn()
        with t4.quiet():
            self.assertTrue(d.log_over())
        said = [t4.what(e) for e in talk.lines()]
        self.assertEqual((said.count("c system instruction_size_warning"), said.index("c system instruction_size_warning") < said.index("h user u1")), (1, True))

    def test_the_word_of_a_start_that_found_the_conversation_held_elsewhere_is_of_the_moment(self):
        session = "sess-d7k3e-%d" % os.getpid()
        other = tb.a_process(*tb.CLAUDES, "--resume", session)
        self.addCleanup(other.wait)
        self.addCleanup(other.kill)
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript(session, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        d = tb.a_daemon("d7k3e", cwd=cwd, resume=session)
        self.assertIs(d.spawn(d.session_id), False)
        said = tb.notes(d, "error")
        self.assertEqual((len(said), "still works on this conversation" in said[0]["text"], bridge.kept("b", said[0])[0]), (1, True, bridge.OVER))
        self.assertEqual([line for _, line, _ in bridge.each_in(d.log.path)], [])
        # Any other error of the daemon's is a row that stays.
        self.assertEqual(bridge.kept("b", {"type": "error", "text": "cannot read picture"})[0], bridge.EACH)

    def test_the_table_says_so(self):
        ways = {name: bridge.KEPT[name] for name in ("c system informational", "c system agents_killed", "c system permission_retry",
                                                     "c system instruction_size_warning", "c tool_use_summary")}
        self.assertEqual(ways, {"c system informational": bridge.EACH, "c system agents_killed": bridge.EACH, "c system permission_retry": bridge.EACH,
                                "c system instruction_size_warning": bridge.TOPIC, "c tool_use_summary": bridge.OVER})


def results(lines):
    """The turns' ends a log has, each with what the session had cost by then and what the turn itself cost."""
    return [(e["d"]["uuid"], e["d"].get("total_cost_usd"), e["d"].get("turn_cost_usd")) for e in lines if e["d"].get("type") == "result"]


class WhatATurnCost(unittest.TestCase):
    """A turn's `result` names what the session has cost so far, and the pane took a
    turn's own cost for what that grew by since the last number it had: live, after a
    Claude Code was started again, since the session's file's last word (written as the
    one before left, with what it spent after its last turn: a title, a suggestion);
    read back, since the turn's end before. One turn read $0.198 live and $0.204 read
    back; in a conversation of more than six hundred entries the first turn read back
    cost what the whole conversation had. The daemon says what each turn cost when it
    ends, and that line is what is read back (4G4)."""

    def test_a_turns_end_says_what_the_turn_cost(self):
        talk = t5.Course("d7g4a")
        d = talk.d
        talk.turn()
        talk.turn()
        self.assertEqual(results(talk.lines()), [("r1", 0.5, 0.5), ("r2", 1.0, 0.5)])
        # A command of the person's between two turns costs nothing.
        talk.says({"type": "result", "subtype": "success", "uuid": "r-sh", "num_turns": 0, "total_cost_usd": 1.0})
        self.assertEqual(results(talk.lines())[-1], ("r-sh", 1.0, 0.0))
        # Claude Code leaves, and writes what the session cost into its file: more than
        # its last turn's end said. The one that picks the conversation up goes on from that.
        talk.file.append({"type": "cost-state", "sessionId": talk.session, "totalCostUSD": 1.2})
        tb.transcript(talk.session, d.cwd, talk.file)
        d = talk.again()
        tb.answer_to(d, talk.claude, "initialize", {"commands": [], "models": [], "session_state": "idle"})
        self.assertEqual((d.cost, tb.notes(d, "history_end")[-1]["cost"]), (1.2, 1.2))
        talk.begins()
        talk.answers()
        talk.says({"type": "result", "subtype": "success", "uuid": "r3", "num_turns": 1, "total_cost_usd": 1.5})
        talk.says({"type": "system", "subtype": "session_state_changed", "state": "idle"})
        self.assertEqual(results(tb.log_of(d)), [("r1", 0.5, 0.5), ("r2", 1.0, 0.5), ("r-sh", 1.0, 0.0), ("r3", 1.5, 0.3)])
        # Read back, each turn says what it said live; and the session has cost what
        # its last turn's end said, not what the file's older word says.
        with t4.quiet():
            self.assertTrue(d.log_over())
        self.assertEqual(results(tb.log_of(d)), [("r1", 0.5, 0.5), ("r2", 1.0, 0.5), ("r-sh", 1.0, 0.0), ("r3", 1.5, 0.3)])
        self.assertEqual((tb.notes(d, "history_end")[-1]["cost"], d.cost), (1.5, 1.5))

    def test_a_new_conversation_begins_at_nothing(self):
        talk = t4.Talk("d7g4b")
        d = talk.d
        talk.turn()
        self.assertEqual(d.cost, 0.5)
        talk.claude.working = False
        self.assertEqual(d.handle({"op": "restart", "resume": False, "reason": "clear"})["ok"], True)
        self.assertEqual(d.cost, 0.0)
        d.on_message({"type": "result", "subtype": "success", "uuid": "r-new", "num_turns": 1, "total_cost_usd": 0.25})
        self.assertEqual(results(tb.log_of(d))[-1], ("r-new", 0.25, 0.25))

    def test_a_turns_end_that_names_no_cost_or_none_that_counts(self):
        d, _ = tb.running("d7g4c")
        d.on_message({"type": "result", "subtype": "success", "uuid": "r1", "num_turns": 1, "total_cost_usd": 0.4})
        # A crashed turn's end may carry zeros: the next one counts from the last real word.
        d.on_message({"type": "result", "subtype": "error_during_execution", "uuid": "r2", "total_cost_usd": 0})
        d.on_message({"type": "result", "subtype": "success", "uuid": "r3"})
        d.on_message({"type": "result", "subtype": "success", "uuid": "r4", "num_turns": 1, "total_cost_usd": 0.5})
        self.assertEqual(results(tb.log_of(d)), [("r1", 0.4, 0.4), ("r2", 0, 0.0), ("r3", None, None), ("r4", 0.5, 0.1)])


LATER = ("<task-notification>\n<tool-use-id>toolu_search</tool-use-id>\n<task-type>tool_call</task-type>\n<status>completed</status>\n"
         "<summary>The WebSearch call finished; its result follows.</summary>\n<result>\nWeb search results for query: \"x\"\n</result>\n</task-notification>")


class ACallsLateResult(unittest.TestCase):
    """A call that steps aside for a message sent now (a web search: `detachedToolCall`)
    is answered at once with a note, and its result reaches Claude later as news of a
    task that names the call. Claude Code writes that into the session's file and sends
    nothing of it on the wire (seen with 2.1.328): live, the call's row never got its
    answer. The daemon reads it from the file as it grows, as it reads a Monitor's
    events (4G2)."""

    def watching(self, d):
        nap = bridge.time.sleep
        looks = []

        def short(seconds):
            if seconds >= 1:
                looks.append(seconds)
            nap(min(seconds, 0.005))

        patch = mock.patch.object(bridge.time, "sleep", short)
        patch.start()
        watcher = threading.Thread(target=d.watch_file, daemon=True)
        watcher.start()

        def over():
            d.stopping = True
            watcher.join(5)
            patch.stop()

        self.addCleanup(over)
        return lambda: len(looks) - 1

    def test_it_is_logged_when_the_file_has_it(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-d7g2a", cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        d = tb.a_daemon("d7g2a", cwd=cwd, resume="sess-d7g2a")
        d.spawn(d.session_id)
        looks = self.watching(d)
        self.assertTrue(tb.until(lambda: looks() >= 1))
        late = {"type": "user", "uuid": "late-1", "parentUuid": "a1", "origin": {"kind": "task-notification", "producer": "session-task"},
                "message": {"role": "user", "content": LATER}}
        # (A message of the person's that quotes one, and news of a task that ended, which the wire has itself.)
        quoted = {"type": "user", "uuid": "p1", "parentUuid": "a1", "message": {"role": "user", "content": "what is <task-type>tool_call</task-type> in a task-notification?"}}
        ended = {"type": "user", "uuid": "t1", "parentUuid": "a1", "origin": {"kind": "task-notification"},
                 "message": {"role": "user", "content": "<task-notification><task-id>b1</task-id><status>completed</status></task-notification>"}}
        with open(path, "a") as f:
            for e in (quoted, ended, late):
                f.write(json.dumps(e) + "\n")
        self.assertTrue(tb.until(lambda: [e for e in tb.log_of(d) if e["d"].get("from_file")], 3))
        self.assertTrue(tb.until(lambda: looks() >= 3))
        got = [e for e in tb.log_of(d) if e["d"].get("from_file")]
        self.assertEqual([(e["k"], e["d"]["type"], e["d"]["uuid"], e["d"]["message"]) for e in got],
                         [("c", "user", "late-1", {"role": "user", "content": LATER})])


def steps_of(path, agent, *more):
    """What `bridge.py steps` answers for an agent of the conversation in that file, as the pane runs it."""
    session = os.path.splitext(os.path.basename(path))[0]
    return t5.ran("steps", "--session", session, "--agent", agent, *more)


class AnAgentsStepsOnDemand(unittest.TestCase):
    """The log has a past agent's last sixty messages, cut short (4T2): the "Steps" of an
    agent that did more began in the middle. The pane asks for the pages before, of one
    agent at a time, with a short command: read from the agent's own file, back from its
    end or from where the page before began (4K1)."""

    def an_agent(self, session, count=150, agent="aa11bb", path=None, **how):
        path = path or tb.transcript(session, tempfile.mkdtemp(prefix="mc-test-cwd-"), f1.CONVERSATION)
        lines = [{"type": "user", "uuid": agent + "-p", "parentUuid": None, "isSidechain": True, "agentId": agent, "message": {"role": "user", "content": "Look around"}}]
        for n in range(count):
            lines += [t6.wrote(n, agent, **how), {"type": "progress", "uuid": "p%d" % n}, {"type": "api-request", "id": "r%d" % n, "params": {"said": '"type":"assistant"'}}]
        f1.agent_file(path, agent, lines)
        return path

    def test_page_by_page_from_the_files_end_to_its_first_message(self):
        path = self.an_agent("sess-d7k1a")
        last = steps_of(path, "aa11bb")
        self.assertEqual(([e["uuid"] for e in last["steps"]], sorted(last)), (["aa11bb-t%d" % n for n in range(90, 150)], ["before", "steps"]))
        self.assertIsInstance(last["before"], int)
        before = steps_of(path, "aa11bb", "--before", str(last["before"]))
        self.assertEqual([e["uuid"] for e in before["steps"]], ["aa11bb-t%d" % n for n in range(30, 90)])
        first = steps_of(path, "aa11bb", "--before", str(before["before"]))
        self.assertEqual(([e["uuid"] for e in first["steps"]], first["before"]), (["aa11bb-t%d" % n for n in range(30)], None))
        # A page that ends at the agent's first message says that nothing is before it.
        whole = self.an_agent("sess-d7k1a2", count=60)
        self.assertEqual((len(steps_of(whole, "aa11bb")["steps"]), steps_of(whole, "aa11bb")["before"]), (60, None))

    def test_the_page_before_the_oldest_step_the_pane_has(self):
        # (The log's steps have no place in the file: the first page is asked for by a step's own number.)
        path = self.an_agent("sess-d7k1b")
        page = steps_of(path, "aa11bb", "--before", "aa11bb-t90", "--limit", "10")
        self.assertEqual([e["uuid"] for e in page["steps"]], ["aa11bb-t%d" % n for n in range(80, 90)])
        more = steps_of(path, "aa11bb", "--before", str(page["before"]), "--limit", "10")
        self.assertEqual([e["uuid"] for e in more["steps"]], ["aa11bb-t%d" % n for n in range(70, 80)])
        # A step the file does not have: said so, and nothing is made up.
        self.assertEqual(steps_of(path, "aa11bb", "--before", "aa11bb-t999"), {"steps": [], "before": None, "unknown": True})

    def test_a_step_is_what_the_log_has_of_an_agents_step(self):
        path = self.an_agent("sess-d7k1c", count=3)
        logged = bridge.shrink(bridge.agent_history(os.path.splitext(path)[0], "aa11bb", "toolu_agent"), None, 16000)
        self.assertEqual(steps_of(path, "aa11bb", "--tool", "toolu_agent")["steps"], logged)
        # Without the call's id (the pane knows whose steps it asked for): the same, unnamed.
        plain = steps_of(path, "aa11bb")["steps"]
        self.assertEqual(plain, [{k: v for k, v in e.items() if k != "parent_tool_use_id"} for e in logged])
        self.assertEqual((plain[0]["message"]["content"][0]["signature"], "isSidechain" in plain[0]), ("", False))

    def test_its_long_strings_are_cut_where_the_conversations_own_are(self):
        path = self.an_agent("sess-d7k1d", count=4, size=30000)
        longest = max(len(e["message"]["content"][0]["content"]) for e in steps_of(path, "aa11bb")["steps"])
        self.assertTrue(16000 < longest < 16100, longest)

    def test_no_more_than_was_asked_for_and_never_more_than_the_bound(self):
        path = self.an_agent("sess-d7k1e", count=300)
        self.assertEqual(len(steps_of(path, "aa11bb", "--limit", "5")["steps"]), 5)
        self.assertEqual(len(steps_of(path, "aa11bb", "--limit", "100000")["steps"]), bridge.STEPS_MOST)
        for bad in ("0", "-3", "many"):
            self.assertEqual(len(steps_of(path, "aa11bb", "--limit", bad)["steps"]), bridge.AGENT_STEPS, bad)
        # An answer holds about so much: a page of large messages is a shorter one, and the next goes on behind it.
        large = self.an_agent("sess-d7k1e2", count=40, size=9000)
        with mock.patch.object(bridge, "STEPS_BYTES", 50000):
            page = steps_of(large, "aa11bb")
            got = [e["uuid"] for e in page["steps"]]
            self.assertEqual((got[-1], 4 <= len(got) <= 6), ("aa11bb-t39", True), got)
            more = steps_of(large, "aa11bb", "--before", str(page["before"]))
        self.assertEqual(more["steps"][-1]["uuid"], "aa11bb-t%d" % (39 - len(got)))

    def test_only_so_much_of_the_file_is_read_for_one_page(self):
        path = self.an_agent("sess-d7k1f", count=400)
        folder = os.path.splitext(path)[0]
        few = tb.steps(lambda: bridge.steps_page(folder, "aa11bb", limit=20))
        self.an_agent("sess-d7k1f", count=6000, path=path)
        many = tb.steps(lambda: bridge.steps_page(folder, "aa11bb", limit=20))
        self.assertLess(many, few * 1.5, "%d steps of Python for 6000 messages, %d for 400" % (many, few))
        # A stretch of the file with no message in it: the answer says where it got to, and the next goes on from there.
        with mock.patch.object(bridge, "STEPS_READ", 2000):
            page = bridge.steps_page(folder, "aa11bb", limit=20)
            self.assertTrue(0 < len(page["steps"]) < 20 and page["before"] > 0, page["before"])

    def test_an_agent_that_is_not_the_conversations_reads_nothing(self):
        path = self.an_agent("sess-d7k1g", count=3)
        folder = os.path.splitext(path)[0]
        missing = {"steps": [], "before": None, "missing": True}
        # A file beside the session's (another conversation's), a name that is none, an agent with no file.
        with open(os.path.join(os.path.dirname(path), "leak.jsonl"), "w") as f:
            f.write(json.dumps(f1.thought("leak-t", None, "not yours")) + "\n")
        f1.agent_file(path, "a b", f1.steps_of("ab"))
        for bad in ("x/../../../leak", "../../leak", "a b", "x" * 81, "..", "", "nobody"):
            self.assertEqual(steps_of(path, bad), missing, repr(bad))
        # A link out of the session's folder is not followed.
        elsewhere = tempfile.mkdtemp(prefix="mc-test-else-")
        with open(os.path.join(elsewhere, "other.jsonl"), "w") as f:
            for e in f1.steps_of("zz"):
                f.write(json.dumps(e) + "\n")
        os.symlink(os.path.join(elsewhere, "other.jsonl"), os.path.join(folder, "subagents", "agent-linked.jsonl"))
        self.assertEqual(steps_of(path, "linked"), missing)
        # A conversation that is not there, or a name that is none.
        for session in ("sess-nowhere", "../x", ""):
            self.assertEqual(t5.ran("steps", "--session", session, "--agent", "aa11bb"), missing, repr(session))
        self.assertEqual(len(steps_of(path, "aa11bb")["steps"]), 3)

    def test_it_reads_where_the_conversations_claude_code_keeps_its_files(self):
        config = tempfile.mkdtemp(prefix="mc-test-config-")
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = t5.kept_in(config, "sess-d7k1h", cwd, f1.CONVERSATION)
        f1.agent_file(path, "aa11bb", f1.steps_of("aa11bb"))
        os.makedirs(bridge.slot_dir("d7k1h"), exist_ok=True)
        bridge.write_json(os.path.join(bridge.slot_dir("d7k1h"), "meta.json"), {"config_dir": config, "cwd": cwd})
        self.assertEqual(len(t5.ran("steps", "--session", "sess-d7k1h", "--agent", "aa11bb", "--slot", "d7k1h")["steps"]), 4)
        self.assertEqual(t5.ran("steps", "--session", "sess-d7k1h", "--agent", "aa11bb")["missing"], True)


if __name__ == "__main__":
    unittest.main()
