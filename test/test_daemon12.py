"""Pass 7, the daemon's side (7D1-7D7, 7H3).
Run: python3 -m unittest discover -s test -p 'test_daemon12.py'
"""
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb
from test_daemon4 import read as tail_of
from test_daemon11 import WENT_ON, more, shown
from test_link11 import Full
from test_rewind11 import ensure_beside

bridge = tb.bridge


def cut_of(d):
    """What the last Claude Code was started on: the conversation, where it ends, whether as a copy."""
    argv = d.started[-1].argv
    return tb.flag(argv, "--resume"), tb.flag(argv, "--resume-session-at"), "--fork-session" in argv


def kept(d):
    return d.opts.get("at"), d.opts.get("at_end")


def errors(d):
    return [note["text"] for note in tb.notes(d, "error")]


class Rewound(unittest.TestCase):
    """A conversation of two turns in a pane, taken back to before its second message
    ("Go back"): Claude Code runs on it cut at `a1`, and the cut is kept until a turn
    is said after it."""

    def two_turns(self, slot):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.sid = "sess-%s-%d" % (slot, os.getpid())
        self.path = tb.transcript(self.sid, cwd, [tb.said_by("user", "u1", None, "first"), tb.said_by("assistant", "a1", "u1", "answer one"),
                                                  tb.said_by("user", "u2", "a1", "second"), tb.said_by("assistant", "a2", "u2", "answer two")])
        d = tb.a_daemon(slot, cwd=cwd, resume=self.sid)
        d.spawn(d.session_id)
        return d

    def rewound(self, slot, **how):
        d = self.two_turns(slot)
        self.assertEqual(d.handle(dict({"op": "rewind", "uuid": "u2", "conversation": True}, **how)), {"ok": True, "text": "second"})
        self.assertEqual((cut_of(d), kept(d)), ((self.sid, "a1", bool(how.get("fork"))), ("a1", "a2")))
        return d

    def a_turn_begins(self, d, path=None):
        """He sends a message, and Claude Code has written it and what it did so far."""
        self.assertTrue(d.handle({"op": "user", "text": "third", "uuid": "u3"})["ok"])
        more(path or self.path, tb.said_by("user", "u3", "a1", "third"), tb.said_by("assistant", "a3", "u3", "twenty minutes of work"))

    def dies(self, d):
        """Claude Code leaves in the middle of the turn: no `result` names it."""
        d.started[-1].end(1)
        self.assertTrue(tb.until(lambda: d.state == "exited"))


def ends_as_claude_code_says(claude, *before):
    """A turn told to stop ends as Claude Code ends it (fixtures/interrupt.jsonl: the
    turn is counted), after whatever else it still had to say."""
    def over():
        for message in before:
            claude.says(message)
        claude.says({"type": "result", "subtype": "error_during_execution", "is_error": True, "num_turns": 2})

    claude.over = over


