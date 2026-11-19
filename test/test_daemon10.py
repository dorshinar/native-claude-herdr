"""The daemon after what the fifth pass's fixers left: a loop whose next wake-up went with
the Claude Code that had set it, said once; what else is small stands with its class.
Run: python3 -m unittest test.test_daemon10   (or: discover -s test -p 'test_daemon10.py')
"""
import json
import os
import subprocess
import tempfile
import unittest

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon4 as t4
import test_daemon7 as t7
import test_daemon8 as t8
import test_tests8 as x8

bridge = tb.bridge

MIN = 60000


def lost(d_or_lines):
    """What a log says of loops that stopped: each `loop_lost` line without its type."""
    lines = d_or_lines if isinstance(d_or_lines, list) else tb.log_of(d_or_lines)
    return [{k: v for k, v in e["d"].items() if k != "type"} for e in lines if e["k"] == "b" and e["d"].get("type") == "loop_lost"]


def read_back(d):
    """A log's lines from the last time it began the conversation anew (a daemon's start,
    a Claude Code started again) to that start, in few words: what a pane shows."""
    said = [t4.what(e) for e in tb.log_of(d)]
    said = said[max([i for i, word in enumerate(said) if word == "b reset"] or [0]):]
    return said[:said.index("b spawn") + 1]


