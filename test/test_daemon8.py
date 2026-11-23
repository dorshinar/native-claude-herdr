"""The daemon after what the round behind the fourth pass left: the rows a log that starts
over still dropped (memory notes, the away summary, a plugin that did not install, a turn
cut for a follow-up, the word that the conversation was not saved), the schedules a
conversation is picked up with, and a "!" line where a message would not go.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import os
import tempfile
import time
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon4 as t4
import test_daemon5 as t5
import test_daemon7 as t7

bridge = tb.bridge
system = t7.system


class WhatElseALogThatStartsOverKeeps(unittest.TestCase):
    """Five kinds of row that a log which starts over still dropped (a daemon goes after
    half an hour unread, and with every new build: the conversation is then read back
    from its file, which has no word of them). By the rule of 4K3 (4V1):
      kept, each behind its message: what Claude Code saved to memory and what it gave
        Claude from it, the summary of what happened while the person was away, that
        Claude Code itself cut a turn for a follow-up message;
      kept behind the last message the file has: the word that Claude Code could not save
        the conversation (the message it came after is one of those that are missing);
      the last word on each plugin, while its Claude Code runs: that it did not install
        (the next Claude Code installs again, and says its own)."""

    WITH_THEM = ["h user u1", "c system memory_recall", "h assistant a1", "c system memory_saved", "c system away_summary",
                 "c system turn_preempted", "c result success"]

    def a_turn_with_them(self, slot):
        talk = t5.Course(slot)
        talk.begins()
        talk.says(system("memory_recall", "m1", talk.session, mode="select", memories=[{"path": "/m/colour.md", "scope": "personal"}]))
        talk.answers()
        talk.says(system("memory_saved", "m2", talk.session, written_paths=["/m/colour.md"], verb="Saved"),
                  system("away_summary", "w1", talk.session, content="While you were away the tests passed."),
                  system("turn_preempted", "p1", talk.session, reason="rapid_followup", preempted_by_uuid="u2", preempted_message_uuids=["u1"]))
        talk.ends()
        return talk

    def test_memory_notes_the_away_summary_and_a_turn_cut_for_a_follow_up_stand_behind_their_message(self):
        talk = self.a_turn_with_them("d8v1a")
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        self.assertEqual(t5.history(talk.lines()), self.WITH_THEM)
        # Once, as often as the log starts over; and whole (the pane lists the paths).
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        self.assertEqual(t5.history(talk.lines()), self.WITH_THEM)
        self.assertEqual([e["d"]["written_paths"] for e in talk.lines() if e["d"].get("subtype") == "memory_saved"], [["/m/colour.md"]])

    def test_the_next_daemon_says_them_too(self):
        talk = self.a_turn_with_them("d8v1b")
        self.assertEqual(t5.history(tb.log_of(talk.again())), self.WITH_THEM)

    def test_a_plugin_that_did_not_install_is_said_while_its_claude_code_runs(self):
        talk = t5.Course("d8v1c")
        talk.says(system("plugin_install", "i0", talk.session, status="started"),
                  system("plugin_install", "i1", talk.session, status="failed", name="acme", error="no such marketplace"),
                  system("plugin_install", "i2", talk.session, status="failed", name="tools", error="timed out"),
                  system("plugin_install", "i3", talk.session, status="installed", name="tools"),
                  system("plugin_install", "i4", talk.session, status="completed"))
        talk.turn()
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        said = [t4.what(e) for e in talk.lines()]
        installs = [(e["d"].get("name"), e["d"]["status"]) for e in talk.lines() if e["d"].get("subtype") == "plugin_install"]
        # The last word on each plugin, where it was said (before the first message); what names no plugin is of the moment.
        self.assertEqual((installs, said.index("c system plugin_install") < said.index("h user u1")), ([("acme", "failed"), ("tools", "installed")], True))
        # The next Claude Code installs again and says its own.
        self.assertEqual([e for e in tb.log_of(talk.again()) if e["d"].get("subtype") == "plugin_install"], [])

    def test_the_word_that_the_conversation_was_not_saved_stands_behind_the_last_message_its_file_has(self):
        talk = t5.Course("d8v1d")
        d = talk.d
        talk.turn()
        # A turn of which the file has no word (the disk was full), and Claude Code's word of that as it leaves.
        self.assertEqual(d.handle({"op": "user", "text": "question 2", "uuid": "u2"}), {"ok": True})
        talk.says({"type": "user", "uuid": "u2", "parent_tool_use_id": None, "isReplay": True, "message": {"role": "user", "content": [{"type": "text", "text": "question 2"}]}},
                  {"type": "assistant", "uuid": "a2", "parent_tool_use_id": None,
                   "message": {"id": "msg_2", "role": "assistant", "model": "claude-x", "content": [{"type": "text", "text": "answer 2"}]}},
                  {"type": "result", "subtype": "success", "uuid": "r2", "num_turns": 1, "duration_ms": 900, "total_cost_usd": 1.0},
                  system("session_writes_lost", "l1", talk.session, error_code="ENOSPC", lost=["transcript"], transcript_session_ids=[talk.session]))
        self.assertEqual([line.get("saved_to") for _, line, _ in d.each if line.get("subtype") == "session_writes_lost"], ["a1"])
        talk.claude.end(0)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        # The next message wakes Claude Code: the conversation is read back as far as the file has it.
        talk.n = 2
        talk.turn()
        lost = ["h user u1", "h assistant a1", "c result success", "c system session_writes_lost"]
        self.assertEqual(t5.history(talk.lines()), lost)
        # What is said after it comes after it, for the daemon that is next as well.
        self.assertEqual(t5.history(tb.log_of(talk.again())), lost + ["h user u3", "h assistant a3", "c result success"])

    def test_the_file_is_asked_what_its_last_message_is(self):
        d, _ = tb.running("d8v1e")
        self.assertIsNone(d.saved_to())  # no conversation yet
        d.session_id = "sess-d8v1e"
        self.assertIsNone(d.saved_to())  # …and none that has a file
        tb.transcript("sess-d8v1e", d.cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1"), tb.said_by("user", "u2", "a1")])
        self.assertEqual(d.saved_to(), "u2")
        # A conversation rewound ends where it was cut.
        d.opts["at"] = "a1"
        self.assertEqual(d.saved_to(), "a1")

    def test_the_table_says_so(self):
        each = ("memory_saved", "memory_recall", "away_summary", "turn_preempted", "session_writes_lost")
        self.assertEqual([bridge.KEPT["c system " + kind] for kind in each], [bridge.EACH] * 5)
        self.assertEqual(bridge.NAMES_ITS_MESSAGE["c system session_writes_lost"], "saved_to")
        install = lambda **said: bridge.kept("c", dict(said, type="system", subtype="plugin_install"))  # noqa: E731
        self.assertEqual([install(status="failed", name="acme"), install(status="installed", name="acme"), install(status="started")[0]],
                         [(bridge.TOPIC, "c system plugin_install acme")] * 2 + [bridge.OVER])


def stamp(ms):
    """A time as a session's file writes it."""
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(ms // 1000)) + ".%03dZ" % (ms % 1000)


HOUR = 3600 * 1000
DAY = 24 * HOUR


class Kept:
    """A session's file, entry behind entry, with what Claude Code keeps of the calls that
    make a schedule or end one: the call, and its answer with what the tool gave."""

    def __init__(self):
        self.entries = [tb.said_by("user", "u1", None)]

    def add(self, entry, parent=None):
        self.entries.append(dict(entry, parentUuid=parent or self.entries[-1]["uuid"]))
        return self

    def call(self, tool_id, name, result, at, **given):
        self.add({"type": "assistant", "uuid": "c-" + tool_id, "sessionId": "s", "timestamp": stamp(at),
                  "message": {"id": "msg-" + tool_id, "role": "assistant", "content": [{"type": "tool_use", "id": tool_id, "name": name, "input": given}]}})
        return self.add({"type": "user", "uuid": "r-" + tool_id, "sessionId": "s", "timestamp": stamp(at), "toolUseResult": result,
                         "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": tool_id, "content": "ok"}]}})

    def woke(self, source, at):
        return self.add({"type": "user", "uuid": "w-%d" % len(self.entries), "sessionId": "s", "timestamp": stamp(at), "isMeta": True,
                         "wakeupSource": source, "message": {"role": "user", "content": "/loop check"}})

    def said(self, count):
        for _ in range(count):
            self.add(tb.said_by("assistant", "a-%d" % len(self.entries), None))
        return self


