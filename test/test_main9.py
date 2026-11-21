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


class APathRuleOfHisSettingsFileStillMeansHisFolder(unittest.TestCase):
    """9D4: his settings go to Claude Code as a copy in the slot's folder, and Claude
    Code reads a rule with one slash from the folder of the file it was given."""

    def test_rules_with_one_slash_are_written_from_the_root_and_no_other(self):
        his = {"model": "x", "permissions": {
            "deny": ["Edit(/secret/**)", "Read(//etc/shadow)", "Read(~/.ssh/**)", "Edit(src/**)", "Bash(/usr/bin/make:*)", 7],
            "allow": ["Read(/docs/**)", "WebFetch(domain:example.com)"], "ask": ["Write(/out.txt)"], "defaultMode": "plan"}}
        self.assertEqual(bridge.rooted_at(his, "/home/me/proj"), {"model": "x", "permissions": {
            "deny": ["Edit(//home/me/proj/secret/**)", "Read(//etc/shadow)", "Read(~/.ssh/**)", "Edit(src/**)", "Bash(/usr/bin/make:*)", 7],
            "allow": ["Read(//home/me/proj/docs/**)", "WebFetch(domain:example.com)"], "ask": ["Write(//home/me/proj/out.txt)"],
            "defaultMode": "plan"}})
        self.assertEqual(his["permissions"]["deny"][0], "Edit(/secret/**)", "his own is not changed")
        self.assertEqual(bridge.rooted_at({"permissions": {"deny": ["Edit(/x)"]}}, "/"), {"permissions": {"deny": ["Edit(//x)"]}})
        for odd in ({}, {"permissions": []}, {"permissions": {"deny": "Edit(/x)"}}):
            self.assertEqual(bridge.rooted_at(odd, "/a"), odd)

    def test_the_copy_the_daemon_writes_for_his_file_holds_them_so(self):
        import json
        import tempfile
        with tempfile.TemporaryDirectory(prefix="mc-t-main9-") as tmp:
            os.makedirs(os.path.join(tmp, "proj"))
            with open(os.path.join(tmp, "proj", "own.json"), "w") as f:
                json.dump({"permissions": {"deny": ["Edit(/secret/**)"]}}, f)
            kept = os.path.join(tmp, "settings.json")
            for named in ("proj/own.json", os.path.join(tmp, "proj", "own.json")):
                args, why = bridge.with_denial(["--settings", named], tmp, kept)
                self.assertEqual((args, why), (["--settings", kept], None))
                with open(kept) as f:
                    deny = json.load(f)["permissions"]["deny"]
                self.assertIn("Edit(//%s/proj/secret/**)" % tmp.strip("/"), deny)
                self.assertNotIn("Edit(/secret/**)", deny)
            # (Written out on the command line they had no folder of their own: as given.)
            args, why = bridge.with_denial(["--settings", '{"permissions": {"deny": ["Edit(/secret/**)"]}}'], tmp, kept)
            with open(kept) as f:
                self.assertIn("Edit(/secret/**)", json.load(f)["permissions"]["deny"])

    def test_his_folder_is_where_the_file_itself_lies_and_is_written_as_no_pattern(self):
        """10D1, 10D2: a settings file reached through a link; a folder whose name a
        pattern would read as more than itself."""
        import json
        import tempfile
        with tempfile.TemporaryDirectory(prefix="mc-t-main9-") as tmp:
            real = os.path.join(tmp, "dotfiles", "br[1]ck *?(x)")
            os.makedirs(real)
            os.makedirs(os.path.join(tmp, "proj"))
            with open(os.path.join(real, "s.json"), "w") as f:
                json.dump({"permissions": {"deny": ["Edit(/src/**)"]}}, f)
            os.symlink(os.path.join(real, "s.json"), os.path.join(tmp, "proj", "s.json"))
            kept = os.path.join(tmp, "settings.json")
            bridge.with_denial(["--settings", "proj/s.json"], tmp, kept)
            with open(kept) as f:
                deny = json.load(f)["permissions"]["deny"]
            there = os.path.realpath(tmp).strip("/")
            self.assertIn("Edit(//%s/dotfiles/br\\[1\\]ck \\*\\?\\(x\\)/src/**)" % there, deny)
        self.assertEqual(bridge.rooted_at({"permissions": {"allow": ["Read(/a)"]}}, "/w/b\\c|d+e^f$g"),
                         {"permissions": {"allow": ["Read(//w/b\\\\c\\|d\\+e\\^f\\$g/a)"]}})

    def test_a_copy_of_an_earlier_start_does_not_outlive_its_use(self):
        """10D3: the slot's copy held his settings, an `env` token among them, after he
        had taken `--settings` out, or his file had stopped being plain JSON."""
        import tempfile
        with tempfile.TemporaryDirectory(prefix="mc-t-main9-") as tmp:
            kept = os.path.join(tmp, "settings.json")
            given = ["--settings", '{"env": {"TOKEN": "s3cret"}}']
            for then in ([], ["--settings", "{not json}"], ["--settings", "no-such-file.json"]):
                self.assertEqual(bridge.with_denial(given, tmp, kept)[0], ["--settings", kept])
                self.assertTrue(os.path.exists(kept))
                bridge.with_denial(then, tmp, kept)
                self.assertFalse(os.path.exists(kept), then)

    def test_a_number_json_has_no_word_for_is_not_written_into_the_copy(self):
        """10D4: python reads 1e999 and wrote "Infinity": a copy Claude Code cannot read."""
        import tempfile
        with tempfile.TemporaryDirectory(prefix="mc-t-main9-") as tmp:
            kept = os.path.join(tmp, "settings.json")
            given = ["--settings", '{"x": 1e999}']
            args, why = bridge.with_denial(given, tmp, kept)
            self.assertEqual(args, given)
            self.assertIn("could not read the settings given with --settings as plain JSON", why)
            self.assertFalse(os.path.exists(kept))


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
            self.assertEqual(os.listdir(os.path.join(tmp, "slots", "idle")), ["meta.json"])


if __name__ == "__main__":
    unittest.main()
