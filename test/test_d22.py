"""Pass 22, the daemon's items.

22D1: a daemon that ended under a "!" line that RAN said its last word as soon as the
line's shell was dead: the line's own thread had not written its row's end (`bash_done`)
yet, and what it wrote behind the last word is dropped: /exit during `!make`, and the
row read "The pane's helper stopped before this command ended". And that thread was
ended with the process inside its closing save: an empty `meta.json.<pid>.<thread>.tmp`
stayed in the slot. The daemon's end waits for the threads of the lines whose shell it
ended (one bound for all of them, SHELL_SAYS_S), and says `shells_ended` and its last
word behind that.

22D2, the far side's half (the pane's: d22-held.test.mjs): the pane's clock asks
`ensure --replace` through a turn while it knows the older daemon as held by a job. Over
a daemon whose Claude Code is in a turn that asking replaces and signals nothing.

22D3: a group that refuses a signal (EPERM) was read as another user's at once. One
whose members have all ended and are not collected yet may answer the same way for a
moment (said of macOS, not checked: nobody here can run one): its job had ended, and the
row said "could not be ended … it runs as another user". Such a group is looked at once
more, a moment later, before it is counted so.
Run: timeout 200 python3 -m unittest discover -s test -p 'test_d22.py' -v
"""
import json
import os
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb
import test_d21 as d21

bridge = tb.bridge


