"""What pass 24's tests lens found on the daemon's side (the ledger's 24T20 to 24T31):
no fault of today, but places where a regression would have passed every test, and two
small faults beside them.

24T20: the names a Claude Code above the daemon leaves in its environment (DROP_ENV,
and herdr-core's HC_TERMINAL…, HC_SCOPE) and the loop that takes them out of what the
pane's Claude Code is given: no test named one. With `CLAUDE_CODE_CHILD_SESSION` let
through, the pane's Claude Code says "Transcript saving is off" and saves nothing.
24T31: the shell that is asked for its environment was started WITH those names, and
they were taken out only of its answer: a start-up file that asks whether it is inside
a Claude Code answered with the PATH it has for that.
24T26, 24T27: pins that held less than they name, and rules with no pin at all.
Run: timeout 300 python3 -m unittest discover -s test -p 'test_d24c.py' -v
"""
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
import warnings
from unittest import mock

import test_bridge as tb

bridge = tb.bridge

# Written out here, not read from bridge.DROP_ENV: a name that falls out of that list
# must turn a test red. Each is one a Claude Code sets for what it starts (2.1.331).
OF_A_CLAUDE_CODE = (
    "CLAUDECODE", "CLAUDE_PID", "CLAUDE_EFFORT", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_CHILD_SESSION",
    "CLAUDE_CODE_SESSION_ATTENDED", "CLAUDE_CODE_MESSAGING_SOCKET", "CLAUDE_CODE_MESSAGING_TOKEN", "CLAUDE_CODE_EXECPATH",
    "CLAUDE_CODE_SSE_PORT", "CLAUDE_CODE_AGENT_ID", "CLAUDE_CODE_PARENT_SESSION_ID",
)
# …and those of the terminal the daemon may have been started from, and the probe's own.
OF_A_TERMINAL = ("HC_TERMINAL", "HC_TERMINAL_ID", "HC_TERMINAL_SOCKET", "HC_SCOPE", "MY_CLAUDE_ENV_PROBE")
# What a start-up file does that has another PATH inside a Claude Code, and says what it saw.
STARTUP = 'if [ -n "$CLAUDECODE" ]; then PATH="/in-claude-code:$PATH"; fi\nSEEN="${CLAUDECODE:-none}${CLAUDE_CODE_CHILD_SESSION:-}"\nexport PATH SEEN\n'


