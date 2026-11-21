"""8H4: a rewind's cut is one value (bridge.py `Cut`). These are the states of the cut
that no test held before it became one: written against the three keys of the slot's
options and the daemon's `not_found` as they were, and seen passing there first.
Run: python3 -m unittest discover -s test -p 'test_cut15.py'
"""
import os
import unittest

import test_bridge as tb
from test_daemon11 import WENT_ON, more, started_by_ensure
from test_daemon12 import Rewound, cut_of, errors, kept
from test_link14 import status
from test_rewind11 import GONE, refuses_unknown, shown

bridge = tb.bridge


def keys(d):
    """The cut's keys among the slot's options, in the order they stand in its state file."""
    return [key for key in d.opts if key in ("at", "at_end", "fork")]


def in_the_slots_file(d):
    opts = bridge.read_json(os.path.join(d.dir, "meta.json"))["opts"]
    return {key: opts[key] for key in ("at", "at_end", "fork") if key in opts}


class ACutKeptWithACopyThatHasNotBegun(Rewound):
    """"Fork from here" in the Rewind sheet: the slot keeps the cut and that it is a copy
    until the copy's first turn names it, and every start before that is a start of the
    copy, cut where it was cut."""

    def test_the_slot_keeps_both_and_says_that_it_is_a_copy(self):
        d = self.rewound("c15a1", fork=True)
        self.assertEqual((keys(d), in_the_slots_file(d)), (["fork", "at_end", "at"], {"at": "a1", "at_end": "a2", "fork": True}))
        self.assertEqual((d.copy_said(), d.meta()["opts"]["fork"]), ({"copy": True}, True))
        self.assertEqual(tb.notes(d, "reset")[-1], {"type": "reset", "resume": self.sid, "reason": "rewind", "at": "a1", "copy": True})

    def test_a_message_that_wakes_it_starts_the_copy_again_cut_where_it_was(self):
        d = self.rewound("c15a2", fork=True)
        d.started[-1].end(0)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        self.assertTrue(d.handle({"op": "user", "text": "on", "uuid": "m1"})["ok"])
        self.assertEqual((cut_of(d), kept(d), d.opts.get("fork"), errors(d)), ((self.sid, "a1", True), ("a1", "a2"), True, []))
        self.assertEqual(tb.notes(d, "reset")[-1], {"type": "reset", "resume": self.sid, "reason": "wake", "at": "a1", "copy": True})
        self.assertEqual(shown(d), ["first", "answer one"])

    def test_what_its_original_goes_on_to_undoes_nothing_here_nor_for_a_terminal(self):
        d = self.rewound("c15a3", fork=True)
        more(self.path, tb.said_by("user", "u3", "a2", "said in the terminal"), tb.said_by("assistant", "a3", "u3", "answered there"))
        self.assertEqual((d.cut_holds(self.path), d.read_from(self.path)), (True, "a1"))
        asked, _ = status("c15a3", "--cut")
        self.assertEqual((asked["alive"], asked["start"].get("at"), asked["start"].get("at_end"), asked["start"].get("fork")), (True, "a1", "a2", True))
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        self.assertEqual((cut_of(d), kept(d), errors(d)), ((self.sid, "a1", True), ("a1", "a2"), []))
        d.handle({"op": "stop", "wait": True})
        d.lock.close()
        # Asleep it is said the same way: what the next daemon would be given.
        asked, _ = status("c15a3", "--cut")
        self.assertEqual((asked["alive"], asked["start"].get("at"), asked["start"].get("fork")), (False, "a1", True))

    def test_its_first_turn_names_it_and_that_turns_end_takes_the_cut_out(self):
        d = self.rewound("c15a4", fork=True)
        copy = self.sid + "-copy"
        d.on_message({"type": "system", "subtype": "init", "session_id": copy, "model": "m"})
        self.assertEqual((d.session_id, keys(d), d.copy_said()), (copy, ["at_end", "at"], {}))
        d.on_message({"type": "result", "subtype": "success", "num_turns": 1})
        self.assertEqual((keys(d), in_the_slots_file(d)), ([], {}))

    def test_one_kept_without_a_mark_gets_none_while_it_is_a_copy(self):
        # (A mark says where the file of the conversation that is cut ended: a copy is
        # not asked whether that moved, and the file here is its original's.)
        d = self.rewound("c15a5", fork=True)
        d.handle({"op": "stop", "wait": True})
        d.lock.close()
        meta = bridge.read_json(os.path.join(d.dir, "meta.json"))
        del meta["opts"]["at_end"]
        bridge.write_json(os.path.join(d.dir, "meta.json"), meta)
        after = tb.a_daemon("c15a5", **started_by_ensure("c15a5", d.cwd))
        after.spawn(after.session_id)
        self.assertEqual((cut_of(after), keys(after), errors(after)), ((self.sid, "a1", True), ["fork", "at"], []))