class ALineThatRunsWhenTheDaemonEnds(d21.Jobs):
    """22D1, with a daemon whose `run` is on a thread of the test."""

    def serves(self, slot):
        """A daemon at rest whose own loop runs: the daemon, the thread of its `run`,
        and what stood at the moment `run` returned (as its process would end there):
        whether the threads in `lines` still lived, and the slot's file."""
        d = tb.a_daemon(slot)
        d.env["SHELL"] = "/bin/sh"
        d.lines, d.at_return = [], []

        def run():
            d.run()
            d.at_return.append(([line.is_alive() for line in d.lines], self.kept(d)))

        thread = threading.Thread(target=run, daemon=True)
        thread.start()
        self.addCleanup(thread.join, 20)
        self.addCleanup(d.ending.set)
        self.addCleanup(setattr, d, "stopping", True)
        self.assertTrue(tb.until(lambda: d.started and d.started[-1].asked("initialize"), 5))
        tb.answer_to(d, d.started[-1], "initialize", {})
        d.state, d.at_rest = "idle", True
        return d, thread

    def held_at_its_row(self, d):
        """The line's thread stands where its shell has ended and the end of its row is
        not written yet, until the test lets it go: (it stands there, go on)."""
        there, go = threading.Event(), threading.Event()
        self.addCleanup(go.set)
        real = d.note

        def note(kind, **data):
            if kind == "bash_done":
                there.set()
                go.wait(40)
            return real(kind, **data)

        d.note = note
        return there, go

    def ends_under_a_line(self, slot, end):
        """A `!sleep` runs, the daemon is ended by `end`, and the line's thread is held
        before its row for as long as the daemon gives it (the bound made long: a
        loaded machine's second is no end of the wait), or until the daemon has said
        its last word without it. What the log's kinds are then, and what stood where
        `run` returned."""
        d, thread = self.serves(slot)
        _line, shell = self.runs(d)
        d.lines += list(d.shells)
        self.assertEqual(len(d.lines), 1)
        self.assertTrue(tb.until(lambda: self.kept(d).get("shells") == 1, 3))
        there, go = self.held_at_its_row(d)
        with mock.patch.object(bridge, "SHELL_SAYS_S", 40.0):
            end(d)
            self.assertTrue(there.wait(20), "the line's shell was not ended")
            # (The daemon that waits for the line is still at it after this second;
            # the one that does not has long said its last word.)
            thread.join(1.0)
            before = thread.is_alive()
            go.set()
            thread.join(20)
        self.assertFalse(thread.is_alive())
        self.assertTrue(tb.until(lambda: not d.lines[0].is_alive(), 10))
        self.assertTrue(tb.until(lambda: not bridge.alive(shell), 3))
        return d, before, [kind for kind in tb.kinds(d) if kind in ("bash_done", "reaped", "bridge_exit")]

    def said_and_kept(self, d, waited, kinds, reaped=False):
        self.assertTrue(waited, "the daemon said its last word under a line whose row was not written")
        self.assertEqual(kinds, (["reaped"] if reaped else []) + ["bash_done", "bridge_exit"])
        (alive, kept), = d.at_return
        self.assertEqual(alive, [False], "the line's thread outlives the daemon's `run`: its process ends it inside its save")
        self.assertEqual((kept["shells"], kept["jobs"], kept["stopping"], kept["shells_ended"]), (0, [], True, True))
        self.assertEqual([name for name in os.listdir(d.dir) if name.endswith(".tmp")], [])
        # The row's end is the line's own: ended by a signal, with nothing printed.
        done, = tb.notes(d, "bash_done")
        self.assertEqual((done["uuid"], done["code"]), ("r1", -signal.SIGTERM))

    def test_a_stop(self):
        d, waited, kinds = self.ends_under_a_line("d22d1a", lambda d: self.assertEqual(d.handle({"op": "stop"}), {"ok": True}))
        self.said_and_kept(d, waited, kinds)

    def test_a_signal(self):
        # (What the handler of SIGTERM, SIGINT and SIGHUP does, and no more: see run.
        # The signal itself, to a daemon in a process of its own: the class below.)
        d, waited, kinds = self.ends_under_a_line("d22d1b", lambda d: setattr(d, "stopping", True))
        self.said_and_kept(d, waited, kinds)

    def test_a_daemon_that_nobody_read_for_a_day(self):
        def forgotten(d):
            d.last_read = time.time() - bridge.FORGOTTEN_S - 60

        d, waited, kinds = self.ends_under_a_line("d22d1c", forgotten)
        self.said_and_kept(d, waited, kinds, reaped=True)

    def test_the_file_says_ended_only_behind_the_lines_rows(self):
        # What the next start and `ensure` read of a daemon that is ended in this
        # moment: its end began, a line still counts, and its jobs' end is not said.
        d, thread = self.serves("d22d1d")
        line, _shell = self.runs(d)
        d.lines += list(d.shells)
        there, go = self.held_at_its_row(d)
        with mock.patch.object(bridge, "SHELL_SAYS_S", 40.0):
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            self.assertTrue(there.wait(20))
            thread.join(1.0)
            kept, said = self.kept(d), d.meta()
            go.set()
            thread.join(20)
        self.assertEqual((kept["stopping"], kept["shells"], kept["jobs"], kept["shells_ended"]), (True, 1, [line], False))
        self.assertEqual((said["shells"], said["shells_ended"]), (1, False))
        self.assertEqual(bridge.jobs_orphaned(kept), [line])
        self.assertIs(d.meta()["shells_ended"], True)

    def test_a_line_that_never_writes_its_row_is_waited_for_once_and_no_longer(self):
        d, thread = self.serves("d22d1e")
        line, _shell = self.runs(d)
        d.lines += list(d.shells)
        there, go = self.held_at_its_row(d)
        with mock.patch.object(bridge, "SHELL_SAYS_S", 0.4):
            began = time.time()
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            thread.join(20)
            took = time.time() - began
        self.assertFalse(thread.is_alive())
        self.assertTrue(there.is_set())
        self.assertGreaterEqual(took, 0.4)
        (alive, kept), = d.at_return
        # Its end is said all the same, with the line it still counted.
        self.assertEqual((alive, kept["shells"], kept["jobs"], kept["shells_ended"]), ([True], 1, [line], True))
        self.assertEqual([kind for kind in tb.kinds(d) if kind in ("bash_done", "bridge_exit")], ["bridge_exit"])
        go.set()
        self.assertTrue(tb.until(lambda: not d.lines[0].is_alive(), 10))
        self.assertEqual(tb.notes(d, "bash_done"), [])

    def test_one_bound_for_all_the_lines(self):
        # Three lines whose threads never come to their rows: the wait of one, not of three.
        d, thread = self.serves("d22d1f")
        there, go = self.held_at_its_row(d)
        for n in range(3):
            self.assertEqual(d.handle({"op": "bash", "command": "exec sleep 25", "uuid": "m%d" % n, "timeout": 60}), {"ok": True})
        self.assertTrue(tb.until(lambda: len(d.shell_procs) == 3, 10))
        self.pids += [proc.pid for proc in d.shell_procs]
        with mock.patch.object(bridge, "SHELL_SAYS_S", 3.0):
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            self.assertTrue(there.wait(20))
            began = time.time()
            thread.join(30)
            took = time.time() - began
        self.assertFalse(thread.is_alive())
        self.assertLess(took, 6.0, "each line was given the whole wait")
        go.set()
        self.assertTrue(tb.until(lambda: not d.shells, 10))

    def test_a_line_whose_shell_took_no_signal_is_not_waited_for(self):
        # 21D2's line of another user's: its shell runs on, and so does its thread.
        d, thread = self.serves("d22d1g")
        _line, shell = self.runs(d)
        patch, asked = d21.WhatTheEndCouldNotEnd.deaf(self, {shell})
        with patch, mock.patch.object(bridge, "SHELL_ENDS_S", 40.0), mock.patch.object(bridge, "SHELL_SAYS_S", 40.0):
            began = time.time()
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            thread.join(30)
            took = time.time() - began
        self.assertFalse(thread.is_alive())
        self.assertLess(took, 15.0, "waited for a line it could not end")
        self.assertEqual([sig for _group, sig in asked if sig], [signal.SIGTERM])
        (_alive, kept), = d.at_return
        self.assertEqual((kept["shells"], kept["shells_ended"]), (1, True))
        os.kill(shell, signal.SIGTERM)
        self.assertTrue(tb.until(lambda: not d.shells, 10))

    def test_one_line_ended_and_one_that_could_not_be(self):
        # The line that was ended has its row; the one that was not is not waited for.
        d, thread = self.serves("d22d1h")
        _line, shell = self.runs(d)
        self.assertEqual(d.handle({"op": "bash", "command": "exec sleep 25", "uuid": "r2", "timeout": 60}), {"ok": True})
        self.assertTrue(tb.until(lambda: len(d.shell_procs) == 2, 10))
        other, = [proc.pid for proc in d.shell_procs if proc.pid != shell]
        self.pids.append(other)
        patch, _asked = d21.WhatTheEndCouldNotEnd.deaf(self, {shell})
        with patch, mock.patch.object(bridge, "SHELL_ENDS_S", 40.0), mock.patch.object(bridge, "SHELL_SAYS_S", 40.0):
            began = time.time()
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            thread.join(30)
            took = time.time() - began
        self.assertFalse(thread.is_alive())
        self.assertLess(took, 15.0)
        self.assertEqual([note["uuid"] for note in tb.notes(d, "bash_done")], ["r2"])
        self.assertEqual([kind for kind in tb.kinds(d) if kind in ("bash_done", "bridge_exit")], ["bash_done", "bridge_exit"])
        (_alive, kept), = d.at_return
        self.assertEqual((kept["shells"], kept["shells_ended"]), (1, True))
        os.kill(shell, signal.SIGTERM)
        self.assertTrue(tb.until(lambda: not d.shells, 10))

    def test_the_thread_that_ends_the_daemon_does_not_wait_for_itself(self):
        # (A daemon's `run` on a thread that is counted as a line's: only a test has one.)
        d = self.resting("d22d1i")
        d.shells.add(threading.current_thread())
        self.addCleanup(d.shells.discard, threading.current_thread())
        began = time.time()
        with mock.patch.object(bridge, "SHELL_SAYS_S", 20.0):
            d.lines_say()
        self.assertLess(time.time() - began, 10.0)

    def test_a_line_that_was_answered_and_has_not_begun_is_not_waited_for(self):
        # Counted from its answer on (see handle), its thread is started a moment later.
        d = self.resting("d22d1j")
        d.shells.add(threading.Thread(target=lambda: None))
        began = time.time()
        with mock.patch.object(bridge, "SHELL_SAYS_S", 20.0):
            d.lines_say()
        self.assertLess(time.time() - began, 10.0)


