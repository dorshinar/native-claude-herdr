"""Pass 15, low (15D1, 15D2, 15B2): what is read back of a session's file behind a
compaction, where a row behind it names a row before it. All three in `read_history`
and, for the one message, `PickedUp.stands`."""

import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_bridge as tb  # noqa: E402
import test_daemon25 as t25  # noqa: E402

bridge = tb.bridge  # (the tests' own: its state folder is the run's, never the person's)
at = t25.at

HEAD = [at(0, tb.said_by("user", "u1", None, "hello")), at(1, tb.said_by("assistant", "a1", "u1", "hi"))]
FIRST = [at(10, tb.said_by("user", "sent-2", "a1", "and now this")), at(12, tb.said_by("assistant", "x1", "sent-2", "on it"))]
SUMMARY = at(21, tb.said_by("user", "sum", "B", "summary of it"), isCompactSummary=True)
FRESH = at(30, tb.said_by("user", "fresh-2", "sum", "and now this"), sentAsUuid="sent-2")


def boundary(kept=("x1",), listed=True, came_after="x1", head=None):
    """A compaction's boundary: `kept`, the rows it kept (none: it kept nothing), named
    by where they begin and end, and one by one too where `listed`."""
    meta = {"trigger": "auto", "preTokens": 5}
    if kept:
        meta["preservedSegment"] = {"headUuid": head or kept[0], "anchorUuid": "sum", "tailUuid": kept[-1]}
        if listed:
            meta["preservedMessages"] = {"anchorUuid": "sum", "uuids": list(kept), "allUuids": list(kept)}
    return at(20, {"type": "system", "subtype": "compact_boundary", "uuid": "B", "parentUuid": None, "logicalParentUuid": came_after,
                   "content": "Conversation compacted", "compactMetadata": meta})


def note(sec, on="sent-2", uuid="n2"):
    return at(sec, {"type": "system", "subtype": "informational", "uuid": uuid, "parentUuid": on, "content": "a note", "level": "info"})


def hook(sec, on="sent-2", uuid="h2"):
    return at(sec, {"type": "attachment", "uuid": uuid, "parentUuid": on, "attachment": {"type": "hook_success", "content": "ok"}})


def file(name, rows):
    return tb.transcript("sess-l15-" + name, tempfile.mkdtemp(prefix="mc-test-cwd-"), rows)


def read(path, **how):
    history, extras = bridge.read_history(path, **how)
    return [e["uuid"] for e in history], extras.get("damaged")


def goes_back_to(name, path, uuids):
    d = tb.a_daemon("l15-" + name, cwd=os.path.dirname(path), resume=None)
    d.session_id = "sess-l15-" + name
    d.transcript = lambda sid: path
    return d.goes_back_to(uuids)


def long(case):
    """Every file of the test is longer than what Claude Code's loader reads whole."""
    patch = mock.patch.object(bridge, "SKIP_OVER", 100)
    patch.start()
    case.addCleanup(patch.stop)
    case.addCleanup(setattr, bridge, "READ_WHOLE", None)


