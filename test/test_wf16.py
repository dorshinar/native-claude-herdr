"""FB3, on a real run (Claude Code 2.1.330, three agents in two phases; the pane's log of
it is fixtures/workflow.jsonl, the files it left are in fixtures/workflow-run/).

The news of a workflow's end says how it ended and not what it returned: Claude Code
tells that to Claude in a message the stream does not carry. Live, the row's "Result"
never showed. The daemon reads what the run returned from the run's own file as the
news comes (`workflow_result`, as a run read back is told), and takes the message from
the session's file a moment later (what failed, Claude Code's count of the agents). The
run's file is data from disk, of another program: named by the run's id alone, never
followed out of the session's folder, never waited for.
Run: timeout 120 python3 -m unittest discover -s test -p 'test_wf16.py' -v
"""
import json
import os
import shutil
import tempfile
import threading
import time
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb

bridge = tb.bridge
until = tb.until

FIXTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "fixtures")
RUN_FILES = os.path.join(FIXTURES, "workflow-run")
RUN = "wf_e2b287e4-384"  # the run's id: the tool's answer and the files have it
TASK = "w8x2krw8j"  # the task's id: every event of the run has it
TOOL = "toolu_vrtx_01TRghkGeFySeuTA8LWkt8eE"
SID = "f1c7f1c7-f1c7-4f1c-8f1c-f1c7f1c7f1c7"  # the conversation's: the run's lines name it (made up: 15T1)


def lines_of(path):
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


LIVE = [line["d"] for line in lines_of(os.path.join(FIXTURES, "workflow.jsonl")) if line["k"] == "c"]
SESSION = lines_of(os.path.join(RUN_FILES, "session.jsonl"))
with open(os.path.join(RUN_FILES, "workflows", RUN + ".json"), encoding="utf-8") as _f:
    RUN_FILE = json.load(_f)
RETURNED = json.dumps(RUN_FILE["result"], ensure_ascii=False, separators=(",", ":"))
# The session's file up to the call's answer, and the message that tells Claude the end.
ANSWERED = next(i for i, e in enumerate(SESSION) if isinstance(e.get("toolUseResult"), dict)) + 1
NEWS = next(e for e in SESSION if isinstance(e.get("origin"), dict) and e["origin"].get("kind") == "task-notification")


def a_session(slot, entries=None, run=True, resume=False):
    """A daemon on a conversation whose file holds the real session's lines (`entries`:
    how many of them; all), with the run's file beside it where the real one was.
    Under the conversation's real name, in a folder of the test's own: the run's lines
    say that name (`init`), and the daemon looks for the file by it.
    (daemon, the session's folder)."""
    cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
    path = tb.transcript(SID, cwd, SESSION[:entries])
    folder = os.path.splitext(path)[0]
    os.makedirs(os.path.join(folder, "workflows"))
    if run:
        shutil.copy(os.path.join(RUN_FILES, "workflows", RUN + ".json"), os.path.join(folder, "workflows"))
    d = tb.a_daemon(slot, cwd=cwd, **({"resume": SID} if resume else {}))
    # A start that resumes asks the machine who else has the conversation open
    # (`holder_of`: every process of this user). Nobody, here: what runs on the machine
    # the tests run on is no part of them (15T1: a real Claude Code on the fixture's
    # conversation, as it then was named, and the daemon started nothing beside it).
    with mock.patch.object(bridge, "holder_of", lambda session: None):
        d.spawn(d.session_id)
    d.session_id = SID
    return d, folder


def told(d, subtype):
    return [e["d"] for e in tb.log_of(d) if e["k"] == "c" and e["d"].get("subtype") == subtype and e["d"].get("task_id") == TASK]


def run_live(d, lines=LIVE):
    for line in lines:
        d.on_message(json.loads(json.dumps(line)))


class NapClock:
    """The clock and the nap of the daemon's wait for a run's file (flow_returned), as
    the thread of the test has them through bridge's `time`: the time stands still but
    for the naps the wait takes, and `at_nap(n)` runs in the nth one (the test's own
    step there: the next part of a write). Every other thread has the real ones. The
    wait is counted in its naps: no load of the machine makes it longer or shorter, and
    nothing is written by a clock of its own beside it (16R4: a writer on a thread,
    0.1 s for the whole file, against a wait of RUN_WAIT 0.3 s)."""

    def __init__(self, at_nap=None):
        self.thread = threading.current_thread()
        self.now = time.time()
        self.naps = []
        self.at_nap = at_nap

    def time(self):
        return self.now if threading.current_thread() is self.thread else time.time()

    def sleep(self, seconds):
        if threading.current_thread() is not self.thread:
            return time.sleep(seconds)
        self.naps.append(seconds)
        self.now += seconds
        if self.at_nap:
            self.at_nap(len(self.naps))

    def __getattr__(self, name):
        return getattr(time, name)


