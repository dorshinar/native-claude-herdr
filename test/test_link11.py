"""Pass 6, the link's fixer: the daemon's side of 6R3, 6R4, 6D10 and 6P3.
Run: python3 -m unittest discover -s test -p 'test_link11.py'
"""
import errno
import json
import os
import socket
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb
import test_daemon4 as t4
import test_daemon11 as t11

bridge = tb.bridge


class Full:
    """The log's file on a disk that is full for a while: a write is refused (`full`), or
    takes the first `takes` bytes of a line and refuses the rest."""

    def __init__(self, f):
        self.f = f
        self.full = False
        self.takes = 0

    def write(self, raw):
        if self.takes:
            took, self.takes = self.takes, 0
            self.full = True
            return self.f.write(raw[:took])
        if self.full:
            raise OSError(errno.ENOSPC, "No space left on device")
        return self.f.write(raw)

    def __getattr__(self, name):
        return getattr(self.f, name)


def said_now(uuid, text):
    return {"type": "assistant", "uuid": uuid, "parent_tool_use_id": None, "message": {"role": "assistant", "content": [{"type": "text", "text": text}]}}


def raw_lines(d):
    with open(d.log.path, "rb") as f:
        return f.read().split(b"\n")


class ALogThatCannotBeWritten(unittest.TestCase):
    """6R3: one failed write to the log (a disk full for a moment) raised in the thread
    that reads Claude Code, the handler's own note raised again, and the thread ended for
    good: no `exit` was noted, the daemon said "running", the pane "working"."""

    def test_a_line_that_cannot_be_written_is_dropped_counted_and_said_with_the_next_that_is(self):
        d, _claude = tb.running("l11r3a")
        d.log.f = disk = Full(d.log.f)
        before = len(tb.log_of(d))
        disk.full = True
        first = d.log.append("c", {"type": "x", "n": 1})
        d.note("stderr", text="said while the disk was full")
        self.assertTrue(first)  # (the time that stands in the line, as ever)
        self.assertEqual((d.log.dropped, len(tb.log_of(d))), (2, before))
        disk.full = False
        d.log.append("c", {"type": "x", "n": 3})
        new = tb.log_of(d)[before:]
        self.assertEqual([(e["k"], e["d"].get("type")) for e in new], [("b", "error"), ("c", "x")])
        self.assertEqual(new[0]["d"]["text"],
                         "The log could not be written for a moment (No space left on device): 2 lines are missing here. "
                         "They are read back when Claude next rests.")
        self.assertEqual((new[0]["d"]["dropped"], new[1]["d"]["n"], d.log.dropped), (2, 3, 0))
        # Each line that was written has a number of its own, and they rise.
        numbers = [e["s"] for e in tb.log_of(d)]
        self.assertEqual(numbers, sorted(set(numbers)))
        # One line alone: said so.
        disk.full = True
        d.log.append("c", {"type": "x", "n": 4})
        disk.full = False
        d.log.append("c", {"type": "x", "n": 5})
        self.assertIn("1 line is missing here", tb.log_of(d)[-2]["d"]["text"])

    def test_a_line_that_broke_in_its_middle_swallows_none(self):
        d, _claude = tb.running("l11r3b")
        d.log.f = disk = Full(d.log.f)
        disk.takes = 25  # the disk took that much of the next line, then no more
        d.log.append("c", {"type": "x", "text": "a line the disk had no room for " * 3})
        d.log.append("c", {"type": "x", "n": 2})
        self.assertEqual(d.log.dropped, 2)
        size = os.path.getsize(d.log.path)
        self.assertEqual(d.log.size, size)  # (what the log says of its size is what is there)
        disk.full = False
        d.log.append("c", {"type": "x", "n": 3})
        lines = raw_lines(d)
        self.assertEqual(lines[-1], b"")
        whole = [json.loads(line) for line in lines[-3:-1]]
        self.assertEqual([(e["d"].get("dropped"), e["d"].get("n")) for e in whole], [(2, None), (None, 3)])
        self.assertEqual(len(lines[-4]), 25)  # the half line, ended: on a line of its own
        self.assertEqual(d.log.size, os.path.getsize(d.log.path))

    def test_the_thread_that_reads_claude_code_lives_on(self):
        # (The reviewer's probe, /tmp/p6rob/probes/full_disk.py.)
        d, claude = tb.running("l11r3c")
        self.assertTrue(tb.until(lambda: d.reader and d.reader.is_alive()))
        claude.says({"type": "system", "subtype": "init", "session_id": "s1", "cwd": d.cwd, "tools": [], "model": "m"})
        self.assertTrue(tb.until(lambda: any(e["d"].get("subtype") == "init" for e in tb.log_of(d))))
        d.log.f = disk = Full(d.log.f)
        disk.full = True
        claude.says(said_now("a1", "one"))
        self.assertTrue(tb.until(lambda: d.log.dropped >= 1))
        disk.full = False
        claude.says(said_now("a2", "two"))
        self.assertTrue(tb.until(lambda: any(e["d"].get("uuid") == "a2" for e in tb.log_of(d))))
        self.assertTrue(d.reader.is_alive())
        self.assertEqual([e["d"]["dropped"] for e in tb.log_of(d) if e["d"].get("dropped")], [1])
        # Claude Code's end is noted, as ever.
        claude.end(0)
        self.assertTrue(tb.until(lambda: tb.notes(d, "exit")))
        self.assertEqual(d.state, "exited")

    def test_a_note_that_fails_does_not_end_the_readers(self):
        d, claude = tb.running("l11r3d")
        self.assertTrue(tb.until(lambda: d.reader and d.reader.is_alive()))
        note, failed = d.note, []

        def fails_once(kind, **data):
            if kind in ("error", "stdout", "stderr") and len(failed) < 3:
                failed.append(kind)
                raise RuntimeError("a note that cannot be written")
            return note(kind, **data)

        d.note = fails_once
        with mock.patch.object(d, "on_message", side_effect=ValueError("a message nobody can read")):
            claude.says({"type": "system", "subtype": "status"})
            self.assertTrue(tb.until(lambda: failed == ["error"]))
        os.write(claude.mouth, b"no json at all\n")
        self.assertTrue(tb.until(lambda: failed == ["error", "stdout"]))
        os.write(claude.err, b"a warning\nand another\n")
        self.assertTrue(tb.until(lambda: tb.notes(d, "stderr")))
        self.assertEqual((failed, [n["text"] for n in tb.notes(d, "stderr")]), (["error", "stdout", "stderr"], ["and another"]))
        claude.says(said_now("a1", "still heard"))
        self.assertTrue(tb.until(lambda: any(e["d"].get("uuid") == "a1" for e in tb.log_of(d))))
        self.assertTrue(d.reader.is_alive())

    def test_what_the_log_is_short_of_is_read_back_when_claude_rests(self):
        talk = t4.Talk("l11r3e")
        d = talk.d
        talk.turn()
        d.log.f = disk = Full(d.log.f)
        disk.full = True
        talk.turn()  # a whole turn, its end with it, of which the log has no line
        self.assertGreater(d.log.dropped, 3)
        self.assertEqual((d.state, [e["d"].get("uuid") for e in talk.lines() if e["d"].get("uuid") in ("u2", "a2")]), ("idle", []))
        with t4.quiet():
            # While the disk is full the look says nothing and starts nothing over.
            d.tend_log()
            self.assertEqual((d.log.short, d.log.dropped > 3, talk.gen()), (True, True, 1))
            disk.full = False
            # Room again: the look itself says what is missing (no line waits to be written)…
            asked = []
            with mock.patch.object(d, "log_over", side_effect=lambda: asked.append(1) and False):
                d.tend_log()
                self.assertEqual((d.log.dropped, talk.lines()[-1]["d"].get("type"), asked), (0, "error", [1]))
                # …and a start-over that did not come about is not tried again every second.
                d.tend_log()
                self.assertEqual(asked, [1])
            with mock.patch.object(bridge, "LOG_SHORT_S", 0):
                d.tend_log()
        # The log started over: the conversation as its file has it, the lost turn with it.
        self.assertEqual((talk.gen(), d.log.short, d.log.dropped), (3, False, 0))
        self.assertEqual([e["d"]["uuid"] for e in talk.lines() if e["k"] == "h" and e["d"].get("uuid")], ["u1", "a1", "u2", "a2"])
        self.assertEqual([e["d"].get("subtype") for e in talk.lines() if e["d"].get("type") == "result"], ["success", "success"])
        self.assertEqual([e for e in talk.lines() if e["d"].get("dropped")], [])
        # A log that is whole is left alone.
        with t4.quiet():
            d.tend_log()
        self.assertEqual(talk.gen(), 3)


