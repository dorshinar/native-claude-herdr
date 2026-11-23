"""18D1, 18D2: a file the daemon did not write, and what reads it on the way to a start
and for the list of conversations.

Three passes each found one more line of a conversation's file that raised in the start
which read the conversation back: a call's input nested two thousand deep, a `uuid` that
is a list, then a schedule's time that is a word, a queued message's `source_uuid` that is
a list, a title nested deep. Each time no Claude Code was started, the pane stood at
"starting", and the conversation could not be opened again. Claude Code writes no such
line: a damaged file does, or a hostile one. The members are closed where they stood, and
the class at its doors:

- a line of the file that cannot be told costs that line, said in its place
  (NOT_READ_BACK); what stands beside the lines (a workflow's rows, an agent's steps, the
  schedules) costs that part, said once (SOME_NOT_READ_BACK); a file that cannot be read
  at all costs the history, said once (NONE_READ_BACK); and what the daemon asks of the
  file for a cut (`Daemon.reads`) answers nothing and is said the same way. Each such
  line names what was raised (`unread`): a defect of the daemon's own is seen, not
  swallowed. Claude Code is started in every case.
- such a line is said by the reading that finds it and by no later one: kept as a
  daemon's other errors are, it came once more at every start.
- a log that starts over under a running Claude Code does not start over with less than
  it has: where the reading raises it stays as it is, and is tried again after a while.
- the list of conversations loses the row of the file that cannot be read, or that
  file's summary, never the list: a link that leads nowhere or to itself, a file that
  went between the listing and the sorting, a `message` that is a string, a `text` that
  is none.

`EveryOddLine` is the class: every place of every line of a conversation's file (one with
a compaction, a message a turn took in, "!" lines, a message stored anew, a workflow's
run, an agent, schedules) and of the run's file takes every odd value, and each is taken
through a real start by one of the daemon's doors (a start, one with a cut, one of a
copy, "Go back", a daemon that is let go, a log that starts over) and through `sessions`.
In the suite both walks are bounded: every place once (about four hundred starts, some
seven seconds; the list in two), and on with other values and doors for as long as
MC_D18_S says (4 seconds by default, half of it for the list: so only on a quick
machine). MC_D18_ALL=1 walks all of it: every place with every value by every door, some
50,000 starts in a quarter of an hour, and every value through the list.
Run: timeout 300 python3 -m unittest discover -s test -p 'test_d18.py' -v
"""
import io
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest import mock

import test_bridge as tb
import test_d17 as d17
import test_feat1 as f1

bridge = tb.bridge


def T(s):
    return "2026-11-23T10:%02d:%02d.000Z" % (s // 60, s % 60)


def said(role, uuid, parent, text, s, **more):
    return dict(tb.said_by(role, uuid, parent, text), timestamp=T(s), **more)


def call(uuid, parent, tool_id, name, s, **given):
    return dict(f1.call(uuid, parent, tool_id, name, **given), timestamp=T(s))


def answer(uuid, parent, tool_id, s, text="ok", **result):
    return dict(f1.answer(uuid, parent, tool_id, text, **result), timestamp=T(s))


# A conversation's file with one of each thing the daemon reads at a start (the
# reviewer's twenty lines, and the schedules that stand: made, listed, cancelled).
LINES = [
    said("user", "u1", None, "hello", 0),
    said("assistant", "a1", "u1", "hi", 1),
    {"type": "user", "uuid": "b1", "parentUuid": "a1", "timestamp": T(2), "message": {"role": "user", "content": "<bash-input>ls</bash-input>"}},
    {"type": "user", "uuid": "b2", "parentUuid": "b1", "timestamp": T(3),
     "message": {"role": "user", "content": "<bash-stdout>x</bash-stdout><bash-stderr></bash-stderr>"}},
    call("a2", "b2", "toolu_1", "ScheduleWakeup", 4, delaySeconds=60, prompt="/loop look", reason="r"),
    answer("r2", "a2", "toolu_1", 5, scheduledFor=1795431735357),
    {"type": "attachment", "uuid": "q1", "parentUuid": "r2", "timestamp": T(6),
     "attachment": {"type": "queued_command", "prompt": "typed meanwhile", "source_uuid": "sent-1"}},
    {"type": "file-history-snapshot", "messageId": "q1", "snapshot": {"messageId": "q1", "trackedFileBackups": {}, "timestamp": T(6)},
     "isSnapshotUpdate": False},
    {"type": "system", "subtype": "compact_boundary", "uuid": "cb", "parentUuid": None, "logicalParentUuid": "q1", "timestamp": T(20),
     "content": "Conversation compacted",
     "compactMetadata": {"trigger": "manual", "preTokens": 1000, "preservedSegment": {"headUuid": "a2", "anchorUuid": "sum", "tailUuid": "r2"},
                         "preservedMessages": {"anchorUuid": "sum", "uuids": ["a2", "r2"], "allUuids": ["a2", "r2"]}}},
    {"type": "user", "uuid": "sum", "parentUuid": "cb", "timestamp": T(21), "isCompactSummary": True, "isVisibleInTranscriptOnly": True,
     "message": {"role": "user", "content": "This session is being continued from a previous conversation."}},
    {"type": "user", "uuid": "n1", "parentUuid": "sum", "timestamp": T(30), "sentAsUuid": "sent-2", "message": {"role": "user", "content": "and now"}},
    {"type": "assistant", "uuid": "a3", "parentUuid": "n1", "timestamp": T(31), "message": {"id": "m3", "role": "assistant", "model": "m", "content": [
        {"type": "text", "text": "on it"}, {"type": "tool_use", "id": "toolu_2", "name": "Task", "input": {"prompt": "p", "subagent_type": "x"}}]}},
    {"type": "user", "uuid": "r3", "parentUuid": "a3", "timestamp": T(32),
     "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_2", "content": [{"type": "text", "text": "done"}]}]},
     "toolUseResult": {"agentId": "aa11bb", "status": "completed", "taskType": "local_workflow", "taskId": "w1", "runId": "wf_1"}},
    {"type": "system", "subtype": "local_command", "uuid": "lc", "parentUuid": "r3", "timestamp": T(33),
     "content": "<command-name>/cost</command-name>", "submitUuid": "sent-3"},
    {"type": "user", "uuid": "tn", "parentUuid": "lc", "timestamp": T(34), "origin": {"kind": "task-notification"},
     "message": {"role": "user", "content": "<task-notification><task-id>w1</task-id><status>completed</status></task-notification>"}},
    call("a5", "tn", "toolu_5", "CronCreate", 35, cron="*/5 * * * *", prompt="check"),
    answer("r5", "a5", "toolu_5", 36, id="047932ed", humanSchedule="Every 5 minutes", recurring=True),
    call("a6", "r5", "toolu_6", "CronCreate", 37, cron="30 14 28 2 *", prompt="remind me", recurring=False),
    answer("r6", "a6", "toolu_6", 38, id="0a0a0a0a", humanSchedule="Feb 28 at 2:30pm", recurring=False, nextFireAt=1795431999000),
    call("a7", "r6", "toolu_7", "CronList", 39),
    answer("r7", "a7", "toolu_7", 40, jobs=[{"id": "047932ed", "cron": "*/5 * * * *", "recurring": True, "nextFireAt": 1795431800000},
                                           {"id": "0a0a0a0a", "cron": "30 14 28 2 *", "nextFireAt": 1795431999000}]),
    call("a8", "r7", "toolu_8", "CronDelete", 41, id="0a0a0a0a"),
    answer("r8", "a8", "toolu_8", 42, id="0a0a0a0a", endedLoopWakeup=False),
    {"type": "summary", "summary": "s", "leafUuid": "tn"},
    {"type": "custom-title", "customTitle": "t", "sessionId": "s"},
    {"type": "agent-color", "agentColor": "blue", "sessionId": "s"},
    {"type": "cost-state", "totalCostUSD": 0.25, "sessionId": "s"},
    {"type": "queue-operation", "operation": "enqueue", "timestamp": T(43), "content": "x"},
    said("assistant", "a4", "r8", "the end", 44, cwd="/somewhere", gitBranch="main"),
    {"type": "last-prompt", "lastPrompt": "x", "leafUuid": "a4", "sessionId": "s"},
]
SHOWN = ["u1", "a1", "b1", "b2", "a2", "r2", "sent-1", "cb", "sum", "sent-2", "a3", "r3", "sent-3", "tn", "a5", "r5", "a6", "r6", "a7", "r7", "a8", "r8", "a4"]
# What the run named in it left beside it (<session>/workflows/wf_1.json).
RUN = {"workflowName": "wf", "summary": "a run", "script": "phase('plan')", "taskId": "w1", "status": "completed", "startTime": 1795431000000,
       "durationMs": 5000, "totalTokens": 10, "totalToolCalls": 2, "result": {"ok": True},
       "workflowProgress": [{"type": "workflow_phase", "index": 1, "label": "plan", "state": "done"},
                            {"type": "workflow_agent", "index": 1, "label": "look", "state": "done", "agentId": "aa11bb"}]}

