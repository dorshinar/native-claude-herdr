"""Pass 18, the tests lens' daemon half (18T20 to 18T25): what a single break of the
daemon's fixes of passes 16 to 18 left green (tools/reviews/mutations-pass18-daemon.tsv).
The code was right at each break; a test was missing, or held for another reason than
the one it names. Each test here was seen red with its row's break in mod/bridge.py (or
mod/tail.py) and green without it; the row's id stands beside the test.

Two tests were mended where they stand: test_c17 `…where_it_names_the_worktree` (f12:
it read the daemon's text, and the line stood in a comment too) and test_d18
`test_schedules_whose_numbers_and_times_are_none` (x07 to x09, x12 to x15: what the odd
word left was written anew before anything was asked). The walk's cover (18T25) is in
test_d18 `EveryOddLine`.
Run: timeout 300 python3 -m unittest discover -s test -p 'test_tests18.py' -v
"""
import json
import os
import shutil
import tempfile
import threading
import unittest
from unittest import mock

import test_bridge as tb
import test_d16 as t16
import test_d17 as d17
import test_d18 as d18

bridge = tb.bridge
LINES, RUN, SHOWN, NAN = d18.LINES, d18.RUN, d18.SHOWN, d18.NAN
not_read, brackets, shown, at_rest = d18.not_read, d18.brackets, d18.shown, d18.at_rest


def end_of(d):
    """What a start said as the history's end: (title, cost, colour)."""
    end = tb.notes(d, "history_end")[-1]
    return end["title"], end["cost"], end["color"]


class TheWordsOfASchedule(unittest.TestCase):
    """18T21: a time is a number and an id a word or a number, wherever they are asked."""

    def test_what_is_a_time_and_what_is_a_name(self):
        # (x07, x08, x09.)
        for value in (NAN, True, False, "5", "soon", [5], {"at": 5}, None):
            self.assertIsNone(bridge.a_time(value), repr(value))
        for value in (0, 5, 1.5, 1795431735357):
            self.assertEqual(bridge.a_time(value), value)
        for value in (True, False, "", ["x"], {"a": 1}, 1.5, None):
            self.assertIsNone(bridge.a_name(value), repr(value))
        for value in ("047932ed", 7):
            self.assertEqual(bridge.a_name(value), value)

    def test_a_wake_up_whose_time_is_a_word(self):
        # (x11: the wire's alone, a start gives a file's ScheduleWakeup to nobody. Kept,
        # every `status` after it added to the word.)
        for odd in ("x", NAN, True, ["x"], {"a": 1}):
            wakes = bridge.Wakes()
            wakes.schedule_said("ScheduleWakeup", {"scheduledFor": odd})
            self.assertEqual((wakes.until, wakes.scheduled), ({}, False), repr(odd))
            # One that stood is over with it: Claude Code set none.
            wakes.schedule_said("ScheduleWakeup", {"scheduledFor": bridge.now_ms() + 60000})
            self.assertTrue(wakes.scheduled)
            wakes.schedule_said("ScheduleWakeup", {"scheduledFor": odd})
            self.assertEqual((wakes.until, wakes.scheduled), ({}, False), repr(odd))
        # As the stream says it, a call and then its answer, through a daemon: its state can be said.
        d, _claude = tb.running("t18-wake")
        d.on_message({"type": "assistant", "message": {"role": "assistant", "content": [
            {"type": "tool_use", "id": "toolu_w", "name": "ScheduleWakeup", "input": {"delaySeconds": 60, "prompt": "/loop look"}}]}})
        d.on_message({"type": "user", "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_w", "content": "ok"}]},
                      "tool_use_result": {"scheduledFor": "x"}})
        self.assertEqual((d.wakes.calls, d.wakes.until, d.wakes.scheduled), ({}, {}, False))
        d18.strict(json.dumps(d.meta()))


