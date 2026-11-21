"""Pass 8, the daemon's side (8S1, 8D1, 8D3, 8D4, 8D2, 8R2).
Run: python3 -m unittest discover -s test -p 'test_daemon13.py'
"""
import base64
import hashlib
import json
import os
import re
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
from test_daemon11 import more, shown
from test_link14 import what_the_pane_gives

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
            # (Named by a file of the slot's own since 9D2: on the command line stood the content.)
            with open(given[0][len("--settings="):] if "=" in given[0] else tb.flag(argv, "--settings")) as f:
                settings = json.load(f)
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


def cut_of(d):
    """What the last Claude Code was started on: the conversation, where it ends, whether as a copy."""
    argv = d.started[-1].argv
    return tb.flag(argv, "--resume"), tb.flag(argv, "--resume-session-at"), "--fork-session" in argv


class ResumeOfTheSlotsOwnConversation(unittest.TestCase):
    """8D1: `restart {resume: <the id the slot already has>}` (/resume of the conversation
    that is open here, from a pane that still sends it) was taken for another
    conversation: the turn under way was stopped, the cut "Go back" had made was
    dropped with no word, and a copy that had not begun was started as its original
    (the next message went into the conversation /fork was to keep). It is the slot's
    own: where its Claude Code runs nothing is done, and where none runs it is started
    as /restart starts it."""

    def went_back(self, slot, **how):
        """A conversation of two turns, taken back to before its second message."""
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.sid = "sess-%s-%d" % (slot, os.getpid())
        tb.transcript(self.sid, cwd, [tb.said_by("user", "u1", None, "first"), tb.said_by("assistant", "a1", "u1", "answer one"),
                                      tb.said_by("user", "u2", "a1", "second"), tb.said_by("assistant", "a2", "u2", "answer two")])
        d = tb.a_daemon(slot, cwd=cwd, resume=self.sid)
        d.spawn(d.session_id)
        self.assertTrue(d.handle(dict({"op": "rewind", "uuid": "u2", "conversation": True}, **how))["ok"])
        self.assertEqual(cut_of(d), (self.sid, "a1", bool(how.get("fork"))))
        return d

    def test_while_claude_code_runs_nothing_is_stopped_and_nothing_started(self):
        d = self.went_back("d13d1a")
        claude, starts, resets = d.started[-1], len(d.started), len(tb.notes(d, "reset"))
        self.assertTrue(d.handle({"op": "user", "text": "third", "uuid": "u3"})["ok"])
        reply = d.handle({"op": "restart", "resume": self.sid, "reason": "resume"})
        self.assertEqual((reply["ok"], reply["meta"]["session_id"]), (True, self.sid))
        # The turn goes on in the Claude Code it was said to, and the cut is as it was.
        self.assertEqual((claude.poll(), claude.asked("interrupt"), len(d.started), len(tb.notes(d, "reset"))), (None, [], starts, resets))
        self.assertEqual((d.opts.get("at"), d.session_id), ("a1", self.sid))

    def test_where_none_runs_it_is_started_on_the_cut_that_is_kept(self):
        d = self.went_back("d13d1b")
        d.started[-1].end(0)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        self.assertTrue(d.handle({"op": "restart", "resume": self.sid, "reason": "resume"})["ok"])
        self.assertEqual((cut_of(d), d.opts.get("at"), d.started[-1].poll()), ((self.sid, "a1", False), "a1", None))
        self.assertEqual([note["text"] for note in tb.notes(d, "error")], [])

    def test_a_copy_that_has_not_begun_stays_the_copy(self):
        d = self.went_back("d13d1c", fork=True)
        d.started[-1].end(0)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        self.assertTrue(d.handle({"op": "restart", "resume": self.sid, "reason": "resume"})["ok"])
        self.assertEqual((cut_of(d), d.opts.get("fork")), ((self.sid, "a1", True), True))
        # (Running, it is left as it is too: still the copy.)
        claude = d.started[-1]
        self.assertTrue(d.handle({"op": "restart", "resume": self.sid, "reason": "resume"})["ok"])
        self.assertEqual((d.started[-1] is claude, claude.poll(), d.opts.get("fork")), (True, None, True))

    def test_another_conversation_is_resumed_as_before(self):
        d = self.went_back("d13d1d")
        other = "sess-d13d1d-other-%d" % os.getpid()
        tb.transcript(other, d.cwd, [tb.said_by("user", "o1", None, "elsewhere"), tb.said_by("assistant", "o2", "o1", "yes")])
        claude = d.started[-1]
        self.assertTrue(d.handle({"op": "restart", "resume": other, "reason": "resume"})["ok"])
        self.assertEqual((cut_of(d), d.opts.get("at"), claude.poll() is None, d.session_id), ((other, None, False), None, False, other))

    def test_asked_for_as_a_copy_it_is_a_fork_by_another_name(self):
        d = self.went_back("d13d1e")
        claude = d.started[-1]
        self.assertTrue(d.handle({"op": "restart", "resume": self.sid, "fork": True, "reason": "fork"})["ok"])
        self.assertEqual((cut_of(d), d.opts.get("fork"), claude.poll() is None, len(d.started)), ((self.sid, "a1", True), True, False, 3))


