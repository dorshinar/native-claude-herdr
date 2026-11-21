"""Pass 9, the tests lens (9T): what a single break of this pass's fixes left green, on
the daemon's side and in the program that places the helper (transport.js `BOOT`).
Run: python3 -B -m unittest discover -s test -p 'test_tests17.py'
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest import mock

import test_bridge as tb
import test_link16 as l16

bridge = tb.bridge


class TheLastOfHisSettingsIsTheOneClaudeCodeReads(unittest.TestCase):
    """9T1: Claude Code takes one `--settings`, the last. With two of his the denial put
    into the first left the one that is read without it."""

    def setUp(self):
        self.cwd = tempfile.mkdtemp(prefix="mc-test-t17-")
        self.kept = os.path.join(self.cwd, "kept", "settings.json")
        os.makedirs(os.path.dirname(self.kept))
        for name, own in (("first.json", {"model": "first", "permissions": {"deny": ["Bash(first *)"]}}),
                          ("last.json", {"model": "last", "env": {"A": "b"}, "permissions": {"deny": ["Bash(last *)"]}})):
            with open(os.path.join(self.cwd, name), "w") as f:
                json.dump(own, f)

    def test_the_last_one_is_replaced_by_the_kept_file_which_holds_its_keys_and_the_denial(self):
        denial = "Edit(/%s/**)" % os.path.abspath(bridge.STATE)
        for args, after in ((["--settings", "first.json", "--debug", "--settings", "last.json", "--verbose"],
                             ["--settings", "first.json", "--debug", "--settings", self.kept, "--verbose"]),
                            (["--settings=first.json", "--settings=last.json"], ["--settings=first.json", "--settings=" + self.kept]),
                            (["--settings", "first.json", "--settings=last.json"], ["--settings", "first.json", "--settings=" + self.kept])):
            if os.path.exists(self.kept):
                os.unlink(self.kept)
            self.assertEqual(bridge.with_denial(args, self.cwd, self.kept), (after, None))
            with open(self.kept) as f:
                kept = json.load(f)
            self.assertEqual((kept["model"], kept["env"]), ("last", {"A": "b"}), args)
            self.assertEqual(kept["permissions"]["deny"][:2], ["Bash(last *)", denial], args)
            # (The first is his own file still, as he wrote it: nobody reads it.)
            with open(os.path.join(self.cwd, "first.json")) as f:
                self.assertEqual(json.load(f), {"model": "first", "permissions": {"deny": ["Bash(first *)"]}})


class TheCopyOfHisSettingsThatCouldNotBeWritten(unittest.TestCase):
    """9T5: where the slot's file cannot be written his settings go as he gave them,
    without the denial, and that has to be said."""

    def test_his_arguments_stay_and_the_note_says_what_is_missing(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-t17-")
        with open(os.path.join(cwd, "own.json"), "w") as f:
            json.dump({"model": "x"}, f)
        kept = os.path.join(cwd, "no-such-folder", "settings.json")
        for args in (["--settings", "own.json", "--debug"], ["--settings=own.json"], ["--settings", '{"model": "x"}']):
            after, why = bridge.with_denial(args, cwd, kept)
            self.assertEqual(after, args)
            self.assertIsInstance(why, str, args)
            self.assertTrue(why.startswith("my-claude could not write its copy of your settings ("), why)
            self.assertIn("No such file or directory", why)
            self.assertIn("without my-claude's rule that keeps Claude Code out of my-claude's own folder (%s)" % bridge.STATE, why)
            self.assertTrue(why.endswith("/restart tries again."), why)
        self.assertFalse(os.path.exists(os.path.dirname(kept)))


class EveryToolThatTakesAPathIsRooted(unittest.TestCase):
    """9T9: `PATH_RULE` names eight tools, and the tests named three of them."""

    TOOLS = ("Read", "Edit", "Write", "MultiEdit", "NotebookEdit", "Glob", "Grep", "LS")

    def test_a_one_slash_rule_of_each_is_written_from_the_root(self):
        for tool in self.TOOLS:
            for key in ("allow", "deny", "ask"):
                self.assertEqual(bridge.rooted_at({"permissions": {key: ["%s(/src/**)" % tool]}}, "/home/me/proj"),
                                 {"permissions": {key: ["%s(//home/me/proj/src/**)" % tool]}}, tool)
        # (And the table holds no ninth the loop does not know of.)
        self.assertEqual(sorted(bridge.PATH_RULE.pattern[2:bridge.PATH_RULE.pattern.index(")")].split("|")), sorted(self.TOOLS))
        for other in ("Bash", "WebFetch", "Task", "ls", "LSP"):
            rule = {"permissions": {"deny": ["%s(/src/**)" % other]}}
            self.assertEqual(bridge.rooted_at(rule, "/home/me/proj"), rule, other)


class WhatAShellLineWroteIsCutForItsRowAndForClaude(unittest.TestCase):
    """9T2: a "!" line's row and the two messages Claude Code is told show thirty
    thousand characters of each output. Nothing held the number: asked for three
    million, a line that printed a megabyte put all of it into the log and into the
    conversation."""

    MANY = 200000
    CUT = "\n… [%d characters cut] …\n" % (MANY - 30000)

    def ran(self, slot, command, **more):
        d, claude = tb.running(slot)
        self.assertEqual(d.handle(dict({"op": "bash", "command": command, "uuid": "b1"}, **more)), {"ok": True})
        told = lambda: [m["message"]["content"] for m in claude.got if m.get("type") == "user"]  # noqa: E731
        self.assertTrue(tb.until(lambda: len(told()) == 2, 20), "Claude Code was never told of the line")
        return [note for note in tb.notes(d, "bash_done") if note.get("uuid") == "b1"][0], told()

    def prints(self, letter, to=""):
        return "head -c %d /dev/zero | tr '\\0' %s%s" % (self.MANY, letter, to)

    def shown(self, letter):
        return letter * 15000 + self.CUT + letter * 15000

    def test_each_output_is_cut_to_thirty_thousand_characters(self):
        note, told = self.ran("t17t2a", "%s; %s" % (self.prints("o"), self.prints("e", " >&2")), timeout=30)
        self.assertEqual(note["code"], 0)
        self.assertEqual((len(note["stdout"]), len(note["stderr"])), (30000 + len(self.CUT),) * 2)
        self.assertEqual((note["stdout"], note["stderr"]), (self.shown("o"), self.shown("e")))
        self.assertEqual(told[1], "<bash-stdout>%s</bash-stdout><bash-stderr>%s</bash-stderr>" % (self.shown("o"), self.shown("e")))

    def test_that_it_was_stopped_is_said_last_behind_the_cut(self):
        note, told = self.ran("t17t2b", "%s; %s; sleep 20" % (self.prints("o"), self.prints("e", " >&2")), timeout=1)
        self.assertEqual(note["code"], 124)
        self.assertEqual(note["stderr"], self.shown("e") + "\n(stopped after 1s)")
        self.assertEqual(note["stdout"], self.shown("o"))
        self.assertTrue(told[1].endswith("\n(stopped after 1s)</bash-stderr>"), told[1][-60:])
        self.assertEqual(len(told[1]), 2 * (30000 + len(self.CUT)) + len("<bash-stdout></bash-stdout><bash-stderr>\n(stopped after 1s)</bash-stderr>"))


def planting(how, target, only=lambda path: True, real=os.unlink):
    """`os.unlink` as someone who can write in the folder sees it: what stood under the
    name is gone, and at once something of theirs stands there again (`how`: a link by
    name, or a second name of the person's own file)."""
    def unlink(path, *more, **named):
        try:
            real(path, *more, **named)
        finally:
            if only(path):
                how(target, path)
    return unlink


class AFileMadeNewIsMadeOrNotOpenedAtAll(unittest.TestCase):
    """9T3, bridge.py `opened_new`: the tests planted a link before the unlink, which
    takes it away. Planted again between the unlink and the open, it is what the two
    flags of the open are for."""

    def setUp(self):
        self.folder = tempfile.mkdtemp(prefix="mc-test-t17-")
        self.his = os.path.join(self.folder, "his-own")
        with open(self.his, "w") as f:
            f.write("his own words")
        self.path = os.path.join(self.folder, "meta.json.tmp")

    def his_holds(self):
        with open(self.his) as f:
            return f.read()

    def test_a_link_planted_again_behind_the_unlink_is_not_opened(self):
        for how in (os.symlink, os.link):
            with mock.patch.object(os, "unlink", planting(how, self.his)):
                with self.assertRaises(OSError, msg=how.__name__):
                    with bridge.opened_new(self.path) as f:
                        f.write("the daemon's words")
            self.assertEqual(self.his_holds(), "his own words", how.__name__)
            os.unlink(self.path)
        # (A second name of his file is no link to follow: only "made here or not at all" refuses it.)
        self.assertEqual(os.stat(self.his).st_nlink, 1)

    def test_a_link_to_nothing_planted_again_makes_no_file(self):
        missing = os.path.join(self.folder, "not-there")
        with mock.patch.object(os, "unlink", planting(os.symlink, missing)):
            with self.assertRaises(OSError):
                bridge.opened_new(self.path).close()
        self.assertFalse(os.path.lexists(missing))

    def test_the_open_is_told_both_to_make_the_file_and_to_follow_no_link(self):
        # (Where the file is made or not at all, a link is refused already: this system
        # answers "it exists" before it looks whether to follow. The second flag is for
        # one that does not, and only what the open was asked shows it here.)
        asked = []
        real = os.open

        def opened(path, flags, *more, **named):
            asked.append((path, flags))
            return real(path, flags, *more, **named)

        with mock.patch.object(os, "open", opened):
            bridge.write_json(os.path.join(self.folder, "meta.json"), {"a": 1})
        self.assertEqual(len(asked), 1)
        for flag in (os.O_WRONLY, os.O_CREAT, os.O_EXCL, os.O_NOFOLLOW):
            self.assertEqual(asked[0][1] & flag, flag, asked)


# In front of the program for one run (see test_link16's PLANTS): `os.unlink` of a
# temporary name of this very process plants again what T17_HOW says, and every open of
# such a name is written down with its flags.
AGAIN = "\n".join([
    "import os as _o",
    "_u,_p,_m=_o.unlink,_o.open,'.tmp%d'%_o.getpid()",
    "def _again(p,*a,**k):",
    "    try: _u(p,*a,**k)",
    "    finally:",
    "        if str(p).endswith(_m) and _o.environ['T17_HOW']: getattr(_o,_o.environ['T17_HOW'])(_o.environ['T17_NAMES'],p)",
    "def _opened(p,f=0,*a,**k):",
    "    if str(p).endswith(_m):",
    "        with open(_o.environ['T17_ASKED'],'a') as w: w.write('%d\\n'%f)",
    "    return _p(p,f,*a,**k)",
    "_o.unlink,_o.open=_again,_opened",
    "",
])


class TheHelperIsMadeNewOrNotPlacedAtAll(unittest.TestCase):
    """9T3, transport.js `BOOT`'s `new`, the twin of `opened_new`: the program's own
    text, run by python as the far side runs it."""

    setUp = l16.TheHelpersPlaceFollowsNoLink.setUp
    placed = l16.TheHelpersPlaceFollowsNoLink.placed
    own_holds = l16.TheHelpersPlaceFollowsNoLink.own_holds

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def run_boot(self, how, names=None):
        brought = []
        for n, source in enumerate(self.sources):
            path = os.path.join(self.root, "brought-%d.part" % n)
            with open(path, "wb") as f:
                f.write(source)
            brought.append(path)
        self.asked = os.path.join(self.root, "asked")
        env = dict(os.environ, XDG_STATE_HOME=os.path.dirname(self.state), T17_HOW=how, T17_NAMES=names or self.own, T17_ASKED=self.asked)
        return subprocess.run([sys.executable, "-I", "-c", AGAIN + l16.boot(), ",".join(self.names)] + brought,
                              env=env, capture_output=True, text=True, timeout=60)

    def test_a_link_planted_again_behind_the_unlink_is_not_written_through(self):
        for how in ("symlink", "link"):
            done = self.run_boot(how)
            # The placing fails, and says so by how it ends: nothing was written anywhere.
            self.assertNotEqual(done.returncode, 0, how)
            self.assertIn("FileExistsError", done.stderr, how)
            self.assertEqual(self.own_holds(), "ssh-ed25519 the person's own key\n", how)
            self.assertFalse(os.path.lexists(self.placed()), how)
            shutil.rmtree(self.state)
        self.assertEqual(os.stat(self.own).st_nlink, 1)

    def test_a_link_to_nothing_planted_again_makes_no_file(self):
        missing = os.path.join(self.root, "home", ".zshenv")
        done = self.run_boot("symlink", missing)
        self.assertNotEqual(done.returncode, 0)
        self.assertFalse(os.path.lexists(missing))

    def test_each_open_is_told_both_to_make_the_file_and_to_follow_no_link(self):
        # (As for `opened_new`: on this system the first flag alone refuses a link.)
        done = self.run_boot("")
        self.assertEqual(done.returncode, 0, done.stderr)
        with open(self.asked) as f:
            asked = [int(line) for line in f.read().split()]
        # The two helpers and the compiled form of each.
        self.assertEqual(len(asked), 4)
        for flags in asked:
            for flag in (os.O_WRONLY, os.O_CREAT, os.O_EXCL, os.O_NOFOLLOW):
                self.assertEqual(flags & flag, flag, asked)


class TheListOfWhatLinesLeftIsTendedUnderItsLock(unittest.TestCase):
    """9T11: `tend_left` makes the list anew, as a "!" line that ends does. The lock was
    held to the line's side only."""

    def test_the_look_waits_for_whoever_holds_the_list(self):
        d, _claude = tb.running("t17t11a")
        gone = subprocess.Popen([sys.executable, "-I", "-S", "-c", "pass"], start_new_session=True)
        gone.wait(20)
        over = threading.Event()
        self.addCleanup(over.set)
        reader = threading.Thread(target=over.wait, args=(30,), daemon=True)
        reader.start()
        d.shells_left = [(gone.pid, reader)]
        look = threading.Thread(target=d.tend_left, daemon=True)
        with d.left_lock:
            look.start()
            look.join(0.5)
            self.assertTrue(look.is_alive(), "the list was made anew while another held it")
            self.assertEqual(d.shells_left, [(gone.pid, reader)])
        look.join(5)
        self.assertFalse(look.is_alive())
        self.assertEqual(d.shells_left, [])


if __name__ == "__main__":
    unittest.main()