class ALoopsWakeUpThatWentWithItsClaudeCode(unittest.TestCase):
    """A loop that paces itself (`/loop` with no interval) lives on by its next wake-up,
    which the Claude Code that set it holds: no Claude Code started on the conversation
    afterwards has it (seen with 2.1.328, see ALoopsWakeUpAfterAStart in test_daemon9b).
    So the loop is over at every restart of Claude Code and whenever it ends, and nothing
    said so: the pane showed the loop's last "Wake up … in 20m" and the person waited for
    it (5V1). The daemon knows the wake-up that is waited for; when the Claude Code that
    has it ends, it says `loop_lost` in the log, with the time the wake-up was set for
    and the command the loop comes again with (the call's `prompt`). The line is kept as a
    row is (EACH): read back behind the message it came after, once."""

    def looping(self, slot, prompt="/loop check the deploy"):
        """A conversation whose last turn set a loop's next wake-up, on the wire and in its file."""
        talk = t4.Talk(slot)
        talk.turn()
        talk.begins()
        due = bridge.now_ms() + 20 * MIN
        made = t7.call("ScheduleWakeup", "toolu_w1", delaySeconds=1200, reason="again later", prompt=prompt)
        answer = t7.answered("toolu_w1", {"scheduledFor": due, "clampedDelaySeconds": 1200, "wasClamped": False})
        last = {"type": "assistant", "uuid": "a-last", "parent_tool_use_id": None,
                "message": {"id": "msg-last", "role": "assistant", "model": "claude-x", "content": [{"type": "text", "text": "tick"}]}}
        for said in (made, answer, last):
            talk.says(said)
            talk.written(dict(said, parentUuid=talk.file[-1]["uuid"], toolUseResult=said.get("tool_use_result"), timestamp=t8.stamp(bridge.now_ms())))
        talk.ends()
        return talk, due

    def restart(self, d, **how):
        d.started[-1].working = False
        self.assertEqual(d.handle(dict({"op": "restart", "resume": True, "reason": "restart"}, **how))["ok"], True)

    def test_a_restart_says_that_the_loop_stopped_and_the_conversation_read_back_has_it_once(self):
        talk, due = self.looping("d10v1a")
        d = talk.d
        self.assertEqual((d.wakes.until, lost(d)), ({"loop": due}, []))
        self.restart(d)
        said = [t4.what(e) for e in talk.lines()]
        # As Claude Code ended, …
        self.assertEqual(said[said.index("b exit"):][:3], ["b exit", "b loop_lost", "b reset"])
        self.assertEqual(lost(d)[0], {"due": due, "prompt": "/loop check the deploy"})
        # … and in the conversation read back: behind the message it came after.
        back = read_back(d)
        self.assertEqual(back[back.index("h assistant a-last"):], ["h assistant a-last", "c result success", "b loop_lost", "b history_end", "b spawn"])
        self.assertEqual((d.wakes.until, d.wakes.scheduled), ({}, False))
        # Started once more, with nothing said since: the same line, not a second one.
        self.restart(d)
        self.assertEqual([word for word in read_back(d) if word == "b loop_lost"], ["b loop_lost"])
        self.assertEqual(len(lost(d)), 3)  # (as it was said, and read back twice)

    def test_so_does_a_claude_code_that_ends_by_itself_and_the_daemon_holds_nothing_for_the_loop_any_more(self):
        talk, due = self.looping("d10v1b")
        d = talk.d
        self.assertEqual((d.wakes.scheduled, d.rests()), (True, False))
        d.started[-1].end(1)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        self.assertEqual((lost(d), d.wakes.until, d.wakes.scheduled, d.meta()["scheduled"], d.rests()),
                         ([{"due": due, "prompt": "/loop check the deploy"}], {}, False, False, True))
        said = [t4.what(e) for e in talk.lines()]
        self.assertEqual(said[-2:], ["b exit", "b loop_lost"])
        # The next message wakes Claude Code: the line is read back, and not said anew.
        self.assertTrue(d.wake())
        back = read_back(d)
        self.assertEqual((back.count("b loop_lost"), back.index("b loop_lost") < back.index("b history_end")), (1, True))

    def test_a_daemon_that_is_stopped_says_it_before_its_own_last_word(self):
        # (/exit, a day unread, a newer build once the loop's time has passed: the
        # conversation sleeps, and its pane says why the loop will not wake it.)
        with tb.Served("d10v1s") as d:
            due = bridge.now_ms() + 20 * MIN
            d.on_message(t7.call("ScheduleWakeup", "toolu_w1", delaySeconds=1200, prompt="/loop check"))
            d.on_message(t7.answered("toolu_w1", {"scheduledFor": due, "clampedDelaySeconds": 1200}))
            self.assertEqual(bridge.talk("d10v1s", {"op": "stop", "wait": True}, timeout=20)["ok"], True)
        self.assertEqual((tb.kinds(d)[-3:], lost(d)), (["exit", "loop_lost", "bridge_exit"], [{"due": due, "prompt": "/loop check"}]))

    def test_the_daemon_that_comes_next_reads_it_from_the_log_and_does_not_say_it_anew(self):
        talk, due = self.looping("d10v1c")
        self.restart(talk.d)
        talk.d.lock.close()
        d = tb.a_daemon(talk.d.slot, cwd=talk.d.cwd, resume=talk.session)
        d.spawn(d.session_id)
        back = read_back(d)
        self.assertEqual(back[back.index("h assistant a-last"):], ["h assistant a-last", "c result success", "b loop_lost", "b history_end", "b spawn"])
        self.assertEqual(lost(d), [{"due": due, "prompt": "/loop check the deploy"}])

    def test_a_loop_begun_again_and_lost_again_is_said_again(self):
        # (The line of the first one stands in the conversation: it is no word on the second.)
        talk, due = self.looping("d10v1i")
        d = talk.d
        self.restart(d)
        later = due + 10 * MIN
        made = t7.call("ScheduleWakeup", "toolu_w2", delaySeconds=1800, prompt="/loop check the deploy")
        answer = t7.answered("toolu_w2", {"scheduledFor": later, "clampedDelaySeconds": 1800, "wasClamped": False})
        for said in (made, answer):
            talk.says(said)
            talk.written(dict(said, parentUuid=talk.file[-1]["uuid"], toolUseResult=said.get("tool_use_result"), timestamp=t8.stamp(bridge.now_ms())))
        # The daemon is killed: it says nothing, and the next one reads the file.
        d.lock.close()
        d = tb.a_daemon(d.slot, cwd=d.cwd, resume=talk.session)
        d.spawn(d.session_id)
        back = read_back(d)
        self.assertEqual(back[back.index("h assistant a-last"):],
                         ["h assistant a-last", "c result success", "b loop_lost", "h assistant c-toolu_w2", "h user r-toolu_w2", "b history_end", "b loop_lost", "b spawn"])
        self.assertEqual([one["due"] for one in lost(d)], [due, later])

    def test_a_loop_that_was_ended_or_whose_wake_up_came_leaves_nothing_to_say(self):
        for name, more in (
                ("ended", [t7.call("ScheduleWakeup", "toolu_w2", stop=True),
                           t7.answered("toolu_w2", {"scheduledFor": 0, "clampedDelaySeconds": 0, "wasClamped": False, "stopped": True})]),
                ("its wake-up came, and the turn set no other", None),
                ("its wake-up was cancelled", [t7.call("CronDelete", "toolu_d1", id="1c1c1c1c"), t7.answered("toolu_d1", {"id": "1c1c1c1c", "endedLoopWakeup": True})])):
            talk, due = self.looping("d10v1d%d" % len(tb.MADE))
            d = talk.d
            talk.says(*(more or [t7.woke("loop_wakeup", scheduled_for=due)]))
            d.started[-1].end(0)
            self.assertTrue(tb.until(lambda: d.state == "exited"), name)
            self.assertEqual(lost(d), [], name)
        # Nor does a Claude Code that never had a loop, or has a schedule alone.
        d, claude = tb.running("d10v1e")
        d.on_message(t7.call("CronCreate", "toolu_c1", cron="*/5 * * * *", prompt="check"))
        d.on_message(t7.answered("toolu_c1", {"id": "ab12cd34", "humanSchedule": "every 5 minutes", "recurring": True}))
        claude.end(0)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        self.assertEqual((lost(d), sorted(d.wakes.until)), ([], ["ab12cd34"]))

    def test_the_command_is_the_last_calls_and_a_new_claude_code_knows_none(self):
        talk, due = self.looping("d10v1f")
        d = talk.d
        self.assertEqual(d.wakes.loop_prompt, "/loop check the deploy")
        self.restart(d)
        self.assertIsNone(d.wakes.loop_prompt)
        # A call that names no command (or something that is no text): none is said.
        later = bridge.now_ms() + 5 * MIN
        d.on_message(t7.call("ScheduleWakeup", "toolu_w5", delaySeconds=300, prompt=["no", "text"]))
        d.on_message(t7.answered("toolu_w5", {"scheduledFor": later, "clampedDelaySeconds": 300}))
        d.started[-1].end(0)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        self.assertEqual(lost(d)[-1], {"due": later, "prompt": None})
        # (Whatever a call's block holds, on the wire or in a file: none is no error.)
        self.assertEqual([bridge.loop_command(block) for block in ({}, {"input": None}, {"input": ["/loop x"]}, {"input": {}}, {"input": {"prompt": ""}},
                                                                    {"input": {"prompt": 5}}, {"input": {"prompt": "/loop x"}})], [None] * 6 + ["/loop x"])

    def test_the_wake_up_listed_among_the_schedules_is_still_the_loops(self):
        # (2.1.328: the answer to CronList has the loop's next wake-up as a job under a
        # number of its own, with the time it is set for. The list is all that stands, and
        # the daemon took it for that: it no longer knew the wake-up for a loop's, and its
        # end with Claude Code said nothing.)
        talk, due = self.looping("d10v1j")
        d = talk.d
        mine = {"id": "047932ed", "cron": "2 21 * * *", "humanSchedule": "Every day at 9:02 PM", "prompt": "/loop check the deploy", "durable": False, "nextFireAt": due}
        other = {"id": "0a0a0a0a", "cron": "30 14 28 2 *", "humanSchedule": "Feb 28 at 2:30pm", "prompt": "remind me", "durable": False, "nextFireAt": due + 5 * MIN}
        talk.says(t7.call("CronList", "toolu_l1"), t7.answered("toolu_l1", {"jobs": [other, mine]}))
        self.assertEqual((d.wakes.until, d.wakes.scheduled), ({"loop": due, "0a0a0a0a": due + 5 * MIN}, True))
        # Its wake-up comes: nothing of it holds the daemon after that.
        talk.says(t7.woke("loop_wakeup", scheduled_for=due))
        self.assertEqual(d.wakes.until, {"0a0a0a0a": due + 5 * MIN})
        # Set again, listed again, and Claude Code ends: the loop's end is said.
        talk.says(t7.call("ScheduleWakeup", "toolu_w7", delaySeconds=1200, prompt="/loop check the deploy"),
                  t7.answered("toolu_w7", {"scheduledFor": due + 20 * MIN}),
                  t7.call("CronList", "toolu_l2"), t7.answered("toolu_l2", {"jobs": [dict(mine, nextFireAt=due + 20 * MIN)]}))
        self.assertEqual(d.wakes.until, {"loop": due + 20 * MIN})
        d.started[-1].end(0)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        self.assertEqual(lost(d), [{"due": due + 20 * MIN, "prompt": "/loop check the deploy"}])

    def test_a_list_without_the_loops_wake_up_or_with_a_schedule_at_the_same_time_leaves_no_loop(self):
        for name, jobs, left in (("not listed: it is gone", [], {}),
                                 ("another time", [{"id": "aa", "nextFireAt": 5}], {"aa": 5}),
                                 ("one that comes again at that time", None, None)):
            talk, due = self.looping("d10v1k%d" % len(tb.MADE))
            d = talk.d
            if jobs is None:
                jobs, left = [{"id": "bb", "recurring": True, "nextFireAt": due}], ["bb"]
            talk.says(t7.call("CronList", "toolu_l1"), t7.answered("toolu_l1", {"jobs": jobs}))
            self.assertEqual(d.wakes.until if isinstance(left, dict) else sorted(d.wakes.until), left, name)
        # With no loop at all, a schedule that names no time is a schedule; what is no schedule is passed over.
        d, _ = tb.running("d10v1l")
        d.on_message(t7.call("CronList", "toolu_l1"))
        d.on_message(t7.answered("toolu_l1", {"jobs": [{"id": "cc", "cron": "0 9 * * *"}, {"cron": "no number"}, "no job", {"id": "dd", "nextFireAt": 7}]}))
        self.assertEqual((sorted(d.wakes.until), d.wakes.until["dd"]), (["cc", "dd"], 7))

    def test_a_log_that_starts_over_under_the_claude_code_that_runs_says_nothing(self):
        talk, due = self.looping("d10v1g")
        d = talk.d
        with t4.quiet():
            self.assertTrue(d.log_over())
        self.assertEqual((lost(d), d.wakes.until), ([], {"loop": due}))

    def test_a_conversation_gone_back_to_before_the_note_has_it_behind_its_last_message(self):
        # (The line stands behind the message it came after, and that one is no longer
        # of the conversation: the wake-up is, so the start says it where it now ends.)
        talk, due = self.looping("d10v1h")
        d = talk.d
        self.restart(d)
        d.started[-1].working = False
        self.assertTrue(d.start_over(d.session_id, "rewind", at="r-toolu_w1"))
        back = read_back(d)
        self.assertEqual(back[back.index("b history_begin") + 1:], ["h user u1", "h assistant a1", "c result success", "h user u2",
                                                                     "h assistant c-toolu_w1", "h user r-toolu_w1", "b history_end", "b loop_lost", "b spawn"])
        # Gone back to before the loop began: no loop of this conversation stopped.
        d.started[-1].working = False
        self.assertTrue(d.start_over(d.session_id, "rewind", at="a1"))
        self.assertNotIn("b loop_lost", read_back(d))

    def test_the_table_keeps_it_as_a_row_behind_its_message(self):
        self.assertEqual(bridge.kept("b", {"type": "loop_lost", "due": 1}), (bridge.EACH, "b loop_lost"))