class SaidByTheReadingThatFindsIt(d18.Conversations):
    """18T22, and the two of 18T23 on `unread`: a line that says what could not be read
    is of the moment, each of the three, and what a cut's reader raised is said once."""

    raising = d18.TheDoors.raising

    def test_a_part_and_the_whole_are_said_by_each_start_once(self):
        # (d17: known for a line of the moment by `unread` alone; NOT_READ_BACK's own
        # words still held the test of that line with the field forgotten.)
        for text in (bridge.SOME_NOT_READ_BACK, bridge.NONE_READ_BACK, bridge.NOT_READ_BACK):
            self.assertEqual(bridge.kept("b", {"type": "error", "text": text, "unread": "TypeError"})[0], bridge.OVER, text)
        for name, text in (("run_read", bridge.SOME_NOT_READ_BACK), ("read_history", bridge.NONE_READ_BACK)):
            d18.written(self.SESSION, self.cwd, LINES)
            for nth in range(4):
                d = self.daemon(slot="%s-%s" % (self.slot, name[:3]))
                with self.raising(name, TypeError):
                    self.assertTrue(d.spawn(d.session_id))
                self.assertEqual(not_read(tb.log_of(d)), [{"type": "error", "text": text, "unread": "TypeError"}], (name, nth))
                tb.put_away()
            # A start that reads it all says none of them again.
            d = self.daemon(slot="%s-%s" % (self.slot, name[:3]))
            self.assertTrue(d.spawn(d.session_id))
            self.assertEqual(not_read(tb.log_of(d)), [], name)
            tb.put_away()

    def test_what_a_cuts_reader_raised_is_not_said_by_the_next_reading(self):
        # (d19: said, and kept in mind: every log that started over said it again.)
        d18.written(self.SESSION, self.cwd, LINES)
        d = self.daemon(at="a4", at_end="a4")
        with self.raising("ends_at", AttributeError):
            self.assertTrue(d.spawn(d.session_id))
        self.assertEqual(len(not_read(tb.log_of(d))), 1)
        self.assertIsNone(d.unread)
        for _ in range(2):
            at_rest(d)
            self.assertTrue(d.log_over())
            self.assertEqual((not_read(tb.log_of(d)), brackets(tb.log_of(d))), ([], ["history_begin", "history_end"]))

    def test_the_door_forgets_what_a_cuts_reader_raised(self):
        # (d05: the cut's reader raised, and then the telling itself before it came to
        # say so: the door says its one line for both. The reading after it has none.)
        d18.written(self.SESSION, self.cwd, LINES)
        d = self.daemon(at="a4", at_end="a4")
        note, failed = d.note, []

        def noted(kind, **data):
            if kind == "history_begin" and not failed:
                failed.append(kind)
                raise RuntimeError("of the test's")
            return note(kind, **data)

        d.note = noted
        with self.raising("ends_at", AttributeError):
            self.assertTrue(d.spawn(d.session_id))
        self.assertEqual(not_read(tb.log_of(d)), [{"type": "error", "text": bridge.SOME_NOT_READ_BACK, "unread": "RuntimeError"}])
        self.assertEqual((failed, len(d.started), d.unread), (["history_begin"], 1, None))
        at_rest(d)
        self.assertTrue(d.log_over())
        self.assertEqual((not_read(tb.log_of(d)), shown(tb.log_of(d))[:len(SHOWN)]), ([], SHOWN))

    def test_a_cut_whose_reader_raised_is_still_read_from(self):
        # (y09's sense, where it lives since `cut_holds` went: a reader that raised
        # found nothing against the cut. Taken for a cut that fails, a log that
        # started over read the conversation to its file's end.)
        path = d18.written(self.SESSION, self.cwd, LINES)
        d = self.daemon(at="tn", at_end="a4")
        self.assertTrue(d.spawn(d.session_id))
        self.assertEqual((d.read_from(path), tb.flag(d.started[0].argv, "--resume-session-at")), ("tn", "tn"))
        with self.raising("picked_up", AttributeError):
            self.assertEqual((d.read_from(path), type(d.unread)), ("tn", AttributeError))
            at_rest(d)
            self.assertTrue(d.log_over())
        log = tb.log_of(d)
        self.assertEqual((shown(log)[-1], len(not_read(log))), ("tn", 1))


