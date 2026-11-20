"""The daemon and its two small programs after the third pass of the reviews: what the log
reader gives a pane that opens, how a daemon ends and when it stops itself, where it
keeps its files, what it says. Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import io
import json
import os
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stdout
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb

bridge, tail = tb.bridge, tb.tail


def read(*argv):
    """What tail.py answers to these arguments: its header and its body."""
    raw = io.BytesIO()
    out = io.TextIOWrapper(raw, encoding="utf-8", write_through=True)
    with redirect_stdout(out):
        tail.fast_tail(list(argv))
    head, _, body = raw.getvalue().partition(b"\n")
    return json.loads(head), body


class AFirstReadOfTheSizeAskedFor(unittest.TestCase):
    """A pane on a slow link asks for less in one answer: of a log's start as well."""

    def test_a_first_read_stops_at_the_size_asked_for_and_the_reader_goes_on_from_there(self):
        lines = [b'{"s":%d,"t":1,"k":"c","d":{"type":"x","text":"%s"}}\n' % (n, b"z" * 1000) for n in range(1, 31)]
        tb.a_slot("d3k6", lines)
        whole = b"".join(lines)
        head, body = read("d3k6", "0", "--max", "5000")
        # The first line that takes it over the size is the last one.
        count = next(n for n in range(1, 31) if len(b"".join(lines[:n])) > 5000)
        self.assertEqual((count, body), (5, b"".join(lines[:5])))
        self.assertEqual((head.get("snapshot"), head.get("more"), head["from"], head["o"]), (True, True, 0, len(body)))
        # What follows comes with plain reads of the same size, and nothing is lost.
        at, rest = head["o"], b""
        while at < len(whole):
            head, more = read("d3k6", str(at), "--max", "5000")
            self.assertLessEqual(len(more), 5000)
            self.assertGreater(head["o"], at)
            rest += more
            at = head["o"]
        self.assertEqual(body + rest, whole)
        # Asked for nothing in particular, a first read is the whole of a log this small;
        # asked for more than one answer may hold, it is what one answer may hold.
        head, body = read("d3k6", "0")
        self.assertEqual((body, head.get("more")), (whole, None))
        with mock.patch.object(tail, "MAX_SNAPSHOT", 3000):
            head, body = read("d3k6", "0", "--max", "999999")
        self.assertEqual((body, head.get("more")), (b"".join(lines[:3]), True))

    def test_a_line_longer_than_the_size_asked_for_still_passes(self):
        lines = [b'{"s":1,"t":1,"k":"c","d":{"type":"x","text":"%s"}}\n' % (b"z" * 9000), b'{"s":2,"t":1,"k":"c","d":{"type":"y"}}\n']
        tb.a_slot("d3k6b", lines)
        head, body = read("d3k6b", "0", "--max", "1000")
        self.assertEqual((body, head["o"], head.get("more")), (lines[0], len(lines[0]), True))


def stopped(parent=None, **more):
    return tb.stream({"type": "message_stop"}, parent, **more)


def given_up(message, index, parent=None):
    """The end Claude Code writes itself for a response it stopped reading: the blocks
    from `index` on get no message."""
    return stopped(parent, api_message_id=message, abandoned_blocks={"api_message_id": message, "from_block_index": index})


def begun(index, kind="text", parent=None):
    return tb.stream({"type": "content_block_start", "index": index, "content_block": {"type": kind}}, parent)


def whole(message, *blocks):
    return json.dumps({"s": 0, "t": 1, "k": "c", "d": {"type": "assistant", "message": {"id": message, "content": list(blocks)}}},
                      separators=(",", ":")).encode()


def shape(line):
    """A kept line in few words: what it is, and of a piece its block and its text."""
    d = json.loads(line)["d"]
    event = d.get("event") or {}
    if event.get("type") == "content_block_delta":
        return (event["index"], event["delta"].get("text") or event["delta"].get("thinking"))
    return event.get("type") or d["type"]


