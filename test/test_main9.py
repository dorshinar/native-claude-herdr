"""9P1: what a "!" command wrote was kept whole until it ended, and only then cut to
the thirty thousand characters its row shows: a command that prints gigabytes took
twice its output from the machine's memory. Its start and its end are kept (Most).

python3 -B -m unittest discover -s test -p 'test_main9.py'
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "mod"))
import bridge  # noqa: E402


class WhatAShellLineWroteIsKeptByItsStartAndItsEnd(unittest.TestCase):
    def test_a_short_output_is_whole_and_a_long_one_is_cut_as_any_long_text(self):
        most = bridge.Most()
        most.add(b"one\n")
        most.add(b"two\n")
        self.assertEqual(most.text(30000), "one\ntwo\n")
        long = ("x" * 99 + "\n") * 1000
        most = bridge.Most()
        most.add(long.encode())
        self.assertEqual(most.text(30000), bridge.shrink(long, None, 30000))

    def test_the_middle_of_a_very_long_one_is_counted_and_not_kept(self):
        most = bridge.Most(keeps=1000)
        most.add(b"START" + b"a" * 995)
        for _ in range(50):
            most.add(b"b" * 700)
        most.add(b"c" * 995 + b"FINAL")
        self.assertEqual((len(most.start), len(most.end)), (1000, 1000))
        self.assertEqual(most.lost, 50 * 700)
        text = most.text(100)
        self.assertTrue(text.startswith("START" + "a" * 45 + "\n… ["), text[:80])
        self.assertTrue(text.endswith("] …\n" + "c" * 45 + "FINAL"), text[-80:])
        # (Every character that is not shown is in the count.)
        self.assertIn("[%d characters cut]" % (1000 + 50 * 700 + 1000 - 100), text)
        self.assertEqual(len(bridge.CUT.findall(text)), 1)

    def test_a_command_that_prints_many_megabytes_leaves_two_of_them_in_memory(self):
        env = dict(os.environ)
        out, err, code, stopped, left = bridge.apart(
            ["/bin/sh", "-c", "printf START; head -c 20000000 /dev/zero | tr '\\0' m; printf FINAL; echo oops >&2"], "/tmp", env, 60)
        self.assertEqual((code, stopped, left), (0, False, None))
        self.assertLessEqual(len(out.start) + len(out.end), 2 * bridge.SHELL_KEEPS)
        self.assertEqual(out.lost, 20000010 - 2 * bridge.SHELL_KEEPS)
        text = out.text(30000)
        self.assertTrue(text.startswith("START") and text.endswith("FINAL"))
        self.assertIn("[%d characters cut]" % (20000010 - 30000), text)
        self.assertEqual(err.text(30000), "oops\n")


if __name__ == "__main__":
    unittest.main()
