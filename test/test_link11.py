"""Pass 6, the link's fixer: the daemon's side of 6R3, 6R4, 6D10 and 6P3.
Run: python3 -m unittest discover -s test -p 'test_link11.py'
"""
import errno
import json
import os
import socket
import threading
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
                         "The pane's helper could not write to disk for a moment (No space left on device): "
                         "part of what Claude did is missing here. It comes back when Claude next rests.")
        self.assertEqual((new[0]["d"]["dropped"], new[1]["d"]["n"], d.log.dropped), (2, 3, 0))
        # Each line that was written has a number of its own, and they rise.
        numbers = [e["s"] for e in tb.log_of(d)]
        self.assertEqual(numbers, sorted(set(numbers)))
        # One line alone: counted so.
        disk.full = True
        d.log.append("c", {"type": "x", "n": 4})
        disk.full = False
        d.log.append("c", {"type": "x", "n": 5})
        self.assertEqual(tb.log_of(d)[-2]["d"]["dropped"], 1)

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
                    # The daemon has ended and closes the socket under the one that waits on
                    # it. (Since 26D3 the loop takes callers while the daemon ends, until
                    # the door is shut: `stopping` alone no longer ends it.)
                    self.daemon.stopping = self.daemon.door_shut = True
                    raise OSError(errno.EBADF, "Bad file descriptor")
                raise error
            if len(self.given) >= 2:
                self.daemon.stopping = self.daemon.door_shut = True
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
        # (Its waits are counted, not timed: a moment after each error, none for a
        # socket that only had nobody calling.)
        naps = []
        with mock.patch.object(bridge.time, "sleep", naps.append):
            d.serve_socket(server)
        self.assertTrue(tb.until(lambda: len(served) == 2))
        self.assertEqual((server.fails, naps), ([], [bridge.ACCEPT_AGAIN_S] * 2))

    def test_it_ends_at_once_when_the_daemon_has_ended(self):
        d, server, served = self.served("l11r4b", STOPPED)
        naps = []
        with mock.patch.object(bridge.time, "sleep", naps.append):
            d.serve_socket(server)
        self.assertEqual((served, server.given, server.fails, naps), ([], [], [], []))

    def test_a_thread_that_cannot_be_started_costs_one_connection_and_no_more(self):
        d, server, served = self.served("l11r4c")
        real, starts = threading.Thread.start, []

        def start(thread):
            if getattr(thread, "_target", None) == d.serve_one:
                starts.append(thread)
                if len(starts) == 1:
                    raise RuntimeError("can't start new thread")
            return real(thread)

        naps = []
        with mock.patch.object(threading.Thread, "start", start), mock.patch.object(bridge.time, "sleep", naps.append):
            d.serve_socket(server)
        self.assertTrue(tb.until(lambda: len(served) == 1))
        # (A moment after the one that got no thread, as after an error of `accept`.)
        self.assertEqual((len(starts), naps), (2, [bridge.ACCEPT_AGAIN_S]))
        # The caller that got no thread is not left waiting: its connection was closed.
        # (Asked with a limit: left open, this read held the whole run for four minutes.)
        server.given[0].settimeout(5)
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


def log_line(s, d, kind="c"):
    return (json.dumps({"s": s, "t": 1, "k": kind, "d": d}, separators=(",", ":")) + "\n").encode()


def numbers(body):
    return [json.loads(line)["s"] for line in body.split(b"\n") if line]