STOPPED = object()


class ASocketThatFailsForAMoment(unittest.TestCase):
    """6R4: any OSError from `accept` (the process out of file numbers for a moment) ended
    the loop that takes commands, and a thread that could not be started ended it too:
    the daemon lived on, deaf to every send, Stop and card answer."""

    class Server:
        """A listening socket that fails as told before it hands over a connection."""

        def __init__(self, daemon, *fails):
            self.daemon = daemon
            self.fails = list(fails)
            self.given = []
            self.closed = []

        def accept(self):
            if self.fails:
                error = self.fails.pop(0)
                if error is STOPPED:
                    # The daemon ends and closes the socket under the one that waits on it.
                    self.daemon.stopping = True
                    raise OSError(errno.EBADF, "Bad file descriptor")
                raise error
            if len(self.given) >= 2:
                self.daemon.stopping = True
                raise socket.timeout()
            ours, theirs = socket.socketpair()
            self.given.append(theirs)
            return ours, None

    def served(self, slot, *fails):
        d = tb.a_daemon(slot)
        served = []
        d.serve_one = lambda conn: (served.append(conn), conn.close())
        server = self.Server(d, *fails)
        self.addCleanup(lambda: [s.close() for s in server.given])
        return d, server, served

    def test_it_goes_on_after_an_error_of_accept(self):
        d, server, served = self.served("l11r4a", OSError(errno.EMFILE, "Too many open files"), socket.timeout(), OSError(errno.ENOMEM, "Cannot allocate memory"))
        began = time.time()
        with mock.patch.object(bridge, "ACCEPT_AGAIN_S", 0.01):
            d.serve_socket(server)
        self.assertTrue(tb.until(lambda: len(served) == 2))
        self.assertEqual(server.fails, [])
        self.assertLess(time.time() - began, 2)

    def test_it_ends_at_once_when_the_daemon_stops(self):
        d, server, served = self.served("l11r4b", STOPPED)
        began = time.time()
        with mock.patch.object(bridge, "ACCEPT_AGAIN_S", 3):
            d.serve_socket(server)
        self.assertEqual((served, server.given, server.fails), ([], [], []))
        self.assertLess(time.time() - began, 1)

    def test_a_thread_that_cannot_be_started_costs_one_connection_and_no_more(self):
        d, server, served = self.served("l11r4c")
        real, starts = threading.Thread.start, []

        def start(thread):
            if getattr(thread, "_target", None) == d.serve_one:
                starts.append(thread)
                if len(starts) == 1:
                    raise RuntimeError("can't start new thread")
            return real(thread)

        with mock.patch.object(threading.Thread, "start", start):
            d.serve_socket(server)
        self.assertTrue(tb.until(lambda: len(served) == 1))
        self.assertEqual(len(starts), 2)
        # The caller that got no thread is not left waiting: its connection was closed.
        self.assertEqual(server.given[0].recv(1), b"")