class TheSameConversationAgain(Rewound):
    """7D1: /restart or /fork typed while the first turn after "Go back" runs cut that
    turn away, with no word: his message and all Claude did in it. Whoever asked for
    "the same conversation again" read the kept cut first and then ended Claude Code;
    the turn's end, which came with that, took the cut out (a turn was said after it),
    and the cut read before was set again and marked as made just now. Which
    conversation the slot has and where it is cut is read once the old Claude Code is
    gone."""

    def test_restart_in_the_first_turn_after_go_back_keeps_the_turn(self):
        d = self.rewound("d12d1a")
        ends_as_claude_code_says(d.started[-1])
        self.a_turn_begins(d)
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        self.assertEqual((cut_of(d), kept(d)), ((self.sid, None, False), (None, None)))
        self.assertEqual(shown(d), ["first", "answer one", "third", "twenty minutes of work"])
        self.assertEqual((tb.notes(d, "reset")[-1], errors(d)), ({"type": "reset", "resume": self.sid, "reason": "restart", "at": None}, []))

    def test_so_does_a_copy_made_in_it(self):
        d = self.rewound("d12d1b")
        ends_as_claude_code_says(d.started[-1])
        self.a_turn_begins(d)
        self.assertTrue(d.handle({"op": "restart", "resume": True, "fork": True, "reason": "fork"})["ok"])
        self.assertEqual((cut_of(d), kept(d)), ((self.sid, None, True), (None, None)))
        self.assertEqual(shown(d), ["first", "answer one", "third", "twenty minutes of work"])

    def test_and_a_message_that_wakes_it_as_the_turn_s_end_is_still_being_read(self):
        # Claude Code said the turn's end and left; the daemon has not read that yet when
        # the next message comes (it sees only that nothing runs).
        d = self.rewound("d12d1c")
        claude = d.started[-1]
        self.a_turn_begins(d)
        read, heard, ended = threading.Event(), d.on_message, d.kill_claude
        d.on_message = lambda msg: read.wait(5) and heard(msg)
        d.kill_claude = lambda: read.set() or ended()
        claude.says({"type": "result", "subtype": "success", "num_turns": 1})
        claude.end(0)
        self.assertTrue(d.handle({"op": "user", "text": "fourth", "uuid": "u4"})["ok"])
        self.assertEqual((cut_of(d), kept(d)), ((self.sid, None, False), (None, None)))
        self.assertEqual(shown(d)[-2:], ["third", "twenty minutes of work"])

    def test_a_cut_nothing_was_said_after_is_passed_on_as_it_was(self):
        # (What the one call is for: /restart and a wake must not undo "Go back".)
        d = self.rewound("d12d1d")
        d.handle({"op": "restart", "resume": True, "reason": "restart"})
        self.assertEqual((cut_of(d), kept(d), shown(d)), ((self.sid, "a1", False), ("a1", "a2"), ["first", "answer one"]))
        self.assertEqual(tb.notes(d, "reset")[-1], {"type": "reset", "resume": self.sid, "reason": "restart", "at": "a1"})
        self.dies(d)
        self.assertTrue(d.handle({"op": "user", "text": "on", "uuid": "m1"})["ok"])
        self.assertEqual((cut_of(d), kept(d), errors(d)), ((self.sid, "a1", False), ("a1", "a2"), []))

    def test_a_copy_its_first_turn_named_while_it_was_ended_is_started_again_as_itself(self):
        # A copy has no name of its own until its first turn begins (`init`). /restart
        # typed before that word was read named the conversation it was copied from, and
        # the word, read as Claude Code was ended, said that the slot is no copy any more:
        # the pane went on in the original itself.
        d = self.rewound("d12d1e", fork=True)
        copy = "sess-d12d1e-copy-%d" % os.getpid()
        its = tb.transcript(copy, d.cwd, [tb.said_by("user", "u1", None, "first"), tb.said_by("assistant", "a1", "u1", "answer one")])
        ends_as_claude_code_says(d.started[-1], {"type": "system", "subtype": "init", "session_id": copy, "model": "m"})
        self.a_turn_begins(d, its)
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        self.assertEqual((cut_of(d), d.session_id, kept(d)), ((copy, None, False), copy, (None, None)))
        self.assertEqual(shown(d), ["first", "answer one", "third", "twenty minutes of work"])


class GoBackToTheMessageOfATurnThatDied(Rewound):
    """7D2: after "Go back" he sends a message, Claude Code dies in that turn (no end is
    said, so the cut stays), and he goes back to that message to say it another way.
    The new cut is the entry the slot still keeps, and it kept the old cut's mark: the
    start found the file "moved" and took the cut out. The failed turn was shown again,
    with his words also in the box. A rewind is a new cut, marked where the file ends
    now."""

    def test_it_is_cut_there_again(self):
        d = self.rewound("d12d2a")
        self.a_turn_begins(d)
        self.dies(d)
        self.assertEqual(kept(d), ("a1", "a2"))
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u3", "conversation": True}), {"ok": True, "text": "third"})
        self.assertEqual((cut_of(d), kept(d), shown(d), errors(d)), ((self.sid, "a1", False), ("a1", "a3"), ["first", "answer one"], []))

    def test_and_when_the_turn_still_ran(self):
        # (Told to stop, the stand-in's turn ends with no count of turns: the cut stood.)
        d = self.rewound("d12d2b")
        self.a_turn_begins(d)
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u3", "conversation": True}), {"ok": True, "text": "third"})
        self.assertEqual((cut_of(d), kept(d), shown(d), errors(d)), ((self.sid, "a1", False), ("a1", "a3"), ["first", "answer one"], []))