class TheEndOfALiveRun(unittest.TestCase):
    """The lines of the real run through a daemon: what the news of its end goes into the
    log with."""

    def test_the_news_of_the_end_carries_what_the_run_returned(self):
        d, _ = a_session("wf16a", ANSWERED)
        run_live(d)
        (end,) = told(d, "task_notification")
        self.assertEqual(end["workflow_result"], RETURNED)
        self.assertIn('"readA":"ok"', end["workflow_result"])
        # Claude Code's own words stand as they came.
        real = next(line for line in LIVE if line.get("subtype") == "task_notification")
        self.assertEqual({k: v for k, v in end.items() if k != "workflow_result"}, real)
        # The two ids: the events' `run_id` is the task's run, not the name of the file.
        self.assertEqual((real["run_id"], d.flows), ("0mwrqzcim-99128d54", {TASK: RUN}))

    def test_the_same_word_as_the_run_read_back(self):
        # After a reload the daemon tells the run from its file: what it returned is the
        # same word, and where the agents stood last is what the last live list said.
        d, _ = a_session("wf16b", ANSWERED)
        run_live(d)
        live_end = told(d, "task_notification")[0]
        back = []
        d.replay_history(SID, put=lambda kind, data, limit=None, t=None: back.append((kind, data, t)))
        started, progress, updated, end = [(data, t) for kind, data, t in back if kind == "c"]
        self.assertEqual(end[0]["workflow_result"], live_end["workflow_result"])
        self.assertEqual((end[0]["status"], end[0]["usage"]), (live_end["status"], live_end["usage"]))
        last_list = [line for line in LIVE if line.get("workflow_progress")][-1]
        self.assertEqual(progress[0]["workflow_progress"], last_list["workflow_progress"])
        live_start = next(line for line in LIVE if line.get("subtype") == "task_started")
        self.assertEqual([started[0][key] for key in ("task_id", "tool_use_id", "task_type", "workflow_name", "description", "prompt")],
                         [live_start[key] for key in ("task_id", "tool_use_id", "task_type", "workflow_name", "description", "prompt")])
        live_patch = next(line for line in LIVE if line.get("subtype") == "task_updated")["patch"]
        # (The file's times: when it began, and how long it took. The event's `end_time`
        # is 76 ms later than the two add up to.)
        self.assertEqual((updated[0]["patch"]["status"], started[1], end[1]), (live_patch["status"], 1795346550814, 1795346550814 + 49272))
        self.assertLess(abs(updated[0]["patch"]["end_time"] - live_patch["end_time"]), 1000)

    def test_a_file_that_comes_a_moment_after_the_news_is_waited_for_and_one_that_never_comes_is_not(self):
        # Claude Code writes the file as the run ends and says the end without waiting
        # for the writing: first half a file (no JSON yet), then all of it.
        # (By the wait's own naps, not by a clock: NapClock. Not there at the news, half
        # there after the first nap, whole after the second.)
        d, folder = a_session("wf16c", ANSWERED, run=False)
        file = os.path.join(folder, "workflows", RUN + ".json")
        whole = json.dumps(RUN_FILE)

        def write_on(nap):
            if nap <= 2:
                with open(file, "w") as f:
                    f.write(whole[:900] if nap == 1 else whole)

        before = [line for line in LIVE if line.get("subtype") != "task_notification"]
        news = [line for line in LIVE if line.get("subtype") == "task_notification"]
        run_live(d, before)
        self.assertFalse(os.path.exists(file))
        clock = NapClock(write_on)
        with mock.patch.object(bridge, "time", clock):
            run_live(d, news)
        self.assertEqual(told(d, "task_notification")[0]["workflow_result"], RETURNED)
        # Looked at three times: nothing, no JSON yet, the run.
        self.assertEqual(len(clock.naps), 2)
        self.assertLess(sum(clock.naps), bridge.RUN_WAIT)
        # Never written: the news goes into the log without it, after RUN_WAIT and no later
        # (one nap past it at most).
        d, _ = a_session("wf16d", ANSWERED, run=False)
        run_live(d, before)
        clock = NapClock()
        with mock.patch.object(bridge, "time", clock):
            run_live(d, news)
        (end,) = told(d, "task_notification")
        self.assertNotIn("workflow_result", end)
        took = sum(clock.naps)
        self.assertTrue(bridge.RUN_WAIT <= took + 1e-9 and took < bridge.RUN_WAIT + max(clock.naps) + 1e-9, clock.naps)
        self.assertGreaterEqual(min(clock.naps), 0.01, "no loop that spins")

    def test_15T9_the_tasks_start_said_after_the_calls_answer_keeps_the_run(self):
        # (p45.) The answer names the run, the start names none: said in the other
        # order, the start left the run unnamed and the end came with no result.
        started = next(line for line in LIVE if line.get("subtype") == "task_started")
        answer = next(i for i, line in enumerate(LIVE) if line.get("type") == "user")
        self.assertLess(LIVE.index(started), answer, "the real run said the start first")
        turned = [line for line in LIVE[:answer + 1] if line is not started] + [started] + LIVE[answer + 1:]
        d, _ = a_session("wf16p45", ANSWERED)
        run_live(d, turned)
        self.assertEqual(d.flows, {TASK: RUN})
        self.assertEqual(told(d, "task_notification")[0].get("workflow_result"), RETURNED)

    def test_15T9_letters_beyond_ascii_in_what_a_run_returned_stand_as_they_are(self):
        # (p15.) As the run read back is told, and as Claude Code writes them to Claude.
        d, folder = a_session("wf16p15", ANSWERED, run=False)
        returned = {"readA": "naïve — ok", "sum": "完了 ✓"}
        with open(os.path.join(folder, "workflows", RUN + ".json"), "w", encoding="utf-8") as f:
            json.dump(dict(RUN_FILE, result=returned), f, ensure_ascii=False)
        run_live(d)
        result = told(d, "task_notification")[0]["workflow_result"]
        self.assertEqual(result, '{"readA":"naïve — ok","sum":"完了 ✓"}')
        self.assertNotIn("\\u", result)

    def test_only_a_workflow_that_completed_is_read(self):
        # A run that failed or was stopped returned nothing, and no other task has a run.
        for slot, change in (("wf16e", {"status": "failed"}), ("wf16f", {"status": "stopped"}), ("wf16g", {"task_id": "b1"})):
            d, _ = a_session(slot, ANSWERED)
            with mock.patch.object(bridge, "run_read", side_effect=AssertionError("read")):
                run_live(d, [dict(line, **change) if line.get("subtype") == "task_notification" else line for line in LIVE])
            self.assertEqual(["workflow_result" in e["d"] for e in tb.log_of(d) if e["d"].get("subtype") == "task_notification"], [False])
        # A run the answer never named (its call's answer was lost): nothing to look for.
        d, _ = a_session("wf16h", ANSWERED)
        with mock.patch.object(bridge, "run_read", side_effect=AssertionError("read")):
            run_live(d, [line for line in LIVE if line.get("type") != "user"])
        self.assertEqual((d.flows, "workflow_result" in told(d, "task_notification")[0]), ({TASK: None}, False))

    def test_the_file_the_news_names_is_never_opened(self):
        # `output_file` is a path of the wire, in a shared temporary folder: the result
        # is read from the session's own folder or not at all.
        d, _ = a_session("wf16i", ANSWERED, run=False)
        planted = os.path.join(tempfile.mkdtemp(prefix="mc-test-out-"), TASK + ".output")
        shutil.copy(os.path.join(RUN_FILES, "tasks", TASK + ".output"), planted)
        opened = []
        real_open = bridge.os.open

        def watching(path, *a, **k):
            opened.append(str(path))
            return real_open(path, *a, **k)

        with mock.patch.object(bridge, "RUN_WAIT", 0.05), mock.patch.object(bridge.os, "open", watching):
            run_live(d, [dict(line, output_file=planted) if line.get("subtype") == "task_notification" else line for line in LIVE])
        self.assertNotIn("workflow_result", told(d, "task_notification")[0])
        self.assertEqual([path for path in opened if path == planted], [])