class ASnapshotOfAResponseThatWasGivenUp(unittest.TestCase):
    """Claude Code closes a response whose stream stalled and says which of its blocks get
    no message; the pane takes those out. A pane that opens later must be told too: the
    same request tried again without streaming brings messages and no new beginning, and
    what the first try had begun stayed as rows that nothing ended."""

    def kept(self, name, lines):
        slot = tb.a_slot(name, [line + b"\n" for line in lines])
        return [shape(line) for line in tail.snapshot_lines(os.path.join(slot, "events.jsonl"))[0]]

    def test_the_line_that_names_the_blocks_without_a_message_stays_with_their_pieces(self):
        start = tb.stream({"type": "message_start", "message": {"id": "msg_a"}})
        thought = tb.stream({"type": "content_block_delta", "index": 0, "delta": {"type": "thinking_delta", "thinking": "hm"}})
        lines = [
            b'{"s":0,"t":1,"k":"b","d":{"type":"bridge"}}',
            # A thought that came whole, then an answer and a call the stream stalled in.
            start, begun(0, "thinking"), thought, whole("msg_a", {"type": "thinking", "thinking": "hm"}),
            tb.stream({"type": "content_block_stop", "index": 0}),
            begun(1), tb.piece(1, "Half an "), tb.piece(1, "ans"), begun(2, "tool_use"), given_up("msg_a", 1),
            # The same request without streaming: messages under another name, no beginning.
            whole("msg_b", {"type": "text", "text": "The whole answer"}),
            # A response that ended as they all do loses its pieces and its end, as before.
            tb.stream({"type": "message_start", "message": {"id": "msg_c"}}), begun(0), tb.piece(0, "later"),
            whole("msg_c", {"type": "text", "text": "later"}), tb.stream({"type": "content_block_stop", "index": 0}), stopped(),
        ]
        self.assertEqual(self.kept("d3k3a", lines), [
            "bridge", "message_start", "content_block_start", "assistant", "content_block_start", (1, "Half an "), (1, "ans"),
            "content_block_start", "message_stop", "assistant", "message_start", "content_block_start", "assistant"])

    def test_an_agents_response_is_told_from_claudes_own(self):
        agent = "toolu_1"
        lines = [
            b'{"s":0,"t":1,"k":"b","d":{"type":"bridge"}}',
            tb.stream({"type": "message_start", "message": {"id": "msg_a"}}), begun(0), tb.piece(0, "Claude's"),
            tb.stream({"type": "message_start", "message": {"id": "msg_s"}}, agent), begun(0, parent=agent),
            tb.piece(0, "the agent's", agent), given_up("msg_s", 0, agent),
            whole("msg_a", {"type": "text", "text": "Claude's"}), tb.stream({"type": "content_block_stop", "index": 0}), stopped(),
        ]
        self.assertEqual(self.kept("d3k3b", lines), [
            "bridge", "message_start", "content_block_start", "message_start", "content_block_start", (0, "the agent's"),
            "message_stop", "assistant"])


class Input(io.FileIO):
    """Claude Code's input as the daemon holds it: a real pipe's end, so that a write
    after it was closed fails the way it does there. What is written reaches the
    stand-in, and so does the closing."""

    def __init__(self, fd, claude):
        super().__init__(fd, "wb")
        self.claude = claude

    def write(self, raw):
        done = super().write(raw)
        tb.StandIn.write(self.claude, raw)
        return done

    def close(self):
        super().close()
        tb.StandIn.close(self.claude)


class RealInput(tb.StandIn):
    def __init__(self, argv=()):
        super().__init__(argv)
        self.reads, writes = os.pipe()  # nobody reads it: the daemon's few lines fit
        self.stdin = Input(writes, self)


class StoppedWhileItStarts(unittest.TestCase):
    def test_a_daemon_stopped_while_claude_code_still_answers_its_first_questions_leaves_no_red_row(self):
        # Seen as "bridge failed on a message: ValueError('I/O operation on closed file')":
        # the answer with the settings came after the input was closed, and made the
        # daemon ask for auto mode.
        served = tb.Served("d3k4a")
        tb.started_as(served.d, RealInput)
        with mock.patch.object(bridge, "auto_is_default", lambda env=None: True), served as d:
            claude = d.started[-1]
            self.addCleanup(os.close, claude.reads)
            claude.stays = True  # its input closed, it takes a moment to leave
            stop = tb.apart(lambda: bridge.talk("d3k4a", {"op": "stop", "wait": True}, timeout=20))
            self.assertTrue(claude.closed.wait(10))
            with self.assertRaisesRegex(ValueError, "closed file"):
                claude.stdin.write(b"{}\n")
            rid = claude.asked("get_settings")[0]["request_id"]
            claude.says({"type": "control_response", "response": {"subtype": "success", "request_id": rid, "response": {"effective": {}}}})
            self.assertTrue(tb.until(lambda: tb.notes(d, "settings")))
            claude.end(0)
            self.assertEqual(stop()[0]["gone"], True)
        self.assertEqual(tb.notes(d, "error"), [])
        self.assertEqual((len(tb.notes(d, "exit")), tb.kinds(d)[-1]), (1, "bridge_exit"))


