"""26T21: every number of the daemon that a test patches has ONE test that reads the real one.

The tests run the daemon's waits and bounds patched down (a wait of a second as four
tenths, a bound of 32 MB as a few lines), and each such test holds what the daemon does
with the number it is given. None held what the number IS: `GIVEN_UP_S = 15.0` passed
the whole suite, and so would a look every minute or a last word waited for an hour.

Here: `mod/bridge.py` is read as a module of its own (nothing a test file set in the
tests' `bridge` is in it), the tests' files are read for every number of it they patch,
and each is held to the value below. A number that changes on purpose changes here in the
same commit; a test that patches one more adds its row (the first assertion says which).

Run: timeout 60 python3 -m unittest discover -s test -p 'test_d26b_real.py' -v
"""
import glob
import importlib.util
import os
import re
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))

# name: the real value, and what it is (the daemon's own comment, short).
REAL = {
    "AGENTS_ALL": 200,  # agents of a conversation that are listed
    "AGENTS_READ": 40,  # …and read whole at a start
    "AGENTS_ROOM": 256 << 20,  # bytes of agents' files a start reads in all
    "AGENT_READ": 32 << 20,  # bytes of one agent's file
    "AGENT_TAIL": 4 << 20,  # …and of its end where it is longer
    "COUNT_ALL": 128 << 20,  # bytes counted for a conversation's size, all files
    "COUNT_MOST": 32 << 20,  # …and of one file
    "DOOR_S": 0.05,  # a daemon that ends takes its last callers until nobody came for this long
    "GIVEN_UP_S": 1.0,  # the line a reader is in the middle of is waited for this long
    "HANDED_WAIT_S": 3.0,  # `handed` waits this long for a daemon that is ending
    "HEARD_S": 0.5,  # a Stop's answer
    "HOLD_S": 20.0,  # a daemon started to wait for its first message
    "IDLE_REAP_S": 1800,  # nobody read for half an hour: the daemon ends
    "LAST_WORDS_MOST_S": 30.0,  # the last words of a Claude Code that is over, whoever speaks into them
    "LAST_WORDS_S": 3.0,  # …and after its last line
    "LEAVE_S": 6.0,  # a Claude Code told to leave
    "LISTS_KNOWN": 8,
    "LIST_LINE": 512 << 10,
    "LOCK_WAIT_S": 1.0,  # a second daemon waits this long for the slot's lock
    "LOG_MOST": 30 << 20,  # the log starts over
    "LOG_QUIET_S": 2.0,
    "LOG_SHORT_S": 10.0,
    "LOOK_S": 1.0,  # the daemon's own clock
    "MANY": 2000,
    "MARK_BACK": 8 << 20,
    "ROWS_KNOWN": 20000,
    "RUN_FILE": 4 << 20,
    "RUN_WAIT": 0.3,
    "SHELL_DEAF_S": 0.02,
    "SHELL_ENDS_S": 1.0,  # a "!" line's shell between TERM and KILL
    "SHELL_SAYS_S": 1.3,  # the end waits this long for a "!" line's own last line
    "SKIP_OVER": 5 << 20,
    "STATE_READ": 1 << 20,
    "STEPS_BYTES": 2 << 20,
    "STEPS_PEEK": 64 << 10,
    "STEPS_READ": 16 << 20,
    "STUCK_S": 1.0,  # a write to a Claude Code that reads nothing
    "TURN_END_S": 5.0,  # a turn told to stop
    "VOUCH_S": 20.0,
}


def the_real_one():
    spec = importlib.util.spec_from_file_location("bridge_as_it_is", os.path.join(HERE, "..", "mod", "bridge.py"))
    real = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(real)
    return real


def patched(real):
    """Every number of the daemon's module that a test file sets: by `patch.object`, by
    `setattr`, or by writing it."""
    names = set()
    for path in glob.glob(os.path.join(HERE, "*.py")):
        with open(path, encoding="utf-8") as f:
            text = f.read()
        names |= set(re.findall(r"patch\.object\(\s*[A-Za-z_.]*\s*,\s*\"([A-Z][A-Z_0-9]+)\"", text))
        names |= set(re.findall(r"setattr\(\s*[A-Za-z_.]*\s*,\s*\"([A-Z][A-Z_0-9]+)\"", text))
        names |= set(re.findall(r"\b(?:[A-Za-z_.]*bridge|b|B|mod)\.([A-Z][A-Z_0-9]+) = ", text))
    return {name for name in names if isinstance(getattr(real, name, None), (int, float)) and not isinstance(getattr(real, name), bool)}


class TheNumbersTheTestsPatch(unittest.TestCase):
    maxDiff = None

    @classmethod
    def setUpClass(cls):
        cls.real = the_real_one()

    def test_each_one_a_test_patches_has_its_row_here(self):
        found = patched(self.real)
        self.assertGreaterEqual(len(found), 30)  # (the reading of the tests' files found them)
        self.assertEqual(sorted(found - set(REAL)), [], "patched by a test, and no test reads the real one: add its row to REAL")
        self.assertEqual(sorted(set(REAL) - found), [], "no test patches these any more")

    def test_each_is_what_the_daemon_runs_with(self):
        self.assertEqual({name: getattr(self.real, name, None) for name in REAL}, REAL)

    def test_the_tests_own_module_is_not_what_was_read(self):
        # (test_bridge sets DOOR_S to nothing for the tests' daemons: the module read
        # here is another, as the file has it.)
        import test_bridge as tb
        self.assertIsNot(self.real, tb.bridge)
        self.assertEqual((self.real.DOOR_S, tb.DOOR_S), (0.05, 0.05))


if __name__ == "__main__":
    unittest.main()
