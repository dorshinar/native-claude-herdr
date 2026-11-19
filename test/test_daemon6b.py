"""The daemon after the fourth pass, its processes and starts: who may call a pane's
socket when several panes run on one machine, what a daemon that is ending still does,
who holds a conversation, a conversation looked up before the shell was asked, a folder's
trust told once, and the daemon's words.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import json
import os
import socket
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb

bridge = tb.bridge

# What the processes below run. A caller connects to the socket named last, says the letter
# before it and waits until the other end hangs up, as a sender waits for its answer.
CALLS = ("import socket,sys\ns=socket.socket(socket.AF_UNIX)\ns.settimeout(20)\ns.connect(sys.argv[-1])\n"
         "s.sendall(sys.argv[-2].encode())\ns.recv(1)\n")
# A process that starts the command line given last in a session and a process group of
# the command's own, as Claude Code runs a command, and stays until that has ended. The
# arguments before it are what the process is known by.
STARTS = "import json,subprocess,sys\nsys.exit(subprocess.Popen(json.loads(sys.argv[-1]),start_new_session=True).wait())\n"
# The same, left by its parent first: it belongs to nobody here.
LEFT = "import json,os,sys\nif os.fork():\n    os._exit(0)\nos.setsid()\ncmd=json.loads(sys.argv[-1])\nos.execv(cmd[0],cmd)\n"
# A pane's daemon as `ensure` has it started (the file under the name it is installed by),
# and Claude Code as a daemon starts it.
A_DAEMON = ("/somewhere/my-claude/bridge_0123456789abcdef.py", "serve", "another-pane", "--opts", "e30=")
CLAUDE_CODE = ("-p", "--input-format", "stream-json", "--output-format", "stream-json", "--permission-prompt-tool", "stdio")


def calls(path, letter="x"):
    return [sys.executable, "-I", "-S", "-c", CALLS, letter, path]


def starts(child, *known_by):
    return [sys.executable, "-I", "-S", "-c", STARTS, *known_by, json.dumps(child)]


def left(child):
    return [sys.executable, "-I", "-S", "-c", LEFT, json.dumps(child)]


class WhoIsCallingFromAnotherPane(unittest.TestCase):
    """Nothing Claude runs answers a card: not this pane's Claude Code (WhoIsCalling in
    test_bridge.py), and not another pane's on the same machine. A command of pane A's
    Claude Code passed pane B's check (B knew only its own family), and what B's daemon
    then ran for it ("!") passed A's."""

    made = 0

    def setUp(self):
        WhoIsCallingFromAnotherPane.made += 1
        self.d = tb.a_daemon("d6s4-%d-%d" % (os.getpid(), self.made))
        self.addCleanup(self.d.lock.close)
        self.path = os.path.join(tempfile.mkdtemp(prefix="mc-test-peer-"), "sock")
        self.server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.server.bind(self.path)
        self.server.listen(4)
        self.server.settimeout(20)
        self.addCleanup(self.server.close)

    def caller(self, command):
        """The connection of a caller started as `command` by something that left it at
        once: neither this test's process (the daemon here) nor its Claude Code is among
        its parents, which is all the check looked at."""
        subprocess.run(left(command), check=True, timeout=20)
        conn, _ = self.server.accept()
        conn.settimeout(10)
        self.assertEqual(conn.recv(1), b"x")
        self.addCleanup(conn.close)  # the caller ends then, and what started it with it
        self.assertNotIn(os.getpid(), bridge.parents_of(bridge.peer_pid(conn)))
        return conn

    def known(self, conn):
        """Which of the caller's parents are known for a pane's daemon, and which for
        Claude Code as a daemon starts it."""
        lines = [bridge.arguments_of(pid) for pid in bridge.parents_of(bridge.peer_pid(conn))]
        return sum(bridge.pane_daemon(line) for line in lines), sum(bridge.headless(line) for line in lines)

    def test_a_command_of_another_panes_claude_code_is_refused(self):
        conn = self.caller(starts(starts(calls(self.path), *CLAUDE_CODE), *A_DAEMON))
        self.assertEqual(self.known(conn), (1, 1))
        self.assertTrue(self.d.from_claude(conn))

    def test_what_another_panes_daemon_ran_itself_is_refused(self):
        # Its "!" command, its status line: how a command that got past one pane's check
        # came back to its own pane.
        conn = self.caller(starts(calls(self.path), *A_DAEMON))
        self.assertEqual(self.known(conn), (1, 0))
        self.assertTrue(self.d.from_claude(conn))

    def test_a_command_of_a_claude_code_whose_daemon_is_gone_is_refused(self):
        # (A daemon that was killed leaves its Claude Code running: see end_leftover.)
        conn = self.caller(starts(calls(self.path), *CLAUDE_CODE))
        self.assertEqual(self.known(conn), (0, 1))
        self.assertTrue(self.d.from_claude(conn))

    def test_a_caller_that_something_else_started_passes(self):
        # As the pane's own senders come: from herdr-core, which is told to `serve` too.
        conn = self.caller(starts(calls(self.path), "/somewhere/bin/herdr-core", "serve"))
        self.assertEqual(self.known(conn), (0, 0))
        self.assertFalse(self.d.from_claude(conn))


