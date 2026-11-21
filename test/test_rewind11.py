"""Pass 6, the protocol lens and what the first two fixers left (6Q1, 6Q3, 6Q4, 6P8).
Run: python3 -m unittest discover -s test -p 'test_rewind11.py'
"""
import json
import os
import socket
import tempfile
import unittest
from unittest import mock

import test_bridge as tb
import test_daemon7 as t7
from test_daemon11 import more, started_by_ensure

bridge = tb.bridge

GONE = bridge.CUT_GONE
NO_SUCH = "No message found with message.uuid of: %s"


def said(role, uuid, parent, text, **more_keys):
    return dict(tb.said_by(role, uuid, parent, text), **more_keys)


def compacted():
    """A conversation of two turns, compacted, and a third turn, as Claude Code 2.1.328
    writes it: the entry that begins what was kept names no parent (what it came after
    is beside it), and each message of the person's hangs on a note Claude Code made."""
    return [
        said("user", "u1", None, "first"), said("assistant", "a1", "u1", "one"),
        {"type": "attachment", "uuid": "n1", "parentUuid": "a1", "attachment": {"type": "prompt_snapshot"}},
        said("user", "u2", "n1", "second"), said("assistant", "a2", "u2", "two"),
        {"type": "system", "subtype": "compact_boundary", "uuid": "cb", "parentUuid": None, "logicalParentUuid": "a2",
         "content": "Conversation compacted", "compactMetadata": {"trigger": "manual", "preTokens": 23000}},
        said("user", "sum", "cb", "This session is being continued from a previous conversation…", isCompactSummary=True),
        {"type": "attachment", "uuid": "n2", "parentUuid": "sum", "attachment": {"type": "model"}},
        said("user", "u3", "n2", "third"), said("assistant", "a3", "u3", "three"),
        {"type": "attachment", "uuid": "n3", "parentUuid": "a3", "attachment": {"type": "prompt_snapshot"}},
        {"type": "last-prompt", "lastPrompt": "third"},
    ]


def shown(d):
    """The conversation as the daemon's log last read it back: each message's words."""
    log = tb.log_of(d)
    begun = max(n for n, e in enumerate(log) if e["d"].get("type") == "history_begin")
    return [e["d"]["message"]["content"][0]["text"] for e in log[begun:] if e["k"] == "h" and "message" in e["d"]]


def turn_ends(d):
    """The turns' ends the daemon's log has since it last read the conversation back."""
    log = tb.log_of(d)
    begun = max(n for n, e in enumerate(log) if e["d"].get("type") == "history_begin")
    return [e["d"].get("uuid") for e in log[begun:] if e["d"].get("type") == "result"]


def cut_of(d):
    argv = d.started[-1].argv
    return tb.flag(argv, "--resume"), tb.flag(argv, "--resume-session-at")


def refuses_unknown(d, known, says=("stderr", "result")):
    """The daemon's stand-ins leave as Claude Code does when told to end a conversation
    at an entry it did not load (2.1.328, seen live): a line on stderr, a `result` that
    names the error, exit 1. `known`: says whether it has the entry. `says`: by which
    of the two it names the entry (the real one by both)."""
    plain = d.launch

    def launch(argv, env):
        claude = plain(argv, env)
        named = tb.flag(argv, "--resume-session-at")
        if named and not known(named):
            took = claude.write

            def write(raw):
                took(raw)
                # (As the real one: it has read what a start asks before it has loaded the file.)
                if b"get_context_usage" in raw and claude.code is None:
                    if "stderr" in says:
                        os.write(claude.err, (NO_SUCH % named + "\n").encode())
                    claude.says({"type": "result", "subtype": "error_during_execution", "is_error": True, "num_turns": 0,
                                 "total_cost_usd": 0, "errors": [NO_SUCH % named] if "result" in says else []})
                    claude.end(1)

            claude.write = write
        return claude

    d.launch = launch


