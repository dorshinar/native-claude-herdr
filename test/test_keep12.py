"""python3 -m unittest discover -s test -p test_keep12.py

7R3: the daemon answered "ok" to any answer of a card, whether the question still waited
or not. One that Claude Code had taken back, or that another pane had answered first, was
written to Claude Code all the same and logged as if it had counted, and the pane took
the words of a "no" for delivered. Only a question that waits is answered; any other
answer is refused with a word of its own (`over`), which the pane tells from a send that
failed.
"""
import unittest

from test_bridge import StandIn, a_daemon, bridge, log_of

NO = {"behavior": "deny", "message": "no: do it in smaller steps"}


def asks(d, rid):
    d.on_message({"type": "control_request", "request_id": rid,
                  "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": {"command": "ls"}}})


def written(d):
    return [m["response"] for m in d.proc.got if m.get("type") == "control_response"]


def logged(d):
    return [e["d"]["response"] for e in log_of(d) if e["k"] == "u" and e["d"].get("type") == "control_response"]


class AnAnswerToAQuestionThatIsOver(unittest.TestCase):
    def daemon(self, slot):
        d = a_daemon(slot)
        d.proc = StandIn()
        d.up.set()
        return d

    def test_a_question_that_waits_is_answered_as_ever(self):
        d = self.daemon("keep12-waits")
        asks(d, "r1")
        self.assertEqual(d.handle({"op": "respond", "request_id": "r1", "response": NO}), {"ok": True})
        self.assertEqual([r["request_id"] for r in written(d)], ["r1"])
        self.assertEqual([r["request_id"] for r in logged(d)], ["r1"])
        self.assertEqual(d.pending, {})

    def test_one_that_claude_code_took_back_is_refused_and_nothing_is_written(self):
        d = self.daemon("keep12-back")
        asks(d, "r1")
        d.on_message({"type": "control_cancel_request", "request_id": "r1"})
        reply = d.handle({"op": "respond", "request_id": "r1", "response": NO})
        self.assertIs(reply["ok"], False)
        self.assertIs(reply["over"], True)
        self.assertEqual(reply["error"], bridge.ANSWERED)
        self.assertEqual(written(d), [], "Claude Code asked nothing: it is told nothing")
        self.assertEqual(logged(d), [], "and the log has no answer that did not count")

    def test_of_two_answers_to_one_question_the_second_is_refused(self):
        d = self.daemon("keep12-twice")
        asks(d, "r2")
        self.assertEqual(d.handle({"op": "respond", "request_id": "r2", "response": {"behavior": "allow"}}), {"ok": True})
        reply = d.handle({"op": "respond", "request_id": "r2", "response": NO})
        self.assertEqual((reply["ok"], reply.get("over")), (False, True))
        self.assertEqual([r["response"]["behavior"] for r in written(d)], ["allow"])
        self.assertEqual([r["response"]["behavior"] for r in logged(d)], ["allow"])

    def test_one_that_was_never_asked_and_an_error_answer_too(self):
        d = self.daemon("keep12-never")
        self.assertIs(d.handle({"op": "respond", "request_id": "nobody", "response": NO}).get("over"), True)
        self.assertIs(d.handle({"op": "respond", "request_id": "nobody", "error": "the pane closed"}).get("over"), True)
        self.assertEqual(written(d), [])

    def test_an_answer_that_could_not_be_written_leaves_the_question_waiting(self):
        d = self.daemon("keep12-stuck")
        asks(d, "r3")
        write = d.write

        def stuck(obj, patience=None):
            raise bridge.Stuck("Claude Code does not take what is written to it")

        d.write = stuck
        with self.assertRaises(bridge.Stuck):
            d.handle({"op": "respond", "request_id": "r3", "response": NO})
        self.assertEqual(list(d.pending), ["r3"], "still to be answered")
        self.assertIn("r3", d.asked, "with what it asked, for the answer that follows")
        d.write = write
        self.assertEqual(d.handle({"op": "respond", "request_id": "r3", "response": NO}), {"ok": True})
        self.assertEqual([r["request_id"] for r in written(d)], ["r3"])

    def test_but_not_for_a_claude_code_that_is_gone(self):
        d = self.daemon("keep12-shut")
        asks(d, "r4")
        d.proc = None  # (nobody to write to: `write` says Shut)
        with self.assertRaises(bridge.Shut):
            d.handle({"op": "respond", "request_id": "r4", "response": NO})
        self.assertEqual(d.pending, {}, "its question went with it: nothing waits in a daemon that may be put to sleep")
        self.assertEqual(d.asked, {})


if __name__ == "__main__":
    unittest.main()
