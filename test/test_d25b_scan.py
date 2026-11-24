"""mod/builtins.py, pass 25's tests lens (25T25, and the mutants that lived there).

25T25: the program's version is read from blocks of 8 MiB, and a first `// Version:` line
whose digits a block's end cut was read as far as the block went: "2.1.3" or "2.1.33" of
a 2.1.331, which is then "another version" at every asking: the program's commands are
never answered. A version that ends where the block ends while the file goes on is now
read with the next block (the blocks overlap by more than the line).
Also held here: the file's version is the FIRST it names; what the refusal says, word for
word; a program that was kept is not written again; a list no JavaScript writes; and two
lists of one command that are more words together than a command says.
Run: timeout 120 python3 -m unittest discover -s test -p 'test_d25b_scan.py' -v
"""
import os
import tempfile
import time
import unittest
from unittest import mock

import test_scan25 as s25

helper = s25.helper
LINE = b"// Version: 2.1.331\n"
CMD = 'var c%d={type:"local",name:"%s",description:"says %s"%s};\n'


def text_with_the_line_at(block, cut, line=LINE, more=3):
    """A program's text whose first version line begins `cut` bytes before the end of the
    first block of `block` bytes; the line stands `more` times again behind it."""
    lead = b"#!/bin/sh\n" + (CMD % (0, "aye", "aye", "")).encode()
    pad = block - len(lead) - cut
    assert pad > 1
    return lead + b" " * (pad - 1) + b"\n" + line + b"x" * 100 + b"\n" + line * more + (CMD % (1, "bee", "bee", "")).encode()


def version_of(text, block):
    """What `marks` says the version is, read in blocks of `block` bytes."""
    path = os.path.join(tempfile.mkdtemp(prefix="mc-d25b-scan-"), "claude")
    with open(path, "wb") as f:
        f.write(text)
    fd = os.open(path, os.O_RDONLY)
    try:
        with mock.patch.object(helper, "BLOCK", block):
            return helper.marks(fd, len(text), time.time() + 30)[1]
    finally:
        os.close(fd)


class TheVersionAtABlocksEdge(s25.Scratch):
    def test_the_three_edges_of_a_real_block_as_the_pane_asks(self):
        # 17: "2.1.3" stood in the first block; 18: "2.1.33"; 19: all of it, ending
        # where the block ends. (20 and 16 beside them: the line's end is in the block;
        # the last number has not begun.)
        for cut in (16, 17, 18, 19, 20):
            path = os.path.join(self.tmp, "edge%d" % cut)
            with open(path, "wb") as f:
                f.write(text_with_the_line_at(helper.BLOCK, cut))
            os.chmod(path, 0o755)
            said = self.asked("--bin", path, "--version", "2.1.331", "--fresh")
            self.assertEqual((said.get("version"), self.names(said), said.get("reason")), ("2.1.331", ["aye", "bee"], None), cut)

    def test_every_place_of_the_line_against_the_edge(self):
        # (Small blocks, the same code: every cut from before the line to behind it.)
        for block in (4096, 5000):
            for cut in range(0, len(LINE) + 12):
                self.assertEqual(version_of(text_with_the_line_at(block, cut), block), "2.1.331", (block, cut))

    def test_a_longer_version_cut_in_its_last_part(self):
        line = b"// Version: 2.1.331-beta.12+build.7\n"
        for cut in range(0, len(line) + 4):
            self.assertEqual(version_of(text_with_the_line_at(4096, cut, line), 4096), "2.1.331-beta.12+build.7", cut)

    def test_the_twin_a_version_that_ends_the_file_at_a_blocks_end_is_read(self):
        # (The rule is "while the file goes on", not "never at a block's end".)
        lead = b"#!/bin/sh\n" + (CMD % (0, "aye", "aye", "")).encode()
        text = lead + b" " * (4096 - len(lead) - len(LINE) + 1) + LINE[:-1]
        self.assertEqual(len(text), 4096)
        self.assertEqual(version_of(text, 4096), "2.1.331")
        # …and one cut at the end of the LAST block of a longer file.
        text = b"y" * 4096 + text
        self.assertEqual(version_of(text, 4096), "2.1.331")

    def test_the_line_cut_so_that_no_version_is_read_from_the_first_block_alone(self):
        # The digits cut at "2.1." are no version: the next block's reading has the line whole.
        self.assertEqual(version_of(text_with_the_line_at(4096, 16), 4096), "2.1.331")