class ACopyOfAConversationWhoseCutNoLongerHolds(Rewound):
    """7D3: a copy is cut where it was cut, whatever its original went on to: so the
    look "does the file still end where it ended?" is not taken for a copy. Nor was it
    for one that is only now being made: /fork after "Go back" and something written
    behind the cut (a turn Claude Code died in, a "!" line) copied the conversation cut
    at the old point, without what the pane showed last."""

    def fork(self, d):
        self.assertTrue(d.handle({"op": "restart", "resume": True, "fork": True, "reason": "fork"})["ok"])

    def test_a_turn_claude_code_died_in_is_part_of_the_copy(self):
        d = self.rewound("d12d3a")
        self.a_turn_begins(d)
        self.dies(d)
        self.fork(d)
        self.assertEqual((cut_of(d), kept(d), errors(d)), ((self.sid, None, True), (None, None), []))
        self.assertEqual(shown(d), ["first", "answer one", "third", "twenty minutes of work"])

    def test_so_is_a_line_run_after_the_cut(self):
        d = self.rewound("d12d3b")
        more(self.path, tb.said_by("user", "b1", "a1", "noted after the cut"), tb.said_by("assistant", "b2", "b1", "and answered"))
        d.on_message({"type": "result", "subtype": "success", "num_turns": 0})
        self.fork(d)
        self.assertEqual((cut_of(d), kept(d), errors(d)), ((self.sid, None, True), (None, None), []))
        self.assertEqual(shown(d), ["first", "answer one", "noted after the cut", "and answered"])

    def test_what_went_on_in_a_terminal_is_and_the_pane_is_told_once(self):
        d = self.rewound("d12d3c")
        self.dies(d)
        more(self.path, tb.said_by("user", "t1", "a2", "said in the terminal"), tb.said_by("assistant", "t2", "t1", "answered in the terminal"))
        self.fork(d)
        self.assertEqual((cut_of(d), kept(d), errors(d)), ((self.sid, None, True), (None, None), [WENT_ON]))
        self.assertEqual(shown(d)[-1], "answered in the terminal")
        log = tb.log_of(d)
        self.assertGreater([n for n, e in enumerate(log) if e["d"].get("text") == WENT_ON][0], max(n for n, e in enumerate(log) if e["k"] == "h"))

    def test_a_cut_that_holds_is_copied_cut_and_stays_whatever_the_original_goes_on_to(self):
        d = self.rewound("d12d3d")
        self.fork(d)
        self.assertEqual((cut_of(d), kept(d), shown(d)), ((self.sid, "a1", True), ("a1", "a2"), ["first", "answer one"]))
        more(self.path, tb.said_by("user", "t1", "a2", "said in the terminal"))
        d.handle({"op": "restart", "resume": True, "reason": "restart"})
        self.assertEqual((cut_of(d), kept(d), errors(d)), ((self.sid, "a1", True), ("a1", "a2"), []))


class WhoOnlyReadsTheConversationBackWritesNothing(Rewound):
    """7H3: the rule "does the cut still hold?" marked a cut that had no mark (one an
    older build left) as it answered, and it is asked by those who only read the
    conversation back (`saved_to`, a log that starts over), not at a start alone. The
    start marks; the rule reads."""

    def test_a_cut_without_a_mark_is_marked_by_a_start_alone(self):
        d = self.rewound("d12h3a")
        del d.opts["at_end"]
        before = dict(d.opts)
        self.assertEqual((d.cut_holds(self.path), d.read_from(self.path), d.saved_to()), (True, "a1", "a1"))
        self.assertEqual(d.opts, before)
        d.handle({"op": "restart", "resume": True, "reason": "restart"})
        self.assertEqual((cut_of(d), kept(d)), ((self.sid, "a1", False), ("a1", "a2")))


class InParts:
    """A file on a disk that is nearly full: each write takes a part, and says how much."""

    def __init__(self, f, most):
        self.f, self.most = f, most

    def write(self, raw):
        return self.f.write(raw[:self.most])

    def __getattr__(self, name):
        return getattr(self.f, name)


