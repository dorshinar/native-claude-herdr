"""The daemon and its two small programs after the fifth pass of the reviews: where Claude
Code keeps its files, a sender's socket, the state between two turns of a queue, what a
log that starts over keeps, a letter that most names hold, a process started this moment.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import gc
import io
import json
import os
import sys
import tempfile
import threading
import time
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


if __name__ == "__main__":
    unittest.main()