class TheFirstOfTwoVersions(s25.Scratch):
    def test_two_in_one_block_the_first(self):
        path = self.made(os.path.join(self.tmp, "two"), "// Version: 2.1.300\n" + CMD % (0, "aye", "aye", "") + "// Version: 2.1.331\n" * 51)
        self.assertEqual(self.asked("--bin", path, "--fresh")["version"], "2.1.300")

    def test_one_in_each_of_two_blocks_the_first(self):
        text = b"// Version: 2.1.300\n" + (CMD % (0, "aye", "aye", "")).encode() + b" " * 5000 + b"\n// Version: 2.1.331\n" * 3
        self.assertEqual(version_of(text, 4096), "2.1.300")
        # …and a first block that names none: the next one's.
        self.assertEqual(version_of(b" " * 5000 + b"\n// Version: 2.1.331\n// Version: 2.1.340\n", 4096), "2.1.331")

    def test_the_refusal_says_which_is_which(self):
        path = self.made(os.path.join(self.tmp, "two"), "// Version: 2.1.300\n" + CMD % (0, "aye", "aye", "") + "// Version: 2.1.331\n" * 51)
        said = self.asked("--bin", path, "--version", "2.1.331", "--fresh")
        real = os.path.realpath(path)
        self.assertEqual(said, {"commands": [], "binary": real, "version": "2.1.300",
                                "reason": "%s is Claude Code 2.1.300, and this conversation runs 2.1.331" % real})


class WhatWasKeptIsNotWrittenAgain(s25.Scratch):
    def test_a_second_asking_reads_and_does_not_write(self):
        path = self.made(os.path.join(self.tmp, "claude"), s25.table("2.1.331", "aye"))
        first = self.asked("--bin", path)
        self.assertIs(first["cached"], False)
        before = os.stat(self.place)
        for _ in range(3):
            self.assertIs(self.asked("--bin", path)["cached"], True)
        after = os.stat(self.place)
        # (A keeping puts a new file in the place of the old: another file, by its number.)
        self.assertEqual((after.st_ino, after.st_mtime_ns), (before.st_ino, before.st_mtime_ns))


class AListAsALiteralWritesIt(unittest.TestCase):
    def test_brackets_at_both_ends_or_nothing(self):
        # (No JavaScript's value begins with "[" over strings alone and ends otherwise,
        # or the other way round: the text of a field cut by a reading that went wrong.)
        self.assertEqual(helper.offered(b'["claude-ai","console"]'), ["claude-ai", "console"])
        for cut in (b'["claude-ai","', b'["claude-ai",', b'x"claude-ai"]', b',"claude-ai"]', b'"claude-ai"', b"[", b"]"):
            self.assertIsNone(helper.offered(cut), cut)

    def test_two_lists_of_one_command_that_are_too_many_words_together_say_nothing(self):
        # One list of nine words says nothing (the pane refuses only by what it can
        # read): two of one command that come to more together are no shorter list
        # either. Cut to the first eight, a login the ninth word names was refused.
        def one(words):
            return 'var c={type:"local",name:"cmd",description:"D",availability:[%s]};\n' % ",".join('"%s"' % w for w in words)

        a, b = ["a%d" % n for n in range(8)], ["b%d" % n for n in range(8)]
        self.assertEqual(s25.offered(one(a) + one(b)), {"cmd": None})
        self.assertEqual(s25.offered(one(a[:4]) + one(b[:4])), {"cmd": a[:4] + b[:4]})
        self.assertEqual(s25.offered(one(a) + one(a[:3])), {"cmd": a})
        self.assertEqual(s25.offered(one(a[:5]) + one(b[:4])), {"cmd": None})


if __name__ == "__main__":
    unittest.main()