class BesideTheMessages(d18.Conversations):
    """18T23, 18T24: a part that raises costs that part, and nothing that is read after it."""

    raising = d18.TheDoors.raising

    def test_a_part_that_raises_leaves_the_title_the_cost_the_colour_and_the_schedules(self):
        # (d09, d12: with the part's own guard gone the door said the same one line and
        # closed what was begun, and all that the test of the parts asked held; the
        # title, the cost, the colour and the schedules went unseen.)
        for name in ("run_read", "calls_in", "agent_started", "loop_left"):
            d18.written(self.SESSION, self.cwd, LINES)
            d = self.daemon()
            with self.raising(name, TypeError):
                self.assertTrue(d.spawn(d.session_id), name)
            log = tb.log_of(d)
            self.assertEqual(not_read(log), [{"type": "error", "text": bridge.SOME_NOT_READ_BACK, "unread": "TypeError"}], name)
            self.assertEqual((d.title, d.cost, end_of(d), list(d.wakes.until)), ("t", 0.25, ("t", 0.25, "blue"), ["047932ed"]), name)
            # The line stands behind the messages and before the history's end, as the part would.
            kinds = [e["d"].get("type") for e in log if e["k"] == "b"]
            self.assertEqual(kinds[kinds.index("history_begin"):kinds.index("history_end") + 1], ["history_begin", "error", "history_end"], name)
            self.gone(d)

    def test_one_run_that_raises_costs_its_own_rows(self):
        # (d11: told from all the entries at once, the first run that raised took every run after it.)
        more = [d18.call("a9", "a4", "toolu_9", "Task", 50, prompt="p", subagent_type="x"),
                dict(d18.answer("r9", "a9", "toolu_9", 51, status="completed", taskType="local_workflow", taskId="w2", runId="wf_2")),
                d18.said("assistant", "a10", "r9", "both ran", 52)]
        path = d18.written(self.SESSION, self.cwd, LINES + more)
        with open(os.path.join(os.path.splitext(path)[0], "workflows", "wf_2.json"), "w") as f:
            json.dump(dict(RUN, taskId="w2", workflowName="the second"), f)
        runs = lambda log: [e["d"]["workflow_run"] for e in log if e["d"].get("workflow_run")]  # noqa: E731
        d = self.daemon()
        self.assertTrue(d.spawn(d.session_id))
        self.assertEqual((runs(tb.log_of(d)), not_read(tb.log_of(d))), (["wf_1", "wf_2"], []))
        self.gone(d)
        for lost, left in (("wf_1", "wf_2"), ("wf_2", "wf_1")):
            d = self.daemon()
            with self.raising("run_read", TypeError, only=lambda file: str(file).endswith(lost + ".json")):
                self.assertTrue(d.spawn(d.session_id), lost)
            log = tb.log_of(d)
            self.assertEqual((runs(log), len(not_read(log)), shown(log)[-3:]), ([left], 1, ["a9", "r9", "a10"]), lost)
            self.gone(d)

    def test_a_cost_that_is_no_number(self):
        # (d23: a word taken for the session's cost was compared at the first turn's
        # end, on the thread that reads Claude Code.) And what python reads as a number
        # and JSON has no word for (`NaN`; `1e999`, which is JSON, read as infinity):
        # written into the history's end, that line was one the pane cannot read, and
        # the pane stayed at reading.
        for raw in ('"x"', "[1]", "true", '{"a": 1}', "null", "NaN", "Infinity", "-Infinity", "1e999", "-1e999", "1" + "0" * 400, "-0.25"):
            lines = [json.dumps(line) for line in LINES]
            lines[26] = '{"type": "cost-state", "totalCostUSD": %s, "sessionId": "s"}' % raw
            path = d18.written(self.SESSION, self.cwd, LINES)
            with open(path, "w") as f:
                f.write("".join(line + "\n" for line in lines))
            d = self.daemon()
            self.assertTrue(d.spawn(d.session_id), raw)
            with open(d.log.path, encoding="utf-8") as f:
                for line in f:
                    d18.strict(line)
            self.assertEqual((d.cost, end_of(d), not_read(tb.log_of(d))), (0.0, ("t", None, "blue"), []), raw[:20])
            # A turn's end after it: counted from nothing.
            tb.answer_to(d, d.started[-1], "initialize", {})
            d.on_message({"type": "result", "subtype": "success", "total_cost_usd": 0.5, "num_turns": 1, "session_id": self.SESSION})
            self.assertEqual((d.cost, [e["d"]["turn_cost_usd"] for e in tb.log_of(d) if e["d"].get("type") == "result"]), (0.5, [0.5]), raw[:20])
            self.gone(d)
        # One that is: the file's word.
        d18.written(self.SESSION, self.cwd, LINES)
        d = self.daemon()
        self.assertTrue(d.spawn(d.session_id))
        self.assertEqual((d.cost, end_of(d)), (0.25, ("t", 0.25, "blue")))