class TheRunsFileIsData(unittest.TestCase):
    """Hostile shapes of what stands under the run's name, live and read back."""

    def both(self, slot, plant, run_id=RUN):
        """What the live news and the read-back tell of the run with `plant(folder)` done
        to the session's folder first: (the live `workflow_result` or None, how many
        lines the read-back told)."""
        d, folder = a_session(slot, ANSWERED, run=False)
        plant(folder)
        swap = lambda line: json.loads(json.dumps(line).replace(RUN, run_id)) if run_id != RUN else line  # noqa: E731
        with mock.patch.object(bridge, "RUN_WAIT", 0.05):
            run_live(d, [swap(line) for line in LIVE])
        back = []
        entries = [swap(e) for e in SESSION[:ANSWERED]]
        d.replay_workflows(folder + ".jsonl", entries,
                           lambda kind, data, limit=None, t=None: back.append(data))
        return told(d, "task_notification")[0].get("workflow_result"), len(back)

    def test_a_run_id_that_names_another_folder_is_no_file(self):
        outside = tempfile.mkdtemp(prefix="mc-test-out-")
        with open(os.path.join(outside, "run.json"), "w") as f:
            json.dump(RUN_FILE, f)
        for n, run_id in enumerate(("..", ".", "../" + RUN, "a/../" + RUN, outside + "/run", "..\\x", "", "x" * 200, "wf\n1")):
            def plant(folder, run_id=run_id):
                shutil.copy(os.path.join(RUN_FILES, "workflows", RUN + ".json"), os.path.join(folder, "workflows"))
                # (What ".." + ".json" would name, were it a name: a file there too.)
                shutil.copy(os.path.join(RUN_FILES, "workflows", RUN + ".json"), os.path.join(folder, "...json"))
            self.assertIsNone(bridge.run_file("/s/sess.jsonl", run_id), run_id)
            d, folder = a_session("wf16j%d" % n, ANSWERED, run=False)
            plant(folder)
            d.flow_known(TASK, run_id)
            self.assertEqual(d.flows, {TASK: None}, run_id)
        # (The real id is one.)
        self.assertEqual(bridge.run_file("/s/sess.jsonl", RUN), "/s/sess/workflows/%s.json" % RUN)

    def test_a_link_under_the_runs_name_or_its_folder_is_not_followed(self):
        outside = tempfile.mkdtemp(prefix="mc-test-out-")
        with open(os.path.join(outside, RUN + ".json"), "w") as f:
            json.dump(RUN_FILE, f)

        def file_is_a_link(folder):
            os.symlink(os.path.join(outside, RUN + ".json"), os.path.join(folder, "workflows", RUN + ".json"))

        def folder_is_a_link(folder):
            os.rmdir(os.path.join(folder, "workflows"))
            os.symlink(outside, os.path.join(folder, "workflows"))

        self.assertEqual(self.both("wf16k", file_is_a_link), (None, 0))
        self.assertEqual(self.both("wf16l", folder_is_a_link), (None, 0))
        # (The same file where it should be is read: the test is of the link.)
        self.assertEqual(self.both("wf16m", lambda folder: shutil.copy(os.path.join(outside, RUN + ".json"), os.path.join(folder, "workflows"))),
                         (RETURNED, 4))
        # The session's folder itself may be a link (a projects folder that was moved).
        def session_is_a_link(folder):
            os.rename(folder, folder + ".moved")
            os.symlink(folder + ".moved", folder)
            shutil.copy(os.path.join(outside, RUN + ".json"), os.path.join(folder, "workflows"))
        self.assertEqual(self.both("wf16n", session_is_a_link), (RETURNED, 4))

    def test_a_pipe_or_a_folder_under_the_runs_name_is_not_waited_for(self):
        def a_pipe(folder):
            os.mkfifo(os.path.join(folder, "workflows", RUN + ".json"))

        def a_folder(folder):
            os.mkdir(os.path.join(folder, "workflows", RUN + ".json"))

        for slot, plant in (("wf16o", a_pipe), ("wf16p", a_folder)):
            done = []
            runner = threading.Thread(target=lambda: done.append(self.both(slot, plant)), daemon=True)
            runner.start()
            runner.join(10)
            self.assertEqual(done, [(None, 0)], slot)

    def test_a_file_past_the_bound_or_of_another_shape_is_not_read(self):
        def write(text):
            def plant(folder):
                with open(os.path.join(folder, "workflows", RUN + ".json"), "w") as f:
                    f.write(text)
            return plant

        with mock.patch.object(bridge, "RUN_FILE", 1000):
            self.assertEqual(self.both("wf16q", write(json.dumps(RUN_FILE))), (None, 0))
        # Not read at all, by the size of what was opened; and one that grows past the
        # bound after that is read up to the bound and no further.
        d, folder = a_session("wf16r", ANSWERED)
        file = os.path.join(folder, "workflows", RUN + ".json")
        asked = []
        really = bridge.opened_read

        class Counted:
            """The opened file, with every read of it noted."""

            def __init__(self, f):
                self.f = f

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                self.f.close()

            def fileno(self):
                return self.f.fileno()

            def read(self, n=-1):
                asked.append(n)
                return self.f.read(n)

        counted = lambda path, *a, **k: Counted(really(path, *a, **k))  # noqa: E731

        with mock.patch.object(bridge, "RUN_FILE", os.path.getsize(file) - 1), mock.patch.object(bridge, "opened_read", counted):
            self.assertIsNone(bridge.run_read(file))
            self.assertEqual(asked, [])
            with mock.patch.object(bridge.os, "fstat", lambda fd: mock.Mock(st_size=0, st_mode=0o100600)):
                self.assertIsNone(bridge.run_read(file))
            self.assertEqual(asked, [os.path.getsize(file)])
        with mock.patch.object(bridge, "opened_read", counted):
            self.assertEqual(bridge.run_read(file)["runId"], RUN)
        for n, text in enumerate(('{"result": ', "[1, 2]", '"a word"', json.dumps({"result": {"a": 1}}), "[" * 100000, "")):
            self.assertEqual(self.both("wf16s%d" % n, write(text)), (None, 0), text[:20])
        # What it returned, of any kind: told as JSON, cut where Claude Code cuts it; a
        # run that returned nothing, or did not complete, tells none.
        run = lambda **more: write(json.dumps(dict(RUN_FILE, **more)))  # noqa: E731
        self.assertEqual(self.both("wf16t", run(result="a word"))[0], '"a word"')
        self.assertEqual(self.both("wf16u", run(result=[1, {"a": None}]))[0], '[1,{"a":null}]')
        long = self.both("wf16v", run(result="r" * 50000))[0]
        self.assertTrue(len(long) < bridge.RUN_RESULT + 100 and "truncated" in long, long[-60:])
        for n, more in enumerate(({"result": None}, {"status": "failed", "error": "boom"}, {"status": "killed"})):
            self.assertEqual(self.both("wf16w%d" % n, run(**more)), (None, 4), more)