def takes_then_full(f):
    disk = Full(f)
    disk.takes = 30000
    return disk


class ALogThatStartsOverOnANearlyFullDisk(unittest.TestCase):
    """7D4: the new log was written with one write of a file that has no buffer, and the
    count it answered was not looked at. Such a write may take a part and say so with no
    error, on the nearly full disk that made the log short of lines to begin with: 14
    of 50 lines were there, the log called itself whole, and the next line was glued to
    half a line."""

    def a_log(self):
        folder = tempfile.mkdtemp(prefix="mc-test-log-")
        log = bridge.Log(os.path.join(folder, "events.jsonl"), os.path.join(folder, "blobs"))
        self.addCleanup(lambda: log.f.close())
        for n in range(3):
            log.append("b", {"type": "note", "n": n})
        lines = [log.line("h", {"type": "user", "uuid": "u%d" % n, "message": {"role": "user", "content": "x" * 2000}}) for n in range(50)]
        return log, lines

    def on(self, disk):
        """The file a log starts over in is on that disk."""
        made = []
        opened_own = bridge.opened_own  # (how the daemon opens a slot's own files, the log's next among them)

        def opened(path, *how, **more_how):
            f = opened_own(path, *how, **more_how)
            if str(path).endswith(".again"):
                made.append(disk(f))
                return made[-1]
            return f

        patched = mock.patch.object(bridge, "opened_own", opened)
        patched.start()
        self.addCleanup(patched.stop)
        return made

    def read(self, log):
        with open(log.path, "rb") as f:
            return f.read()

    def gen(self, log):
        with open(os.path.join(os.path.dirname(log.path), "gen")) as f:
            return f.read()

    def test_a_write_that_takes_a_part_is_asked_again_for_the_rest(self):
        log, lines = self.a_log()
        self.on(lambda f: InParts(f, 30000))
        self.assertTrue(log.again(lines, log.seq))
        raw = self.read(log)
        self.assertEqual(([json.loads(line)["d"]["uuid"] for line in raw.split(b"\n")[:-1]], raw[-1:]), (["u%d" % n for n in range(50)], b"\n"))
        self.assertEqual((log.size, log.began, log.short, log.torn, log.dropped), (len(raw), len(raw), False, False, 0))
        log.append("c", {"type": "result", "num_turns": 1, "uuid": "r1"})
        self.assertEqual(json.loads(self.read(log).split(b"\n")[-2])["d"]["uuid"], "r1")

    def test_a_disk_that_takes_a_part_and_no_more_leaves_the_log_as_it_was(self):
        log, lines = self.a_log()
        log.short = True  # (lines are missing from it: what it was to start over for)
        before, gen, old = self.read(log), self.gen(log), log.f
        made = self.on(takes_then_full)
        self.assertFalse(log.again(lines, log.seq))
        self.assertEqual((self.read(log), self.gen(log), log.f, log.short, os.path.exists(log.path + ".again")), (before, gen, old, True, False))
        self.assertEqual([disk.f.closed for disk in made], [True])
        # The log is written on as before, and is still short of lines: tried again later.
        log.append("c", {"type": "result", "num_turns": 1, "uuid": "r1"})
        self.assertEqual((json.loads(self.read(log).split(b"\n")[-2])["d"]["uuid"], log.short), ("r1", True))

    def test_once_the_new_log_is_in_its_place_it_is_the_log_whatever_fails_next(self):
        # (The number readers go by is raised before and after: the second time is on the
        # same disk. Answered "not started over", the daemon wrote on into the old file.)
        log, lines = self.a_log()
        raise_it, calls = log.next_gen, []

        def next_gen():
            calls.append(1)
            if len(calls) == 2:
                raise OSError(28, "No space left on device")
            raise_it()

        log.next_gen = next_gen
        self.assertTrue(log.again(lines, log.seq))
        log.append("c", {"type": "result", "num_turns": 1, "uuid": "r1"})
        said = [json.loads(line)["d"].get("uuid") for line in self.read(log).split(b"\n")[:-1]]
        self.assertEqual((len(calls), said), (2, ["u%d" % n for n in range(50)] + ["r1"]))


