"""What the fixer mention11 changed in the daemon (pass 6): a file's name that Claude Code
would read as two files (6S1).
Run: python3 -m unittest discover -s test -p 'test_mention11.py'
"""
import unittest

import test_bridge as tb

bridge = tb.bridge


class ANameThatReadsAsTwoFiles(unittest.TestCase):
    """Claude Code takes a mention in quotes whole and then ALSO every word of the
    message that begins with "@", the words between the quotes too: `@"notes @.env"`
    is the file `notes @.env` and the file `.env`, the second read with no card. Such
    a name has no form that is one mention: the file is left out, the pane is told,
    the rest is sent (6S1). The blanks are JavaScript's: U+FEFF is one."""

    TWO = ["/w/notes @.env", "/w/docs/a @/tmp/other/secret.txt b/readme.md", "/dl/report\ufeff@.env", "/dl/a b。@.env"]

    def test_it_is_left_out_of_the_message_and_the_pane_is_told(self):
        d, _ = tb.running("m11s1a")
        frame = d.user_frame({"text": "look", "files": ["/w/a.txt"] + self.TWO + ["/w/my notes.md", "/w/notes.", "/w/a@b c.md"]})
        self.assertEqual(frame["message"]["content"],
                         [{"type": "text", "text": 'look\n\n@/w/a.txt\n@"/w/my notes.md"\n@"/w/notes."\n@"/w/a@b c.md"'}])
        self.assertEqual([note["text"] for note in tb.notes(d, "error")],
                         ['Not attached: %s has a blank and an "@" in its name. Rename it first.' % path for path in self.TWO])

    def test_the_message_goes_without_it_and_one_that_was_nothing_else_is_not_sent(self):
        d, claude = tb.running("m11s1b")
        reply = d.handle({"op": "user", "uuid": "m1", "files": self.TWO[:1]})
        self.assertEqual(reply, {"ok": False, "error": '/w/notes @.env has a blank and an "@" in its name, and the message was nothing else. Rename it first.'})
        self.assertEqual(([m for m in claude.got if m.get("type") == "user"], d.turn, "m1" in d.written), ([], False, False))
        self.assertEqual(d.handle({"op": "user", "text": "look", "uuid": "m2", "files": self.TWO + ["/w/a.txt"]}), {"ok": True})
        self.assertEqual([m["message"]["content"] for m in claude.got if m.get("type") == "user"], [[{"type": "text", "text": "look\n\n@/w/a.txt"}]])
        row = [e["d"] for e in tb.log_of(d) if e["k"] == "u" and e["d"].get("type") == "user"][-1]
        self.assertEqual((row["text"], row["files"]), ("look", ["/w/a.txt"]))

    def test_a_name_read_as_another_file_is_left_out_too(self):
        # Seen live (2.1.328): `@note#2.txt` attached the file `note`, `@"sp "` the file `sp`.
        d, _ = tb.running("m11s1c")
        frame = d.user_frame({"files": ["/w/note#2.txt", "/w/sp ", " /w/sp", "/w/a.txt"]})
        self.assertEqual(frame["message"]["content"], [{"type": "text", "text": "@/w/a.txt"}])
        self.assertEqual([note["text"] for note in tb.notes(d, "error")],
                         ['Not attached: /w/note#2.txt has a "#" in its name. Rename it first.',
                          "Not attached: /w/sp  has a blank at an end of its name. Rename it first.",
                          "Not attached:  /w/sp has a blank at an end of its name. Rename it first."])

    def test_a_blank_is_what_javascript_calls_one(self):
        # (Python's own \s: no U+FEFF, and six that JavaScript's has not.)
        self.assertTrue(all(bridge.BLANK.search(c) for c in "\t\n\x0b\x0c\r \xa0\u1680\u2000\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"))
        self.assertFalse(any(bridge.BLANK.search(c) for c in "\x1c\x1d\x1e\x1f\x85\u200b\u180e"))


if __name__ == "__main__":
    unittest.main()
