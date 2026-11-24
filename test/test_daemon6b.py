"""The daemon after the fourth pass, its processes and starts: who may call a pane's
socket when several panes run on one machine, what a daemon that is ending still does,
who holds a conversation, a conversation looked up before the shell was asked, a folder's
trust told once, and the daemon's words.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import json
import operator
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
        Claude Code as a daemon starts it. Counted as from_claude counts them: not a
        parent that this process has itself. The suite may run below a real pane's
        daemon (a Claude Code in a pane ran it), and that daemon has what its
        descendants leave behind handed to itself: the caller that was left is its
        child, and it was counted as one daemon more than the test started."""
        own = bridge.parents_of(os.getpid()) or []
        lines = [bridge.arguments_of(pid) for pid in bridge.parents_of(bridge.peer_pid(conn)) if pid not in own]
        return sum(bridge.pane_daemon(line) for line in lines), sum(bridge.headless(line) for line in lines)

    def test_a_command_of_another_panes_claude_code_is_refused(self):
        conn = self.caller(starts(starts(calls(self.path), *CLAUDE_CODE), *A_DAEMON))
        self.assertEqual(self.known(conn), (1, 1))
        self.assertTrue(self.d.from_claude(conn))

    def test_what_another_panes_daemon_ran_itself_is_refused(self):
        # Its "!" command: how a command that got past one pane's check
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


# A pane's daemon above whatever it is given to run, as the suite has one above it when
# a Claude Code in a pane runs it: known by its command line (bridge.pane_daemon), and
# handed what its descendants leave behind.
A_DAEMON_ABOVE = r"""
import ctypes, subprocess, sys
assert ctypes.CDLL(None, use_errno=True).prctl(36, 1, 0, 0, 0) == 0
sys.exit(subprocess.run(sys.argv[3:]).returncode)
"""


@unittest.skipUnless(sys.platform.startswith("linux"), "only Linux hands a daemon what its descendants leave behind")
class TheSuiteBelowAPanesDaemon(unittest.TestCase):
    def test_who_is_calling_from_another_pane_counts_what_it_started_and_no_more(self):
        folder = tempfile.mkdtemp(prefix="mc-test-above-")
        daemon = os.path.join(folder, "bridge_0123456789abcdef.py")
        with open(daemon, "w") as f:
            f.write(A_DAEMON_ABOVE)
        self.assertTrue(bridge.pane_daemon([sys.executable, daemon, "serve", "above"]))
        done = subprocess.run([sys.executable, daemon, "serve", "above", sys.executable, "-m", "unittest", "test_daemon6b.WhoIsCallingFromAnotherPane"],
                              cwd=os.path.dirname(os.path.abspath(__file__)), capture_output=True, text=True, timeout=120, stdin=subprocess.DEVNULL)
        self.assertEqual((done.returncode, done.stderr.strip().split("\n")[-1]), (0, "OK"), done.stderr[-3000:])
        self.assertIn("Ran 4 tests", done.stderr)


FAR = 90000000  # above every number a process can have (see TheFamilyRule.refused)


