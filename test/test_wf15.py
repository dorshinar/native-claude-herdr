"""FB3: a workflow's run read back from the file Claude Code keeps beside the session's
(<session>/workflows/<run id>.json, written when the run ended). The daemon told the
phases and agents from it and nothing else: after a reload or a wake the row had lost
the script, the run's totals, why it failed and when it began. It tells them now, as a
live run does; and the file is data from disk: every field as the kind it should be or
not at all, nothing longer than the log keeps.
The shapes are those Claude Code 2.1.328 writes (`doa`) and sends (its parser of
`workflow_progress`).
Run: timeout 120 python3 -m unittest discover -s test -p 'test_wf15.py' -v
"""
import json
import os
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon4 as t4

bridge = tb.bridge

START = 1795000000000
SCRIPT = 'export const meta = { name: "review" };\nexport default async ({ agent }) => agent("read");'
PHASE = {"type": "workflow_phase", "index": 1, "title": "Read"}
DONE = {"type": "workflow_agent", "index": 1, "phaseIndex": 1, "phaseTitle": "Read", "label": "read api", "agentId": "a1",
        "agentType": "Explore", "model": "claude-haiku-4-5", "state": "done", "startedAt": START + 10, "queuedAt": START + 5,
        "tokens": 31000, "toolCalls": 14, "durationMs": 42000, "resultPreview": '{"bugs":2}', "lastProgressAt": START + 42000}
FAILED = {"type": "workflow_agent", "index": 2, "phaseIndex": 1, "label": "read cli", "state": "error",
          "error": "stalled", "skipped": False, "cached": False}
RUN = {"runId": "wf_abc123def456", "timestamp": "2026-11-19T09:01:30.000Z", "taskId": "wf1", "script": SCRIPT,
       "scriptPath": "/p/s/wf.js", "args": {"pr": 12}, "result": {"bugs": 3, "note": "a < b"}, "agentCount": 2, "logs": ["began"],
       "durationMs": 90000, "summary": "Review the diff", "workflowName": "review", "status": "completed", "startTime": START,
       "phases": ["Read"], "workflowProgress": [PHASE, DONE, FAILED], "totalTokens": 52000, "totalToolCalls": 25}


