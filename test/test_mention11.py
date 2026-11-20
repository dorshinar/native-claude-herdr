"""What the fixer mention11 changed in the daemon (pass 6): a file's name that Claude Code
would read as two files (6S1); a look at a rewind says whether the conversation can go
back there (6Q7).
Run: python3 -m unittest discover -s test -p 'test_mention11.py'
"""
import os
import tempfile
import unittest

import test_bridge as tb
import test_daemon6 as t6
from test_rewind11 import compacted, said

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


class ALookSaysWhetherTheConversationCanGoBack(unittest.TestCase):
    """6Q7: the pane told a message "from before the last compaction" by where its row
    stood, the daemon by the session's file (`picked_up`): they differed for a message
    typed before a compaction and taken in after it, and for the first message of all
    (before it a new conversation begins, whatever was compacted since). The look
    before a rewind (`dry`) now says the daemon's own answer, of the message and of a
    list of them; the rewind goes by the same rule."""

    def a_conversation(self, slot):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        sid = "sess-%s-%d" % (slot, os.getpid())
        # A fourth message, typed while the third's turn ran and taken in after it: in the
        # file under a number of Claude Code's, with the one it was sent under beside it.
        lines = compacted()[:-1] + [t6.taken_in("minted-4", "n3", "sent-4"), said("assistant", "a4", "minted-4", "four")]
        self.path = tb.transcript(sid, cwd, lines)
        d = tb.a_daemon(slot, cwd=cwd, resume=sid)
        d.spawn(d.session_id)
        return d, d.started[-1]

    def test_of_a_list_of_messages_by_the_file_alone(self):
        d, claude = self.a_conversation("m11q7a")
        reply = d.handle({"op": "rewind", "dry": True, "uuids": ["u1", "u2", "u3", "sent-4", "nobody", 7]})
        # u1: before it nothing is picked up, a new conversation. u2: from before the
        # compaction. "nobody" is not in the file: nothing is said of it.
        self.assertEqual(reply, {"ok": True, "kept": {"u1": True, "u2": False, "u3": True, "sent-4": True}})
        self.assertEqual(claude.asked("rewind_files"), [])  # Claude Code is not asked

    def test_of_the_message_looked_at_beside_its_files(self):
        d, claude = self.a_conversation("m11q7b")
        for uuid, kept in (("u2", False), ("u3", True)):
            before = len(claude.asked("rewind_files"))
            reply = tb.apart(lambda: d.handle({"op": "rewind", "uuid": uuid, "dry": True}))
            self.assertTrue(tb.until(lambda: len(claude.asked("rewind_files")) > before))
            tb.answer_to(d, claude, "rewind_files", {"canRewind": True, "filesChanged": []})
            self.assertEqual(reply()[0], {"ok": True, "kept": {uuid: kept}, "files": {"canRewind": True, "filesChanged": []}})

    def test_the_rewind_itself_goes_by_the_same_answer(self):
        for n, uuid in enumerate(("u1", "u2", "u3", "sent-4")):
            d, claude = self.a_conversation("m11q7c%d" % n)
            kept = d.handle({"op": "rewind", "dry": True, "uuids": [uuid]})["kept"][uuid]
            reply = d.handle({"op": "rewind", "uuid": uuid, "conversation": True})
            self.assertEqual((reply.get("ok"), reply.get("error")), (True, None) if kept else (False, bridge.NOT_KEPT), uuid)
        # A start that failed on an entry is not offered again.
        d, claude = self.a_conversation("m11q7d")
        d.not_found = "n2"  # (the entry before u3)
        self.assertEqual(d.handle({"op": "rewind", "dry": True, "uuids": ["u3", "sent-4"]})["kept"], {"u3": False, "sent-4": True})
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u3", "conversation": True}), {"ok": False, "error": bridge.NOT_KEPT})


class AStartOverAsACopySaysSo(unittest.TestCase):
    """6C7: "Fork from here" in the Rewind sheet starts the conversation over as a copy,
    for the reason "rewind": the pane's line "This is a copy of the conversation…" went
    by the reason "fork" (/fork) and was not said. The daemon's word on a start over
    says that it is a copy, whatever the reason; one that is none says nothing of it."""

    def a_conversation(self, slot):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        sid = "sess-%s-%d" % (slot, os.getpid())
        tb.transcript(sid, cwd, [said("user", "u1", None, "first"), said("assistant", "a1", "u1", "one"),
                                 said("user", "u2", "a1", "second"), said("assistant", "a2", "u2", "two")])
        d = tb.a_daemon(slot, cwd=cwd, resume=sid)
        d.spawn(d.session_id)
        return d, sid

    def test_fork_from_here_and_slash_fork(self):
        d, sid = self.a_conversation("m11c7a")
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u2", "conversation": True, "fork": True}).get("ok"), True)
        self.assertEqual(tb.notes(d, "reset")[-1], {"type": "reset", "resume": sid, "reason": "rewind", "at": "a1", "copy": True})
        # The copy has not begun: started again, it is a copy still.
        self.assertEqual(d.handle({"op": "restart", "resume": True, "reason": "restart"}).get("ok"), True)
        self.assertEqual(tb.notes(d, "reset")[-1], {"type": "reset", "resume": sid, "reason": "restart", "at": "a1", "copy": True})
        d, sid = self.a_conversation("m11c7b")
        self.assertEqual(d.handle({"op": "restart", "resume": True, "fork": True, "reason": "fork"}).get("ok"), True)
        self.assertEqual(tb.notes(d, "reset")[-1], {"type": "reset", "resume": sid, "reason": "fork", "at": None, "copy": True})

    def test_a_rewind_in_the_conversation_itself_says_nothing_of_a_copy(self):
        d, sid = self.a_conversation("m11c7c")
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u2", "conversation": True}).get("ok"), True)
        self.assertEqual(tb.notes(d, "reset")[-1], {"type": "reset", "resume": sid, "reason": "rewind", "at": "a1"})


if __name__ == "__main__":
    unittest.main()
