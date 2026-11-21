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
        self.assertEqual((args[0], json.loads(args[1]), args[2:], later), ("--settings", bridge.kept_from_claude(), ["--debug", "--", "tail"], False))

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
        self.assertEqual(claude.asked("apply_flag_settings")[0]["request"]["settings"], bridge.kept_from_claude())
        with open(os.path.join(d.dir, "events.jsonl")) as f:
            log = f.read()
        self.assertNotIn("s3cret-token", log)
        self.assertNotIn("apply_flag_settings", log, "the daemon's own asking is not the pane's to show")

    def test_without_settings_of_his_no_layer_is_asked_and_no_message_waits(self):
        d = tb.a_daemon("m10b")
        d.spawn(None)
        claude = d.started[-1]
        self.assertEqual(claude.asked("apply_flag_settings"), [])
        self.assertTrue(d.guard.is_set())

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
        # Answered once, the next message does not wait.
        began = time.time()
        d.handle({"op": "user", "text": "again", "uuid": "m2"})
        self.assertLess(time.time() - began, 1)

    def test_a_claude_code_that_refuses_or_gives_no_answer_gets_the_message_and_the_pane_is_told_once(self):
        for n, response in enumerate(({"subtype": "error", "error": "no such request"}, None)):
            with mock.patch.object(bridge, "GUARD_S", 0.3):
                d = tb.a_daemon("m10d%d" % n, args=["--settings", json.dumps(OWN)])
                d.spawn(None)
                claude = d.started[-1]
                if response:
                    answers(claude, "apply_flag_settings", response=response)
                d.handle({"op": "user", "text": "hello", "uuid": "m1"})
                d.handle({"op": "user", "text": "again", "uuid": "m2"})
                self.assertEqual(len(users(claude)), 2)
                said = [note["text"] for note in tb.notes(d, "error")]
                why = "no such request" if response else "it gave no answer in 0 seconds"
                self.assertEqual(said, [bridge.NOT_KEPT_OUT % (bridge.STATE, why)], n)

    def test_every_start_gives_the_layer_again_and_waits_again(self):
        d = tb.a_daemon("m10e", args=["--settings", json.dumps(OWN)])
        d.spawn(None)
        first = d.started[-1]
        answers(first, "apply_flag_settings")
        self.assertTrue(until(d.guard.is_set))
        d.spawn(None)
        second = d.started[-1]
        self.assertIsNot(first, second)
        self.assertFalse(d.guard.is_set(), "the Claude Code before it answered; this one has not")
        self.assertEqual(len(second.asked("apply_flag_settings")), 1)

    def test_add_dir_gives_the_layer_whole_so_that_the_denial_stays_in_it(self):
        extra = tempfile.mkdtemp(prefix="mc-test-extra-")
        d = tb.a_daemon("m10f", args=["--settings", json.dumps(OWN)])
        d.spawn(None)
        claude = d.started[-1]
        answers(claude, "apply_flag_settings", nth=2)
        self.assertTrue(d.handle({"op": "adddir", "path": extra})["ok"])
        patch = claude.asked("apply_flag_settings")[1]["request"]["settings"]
        kept = bridge.kept_from_claude()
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
