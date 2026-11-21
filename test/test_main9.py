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


class AFolderIsTightenedItselfNotWhatALinkNames(unittest.TestCase):
    """10S4: `private_folder` chmodded by name: a link planted as `uploads` took any
    folder of the person's to 0700 at every daemon's start."""

    def test_a_link_in_its_place_is_left_and_a_folder_is_tightened(self):
        import stat
        import tempfile
        with tempfile.TemporaryDirectory(prefix="mc-t-main9-") as tmp:
            victim = os.path.join(tmp, "victim")
            os.mkdir(victim, 0o775)
            os.chmod(victim, 0o775)
            os.symlink(victim, os.path.join(tmp, "uploads"))
            bridge.private_folder(os.path.join(tmp, "uploads"))
            self.assertEqual(stat.S_IMODE(os.stat(victim).st_mode), 0o775)
            own = os.path.join(tmp, "own")
            os.mkdir(own, 0o775)
            os.chmod(own, 0o775)
            self.assertEqual(bridge.private_folder(own), own)
            self.assertEqual(stat.S_IMODE(os.stat(own).st_mode), 0o700)
            made = bridge.private_folder(os.path.join(tmp, "new", "deeper"))
            self.assertEqual(stat.S_IMODE(os.stat(made).st_mode), 0o700)


class AnOldSlotWhoseDaemonJustBeganIsNotTidied(unittest.TestCase):
    """10R3: a daemon holds its slot's lock from its first moment and writes its pid
    only after it has read the old log."""

    def test_a_locked_slot_with_no_pid_keeps_its_files(self):
        import fcntl
        import tempfile
        from unittest import mock
        with tempfile.TemporaryDirectory(prefix="mc-t-main9-") as tmp, mock.patch.object(bridge, "STATE", tmp):
            old = __import__("time").time() - bridge.OLD_SLOT_S - 100
            for name in ("held", "idle"):
                d = os.path.join(tmp, "slots", name)
                os.makedirs(d)
                for f in ("meta.json", "events.jsonl", "lock"):
                    with open(os.path.join(d, f), "w") as out:
                        out.write("{}")
                    os.utime(os.path.join(d, f), (old, old))
            with open(os.path.join(tmp, "slots", "held", "lock"), "a") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                self.assertIsNone(bridge.daemon_pid("held"))
                bridge.tidy_state("another")
                self.assertEqual(sorted(os.listdir(os.path.join(tmp, "slots", "held"))), ["events.jsonl", "lock", "meta.json"])
            self.assertEqual(sorted(os.listdir(os.path.join(tmp, "slots", "idle"))), ["lock", "meta.json"])
            # A slot that holds nothing more to take is not asked: no lock is made in it.
            bare = os.path.join(tmp, "slots", "bare")
            os.makedirs(bare)
            with open(os.path.join(bare, "meta.json"), "w") as out:
                out.write("{}")
            os.utime(os.path.join(bare, "meta.json"), (old, old))
            bridge.tidy_state("another")
            self.assertEqual(os.listdir(bare), ["meta.json"])


if __name__ == "__main__":
    unittest.main()
