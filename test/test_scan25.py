"""mod/builtins.py, what pass 25 found there: the ledger's 25D1 and 25Q2.

25D1: two deciders said which program is `claude`. The daemon starts the one its login
shell's PATH (or an exported MY_CLAUDE_BIN) finds; the helper looked on herdr-core's
PATH and then in four places. With two installs the daemon ran 2.1.390 and the helper
answered 2.1.400's commands, and nothing compared the two. Now the pane hands the
helper the path the daemon said it started (builtins.js `scan`), and whichever file the
helper comes to: where the conversation's version was given and the file names another,
it answers a `reason`, no command, and keeps nothing. A bare name given as the program
is looked up on the PATH, as the daemon's start does.

25Q2: each command says its `availability` as the program's text gives it (the logins
Claude Code offers it to), and the cache's number went up with the new field.
Run: timeout 300 python3 -m unittest discover -s test -p 'test_scan25.py' -v
"""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

import test_bridge as tb  # (the run's temporary folder is made there, and goes with the run)

HERE = os.path.dirname(os.path.abspath(__file__))
HELPER = os.path.join(HERE, "..", "mod", "builtins.py")
VERSIONS = os.path.expanduser("~/.local/share/claude/versions")
GOLDEN = os.path.join(HERE, "golden", "scan-2.1.331.json")

spec = importlib.util.spec_from_file_location("mc_builtins_scan25", HELPER)
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)


def table(version, *names, more=""):
    """A program's text with one command for each name, that says its version as the
    real one does (2.1.331 says "// Version: 2.1.331" 3,590 times and no other)."""
    said = "// Version: %s\n" % version if version else ""
    return "#!/bin/sh\n" + said + "".join('var c%d={type:"local",name:"%s",description:"says %s"%s};\n' % (i, n, n, more) for i, n in enumerate(names))


class Scratch(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="mc-scan25-")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.home = os.path.join(self.tmp, "home")
        self.state = os.path.join(self.tmp, "state", "my-claude")
        os.makedirs(self.state, 0o700)
        self.place = os.path.join(self.state, "builtins.json")
        # The installer's (a link to the newest, each version a file named for it)…
        self.newer = self.made(os.path.join(self.home, ".local", "share", "claude", "versions", "2.1.400"), table("2.1.400", "bee", "both"))
        os.makedirs(os.path.join(self.home, ".local", "bin"))
        self.link = os.path.join(self.home, ".local", "bin", "claude")
        os.symlink(self.newer, self.link)
        # …and another install, the one the person's shell finds first.
        self.older = self.made(os.path.join(self.home, "npm", "bin", "claude"), table("2.1.390", "aye", "both"))
        self.core = {"HOME": self.home, "PATH": "/usr/bin:/bin", "XDG_STATE_HOME": os.path.join(self.tmp, "state")}

    def made(self, path, text, mode=0o755):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w") as f:
            f.write(text)
        os.chmod(path, mode)
        return path

    def asked(self, *args, env=None, cwd=None, limit=30):
        """The helper in a process of its own, as the pane runs it; what it answered."""
        done = subprocess.run([sys.executable, "-I", HELPER, "scan"] + list(args), env=self.core if env is None else env, cwd=cwd, capture_output=True, text=True, timeout=limit)
        self.assertEqual((done.returncode, done.stderr), (0, ""))
        return json.loads(done.stdout)

    def names(self, said):
        return [c["name"] for c in said["commands"]]

    def kept(self):
        if not os.path.exists(self.place):
            return []
        with open(self.place) as f:
            return sorted(json.load(f)["programs"])


