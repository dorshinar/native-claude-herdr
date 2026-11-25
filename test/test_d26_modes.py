"""26Q2 and 26D2, the daemon's half: the mode a start is given.

26Q2: `mode_given` reads the words of a start by the PROGRAM's own rules (2.1.331, read
from its text by the protocol lens): `--dangerously-skip-permissions` is "bypass
permissions" and wins over any `--permission-mode` (the program tries the flag first);
`manual` is the program's word for "default"; of two modes the last; a value that is no
mode, or none at all: the program does not start, and the daemon names no mode; what
stands behind `--` is the prompt. The daemon and the pane said "plan" for a start the
program ran in bypass.

ONE table of argument lists (test/d26-modes.json) for the two functions that read such
words: this file runs it through the daemon's, test/d26-modes.test.mjs runs the same rows
through the pane's (store.js `modeGiven`). No third copy: 25's tests held a port of the
pane's rule in Python.

26D2: the `bridge` line (a daemon's first) names the mode the next start is given, as
`reset` does (24H6), by the same function (`mode_next`). A daemon that ended under a
connected pane and was woken showed "ask" while the history was read back: the pane
starts its picture over at that line, and its own word for a sleeping conversation
(`asleep`) is said only when its rare look has seen the conversation asleep.
Run: timeout 120 python3 -m unittest discover -s test -p 'test_d26_modes.py' -v
"""
import json
import os
import re
import tempfile
import unittest

import test_bridge as tb

bridge = tb.bridge
with open(os.path.join(tb.HERE, "d26-modes.json"), encoding="utf-8") as f:
    ROWS = json.load(f)["rows"]


class TheWordsOfAStart(unittest.TestCase):
    def test_the_table_is_the_lens_nine_and_more(self):
        self.assertEqual(len([row for row in ROWS if row["by"] == "read"]), 9)
        self.assertGreaterEqual(len(ROWS), 30)
        # (A mode named is one the pane knows; the pane's test reads the same file.)
        with open(os.path.join(tb.MOD, "store.js"), encoding="utf-8") as f:
            pane = re.findall(r"'([A-Za-z]+)'", re.search(r"const PERMISSION_MODES = new Set\(\[(.*?)\]\)", f.read(), re.S).group(1))
        self.assertEqual(sorted(set(row["mode"] for row in ROWS if row["mode"]) - set(pane)), [])
        self.assertEqual(sorted(bridge.MODES), sorted(pane))

    def test_every_row_by_the_daemons_function(self):
        wrong = [(row["words"], bridge.mode_given(row["words"]), row["mode"], row["why"]) for row in ROWS if bridge.mode_given(row["words"]) != row["mode"]]
        self.assertEqual(wrong, [], "%d of %d rows" % (len(wrong), len(ROWS)))

    def test_reading_a_list_changes_nothing_of_it_and_ends(self):
        words = ["--permission-mode"] * 10001
        before = list(words)
        self.assertIsNone(bridge.mode_given(words))  # (the last one has no value)
        self.assertEqual(words, before)


def said(d, kind):
    return tb.notes(d, kind)[-1]


class TheBridgeLineNamesTheModeOfTheNextStart(unittest.TestCase):
    def served(self, slot, **opts):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        sid = "sess-" + slot
        tb.transcript(sid, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        served = tb.Served(slot, cwd=cwd, **opts)
        served.d.session_id = sid
        return served

    def kinds(self, d):
        return [kind for kind in tb.kinds(d) if kind in ("bridge", "history_begin", "history_end", "spawn")]

    def test_a_daemon_whose_start_is_given_accept_edits_says_so_in_its_first_line(self):
        with self.served("d26m1", mode="acceptEdits") as d:
            bridge_line, spawn = said(d, "bridge"), said(d, "spawn")
            self.assertEqual(bridge_line.get("mode"), "acceptEdits")
            # The lines the pane's test walks (d26-door.test.mjs): the first line, the
            # history read back, the start's own line: the mode stands from the first.
            self.assertEqual(self.kinds(d), ["bridge", "history_begin", "history_end", "spawn"])
            self.assertEqual(bridge.mode_given(spawn["argv"]), "acceptEdits")

    def test_a_start_that_is_given_none_has_a_first_line_that_names_none(self):
        # (The line as it was: said only where it is so, as `copy` is, and as `reset` says it.)
        with self.served("d26m2") as d:
            self.assertNotIn("mode", said(d, "bridge"))
            self.assertEqual(sorted(said(d, "bridge")), ["cwd", "pid", "type", "version"])
            self.assertIsNone(bridge.mode_given(said(d, "spawn")["argv"]))

    def test_the_first_line_and_the_starts_own_words_name_the_same_mode(self):
        # Every row of the table as his own arguments, under three modes of the options:
        # the first line's word, a `reset`'s, and the start's own words read by the
        # one function.
        differ = []
        rows = [row for row in ROWS if len(row["words"]) < 8 and "--settings" not in row["words"]]
        self.assertGreaterEqual(len(rows), 25)
        for n, row in enumerate(rows):
            mode = (None, "acceptEdits", "plan")[n % 3]
            d = tb.a_daemon("d26m3x%d" % n, **dict(({"mode": mode} if mode else {}), args=row["words"]))
            first = d.mode_next()
            d.spawn(None)
            started = tb.notes(d, "spawn")
            d.handle({"op": "restart", "resume": False, "reason": "clear"})
            reset = said(d, "reset").get("mode")
            again = bridge.mode_given(said(d, "spawn")["argv"]) if len(tb.notes(d, "spawn")) > len(started) else "no start"
            words = bridge.mode_given(started[-1]["argv"]) if started else "no start"
            if not (first == reset == words == again):
                differ.append((mode, row["words"], first, reset, words, again))
        self.assertEqual(differ, [])

    def test_the_flag_in_his_own_arguments_is_bypass_in_the_first_line(self):
        # 26Q2 through 26D2's door: options that say "plan", his own flag behind them.
        with self.served("d26m4", mode="plan", args=["--dangerously-skip-permissions"]) as d:
            self.assertEqual(said(d, "bridge").get("mode"), "bypassPermissions")
            self.assertEqual(bridge.mode_given(said(d, "spawn")["argv"]), "bypassPermissions")

    def test_his_own_argument_that_is_no_mode_names_none(self):
        # (The program does not start with it: the line names no mode it would not have.)
        with self.served("d26m5", mode="acceptEdits", args=["--permission-mode", "sometimes"]) as d:
            self.assertNotIn("mode", said(d, "bridge"))


if __name__ == "__main__":
    unittest.main()
