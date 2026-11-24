"""Pass 23, the daemon's items.

23D1: nothing asked whether the daemon is ending between a "!" line's second look
(`woken`, on the line's own thread) and the start of its shell, and the daemon's end
listed the shells that run once. A stop in that moment: the shell was started behind the
list, nobody ended it, the end waited its whole SHELL_SAYS_S for the line's thread, the
slot's file said `shells: 1, shells_ended: true`, and the command ran on with no daemon
and no row's end. The look and the start are one step now, under a lock the end takes
its list under: either the line is told that it was not run (the sentence a line that
is not taken has: `not_run`), or its shell is in the list and is ended.

23D2: Claude Code's end was learned only where its output ends. One that died in a turn
while something else held that pipe (a child that took it along; a wrapper under
MY_CLAUDE_BIN could) said no end: the state stayed `running` and no `exit` line came,
for as long as the pipe was held. The daemon's own loop looks once a second: a Claude
Code that is over, whose reader still stands at the pipe and has taken no line for
LAST_WORDS_S, has its end said there, once, as the reader says it.

23D3: the log's reader (tail.py) took a line for a piece of an answer, or for the count
of the thinking's tokens, by those bytes ANYWHERE in it. A tool call whose input holds
the object {"type":"stream_event"}, a structured result that holds
{"subtype":"thinking_tokens"}: the line was left out of a snapshot and of `--past` as a
piece of a finished message is, and was there in a live read: the call's row showed
live and was gone when the pane opened again. A line is asked how it BEGINS, as `init`
is: the daemon writes what a line is first.

23T20 (the tests lens' find, in the same place as 23D1): the daemon's end waited for and
made to end a "!" line that ran only while its SHELL lived. A shell that died at the
word and a job in its group that did not (`trap '' TERM`): the row said "-15", the job
ran on, the file said `shells: 1, shells_ended: true`, and the next start said nothing.
A line that ran when the end began is told and made to end by its GROUP, whoever is
left in it; the slot's file is written of what is so afterwards; and what stays (a job
of another user's) is named in a row, as what a line left running is.
Run: timeout 200 python3 -m unittest discover -s test -p 'test_d23.py' -v
"""
import io
import json
import os
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stdout
from unittest import mock

import test_bridge as tb
import test_d21 as d21
from test_daemon9a import a_command_that_waits

bridge = tb.bridge
tail = tb.tail