class TheEndAsClaudeWasToldIt(unittest.TestCase):
    """watch_file: the message that tells Claude a workflow ended is in the session's file
    and not on the stream (seen live: the log of the real run has no such line)."""

    def watching(self, d):
        nap = bridge.time.sleep
        naps = []

        def short(seconds):
            if seconds >= 1:
                naps.append(seconds)
            nap(min(seconds, 0.005))

        patch = mock.patch.object(bridge.time, "sleep", short)
        patch.start()
        watcher = threading.Thread(target=d.watch_file, daemon=True)
        watcher.start()

        def over():
            d.stopping = True
            watcher.join(5)
            patch.stop()

        self.addCleanup(over)
        return lambda: len(naps) - 1

    def from_file(self, d):
        return [e["d"] for e in tb.log_of(d) if e["d"].get("from_file")]

    def test_the_fixture_itself_the_recorded_log_has_no_such_message(self):
        # (15T10: a check of the fixture alone, no code of the daemon is asked: the
        # recorded stream never carried the message the next tests take from the file.)
        self.assertEqual([line for line in LIVE if line.get("type") == "user" and "task-notification" in json.dumps(line)], [])
        self.assertEqual([line["subtype"] for line in LIVE if line.get("task_id") == TASK][-2:], ["task_updated", "task_notification"])

    def test_the_news_of_a_workflows_end_is_taken_from_the_sessions_file(self):
        d, folder = a_session("wf16x", ANSWERED, resume=True)
        looks = self.watching(d)
        self.assertTrue(until(lambda: looks() >= 1))
        run_live(d)
        # Claude Code writes it as the turn it starts begins: all the lines after the answer.
        with open(folder + ".jsonl", "a") as f:
            for e in SESSION[ANSWERED:]:
                f.write(json.dumps(e) + "\n")
        self.assertTrue(until(lambda: self.from_file(d), 3))
        (line,) = self.from_file(d)
        self.assertEqual((line["type"], line["uuid"], line["origin"], line["message"]),
                         ("user", NEWS["uuid"], NEWS["origin"], {"role": "user", "content": NEWS["message"]["content"]}))
        # Its own words: what the run returned, and Claude Code's count of its agents.
        tags = bridge.news_tags(line["message"]["content"])
        self.assertEqual((tags["task-id"], tags["status"], tags["result"]), (TASK, "completed", RETURNED))
        self.assertIn("<agent_count>3</agent_count><agents_done>3</agents_done>", tags["usage"])
        # Behind the news of the end, which had what the run returned already.
        order = [(e["d"].get("subtype") or e["d"].get("type")) for e in tb.log_of(d) if e["d"].get("task_id") == TASK or e["d"].get("from_file")]
        self.assertEqual(order[-2:], ["task_notification", "user"])
        # Said on the stream too (a turn that runs takes such news in), it is written once.
        d.on_message({"type": "user", "uuid": NEWS["uuid"], "origin": NEWS["origin"], "message": NEWS["message"]})
        self.assertEqual(len([e for e in tb.log_of(d) if e["d"].get("uuid") == NEWS["uuid"]]), 1)

    def test_of_a_conversation_picked_up_only_what_is_written_from_then_on_is_taken(self):
        # (p61, held by test_gaps alone until now.) The file has the whole run, the
        # message of its end too, when the daemon picks the conversation up: that is the
        # past, which the history tells. Read from the file's start, it stood twice.
        d, folder = a_session("wf16p61", None, resume=True)
        d.flow_known(TASK, RUN)
        looks = self.watching(d)
        self.assertTrue(until(lambda: looks() >= 3))
        self.assertEqual(self.from_file(d), [])
        # What is written from then on is taken as ever.
        with open(folder + ".jsonl", "a") as f:
            f.write(json.dumps(dict(NEWS, uuid="n-later")) + "\n")
        self.assertTrue(until(lambda: self.from_file(d), 3))
        self.assertEqual([line["uuid"] for line in self.from_file(d)], ["n-later"])

    def test_the_end_of_any_other_task_is_left_to_the_stream(self):
        # An agent's end is on the stream: taken from the file too, it stood twice. Only
        # the tasks this Claude Code started as workflows are taken.
        d, folder = a_session("wf16y", ANSWERED, resume=True)
        looks = self.watching(d)
        self.assertTrue(until(lambda: looks() >= 1))
        run_live(d, [line for line in LIVE if line.get("subtype") != "task_started" and line.get("type") != "user"])
        self.assertEqual(d.flows, {})
        with open(folder + ".jsonl", "a") as f:
            f.write(json.dumps(NEWS) + "\n")
        seen = looks()
        self.assertTrue(until(lambda: looks() >= seen + 2))
        self.assertEqual(self.from_file(d), [])
        # Nor is the end of an agent whose report quotes a workflow's task: the news's
        # own task is the agent's. And a message of the person's that quotes one is
        # nobody's news.
        d.flow_known(TASK, RUN)
        agents = dict(NEWS, uuid="n2", message={"role": "user", "content": (
            "<task-notification>\n<task-id>a7</task-id>\n<status>completed</status>\n<summary>Agent \"look\" completed</summary>\n"
            "<result>it ran <task-id>%s</task-id></result>\n</task-notification>" % TASK)})
        with open(folder + ".jsonl", "a") as f:
            f.write(json.dumps(agents) + "\n")
        quoted = {"type": "user", "uuid": "p1", "message": {"role": "user", "content": "what is <task-id>%s</task-id> in a task-notification?" % TASK}}
        with open(folder + ".jsonl", "a") as f:
            f.write(json.dumps(quoted) + "\n")
        seen = looks()
        self.assertTrue(until(lambda: looks() >= seen + 2))
        self.assertEqual(self.from_file(d), [])

    def test_so_many_workflows_are_known_and_no_more(self):
        d, _ = a_session("wf16z", ANSWERED)
        for n in range(bridge.RUNS_KNOWN + 50):
            d.flow_known("t%d" % n, "wf_%d" % n)
        self.assertEqual((len(d.flows), list(d.flows)[0], d.flows["t%d" % (bridge.RUNS_KNOWN + 49)]),
                         (bridge.RUNS_KNOWN, "t50", "wf_%d" % (bridge.RUNS_KNOWN + 49)))
        # A task's id that is no plain name is not kept (it is sought in the file's lines).
        for task in ("a b", "x</task-id>", "", None, 7, "t" * 200):
            d.flow_known(task, "wf_1")
            self.assertNotIn(task, d.flows)
        self.assertEqual((len(d.flows), list(d.flows)[0]), (bridge.RUNS_KNOWN, "t50"))