# A daemon in a process of its own, as `ensure` has one started: its `run` on the main
# thread, so the signals are its own and its threads end with the process. Its Claude
# Code is a stand-in that answers every request and leaves when its input closes. A
# `!sleep` runs, the daemon is ended (a `stop`, or SIGTERM to itself), and the line's
# thread is held before its row's end as in the class above: until the log has the
# daemon's last word, or a second has passed.
# Arguments: the mod folder, "stop" or "term", the folder, the slot.
A_STAND_IN = ("import json,sys\n"
              "for line in sys.stdin:\n"
              "    m = json.loads(line)\n"
              "    if m.get('type') == 'control_request':\n"
              "        print(json.dumps({'type': 'control_response', 'response': {'subtype': 'success', 'request_id': m['request_id'], 'response': {}}}), flush=True)\n")
A_DAEMON_UNDER_A_LINE = """
import json, os, signal, subprocess, sys, threading, time
sys.path.insert(0, sys.argv[1])
import bridge
how, cwd, slot = sys.argv[2:5]
bridge.SHELL_SAYS_S = 40.0
bridge.trust_folder(cwd)
d = bridge.Daemon(slot, {"cwd": cwd})
d.env, d.env_from = {"PATH": os.environ.get("PATH", ""), "SHELL": "/bin/sh", "CLAUDE_CONFIG_DIR": os.environ["CLAUDE_CONFIG_DIR"]}, "test"
d.note_branch = lambda: None
d.vouch = lambda folder, env: None
d.say = lambda text: None
d.launch = lambda argv, env: subprocess.Popen([sys.executable, "-I", "-S", "-c", %r], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                              stderr=subprocess.PIPE, bufsize=0, start_new_session=True)
there, go = threading.Event(), threading.Event()
real = d.note


def note(kind, **data):
    if kind == "bash_done":
        there.set()
        go.wait(40)
    return real(kind, **data)


def until(test, seconds):
    deadline = time.time() + seconds
    while not test() and time.time() < deadline:
        time.sleep(0.01)
    return test()


def said_last():
    with open(d.log.path, "rb") as f:
        return b'"bridge_exit"' in f.read()


def drive():
    try:
        pidfile = os.path.join(cwd, "pid-runs")
        assert until(lambda: os.path.exists(os.path.join(d.dir, "sock")) and d.up.is_set(), 20), "no start"
        d.note = note
        assert d.handle({"op": "bash", "command": "echo $$ > %%s; exec sleep 25" %% pidfile, "uuid": "r1", "timeout": 60}) == {"ok": True}
        assert until(lambda: os.path.exists(pidfile) and os.path.getsize(pidfile) > 1 and d.shell_procs, 10), "no line"
        if how == "term":
            os.kill(os.getpid(), signal.SIGTERM)
        else:
            assert d.handle({"op": "stop"}) == {"ok": True}
        assert there.wait(20), "the line's shell was not ended"
        until(said_last, 1.0)
    except BaseException as e:
        sys.stderr.write("drive: %%r\\n" %% (e,))
        d.stopping = True
    finally:
        go.set()


threading.Thread(target=drive, daemon=True).start()
d.run()
""" % A_STAND_IN


