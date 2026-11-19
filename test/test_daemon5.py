"""The daemon and its two small programs after the fifth pass of the reviews: where Claude
Code keeps its files, a sender's socket, the state between two turns of a queue, what a
log that starts over keeps, a letter that most names hold, a process started this moment.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import gc
import io
import json
import os
import random
import re
import sys
import tempfile
import threading
import time
import types
import unittest
import warnings
from contextlib import redirect_stdout
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon4 as t4

bridge, tail, send = tb.bridge, tb.tail, tb.send


def left_open(work):
    """The sockets `work` made and did not close: python says so when it throws one away."""
    with warnings.catch_warnings(record=True) as said:
        warnings.simplefilter("always")
        try:
            work()
        except OSError:
            pass
        gc.collect()
    return [str(w.message) for w in said if issubclass(w.category, ResourceWarning) and "socket" in str(w.message)]


class ASendersSocket(unittest.TestCase):
    """A sender tries a daemon's socket until it is there, or gives up: each socket it
    made is closed, the ones that could not connect too."""

    def sent(self, *argv):
        out = io.StringIO()
        with redirect_stdout(out):
            code = send.main(list(argv))
        return code, json.loads(out.getvalue())

    def test_a_socket_that_could_not_connect_is_closed(self):
        tb.a_slot("d5z2a")
        got = []
        self.assertEqual(left_open(lambda: got.append(self.sent("d5z2a", "e30="))), [])
        self.assertEqual((got[0][0], got[0][1]["dead"]), (0, True))
        # Tried again and again while a daemon may still be starting: none of them is left.
        started = time.time()
        self.assertEqual(left_open(lambda: got.append(self.sent("d5z2a", "e30=", "--wait-sock", "0.3"))), [])
        self.assertGreaterEqual(time.time() - started, 0.3)
        self.assertEqual(got[1][1]["dead"], True)

    def test_a_socket_whose_daemon_answered_or_did_not_is_closed(self):
        with tb.Served("d5z2b") as d:
            got = []
            self.assertEqual(left_open(lambda: got.append(self.sent("d5z2b", "eyJvcCI6InN0YXR1cyJ9"))), [])  # {"op":"status"}
            self.assertEqual(got[0][1]["meta"]["slot"], "d5z2b")
            # One that breaks off in the middle (the daemon's answer does not come).
            with mock.patch.object(d, "handle", lambda cmd: time.sleep(0.5) or {"ok": True}), mock.patch.object(send, "socket", Hasty(send.socket)):
                self.assertEqual(left_open(lambda: got.append(self.sent("d5z2b", "eyJvcCI6InN0YXR1cyJ9"))), [])
            self.assertIn("did not answer", got[1][1]["error"])

    def test_the_daemons_own_sender_closes_its_socket_too(self):
        tb.a_slot("d5z2c")
        self.assertEqual(left_open(lambda: bridge.talk("d5z2c", {"op": "status"}, timeout=1)), [])
        with tb.Served("d5z2d") as d:
            self.assertEqual(left_open(lambda: bridge.talk("d5z2d", {"op": "status"}, timeout=5)), [])
            with mock.patch.object(d, "handle", lambda cmd: time.sleep(0.5) or {"ok": True}):
                self.assertEqual(left_open(lambda: bridge.talk("d5z2d", {"op": "status"}, timeout=0.1)), [])


class Hasty:
    """The socket module for a sender that does not wait long for its answer."""

    def __init__(self, real):
        self.real = real

    def __getattr__(self, name):
        return getattr(self.real, name)

    def socket(self, *how):
        class Quick(self.real.socket):
            def settimeout(self, seconds):
                super().settimeout(0.1)

        return Quick(*how)


class Clock:
    """bridge.py's clock: what this thread sleeps is noted and takes no time. Everything
    else is `time` as it is (other daemons of the run sleep as they did)."""

    def __init__(self):
        self.slept = []
        self.me = threading.get_ident()

    def __getattr__(self, name):
        return getattr(time, name)

    def sleep(self, seconds):
        if threading.get_ident() == self.me:
            self.slept.append(seconds)
        else:
            time.sleep(seconds)


@unittest.skipUnless(os.path.isdir("/proc/self"), "no /proc here")
class AProcessStartedThisMoment(unittest.TestCase):
    """For a moment after a start a process's arguments read as none (it is becoming the
    program it was started as), as they do for one that is over. The daemon reads again
    before it takes a process that is still there for gone: it left a live Claude Code
    of the daemon before running, and could start a second one beside it."""

    def setUp(self):
        self.started = []

    def tearDown(self):
        for proc in self.started:
            if proc.poll() is None:
                proc.kill()
            proc.wait()

    def process(self, *argv):
        self.started.append(tb.a_process(*argv))
        return self.started[-1]

    def reads_empty(self, pid, times=1):
        """The arguments of that process read as none, the first so many times they are
        asked for. Answers the patch and the list of the reads."""
        real, reads = open, []

        def opened(path, *how, **more):
            if path == "/proc/%d/cmdline" % pid:
                reads.append(path)
                if len(reads) <= times:
                    return io.BytesIO(b"")
            return real(path, *how, **more)

        return mock.patch("builtins.open", opened), reads

    def test_arguments_that_read_empty_once_are_read_again(self):
        mine = self.process("one", "two", "--three")
        patch, reads = self.reads_empty(mine.pid)
        with patch:
            self.assertEqual(bridge.arguments_of(mine.pid)[-3:], ["one", "two", "--three"])
        self.assertEqual(len(reads), 2)
        # And listed among this user's processes.
        patch, reads = self.reads_empty(mine.pid)
        with patch:
            self.assertEqual(dict(bridge.processes())[mine.pid][-3:], ["one", "two", "--three"])

    def test_the_claude_code_a_killed_daemon_left_is_ended_though_its_arguments_read_empty_at_first(self):
        session = "sess-d5t7-%d" % os.getpid()
        left = self.process(*tb.CLAUDES, "--resume", session)
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript(session, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        os.makedirs(bridge.slot_dir("d5t7a"), exist_ok=True)
        bridge.write_json(os.path.join(bridge.slot_dir("d5t7a"), "meta.json"), {"session_id": session, "claude_pid": left.pid, "opts": {"cwd": cwd}})
        d = tb.a_daemon("d5t7a", cwd=cwd, resume=session)
        patch, reads = self.reads_empty(left.pid)
        with patch:
            d.spawn(d.session_id)
        self.assertEqual(left.wait(5), -bridge.signal.SIGTERM)
        self.assertEqual(len(tb.alive(d)), 1)

    def test_a_terminal_started_this_moment_is_found_on_the_conversation(self):
        session = "sess-d5t7b-%d" % os.getpid()
        terminal = self.process("claude", "--resume", session)
        patch, reads = self.reads_empty(terminal.pid)
        with patch:
            self.assertEqual((bridge.holder_of(session) or (None,))[0], terminal.pid)

    def test_a_process_that_is_over_or_gone_is_said_at_once(self):
        mine = self.process("one")
        mine.kill()
        self.assertTrue(tb.until(lambda: bridge.has_ended(mine.pid)))
        clock = Clock()
        with mock.patch.object(bridge, "time", clock):
            # Over, its number not collected yet: nothing is waited for.
            self.assertEqual(bridge.arguments_of(mine.pid), [])
            mine.wait()
            self.assertEqual(bridge.arguments_of(mine.pid), [])
        self.assertEqual(clock.slept, [])
        # One that lives and never shows any (a program can wipe its own) is not asked for ever.
        other = self.process("two")
        patch, reads = self.reads_empty(other.pid, times=1000)
        started = time.time()
        with patch:
            self.assertEqual(bridge.arguments_of(other.pid), [])
        self.assertLess(time.time() - started, 1)
        self.assertGreater(len(reads), 2)


class ALetterThatMostNamesHold(unittest.TestCase):
    """One letter that begins no name (or too few names to fill the list) is held by the
    last part of most names of a repository. Those are not looked at one by one: the
    first lines found say how short a name must be to be shown, and only lines that
    short are sought."""

    def test_the_answer_is_the_same_and_most_names_are_not_looked_at(self):
        names = tb.many_names(20000)
        raw = bridge.laid_out([n.encode() for n in names])
        for query in ("e", "o", "n", "d", "x"):
            self.assertEqual(bridge.search_files(raw, query, 40), tb.ranked_as_before(names, query, 40), query)
            # (Counted in lines of Python run, not timed: test_bridge.py `steps`. Before,
            # such a letter took between a third and two thirds of scoring every name.)
            now, before = tb.steps(lambda: bridge.search_files(raw, query, 40)), tb.steps(lambda: tb.ranked_as_before(names, query, 40))
            self.assertLess(now * 6, before, "%s: %d steps now, %d name by name" % (query, now, before))

    def test_the_names_shown_are_the_right_ones_wherever_they_lie(self):
        # Names that hold the letter in their last part in every way that matters: at its
        # start (few: they come first however long), further in (the many), in a folder
        # only, in letters beyond ASCII, of the same length (shown by name).
        rnd = random.Random(5)
        ends = ["ze", "aze.py", "index.e", "tree", "e", "x/e", "le.md", "abcdefgh.json", "né.txt", "Entry.go", "E", "stem/leaf"]
        names = ["lib/%s%d/%s" % (rnd.choice(["web", "core", "tests", "e", "x"]), n, rnd.choice(ends)) for n in range(1500)] + \
                ["pkg/%d.py" % n for n in range(300)] + ["be", "ae", "ce.c", "a/be", "long/er/path/to/ze", "e-first-and-very-long-name-indeed.txt",
                                                         "docs/é.md", "docs/èe.md", "zz/ee", "ee"]
        orders = {"by name": sorted(names), "short first": sorted(names, key=len), "long first": sorted(names, key=len, reverse=True),
                  "mixed": rnd.sample(names, len(names))}
        with mock.patch.object(bridge, "MANY", 30):
            for order, listed in orders.items():
                for kept in (bridge.laid_out([n.encode() for n in listed]), "\n".join(listed).encode()):
                    for query in ("e", "E", "a", "x", "z", "t", "é", ".", "-", "1"):
                        for limit in (1, 3, 12, 40, 500):
                            self.assertEqual(bridge.search_files(kept, query, limit), tb.ranked_as_before(listed, query, limit),
                                             (order, query, limit))


def told_to_herdr(d):
    """Makes a test's daemon tell herdr-core how it stands, as a real one does (what
    `hc ls` shows and `hc wait` waits on); answers the list of what it was told."""
    told = []
    out = types.SimpleNamespace(write=lambda text: told.extend(re.findall(r"state=(\w+)", text)), flush=lambda: None)

    def report(state, kind=None):
        with mock.patch.object(bridge.sys, "stdout", out):
            bridge.Daemon.report(d, state, kind)

    d.report = report
    return told


class BetweenTwoTurnsOfAQueue(unittest.TestCase):
    """A message typed ahead starts the next turn the moment a turn ends. Claude Code does
    not rest in between and does not say that it does: after the turn's `result` come the
    queued message's `started` and the next turn, and `idle` only after the last one
    (seen with 2.1.328). The daemon does not say so either: taken for idle, it would be
    replaced or put to sleep in the middle of the queued turn, and `hc wait` would
    return."""

    def a_turn_with_a_message_typed_ahead(self, slot):
        talk = t4.Talk(slot)
        d = talk.d
        told = told_to_herdr(d)
        talk.begins()
        talk.says(t4.tb_event({"type": "message_start", "message": {"id": "msg_0"}}))
        talk.answers()
        self.assertEqual(d.handle({"op": "user", "text": "typed ahead", "uuid": "ahead"}), {"ok": True})
        talk.says({"type": "command_lifecycle", "command_uuid": "ahead", "state": "queued"})
        talk.ends(rests=False)
        talk.says({"type": "command_lifecycle", "command_uuid": "u1", "state": "completed"})
        return talk, told

    def test_the_daemon_is_at_work_until_claude_code_says_that_it_rests(self):
        talk, told = self.a_turn_with_a_message_typed_ahead("d5z3a")
        d = talk.d
        # What a pane's stand-in asks (the daemon's status), what herdr-core was told.
        self.assertEqual((d.state, d.handle({"op": "status"})["meta"]["state"], told), ("running", "running", ["working"]))
        self.assertEqual(bridge.read_json(os.path.join(d.dir, "meta.json"))["state"], "running")
        # Nobody reads for an hour, the pane said it closed: it is not put to sleep.
        self.assertFalse(bridge.should_reap(3600, d.state, d.pending, d.background, d.scheduled, time.time()))
        # A newer bridge file does not replace it under the queued turn.
        reply, asked = tb.Replace().ensure("d5z3a-e", dict(d.meta(), file="/somewhere/bridge_0123.py"))
        self.assertEqual((asked, reply["started"], reply["stale"]), (["status"], False, True))
        # The queued turn, as Claude Code says it: no word of its state before it has ended.
        talk.says({"type": "command_lifecycle", "command_uuid": "ahead", "state": "started"},
                  {"type": "system", "subtype": "init", "session_id": talk.session, "model": "claude-x", "permissionMode": "default"},
                  {"type": "system", "subtype": "status", "status": "requesting"})
        self.assertEqual((d.state, told), ("running", ["working"]))
        talk.n += 1
        talk.answers()
        talk.ends(rests=False)
        self.assertEqual((d.state, told), ("running", ["working"]))
        talk.says({"type": "command_lifecycle", "command_uuid": "ahead", "state": "completed"},
                  {"type": "system", "subtype": "session_state_changed", "state": "idle"})
        self.assertEqual((d.state, d.at_rest, told), ("idle", True, ["working", "idle"]))
        self.assertTrue(bridge.should_reap(3600, d.state, d.pending, d.background, d.scheduled, time.time()))

    def test_ended_between_them_the_turn_that_may_have_begun_is_waited_for(self):
        # (A daemon that took itself for idle gave an ending turn half a second.)
        talk, _ = self.a_turn_with_a_message_typed_ahead("d5z3b")
        d, claude = talk.d, talk.claude
        claude.turn_ends = threading.Event()
        waited = []
        with mock.patch.object(bridge, "HEARD_S", 0.05), mock.patch.object(bridge, "TURN_END_S", 2.0):
            ending = tb.apart(lambda: d.handle({"op": "stop", "wait": True}))
            self.assertTrue(tb.until(lambda: claude.asked("interrupt")))
            time.sleep(0.3)  # longer than a Claude Code at rest is given to say that it heard
            waited.append(claude.closed.is_set())
            claude.turn_ends.set()
            self.assertEqual(ending()[0]["gone"], True)
        self.assertEqual(waited, [False])

    def test_a_claude_code_that_does_not_say_how_it_stands_is_taken_to_rest_at_a_turns_end(self):
        # (One from before it said so, or told not to: CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS.)
        d, claude = tb.running("d5z3c")
        told = told_to_herdr(d)
        d.note_branch = lambda: None
        self.assertEqual(d.handle({"op": "user", "text": "one", "uuid": "u1"}), {"ok": True})
        self.assertEqual(d.state, "running")
        d.on_message({"type": "stream_event", "event": {"type": "message_start", "message": {"id": "m1"}}, "parent_tool_use_id": None})
        d.on_message({"type": "result", "subtype": "success", "num_turns": 1})
        self.assertEqual((d.state, told), ("idle", ["working", "idle"]))
        # The next Claude Code of the same daemon is asked anew.
        talk = t4.Talk("d5z3d")
        talk.turn()
        self.assertTrue(talk.d.tells_state)
        self.assertEqual(talk.d.handle({"op": "restart", "resume": True})["ok"], True)
        self.assertFalse(talk.d.tells_state)


if __name__ == "__main__":
    unittest.main()
