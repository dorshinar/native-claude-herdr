"""8S2: a file's name with "@agent-…" after one of the marks 。、？！ is the file and an
agent besides to Claude Code (its scan for agents reads the message whole: inside a word,
and between quotation marks). The daemon's `unnamed` refuses it as the pane's does
(input.js; both are held to one table in test/mention11-names.test.mjs).
Run: python3 -m unittest discover -s test -p 'test_pane13.py'
"""
import unittest

import test_bridge as tb

bridge = tb.bridge

WHY = 'an "@agent-" after 。、？ or ！ in its name'


class Quiet:
    """What `Daemon.user_frame` reads and tells, and nothing else."""
    session_id = None

    def __init__(self):
        self.told = []

    def note(self, kind, **more):
        self.told.append(more.get("text"))


class AnAgentNamedInsideAFilesName(unittest.TestCase):
    def test_a_mark_then_an_agents_name_is_refused(self):
        for name in ("notes！@agent-x", "/w/a。@agent-reviewer.md", "x、@agent-:y", "a？@agent-."):
            self.assertEqual(bridge.unnamed(name), WHY, name)
            self.assertIsNone(bridge.mention(name), name)

    def test_what_names_no_agent_is_written_as_before(self):
        for name, written in (
            ("notes@agent-x", "@notes@agent-x"),            # no mark before the "@": one word
            ("notes！agent-x", "@notes！agent-x"),  # no "@"
            ("notes！@agent", "@notes！@agent"),
            ("notes！@agent-", '@"notes！@agent-"'),  # no name after it
            ("notes！@agent-é", '@"notes！@agent-é"'),  # not a letter of an agent's name
        ):
            self.assertIsNone(bridge.unnamed(name), name)
            self.assertEqual(bridge.mention(name), written)

    def test_after_a_blank_the_older_reason_stands(self):
        self.assertEqual(bridge.unnamed("a b @agent-x"), 'a blank and an "@" in its name')

    def test_the_message_leaves_such_a_file_out_and_the_pane_is_told_why(self):
        d = Quiet()
        made = bridge.Daemon.user_frame(d, {"text": "look", "files": ["/w/a.txt", "/w/notes！@agent-x"]})
        self.assertEqual(made["message"]["content"][-1]["text"], "look\n\n@/w/a.txt")
        self.assertEqual(d.told, ["Not attached: /w/notes！@agent-x has %s. Rename it first." % WHY])


if __name__ == "__main__":
    unittest.main()