class ThePastIsFilteredFromAnyPlace(unittest.TestCase):
    """6P5: only the first answer of a long log was without what is needed live only (the
    pieces of finished messages): the rest came as it stands in the file, megabytes that
    the store reads and throws away. And every turn's `init` came, some kilobytes each,
    of which the store keeps what the last one says."""

    call = tb.Tail.call

    def turn(self, n, model="m", ended=True):
        """One turn's lines, numbered from 10 n: its `init`, a message in pieces and whole, its end."""
        s = 10 * n
        event = lambda at, e: log_line(at, {"type": "stream_event", "parent_tool_use_id": None, "event": e})
        lines = [
            log_line(s, {"type": "system", "subtype": "init", "cwd": "/w", "session_id": "S", "tools": ["Bash"], "model": model,
                         "uuid": "init-%d" % n, "memory_paths": {}, "user_message_uuids": ["u%d" % n]}),
            event(s + 1, {"type": "message_start", "message": {"id": "msg_%d" % n}}),
            event(s + 2, {"type": "content_block_start", "index": 0, "content_block": {"type": "text"}}),
            event(s + 3, {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "one "}}),
            event(s + 4, {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "two"}}),
            log_line(s + 5, {"type": "assistant", "uuid": "a%d" % n, "message": {"id": "msg_%d" % n, "content": [{"type": "text", "text": "one two"}]}}),
        ]
        if ended:
            lines += [event(s + 6, {"type": "content_block_stop", "index": 0}), event(s + 7, {"type": "message_stop"}),
                      log_line(s + 8, {"type": "result", "subtype": "success"})]
        return lines

    def slot(self, name, lines):
        tb.a_slot(name, lines)
        return b"".join(lines)

    def test_a_read_of_the_past_leaves_out_the_pieces_of_finished_messages_from_its_place_on(self):
        first = [log_line(1, {"type": "bridge"}, "b")] + self.turn(1)
        whole = self.slot("l11p5a", first + self.turn(2) + self.turn(3, ended=False))
        at = len(b"".join(first))
        head, body = self.call("l11p5a", str(at), "--past", "--max", "4000000")
        # Of the turn that ended: where the message and its block began, the message, the
        # turn's end. Of the one still being written: every piece.
        self.assertEqual(numbers(body), [20, 21, 22, 25, 28, 30, 31, 32, 33, 34, 35])
        self.assertEqual((head["from"], head["o"], head.get("more"), head.get("snapshot")), (at, len(whole), None, None))
        # Asked plainly, the same place gives the file's bytes, as it always did (what is read live).
        head, body = self.call("l11p5a", str(at), "--max", "4000000")
        self.assertEqual((body, head["o"]), (whole[at:], len(whole)))

    def test_a_message_that_began_before_the_place_and_ended_after_it_loses_its_pieces_too(self):
        lines = [log_line(1, {"type": "bridge"}, "b")] + self.turn(1)
        whole = self.slot("l11p5b", lines)
        at = len(b"".join(lines[:5]))  # behind the message's first piece
        head, body = self.call("l11p5b", str(at), "--past")
        self.assertEqual((numbers(body), head["o"]), ([15, 18], len(whole)))

    def test_of_inits_that_say_the_same_the_first_stays_and_the_last(self):
        lines = [log_line(1, {"type": "bridge"}, "b")]
        for n, model in enumerate(("m", "m", "m", "x", "m", "m", "m"), 1):
            lines += self.turn(n, model)
        self.slot("l11p5c", lines)
        inits = lambda body: [s for s in numbers(body) if s % 10 == 0]
        # From the log's start: the first, each that says something else than the one
        # before it (another model, and back), and the last, which the store ends on.
        _, body = self.call("l11p5c", "0")
        self.assertEqual(inits(body), [10, 40, 50, 70])
        # From a place: the first there stays too (what the one before the place said is not known).
        at = len(b"".join(lines[:1 + 9]))
        _, body = self.call("l11p5c", str(at), "--past")
        self.assertEqual(inits(body), [20, 40, 50, 70])
        # Read plainly they all come.
        _, body = self.call("l11p5c", str(at))
        self.assertEqual(inits(body), [20, 30, 40, 50, 60, 70])

    def test_an_init_is_known_by_what_it_says_not_by_its_turn_s_names(self):
        same = lambda n, **more: log_line(n, dict({"type": "system", "subtype": "init", "cwd": "/w", "model": "m", "uuid": "i%d" % n,
                                                   "user_message_uuids": ["u%d" % n, "v%d" % n]}, **more))
        lines = [log_line(1, {"type": "bridge"}, "b"), same(2), same(3), same(4, cwd="/elsewhere"), same(5, cwd="/elsewhere"),
                 log_line(6, {"type": "user", "text": '"subtype":"init" in words'}), same(7, cwd="/elsewhere")]
        self.slot("l11p5d", lines)
        _, body = self.call("l11p5d", "0")
        self.assertEqual(numbers(body), [1, 2, 4, 6, 7])

    def test_pieces_of_the_past_stop_at_a_line_and_the_next_goes_on_from_there(self):
        lines = [log_line(1, {"type": "bridge"}, "b")]
        for n in range(1, 13):
            lines += self.turn(n)
        whole = self.slot("l11p5e", lines)
        head, body = self.call("l11p5e", "0", "--max", "600")
        got, reads = numbers(body), 1
        self.assertTrue(head["more"])
        while head.get("more"):
            before = head["o"]
            head, body = self.call("l11p5e", str(before), "--past", "--max", "600")
            self.assertEqual(head["from"], before)
            self.assertGreater(head["o"], before)
            got += numbers(body)
            reads += 1
        self.assertEqual(head["o"], len(whole))
        self.assertGreater(reads, 4)
        # Nothing twice, nothing out of order; no piece of a finished message; every
        # message and every turn's end.
        self.assertEqual(got, sorted(set(got)))
        self.assertEqual([s for s in got if s % 10 in (3, 4)], [])
        self.assertEqual([s for s in got if s % 10 in (5, 8)], [s for n in range(1, 13) for s in (10 * n + 5, 10 * n + 8)])

    def test_a_log_that_started_over_meanwhile_gives_nothing_of_the_old_place(self):
        lines = [log_line(1, {"type": "bridge"}, "b")] + self.turn(1) + self.turn(2)
        self.slot("l11p5f", lines)
        d = os.path.join(tb.STATE_HOME, "my-claude", "slots", "l11p5f")
        with open(os.path.join(d, "gen"), "w") as f:
            f.write("3")
        head, body = self.call("l11p5f", str(len(lines[0])), "--past", "--gen", "2")
        self.assertEqual((head.get("rewound"), head["from"]), (True, 0))
        self.assertEqual(numbers(body)[0], 1)  # (from the start, as a log's start is read)

    def test_a_line_longer_than_a_read_of_the_past_looks_ahead_still_passes(self):
        # (Written as bytes: megabytes through json take longer than the test.)
        first, last = log_line(1, {"type": "bridge"}, "b"), log_line(3, {"type": "y"})
        big = b'{"s":2,"t":1,"k":"c","d":{"type":"x","text":"%s"}}\n' % (b"z" * (2 * tb.tail.AHEAD))
        whole = self.slot("l11p5g", [first, big, last])
        head, body = self.call("l11p5g", str(len(first)), "--past", "--max", "1000")
        self.assertEqual((head["from"], head["o"], body), (len(first), len(first + big), big))
        head, body = self.call("l11p5g", str(head["o"]), "--past", "--max", "1000")
        self.assertEqual((head["o"], body, head.get("more")), (len(whole), last, None))