class ACutIsReadBackByTheOneRule(unittest.TestCase):
    """6D10: a log that starts over and the look at what the file has saved read the
    conversation back by the kept cut (`at`) without the look a start takes: whether the
    cut still holds. What this Claude Code wrote behind the cut without a turn (a "!"
    line, a compaction) was left out of the new log, and "saved up to" named the cut."""

    # (A conversation of two turns taken back to before its second message, and what a
    # terminal's Claude Code adds to it: test_daemon11's.)
    rewound = t11.ACutThatNoLongerHolds.rewound
    in_a_terminal = t11.ACutThatNoLongerHolds.in_a_terminal

    def at_rest(self, d):
        """Claude Code answered what the daemon asks at a start, and rests."""
        claude = d.started[-1]
        self.assertTrue(tb.until(lambda: claude.asked("get_settings")))
        tb.answer_to(d, claude, "initialize", {"session_state": "idle"})
        tb.answer_to(d, claude, "get_settings", {"effective": {}, "applied": {}})
        d.note_branch = lambda: None  # a look at git, off to the side
        d.state, d.at_rest, d.last_said = "idle", True, None
        return d

    def test_a_log_that_starts_over_shows_what_was_written_behind_the_cut(self):
        d = self.at_rest(self.rewound("l11d10a"))
        t11.more(self.path, tb.said_by("user", "b1", "a1", "noted after the cut"), tb.said_by("assistant", "b2", "b1", "and answered"))
        d.on_message({"type": "result", "subtype": "success", "num_turns": 0})
        self.assertEqual(d.opts.get("at"), "a1")
        with t4.quiet():
            self.assertTrue(d.log_over())
        self.assertEqual(t11.shown(d), ["first", "answer one", "noted after the cut", "and answered"])
        # The cut itself is a start's to take out (it says so where the conversation went on elsewhere).
        self.assertEqual((d.opts.get("at"), d.opts.get("at_end")), ("a1", "a2"))

    def test_a_cut_that_holds_is_read_back_as_cut(self):
        d = self.at_rest(self.rewound("l11d10b"))
        with t4.quiet():
            self.assertTrue(d.log_over())
        self.assertEqual((t11.shown(d), d.saved_to()), (["first", "answer one"], "a1"))

    def test_the_last_message_saved_is_the_file_s_last_once_the_cut_no_longer_holds(self):
        d = self.rewound("l11d10c")
        self.assertEqual(d.saved_to(), "a1")
        t11.more(self.path, tb.said_by("user", "b1", "a1", "a turn that began after the cut"))
        self.assertEqual((d.saved_to(), d.opts.get("at")), ("b1", "a1"))

    def test_a_copy_is_read_back_where_it_was_cut(self):
        d = self.at_rest(self.rewound("l11d10d", fork=True))
        self.in_a_terminal()
        with t4.quiet():
            self.assertTrue(d.log_over())
        self.assertEqual((t11.shown(d), d.saved_to()), (["first", "answer one"], "a1"))