class AStopAsALineBegins(d21.Jobs):
    """23D1, with a daemon whose `run` is on a thread of the test, and the order FORCED:
    the line's thread is held at a named place until the daemon's end has come as far
    as the test says."""

    def serves(self, slot):
        d = tb.a_daemon(slot)
        d.env["SHELL"] = "/bin/sh"
        d.at_return = []

        def run():
            d.run()
            d.at_return.append(self.kept(d))

        thread = threading.Thread(target=run, daemon=True)
        thread.start()
        self.addCleanup(thread.join, 20)
        self.addCleanup(d.ending.set)
        self.addCleanup(setattr, d, "stopping", True)
        self.assertTrue(tb.until(lambda: d.started and d.started[-1].asked("initialize"), 5))
        tb.answer_to(d, d.started[-1], "initialize", {})
        d.state, d.at_rest = "idle", True
        return d, thread

    def line(self, d, seconds=25):
        """A "!" line that writes its shell's number and then a mark, `seconds` later:
        the command, the two files."""
        pid, mark = os.path.join(d.cwd, "pid-line"), os.path.join(d.cwd, "MARK")
        return "echo $$ > %s; sleep %d; touch %s" % (pid, seconds, mark), pid, mark

    def mine(self, pidfile):
        """The shell the line started, if it started one: ended with the test."""
        if not tb.until(lambda: os.path.exists(pidfile) and os.path.getsize(pidfile) > 1, 0.5):
            return None
        with open(pidfile) as f:
            self.pids.append(int(f.read()))
        return self.pids[-1]

    def passed(self, d, name):
        """An event that is set once the daemon's own `name` has returned."""
        over = threading.Event()
        real = getattr(d, name)

        def step(*a, **k):
            try:
                return real(*a, **k)
            finally:
                over.set()

        setattr(d, name, step)
        return over

    def entered(self, d, name):
        """An event that is set when the daemon's own `name` is entered."""
        there = threading.Event()
        real = getattr(d, name)

        def step(*a, **k):
            there.set()
            return real(*a, **k)

        setattr(d, name, step)
        return there

    def test_a_stop_between_the_lines_look_and_its_shell(self):
        # The moment the finding names: the line's own thread has looked (`woken` said
        # yes), the stop comes, and the daemon's end takes its list of shells (it is
        # at `lines_say`, behind the list) before the line goes on.
        d, thread = self.serves("d23d1a")
        command, pidfile, mark = self.line(d)
        listed = self.entered(d, "lines_say")
        real = d.woken
        held = []

        def woken():
            refused = real()
            if threading.current_thread() in d.shells:  # (the line's thread: not the answer's)
                self.assertIsNone(refused)
                self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
                held.append(listed.wait(10))
            return refused

        d.woken = woken
        with mock.patch.object(bridge, "SHELL_SAYS_S", 20.0):
            self.assertEqual(d.handle({"op": "bash", "command": command, "uuid": "r1", "timeout": 60}), {"ok": True})
            began = time.time()
            thread.join(30)
            took = time.time() - began
        self.assertFalse(thread.is_alive())
        self.assertEqual(held, [True], "the daemon's end did not come to its list of shells")
        shell = self.mine(pidfile)
        self.assertIsNone(shell, "the line's shell was started behind the list of the shells to end")
        self.assertFalse(os.path.exists(mark))
        # The line's row: the sentence of a line that is not taken, and no row of a
        # command that runs (nothing began).
        self.assertEqual([note["text"] for note in tb.notes(d, "error") if "not run" in note["text"]],
                         ["`!%s` was not run: %s" % (command, bridge.GOING)])
        self.assertEqual([e["d"].get("type") for e in tb.log_of(d) if e["d"].get("type") in ("bash", "bash_done")], [])
        self.assertEqual(tb.kinds(d)[-1], "bridge_exit")
        # (Sent again it is a new line: the pane's next daemon runs it.)
        self.assertNotIn("r1", d.written)
        kept, = d.at_return
        self.assertEqual((kept["shells"], kept["jobs"], kept["stopping"], kept["shells_ended"]), (0, [], True, True))
        self.assertEqual((len(d.shell_procs), [line.is_alive() for line in d.shells]), (0, []))
        # The end waited for the line's word and no longer (its whole bound, 20 s here,
        # where the line's shell ran on).
        self.assertLess(took, 10.0)

    def test_a_stop_while_the_lines_row_is_written(self):
        # The reviewer's own forcing: the stop comes inside the writing of the line's
        # row, a moment before its shell is started. The row is written, so the
        # command runs: its shell is in the list by the time the end takes it, and is
        # ended as a line that runs is.
        d, thread = self.serves("d23d1b")
        command, pidfile, mark = self.line(d)
        put_down = self.passed(d, "put_down")
        real = d.log.append
        held = []

        def append(kind, data, *a, **k):
            at = real(kind, data, *a, **k)
            if kind == "u" and data.get("type") == "bash":
                self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
                held.append(put_down.wait(10))
                time.sleep(0.1)  # (the daemon's end is at its list of shells by now)
            return at

        d.log.append = append
        self.assertEqual(d.handle({"op": "bash", "command": command, "uuid": "r1", "timeout": 60}), {"ok": True})
        thread.join(30)
        self.assertFalse(thread.is_alive())
        self.assertEqual(held, [True])
        shell = self.mine(pidfile)
        self.assertTrue(shell is None or tb.until(lambda: not bridge.alive(shell), 3), "the line's shell runs on behind the daemon's end")
        self.assertFalse(os.path.exists(mark))
        self.assertEqual([e["d"].get("type") for e in tb.log_of(d) if e["d"].get("type") in ("bash", "bash_done", "bridge_exit")],
                         ["bash", "bash_done", "bridge_exit"])
        kept, = d.at_return
        self.assertEqual((kept["shells"], kept["jobs"], kept["stopping"], kept["shells_ended"]), (0, [], True, True))
        self.assertEqual((len(d.shell_procs), [line.is_alive() for line in d.shells]), (0, []))

    def test_a_start_that_does_not_come_back_does_not_hold_the_daemons_end(self):
        # (A shell's start may hang: its folder is on a mount that is gone.) The end
        # waits for the lock a moment, SHELL_ENDS_S, and goes on with the list it has.
        d, thread = self.serves("d23d1c")
        self.assertTrue(d.shell_starts.acquire(timeout=2))
        self.addCleanup(d.shell_starts.release)
        began = time.time()
        with mock.patch.object(bridge, "SHELL_ENDS_S", 0.3):
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            thread.join(20)
        self.assertFalse(thread.is_alive(), "the daemon's end waits for a line's start for good")
        self.assertLess(time.time() - began, 10.0)
        self.assertEqual(tb.kinds(d)[-1], "bridge_exit")

    def test_a_line_with_no_stop_near_it_runs_as_before(self):
        d, thread = self.serves("d23d1d")
        self.assertEqual(d.handle({"op": "bash", "command": "echo one; echo two >&2; exit 3", "uuid": "r1", "timeout": 20}), {"ok": True})
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done"), 10))
        self.assertTrue(tb.until(lambda: not d.shells, 5))
        rows = [(e["k"], e["d"]) for e in tb.log_of(d)
                if e["d"].get("type") in ("bash", "bash_done") or (e["d"].get("type") == "error" and "`!" in e["d"]["text"])]
        self.assertEqual([(k, row["type"]) for k, row in rows], [("u", "bash"), ("b", "bash_done")])
        (_, began), (_, done) = rows
        self.assertEqual(began, {"type": "bash", "uuid": "r1", "out": done["out"], "command": "echo one; echo two >&2; exit 3"})
        self.assertEqual((done["uuid"], done["stdout"], done["stderr"], done["code"]), ("r1", "one\n", "two\n", 3))
        self.assertIn("r1", d.written)
        # …and the same line sent again is known, and not run twice.
        self.assertEqual(d.handle({"op": "bash", "command": "echo one; echo two >&2; exit 3", "uuid": "r1", "timeout": 20}), {"ok": True, "again": True})
        # Two lines at once: each has its row and its end, and the second starts while
        # the first runs (the lock is held for the start alone): the first ends only
        # once the second ran. (It waits by the suite's own line: see test_tests12.)
        waits, gate = a_command_that_waits(self, 20)
        for uuid, command in (("s1", waits["command"]), ("s2", "touch %s; echo s2" % gate)):
            self.assertEqual(d.handle({"op": "bash", "command": command, "uuid": uuid, "timeout": 30}), {"ok": True})
            self.assertTrue(tb.until(lambda: any(e["d"].get("uuid") == uuid for e in tb.log_of(d) if e["d"].get("type") == "bash"), 10))
        self.assertTrue(tb.until(lambda: len(tb.notes(d, "bash_done")) == 3, 15), "the second line waited for the first")
        self.assertEqual(sorted((note["uuid"], note["stdout"], note["code"]) for note in tb.notes(d, "bash_done")[1:]),
                         [("s1", "", 0), ("s2", "s2\n", 0)])
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        thread.join(20)
        self.assertFalse(thread.is_alive())

    def test_the_end_waits_for_a_lines_closing_save(self):
        # (Not one of pass 23's items: d22's wait, found short by its own test under
        # load.) The line's thread has written its row's end, is counted no more, and
        # stands in its closing save: the daemon's end waits for it all the same,
        # else its process ends inside that save.
        d, thread = self.serves("d23d1e")
        _line, shell = self.runs(d)
        line, = list(d.shells)
        there, go = threading.Event(), threading.Event()
        self.addCleanup(go.set)
        real = d.save

        def save(*args, **more):
            if threading.current_thread() is line and tb.notes(d, "bash_done"):
                there.set()
                go.wait(40)
            return real(*args, **more)

        d.save = save
        with mock.patch.object(bridge, "SHELL_SAYS_S", 40.0):
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            self.assertTrue(there.wait(20), "the line's shell was not ended")
            self.assertNotIn(line, d.shells)
            thread.join(1.5)
            waited = thread.is_alive()
            go.set()
            thread.join(20)
        self.assertFalse(thread.is_alive())
        self.assertTrue(waited, "the daemon said its last word under a line that was still saving")
        self.assertTrue(tb.until(lambda: not line.is_alive(), 10))
        self.assertTrue(tb.until(lambda: not bridge.alive(shell), 3))
        self.assertEqual([kind for kind in tb.kinds(d) if kind in ("bash_done", "bridge_exit")], ["bash_done", "bridge_exit"])