class TheFamilyRule(unittest.TestCase):
    """Who is refused, told from the parents alone (the processes are made up): a pane's
    daemon or a Claude Code as a daemon starts it among the caller's parents, unless
    this daemon has that parent itself."""

    LINES = {
        10: ["/somewhere/bin/herdr-core", "serve"],
        20: ["python3", "-I", *A_DAEMON],  # another pane's daemon
        21: ["/somewhere/bin/claude", *CLAUDE_CODE],  # its Claude Code
        22: ["/bin/zsh", "-c", "python3 send.py"],
        30: ["python3", "-I", "/somewhere/my-claude/bridge_0123456789abcdef.py", "serve", "an-outer-pane"],
        31: ["/somewhere/bin/claude", *CLAUDE_CODE],  # the outer pane's Claude Code
        # What no pane started (5S1): a Claude Code in a terminal with the shell and the
        # herdr-core that hold it; Claude Code's own background host, and one it hosts
        # (started by its file, a version's number); ssh's server; the app.
        40: ["claude", "--resume", "a-conversation"],
        41: ["/bin/zsh", "-l"],
        11: ["/somewhere/bin/herdr-core", "hold", "--socket", "/run/herdr-core/x.sock"],
        12: ["/somewhere/bin/herdr-core", "hold", "--socket", "/run/herdr-core/a-sandbox.sock"],
        50: ["/somewhere/bin/claude", "daemon", "run", "--origin", "transient"],
        51: ["claude", "bg-pty-host", "--bg-pty-host", "/tmp/x.sock", "200", "58", "--", "/somewhere/share/claude/versions/2.1.328"],
        52: ["/somewhere/share/claude/versions/2.1.328", "--session-id", "a-conversation"],
        60: ["sshd-session: someone@pts/3"],
        70: ["/somewhere/herdr-app/herdr-app"],
    }

    def refused(self, callers, own, ps=False):
        """Whether a caller with these parents is refused by a daemon with those. `ps`:
        on a machine without /proc, where one `ps` says every process's parent."""
        # The made-up processes have numbers no process has (all but the first of all,
        # which every chain ends at): the test's own process is in the table under its
        # real number, and where that was one of theirs (22, 500: under a sandbox a
        # command's processes are numbered from 1) it took that one's place.
        far = lambda pid: pid if pid == 1 else FAR + pid  # noqa: E731
        callers, own = [far(pid) for pid in callers], [far(pid) for pid in own]
        table = {far(500): callers[0], os.getpid(): own[0]}
        for chain in (callers, own):
            table.update(zip(chain, chain[1:]))
        real = os.path.exists

        def parents():
            self.asked.append("ps")
            return dict(table)

        with mock.patch.object(bridge, "peer_pid", lambda conn: far(500)), mock.patch.object(bridge, "peer_handle", lambda conn: None), \
                mock.patch.object(bridge, "arguments_of", lambda pid, unknown=(): list(self.LINES.get(pid - FAR, []))), \
                mock.patch.object(bridge, "parent_pid", table.get), mock.patch.object(bridge, "ps_parents", parents), \
                mock.patch.object(bridge.os.path, "exists", lambda path: (not ps) if path == "/proc/self/stat" else real(path)):
            return self.d.from_claude(None)

    def setUp(self):
        self.asked = []
        self.d = tb.a_daemon("d6s4r-%d" % os.getpid())
        self.addCleanup(self.d.lock.close)

    def test_who_is_refused(self):
        for callers, own, refused, why in (
                ([10, 1], [10, 1], False, "the pane's own sender"),
                ([22, 10, 1], [10, 1], False, "the same through a shell"),
                ([20, 10, 1], [10, 1], True, 'a "!" command of another pane'),
                ([22, 21, 20, 10, 1], [10, 1], True, "a command of another pane's Claude Code"),
                ([22, 21, 1], [10, 1], True, "a command of a Claude Code whose daemon is gone"),
                ([10, 30, 1], [10, 30, 1], False, "a sender of a Herdr that was started from inside a pane"),
                ([22, 31, 30, 1], [10, 30, 1], True, "a command of the Claude Code of that outer pane"),
                ([22, 20, 10, 30, 1], [10, 30, 1], True, "what another pane of that inner Herdr ran"),
                ([22, 31, 30, 1], [22, 31, 30, 1], False, "a daemon that the outer Claude Code runs itself, asked by it"),
                # Any other Claude Code on the machine (5S1): a command that an injected
                # instruction steers there could answer a pane's cards. Only as near as
                # the first program the person's own commands come through (the app,
                # herdr-core, ssh's server): what those run is the pane's senders, also
                # in an app that a Claude Code started.
                ([22, 40, 41, 11, 1], [11, 1], True, "a command of a Claude Code in a terminal"),
                ([40, 41, 11, 1], [11, 1], True, "that Claude Code's own call"),
                ([22, 52, 51, 50, 1], [11, 1], True, "a command of a Claude Code that Claude Code's background host runs"),
                ([22, 50, 1], [11, 1], True, "a command of that host itself"),
                ([22, 40, 60, 1], [11, 1], True, "a command of a Claude Code that was started over ssh"),
                ([22, 10, 40, 41, 11, 1], [12, 40, 41, 11, 1], False, "a sender of an app that a Claude Code in a terminal started"),
                ([22, 10, 40, 41, 11, 1], [11, 1], False, "what herdr-core ran, whatever started herdr-core (tools/b from a Claude Code)"),
                ([22, 70, 40, 41, 11, 1], [11, 1], False, "a sender of a pane on the app's own machine, the app started by a Claude Code"),
                ([22, 60, 40, 41, 11, 1], [11, 1], False, "what came over ssh"),
                ([22, 10, 41, 40, 1], [11, 1], False, "what herdr-core ran, with a shell between herdr-core and the Claude Code above it"),
                ([22, 40, 41, 10, 31, 30, 1], [10, 31, 30, 1], True, "a Claude Code in a terminal of an app that a pane's Claude Code started"),
                ([23, 40, 41, 11, 1], [22, 40, 41, 11, 1], False, "a daemon that a Claude Code in a terminal runs itself (a test's), asked by it")):
            self.assertEqual(self.refused(callers, own), refused, why)
            self.assertEqual(self.refused(callers, own, ps=True), refused, why + " (ps)")
        # Where `ps` is asked for the parents, it is asked once for a caller.
        self.asked.clear()
        self.refused([22, 21, 20, 10, 1], [10, 1], ps=True)
        self.assertEqual(self.asked, ["ps"])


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