class WhatClaudeCodePicksUp(unittest.TestCase):
    """6Q1: Claude Code loads a conversation from its file's last entry back by
    `parentUuid` alone, and a compaction's boundary names none: what stands before it
    is in the pane's read-back and not in Claude Code."""

    def test_the_entries_claude_code_has_end_where_the_conversation_was_compacted(self):
        folder = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = os.path.join(folder, "s.jsonl")
        self.assertFalse(bridge.picked_up(path, "u1"))  # no file
        more(path, *compacted())
        self.assertEqual([uuid for uuid in ("n3", "a3", "u3", "n2", "sum", "cb", "a2", "u2", "n1", "a1", "u1", "nobody", None)
                          if bridge.picked_up(path, uuid)], ["n3", "a3", "u3", "n2", "sum", "cb"])
        # The pane's read-back has all of it.
        self.assertEqual([e["message"]["content"][0]["text"] for e in bridge.read_history(path)[0] if e["type"] in ("user", "assistant")],
                         ["first", "one", "second", "two", "This session is being continued from a previous conversation…", "third", "three"])

    def test_a_course_that_was_gone_back_from_is_not_had_either(self):
        folder = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = os.path.join(folder, "s.jsonl")
        more(path, said("user", "u1", None, "first"), said("assistant", "a1", "u1", "one"), said("user", "u2", "a1", "second"),
             said("assistant", "a2", "u2", "two"), said("user", "b1", "a1", "another second"), said("assistant", "b2", "b1", "another two"))
        self.assertEqual([uuid for uuid in ("u1", "a1", "u2", "a2", "b1", "b2") if bridge.picked_up(path, uuid)], ["u1", "a1", "b1", "b2"])


class GoBackToBeforeACompaction(unittest.TestCase):
    """6Q1: "Go back" to a message from before a compaction ended the running Claude Code
    and started one that left at once ("No message found with message.uuid of: …", exit
    1); the daemon had answered `ok`, the files were rewound already, and the cut stayed
    in the slot's file, passed again at every start after: the conversation could not be
    started in the pane any more."""

    def a_conversation(self, slot):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.sid = "sess-%s-%d" % (slot, os.getpid())
        self.path = tb.transcript(self.sid, cwd, compacted())
        d = tb.a_daemon(slot, cwd=cwd, resume=self.sid)
        refuses_unknown(d, lambda uuid: bridge.picked_up(self.path, uuid))
        d.spawn(d.session_id)
        return d

    def test_it_is_refused_before_anything_ends_and_before_any_file_is_rewound(self):
        for n, how in enumerate(({"conversation": True}, {"conversation": True, "code": True}, {"conversation": True, "fork": True})):
            d = self.a_conversation("r11q1a%d" % n)
            claude = d.started[-1]
            reply = d.handle(dict({"op": "rewind", "uuid": "u2"}, **how))
            self.assertEqual(reply, {"ok": False, "error": bridge.NOT_KEPT}, how)
            self.assertIn("Nothing was changed", bridge.NOT_KEPT)
            self.assertEqual((len(d.started), claude.poll(), claude.asked("rewind_files"), claude.asked("interrupt")), (1, None, [], []), how)
            self.assertEqual(("at" in d.opts, "fork" in d.opts, tb.notes(d, "reset")), (False, False, []), how)

    def test_a_message_from_after_it_goes_back_as_before(self):
        d = self.a_conversation("r11q1b")
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u3", "conversation": True}), {"ok": True, "text": "third"})
        self.assertEqual((cut_of(d), d.opts.get("at"), d.started[-1].poll()), ((self.sid, "n2"), "n2", None))
        self.assertEqual(shown(d), ["first", "one", "second", "two", "This session is being continued from a previous conversation…"])

    def test_the_first_message_of_all_still_begins_a_new_conversation(self):
        # (Before it there is nothing to load: no Claude Code is told to end anywhere.)
        d = self.a_conversation("r11q1c")
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u1", "conversation": True}), {"ok": True, "text": "first"})
        self.assertEqual((cut_of(d), d.session_id), ((None, None), None))

    def test_only_the_files_go_back_where_only_they_were_asked_for(self):
        # (The conversation stays: nothing of it is loaded anew.)
        d = self.a_conversation("r11q1d")
        claude = d.started[-1]
        answered = []
        took = claude.write

        def write(raw):
            took(raw)
            if b"rewind_files" in raw and not answered:
                answered.append(tb.answer_to(d, claude, "rewind_files", {"canRewind": True, "filesChanged": ["a.txt"]}))

        claude.write = write
        reply = d.handle({"op": "rewind", "uuid": "u2", "code": True})
        self.assertEqual((reply["ok"], reply["files"]["filesChanged"], len(d.started)), (True, ["a.txt"], 1))


