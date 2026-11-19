"""What the daemon hands the pane of a session's file, for the rows: who decided that a
call may run. Claude Code 2.1.328 keeps it on the answer's entry (`permissionDecision`;
no `reasonType` where the person was asked on a card), and the pane reads from it that
the time between a call and its answer was partly the person's (mod/store.js
`timeReadBack`).
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import json
import os
import tempfile
import unittest

import test_bridge as tb

bridge = tb.bridge


class WhoDecidedACall(unittest.TestCase):
    def test_history_keeps_who_decided_that_a_call_may_run(self):
        asked = {"decision": "accept", "source": "user_temporary", "grantScope": "once", "reasonCode": "unknown"}
        entries = [
            {"type": "user", "uuid": "a", "parentUuid": None, "message": {"role": "user", "content": "write it"}},
            {"type": "assistant", "uuid": "b", "parentUuid": "a", "timestamp": "2026-11-19T13:37:02.121Z",
             "message": {"id": "m1", "role": "assistant",
                         "content": [{"type": "tool_use", "id": "t1", "name": "Write", "input": {"file_path": "/a"}}]}},
            {"type": "user", "uuid": "c", "parentUuid": "b", "timestamp": "2026-11-19T13:37:30.336Z",
             "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "t1", "content": "ok"}]},
             "toolUseResult": {"type": "create"}, "sourceToolAssistantUUID": "b", "permissionDecision": asked},
        ]
        path = os.path.join(tempfile.mkdtemp(prefix="mc-test-rows5-"), "s.jsonl")
        with open(path, "w") as f:
            for e in entries:
                f.write(json.dumps(e) + "\n")
        read, _ = bridge.read_history(path)
        self.assertEqual([e["uuid"] for e in read], ["a", "b", "c"])
        self.assertEqual(read[2].get("permissionDecision"), asked)
        # (What the pane has no use for is still left out.)
        self.assertNotIn("sourceToolAssistantUUID", read[2])

    def test_history_keeps_that_a_prompt_was_a_wake_up(self):
        """The prompt a loop's wake-up or a schedule began a turn with is written as a
        message of the person's, marked `wakeupSource`: the pane says "The loop woke up"
        for it, as it does live (mod/store.js)."""
        entries = [
            {"type": "user", "uuid": "a", "parentUuid": None, "message": {"role": "user", "content": "/loop say tick"}},
            {"type": "user", "uuid": "b", "parentUuid": "a", "wakeupSource": "loop_wakeup", "turnOrigin": "scheduled",
             "message": {"role": "user", "content": "<command-name>/loop</command-name>"}},
        ]
        path = os.path.join(tempfile.mkdtemp(prefix="mc-test-rows5-"), "s.jsonl")
        with open(path, "w") as f:
            for e in entries:
                f.write(json.dumps(e) + "\n")
        read, _ = bridge.read_history(path)
        self.assertEqual([e.get("wakeupSource") for e in read], [None, "loop_wakeup"])


if __name__ == "__main__":
    unittest.main()