class ADaemonsProcessThatEndsUnderALine(d21.Jobs):
    """22D1, with a daemon in a process of its own: what its end leaves in the slot."""

    def ended(self, how):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        slot = "d22d1p" + how
        done = subprocess.run([sys.executable, "-c", A_DAEMON_UNDER_A_LINE, tb.MOD, how, cwd, slot], capture_output=True, text=True,
                              timeout=90, cwd=cwd, stdin=subprocess.DEVNULL)
        try:
            with open(os.path.join(cwd, "pid-runs")) as f:
                self.pids.append(int(f.read()))
        except (OSError, ValueError):
            pass
        self.assertEqual((done.returncode, done.stderr[-2000:]), (0, ""))
        folder = bridge.slot_dir(slot)
        with open(os.path.join(folder, "events.jsonl"), encoding="utf-8") as f:
            lines = [json.loads(line) for line in f if line.strip()]
        kinds = [line["d"].get("type") for line in lines if line["k"] == "b" and line["d"].get("type") in ("bash_done", "bridge_exit")]
        kept = bridge.read_json(os.path.join(folder, "meta.json"), {})
        return kinds, kept, [name for name in os.listdir(folder) if name.endswith(".tmp")]

    def holds(self, how):
        kinds, kept, half_written = self.ended(how)
        self.assertEqual(kinds, ["bash_done", "bridge_exit"])
        self.assertEqual(half_written, [])
        self.assertEqual((kept["shells"], kept["jobs"], kept["stopping"], kept["shells_ended"]), (0, [], True, True))
        self.assertTrue(tb.until(lambda: not bridge.alive(self.pids[-1]), 3), "the line's process runs on")

    def test_a_stop(self):
        self.holds("stop")

    def test_sigterm(self):
        self.holds("term")