class ALoopsWakeUpTheFileLeavesSet(unittest.TestCase):
    """A daemon that was killed (the machine restarted, its memory guard) says nothing as
    it goes, and a conversation may come from a terminal or another pane. So a start on
    a conversation reads from its file whether a loop's wake-up was still set where the
    file ends (the answers of the schedule calls, in order: see loop_left), and says
    `loop_lost` behind the last message: unless the log the daemon before left has said it
    there already, or the conversation went on past the wake-up's time (it was lost at an
    earlier end, which said it or is long ago) (5V1)."""

    def picked_up(self, slot, kept, **opts):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-" + slot, cwd, kept.entries)
        d = tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot, **opts)
        d.spawn(d.session_id)
        return d

    def after(self, kept, role, uuid, at):
        """One more message in the file, written at that time."""
        return kept.add(dict(tb.said_by(role, uuid, None), timestamp=t8.stamp(at)))

    def test_a_start_says_that_the_loop_stopped_behind_the_conversations_last_message(self):
        now = bridge.now_ms()
        kept = t8.Kept().call("toolu_w1", "ScheduleWakeup", {"scheduledFor": now + 20 * MIN, "clampedDelaySeconds": 1200}, now - MIN, prompt="/loop check")
        d = self.picked_up("d10v1m", self.after(kept, "assistant", "a9", now - MIN))
        self.assertEqual(read_back(d)[-4:], ["h assistant a9", "b history_end", "b loop_lost", "b spawn"])
        self.assertEqual(lost(d), [{"due": now + 20 * MIN, "prompt": "/loop check"}])
        self.assertEqual([(uuid, line["type"]) for uuid, line, _ in d.turns], [("a9", "loop_lost")])
        # (And as before: the wake-up holds nothing in the daemon.)
        self.assertEqual((d.wakes.until, d.wakes.scheduled), ({}, False))
        # The daemon after it reads the line from this log: behind its message, not anew.
        d.lock.close()
        d = tb.a_daemon("d10v1m", cwd=d.cwd, resume="sess-d10v1m")
        d.spawn(d.session_id)
        self.assertEqual(read_back(d)[-4:], ["h assistant a9", "b loop_lost", "b history_end", "b spawn"])

    def test_what_the_file_says_last_of_the_loop_decides(self):
        now = bridge.now_ms()
        set_ = {"scheduledFor": now + 20 * MIN, "clampedDelaySeconds": 1200}
        loop = lambda: t8.Kept().call("toolu_w1", "ScheduleWakeup", set_, now - 2 * MIN, prompt="/loop check")  # noqa: E731
        for name, kept, said in (
                ("ended", loop().call("toolu_w2", "ScheduleWakeup", {"scheduledFor": 0, "stopped": True}, now - MIN, stop=True), []),
                ("no time was set", loop().call("toolu_w2", "ScheduleWakeup", {"scheduledFor": 0}, now - MIN), []),
                ("the wake-up came", loop().woke("loop_wakeup", now - MIN), []),
                ("the wake-up was cancelled", loop().call("toolu_d1", "CronDelete", {"id": "1c1c1c1c", "endedLoopWakeup": True}, now - MIN), []),
                ("another schedule was cancelled", loop().call("toolu_d1", "CronDelete", {"id": "ffffffff"}, now - MIN), [now + 20 * MIN]),
                ("a schedule was made beside it", loop().call("toolu_c1", "CronCreate", t8.every("aa"), now - MIN), [now + 20 * MIN]),
                ("a call that failed", loop().call("toolu_w2", "ScheduleWakeup", "Error: refused", now - MIN), [now + 20 * MIN]),
                ("set again by the turn a wake-up began", loop().woke("loop_wakeup", now - MIN)
                 .call("toolu_w2", "ScheduleWakeup", {"scheduledFor": now + 30 * MIN}, now - MIN, prompt="/loop check"), [now + 30 * MIN]),
                ("no loop at all", t8.Kept().call("toolu_c1", "CronCreate", t8.every("aa"), now - MIN), [])):
            d = self.picked_up("d10v1n%d" % len(tb.MADE), kept)
            self.assertEqual([one["due"] for one in lost(d)], said, name)

    def test_a_conversation_that_went_on_past_the_wake_ups_time_is_told_nothing(self):
        now = bridge.now_ms()
        late = bridge.WAKE_LATE_S * 1000
        for name, written, said in (("a little after it: it may yet have come", now - 60 * MIN + late - 1000, 1),
                                    ("long after it", now - 60 * MIN + late + 1000, 0)):
            kept = t8.Kept().call("toolu_w1", "ScheduleWakeup", {"scheduledFor": now - 60 * MIN}, now - 80 * MIN, prompt="/loop check")
            d = self.picked_up("d10v1o%d" % len(tb.MADE), self.after(kept, "assistant", "a9", written))
            self.assertEqual(len(lost(d)), said, name)

    def test_a_last_message_that_names_no_time_is_not_taken_for_a_later_one(self):
        # (Nothing says that the conversation went on past the wake-up: the loop's end is said.)
        now = bridge.now_ms()
        kept = t8.Kept().call("toolu_w1", "ScheduleWakeup", {"scheduledFor": now - 60 * MIN}, now - 80 * MIN, prompt="/loop check").said(1)
        self.assertEqual([one["due"] for one in lost(self.picked_up("d10v1q", kept))], [now - 60 * MIN])

    def test_a_start_on_no_conversation_reads_no_file(self):
        d, _ = tb.running("d10v1p")
        self.assertEqual(lost(d), [])

    def test_what_one_more_word_of_the_file_leaves_of_the_wake_up(self):
        left = bridge.loop_left
        had = (5, "/loop a")
        self.assertEqual([left(had, "ScheduleWakeup", {"scheduledFor": 7}, "/loop b"), left(None, "ScheduleWakeup", {"scheduledFor": 7}, None),
                          left(had, "ScheduleWakeup", {"scheduledFor": 7, "stopped": True}, "/loop b"), left(had, "ScheduleWakeup", {}, "/loop b"),
                          left(had, "ScheduleWakeup", "Error", "/loop b"), left(had, "woke", None, None),
                          left(had, "CronDelete", {"id": "x", "endedLoopWakeup": True}, None), left(had, "CronDelete", {"id": "x"}, None),
                          left(had, "CronDelete", "Error", None), left(had, "CronCreate", {"id": "x", "scheduledFor": 9, "endedLoopWakeup": True}, "p"),
                          left(had, "CronList", {"jobs": []}, None)],
                         [(7, "/loop b"), (7, None), None, None, had, None, None, had, had, had, had])