class Clock:
    """The daemon's clock, which a test can put forward: the machine slept that long, or
    the daemon was stopped that long. Everything else is `time` as it is."""

    def __init__(self):
        self.ahead = 0.0

    def __getattr__(self, name):
        return getattr(time, name)

    def time(self):
        return time.time() + self.ahead


class Brisk(threading.Event):
    """A daemon's main loop looks around once a second: with this one a hundred times,
    and the looks are counted."""

    def __init__(self):
        super().__init__()
        self.looks = 0

    def wait(self, timeout=None):
        self.looks += 1
        return super().wait(0.01)


class ADaemonThatDidNotRun(unittest.TestCase):
    """A daemon stops itself when nobody has read its log for a while. While the machine
    slept, or the daemon was stopped (kill -STOP, a debugger), nobody could."""

    def later(self, d, seconds):
        """The clock is that much further, and the daemon's main loop has looked around since."""
        self.clock.ahead += seconds
        looks = d.ending.looks
        self.assertTrue(tb.until(lambda: d.ending.looks >= looks + 2 or d.stopping))

    def test_the_time_it_did_not_run_is_not_time_in_which_nobody_looked(self):
        served = tb.Served("d3k4c")
        served.d.ending = Brisk()
        self.clock = Clock()
        gone = lambda d: bool(d.stopping or tb.notes(d, "reaped"))  # noqa: E731
        # (A resting daemon goes after a minute here, so that the test need not count thirty.)
        with mock.patch.object(bridge, "time", self.clock), mock.patch.object(bridge, "IDLE_REAP_S", 60), served as d:
            # Two hours later by the clock, a moment later for the daemon.
            self.later(d, 2 * 3600)
            self.assertFalse(gone(d))
            # Two days, with a question waiting: whoever opens the machine again finds it.
            d.pending["r1"], d.state = "can_use_tool", "requires_action"
            self.later(d, 2 * 24 * 3600)
            self.assertFalse(gone(d))
            d.pending.clear()
            d.state = "idle"
            # While it runs the seconds count as they did. A minute and a half in which the
            # log is read: it stays.
            seen = os.path.join(d.dir, "seen")
            for _ in range(6):
                open(seen, "w").close()
                os.utime(seen, (self.clock.time() + 15,) * 2)
                self.later(d, 15)
            self.assertFalse(gone(d))
            # As long with nobody reading: it stops itself.
            for _ in range(40):
                if gone(d):
                    break
                self.later(d, 15)
            self.assertEqual([note["quiet_s"] >= 60 for note in tb.notes(d, "reaped")], [True])