READ_B = "abaf7ee5755396bdc"  # the agent of the real run that used a tool
READ_A = "a5a2deab9480befda"
AGENTS = os.path.join(RUN_FILES, "subagents", "workflows", RUN)


class OneAgentOfARun(unittest.TestCase):
    """`steps --run`: a workflow's agent is read from its own file, in the run's folder
    (<session>/subagents/workflows/<run id>/agent-<id>.jsonl: where 2.1.330 kept the
    real run's). The path is the daemon's, made of the session's folder and two ids as
    plain names; the file is data."""

    def a_run(self, name="s"):
        """A session's folder with the real run's agents in it: (the session's file, the
        run's folder)."""
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-wf16-" + name, cwd, SESSION[:ANSWERED])
        folder = os.path.join(os.path.splitext(path)[0], "subagents", "workflows", RUN)
        shutil.copytree(AGENTS, folder)
        return path, folder

    def page(self, path, agent=READ_B, run=RUN, **more):
        return bridge.steps_page(os.path.splitext(path)[0], agent, more.get("before"), more.get("limit"), "T", run=run)

    def test_the_real_agent_what_it_was_told_and_every_step_of_it(self):
        path, _ = self.a_run("a")
        page = self.page(path)
        # The two messages its file begins with: the person's request relayed, its task.
        self.assertEqual([text.split("]")[0] for text in page["told"]], ["[Workflow harness — user request", "[Workflow harness — computed task"])
        self.assertTrue(page["told"][1].endswith("The computed task text follows:\n  Reply with the single word ok and use no tools."))
        # Its steps, oldest first: a thought, words, a call, the call's answer, its last words.
        kinds = [(e["type"], [b["type"] for b in e["message"]["content"]]) for e in page["steps"]]
        self.assertEqual(kinds, [("assistant", ["thinking"]), ("assistant", ["text"]), ("assistant", ["tool_use"]),
                                 ("user", ["tool_result"]), ("assistant", ["text"])])
        self.assertEqual((page["before"], {e["parent_tool_use_id"] for e in page["steps"]}), (None, {"T"}))
        self.assertTrue(page["steps"][-1]["message"]["content"][0]["text"].endswith("is not accessible in this session.\n\nok"))
        # (What it was told is no step, and Claude Code's bookkeeping between them is none.)
        self.assertEqual([e for e in page["steps"] if "Workflow harness" in json.dumps(e["message"])[:200]], [])
        # The page before a place says nothing of what it was told (the first page did).
        self.assertNotIn("told", bridge.steps_page(os.path.splitext(path)[0], READ_B, "100000", None, "T", run=RUN))
        # The one that only answered: a thought and a word.
        self.assertEqual([[b["type"] for b in e["message"]["content"]] for e in self.page(path, READ_A)["steps"]], [["thinking"], ["text"]])

    def test_the_command_as_the_pane_runs_it(self):
        import test_daemon5 as t5
        path, _ = self.a_run("b")
        session = os.path.splitext(os.path.basename(path))[0]
        asked = ("steps", "--session", session, "--cwd", tb.bridge.os.path.dirname(path), "--agent", READ_B)
        with mock.patch.object(bridge, "find_transcript", lambda *a, **k: path):
            got = t5.ran(*asked, "--run", RUN, "--limit", "2", "--tool", "flow:x")
            self.assertEqual((len(got["steps"]), len(got["told"]), isinstance(got["before"], int)), (2, 2, True))
            before = t5.ran(*asked, "--run", RUN, "--before", str(got["before"]), "--tool", "flow:x")
            self.assertEqual((len(before["steps"]), before["before"], "told" in before), (3, None, False))
            # Without the run it is no agent of the conversation's own; a run that is no
            # name is no run (not the conversation's own agent of that id either).
            missing = {"steps": [], "before": None, "missing": True}
            self.assertEqual(t5.ran(*asked), missing)
            shutil.copy(os.path.join(AGENTS, "agent-%s.jsonl" % READ_B), os.path.join(os.path.splitext(path)[0], "subagents"))
            self.assertEqual(len(t5.ran(*asked)["steps"]), 5)
            for run in ("..", "../" + RUN, "a/b", "", "x" * 200):
                self.assertEqual(t5.ran(*asked, "--run", run), missing, run)
            self.assertEqual(t5.ran(*asked, "--run"), missing)

    def test_a_run_or_an_agent_that_names_another_folder_is_no_file(self):
        path, folder = self.a_run("c")
        session = os.path.splitext(path)[0]
        self.assertEqual(bridge.agent_file(session, READ_B, RUN), os.path.join(folder, "agent-%s.jsonl" % READ_B))
        for run in ("..", ".", "../..", "../" + RUN, RUN + "/..", "/tmp", "a b", "", 7, ["x"], "x" * 200, "wf\n1"):
            self.assertIsNone(bridge.agent_file(session, READ_B, run), run)
        for agent in ("../" + READ_B, "..", "a/b", "", None, "a.b", "x" * 200):
            self.assertIsNone(bridge.agent_file(session, agent, RUN), agent)
        # (No run named: the conversation's own agents, as before.)
        self.assertEqual(bridge.agent_file(session, "aa11bb"), os.path.join(session, "subagents", "agent-aa11bb.jsonl"))

    def test_a_link_in_the_way_is_not_followed(self):
        outside = tempfile.mkdtemp(prefix="mc-test-out-")
        shutil.copytree(AGENTS, os.path.join(outside, RUN))
        missing = {"steps": [], "before": None, "missing": True}

        def planted(name, plant):
            path, folder = self.a_run(name)
            plant(os.path.splitext(path)[0], folder)
            return self.page(path)

        def the_file(session, folder):
            os.unlink(os.path.join(folder, "agent-%s.jsonl" % READ_B))
            os.symlink(os.path.join(outside, RUN, "agent-%s.jsonl" % READ_B), os.path.join(folder, "agent-%s.jsonl" % READ_B))

        def the_runs_folder(session, folder):
            shutil.rmtree(folder)
            os.symlink(os.path.join(outside, RUN), folder)

        def the_workflows_folder(session, folder):
            shutil.rmtree(os.path.join(session, "subagents", "workflows"))
            os.symlink(outside, os.path.join(session, "subagents", "workflows"))

        def subagents(session, folder):
            shutil.rmtree(os.path.join(session, "subagents"))
            os.makedirs(os.path.join(outside, "sub", "workflows"))
            shutil.copytree(AGENTS, os.path.join(outside, "sub", "workflows", RUN))
            os.symlink(os.path.join(outside, "sub"), os.path.join(session, "subagents"))

        for name, plant in (("d1", the_file), ("d2", the_runs_folder), ("d3", the_workflows_folder), ("d4", subagents)):
            self.assertEqual(planted(name, plant), missing, name)
        # (The same files where they should be are read: the test is of the links.)
        self.assertEqual(len(planted("d5", lambda session, folder: None)["steps"]), 5)

    def test_a_pipe_under_an_agents_name_is_not_waited_for(self):
        for name, run, inside in (("e1", RUN, ("subagents", "workflows", RUN)), ("e2", None, ("subagents",))):
            path, _ = self.a_run(name)
            folder = os.path.join(os.path.splitext(path)[0], *inside)
            fifo = os.path.join(folder, "agent-pipe1.jsonl")
            os.mkfifo(fifo)
            done = []
            reader = threading.Thread(target=lambda: done.append(self.page(path, "pipe1", run)), daemon=True)
            reader.start()
            reader.join(5)
            self.assertEqual(done, [{"steps": [], "before": None, "missing": True}], name)
        # Nor is a folder under the name a file.
        path, folder = self.a_run("e3")
        os.mkdir(os.path.join(folder, "agent-dir1.jsonl"))
        self.assertEqual(self.page(path, "dir1"), {"steps": [], "before": None, "missing": True})

    def test_what_it_was_told_is_read_from_the_files_start_within_a_bound(self):
        path, folder = self.a_run("f")
        file = os.path.join(folder, "agent-big1.jsonl")
        user = lambda text, **more: json.dumps(dict({"type": "user", "uuid": "u", "message": {"role": "user", "content": text}}, **more))  # noqa: E731
        said = lambda n: json.dumps({"type": "assistant", "uuid": "a%d" % n, "message": {"role": "assistant", "content": [{"type": "text", "text": "step %d" % n}]}})  # noqa: E731
        # A long prompt is cut as a step's string is; a file of many megabytes is not
        # read for it past its start.
        with open(file, "w") as f:
            f.write(user("p" * 100000) + "\n")
            for n in range(40000):
                f.write(said(n) + "\n")
        size = os.path.getsize(file)
        self.assertGreater(size, 4 << 20)
        read = []
        really = bridge.opened_read

        class Counted:
            def __init__(self, f):
                self.f = f

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                self.f.close()

            def __getattr__(self, name):
                return getattr(self.f, name)

            def read(self, n=-1):
                read.append(n if n >= 0 else size)
                return self.f.read(n)

        with mock.patch.object(bridge, "opened_read", lambda *a, **k: Counted(really(*a, **k))):
            page = self.page(path, "big1")
        self.assertEqual(len(page["steps"]), bridge.AGENT_STEPS)
        self.assertEqual(len(page["told"]), 1)
        self.assertTrue(len(page["told"][0]) < bridge.STEP_STRING + 100 and "characters cut" in page["told"][0])
        self.assertLess(sum(read), 2 << 20)
        # A first line longer than what is read for it: nothing it was told, and no error.
        with open(file, "w") as f:
            f.write(user("p" * (bridge.PROMPT_READ + 50)) + "\n" + said(1) + "\n")
        self.assertEqual((self.page(path, "big1")["told"], len(self.page(path, "big1")["steps"])), ([], 1))
        # Shapes: text blocks are its words; so many messages and no more; what follows
        # its first own message, or the answer to a call, is not what it was told; a
        # line that is no message is passed over.
        blocks = [{"type": "text", "text": "one"}, {"type": "image", "source": {}}, {"type": "text", "text": 5}, "x", {"type": "text", "text": "two"}]
        result = [{"type": "tool_result", "tool_use_id": "t", "content": "out"}]
        with open(file, "w") as f:
            f.write("\n".join(["not json", "[1]", json.dumps({"type": "attachment", "attachment": {"type": "date"}}), user(blocks), user("  "),
                               user(7), user("late", isMeta=True), said(1), user("after its first words")]) + "\n")
        self.assertEqual(self.page(path, "big1")["told"], ["one\ntwo", "late"])
        with open(file, "w") as f:
            f.write("\n".join([user("first"), user(result), user("after an answer"), said(1)]) + "\n")
        self.assertEqual(self.page(path, "big1")["told"], ["first"])
        with open(file, "w") as f:
            f.write("\n".join(user("m%d" % n) for n in range(30)) + "\n")
        self.assertEqual(self.page(path, "big1")["told"], ["m%d" % n for n in range(bridge.PROMPT_TEXTS)])

    def test_a_run_read_back_says_its_own_id(self):
        d, folder = a_session("wf16aa", ANSWERED)
        back = []
        d.replay_history(SID, put=lambda kind, data, limit=None, t=None: back.append(data))
        started = next(line for line in back if line.get("subtype") == "task_started")
        # (Not `run_id`: that is the task's own on a live event.)
        self.assertEqual((started["workflow_run"], "run_id" in started), (RUN, False))


if __name__ == "__main__":
    unittest.main()