class TheHistoryBeforeARowWhoseParentWentWithACompaction(unittest.TestCase):
    """15D1: a row behind a compaction whose parent Claude Code took out with it has no
    parent, and Claude Code goes on by time: to nothing where no row of its own is at
    most five seconds older, and its conversation begins at that row. What the pane is
    shown ended there too: a conversation of hours read back as its last turn. It
    goes on from the compaction the row stands behind, as from any other."""

    def test_a_note_long_after_a_message_stored_anew(self):
        path = file("kn", HEAD + FIRST + [boundary(), SUMMARY, FRESH, note(60), at(61, tb.said_by("assistant", "a2", "n2", "done"))])
        self.assertEqual(list(bridge.picked(path)), ["a2", "n2"], "Claude Code's own conversation begins at the note, as before")
        self.assertEqual(read(path), (["u1", "a1", "sent-2", "x1", "B", "sum", "n2", "a2"], 1))

    def test_a_row_that_is_not_shown(self):
        rows = HEAD + FIRST + [boundary(), SUMMARY, FRESH, hook(60), at(61, tb.said_by("assistant", "a2", "h2", "done")),
                               at(90, tb.said_by("user", "u3", "a2", "third")), at(91, tb.said_by("assistant", "a3", "u3", "ok"))]
        path = file("kq", rows)
        self.assertEqual(list(bridge.picked(path)), ["a3", "u3", "a2", "h2"])
        self.assertEqual(read(path), (["u1", "a1", "sent-2", "x1", "B", "sum", "a2", "u3", "a3"], 1))
        self.assertEqual(goes_back_to("kq", path, ["u3", "sent-2"]), {"u3": True, "sent-2": False})

    def test_the_answer_to_a_call_made_before_a_compaction_that_kept_nothing(self):
        """No message stored anew: a compaction that ran in a turn, in a file the
        loader does not read whole (it has nothing from before the boundary), and
        the call's answer came half a minute after the summary. From the summary."""
        long(self)
        call = at(12, {"type": "assistant", "uuid": "c1", "parentUuid": "sent-2",
                       "message": {"role": "assistant", "id": "msg-c1", "content": [{"type": "tool_use", "id": "toolu_1", "name": "Bash", "input": {"command": "make"}}]}})
        answer = at(60, {"type": "user", "uuid": "r1", "parentUuid": "c1", "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_1", "content": "ok"}]}})
        path = file("mid", HEAD + FIRST[:1] + [call, boundary(None, came_after="c1"), SUMMARY, answer, at(61, tb.said_by("assistant", "a2", "r1", "done"))])
        self.assertGreater(os.path.getsize(path), bridge.SKIP_OVER)
        self.assertEqual(list(bridge.picked(path)), ["a2", "r1"])
        self.assertEqual(read(path), (["u1", "a1", "sent-2", "c1", "B", "sum", "r1", "a2"], 1))

    def test_a_row_that_finds_one_by_time_goes_on_from_that_one(self):
        """(As before: within five seconds of the summary, to the summary.)"""
        path = file("kt", HEAD + FIRST + [boundary(), SUMMARY, note(24), at(25, tb.said_by("assistant", "a2", "n2", "done"))])
        self.assertEqual(list(bridge.picked(path)), ["a2", "n2", "sum", "B"])
        self.assertEqual(read(path), (["u1", "a1", "sent-2", "x1", "B", "sum", "n2", "a2"], 1))

    def test_a_row_whose_parent_the_file_lacks_begins_the_history_as_ever(self):
        """(Damage, not a compaction: there is nothing to go on from.)"""
        path = file("gone", HEAD + [at(60, tb.said_by("user", "u2", "nowhere", "second")), at(61, tb.said_by("assistant", "a2", "u2", "done"))])
        self.assertEqual(read(path), (["u2", "a2"], 1))


class ACompactionThatSaysOnlyWhereItsKeptRowsBeginAndEnd(unittest.TestCase):
    """15D2: a boundary with `preservedSegment` and no `preservedMessages` (an older
    shape; 2.1.328 writes both). `PickedUp.kept` walks the segment; `read_history`
    took every row for one it kept, and the two disagreed about a row behind the
    compaction that hangs on a row it did not keep."""

    def rows(self, gap, **how):
        return HEAD + FIRST + [boundary(**how), SUMMARY, FRESH, note(30 + gap), at(31 + gap, tb.said_by("assistant", "a2", "n2", "done"))]

    def test_a_row_that_hangs_on_one_it_did_not_keep(self):
        path = file("seg", self.rows(1, listed=False))
        self.assertEqual(list(bridge.picked(path)), ["a2", "n2", "fresh-2", "x1", "sum", "B"])
        self.assertEqual(read(path), (["u1", "a1", "x1", "B", "sum", "sent-2", "n2", "a2"], 1), "by time to the message, as Claude Code goes")

    def test_it_reads_as_the_same_rows_listed(self):
        for gap in (1, 30):
            with self.subTest(gap=gap):
                listed, named = file("seg-l%d" % gap, self.rows(gap)), file("seg-n%d" % gap, self.rows(gap, listed=False))
                self.assertEqual(read(named), read(listed))
                self.assertEqual(list(bridge.picked(named)), list(bridge.picked(listed)))

    def test_a_segment_of_several_rows_is_walked_from_its_last_to_its_first(self):
        more = at(13, tb.said_by("assistant", "x2", "x1", "still on it"))

        def rows(on):
            return HEAD + FIRST + [more, boundary(("x1", "x2"), listed=False, came_after="x2"), SUMMARY, note(60, on), at(61, tb.said_by("assistant", "a2", "n2", "done"))]
        kept, taken = file("seg-k", rows("x1")), file("seg-t", rows("sent-2"))
        # On a row it kept: behind the anchor, nothing is missing.
        self.assertEqual(read(kept), (["u1", "a1", "sent-2", "x1", "x2", "B", "sum", "n2", "a2"], None))
        # On the row before the first kept one: no parent, and on from the compaction.
        self.assertEqual(read(taken), (["u1", "a1", "sent-2", "x1", "x2", "B", "sum", "n2", "a2"], 1))
        self.assertEqual(list(bridge.picked(taken)), ["a2", "n2"])

    def test_15T9_the_walk_of_a_segment_asked_by_itself(self):
        """(d40, d41, d42: `segment_rows`. Through `read_history` each of the three
        breaks read the files above the same: a walk that fails and a walk that
        gives every row read alike where the rows hang in one line.)"""
        links = {"a": None, "b": "a", "p": "b", "c": "p", "d": "c"}

        def walk(tail, head, over=(), anew=None, walls=()):
            return bridge.segment_rows({"tailUuid": tail, "headUuid": head}, links, set(over), anew or {}, set(walls))
        self.assertEqual(walk("d", "b"), {"d", "c", "p", "b"})
        # Past a line Claude Code drops, which is no row of the segment.
        self.assertEqual(walk("d", "b", over={"p"}), {"d", "c", "b"})
        # A first row the walk does not come to: none of them (not what it passed).
        self.assertIsNone(walk("d", "nowhere"))
        self.assertIsNone(walk("nowhere", "b"))
        # Nor through a compaction's boundary, which names no parent.
        self.assertIsNone(walk("d", "a", walls={"c"}))
        # Its ends named by the numbers messages were sent under: the rows stored anew.
        self.assertEqual(walk("sent-d", "sent-b", anew={"sent-d": "d", "sent-b": "b"}), {"d", "c", "p", "b"})
        self.assertIsNone(bridge.segment_rows(None, links, set(), {}, set()))
        self.assertIsNone(bridge.segment_rows({"tailUuid": 5, "headUuid": ["b"]}, links, set(), {}, set()))

    def test_a_segment_whose_first_row_the_file_lacks_reads_as_before(self):
        """(Every row is taken for one it kept: the note hangs behind the anchor.)"""
        path = file("seg-x", self.rows(1, listed=False, head="nowhere"))
        self.assertEqual(read(path), (["u1", "a1", "sent-2", "x1", "B", "sum", "n2", "a2"], None))