class ATurnsEndIsKept(unittest.TestCase):
    def test_any_other_end_of_a_turn_is_a_row_behind_its_message_as_before(self):
        for end in ({"type": "result", "subtype": "success", "num_turns": 1}, {"type": "result", "subtype": "error_during_execution", "is_error": True},
                    {"type": "result", "subtype": "error_max_turns", "errors": ["Reached maximum number of turns (3)"]}):
            self.assertEqual(bridge.kept("c", end)[0], bridge.EACH, end)
        left = {"type": "result", "subtype": "error_during_execution", "is_error": True, "num_turns": 0, "errors": [NO_SUCH % "n1"]}
        self.assertEqual(bridge.kept("c", left)[0], bridge.OVER)


class ACutClaudeCodeDoesNotHave(unittest.TestCase):
    """6Q1, the net: a cut that names an entry Claude Code will not load is taken out at
    the start that finds it, the conversation is picked up whole, and the pane is told
    in one line. So a conversation an older build left that way comes back by itself."""

    a_conversation = GoBackToBeforeACompaction.a_conversation

    def stuck(self, slot, **more_opts):
        """The slot as the build before left it: "Go back" on the second message was
        answered `ok`, and the cut is kept with the file's last entry."""
        d = self.a_conversation(slot)
        # (What the Claude Code that left said as it went, behind the last message shown.)
        d.on_message({"type": "result", "subtype": "error_during_execution", "is_error": True, "num_turns": 0, "total_cost_usd": 0,
                      "errors": [NO_SUCH % "n1"], "uuid": "r-left"})
        d.handle({"op": "stop", "wait": True})
        d.lock.close()
        meta = bridge.read_json(os.path.join(d.dir, "meta.json"))
        meta["opts"].update({"at": "n1", "at_end": "n3"}, **more_opts)
        bridge.write_json(os.path.join(d.dir, "meta.json"), meta)
        return d

    def test_the_next_daemon_starts_it_whole_and_says_so_once(self):
        d = self.stuck("r11q1e")
        opts = started_by_ensure("r11q1e", d.cwd)
        self.assertEqual(opts.get("at"), "n1")  # the slot's file still has it: the start looks
        after = tb.a_daemon("r11q1e", **opts)
        refuses_unknown(after, lambda uuid: bridge.picked_up(self.path, uuid))
        after.spawn(after.session_id)
        self.assertEqual((len(after.started), cut_of(after), after.started[-1].poll()), (1, (self.sid, None), None))
        self.assertEqual(shown(after)[-2:], ["third", "three"])
        self.assertEqual(("at" in after.opts, "at_end" in after.opts, after.meta()["opts"].get("at")), (False, False, None))
        self.assertEqual([note["text"] for note in tb.notes(after, "error")], [GONE])
        log = tb.log_of(after)
        told = [n for n, e in enumerate(log) if e["d"].get("text") == GONE][0]
        self.assertGreater(told, max(n for n, e in enumerate(log) if e["k"] == "h"))
        # The one line: what the Claude Code that left had said is no turn's end, and no row
        # behind a message ("The turn failed", under a turn that had not).
        self.assertEqual(turn_ends(after), [])
        # The next message is taken, and nothing more is said.
        self.assertTrue(after.handle({"op": "user", "text": "on", "uuid": "m1"})["ok"])
        self.assertEqual((len(after.started), len(tb.notes(after, "error"))), (1, 1))

    def test_a_message_to_the_daemon_that_was_left_with_it_starts_it_whole_too(self):
        # (A daemon of this build whose Claude Code left that way before the cut was looked at.)
        d = self.a_conversation("r11q1f")
        d.opts.update({"at": "n1", "at_end": "n3"})
        d.started[-1].end(1)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        self.assertTrue(d.handle({"op": "user", "text": "on", "uuid": "m1"})["ok"])
        self.assertEqual((cut_of(d), "at" in d.opts, [note["text"] for note in tb.notes(d, "error")]), ((self.sid, None), False, [GONE]))

    def test_a_copy_whose_original_was_compacted_since_is_a_copy_of_all_of_it(self):
        d = self.stuck("r11q1g", fork=True)
        after = tb.a_daemon("r11q1g", **started_by_ensure("r11q1g", d.cwd))
        after.spawn(after.session_id)
        argv = after.started[-1].argv
        self.assertEqual((cut_of(after), "--fork-session" in argv, [note["text"] for note in tb.notes(after, "error")]),
                         ((self.sid, None), True, [GONE]))

    def test_such_a_cut_is_not_what_the_conversation_is_read_back_by(self):
        d = self.a_conversation("r11q1h")
        d.opts.update({"at": "n1", "at_end": "n3"})
        self.assertEqual((d.read_from(self.path), d.saved_to()), (None, "a3"))
        d.opts.update({"at": "n2", "at_end": "n3"})
        self.assertEqual(d.read_from(self.path), "n2")

    def test_a_claude_code_that_leaves_with_those_words_is_started_again_without_the_cut(self):
        # Whatever the daemon's own look said: here Claude Code does not have an entry
        # the file's chain has. It is told once, leaves, and is started whole.
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        sid = "sess-r11q1i-%d" % os.getpid()
        tb.transcript(sid, cwd, [said("user", "u1", None, "first"), said("assistant", "a1", "u1", "one"),
                                 said("user", "u2", "a1", "second"), said("assistant", "a2", "u2", "two")])
        d = tb.a_daemon("r11q1i", cwd=cwd, resume=sid)
        refuses_unknown(d, lambda uuid: False)
        d.spawn(d.session_id)
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u2", "conversation": True}), {"ok": True, "text": "second"})
        self.assertTrue(tb.until(lambda: len(d.started) == 3 and d.started[-1].asked("get_context_usage")))
        self.assertEqual([tb.flag(claude.argv, "--resume-session-at") for claude in d.started], [None, "a1", None])
        self.assertEqual((d.started[1].poll(), d.started[2].poll(), "at" in d.opts, d.meta()["opts"].get("at")), (1, None, False, None))
        self.assertEqual(([note["text"] for note in tb.notes(d, "error")], shown(d)), ([GONE], ["first", "one", "second", "two"]))
        self.assertEqual(turn_ends(d), [])
        self.assertTrue(tb.until(lambda: d.state != "exited"))
        # Once: nothing more is started, and the next message goes to the one that runs.
        self.assertTrue(d.handle({"op": "user", "text": "on", "uuid": "m1"})["ok"])
        self.assertEqual(len(d.started), 3)

    def test_a_claude_code_that_leaves_for_another_reason_is_left_as_it_is(self):
        d = self.a_conversation("r11q1j")
        self.assertTrue(d.handle({"op": "rewind", "uuid": "u3", "conversation": True})["ok"])
        d.started[-1].end(1)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        self.assertEqual((len(d.started), d.opts.get("at"), tb.notes(d, "error")), (2, "n2", []))


