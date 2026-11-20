"""Pass 7, the link's fixer: the reader's side of 7P2 (tail.py `snapshot_lines`, `begins`).
Run: python3 -m unittest discover -s test -p 'test_link12.py'
"""
import os
import unittest
from unittest import mock

import test_bridge as tb
from test_link11 import log_line, numbers

tail = tb.tail


class Counted:
    """A file whose reads are counted: (asked for, got) each."""

    def __init__(self, f, reads):
        self.f, self.reads = f, reads

    def read(self, n=-1):
        data = self.f.read(n)
        self.reads.append((n, len(data)))
        return data

    def __getattr__(self, name):
        return getattr(self.f, name)

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return self.f.__exit__(*a)


def turn(n, pad=0):
    """One turn's lines, numbered from 10 n: a message in pieces and whole, its end.
    `pad`: bytes of text the whole message carries."""
    s = 10 * n
    event = lambda at, e: log_line(at, {"type": "stream_event", "parent_tool_use_id": None, "event": e})
    return [
        event(s + 1, {"type": "message_start", "message": {"id": "msg_%d" % n}}),
        event(s + 2, {"type": "content_block_start", "index": 0, "content_block": {"type": "text"}}),
        event(s + 3, {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "one "}}),
        log_line(s + 5, {"type": "assistant", "uuid": "a%d" % n, "message": {"id": "msg_%d" % n, "content": [{"type": "text", "text": "x" * pad}]}}),
        event(s + 6, {"type": "content_block_stop", "index": 0}),
        event(s + 7, {"type": "message_stop"}),
        log_line(s + 8, {"type": "result", "subtype": "success"}),
    ]


class TheLogsStartIsReadFromWhereItsConversationBegins(unittest.TestCase):
    """7P2: from the log's start the whole file was read and split, whatever was asked
    for: 0.7 s and 82 MB for a log of 31 MB, and the same again for the quarter megabyte
    of the second asking. The line the conversation begins at is looked for from the
    end, and what is read from there is what a piece of the past reads."""

    def slot(self, name, lines):
        return os.path.join(tb.a_slot(name, lines), "events.jsonl")

    def reading(self, path, *args):
        reads = []
        opened = lambda *a, **k: Counted(open(*a, **k), reads)
        with mock.patch.object(tail, "open", opened, create=True):
            return tail.snapshot_lines(path, *args), reads

    def test_a_quarter_megabyte_of_a_long_log_does_not_read_the_log(self):
        lines = [log_line(1, {"type": "bridge"}, "b")]
        for n in range(1, 61):
            lines += turn(n, 100000)
        path = self.slot("l12p2a", lines)
        size = os.path.getsize(path)
        self.assertGreater(size, 6000000)
        (out, end), reads = self.reading(path, 250000)
        # Never the file whole, and of its start no more than as much again as two answers.
        self.assertNotIn(-1, [asked for asked, _ in reads])
        behind = [got for asked, got in reads if asked == 250000 * 4]
        self.assertEqual(len(behind), 1, reads)
        # (What the search for the conversation's beginning read, a megabyte at a time, is the rest.)
        self.assertLessEqual(max(got for _, got in reads), 1 << 20)
        self.assertEqual(numbers(b"\n".join(out))[:3], [1, 11, 12])
        self.assertLess(end, 600000)
        # The same answer as the reader gives.
        head, body = tb.Tail.read(self, "l12p2a", "0", "--max", "250000")
        self.assertEqual((head["from"], head["o"], head.get("more"), body), (0, end, True, b"\n".join(out) + b"\n"))

    def test_it_begins_at_the_last_line_that_starts_the_conversation_over_wherever_that_is(self):
        # A megabyte and more behind the reset, and more than a megabyte before it: the
        # search goes back through several of its steps, and a line across two of them.
        early = [log_line(1, {"type": "bridge"}, "b")] + turn(1, 1500000) + turn(2, 700000)
        reset = [log_line(40, {"type": "reset", "reason": "clear"}, "b")]
        late = turn(5, 1300000) + turn(6, 900000) + turn(7, 10)
        path = self.slot("l12p2b", early + reset + late)
        (out, end), _ = self.reading(path)
        self.assertEqual(numbers(b"\n".join(out)), [40, 51, 52, 55, 58, 61, 62, 65, 68, 71, 72, 75, 78])
        self.assertEqual(end, os.path.getsize(path))
        # With no reset, at the daemon's own start: the file's first line here.
        path = self.slot("l12p2c", early + late)
        (out, end), _ = self.reading(path, 8000000)
        self.assertEqual(numbers(b"\n".join(out))[:2], [1, 11])
        self.assertEqual(end, os.path.getsize(path))
        # And with neither, at the file's start.
        path = self.slot("l12p2d", turn(1, 1200000) + turn(2, 10))
        (out, end), _ = self.reading(path)
        self.assertEqual(numbers(b"\n".join(out)), [11, 12, 15, 18, 21, 22, 25, 28])

    def test_a_line_that_only_holds_the_words_starts_nothing_and_half_a_line_is_no_line_yet(self):
        # (Claude Code's line, with a part that is named as the daemon names its own.)
        quoted = log_line(30, {"type": "x", "event": {"type": "reset"}, "other": {"type": "bridge"}})
        lines = [log_line(1, {"type": "bridge"}, "b")] + turn(1, 10) + [quoted] + turn(4, 10)
        # (The log ends in half of a line that would start the conversation over.)
        half = log_line(90, {"type": "reset", "reason": "clear"}, "b")[:-9]
        path = self.slot("l12p2e", lines + [half])
        (out, end), _ = self.reading(path)
        self.assertEqual(numbers(b"\n".join(out)), [1, 11, 12, 15, 18, 30, 41, 42, 45, 48])
        self.assertEqual(end, len(b"".join(lines)))
        # A log that is half a line and nothing else: nothing, and no place.
        path = self.slot("l12p2f", [half])
        self.assertEqual(self.reading(path)[0], ([], 0))

    def test_a_piece_of_the_past_looks_ahead_no_further_than_as_much_again_as_it_asks_for(self):
        lines = [log_line(1, {"type": "bridge"}, "b")]
        for n in range(1, 41):
            lines += turn(n, 100000)
        path = self.slot("l12p2g", lines)
        at = len(b"".join(lines[:8]))
        (out, end), reads = self.reading(path, 250000, at)
        self.assertEqual(reads, [(1000000, 1000000)])  # (it was 2 × 250,000 and 2 MB more)
        self.assertEqual(numbers(b"\n".join(out))[:3], [21, 22, 25])
        # A large piece looks ahead as far as it did.
        _, reads = self.reading(path, 4000000, at)
        self.assertEqual(reads[0][0], 2 * 4000000 + tail.AHEAD)


if __name__ == "__main__":
    unittest.main()
