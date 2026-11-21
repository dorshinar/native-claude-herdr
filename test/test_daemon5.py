"""The daemon and its two small programs after the fifth pass of the reviews: where Claude
Code keeps its files, a sender's socket, the state between two turns of a queue, what a
log that starts over keeps, a letter that most names hold, a process started this moment.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import gc
import io
import json
import os
import random
import re
import sys
import tempfile
import threading
import time
import types
import unittest
import warnings
from contextlib import redirect_stdout
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon4 as t4

bridge, tail, send = tb.bridge, tb.tail, tb.send


def left_open(work):
    """The sockets `work` made and did not close: python says so when it throws one away."""
    with warnings.catch_warnings(record=True) as said:
        warnings.simplefilter("always")
        try:
            work()
        except OSError:
            pass
        gc.collect()
    return [str(w.message) for w in said if issubclass(w.category, ResourceWarning) and "socket" in str(w.message)]


class ASendersSocket(unittest.TestCase):
    """A sender tries a daemon's socket until it is there, or gives up: each socket it
    made is closed, the ones that could not connect too."""

    def sent(self, *argv):
        out = io.StringIO()
        with redirect_stdout(out):
            code = send.main(list(argv))
        return code, json.loads(out.getvalue())

    def test_a_socket_that_could_not_connect_is_closed(self):
        tb.a_slot("d5z2a")
        got = []
        self.assertEqual(left_open(lambda: got.append(self.sent("d5z2a", "e30="))), [])
        self.assertEqual((got[0][0], got[0][1]["dead"]), (0, True))
        # Tried again and again while a daemon may still be starting: none of them is left.
        started = time.time()
        self.assertEqual(left_open(lambda: got.append(self.sent("d5z2a", "e30=", "--wait-sock", "0.3"))), [])
        self.assertGreaterEqual(time.time() - started, 0.3)
        self.assertEqual(got[1][1]["dead"], True)

    def test_a_socket_whose_daemon_answered_or_did_not_is_closed(self):
        with tb.Served("d5z2b") as d:
            got = []
            self.assertEqual(left_open(lambda: got.append(self.sent("d5z2b", "eyJvcCI6InN0YXR1cyJ9"))), [])  # {"op":"status"}
            self.assertEqual(got[0][1]["meta"]["slot"], "d5z2b")
            # One that breaks off in the middle (the daemon's answer does not come).
            with mock.patch.object(d, "handle", lambda cmd: time.sleep(0.5) or {"ok": True}), mock.patch.object(send, "socket", Hasty(send.socket)):
                self.assertEqual(left_open(lambda: got.append(self.sent("d5z2b", "eyJvcCI6InN0YXR1cyJ9"))), [])
            self.assertIn("did not answer", got[1][1]["error"])

    def test_the_daemons_own_sender_closes_its_socket_too(self):
        tb.a_slot("d5z2c")
        self.assertEqual(left_open(lambda: bridge.talk("d5z2c", {"op": "status"}, timeout=1)), [])
        with tb.Served("d5z2d") as d:
            self.assertEqual(left_open(lambda: bridge.talk("d5z2d", {"op": "status"}, timeout=5)), [])
            with mock.patch.object(d, "handle", lambda cmd: time.sleep(0.5) or {"ok": True}):
                self.assertEqual(left_open(lambda: bridge.talk("d5z2d", {"op": "status"}, timeout=0.1)), [])


class Hasty:
    """The socket module for a sender that does not wait long for its answer."""

    def __init__(self, real):
        self.real = real

    def __getattr__(self, name):
        return getattr(self.real, name)

    def socket(self, *how):
        class Quick(self.real.socket):
            def settimeout(self, seconds):
                super().settimeout(0.1)

        return Quick(*how)


class Clock:
    """bridge.py's clock: what this thread sleeps is noted and takes no time. Everything
    else is `time` as it is (other daemons of the run sleep as they did)."""

    def __init__(self):
        self.slept = []
        self.me = threading.get_ident()

    def __getattr__(self, name):
        return getattr(time, name)

    def sleep(self, seconds):
        if threading.get_ident() == self.me:
            self.slept.append(seconds)
        else:
            time.sleep(seconds)


@unittest.skipUnless(os.path.isdir("/proc/self"), "no /proc here")
class AProcessStartedThisMoment(unittest.TestCase):
    """For a moment after a start a process's arguments read as none (it is becoming the
    program it was started as), as they do for one that is over. The daemon reads again
    before it takes a process that is still there for gone: it left a live Claude Code
    of the daemon before running, and could start a second one beside it."""

    def setUp(self):
        self.started = []

    def tearDown(self):
        for proc in self.started:
            if proc.poll() is None:
                proc.kill()
            proc.wait()

    def process(self, *argv):
        self.started.append(tb.a_process(*argv))
        return self.started[-1]

    def reads_empty(self, pid, times=1):
        """The arguments of that process read as none, the first so many times they are
        asked for. Answers the patch and the list of the reads."""
        real, reads = open, []

        def opened(path, *how, **more):
            if path == "/proc/%d/cmdline" % pid:
                reads.append(path)
                if len(reads) <= times:
                    return io.BytesIO(b"")
            return real(path, *how, **more)

        return mock.patch("builtins.open", opened), reads

    def test_arguments_that_read_empty_once_are_read_again(self):
        mine = self.process("one", "two", "--three")
        patch, reads = self.reads_empty(mine.pid)
        with patch:
            self.assertEqual(bridge.arguments_of(mine.pid)[-3:], ["one", "two", "--three"])
        self.assertEqual(len(reads), 2)
        # And listed among this user's processes.
        patch, reads = self.reads_empty(mine.pid)
        with patch:
            self.assertEqual(dict(bridge.processes())[mine.pid][-3:], ["one", "two", "--three"])

    def test_the_claude_code_a_killed_daemon_left_is_ended_though_its_arguments_read_empty_at_first(self):
        session = "sess-d5t7-%d" % os.getpid()
        left = self.process(*tb.CLAUDES, "--resume", session)
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript(session, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        os.makedirs(bridge.slot_dir("d5t7a"), exist_ok=True)
        bridge.write_json(os.path.join(bridge.slot_dir("d5t7a"), "meta.json"), {"session_id": session, "claude_pid": left.pid, "opts": {"cwd": cwd}})
        d = tb.a_daemon("d5t7a", cwd=cwd, resume=session)
        patch, reads = self.reads_empty(left.pid)
        with patch:
            d.spawn(d.session_id)
        self.assertEqual(left.wait(5), -bridge.signal.SIGTERM)
        self.assertEqual(len(tb.alive(d)), 1)

    def test_a_terminal_started_this_moment_is_found_on_the_conversation(self):
        session = "sess-d5t7b-%d" % os.getpid()
        terminal = self.process("claude", "--resume", session)
        patch, reads = self.reads_empty(terminal.pid)
        with patch:
            self.assertEqual((bridge.holder_of(session) or (None,))[0], terminal.pid)

    def test_a_process_that_is_over_or_gone_is_said_at_once(self):
        mine = self.process("one")
        mine.kill()
        self.assertTrue(tb.until(lambda: bridge.has_ended(mine.pid)))
        clock = Clock()
        with mock.patch.object(bridge, "time", clock):
            # Over, its number not collected yet: nothing is waited for.
            self.assertEqual(bridge.arguments_of(mine.pid), [])
            mine.wait()
            self.assertEqual(bridge.arguments_of(mine.pid), [])
        self.assertEqual(clock.slept, [])
        # One that lives and never shows any (a program can wipe its own) is not asked for ever.
        other = self.process("two")
        patch, reads = self.reads_empty(other.pid, times=1000)
        started = time.time()
        with patch:
            self.assertEqual(bridge.arguments_of(other.pid), [])
        self.assertLess(time.time() - started, 1)
        self.assertGreater(len(reads), 2)


class ALetterThatMostNamesHold(unittest.TestCase):
    """One letter that begins no name (or too few names to fill the list) is held by the
    last part of most names of a repository. Those are not looked at one by one: the
    first lines found say how short a name must be to be shown, and only lines that
    short are sought."""

    def test_the_answer_is_the_same_and_most_names_are_not_looked_at(self):
        names = tb.many_names(20000)
        raw = bridge.laid_out([n.encode() for n in names])
        for query in ("e", "o", "n", "d", "x"):
            self.assertEqual(bridge.search_files(raw, query, 40), tb.ranked_as_before(names, query, 40), query)
            # (Counted in lines of Python run, not timed: test_bridge.py `steps`. Before,
            # such a letter took between a third and two thirds of scoring every name.)
            now, before = tb.steps(lambda: bridge.search_files(raw, query, 40)), tb.steps(lambda: tb.ranked_as_before(names, query, 40))
            self.assertLess(now * 6, before, "%s: %d steps now, %d name by name" % (query, now, before))

    def test_the_names_shown_are_the_right_ones_wherever_they_lie(self):
        # Names that hold the letter in their last part in every way that matters: at its
        # start (few: they come first however long), further in (the many), in a folder
        # only, in letters beyond ASCII, of the same length (shown by name).
        rnd = random.Random(5)
        ends = ["ze", "aze.py", "index.e", "tree", "e", "x/e", "le.md", "abcdefgh.json", "né.txt", "Entry.go", "E", "stem/leaf"]
        names = ["lib/%s%d/%s" % (rnd.choice(["web", "core", "tests", "e", "x"]), n, rnd.choice(ends)) for n in range(1500)] + \
                ["pkg/%d.py" % n for n in range(300)] + ["be", "ae", "ce.c", "a/be", "long/er/path/to/ze", "e-first-and-very-long-name-indeed.txt",
                                                         "docs/é.md", "docs/èe.md", "zz/ee", "ee"]
        orders = {"by name": sorted(names), "short first": sorted(names, key=len), "long first": sorted(names, key=len, reverse=True),
                  "mixed": rnd.sample(names, len(names))}
        with mock.patch.object(bridge, "MANY", 30):
            for order, listed in orders.items():
                for kept in (bridge.laid_out([n.encode() for n in listed]), "\n".join(listed).encode()):
                    for query in ("e", "E", "a", "x", "z", "t", "é", ".", "-", "1"):
                        for limit in (1, 3, 12, 40, 500):
                            self.assertEqual(bridge.search_files(kept, query, limit), tb.ranked_as_before(listed, query, limit),
                                             (order, query, limit))


def told_to_herdr(d):
    """Makes a test's daemon tell herdr-core how it stands, as a real one does (what
    `hc ls` shows and `hc wait` waits on); answers the list of what it was told."""
    told = []
    out = types.SimpleNamespace(write=lambda text: told.extend(re.findall(r"state=(\w+)", text)), flush=lambda: None)

    def report(state, kind=None):
        with mock.patch.object(bridge.sys, "stdout", out):
            bridge.Daemon.report(d, state, kind)

    d.report = report
    return told


class BetweenTwoTurnsOfAQueue(unittest.TestCase):
    """A message typed ahead starts the next turn the moment a turn ends. Claude Code does
    not rest in between and does not say that it does: after the turn's `result` come the
    queued message's `started` and the next turn, and `idle` only after the last one
    (seen with 2.1.328). The daemon does not say so either: taken for idle, it would be
    replaced or put to sleep in the middle of the queued turn, and `hc wait` would
    return."""

    def a_turn_with_a_message_typed_ahead(self, slot):
        talk = t4.Talk(slot)
        d = talk.d
        told = told_to_herdr(d)
        talk.begins()
        talk.says(t4.tb_event({"type": "message_start", "message": {"id": "msg_0"}}))
        talk.answers()
        self.assertEqual(d.handle({"op": "user", "text": "typed ahead", "uuid": "ahead"}), {"ok": True})
        talk.says({"type": "command_lifecycle", "command_uuid": "ahead", "state": "queued"})
        talk.ends(rests=False)
        talk.says({"type": "command_lifecycle", "command_uuid": "u1", "state": "completed"})
        return talk, told

    def test_the_daemon_is_at_work_until_claude_code_says_that_it_rests(self):
        talk, told = self.a_turn_with_a_message_typed_ahead("d5z3a")
        d = talk.d
        # What a pane's stand-in asks (the daemon's status), what herdr-core was told.
        self.assertEqual((d.state, d.handle({"op": "status"})["meta"]["state"], told), ("running", "running", ["working"]))
        self.assertEqual(bridge.read_json(os.path.join(d.dir, "meta.json"))["state"], "running")
        # Nobody reads for an hour, the pane said it closed: it is not put to sleep.
        self.assertFalse(bridge.should_reap(3600, d.state, d.pending, d.background, d.wakes.scheduled, time.time()))
        # A newer bridge file does not replace it under the queued turn.
        reply, asked = tb.Replace().ensure("d5z3a-e", dict(d.meta(), file="/somewhere/bridge_0123.py"))
        self.assertEqual((asked, reply["started"], reply["stale"]), (["status"], False, True))
        # The queued turn, as Claude Code says it: no word of its state before it has ended.
        talk.says({"type": "command_lifecycle", "command_uuid": "ahead", "state": "started"},
                  {"type": "system", "subtype": "init", "session_id": talk.session, "model": "claude-x", "permissionMode": "default"},
                  {"type": "system", "subtype": "status", "status": "requesting"})
        self.assertEqual((d.state, told), ("running", ["working"]))
        talk.n += 1
        talk.answers()
        talk.ends(rests=False)
        # (No message waits behind this one: the turn is over for whoever asks, and
        # Claude Code's own word is still to come. See test_daemon6.py.)
        self.assertEqual((d.state, told), ("running", ["working", "idle"]))
        talk.says({"type": "command_lifecycle", "command_uuid": "ahead", "state": "completed"},
                  {"type": "system", "subtype": "session_state_changed", "state": "idle"})
        self.assertEqual((d.state, d.at_rest, told), ("idle", True, ["working", "idle"]))
        self.assertTrue(bridge.should_reap(3600, d.state, d.pending, d.background, d.wakes.scheduled, time.time()))

    def test_ended_between_them_the_turn_that_may_have_begun_is_waited_for(self):
        # (A daemon that took itself for idle gave an ending turn half a second.)
        talk, _ = self.a_turn_with_a_message_typed_ahead("d5z3b")
        d, claude = talk.d, talk.claude
        claude.turn_ends = threading.Event()
        waited = []
        with mock.patch.object(bridge, "HEARD_S", 0.05), mock.patch.object(bridge, "TURN_END_S", 2.0):
            ending = tb.apart(lambda: d.handle({"op": "stop", "wait": True}))
            self.assertTrue(tb.until(lambda: claude.asked("interrupt")))
            time.sleep(0.3)  # longer than a Claude Code at rest is given to say that it heard
            waited.append(claude.closed.is_set())
            claude.turn_ends.set()
            self.assertEqual(ending()[0]["gone"], True)
        self.assertEqual(waited, [False])

    def test_a_claude_code_that_does_not_say_how_it_stands_is_taken_to_rest_at_a_turns_end(self):
        # (One from before it said so, or told not to: CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS.)
        d, claude = tb.running("d5z3c")
        told = told_to_herdr(d)
        d.note_branch = lambda: None
        self.assertEqual(d.handle({"op": "user", "text": "one", "uuid": "u1"}), {"ok": True})
        self.assertEqual(d.state, "running")
        d.on_message({"type": "stream_event", "event": {"type": "message_start", "message": {"id": "m1"}}, "parent_tool_use_id": None})
        d.on_message({"type": "result", "subtype": "success", "num_turns": 1})
        self.assertEqual((d.state, told), ("idle", ["working", "idle"]))
        # The next Claude Code of the same daemon is asked anew.
        talk = t4.Talk("d5z3d")
        talk.turn()
        self.assertTrue(talk.d.tells_state)
        self.assertEqual(talk.d.handle({"op": "restart", "resume": True})["ok"], True)
        self.assertFalse(talk.d.tells_state)


# ---------------------------------------------------------------------------------------------
# Where Claude Code keeps its files.


def kept_in(config, session_id, cwd, entries):
    """A session file in the folder `config`, where a Claude Code that is told to keep its
    files there (CLAUDE_CONFIG_DIR) has it."""
    folder = os.path.join(config, "projects", bridge.project_slug(cwd))
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, session_id + ".jsonl")
    with open(path, "w") as f:
        for e in entries:
            f.write(json.dumps(e) + "\n")
    return path


THREE = (tb.said_by("user", "u1", None, "first prompt"), tb.said_by("assistant", "a1", "u1"), tb.said_by("user", "u2", "a1", "second prompt"))


class TalkElsewhere(t4.Talk):
    """A conversation held the live way by a Claude Code that keeps its files in a folder
    of the pane's own."""

    def written(self, entry):
        self.file.append(entry)
        kept_in(self.d.opts["env"]["CLAUDE_CONFIG_DIR"], self.session, self.d.cwd, self.file)