class TheYesIsToldOncePerDaemon(unittest.TestCase):
    """The folder's trust is told to Claude Code in a start of its own (see vouch). Where
    Claude Code does not keep it, or does not answer, that start is not made again by
    the same daemon: it was one more Claude Code, and up to twenty seconds, at every
    wake and every /clear. The conversation's own start is told, as before."""

    def told(self, d):
        """The starts that were for the trust alone."""
        return [c for c in d.started if "--strict-mcp-config" in c.argv]

    def test_a_record_that_was_not_kept_is_not_tried_again(self):
        class Forgets(tb.Records):
            keeps = False

        d = tb.asked_first("d6d6a", Forgets)
        here = os.path.realpath(d.cwd)
        d.spawn(None)
        d.handle({"op": "trust", "cwd": d.cwd})
        self.assertEqual((len(self.told(d)), len(d.started)), (1, 2))
        for _ in range(2):  # /clear, twice
            self.assertTrue(d.handle({"op": "restart", "resume": False})["ok"])
        self.assertEqual((len(self.told(d)), len(d.started)), (1, 4))
        self.assertEqual(tb.hello(d.started[-1]).get("workspaceTrust"), {"accepted": True, "directory": here})
        self.assertEqual(len(tb.notes(d, "error")), 1)  # "did not keep", once

    def test_no_answer_is_not_waited_for_again(self):
        class Silent(tb.Records):
            answers = False

        d = tb.asked_first("d6d6b", Silent)
        here = os.path.realpath(d.cwd)
        d.spawn(None)
        with mock.patch.object(bridge, "VOUCH_S", 0.05):
            d.handle({"op": "trust", "cwd": d.cwd})
            self.assertTrue(d.handle({"op": "restart", "resume": False})["ok"])
        self.assertEqual((len(self.told(d)), len(d.started)), (1, 3))
        self.assertEqual(tb.hello(d.started[-1]).get("workspaceTrust"), {"accepted": True, "directory": here})

    def test_the_daemon_that_comes_next_tries_once_more(self):
        class Forgets(tb.Records):
            keeps = False

        d = tb.asked_first("d6d6c", Forgets)
        d.spawn(None)
        d.handle({"op": "trust", "cwd": d.cwd})
        d.lock.close()
        again = tb.asked_first(tb.a_daemon("d6d6c", cwd=d.cwd, trusted=False), Forgets)
        again.env = dict(again.env, CLAUDE_CONFIG_DIR=d.env["CLAUDE_CONFIG_DIR"])
        again.spawn(None)
        self.assertEqual((len(self.told(again)), len(again.started)), (1, 2))