class ACutClaudeCodeRefused(unittest.TestCase):
    """Claude Code left with "No message found with message.uuid of: …" for the entry it
    was told to end the conversation at, and was started again on all of it. The daemon
    keeps the entry it was refused, for as long as it lives."""

    def three_turns(self, slot, lacks):
        cwd = tb.tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.sid = "sess-%s-%d" % (slot, os.getpid())
        self.path = tb.transcript(self.sid, cwd, [
            tb.said_by("user", "u1", None, "first"), tb.said_by("assistant", "a1", "u1", "one"),
            tb.said_by("user", "u2", "a1", "second"), tb.said_by("assistant", "a2", "u2", "two"),
            tb.said_by("user", "u3", "a2", "third"), tb.said_by("assistant", "a3", "u3", "three")])
        d = tb.a_daemon(slot, cwd=cwd, resume=self.sid)
        refuses_unknown(d, lambda uuid: uuid not in lacks)
        d.spawn(d.session_id)
        return d

    def back_to(self, d, uuid, text, starts):
        self.assertEqual(d.handle({"op": "rewind", "uuid": uuid, "conversation": True}), {"ok": True, "text": text})
        self.assertTrue(tb.until(lambda: len(d.started) == starts and d.started[-1].asked("get_context_usage")), [c.argv for c in d.started])
        self.assertTrue(tb.until(lambda: d.state != "exited"))

    def cuts(self, d):
        return [tb.flag(claude.argv, "--resume-session-at") for claude in d.started]

    def test_started_plain_neither_the_slot_nor_a_status_has_the_cut(self):
        d = self.three_turns("c15b1", {"a1"})
        self.back_to(d, "u2", "second", 3)
        self.assertEqual((self.cuts(d), d.not_found, keys(d), in_the_slots_file(d)), ([None, "a1", None], "a1", [], {}))
        self.assertEqual((errors(d), shown(d)), ([GONE], ["first", "one", "second", "two", "third", "three"]))
        asked, _ = status("c15b1", "--cut")
        self.assertEqual((asked["alive"], "at" in asked["start"], "at_end" in asked["start"]), (True, False, False))
        self.assertEqual(tb.notes(d, "reset")[-1], {"type": "reset", "resume": self.sid, "reason": "cut not found", "at": "a1"})

    def test_go_back_to_another_message_is_cut_there_and_holds(self):
        d = self.three_turns("c15b2", {"a1"})
        self.back_to(d, "u2", "second", 3)
        self.back_to(d, "u3", "third", 4)
        self.assertEqual((self.cuts(d)[-1], kept(d), d.not_found, d.cut_holds(self.path), d.started[-1].poll()), ("a2", ("a2", "a3"), "a1", True, None))
        self.assertEqual((errors(d), shown(d)), ([GONE], ["first", "one", "second", "two"]))
        # The entry it was refused stays refused, asked of the list and of the rewind itself…
        self.assertEqual(d.handle({"op": "rewind", "dry": True, "uuids": ["u2", "u3"]})["kept"], {"u2": False, "u3": True})
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u2", "conversation": True}), {"ok": False, "error": bridge.NOT_KEPT})
        # …and the cut that stands is passed on as any other.
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        self.assertEqual((len(d.started), self.cuts(d)[-1], kept(d), errors(d)), (5, "a2", ("a2", "a3"), [GONE]))

    def test_only_the_entry_refused_last_is_kept(self):
        # (As it is: a second refusal takes the first one's place, and the first entry
        # is tried again, refused again and started plain again.)
        d = self.three_turns("c15b3", {"a1", "a2"})
        self.back_to(d, "u2", "second", 3)
        self.back_to(d, "u3", "third", 5)
        self.assertEqual((self.cuts(d), d.not_found, keys(d)), ([None, "a1", None, "a2", None], "a2", []))
        self.assertEqual(d.handle({"op": "rewind", "dry": True, "uuids": ["u2", "u3"]})["kept"], {"u2": True, "u3": False})
        self.back_to(d, "u2", "second", 7)
        self.assertEqual((self.cuts(d)[-2:], d.not_found, keys(d), set(errors(d))), (["a1", None], "a1", [], {GONE}))
        self.assertEqual([(note["reason"], note["at"]) for note in tb.notes(d, "reset")[-2:]], [("rewind", "a1"), ("cut not found", "a1")])


