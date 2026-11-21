"""Pass 11, the tests lens: single breaks of the daemon that no test noticed
(tools/reviews/mutations-pass11.tsv). The others of the daemon's are in test_main11.py:
11T1 (p03), p34, p35, 11T8 (p26, p27).

p14: where the state folder is reached through a link the denial is two rules, and
Claude Code must hold both.

python3 -B -m unittest discover -s test -p 'test_tests22.py'
"""
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_bridge as tb  # noqa: E402
import test_main11 as m11  # noqa: E402

bridge = tb.bridge  # (the tests' own: its state folder is the run's, never the person's)


class BothRulesOfTheDenialAreHeld(unittest.TestCase):
    def test_one_of_the_two_names_of_a_linked_state_folder_held_is_not_the_denial(self):
        """p14: the rule by the link's name alone leaves a write that names the folder
        itself open (10T7), and the other way round: either alone is said."""
        tmp = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-link-"))
        real, link = os.path.join(tmp, "real"), os.path.join(tmp, "state")
        os.mkdir(real)
        os.symlink(real, link)
        d = tb.a_daemon("t22a")
        d.spawn(None)
        both = ["Edit(/%s/**)" % link, "Edit(/%s/**)" % real]
        with mock.patch.object(bridge, "STATE", link):
            for n, held in enumerate(both):
                d.said_unruled = False
                d.rules_read(d.proc, m11.rules(m11.deny(held)))
                self.assertTrue(d.said_unruled, held)
                self.assertEqual(len(tb.notes(d, "error")), n + 1, held)
            self.assertEqual(tb.notes(d, "error")[0]["text"],
                             "Claude Code does not hold my-claude's rule that it may not write in my-claude's own folder (%s): "
                             "it is not among the rules Claude Code lists. /restart tries again." % link)
            # One held and one listed as not in effect is one held.
            d.said_unruled = False
            d.rules_read(d.proc, m11.rules(m11.deny(both[0]), m11.deny(both[1], notInEffect=True)))
            self.assertTrue(d.said_unruled)
            self.assertEqual(len(tb.notes(d, "error")), 3)
            d.rules_read(d.proc, m11.rules(*[m11.deny(held) for held in both]))
            self.assertFalse(d.said_unruled, "both held: in force")
            self.assertEqual(len(tb.notes(d, "error")), 3)


if __name__ == "__main__":
    unittest.main()
