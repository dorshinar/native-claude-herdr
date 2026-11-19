"""Send now: a message that waits behind a running turn is told to Claude Code as one to
take at once (the `interrupt` request with send_now), by real Daemon objects over a
stand-in for Claude Code. Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import json
import unittest

# The daemon's tests set the run up and have the stand-ins: used from there.
import test_bridge as tb

SENDS_NOW = "interrupt_send_now_v1"
KNOWS = ["interrupt_receipt_v1", "interrupt_cancel_queued_v1", SENDS_NOW]
OLDER = ["interrupt_receipt_v1", "interrupt_cancel_queued_v1"]


class TakesNow(tb.Queues):
    """A stand-in that answers Send now as Claude Code 2.1.328 was seen to: `says_now` is
    what its answer's send_now reads ('stopped' also ends the turn, and what waits starts
    one). Anything else it is told is a Stop, answered as `Queues` answers it."""

    says_now = "delivering"

    def stops(self, message):
        request = message["request"]
        if request.get("send_now") is not True or request.get("cancel_queued"):
            return super().stops(message)
        named = request.get("message_uuid")
        waiting = [u for u in self.waits if not named or u == named]
        said = self.says_now if waiting else "nothing_waiting"
        self.says({"type": "control_response", "response": {"subtype": "success", "request_id": message["request_id"],
                                                             "response": {"still_queued": list(self.waits), "send_now": said}}})
        if said == "stopped":
            self.says({"type": "result", "subtype": "error_during_execution", "is_error": True})
            self.ran.extend(self.waits)
            self.waits = []


def working(slot, capabilities=KNOWS, says_now="delivering"):
    """A daemon whose Claude Code runs a turn ("t1") and has said what it can do."""
    d = tb.started_as(tb.a_daemon(slot), TakesNow)
    d.spawn(None)
    claude = d.started[-1]
    claude.says_now = says_now
    d.handle({"op": "user", "text": "a long one", "uuid": "t1"})
    if capabilities is not None:
        d.on_message({"type": "system", "subtype": "init", "session_id": "s-" + slot, "capabilities": capabilities})
    return d, claude


def frames(claude, kind):
    return [m for m in claude.got if m.get("type") == kind]


def logged(d, kind, key=None):
    return [e["d"] for e in tb.log_of(d) if e["d"].get("type") == kind and (key is None or e["k"] == key)]


class SendNow(unittest.TestCase):
    def test_send_now_is_asked_of_claude_code_as_no_stop_and_names_the_message(self):
        d, claude = working("f2a")
        d.handle({"op": "user", "text": "say hi", "uuid": "t2", "person": True})
        reply = d.handle({"op": "interrupt", "send_now": True, "message_uuid": "t2", "wait": 5})
        self.assertEqual(claude.asked("interrupt")[-1]["request"], {"subtype": "interrupt", "send_now": True, "message_uuid": "t2"})
        # The answer comes back whole: what Claude Code did is its `send_now`.
        self.assertEqual((reply["ok"], reply["timeout"]), (True, False))
        self.assertEqual(reply["response"]["response"], {"still_queued": ["t2"], "send_now": "delivering"})
        # Nothing was cancelled and no turn was ended: the message still waits there.
        self.assertEqual((claude.waits, claude.ran, claude.working), (["t2"], ["t1"], True))
        # Request and answer are in the log, for every pane of the conversation.
        asked = [e for e in logged(d, "control_request", "u") if e["request"].get("send_now")]
        self.assertEqual([e["request"] for e in asked], [{"subtype": "interrupt", "send_now": True, "message_uuid": "t2"}])
        # (The answer's line is written by the thread that reads Claude Code, after it
        # gave the answer to the command that waited: a moment later on a busy machine.)
        self.assertTrue(tb.until(lambda: tb.answers_in_log(d, asked[0]["request_id"])))
        self.assertEqual([e["response"]["response"]["send_now"] for e in tb.answers_in_log(d, asked[0]["request_id"])
                          for e in [e["d"]]], ["delivering"])

    def test_the_key_names_no_message_and_every_waiting_one_counts(self):
        d, claude = working("f2b")
        d.handle({"op": "user", "text": "one", "uuid": "t2", "person": True})
        d.handle({"op": "user", "text": "two", "uuid": "t3", "person": True})
        reply = d.handle({"op": "interrupt", "send_now": True, "wait": 5})
        self.assertEqual(claude.asked("interrupt")[-1]["request"], {"subtype": "interrupt", "send_now": True})
        self.assertEqual(reply["response"]["response"], {"still_queued": ["t2", "t3"], "send_now": "delivering"})

    def test_a_claude_code_that_does_not_know_send_now_is_asked_nothing(self):
        # It would read the request as a plain interrupt and stop the turn: that is Stop's.
        for slot, capabilities in (("f2c", OLDER), ("f2d", None)):
            d, claude = working(slot, capabilities)
            d.handle({"op": "user", "text": "say hi", "uuid": "t2", "person": True})
            reply = d.handle({"op": "interrupt", "send_now": True, "message_uuid": "t2", "wait": 5})
            self.assertEqual(reply["ok"], False, slot)
            self.assertIn("Send now", reply["error"])
            self.assertEqual(claude.asked("interrupt"), [], slot)
            self.assertEqual((claude.waits, claude.working), (["t2"], True), slot)
            self.assertEqual([e for e in logged(d, "control_request", "u") if e["request"].get("subtype") == "interrupt"], [], slot)

    def test_what_claude_code_can_do_is_read_again_when_it_is_started_again(self):
        d, claude = working("f2e")
        self.assertIn(SENDS_NOW, d.capabilities)
        d.handle({"op": "restart", "resume": False, "reason": "clear"})
        # The new one has not said what it knows: nothing is taken from the one before.
        self.assertNotIn(SENDS_NOW, d.capabilities)

    def test_send_now_never_cancels_what_waits_whatever_else_the_command_says(self):
        d, claude = working("f2f")
        d.handle({"op": "user", "text": "one", "uuid": "t2", "person": True})
        d.handle({"op": "user", "text": "two", "uuid": "t3", "person": True})
        d.handle({"op": "interrupt", "send_now": True, "cancel_queued": True, "message_uuid": "t3", "wait": 5})
        self.assertEqual(claude.asked("interrupt")[-1]["request"], {"subtype": "interrupt", "send_now": True, "message_uuid": "t3"})
        self.assertEqual(claude.waits, ["t2", "t3"])
        self.assertEqual([e for e in logged(d, "command_lifecycle") if e.get("state") == "cancelled"], [])

    def test_a_stop_is_still_a_stop(self):
        d, claude = working("f2g")
        d.handle({"op": "user", "text": "one", "uuid": "t2", "person": True})
        d.handle({"op": "interrupt", "cancel_queued": True, "wait": 5})
        self.assertEqual(claude.asked("interrupt")[-1]["request"], {"subtype": "interrupt", "cancel_queued": True})
        self.assertEqual(claude.waits, [])
        d.handle({"op": "interrupt"})
        self.assertEqual(claude.asked("interrupt")[-1]["request"], {"subtype": "interrupt"})

    def test_the_message_is_never_written_a_second_time(self):
        d, claude = working("f2h")
        d.handle({"op": "user", "text": "say hi", "uuid": "t2", "person": True})
        for _ in range(2):
            d.handle({"op": "interrupt", "send_now": True, "message_uuid": "t2", "wait": 5})
        # (And the pane's own second send of it, after an answer that was lost.)
        self.assertEqual(d.handle({"op": "user", "text": "say hi", "uuid": "t2", "person": True}), {"ok": True, "again": True})
        self.assertEqual([m.get("uuid") for m in frames(claude, "user")], ["t1", "t2"])
        self.assertEqual([m["request"].get("send_now") for m in claude.asked("interrupt")], [True, True])

    def test_each_answer_of_claude_code_is_passed_back_as_it_is(self):
        # Nothing waits: Claude Code did nothing, and says so.
        d, claude = working("f2i")
        reply = d.handle({"op": "interrupt", "send_now": True, "message_uuid": "t1", "wait": 5})
        self.assertEqual(reply["response"]["response"], {"still_queued": [], "send_now": "nothing_waiting"})
        self.assertEqual(claude.working, True)
        # It stopped the turn for the message: the turn's end follows, as the log has it.
        d, claude = working("f2j", says_now="stopped")
        d.handle({"op": "user", "text": "say hi", "uuid": "t2", "person": True})
        reply = d.handle({"op": "interrupt", "send_now": True, "message_uuid": "t2", "wait": 5})
        self.assertEqual(reply["response"]["response"]["send_now"], "stopped")
        self.assertTrue(tb.until(lambda: logged(d, "result")))
        self.assertEqual(claude.ran, ["t1", "t2"])

    def test_no_answer_in_time_is_said_as_that(self):
        d, claude = working("f2k")
        claude.deaf = True
        d.handle({"op": "user", "text": "say hi", "uuid": "t2", "person": True})
        reply = d.handle({"op": "interrupt", "send_now": True, "message_uuid": "t2", "wait": 0.05})
        self.assertEqual((reply["ok"], reply["timeout"], reply["response"]), (True, True, None))
        self.assertEqual(claude.asked("interrupt")[-1]["request"].get("send_now"), True)


class APersonsMessage(unittest.TestCase):
    """Claude Code lets a waiting message into the running turn (the call the turn waits
    for goes on in the background) only when every message that waits is said to be a
    person's own; with any other among them it stops the turn. Seen with 2.1.328:
    `delivering` against `stopped`. Who the person is, the pane says (who pressed)."""

    def test_only_a_message_the_pane_calls_the_persons_is_said_to_be_one(self):
        d, claude = working("f2m")
        d.handle({"op": "user", "text": "say hi", "uuid": "t2", "person": True})
        self.assertEqual(frames(claude, "user")[-1].get("origin"), {"kind": "human"})
        # What no person typed (a command the pane sends, a script's message) is not.
        d.handle({"op": "user", "text": "/compact", "uuid": "t3"})
        d.handle({"op": "user", "text": "from a script", "uuid": "t4", "person": False})
        self.assertEqual([m.get("origin") for m in frames(claude, "user")], [None, {"kind": "human"}, None, None])
        # (The log's own line of a message is as before: the pane reads the same members.)
        self.assertEqual(sorted(logged(d, "user", "u")[1]), ["files", "images", "local", "text", "type", "uuid"])

    def test_every_message_of_the_person_is_said_so_the_one_that_opens_a_turn_too(self):
        """The first message of a turn may still wait when Send now is pressed: unmarked,
        it had Claude Code cut the turn for the one behind it. So has a "/" command."""
        d = tb.started_as(tb.a_daemon("f2n"), TakesNow)
        d.spawn(None)
        claude = d.started[-1]
        human = {"kind": "human"}
        d.handle({"op": "user", "text": "a long one", "uuid": "t1", "person": True})
        d.handle({"op": "user", "text": "behind it", "uuid": "t2", "person": True})
        d.handle({"op": "user", "text": "/compact", "uuid": "t3", "person": True})
        # Once the turn is over the next message opens one again.
        d.on_message({"type": "result", "subtype": "success"})
        claude.working = False
        d.handle({"op": "user", "text": "the next", "uuid": "t4", "person": True})
        self.assertEqual([m.get("origin") for m in frames(claude, "user")], [human, human, human, human])
        # Whatever state the daemon takes Claude Code to be in.
        for state in ("idle", "starting", "running", "requires_action"):
            d.state = state
            self.assertEqual(d.user_frame({"text": "hi", "person": True}).get("origin"), human, state)
            self.assertNotIn("origin", d.user_frame({"text": "hi"}), state)


if __name__ == "__main__":
    unittest.main()