class TheLookAtALogGrownLong(d18.Conversations):
    """18T23: `tend_log`, where the start-over itself raises (not the reading inside it)."""

    def test_a_raise_out_of_the_start_over_stays_there_and_is_not_tried_again_at_once(self):
        # (d30, d31: no test made `log_over` raise but by the reading, which it catches
        # itself. Out of the main loop's look it ended the daemon's main loop.)
        d18.written(self.SESSION, self.cwd, LINES)
        d = self.daemon()
        self.assertTrue(d.spawn(d.session_id))
        at_rest(d)
        d.log.began = d.log.size - bridge.LOG_MOST - 1
        tried, said_in_terminal = [], []
        d.say = said_in_terminal.append

        def log_over():
            tried.append(len(tried))
            raise KeyError("of the test's")

        d.log_over = log_over
        for _ in range(5):
            self.assertIsNone(d.tend_log())
        self.assertEqual(len(tried), 1)
        d.log_failed -= bridge.LOG_SHORT_S
        for _ in range(5):
            d.tend_log()
        self.assertEqual(len(tried), 2)
        self.assertEqual(len([line for line in said_in_terminal if "KeyError" in line and "could not be started over" in line]), 2, said_in_terminal)
        # The daemon's own again: it starts over. (After two that raised: twice the wait.)
        del d.log_over
        d.log_failed -= d.log_waits()
        was = d18.generation(d)
        d.tend_log()
        self.assertNotEqual(d18.generation(d), was)


class TheNetsUnderTheDoors(d18.Conversations):
    """18T25: the guards that no content of a file brings the walk of test_d18 to
    (its HELD), where no test made what they stand around raise."""

    raising = d18.TheDoors.raising

    def test_an_agent_whose_file_raises_costs_its_own_steps_and_no_line(self):
        # (`replay_agents`: each agent by itself. Out of it the raise cost the part, and a line.)
        d18.written(self.SESSION, self.cwd, LINES)
        d = self.daemon()
        with self.raising("agent_history", TypeError):
            self.assertTrue(d.spawn(d.session_id))
        log = tb.log_of(d)
        self.assertEqual((not_read(log), [e for e in log if e["k"] == "h" and e["d"].get("parent_tool_use_id")]), ([], []))
        self.assertEqual((shown(log)[:len(SHOWN)], end_of(d), any(e["d"].get("workflow_run") == "wf_1" for e in log)), (SHOWN, ("t", 0.25, "blue"), True))

    def test_the_doors_own_line_cannot_be_written_and_the_start_goes_on(self):
        # (`replay_history`: the telling raises, and then the door's own word of it does.)
        d18.written(self.SESSION, self.cwd, LINES)
        d = self.daemon()
        note, failed = d.note, []

        def noted(kind, **data):
            if kind in ("history_end", "error"):
                failed.append(kind)
                raise RuntimeError("of the test's")
            return note(kind, **data)

        d.note = noted
        self.assertTrue(d.spawn(d.session_id))
        self.assertEqual((failed, len(d.started), d.unread, shown(tb.log_of(d))[:len(SHOWN)]), (["history_end", "error"], 1, None, SHOWN))

    def test_a_log_starts_over_though_the_context_cannot_be_asked(self):
        # (`log_over`: the question after it is for the meter; Claude Code's pipe may be full.)
        d18.written(self.SESSION, self.cwd, LINES)
        d = self.daemon()
        self.assertTrue(d.spawn(d.session_id))
        at_rest(d)
        was, asked = d18.generation(d), []

        def control(request, **how):
            asked.append(request.get("subtype"))
            raise bridge.Stuck("of the test's")

        d.control = control
        self.assertTrue(d.log_over())
        self.assertEqual((asked, d18.generation(d) != was, shown(tb.log_of(d))[:len(SHOWN)]), (["get_context_usage"], True, SHOWN))

    def test_the_list_is_answered_though_the_counts_cannot_be_kept(self):
        # (`cmd_sessions`: the cache's file cannot be written, a disk that is full.)
        tb.transcript("sess-t18-kept", self.cwd, [d18.said("user", "u1", None, "the first prompt", 0), d18.said("assistant", "a1", "u1", "yes", 1)])
        wrote = []

        def cache_write(record, data):
            wrote.append(record)
            raise OSError(28, "No space left on device")

        with mock.patch.object(bridge, "cache_write", cache_write):
            rows = tb.said(bridge.cmd_sessions, {"cwd": self.cwd})["sessions"]
        self.assertEqual(([(row["id"], row["first"], row["turns"]) for row in rows], len(wrote)), ([("sess-t18-kept", "the first prompt", 1)], 1))


