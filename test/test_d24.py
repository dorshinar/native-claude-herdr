"""Pass 24, the daemon's items: both in the reach of 23D2, a Claude Code that is dead
while something else holds its output open.

24D1: 23D2's look says such an end after LAST_WORDS_S (three to five seconds). /exit,
/terminal or a signal before that: `kill_claude` waited for the reader, gave up, and
wrote the Claude Code off (`unheard`) with its end unsaid: no `exit` line before
`bridge_exit`, and the pane, which reads `bridge_exit` against the state the log left
(store.js, `bridge_exit`: `running` or `requires_action` there is a turn cut off from
outside), showed "cut off" after the person's own /exit. /restart, /clear and a message
that wakes had the same Claude Code with no `exit` before their `reset`. Whoever gives
up on a Claude Code's last words says its end now, where it is over: once, and with
nothing of it taken behind that.

THE ORDER THE PANE NEEDS (pinned by `in_order`): the Claude Code's `exit` line stands
before `bridge_exit` (before `reset` and the next `spawn`, where another is started),
and between the two there is no line of that Claude Code's (kind `c`: its word on its
state, a piece of an answer, a card) and no message of the person's: each of those
puts the pane's state back to `running` or `requires_action`.

24D2: 23D2's look began its wait again at every line the reader took. A third process
that says a line into the dead Claude Code's output more often than every LAST_WORDS_S
kept the state `running` for as long as it spoke. The wait has an end no line moves:
LAST_WORDS_MOST_S from when the process was first seen over.

Pass 26 (the performance lens): these two classes waited 47 s on real seconds (the
daemon's look once a second, three seconds of last words, a holder that speaks for
three more). The waits are patched down here (LOOK, and each class's own), each kept
apart from the next by what a loaded machine adds: a holder that speaks every tenth of a
second against a wait of six tenths (it was every half second against one second: the
same half second of slack), the bound that no line moves three times the wait as before.
What each test holds is what it held (the tests lens' mutants G01 to G13 against this
file: see the ledger, "Left by d26").
Run: timeout 200 python3 -m unittest discover -s test -p 'test_d24.py' -v
"""
import os
import signal
import subprocess
import sys
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb

bridge = tb.bridge
LOOK = 0.25  # the daemon's own clock in these tests (bridge.LOOK_S: a second)

# Claude Code as a process of its own (the daemon reads a real pipe, which stays open
# while anybody holds it). It answers what it is asked; at the first message of the
# person it says `running` and then, by its second argument:
#   holds     starts a child that keeps its stdout and stderr and says nothing (in a
#             session of its own), writes the child's number, and dies (exit 1)
#   feeds:S   the same, and the child says a line every S seconds (for 25 s at most):
#             a message of Claude's, "fed 1", "fed 2", …, which the daemon writes as it
#             comes and the pane reads as a turn under way
#   slow      LIVES, says eight lines 0.25 s apart, and ends (exit 0)
#   dies      dies (exit 1)
#   stays     stays
STAND_IN = r"""
import json, os, subprocess, sys, time
pidfile, how = sys.argv[1], sys.argv[2]
FEEDS = '''
import json, sys, time
every, began, n = float(sys.argv[1]), time.time(), 0
while time.time() - began < 25:
    time.sleep(every)
    n += 1
    print(json.dumps({'type': 'assistant', 'message': {'role': 'assistant', 'content': [{'type': 'text', 'text': 'fed %d' % n}]}}), flush=True)
'''
def say(what):
    print(json.dumps(what), flush=True)
for line in sys.stdin:
    m = json.loads(line)
    if m.get('type') == 'control_request':
        say({'type': 'control_response', 'response': {'subtype': 'success', 'request_id': m['request_id'], 'response': {}}})
        if m['request'].get('subtype') == 'interrupt':  # (told to stop, its turn ends, as Claude Code's does)
            say({'type': 'result', 'subtype': 'error_during_execution', 'is_error': True})
    elif m.get('type') == 'user':
        say({'type': 'system', 'subtype': 'session_state_changed', 'state': 'running'})
        child = None
        if how == 'holds':
            child = subprocess.Popen(['sleep', '25'], stdin=subprocess.DEVNULL, start_new_session=True)
        elif how.startswith('feeds:'):
            child = subprocess.Popen([sys.executable, '-I', '-S', '-c', FEEDS, how[6:]], stdin=subprocess.DEVNULL, start_new_session=True)
        if child:
            with open(pidfile + '.tmp', 'w') as f:
                f.write(str(child.pid))
            os.rename(pidfile + '.tmp', pidfile)
        if how == 'slow':
            for n in range(8):
                time.sleep(0.25)
                say({'type': 'system', 'subtype': 'status', 'status': 'word %d' % n})
            os._exit(0)
        if how != 'stays':
            os._exit(1)
"""