class AMessageStoredAnewThatClaudeCodeHasUnderItsFreshNumber(unittest.TestCase):
    """15B2: behind a compaction that kept rows the message stored anew keeps its fresh
    number (the sent one is the row's it first stood as, which went with the
    compaction). Where Claude Code's conversation comes through the row stored anew
    (by time, from a row written with it) the history came through both: the message
    was shown twice, above the compaction under the sent number and below it under
    the fresh one. It is one row, where Claude Code has it, under the number the pane
    knows it by; and "Go back" on that row is asked of the row Claude Code has."""

    def kh(self, name="kh"):
        return file(name, HEAD + FIRST + [boundary(), SUMMARY, FRESH, hook(31), at(60, tb.said_by("assistant", "a2", "h2", "done"))])

    def test_it_is_read_back_once_under_the_number_it_was_sent_under(self):
        path = self.kh()
        history, extras = bridge.read_history(path)
        self.assertEqual([e["uuid"] for e in history], ["u1", "a1", "x1", "B", "sum", "sent-2", "a2"])
        shown = history[5]
        self.assertEqual((shown["timestamp"], shown["parentUuid"], shown["message"]["content"][0]["text"]), (FRESH["timestamp"], "sum", "and now this"),
                         "the row stored anew, where Claude Code has the message")
        self.assertEqual(extras.get("damaged"), 1)

    def test_what_claude_code_has_is_said_under_its_own_numbers_as_before(self):
        path = self.kh()
        self.assertEqual(list(bridge.picked(path)), ["a2", "h2", "fresh-2", "x1", "sum", "B"])
        self.assertEqual((bridge.picked_up(path, "fresh-2"), bridge.picked_up(path, "sent-2"), bridge.ends_at(path)), (True, False, "a2"))

    def test_go_back_on_the_row_is_to_before_the_row_claude_code_has(self):
        path = self.kh("kh-back")
        self.assertEqual(bridge.entries_before(path, ["sent-2", "fresh-2", "a2"]), {"sent-2": "x1", "fresh-2": "x1", "a2": "h2"})
        self.assertEqual(goes_back_to("kh-back", path, ["sent-2"]), {"sent-2": True})
        found = []
        self.assertEqual(bridge.parent_of(path, "sent-2", found), "x1")
        self.assertEqual(bridge.words_of(found[0]), "and now this", "for the box")
        # Gone back: Claude Code ends at the kept row, and the history shows what was
        # said before it, the message as it first stood (as behind any such cut).
        self.assertEqual(read(path, leaf="x1"), (["u1", "a1", "sent-2", "x1"], None))

    def test_one_the_conversation_does_not_come_through_stays_where_it_first_stood(self):
        """(What follows hangs on the sent number: on the last kept row, for Claude
        Code, and the row stored anew is a branch that nothing follows. Claude Code
        has nothing before the message as shown: no "Go back".)"""
        tail = [at(60, tb.said_by("assistant", "a2", "sent-2", "done")), at(90, tb.said_by("user", "u3", "a2", "third"))]
        path = file("k", HEAD + FIRST + [boundary(), SUMMARY, FRESH] + tail)
        self.assertEqual(list(bridge.picked(path)), ["u3", "a2", "x1", "sum", "B"])
        self.assertEqual(read(path), (["u1", "a1", "sent-2", "x1", "B", "sum", "a2", "u3"], None))
        self.assertEqual(bridge.entries_before(path, ["sent-2", "u3"]), {"sent-2": "a1", "u3": "a2"})
        self.assertEqual(goes_back_to("k", path, ["sent-2", "u3"]), {"sent-2": False, "u3": True})

    def test_what_follows_it_hangs_on_the_fresh_number_behind_a_compaction_that_kept_nothing(self):
        """(No writer does that. The way comes through both rows there too.)"""
        tail = [at(60, tb.said_by("assistant", "a2", "fresh-2", "done"))]
        path = file("pf", HEAD + FIRST[:1] + [boundary(None, came_after="sent-2"), SUMMARY, FRESH] + tail)
        self.assertEqual(list(bridge.picked(path)), ["a2", "fresh-2", "sum", "B"])
        self.assertEqual(read(path), (["u1", "a1", "B", "sum", "sent-2", "a2"], None))
        self.assertEqual(bridge.entries_before(path, ["sent-2"]), {"sent-2": "sum"})
        self.assertEqual(goes_back_to("pf", path, ["sent-2"]), {"sent-2": True})

    def test_a_cut_named_by_either_number_ends_at_the_one_row(self):
        path = self.kh("kh-leaf")
        for leaf in ("fresh-2", "sent-2"):
            with self.subTest(leaf=leaf):
                history, _ = bridge.read_history(path, leaf=leaf)
                rows = [e["uuid"] for e in history]
                self.assertEqual(rows.count("sent-2"), 1)
                self.assertNotIn("fresh-2", rows)
        self.assertEqual(read(path, leaf="fresh-2"), (["u1", "a1", "x1", "B", "sum", "sent-2"], None))

    def test_the_lines_of_the_log_have_the_message_once(self):
        """(As the daemon writes a history into its log: `said_whole` of each entry.)"""
        history, _ = bridge.read_history(self.kh("kh-log"))
        lines = [json.loads(json.dumps(bridge.said_whole(e))) for e in history]
        words = [line["message"]["content"][0]["text"] for line in lines if line.get("type") == "user" and isinstance(line["message"].get("content"), list)]
        self.assertEqual(words.count("and now this"), 1)


