"""17C7: names the daemon checks, each by the one rule, in the pane's alphabet.

A worktree's name was checked with python's `\\w` (every alphabet's letters and digits)
where the pane's /worktree checks with JavaScript's (ASCII): the same split 16C2 closed
for ids. A conversation's id had a rule of its own in `find_transcript` beside
`id_named`, and `slot_env` spelled a slot's name beside `slot_named`. One rule each now.
Run: timeout 300 python3 -m unittest discover -s test -p 'test_c17.py' -v
"""
import os
import tempfile
import unittest
from unittest import mock

import test_bridge as tb

bridge = tb.bridge

# The pane's alphabet for a worktree's name (mod/commands.js: /^[A-Za-z0-9][\w.-]*$/,
# where `\w` is [A-Za-z0-9_]).
FIRST = set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789")
REST = FIRST | set("_.-")

NAMES = [
    ("fix-login", True), ("a", True), ("7", True), ("a.b_c-d", True), ("A1", True), ("a..", True),
    ("", False), ("-a", False), (".a", False), ("_a", False), ("a b", False), ("a/b", False), ("../a", False),
    ("a\n", False), ("a\x00", False), ("a:b", False), ("~a", False),
    # What python's `\w` takes and JavaScript's does not.
    ("é", False), ("aé", False), ("a１", False), ("wt_日本", False), ("x²", False), ("aª", False),
]


class AWorktreesNameIsThePanesWord(unittest.TestCase):
    def test_the_table(self):
        for name, good in NAMES:
            with self.subTest(name=name):
                self.assertEqual(bridge.worktree_named(name), good)

    def test_what_is_no_word_is_no_name(self):
        for value in (None, True, 7, ["a"], {"a": 1}, b"a"):
            with self.subTest(value=value):
                self.assertFalse(bridge.worktree_named(value))

    def test_every_character_by_the_panes_alphabet(self):
        wrong = []
        for point in range(0x110000):
            ch = chr(point)
            if bridge.worktree_named(ch) != (ch in FIRST) or bridge.worktree_named("a" + ch) != (ch in REST):
                wrong.append(hex(point))
        self.assertEqual(wrong[:20], [])

    def test_the_pane_writes_the_same_rule(self):
        here = os.path.dirname(os.path.abspath(__file__))
        with open(os.path.join(here, "..", "mod", "commands.js"), encoding="utf-8") as f:
            text = f.read()
        self.assertIn("!/^[A-Za-z0-9][\\w.-]*$/.test(wanted)", text)

    def test_the_daemon_asks_it_where_it_names_the_worktree(self):
        # By what runs (the line's text stood in a comment as well as in the code): a
        # daemon's options and the `restart` op give a name to the start, and neither
        # asked the rule before. One that is no name starts the worktree unnamed
        # (Claude Code names it): no word of it is among Claude Code's arguments,
        # where one that begins with a dash would be an option of claude's own.
        for nth, (name, good) in enumerate(NAMES + [("--x", False), ("--dangerously-skip-permissions", False), ("-w", False)]):
            if not name:
                continue  # (no worktree was asked for)
            by_options = tb.a_daemon("c17-wt-a%d" % nth, worktree=name)
            by_options.spawn(None)
            by_restart = tb.a_daemon("c17-wt-b%d" % nth)
            by_restart.spawn(None)
            by_restart.handle({"op": "restart", "resume": False, "worktree": name})
            for how, d, starts in (("its options", by_options, 1), ("restart", by_restart, 2)):
                with self.subTest(name=name, by=how):
                    argv = d.started[-1].argv
                    self.assertEqual(len(d.started), starts)
                    self.assertIn("--worktree", argv)
                    self.assertEqual(name in argv, good)
                    if good:
                        self.assertEqual(tb.flag(argv, "--worktree"), name)
            tb.put_away()


class AConversationsIdAndASlotsName(unittest.TestCase):
    def test_a_conversations_file_is_found_by_a_plain_id_only(self):
        with tempfile.TemporaryDirectory(prefix="mc-test-c17-") as root:
            project = os.path.join(root, "p")
            os.makedirs(project)
            for name in ("abc-123", "a_b", "é1"):
                with open(os.path.join(project, name + ".jsonl"), "w", encoding="utf-8") as f:
                    f.write("{}\n")
            with mock.patch.object(bridge, "projects_root", lambda env=None: root):
                self.assertEqual(bridge.find_transcript("abc-123"), os.path.join(project, "abc-123.jsonl"))
                # (`id_named`'s alphabet: an underscore is in it.)
                self.assertEqual(bridge.find_transcript("a_b"), os.path.join(project, "a_b.jsonl"))
                for odd in ("é1", "../p/abc-123", "abc 123", "a" * 81, "", None, "p/abc-123"):
                    with self.subTest(odd=odd):
                        self.assertIsNone(bridge.find_transcript(odd))

    def test_a_slots_environment_is_read_for_a_slots_name_only(self):
        asked = []

        def read(path, default):
            asked.append(path)
            return {"config_dir": "/c"}

        with mock.patch.object(bridge, "read_json", read):
            self.assertEqual(bridge.slot_env("s-1_a", {}).get("CLAUDE_CONFIG_DIR"), "/c")
            self.assertEqual(len(asked), 1)
            for odd in ("../x", "S", "a" * 29, "é", "", None, 7, "a/b"):
                with self.subTest(odd=odd):
                    self.assertNotIn("CLAUDE_CONFIG_DIR", bridge.slot_env(odd, {}))
            self.assertEqual(len(asked), 1, "no file is read for a word that is no slot's name")


if __name__ == "__main__":
    unittest.main()
