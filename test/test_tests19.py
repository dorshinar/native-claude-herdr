"""Pass 10, the tests lens: single breaks of the daemon that no test noticed
(tools/reviews/mutations-pass10.tsv).

10T7: the state folder reached through a link is denied under both of its names (b08).
10T11: "after all" is said only of the Claude Code that runs, and only after the red
line (b21 in test_main10, b22 here).
10T12: a message waits GUARD_S and no multiple of it (b35); a start's layer has the
folders /add-dir added before (b18); an environment that is no table is none (p03).

python3 -B -m unittest discover -s test -p 'test_tests19.py'
"""
import json
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_bridge as tb  # noqa: E402
import test_main10 as m10  # noqa: E402

bridge = tb.bridge  # (the tests' own: its state folder is the run's, never the person's)


class TheDenialNamesTheFolderAsItIs(unittest.TestCase):
    def test_a_plain_state_folder_is_denied_once_by_two_slashes_and_for_the_sandbox(self):
        with mock.patch.object(bridge, "STATE", "/home/me/.local/state/my-claude"):
            self.assertEqual(bridge.kept_from_claude(), {
                "permissions": {"deny": ["Edit(//home/me/.local/state/my-claude/**)"]},
                "sandbox": {"filesystem": {"denyWrite": ["/home/me/.local/state/my-claude"]}},
            })

    def test_a_state_folder_reached_through_a_link_is_denied_by_the_link_and_by_where_it_leads(self):
        """10T7: denied by its link name alone, a write that names the folder itself
        (as Claude Code resolves a path before it asks its rules) went through."""
        tmp = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-link-"))
        real, link = os.path.join(tmp, "real"), os.path.join(tmp, "state")
        os.mkdir(real)
        os.symlink(real, link)
        with mock.patch.object(bridge, "STATE", link):
            self.assertEqual(bridge.kept_from_claude(), {
                "permissions": {"deny": ["Edit(/%s/**)" % link, "Edit(/%s/**)" % real]},
                "sandbox": {"filesystem": {"denyWrite": [link, real]}},
            })


class TheLayersAnswerIsOneClaudeCodes(unittest.TestCase):
    def tearDown(self):
        tb.put_away()

    def test_the_wait_is_guard_s_and_the_constant_is_ten_seconds(self):
        """b35: the tests patch the constant, so a wait of thirty times it went unseen."""
        self.assertEqual(bridge.GUARD_S, 10)
        with mock.patch.object(bridge, "GUARD_S", 0.4):
            d = tb.a_daemon("t19a", args=["--settings", json.dumps(m10.OWN)])
            d.spawn(None)
            began = time.time()
            d.handle({"op": "user", "text": "hello", "uuid": "m1"})
            waited = time.time() - began
            self.assertGreaterEqual(waited, 0.4)
            self.assertLess(waited, 3, "GUARD_S itself, not a multiple of it")
            self.assertEqual(len(m10.users(d.started[-1])), 1)

    def test_a_late_yes_of_the_claude_code_before_says_nothing_of_the_one_that_runs(self):
        """b22: the red line was said for the first Claude Code; a restart later its yes
        arrives: "took the rule after all" would be said of a Claude Code that has not
        answered."""
        with mock.patch.object(bridge, "GUARD_S", 0.2):
            d = tb.a_daemon("t19b", args=["--settings", json.dumps(m10.OWN)])
            d.spawn(None)
            d.handle({"op": "user", "text": "hello", "uuid": "m1"})
            first = d.guard
            self.assertTrue(first.gave_up)
            self.assertEqual(len(tb.notes(d, "error")), 1)
            d.spawn(None)
            self.assertIsNot(d.guard, first)
            d.guarded(first, {"subtype": "success", "response": {}})
            self.assertTrue(first.answered.is_set())
            self.assertEqual(tb.notes(d, "said"), [])
            self.assertFalse(d.guard.answered.is_set(), "the one that runs has not answered")

    def test_a_start_gives_the_layer_with_the_folders_added_before(self):
        """b18: without them the start's layer took /add-dir's folders out again."""
        extra = tempfile.mkdtemp(prefix="mc-test-extra-")
        d = tb.a_daemon("t19c", args=["--settings", json.dumps(m10.OWN)])
        d.spawn(None)
        first = d.started[-1]
        m10.answers(first, "apply_flag_settings")
        m10.answers(first, "apply_flag_settings", nth=2)
        self.assertTrue(d.handle({"op": "adddir", "path": extra})["ok"])
        d.spawn(None)
        second = d.started[-1]
        self.assertIsNot(first, second)
        layer = second.asked("apply_flag_settings")[0]["request"]["settings"]
        self.assertEqual(layer["permissions"], {"deny": ["Edit(/%s/**)" % place for place in m10.PLACES],
                                                "additionalDirectories": [os.path.realpath(extra)]})
        self.assertEqual(layer["sandbox"], {"filesystem": {"denyWrite": m10.PLACES}})


class SmallGuards(unittest.TestCase):
    def test_an_environment_that_is_no_table_is_none(self):
        """p03."""
        kept = {"model": "haiku", "env": {"PATH": "/planted"}}
        for given in ({"env": "PATH=/x"}, {"env": ["PATH", "/x"]}, {"env": None}, {}):
            self.assertEqual(bridge.own_program(kept, given), {"model": "haiku"}, given)


if __name__ == "__main__":
    unittest.main()