def fed(msg):
    """The words of a line the holder of the pipe said (see STAND_IN), or None."""
    if msg.get("type") != "assistant":
        return None
    said = [part.get("text") for part in (msg.get("message") or {}).get("content") or [] if isinstance(part, dict)]
    return said[0] if said and str(said[0]).startswith("fed ") else None


class Held(unittest.TestCase):
    """A daemon whose `run` is on a thread of the test and whose Claude Code is the
    stand-in above."""

    def setUp(self):
        self.pids = []
        look = mock.patch.object(bridge, "LOOK_S", LOOK)
        look.start()
        self.addCleanup(look.stop)  # (behind the daemon's end: what is added later is done first)
        self.addCleanup(self.end_mine)

    def end_mine(self):
        # Only what this class started: the stand-ins (each its own group), and the
        # child of one by the number it wrote.
        for pid in self.pids:
            try:
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass

    def serves(self, slot, *hows):
        """A daemon at rest whose own loop runs: the first Claude Code it starts is of
        the first kind in `hows`, the next of the next (and of the last from there on)."""
        d = tb.a_daemon(slot)
        d.held_by_pid = os.path.join(d.cwd, "holder")
        script = os.path.join(d.cwd, "standin.py")
        with open(script, "w") as f:
            f.write(STAND_IN)
        d.launched = []

        def launch(argv, env):
            how = hows[min(len(d.launched), len(hows) - 1)]
            proc = subprocess.Popen([sys.executable, "-I", "-S", script, "%s-%d" % (d.held_by_pid, len(d.launched)), how], stdin=subprocess.PIPE,
                                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0, start_new_session=True)
            self.pids.append(proc.pid)
            d.launched.append(proc)
            return proc

        d.launch = launch
        thread = threading.Thread(target=d.run, daemon=True)
        thread.start()
        self.addCleanup(thread.join, 20)
        self.addCleanup(d.ending.set)
        self.addCleanup(setattr, d, "stopping", True)
        self.rests(d, 1)
        return d, thread

    def rests(self, d, nth):
        """The daemon's `nth` Claude Code is started and has answered its first question."""
        self.assertTrue(tb.until(lambda: len(d.launched) == nth and d.up.is_set() and len(tb.notes(d, "spawn")) == nth, 10))
        self.assertTrue(tb.until(lambda: d.state != "starting" or any(e["d"].get("type") == "control_response" for e in tb.log_of(d)), 10))

    def exits(self, d):
        return [(note.get("code"), note.get("error")) for note in tb.notes(d, "exit")]

    def kept(self, d):
        return bridge.read_json(os.path.join(d.dir, "meta.json"), {})

    def holder(self, d, nth=0):
        """What holds the output of the daemon's Claude Code, by the number it wrote."""
        path = "%s-%d" % (d.held_by_pid, nth)
        self.assertTrue(tb.until(lambda: os.path.exists(path), 10))
        with open(path) as f:
            self.pids.append(int(f.read()))
        return self.pids[-1]

    def dies_held(self, d, nth=0):
        """The person's message, at which the daemon's Claude Code dies with its output
        held by somebody else: that one's number, and when it died."""
        self.assertEqual(d.handle({"op": "user", "text": "hello", "uuid": "m%d" % (nth + 1)}).get("ok"), True)
        holder = self.holder(d, nth)
        claude = d.launched[nth]
        self.assertTrue(tb.until(lambda: claude.poll() is not None, 10))
        self.assertTrue(tb.until(lambda: any(e["k"] == "c" and e["d"].get("state") == "running" for e in tb.log_of(d)), 5))
        return holder, time.time()

    def readers(self, d):
        """The threads that still read a Claude Code of this daemon's."""
        return [t for t in threading.enumerate() if getattr(t, "_target", None) == d.read_stdout and t.is_alive()]

    def in_order(self, d, ends=1, over=True):
        """The log, held against what the pane needs of it (this file's head): each
        Claude Code's `exit` once, nothing of it and no message behind that until the
        next is started, and where the daemon is `over`, `bridge_exit` once and last."""
        log = tb.log_of(d)
        kinds = [(e["k"], e["d"].get("type")) for e in log]
        said = [n for n, kind in enumerate(kinds) if kind == ("b", "exit")]
        self.assertEqual(len(said), ends, "`exit` said %d times for %d Claude Code(s): %r" % (len(said), ends, [k for k in kinds if k[0] == "b"]))
        for at in said:
            behind = kinds[at + 1:]
            upto = min([n for n, kind in enumerate(behind) if kind in (("b", "spawn"), ("b", "bridge_exit"))] or [len(behind)])
            self.assertEqual([(kind, log[at + 1 + n]["d"]) for n, kind in enumerate(behind[:upto]) if kind[0] != "b"], [],
                             "behind a Claude Code's `exit`, before the next start: the pane reads a turn again")
        if over:
            self.assertEqual((kinds.count(("b", "bridge_exit")), kinds[-1]), (1, ("b", "bridge_exit")))
            self.assertLess(said[-1], len(kinds) - 1)
            self.assertEqual(self.kept(d).get("state"), "stopped")
        return kinds

    def notes_between(self, kinds, first, last):
        """The daemon's own lines from its first `first` to the first `last` behind it."""
        mine = [kind for k, kind in kinds if k == "b"]
        self.assertIn(first, mine)
        mine = mine[mine.index(first):]
        self.assertIn(last, mine)
        return mine[:mine.index(last) + 1]

    def lets_go(self, d, holder, alive=0):
        """What held the pipe lets go at last: the reader of the Claude Code that died
        comes to the pipe's end, and says nothing more."""
        before = tb.log_of(d)
        os.kill(holder, signal.SIGKILL)
        self.assertTrue(tb.until(lambda: len(self.readers(d)) == alive, 10))
        time.sleep(0.3)
        self.assertEqual(tb.log_of(d)[:len(before)], before)
        self.assertEqual([e for e in tb.log_of(d)[len(before):] if e["d"].get("type") == "exit"], [])


