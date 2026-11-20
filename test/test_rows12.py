"""Pass 7, the rows lens: what the daemon has of 7B2 and 7B6.
Run: python3 -m unittest discover -s test -p 'test_rows12.py'
"""
import json
import tempfile
import unittest

import test_bridge as tb
import test_daemon7 as t7

bridge = tb.bridge

ORIGIN = {"kind": "task-notification", "producer": "session-task"}


def news(body):
    return "<task-notification>\n%s\n</task-notification>" % body


def ended(report):
    """An agent's end as Claude Code tells it (2.1.328), its report given."""
    return news("<task-id>a1</task-id>\n<tool-use-id>toolu_1</tool-use-id>\n<output-file>/tmp/x/tasks/a1.output</output-file>\n"
                "<status>completed</status>\n<summary>Agent \"review the store\" finished</summary>\n<result>%s</result>\n"
                "<usage><subagent_tokens>16298</subagent_tokens></usage>" % report)


def seen(line):
    return news("<task-id>w1</task-id>\n<summary>Monitor event: \"watch the log\"</summary>\n<event>%s</event>" % line)


class NewsOfATaskIsReadByItsOwnTags(unittest.TestCase):
    """7B2: the daemon reads the session's file as it grows for the news the stream does
    not carry: what a watch saw, the late answer of a call that stepped aside. It knew
    them by "<event>" or "<task-type>tool_call</task-type>" anywhere in the line, so news
    of an agent's end whose report quotes either (a review of this code) was taken for
    one of them. The tags are read where Claude Code puts them (`news_tags`), and what a
    report or a watch's line holds is nobody's tag."""

    watching = t7.ACallsLateResult.watching

    def test_a_report_and_a_line_hold_anything(self):
        quoting = "it reads <event>tock</event> and <task-type>tool_call</task-type>, then </result> itself"
        tags = bridge.news_tags(ended(quoting))
        self.assertEqual(tags.get("result"), quoting)
        self.assertEqual((tags.get("status"), tags.get("event"), tags.get("task-type")), ("completed", None, None))
        line = "<status>completed</status><result>x</result></event> and on"
        tags = bridge.news_tags(seen(line))
        self.assertEqual(tags.get("event"), line)
        self.assertEqual((tags.get("status"), tags.get("result"), tags.get("task-id")), (None, None, "w1"))
        self.assertEqual(bridge.news_tags(t7.LATER).get("task-type"), "tool_call")
        # A message that only speaks of such news has none of its tags.
        self.assertEqual(bridge.news_tags("what is an <event> in a task-notification?"), {})

    def test_only_what_the_stream_does_not_carry_is_taken_from_the_file(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-rows12a", cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        d = tb.a_daemon("rows12a", cwd=cwd, resume="sess-rows12a")
        d.spawn(d.session_id)
        looks = self.watching(d)
        self.assertTrue(tb.until(lambda: looks() >= 1))

        def entry(uuid, content):
            return {"type": "user", "uuid": uuid, "parentUuid": "a1", "origin": ORIGIN, "message": {"role": "user", "content": content}}

        # An agent's end whose report quotes both marks: the stream has it itself.
        quoting = entry("end-1", ended("it reads <event>tock</event> and <task-type>tool_call</task-type>"))
        # What a watch saw, the line itself full of tags; and a call's late answer.
        saw = entry("saw-1", seen("<status>completed</status><result>x</result>"))
        late = entry("late-1", t7.LATER)
        with open(path, "a") as f:
            for e in (quoting, saw, late):
                f.write(json.dumps(e) + "\n")
        self.assertTrue(tb.until(lambda: len([e for e in tb.log_of(d) if e["d"].get("from_file")]) >= 2, 3))
        self.assertTrue(tb.until(lambda: looks() >= 3))
        got = [e["d"] for e in tb.log_of(d) if e["d"].get("from_file")]
        self.assertEqual([(line["uuid"], line["message"]["content"]) for line in got],
                         [("saw-1", saw["message"]["content"]), ("late-1", t7.LATER)])
        # (Not taken, so not marked as written either: the stream's own copy of it is.)
        self.assertTrue(d.news_once("end-1"))


if __name__ == "__main__":
    unittest.main()