class AShellThatLeavesChildren(unittest.TestCase):
    """8D4: a "!" line was waited for until its output closed, and at its time limit only
    the shell was ended. `!server &`: the shell is over at once and the server keeps the
    output open, so the row ran for two minutes and then said "stopped" of a server
    that went on running, and the daemon did not rest meanwhile. A pipeline at its limit:
    the shell was ended and its children ran on. The line now runs in a process group of
    its own: the group is ended at the limit, and the reading stops a moment after the
    shell itself has ended.
    (Real processes, each short: none sleeps longer than 20 s, and each test ends what
    it started on every path.)"""

    def setUp(self):
        self.pids = []
        self.addCleanup(self.end_mine)

    def end_mine(self):
        # Only what a test of this class started, by the numbers its own commands wrote.
        for pid in self.pids:
            if not self.gone(pid):
                try:
                    os.kill(pid, signal.SIGKILL)
                except OSError:
                    pass

    def gone(self, pid):
        """Over: not there, or only waiting to be collected."""
        stat = bridge.stat_of(pid)
        if stat is None and os.path.isdir("/proc/self"):
            return True
        if stat is not None:
            return stat[0] in (b"Z", b"X", b"x")
        try:
            os.kill(pid, 0)
            return False
        except ProcessLookupError:
            return True
        except OSError:
            return False

    def line(self, d, command, uuid, **more):
        self.assertEqual(d.handle(dict({"op": "bash", "command": command, "uuid": uuid}, **more)), {"ok": True})

    def done(self, d, uuid, within=10):
        found = lambda: [note for note in tb.notes(d, "bash_done") if note.get("uuid") == uuid]  # noqa: E731
        self.assertTrue(tb.until(found, within), "the line's row never ended")
        return found()[0]

    def pid_in(self, path):
        self.assertTrue(tb.until(lambda: os.path.exists(path) and open(path).read().strip()))
        with open(path) as f:
            self.pids.append(int(f.read().split()[0]))
        return self.pids[-1]

    def test_a_shell_that_left_something_running_ends_the_row_when_the_shell_ends(self):
        d, _claude = tb.running("d13d4a")
        mark, pidfile = os.path.join(d.cwd, "went-on"), os.path.join(d.cwd, "pid")
        # (`server &`: something that keeps the output open and says more later.)
        started = time.time()
        self.line(d, "(sleep 1.2; echo late; echo late >&2; touch %s) & echo $! > %s; echo started" % (mark, pidfile), "b1", timeout=15)
        note = self.done(d, "b1")
        took = time.time() - started
        self.pid_in(pidfile)
        self.assertEqual((note["stdout"], note["stderr"], note["code"]), ("started\n", "", 0))
        self.assertLess(took, 1.1, "the row waited for what the shell left behind")
        self.assertTrue(tb.until(lambda: not d.shells, 2))
        # What it left goes on, and what it says later ends it not: read on, and dropped.
        self.assertFalse(os.path.exists(mark))
        self.assertTrue(tb.until(lambda: os.path.exists(mark), 8), "what the shell left was ended by its own words")

    def test_at_its_limit_the_children_are_ended_with_the_shell(self):
        d, _claude = tb.running("d13d4b")
        first, second = os.path.join(d.cwd, "pid1"), os.path.join(d.cwd, "pid2")
        started = time.time()
        self.line(d, "sleep 20 & echo $! > %s; sleep 19 | (echo $$ > /dev/null; sleep 20 & echo $! > %s; wait)" % (first, second), "b1", timeout=1)
        pids = [self.pid_in(first), self.pid_in(second)]
        note = self.done(d, "b1")
        self.assertEqual((note["code"], note["stderr"].strip()), (124, "(stopped after 1s)"))
        self.assertLess(time.time() - started, 6)
        self.assertTrue(tb.until(lambda: all(self.gone(pid) for pid in pids), 5), "stopped was said, and the children run on")

    def test_children_that_do_not_take_the_first_signal_are_ended_all_the_same(self):
        d, _claude = tb.running("d13d4c")
        pidfile = os.path.join(d.cwd, "pid")
        self.line(d, "trap '' TERM; sleep 20 & echo $! > %s; echo waiting; wait" % pidfile, "b1", timeout=1)
        pid = self.pid_in(pidfile)
        note = self.done(d, "b1")
        self.assertEqual((note["code"], note["stdout"], note["stderr"].strip()), (124, "waiting\n", "(stopped after 1s)"))
        self.assertTrue(tb.until(lambda: self.gone(pid), 5))

    def test_a_shell_that_closes_its_output_is_waited_for_and_a_long_answer_comes_whole(self):
        d, _claude = tb.running("d13d4d")
        self.line(d, "exec > /dev/null 2>&1; sleep 0.4; exit 3", "b1", timeout=15)
        self.assertEqual(self.done(d, "b1")["code"], 3)
        self.line(d, "head -c 200000 /dev/zero | tr '\\0' x; echo; echo err >&2; exit 2", "b2", timeout=15)
        note = self.done(d, "b2")
        self.assertEqual((note["code"], note["stderr"], note["stdout"][:5], len(note["stdout"]) > 20000), (2, "err\n", "xxxxx", True))
        self.line(d, "exit 7", "b3")
        self.assertEqual(self.done(d, "b3")["code"], 7)

    def test_what_still_runs_of_the_persons_commands_ends_with_the_daemon(self):
        """(Each was in the daemon's own group, and ended with its terminal.)"""
        d, _claude = tb.running("d13d4e")
        running, left = os.path.join(d.cwd, "pid1"), os.path.join(d.cwd, "pid2")
        self.line(d, "sleep 20 & echo $! > %s; echo left" % left, "b1", timeout=15)
        self.assertEqual(self.done(d, "b1")["stdout"], "left\n")
        self.line(d, "sleep 20 & echo $! > %s; wait" % running, "b2", timeout=15)
        pids = [self.pid_in(left), self.pid_in(running)]
        self.assertFalse(any(self.gone(pid) for pid in pids))
        d.end_shells()
        self.assertTrue(tb.until(lambda: all(self.gone(pid) for pid in pids), 5))
        self.assertTrue(tb.until(lambda: not d.shells, 5))


