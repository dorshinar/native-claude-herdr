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


class NotClaudesToWrite(unittest.TestCase):
    """8S1: the state folder holds what the pane runs outside any sandbox (the helper and
    its compiled form), the folders the person trusted (`trusted.json`) and what the next
    start of a slot is given (`meta.json`: its environment, its arguments). The daemon's
    own Claude Code is started with settings that deny it every write there: its Edit and
    Write tools, and its sandboxed commands."""

    def settings_of(self, d):
        argv = d.started[-1].argv
        self.assertEqual(len([word for word in argv if word.startswith("--settings")]), 1, argv)
        return json.loads(tb.flag(argv, "--settings"))

    def denied(self, settings):
        return settings["permissions"]["deny"], settings["sandbox"]["filesystem"]["denyWrite"]

    def test_claude_code_is_started_with_the_state_folder_denied(self):
        d = tb.a_daemon("d13deny")
        d.spawn(None)
        state = os.path.realpath(bridge.STATE)
        rules, paths = self.denied(self.settings_of(d))
        # (`//`: from the root of the file system, as Claude Code reads a rule's path.)
        self.assertIn("Edit(/%s/**)" % state, rules)
        self.assertIn(state, paths)
        self.assertTrue(state.startswith("/") and not state.endswith("/"))
        # What must not be written is all inside it.
        for inside in (os.path.join(bridge.STATE, "bridge_0123456789abcdef.py"), os.path.join(bridge.STATE, "__pycache__", "x.mc"),
                       os.path.join(bridge.STATE, "trusted.json"), os.path.join(bridge.slot_dir("d13deny"), "meta.json")):
            self.assertTrue(os.path.realpath(inside).startswith(state + os.sep), inside)
        # Every start of the conversation has them: a resumed one too.
        d.handle({"op": "restart"})
        self.assertEqual(self.denied(self.settings_of(d)), (rules, paths))

    def test_the_persons_own_settings_are_kept_and_the_denial_is_added_to_them(self):
        own = {"permissions": {"deny": ["Bash(rm *)"], "allow": ["Read"]}, "sandbox": {"enabled": True, "filesystem": {"denyWrite": ["/etc"]}}, "model": "x"}
        folder = tempfile.mkdtemp(prefix="mc-test-cwd-")
        with open(os.path.join(folder, "own.json"), "w") as f:
            json.dump(own, f)
        state = os.path.realpath(bridge.STATE)
        for n, args in enumerate((["--settings", json.dumps(own)], ["--settings=" + json.dumps(own), "--debug"], ["--settings", "own.json"],
                                  ["--settings", os.path.join(folder, "own.json")])):
            d = tb.a_daemon("d13own%d" % n, cwd=folder, args=args)
            d.spawn(None)
            argv = d.started[-1].argv
            given = [word for word in argv if word.startswith("--settings")]
            self.assertEqual(len(given), 1, argv)
            settings = json.loads(given[0][len("--settings="):] if "=" in given[0] else tb.flag(argv, "--settings"))
            rules, paths = self.denied(settings)
            self.assertEqual((rules[0], rules[-1], paths[0], paths[-1]), ("Bash(rm *)", "Edit(/%s/**)" % state, "/etc", state), args)
            self.assertEqual((settings["permissions"]["allow"], settings["sandbox"]["enabled"], settings["model"], "--debug" in argv), (["Read"], True, "x", n == 1))

    def test_settings_the_daemon_cannot_read_are_left_as_the_person_gave_them(self):
        """(What is in them is the person's to say: put aside for the daemon's, his own
        denials would be gone.)"""
        for n, value in enumerate(("no-such-file.json", "{not json", "[1]")):
            d = tb.a_daemon("d13odd%d" % n, args=["--settings", value])
            d.spawn(None)
            argv = d.started[-1].argv
            self.assertEqual([word for word in argv if word.startswith("--settings")], ["--settings"], argv)
            self.assertEqual(tb.flag(argv, "--settings"), value)


if __name__ == "__main__":
    unittest.main()
