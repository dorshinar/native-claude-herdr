"""26T22: ONE decider of "this option takes the word behind it".

The daemon had two: Claude Code's own table of the options that take the next word
whatever it is (`TAKES_ONE`, 90 of them, by which `settings_named` reads a start's
words) and a list of its own for `mode_given` (`VALUED`: the eleven the daemon writes
itself). 81 options stood in the first and not in the second: behind any of them a
`--permission-mode plan` or the bypass flag was read as a mode, where the program takes
the word as that option's value (`--append-system-prompt --permission-mode plan`: a
prompt of one word, and "plan" the message). And two stood in the second alone
(`--resume`, `--prompt-suggestions`), which MAY take a word and take none that begins
with "-". `mode_given` reads `TAKES_ONE` now; the pane's copy of the list (store.js) is
held to it here, name by name.

The rules are the program's own parser of its options (2.1.331, read in its text:
`parseOptions`): an option that needs a value takes the next word, whatever it is (none
there: "argument missing", no start); one that may take a value takes the next word only
where that begins with no "-"; `--` ends the options; a flag that takes no value, written
with one (`--dangerously-skip-permissions=false`), finds no option of that name and is
an unknown option: the program does not start, and the daemon names no mode.

Run: timeout 60 python3 -m unittest discover -s test -p 'test_d26b_modes.py' -v
"""
import json
import os
import re
import unittest

import test_bridge as tb

bridge = tb.bridge
with open(os.path.join(tb.HERE, "d26-modes.json"), encoding="utf-8") as f:
    TABLE = json.load(f)
# The options that may take a word (2.1.328's scan, as test_daemon16 has them from the program's text).
MAY_TAKE = "-d --debug -r --resume --from-pr -w --worktree --teleport --cloud --remote --project --remote-control --rc --prompt-suggestions".split()

# The tests lens' 27 hostile word lists (/tmp/mc-p26-t2/modes.py), each with what the
# program's parser makes of it. (A word that is no string is given to the program as
# its text, as a start does: `with_denial`.)
HOSTILE = [
    (["--dangerously-skip-permissions=false"], None),
    (["--dangerously-skip-permissions=true"], None),
    (["--permission-mode", "plan", "--dangerously-skip-permissions=false"], None),
    (["--", "--permission-mode", "plan"], None),
    (["--", "--dangerously-skip-permissions"], None),
    (["--permission-mode"], None),
    (["--permission-mode", "plan", "--permission-mode"], None),
    (["--permission-mode="], None),
    (["--permission-mode", ""], None),
    (["--permission-mode=manual"], "default"),
    (["--PERMISSION-MODE", "plan"], None),
    (["--permission-mode", "plan", "--"], "plan"),
    (["--settings", "--permission-mode", "plan"], None),
    (["--append-system-prompt", "--permission-mode", "plan"], None),
    (["--append-system-prompt", "--dangerously-skip-permissions"], None),
    (["--mcp-config", "--", "--permission-mode", "plan"], "plan"),
    (["--permission-mode", "--dangerously-skip-permissions"], None),
    (["--permission-mode", "--", "plan"], None),
    (["--name"], None),
    (["--max-turns", 3, "--permission-mode", "plan"], "plan"),
    ([None], None),
    ([["--permission-mode", "plan"]], None),
    (["-p", "--permission-mode=plan", "--permission-mode=bypassPermissions"], "bypassPermissions"),
    (["--permission-mode plan"], None),
    (["--dangerously-skip-permissions", "--", "x"], "bypassPermissions"),
    (["--permission-mode", "Plan"], None),
    (["--permission-mode", "plan "], None),
]