class NewsWhileTheWatcherLooks(unittest.TestCase):
    """18T23 (h02): the word is taken back as a nap ends, before the look, so that news
    which comes during the look ends the nap after it. Taken back after the look (or
    before the nap) that news was slept through: the second that 17D1 took out, for the
    other half of the window."""

    watched = d17.TheNewsWakesTheWatcher.watched
    from_file = d17.TheNewsWakesTheWatcher.from_file
    news = d17.TheNewsWakesTheWatcher.news

    def test_news_that_comes_during_a_look_is_not_slept_through(self):
        d, folder, clock = self.watched("t18-look")
        real, during = os.path.getsize, []

        def getsize(path):
            # The watcher's look at the session's file, once: the end of a workflow is said just then.
            if threading.current_thread() is clock.watcher and not during and path == folder + ".jsonl":
                during.append(clock.now)
                self.news(d, status="failed")
            return real(path)

        with mock.patch.object(bridge.os.path, "getsize", getsize):
            clock.advance(0.6 * bridge.FILE_NAP + 0.001)  # (the rest of its nap: it looks)
            self.assertEqual(len(during), 1)
            at = during[0]
            # It looked again at once, and naps short from there.
            self.assertEqual(clock.naps[-1], (at, bridge.NEWS_NAP))
            # The message is in the file 77 ms after the news, as seen live: the line is
            # in the log within one short nap of that.
            clock.advance(at + 0.077 - clock.now)
            with open(folder + ".jsonl", "a") as f:
                f.write(json.dumps(d17.wf.NEWS) + "\n")
            took = None
            for _ in range(200):
                if self.from_file(d):
                    took = clock.now - at
                    break
                clock.advance(0.01)
            self.assertEqual(self.from_file(d), [d17.wf.NEWS["uuid"]])
            self.assertLessEqual(took, 0.077 + bridge.NEWS_NAP + 1e-6, "the line came %.3f s after the news" % took)


class ALinkUnderAFilesName(unittest.TestCase):
    """18T24 (e04, e06, e16): a conversation's file that is a link is read where it
    leads (Claude's tools write in that folder, and a person may keep it elsewhere); a
    folder's `.git` that is one is read, and believed as any other."""

    def setUp(self):
        self.cwd = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-cwd-"))
        self.addCleanup(shutil.rmtree, self.cwd, True)
        self.addCleanup(shutil.rmtree, os.path.join(bridge.projects_root(), bridge.project_slug(self.cwd)), True)

    def linked(self, name, lines):
        """A conversation's file kept elsewhere, and a link to it under its name."""
        path = tb.transcript(name, self.cwd, lines)
        kept = os.path.join(self.cwd, name + ".kept")
        os.rename(path, kept)
        os.symlink(kept, path)
        return path

    def test_a_conversations_file_that_is_a_link_is_read_back_and_listed(self):
        lines = [d18.said("user", "u1", None, "the first prompt", 0), d18.said("assistant", "a1", "u1", "yes", 1),
                 {"type": "custom-title", "customTitle": "kept elsewhere"}, {"type": "last-prompt", "lastPrompt": "the last prompt"}]
        path = self.linked("sess-t18-link", lines)
        self.assertTrue(os.path.islink(path))
        entries, extras = bridge.read_history(path)
        self.assertEqual(([e["uuid"] for e in entries], extras["custom-title"]["customTitle"]), (["u1", "a1"], "kept elsewhere"))
        row = bridge.session_summary(path)
        self.assertEqual([row.get(k) for k in ("id", "first", "last", "title", "turns")], ["sess-t18-link", "the first prompt", "the last prompt", "kept elsewhere", 1])
        listed = tb.said(bridge.cmd_sessions, {"cwd": self.cwd})["sessions"]
        self.assertEqual([(one["id"], one.get("first"), one.get("turns")) for one in listed], [("sess-t18-link", "the first prompt", 1)])
        # And a daemon picks it up: the messages are told.
        d = tb.a_daemon("t18-link", cwd=self.cwd, resume="sess-t18-link")
        with mock.patch.object(bridge, "holder_of", lambda session: None):
            self.assertTrue(d.spawn(d.session_id))
        self.assertEqual((shown(tb.log_of(d)), d.title, not_read(tb.log_of(d))), (["u1", "a1"], "kept elsewhere", []))

    def test_a_git_that_is_a_link(self):
        # A worktree by hand whose `.git` is a link to the file git wrote (kept beside
        # it): read through the link, and the worktree's own root still, since the
        # repository names the folder's `.git` and that leads elsewhere. (e04 is
        # equivalent by this: not followed, the answer is the same root.)
        main, tree, own = d17.APipeWhereAFileIsRead.a_worktree(self)
        self.assertEqual(bridge.main_repo(tree), main)
        os.rename(os.path.join(tree, ".git"), os.path.join(tree, "git-file"))
        os.symlink("git-file", os.path.join(tree, ".git"))
        self.assertEqual(bridge.main_repo(tree), tree)
        # Another folder whose `.git` is a link to that worktree's: no worktree of the
        # repository (it does not name this folder back), whoever trusted the repository.
        other = os.path.join(self.cwd, "other")
        os.makedirs(other)
        os.symlink(os.path.join(tree, "git-file"), os.path.join(other, ".git"))
        self.assertEqual(bridge.main_repo(other), other)

    folder = d17.Pipes.folder