# A pane's daemon in a process of its own, for the test below: it takes so many callers on
# the socket it is told and says of each, by the letter it sent, whether it is refused.
# Arguments: the mod folder, the slot, the socket's path, how many callers.
A_PANES_DAEMON = """
import json, os, socket, sys
sys.path.insert(0, sys.argv[1])
import bridge
d = bridge.Daemon(sys.argv[2], {"cwd": os.getcwd()})
server = socket.socket(socket.AF_UNIX)
server.bind(sys.argv[3] + ".new")
server.listen(4)
server.settimeout(20)
os.rename(sys.argv[3] + ".new", sys.argv[3])  # there once it can be called
out = {}
for _ in range(int(sys.argv[4])):
    conn, _ = server.accept()
    who = conn.recv(1).decode()
    out[who] = d.from_claude(conn)
    conn.close()
print(json.dumps(out))
"""
# What starts that daemon and, once its socket is there, its callers (each in a session
# of its own); it ends as the daemon does. Given last: the daemon's command line, the
# socket's path, the callers' command lines.
STARTS_A_DAEMON_AND_CALLERS = """
import json, os, subprocess, sys, time
daemon, path, callers = json.loads(sys.argv[-1])
daemon = subprocess.Popen(daemon)
deadline = time.time() + 20
while not os.path.exists(path) and daemon.poll() is None and time.time() < deadline:
    time.sleep(0.01)
for one in callers:
    subprocess.Popen(one, start_new_session=True, stdout=subprocess.DEVNULL)
sys.exit(daemon.wait())
"""


class ADaemonThatAnotherPanesFamilyStarted(unittest.TestCase):
    """A Herdr of its own that Claude Code started from a pane (a sandbox, as the agents
    that work on this program use): its daemons, and the senders of its panes, all have
    the outer pane's daemon among their parents (on Linux a daemon is handed whatever its
    descendants leave behind). Refused for that, no pane of such an app could send a
    thing. What the daemon has among its own parents is not held against a caller."""

    def test_its_own_panes_senders_pass_and_a_command_of_the_outer_claude_code_does_not(self):
        path = os.path.join(tempfile.mkdtemp(prefix="mc-test-peer-"), "sock")
        daemon = [sys.executable, "-c", A_PANES_DAEMON, tb.MOD, "d6s4in%d" % (os.getpid() % 100000), path, "2"]
        callers = [calls(path, "p"), starts(calls(path, "c"), *CLAUDE_CODE)]
        outer = [sys.executable, "-I", "-S", "-c", STARTS_A_DAEMON_AND_CALLERS, *A_DAEMON, json.dumps([daemon, path, callers])]
        done = subprocess.run(outer, capture_output=True, text=True, timeout=60, cwd=tempfile.mkdtemp(prefix="mc-test-cwd-"))
        self.assertEqual(done.returncode, 0, done.stderr[-2000:])
        # p: as a pane of that app sends (what started the daemon started it too).
        # c: a command of the outer pane's Claude Code, which the daemon does not come from.
        self.assertEqual(json.loads(done.stdout.strip().split("\n")[-1]), {"p": False, "c": True})