def there(pid):
    """Whether a process runs: not one that is gone, and not one that has ended and
    is not collected (that one still takes a signal)."""
    try:
        with open("/proc/%d/stat" % pid) as f:
            return f.read().rsplit(")", 1)[1].split()[0] != "Z"
    except OSError:
        return bridge.alive(pid) if not os.path.isdir("/proc/self") else False


class ALineWhoseJobOutlivesItsShell(d21.Jobs):
    """23T20, with a daemon whose `run` is on a thread of the test (the lens' test, its
    three shapes, and what the fix has to hold besides)."""

    def ended(self, slot, body, during=None):
        """The line `body` (it writes the number of what is to be looked at into the
        file it is given) runs, and the daemon is stopped: the daemon, that number,
        the line, the rows from the line's on, and the slot's file as it stood where
        `run` returned. `during`: what is patched while the daemon ends, given the
        line's group."""
        d, thread = AStopAsALineBegins.serves(self, slot)
        pidfile = os.path.join(d.cwd, "pid-job")
        line = body % pidfile
        self.assertEqual(d.handle({"op": "bash", "command": line, "uuid": "r1", "timeout": 60}), {"ok": True})
        self.assertTrue(tb.until(lambda: os.path.exists(pidfile) and os.path.getsize(pidfile) > 1 and d.shell_procs, 10))
        with open(pidfile) as f:
            job = int(f.read())
        self.pids.append(job)
        group = list(d.shell_procs)[0].pid
        self.assertTrue(tb.until(lambda: self.kept(d).get("shells") == 1, 5))
        began = time.time()
        with (during(group) if during else mock.patch.object(bridge, "SHELL_ENDS_S", bridge.SHELL_ENDS_S)):
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            thread.join(30)
        d.took = time.time() - began
        self.assertFalse(thread.is_alive())
        log = tb.log_of(d)
        begun = [n for n, e in enumerate(log) if e["d"].get("type") == "bash"][0]
        rows = [(e["d"]["type"], e["d"].get("code") if e["d"]["type"] == "bash_done" else e["d"].get("text"))
                for e in log[begun:] if e["k"] == "b" and (e["d"].get("type") in ("bash_done", "bridge_exit") or "left" in e["d"])]
        kept, = d.at_return
        return d, job, line, rows, kept

    def all_ended(self, d, job, rows, kept, code):
        self.assertTrue(tb.until(lambda: not there(job), 3), "the line's job ran on past the daemon's end")
        self.assertEqual(rows, [("bash_done", code), ("bridge_exit", None)])
        self.assertEqual((kept["shells"], kept["jobs"], kept["stopping"], kept["shells_ended"]), (0, [], True, True))
        self.assertEqual(bridge.jobs_orphaned(kept), None)
        self.assertEqual((len(d.shell_procs), len(d.shells), d.left_running()), (0, 0, []))

    def test_a_job_in_the_foreground_of_a_list_that_does_not_heed_the_word(self):
        # (The lens' own test. `sh -c 'a'; b`: the line's shell stays the parent of `a`.)
        d, job, _line, rows, kept = self.ended("d23t20a", "sh -c 'trap \"\" TERM; echo $$ > %s; exec sleep 25'; echo over")
        self.all_ended(d, job, rows, kept, -signal.SIGTERM)

    def test_a_job_in_the_background_of_the_line_that_does_not_heed_the_word(self):
        d, job, _line, rows, kept = self.ended("d23t20b", "(trap '' TERM; exec sleep 25) & echo $! > %s; wait")
        self.all_ended(d, job, rows, kept, -signal.SIGTERM)

    def test_such_a_job_that_holds_none_of_the_lines_output(self):
        # (By its group, not by the output it holds: nothing reads on for this one.)
        d, job, _line, rows, kept = self.ended("d23t20c", "(trap '' TERM; exec sleep 25 > /dev/null 2>&1) & echo $! > %s; wait")
        self.all_ended(d, job, rows, kept, -signal.SIGTERM)

    def test_the_control_a_shell_that_does_not_heed_the_word_itself(self):
        d, job, _line, rows, kept = self.ended("d23t20d", "trap '' TERM; echo $$ > %s; sleep 25")
        self.all_ended(d, job, rows, kept, -signal.SIGKILL)

    def test_a_line_that_heeds_the_word_is_not_waited_for_longer(self):
        # The other control: all of the line ends at the word, and the end goes on
        # at once (the moment before it makes anybody end is 30 s here).
        d, job, _line, rows, kept = self.ended("d23t20e", "sleep 25 & echo $! > %s; wait",
                                               lambda _group: mock.patch.object(bridge, "SHELL_ENDS_S", 30.0))
        self.all_ended(d, job, rows, kept, -signal.SIGTERM)
        self.assertLess(d.took, 15.0, "waited for a group with nobody in it")

    def test_a_job_that_may_not_be_ended_is_said_to_stay(self):
        # The shell is the person's and dies at the word; what is left in its group
        # runs as another user (`!sudo -n server; echo over`): no signal reaches it.
        def during(group):
            real = os.killpg

            def killpg(to, sig):
                # (While the shell lives the group takes the word, the shell for all
                # of it; with the shell gone, nothing may be told to what is left.)
                if to == group and sig != signal.SIGTERM:
                    raise PermissionError(1, "Operation not permitted")
                return real(to, sig)

            return mock.patch.object(bridge.os, "killpg", killpg)

        d, job, line, rows, kept = self.ended("d23t20f", "(trap '' TERM; exec sleep 25) & echo $! > %s; wait", during)
        self.assertTrue(there(job))
        self.assertEqual(rows, [("bash_done", -signal.SIGTERM), ("error", "What `!%s` left running %s" % (line, d21.STAYED)), ("bridge_exit", None)])
        self.assertEqual([(note["left"], note.get("stayed")) for note in tb.notes(d, "error") if "left" in note], [(1, True)])
        # The file says what is so: one job, the line's, and that the end came to it.
        self.assertEqual((kept["shells"], kept["jobs"], kept["stopping"], kept["shells_ended"]), (1, [line], True, True))

    def test_a_line_that_ends_as_the_daemons_end_takes_its_list(self):
        # The line's shell is over and what it left running is not in the list of
        # those yet (the line's thread stands between the two), when the end takes
        # its lists: the job is in one of them all the same, and is ended and named.
        d, thread = AStopAsALineBegins.serves(self, "d23t20g")
        pidfile = os.path.join(d.cwd, "pid-job")
        line = "sleep 25 & echo $! > %s; echo started" % pidfile
        listed = AStopAsALineBegins.entered(self, d, "lines_say")
        real = bridge.apart
        held = []

        def apart(*a, **k):
            answer = real(*a, **k)
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            held.append(listed.wait(10))
            return answer

        with mock.patch.object(bridge, "apart", apart):
            self.assertEqual(d.handle({"op": "bash", "command": line, "uuid": "r1", "timeout": 60}), {"ok": True})
            thread.join(30)
        self.assertFalse(thread.is_alive())
        self.assertEqual(held, [True])
        with open(pidfile) as f:
            self.pids.append(int(f.read()))
        self.assertTrue(tb.until(lambda: not there(self.pids[-1]), 3), "what the line left running ran on past the daemon's end")
        kept, = d.at_return
        self.assertEqual((kept["shells"], kept["jobs"], kept["stopping"], kept["shells_ended"]), (0, [], True, True))
        self.assertEqual([note["text"] for note in tb.notes(d, "error") if "left" in note], ["What `!%s` left running %s" % (line, d21.ENDED)])
        self.assertEqual([(note["uuid"], note["code"], note["stdout"]) for note in tb.notes(d, "bash_done")], [("r1", 0, "started\n")])
        self.assertEqual(tb.kinds(d)[-1], "bridge_exit")