def ran(*argv):
    """What `bridge.py <argv>` prints, as the pane runs it."""
    out = io.StringIO()
    with mock.patch.object(sys, "argv", ["bridge.py", *argv]), redirect_stdout(out):
        bridge.main()
    return json.loads(out.getvalue())


class WhereClaudeCodeKeepsItsFiles(unittest.TestCase):
    """Claude Code keeps its files in the folder its environment names (CLAUDE_CONFIG_DIR),
    and that environment is not the daemon's own: a pane's options or the person's shell
    may name another folder. The daemon reads Claude Code's files where the conversation's
    Claude Code keeps them. (This run's own environment names a folder too: every test
    here has a second one, which only the conversation's Claude Code is told of.)"""

    def conversation(self, slot, by="pane", **opts):
        config = tempfile.mkdtemp(prefix="mc-test-claude2-")
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = kept_in(config, "sess-" + slot, cwd, THREE)
        if by == "pane":
            d = tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot, env={"CLAUDE_CONFIG_DIR": config}, **opts)
        else:
            # The person's shell names it (herdr-core's own environment knows nothing of it).
            d = tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot, **opts)
            d.env = dict(d.env, CLAUDE_CONFIG_DIR=config)
        d.note_branch = lambda: None
        return d, config, path

    def test_a_conversation_is_picked_up_again_from_where_its_claude_code_keeps_it(self):
        for by in ("pane", "shell"):
            slot = "d5z1-" + by
            d, config, path = self.conversation(slot, by)
            self.assertTrue(d.spawn(d.session_id))
            self.assertEqual(tb.notes(d, "history"), [], by)
            self.assertEqual([(n["count"], n["path"]) for n in tb.notes(d, "history_begin")], [(3, path)], by)
            self.assertEqual((d.session_id, tb.flag(d.started[-1].argv, "--resume")), ("sess-" + slot, "sess-" + slot), by)
            # The slot's state says where that is, for the short commands the pane runs.
            self.assertEqual((d.meta()["config_dir"], bridge.read_json(os.path.join(d.dir, "meta.json"))["config_dir"]), (config, config), by)

    def test_a_file_that_only_the_daemons_own_environment_has_is_not_this_conversations(self):
        # (Claude Code, told to resume what it does not have, ends at once, at every start.)
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-d5z1x", cwd, THREE)
        d = tb.a_daemon("d5z1x", cwd=cwd, resume="sess-d5z1x", env={"CLAUDE_CONFIG_DIR": tempfile.mkdtemp(prefix="mc-test-claude2-")})
        self.assertTrue(d.spawn(d.session_id))
        self.assertEqual(tb.notes(d, "history"), [{"type": "history", "session_id": "sess-d5z1x", "found": False, "count": 0}])
        self.assertEqual((d.session_id, "--resume" in d.started[-1].argv), (None, False))

    def test_its_log_starts_over(self):
        talk = TalkElsewhere("d5z1o", env={"CLAUDE_CONFIG_DIR": tempfile.mkdtemp(prefix="mc-test-claude2-")})
        talk.turn()
        talk.turn()
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        self.assertEqual([t4.what(e) for e in talk.lines()][:8], [
            "b bridge", "b history_begin", "h user u1", "h assistant a1", "c result success", "h user u2", "h assistant a2", "c result success"])

    def test_a_conversation_to_go_on_with_and_a_rewind_are_looked_up_there(self):
        d, config, path = self.conversation("d5z1r")
        d.spawn(d.session_id)
        # Back to before the second message.
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u2", "conversation": True}), {"ok": True, "text": "second prompt"})
        self.assertEqual((tb.notes(d, "reset")[-1]["at"], tb.flag(d.started[-1].argv, "--resume-session-at")), ("a1", "a1"))
        # Another conversation of the folder, by its name.
        kept_in(config, "sess-d5z1r-other", d.cwd, THREE[:2])
        self.assertEqual(d.handle({"op": "restart", "resume": "sess-d5z1r-other"})["ok"], True)
        self.assertEqual((d.session_id, tb.notes(d, "history_begin")[-1]["count"]), ("sess-d5z1r-other", 2))
        # One that only the daemon's own environment has is none here: nothing is changed.
        tb.transcript("sess-d5z1r-own", d.cwd, THREE)
        reply = d.handle({"op": "restart", "resume": "sess-d5z1r-own"})
        self.assertEqual((reply["ok"], "there is no conversation" in reply["error"], d.session_id, len(d.started)), (False, True, "sess-d5z1r-other", 3))

    def test_the_persons_status_line_is_told_that_file_and_runs_as_claude_code_does(self):
        d, config, path = self.conversation("d5z1s")
        d.spawn(d.session_id)
        d.settings_known = True
        show = "import json, os, sys; print(json.load(sys.stdin)['transcript_path']); print(os.environ.get('CLAUDE_CONFIG_DIR'))"
        d.status_line = {"type": "command", "command": '%s -c "%s"' % (sys.executable, show)}
        d.run_status_line({})
        self.assertEqual([n["text"] for n in tb.notes(d, "statusline")], [path + "\n" + config])

    def test_what_a_task_tells_claude_is_read_from_that_file(self):
        d, config, path = self.conversation("d5z1w")
        d.spawn(d.session_id)
        nap, looks = bridge.time.sleep, []

        def short(seconds):
            if seconds >= 1:
                looks.append(seconds)
            nap(min(seconds, 0.005))

        with mock.patch.object(bridge.time, "sleep", short):
            watcher = threading.Thread(target=d.watch_file, daemon=True)
            watcher.start()
            try:
                self.assertTrue(tb.until(lambda: len(looks) >= 3))
                told = {"type": "user", "uuid": "t1", "origin": {"kind": "task-notification"},
                        "message": {"role": "user", "content": "<task-notification><event>built</event></task-notification>"}}
                with open(path, "a") as f:
                    f.write(json.dumps(told) + "\n")
                self.assertTrue(tb.until(lambda: [e for e in tb.log_of(d) if e["d"].get("from_file")], 3))
            finally:
                d.stopping = True
                watcher.join(5)
                d.stopping = False

    def a_slot(self, slot):
        """A slot whose daemon ran with a config folder of the pane's own (it has stopped:
        the pane's short commands are run for a conversation that sleeps, too)."""
        d, config, path = self.conversation(slot)
        d.spawn(d.session_id)
        d.save()
        return d, config

    def test_the_folders_conversations_and_the_prompts_typed_before_are_that_folders(self):
        d, config = self.a_slot("d5z1c")
        with open(os.path.join(config, "history.jsonl"), "w") as f:
            f.write(json.dumps({"display": "typed there", "project": d.cwd}) + "\n")
        with open(os.path.join(tb.CLAUDE_HOME, "history.jsonl"), "a") as f:
            f.write(json.dumps({"display": "typed in the other folder", "project": d.cwd}) + "\n")
        tb.transcript("sess-d5z1c-own", d.cwd, THREE)
        listed = ran("sessions", "--cwd", d.cwd, "--slot", "d5z1c")["sessions"]
        self.assertEqual([(x["id"], x["first"]) for x in listed], [("sess-d5z1c", "first prompt")])
        self.assertEqual(ran("prompts", "--cwd", d.cwd, "--slot", "d5z1c"), {"prompts": ["typed there"]})
        # Told of no conversation (a person at a shell), the command reads its own environment's.
        self.assertEqual([x["id"] for x in ran("sessions", "--cwd", d.cwd)["sessions"]], ["sess-d5z1c-own"])
        self.assertEqual(ran("prompts", "--cwd", d.cwd), {"prompts": ["typed in the other folder"]})
        # A slot that never ran, a name that is none: the same.
        for slot in ("d5z1-never", "../x", "Not A Slot"):
            self.assertEqual([x["id"] for x in ran("sessions", "--cwd", d.cwd, "--slot", slot)["sessions"]], ["sess-d5z1c-own"], slot)

    def test_tasks_activity_and_release_notes_are_that_folders(self):
        d, config = self.a_slot("d5z1t")
        os.makedirs(os.path.join(config, "tasks", "sess-d5z1t"))
        with open(os.path.join(config, "tasks", "sess-d5z1t", "1.json"), "w") as f:
            json.dump({"id": "1", "subject": "kept there", "status": "pending"}, f)
        with open(os.path.join(config, "stats-cache.json"), "w") as f:
            json.dump({"totalSessions": 7, "dailyActivity": []}, f)
        os.makedirs(os.path.join(config, "cache"))
        with open(os.path.join(config, "cache", "changelog.md"), "w") as f:
            f.write("# Changelog\n\n## 9.9.9\n\n- kept there\n")
        self.assertEqual([t["subject"] for t in ran("todos", "--session", "sess-d5z1t", "--slot", "d5z1t")["tasks"]], ["kept there"])
        self.assertEqual(ran("stats", "--slot", "d5z1t")["stats"]["totalSessions"], 7)
        notes = ran("notes", "--slot", "d5z1t")
        self.assertEqual((notes["where"], "kept there" in notes["text"]), ("claude", True))
        self.assertEqual(ran("todos", "--session", "sess-d5z1t"), {"tasks": []})

    def test_a_folder_is_trusted_by_that_folders_record_for_the_file_search(self):
        d, config = self.a_slot("d5z1f")
        cwd = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-repo-"))
        with open(os.path.join(config, ".claude.json"), "w") as f:
            json.dump({"projects": {cwd: {"hasTrustDialogAccepted": True}}}, f)
        open(os.path.join(cwd, "a.py"), "w").close()
        asked = []
        real = bridge.subprocess.run

        def run(argv, **how):
            asked.append(argv[0])
            return real(argv, **how)

        with mock.patch.object(bridge.subprocess, "run", run):
            self.assertEqual(ran("files", "--cwd", cwd, "--query", "a", "--slot", "d5z1f"), {"items": ["a.py"]})
        self.assertEqual(asked, ["git"])  # Claude Code's own record there says yes: git may be asked
        # Without the conversation's word it is a folder nobody trusted: its files are walked.
        other = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-repo-"))
        with open(os.path.join(config, ".claude.json"), "w") as f:
            json.dump({"projects": {other: {"hasTrustDialogAccepted": True}}}, f)
        del asked[:]
        with mock.patch.object(bridge.subprocess, "run", run):
            ran("files", "--cwd", other, "--query", "a")
        self.assertEqual(asked, [])

    def test_the_plugins_are_listed_as_that_claude_code_has_them(self):
        d, config = self.a_slot("d5z1g")
        os.makedirs(os.path.join(config, "plugins"))
        with open(os.path.join(config, "plugins", "known_marketplaces.json"), "w") as f:
            json.dump({"there": {"source": {"source": "github", "repo": "o/there"}}}, f)
        with open(os.path.join(config, ".claude.json"), "w") as f:
            json.dump({"projects": {os.path.realpath(d.cwd): {"hasTrustDialogAccepted": True}}}, f)
        ran_with = []

        def run(argv, **how):
            ran_with.append((how["env"].get("CLAUDE_CONFIG_DIR"), how.get("cwd")))
            return bridge.subprocess.CompletedProcess(argv, 0, stdout="[]", stderr="")

        # (The person's shell names a folder too, with another market in it: the pane's
        # options count over it, as they do for Claude Code.)
        shell = tempfile.mkdtemp(prefix="mc-test-claude3-")
        os.makedirs(os.path.join(shell, "plugins"))
        with open(os.path.join(shell, "plugins", "known_marketplaces.json"), "w") as f:
            json.dump({"the-shells": {"source": {"source": "directory", "path": "/x"}}}, f)
        asked = {"PATH": "/nowhere", "CLAUDE_CONFIG_DIR": shell}
        with mock.patch.object(bridge, "login_env", lambda: (dict(asked), "test")), mock.patch.object(bridge.subprocess, "run", run):
            out = ran("plugins", "--cwd", d.cwd, "--slot", "d5z1g")
            self.assertEqual((ran_with, out["trusted"], out["markets"]),
                             ([(config, os.path.realpath(d.cwd))], True, {"there": {"kind": "github", "where": "o/there"}}))
            # The shell's own word is taken where the command is told of no conversation:
            # for what Claude Code is run with, and for the markets read beside it.
            del ran_with[:]
            out = ran("plugins", "--cwd", d.cwd)
            self.assertEqual((ran_with[0][0], out["markets"]), (shell, {"the-shells": {"kind": "directory", "where": "/x"}}))


