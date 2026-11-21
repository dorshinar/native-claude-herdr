"""oracle14 (8H6): what the oracle of Claude Code's reading of a message found in the
daemon's rule for a file's mention (bridge.py `unnamed`, `mention`; the pane's twin is
input.js, and both are fed the same 20,000 names in test/oracle14-fuzz.test.mjs).
Run: python3 -m unittest discover -s test -p 'test_oracle14.py'
"""
import unittest

import test_bridge as tb

bridge = tb.bridge


class Quiet:
    session_id = None

    def __init__(self):
        self.told = []

    def note(self, kind, **more):
        self.told.append(more.get("text"))


def frame(files, text="look"):
    d = Quiet()
    made = bridge.Daemon.user_frame(d, {"text": text, "files": files})
    return made["message"]["content"][-1]["text"], d.told


class WhatTheOracleFound(unittest.TestCase):
    def test_a_path_that_begins_with_agent_is_a_file_and_goes_in_quotes(self):
        # Bare, "@agent-x/notes.md" names the session's agent "x" too, and "@agent-x:y"
        # the agent "x:y" and the resource "y" of a server named "agent-x": the branch
        # in which the daemon differed from the pane (it wrote such a path bare).
        for path in ("agent-x", "agent-x:y", "agent-plug:rev", "agent-x/notes.md", "agent-reviewer.md"):
            self.assertEqual(bridge.mention(path), '@"%s"' % path)
        self.assertEqual(bridge.mention("/w/agent-x"), "@/w/agent-x")
        self.assertEqual(bridge.mention("/w/a:b"), '@"/w/a:b"')
        self.assertEqual(frame(["agent-plug:rev", "/w/a.txt"]), ('look\n\n@"agent-plug:rev"\n@/w/a.txt', []))

    def test_an_at_bracket_has_no_form_and_a_first_bracket_goes_in_quotes(self):
        # Claude Code blanks out "@[…" as a reference that is no file before it looks
        # for names: of `@x@[y]z` it reads the file `x`.
        why = 'an "@[" in its name'
        for path in ("/w/x@[y]z", "/w/a b@[c", "@[x]", '/w/@[l](https://docs.google.com/document/d/aaaaaaaaaaaaaaaa)'):
            self.assertEqual(bridge.unnamed(path), why)
            self.assertIsNone(bridge.mention(path))
        self.assertEqual(bridge.mention("[id].tsx"), '@"[id].tsx"')
        self.assertEqual(bridge.mention("/w/[id]/page.tsx"), "@/w/[id]/page.tsx")
        self.assertEqual(bridge.mention("/w/a@b[c]"), '@"/w/a@b[c]"')
        self.assertEqual(frame(["/w/x@[y]z", "/w/a.txt"]),
                         ("look\n\n@/w/a.txt", ["Not attached: /w/x@[y]z has %s. Rename it first." % why]))

    def test_a_word_that_begins_with_a_slash_between_blanks_has_no_form(self):
        # `@"/w/my docs /deploy now.txt"` holds " /deploy ": a command or a skill of the
        # session named in the person's message, which lets Claude run it.
        why = 'a word that begins with "/" in its name'
        for path in ("/w/my docs /deploy now.txt", "a /b c", "a /b　c", "a\n/b\tc"):
            self.assertEqual(bridge.unnamed(path), why)
        for path in ("/w/my docs /x.txt", "/w/my docs/x y.txt", "/w/a b/c d", "/w/a /b", "a\x85/b\x85c"):
            self.assertIsNone(bridge.unnamed(path), path)
        self.assertEqual(frame(["/w/a /b c"], text=""), ("", ["Not attached: /w/a /b c has %s. Rename it first." % why]))
