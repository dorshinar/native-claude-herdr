"""Pass 9, the link's far side: the small program that places the pane's helper (9S2;
transport.js `BOOT`), run with python itself against a state folder of the test's own.
Run: python3 -B -m unittest discover -s test -p 'test_link16.py'
"""
import ast
import hashlib
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest

import test_bridge as tb


def boot():
    """The program's text, read from the pane's own code: the lines of `const BOOT = [`,
    each a string written the same way in both languages."""
    with open(os.path.join(tb.MOD, "transport.js"), encoding="utf-8") as f:
        source = f.read()
    found = re.findall(r"^const BOOT = \[\n(.*?)^\]\.join\('\\n'\);", source, re.M | re.S)
    assert len(found) == 1, len(found)
    lines = ast.literal_eval("[" + found[0] + "]")
    assert lines[0].startswith("import sys,os") and len(lines) > 60, lines[:2]
    return "\n".join(lines)


# In front of the program for one run: links are planted as someone who can write in the
# state folder would plant them, under the temporary names of this very process (its
# number is part of them, and nobody outside knows it before it runs).
PLANTS = "\n".join([
    "import os as _o",
    "for _l,_t in zip(_o.environ['L16_LINKS'].split('|'),_o.environ['L16_NAMES'].split('|')):",
    "    if _l:",
    "        _o.makedirs(_o.path.dirname(_l),exist_ok=True)",
    "        _o.symlink(_t,_l%_o.getpid())",
    "",
])


class TheHelpersPlaceFollowsNoLink(unittest.TestCase):
    """9S2: `BOOT` wrote the helper beside its place as `<name>.py.tmp<pid>`, and its
    compiled form as `<name>.….mc.tmp<pid>`, each opened as any file is: a link planted
    under such a name had the helper's source written over the file it named (a shell's
    start-up file, `authorized_keys`, Claude Code's settings), or made that file. And it
    set the mode of `uploads` by name: where that was a link, of the folder it named."""

    def setUp(self):
        self.root = tempfile.mkdtemp(prefix="mc-test-l16-")
        self.state = os.path.join(self.root, "state", "my-claude")
        self.names, self.sources = [], []
        for kind in ("bridge", "tail"):
            with open(os.path.join(tb.MOD, kind + ".py"), "rb") as f:
                source = f.read()
            self.sources.append(source)
            self.names.append("%s_%s" % (kind, hashlib.sha256(source).hexdigest()[:16]))
        # A file of the person's, somewhere else, and what it holds.
        self.own = os.path.join(self.root, "home", "authorized_keys")
        os.makedirs(os.path.dirname(self.own))
        with open(self.own, "w") as f:
            f.write("ssh-ed25519 the person's own key\n")

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def run_boot(self, links=()):
        """One placing that brings both sources. `links`: (name of the link with %d for
        the process's number, what it names), planted before the program's first line.
        The process as it ended, and the paths it answered."""
        brought = []
        for n, source in enumerate(self.sources):
            path = os.path.join(self.root, "brought-%d.part" % n)
            with open(path, "wb") as f:
                f.write(source)
            brought.append(path)
        env = dict(os.environ, XDG_STATE_HOME=os.path.dirname(self.state),
                   L16_LINKS="|".join(link for link, _ in links), L16_NAMES="|".join(name for _, name in links))
        done = subprocess.run([sys.executable, "-I", "-c", (PLANTS if links else "") + boot(), ",".join(self.names)] + brought,
                              env=env, capture_output=True, text=True, timeout=60)
        return done, done.stdout.split("\n")

    def placed(self, n=0):
        return os.path.join(self.state, self.names[n] + ".py")

    def own_holds(self):
        with open(self.own, errors="replace") as f:
            return f.read()

    def test_a_link_under_the_helpers_temporary_name_is_not_written_through(self):
        done, said = self.run_boot([(self.placed() + ".tmp%d", self.own)])
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(self.own_holds(), "ssh-ed25519 the person's own key\n")
        # The helper stands in its place whole, a file of its own, the person's alone.
        self.assertEqual(said[0], self.placed())
        self.assertFalse(os.path.islink(self.placed()))
        with open(self.placed(), "rb") as f:
            self.assertEqual(f.read(), self.sources[0])
        self.assertEqual(stat.S_IMODE(os.stat(self.placed()).st_mode), 0o600)
        self.assertEqual([name for name in os.listdir(self.state) if ".tmp" in name], [])

    def test_a_link_to_a_file_that_is_not_there_makes_none(self):
        missing = os.path.join(self.root, "home", ".zshenv")
        done, said = self.run_boot([(self.placed() + ".tmp%d", missing), (self.placed(1) + ".tmp%d", missing)])
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertFalse(os.path.lexists(missing))
        self.assertEqual(said[:2], [self.placed(), self.placed(1)])

    def test_a_link_under_the_compiled_forms_temporary_name_is_not_written_through(self):
        # Once plainly: which compiled form this python keeps, and under which name.
        done, said = self.run_boot()
        self.assertEqual(done.returncode, 0, done.stderr)
        cache = os.path.join(self.state, "__pycache__")
        kept = sorted(os.listdir(cache))
        self.assertEqual([name.split(".")[0] for name in kept], self.names)
        held = []
        for name in kept:
            with open(os.path.join(cache, name), "rb") as f:
                held.append(f.read())
            os.unlink(os.path.join(cache, name))
        # They are gone, and a link stands where each is written before it is moved there.
        done, again = self.run_boot([(os.path.join(cache, name) + ".tmp%d", self.own) for name in kept])
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(self.own_holds(), "ssh-ed25519 the person's own key\n")
        self.assertEqual(sorted(os.listdir(cache)), kept)
        for name, was in zip(kept, held):
            self.assertFalse(os.path.islink(os.path.join(cache, name)))
            with open(os.path.join(cache, name), "rb") as f:
                self.assertEqual(f.read(), was)
        # (And the pane is told the same hashes: the forms were kept.)
        self.assertEqual(again[3:5], said[3:5])
        self.assertTrue(all(re.fullmatch(r"[0-9a-f]{64}", h) for h in again[3:5]), again[3:5])

    def test_uploads_as_a_link_leaves_the_folder_it_names_as_it_was(self):
        other = os.path.join(self.root, "home", "shared")
        os.makedirs(other)
        os.chmod(other, 0o755)
        os.makedirs(self.state)
        os.symlink(other, os.path.join(self.state, "uploads"))
        done, said = self.run_boot()
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(stat.S_IMODE(os.stat(other).st_mode), 0o755)
        self.assertEqual(said[0], self.placed())

    def test_uploads_of_its_own_is_still_made_the_persons_alone(self):
        os.makedirs(os.path.join(self.state, "uploads"))
        os.chmod(os.path.join(self.state, "uploads"), 0o755)
        done, _said = self.run_boot()
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(stat.S_IMODE(os.stat(os.path.join(self.state, "uploads")).st_mode), 0o700)

    def test_the_program_is_one_the_macs_own_python_reads(self):
        # (macOS ships python 3.9: nothing newer than its grammar.)
        ast.parse(boot(), feature_version=(3, 9))


if __name__ == "__main__":
    unittest.main()