# A daemon in a process of its own, as a real one is: Linux hands it what its lines'
# shells leave behind (adopt_orphans: only a daemon whose `run` is on its process's
# first thread asks for that). Arguments: the mod folder, the folder, the slot, the
# stand-in's file, the moment before the end makes anybody end, the line (it is given
# the file its job's number goes into). It runs the line, stops, and says how long its
# end took.
A_DAEMON_THAT_ADOPTS = r"""
import json, os, subprocess, sys, threading, time
sys.path.insert(0, sys.argv[1])
import bridge
cwd, slot, standin, moment, body = sys.argv[2:7]
bridge.SHELL_ENDS_S = float(moment)
bridge.trust_folder(cwd)
d = bridge.Daemon(slot, {"cwd": cwd})
d.env, d.env_from = {"PATH": os.environ.get("PATH", ""), "SHELL": "/bin/sh", "CLAUDE_CONFIG_DIR": os.environ["CLAUDE_CONFIG_DIR"]}, "test"
d.note_branch = lambda: None
d.vouch = lambda folder, env: None
d.say = lambda text: None
d.report = lambda *a, **k: None
d.launch = lambda argv, env: subprocess.Popen([sys.executable, "-I", "-S", standin, os.path.join(cwd, "holder"), "stays"], stdin=subprocess.PIPE,
                                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0, start_new_session=True)
said = {}


def until(test, seconds):
    deadline = time.time() + seconds
    while not test() and time.time() < deadline:
        time.sleep(0.01)
    return test()


def drive():
    try:
        pidfile = os.path.join(cwd, "pid-job")
        assert until(lambda: os.path.exists(os.path.join(d.dir, "sock")) and d.up.is_set(), 20), "no start"
        assert d.handle({"op": "bash", "command": body % pidfile, "uuid": "r1", "timeout": 60}) == {"ok": True}
        assert until(lambda: os.path.exists(pidfile) and os.path.getsize(pidfile) > 1 and d.shell_procs, 10), "no line"
        said["adopts"] = d.adopts
        said["began"] = time.time()
        assert d.handle({"op": "stop"}) == {"ok": True}
    except BaseException as e:
        sys.stderr.write("drive: %r\n" % (e,))
        d.stopping = True


threading.Thread(target=drive, daemon=True).start()
d.run()
said["took"] = time.time() - said.pop("began")
print(json.dumps(said))
"""