class ALineHasABound(unittest.TestCase):
    """6P3: the log cut long strings and no lists: an edit whose patch has 150,000 lines
    was one line of 9 MB. The app's `exec` gives 8 MiB of an answer and cuts the rest off
    without a word (tried in the sandbox app: 9 MiB written, 8,388,608 arrive, exit 0),
    so the pane lost that line, and the row it was never came."""

    call = tb.Tail.call

    def patch(self, lines):
        """A tool's answer as Claude Code says it for an edit: the patch, line by line."""
        return {"type": "user", "uuid": "u1", "parent_tool_use_id": None,
                "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_1", "content": "The file was updated."}]},
                "tool_use_result": {"filePath": "/w/big.txt", "structuredPatch": [{"oldStart": 1, "oldLines": 0, "newStart": 1, "newLines": lines,
                                                                                   "lines": ["+line %d of the patch, some sixty characters long, as lines are" % n for n in range(lines)]}]}}

    def test_a_line_over_a_megabyte_is_written_with_its_long_lists_cut_to_their_ends(self):
        d, _claude = tb.running("l11p3a")
        d.on_message(self.patch(150000))
        raw = raw_lines(d)[-2]
        self.assertLess(len(raw), bridge.LINE_MOST)
        lines = json.loads(raw)["d"]["tool_use_result"]["structuredPatch"][0]["lines"]
        # The first and the last of them, and between them how many went.
        keep = (len(lines) - 1) // 2
        self.assertIn(keep, bridge.LIST_KEEPS)
        self.assertEqual((lines[0], lines[-1], lines[keep]),
                         ("+line 0 of the patch, some sixty characters long, as lines are", "+line 149999 of the patch, some sixty characters long, as lines are",
                          "… [%d items cut] …" % (150000 - 2 * keep)))
        # What the pane's store takes for a cut string is not this.
        self.assertNotIn("characters cut", lines[keep])
        # A line under the bound is as it always was, however long its lists.
        d.on_message(dict(self.patch(5000), uuid="u2"))
        self.assertEqual(len(json.loads(raw_lines(d)[-2])["d"]["tool_use_result"]["structuredPatch"][0]["lines"]), 5000)

    def test_lists_are_cut_no_shorter_than_the_line_needs(self):
        d, _claude = tb.running("l11p3b")
        # 3,000 strings of 600 characters: 1.8 MB whole, and under the bound with 200 at each end.
        line = d.log.line("c", {"type": "x", "found": ["%04d " % n + "y" * 595 for n in range(3000)]})
        found = json.loads(line)["d"]["found"]
        self.assertEqual((len(found), found[200]), (401, "… [2600 items cut] …"))
        # Strings of 60,000: fewer stay. Lists inside lists are cut each by itself.
        line = d.log.line("c", {"type": "x", "rows": [["%d " % n + "z" * 50000 for n in range(30)] for _ in range(3)], "few": [1, 2, 3]})
        said = json.loads(line)["d"]
        self.assertLess(len(line), bridge.LINE_MOST)
        self.assertEqual(([len(row) for row in said["rows"]], said["rows"][0][2], said["few"]), ([5, 5, 5], "… [26 items cut] …", [1, 2, 3]))

    def test_what_a_card_is_answered_with_goes_back_whole(self):
        # The log's copy of a request's input, its long list cut: approved as it is shown,
        # the call runs with every item.
        whole = {"edits": [{"old_string": "a%d" % n, "new_string": "b%d" % n} for n in range(1000)], "file_path": "/w/x"}
        shown = bridge.lists_cut(whole, 2)
        self.assertEqual((len(shown["edits"]), shown["edits"][2]), (5, "… [996 items cut] …"))
        self.assertEqual(bridge.uncut(shown, whole), whole)
        # A list the sender shortened itself stays as given; so does one that only quotes the mark.
        self.assertEqual(bridge.uncut({"edits": whole["edits"][:3]}, whole), {"edits": whole["edits"][:3]})
        quoted = {"notes": ["… [5 items cut] …", "x"]}
        self.assertEqual(bridge.uncut({"notes": ["… [5 items cut] …"]}, quoted), {"notes": ["… [5 items cut] …"]})

    def test_a_line_too_long_for_one_answer_is_said_and_the_reading_goes_on(self):
        # (An older helper's log. Written as bytes: megabytes through json take longer than the test.)
        first, last = log_line(1, {"type": "bridge"}, "b"), log_line(3, {"type": "y"})
        big = b'{"s":2,"t":77,"k":"c","d":{"type":"user","text":"%s"}}\n' % (b"z" * (9 << 20))
        tb.a_slot("l11p3c", [first, big, last])
        whole = first + big + last
        said = {"s": 2, "t": 77, "k": "b", "d": {"type": "error", "left_out": len(big) - 1,
                                                    "text": "Something here is too large to show (9.4 MB) and was left out."}}
        # From the log's start, as the past, and plainly: each answer is under what the app carries.
        for argv in (("0",), (str(len(first)), "--past"), (str(len(first)),)):
            got, at = [], int(argv[0])
            while True:
                head, body = self.call("l11p3c", str(at), *argv[1:])
                self.assertLess(len(body), tb.tail.ANSWER_MOST, argv)
                self.assertTrue(body.endswith(b"\n"))
                got += [json.loads(line) for line in body.split(b"\n") if line]
                self.assertGreater(head["o"], at)
                at = head["o"]
                if not head.get("more"):
                    break
            self.assertEqual(at, len(whole))
            self.assertEqual(got[-2:], [said, json.loads(last)], argv)

    def test_a_line_that_fits_one_answer_alone_travels_alone(self):
        first, last = log_line(1, {"type": "bridge"}, "b"), log_line(4, {"type": "y"})
        some = b'{"s":2,"t":1,"k":"c","d":{"type":"x","text":"%s"}}\n' % (b"a" * (3 << 20))
        long = b'{"s":3,"t":1,"k":"c","d":{"type":"x","text":"%s"}}\n' % (b"b" * (6 << 20))
        tb.a_slot("l11p3d", [first, some, long, last])
        head, body = self.call("l11p3d", "0")
        # Three megabytes, and then six: together more than one answer holds. The six begin the next.
        self.assertEqual((body, head["o"], head["more"]), (first + some, len(first + some), True))
        head, body = self.call("l11p3d", str(head["o"]), "--past", "--max", "4000000")
        self.assertEqual(body, long)
        head, body = self.call("l11p3d", str(head["o"]), "--past", "--max", "4000000")
        self.assertEqual((body, head.get("more")), (last, None))