def card(rid):
    return {"type": "control_request", "request_id": rid, "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": {"command": "ls"}}}


class WhatWasDroppedAndStillMatters(unittest.TestCase):
    """7D5: a log that is short of lines starts over, and is whole again, only while
    Claude Code runs and rests with no question open. A question's card that was
    dropped is the question that stays open: no pane ever showed it, and Claude waited
    until Stop. The daemon's word that Claude Code left, dropped, was never read back
    either: the pane said "working" with nobody there. Both are written behind the
    line that says what is missing, while they still hold."""

    def with_a_full_disk(self, slot):
        d, claude = tb.running(slot)
        d.log.f = disk = Full(d.log.f)
        claude.says({"type": "system", "subtype": "session_state_changed", "state": "running"})
        self.assertTrue(tb.until(lambda: d.state == "running"))
        disk.full = True
        return d, claude, disk

    def since(self, d, n):
        return [(e["d"].get("type"), e["d"].get("dropped") or e["d"].get("request_id") or e["d"].get("code")) for e in tb.log_of(d)[n:]]

    def test_a_question_s_card_is_written_once_the_log_can_be(self):
        d, claude, disk = self.with_a_full_disk("d12d5a")
        before = len(tb.log_of(d))
        claude.says(card("q1"))
        self.assertTrue(tb.until(lambda: "q1" in d.pending and d.log.dropped))
        disk.full = False
        d.tend_log()
        self.assertEqual(self.since(d, before), [("error", 1), ("control_request", "q1")])
        self.assertEqual(tb.log_of(d)[-1]["d"], card("q1"))
        numbers = [e["s"] for e in tb.log_of(d)]
        self.assertEqual(numbers, sorted(set(numbers)))
        # Once: the next look and the next line bring it no second time.
        d.tend_log()
        d.note("stderr", text="said later")
        self.assertEqual(self.since(d, before), [("error", 1), ("control_request", "q1"), ("stderr", None)])

    def test_not_one_that_was_answered_or_taken_back_meanwhile(self):
        d, claude, disk = self.with_a_full_disk("d12d5b")
        before = len(tb.log_of(d))
        claude.says(card("q1"))
        claude.says(card("q2"))
        claude.says({"type": "control_cancel_request", "request_id": "q1"})
        self.assertTrue(tb.until(lambda: list(d.pending) == ["q2"] and d.log.dropped == 3))
        disk.full = False
        d.note("stderr", text="said later")
        self.assertEqual(self.since(d, before), [("error", 3), ("control_request", "q2"), ("stderr", None)])

    def test_a_disk_that_fills_again_under_it_keeps_it_for_the_next_time(self):
        d, claude, disk = self.with_a_full_disk("d12d5c")
        before = len(tb.log_of(d))
        claude.says(card("q1"))
        self.assertTrue(tb.until(lambda: "q1" in d.pending and d.log.dropped))
        disk.full, disk.takes = False, 10 ** 6  # room for one write more: the line that says what is missing
        d.tend_log()
        self.assertEqual((self.since(d, before), d.log.dropped), ([("error", 1)], 1))
        disk.full = False
        d.tend_log()
        self.assertEqual(self.since(d, before), [("error", 1), ("error", 1), ("control_request", "q1")])

    def test_claude_code_s_end_is(self):
        d, claude, disk = self.with_a_full_disk("d12d5d")
        before = len(tb.log_of(d))
        claude.end(1)
        self.assertTrue(tb.until(lambda: d.state == "exited" and d.log.dropped))
        disk.full = False
        d.tend_log()
        self.assertEqual(self.since(d, before), [("error", 1), ("exit", 1)])

    def test_not_the_end_of_one_that_was_started_again_since(self):
        d, claude, disk = self.with_a_full_disk("d12d5e")
        before = len(tb.log_of(d))
        claude.end(1)
        self.assertTrue(tb.until(lambda: d.state == "exited" and d.log.dropped))
        self.assertTrue(d.handle({"op": "user", "text": "on", "uuid": "m1"})["ok"])
        self.assertEqual((len(d.started), d.started[-1].poll()), (2, None))
        disk.full = False
        d.tend_log()
        said = self.since(d, before)
        self.assertEqual((said[0][0], [kind for kind, _ in said if kind == "exit"]), ("error", []))


