"""Pass 10: the daemon's denial (Claude Code may not write in my-claude's own folder)
goes as a layer of its own where the conversation names `--settings`.

It was merged into a copy of his settings, named in place of his file. A copy meant
something else than his file in one way after another (9D4, 10D1, 10D2, 10Q2, 10Q4:
rules and sandbox paths read from the file's folder, a link, a folder's name read as a
pattern), his file was no longer the one Claude Code guards against writes (10Q1), and
the copy kept his tokens in the slot's folder (10D3, 10R5). His settings go as he gave
them; the denial is given to the running Claude Code right behind `initialize`
(`apply_flag_settings`), and a message waits for the answer.

python3 -B -m unittest discover -s test -p 'test_main10.py'
"""
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_bridge as tb  # noqa: E402

bridge = tb.bridge  # (the tests' own: its state folder is the run's, never the person's)

OWN = {"env": {"TOKEN": "s3cret-token"}, "permissions": {"deny": ["Edit(/secret/**)"]}}
# The denial in literal values: the run's state folder, by its name and (where that is
# reached through a link) by where it leads. Never `kept_from_claude()` against itself.
PLACES = list(dict.fromkeys([os.path.abspath(bridge.STATE), os.path.realpath(bridge.STATE)]))
DENIAL = {"permissions": {"deny": ["Edit(/%s/**)" % place for place in PLACES]},
          "sandbox": {"filesystem": {"denyWrite": PLACES}}}


def answers(claude, subtype, nth=1, response=None, after=0.0):
    """The stand-in answers the nth request of a kind, once the daemon has sent it."""
    def run():
        deadline = time.time() + 10
        while time.time() < deadline and len(claude.asked(subtype)) < nth:
            time.sleep(0.01)
        if len(claude.asked(subtype)) < nth:
            return
        time.sleep(after)
        rid = claude.asked(subtype)[nth - 1]["request_id"]
        claude.says({"type": "control_response", "response": response or {"subtype": "success", "request_id": rid, "response": {}}}
                    if response is None else {"type": "control_response", "response": dict(response, request_id=rid)})
    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    return thread


def users(claude):
    return [m for m in claude.got if m.get("type") == "user"]


def until(what, seconds=5):
    deadline = time.time() + seconds
    while time.time() < deadline:
        if what():
            return True
        time.sleep(0.01)
    return bool(what())


