"""16Q1: a workflow's run that was started again (`resumeFromRunId`).

Claude Code 2.1.328 keeps the run's id for the second call and gives it a new task; the
second end writes <session>/workflows/<run id>.json over, and the agents' folder is the
same. The daemon found that file by the run's id alone, so:
  read back, both calls' rows were told from the one file: the first call, whose own end
    said "failed", read as finished with what the resume returned;
  live, at the resume's end the earlier end's file is there and whole, and was told at
    once as what the resume returned (`workflow_result`, which the pane lets stand over
    Claude Code's own message).
The file says which task left it (`taskId`; the real run's has it: fixtures/workflow-run/):
a call is told from the file its own task left, and from no other.
Run: timeout 120 python3 -m unittest discover -s test -p 'test_q16.py' -v
"""
import json
import os
import tempfile
import time
import unittest
from unittest import mock

# The real run and the stand-ins around a daemon are test_wf16's and test_bridge's.
import test_bridge as tb
import test_wf16 as wf

bridge = tb.bridge
RUN, TASK, TOOL, SID = wf.RUN, wf.TASK, wf.TOOL, wf.SID
TASK2 = "w3resume7"  # the task of the call that started the run again
TOOL2 = "toolu_vrtx_01StartedAgainQ16Q16Q16Q"
RESUMED = {"sum": "done by the resume"}  # what the second end returned
RESUMED_SAID = '{"sum":"done by the resume"}'
# The run's file as each end leaves it: the real one (the first task's), and the resume's.
FIRST_FILE = wf.RUN_FILE
RESUME_FILE = dict(wf.RUN_FILE, taskId=TASK2, result=RESUMED)


def again(thing):
    """A line of the real run as the second call's: its task and its call by other names,
    the run's id as it was."""
    return json.loads(json.dumps(thing).replace(TASK, TASK2).replace(TOOL, TOOL2))


def two_calls():
    """A session's file with the run started and started again: the real call and its
    answer, the message that told Claude the first end (it failed), and the second call
    with its answer, which names the same run and another task."""
    call, answer = wf.SESSION[0], wf.SESSION[1]
    failed = (wf.NEWS["message"]["content"].split("<status>")[0]
              + "<status>failed</status>\n<summary>Dynamic workflow \"Tiny test workflow with read and sum phases\" failed: TypeError: x is not a function</summary>\n"
              "<usage><agent_count>3</agent_count><agents_done>1</agents_done><agents_error>2</agents_error><agents_skipped>0</agents_skipped>"
              "<agents_empty_result>0</agents_empty_result><subagent_tokens>100</subagent_tokens><tool_uses>1</tool_uses><duration_ms>4000</duration_ms></usage>\n"
              "</task-notification>")
    news = dict(wf.NEWS, parentUuid=answer["uuid"], message=dict(wf.NEWS["message"], content=failed))
    call2 = again(dict(call, uuid="q16-call", parentUuid=news["uuid"]))
    for block in call2["message"]["content"]:
        if block.get("type") == "tool_use":
            block["input"] = {"scriptPath": "/s/probe.js", "resumeFromRunId": RUN}
    answer2 = again(dict(answer, uuid="q16-answer", parentUuid="q16-call", sourceToolAssistantUUID="q16-call"))
    return [call, answer, news, call2, answer2]


def a_session(slot, entries, run):
    """A daemon on a conversation whose file holds `entries`, with `run` (or nothing) as
    the run's file beside it: test_wf16's, with the lines and the file of the test's
    own. (daemon, the run's file)."""
    cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
    path = tb.transcript(SID, cwd, entries)
    file = os.path.join(os.path.splitext(path)[0], "workflows", RUN + ".json")
    os.makedirs(os.path.dirname(file))
    if run is not None:
        with open(file, "w", encoding="utf-8") as f:
            json.dump(run, f)
    d = tb.a_daemon(slot, cwd=cwd)
    # (Nobody else has the conversation open: what runs on this machine is no part of
    # the test. See test_wf16.a_session.)
    with mock.patch.object(bridge, "holder_of", lambda session: None):
        d.spawn(d.session_id)
    d.session_id = SID
    return d, file