class ALogThatEndsInHalfALine(unittest.TestCase):
    """7D6: a line that broke in its middle (the disk was full) stays as it is until the
    daemon can write again. A read that waits took those bytes for news, found no whole
    line in them, and answered at once with nothing and "there is more": the pane asked
    again at once, one start of python each time, for as long as the disk stayed full.
    Half a line is no news yet: the read waits on, and says "more" only of whole lines."""

    ONE = b'{"s":1,"t":1,"k":"b","d":{"type":"bridge"}}\n'
    TWO = b'{"s":2,"t":2,"k":"c","d":{"type":"x"}}\n'
    HALF = b'{"s":3,"t":3,"k":"c","d":{"type":"assistant","message":{"content":[{"type":"text","text":"half of a li'

    def timed(self, *argv):
        began = time.time()
        head, body = tail_of(*argv)
        return head, body, time.time() - began

    def test_a_read_that_waits_waits_on(self):
        for n, how in enumerate(((), ("--past",), ("--raw",))):
            slot = "d12d6a%d" % n
            tb.a_slot(slot, [self.ONE, self.HALF])
            head, body, took = self.timed(slot, str(len(self.ONE)), "--wait", "0.4", *how)
            self.assertEqual((head["from"], head["o"], body, "more" in head), (len(self.ONE), len(self.ONE), b"", False), how)
            self.assertGreaterEqual(took, 0.4, how)

    def test_so_does_one_from_the_log_s_start(self):
        tb.a_slot("d12d6b", [self.HALF])
        head, body, took = self.timed("d12d6b", "0", "--wait", "0.4")
        self.assertEqual((head["from"], head["o"], body, "more" in head, "snapshot" in head), (0, 0, b"", False, False))
        self.assertGreaterEqual(took, 0.4)

    def test_one_that_does_not_wait_says_nothing_of_more(self):
        tb.a_slot("d12d6c", [self.ONE, self.HALF])
        for how in ((), ("--past",)):
            head, body = tail_of("d12d6c", str(len(self.ONE)), *how)
            self.assertEqual((head["o"], body, "more" in head), (len(self.ONE), b"", False), how)

    def test_the_whole_lines_before_it_go_out_at_once_with_no_word_of_more(self):
        tb.a_slot("d12d6d", [self.ONE, self.TWO, self.HALF])
        for how in ((), ("--past",)):
            head, body, took = self.timed("d12d6d", str(len(self.ONE)), "--wait", "20", *how)
            self.assertEqual((head["o"], body, "more" in head), (len(self.ONE + self.TWO), self.TWO, False), how)
            self.assertLess(took, 10, how)
        head, body = tail_of("d12d6d", "0")
        self.assertEqual((head["o"], body, head.get("snapshot"), "more" in head), (len(self.ONE + self.TWO), self.ONE + self.TWO, True, False))

    def test_more_is_said_where_a_whole_line_is_left(self):
        tb.a_slot("d12d6e", [self.ONE, self.TWO, self.TWO, self.HALF])
        head, body = tail_of("d12d6e", str(len(self.ONE)), "--max", "10")
        self.assertEqual((head["o"], body, head.get("more")), (len(self.ONE + self.TWO), self.TWO, True))

    def test_it_is_answered_once_the_line_is_ended(self):
        folder = tb.a_slot("d12d6f", [self.ONE, self.HALF])
        rest = b'\n{"s":4,"t":4,"k":"b","d":{"type":"error","dropped":1}}\n'

        def ended():
            with open(os.path.join(folder, "events.jsonl"), "ab") as f:
                f.write(rest)

        timer = threading.Timer(0.3, ended)
        timer.start()
        self.addCleanup(timer.cancel)
        head, body, took = self.timed("d12d6f", str(len(self.ONE)), "--wait", "20")
        self.assertEqual((head["o"], body, "more" in head), (len(self.ONE + self.HALF + rest), self.HALF + rest, False))
        self.assertLess(took, 10)

    def test_the_half_line_is_read_once_while_it_stays_as_it_is(self):
        tb.a_slot("d12d6g", [self.ONE, self.HALF])
        reads = []

        reads_it = tb.tail._reads  # (the one way the reader opens a slot's file to read: 14S2)

        def opened(path):
            if str(path).endswith("events.jsonl"):
                reads.append(path)
            return reads_it(path)

        with mock.patch.object(tb.tail, "_reads", opened), mock.patch.object(tb.tail, "IDLE_NAP", 0.01):
            self.timed("d12d6g", str(len(self.ONE)), "--wait", "0.3")
        self.assertEqual(len(reads), 1)


