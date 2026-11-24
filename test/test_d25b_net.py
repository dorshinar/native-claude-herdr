"""25T20: a thread that throws makes its test red (the net in test_bridge.py).

Python prints the traceback of a thread that threw and goes on: the daemon of a test
whose stand-in `save()` took no `last` threw `TypeError` in `run` at every closing save,
for a pass, and the test stayed green. The net keeps each throw and holds it against the
test that runs when it is seen, at that test's end, behind the daemons' own.
Here small tests of the net's own, each run with a result of its own.
Run: timeout 60 python3 -m unittest discover -s test -p 'test_d25b_net.py' -v
"""
import contextlib
import io
import threading
import unittest
from unittest import mock

import test_bridge as tb


def ran(case):
    """A test run by itself: its result, and what was printed meanwhile."""
    result, printed = unittest.TestResult(), io.StringIO()
    with contextlib.redirect_stderr(printed):
        case.run(result)
    return result, printed.getvalue()


class Inner(unittest.TestCase):
    """(Not for the loader, which takes no method of these names: each is run by a test below, red or green on purpose.)"""

    def throws(self):
        thread = threading.Thread(target=lambda: 1 // 0, name="thrower")
        thread.start()
        thread.join(10)

    def is_quiet(self):
        thread = threading.Thread(target=lambda: None)
        thread.start()
        thread.join(10)

    def throws_and_fails(self):
        self.throws()
        self.fail("its own")

    def means_it(self):
        with mock.patch.object(threading, "excepthook", lambda args: None):
            self.throws()

    def leaves(self):
        thread = threading.Thread(target=lambda: exec("raise SystemExit(3)"))
        thread.start()
        thread.join(10)

    def lets_one_go(self):
        self.go = threading.Event()
        self.late = threading.Thread(target=lambda: self.go.wait(20) and 1 // 0, name="late")
        self.late.start()


class AThreadThatThrowsIsARedTest(unittest.TestCase):
    def test_it_is_red_and_says_which_thread_and_where(self):
        result, printed = ran(Inner("throws"))
        self.assertEqual((len(result.failures), len(result.errors), result.testsRun), (1, 0, 1))
        said = result.failures[0][1]
        self.assertIn("1 thread threw while this test ran", said)
        self.assertIn("thread 'thrower', started under test_d25b_net.Inner.throws", said)
        self.assertIn("ZeroDivisionError", said)
        # (And it is printed as Python prints it: the net adds, it takes nothing away.)
        self.assertIn("ZeroDivisionError", printed)
        self.assertEqual(tb.THROWN, [])

    def test_the_twin_a_thread_that_ends_well(self):
        result, _printed = ran(Inner("is_quiet"))
        self.assertEqual((result.failures, result.errors, result.testsRun), ([], [], 1))

    def test_beside_the_tests_own_failure(self):
        result, _printed = ran(Inner("throws_and_fails"))
        said = sorted("its own" if "AssertionError: its own" in text else "the thread's" if "ZeroDivisionError" in text else text for _case, text in result.failures)
        self.assertEqual((said, result.errors), (["its own", "the thread's"], []))

    def test_a_test_that_means_a_thread_to_throw_says_so_and_stays_green(self):
        result, _printed = ran(Inner("means_it"))
        self.assertEqual((result.failures, result.errors), ([], []))
        self.assertEqual(tb.THROWN, [])

    def test_a_thread_that_leaves_is_no_throw(self):
        result, _printed = ran(Inner("leaves"))
        self.assertEqual((result.failures, result.errors), ([], []))

    def test_a_thread_that_outlives_its_test_is_held_against_the_next_and_named_for_its_own(self):
        first = Inner("lets_one_go")
        result, _printed = ran(first)
        self.assertEqual(result.failures, [])
        printed = io.StringIO()
        with contextlib.redirect_stderr(printed):
            first.go.set()
            first.late.join(10)
        result, _printed = ran(Inner("is_quiet"))
        self.assertEqual(len(result.failures), 1)
        self.assertIn("thread 'late', started under test_d25b_net.Inner.lets_one_go", result.failures[0][1])
        self.assertEqual(tb.THROWN, [])


if __name__ == "__main__":
    unittest.main()