class ADaemonThatIsHandedWhatALineLeaves(d21.Jobs):
    """23T20's other side: asked of its group, a line whose every process ended at the
    word must not count for as long as nobody collects them. Linux hands them to the
    daemon, and to nobody else: with a daemon in a process of its own."""

    def ended(self, slot, moment, body):
        """What the daemon's process said (whether it is handed what lines leave, how
        long its end took), and that the line's row ended at the word, its job is
        gone, and the slot's file says so."""
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        standin = os.path.join(cwd, "standin.py")
        with open(standin, "w") as f:
            f.write(STAND_IN)
        done = subprocess.run([sys.executable, "-c", A_DAEMON_THAT_ADOPTS, tb.MOD, cwd, slot, standin, str(moment), body], capture_output=True,
                              text=True, timeout=90, cwd=cwd, stdin=subprocess.DEVNULL)
        try:
            with open(os.path.join(cwd, "pid-job")) as f:
                self.pids.append(int(f.read()))
        except (OSError, ValueError):
            pass
        self.assertEqual((done.returncode, done.stderr[-2000:]), (0, ""))
        said = json.loads(done.stdout.strip().split("\n")[-1])
        self.assertEqual(said["adopts"], sys.platform.startswith("linux"))
        folder = bridge.slot_dir(slot)
        kept = bridge.read_json(os.path.join(folder, "meta.json"), {})
        self.assertEqual((kept["shells"], kept["jobs"], kept["stopping"], kept["shells_ended"]), (0, [], True, True))
        with open(os.path.join(folder, "events.jsonl"), encoding="utf-8") as f:
            lines = [json.loads(line) for line in f if line.strip()]
        self.assertEqual([(line["d"]["type"], line["d"].get("code")) for line in lines
                          if line["k"] == "b" and (line["d"].get("type") in ("bash_done", "bridge_exit") or "left" in line["d"])],
                         [("bash_done", -signal.SIGTERM), ("bridge_exit", None)])
        self.assertTrue(tb.until(lambda: not there(self.pids[-1]), 3), "the line's job ran on past the daemon's end")
        return said

    def test_a_line_that_ended_at_the_word_is_not_waited_for(self):
        said = self.ended("d23t20p", 12.0, "sleep 25 & sleep 25 & echo $! > %s; wait")
        self.assertLess(said["took"], 6.0, "the end waited its whole moment (12 s here) for a line whose processes had all ended")

    def test_a_job_that_does_not_heed_the_word_is_made_to_end_there_too(self):
        said = self.ended("d23t20q", 0.5, "(trap '' TERM; exec sleep 25) & echo $! > %s; wait")
        self.assertGreaterEqual(said["took"], 0.5)