# ---------------------------------------------------------------------------------------------
# What a log that starts over keeps.

LIMIT = {"type": "rate_limit_event", "rate_limit_info": {"status": "allowed_warning", "rateLimitType": "five_hour", "utilization": 0.87,
                                                         "resetsAt": 4102444800}}
WEEK = {"type": "rate_limit_event", "rate_limit_info": {"status": "allowed", "rateLimitType": "seven_day", "utilization": 0.4, "resetsAt": 4102444800}}
GOAL = {"type": "active_goal", "value": {"condition": "the tests pass", "checks": 2, "last_reason": "two tests still fail"}}
STOPPED = "[Request interrupted by user]"


class Course(t4.Talk):
    """A conversation held the live way in which not every turn ends well: the session's
    file is kept as Claude Code keeps it, each entry behind the one before."""

    tip = None

    def written(self, entry):
        self.tip = entry["uuid"]
        super().written(entry)

    def begins(self, text=None):
        self.n += 1
        n, d, text = self.n, self.d, text or "question %d" % self.n
        assert d.handle({"op": "user", "text": text, "uuid": "u%d" % n}) == {"ok": True}
        self.says({"type": "system", "subtype": "session_state_changed", "state": "running"},
                  {"type": "system", "subtype": "init", "session_id": self.session, "model": "claude-x", "permissionMode": "default",
                   "tools": ["Bash", "Read"], "cwd": d.cwd, "slash_commands": ["compact"]},
                  {"type": "user", "uuid": "u%d" % n, "parent_tool_use_id": None, "isReplay": True,
                   "message": {"role": "user", "content": [{"type": "text", "text": text}]}})
        self.written(t4.entry("user", "u%d" % n, self.tip, text))
        return n

    def rests(self):
        self.says({"type": "system", "subtype": "session_state_changed", "state": "idle"})

    def stopped(self):
        """A turn the person stopped: what Claude had said, Claude Code's word that it was
        interrupted (in the stream and in the file), and the turn's end."""
        n = self.begins()
        self.answers()
        self.says({"type": "user", "uuid": "i%d" % n, "parent_tool_use_id": None, "message": {"role": "user", "content": [{"type": "text", "text": STOPPED}]}})
        self.written(t4.entry("user", "i%d" % n, "a%d" % n, STOPPED))
        self.says({"type": "result", "subtype": "error_during_execution", "is_error": True, "uuid": "r%d" % n, "duration_ms": 700 + n,
                   "duration_api_ms": 600, "total_cost_usd": 0.5 * n, "terminal_reason": "aborted_streaming", "usage": {"output_tokens": 3}},
                  {"type": "command_lifecycle", "command_uuid": "u%d" % n, "state": "cancelled"})
        self.rests()

    def fails(self, why="You've hit your session limit"):
        """A turn the API refused: its error in Claude's name, and the turn's end."""
        n = self.begins()
        self.says({"type": "assistant", "uuid": "e%d" % n, "parent_tool_use_id": None, "error": "rate_limit",
                   "message": {"id": "err_%d" % n, "role": "assistant", "model": "<synthetic>", "content": [{"type": "text", "text": why}]}})
        self.written(dict(t4.entry("assistant", "e%d" % n, "u%d" % n, why, id="err_%d" % n, model="<synthetic>"), isApiErrorMessage=True, error="rate_limit"))
        self.says({"type": "result", "subtype": "success", "is_error": True, "uuid": "r%d" % n, "duration_ms": 300 + n, "duration_api_ms": 0,
                   "num_turns": 1, "result": why, "total_cost_usd": 0.5 * (n - 1), "terminal_reason": "api_error", "usage": {"output_tokens": 0}})
        self.rests()

    def answered_by(self, model):
        """A turn another model answered (the session's own was overloaded)."""
        n = self.begins()
        self.says({"type": "system", "subtype": "model_fallback", "trigger": "overloaded", "original_model": "claude-x", "fallback_model": model,
                   "content": "claude-x is overloaded. This turn uses %s." % model})
        text = "answer %d by another" % n
        self.says({"type": "assistant", "uuid": "a%d" % n, "parent_tool_use_id": None,
                   "message": {"id": "msg_%d" % n, "role": "assistant", "model": model, "content": [{"type": "text", "text": text}]}})
        self.written(t4.entry("assistant", "a%d" % n, "u%d" % n, text, id="msg_%d" % n, model=model))
        self.ends()

    def again(self, **opts):
        """The daemon that comes next on the slot (this one is gone), started on the conversation."""
        self.d.lock.close()
        d = tb.a_daemon(self.d.slot, cwd=self.d.cwd, resume=self.session, **opts)
        d.note_branch = lambda: None
        d.spawn(d.session_id)
        self.d, self.claude = d, d.started[-1]
        return d