def marked(n, mark="MIDDLE"):
    """A text of n characters with a word in its middle that a cut there would take out."""
    half = (n - len(mark)) // 2
    return "a" * half + mark + "z" * (n - half - len(mark))


class TheWordsOfAMessageAreWholeInTheLog(unittest.TestCase):
    """Every string of a log line is cut in its middle past a length (60,000 characters as
    it is said, 16,000 read back), for what tools are given and answer. It took the
    words of messages too, and the rows take the log's copy for the text. After 5B1 a
    message read back kept 60,000, and three things were still cut where the person
    looks (5B6): his own message's row past 60,000 characters as he sent it; an
    answer past 60,000 in any pane that had not seen it written piece by piece; a
    message a Stop gave back, in a pane that had not sent it. All three are the log's
    copy of what the person or Claude wrote in a message: that is kept whole now, as
    it is said and as it is read back, up to half a million characters (more than
    Claude writes in one answer; a line of the log stays far below what one read of it
    carries). What a tool was given and what it answered are cut as before."""

    HUGE = marked(bridge.BIG + 25000)

    def logged(self, d, kind, uuid):
        return [e["d"] for e in tb.log_of(d) if e["k"] == kind and e["d"].get("uuid") == uuid][-1]

    def test_the_persons_message_is_whole_in_the_line_that_says_it_was_sent(self):
        # (The row of a message is made from this line, and so is what waits behind a
        # turn and goes back to the box when a Stop gives it back.)
        d, claude = tb.running("d10b6a")
        self.assertEqual(d.handle({"op": "user", "text": self.HUGE, "uuid": "u1"}), {"ok": True})
        self.assertEqual(self.logged(d, "u", "u1")["text"], self.HUGE)
        # (Claude Code was given all of it before, too.)
        self.assertEqual([m["message"]["content"][-1]["text"] for m in claude.got if m.get("type") == "user"], [self.HUGE])

    def test_what_claude_code_says_of_it_and_claudes_answer_are_whole_as_they_are_said(self):
        d, _ = tb.running("d10b6b")
        d.on_message({"type": "user", "uuid": "u1", "parent_tool_use_id": None, "isReplay": True,
                      "message": {"role": "user", "content": [{"type": "text", "text": self.HUGE}]}})
        d.on_message({"type": "user", "uuid": "u2", "parent_tool_use_id": None, "isReplay": True, "message": {"role": "user", "content": self.HUGE}})
        d.on_message({"type": "assistant", "uuid": "a1", "parent_tool_use_id": None,
                      "message": {"id": "msg_1", "role": "assistant", "model": "claude-x", "content": [{"type": "text", "text": self.HUGE}]}})
        self.assertEqual([self.logged(d, "c", "u1")["message"]["content"][0]["text"], self.logged(d, "c", "u2")["message"]["content"],
                          self.logged(d, "c", "a1")["message"]["content"][0]["text"]], [self.HUGE] * 3)

    def test_what_a_tool_was_given_and_answered_and_what_claude_thought_are_cut_as_they_were(self):
        d, _ = tb.running("d10b6c")
        d.on_message({"type": "assistant", "uuid": "a1", "parent_tool_use_id": None,
                      "message": {"id": "msg_1", "role": "assistant", "model": "claude-x",
                                  "content": [{"type": "thinking", "thinking": self.HUGE, "signature": "s"},
                                              {"type": "tool_use", "id": "toolu_1", "name": "Write", "input": {"file_path": "/x/a", "content": self.HUGE}}]}})
        d.on_message({"type": "user", "uuid": "r1", "parent_tool_use_id": None, "tool_use_result": {"stdout": self.HUGE},
                      "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_1", "content": self.HUGE},
                                                              {"type": "tool_result", "tool_use_id": "toolu_2", "content": [{"type": "text", "text": self.HUGE}]}]}})
        d.on_message({"type": "result", "subtype": "success", "uuid": "res1", "num_turns": 1, "result": self.HUGE})
        # A part of a message that is no text of its own, and a line that is no message of theirs.
        d.on_message({"type": "user", "uuid": "u9", "parent_tool_use_id": None,
                      "message": {"role": "user", "content": [{"type": "search_result", "text": self.HUGE}]}})
        d.on_message({"type": "tool_progress", "uuid": "p1", "message": {"content": self.HUGE}})
        cut = bridge.shrink(self.HUGE)
        self.assertEqual(len(cut), bridge.BIG + len("\n… [25000 characters cut] …\n"))
        said, answered = self.logged(d, "c", "a1")["message"]["content"], self.logged(d, "c", "r1")
        self.assertEqual([said[0]["thinking"], said[1]["input"]["content"], answered["message"]["content"][0]["content"],
                          answered["message"]["content"][1]["content"][0]["text"], answered["tool_use_result"]["stdout"],
                          self.logged(d, "c", "res1")["result"], self.logged(d, "c", "u9")["message"]["content"][0]["text"],
                          self.logged(d, "c", "p1")["message"]["content"]], [cut] * 8)

    def test_past_half_a_million_characters_the_words_are_cut_and_the_line_in_them_says_how_many_went(self):
        self.assertEqual(bridge.WORDS, 500000)
        whole, more = bridge.Said(marked(bridge.WORDS)), bridge.Said(marked(bridge.WORDS + 4000))
        self.assertEqual((bridge.shrink(whole), bridge.shrink(whole, None, 16000)), (whole, whole))
        for limit in (bridge.BIG, 16000):
            cut = bridge.shrink(more, None, limit)
            self.assertEqual((len(cut), "MIDDLE" in cut, "\n… [4000 characters cut] …\n" in cut), (bridge.WORDS + len("\n… [4000 characters cut] …\n"), False, True))
        # A line of the log with such a message in it, written in letters of three bytes
        # each, is under what one read of the log brings (tail.py: 4 MiB and one line, of 8 MiB).
        line = bridge.Log.line(t4.Talk("d10b6d").d.log, "u", {"type": "user", "uuid": "u1", "text": bridge.Said("\u4e2d" * (bridge.WORDS + 4000))})
        self.assertLess(len(line), 2 * 1024 * 1024)