NAN = float("nan")
ODD = d17.ODD + (["x", ["y"]], {"uuid": "u1"}, "u1", "a4", "cb", "sum", 0, -1, 1e308, "2026-99-99T99:99:99Z")
DEEP = d17.ODD[-1]

# The daemon's doors to a start, and the two that read the file back without one.
DOORS = ("start", "cut", "copy", "back", "let go", "log over")


def variants(rounds=None):
    """Every place of every line of LINES, and of RUN, with an odd value: (which file, the
    line's number, the place, the value, the door). In rounds: each takes every place
    once, with another value and by another door than the round before, and all of
    them are every place with every value by every door (the values go round once in
    as many rounds as there are values, and the doors move one on with them, and one
    more each time the values have gone round)."""
    places = [("lines", n, at) for n, line in enumerate(LINES) for at in d17.places(line)] + [("run", 0, at) for at in d17.places(RUN)]
    for r in range(len(ODD) * len(DOORS) if rounds is None else rounds):
        for i, (which, n, at) in enumerate(places):
            yield which, n, at, ODD[(i + r) % len(ODD)], DOORS[(i + r % len(ODD) + r // len(ODD)) % len(DOORS)]


def changed(which, n, at, odd):
    """(The conversation's lines, the run's file) with that value at that place."""
    if which == "run":
        return LINES, d17.with_at(RUN, at, odd)
    return LINES[:n] + [d17.with_at(LINES[n], at, odd)] + LINES[n + 1:], RUN


def written(session, cwd, lines, run=RUN, agent=True):
    """The conversation's file where Claude Code keeps it, with its run's and its agent's."""
    path = tb.transcript(session, cwd, lines)
    os.makedirs(os.path.join(os.path.splitext(path)[0], "workflows"), exist_ok=True)
    with open(os.path.join(os.path.splitext(path)[0], "workflows", "wf_1.json"), "w") as f:
        f.write(json.dumps(run))
    if agent:
        f1.agent_file(path, "aa11bb", f1.steps_of("aa11bb"))
    return path


def not_read(log):
    """The lines of a log that say that something could not be read back."""
    return [e["d"] for e in log if e["k"] == "b" and e["d"].get("type") == "error" and "unread" in e["d"]]


def brackets(log):
    return [e["d"]["type"] for e in log if e["k"] == "b" and e["d"].get("type") in ("history_begin", "history_end")]


def shown(log):
    return [e["d"].get("uuid") for e in log if e["k"] == "h" and not e["d"].get("parent_tool_use_id")]


def strict(raw):
    """A line as JSON's own grammar has it (the pane's reader takes no NaN)."""
    def no(word):
        raise ValueError("%s is no JSON" % word)
    return json.loads(raw, parse_constant=no)


def generation(d):
    """Which log of its slot a daemon writes: another once the log started over."""
    with open(os.path.join(d.dir, "gen")) as f:
        return int(f.read())


def at_rest(d):
    """A daemon whose Claude Code has answered and rests, long enough for its log to start over."""
    tb.answer_to(d, d.started[-1], "initialize", {})
    d.state, d.at_rest = "idle", True
    d.log.written -= 3600


class Conversations(unittest.TestCase):
    """A folder and a slot of its own for each test, and the slot's daemons one after another."""

    SESSION = "sess-d18"
    made = 0

    def setUp(self):
        Conversations.made += 1
        self.slot = "d18-%d" % Conversations.made
        self.cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.addCleanup(shutil.rmtree, self.cwd, True)
        # (A conversation is looked for in every folder's files: none of this id stays behind.)
        self.addCleanup(shutil.rmtree, os.path.join(bridge.projects_root(), bridge.project_slug(self.cwd)), True)
        self.held = mock.patch.object(bridge, "holder_of", lambda session: None)
        self.held.start()
        self.addCleanup(self.held.stop)

    def daemon(self, slot=None, **opts):
        return tb.a_daemon(slot or self.slot, cwd=self.cwd, resume=self.SESSION, **opts)

    def gone(self, d):
        """The daemon is over and its slot is as no daemon had it (the next one of the
        walk reads nothing the one before said)."""
        tb.put_away()
        shutil.rmtree(d.dir, True)

    def through(self, door, where=""):
        """One reading of the conversation by that door: the daemon, with what must hold
        whatever the file has. A start: Claude Code runs. A daemon let go: it has ended,
        the conversation read back. A log that starts over: it did, or it is as it was."""
        if door == "start":
            d = self.daemon()
            self.assertTrue(d.spawn(d.session_id), where)
            self.assertEqual(len(d.started), 1, where)
        elif door == "cut":
            d = self.daemon(at="a4", at_end="a4")
            self.assertTrue(d.spawn(d.session_id), where)
            self.assertEqual(len(d.started), 1, where)
        elif door == "copy":
            d = self.daemon(at="tn", fork=True)
            self.assertTrue(d.spawn(d.session_id), where)
            self.assertEqual(len(d.started), 1, where)
        elif door == "back":
            d = self.daemon()
            self.assertTrue(d.spawn(d.session_id), where)
            before = len(tb.log_of(d))
            self.assertTrue(d.start_over(bridge.SAME, "rewind", at="n1"), where)
            self.assertEqual(len(d.started), 2, where)
            self.assertLessEqual(len(not_read(tb.log_of(d)[before:])), 1, where)
            return d
        elif door == "let go":
            d = self.daemon(at="n1", at_end="a4")
            d.hold = True
            d.let_go()
            self.assertEqual((d.state, d.ending.is_set(), len(d.started)), ("stopped", True, 0), where)
        else:
            d = self.daemon(at="n1", at_end="a4")
            self.assertTrue(d.spawn(d.session_id), where)
            at_rest(d)
            was = tb.log_of(d)
            over = d.log_over()
            now = tb.log_of(d)
            if not over:
                self.assertEqual(now, was, where)
            self.assertLessEqual(len(not_read(now)), 1, where)
            self.assertEqual(brackets(now), ["history_begin", "history_end"], where)
            return d
        log = tb.log_of(d)
        self.assertLessEqual(len(not_read(log)), 1, where)
        self.assertEqual(brackets(log), ["history_begin", "history_end"], where)
        return d


class EveryOddLine(Conversations):
    """The class, not its members: no line of the file stops a start, or the list."""

    def test_the_file_as_claude_code_writes_it_is_read_back_whole_by_every_door(self):
        for door in DOORS:
            written(self.SESSION, self.cwd, LINES)
            d = self.through(door)
            log = tb.log_of(d)
            self.assertEqual(not_read(log), [], door)
            if door in ("start", "cut", "back"):
                self.assertEqual(shown(log)[:len(SHOWN)], SHOWN, door)
            self.assertTrue(any(e["d"].get("workflow_run") == "wf_1" for e in log), door)
            self.assertTrue(any(e["d"].get("parent_tool_use_id") == "toolu_2" for e in log if e["k"] == "h"), door)
            self.assertEqual(d.title, "t", door)
            json.dumps(d.meta())
            self.gone(d)

    def test_every_odd_value_in_every_place_and_claude_code_is_started(self):
        whole = bool(os.environ.get("MC_D18_ALL"))
        seconds = float(os.environ.get("MC_D18_S") or 4)
        began, tried, once = time.time(), 0, sum(1 for _ in variants(1))
        for which, n, at, odd, door in variants():
            # (Every place once, whatever the machine does meanwhile; then as far as the time goes.)
            if not whole and tried >= once and time.time() - began > seconds:
                break
            tried += 1
            where = "%s %d, %r = %.40r, by %s" % (which, n, at, odd, door)
            written(self.SESSION, self.cwd, *changed(which, n, at, odd))
            try:
                d = self.through(door, where)
                # How the daemon stands can be said: every `status` reads it, and the slot's file.
                json.dumps(d.meta())
                d.wakes.scheduled
            except AssertionError:
                raise
            except Exception as e:
                self.fail("%s: %r" % (where, e))
            with open(d.log.path, encoding="utf-8") as f:
                for raw in f:
                    try:
                        strict(raw)
                    except ValueError as e:
                        self.fail("%s: a line of the log is no JSON: %s" % (where, e))
            self.gone(d)
        self.assertGreaterEqual(tried, once)

    def test_every_odd_value_in_every_place_and_the_conversations_are_listed(self):
        for name, at in (("good-1", 100), ("good-2", 200)):
            path = tb.transcript(name, self.cwd, [said("user", "u1", None, "the first of " + name, 0), said("assistant", "a1", "u1", "yes", 1),
                                                  {"type": "last-prompt", "lastPrompt": "the last of " + name, "sessionId": name}])
            os.utime(path, (at, at))
        good = [{"id": "good-2", "first": "the first of good-2", "last": "the last of good-2", "turns": 1},
                {"id": "good-1", "first": "the first of good-1", "last": "the last of good-1", "turns": 1}]
        whole = bool(os.environ.get("MC_D18_ALL"))
        seconds = float(os.environ.get("MC_D18_S") or 4) / 2
        began, tried, once = time.time(), 0, sum(1 for which, *_ in variants(1) if which == "lines")
        for which, n, at, odd, _door in variants(len(ODD)):
            if which == "run":
                continue
            if not whole and tried >= once and time.time() - began > seconds:
                break
            tried += 1
            where = "line %d, %r = %.40r" % (n, at, odd)
            lines, _run = changed(which, n, at, odd)
            # (As the file's first lines, where the summary reads the prompts, and as its last.)
            tb.transcript(self.SESSION, self.cwd, lines if tried % 2 else lines[n:] + lines[:n])
            out = io.StringIO()
            try:
                with redirect_stdout(out):
                    bridge.cmd_sessions({"cwd": self.cwd})
                listed = strict(out.getvalue())["sessions"]
            except Exception as e:
                self.fail("%s: %r" % (where, e))
            self.assertEqual([{k: row.get(k) for k in ("id", "first", "last", "turns")} for row in listed if row["id"] != self.SESSION], good, where)
            for row in listed:
                # What the pane draws of a row is words, and a count.
                odd_kinds = {k: row[k] for k in ("first", "last", "title", "cwd", "branch") if k in row and not isinstance(row[k], str)}
                self.assertEqual(odd_kinds, {}, where)
                self.assertIsInstance(row.get("turns"), int, where)
        self.assertGreaterEqual(tried, once)


class TheMembersAtAStart(Conversations):
    """18D1 as the reviewer ran it: each through the real `spawn`."""

    def with_at(self, n, at, odd):
        return LINES[:n] + [d17.with_at(LINES[n], at, odd)] + LINES[n + 1:]

    def started(self, lines, **opts):
        written(self.SESSION, self.cwd, lines)
        d = self.daemon(**opts)
        self.assertTrue(d.spawn(d.session_id))
        self.assertEqual(len(d.started), 1)
        return d, tb.log_of(d)

    def test_a_schedules_answer_whose_time_is_a_word(self):
        d, log = self.started(self.with_at(5, ("toolUseResult", "scheduledFor"), "x"))
        self.assertEqual((shown(log)[:len(SHOWN)], not_read(log), brackets(log)), (SHOWN, [], ["history_begin", "history_end"]))
        # (No loop is said to be lost for a time that is none.)
        self.assertEqual(tb.notes(d, "loop_lost"), [])

    def test_a_loop_whose_time_is_one_is_still_said_to_be_lost(self):
        d, _log = self.started(LINES[:6])
        self.assertEqual([(line["due"], line["prompt"]) for line in tb.notes(d, "loop_lost")], [(1795431735357, "/loop look")])

    def test_a_message_a_turn_took_in_whose_number_is_a_list(self):
        d, log = self.started(self.with_at(6, ("attachment", "source_uuid"), ["x"]))
        # Under the number the file has it by: the row is there, and what follows it.
        self.assertEqual(shown(log)[:len(SHOWN)], [uuid if uuid != "sent-1" else "q1" for uuid in SHOWN])
        self.assertEqual(not_read(log), [])
        self.assertEqual(bridge.shown_entry(self.with_at(6, ("attachment", "source_uuid"), ["x"])[6])["uuid"], "q1")

    def test_a_title_nested_two_thousand_deep(self):
        d, log = self.started(self.with_at(24, ("customTitle",), DEEP))
        self.assertEqual((shown(log)[:len(SHOWN)], not_read(log)), (SHOWN, []))
        # No title of that kind: the next word on it in the file is the session's.
        self.assertEqual((d.title, tb.notes(d, "history_end")[0]["title"]), ("s", "s"))
        json.dumps(d.meta())

    def test_a_colour_and_a_title_that_are_no_words(self):
        lines = self.with_at(25, ("agentColor",), DEEP)
        lines[23], lines[24] = dict(lines[23], summary=["x"]), dict(lines[24], customTitle={"a": 1})
        d, log = self.started(lines)
        end = tb.notes(d, "history_end")[0]
        self.assertEqual((d.title, end["title"], end["color"], end["cost"], not_read(log)), (None, None, None, 0.25, []))

    def test_a_row_whose_parent_is_a_list_behind_a_cut(self):
        # (`behind_cut` alone, as the reviewer ran it: the walk from the file's last row back to the cut.)
        path = written(self.SESSION, self.cwd, self.with_at(8, ("parentUuid",), ["x"]))
        self.assertIsNone(bridge.behind_cut(path, "u1", "a1"))
        for odd in ODD:
            lines = LINES[:2] + [dict(LINES[2], parentUuid="a1"), dict(LINES[3], parentUuid=odd)]
            path = written(self.SESSION, self.cwd, lines)
            self.assertIn(bridge.behind_cut(path, "a1", "u1"), (None, "b2"), repr(odd)[:40])
        # The rows behind a cut as the file has them: his "!" line, found by the file's last row.
        path = written(self.SESSION, self.cwd, LINES[:4])
        self.assertEqual(bridge.behind_cut(path, "a1", "u1"), "b2")

    def test_what_is_no_file_under_the_conversations_name(self):
        # (17S1's kinds, through the start itself: none is waited for, none raises.)
        folder = os.path.join(bridge.projects_root(), bridge.project_slug(self.cwd))
        os.makedirs(folder)
        path = os.path.join(folder, self.SESSION + ".jsonl")
        server = socket.socket(socket.AF_UNIX)
        self.addCleanup(server.close)

        def bound(path):
            was = os.getcwd()
            os.chdir(os.path.dirname(path))  # (a socket's path is short)
            try:
                server.bind(os.path.basename(path))
            finally:
                os.chdir(was)

        def unreadable(path):
            tb.transcript(self.SESSION, self.cwd, LINES)
            os.chmod(path, 0)

        kinds = {"a pipe": os.mkfifo, "a folder": os.mkdir, "a socket": bound, "a link to nowhere": lambda p: os.symlink(p + "-nowhere", p),
                 "a link to itself": lambda p: os.symlink(p, p), "a link to /dev/zero": lambda p: os.symlink("/dev/zero", p),
                 "a file that may not be read": unreadable}
        for kind, make in kinds.items():
            make(path)
            d = self.daemon()
            self.assertTrue(within(lambda: d.spawn(d.session_id), 10), kind)
            self.assertEqual((len(d.started), shown(tb.log_of(d)), not_read(tb.log_of(d))), (1, [], []), kind)
            self.gone(d)
            if os.path.isdir(path) and not os.path.islink(path):
                os.rmdir(path)
            else:
                os.unlink(path)

    def test_schedules_whose_numbers_and_times_are_none(self):
        # Each as the file's last word on the schedules (the file up to its line): what
        # the word left is what is asked. Read to the file's end the list that follows
        # wrote every time anew and the last call cancelled the schedule, so nothing of
        # the word was left when this asked, and it held with the word taken as it was.
        both, forgotten = ["047932ed", "0a0a0a0a"], bridge.FORGOTTEN_S * 1000
        for n, at, odd, stands in ((18, ("toolUseResult", "nextFireAt"), "soon", both), (18, ("toolUseResult", "nextFireAt"), NAN, both),
                                   (18, ("toolUseResult", "nextFireAt"), True, both), (18, ("toolUseResult", "id"), ["x"], both[:1]),
                                   (16, ("toolUseResult", "id"), {"a": 1}, []), (20, ("toolUseResult", "jobs", 0, "id"), ["x"], both[1:]),
                                   (20, ("toolUseResult", "jobs", 1, "nextFireAt"), "x", both), (20, ("toolUseResult", "jobs", 1, "nextFireAt"), NAN, both),
                                   (22, ("toolUseResult", "id"), ["x"], both), (20, ("toolUseResult", "jobs", 0, "nextFireAt"), NAN, both)):
            d, log = self.started(self.with_at(n, at, odd)[:n + 1])
            where = "%r = %r" % (at, odd)
            # No line says that a part was not read: the word is passed over by its kind,
            # not by the guard around each word (which costs the pane a line).
            self.assertEqual((shown(log), not_read(log), brackets(log)), (SHOWN[:SHOWN.index(LINES[n]["uuid"]) + 1], [], ["history_begin", "history_end"]), where)
            # What the session wakes for can be asked, and the slot's state said.
            self.assertIn(d.wakes.scheduled, (True, False), where)
            self.assertEqual(list(d.wakes.until), stands, where)
            self.assertEqual([until for until in d.wakes.until.values() if isinstance(until, bool) or not isinstance(until, (int, float)) or until != until], [], where)
            if n == 18 and at[-1] == "nextFireAt" or at[-2:] == (1, "nextFireAt"):
                # A time that is none: the schedule for one time is waited for as one that names none (a day from its answer).
                self.assertEqual(d.wakes.until["0a0a0a0a"], bridge.when_ms(LINES[n]["timestamp"]) + forgotten, where)
            strict(json.dumps(d.meta()))
            self.gone(d)
        # As the file has them: the one that comes again stands.
        d, _log = self.started(LINES)
        self.assertEqual(list(d.wakes.until), ["047932ed"])


class TheDoors(Conversations):
    """What no guard of a line holds: the reading itself raises, whatever raised."""

    def raising(self, name, kind=KeyError, only=None):
        """A reader of bridge's that raises (for the lines of `only`, where it is told)."""
        real = getattr(bridge, name)

        def raises(*args, **more):
            if only is None or only(*args, **more):
                raise kind("of the test's: %s" % name)
            return real(*args, **more)
        return mock.patch.object(bridge, name, raises)

    def test_a_file_that_cannot_be_read_at_all_costs_the_history(self):
        written(self.SESSION, self.cwd, LINES)
        said_in_terminal = []
        d = self.daemon()
        d.say = said_in_terminal.append
        with self.raising("read_history"):
            self.assertTrue(d.spawn(d.session_id))
        log = tb.log_of(d)
        self.assertEqual(len(d.started), 1)
        self.assertEqual(not_read(log), [{"type": "error", "text": bridge.NONE_READ_BACK, "unread": "KeyError"}])
        self.assertEqual((shown(log), brackets(log), tb.notes(d, "history_begin")[0]["count"]), ([], ["history_begin", "history_end"], 0))
        # Between the two, where the conversation would stand; and in full for whoever reads the daemon's terminal.
        kinds = [e["d"].get("type") for e in log if e["k"] == "b"]
        self.assertEqual(kinds[kinds.index("history_begin"):kinds.index("history_end") + 1], ["history_begin", "error", "history_end"])
        self.assertTrue(any("KeyError" in line and "read_history" in line for line in said_in_terminal), said_in_terminal)
        self.assertIn("could not be read back", bridge.NONE_READ_BACK)

    def test_one_message_that_cannot_be_told_costs_that_message(self):
        written(self.SESSION, self.cwd, LINES)
        d = self.daemon()
        with self.raising("said_whole", ValueError, only=lambda e: e.get("uuid") in ("b1", "a3")):
            self.assertTrue(d.spawn(d.session_id))
        log = tb.log_of(d)
        self.assertEqual(not_read(log), [{"type": "error", "text": bridge.NOT_READ_BACK, "unread": "ValueError"}] * 2)
        told = [e["d"].get("uuid") or e["d"].get("text") for e in log if e["k"] == "h" and not e["d"].get("parent_tool_use_id") or e["d"].get("unread")]
        self.assertEqual(told[:len(SHOWN)], [bridge.NOT_READ_BACK if uuid in ("b1", "a3") else uuid for uuid in SHOWN])
        self.assertEqual((len(d.started), brackets(log)), (1, ["history_begin", "history_end"]))

    def test_what_stands_beside_the_messages_costs_that_part_and_is_said_once(self):
        for name, lost in (("run_read", "the run"), ("calls_in", "the agent"), ("loop_left", "the schedules"), ("agent_started", "the agent")):
            written(self.SESSION, self.cwd, LINES)
            d = self.daemon()
            with self.raising(name, TypeError):
                self.assertTrue(d.spawn(d.session_id), name)
            log = tb.log_of(d)
            self.assertEqual(not_read(log), [{"type": "error", "text": bridge.SOME_NOT_READ_BACK, "unread": "TypeError"}], name)
            self.assertEqual((shown(log)[:len(SHOWN)], len(d.started), brackets(log)), (SHOWN, 1, ["history_begin", "history_end"]), name)
            # The other part is there all the same.
            self.assertEqual(any(e["d"].get("workflow_run") == "wf_1" for e in log), lost != "the run", name)
            self.assertEqual(any(e["d"].get("parent_tool_use_id") == "toolu_2" for e in log if e["k"] == "h"), lost != "the agent", name)
            self.gone(d)

    def test_a_defect_of_the_daemons_own_is_said_and_the_start_goes_on(self):
        # (Not a line of the file: the daemon's own note of the history's end, the first time it is written.)
        written(self.SESSION, self.cwd, LINES)
        d = self.daemon()
        note, failed = d.note, []

        def noted(kind, **data):
            if kind == "history_end" and not failed:
                failed.append(kind)
                raise RuntimeError("of the test's")
            return note(kind, **data)

        d.note = noted
        self.assertTrue(d.spawn(d.session_id))
        log = tb.log_of(d)
        self.assertEqual(not_read(log), [{"type": "error", "text": bridge.SOME_NOT_READ_BACK, "unread": "RuntimeError"}])
        # The pane is not left reading: what was begun is ended.
        self.assertEqual((shown(log)[:len(SHOWN)], len(d.started), brackets(log)), (SHOWN, 1, ["history_begin", "history_end"]))

    def test_what_a_cut_asks_of_the_file_raises_and_the_start_goes_on(self):
        for name in ("ends_at", "picked_up", "went_on_from", "behind_cut"):
            for door in ("cut", "back", "let go", "log over"):
                written(self.SESSION, self.cwd, LINES + [said("user", "u9", "a4", "more", 50)] if name == "went_on_from" else LINES)
                with self.raising(name, AttributeError):
                    d = self.through(door, "%s by %s" % (name, door))
                self.gone(d)
        # Said once, with what was raised, behind the conversation it is about.
        written(self.SESSION, self.cwd, LINES)
        d = self.daemon(at="a4", at_end="a4")
        with self.raising("ends_at", AttributeError):
            self.assertTrue(d.spawn(d.session_id))
        log = tb.log_of(d)
        self.assertEqual(not_read(log), [{"type": "error", "text": bridge.SOME_NOT_READ_BACK, "unread": "AttributeError"}])
        kinds = [e["d"].get("type") for e in log if e["k"] == "b"]
        self.assertEqual(kinds[kinds.index("history_begin"):kinds.index("history_end") + 1], ["history_begin", "error", "history_end"])
        # The cut stands: nothing was found against it, and Claude Code is told it.
        self.assertEqual(tb.flag(d.started[0].argv, "--resume-session-at"), "a4")

    def test_the_line_is_said_by_each_start_once(self):
        # (Kept as a daemon's other errors are, each start wrote the ones before again and its own.)
        deep = {"type": "assistant", "uuid": "deep-1", "parentUuid": "a4", "timestamp": T(50),
                "message": {"id": "m-deep", "role": "assistant", "content": [{"type": "tool_use", "id": "toolu_deep", "name": "Bash", "input": {"x": DEEP}}]}}
        written(self.SESSION, self.cwd, LINES + [deep, said("user", "u9", "deep-1", "more", 51)])
        for nth in range(4):
            d = self.daemon()
            self.assertTrue(d.spawn(d.session_id))
            log = tb.log_of(d)
            self.assertEqual(not_read(log), [{"type": "error", "text": bridge.NOT_READ_BACK, "unread": "RecursionError"}], nth)
            at = log.index(next(e for e in log if e["d"].get("unread")))
            self.assertEqual((log[at - 1]["d"].get("uuid"), log[at + 1]["d"].get("uuid")), ("a4", "u9"), nth)
            # Nor by a log that starts over under that Claude Code.
            at_rest(d)
            self.assertTrue(d.log_over())
            self.assertEqual(len(not_read(tb.log_of(d))), 1, nth)
            tb.put_away()
        # One a build before this one left in a slot's log is not carried on either.
        self.assertEqual(bridge.kept("b", {"type": "error", "text": bridge.NOT_READ_BACK})[0], bridge.OVER)
        self.assertEqual(bridge.kept("b", {"type": "error", "text": "a picture could not be read"})[0], bridge.EACH)

    def test_a_log_does_not_start_over_with_less_than_it_has(self):
        written(self.SESSION, self.cwd, LINES)
        d = self.daemon()
        self.assertTrue(d.spawn(d.session_id))
        at_rest(d)
        said_in_terminal = []
        d.say = said_in_terminal.append
        was, gen = tb.log_of(d), generation(d)
        reads = []
        with self.raising("read_history", only=lambda *a, **k: reads.append(a) or True):
            self.assertFalse(d.log_over())
            self.assertEqual((tb.log_of(d), generation(d)), (was, gen))
            # The main loop's look, each second, at a log that has grown long: not again at
            # once (every try reads the session's file), and once after a while.
            d.log.began = d.log.size - bridge.LOG_MOST - 1
            del reads[:]
            for _ in range(5):
                d.tend_log()
            self.assertEqual(len(reads), 0)
            d.log_failed -= bridge.LOG_SHORT_S
            for _ in range(5):
                d.tend_log()
            self.assertEqual(len(reads), 1)
            # Each try that raised is in the daemon's terminal, with what was raised.
            self.assertEqual(len([line for line in said_in_terminal if "KeyError" in line]), 2, said_in_terminal)
        self.assertEqual((tb.log_of(d), generation(d)), (was, gen))
        # Once the file reads again, it starts over.
        d.log_failed -= bridge.LOG_SHORT_S
        d.tend_log()
        self.assertNotEqual(generation(d), gen)
        self.assertEqual(shown(tb.log_of(d))[:len(SHOWN)], SHOWN)


def within(fn, seconds=5):
    """What `fn` gives, on a thread that is given so long: what waits fails its test, and is let go."""
    box = {}

    def run():
        try:
            box["got"] = fn()
        except BaseException as e:
            box["raised"] = e
    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    thread.join(seconds)
    if thread.is_alive():
        raise AssertionError("still waiting after %d s" % seconds)
    if "raised" in box:
        raise box["raised"]
    return box["got"]


class TheListOfConversations(unittest.TestCase):
    """18D2: one odd entry of the folder costs its own row."""

    def setUp(self):
        self.cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.addCleanup(shutil.rmtree, self.cwd, True)
        self.folder = os.path.join(bridge.projects_root(), bridge.project_slug(self.cwd))
        self.addCleanup(shutil.rmtree, self.folder, True)
        for name, at in (("good-1", 100), ("good-2", 200)):
            path = tb.transcript(name, self.cwd, [said("user", "u1", None, "the first of " + name, 0), said("assistant", "a1", "u1", "yes", 1),
                                                  said("user", "u2", "a1", "and more", 2)])
            os.utime(path, (at, at))

    def path(self, name):
        return os.path.join(self.folder, name + ".jsonl")

    def listed(self, **more):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            within(lambda: bridge.cmd_sessions(dict({"cwd": self.cwd}, **more)))
        self.said = err.getvalue()
        return strict(out.getvalue())["sessions"]

    def rows(self, **more):
        return [(row["id"], row.get("first"), row.get("turns")) for row in self.listed(**more)]

    GOOD = [("good-2", "the first of good-2", 2), ("good-1", "the first of good-1", 2)]

    def test_a_link_that_leads_nowhere_and_one_that_leads_to_itself(self):
        os.symlink(os.path.join(self.folder, "nowhere"), self.path("dangling"))
        os.symlink(self.path("loop"), self.path("loop"))
        self.assertEqual(self.rows(), self.GOOD)
        # With room for some of them only, the newest of those that are there.
        self.assertEqual(self.rows(limit="1"), self.GOOD[:1])

    def test_a_file_that_went_between_the_listing_and_the_sorting(self):
        names = os.listdir(self.folder)
        with mock.patch.object(bridge.os, "listdir", lambda folder: names + ["gone.jsonl"] if folder == self.folder else os.listdir(folder)):
            self.assertEqual(self.rows(), self.GOOD)

    def test_what_is_no_file_under_a_conversations_name(self):
        os.mkfifo(self.path("pipe"))
        os.mkdir(self.path("folder"))
        os.symlink("/dev/zero", self.path("zero"))
        server = socket.socket(socket.AF_UNIX)
        self.addCleanup(server.close)
        was = os.getcwd()
        os.chdir(self.folder)  # (a socket's path is short)
        try:
            server.bind("socket.jsonl")
        finally:
            os.chdir(was)
        with open(self.path("unreadable"), "w") as f:
            f.write(json.dumps(said("user", "u1", None, "not for you", 0)) + "\n")
        os.chmod(self.path("unreadable"), 0)
        self.assertEqual(self.rows(), self.GOOD)

    def test_a_message_that_is_a_string_and_a_text_that_is_none(self):
        for nth, odd in enumerate(({"type": "user", "uuid": "o1", "message": "x"},
                                   {"type": "user", "uuid": "o1", "message": {"role": "user", "content": [{"type": "text", "text": 5}]}},
                                   {"type": "user", "uuid": "o1", "message": {"role": "user", "content": [{"type": "text", "text": ["x"]}]}},
                                   {"type": "user", "uuid": "o1", "message": ["x"]},
                                   [{"type": "user"}], "\"type\":\"user\"", 5)):
            lines = [said("user", "u1", None, "before it", 0), odd, said("user", "u2", "u1", "after it", 2)]
            path = tb.transcript("odd", self.cwd, lines)
            os.utime(path, (300, 300))
            # The file's own row, with the prompts around the line: counted by both readers.
            self.assertEqual(self.rows(), [("odd", "before it", 2)] + self.GOOD, nth)
            self.assertEqual((bridge.session_summary(path)["turns"], bridge.count_prompts(path)[0][0]), (2, 2), nth)
            self.assertFalse(bridge.prompt_in(json.dumps(odd).encode()), nth)
        for message in ("x", 5, ["x"], None, {"content": [{"type": "text", "text": 5}]}, {"content": [{"type": "text", "text": ""}, {"type": "text", "text": "hi"}]}):
            self.assertEqual(bridge.first_text(message), "hi" if isinstance(message, dict) and len(message["content"]) == 2 else "", repr(message))
        for text in (5, ["x"], None, {}):
            self.assertTrue(bridge.is_noise_prompt(text), repr(text))

    def test_a_rows_words_that_are_no_words(self):
        deep = d17.ODD[-1]
        lines = [dict(said("user", "u1", None, "hello", 0), cwd=deep, gitBranch=["main"]), {"type": "custom-title", "customTitle": ["a", "title"]},
                 {"type": "last-prompt", "lastPrompt": {"a": 1}}]
        path = tb.transcript("odd", self.cwd, lines)
        os.utime(path, (300, 300))
        row = self.listed()[0]
        self.assertEqual((row["id"], row["first"], {k: row[k] for k in ("cwd", "branch", "title", "last") if row.get(k)}), ("odd", "hello", {}))
        # The words that are some are the row's.
        lines = [dict(said("user", "u1", None, "hello", 0), cwd="/work", gitBranch="main"), {"type": "custom-title", "customTitle": "a title"},
                 {"type": "last-prompt", "lastPrompt": "bye"}]
        path = tb.transcript("odd", self.cwd, lines)
        os.utime(path, (300, 300))
        row = self.listed()[0]
        self.assertEqual([row.get(k) for k in ("id", "first", "cwd", "branch", "title", "last")], ["odd", "hello", "/work", "main", "a title", "bye"])

    def test_a_file_whose_summary_raises_costs_its_row_and_says_so(self):
        real = bridge.session_summary

        def summary(path):
            if path.endswith("good-2.jsonl"):
                raise KeyError("of the test's")
            return real(path)
        with mock.patch.object(bridge, "session_summary", summary):
            self.assertEqual(self.rows(), self.GOOD[1:])
        # For whoever runs the command by hand: the pane reads its answer alone.
        self.assertIn("KeyError", self.said)
        self.assertIn("good-2.jsonl", self.said)

    def test_a_file_whose_count_raises_keeps_its_row(self):
        real = bridge.count_prompts

        def count(path, *more):
            if path.endswith("good-2.jsonl"):
                raise KeyError("of the test's")
            return real(path, *more)
        with mock.patch.object(bridge, "count_prompts", count):
            self.assertEqual(self.rows(), self.GOOD)
        self.assertIn("KeyError", self.said)
        # (What was counted before stays with the file for the next listing.)
        self.assertEqual(self.rows(), self.GOOD)
        self.assertEqual(self.said, "")

    def test_the_command_itself_as_the_pane_runs_it(self):
        os.symlink(os.path.join(self.folder, "nowhere"), self.path("dangling"))
        path = tb.transcript("odd", self.cwd, [{"type": "user", "uuid": "o1", "message": "x"}, said("user", "u2", None, "after it", 2)])
        os.utime(path, (300, 300))
        env = dict(os.environ, XDG_STATE_HOME=tb.STATE_HOME, CLAUDE_CONFIG_DIR=tb.CLAUDE_HOME)
        ran = subprocess.run([sys.executable, os.path.join(tb.MOD, "bridge.py"), "sessions", "--cwd", self.cwd], env=env,
                             capture_output=True, text=True, timeout=30)
        self.assertEqual((ran.returncode, ran.stderr), (0, ""))
        self.assertEqual([(row["id"], row.get("first")) for row in json.loads(ran.stdout)["sessions"]],
                         [("odd", "after it"), ("good-2", "the first of good-2"), ("good-1", "the first of good-1")])


class ClaudeCodesOwnFiles(unittest.TestCase):
    """18S3: Claude Code's own record (`.claude.json`), its history of prompts, its counts
    and a conversation's tasks, where the file or a part of it is JSON and not what it
    should be (a list, a word, a number: a damaged file). In a config folder of the
    test's own."""

    SHAPES = (["x"], "x", 5, 1.5, True, None, [], {}, [["x"]], {"a": 1}, DEEP)

    def setUp(self):
        self.config = tempfile.mkdtemp(prefix="mc-test-config-")
        self.addCleanup(shutil.rmtree, self.config, True)
        self.env = {"CLAUDE_CONFIG_DIR": self.config}
        self.cwd = tb.folder(tempfile.mkdtemp(prefix="mc-test-cwd-"))
        self.addCleanup(shutil.rmtree, self.cwd, True)
        own = mock.patch.dict(os.environ, self.env)
        own.start()
        self.addCleanup(own.stop)

    def holds(self, name, value, raw=None):
        path = os.path.join(self.config, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w") as f:
            f.write(json.dumps(value) if raw is None else raw)
        return path

    def answered(self, command, **args):
        out = io.StringIO()
        with redirect_stdout(out):
            command(args)
        return strict(out.getvalue())

    def test_the_record_of_trusted_folders_in_every_shape(self):
        good = {"hasSeenAutoDefaultNotice": True, "numStartups": 3,
                "projects": {self.cwd: {"hasTrustDialogAccepted": True, "allowedTools": []}, "/elsewhere": {"hasTrustDialogAccepted": False}}}
        self.holds(".claude.json", good)
        self.assertEqual((bridge.trusted_by(self.cwd, self.env), bridge.auto_is_default(self.env)), ("claude", True))
        # The file itself, its `projects`, this folder's record: each as what it is not.
        for odd in self.SHAPES:
            for at in ((), ("projects",), ("projects", self.cwd)):
                self.holds(".claude.json", d17.with_at(good, at, odd))
                where = "%r = %.40r" % (at, odd)
                self.assertIsNone(bridge.trusted_by(self.cwd, self.env), where)
                self.assertFalse(bridge.folder_trusted(self.cwd, self.env), where)
                self.assertEqual(bridge.auto_is_default(self.env), bool(at), where)
        # Every place of it, every odd value: asked, and answered one way or the other.
        tried = 0
        for at in d17.places(good):
            for odd in ODD:
                tried += 1
                self.holds(".claude.json", d17.with_at(good, at, odd))
                where = "%r = %.40r" % (at, odd)
                try:
                    self.assertIn(bridge.trusted_by(self.cwd, self.env), ("claude", None), where)
                    self.assertIn(bridge.auto_is_default(self.env), (True, False), where)
                except AssertionError:
                    raise
                except Exception as e:
                    self.fail("%s: %r" % (where, e))
        self.assertGreater(tried, 150)
        # What is no JSON at all, as before: nobody trusted it.
        self.holds(".claude.json", None, raw="[" * 5000 + "]" * 5000)
        self.assertEqual((bridge.trusted_by(self.cwd, self.env), bridge.auto_is_default(self.env)), (None, False))

    def test_a_daemon_starts_beside_a_record_that_is_a_list(self):
        self.holds(".claude.json", ["x"])
        # In a folder nobody trusted the person is asked; in one he said yes to, Claude Code starts.
        d = tb.a_daemon("d18-own-a", cwd=self.cwd, trusted=False)
        d.env = dict(d.env, **self.env)
        self.assertTrue(d.spawn(None))
        self.assertEqual((len(d.started), [line["cwd"] for line in tb.notes(d, "untrusted")]), (0, [self.cwd]))
        d = tb.a_daemon("d18-own-b", cwd=self.cwd)
        d.env = dict(d.env, **self.env)
        self.assertTrue(d.spawn(None))
        self.assertEqual((len(d.started), tb.notes(d, "untrusted")), (1, []))
        # (His own list of folders, where it is no list: nobody said yes, and a yes is kept anew.)
        mine = os.path.join(bridge.STATE, "trusted.json")
        with open(mine) as f:
            was = f.read()
        self.addCleanup(lambda: self.holds(mine, None, raw=was))
        for odd in ({"a": 1}, 5, "x", True):
            with open(mine, "w") as f:
                json.dump(odd, f)
            self.assertIsNone(bridge.trusted_by(self.cwd, self.env), repr(odd))
            self.assertTrue(bridge.trust_folder(self.cwd), repr(odd))
            self.assertEqual((bridge.trusted_by(self.cwd, self.env), tb.pane_list()), (self.cwd, [self.cwd]), repr(odd))

    def test_the_prompts_typed_before_around_a_line_that_is_none(self):
        typed = lambda text, project=None: {"display": text, "project": project or self.cwd, "timestamp": 1}  # noqa: E731
        good = [typed("the first"), typed("elsewhere", "/elsewhere"), typed("the second"), typed("the third")]
        for odd in (["x"], "x", 5, None, True, typed(["x"]), typed({"a": 1}), typed(5), typed(DEEP), dict(typed("x"), project=["x"]),
                    dict(typed("x"), project=DEEP), [typed("in a list")]):
            self.holds("history.jsonl", None, raw="".join(json.dumps(line) + "\n" for line in good[:2] + [odd] + good[2:]))
            self.assertEqual(self.answered(bridge.cmd_prompts, cwd=self.cwd)["prompts"], ["the third", "the second", "the first"], repr(odd)[:60])
        tried = 0
        for n, line in enumerate(good):
            for at in d17.places(line):
                for odd in ODD:
                    tried += 1
                    lines = good[:n] + [d17.with_at(line, at, odd)] + good[n + 1:]
                    self.holds("history.jsonl", None, raw="".join(json.dumps(one) + "\n" for one in lines))
                    where = "line %d, %r = %.40r" % (n, at, odd)
                    try:
                        prompts = self.answered(bridge.cmd_prompts, cwd=self.cwd)["prompts"]
                    except Exception as e:
                        self.fail("%s: %r" % (where, e))
                    # The other lines' prompts, in their order, and nothing that is no words.
                    others = [one["display"] for k, one in reversed(list(enumerate(good))) if k != n and one["project"] == self.cwd]
                    self.assertEqual([text for text in prompts if text in others], others, where)
                    self.assertTrue(all(isinstance(text, str) for text in prompts), where)
        self.assertGreater(tried, 300)

    def test_the_counts_and_the_tasks_in_every_shape(self):
        stats = {"lastComputedDate": "2026-11-22", "totalSessions": 4, "totalMessages": 40, "modelUsage": {"claude-x": {"inputTokens": 5}},
                 "longestSession": {"sessionId": "s", "duration": 5}, "firstSessionDate": "2026-11-01", "hourCounts": {"9": 2},
                 "dailyActivity": [{"date": "2026-11-22", "messageCount": 40}]}
        path = self.holds("stats-cache.json", stats)
        self.assertEqual(self.answered(bridge.cmd_stats)["stats"]["totalSessions"], 4)
        for odd in self.SHAPES:
            self.holds("stats-cache.json", odd)
            self.assertEqual(self.answered(bridge.cmd_stats).get("missing", False), not isinstance(odd, dict), repr(odd)[:40])
        for at in d17.places(stats):
            for odd in ODD:
                self.holds("stats-cache.json", d17.with_at(stats, at, odd))
                try:
                    self.answered(bridge.cmd_stats)
                except Exception as e:
                    self.fail("%r = %.40r: %r" % (at, odd, e))
        # Gone between the reading and the look at its age (Claude Code writes it anew): the counts all the same.
        self.holds("stats-cache.json", stats)
        real = os.path.getmtime
        with mock.patch.object(bridge.os.path, "getmtime", lambda p: real(p + "-gone") if p == path else real(p)):
            self.assertEqual([self.answered(bridge.cmd_stats).get(k) for k in ("missing", "at")], [None, None])
        self.assertIsInstance(self.answered(bridge.cmd_stats)["at"], int)
        # A conversation's tasks: one file each.
        session = "11111111-2222-3333-4444-555555555555"
        task = {"id": "1", "subject": "do it", "description": "all of it", "activeForm": "Doing it", "status": "pending", "blockedBy": []}
        self.holds("tasks/%s/1.json" % session, task)
        for n, odd in enumerate(self.SHAPES):
            self.holds("tasks/%s/odd-%d.json" % (session, n), odd)
        self.assertEqual(self.answered(bridge.cmd_todos, session=session)["tasks"], [dict(task, owner=None)])
        for at in d17.places(task):
            for odd in ODD:
                self.holds("tasks/%s/2.json" % session, d17.with_at(task, at, odd))
                try:
                    told = self.answered(bridge.cmd_todos, session=session)["tasks"]
                except Exception as e:
                    self.fail("%r = %.40r: %r" % (at, odd, e))
                self.assertIn(dict(task, owner=None), told)

    def test_a_plugin_whose_folder_is_named_by_no_word(self):
        listed = [{"id": "a@m", "readFromFolder": ["x"], "installPath": {"a": 1}}, {"id": ["b"], "installPath": 5}, "no plugin", {"id": "c@m", "projectPath": ["x"]}]

        def run(argv, **how):
            return subprocess.CompletedProcess(argv, 0, stdout=json.dumps(listed), stderr="")

        with mock.patch.object(bridge, "login_env", lambda: (dict(self.env, PATH="/nowhere"), "test")), mock.patch.object(bridge.subprocess, "run", run):
            out = self.answered(bridge.cmd_plugins, cwd=self.cwd)
        self.assertEqual((out["about"], [p["id"] for p in out["installed"]][:1]), ({}, ["a@m"]))


if __name__ == "__main__":
    unittest.main()