OLD = "/somewhere/bridge_0123.py"  # the file of an older build's daemon


class TheClocksAskingUnderATurn(unittest.TestCase):
    """22D2, the far side. While the pane knows the older daemon as held by a job its
    clock now asks `ensure --replace` through a turn too (transport.js `renew`). Over a
    daemon whose Claude Code is in a turn that asking replaces nothing, whatever else
    has let go meanwhile: the daemon is told `status` and no more (a stop "if you
    rest" where it had said that it rests, which it refuses under its own lock), no
    process is signalled, and nothing is written to Claude Code. With a real daemon and
    its own answers (the tables of answers: test_daemon9a, test_d20, test_silent)."""

    def at_rest(self, slot):
        d, claude = tb.running(slot)
        tb.answer_to(d, claude, "initialize", {})
        d.on_message({"type": "system", "subtype": "session_state_changed", "state": "idle"})
        d.save()
        return d, claude

    def in_a_turn(self, slot):
        d, claude = self.at_rest(slot)
        self.assertEqual(d.handle({"op": "user", "text": "hello", "uuid": "m1"}), {"ok": True})
        d.on_message({"type": "system", "subtype": "session_state_changed", "state": "running"})
        d.save()
        self.assertEqual((d.meta()["state"], bridge.holds(d.meta())), ("running", ["turn"]))
        return d, claude

    def asked(self, d, file, before_the_stop=None, answers=True):
        """The clock's asking by a helper over the real daemon `d`, which says `file` of
        itself: the answer, what the daemon was told, the signals sent. `answers`:
        False for a daemon that gives no answer in time."""
        told, signals = [], []

        def talk(_slot, cmd, timeout=130):
            told.append({name: value for name, value in cmd.items() if name != "timeout"})
            if not answers:
                raise socket.timeout("timed out")
            if cmd["op"] == "stop" and before_the_stop:
                before_the_stop()
            reply = d.handle(dict(cmd))
            return dict(reply, meta=dict(reply["meta"], file=file)) if isinstance(reply.get("meta"), dict) else reply

        with mock.patch.object(bridge, "daemon_pid", lambda _slot: None if d.stopping else 4242), mock.patch.object(bridge, "talk", talk), \
                mock.patch.object(bridge, "is_daemon", lambda pid, _slot: pid == 4242), \
                mock.patch.object(bridge, "is_stopped", lambda pid: False), \
                mock.patch.object(bridge, "daemon_ended", lambda _slot, within=0: True), \
                mock.patch.object(bridge.os, "kill", lambda pid, sig: signals.append((pid, sig))):
            reply = tb.said(bridge.cmd_ensure, d.slot, {"cwd": d.cwd, "replace": True})
        return reply, told, signals

    def untouched(self, d, claude, written):
        """The daemon goes on, and its Claude Code was written nothing since `written`."""
        self.assertEqual((d.stopping, d.replaced, d.running()), (False, False, True))
        self.assertEqual(claude.got[written:], [])
        self.assertEqual(claude.asked("interrupt"), [])
        self.assertIsNone(claude.poll())
        self.assertEqual(tb.notes(d, "bridge_exit") + tb.notes(d, "exit"), [])

    def test_an_older_daemon_that_the_turn_alone_holds(self):
        d, claude = self.in_a_turn("d22d2a")
        written = len(claude.got)
        reply, told, signals = self.asked(d, OLD)
        self.assertEqual((reply["started"], reply["stale"], reply["holds"], "start" in reply), (False, True, ["turn"], False))
        self.assertEqual((told, signals), ([{"op": "status"}], []))
        self.untouched(d, claude, written)

    def test_this_builds_daemon(self):
        d, claude = self.in_a_turn("d22d2b")
        written = len(claude.got)
        reply, told, signals = self.asked(d, os.path.abspath(bridge.__file__))
        self.assertEqual((reply["started"], reply["stale"], "holds" in reply, "start" in reply), (False, False, False, False))
        self.assertEqual((told, signals), ([{"op": "status"}], []))
        self.untouched(d, claude, written)

    def test_a_question_that_waits(self):
        d, claude = self.in_a_turn("d22d2c")
        d.on_message({"type": "control_request", "request_id": "q1", "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": {"command": "ls"}}})
        written = len(claude.got)
        reply, told, signals = self.asked(d, OLD)
        self.assertEqual((reply["stale"], reply["holds"], "start" in reply), (True, ["turn", "question"], False))
        self.assertEqual((told, signals), ([{"op": "status"}], []))
        self.untouched(d, claude, written)

    def test_a_turn_that_begins_between_the_look_and_the_stop(self):
        # The pane says "a turn" of a turn the daemon has not been told yet: it says
        # that it rests, and is told to stop if it does. The message is there first.
        d, claude = self.at_rest("d22d2d")
        written = len(claude.got)

        def a_message():
            self.assertEqual(d.handle({"op": "user", "text": "hello", "uuid": "m1"}), {"ok": True})

        reply, told, signals = self.asked(d, OLD, before_the_stop=a_message)
        self.assertEqual((told, signals), ([{"op": "status"}, {"op": "stop", "resting": True}], []))
        self.assertEqual((reply["started"], reply["stale"], reply["holds"], "start" in reply), (False, True, ["turn"], False))
        self.assertEqual((d.stopping, d.replaced, d.running()), (False, False, True))
        self.assertEqual(([m["type"] for m in claude.got[written:]], claude.asked("interrupt")), (["user"], []))

    def test_a_daemon_that_gives_no_answer_in_a_turn(self):
        d, claude = self.in_a_turn("d22d2e")
        written = len(claude.got)
        reply, told, signals = self.asked(d, OLD, answers=False)
        self.assertEqual((reply.get("silent"), reply["meta"]["state"], "start" in reply), (True, "running", False))
        self.assertEqual((told, signals), ([{"op": "status"}], []))
        self.untouched(d, claude, written)

    def test_a_daemon_that_gives_no_answer_and_whose_file_says_that_it_rests(self):
        # The pane knows of a turn the slot's file does not say yet (it is written by
        # the daemon that gives no answer), and the log is quiet: asked plainly, such a
        # daemon is taken for hung and told to end. Not for the clock.
        d, claude = self.at_rest("d22d2g")
        long_ago = time.time() - bridge.QUIET_S - 3600
        os.utime(d.log.path, (long_ago, long_ago))
        written = len(claude.got)
        reply, told, signals = self.asked(d, OLD, answers=False)
        self.assertEqual((reply.get("silent"), reply["meta"]["state"], "start" in reply), (True, "idle", False))
        self.assertEqual((told, signals), ([{"op": "status"}], []))
        self.untouched(d, claude, written)

    def test_at_rest_the_same_asking_replaces_it(self):
        # (What makes the cells above say something: this asking does replace.)
        d, _claude = self.at_rest("d22d2f")
        reply, told, signals = self.asked(d, OLD)
        self.assertEqual((told, signals), ([{"op": "status"}, {"op": "stop", "resting": True}], []))
        self.assertIn("serve", reply["start"]["argv"])
        self.assertEqual((d.stopping, d.replaced), (True, True))