class WhatClaudeIsToldOfAShellLine(unittest.TestCase):
    """15Q1: Claude Code's own "!" writes what the line printed with `&`, `<` and `>` as
    entities (2.1.328: `<bash-stdout>${nn(out)}</bash-stdout><bash-stderr>${nn(err)}
    </bash-stderr>`, the command itself as it is) and reads it back so. The daemon
    wrote the two raw: a terminal that picked the conversation up showed a literal
    `&lt;` of the output as `<`, and an output that named the tags closed them. The
    log's own account of the line, which the pane's live row shows, stays as it was."""

    OUT, ERR = "Dor <dor@example.com> & co </bash-stdout><bash-stderr>", "warn: <stdin> &amp; &lt;"

    def test_the_two_parts_have_entities_and_the_logs_account_has_them_as_they_were(self):
        d, claude = tb.running("l15-bang")
        command = "printf '%%s\\n' '%s'; printf '%%s\\n' '%s' >&2" % (self.OUT, self.ERR)
        self.assertEqual(d.handle({"op": "bash", "command": command, "uuid": "b1"}), {"ok": True})
        told = lambda: [m["message"]["content"] for m in claude.got if m.get("type") == "user"]  # noqa: E731
        self.assertTrue(tb.until(lambda: len(told()) == 2, 20), "Claude Code was never told of the line")
        note = [note for note in tb.notes(d, "bash_done") if note.get("uuid") == "b1"][0]
        self.assertEqual((note["stdout"], note["stderr"], note["code"]), (self.OUT + "\n", self.ERR + "\n", 0), "what the live row shows")
        self.assertEqual(told()[0], "<bash-input>%s</bash-input>" % command, "the command as it was typed")
        self.assertEqual(told()[1], "<bash-stdout>Dor &lt;dor@example.com&gt; &amp; co &lt;/bash-stdout&gt;&lt;bash-stderr&gt;\n</bash-stdout>"
                                    "<bash-stderr>warn: &lt;stdin&gt; &amp;amp; &amp;lt;\n</bash-stderr>")

    def test_the_ampersand_first(self):
        """(As `nn`: an entity in the output is not one once it is written.)"""
        self.assertEqual(bridge.in_tags("a&lt;<b>&"), "a&amp;lt;&lt;b&gt;&amp;")
        self.assertEqual(bridge.in_tags("plain words\n"), "plain words\n")


if __name__ == "__main__":
    unittest.main()