class ACutWrittenWithoutItsMark(Rewound):
    """A slot's state file with `at` and no `at_end`, as a build from before the mark left
    it, read by a daemon of this build: the cut is believed once, and marked by the
    start that takes it."""

    def asleep(self, slot, **mark):
        d = self.rewound(slot)
        d.handle({"op": "stop", "wait": True})
        d.lock.close()
        meta = bridge.read_json(os.path.join(d.dir, "meta.json"))
        del meta["opts"]["at_end"]
        meta["opts"].update(mark)
        bridge.write_json(os.path.join(d.dir, "meta.json"), meta)
        return d

    def the_next_daemon(self, d):
        after = tb.a_daemon(d.slot, **started_by_ensure(d.slot, d.cwd))
        after.spawn(after.session_id)
        return after

    def in_a_terminal(self, *rows):
        more(self.path, *(rows or (tb.said_by("user", "u3", "a2", "said in the terminal"), tb.said_by("assistant", "a3", "u3", "answered there"))))

    def test_a_status_says_it_as_it_is_kept_whatever_the_file_went_on_to(self):
        self.asleep("c15c1")
        self.in_a_terminal()
        asked, looked = status("c15c1", "--cut")
        self.assertEqual((asked["start"].get("at"), "at_end" in asked["start"], looked > 0), ("a1", False, True))

    def test_the_start_takes_it_and_marks_it_with_where_the_file_ends_then(self):
        d = self.asleep("c15c2")
        self.in_a_terminal()
        after = self.the_next_daemon(d)
        self.assertEqual((cut_of(after), kept(after), keys(after), errors(after)), ((self.sid, "a1", False), ("a1", "a3"), ["at", "at_end"], []))
        self.assertEqual(in_the_slots_file(after), {"at": "a1", "at_end": "a3"})
        # A mark as any other from here on: what is said after it undoes the cut, with a word.
        after.started[-1].end(0)
        self.assertTrue(tb.until(lambda: after.state == "exited"))
        self.in_a_terminal(tb.said_by("user", "u4", "a3", "and on"))
        self.assertTrue(after.handle({"op": "user", "text": "on", "uuid": "m1"})["ok"])
        self.assertEqual((cut_of(after), kept(after), errors(after)), ((self.sid, None, False), (None, None), [WENT_ON]))

    def test_one_whose_entry_claude_code_lacks_is_taken_out_all_the_same(self):
        d = self.asleep("c15c3", at="not-in-the-file")
        after = self.the_next_daemon(d)
        self.assertEqual((cut_of(after), keys(after), errors(after)), ((self.sid, None, False), [], [GONE]))
        asked, _ = status("c15c3", "--cut")
        self.assertNotIn("at", asked["start"])

    def test_a_mark_that_names_nothing_is_a_mark(self):
        # (`at_end: null`, as a cut is marked where the conversation's file was not
        # found: the file ends somewhere now, so it moved. Nothing went on from
        # "nothing": the cut goes without a word.)
        d = self.asleep("c15c4", at_end=None)
        asked, _ = status("c15c4", "--cut")
        self.assertEqual((asked["meta"]["opts"]["at_end"], "at" in asked["start"], "at_end" in asked["start"]), (None, False, False))
        after = self.the_next_daemon(d)
        self.assertEqual((cut_of(after), keys(after), errors(after)), ((self.sid, None, False), [], []))

    def test_a_cut_made_where_the_file_is_not_found_is_marked_with_nothing(self):
        # (No "Go back" of the pane's gets here: it looks the message up in the file
        # first. `cut_at` marks all the same, and with nothing where there is no file.)
        d = self.rewound("c15c5")
        d.cut_at("u1", self.sid + "-that-nobody-has")
        self.assertEqual((kept(d), "at_end" in d.opts, in_the_slots_file(d)), (("u1", None), True, {"at": "a1", "at_end": "a2"}))
        d.save()
        self.assertEqual(in_the_slots_file(d), {"at": "u1", "at_end": None})
        # The start that looks: this conversation's file ends somewhere, so it moved.
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        self.assertEqual((cut_of(d), keys(d), errors(d)), ((self.sid, None, False), [], []))


class WhatADaemonWasRefusedAndAStatusDoesNotKnow(Rewound):
    """The two rules for "Claude Code has the cut's entry" before 8H4: the daemon's own
    (the file's chain has it, and no Claude Code of this daemon said that it lacks it)
    and `status --cut`'s (the file's chain alone). They differ where the entry the cut
    names is the one a Claude Code of the daemon refused: the daemon knows, and the
    slot's state file does not say it. One rule now, asked with what each knows: the
    answers are these, as they were."""

    def test_they_differ_between_the_refusal_and_the_start_that_takes_the_cut_out(self):
        d = self.rewound("c15h1")
        d.not_found = "a1"  # (said by the Claude Code that was told to end the conversation there)
        self.assertTrue(bridge.picked_up(self.path, "a1"))
        self.assertEqual((d.cut_holds(self.path), d.read_from(self.path)), (False, None))
        asked, _ = status("c15h1", "--cut")
        self.assertEqual((asked["alive"], asked["start"].get("at")), (True, "a1"))
        # The daemon's next start goes by its own rule.
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        self.assertEqual((cut_of(d), keys(d), errors(d)), ((self.sid, None, False), [], [GONE]))


if __name__ == "__main__":
    unittest.main()