class ARowOfTheListOfConversations(unittest.TestCase):
    """18T24 (d54): a last prompt that is a list. Held before only as far as the walk of
    test_d18 got in its seconds: its floor gave that place one odd value, no list."""

    def test_a_last_prompt_that_is_no_word(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.addCleanup(shutil.rmtree, cwd, True)
        self.addCleanup(shutil.rmtree, os.path.join(bridge.projects_root(), bridge.project_slug(cwd)), True)
        for odd in (["x"], ["a", "b"], [], {"a": 1}, 5, True, None, d18.DEEP):
            path = tb.transcript("odd", cwd, [d18.said("user", "u1", None, "hello", 0), {"type": "last-prompt", "lastPrompt": odd}])
            self.assertEqual(bridge.session_summary(path)["last"], "", repr(odd)[:40])
            row = tb.said(bridge.cmd_sessions, {"cwd": cwd})["sessions"][0]
            self.assertEqual((row["id"], row["first"], row["last"]), ("odd", "hello", ""), repr(odd)[:40])


class TheLinesOfALongList(unittest.TestCase):
    """18T24 (g02, g10, t06): the parts a workflow's list goes into the log in, what a
    row goes by, and which of a task's lists a pane that opens is sent whole."""

    def test_a_first_row_longer_than_a_lines_part_is_the_first_part(self):
        # (g02: an empty first part went out as a line with no list, and the list as rows that changed.)
        with mock.patch.object(bridge, "LIST_LINE", 600):
            long, short = t16.A(1, note="n" * 900), t16.A(2)
            self.assertEqual(bridge.rows_in_lines([long, short]), [[long], [short]])
            self.assertEqual(bridge.rows_in_lines([long]), [[long]])
            self.assertEqual(bridge.rows_in_lines([long, long, short]), [[long], [long], [short]])
        self.assertTrue(all(part for part in bridge.rows_in_lines(d17.queued(4000))))

    def test_a_yes_or_no_is_no_rows_number(self):
        # (g10: a row the daemon names and the pane does not: store.js `rowName` takes whole numbers.)
        for index in (True, False):
            self.assertIsNone(bridge.row_named({"type": "workflow_agent", "index": index}), index)
        self.assertEqual([bridge.row_named({"type": "workflow_agent", "index": index}) for index in (0, 1)], [("workflow_agent", 0), ("workflow_agent", 1)])

    def test_of_two_lists_of_one_task_the_first_goes_out_without_its_rows(self):
        # (t06: exactly two; the tests had one, or many.)
        path = os.path.join(tempfile.mkdtemp(prefix="mc-test-t18-"), "events.jsonl")
        self.addCleanup(shutil.rmtree, os.path.dirname(path), True)
        lines = t16.a_log(path, [dict(t16.LISTED, task_id="w1", uuid="u-1"), dict(t16.LISTED, task_id="w1", uuid="u-2")])
        out, _ = tb.tail.snapshot_lines(path)
        self.assertEqual(([t16.has_list(line) for line in out], out[1]), ([False, True], lines[1]))
        was = json.loads(lines[0])
        was["d"].pop("workflow_progress")
        self.assertEqual(json.loads(out[0]), was)
        # Of two tasks, one list each: both whole.
        lines = t16.a_log(path, [dict(t16.LISTED, task_id="w1"), dict(t16.LISTED, task_id="w2")])
        self.assertEqual(tb.tail.snapshot_lines(path)[0], lines)


if __name__ == "__main__":
    unittest.main()