# A stand-in Claude Code that is a process of its own (the tests' usual one is none: its
# "pipe" closes when the test says that it ended). It answers what it is asked; at the
# first message of the person it says `running` and then, by its second argument:
#   holds    starts a child that keeps its stdout and stderr (in a session of its own,
#            as a tool's child that outlives it), writes the child's number, and dies
#   dies     dies (a crash: exit 1 and no result)
#   says     writes 12 lines of an answer at once, and dies
STAND_IN = r"""
import json, os, subprocess, sys
pidfile, how = sys.argv[1], sys.argv[2]
for line in sys.stdin:
    m = json.loads(line)
    if m.get('type') == 'control_request':
        print(json.dumps({'type': 'control_response', 'response': {'subtype': 'success', 'request_id': m['request_id'], 'response': {}}}), flush=True)
        if m['request'].get('subtype') == 'interrupt':  # (told to stop, its turn ends, as Claude Code's does)
            print(json.dumps({'type': 'result', 'subtype': 'error_during_execution', 'is_error': True}), flush=True)
    elif m.get('type') == 'user':
        print(json.dumps({'type': 'system', 'subtype': 'session_state_changed', 'state': 'running'}), flush=True)
        if how == 'holds':
            child = subprocess.Popen(['sleep', '20'], stdin=subprocess.DEVNULL, start_new_session=True)
            with open(pidfile + '.tmp', 'w') as f:
                f.write(str(child.pid))
            os.rename(pidfile + '.tmp', pidfile)
        if how == 'says':
            for n in range(12):
                print(json.dumps({'type': 'system', 'subtype': 'status', 'status': 'word %d' % n}), flush=True)
        if how != 'stays':
            os._exit(1)
"""


