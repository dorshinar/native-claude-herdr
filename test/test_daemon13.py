"""Pass 8, the daemon's side (8S1, 8D1, 8D3, 8D4, 8D2, 8R2).
Run: python3 -m unittest discover -s test -p 'test_daemon13.py'
"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest

import test_bridge as tb

bridge = tb.bridge


class CheckedStart(unittest.TestCase):
    """8S1: how to start a slot's daemon is answered by the helper in the state folder
    (`ensure`), and the pane then starts that line in a terminal: python ran the file as
    it stood at that later moment, whatever had been written under its name meanwhile.
    The line now reads the file once, holds it against the hash in its name, and runs
    what it read."""

    def placed(self):
        """The helper as the pane places it: under a name that holds its hash, in a state
        folder of its own. Its path, and the environment that names the folder."""
        state = tempfile.mkdtemp(prefix="mc-test-d13-state-")
        os.makedirs(os.path.join(state, "my-claude"))
        with open(os.path.join(tb.MOD, "bridge.py"), "rb") as f:
            source = f.read()
        path = os.path.join(state, "my-claude", "bridge_%s.py" % hashlib.sha256(source).hexdigest()[:16])
        with open(path, "wb") as f:
            f.write(source)
        return path, dict(os.environ, XDG_STATE_HOME=state)

    def start_of(self, path, env, slot):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        done = subprocess.run([sys.executable, "-I", path, "ensure", slot, "--cwd", cwd], env=env, capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)
        return json.loads(done.stdout)["start"]["argv"]

    def test_a_helper_changed_after_the_start_was_handed_out_is_not_run(self):
        path, env = self.placed()
        argv = self.start_of(path, env, "d13start")
        # The line names the file and the slot as before (who a process is, is read from them).
        self.assertTrue(bridge.pane_daemon(argv), argv)
        self.assertEqual((argv[1], argv[argv.index("serve") - 1:][:3], argv[-2]), ("-I", [path, "serve", "d13start"], "--opts"))
        # One line, whatever python is given to run: where there is no /proc a process's
        # arguments are read from `ps`, line by line.
        self.assertFalse(any("\n" in word for word in argv), argv)
        # The same line, asked for the helper's version instead of a daemon.
        probe = argv[:argv.index("serve")] + ["version"]
        done = subprocess.run(probe, env=env, capture_output=True, text=True, timeout=60)
        self.assertEqual((done.returncode, json.loads(done.stdout)["version"]), (0, bridge.VERSION), done.stderr)
        ran = os.path.join(os.path.dirname(path), "planted-code-ran")
        with open(path, "a") as f:
            f.write("\nopen(%r, 'w').close()\n" % ran)
        done = subprocess.run(probe, env=env, capture_output=True, text=True, timeout=60)
        self.assertEqual((os.path.exists(ran), done.stdout), (False, ""), done.stderr)
        self.assertNotEqual(done.returncode, 0)

    def test_what_the_daemon_says_of_itself_is_the_file_it_was_started_from(self):
        """`meta.file`, by which a daemon of an earlier build is known, and the line the
        next `ensure` hands out: both name the file, started this way too."""
        path, env = self.placed()
        argv = self.start_of(path, env, "d13file")
        said = "import json,os,sys;print(json.dumps([os.path.abspath(__file__),sys.argv[:2],__name__]))\n"
        other = os.path.join(os.path.dirname(path), "bridge_%s.py" % hashlib.sha256(said.encode()).hexdigest()[:16])
        with open(other, "w") as f:
            f.write(said)
        probe = [other if word == path else word for word in argv]
        done = subprocess.run(probe, env=env, capture_output=True, text=True, timeout=60)
        self.assertEqual(json.loads(done.stdout), [other, [other, "serve"], "__main__"], done.stderr)

    def test_from_the_mods_own_folder_the_file_is_started_as_it_is(self):
        """(A person at a shell, the tests, tools/b: `bridge.py` has no hash in its name.)"""
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        argv = tb.said(bridge.cmd_ensure, "d13plain", {"cwd": cwd})["start"]["argv"]
        self.assertEqual(argv[1:5], ["-I", os.path.abspath(bridge.__file__), "serve", "d13plain"])


if __name__ == "__main__":
    unittest.main()