class ADaemonThatDoesNotAnswer(unittest.TestCase):
    """`ensure` takes a daemon that gives no answer for hung and tells it to end, so that
    another can be started. One that was stopped is not hung: the signal would wait for
    the moment it is continued and end it then, with whatever Claude was doing."""

    def a_process(self):
        child = subprocess.Popen([sys.executable, "-c", "import time\ntime.sleep(60)"])
        self.addCleanup(child.wait, 5)
        self.addCleanup(child.kill)
        return child

    def ensure(self, slot, child):
        """With that process as the slot's daemon (for as long as it runs: its end is
        waited for, 7D8), and no answer on its socket."""
        def talk(_slot, cmd, timeout=130):
            raise socket.timeout("timed out")

        pid = child.pid
        # (It is the slot's daemon by what it runs, which this stand-in does not: see is_daemon.)
        with mock.patch.object(bridge, "daemon_pid", lambda _slot: pid if child.poll() is None else None), mock.patch.object(bridge, "talk", talk), \
                mock.patch.object(bridge, "is_daemon", lambda asked, _slot: asked == pid):
            return tb.said(bridge.cmd_ensure, slot, {"cwd": tempfile.mkdtemp()})

    def test_a_stopped_daemon_is_left_as_it_is_and_one_that_hangs_is_told_to_end(self):
        frozen = self.a_process()
        os.kill(frozen.pid, signal.SIGSTOP)
        self.assertTrue(os.WIFSTOPPED(os.waitpid(frozen.pid, os.WUNTRACED)[1]))
        bridge.write_json(os.path.join(tb.a_slot("d3k4s"), "meta.json"), {"session_id": "S", "state": "running"})
        reply = self.ensure("d3k4s", frozen)
        self.assertEqual(reply, {"started": False, "frozen": True, "meta": {"session_id": "S", "state": "running"}})
        # Continued, it goes on: nothing was waiting for it.
        os.kill(frozen.pid, signal.SIGCONT)
        with self.assertRaises(subprocess.TimeoutExpired):
            frozen.wait(0.3)
        # One that runs and gives no answer is told to end, and a start is answered.
        hung = self.a_process()
        reply = self.ensure("d3k4h", hung)
        self.assertEqual((hung.wait(5), reply["name"]), (-signal.SIGTERM, "mc-d3k4h"))

    def test_a_stopped_process_is_known_from_one_that_runs_or_is_gone(self):
        child = self.a_process()
        self.assertFalse(bridge.is_stopped(child.pid))
        os.kill(child.pid, signal.SIGSTOP)
        os.waitpid(child.pid, os.WUNTRACED)
        self.assertTrue(bridge.is_stopped(child.pid))
        os.kill(child.pid, signal.SIGCONT)
        child.kill()
        child.wait(5)
        self.assertFalse(bridge.is_stopped(child.pid))


class WhatTheDaemonSays(unittest.TestCase):
    """The daemon's own words that the person reads in the pane."""

    def test_a_conversation_open_in_a_terminal_says_what_to_do_about_it(self):
        # (The conversation is this run's own, as P3W1 in test_bridge.py: the daemon looks
        # among all of this user's processes, and found another run's terminal under one name.)
        session = "sess-d3w4-%d" % os.getpid()
        terminal = tb.a_process("claude", "--resume", session)
        self.addCleanup(terminal.wait)
        self.addCleanup(terminal.kill)
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript(session, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        d = tb.a_daemon("d3w4", cwd=cwd, resume=session)
        self.assertFalse(d.spawn(d.session_id))
        self.assertEqual(d.handle({"op": "user", "text": "hello", "uuid": "m1"}), {
            "ok": False,
            "error": "this conversation is open in a terminal (claude, pid %d): quit Claude Code there, then send that again" % terminal.pid})

    def test_a_conversation_that_is_not_there_is_missing_on_claudes_machine(self):
        d, _ = tb.running("d3w8a")
        self.assertEqual(d.handle({"op": "restart", "resume": "no-such-one"}), {
            "ok": False, "error": "there is no conversation no-such-one on Claude's machine: nothing was changed"})
        self.assertEqual(len(d.started), 1)

    def test_a_claude_code_that_could_not_be_started_gives_the_reason_once(self):
        d = tb.a_daemon("d3w8b")

        def launch(argv, env):
            raise FileNotFoundError(2, "No such file or directory", "claude")

        d.launch = launch
        self.assertTrue(d.spawn(None))
        # (The pane writes "Claude Code did not start: " before it.)
        why = "[Errno 2] No such file or directory: 'claude'"
        self.assertEqual((tb.notes(d, "exit"), d.meta()["exit"]), ([{"type": "exit", "error": why}], {"error": why}))

    def test_a_request_with_no_claude_code_to_take_it_names_the_program(self):
        with tb.Served("d3w8c") as d:
            d.started[-1].end(0)
            self.assertTrue(tb.until(lambda: d.state == "exited"))
            reply = bridge.talk("d3w8c", {"op": "control", "request": {"subtype": "mcp_status"}}, timeout=10)
        self.assertEqual(reply, {"ok": False, "error": "Claude Code is not running"})


if __name__ == "__main__":
    unittest.main()