class ClaudeCodeDiesWhileItsOutputIsHeld(unittest.TestCase):
    """23D2, with a daemon whose `run` is on a thread of the test and whose Claude Code
    is a real process."""

    def setUp(self):
        self.pids = []
        self.addCleanup(self.end_mine)

    def end_mine(self):
        # Only what this class started: the stand-ins (each its own group), and the
        # child of one by the number it wrote.
        for pid in self.pids:
            try:
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass

    def serves(self, slot, *hows):
        """A daemon at rest whose own loop runs, and whose Claude Code is the stand-in
        above: the first one started is of the first kind in `hows`, the next of the
        next (and of the last from there on)."""
        d = tb.a_daemon(slot)
        d.held_by_pid = os.path.join(d.cwd, "holder")
        script = os.path.join(d.cwd, "standin.py")
        with open(script, "w") as f:
            f.write(STAND_IN)
        d.launched = []

        def launch(argv, env):
            how = hows[min(len(d.launched), len(hows) - 1)]
            proc = subprocess.Popen([sys.executable, "-I", "-S", script, d.held_by_pid, how], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                    stderr=subprocess.PIPE, bufsize=0, start_new_session=True)
            self.pids.append(proc.pid)
            d.launched.append(proc)
            return proc

        d.launch = launch
        thread = threading.Thread(target=d.run, daemon=True)
        thread.start()
        self.addCleanup(thread.join, 20)
        self.addCleanup(d.ending.set)
        self.addCleanup(setattr, d, "stopping", True)
        self.assertTrue(tb.until(lambda: len(d.launched) == 1 and d.up.is_set() and tb.notes(d, "spawn"), 10))
        self.assertTrue(tb.until(lambda: d.state != "starting" or any(e["d"].get("type") == "control_response" for e in tb.log_of(d)), 10))
        return d, thread

    def exits(self, d):
        return [(note.get("code"), note.get("error")) for note in tb.notes(d, "exit")]

    def kept(self, d):
        return bridge.read_json(os.path.join(d.dir, "meta.json"), {})

    def holder(self, d):
        self.assertTrue(tb.until(lambda: os.path.exists(d.held_by_pid), 10))
        with open(d.held_by_pid) as f:
            self.pids.append(int(f.read()))
        return self.pids[-1]

    def test_its_end_is_said_all_the_same(self):
        d, thread = self.serves("d23d2a", "holds", "stays")
        self.assertEqual(d.handle({"op": "user", "text": "hello", "uuid": "m1"}).get("ok"), True)
        holder = self.holder(d)
        claude = d.launched[0]
        self.assertTrue(tb.until(lambda: claude.poll() is not None, 10))
        died = time.time()
        # Within LAST_WORDS_S and the loop's second (and what a loaded machine adds).
        self.assertTrue(tb.until(lambda: self.exits(d), bridge.LAST_WORDS_S + 6), "Claude Code is dead and the daemon says `%s`" % d.state)
        took = time.time() - died
        self.assertGreaterEqual(took, bridge.LAST_WORDS_S - 0.2, "said before its last words were waited for")
        self.assertEqual(self.exits(d), [(1, None)])
        self.assertTrue(tb.until(lambda: self.kept(d).get("state") == "exited", 3))
        self.assertEqual((d.state, d.exit, d.running()), ("exited", {"code": 1}, False))
        self.assertTrue(bridge.alive(holder), "the test's holder of the pipe is gone: nothing was held")
        self.assertTrue(d.reader.is_alive())
        status = d.handle({"op": "status"})["meta"]
        self.assertEqual((status["state"], status["exit"]), ("exited", {"code": 1}))
        # The next message wakes Claude Code, as after any end, and does not wait for
        # the last words of the one before a second time (30 s here).
        with mock.patch.object(bridge, "LAST_WORDS_S", 30.0):
            began = time.time()
            self.assertEqual(d.handle({"op": "user", "text": "are you there", "uuid": "m2"}).get("ok"), True)
            self.assertLess(time.time() - began, 15.0)
        self.assertEqual((len(d.launched), d.running()), (2, True))
        self.assertTrue(tb.until(lambda: d.state == "running", 5))
        # What holds the pipe lets go at last: the reader of the one that died ends,
        # and says no second end, of the Claude Code that runs now least of all.
        old = [t for t in threading.enumerate() if getattr(t, "_target", None) == d.read_stdout and t is not d.reader]
        os.kill(holder, signal.SIGKILL)
        self.assertTrue(tb.until(lambda: not any(t.is_alive() for t in old), 10))
        time.sleep(0.3)
        self.assertEqual(self.exits(d), [(1, None)])
        self.assertEqual((d.state, d.running()), ("running", True))
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        thread.join(25)
        self.assertFalse(thread.is_alive())

    def test_an_ordinary_end_is_said_once(self):
        # The order of every other end: the process is over, its output ends within
        # moments, the reader says `exit`. The look finds nothing to say.
        d, thread = self.serves("d23d2b", "dies")
        self.assertEqual(d.handle({"op": "user", "text": "hello", "uuid": "m1"}).get("ok"), True)
        self.assertTrue(tb.until(lambda: self.exits(d), 10))
        self.assertEqual(d.state, "exited")
        # (Three rounds of the look behind LAST_WORDS_S, which is made short for them.)
        with mock.patch.object(bridge, "LAST_WORDS_S", 0.5):
            time.sleep(3.5)
        self.assertEqual(self.exits(d), [(1, None)])
        self.assertEqual((d.state, d.exit, d.unheard), ("exited", {"code": 1}, None))
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        thread.join(20)
        self.assertFalse(thread.is_alive())
        self.assertEqual(self.exits(d), [(1, None)])

    def test_last_words_that_are_still_being_taken_are_not_cut_short(self):
        # A healthy end that is slow: Claude Code said much and died, and the daemon
        # takes long over each line (a slow disk), longer over all of them than
        # LAST_WORDS_S. The reader is no reader that stands at a held pipe: every line
        # is taken, and the end is said once, behind the last.
        d, thread = self.serves("d23d2c", "says")
        real = d.on_message
        taken = []

        def on_message(msg):
            if msg.get("subtype") == "status":
                time.sleep(0.25)
                taken.append((msg["status"], len(self.exits(d))))
            return real(msg)

        d.on_message = on_message
        # (Three seconds of taking them, and a look that would say the end within two
        # and a half of the process's own: LAST_WORDS_S, and two rounds of the loop.)
        with mock.patch.object(bridge, "LAST_WORDS_S", 0.5):
            self.assertEqual(d.handle({"op": "user", "text": "hello", "uuid": "m1"}).get("ok"), True)
            self.assertTrue(tb.until(lambda: self.exits(d), 15))
            time.sleep(2.5)
        self.assertEqual(taken, [("word %d" % n, 0) for n in range(12)])
        self.assertEqual(self.exits(d), [(1, None)])
        self.assertEqual(d.unheard, None)
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        thread.join(20)
        self.assertFalse(thread.is_alive())


def read(*argv):
    """What tail.py answers to these arguments: its header, and the lines it gives."""
    raw = io.BytesIO()
    out = io.TextIOWrapper(raw, encoding="utf-8", write_through=True)
    with redirect_stdout(out):
        tail.fast_tail(list(argv))
    head, _, body = raw.getvalue().partition(b"\n")
    return json.loads(head), [json.loads(line) for line in body.split(b"\n") if line]


PIECE = {"type": "stream_event"}
COUNT = {"type": "system", "subtype": "thinking_tokens"}