class ARefusalAtADaemonStartedForTheCommand(unittest.TestCase):
    """8D3: a daemon started for a command (`ensure --hold`: /resume of another
    conversation, /fork, "Go back", asked of a conversation that sleeps) starts Claude
    Code itself where the command does not: twenty seconds later, also when the command
    came and was refused in words that say nothing was changed ("/resume" of a
    conversation that is not there). Refused with nothing started, the daemon ends:
    the conversation sleeps on, and is shown as it was."""

    def held(self, slot, **left):
        """A slot with a conversation, asleep, and the daemon `ensure --wake --hold` starts
        for it, running (as in test_chain12)."""
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        sid = "sess-%s-%d" % (slot, os.getpid())
        tb.transcript(sid, cwd, [tb.said_by("user", "u1", None, "first"), tb.said_by("assistant", "a1", "u1", "one"),
                                 tb.said_by("user", "u2", "a1", "second"), tb.said_by("assistant", "a2", "u2", "two")])
        os.makedirs(bridge.slot_dir(slot), exist_ok=True)
        open(os.path.join(bridge.slot_dir(slot), "events.jsonl"), "a").close()
        bridge.write_json(os.path.join(bridge.slot_dir(slot), "meta.json"),
                          dict({"session_id": sid, "cwd": cwd, "stopping": True, "opts": {"cwd": cwd, "resume": sid}}, **left))
        argv = tb.said(bridge.cmd_ensure, slot, {"cwd": cwd, "wake": True, "hold": True})["start"]["argv"]
        d = tb.a_daemon(slot, **json.loads(base64.b64decode(argv[argv.index("--opts") + 1])))
        thread = threading.Thread(target=d.run)
        thread.start()

        def stop():
            d.stopping = True
            d.ending.set()
            thread.join(20)

        self.addCleanup(stop)
        def answers():
            # (Its socket is there a moment before it listens.)
            try:
                return bridge.talk(slot, {"op": "status"}, timeout=5)["ok"]
            except OSError:
                return False

        self.assertTrue(tb.until(answers))
        self.thread = thread
        return d, sid

    def slot_says(self, d):
        meta = bridge.read_json(os.path.join(d.dir, "meta.json"))
        return meta["stopping"], meta["session_id"], meta.get("handed_off"), meta.get("replaced")

    def test_the_daemon_ends_with_nothing_started_and_the_conversation_is_shown_as_it_was(self):
        refusals = (({"op": "restart", "resume": "no-such-conversation", "reason": "resume"}, "there is no conversation no-such-conversation on Claude's machine: nothing was changed"),
                    ({"op": "rewind", "uuid": "no-such-message", "conversation": True}, "that message is not in the conversation's file yet"))
        for n, (cmd, words) in enumerate(refusals):
            with mock.patch.object(bridge, "HOLD_S", 1.0):
                d, sid = self.held("d13d3a%d" % n)
                self.assertEqual(bridge.talk(d.slot, cmd, timeout=10), {"ok": False, "error": words})
                self.thread.join(10)
                self.assertFalse(self.thread.is_alive(), "the daemon went on")
                time.sleep(1.2)  # (longer than a daemon waits for its command)
            self.assertEqual((tb.notes(d, "spawn"), d.started, self.slot_says(d)), ([], [], (True, sid, None, None)), cmd)
            # Asked plainly (a pane that opens), the far side starts nothing: it sleeps.
            d.lock.close()  # (the slot is held by a process, and this daemon's is the test's own)
            self.assertEqual(tb.said(bridge.cmd_ensure, d.slot, {"cwd": d.cwd}), {"started": False, "gone": True})
            # The pane began to read anew at this daemon's first line: the conversation is behind it.
            kinds = [e["d"].get("type") for e in tb.log_of(d) if e["k"] == "b"]
            self.assertEqual((shown(d), kinds[0], kinds[-1]), (["first", "one", "second", "two"], "bridge", "bridge_exit"), cmd)

    def test_a_conversation_that_went_to_a_terminal_is_still_said_to_be_there(self):
        with mock.patch.object(bridge, "HOLD_S", 1.0):
            d, sid = self.held("d13d3b", handed_off="terminal")
            self.assertFalse(bridge.talk(d.slot, {"op": "restart", "resume": "no-such-conversation", "reason": "resume"}, timeout=10)["ok"])
            self.thread.join(10)
            time.sleep(1.2)
        self.assertEqual((tb.notes(d, "spawn"), d.started, self.slot_says(d)), ([], [], (True, sid, "terminal", None)))
        self.assertEqual([(note["to"], note["session_id"]) for note in tb.notes(d, "handed_off")], [("terminal", sid)])

    def test_a_command_that_is_taken_and_a_daemon_that_was_not_started_for_one_are_as_before(self):
        d, sid = self.held("d13d3c")
        tb.transcript(sid + "-other", d.cwd, [tb.said_by("user", "o1", None, "another conversation")])
        self.assertTrue(bridge.talk(d.slot, {"op": "restart", "resume": sid + "-other", "reason": "resume"}, timeout=10)["ok"])
        # Claude Code runs now: a refusal ends nothing.
        self.assertFalse(bridge.talk(d.slot, {"op": "restart", "resume": "no-such-conversation", "reason": "resume"}, timeout=10)["ok"])
        time.sleep(0.3)
        self.assertEqual((d.stopping, self.thread.is_alive(), len(d.started), d.started[-1].poll()), (False, True, 1, None))
        # Nor at a daemon that starts Claude Code itself.
        plain, claude = tb.running("d13d3d")
        self.assertFalse(plain.handle({"op": "restart", "resume": "no-such-conversation", "reason": "resume"})["ok"])
        self.assertEqual((plain.stopping, claude.poll()), (False, None))