class WhatElseHasTheConversation(unittest.TestCase):
    """A conversation that a Claude Code no terminal shows still works on (another slot's
    daemon did not end it, or was killed over it): nothing is started beside it, and
    the person is told what to do about it. It did not go to a terminal."""

    def test_the_words_say_how_to_end_it_and_the_slot_does_not_say_terminal(self):
        session = "sess-d6w10-%d" % os.getpid()
        other = tb.a_process(*tb.CLAUDES, "--resume", session)
        self.addCleanup(other.wait)
        self.addCleanup(other.kill)
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript(session, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        d = tb.a_daemon("d6w10", cwd=cwd, resume=session)
        self.assertIs(d.spawn(d.session_id), False)
        words = ("another Claude Code (pid %d on Claude's machine) still works on this conversation: "
                 "`kill %d` there, then send that again" % (other.pid, other.pid))
        self.assertEqual((d.started, d.elsewhere, [n["text"] for n in tb.notes(d, "error")]), ([], words, [words]))
        self.assertEqual(d.handle({"op": "user", "text": "hello", "uuid": "m1"}), {"ok": False, "error": words})
        # The pane takes "terminal" for "went on in a terminal", and says so.
        self.assertEqual((d.meta()["handed_off"], tb.notes(d, "handed_off")), ("another Claude Code", []))
        # A terminal's is said as before.
        other.kill()
        other.wait()
        terminal = tb.a_process("claude", "--resume", session)
        self.addCleanup(terminal.wait)
        self.addCleanup(terminal.kill)
        self.assertFalse(d.handle({"op": "user", "text": "hello", "uuid": "m1"})["ok"])
        self.assertEqual((d.meta()["handed_off"], len(tb.notes(d, "handed_off"))), ("terminal", 1))
        # Once nobody has it, the slot says nothing of the kind.
        terminal.kill()
        terminal.wait()
        self.assertTrue(d.handle({"op": "user", "text": "hello", "uuid": "m1"})["ok"])
        self.assertIsNone(d.meta()["handed_off"])


class AMessageTheDaemonCouldNotRead(unittest.TestCase):
    def test_it_is_said_in_plain_words_and_the_next_one_is_read(self):
        d, claude = tb.running("d6w7")
        real, seen = d.on_message, []

        def reads(message):
            if message.get("type") == "odd":
                raise ValueError("no such thing")
            seen.append(message)
            return real(message)

        d.on_message = reads
        claude.says({"type": "odd"})
        claude.says({"type": "system", "subtype": "status", "status": None})
        self.assertTrue(tb.until(lambda: seen))
        self.assertEqual([n["text"] for n in tb.notes(d, "error")],
                         ["a message from Claude Code could not be read (ValueError('no such thing')); the rest goes on"])


class ShellThatNamesAFolder(tb.Shell):
    """The person's shell, whose start-up says where Claude Code keeps its files
    (CLAUDE_CONFIG_DIR is set nowhere else): it answers when the test lets it."""

    def __init__(self, config):
        super().__init__()
        self.config = config
        self.times = 0

    def login_env(self, timeout=15):
        self.times += 1
        self.asked.set()
        self.go.wait(20)
        return {"PATH": os.environ.get("PATH", ""), "CLAUDE_CONFIG_DIR": self.config, "MC_SHELL_SAYS": "the shell's"}, "a test's shell"


def kept_in(config, session, cwd):
    """A conversation of that folder where a Claude Code with that config folder keeps it."""
    folder = os.path.join(bridge.projects_root({"CLAUDE_CONFIG_DIR": config}), bridge.project_slug(cwd))
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, session + ".jsonl"), "w") as f:
        for e in (tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1"), tb.said_by("user", "u2", "a1")):
            f.write(json.dumps(e) + "\n")


def starting(case, slot, **opts):
    """A daemon whose first start is under way: the shell has been asked, and has not
    answered. A conversation "sess-<slot>" is kept where that shell says."""
    config = tempfile.mkdtemp(prefix="mc-test-config-")
    cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
    kept_in(config, "sess-" + slot, cwd)
    d = tb.a_daemon(slot, cwd=cwd, **opts)
    d.env = None
    shell = ShellThatNamesAFolder(config)
    case.addCleanup(shell.__exit__)
    shell.__enter__()
    first = tb.apart(lambda: d.spawn(d.session_id))
    case.addCleanup(first)
    case.assertTrue(shell.asked.wait(10))
    return d, shell


class TheShellIsAskedBeforeAnythingIsLookedUp(unittest.TestCase):
    """Where Claude Code keeps its conversations is the shell's to say, and the first
    start asks the shell, which takes seconds. A command that came meanwhile looked the
    conversation up in the daemon's own environment: "/resume" in a pane that slept said
    "there is no conversation…", a rewind "that message is not in the file yet"."""

    def asleep(self, slot, **opts):
        return starting(self, slot, **opts)

    def test_a_conversation_to_go_on_with_is_found_once_the_shell_has_answered(self):
        d, shell = self.asleep("d6d5a")
        asked = tb.apart(lambda: d.handle({"op": "restart", "resume": "sess-d6d5a", "reason": "resume"}),
                         lambda: d.handle({"op": "restart", "resume": "sess-nowhere", "reason": "resume"}))
        shell.go.set()
        found, missing = asked()
        self.assertEqual((found["ok"], d.session_id, shell.times), (True, "sess-d6d5a", 1))
        self.assertEqual(missing, {"ok": False, "error": "there is no conversation sess-nowhere on Claude's machine: nothing was changed"})
        self.assertEqual(tb.flag(d.started[-1].argv, "--resume"), "sess-d6d5a")

    def test_a_rewind_finds_the_message_once_the_shell_has_answered(self):
        d, shell = self.asleep("d6d5b", resume="sess-d6d5b")
        asked = tb.apart(lambda: d.handle({"op": "rewind", "uuid": "u2", "conversation": True}))
        shell.go.set()
        self.assertEqual(asked(), [{"ok": True, "text": "t"}])
        self.assertEqual((tb.notes(d, "reset")[-1]["at"], shell.times), ("a1", 1))

    def test_the_slots_state_is_said_at_once_all_the_same(self):
        # (`status` is asked by every pane that connects, and by `ensure`, which takes a
        # daemon that does not answer for hung.)
        d, shell = self.asleep("d6d5c", env={"MC_PANE_SAYS": "the pane's"})
        meta = d.handle({"op": "status"})["meta"]
        self.assertEqual((meta["slot"], shell.go.is_set(), shell.times), ("d6d5c", False, 1))
        shell.go.set()
        self.assertTrue(d.up.wait(10))
        self.assertEqual(d.meta()["config_dir"], shell.config)


def shell_says(**more):
    """bridge.login_env as a shell that answers at once, with these besides."""
    env = dict({"PATH": os.environ.get("PATH", ""), "CLAUDE_CONFIG_DIR": tb.CLAUDE_HOME, "MC_SHELL_SAYS": "the shell's"}, **more)
    return mock.patch.object(bridge, "login_env", lambda timeout=15: (dict(env), "a test's shell"))


class TheEnvironmentClaudeCodeRunsIn(unittest.TestCase):
    """The person's shell's, asked once by whoever needs it first; what the daemon runs
    for the conversation runs in it (test_rest4.py: WhatRunsBesideClaudeCode)."""

    def test_claude_code_is_looked_for_where_the_shell_would_find_it(self):
        folder = tempfile.mkdtemp(prefix="mc-test-bin-")
        claude = os.path.join(folder, "claude")
        with open(claude, "w") as f:
            f.write("#!/bin/sh\n")
        os.chmod(claude, 0o755)
        d = tb.asked_first("d6h5a")
        d.env = dict(d.env, PATH=folder)
        with mock.patch.dict(os.environ, {"PATH": "/nowhere"}):
            os.environ.pop("MY_CLAUDE_BIN", None)
            self.assertEqual(d.argv(None)[0], claude)
            d.spawn(None)
            d.handle({"op": "trust", "cwd": d.cwd})
        # The start that tells of the folder's trust, and the conversation's own.
        told, conversation = d.started
        self.assertEqual((told.argv[0], conversation.argv[0], tb.notes(d, "spawn")[-1]["claude"]), (claude, claude, claude))

    def test_a_path_the_panes_options_name_is_where_claude_code_is_looked_for(self):
        # (It runs with that PATH: found as a shell with that environment would find it.)
        folder = tempfile.mkdtemp(prefix="mc-test-bin-")
        claude = os.path.join(folder, "claude")
        with open(claude, "w") as f:
            f.write("#!/bin/sh\n")
        os.chmod(claude, 0o755)
        d = tb.a_daemon("d6h5g", env={"PATH": folder})
        with mock.patch.dict(os.environ):
            os.environ.pop("MY_CLAUDE_BIN", None)
            self.assertEqual(d.argv(None)[0], claude)

    def test_claude_code_itself_gets_what_the_shell_says_and_what_the_panes_options_name(self):
        d = tb.a_daemon("d6h5e", env={"MC_PANE_SAYS": "the pane's"})
        d.env = dict(d.env, MC_SHELL_SAYS="the shell's")
        given, launch = [], d.launch
        d.launch = lambda argv, env: given.append(env) or launch(argv, env)
        d.spawn(None)
        self.assertEqual([given[-1].get(k) for k in ("MC_PANE_SAYS", "MC_SHELL_SAYS")], ["the pane's", "the shell's"])

    def test_the_log_says_where_the_environment_came_from(self):
        d = tb.a_daemon("d6h5b")
        d.env = None
        with shell_says():
            d.spawn(None)
        self.assertEqual((tb.notes(d, "spawn")[-1]["env_from"], d.env_from, d.env["MC_SHELL_SAYS"]), ("a test's shell",) * 2 + ("the shell's",))

    def test_what_comes_while_the_first_start_asks_the_shell_runs_in_the_shells_environment_too(self):
        # A "!" command, sent the moment the socket is there.
        d, shell = starting(self, "d6h5c")
        early = tb.apart(lambda: d.run_shell({"command": 'printf %s "$MC_SHELL_SAYS"', "uuid": "sh1"}))
        self.assertFalse(tb.until(lambda: tb.notes(d, "bash_done"), 0.2))  # it waits for it
        shell.go.set()
        early()
        self.assertEqual(tb.notes(d, "bash_done")[-1]["stdout"], "the shell's")
        self.assertEqual(shell.times, 1)  # asked once, for both

    def test_a_conversation_looked_up_before_any_start_asks_the_shell_itself(self):
        d = tb.a_daemon("d6h5d")
        d.env = None
        with shell_says():
            d.transcript("sess-d6h5d")
        self.assertEqual((d.env_from, d.env["MC_SHELL_SAYS"]), ("a test's shell", "the shell's"))


class WhatTheDaemonKnowsOfOneProcess(unittest.TestCase):
    """What the daemon knows of a Claude Code process is as new at every start: nothing
    of the process before is taken for the next one's."""

    # Each with something a process before could have left in it.
    LEFT = {"capabilities": ("interrupt_send_now_v1",), "pending": {"q1": "can_use_tool"}, "defaulted": "auto", "exit": {"code": 1},
            "branch": "main", "background": 2, "wakes.until": {"loop": 4102444800000}, "wakes.calls": {"toolu_1": "CronCreate"}, "cost": 1.5, "compacted": True,
            "asked": {"q1": {"command": "ls"}}, "elsewhere": "in a terminal",
            "held_by": "terminal", "at_rest": True, "tells_state": True, "topics": [("u1", {"type": "x"}, 1)], "said_since_model": True,
            "state": "requires_action"}

    @staticmethod
    def field(d, name):
        """A field of the daemon's by its name (`wakes.until`: one of what it wakes for)."""
        return operator.attrgetter(name)(d)

    def started(self, d, resume=None):
        """What the daemon held at the moment it started the next Claude Code."""
        held, launch = {}, d.launch

        def at_launch(argv, env):
            held.update({name: self.field(d, name) for name in self.LEFT}, sent=dict(d.sent), up=d.up.is_set(), fresh=d.fresh)
            return launch(argv, env)

        d.launch = at_launch
        d.spawn(resume)
        d.launch = launch
        return held

    def test_a_daemon_that_was_just_made_knows_nothing_of_any(self):
        d = tb.a_daemon("d6h8a")
        self.assertEqual({name: self.field(d, name) for name in self.LEFT},
                         dict({name: None for name in ("defaulted", "exit", "branch", "elsewhere", "held_by")}, capabilities=(), pending={},
                              background=0, cost=0.0, compacted=False, asked={}, at_rest=False, tells_state=False, topics=[], said_since_model=False,
                              state="starting", **{"wakes.until": {}, "wakes.calls": {}}))
        self.assertEqual((d.spawns, d.sent, d.up.is_set(), d.fresh), (0, {}, False, False))

    def test_every_start_begins_as_a_daemon_that_was_just_made(self):
        new = tb.a_daemon("d6h8b")
        d = tb.a_daemon("d6h8c")
        for name, value in self.LEFT.items():
            whose, _, last = name.rpartition(".")
            setattr(self.field(d, whose) if whose else d, last, value)
        d.up.set()
        waiting = bridge.Sent(None, False)  # a request the process before never answered, and somebody waits for
        d.sent = {"mc-0-1": waiting}
        held = self.started(d)
        self.assertEqual({name: held[name] for name in self.LEFT}, {name: self.field(new, name) for name in self.LEFT})
        self.assertEqual((held["sent"], waiting.answered.is_set(), held["up"], held["fresh"]), ({}, True, False, True))
        # The requests it is sent are named for it: the second Claude Code's, mc-2-….
        self.assertEqual((d.spawns, d.started[-1].asked("initialize")[0]["request_id"][:5]), (1, "mc-1-"))
        d.handle({"op": "restart", "resume": False})
        self.assertEqual((d.spawns, d.started[-1].asked("initialize")[0]["request_id"][:5]), (2, "mc-2-"))

    def test_a_conversation_picked_up_again_is_not_new_to_the_pane(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-d6h8d", cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        d = tb.a_daemon("d6h8d", cwd=cwd, resume="sess-d6h8d")
        self.assertEqual(self.started(d, "sess-d6h8d")["fresh"], False)


class ACommandOfThePersonWhileClaudeCodeStarts(unittest.TestCase):
    """A "!" line sent to a pane that sleeps wakes its daemon and reaches it while Claude
    Code is being started. (Seen in the sandbox: "!echo" typed right after /exit stood
    above the conversation, which the new daemon read back after it.)"""

    def test_its_row_stands_after_the_conversation_that_is_read_back(self):
        d, shell = starting(self, "d6sh", resume="sess-d6sh")
        early = tb.apart(lambda: d.run_shell({"command": "echo now", "uuid": "sh1"}))
        self.assertFalse(tb.until(lambda: [e for e in tb.log_of(d) if e["d"].get("type") == "bash"], 0.2))
        shell.go.set()
        early()
        order = [e["d"]["type"] for e in tb.log_of(d) if e["d"].get("type") in ("history_end", "spawn", "bash", "bash_done")]
        self.assertEqual(order, ["history_end", "spawn", "bash", "bash_done"])
        # Claude Code, which runs by then, is told of it.
        self.assertTrue(tb.until(lambda: [m for m in d.started[-1].got if "<bash-stdout>now" in str(m)]))
        self.assertEqual(tb.notes(d, "error"), [])


if __name__ == "__main__":
    unittest.main()