class OneDecider(unittest.TestCase):
    maxDiff = None

    def test_the_daemon_has_no_list_of_its_own(self):
        self.assertFalse(hasattr(bridge, "VALUED"))
        self.assertEqual(len(bridge.TAKES_ONE), 90)

    def test_behind_each_of_claude_codes_ninety_the_next_word_is_its_value(self):
        wrong = []
        for option in sorted(bridge.TAKES_ONE - {"--permission-mode"}):
            got = (bridge.settings_named([option, "--settings", "x"]),  # (the first reader of the table: the word is the option's)
                   bridge.mode_given([option, "--permission-mode", "plan"]),  # a value, then "plan" as the message
                   bridge.mode_given([option, "--dangerously-skip-permissions"]),  # the flag as a value
                   bridge.mode_given([option, "--", "--dangerously-skip-permissions"]),  # `--` as a value: the flag behind it is read
                   bridge.mode_given([option, "--", "--permission-mode", "plan"]),
                   bridge.mode_given(["--permission-mode", "auto", option, "--permission-mode", "plan"]))
            # (`--settings` itself: the first of the two is the one that names settings.)
            if got != ([0] if option == "--settings" else [], None, None, "bypassPermissions", "plan", "auto"):
                wrong.append((option, got))
        self.assertEqual(wrong, [], "%d of 89" % len(wrong))

    def test_an_option_that_may_take_a_word_takes_none_that_begins_with_a_dash(self):
        self.assertEqual(sorted(set(MAY_TAKE) & bridge.TAKES_ONE), [])
        for option in MAY_TAKE + ["--verbose", "-p"]:
            self.assertEqual((bridge.mode_given([option, "--permission-mode", "plan"]), bridge.mode_given([option, "--dangerously-skip-permissions"]),
                              bridge.mode_given([option, "--", "--permission-mode", "plan"]), bridge.mode_given([option, "x", "--permission-mode", "plan"])),
                             ("plan", "bypassPermissions", None, "plan"), option)

    def test_the_flag_written_with_a_value_names_no_mode(self):
        for value in ("false", "true", "", "0", "bypassPermissions"):
            for flag in ("--dangerously-skip-permissions", "--allow-dangerously-skip-permissions"):
                for words in ([flag + "=" + value], ["--permission-mode", "plan", flag + "=" + value], [flag + "=" + value, "--permission-mode", "plan"],
                              ["--dangerously-skip-permissions", flag + "=" + value]):
                    self.assertIsNone(bridge.mode_given(words), words)
        # …and where the word is another option's value, or stands behind `--`, it is nothing.
        self.assertEqual(bridge.mode_given(["--permission-mode", "plan", "--name", "--dangerously-skip-permissions=false"]), "plan")
        self.assertEqual(bridge.mode_given(["--permission-mode", "plan", "--", "--dangerously-skip-permissions=false"]), "plan")
        # (The daemon's own flag as it writes it: no value, and no mode of its own.)
        self.assertEqual(bridge.mode_given(["--allow-dangerously-skip-permissions", "--permission-mode", "plan"]), "plan")

    def test_the_lens_hostile_word_lists(self):
        self.assertEqual(len(HOSTILE), 27)
        got = []
        for words, _mode in HOSTILE:
            before = json.dumps(words)
            try:
                got.append((words, bridge.mode_given(words)))
            except Exception as e:  # (a row that throws is a row that is wrong)
                got.append((words, "THREW %r" % (e,)))
            self.assertEqual(json.dumps(words), before)
        self.assertEqual(got, HOSTILE)
        for no_list in (None, 7, "--permission-mode plan", {"--permission-mode": "plan"}):
            self.assertIsNone(bridge.mode_given(no_list), no_list)

    def test_the_rows_the_panes_function_does_not_read_yet(self):
        # (Kept apart in the table until store.js `modeGiven` has the line: the pane's
        # test runs every row of `rows`.)
        rows = TABLE["daemon"]
        self.assertEqual(len(rows), 2)
        self.assertEqual([(row["words"], bridge.mode_given(row["words"])) for row in rows], [(row["words"], row["mode"]) for row in rows])

    def test_the_tables_rows_by_the_parser(self):
        rows = [row for row in TABLE["rows"] if row["by"] == "parser"]
        self.assertEqual(len(rows), 15)
        self.assertEqual([(row["words"], bridge.mode_given(row["words"])) for row in rows], [(row["words"], row["mode"]) for row in rows])
        self.assertEqual(sorted(set(row["by"] for row in TABLE["rows"])), ["parser", "read", "rule"])


class ThePanesList(unittest.TestCase):
    maxDiff = None

    @classmethod
    def setUpClass(cls):
        with open(os.path.join(tb.MOD, "store.js"), encoding="utf-8") as f:
            cls.source = f.read()

    def test_it_is_the_daemons_table_name_by_name(self):
        lists = re.findall(r"const VALUED = new Set\(\[(.*?)\]\);", self.source, re.S)
        self.assertEqual(len(lists), 1)
        names = re.findall(r"'([^']+)'", lists[0])
        self.assertEqual(len(names), len(set(names)))
        # (Without `--permission-mode`: the pane's function asks its list first and
        # reads that option itself.)
        self.assertEqual(sorted(names), sorted(bridge.TAKES_ONE - {"--permission-mode"}))
        self.assertEqual(self.source.count("VALUED.has(word)"), 1)
        self.assertIn("word === '--permission-mode'", self.source)

    def test_no_option_that_may_take_a_word_is_in_it(self):
        names = re.findall(r"'([^']+)'", re.search(r"const VALUED = new Set\(\[(.*?)\]\);", self.source, re.S).group(1))
        self.assertEqual(sorted(set(names) & set(MAY_TAKE)), [])


if __name__ == "__main__":
    unittest.main()