def turn_end(uuid, total, since=None, **more_keys):
    end = dict({"type": "result", "subtype": "success", "num_turns": 1, "uuid": uuid, "total_cost_usd": total}, **more_keys)
    if since is not None:
        end["model_usage_since_last_result"] = since
    return end


def costs(d):
    """The turns' ends a daemon's log has: (uuid, what the session had cost, what the turn cost)."""
    return [(e["d"]["uuid"], e["d"].get("total_cost_usd"), e["d"].get("turn_cost_usd")) for e in tb.log_of(d) if e["d"].get("type") == "result"]


class WhatATurnCostByClaudeCodesOwnWord(unittest.TestCase):
    """6Q3: a `result` says itself what was used since the one before
    (`model_usage_since_last_result`: "Sum it over a conversation's results instead of
    subtracting modelUsage totals"). The daemon subtracted the totals, with a guess
    for a count that starts again: a total below the last one counts from nothing.
    Started again from an older word of the file that is not nothing, a turn of $0.10
    was stamped $3.10, and the header's count grew by that."""

    def picked_up(self, slot):
        """A conversation whose file's last word on its cost is $5.00; the Claude Code
        that picks it up counts on from an older word, $3.00."""
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        sid = "sess-%s-%d" % (slot, os.getpid())
        tb.transcript(sid, cwd, [said("user", "u1", None, "first"), said("assistant", "a1", "u1", "one"),
                                 {"type": "cost-state", "sessionId": "other", "totalCostUSD": 3.0},
                                 {"type": "cost-state", "sessionId": sid, "totalCostUSD": 5.0}])
        d = tb.a_daemon(slot, cwd=cwd, resume=sid)
        d.spawn(d.session_id)
        self.assertEqual(d.cost, 5.0)
        return d

    def test_a_turn_costs_what_its_result_says_was_used_since_the_last_one(self):
        d = self.picked_up("r11q3a")
        d.on_message(turn_end("r1", 3.10, {"claude-x": {"costUSD": 0.10}}))
        # (Over every model that worked in it: an agent's, a fallback's.)
        d.on_message(turn_end("r2", 3.30, {"claude-x": {"costUSD": 0.15, "inputTokens": 3}, "claude-y": {"costUSD": 0.05}}))
        # A command of the person's between two turns: nothing was used.
        d.on_message(turn_end("r3", 3.30, {}, num_turns=0))
        self.assertEqual(costs(d), [("r1", 3.10, 0.10), ("r2", 3.30, 0.20), ("r3", 3.30, 0.0)])
        # The daemon's own count goes on with Claude Code's, as before.
        self.assertEqual(d.cost, 3.30)

    def test_a_result_that_does_not_say_is_counted_by_the_totals_as_before(self):
        d = self.picked_up("r11q3b")
        d.on_message(turn_end("r1", 5.25))
        # Nor does one whose word is no such thing, or names a model without its cost.
        d.on_message(turn_end("r2", 5.50, "none"))
        d.on_message(turn_end("r3", 5.60, {"claude-x": {"costUSD": 0.07}, "claude-y": {"inputTokens": 9}}))
        d.on_message(turn_end("r4", 5.70, {"claude-x": {"costUSD": True}}))
        self.assertEqual(costs(d), [("r1", 5.25, 0.25), ("r2", 5.50, 0.25), ("r3", 5.60, 0.1), ("r4", 5.70, 0.1)])

    def test_the_sum_itself(self):
        self.assertEqual([bridge.spent_since({"model_usage_since_last_result": since}) for since in
                          ({}, {"a": {"costUSD": 1}}, {"a": {"costUSD": 0.25}, "b": {"costUSD": 0.5}}, None, [], {"a": {}}, {"a": 3})],
                         [0.0, 1.0, 0.75, None, None, None, None])
        self.assertIsNone(bridge.spent_since({}))