def course(slot, **opts):
    """Four turns: one that ended well, one the person stopped, one the API refused, one
    that ended well; with a word on the usage limits, the goal and a plugin's status line
    on the way."""
    talk = Course(slot, **opts)
    talk.turn()
    talk.says(LIMIT)
    talk.says({"type": "system", "subtype": "ui_status", "plugin": "word-count", "text": "counting…"})
    talk.stopped()
    talk.says({"type": "auth_status", "isAuthenticating": False, "output": [], "error": "could not refresh"})
    talk.fails()
    talk.says(WEEK, GOAL)
    talk.says({"type": "system", "subtype": "ui_status", "plugin": "word-count", "text": "412 words"},
              {"type": "system", "subtype": "ui_status", "plugin": "deploy-guard", "text": "prod v2"})
    talk.turn()
    return talk


def history(lines):
    """A log's lines from where the conversation is read back to where that ends, in few words."""
    said = [t4.what(e) for e in lines]
    return said[said.index("b history_begin") + 1:said.index("b history_end")]


COURSE = ["h user u1", "h assistant a1", "c result success", "h user u2", "h assistant a2", "h user i2", "c result error_during_execution",
          "h user u3", "h assistant e3", "c result success", "h user u4", "h assistant a4", "c result success"]


class WhatALogThatStartsOverKeeps(unittest.TestCase):
    """The log starts over at a daemon's start, when Claude Code is started again, and
    under a Claude Code that runs on once it has grown long. The conversation is then
    read back from its file, which has no word of some of what the pane showed.

    Of the conversation's history, and kept at each of the three: how every turn ended
    (how long it took, what it cost, that it failed and why, that it was stopped).
    How the session stands, said once by a Claude Code that will not say it again, and
    kept while that Claude Code runs: where each usage limit stands, the active goal,
    plugins' status lines. Of the moment, and gone: a sign-in that failed, and what was
    said of a limit before the last word on it."""

    def results(self, lines):
        return [(e["d"].get("uuid"), e["d"].get("subtype"), bool(e["d"].get("is_error")), e["d"].get("duration_ms")) for e in lines
                if e["d"].get("type") == "result"]

    def test_under_a_claude_code_that_runs_on_every_turns_end_stands_behind_its_message(self):
        talk = course("d5z4a")
        before = talk.lines()
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        after = talk.lines()
        said = history(after)
        # The turns that failed too, each where it ended: the stopped one behind Claude
        # Code's own word that it was interrupted, the refused one behind the API's error.
        self.assertEqual([x for x in said if not x.startswith(("c rate_limit_event", "c active_goal"))], COURSE)
        self.assertEqual(self.results(after), self.results(before))
        self.assertEqual(self.results(after), [("r1", "success", False, 1201), ("r2", "error_during_execution", True, 702),
                                               ("r3", "success", True, 303), ("r4", "success", False, 1204)])
        # With their times: a row says when its turn ended.
        when = {e["d"]["uuid"]: e["t"] for e in before if e["d"].get("type") == "result"}
        self.assertEqual({e["d"]["uuid"]: e["t"] for e in after if e["d"].get("type") == "result"}, when)

    def test_under_a_claude_code_that_runs_on_how_the_session_stands_is_kept(self):
        talk = course("d5z4b")
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        after = talk.lines()
        said = [t4.what(e) for e in after]
        # The last word on each usage limit and on the goal, where it was said (each makes
        # a row there, or none): the five hours' behind the first turn, the week's and the
        # goal behind the refused one.
        self.assertEqual(history(after)[2:4] + history(after)[10:13], ["c result success", "c rate_limit_event", "c result success", "c rate_limit_event", "c active_goal"])
        kept = [e["d"] for e in after if e["d"].get("type") in ("rate_limit_event", "active_goal")]
        self.assertEqual(kept, [LIMIT, WEEK, GOAL])
        # Each plugin's line as it last was, among what stands.
        lines = [(e["d"]["plugin"], e["d"]["text"]) for e in after if e["d"].get("subtype") == "ui_status"]
        self.assertEqual(lines, [("word-count", "412 words"), ("deploy-guard", "prod v2")])
        self.assertGreater(said.index("c system ui_status"), said.index("b history_end"))
        # A sign-in that failed is over: it is not said again.
        self.assertEqual([e for e in after if e["d"].get("type") == "auth_status"], [])
        # A later word on a limit takes the place of the one before, where it is said.
        talk.turn()
        talk.says(dict(LIMIT, rate_limit_info=dict(LIMIT["rate_limit_info"], status="rejected")))
        talk.says({"type": "system", "subtype": "ui_status", "plugin": "word-count", "text": None})
        talk.turn()
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        again = talk.lines()
        self.assertEqual([(e["d"]["rate_limit_info"]["rateLimitType"], e["d"]["rate_limit_info"]["status"]) for e in again
                          if e["d"].get("type") == "rate_limit_event"], [("seven_day", "allowed"), ("five_hour", "rejected")])
        self.assertEqual(history(again)[-4:], ["c rate_limit_event", "h user u6", "h assistant a6", "c result success"])
        self.assertEqual([(e["d"]["plugin"], e["d"]["text"]) for e in again if e["d"].get("subtype") == "ui_status"],
                         [("deploy-guard", "prod v2"), ("word-count", None)])

    def test_what_stands_is_said_behind_the_history_when_its_message_is_not_read_back(self):
        # (The file's last six hundred entries are read back; here, a message the file never got.)
        talk = Course("d5z4f")
        d = talk.d
        talk.turn()
        talk.begins()
        talk.answers(written=False)
        talk.says(LIMIT)
        talk.ends()
        with t4.quiet():
            self.assertFalse(d.log_over())
            d.log.written -= bridge.LOG_LEVEL_S
            self.assertTrue(d.log_over())
        said = [t4.what(e) for e in talk.lines()]
        self.assertEqual(said[said.index("b history_begin") + 1:said.index("b spawn")],
                         ["h user u1", "h assistant a1", "c result success", "h user u2", "b history_end", "c rate_limit_event"])

    def test_a_daemon_that_starts_reads_the_turns_ends_from_the_log_the_one_before_left(self):
        talk = course("d5z4c")
        before = talk.lines()
        d = talk.again()
        after = tb.log_of(d)
        self.assertEqual(history(after), COURSE)
        self.assertEqual(self.results(after), self.results(before))
        when = {e["d"]["uuid"]: e["t"] for e in before if e["d"].get("type") == "result"}
        self.assertEqual({e["d"]["uuid"]: e["t"] for e in after if e["d"].get("type") == "result"}, when)
        # What the Claude Code before said of how it stood is not this one's: it says its own.
        self.assertEqual([e for e in after if e["d"].get("type") in ("rate_limit_event", "active_goal", "auth_status")
                          or e["d"].get("subtype") == "ui_status"], [])
        # The conversation goes on, and the daemon after this one has all five.
        talk.n = 4
        talk.tip = "a4"
        talk.file = [e for e in talk.file]
        tb.answer_to(d, talk.claude, "initialize", {"commands": [], "models": [], "session_state": "idle", "workspace_trust_recorded": True})
        talk.turn()
        d = talk.again()
        self.assertEqual(history(tb.log_of(d)), COURSE + ["h user u5", "h assistant a5", "c result success"])
        # And the one after that: nothing is there twice, though the log it read had each
        # of them once as it was said and once as it was read back.
        d = talk.again()
        self.assertEqual(history(tb.log_of(d)), COURSE + ["h user u5", "h assistant a5", "c result success"])

    def test_a_claude_code_started_again_by_the_same_daemon_has_them_too(self):
        talk = course("d5z4d")
        d = talk.d
        self.assertIn("c system ui_status word-count", d.log.stands)
        talk.claude.working = False  # (the stand-in was not told that its turns ended)
        self.assertEqual(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"], True)
        lines = talk.lines()
        marks = [i for i, e in enumerate(lines) if e["k"] == "b" and e["d"].get("type") == "reset"]
        self.assertEqual(history(lines[marks[-1]:]), COURSE)
        # How the Claude Code before stood is over with it.
        self.assertEqual([e for e in lines[marks[-1]:] if e["d"].get("type") in ("rate_limit_event", "active_goal")], [])
        self.assertEqual(d.log.stands.get("c system ui_status word-count"), None)

    def test_a_log_that_is_gone_or_broken_leaves_the_history_as_the_file_has_it(self):
        talk = course("d5z4e")
        with open(talk.d.log.path, "ab") as f:
            f.write(b'{"s":999,"t":1,"k":"c","d":{"type":"result","uuid":"half')  # (a line a crash left half written)
        d = talk.again()
        self.assertEqual(history(tb.log_of(d)), COURSE)
        os.unlink(d.log.path)
        d = talk.again()
        self.assertEqual(history(tb.log_of(d)), [x for x in COURSE if x.startswith("h ")])
        self.assertEqual(bridge.each_in(os.path.join(d.dir, "no-such-log")), [])

    def test_a_turns_end_is_read_with_the_conversations_own_message_before_it(self):
        # (An agent's steps, live or read back from the agent's file, are not the
        # conversation's messages; the person's message is, as Claude Code says it back.)
        def line(n, kind, d):
            return (json.dumps({"s": n, "t": 1000 + n, "k": kind, "d": d}, separators=(",", ":")) + "\n").encode()  # as the daemon writes them

        log = os.path.join(tempfile.mkdtemp(prefix="mc-test-log-"), "events.jsonl")
        with open(log, "wb") as f:
            f.write(b"".join([
                line(1, "b", {"type": "bridge"}),
                line(2, "h", {"type": "user", "uuid": "u1"}),
                line(3, "h", {"type": "assistant", "uuid": "a1"}),
                line(4, "h", {"type": "assistant", "uuid": "step1", "parent_tool_use_id": "tool1"}),
                line(5, "c", {"type": "result", "uuid": "r1", "subtype": "success"}),
                line(6, "u", {"type": "user", "uuid": "u2", "text": "typed"}),
                line(7, "c", {"type": "user", "uuid": "u2", "parent_tool_use_id": None, "message": {"role": "user", "content": "typed"}}),
                line(8, "c", {"type": "stream_event", "event": {"type": "message_start"}, "uuid": "ev"}),
                line(9, "c", {"type": "assistant", "uuid": "step2", "parent_tool_use_id": "tool2", "message": {}}),
                line(10, "c", {"type": "system", "subtype": "status", "uuid": "st"}),
                line(11, "c", {"type": "result", "uuid": "r2", "subtype": "error_during_execution", "is_error": True}),
                line(12, "c", {"type": "result", "uuid": "r1", "subtype": "success"}),  # read back once more
                line(13, "c", {"type": "result", "subtype": "success"}),  # (one without a name of its own)
            ]))
        self.assertEqual([(uuid, d.get("uuid"), t) for uuid, d, t in bridge.each_in(log)], [("a1", "r1", 1005), ("u2", "r2", 1011), ("u2", None, 1013)])
        self.assertEqual([d.get("uuid") for _, d, _ in bridge.each_in(log, most=2)], ["r2", None])

    def test_the_box_names_the_model_that_wrote_the_last_answer(self):
        # A model the person chose, and since then an answer by another model (the
        # session's was overloaded for a turn): behind the history the choice read as
        # the newer word, and the box named the session's model.
        talk = Course("d5z4m", model="sonnet")
        d, claude = talk.d, talk.claude
        talk.turn()
        d.handle({"op": "control", "request": {"subtype": "set_model", "model": "haiku"}})
        tb.answer_to(d, claude, "set_model", {"model": "claude-haiku-9"})
        talk.answered_by("claude-other")
        with t4.quiet():
            self.assertTrue(d.log_over())
        after = talk.lines()
        said = [t4.what(e) for e in after]
        self.assertNotIn("u control_request set_model", said)
        # The name the model was chosen by is the one a start now would be told.
        start = [e for e in after if e["d"].get("type") == "spawn"]
        self.assertEqual([(e["d"]["model"], d.opts["model"]) for e in start], [("haiku", "haiku")])
        # A choice with no answer since is the newest word, and stands behind the history.
        d.handle({"op": "control", "request": {"subtype": "set_model", "model": "opus"}})
        tb.answer_to(d, claude, "set_model", {"model": "claude-opus-9"})
        with t4.quiet():
            self.assertTrue(d.log_over())
        said = [t4.what(e) for e in talk.lines()]
        self.assertEqual(said[said.index("b history_end") + 1:][-5:-2], ["c system init", "u control_request set_model", "c control_response"])


if __name__ == "__main__":
    unittest.main()