class WhatAClaudeCodeStillSaysAfterTheDaemonGaveUpWaiting(Rewound):
    """7D's "not reached": Claude Code's last words are waited for three seconds when it
    is ended. Where they do not end by then (a child of it holds its output open), the
    thread that reads it lived on beside the next Claude Code's, and whatever it read
    was taken as if the next one had said it."""

    def test_it_is_not_the_next_one_s_word(self):
        d = self.two_turns("d12late")
        old, reader = d.started[-1], d.reader
        # Ended, its output stays open: something it started still holds it.
        old.end = lambda code: old.done.set() if old.code is not None else (setattr(old, "code", code), old.done.set())
        with mock.patch.object(bridge, "LAST_WORDS_S", 0.05):
            self.assertEqual(d.handle({"op": "rewind", "uuid": "u2", "conversation": True}), {"ok": True, "text": "second"})
        self.assertEqual((cut_of(d), kept(d), reader.is_alive(), d.reader is not reader), ((self.sid, "a1", False), ("a1", "a2"), True, True))
        lines = len(tb.log_of(d))
        # The turn's end it had still to say, the name of a conversation, a question: late.
        old.says({"type": "result", "subtype": "error_during_execution", "is_error": True, "num_turns": 2, "uuid": "late-end"})
        old.says({"type": "system", "subtype": "init", "session_id": "sess-that-was-left", "model": "m"})
        old.says(card("q-late"))
        os.close(old.mouth)
        os.close(old.err)
        self.assertTrue(tb.until(lambda: not reader.is_alive()))
        self.assertEqual((kept(d), d.session_id, list(d.pending), d.state), (("a1", "a2"), self.sid, [], "starting"))
        self.assertEqual((tb.log_of(d)[lines:], d.started[-1].poll()), ([], None))
        # The one that runs is heard as ever.
        d.started[-1].says({"type": "result", "subtype": "success", "num_turns": 1})
        self.assertTrue(tb.until(lambda: kept(d) == (None, None)))


class ADaemonThatTakesLongToEnd(unittest.TestCase):
    """7D's "not reached": `ensure` waited ten seconds for a daemon on its way out and
    then answered how to start the next one, gone or not. A daemon may take longer (it
    ends Claude Code first, which runs the person's SessionEnd hooks); the pane's start
    then met the terminal's name taken by a daemon that lives, took that for a start,
    and was left with a conversation asleep."""

    THIS = os.path.abspath(bridge.__file__)

    def going(self, **more_keys):
        return dict({"state": "idle", "session_id": "S", "pid": 4242, "file": self.THIS, "stopping": True}, **more_keys)

    def test_no_start_is_answered_while_it_still_holds_the_slot(self):
        for n, (left, how) in enumerate(((self.going(replaced=True), {}), (self.going(replaced=True), {"replace": True}), (self.going(), {"wake": True}))):
            reply, told, signals, _ = ensure_beside("d12e%d" % n, left, ends_after=None, **how)
            self.assertEqual((reply, told, signals), ({"started": False, "ending": True, "meta": left}, [], []), how)

    def test_nor_while_one_of_an_older_build_that_was_told_to_end_has_not(self):
        left = {"state": "idle", "session_id": "S", "pid": 4242, "file": "/an/older/bridge.py"}
        reply, told, signals, _ = ensure_beside("d12e8", left, ends_after=None)
        self.assertEqual((reply, told, signals), ({"started": False, "ending": True, "meta": left}, ["status", "stop"], []))

    def test_one_that_takes_fifteen_seconds_is_waited_for_and_the_next_is_started(self):
        # (A look every tenth of a second.)
        for n, left in enumerate((self.going(replaced=True), {"state": "idle", "session_id": "S", "pid": 4242, "file": "/an/older/bridge.py"})):
            reply, _told, signals, looks = ensure_beside("d12e9%d" % n, left, ends_after=150)
            self.assertEqual((reply.get("name"), "serve" in reply["start"]["argv"], signals, looks >= 151), ("mc-d12e9%d" % n, True, [], True), left)