class APictureAToolReadIsInTheLogOnce(unittest.TestCase):
    """Claude Code says a picture that a tool read twice in the answer's line (2.1.328):
    as the image Claude is given, and as what the tool gave (`file.base64`). The first
    is moved out into a file beside the log, which the pane shows. Nothing reads the
    second, and it stayed in the conversation's own lines: cut as any long string,
    60,000 letters of it in the line as it is said and 16,000 read back, for each
    picture (5V2). It is emptied, as it is where an agent's file is read (pictures_out)."""

    DATA = "QUJD" * 50000  # 200,000 letters of base64

    def answer(self, key):
        return {"type": "user", "uuid": "r1", "parent_tool_use_id": None,
                key: {"type": "image", "file": {"base64": self.DATA, "type": "image/png", "originalSize": 150000, "dimensions": {"originalWidth": 1280}}},
                "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_1", "content": [
                    {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": self.DATA}}]}]}}

    def test_as_it_is_said_and_as_it_is_read_back(self):
        d, _ = tb.running("d10v2a")
        d.on_message(self.answer("tool_use_result"))
        said = [e["d"] for e in tb.log_of(d) if e["d"].get("uuid") == "r1"][0]
        self.assertEqual(said["tool_use_result"], {"type": "image", "file": {"base64": "", "type": "image/png", "originalSize": 150000, "dimensions": {"originalWidth": 1280}}})
        # (The image itself as before: in a file beside the log, the line says where.)
        source = said["message"]["content"][0]["content"][0]["source"]
        self.assertEqual((source["data"], source["bytes"], os.path.getsize(source["path"])), ("", 150000, 150000))
        self.assertLess(len(json.dumps(said)), 1000)
        # Read back from the session's file.
        entries = [tb.said_by("user", "u1", None), dict(self.answer("toolUseResult"), parentUuid="u1", sessionId="s")]
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-d10v2b", cwd, entries)
        back = tb.a_daemon("d10v2b", cwd=cwd, resume="sess-d10v2b")
        back.spawn(back.session_id)
        read = [e["d"] for e in tb.log_of(back) if e["k"] == "h" and e["d"].get("uuid") == "r1"][0]
        self.assertEqual((read["toolUseResult"]["file"]["base64"], read["toolUseResult"]["file"]["originalSize"], len(json.dumps(read)) < 1000), ("", 150000, True))

    def test_only_what_a_tool_gave_and_only_such_bytes(self):
        shrink = bridge.shrink
        # What a tool gave that has no such copy is cut as any string is.
        for given in ({"stdout": self.DATA}, {"file": {"content": self.DATA}}, {"file": {"base64": ["no", "text"]}}, {"file": "a.png"}, "said in words", None):
            self.assertEqual(shrink({"tool_use_result": given}), {"tool_use_result": shrink(given)}, given)
        self.assertEqual(shrink({"tool_use_result": {"file": {"base64": self.DATA, "type": "application/pdf"}}}),
                         {"tool_use_result": {"file": {"base64": "", "type": "application/pdf"}}})
        # The same shape in what a call was given is the call's own: an answer to its card
        # is made whole again from the cut copy (uncut), and nothing could bring back bytes that were emptied.
        asked = {"input": {"file": {"base64": self.DATA}, "toolUseResult": "a word"}}
        self.assertEqual(bridge.uncut(shrink(asked), asked), asked)
        self.assertIn("characters cut", shrink(asked)["input"]["file"]["base64"])


class APictureThatCannotBeRead(unittest.TestCase):
    """A picture's bytes are kept in a file beside the log, named by how its text begins.
    The file was opened before the text was decoded: text that is no base64 left an
    empty file there, and the next line with the same text was told that file as the
    picture's (5V2). Nothing is written for bytes that cannot be decoded, or decode to
    none: the line then says the size alone."""

    def test_it_leaves_no_file_and_is_never_said_to_have_one(self):
        blobs = os.path.join(tempfile.mkdtemp(prefix="mc-test-blobs-"), "blobs")
        for data in ("A" * 4001, "QUJD" * 1000 + "Q", b"QUJD" * 1000 + b"Q", "====", "@@@@" * 500, ""):
            for _again in (1, 2):
                self.assertIsNone(bridge.blob_of(data, "image/png", blobs), data[:8])
            self.assertEqual(os.listdir(blobs) if os.path.isdir(blobs) else [], [], data[:8])
        # In a line of the log: its size, and no file.
        shown = bridge.shrink({"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "A" * 4001}}, blobs)
        self.assertEqual(shown["source"], {"type": "base64", "media_type": "image/png", "data": "", "bytes": 3000})
        # One that can be read is kept as before, once.
        path = bridge.blob_of("QUJD" * 1000, "image/png", blobs)
        with open(path, "rb") as f:
            self.assertEqual(f.read(), b"ABC" * 1000)
        self.assertEqual((bridge.blob_of("QUJD" * 1000, "image/png", blobs), os.listdir(blobs)), (path, [os.path.basename(path)]))


class ClaudeCodeStartedByItsVersionsFile(unittest.TestCase):
    """Claude Code is known by its program's name, `claude`. As its own installer lays it
    out that name is a link to a file named by the version (…/claude/versions/2.1.328),
    and a Claude Code started by that file itself (it starts itself so: its background
    host, a new version taking over) is named "2.1.328". The check of who may drive a
    pane caught such a one through its parents; the look for who holds a conversation
    did not, and a second Claude Code was started on the same session file (5Z2)."""

    def test_the_file_of_a_version_is_claude_code(self):
        for line, known in ((["/home/someone/.local/share/claude/versions/2.1.328", "--resume", "S"], True),
                            (["/opt/claude/versions/2.2.0-beta.1"], True),
                            (["node", "/home/someone/.local/share/claude/versions/2.1.328", "--resume", "S"], True),
                            # Not a folder of that name anywhere else in the path, nor a file beside it.
                            (["/home/someone/claude/versions/2.1.328/bin/vim", "--resume", "S"], False),
                            (["/home/someone/versions/2.1.328", "--resume", "S"], False),
                            (["/home/someone/claude/2.1.328"], False),
                            (["/home/someone/claude/bin/2.1.328"], False),
                            (["/home/someone/.local/share/claude/versions"], False),
                            (["/home/someone/myclaude/versions/2.1.328"], False),
                            (["versions/2.1.328"], False),
                            (["hc", "run", "--", "/home/someone/.local/share/claude/versions/2.1.328", "--resume", "S"], False)):
            self.assertEqual(bridge.runs_claude(line), known, line)

    def test_one_that_has_the_conversation_open_holds_it(self):
        session = "sess-d10z2-%d" % os.getpid()
        self.assertIsNone(bridge.holder_of(session))
        script = os.path.join(tempfile.mkdtemp(prefix="mc-test-bin-"), "claude", "versions", "2.1.328")
        os.makedirs(os.path.dirname(script))
        with open(script, "w") as f:
            f.write("import time\ntime.sleep(60)\n")
        run = tb.a_process("--resume", session, script=script)
        self.addCleanup(run.wait)
        self.addCleanup(run.kill)
        self.assertEqual((bridge.holder_of(session) or (None,))[0], run.pid)
        # Nothing is started beside it: said as a conversation that is open in a terminal.
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript(session, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        d = tb.a_daemon("d10z2a", cwd=cwd, resume=session)
        self.assertFalse(d.spawn(d.session_id))
        self.assertEqual((d.started, d.held_by, [note["pid"] for note in tb.notes(d, "handed_off")]), ([], "terminal", [run.pid]))


class TheToolThatShowsALog(unittest.TestCase):
    """`tools/b show <slot>` prints a slot's log, a short line for each. It read
    ~/.local/state whatever XDG_STATE_HOME said, where the daemon, the sender and the
    reader all keep their state under the folder that names (5Z3): with the state moved,
    it showed no log, or another's."""

    def shown(self, state, home, *argv):
        env = {"PATH": os.environ.get("PATH", ""), "HOME": home}
        if state is not None:
            env["XDG_STATE_HOME"] = state
        return subprocess.run(["sh", os.path.join(tb.HERE, "..", "tools", "b"), "show", *argv], env=env, capture_output=True, text=True, timeout=30,
                              cwd=tempfile.gettempdir())

    def a_log(self, root, slot, kinds):
        folder = os.path.join(root, "my-claude", "slots", slot)
        os.makedirs(folder)
        with open(os.path.join(folder, "events.jsonl"), "w") as f:
            for n, kind in enumerate(kinds, 1):
                f.write(json.dumps({"s": n, "t": 1, "k": "b", "d": {"type": kind}}) + "\n")

    def test_it_reads_the_log_where_the_state_is_kept(self):
        home, state = tempfile.mkdtemp(prefix="mc-test-home-"), tempfile.mkdtemp(prefix="mc-test-state-")
        self.a_log(state, "d10z3a", ["bridge", "spawn", "exit"])
        self.a_log(os.path.join(home, ".local", "state"), "d10z3a", ["untrusted"])
        self.a_log(os.path.join(home, ".local", "state"), "d10z3b", ["bridge", "reaped"])
        ran = self.shown(state, home, "d10z3a")
        self.assertEqual((ran.returncode, [line.split()[:3] for line in ran.stdout.splitlines()], ran.stderr),
                         (0, [["1", "b", "bridge"], ["2", "b", "spawn"], ["3", "b", "exit"]], ""))
        # From a line's number on.
        self.assertEqual([line.split()[:3] for line in self.shown(state, home, "d10z3a", "3").stdout.splitlines()], [["3", "b", "exit"]])
        # With no such folder named (or an empty name): under the home folder, as before.
        for unset in (None, ""):
            self.assertEqual([line.split()[2] for line in self.shown(unset, home, "d10z3b").stdout.splitlines()], ["bridge", "reaped"])


IN_A_SESSION_OF_ITS_OWN = "import os\nos.setsid()\n" + tb.CONNECT


class TheSessionDecidesWhoseACallerIs(unittest.TestCase):
    """The last rule of who may drive a pane: a caller that no rule about its parents
    caught is Claude Code's when it is in Claude Code's session. The rule went on "or
    in its process group", and a group is of one session: whoever is in Claude Code's
    group is in its session, so that half never decided anything (5E2). It is gone.
    What decides, for each way a command can leave something behind:"""

    setUp = tb.WhoIsCalling.setUp
    tearDown = tb.WhoIsCalling.tearDown
    caller = tb.WhoIsCalling.caller
    left_by = x8.ACallerInClaudeCodesOwnSession.left_by

    def test_in_claude_codes_session_it_is_refused_whatever_its_group_and_outside_it_passes(self):
        for name, script, in_session, in_group in (("as it was left", tb.CONNECT, True, True),
                                                   ("in a group of its own", x8.IN_A_GROUP_OF_ITS_OWN, True, False),
                                                   ("in a session of its own", IN_A_SESSION_OF_ITS_OWN, False, False)):
            conn, pid = self.left_by(script)
            claude = self.d.proc.pid
            self.assertEqual((os.getsid(pid) == os.getsid(claude), os.getpgid(pid) == os.getpgid(claude)), (in_session, in_group), name)
            self.assertEqual(self.d.from_claude(conn), in_session, name)


if __name__ == "__main__":
    unittest.main()