class ALineThatHoldsAPiecesWords(unittest.TestCase):
    """23D3: a log as the daemon writes it (bridge.Log), read the three ways a pane
    reads one: live (a plain read from a place), a snapshot (from the log's start),
    and `--past` (a snapshot from a place: a pane still on its way through a long
    log)."""

    def log(self, slot):
        """A finished message with its pieces and a count of its thinking; then calls
        and results that hold the two objects, and a text that holds their words;
        then one more finished message (a line is left out only before a message's
        end). The slot, and where its first line ends."""
        folder = bridge.slot_dir(slot)
        os.makedirs(folder, exist_ok=True)
        log = bridge.Log(os.path.join(folder, "events.jsonl"), os.path.join(folder, "blobs"))
        self.addCleanup(log.f.close)
        said = lambda d: log.append("c", dict(d, parent_tool_use_id=None))  # noqa: E731
        piece = lambda event: said({"type": "stream_event", "event": event})  # noqa: E731

        def message(text):
            piece({"type": "message_start", "message": {"id": "msg-" + text}})
            piece({"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}})
            piece({"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": text}})
            log.append("c", {"type": "system", "subtype": "thinking_tokens", "estimated_tokens": 7})
            piece({"type": "content_block_stop", "index": 0})
            piece({"type": "message_stop"})

        def call(name, given):
            said({"type": "assistant", "message": {"content": [{"type": "tool_use", "id": "t-" + name, "name": name, "input": given}]}})

        def result(name, structured):
            said({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "t-" + name, "content": "ok"}]},
                  "tool_use_result": structured})

        log.append("b", {"type": "bridge"})
        message("first")
        call("call-piece", PIECE)  # (the object itself: `"input":{"type":"stream_event"}`)
        call("call-piece-inside", {"event": PIECE, "n": 1})
        call("call-count", COUNT)
        call("call-count-inside", {"kind": COUNT})
        result("result-piece", PIECE)
        result("result-piece-inside", {"event": PIECE, "marker": "x"})
        result("result-count", COUNT)
        result("result-count-inside", {"kind": COUNT})
        said({"type": "assistant", "message": {"content": [{"type": "text", "text": 'the words "type":"stream_event" and "subtype":"thinking_tokens"'}]}})
        message("second")
        log.f.flush()
        with open(log.path, "rb") as f:
            return slot, len(f.readline())

    def three_ways(self, slot, first):
        (_, live), (snap_head, snap), (_, past) = (read(slot, str(first), "--wait", "0"), read(slot, "0", "--wait", "0"),
                                                   read(slot, str(first), "--wait", "0", "--past"))
        self.assertEqual(snap_head.get("snapshot"), True)
        self.assertEqual(snap[0]["d"], {"type": "bridge"})
        return live, snap[1:], past

    def test_calls_and_results_that_hold_the_two_objects_read_the_same_three_ways(self):
        live, snap, past = self.three_ways(*self.log("d23d3a"))
        named = lambda lines: [(d["message"]["content"][0].get("name") or d["message"]["content"][0].get("tool_use_id") or "text")  # noqa: E731
                               for d in (line["d"] for line in lines) if d["type"] in ("assistant", "user")]
        every = ["call-piece", "call-piece-inside", "call-count", "call-count-inside",
                 "t-result-piece", "t-result-piece-inside", "t-result-count", "t-result-count-inside", "text"]
        self.assertEqual(named(live), every)
        self.assertEqual(named(snap), every, "left out of a snapshot: the row is gone when the pane opens again")
        self.assertEqual(named(past), every, "left out of --past")
        # Line for line the same, but for what IS a piece or a count.
        whole = lambda lines: [line for line in lines if line["d"]["type"] not in ("stream_event", "system")]  # noqa: E731
        self.assertEqual(whole(snap), whole(live))
        self.assertEqual(whole(past), whole(live))
        self.assertEqual(past, snap)

    def test_what_is_a_piece_or_a_count_is_still_left_out(self):
        # The other half: a finished message's pieces, the ends of its blocks and the
        # counts under it are in a live read alone, as before.
        live, snap, past = self.three_ways(*self.log("d23d3b"))
        events = lambda lines: [line["d"]["event"]["type"] for line in lines if line["d"]["type"] == "stream_event"]  # noqa: E731
        counts = lambda lines: len([line for line in lines if line["d"].get("subtype") == "thinking_tokens"])  # noqa: E731
        self.assertEqual(events(live), ["message_start", "content_block_start", "content_block_delta", "content_block_stop", "message_stop"] * 2)
        self.assertEqual(counts(live), 2)
        for lines in (snap, past):
            self.assertEqual(events(lines), ["message_start", "content_block_start"] * 2)
            self.assertEqual(counts(lines), 0)

    def test_every_recorded_piece_and_count_begins_as_one(self):
        # What the rule stands on: in every recording here, a line that holds either
        # mark is a piece or a count and begins as the daemon writes one, within the
        # bytes the reader looks at. (A recording of another shape would keep all
        # its pieces in a snapshot: nothing lost, and nothing left out.)
        fixtures = os.path.join(tb.HERE, "..", "fixtures")
        found = {"piece": 0, "count": 0}
        for name in sorted(os.listdir(fixtures)):
            if not name.endswith(".jsonl"):
                continue
            with open(os.path.join(fixtures, name), "rb") as f:
                for n, line in enumerate(f, 1):
                    for what, mark, head in (("piece", b'"type":"stream_event"', tail.PIECE), ("count", b'"subtype":"thinking_tokens"', tail.COUNT)):
                        if mark in line:
                            self.assertIn(head, line[:tail.HEAD], "%s:%d" % (name, n))
                            found[what] += 1
        self.assertGreater(found["piece"], 1000)
        self.assertGreater(found["count"], 500)


if __name__ == "__main__":
    unittest.main()