class WhoIsAPanesDaemon(unittest.TestCase):
    """A pane's daemon, of whatever slot, is known by its command line."""

    def test_the_command_line_ensure_names_is_one(self):
        line = tb.said(bridge.cmd_ensure, "d6s4e", {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")})["start"]["argv"]
        self.assertTrue(bridge.pane_daemon(line))
        # As the pane installs the file, and as an earlier build named it.
        for name in ("bridge_0123456789abcdef.py", "bridge-0123456789abcdef.py"):
            self.assertTrue(bridge.pane_daemon([os.path.join("/x/my-claude", name) if a.endswith("bridge.py") else a for a in line]), name)
        # One that `ensure` started itself (tools/scenario.py) keeps ensure's line.
        self.assertTrue(bridge.pane_daemon(["python3", "/x/mod/bridge.py", "ensure", "fx-one", "--cwd", "/tmp/x", "--fresh", "--spawn"]))

    def test_other_command_lines_are_not(self):
        for line in (["/home/x/.local/bin/herdr-core", "serve"],
                     ["python3", "-m", "http.server"],
                     ["npx", "serve", "/x/bridge_site.py"],
                     ["python3", "-I", "-c", "import sys", "/x/my-claude/bridge_0123456789abcdef.py", "ensure", "a-slot"],
                     ["python3", "/x/mod/bridge.py", "stop", "a-slot"],
                     ["claude", *CLAUDE_CODE],
                     []):
            self.assertFalse(bridge.pane_daemon(line), line)


# Something that is told to `serve` and is no pane's daemon, with a "Claude Code" as its
# child: it says the child's number and stays until that has ended.
SERVES = ("import subprocess,sys\n"
          "p=subprocess.Popen([sys.executable,'-c','import time; time.sleep(60)',*sys.argv[3:]],start_new_session=True)\n"
          "print(p.pid,flush=True)\np.wait()\n")


class WhatAKilledDaemonLeft(unittest.TestCase):
    """The Claude Code a killed daemon left is ended before the next one starts, unless
    its daemon lives (the number is another slot's by now). A daemon is known as the
    socket knows one: by its file and `serve`, not by `serve` alone."""

    def test_one_that_belongs_to_something_else_that_serves_is_ended(self):
        session = "sess-d6s4l-%d" % os.getpid()
        keeper = subprocess.Popen([sys.executable, "-c", SERVES, "/somewhere/bin/herdr-core", "serve", *tb.CLAUDES, "--resume", session],
                                  stdout=subprocess.PIPE, text=True)
        self.addCleanup(keeper.stdout.close)
        self.addCleanup(keeper.wait)
        self.addCleanup(keeper.kill)
        its = int(keeper.stdout.readline())
        self.addCleanup(lambda: bridge.arguments_of(its) and os.kill(its, 9))
        self.assertTrue(tb.until(lambda: bridge.headless(bridge.arguments_of(its))))
        self.assertIn("serve", bridge.arguments_of(bridge.parents_of(its)[0]))
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript(session, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        os.makedirs(bridge.slot_dir("d6s4l"), exist_ok=True)
        bridge.write_json(os.path.join(bridge.slot_dir("d6s4l"), "meta.json"), {"session_id": session, "claude_pid": its, "opts": {"cwd": cwd}})
        d = tb.a_daemon("d6s4l", cwd=cwd, resume=session)
        d.spawn(d.session_id)
        self.assertEqual(keeper.wait(5), 0)  # its child was ended
        self.assertEqual((bridge.arguments_of(its), len(tb.alive(d))), ([], 1))


class ADaemonThatIsEnding(unittest.TestCase):
    """A daemon that is being stopped starts nothing more and says "send that again": the
    pane then sends it to the daemon that comes next."""

    def test_a_command_of_the_person_is_not_run_unseen(self):
        # A "!" typed right after /exit or /terminal: it ran, and its end was written
        # behind the daemon's last word (so nowhere), or the daemon ended under it.
        d, _ = tb.running("d6d4a")
        ran = os.path.join(tempfile.mkdtemp(prefix="mc-test-ran-"), "ran")
        command = {"op": "bash", "command": "echo x > %s" % ran, "uuid": "sh1"}
        d.stopping = True
        with mock.patch.object(bridge.threading, "Thread") as thread:
            self.assertEqual(d.handle(dict(command)), {"ok": False, "error": bridge.GOING})
        self.assertEqual((thread.call_count, os.path.exists(ran), [e for e in tb.log_of(d) if e["d"].get("type") == "bash"]), (0, False, []))
        # One that is not ending runs it, as before.
        d.stopping = False
        self.assertEqual(d.handle(dict(command)), {"ok": True})
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells))
        self.assertEqual((os.path.exists(ran), tb.notes(d, "bash_done")[0]["code"]), (True, 0))


class WhoHoldsAConversation(unittest.TestCase):
    """Nothing is started beside a Claude Code that has the conversation open: one known
    by its program, `claude`. Any command line with "claude" somewhere before `--resume
    ID` counted, and the pane's own `ensure … --resume ID` is one (its file lies in
    my-claude): while a second pane with the same resume prop was at its ensure, the
    first found the conversation "open in a terminal"."""

    def process(self, *argv, **how):
        proc = tb.a_process(*argv, **how)
        self.addCleanup(proc.wait)
        self.addCleanup(proc.kill)
        return proc

    def session(self, name):
        return "sess-d6d3-%s-%d" % (name, os.getpid())

    def test_the_panes_own_short_command_for_that_conversation_holds_nothing(self):
        session = self.session("a")
        self.process("/home/someone/.local/state/my-claude/bridge_0123456789abcdef.py", "ensure", "another-pane", "--cwd", "/w/claude",
                     "--resume", session)
        # (Nor does whatever else names it: herdr-core's own command that opens the terminal.)
        self.process("run", "--name", "t", "--", "claude", "--resume", session)
        self.assertIsNone(bridge.holder_of(session))
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript(session, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        d = tb.a_daemon("d6d3a", cwd=cwd, resume=session)
        self.assertTrue(d.spawn(d.session_id))
        self.assertEqual((len(tb.alive(d)), tb.notes(d, "handed_off"), d.elsewhere), (1, [], None))

    def test_claude_code_is_known_as_the_program_or_as_the_script_an_interpreter_runs(self):
        session = self.session("b")
        self.assertIsNone(bridge.holder_of(session))
        terminal = self.process("claude", "--resume", session)
        self.assertEqual(os.path.basename(bridge.arguments_of(terminal.pid)[0]), "claude")
        self.assertEqual((bridge.holder_of(session) or (None,))[0], terminal.pid)
        terminal.kill()
        terminal.wait()
        self.assertIsNone(bridge.holder_of(session))
        # As npm installs it: node, and the script it is given.
        folder = tempfile.mkdtemp(prefix="mc-test-bin-")
        for name in ("claude", os.path.join("claude-code", "cli.js")):
            script = os.path.join(folder, name)
            os.makedirs(os.path.dirname(script), exist_ok=True)
            with open(script, "w") as f:
                f.write("import time\ntime.sleep(60)\n")
            other = self.session(name[-2:])
            run = self.process("--resume", other, script=script)
            self.assertEqual((bridge.holder_of(other) or (None,))[0], run.pid, name)

    def test_what_a_command_line_runs(self):
        for line, known in ((["claude", "--resume", "S"], True),
                            (["/home/someone/.local/bin/claude", "--allow-dangerously-skip-permissions", "--resume", "S"], True),
                            (["node", "/usr/local/bin/claude", "--resume", "S"], True),
                            (["node", "--no-warnings", "/usr/lib/node_modules/@anthropic-ai/claude-code/cli.js", "--resume", "S"], True),
                            (["python3", "-I", "-c", "import sys", "/home/someone/.local/state/my-claude/bridge_0123456789abcdef.py", "ensure"], False),
                            (["hc", "run", "--", "claude", "--resume", "S"], False),
                            (["/home/someone/claude/bin/vim", "--resume", "S"], False),
                            (["node", "/x/other/cli.js"], False),
                            ([], False)):
            self.assertEqual(bridge.runs_claude(line), known, line)


if __name__ == "__main__":
    unittest.main()