def every(job, **more):
    return dict({"id": job, "humanSchedule": "Every minute", "recurring": True, "durable": False}, **more)


def once(job, at):
    return {"id": job, "humanSchedule": "30 14 28 2 *", "recurring": False, "durable": False, "nextFireAt": at}


class ASchedulePickedUpWithItsConversation(unittest.TestCase):
    """Claude Code picks a conversation's schedules up again with the conversation (seen
    with 2.1.328: a schedule "that dies when Claude exits" came again after a restart on
    the same conversation), and its daemon knew none of them: every start forgot them.
    Until the first wake-up it was put to sleep after half an hour and replaced as if
    nothing stood; from the first wake-up on it believed "a schedule" for a day from each
    time it came, whatever that was (4V2). What stands is what Claude Code said in the
    answers of the schedule calls, which the session's file keeps: a schedule for one time
    until that time (`nextFireAt`), one that comes again until Claude Code ends it, seven
    days after it was made where its answer names no other age (2.1.328's answers, as
    all here are; 19Q1, 20Q1: test_d19.py, test_d20.py), a loop's wake-up until the time
    it is set for (`scheduledFor`).
    A wake-up of a schedule that is none of these holds nothing: it is one the folder's
    own file keeps (made in another conversation: it outlives a restart by Claude Code's
    own word), or the one word about schedules that were missed."""

    def picked_up(self, slot, kept, **opts):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-" + slot, cwd, kept.entries)
        d = tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot, **opts)
        d.spawn(d.session_id)
        return d

    def at_rest(self, d):
        """Whether the daemon would be put to sleep after an hour unread, and whether a newer build replaces it."""
        reply, told = tb.Replace().ensure(d.slot + "-e", dict(d.meta(), file="/somewhere/bridge_0123.py"))
        return bridge.should_reap(3600, d.state, d.pending, d.background, d.wakes.scheduled), told == ["status", "stop"]

    def test_what_the_file_says_stands_holds_the_daemon_from_its_start(self):
        now = bridge.now_ms()
        d = self.picked_up("d8v2a", Kept().call("toolu_c1", "CronCreate", every("66a33419", nextFireAt=now - HOUR + 60000.5), now - HOUR, cron="* * * * *"))
        self.assertEqual((d.wakes.until, d.wakes.scheduled, d.meta()["scheduled"], self.at_rest(d)),
                         ({"66a33419": now - HOUR + 7 * DAY}, True, True, (False, False)))
        # Its wake-up is one the daemon knows: nothing more is believed for it.
        d.on_message(t7.woke("schedule_wakeup"))
        self.assertEqual(d.wakes.until, {"66a33419": now - HOUR + 7 * DAY})
        # A conversation with no schedule holds nothing.
        self.assertEqual(self.at_rest(self.picked_up("d8v2a2", Kept().said(3))), (True, True))

    def test_each_until_the_time_claude_code_gave_it(self):
        now = bridge.now_ms()
        for name, kept, wakes in (
                ("one that comes again, made eight days ago", Kept().call("toolu_c1", "CronCreate", every("aa"), now - 8 * DAY), {"aa": now - DAY}),
                ("one that comes again, made six days ago", Kept().call("toolu_c1", "CronCreate", every("aa"), now - 6 * DAY), {"aa": now + DAY}),
                ("one whose answer names thirty days, made twenty-nine days ago",
                 Kept().call("toolu_c1", "CronCreate", every("aa", maxAgeMs=30 * DAY), now - 29 * DAY), {"aa": now + DAY}),
                ("one for a time that is to come", Kept().call("toolu_c1", "CronCreate", once("bb", now + HOUR), now - 9 * DAY), {"bb": now + HOUR}),
                ("one for a time that has passed", Kept().call("toolu_c1", "CronCreate", once("bb", now - HOUR), now - DAY), {"bb": now - HOUR})):
            d = self.picked_up("d8v2b%d" % len(tb.MADE), kept)
            self.assertEqual((d.wakes.until, d.wakes.scheduled), (wakes, max(wakes.values()) > now), name)

    def test_what_was_cancelled_listed_or_came_since_is_as_the_file_says_last(self):
        now = bridge.now_ms()
        two = Kept().call("toolu_c1", "CronCreate", every("aa"), now - HOUR).call("toolu_c2", "CronCreate", every("bb"), now - HOUR // 2)
        d = self.picked_up("d8v2c1", Kept().call("toolu_c1", "CronCreate", every("aa"), now - HOUR).call("toolu_c2", "CronCreate", every("bb"), now - HOUR // 2)
                           .call("toolu_d1", "CronDelete", {"id": "aa"}, now - 60000))
        self.assertEqual(d.wakes.until, {"bb": now - HOUR // 2 + 7 * DAY})
        # The list is all that stands; one it names that was known keeps the time it had.
        listed = {"jobs": [{"id": "bb", "cron": "* * * * *", "prompt": "p", "recurring": True, "nextFireAt": now + 60000},
                           {"id": "cc", "cron": "30 14 28 2 *", "prompt": "p", "durable": False, "nextFireAt": now + 5 * HOUR}]}
        d = self.picked_up("d8v2c2", two.call("toolu_l1", "CronList", listed, now - 60000))
        self.assertEqual(d.wakes.until, {"bb": now - HOUR // 2 + 7 * DAY, "cc": now + 5 * HOUR})
        # (A loop's next wake-up is not picked up with the conversation: see test_daemon9b.py.)
        # A call that failed gave no such answer.
        self.assertEqual(self.picked_up("d8v2c6", Kept().call("toolu_c1", "CronCreate", "Error: invalid cron", now)).wakes.until, {})

    def test_only_what_the_conversation_as_it_is_picked_up_has(self):
        now = bridge.now_ms()
        # A schedule made on a course the person went back from (a rewind) is none of this conversation's…
        kept = Kept().call("toolu_c1", "CronCreate", every("aa"), now - HOUR)
        kept.add(tb.said_by("user", "u2", None), parent="u1").add(tb.said_by("assistant", "a2", None))
        self.assertEqual(self.picked_up("d8v2d1", kept).wakes.until, {})
        # …and so is one made after the place a conversation is cut at.
        kept = Kept().said(1).call("toolu_c1", "CronCreate", every("aa"), now - HOUR)
        self.assertEqual(self.picked_up("d8v2d2", kept, at=kept.entries[1]["uuid"]).wakes.until, {})
        # One made long before the entries that are read back for the pane still stands.
        kept = Kept().call("toolu_c1", "CronCreate", every("aa"), now - HOUR).said(700)
        d = self.picked_up("d8v2d3", kept)
        self.assertEqual((d.wakes.until, tb.notes(d, "history_begin")[-1]["count"]), ({"aa": now - HOUR + 7 * DAY}, 601))

    def test_a_restart_on_the_same_conversation_keeps_them_and_a_new_conversation_has_none(self):
        talk = t4.Talk("d8v2e")
        d = talk.d
        talk.begins()
        made, answer = t7.call("CronCreate", "toolu_c1", cron="* * * * *", prompt="check"), t7.answered("toolu_c1", every("66a33419", nextFireAt=bridge.now_ms() + 60000))
        talk.says(made, answer)
        for said in (made, answer):
            talk.written(dict(said, parentUuid=talk.file[-1]["uuid"], toolUseResult=said.get("tool_use_result"), timestamp=stamp(bridge.now_ms())))
        talk.ends()
        until = dict(d.wakes.until)
        self.assertEqual(list(until), ["66a33419"])
        # A log that starts over reads the file too, under a Claude Code that runs on:
        # what the daemon heard from that one stands, whatever the file says.
        d.wakes.until = {"heard-live": until["66a33419"]}
        with t4.quiet():
            self.assertTrue(d.log_over())
        self.assertEqual(list(d.wakes.until), ["heard-live"])
        d.started[-1].working = False
        self.assertEqual(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"], True)
        self.assertEqual((sorted(d.wakes.until), abs(d.wakes.until["66a33419"] - until["66a33419"]) < 2000, d.wakes.scheduled), (["66a33419"], True, True))
        d.started[-1].working = False
        self.assertEqual(d.handle({"op": "restart", "resume": False, "reason": "clear"})["ok"], True)
        self.assertEqual((d.wakes.until, d.wakes.scheduled), ({}, False))

    def test_a_wake_up_of_a_schedule_the_daemon_does_not_know_holds_nothing(self):
        d, _ = tb.running("d8v2f")
        d.on_message(t7.woke("schedule_wakeup"))
        self.assertEqual((d.wakes.until, d.wakes.scheduled, d.meta()["scheduled"], self.at_rest(d)), ({}, False, False, (True, True)))
        # Nor does it take anything from a loop that is waited for.
        at = bridge.now_ms() + 71000
        d.on_message(t7.call("ScheduleWakeup", "toolu_w1", delaySeconds=60))
        d.on_message(t7.answered("toolu_w1", {"scheduledFor": at, "clampedDelaySeconds": 60, "wasClamped": False}))
        d.on_message(t7.woke("schedule_wakeup"))
        self.assertEqual(d.wakes.until, {"loop": at})

    def test_a_schedule_that_comes_again_is_over_seven_days_after_it_was_made_whoever_lists_it(self):
        d, _ = tb.running("d8v2g")
        made = bridge.now_ms()
        d.on_message(t7.call("CronCreate", "toolu_c1", cron="*/5 * * * *", prompt="check"))
        d.on_message(t7.answered("toolu_c1", every("ab12cd34", nextFireAt=made + 300000)))
        until = d.wakes.until["ab12cd34"]
        self.assertLess(abs(until - (made + 7 * DAY)), 2000)
        with mock.patch.object(bridge, "now_ms", lambda: made + 3 * DAY):
            d.on_message(t7.call("CronList", "toolu_l1"))
            d.on_message(t7.answered("toolu_l1", {"jobs": [{"id": "ab12cd34", "cron": "*/5 * * * *", "prompt": "check", "recurring": True, "nextFireAt": made + 3 * DAY + 300000},
                                                           {"id": "77777777", "cron": "0 9 * * *", "prompt": "p", "recurring": True, "nextFireAt": made + 4 * DAY}]}))
        # (One the daemon first hears of in a list was made at most thirty days before the list.)
        self.assertEqual(d.wakes.until, {"ab12cd34": until, "77777777": made + 33 * DAY})

    def test_a_time_as_the_file_writes_it(self):
        self.assertEqual([bridge.when_ms(said) for said in ("2026-11-19T16:12:46.003Z", "1970-01-01T00:00:01Z", "2026-11-19T16:12:46.5Z", "soon", None, 12)],
                         [1795104766003, 1000, 1795104766500, None, None, None])


class ACommandWhereAMessageDoesNotGo(unittest.TestCase):
    """A "!" line is run beside Claude Code and told to it. Where the folder's question
    waits, or the conversation is held somewhere else (a terminal has it, or another
    Claude Code), there is no Claude Code to tell: the line ran all the same, its row
    went into a log the pane does not show there (the question covers it, and the start
    that follows reads the conversation back over it), and nobody was told. A message
    typed in the same two states is not taken, and the answer says why: so is the line.
    It does not run; the pane puts it back into the box and says "Not run: " with the
    daemon's words (4V4)."""

    UNTRUSTED = "this folder is not trusted yet: answer the question in the pane first"

    def a_conversation(self, slot, **opts):
        self.session = "sess-%s-%d" % (slot, os.getpid())  # (this run's own: see test_daemon4)
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript(self.session, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        d = tb.a_daemon(slot, cwd=cwd, resume=self.session, **opts)
        self.ran = os.path.join(tempfile.mkdtemp(prefix="mc-test-ran-"), "ran")
        return d

    def line(self, n=1):
        return {"op": "bash", "command": "echo x > %s" % self.ran, "uuid": "sh%d" % n}

    def nothing_ran(self, d):
        self.assertFalse(tb.until(lambda: os.path.exists(self.ran) or d.shells, 0.3))
        self.assertEqual([e["d"]["type"] for e in tb.log_of(d) if e["d"].get("type") in ("bash", "bash_done")], [])

    def test_where_the_folders_question_waits_it_is_told_what_a_message_is_told_and_does_not_run(self):
        d = self.a_conversation("d8v4a", trusted=False)
        d.spawn(d.session_id)
        self.assertEqual((d.state, d.wants_trust), ("stopped", self.session))
        told = d.handle({"op": "user", "text": "hello", "uuid": "m1"})
        self.assertEqual((d.handle(self.line()), told), ({"ok": False, "error": self.UNTRUSTED},) * 2)
        self.nothing_ran(d)
        self.assertEqual((d.started, tb.notes(d, "error")), ([], []))
        # The question answered, the same line runs, and Claude Code is told of it.
        self.assertEqual(d.handle({"op": "trust", "cwd": d.cwd}), {"ok": True})
        self.assertEqual(d.handle(self.line(2)), {"ok": True})
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells))
        self.assertEqual((os.path.exists(self.ran), [m["message"]["content"][:12] for m in d.started[-1].got if m.get("type") == "user"]),
                         (True, ["<bash-input>", "<bash-stdout"]))
        # (8Q1) Both are told as text nobody typed to Claude: an "@path" word in the
        # command, or in what it printed, was read as a file to attach, with no card.
        self.assertEqual([(m.get("client_composed"), m.get("shouldQuery")) for m in d.started[-1].got if m.get("type") == "user"],
                         [(True, False)] * 2)
        # (9Q2) And as text no person typed: a keyword in it is not one of his.
        self.assertEqual([m.get("text_not_typed") for m in d.started[-1].got if m.get("type") == "user"], [True, True])

    def test_where_the_conversation_is_held_elsewhere_it_is_told_where_and_does_not_run(self):
        d = self.a_conversation("d8v4b")
        terminal = tb.a_process("claude", "--resume", self.session)
        self.addCleanup(terminal.wait)
        self.addCleanup(terminal.kill)
        self.assertIs(d.spawn(d.session_id), False)
        where = "this conversation is open in a terminal (claude, pid %d): quit Claude Code there, then send that again" % terminal.pid
        told = d.handle({"op": "user", "text": "hello", "uuid": "m1"})
        self.assertEqual((d.handle(self.line()), told), ({"ok": False, "error": where},) * 2)
        self.nothing_ran(d)
        self.assertEqual(d.started, [])
        # So where another Claude Code no terminal shows has it.
        other = self.a_conversation("d8v4c")
        headless = tb.a_process(*tb.CLAUDES, "--resume", self.session)
        self.addCleanup(headless.wait)
        self.addCleanup(headless.kill)
        self.assertIs(other.spawn(other.session_id), False)
        reply = other.handle(self.line())
        self.assertEqual((reply["ok"], "pid %d" % headless.pid in reply["error"], "still works on this conversation" in reply["error"]), (False, True, True))
        self.nothing_ran(other)

    def test_a_state_that_changed_between_the_answer_and_the_run_is_said_in_the_log(self):
        # (The answer was yes, so the box is empty: the row says what became of the line.)
        d = self.a_conversation("d8v4d", trusted=False)
        d.spawn(d.session_id)
        d.run_shell(self.line())
        self.nothing_ran(d)
        self.assertEqual([note["text"] for note in tb.notes(d, "error")], ["`!echo x > %s` was not run: %s" % (self.ran, self.UNTRUSTED)])

    def test_beside_a_claude_code_that_runs_it_runs_as_before(self):
        d = self.a_conversation("d8v4e")
        d.spawn(d.session_id)
        self.assertEqual(d.handle(self.line()), {"ok": True})
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells))
        self.assertEqual((os.path.exists(self.ran), len(d.started), tb.notes(d, "reset"), tb.notes(d, "error")), (True, 1, [], []))


if __name__ == "__main__":
    unittest.main()
