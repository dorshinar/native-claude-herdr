"""Pass 10: the daemon's denial (Claude Code may not write in my-claude's own folder)
goes as a layer of its own where the conversation names `--settings`.

It was merged into a copy of his settings, named in place of his file. A copy meant
something else than his file in one way after another (9D4, 10D1, 10D2, 10Q2, 10Q4:
rules and sandbox paths read from the file's folder, a link, a folder's name read as a
pattern), his file was no longer the one Claude Code guards against writes (10Q1), and
the copy kept his tokens in the slot's folder (10D3, 10R5). His settings go as he gave
them; the denial is given to the running Claude Code right behind `initialize`
(`apply_flag_settings`); a message stands behind it in the pipe and waits for no answer
(11Q1), and at every start Claude Code is asked whether it holds the rule (11S2).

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
        # (A copy an earlier version of the daemon kept in the slot, his tokens in it,
        # goes when a daemon tidies its slot: at its start.)
        with open(os.path.join(d.dir, "settings.json"), "w") as f:
            json.dump(OWN, f)
        bridge.tidy_state(d.slot)
        self.assertFalse(os.path.exists(os.path.join(d.dir, "settings.json")))
        d.spawn(None)
        claude = d.started[-1]
        self.assertEqual(claude.argv[-2:], ["--settings", "own.json"])
        self.assertFalse(os.path.exists(os.path.join(d.dir, "settings.json")), "and none is made")
        kinds = [m["request"]["subtype"] for m in claude.got if m.get("type") == "control_request"]
        self.assertEqual(kinds[:2], ["initialize", "apply_flag_settings"])
        self.assertEqual(claude.asked("apply_flag_settings")[0]["request"]["settings"], DENIAL)
        with open(os.path.join(d.dir, "events.jsonl")) as f:
            log = f.read()
        self.assertNotIn("s3cret-token", log)
        self.assertNotIn("apply_flag_settings", log, "the daemon's own asking is not the pane's to show")

    def test_without_settings_of_his_no_layer_is_asked(self):
        d = tb.a_daemon("m10b")
        d.spawn(None)
        claude = d.started[-1]
        self.assertEqual(claude.asked("apply_flag_settings"), [])
        self.assertTrue(d.handle({"op": "user", "text": "hello", "uuid": "m1"})["ok"])

    def test_a_message_stands_behind_the_layer_and_waits_for_no_answer(self):
        """11Q1: Claude Code reads its input a line at a time and has taken the layer
        before it reads the next. The message waited ten seconds for the answer all
        the same (a long conversation resumed), then went under a red line that said
        it went without the rule, then "took the rule after all": both untrue."""
        d = tb.a_daemon("m10c", args=["--settings", json.dumps(OWN)])
        d.spawn(None)
        claude = d.started[-1]
        began = time.time()
        self.assertTrue(d.handle({"op": "user", "text": "hello", "uuid": "m1"})["ok"])
        self.assertLess(time.time() - began, 1, "Claude Code has answered nothing yet")
        self.assertTrue(until(lambda: len(users(claude)) == 1))
        kinds = [m["request"]["subtype"] if m.get("type") == "control_request" else m.get("type") for m in claude.got]
        self.assertLess(kinds.index("initialize"), kinds.index("apply_flag_settings"))
        self.assertLess(kinds.index("apply_flag_settings"), kinds.index("user"), "behind the layer in the pipe")
        self.assertEqual(tb.notes(d, "error"), [])
        answers(claude, "apply_flag_settings").join(5)
        time.sleep(0.1)
        self.assertEqual([e["d"].get("type") for e in tb.log_of(d) if e["k"] == "b" and e["d"].get("type") in ("error", "said")], [],
                         "its yes is no news")

    def test_a_claude_code_that_refuses_gets_the_message_and_the_pane_is_told_once(self):
        d = tb.a_daemon("m10d0", args=["--settings", json.dumps(OWN)])
        d.spawn(None)
        claude = d.started[-1]
        answers(claude, "apply_flag_settings", response={"subtype": "error", "error": "Unsupported control request subtype."}).join(5)
        d.handle({"op": "user", "text": "hello", "uuid": "m1"})
        d.handle({"op": "user", "text": "again", "uuid": "m2"})
        self.assertEqual(len(users(claude)), 2)
        self.assertTrue(until(lambda: tb.notes(d, "error")))
        self.assertEqual([note["text"] for note in tb.notes(d, "error")],
                         [bridge.NOT_TAKEN % (bridge.STATE, "Unsupported control request subtype")])

    def test_a_claude_code_that_ended_takes_no_message_and_nothing_waits(self):
        """10P1: every Enter on a conversation whose settings file was gone waited ten
        seconds to fail, under a line about no answer."""
        d = tb.a_daemon("m10p", args=["--settings", "no-such-file.json"])
        d.spawn(None)
        claude = d.started[-1]
        claude.end(1)
        self.assertTrue(until(lambda: not d.running()))
        d.wake = lambda: True  # (the wake is another test's: here the message meets the ended one)
        began = time.time()
        with self.assertRaises(bridge.Shut):
            d.handle({"op": "user", "text": "hello", "uuid": "m1"})
        self.assertLess(time.time() - began, 1)
        self.assertEqual(tb.notes(d, "error"), [])
        self.assertNotIn("m1", d.written)

    def test_the_answer_of_a_claude_code_that_was_replaced_says_nothing(self):
        """10H2: the first's late answer, a refusal or a yes, is no word about the one
        that runs."""
        d = tb.a_daemon("m10h", args=["--settings", json.dumps(OWN)])
        d.spawn(None)
        first = d.proc
        d.spawn(None)
        second = d.started[-1]
        self.assertIsNot(first, d.proc)
        # (As the thread that still reads the first hands its last answers on.)
        d.layer_answered(first, {"subtype": "error", "error": "no"})
        self.assertEqual(tb.notes(d, "error"), [], "the first is gone: no red line for it")
        d.said_unruled = True
        d.layer_answered(first, {"subtype": "success", "response": {}})
        self.assertTrue(d.said_unruled, "nor does its yes say that the rule is in force now")
        d.said_unruled = False
        answers(second, "apply_flag_settings", response={"subtype": "error", "error": "no"})
        self.assertTrue(until(lambda: len(tb.notes(d, "error")) == 1))

    def test_the_persons_restart_lets_the_line_be_said_again(self):
        """10W1: the line names /restart as the way to try again; said once for a daemon,
        a second refusal after the restart was silent, and the rule was taken as in force."""
        refusal = {"subtype": "error", "error": "no"}
        d = tb.a_daemon("m10r", args=["--settings", json.dumps(OWN)])
        d.spawn(None)
        answers(d.started[-1], "apply_flag_settings", response=refusal)
        self.assertTrue(until(lambda: len(tb.notes(d, "error")) == 1))
        # A wake is a start too, and says nothing again.
        d.handle({"op": "restart", "resume": True, "reason": "wake"})
        answers(d.started[-1], "apply_flag_settings", response=refusal).join(5)
        time.sleep(0.2)
        self.assertEqual(len(tb.notes(d, "error")), 1)
        d.handle({"op": "restart", "reason": "restart"})
        answers(d.started[-1], "apply_flag_settings", response=refusal)
        self.assertTrue(until(lambda: len(tb.notes(d, "error")) == 2))
        # 11S4: and after /clear: the new conversation has no line of its own.
        d.handle({"op": "restart", "resume": False, "reason": "clear"})
        answers(d.started[-1], "apply_flag_settings", response=refusal)
        self.assertTrue(until(lambda: len(tb.notes(d, "error")) == 3))

    def test_every_start_gives_the_layer_again(self):
        d = tb.a_daemon("m10e", args=["--settings", json.dumps(OWN)])
        d.spawn(None)
        first = d.started[-1]
        answers(first, "apply_flag_settings")
        d.spawn(None)
        second = d.started[-1]
        self.assertIsNot(first, second)
        self.assertEqual(len(second.asked("apply_flag_settings")), 1)
        self.assertEqual(second.asked("apply_flag_settings")[0]["request"]["settings"], DENIAL)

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