class TheEndOfOneGivenUpOn(Held):
    """24D1. LAST_WORDS_S is four tenths of a second here (WAIT): `kill_claude` waits
    that long for the reader, and the look (`end_unsaid`) does not come while an end or
    a start is under way (it comes after LAST_WORDS_S at the earliest, at the daemon's
    next look: the end is told right behind the message)."""

    WAIT = 0.4

    def ended(self, slot, end):
        d, thread = self.serves(slot, "holds")
        with mock.patch.object(bridge, "LAST_WORDS_S", 30.0):  # (the look says nothing before the end is told)
            holder, _died = self.dies_held(d)
            self.assertEqual((d.state, self.exits(d)), ("running", []))
        with mock.patch.object(bridge, "LAST_WORDS_S", self.WAIT):
            end(d)
            thread.join(25)
        self.assertFalse(thread.is_alive())
        self.assertTrue(bridge.alive(holder), "the test's holder of the pipe is gone: nothing was held")
        self.assertEqual(len(self.readers(d)), 1)
        self.assertEqual(self.exits(d), [(1, None)], "the daemon gave up on Claude Code's last words and never said its end")
        kinds = self.in_order(d)
        # …and when the pipe is let go behind the daemon's last word: nothing.
        self.lets_go(d, holder)
        self.in_order(d)
        return d, kinds

    def test_exit_before_the_look_has_said_it(self):
        # The finding's two acts: a message at which Claude Code dies holding its
        # output, then /exit.
        d, kinds = self.ended("d24d1a", lambda d: self.assertEqual(d.handle({"op": "stop"}), {"ok": True}))
        self.assertEqual(self.notes_between(kinds, "exit", "bridge_exit")[-1], "bridge_exit")

    def test_exit_that_waits_for_claude_code_to_be_gone(self):
        def end(d):
            answer = d.handle({"op": "stop", "wait": True})
            self.assertEqual((answer.get("ok"), answer.get("gone")), (True, True))
            # (The answer comes behind Claude Code's end, as it says: `exit` is there.)
            self.assertEqual(self.exits(d), [(1, None)])

        self.ended("d24d1b", end)

    def test_a_terminal_takes_the_conversation(self):
        def end(d):
            self.assertEqual(d.handle({"op": "stop", "handoff": "terminal"}).get("handed_off"), "terminal")

        d, kinds = self.ended("d24d1c", end)
        self.assertEqual([k for k in self.notes_between(kinds, "exit", "bridge_exit") if k in ("exit", "handed_off", "bridge_exit")],
                         ["exit", "handed_off", "bridge_exit"])

    def test_a_signal(self):
        def end(d):
            # (What the daemon's handler of SIGTERM does: the loop ends Claude Code itself.)
            d.stopping = True
            d.ending.set()

        self.ended("d24d1d", end)

    def started_over(self, slot, cmd, reason):
        d, thread = self.serves(slot, "holds", "stays")
        with mock.patch.object(bridge, "LAST_WORDS_S", 30.0):  # (the look says nothing before the command comes)
            holder, _died = self.dies_held(d)
        with mock.patch.object(bridge, "LAST_WORDS_S", self.WAIT):
            answer = d.handle(cmd)
        self.assertEqual(answer.get("ok"), True, answer)
        self.rests(d, 2)
        self.assertEqual(self.exits(d), [(1, None)], "the Claude Code before this one has no `exit` before the `reset`")
        kinds = self.in_order(d, over=False)
        self.assertEqual([k for k in self.notes_between(kinds, "exit", "spawn") if k in ("exit", "reset", "spawn")], ["exit", "reset", "spawn"])
        self.assertEqual([note.get("reason") for note in tb.notes(d, "reset")], [reason])
        self.assertTrue(d.running())
        self.assertNotEqual(d.state, "exited")
        # The look, two rounds of it with nothing to wait for: the end that was said
        # is not said again, and is not the next one's.
        looks = []
        real = d.end_unsaid
        d.end_unsaid = lambda: (looks.append(1), real())[1]
        with mock.patch.object(bridge, "LAST_WORDS_S", 0.1), mock.patch.object(bridge, "LAST_WORDS_MOST_S", 0.2, create=True):
            self.assertTrue(tb.until(lambda: len(looks) >= 4, 20))
        d.end_unsaid = real
        self.assertEqual(self.exits(d), [(1, None)])
        # The pipe is let go while the next one runs: the old reader's own end.
        self.assertEqual(len(self.readers(d)), 2)
        self.lets_go(d, holder, alive=1)
        self.assertEqual((self.exits(d), d.running(), d.exit), ([(1, None)], True, None))
        self.assertNotEqual(d.state, "exited")
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        thread.join(25)
        self.assertFalse(thread.is_alive())
        # Once for each Claude Code.
        self.assertEqual(len(d.launched), 2)
        self.in_order(d, ends=2)
        return d

    def test_restart_before_the_look_has_said_it(self):
        self.started_over("d24d1e", {"op": "restart"}, None)

    def test_clear_before_the_look_has_said_it(self):
        self.started_over("d24d1f", {"op": "restart", "resume": False, "reason": "clear"}, "clear")

    def test_a_message_that_wakes_before_the_look_has_said_it(self):
        d = self.started_over("d24d1g", {"op": "user", "text": "are you there", "uuid": "w1"}, "wake")
        self.assertEqual([e["d"]["uuid"] for e in tb.log_of(d) if e["k"] == "u" and e["d"].get("uuid")], ["m1", "w1"])

    def test_the_look_said_it_first(self):
        # The other order (23D2's own): the look says the end, then /exit. Once.
        d, thread = self.serves("d24d1h", "holds")
        holder, _died = self.dies_held(d)
        with mock.patch.object(bridge, "LAST_WORDS_S", 0.5):
            self.assertTrue(tb.until(lambda: self.exits(d), 8))
            self.assertEqual((d.state, d.unheard), ("exited", d.launched[0]))
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            thread.join(25)
        self.assertFalse(thread.is_alive())
        self.in_order(d)
        self.lets_go(d, holder)
        self.in_order(d)

    def test_an_ordinary_exit_says_it_once(self):
        # The twin: a Claude Code that leaves when it is told to, its output with it.
        d, thread = self.serves("d24d1i", "stays")
        self.assertEqual(d.handle({"op": "user", "text": "hello", "uuid": "m1"}).get("ok"), True)
        self.assertTrue(tb.until(lambda: d.state == "running", 5))
        began = time.time()
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        thread.join(25)
        self.assertFalse(thread.is_alive())
        self.assertLess(time.time() - began, bridge.LAST_WORDS_S + 12)
        self.in_order(d)
        self.assertEqual((d.unheard, self.readers(d)), (None, []))

    def slow_reader(self, d, seconds, gate=None):
        """The daemon takes `seconds` over each line the holder says (or as long as
        `gate` is closed): the reader is in the middle of a line whenever anybody looks."""
        real = d.on_message
        at = []

        def on_message(msg):
            if fed(msg):
                at.append(fed(msg))
                if gate:
                    gate.wait(40)
                else:
                    time.sleep(seconds)
            return real(msg)

        d.on_message = on_message
        return at

    def test_the_line_the_reader_is_at_stands_before_the_end(self):
        # The holder speaks, and the reader is in the middle of one of its lines when
        # the end gives up on it: that line is written before `exit`, or not at all.
        # (Written behind it, it was a turn again: the pane's "cut off", and a daemon
        # that says `running` of a Claude Code whose end is said.)
        d, thread = self.serves("d24d1j", "feeds:0.05")
        at = self.slow_reader(d, 0.4)
        # (The daemon's end has more to do behind Claude Code's: its "!" lines. Most
        # of a second here, in which the reader comes back from its line.)
        ends = d.end_shells
        d.end_shells = lambda: (time.sleep(0.8), ends())[1]
        self.dies_held(d)
        self.assertTrue(tb.until(lambda: len(at) >= 2, 10))
        with mock.patch.object(bridge, "LAST_WORDS_S", 1.0):
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            thread.join(25)
        self.assertFalse(thread.is_alive())
        self.assertEqual(self.exits(d), [(1, None)])
        self.in_order(d)
        written = [fed(e["d"]) for e in tb.log_of(d) if e["k"] == "c" and fed(e["d"])]
        self.assertGreaterEqual(len(written), 2)
        # Every line the reader began is written, the one it was at too, and no other.
        self.assertEqual(written, at)

    def test_a_reader_that_never_comes_back_from_its_line_does_not_hold_the_end(self):
        # …and that wait has an end of its own: a reader that stands in one line for
        # good (the log's disk) holds neither `exit` nor the daemon's end.
        d, thread = self.serves("d24d1k", "feeds:0.05")
        gate = threading.Event()
        self.addCleanup(gate.set)
        at = self.slow_reader(d, 0, gate)
        self.dies_held(d)
        self.assertTrue(tb.until(lambda: len(at) >= 1, 10))
        # The wait for the reader is GIVEN_UP_S and no longer: counted, a hundredth of
        # a second at a time, so that no load decides it, and the whole end bounded by
        # the waits as they are patched here. (The bound stood at twelve seconds from
        # when the wait was a real second: a wait twelve or twenty times as long, and
        # a constant of fifteen seconds, passed under it. The real constant: see
        # test_d26b_real.)
        given, naps, inside, sleeps, gives_up = 0.4, [], threading.local(), time.sleep, d.given_up

        def given_up(proc, reader):
            inside.here = True
            try:
                return gives_up(proc, reader)
            finally:
                inside.here = False

        def sleep(seconds):
            if getattr(inside, "here", False):
                naps.append(seconds)
            return sleeps(seconds)

        d.given_up = given_up
        began = time.time()
        with mock.patch.object(bridge, "LAST_WORDS_S", self.WAIT), mock.patch.object(bridge, "GIVEN_UP_S", given), mock.patch.object(time, "sleep", sleep):
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            thread.join(25)
        self.assertFalse(thread.is_alive())
        took = time.time() - began
        self.assertEqual(naps, [0.01] * int(given * 100))
        self.assertGreaterEqual(took, given)
        self.assertLess(took, self.WAIT + given + 5.0)
        self.assertEqual(self.exits(d), [(1, None)])
        self.in_order(d)
        # (The line it stood in, let go behind the daemon's last word, is written
        # there by this test's daemon, an object that lives on: a daemon's process is
        # over by then. No second end is said.)
        gate.set()
        time.sleep(0.4)
        self.assertEqual(self.exits(d), [(1, None)])