class TheProgramTheConversationRuns(Scratch):
    """25D1."""

    def test_two_installs_the_other_ones_commands_are_not_answered(self):
        # The daemon started ~/npm/bin/claude (its login shell's PATH), Claude Code said
        # 2.1.390; the helper's own search comes to the installer's 2.1.400.
        said = self.asked("--version", "2.1.390")
        self.assertEqual(said["commands"], [], "the commands of 2.1.400 for a conversation that runs 2.1.390")
        self.assertEqual(said["binary"], os.path.realpath(self.newer))
        self.assertIn("2.1.400", said["reason"])
        self.assertIn("2.1.390", said["reason"])
        # …and nothing is kept of it.
        self.assertEqual(self.kept(), [])

    def test_the_path_the_daemon_started_is_the_one_read(self):
        said = self.asked("--bin", self.older, "--version", "2.1.390")
        self.assertEqual(self.names(said), ["aye", "both"])
        self.assertNotIn("reason", said)
        self.assertEqual(self.kept(), [os.path.realpath(self.older)])

    def test_the_same_version_is_answered_and_kept(self):
        said = self.asked("--version", "2.1.400")
        self.assertEqual(self.names(said), ["bee", "both"])
        self.assertNotIn("reason", said)
        self.assertEqual(self.kept(), [os.path.realpath(self.newer)])

    def test_what_was_kept_of_a_program_is_not_answered_for_another_version_either(self):
        first = self.asked()
        self.assertEqual(self.names(first), ["bee", "both"])
        self.assertEqual(self.kept(), [os.path.realpath(self.newer)])
        said = self.asked("--version", "2.1.390")
        self.assertEqual(said["commands"], [])
        self.assertIn("2.1.390", said["reason"])
        # What was kept stays for the conversation that does run it.
        again = self.asked("--version", "2.1.400")
        self.assertEqual((self.names(again), again["cached"]), (["bee", "both"], True))

    def test_the_file_named_for_the_version_must_say_that_version_too(self):
        # (`program` takes the file beside the link's target that is named for the
        # version asked: a name is not what the file is.)
        self.made(os.path.join(os.path.dirname(self.newer), "2.1.390"), table("2.1.380", "cee"))
        said = self.asked("--version", "2.1.390")
        self.assertEqual(said["commands"], [])
        self.assertIn("2.1.380", said["reason"])
        self.assertEqual(self.kept(), [])

    def test_a_program_that_names_no_version_is_read_as_it_was(self):
        # (Nothing there names another version: a build without the line.)
        plain = self.made(os.path.join(self.tmp, "plain"), table(None, "dee"))
        said = self.asked("--bin", plain, "--version", "2.1.390")
        self.assertEqual(self.names(said), ["dee"])
        self.assertNotIn("reason", said)

    def test_with_no_version_given_nothing_is_compared(self):
        self.assertEqual(self.names(self.asked()), ["bee", "both"])
        self.assertEqual(self.names(self.asked("--version", "not a version")), ["bee", "both"])

    def test_a_bare_name_is_looked_up_on_the_path(self):
        # MY_CLAUDE_BIN=claude-wrapped: the daemon's start finds it on the PATH. The
        # helper took the name against its working folder: "could not be read".
        wrapped = self.made(os.path.join(self.home, "npm", "bin", "claude-wrapped"), table("2.1.390", "aye"))
        env = dict(self.core, PATH=os.path.join(self.home, "npm", "bin") + ":/usr/bin:/bin")
        said = self.asked("--bin", "claude-wrapped", env=env, cwd=self.tmp)
        self.assertEqual(said["binary"], os.path.realpath(wrapped))
        self.assertEqual(self.names(said), ["aye"])

    def test_a_name_the_path_does_not_have_is_taken_as_it_is(self):
        here = self.made(os.path.join(self.tmp, "local-claude"), table("2.1.390", "eff"))
        said = self.asked("--bin", "local-claude", cwd=self.tmp)
        self.assertEqual(said["binary"], os.path.realpath(here))
        self.assertEqual(self.names(said), ["eff"])
        gone = self.asked("--bin", "no-such-claude", cwd=self.tmp)
        self.assertEqual(gone["commands"], [])
        self.assertIn("could not be read", gone["reason"])

    def test_program_by_itself(self):
        wrapped = self.made(os.path.join(self.tmp, "bin", "claude-wrapped"), "x")
        was = os.environ.get("PATH", "")
        os.environ["PATH"] = os.path.join(self.tmp, "bin") + os.pathsep + was
        try:
            self.assertEqual(helper.program("claude-wrapped"), os.path.realpath(wrapped))
        finally:
            os.environ["PATH"] = was
        # A path is itself, whatever the PATH has (and one that is not there too).
        self.assertEqual(helper.program(wrapped), os.path.realpath(wrapped))
        self.assertEqual(helper.program(os.path.join(self.tmp, "none")), os.path.realpath(os.path.join(self.tmp, "none")))


class TheRealProgram(unittest.TestCase):
    """Where this machine has Claude Code 2.1.331: the version it says of itself is the
    one its `init` says (the recorded start: "claude_code_version":"2.1.331"), so the
    comparison does not refuse the real thing."""

    def setUp(self):
        self.path = os.path.join(VERSIONS, "2.1.331")
        if not os.path.isfile(self.path):
            self.skipTest("no %s on this machine" % self.path)
        self.tmp = tempfile.mkdtemp(prefix="mc-scan25-")
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def asked(self, *args):
        done = subprocess.run([sys.executable, "-I", HELPER, "scan", "--state", self.tmp] + list(args), capture_output=True, text=True, timeout=120)
        self.assertEqual((done.returncode, done.stderr), (0, ""))
        return json.loads(done.stdout)

    def test_asked_for_its_own_version_it_answers_and_for_another_it_does_not(self):
        link = os.path.join(self.tmp, "claude")
        os.symlink(self.path, link)
        said = self.asked("--bin", link, "--version", "2.1.331")
        self.assertNotIn("reason", said)
        self.assertEqual(len(said["commands"]), 115)
        # (A version no file beside it is named for: the program itself is looked at.)
        other = self.asked("--bin", link, "--version", "2.1.999")
        self.assertEqual(other["commands"], [])
        self.assertIn("2.1.331", other["reason"])
        self.assertIn("2.1.999", other["reason"])


if __name__ == "__main__":
    unittest.main()