class TheMarkersOfAClaudeCodeAbove(unittest.TestCase):
    """A daemon started below a Claude Code (a session's command opened the app, a test
    app, `herdr-app` typed in a terminal's Claude Code) has that one's markers."""

    def setUp(self):
        self.home = tempfile.mkdtemp(prefix="mc-d24c-home-")
        self.addCleanup(shutil.rmtree, self.home, True)
        above = {name: "from-above" for name in OF_A_CLAUDE_CODE + OF_A_TERMINAL}
        patch = mock.patch.dict(os.environ, dict(above, HOME=self.home, KEPT_AS_IT_IS="yes"))
        patch.start()
        self.addCleanup(patch.stop)

    def clean(self, env):
        for name in OF_A_CLAUDE_CODE + OF_A_TERMINAL:
            self.assertNotIn(name, env, name)
        self.assertEqual([key for key in env if key.startswith("HC_TERMINAL")], [])

    # --- 24T20: none of them reaches the pane's Claude Code, whichever way the shell was asked

    def test_none_comes_back_where_the_shell_answered_on_a_terminal(self):
        answer = dict({name: "exported by the shell" for name in OF_A_CLAUDE_CODE + OF_A_TERMINAL}, PATH="/t", SHELL="/bin/zsh", MINE="1")
        with mock.patch.object(bridge, "user_shell", lambda: "/bin/zsh"), mock.patch.object(bridge, "typed_env", lambda shell, base, timeout=15: dict(answer)):
            env, how = bridge.login_env()
        self.clean(env)
        self.assertEqual((env["PATH"], env["MINE"], how), ("/t", "1", "zsh terminal"))

    def test_none_comes_back_where_the_shell_answered_one_command(self):
        said = bridge.ENV_MARK + "\0PATH=/c\0MINE=1\0" + "".join("%s=exported\0" % name for name in OF_A_CLAUDE_CODE + OF_A_TERMINAL)

        def run(argv, **how):
            return subprocess.CompletedProcess(argv, 0, stdout=said.encode(), stderr=b"")

        with mock.patch.object(bridge, "user_shell", lambda: "/bin/dash"), mock.patch.object(bridge.subprocess, "run", run):
            env, how = bridge.login_env()
        self.clean(env)
        self.assertEqual((env["PATH"], env["MINE"], how), ("/c", "1", "dash -c"))

    def test_none_comes_back_where_no_shell_answered(self):
        with mock.patch.object(bridge, "user_shell", lambda: "/bin/a-shell-nobody-knows"):
            env, how = bridge.login_env()
        self.clean(env)
        self.assertEqual((how, env["KEPT_AS_IT_IS"]), ("fallback", "yes"))
        self.assertTrue(env["PATH"])

    def test_each_name_is_one_of_the_list(self):
        self.assertEqual([name for name in OF_A_CLAUDE_CODE if name not in bridge.DROP_ENV], [])

    # --- 24T31: the shell that is asked does not start with them

    def test_the_shell_on_a_terminal_is_started_without_them(self):
        given = []

        def typed(shell, base, timeout=15):
            given.append(dict(base))
            return {"PATH": "/t"}

        with mock.patch.object(bridge, "user_shell", lambda: "/bin/zsh"), mock.patch.object(bridge, "typed_env", typed):
            bridge.login_env()
        self.assertEqual(len(given), 1)
        self.assertEqual([name for name in OF_A_CLAUDE_CODE if name in given[0]], [])
        self.assertEqual((given[0]["HOME"], given[0]["KEPT_AS_IT_IS"]), (self.home, "yes"))  # (the rest as it is)

    def test_the_shell_asked_with_one_command_is_started_without_them(self):
        given = []

        def run(argv, **how):
            given.append(dict(how["env"]))
            return subprocess.CompletedProcess(argv, 0, stdout=(bridge.ENV_MARK + "\0PATH=/c\0").encode(), stderr=b"")

        with mock.patch.object(bridge, "user_shell", lambda: "/bin/sh"), mock.patch.object(bridge.subprocess, "run", run):
            bridge.login_env()
        self.assertEqual(len(given), 1)
        self.assertEqual([name for name in OF_A_CLAUDE_CODE if name in given[0]], [])
        # (The probe's own word is for the shell's start-up, and it is there.)
        self.assertEqual((given[0]["MY_CLAUDE_ENV_PROBE"], given[0]["KEPT_AS_IT_IS"]), ("1", "yes"))

    def test_a_startup_file_that_asks_for_a_claude_code_answers_as_in_a_terminal(self):
        # The real thing, one command: sh as a login shell reads ~/.profile.
        with open(os.path.join(self.home, ".profile"), "w") as f:
            f.write(STARTUP)
        with mock.patch.object(bridge, "user_shell", lambda: "/bin/sh"):
            env, how = bridge.login_env(timeout=20)
        if "SEEN" not in env:
            self.skipTest("this sh reads no ~/.profile (%s)" % how)
        self.assertEqual(how, "sh -c")
        self.assertEqual(env["SEEN"], "none")
        self.assertNotIn("/in-claude-code", env["PATH"].split(":"))
        self.clean(env)

    def test_and_so_does_one_read_by_a_shell_on_a_terminal(self):
        # The real thing, typed: bash as a new terminal starts it reads ~/.bash_profile.
        bash = shutil.which("bash")
        if not bash:
            self.skipTest("no bash here")
        with open(os.path.join(self.home, ".bash_profile"), "w") as f:
            f.write(STARTUP)
        with mock.patch.object(bridge, "user_shell", lambda: bash), warnings.catch_warnings():
            warnings.simplefilter("ignore", DeprecationWarning)  # (python's word on a fork beside threads)
            env, how = bridge.login_env(timeout=20)
        # (`how` names the shell by the SHELL its answer has, which bash leaves as it found it.)
        if not how.endswith(" terminal") or "SEEN" not in env:
            self.skipTest("bash did not answer on a terminal of its own here (%s)" % how)
        self.assertEqual(env["SEEN"], "none")
        self.assertNotIn("/in-claude-code", env["PATH"].split(":"))
        self.clean(env)


if __name__ == "__main__":
    unittest.main()