def ends(d, task):
    return [e["d"] for e in tb.log_of(d) if e["k"] == "c" and e["d"].get("subtype") == "task_notification" and e["d"].get("task_id") == task]


class ARunStartedAgainReadBack(unittest.TestCase):
    """replay_workflows: one file under the run's id, two calls that name the run."""

    def test_the_first_calls_row_is_not_told_from_the_file_the_resume_left(self):
        d, _ = a_session("q16a", two_calls(), RESUME_FILE)
        back = []
        d.replay_history(SID, put=lambda kind, data, limit=None, t=None: back.append((kind, data)))
        told = [(data["task_id"], data["subtype"]) for kind, data in back if kind == "c"]
        # The resume's call alone: its start, where its agents stood, how it ended, its end.
        self.assertEqual(told, [(TASK2, "task_started"), (TASK2, "task_progress"), (TASK2, "task_updated"), (TASK2, "task_notification")])
        end = [data for kind, data in back if kind == "c"][-1]
        self.assertEqual((end["tool_use_id"], end["status"], end["workflow_result"]), (TOOL2, "completed", RESUMED_SAID))
        # What the first call's row is left with is what the session's file says of it:
        # its answer (the task, the run) and the message that told Claude it failed.
        said = [data for kind, data in back if kind == "h"]
        self.assertEqual([e.get("toolUseResult", {}).get("taskId") for e in said if e.get("toolUseResult")], [TASK, TASK2])
        (news,) = [e for e in said if isinstance(e.get("origin"), dict) and e["origin"].get("kind") == "task-notification"]
        tags = bridge.news_tags(str(news["message"]["content"]))
        self.assertEqual((tags["task-id"], tags["status"]), (TASK, "failed"))

    def test_which_calls_a_file_is_told_for_by_the_task_it_names(self):
        entries = two_calls()
        absent = object()
        for n, (wrote, who) in enumerate((
                (TASK2, [TASK2]),  # the resume ended: the file is its own
                (TASK, [TASK]),  # the resume has not ended, or left no file: the first end's stands
                ("w0another", []),  # a third call of the run, which this part of the file does not have
                # A file that names no task (an earlier Claude Code's) is the run's, for
                # every call of it, as it was: what it returned is not lost.
                (absent, [TASK, TASK2]), (None, [TASK, TASK2]), ("", [TASK, TASK2]), (7, [TASK, TASK2]), (["x"], [TASK, TASK2]))):
            run = {key: value for key, value in FIRST_FILE.items() if key != "taskId"}
            if wrote is not absent:
                run["taskId"] = wrote
            d, file = a_session("q16b%d" % n, entries, run)
            back = []
            d.replay_workflows(os.path.dirname(os.path.dirname(file)) + ".jsonl", entries, lambda kind, data, limit=None, t=None: back.append(data))
            self.assertEqual([line["task_id"] for line in back if line["subtype"] == "task_notification"], who, repr(wrote))
            self.assertEqual(len(back), 4 * len(who), repr(wrote))


