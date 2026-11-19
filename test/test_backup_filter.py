"""tools/backup_filter.py: the copy of the history that goes to GitHub. Every identity is
replaced (its time kept), what is under shots/ is left out, and content is passed byte for
byte, whatever its lines look like.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import importlib.util
import io
import os
import sys
import types
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("backup_filter", os.path.join(HERE, "..", "tools", "backup_filter.py"))
backup_filter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup_filter)

WHO = b"Dor Shinar <dor@example.com>"


def filtered(stream):
    """What the filter writes for this `git fast-export` stream."""
    out = io.BytesIO()
    with mock.patch.object(sys, "argv", ["backup_filter.py", "Dor Shinar", "dor@example.com"]), \
            mock.patch.object(sys, "stdin", types.SimpleNamespace(buffer=io.BytesIO(stream))), \
            mock.patch.object(sys, "stdout", types.SimpleNamespace(buffer=out)):
        backup_filter.main()
    return out.getvalue()


def data(content):
    return b"data %d\n" % len(content) + content


def blob(mark, content):
    return b"blob\nmark :%d\n" % mark + data(content) + b"\n"


def commit(mark, message, changes, who=b"Somebody Else <somebody@work.example>", when=b"1763560000 +0200"):
    return (b"commit refs/heads/main\nmark :%d\n" % mark
            + b"author " + who + b" " + when + b"\n"
            + b"committer " + who + b" " + when + b"\n"
            + data(message)
            + b"".join(change + b"\n" for change in changes)
            + b"\n")


class TheCopyOfTheHistory(unittest.TestCase):
    def test_every_identity_is_replaced_and_its_time_is_kept(self):
        got = filtered(
            b"commit refs/heads/main\nmark :1\n"
            b"author A Worker <a@work.example> 1763560000 +0200\n"
            b"committer Another One <b@work.example> 1763563600 -0800\n"
            + data(b"A change\n")
            + b"\n"
            b"tag v1\nfrom :1\n"
            b"tagger Who Tagged <c@work.example> 1763567200 +0000\n"
            + data(b"The first\n"))
        self.assertEqual(got.splitlines()[2:4] + got.splitlines()[9:10], [
            b"author " + WHO + b" 1763560000 +0200",
            b"committer " + WHO + b" 1763563600 -0800",
            b"tagger " + WHO + b" 1763567200 +0000",
        ])
        self.assertNotIn(b"work.example", got)
        # A name of many words, or with a bracket in it, or none: the time is the line's end.
        for name in (b"A B C D <x@y>", b"Odd <Name> <x@y>", b"<x@y>"):
            got = filtered(b"author " + name + b" 1700000000 +0530\n")
            self.assertEqual(got, b"author " + WHO + b" 1700000000 +0530\n", name)

    def test_an_identity_without_its_time_stops_the_copy(self):
        with self.assertRaises(SystemExit) as stopped:
            filtered(b"commit refs/heads/main\nauthor Nobody <n@work.example>\n")
        self.assertIn("without its time", str(stopped.exception))

    def test_what_is_under_shots_is_left_out_and_nothing_else(self):
        changes = [
            b"M 100644 :1 shots/first.png",
            b'M 100644 :2 "shots/with space.png"',
            b"M 100755 :8 shots/made-them.sh",
            b"M 120000 :9 shots/latest",
            b"M 100644 :3 src/shots/kept.png",
            b"M 100644 :4 shotsx/kept.png",
            b"M 100644 :5 notes/shots.md",
            b'M 100644 :6 "docs/a shots/kept.png"',
            b"M 100755 :7 tools/run.sh",
            b"D shots/gone.png",
            b'D "shots/gone too.png"',
            b"D src/shots/gone.png",
            b"D notes.md",
        ]
        got = filtered(commit(9, b"Pictures and the rest\n", changes))
        kept = [line for line in got.splitlines() if line.startswith((b"M ", b"D "))]
        self.assertEqual(kept, [
            b"M 100644 :3 src/shots/kept.png",
            b"M 100644 :4 shotsx/kept.png",
            b"M 100644 :5 notes/shots.md",
            b'M 100644 :6 "docs/a shots/kept.png"',
            b"M 100755 :7 tools/run.sh",
            b"D src/shots/gone.png",
            b"D notes.md",
        ])
        # Nothing else of the commit went with them.
        self.assertEqual(got, commit(9, b"Pictures and the rest\n", kept, who=WHO))

    def test_content_is_passed_byte_for_byte_whatever_its_lines_look_like(self):
        # A file that holds what the filter looks for in the stream around it, bytes that
        # are no text, and no newline at its end.
        hostile = (b"author Somebody Else <somebody@work.example> 1763560000 +0200\n"
                   b"committer Somebody Else <somebody@work.example> 1763560000 +0200\n"
                   b"M 100644 :1 shots/x.png\n"
                   b"D shots/x.png\n"
                   b"data 5\n"
                   b"\x00\xff\r\n\x1b[0m tagger T <t@work.example> 1 +0000")
        message = b"author is a word here\nM 100644 :1 shots/x in a message\nD shots/y\n"
        stream = blob(1, hostile) + commit(2, message, [b"M 100644 :1 notes/hostile.txt"])
        got = filtered(stream)
        self.assertEqual(got, blob(1, hostile) + commit(2, message, [b"M 100644 :1 notes/hostile.txt"], who=WHO))
        self.assertEqual(got.count(hostile), 1)
        self.assertEqual(got.count(message), 1)

    def test_content_longer_than_one_read_is_whole(self):
        big = bytes(range(256)) * 9000 + b"author tail <t@work.example> 5 +0000\n"  # more than two reads of a megabyte
        self.assertGreater(len(big), 2 << 20)
        stream = blob(1, big) + commit(2, b"Big\n", [b"M 100644 :1 big.bin"])
        self.assertEqual(filtered(stream), blob(1, big) + commit(2, b"Big\n", [b"M 100644 :1 big.bin"], who=WHO))

    def test_a_stream_that_ends_inside_its_content_stops_the_copy(self):
        with self.assertRaises(SystemExit) as stopped:
            filtered(b"blob\nmark :1\ndata 100\nonly this much")
        self.assertIn("ended inside its data", str(stopped.exception))

    def test_the_same_history_gives_the_same_copy(self):
        stream = (blob(1, b"one\n") + blob(2, b"\x89PNG")
                  + commit(3, b"First\n", [b"M 100644 :1 a.txt", b"M 100644 :2 shots/a.png"])
                  + commit(4, b"Second\n", [b"D shots/a.png", b"D a.txt"], when=b"1763570000 +0200")
                  + b"reset refs/heads/main\nfrom :4\n\n")
        first = filtered(stream)
        self.assertEqual(first, filtered(stream))
        # And what is neither identity nor a change under shots/ is as it was: marks,
        # resets, the order of things.
        self.assertEqual(first, blob(1, b"one\n") + blob(2, b"\x89PNG")
                         + commit(3, b"First\n", [b"M 100644 :1 a.txt"], who=WHO)
                         + commit(4, b"Second\n", [b"D a.txt"], who=WHO, when=b"1763570000 +0200")
                         + b"reset refs/heads/main\nfrom :4\n\n")


if __name__ == "__main__":
    unittest.main()