# A "daemon" (this program), its "Claude Code" (a child of it) and a command of that one
# nested so many processes deep (argv 2), in a session of its own as Claude Code runs a
# command: what the daemon says of that caller. Every process of it ends by itself: the
# caller once the daemon has looked and closed, each one above it once its child has.
A_CALLER_NESTED_DEEP = """
import json, os, socket, sys, tempfile
sys.path.insert(0, sys.argv[1])
import bridge
depth = int(sys.argv[2])
folder = tempfile.mkdtemp(prefix="mc-test-deep-")
path = os.path.join(folder, "s")
server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
server.bind(path)
server.listen(1)
server.settimeout(20)

def nest(n, first=False):
    if first:
        os.setsid()
    if n == 0:
        caller = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        caller.settimeout(20)
        caller.connect(path)
        try:
            caller.recv(1)
        except OSError:
            pass
        os._exit(0)
    pid = os.fork()
    if pid == 0:
        nest(n - 1)
    os.waitpid(pid, 0)
    os._exit(0)

claude = os.fork()
if claude == 0:
    pid = os.fork()
    if pid == 0:
        nest(depth - 1, first=True)
    os.waitpid(pid, 0)
    os._exit(0)

class Claude:
    pid = claude
    def poll(self):
        return None

class TheDaemon:
    proc = Claude()

conn, _ = server.accept()
refused = bridge.Daemon.from_claude(TheDaemon(), conn)
parents = bridge.parents_of(bridge.peer_pid(conn)) or []
print(json.dumps({"refused": refused, "parents": len(parents), "claude": claude in parents}))
conn.close()
server.close()
os.unlink(path)
os.rmdir(folder)
os.waitpid(claude, 0)
"""


class ACallerWhoseParentsAreNotAllKnown(unittest.TestCase):
    """7S3: who calls is told by its parents, read up to pid 1 and no further than 64 of
    them. A command of the session's own Claude Code that was nested deeper than that
    had neither the Claude Code nor the daemon among the parents that were read, and
    passed: it could answer the session's cards and choose its mode. A chain that does
    not reach the top says nothing of where the caller comes from: refused."""

    def nested(self, depth):
        done = subprocess.run([sys.executable, "-c", A_CALLER_NESTED_DEEP, tb.MOD, str(depth)], capture_output=True, text=True, timeout=60,
                              cwd=tempfile.mkdtemp(prefix="mc-test-cwd-"))
        self.assertEqual(done.returncode, 0, done.stderr[-2000:])
        return json.loads(done.stdout.strip().split("\n")[-1])

    def test_a_command_of_claude_code_nested_seventy_deep_is_refused_as_one_nested_five_deep_is(self):
        near = self.nested(5)
        self.assertEqual((near["refused"], near["claude"], near["parents"] < 64), (True, True, True))
        # (Its Claude Code is the 71st parent: beyond what is read.)
        self.assertEqual(self.nested(70), {"refused": True, "parents": 64, "claude": False})

    def test_which_chains_reach_the_top(self):
        up = {n: n - 1 for n in range(2, 300)}  # 299 under 298 … under 2 under 1
        for pid, whole in ((10, True), (65, True), (66, False), (299, False)):
            parents = bridge.parents_of(pid, up.get)
            self.assertEqual((bridge.to_the_top(parents), len(parents)), (whole, min(pid - 1, 64)), pid)
        # One the system itself started (its parent is 0), and pid 1 itself.
        self.assertEqual([bridge.to_the_top(bridge.parents_of(pid, {7: 0, 8: 7}.get)) for pid in (8, 7, 1)], [True, True, True])
        # A parent that was gone at both looks: what is above it is not known.
        self.assertEqual((bridge.parents_of(5, {5: 4, 4: 3}.get), bridge.to_the_top([4, 3])), ([4, 3], False))


if __name__ == "__main__":
    unittest.main()