class ARunReadBack(unittest.TestCase):
    """What `replay_workflows` tells of a run's file."""

    def session(self, slot):
        """A daemon, and the path of a session's file whose last entry is a Workflow
        call's answer (run `wf_abc123def456`, task `wf1`, call `toolu_w`)."""
        d, _ = tb.running(slot)
        ran = dict(t4.entry("user", "w-out", "u1", ""), toolUseResult={"taskType": "local_workflow", "taskId": "wf1", "runId": "wf_abc123def456"})
        ran["message"]["content"] = [{"type": "tool_result", "tool_use_id": "toolu_w", "content": "started"}]
        path = tb.transcript("sess-" + slot, d.cwd, [t4.entry("user", "u1", None, "review it"), ran])
        os.makedirs(os.path.join(os.path.splitext(path)[0], "workflows"))
        return d, path

    def told(self, slot, run, raw=None):
        """The run's lines, as (data, t), with the file holding `run` (`raw`: these very
        letters)."""
        d, path = self.session(slot)
        with open(os.path.join(os.path.splitext(path)[0], "workflows", "wf_abc123def456.json"), "w") as f:
            f.write(raw if raw is not None else json.dumps(run))
        lines = []
        d.replay_history("sess-" + slot, put=lambda kind, data, limit=None, t=None: lines.append((kind, data, t)))
        return [(data, t) for kind, data, t in lines if kind == "c"]

    def test_a_run_is_told_as_a_live_one_tells_itself(self):
        (started, at), (progress, _), (updated, _), (ended, ended_at) = self.told("wf15a", RUN)
        # It began when the file says, with its script as the task's prompt.
        self.assertEqual((started["subtype"], started["task_type"], started["workflow_name"], started["description"], started["prompt"], at),
                         ("task_started", "local_workflow", "review", "Review the diff", SCRIPT, START))
        # Where its phases and agents stood, and the run's totals as `usage` has them.
        self.assertEqual((progress["workflow_progress"], progress["usage"]),
                         ([PHASE, DONE, FAILED], {"total_tokens": 52000, "tool_uses": 25, "duration_ms": 90000}))
        self.assertEqual(updated["patch"], {"status": "completed", "end_time": START + 90000})
        # Its end, when it was: what it returned as JSON, as Claude was told it.
        self.assertEqual((ended["subtype"], ended["status"], ended["usage"], ended["workflow_result"], ended_at),
                         ("task_notification", "completed", progress["usage"], '{"bugs":3,"note":"a < b"}', START + 90000))
        for line in (started, progress, updated, ended):
            self.assertEqual((line["type"], line["task_id"], line["tool_use_id"]), ("system", "wf1", "toolu_w"))

    def test_a_run_that_failed_says_why_and_one_that_was_stopped_is_stopped(self):
        failed = dict(RUN, status="failed", error="TypeError: agent is not a function", result=None)
        _, _, (updated, _), (ended, _) = self.told("wf15b", failed)
        self.assertEqual(updated["patch"], {"status": "failed", "error": "TypeError: agent is not a function", "end_time": START + 90000})
        self.assertEqual((ended["status"], "workflow_result" in ended), ("failed", False))
        # ("killed" is the file's word and `task_updated`'s; the news of an end says "stopped".)
        _, _, (updated, _), (ended, _) = self.told("wf15c", dict(RUN, status="killed"))
        self.assertEqual((updated["patch"]["status"], ended["status"], "workflow_result" in ended), ("killed", "stopped", False))
        # A file without the word: failed where it has an error, as Claude Code reads its own.
        _, _, (updated, _), _ = self.told("wf15d", {"workflowProgress": [], "error": "boom"})
        self.assertEqual(updated["patch"], {"status": "failed", "error": "boom"})

    def test_a_field_of_the_wrong_kind_is_not_told(self):
        hostile = {
            "script": 5, "summary": ["no"], "workflowName": {"a": 1}, "status": 7, "error": {"why": "x"}, "startTime": "yesterday",
            "durationMs": True, "totalTokens": "9", "totalToolCalls": -4, "result": {"deep": [1, {"er": None}]},
            "workflowProgress": [
                "a row", 7, None, ["x"], {"type": "phase", "title": "No such row"}, {"type": "workflow_log", "message": "began"},
                {"type": "workflow_agent", "index": 3, "label": {"not": "a word"}, "state": "done", "tokens": [1], "model": None,
                 "durationMs": -1, "cached": True, "startedAt": 1.5, "nested": {"a": {"b": "c"}}},
            ],
        }
        (started, at), (progress, _), (updated, _), (ended, ended_at) = self.told("wf15e", hostile)
        self.assertEqual((started["prompt"], started["description"], started["workflow_name"], at), (None, None, None, None))
        self.assertEqual(progress["workflow_progress"], [{"type": "workflow_agent", "index": 3, "state": "done", "cached": True, "startedAt": 1.5}])
        self.assertNotIn("usage", progress)
        self.assertEqual((updated["patch"], ended["status"], ended_at), ({"status": "completed"}, "completed", None))
        self.assertEqual(ended["workflow_result"], '{"deep":[1,{"er":null}]}')
        # Numbers no count is: not a number at all, without end, past what the pane's hold.
        raw = json.dumps(dict(RUN, workflowProgress=[])).replace(str(START), "NaN").replace("90000", "Infinity").replace("52000", "1e400")
        (_, at), (progress, _), (updated, _), _ = self.told("wf15f", None, raw=raw)
        self.assertEqual((at, progress["usage"], updated["patch"]), (None, {"tool_uses": 25}, {"status": "completed"}))
        # No list of rows, a file that is no JSON, one that is not an object: nothing is told.
        for slot, raw in (("wf15g", json.dumps(dict(RUN, workflowProgress={"0": PHASE}))), ("wf15h", '{"script": '), ("wf15i", "[1, 2]")):
            self.assertEqual(self.told(slot, None, raw=raw), [])

    def test_what_is_long_is_cut_and_what_is_many_is_bounded(self):
        # A script of a million letters is cut as any long line of the log is.
        d, path = self.session("wf15j")
        many = [dict(DONE, index=n) for n in range(bridge.RUN_ROWS + 500)]
        with open(os.path.join(os.path.splitext(path)[0], "workflows", "wf_abc123def456.json"), "w") as f:
            json.dump(dict(RUN, script="x" * 1000000, result="r" * 50000, workflowProgress=many), f)
        d.replay_history("sess-wf15j")
        of = {e["d"]["subtype"]: e["d"] for e in tb.log_of(d) if e["k"] == "c" and e["d"].get("task_id") == "wf1"}
        self.assertEqual(sorted(of), ["task_notification", "task_progress", "task_started", "task_updated"])
        self.assertLess(len(of["task_started"]["prompt"]), bridge.BIG + 100)
        self.assertIn("characters cut", of["task_started"]["prompt"])
        # What it returned: where Claude Code cuts what it tells Claude.
        self.assertLess(len(of["task_notification"]["workflow_result"]), bridge.RUN_RESULT + 100)
        self.assertIn("truncated", of["task_notification"]["workflow_result"])
        # So many rows and no more (the log may cut the list of them further, as a live run's).
        lines = self.told("wf15k", dict(RUN, workflowProgress=many))
        self.assertEqual(len(lines[1][0]["workflow_progress"]), bridge.RUN_ROWS)
        # A row of very many fields keeps its first ones.
        wide = dict(PHASE, **{"field%d" % n: n for n in range(500)})
        self.assertEqual(len(self.told("wf15l", dict(RUN, workflowProgress=[wide]))[1][0]["workflow_progress"][0]), 64)
        # A file past the bound is not read.
        with mock.patch.object(bridge, "RUN_FILE", 100):
            self.assertEqual(self.told("wf15m", RUN), [])


if __name__ == "__main__":
    unittest.main()
