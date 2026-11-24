"""24Q4, the daemon's half: a terminal the pane opens inherits what herdr-core's
environment holds. Where that holds the markers of a Claude Code session (herdr-core
was started by a command of one), the terminal's Claude Code says "Transcript saving
is off — inherited CLAUDE_CODE_CHILD_SESSION marker" and saves nothing that is said
there. The daemon takes these names out for its own Claude Code (DROP_ENV, login_env);
`status --cut`, which the pane asks before it opens a terminal, now says which of them
the environment herdr-core gives a process holds, and the pane's argv takes those out
(mod/commands.js `terminalArgv`).

python3 -B -m unittest discover -s test -p 'test_term24b.py'
"""
import base64
import json
import os
import re
import subprocess
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_bridge as tb  # noqa: E402

bridge = tb.bridge  # (the tests' own: its state folder is the run's, never the person's)

# What the pane takes as a name (mod/commands.js ENV_NAME).
ENV_NAME = re.compile(r"\A[A-Za-z_][A-Za-z0-9_]*\Z")


def without_markers(env):
    return {name: value for name, value in env.items() if name not in bridge.DROP_ENV}


def asked(slot, env, *more):
    """`bridge.py status <slot> …` as a process of its own, in the environment `env`."""
    out = subprocess.run([sys.executable, "-B", bridge.__file__, "status", slot, *more], env=dict(env, XDG_STATE_HOME=os.path.dirname(bridge.STATE)),
                         capture_output=True, text=True, timeout=30)
    return json.loads(out.stdout)


class WhichMarkersAnEnvironmentHolds(unittest.TestCase):
    def test_the_names_it_holds_in_the_lists_own_order_and_no_other(self):
        env = {"PATH": "/bin", "CLAUDE_CODE_CHILD_SESSION": "1", "CLAUDECODE": "1", "CLAUDE_CONFIG_DIR": "/tmp/own", "HC_SCOPE": "x",
               "CLAUDE_CODE_ENTRYPOINT": ""}
        self.assertEqual(bridge.markers_in(env), ["CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_CHILD_SESSION"])

    def test_none_where_it_holds_none(self):
        self.assertEqual(bridge.markers_in({"PATH": "/bin", "HOME": "/h", "CLAUDE_CONFIG_DIR": "/tmp/own", "MY_CLAUDE_BIN": "/x"}), [])
        self.assertEqual(bridge.markers_in({}), [])

    def test_every_name_of_the_list_is_one_the_pane_puts_on_a_command_line(self):
        for name in bridge.DROP_ENV:
            self.assertTrue(ENV_NAME.match(name), name)
        self.assertEqual(bridge.markers_in(dict.fromkeys(bridge.DROP_ENV, "1")), list(bridge.DROP_ENV))

    def test_what_the_daemons_own_claude_code_is_not_given_is_what_is_said(self):
        """One list: a name the daemon takes out of its own start is one a terminal's
        start takes out, where the environment holds it."""
        held = dict.fromkeys(bridge.DROP_ENV, "1")
        with mock.patch.object(bridge, "typed_env", lambda *a, **k: None), mock.patch.object(bridge, "user_shell", lambda: "/bin/none"), \
                mock.patch.dict(os.environ, held):
            said = bridge.markers_in(os.environ)
            env, _ = bridge.login_env(timeout=1)
        self.assertEqual(sorted(said), sorted(bridge.DROP_ENV))
        self.assertEqual([name for name in said if name in env], [])


class StatusSaysThemForATerminal(unittest.TestCase):
    def slot(self, name):
        os.makedirs(bridge.slot_dir(name), exist_ok=True)
        with open(os.path.join(bridge.slot_dir(name), "meta.json"), "w") as f:
            json.dump({"session_id": None, "opts": {"cwd": "/w"}}, f)
        return name

    def test_with_a_sessions_markers_in_the_environment(self):
        slot = self.slot("t24bq4a")
        env = dict(without_markers(os.environ), CLAUDECODE="1", CLAUDE_CODE_CHILD_SESSION="1", CLAUDE_CODE_SESSION_ID="abc")
        said = asked(slot, env, "--cut")
        self.assertEqual(said["terminal"]["drop_env"], ["CLAUDECODE", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_CHILD_SESSION"])
        # (What a terminal is given beside it stands as it did.)
        self.assertEqual(said["terminal"]["args"][0], "--settings")
        self.assertIs(said["terminal"]["unruled"], False)

    def test_without_them_the_list_is_there_and_empty(self):
        slot = self.slot("t24bq4b")
        said = asked(slot, dict(without_markers(os.environ), CLAUDE_CONFIG_DIR="/tmp/own"), "--cut")
        self.assertEqual(said["terminal"]["drop_env"], [])

    def test_only_where_it_is_asked_for_a_terminal_and_never_in_the_start(self):
        slot = self.slot("t24bq4c")
        env = dict(without_markers(os.environ), CLAUDE_CODE_CHILD_SESSION="1")
        plain = asked(slot, env)
        self.assertNotIn("terminal", plain)
        self.assertNotIn("drop_env", plain)
        cut = asked(slot, env, "--cut")
        self.assertEqual(cut["start"], plain["start"])
        self.assertNotIn("drop_env", cut["start"])

    def test_the_slots_file_and_the_panes_options_cannot_name_one(self):
        """The list is the environment's word alone: a `drop_env` among the kept options
        or among what the pane was opened with is not what a terminal's `env -u` gets."""
        slot = "t24bq4d"
        os.makedirs(bridge.slot_dir(slot), exist_ok=True)
        with open(os.path.join(bridge.slot_dir(slot), "meta.json"), "w") as f:
            json.dump({"session_id": "S", "opts": {"cwd": "/w", "drop_env": ["PATH"]}}, f)
        given = base64.b64encode(json.dumps({"drop_env": ["HOME"]}).encode()).decode()
        said = asked(slot, dict(without_markers(os.environ), CLAUDE_PID="7"), "--opts", given, "--cut")
        self.assertEqual(said["terminal"]["drop_env"], ["CLAUDE_PID"])

    def test_asked_in_this_process_it_is_this_process_own_environment(self):
        slot = self.slot("t24bq4e")
        with mock.patch.object(sys, "argv", ["bridge.py", "status", slot, "--cut"]), mock.patch.dict(os.environ, {"CLAUDE_EFFORT": "high"}):
            said = tb.said(bridge.main)
        self.assertIn("CLAUDE_EFFORT", said["terminal"]["drop_env"])
        self.assertEqual(said["terminal"]["drop_env"], bridge.markers_in(dict(os.environ, CLAUDE_EFFORT="high")))


if __name__ == "__main__":
    unittest.main()