class ADaemonTakenForHungIsAnsweredInTime(unittest.TestCase):
    """8R2: where a daemon is taken for hung, `ensure` waits three times before it says
    that the daemon is still ending: for an answer, for an answer once more, for its
    end. They added up to the sixty seconds the pane gives the whole call, so the answer
    never arrived: every try told the daemon to end again and waited a minute, and
    "Claude Code is still ending here…" was never said."""

    def test_its_waits_end_well_before_the_pane_stops_waiting(self):
        slot, pid = "d13r2a", 4242
        left = {"state": "idle", "session_id": "S", "pid": pid, "file": os.path.abspath(bridge.__file__)}
        os.makedirs(bridge.slot_dir(slot), exist_ok=True)
        bridge.write_json(os.path.join(bridge.slot_dir(slot), "meta.json"), left)
        waited, signals = [], []

        def talk(_slot, cmd, timeout=130):
            waited.append(timeout)  # (it holds the slot and answers nothing)
            raise socket.timeout("timed out")

        with mock.patch.object(bridge, "daemon_pid", lambda _slot: pid), mock.patch.object(bridge, "talk", talk), \
                mock.patch.object(bridge, "is_daemon", lambda number, _slot: number == pid), mock.patch.object(bridge, "is_stopped", lambda number: False), \
                mock.patch.object(bridge, "wrote_lately", lambda *a, **k: False), \
                mock.patch.object(bridge.time, "sleep", waited.append), \
                mock.patch.object(bridge.os, "kill", lambda number, sig: signals.append((number, sig))):
            # What the pane gives the call (transport.js `ensure`), read from the pane's
            # own code: the two numbers cannot drift apart again. (Since 8H3 the pane
            # tells it, `--within`, and the waits are taken from it: test_link14.py.)
            given = what_the_pane_gives()
            reply = tb.said(bridge.cmd_ensure, slot, {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-"), "within": "%g" % given})
        # (It ignores the signal too: said as still ending.)
        self.assertEqual((reply, signals), ({"started": False, "ending": True, "meta": left}, [(pid, signal.SIGTERM)]))
        # (Five seconds for python to start there and for the answer's way back.)
        self.assertEqual(len(waited) > 3, True)
        self.assertLessEqual(sum(waited), given - 5, waited[:3])


def row(kind, uuid, parent, text=None):
    """A row of a session's file as print mode writes it (2.1.328): a message, or what
    Claude Code hangs behind one (`attachment`)."""
    e = {"parentUuid": parent, "isSidechain": False, "type": kind, "uuid": uuid, "sessionId": "s", "version": "2.1.328"}
    if kind == "attachment":
        e["attachment"] = {"type": "date_change"}
    else:
        e["message"] = {"role": kind, "content": text if kind == "user" and text.startswith("<bash-") else [{"type": "text", "text": text}]}
    return e


def checkpoint(leaf, prompt="first"):
    """The line Claude Code writes with every request it makes, and as it leaves: where the
    conversation ends."""
    return {"type": "last-prompt", "lastPrompt": prompt, "leafUuid": leaf, "sessionId": "s"}


class ALineBehindGoBackInAFileWithCheckpoints(unittest.TestCase):
    """8D2: a "!" line run after "Go back", in a session file as print mode writes it
    (seen with 2.1.328: `/tmp/mc-main-claude/projects/-tmp-mc-fx/09b79a1f-….jsonl`). The
    line's two rows hang on the cut and no checkpoint follows them while Claude Code
    runs; one is written as it leaves ("lastPrompt": "! …"). The tests' files so far had
    no checkpoints, and the file's last row was where it ended.
    Where no checkpoint names the line's rows (Claude Code was ended from outside), the
    newest one still names the turn that was gone back from, and that is where Claude
    Code picks the file up: the cut stands, the start is told it, and the line's rows
    are left out (`lines_left_out` knows of them, once for a row; nothing says it to the
    pane yet). (Taken out, the cut gave way to the turn the person went back from, and
    the line was gone all the same.) While Claude Code runs the file is read back to
    the line, not to the cut."""

    def went_back_and_ran_a_line(self, slot):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.sid = "sess-%s-%d" % (slot, os.getpid())
        self.path = tb.transcript(self.sid, cwd, [
            {"type": "queue-operation", "operation": "enqueue", "sessionId": "s"}, {"type": "queue-operation", "operation": "dequeue", "sessionId": "s"},
            row("user", "u1", None, "first"), row("attachment", "t1", "u1"), checkpoint("t1"),
            row("assistant", "a1", "t1", "answer one"), row("attachment", "t2", "a1"), checkpoint("t2"),
            row("user", "u2", "t2", "second"), row("attachment", "t3", "u2"), checkpoint("t3", "second"),
            row("assistant", "a2", "t3", "answer two"), row("attachment", "t4", "a2"), checkpoint("t4", "second")])
        d = tb.a_daemon(slot, cwd=cwd, resume=self.sid)
        d.spawn(d.session_id)
        self.assertTrue(d.handle({"op": "rewind", "uuid": "u2", "conversation": True})["ok"])
        self.assertEqual((cut_of(d), d.opts.get("at_end")), ((self.sid, "t2", False), "t4"))
        # The line, as Claude Code writes it: hung on where the conversation was cut.
        more(self.path, {"type": "queue-operation", "operation": "enqueue", "sessionId": "s", "content": "<bash-input>ls</bash-input>"},
             row("user", "b1", "t2", "<bash-input>ls</bash-input>"), {"type": "queue-operation", "operation": "dequeue", "sessionId": "s"},
             row("user", "b2", "b1", "<bash-stdout>notes.txt\n</bash-stdout><bash-stderr></bash-stderr>"))
        return d

    def told(self, d):
        return [(note["text"], note.get("mild")) for note in tb.notes(d, "error")]

    def test_the_cut_stands_and_what_the_start_leaves_out_is_known_once(self):
        d = self.went_back_and_ran_a_line("d13d2a")
        self.assertEqual((bridge.ends_at(self.path), d.cut_holds(self.path)), ("t4", True))
        # (What a terminal would be started with still has the cut: /terminal is refused.)
        self.assertEqual(bridge.started_with(d.meta(), False, {}, d.slot).get("at"), "t2")
        # What a start that is told the cut leaves out: his line, known by the file's last row.
        self.assertEqual((bridge.behind_cut(self.path, "t2", "t4"), d.lines_left_out(self.sid)), (("b2", 1), "b2"))
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        self.assertEqual((cut_of(d), d.opts.get("at")), ((self.sid, "t2", False), "t2"))
        self.assertEqual(shown(d), ["first", "answer one"])
        # Once the log has a note that names that row, there is nothing more to say of it,
        # also for the daemon that comes next (it reads the notes the log kept).
        d.note("error", text=bridge.LINES_LOST, mild=True, lost="b2")
        self.assertIsNone(d.lines_left_out(self.sid))
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        self.assertEqual((cut_of(d), d.lines_left_out(self.sid)), ((self.sid, "t2", False), None))
        # Another line that is lost the same way is another row.
        more(self.path, row("user", "b3", "t2", "<bash-input>pwd</bash-input>"), row("user", "b4", "b3", "<bash-stdout>/w\n</bash-stdout><bash-stderr></bash-stderr>"))
        self.assertEqual(d.lines_left_out(self.sid), "b4")

    def test_rows_behind_the_cut_that_are_no_line_of_his_say_nothing(self):
        d = self.went_back_and_ran_a_line("d13d2b")
        with open(self.path) as f:
            lines = [line for line in f if "bash-" not in line]
        with open(self.path, "w") as f:
            f.writelines(lines)
        # (What was gone back from hangs on the cut too: none of what came behind it.)
        self.assertEqual((bridge.behind_cut(self.path, "t2", "t4"), d.lines_left_out(self.sid)), (None, None))
        more(self.path, row("attachment", "t5", "t2"))
        self.assertEqual((bridge.behind_cut(self.path, "t2", "t4"), d.lines_left_out(self.sid)), (("t5", 0), None))
        # (Of a cut that has no mark of where the file ended, nothing is said.)
        self.assertIsNone(bridge.behind_cut(self.path, "t2", None))
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        self.assertEqual((cut_of(d), self.told(d)), ((self.sid, "t2", False), []))

    def test_where_claude_code_left_by_itself_the_line_is_picked_up_and_nothing_is_said(self):
        d = self.went_back_and_ran_a_line("d13d2c")
        more(self.path, checkpoint("b2", "! ls"), {"type": "cost-state", "sessionId": "s"})
        self.assertEqual((bridge.ends_at(self.path), d.cut_holds(self.path)), ("b2", False))
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        # Picked up plainly, where the checkpoint says: the line's rows, behind what the cut left.
        self.assertEqual((cut_of(d), d.opts.get("at"), self.told(d)), ((self.sid, None, False), None, []))

    def test_while_claude_code_runs_the_file_is_read_back_to_the_line_not_to_the_cut(self):
        """(A log that starts over: the pane's own rows of the line are still shown.)"""
        d = self.went_back_and_ran_a_line("d13d2d")
        self.assertEqual((d.read_from(self.path), d.saved_to()), ("b2", "b2"))
        entries = bridge.read_history(self.path, leaf=d.read_from(self.path))[0]
        self.assertEqual([e["uuid"] for e in entries if e["type"] in ("user", "assistant")], ["u1", "a1", "b1", "b2"])
        # With nothing behind the cut it is the cut, as before; and with no cut, the file's end.
        fresh = self.went_back_and_ran_a_line("d13d2e")
        with open(self.path) as f:
            lines = [line for line in f if "bash-" not in line]
        with open(self.path, "w") as f:
            f.writelines(lines)
        self.assertEqual(fresh.read_from(self.path), "t2")
        fresh.end_cut()
        self.assertIsNone(fresh.read_from(self.path))


if __name__ == "__main__":
    unittest.main()