class HisSettingsGoAsHeGaveThem(unittest.TestCase):
    def tearDown(self):
        tb.put_away()

    def test_with_none_of_his_the_daemons_own_stand_first_and_nothing_is_left_for_later(self):
        args, later = bridge.with_denial(["--debug", "--", "tail"])
        self.assertEqual((args[0], json.loads(args[1]), args[2:], later), ("--settings", DENIAL, ["--debug", "--", "tail"], False))

    def test_with_his_own_the_arguments_are_untouched_and_the_denial_is_for_later(self):
        for args in (["--settings", "own.json"], ["--settings=own.json", "--debug"], ["--settings", json.dumps(OWN)],
                     ["--settings", "a.json", "--settings", "b.json"], ["--settings", "no-such-file.json"], ["--settings", "[]"]):
            self.assertEqual(bridge.with_denial(args), (args, True), args)

    def test_nothing_of_his_is_copied_and_the_layer_is_asked_right_behind_initialize(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        with open(os.path.join(cwd, "own.json"), "w") as f:
            json.dump(OWN, f)
        d = tb.a_daemon("m10a", cwd=cwd, args=["--settings", "own.json"])
        # (A copy an earlier version of the daemon kept in the slot goes at the start.)
        with open(os.path.join(d.dir, "settings.json"), "w") as f:
            json.dump(OWN, f)
        d.spawn(None)
        claude = d.started[-1]
        self.assertEqual(claude.argv[-2:], ["--settings", "own.json"])
        self.assertFalse(os.path.exists(os.path.join(d.dir, "settings.json")))
        kinds = [m["request"]["subtype"] for m in claude.got if m.get("type") == "control_request"]
        self.assertEqual(kinds[:2], ["initialize", "apply_flag_settings"])
        self.assertEqual(claude.asked("apply_flag_settings")[0]["request"]["settings"], DENIAL)
        with open(os.path.join(d.dir, "events.jsonl")) as f:
            log = f.read()
        self.assertNotIn("s3cret-token", log)
        self.assertNotIn("apply_flag_settings", log, "the daemon's own asking is not the pane's to show")

    def test_without_settings_of_his_no_layer_is_asked_and_no_message_waits(self):
        d = tb.a_daemon("m10b")
        d.spawn(None)
        claude = d.started[-1]
        self.assertEqual(claude.asked("apply_flag_settings"), [])
        self.assertTrue(d.guard.answered.is_set())

    def test_a_message_waits_for_claude_codes_answer_to_the_layer(self):
        d = tb.a_daemon("m10c", args=["--settings", json.dumps(OWN)])
        d.spawn(None)
        claude = d.started[-1]
        sending = threading.Thread(target=lambda: d.handle({"op": "user", "text": "hello", "uuid": "m1"}), daemon=True)
        sending.start()
        time.sleep(0.3)
        self.assertEqual(users(claude), [], "not before Claude Code answered")
        answers(claude, "apply_flag_settings")
        self.assertTrue(until(lambda: len(users(claude)) == 1))
        sending.join(5)
        self.assertEqual(tb.notes(d, "error"), [])
        self.assertEqual(tb.notes(d, "said"), [], "no red line before it: nothing to say \"after all\" of")
        # Answered once, the next message does not wait.
        began = time.time()
        d.handle({"op": "user", "text": "again", "uuid": "m2"})
        self.assertLess(time.time() - began, 1)

    def test_a_claude_code_that_refuses_gets_the_message_and_the_pane_is_told_once(self):
        d = tb.a_daemon("m10d0", args=["--settings", json.dumps(OWN)])
        d.spawn(None)
        claude = d.started[-1]
        answers(claude, "apply_flag_settings", response={"subtype": "error", "error": "Unsupported control request subtype."})
        d.handle({"op": "user", "text": "hello", "uuid": "m1"})
        d.handle({"op": "user", "text": "again", "uuid": "m2"})
        self.assertEqual(len(users(claude)), 2)
        self.assertEqual([note["text"] for note in tb.notes(d, "error")],
                         [bridge.NOT_KEPT_OUT % (bridge.STATE, "Unsupported control request subtype")])

    def test_one_that_gives_no_answer_in_time_gets_the_message_and_the_next_at_once_and_a_late_yes_is_said(self):
        with mock.patch.object(bridge, "GUARD_S", 0.3):
            d = tb.a_daemon("m10d1", args=["--settings", json.dumps(OWN)])
            d.spawn(None)
            claude = d.started[-1]
            d.handle({"op": "user", "text": "hello", "uuid": "m1"})
            began = time.time()
            d.handle({"op": "user", "text": "again", "uuid": "m2"})
            self.assertLess(time.time() - began, 0.2, "the second does not wait its time again")
            self.assertEqual(len(users(claude)), 2)
            self.assertEqual([note["text"] for note in tb.notes(d, "error")], [bridge.NOT_YET_KEPT_OUT % (bridge.STATE, 0.3)])
            self.assertEqual(tb.notes(d, "said"), [])
            answers(claude, "apply_flag_settings")
            self.assertTrue(until(lambda: tb.notes(d, "said")))
            self.assertEqual([note["text"] for note in tb.notes(d, "said")], [bridge.KEPT_OUT_AFTER_ALL % bridge.STATE])

    def test_a_claude_code_that_ended_is_not_waited_for(self):
        """10P1: every Enter on a conversation whose settings file was gone waited ten
        seconds to fail, another message and a "!" line behind it, under a line about
        no answer."""
        d = tb.a_daemon("m10p", args=["--settings", "no-such-file.json"])
        d.spawn(None)
        claude = d.started[-1]
        claude.end(1)
        self.assertTrue(until(lambda: not d.running()))
        began = time.time()
        with self.assertRaises(bridge.Shut):
            d.kept_out()
        self.assertLess(time.time() - began, 1)
        self.assertEqual(tb.notes(d, "error"), [])
        self.assertFalse(d.guard.gave_up)

    def test_the_gate_is_one_claude_codes_a_wait_on_the_one_before_opens_nothing(self):
        """10H2: kept on the daemon as one event, a message that had waited out the
        Claude Code before set the gate of the next one."""
        with mock.patch.object(bridge, "GUARD_S", 0.5):
            d = tb.a_daemon("m10h", args=["--settings", json.dumps(OWN)])
            d.spawn(None)
            first = d.started[-1]
            first_guard = d.guard  # (the daemon's own, of the first start)
            ended = []

            def waits():
                try:
                    d.kept_out()
                except bridge.Shut as e:
                    ended.append(str(e))
            waiting = threading.Thread(target=waits, daemon=True)
            waiting.start()
            time.sleep(0.1)
            began = time.time()
            d.spawn(None)
            second = d.started[-1]
            waiting.join(5)
            self.assertEqual(ended, [bridge.STARTED_AGAIN], "its message is not for the second (11D1)")
            self.assertLess(time.time() - began, 0.3, "the wait on the first ends with it, not at its own time")
            self.assertIsNot(first, second)
            self.assertIsNot(d.guard, first_guard)
            self.assertFalse(d.guard.answered.is_set(), "the second has not answered")
            self.assertFalse(d.guard.gave_up)
            self.assertFalse(first_guard.gave_up, "nobody waited the first out")
            self.assertEqual(tb.notes(d, "error"), [], "no red line for a Claude Code that is gone")
            # A late answer of the first is the first's too.
            d.guarded(first_guard, {"subtype": "success", "response": {}})
            self.assertTrue(first_guard.answered.is_set())
            self.assertFalse(d.guard.answered.is_set())
            self.assertEqual(tb.notes(d, "said"), [])

    def test_the_persons_restart_lets_the_line_be_said_again(self):
        """10W1: the line names /restart as the way to try again; said once for a daemon,
        a second refusal after the restart was silent, and the rule was taken as in force."""
        refusal = {"subtype": "error", "error": "no"}
        d = tb.a_daemon("m10r", args=["--settings", json.dumps(OWN)])
        d.spawn(None)
        answers(d.started[-1], "apply_flag_settings", response=refusal)
        self.assertTrue(until(lambda: len(tb.notes(d, "error")) == 1))
        # A wake or a /clear is a start too, and says nothing again.
        d.handle({"op": "restart", "resume": False, "reason": "clear"})
        answers(d.started[-1], "apply_flag_settings", response=refusal)
        self.assertTrue(until(d.guard.answered.is_set))
        self.assertEqual(len(tb.notes(d, "error")), 1)
        d.handle({"op": "restart", "reason": "restart"})
        answers(d.started[-1], "apply_flag_settings", response=refusal)
        self.assertTrue(until(lambda: len(tb.notes(d, "error")) == 2))

    def test_every_start_gives_the_layer_again_and_waits_again(self):
        d = tb.a_daemon("m10e", args=["--settings", json.dumps(OWN)])
        d.spawn(None)
        first = d.started[-1]
        answers(first, "apply_flag_settings")
        self.assertTrue(until(d.guard.answered.is_set))
        d.spawn(None)
        second = d.started[-1]
        self.assertIsNot(first, second)
        self.assertFalse(d.guard.answered.is_set(), "the Claude Code before it answered; this one has not")
        self.assertEqual(len(second.asked("apply_flag_settings")), 1)

    def test_add_dir_gives_the_layer_whole_so_that_the_denial_stays_in_it(self):
        extra = tempfile.mkdtemp(prefix="mc-test-extra-")
        d = tb.a_daemon("m10f", args=["--settings", json.dumps(OWN)])
        d.spawn(None)
        claude = d.started[-1]
        answers(claude, "apply_flag_settings", nth=2)
        self.assertTrue(d.handle({"op": "adddir", "path": extra})["ok"])
        patch = claude.asked("apply_flag_settings")[1]["request"]["settings"]
        kept = DENIAL
        self.assertEqual(patch["permissions"]["deny"], kept["permissions"]["deny"])
        self.assertEqual(patch["permissions"]["additionalDirectories"], [os.path.realpath(extra)])
        self.assertEqual(patch["sandbox"], kept["sandbox"])
        # Where the denial stands in `--settings`, the patch is the folders alone, as ever.
        d = tb.a_daemon("m10g")
        d.spawn(None)
        claude = d.started[-1]
        answers(claude, "apply_flag_settings")
        self.assertTrue(d.handle({"op": "adddir", "path": extra})["ok"])
        self.assertEqual(claude.asked("apply_flag_settings")[0]["request"]["settings"], {"permissions": {"additionalDirectories": [os.path.realpath(extra)]}})


if __name__ == "__main__":
    unittest.main()