def news(n):
    return ("<task-notification>\n<task-id>w1</task-id>\n<summary>Monitor event: \"errors\"</summary>\n"
            "<event>line %d</event>\n</task-notification>" % n)


class WhatARunningTurnTakesIn(unittest.TestCase):
    """6Q4: the daemon reads the session's file as it grows for what the stream does not
    carry: a Monitor's event, the late answer of a call that stepped aside. It took rows
    of type `user` only, as Claude Code writes such news when it starts a turn. What a
    turn that runs takes in is written as a queued command's attachment (2.1.328), which
    only the read-back knew (shown_entry): live, it showed after the next daemon start."""

    watching = t7.ACallsLateResult.watching

    def test_news_a_running_turn_took_in_is_logged_as_the_read_back_shows_it_once(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-r11q4a", cwd, [tb.said_by("user", "u1", None, "watch it"), tb.said_by("assistant", "a1", "u1", "ok")])
        d = tb.a_daemon("r11q4a", cwd=cwd, resume="sess-r11q4a")
        d.spawn(d.session_id)
        looks = self.watching(d)
        self.assertTrue(tb.until(lambda: looks() >= 1))
        origin = {"kind": "task-notification"}
        began = {"type": "user", "uuid": "n1", "parentUuid": "a1", "origin": origin, "message": {"role": "user", "content": news(1)}}
        taken = {"type": "attachment", "uuid": "n2", "parentUuid": "n1",
                 "attachment": {"type": "queued_command", "prompt": news(2), "source_uuid": "q2", "commandMode": "task-notification", "origin": origin}}
        late = {"type": "attachment", "uuid": "n3", "parentUuid": "n2",
                "attachment": {"type": "queued_command", "prompt": t7.LATER, "source_uuid": "q3", "commandMode": "task-notification", "origin": origin}}
        # Not these: a message of the person's that a turn took in (the wire has it, and
        # the pane its row), whatever it quotes; a note for Claude alone; one written twice.
        typed = {"type": "attachment", "uuid": "n4", "parentUuid": "n3",
                 "attachment": {"type": "queued_command", "prompt": "what is an <event> in a task-notification?", "source_uuid": "m4",
                                "commandMode": "prompt", "origin": {"kind": "human"}}}
        meta = {"type": "attachment", "uuid": "n5", "parentUuid": "n4",
                "attachment": {"type": "queued_command", "prompt": news(5), "isMeta": True, "origin": origin}}
        again = dict(taken, uuid="n6", parentUuid="n5")
        with open(path, "a") as f:
            for e in (began, taken, late, typed, meta, again):
                f.write(json.dumps(e) + "\n")
        self.assertTrue(tb.until(lambda: len([e for e in tb.log_of(d) if e["d"].get("from_file")]) >= 3))
        self.assertTrue(tb.until(lambda: looks() >= 3))
        got = [e["d"] for e in tb.log_of(d) if e["d"].get("from_file")]
        self.assertEqual([(line["uuid"], line["message"]["content"], line.get("origin")) for line in got],
                         [("n1", news(1), origin), ("q2", news(2), origin), ("q3", t7.LATER, origin)])
        # The same entries, under the same numbers, as the file read back shows (which
        # has the one written twice two times: it is in the file twice).
        back = [e for e in bridge.read_history(path)[0] if (e.get("origin") or {}).get("kind") == "task-notification"]
        self.assertEqual([(e["uuid"], e["message"]["content"]) for e in back],
                         [(line["uuid"], line["message"]["content"]) for line in got] + [("q2", news(2))])

    def test_what_the_stream_carried_is_not_logged_again_from_the_file_nor_the_other_way_round(self):
        # Seen with 2.1.328: news a running turn takes in comes on the stream too, as a
        # message said again (`isReplay`) under the number the file keeps beside the
        # attachment (`source_uuid`). Logged from both, a Monitor's event stood twice.
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-r11q4c", cwd, [tb.said_by("user", "u1", None, "watch it"), tb.said_by("assistant", "a1", "u1", "ok")])
        d = tb.a_daemon("r11q4c", cwd=cwd, resume="sess-r11q4c")
        d.spawn(d.session_id)
        looks = self.watching(d)
        self.assertTrue(tb.until(lambda: looks() >= 1))
        origin = {"kind": "task-notification", "producer": "session-task"}

        def on_the_stream(uuid, n):
            d.on_message({"type": "user", "message": {"role": "user", "content": news(n)}, "session_id": "sess-r11q4c", "parent_tool_use_id": None,
                          "uuid": uuid, "isReplay": True, "origin": origin})

        def in_the_file(uuid, n, own):
            more(path, {"type": "attachment", "uuid": own, "parentUuid": "a1",
                        "attachment": {"type": "queued_command", "prompt": news(n), "source_uuid": uuid, "commandMode": "task-notification", "origin": origin}})

        said = lambda: [(e["d"]["uuid"], bool(e["d"].get("from_file"))) for e in tb.log_of(d)  # noqa: E731
                        if e["d"].get("type") == "user" and (e["d"].get("origin") or {}).get("kind") == "task-notification"]
        # The stream first, as it was seen: the file's copy a moment later.
        on_the_stream("q1", 1)
        in_the_file("q1", 1, "n1")
        # The file first (the stream's word was slow): then that one is not written.
        in_the_file("q2", 2, "n2")
        self.assertTrue(tb.until(lambda: ("q2", True) in said()))
        on_the_stream("q2", 2)
        # And news only one of them has, each as before.
        on_the_stream("q3", 3)
        in_the_file("q4", 4, "n4")
        self.assertTrue(tb.until(lambda: ("q4", True) in said()))
        self.assertTrue(tb.until(lambda: looks() >= 4))
        self.assertEqual(said(), [("q1", False), ("q2", True), ("q3", False), ("q4", True)])
        # A message of the person's that the stream says again is none of this: written as it comes.
        d.on_message({"type": "user", "message": {"role": "user", "content": "hello"}, "parent_tool_use_id": None, "uuid": "m1", "isReplay": True})
        d.on_message({"type": "user", "message": {"role": "user", "content": "hello"}, "parent_tool_use_id": None, "uuid": "m1", "isReplay": True})
        self.assertEqual(len([e for e in tb.log_of(d) if e["d"].get("uuid") == "m1"]), 2)

    def test_a_line_that_is_no_entry_does_not_lose_the_ones_behind_it(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-r11q4b", cwd, [tb.said_by("user", "u1", None, "watch it"), tb.said_by("assistant", "a1", "u1", "ok")])
        d = tb.a_daemon("r11q4b", cwd=cwd, resume="sess-r11q4b")
        d.spawn(d.session_id)
        looks = self.watching(d)
        self.assertTrue(tb.until(lambda: looks() >= 1))
        odd = ['"a task-notification with an <event>"', json.dumps({"type": "user", "uuid": "x1", "origin": "task-notification <event>", "message": "none"}),
               json.dumps({"type": "attachment", "uuid": "x2", "attachment": "task-notification <event>"})]
        with open(path, "a") as f:
            for raw in odd:
                f.write(raw + "\n")
            f.write(json.dumps({"type": "user", "uuid": "n1", "parentUuid": "a1", "origin": {"kind": "task-notification"},
                                "message": {"role": "user", "content": news(1)}}) + "\n")
        self.assertTrue(tb.until(lambda: [e for e in tb.log_of(d) if e["d"].get("from_file")]))
        self.assertEqual([e["d"]["uuid"] for e in tb.log_of(d) if e["d"].get("from_file")], ["n1"])


def ensure_beside(slot, left, ends_after=3, silent=False, pid=4242, **args):
    """`ensure` on a slot whose daemon is on its way out: its state file says `left`, its
    process is there for `ends_after` more looks (None: it stays). `silent`: its socket
    is gone already. The answer, what the daemon was told, the signals sent, and how
    often the slot was looked at."""
    folder = bridge.slot_dir(slot)
    os.makedirs(folder, exist_ok=True)
    bridge.write_json(os.path.join(folder, "meta.json"), left)
    with open(os.path.join(folder, "events.jsonl"), "w") as f:
        f.write(json.dumps({"s": 1, "t": 1, "k": "b", "d": {"type": "spawn"}}) + "\n")  # (written a moment ago)
    told, signals, looks = [], [], [0]

    def daemon_pid(_slot):
        looks[0] += 1
        return pid if ends_after is None or looks[0] <= ends_after else None

    def talk(_slot, cmd, timeout=130):
        told.append(cmd["op"])
        if silent:
            raise socket.timeout("timed out")
        return {"ok": True, "meta": left}

    with mock.patch.object(bridge, "daemon_pid", daemon_pid), mock.patch.object(bridge, "talk", talk), \
            mock.patch.object(bridge, "is_daemon", lambda number, _slot: number == pid), mock.patch.object(bridge, "is_stopped", lambda number: False), \
            mock.patch.object(bridge.time, "sleep", lambda seconds: None), \
            mock.patch.object(bridge.os, "kill", lambda number, sig: signals.append((number, sig))):
        reply = tb.said(bridge.cmd_ensure, slot, dict({"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")}, **args))
    return reply, told, signals, looks[0]


class TwoWhoAskAtOnce(unittest.TestCase):
    """6P8: `ensure` has no lock of its own. One asking has a daemon end to put this
    build's in its place, and says how to start it. Another beside it (a second pane of
    the slot, a pane's own second asking) met that daemon on its way out and answered
    about it: nothing started, it gives no answer, it rests. A moment later that was
    untrue, and the pane that got it read a log that had ended and showed the
    conversation asleep. A daemon says in its state file that it is ending, before it
    answers whoever told it to, and whether for another: who finds it so waits for its
    end and says what the first says."""

    THIS = os.path.abspath(bridge.__file__)

    def going(self, **more_keys):
        return dict({"state": "idle", "session_id": "S", "pid": 4242, "file": self.THIS, "stopping": True}, **more_keys)

    def test_a_daemon_that_ends_for_another_is_waited_for_and_the_next_is_started(self):
        for n, how in enumerate(({}, {"silent": True}, {"replace": True}, {"wake": True})):
            reply, told, signals, looks = ensure_beside("r11p8a%d" % n, self.going(replaced=True), **how)
            self.assertEqual((reply.get("name"), "serve" in reply["start"]["argv"], told, signals), ("mc-r11p8a%d" % n, True, [], []), how)
            self.assertGreaterEqual(looks, 4, how)  # (until it was gone)

    def test_one_that_was_put_to_sleep_is_waited_for_and_nothing_is_started_by_a_pane_that_only_opens(self):
        for n, how in enumerate(({}, {"silent": True}, {"replace": True})):
            reply, told, signals, looks = ensure_beside("r11p8b%d" % n, self.going(), **how)
            self.assertEqual((reply, told, signals), ({"started": False, "gone": True}, [], []), how)
            self.assertGreaterEqual(looks, 4, how)
        # The person's own word starts it.
        reply, told, signals, _ = ensure_beside("r11p8b9", self.going(), wake=True)
        self.assertEqual(("serve" in reply["start"]["argv"], told, signals), (True, [], []))

    def test_a_state_file_that_is_not_that_daemon_s_says_nothing_of_it(self):
        # (A daemon that has just started, over the file the one before left; one of a build that named no process.)
        for n, left in enumerate((self.going(replaced=True, pid=77), {"state": "idle", "session_id": "S", "file": self.THIS, "stopping": True})):
            reply, told, signals, _ = ensure_beside("r11p8c%d" % n, left, ends_after=None)
            self.assertEqual((reply, told, signals), ({"started": False, "meta": left, "stale": False}, ["status"], []), left)

    def test_a_daemon_told_to_stop_for_another_says_so_before_it_answers(self):
        d, _claude = tb.running("r11p8d")
        d.state = "idle"
        self.assertNotIn("replaced", d.meta())
        self.assertEqual(d.handle({"op": "stop", "resting": True}), {"ok": True})
        left = bridge.read_json(os.path.join(d.dir, "meta.json"))
        self.assertEqual((left.get("stopping"), left.get("replaced"), left.get("pid")), (True, True, os.getpid()))
        # One that is put to sleep, or stopped by the person, ends for nobody.
        other, _claude = tb.running("r11p8e")
        other.state = "idle"
        self.assertEqual(other.handle({"op": "stop"}), {"ok": True})
        left = bridge.read_json(os.path.join(other.dir, "meta.json"))
        self.assertEqual((left.get("stopping"), "replaced" in left), (True, False))
        # And one that does not rest stays, and says nothing of the kind.
        busy, _claude = tb.running("r11p8f")
        busy.state = "running"
        busy.turn = True
        self.assertEqual(busy.handle({"op": "stop", "resting": True})["ok"], False)
        self.assertEqual((busy.stopping, "replaced" in busy.meta()), (False, False))