class TheHolderSpeaks(Held):
    """24D2. LAST_WORDS_S is six tenths of a second here and LAST_WORDS_MOST_S three
    times that: the look comes four times a second (LOOK)."""

    WAIT, MOST = 0.6, 1.8

    def said_within_the_bound(self, slot, every, again=False):
        d, thread = self.serves(slot, "feeds:%s" % every, "feeds:%s" % every, "stays")
        with mock.patch.object(bridge, "LAST_WORDS_S", self.WAIT), mock.patch.object(bridge, "LAST_WORDS_MOST_S", self.MOST, create=True):
            holder, died = self.dies_held(d)
            # (The bound, the loop's second, and what a loaded machine adds. Red before:
            # `running` for as long as the holder speaks, which is 25 s.)
            self.assertTrue(tb.until(lambda: self.exits(d), self.MOST + 8), "Claude Code is dead, its output is fed, and the daemon says `%s`" % d.state)
            took = time.time() - died
            # Not before either: until then a line that is taken starts the wait again
            # (a reader that still takes last words is not cut short).
            self.assertGreaterEqual(took, self.MOST - 0.5)
            self.assertEqual(self.exits(d), [(1, None)])
            self.assertTrue(tb.until(lambda: self.kept(d).get("state") == "exited", 3))
            self.assertEqual((d.state, d.exit, d.running()), ("exited", {"code": 1}, False))
            # What the holder says from here on is read and dropped.
            self.assertTrue(bridge.alive(holder))
            heard, lines = d.lines_heard, len(tb.log_of(d))
            time.sleep(0.6)
            self.assertEqual((d.lines_heard, len(tb.log_of(d))), (heard, lines))
            self.in_order(d, over=False)
            if again:
                # The next one's end is waited for from its own death, not from this one's.
                self.assertEqual(d.handle({"op": "user", "text": "again", "uuid": "w1"}).get("ok"), True)
                self.rests(d, 2)
                second = self.holder(d, 1)
                self.assertTrue(tb.until(lambda: d.launched[1].poll() is not None, 10))
                died = time.time()
                self.assertTrue(tb.until(lambda: len(self.exits(d)) == 2, self.MOST + 8))
                self.assertGreaterEqual(time.time() - died, self.MOST - 0.5)
                self.assertTrue(bridge.alive(second))
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            thread.join(25)
        self.assertFalse(thread.is_alive())
        self.in_order(d, ends=2 if again else 1)

    def test_a_line_every_tenth_of_a_second(self):
        # (Less often than the look comes, more often than the wait: it was every half
        # second against a look once a second and a wait of one.)
        self.said_within_the_bound("d24d2a", 0.1, again=True)

    def test_a_line_every_hundredth_of_a_second(self):
        # (A line between the look's two steps too: there is no step a line moves.)
        self.said_within_the_bound("d24d2b", 0.01)

    def test_exit_while_the_holder_speaks(self):
        # "…and at the stop too": the end's own wait is LAST_WORDS_S, which no line moves.
        d, thread = self.serves("d24d2c", "feeds:0.1")
        with mock.patch.object(bridge, "LAST_WORDS_S", self.WAIT):
            self.dies_held(d)
            began = time.time()
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            thread.join(25)
        self.assertFalse(thread.is_alive())
        self.assertLess(time.time() - began, 10.0)
        self.assertEqual(self.exits(d), [(1, None)])
        self.in_order(d)

    def test_a_slow_last_message_of_a_claude_code_that_lives_is_never_cut(self):
        # The twin: a Claude Code that LIVES and takes long over what it says, longer
        # than both waits. Nothing is over, and nothing is said to be.
        d, thread = self.serves("d24d2d", "slow")
        seen = []
        real = d.on_message

        def on_message(msg):
            if str(msg.get("status") or "").startswith("word"):
                seen.append((msg["status"], len(self.exits(d)), d.unheard))
            return real(msg)

        d.on_message = on_message
        looks = []
        look = d.end_unsaid
        d.end_unsaid = lambda: (looks.append(1), look())[1]
        # (Eight lines a quarter of a second apart: longer between two than the wait, longer in all than the bound.)
        with mock.patch.object(bridge, "LAST_WORDS_S", 0.15), mock.patch.object(bridge, "LAST_WORDS_MOST_S", 0.6, create=True):
            self.assertEqual(d.handle({"op": "user", "text": "hello", "uuid": "m1"}).get("ok"), True)
            self.assertTrue(tb.until(lambda: self.exits(d), 20))
            behind = len(looks)
            self.assertTrue(tb.until(lambda: len(looks) >= behind + 3, 20))
        d.end_unsaid = look
        self.assertEqual(seen, [("word %d" % n, 0, None) for n in range(8)])
        self.assertEqual((self.exits(d), d.unheard, d.state), ([(0, None)], None, "exited"))
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        thread.join(20)
        self.assertFalse(thread.is_alive())
        self.in_order(d)

    def test_last_words_longer_than_the_wait_are_taken_whole(self):
        # d23's twin with both waits: a dead Claude Code's last words, taken slowly
        # (three seconds in all), end before the bound that no line moves.
        d, thread = self.serves("d24d2e", "feeds:0.1")
        with mock.patch.object(bridge, "LAST_WORDS_S", 0.6), mock.patch.object(bridge, "LAST_WORDS_MOST_S", 30.0, create=True):
            holder, _died = self.dies_held(d)
            self.assertTrue(tb.until(lambda: d.lines_heard >= 12, 10))
            self.assertEqual((self.exits(d), d.unheard), ([], None))
            heard = d.lines_heard
            os.kill(holder, signal.SIGKILL)  # (its words end, and the pipe with them: the reader says the end)
            self.assertTrue(tb.until(lambda: self.exits(d), 5))
            self.assertGreaterEqual(d.lines_heard, heard)
        self.assertEqual((self.exits(d), d.unheard), ([(1, None)], None))
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        thread.join(20)
        self.assertFalse(thread.is_alive())
        self.in_order(d)


if __name__ == "__main__":
    unittest.main()