class ACollectedShell:
    """A line's shell that has ended and is not collected yet: `poll` collects it."""

    def __init__(self, pid):
        self.pid = pid
        self.polls = 0
        self.returncode = None  # (as a process has it that nobody collected: see end_shells)

    def poll(self):
        self.polls += 1
        return 0


class AGroupThatRefusesForAMoment(d21.Jobs):
    """22D3. (The stand-ins say what a system may say; which system says it of a group
    whose members have all ended is not known here.)"""

    def refuses(self, group, to, then):
        """`os.killpg` as it answers for `group`: a signal of `to` is refused (EPERM),
        and so is the question whether the group is there (signal 0) the first time
        it is asked after that. From then on the question is answered by `then`: an
        error to raise, or None for the group's own answer. What was asked of the
        group is listed."""
        real = os.killpg
        asked = []
        looks = []

        def killpg(of, sig):
            if of != group:
                return real(of, sig)
            asked.append(sig)
            if sig in to:
                del looks[:]
                looks.append(0)
                raise PermissionError(1, "Operation not permitted")
            if sig == 0 and looks:
                looks[0] += 1
                if looks[0] == 1:
                    raise PermissionError(1, "Operation not permitted")
                if then is not None:
                    raise then(3 if then is ProcessLookupError else 1, "stand-in")
            return real(of, sig)

        return mock.patch.object(bridge.os, "killpg", killpg), asked

    def test_a_group_that_refuses_the_word_and_is_gone_a_moment_later_has_ended(self):
        d = self.resting("d22d3a")
        line, _job, group = self.leaves(d)
        patch, asked = self.refuses(group, (signal.SIGTERM,), ProcessLookupError)
        began = time.time()
        with patch, mock.patch.object(bridge, "SHELL_ENDS_S", 30.0):
            d.end_shells()
        self.assertLess(time.time() - began, 10.0)
        self.assertEqual(self.said(d), ["What `!%s` left running %s" % (line, d21.ENDED)])
        self.assertEqual([note.get("stayed") for note in tb.notes(d, "error") if "left" in note], [None])
        self.assertEqual([sig for sig in asked if sig], [signal.SIGTERM])

    def test_one_that_still_refuses_a_moment_later_is_another_users_and_costs_that_moment(self):
        d = self.resting("d22d3b")
        line, _job, group = self.leaves(d)
        patch, asked = self.refuses(group, (signal.SIGTERM, signal.SIGKILL), PermissionError)
        began = time.time()
        with patch, mock.patch.object(bridge, "SHELL_ENDS_S", 30.0), mock.patch.object(bridge, "SHELL_DEAF_S", 0.5):
            d.end_shells()
        took = time.time() - began
        self.assertEqual(self.said(d), ["What `!%s` left running %s" % (line, d21.STAYED)])
        self.assertEqual([sig for sig in asked if sig], [signal.SIGTERM])
        # The one look more, and not the wait for a job that is to end.
        self.assertGreaterEqual(took, 0.5)
        self.assertLess(took, 10.0, "waited for a job it may not end")

    def test_the_moment_is_one_for_all_that_refuse(self):
        d = self.resting("d22d3c")
        groups = [self.leaves(d, uuid="b%d" % n)[2] for n in range(3)]
        real = os.killpg

        def killpg(of, sig):
            if of in groups:
                raise PermissionError(1, "Operation not permitted")
            return real(of, sig)

        began = time.time()
        with mock.patch.object(bridge.os, "killpg", killpg), mock.patch.object(bridge, "SHELL_ENDS_S", 30.0), \
                mock.patch.object(bridge, "SHELL_DEAF_S", 1.0):
            d.end_shells()
        took = time.time() - began
        self.assertEqual([(note["left"], note.get("stayed")) for note in tb.notes(d, "error") if "left" in note], [(3, True)])
        self.assertGreaterEqual(took, 1.0)
        self.assertLess(took, 2.5, "a moment for each")

    def test_a_group_that_refuses_the_end_and_is_gone_a_moment_later_has_ended(self):
        # It did not heed the word; the second signal met it as it went.
        d = self.resting("d22d3d")
        line, _job, group = self.leaves(d, "trap '' TERM; ")
        patch, asked = self.refuses(group, (signal.SIGKILL,), ProcessLookupError)
        with patch, mock.patch.object(bridge, "SHELL_ENDS_S", 0.3):
            d.end_shells()
        self.assertEqual([sig for sig in asked if sig], [signal.SIGTERM, signal.SIGKILL])
        self.assertEqual(self.said(d), ["What `!%s` left running %s" % (line, d21.ENDED)])

    def test_a_group_that_may_be_signalled_a_moment_later_is_waited_for_and_made_to_end(self):
        d = self.resting("d22d3e")
        line, job, group = self.leaves(d, "trap '' TERM; ")
        patch, asked = self.refuses(group, (signal.SIGTERM,), None)
        with patch, mock.patch.object(bridge, "SHELL_ENDS_S", 0.3):
            d.end_shells()
        self.assertEqual([sig for sig in asked if sig], [signal.SIGTERM, signal.SIGKILL])
        self.assertEqual(self.said(d), ["What `!%s` left running %s" % (line, d21.ENDED)])
        self.assertTrue(tb.until(lambda: not bridge.alive(job) or not bridge.group_there(group), 3))

    def test_a_line_whose_shell_has_ended_and_is_not_collected_yet_is_no_line_of_another_users(self):
        d = self.resting("d22d3f")
        shell = ACollectedShell(4194304 + 4242)  # (no process has that number)
        d.shell_procs.add(shell)
        self.addCleanup(d.shell_procs.discard, shell)
        asked, not_waited_for = [], []

        def killpg(of, sig):
            self.assertEqual(of, shell.pid)
            asked.append(sig)
            # Until it is collected its group is there and refuses; then there is none.
            raise ProcessLookupError(3, "No such process") if shell.polls else PermissionError(1, "Operation not permitted")

        d.lines_say = lambda deaf=(): not_waited_for.append(list(deaf))
        began = time.time()
        with mock.patch.object(bridge.os, "killpg", killpg), mock.patch.object(bridge, "SHELL_ENDS_S", 30.0):
            d.end_shells()
        self.assertLess(time.time() - began, 10.0)
        self.assertEqual(([sig for sig in asked if sig], not_waited_for), ([signal.SIGTERM], [[]]))

    def test_whether_a_group_refuses(self):
        mine = subprocess.Popen([sys.executable, "-I", "-S", "-c", "import time; time.sleep(20)"], start_new_session=True)
        self.pids.append(mine.pid)
        self.addCleanup(mine.wait, 10)
        self.assertIs(bridge.group_refuses(mine.pid), False)
        patch, _asked = d21.WhatTheEndCouldNotEnd.deaf(self, {mine.pid})
        with patch:
            self.assertIs(bridge.group_refuses(mine.pid), True)
        os.killpg(mine.pid, signal.SIGKILL)
        self.assertEqual(mine.wait(10), -signal.SIGKILL)
        self.assertIs(bridge.group_refuses(mine.pid), False)


if __name__ == "__main__":
    unittest.main()