class TheEndOfARunStartedAgain(unittest.TestCase):
    """on_task_notification / flow_returned: the earlier end's file is on disk, whole,
    when the news of the resume's end comes."""

    def test_the_file_of_the_earlier_end_is_never_told_as_what_the_resume_returned(self):
        # Claude Code's own write never lands here: the news goes into the log without
        # a result (the message in the session's file says it a moment later), after
        # RUN_WAIT and no later.
        d, _ = a_session("q16c", wf.SESSION[:wf.ANSWERED], FIRST_FILE)
        wf.run_live(d, [again(line) for line in wf.LIVE if line.get("subtype") != "task_notification"])
        self.assertEqual(d.flows, {TASK2: RUN})
        # "No later", by the looks at the file and not by a bound on the test's own time
        # (which a busy machine breaks): the wait is counted from before the first look,
        # so a look that begins RUN_WAIT after the first is past it, and none follows one
        # that was.
        really, looks = bridge.run_read, []

        def read(path):
            looks.append(time.time())
            return really(path)

        began = time.time()
        with mock.patch.object(bridge, "run_read", read):
            wf.run_live(d, [again(line) for line in wf.LIVE if line.get("subtype") == "task_notification"])
        took = time.time() - began
        (end,) = ends(d, TASK2)
        self.assertNotIn("workflow_result", end)
        self.assertGreaterEqual(took, bridge.RUN_WAIT)
        self.assertGreater(len(looks), 1, "it looked again while it waited")
        past = [at - looks[0] for at in looks if at - looks[0] >= bridge.RUN_WAIT]
        self.assertLessEqual(len(past), 1, "looked on past the wait: %r" % past)

    def test_the_resumes_own_file_is_waited_for_over_the_earlier_one(self):
        # The order the reviewer could not see live: the news first, then the write
        # (a plain write over the file: for a moment it is no JSON). Each look at the
        # file here is followed by the next step of that write.
        d, file = a_session("q16d", wf.SESSION[:wf.ANSWERED], FIRST_FILE)
        whole = json.dumps(RESUME_FILE)
        really, looks = bridge.run_read, []

        def read(path):
            run = really(path)
            looks.append(run.get("taskId") if run else None)
            with open(file, "w", encoding="utf-8") as f:
                f.write(whole[:900] if len(looks) == 1 else whole)
            return run

        with mock.patch.object(bridge, "run_read", read):
            wf.run_live(d, [again(line) for line in wf.LIVE])
        self.assertEqual(looks, [TASK, None, TASK2])
        self.assertEqual(ends(d, TASK2)[0]["workflow_result"], RESUMED_SAID)

    def test_both_ends_in_one_daemon_each_says_what_its_own_run_returned(self):
        d, file = a_session("q16e", wf.SESSION[:wf.ANSWERED], FIRST_FILE)
        wf.run_live(d)
        self.assertEqual(ends(d, TASK)[0]["workflow_result"], wf.RETURNED)
        # The resume: the same run, another task; its end has written the file over.
        resume = [again(line) for line in wf.LIVE if line.get("task_id") == TASK or line.get("type") == "user"]
        wf.run_live(d, [line for line in resume if line.get("subtype") != "task_notification"])
        self.assertEqual(d.flows, {TASK: RUN, TASK2: RUN})
        with open(file, "w", encoding="utf-8") as f:
            json.dump(RESUME_FILE, f)
        wf.run_live(d, [line for line in resume if line.get("subtype") == "task_notification"])
        self.assertEqual([end.get("workflow_result") for end in ends(d, TASK2)], [RESUMED_SAID])
        # The other way round is the same rule: news of the first task said once more
        # (a turn that takes it in again) finds the resume's file, and says nothing of it.
        with mock.patch.object(bridge, "RUN_WAIT", 0.05):
            self.assertNotIn("workflow_result", d.on_task_notification({"type": "system", "subtype": "task_notification", "task_id": TASK, "status": "completed"})[0])

    def test_a_file_that_names_no_task_is_read_at_once_as_it_was(self):
        # (An earlier Claude Code's file: nothing to wait for, and what the run returned
        # is not lost.) Beside it, the same file with the earlier task's name: not told.
        for n, (run, said) in enumerate((
                ({key: value for key, value in FIRST_FILE.items() if key != "taskId"}, wf.RETURNED),
                (dict(FIRST_FILE, taskId=None), wf.RETURNED),
                (FIRST_FILE, None))):
            d, _ = a_session("q16f%d" % n, wf.SESSION[:wf.ANSWERED], run)
            naps, nap = [], time.sleep
            with mock.patch.object(bridge, "RUN_WAIT", 0.05), mock.patch.object(bridge.time, "sleep", lambda s: (naps.append(s), nap(min(s, 0.02)))):
                line = d.on_task_notification({"type": "system", "subtype": "task_notification", "task_id": TASK2, "status": "completed"})[0]
                self.assertNotIn("workflow_result", line, "a task the daemon does not know has no run")
                d.flow_known(TASK2, RUN)
                naps.clear()
                line = d.on_task_notification({"type": "system", "subtype": "task_notification", "task_id": TASK2, "status": "completed"})[0]
            self.assertEqual(line.get("workflow_result"), said, n)
            self.assertEqual(naps == [], said is not None, n)


if __name__ == "__main__":
    unittest.main()
