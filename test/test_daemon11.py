"""Pass 6, the daemon's side (6D1-6D6, 6H6's part of bridge.py).
Run: python3 -m unittest discover -s test -p 'test_daemon11.py'
"""
import base64
import fcntl
import json
import os
import signal
import socket
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb
from test_daemon9a import OLD, a_command_that_waits, ensure, let_go
from test_silent import slot_with

bridge = tb.bridge


class NothingWouldEndWithIt(unittest.TestCase):
    """One answer to "would anything end with this daemon?", for the daemon asked to stop
    if it rests, for `ensure` that reads a daemon's `status`, and for `ensure` over a
    daemon that gives no answer (6H6: three copies, the last without `scheduled`)."""

    HOLDS = ({"pending": ["r1"]}, {"shells": 1}, {"background": 2}, {"scheduled": True})

    def test_what_a_daemon_says_of_itself_is_read_one_way(self):
        for state in ("idle", "exited", "stopped", "starting"):
            self.assertTrue(bridge.rests({"state": state, "pending": [], "shells": 0, "background": 0, "scheduled": False}), state)
            for held in self.HOLDS:
                self.assertFalse(bridge.rests(dict({"state": state}, **held)), (state, held))
        for state in ("running", "requires_action", None):
            self.assertFalse(bridge.rests({"state": state}), state)

    def test_the_daemon_answers_by_it(self):
        d, _claude = tb.running("d11h6a")
        d.state = "idle"
        self.assertEqual((d.rests(), bridge.rests(d.meta())), (True, True))
        d.wakes.until["loop"] = bridge.now_ms() + 600000  # a loop's next wake-up
        self.assertTrue(d.wakes.scheduled)
        self.assertEqual((d.rests(), bridge.rests(d.meta())), (False, False))

    def test_a_silent_daemon_that_keeps_a_schedule_is_left_as_it_is(self):
        # Told to end, its schedule went with it: the status it left says that it holds one.
        slot_with("d11h6b", {"state": "idle", "session_id": "S", "scheduled": True}, wrote=bridge.QUIET_S + 30)
        reply, _told, signals = ensure("d11h6b", {}, silent=True)
        self.assertEqual((signals, reply.get("silent"), "start" in reply), ([], True, False))
        # (Without one it is asked again and then told to end, as before: test_silent.py.)

    def test_a_mistake_in_reading_an_answer_is_not_taken_for_no_answer(self):
        # The daemon answered: whatever goes wrong afterwards, it is not told to end.
        def broken(_slot):
            raise RuntimeError("a mistake of the pane's helper")

        slot_with("d11h6c", {"state": "idle", "session_id": "S"}, wrote=bridge.QUIET_S + 30)
        signals = []
        with mock.patch.object(bridge, "last_state_said", broken), mock.patch.object(bridge.os, "kill", lambda pid, sig: signals.append((pid, sig))):
            with self.assertRaises(RuntimeError):
                ensure("d11h6c", {"file": OLD, "state": "idle"})
        self.assertEqual(signals, [])

    def test_no_answer_is_still_no_answer_whatever_the_reason(self):
        for n, error in enumerate((socket.timeout("timed out"), ConnectionRefusedError(111, "refused"), FileNotFoundError(2, "no socket"),
                                   ValueError("no JSON"))):
            def talk(_slot, _cmd, timeout=130, error=error):
                raise error

            with mock.patch.object(bridge, "talk", talk):
                with self.assertRaises(bridge.Silent):
                    bridge.heard("d11h6d%d" % n, {"op": "status"}, 1)


class APidThatIsNotTheDaemon(unittest.TestCase):
    """6D5: the pid file may name another process by now, while a daemon that is starting
    holds the slot and has not written its own number (it reads the old log first).
    `ensure` got no answer, took the process for a hung daemon and told it to end."""

    def a_process(self, *argv):
        child = tb.a_process(*argv)
        self.addCleanup(child.wait, 5)
        self.addCleanup(child.kill)
        return child

    def a_stale_slot(self, slot, pid):
        """The slot as the reviewer's probe left it: a pid file with that number, a state
        file that says idle, a log nobody wrote for ten minutes, and the slot held."""
        folder = bridge.slot_dir(slot)
        slot_with(slot, {"state": "idle", "session_id": "S"}, wrote=600)
        with open(os.path.join(folder, "pid"), "w") as f:
            f.write(str(pid))
        lock = self.lock = tb.held(folder, fcntl.LOCK_EX)
        self.addCleanup(lock.close)
        return folder

    def test_a_process_that_is_no_daemon_of_the_slot_is_not_told_to_end(self):
        victim = self.a_process("something", "else")
        self.a_stale_slot("d11d5a", victim.pid)
        self.assertEqual(bridge.daemon_pid("d11d5a"), victim.pid)  # believed, while the slot is held
        # What it is told is taken where it is said (a look whether a process is there is
        # signal 0, and goes through): 0.3 s of waiting for the process to end proved
        # "not told" only on a machine quick enough to end it in that time.
        told, kill = [], os.kill
        with mock.patch.object(bridge.os, "kill", lambda pid, sig: kill(pid, sig) if sig == 0 else told.append((pid, sig))):
            reply = tb.said(bridge.cmd_ensure, "d11d5a", {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")})
        self.assertEqual((told, victim.poll()), ([], None))
        # The slot is held by a daemon that has not written its number yet: it is starting.
        self.assertEqual(reply, {"started": False, "starting": True, "meta": {"state": "idle", "session_id": "S"}})

    def test_nor_is_it_taken_for_a_daemon_that_was_stopped(self):
        victim = self.a_process("something", "else")
        self.a_stale_slot("d11d5b", victim.pid)
        os.kill(victim.pid, signal.SIGSTOP)
        self.addCleanup(os.kill, victim.pid, signal.SIGCONT)
        self.assertTrue(tb.until(lambda: bridge.is_stopped(victim.pid)))
        reply = tb.said(bridge.cmd_ensure, "d11d5b", {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")})
        self.assertEqual((reply.get("frozen"), reply.get("starting")), (None, True))

    def test_the_slot_s_own_daemon_that_hangs_is_told_to_end_as_before(self):
        hung = self.a_process("serve", "d11d5c")
        self.a_stale_slot("d11d5c", hung.pid)
        # (Its end is waited for, 7D8: a daemon that ends lets go of its slot.)
        threading.Thread(target=lambda: (hung.wait(), self.lock.close()), daemon=True).start()
        reply = tb.said(bridge.cmd_ensure, "d11d5c", {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")})
        self.assertEqual(hung.wait(5), -signal.SIGTERM)
        self.assertIn("serve", reply["start"]["argv"])


class APaneThatOnlyOpens(unittest.TestCase):
    """6D6: asked plainly (a pane opens, or connects again: after every install each
    does), `ensure` replaced a daemon of an older build whose Claude Code was not
    running, and the daemon that replaced it started Claude Code: a conversation whose
    Claude Code had crashed, or that was open in a terminal which has quit since, ran
    again with nobody asking. Only the person's own word starts it (`--wake`)."""

    def test_asked_plainly_a_daemon_whose_claude_code_does_not_run_stays(self):
        for n, state in enumerate(("exited", "stopped")):
            meta = {"file": OLD, "state": state}
            reply, told, signals = ensure("d11d6a%d" % n, meta)
            self.assertEqual((reply, [cmd["op"] for cmd in told], signals),
                             ({"started": False, "meta": meta, "stale": True, "asleep": True}, ["status"], []), state)

    def test_asked_for_by_the_person_it_is_replaced(self):
        for n, state in enumerate(("exited", "stopped")):
            reply, told, _ = ensure("d11d6b%d" % n, {"file": OLD, "state": state}, wake=True)
            self.assertEqual(([cmd["op"] for cmd in told], reply["name"], "serve" in reply["start"]["argv"]),
                             (["status", "stop"], "mc-d11d6b%d" % n, True), state)

    def test_one_whose_claude_code_runs_and_rests_is_replaced_whoever_asks(self):
        for n, how in enumerate(({}, {"wake": True}, {"replace": True})):
            reply, told, _ = ensure("d11d6c%d" % n, {"file": OLD, "state": "idle"}, **how)
            self.assertEqual(([cmd["op"] for cmd in told], "start" in reply), (["status", "stop"], True), how)

    def test_one_of_this_build_is_left_whoever_asks(self):
        this = os.path.abspath(bridge.__file__)
        for n, how in enumerate(({}, {"wake": True})):
            meta = {"file": this, "state": "exited"}
            reply, told, _ = ensure("d11d6d%d" % n, meta, **how)
            self.assertEqual((reply, [cmd["op"] for cmd in told]), ({"started": False, "meta": meta, "stale": False}, ["status"]), how)

    def test_the_flag_as_the_pane_writes_it(self):
        self.assertEqual(bridge.parse_flags(["t", "--cwd", "/w", "--wake"])[0], {"cwd": "/w", "wake": True})


def status_of(slot, given=None):
    """`bridge.py status <slot> [--opts …] --cut`, as the pane asks it for what a start is
    given (transport.js `startedWith`: with the cut looked at, 8P1)."""
    argv = ["bridge.py", "status", slot]
    if given is not None:
        argv += ["--opts", base64.b64encode(json.dumps(given).encode()).decode()]
    argv.append("--cut")
    with mock.patch.object(sys, "argv", argv):
        return tb.said(bridge.main)


def started_by_ensure(slot, cwd, given=None):
    """The options `ensure` packs for the slot's next daemon, started at the person's
    word: asked plainly, a conversation whose daemon ended by itself stays asleep (7R4)."""
    args = {"cwd": cwd, "wake": True}
    if given is not None:
        args["opts"] = base64.b64encode(json.dumps(given).encode()).decode()
    argv = tb.said(bridge.cmd_ensure, slot, args)["start"]["argv"]
    return json.loads(base64.b64decode(argv[argv.index("--opts") + 1]))


class WhatAStartIsGiven(unittest.TestCase):
    """6D2: "bypass permissions" chosen in a pane lasts while its daemon does. `ensure`
    left it out of the next daemon's start, and the pane's /terminal read the slot's kept
    options itself, bypass and all: a conversation that slept went on in a terminal in
    the mode chosen days before. One rule now (start_opts), said to the pane by `status`."""

    def asleep_with_bypass(self, slot):
        d, claude = tb.running(slot)
        d.session_id = "sess-" + slot
        d.handle({"op": "control", "request": {"subtype": "set_permission_mode", "mode": "bypassPermissions"}})
        tb.answer_to(d, claude, "set_permission_mode", {"mode": "bypassPermissions"})
        self.assertEqual(d.opts.get("mode"), "bypassPermissions")
        return d

    def test_a_daemon_that_lives_says_the_mode_chosen_in_it(self):
        d = self.asleep_with_bypass("d11d2a")
        status = status_of("d11d2a")
        self.assertEqual((status["alive"], status["start"].get("mode")), (True, "bypassPermissions"))
        self.assertEqual(status["start"], status["meta"]["opts"])

    def test_a_slot_that_sleeps_starts_without_it_in_a_daemon_and_in_a_terminal_alike(self):
        d = self.asleep_with_bypass("d11d2b")
        d.handle({"op": "stop", "wait": True})
        d.lock.close()
        status = status_of("d11d2b")
        # The file keeps it; a start is not given it.
        self.assertEqual((status["alive"], status["meta"]["opts"].get("mode")), (False, "bypassPermissions"))
        self.assertNotIn("mode", status["start"])
        packed = started_by_ensure("d11d2b", d.cwd)
        self.assertNotIn("mode", packed)
        # One rule: apart from what `ensure` adds for a daemon (the folder, the conversation), the same options.
        self.assertEqual({k: v for k, v in packed.items() if k not in ("cwd", "resume")}, {k: v for k, v in status["start"].items() if k not in ("cwd", "resume")})

    def test_a_pane_whose_props_ask_for_it_still_gets_it(self):
        d = self.asleep_with_bypass("d11d2c")
        d.handle({"op": "stop", "wait": True})
        d.lock.close()
        given = {"mode": "bypassPermissions", "model": "haiku"}
        self.assertEqual(status_of("d11d2c", given)["start"].get("mode"), "bypassPermissions")
        self.assertEqual(started_by_ensure("d11d2c", d.cwd, given).get("mode"), "bypassPermissions")
        # Another mode kept is kept, whatever the props say (the slot has a conversation).
        bridge.write_json(os.path.join(d.dir, "meta.json"), {"session_id": "S", "opts": {"mode": "plan", "env": {"A": "1"}}})
        # (The environment is the pane's to give, never the slot file's: 10S1.)
        self.assertEqual(status_of("d11d2c", {"mode": "acceptEdits", "effort": "high"})["start"], {"mode": "plan", "effort": "high"})
        self.assertEqual(status_of("d11d2c", {"effort": "high", "env": {"B": "2"}})["start"], {"mode": "plan", "env": {"B": "2"}, "effort": "high"})

    def test_a_slot_that_keeps_nothing_starts_with_what_the_pane_was_opened_with(self):
        given = {"model": "haiku", "env": {"CLAUDE_CONFIG_DIR": "/tmp/own"}}
        # (And beside it, asked as the pane's /terminal asks: what a terminal is given on top, 11S1,
        # and which of a Claude Code session's markers the environment here holds, 24Q4.)
        self.assertEqual(status_of("d11d2d", given), {"alive": False, "meta": None, "log": False, "start": given,
                                                      "terminal": dict(bridge.for_terminal(given), drop_env=bridge.markers_in(os.environ))})
        self.assertEqual(status_of("d11d2d")["start"], {})
        # A state file whose options are no options (cut off, written by hand): the same, and `ensure` starts all the same.
        for n, kept in enumerate((None, "haiku", ["x"], 7)):
            slot = "d11d2e%d" % n
            os.makedirs(bridge.slot_dir(slot), exist_ok=True)
            bridge.write_json(os.path.join(bridge.slot_dir(slot), "meta.json"), {"session_id": "S", "opts": kept})
            self.assertEqual(status_of(slot, given)["start"], given, kept)
            self.assertEqual(started_by_ensure(slot, tempfile.mkdtemp(prefix="mc-test-cwd-"), given)["model"], "haiku", kept)

    def test_the_rule_itself(self):
        # Before the slot has a conversation the props win; with one, what the slot keeps.
        self.assertEqual(bridge.start_opts({"opts": {"model": "a", "x": 1}}, {"model": "b"}), {"model": "b", "x": 1})
        self.assertEqual(bridge.start_opts({"session_id": "S", "opts": {"model": "a"}}, {"model": "b", "y": 2}), {"model": "a", "y": 2})
        # A worktree is for the first conversation only.
        self.assertEqual(bridge.start_opts({"session_id": "S", "opts": {}}, {"worktree": True}), {})
        self.assertEqual(bridge.start_opts({"opts": {"moved": True}}, {"worktree": True}), {"moved": True})
        self.assertEqual(bridge.start_opts({}, {"worktree": "w"}), {"worktree": "w"})


WENT_ON = ("This conversation went on somewhere else after you went back to an earlier message, so that point no longer "
           "holds. It is shown whole, as it is now.")


def shown(d):
    """The conversation as the daemon's log last read it back: each message's words."""
    log = tb.log_of(d)
    begun = max(n for n, e in enumerate(log) if e["d"].get("type") == "history_begin")
    return [e["d"]["message"]["content"][0]["text"] for e in log[begun:] if e["k"] == "h"]


def more(path, *entries):
    """Lines added to a session's file, written as Claude Code writes them (no spaces)."""
    with open(path, "a") as f:
        for e in entries:
            f.write(json.dumps(e, separators=(",", ":")) + "\n")


class ACutThatNoLongerHolds(unittest.TestCase):
    """6D1: "Restore conversation" cuts the conversation at an entry (`at`), kept until a
    turn is said after it. The cut outlived a hand-over to a terminal and a sleep: the
    terminal takes no cut and goes on with the conversation as it was, and the next
    message in the pane started Claude Code cut at the old point, before everything said
    in the terminal, without a word. A cut holds only while the conversation's file
    still ends where it ended when the cut was made."""

    def rewound(self, slot, **how):
        """A conversation of two turns, taken back to before its second message."""
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.sid = "sess-%s-%d" % (slot, os.getpid())
        self.path = tb.transcript(self.sid, cwd, [tb.said_by("user", "u1", None, "first"), tb.said_by("assistant", "a1", "u1", "answer one"),
                                                  tb.said_by("user", "u2", "a1", "second"), tb.said_by("assistant", "a2", "u2", "answer two")])
        d = tb.a_daemon(slot, cwd=cwd, resume=self.sid)
        d.spawn(d.session_id)
        self.assertEqual(d.handle(dict({"op": "rewind", "uuid": "u2", "conversation": True}, **how)), {"ok": True, "text": "second"})
        return d

    def the_next_daemon(self, d):
        """The daemon is gone (a sleep, a hand-over); the one `ensure` starts next, from what the slot's file keeps."""
        d.handle({"op": "stop", "wait": True})
        d.lock.close()
        opts = started_by_ensure(d.slot, d.cwd)
        after = tb.a_daemon(d.slot, **opts)
        after.spawn(after.session_id)
        return after

    def in_a_terminal(self):
        """What a terminal's Claude Code adds: it goes on from the conversation's last message."""
        more(self.path, tb.said_by("user", "u3", "a2", "said in the terminal"), tb.said_by("assistant", "a3", "u3", "answered in the terminal"))

    def cut(self, d):
        return tb.flag(d.started[-1].argv, "--resume"), tb.flag(d.started[-1].argv, "--resume-session-at")

    def test_the_cut_is_kept_with_where_the_file_ended(self):
        d = self.rewound("d11d1a")
        self.assertEqual((d.opts.get("at"), d.opts.get("at_end"), self.cut(d), shown(d)), ("a1", "a2", (self.sid, "a1"), ["first", "answer one"]))
        self.assertEqual(tb.notes(d, "error"), [])

    def test_it_holds_through_a_sleep_while_nothing_was_said_since(self):
        d = self.rewound("d11d1b")
        after = self.the_next_daemon(d)
        self.assertEqual((self.cut(after), shown(after), after.opts.get("at_end")), ((self.sid, "a1"), ["first", "answer one"], "a2"))
        # And through /restart and a wake in the same daemon.
        after.handle({"op": "restart", "resume": True, "reason": "restart"})
        self.assertEqual(self.cut(after), (self.sid, "a1"))
        after.started[-1].end(0)
        self.assertTrue(tb.until(lambda: after.state == "exited"))
        self.assertTrue(after.handle({"op": "user", "text": "on", "uuid": "m1"})["ok"])
        self.assertEqual((self.cut(after), tb.notes(after, "error")), ((self.sid, "a1"), []))

    def test_what_was_said_in_a_terminal_meanwhile_is_not_cut_away(self):
        d = self.rewound("d11d1c")
        d.handle({"op": "stop", "wait": True, "handoff": "terminal"})
        d.lock.close()
        self.in_a_terminal()
        opts = started_by_ensure("d11d1c", d.cwd)
        self.assertEqual(opts.get("at"), "a1")  # the slot's file still has it: the start looks
        after = tb.a_daemon("d11d1c", **opts)
        after.spawn(after.session_id)
        self.assertEqual(self.cut(after), (self.sid, None))
        self.assertEqual(shown(after), ["first", "answer one", "second", "answer two", "said in the terminal", "answered in the terminal"])
        self.assertEqual(("at" in after.opts, "at_end" in after.opts, after.meta()["opts"].get("at")), (False, False, None))
        # Said in the pane, once, behind the conversation as it is read back.
        self.assertEqual([note["text"] for note in tb.notes(after, "error")], [WENT_ON])
        log = tb.log_of(after)
        told = [n for n, e in enumerate(log) if e["d"].get("text") == WENT_ON][0]
        self.assertGreater(told, max(n for n, e in enumerate(log) if e["k"] == "h"))

    def test_nor_after_a_sleep_and_a_claude_code_of_the_person_s_own(self):
        d = self.rewound("d11d1d")
        d.handle({"op": "stop", "wait": True})
        d.lock.close()
        self.in_a_terminal()
        after = tb.a_daemon("d11d1d", **started_by_ensure("d11d1d", d.cwd))
        after.spawn(after.session_id)
        self.assertEqual((self.cut(after), shown(after)[-1], [note["text"] for note in tb.notes(after, "error")]),
                         ((self.sid, None), "answered in the terminal", [WENT_ON]))

    def test_a_wake_in_the_same_daemon_looks_too(self):
        # Claude Code ended here, the person went on in a terminal, then a message in the pane.
        d = self.rewound("d11d1e")
        d.started[-1].end(0)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        self.in_a_terminal()
        self.assertTrue(d.handle({"op": "user", "text": "on", "uuid": "m1"})["ok"])
        self.assertEqual((self.cut(d), "at" in d.opts, [note["text"] for note in tb.notes(d, "error")]), ((self.sid, None), False, [WENT_ON]))

    def test_what_was_written_here_after_the_cut_is_kept_and_nothing_is_said(self):
        # A "!" line, a compaction: they hang on the cut's last entry and end with no turn
        # (num_turns 0), so the cut stood, and the next start cut them away again.
        d = self.rewound("d11d1f")
        more(self.path, tb.said_by("user", "b1", "a1", "noted after the cut"), tb.said_by("assistant", "b2", "b1", "and answered"))
        d.on_message({"type": "result", "subtype": "success", "num_turns": 0})
        self.assertEqual(d.opts.get("at"), "a1")
        d.handle({"op": "restart", "resume": True, "reason": "restart"})
        self.assertEqual((self.cut(d), "at" in d.opts), ((self.sid, None), False))
        self.assertEqual(shown(d), ["first", "answer one", "noted after the cut", "and answered"])
        self.assertEqual(tb.notes(d, "error"), [])

    def test_a_copy_is_cut_where_it_was_cut_whatever_the_original_went_on_to(self):
        d = self.rewound("d11d1g", fork=True)
        self.in_a_terminal()
        after = self.the_next_daemon(d)
        argv = after.started[-1].argv
        self.assertEqual((self.cut(after), "--fork-session" in argv, tb.notes(after, "error")), ((self.sid, "a1"), True, []))

    def test_a_turn_after_the_cut_ends_it_with_its_mark(self):
        d = self.rewound("d11d1h")
        d.on_message({"type": "result", "subtype": "success", "num_turns": 1})
        self.assertEqual(("at" in d.opts, "at_end" in d.opts), (False, False))
        # So does a new conversation, and another one. (Another: asked for by its own
        # name the slot's conversation is still the slot's, cut as it is: 8D1.)
        for n, restart in enumerate(({"resume": False, "reason": "clear"}, {"resume": None, "reason": "resume"})):
            d = self.rewound("d11d1i%d" % n)
            if restart["resume"] is None:
                restart["resume"] = self.sid + "-other"
                tb.transcript(restart["resume"], d.cwd, [tb.said_by("user", "o1", None, "elsewhere"), tb.said_by("assistant", "o2", "o1", "yes")])
            d.handle(dict({"op": "restart"}, **restart))
            self.assertEqual(("at" in d.opts, "at_end" in d.opts), (False, False), restart)

    def test_a_second_cut_has_its_own_mark_and_a_cut_passed_on_keeps_the_first_one_s(self):
        d = self.rewound("d11d1j")
        more(self.path, tb.said_by("user", "b1", "a1", "noted after the cut"))
        # (Passed on by a wake while the file moved: the mark is the cut's own, so the start sees it.)
        self.assertEqual(d.opts["at_end"], "a2")
        d.cut_at("a1", self.sid)
        self.assertEqual(d.opts["at_end"], "a2")
        d.cut_at("u1", self.sid)
        self.assertEqual((d.opts["at"], d.opts["at_end"]), ("u1", "b1"))

    def test_a_cut_kept_by_an_older_build_is_believed_once_and_marked(self):
        d = self.rewound("d11d1k")
        d.handle({"op": "stop", "wait": True})
        d.lock.close()
        meta = bridge.read_json(os.path.join(d.dir, "meta.json"))
        del meta["opts"]["at_end"]  # as a daemon of the build before left it
        bridge.write_json(os.path.join(d.dir, "meta.json"), meta)
        after = tb.a_daemon("d11d1k", **started_by_ensure("d11d1k", d.cwd))
        after.spawn(after.session_id)
        self.assertEqual((self.cut(after), after.opts.get("at_end")), ((self.sid, "a1"), "a2"))

    def test_where_a_file_ends(self):
        folder = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = os.path.join(folder, "s.jsonl")
        self.assertIsNone(bridge.ends_at(path))
        open(path, "w").close()
        self.assertIsNone(bridge.ends_at(path))
        more(path, tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1"))
        self.assertEqual(bridge.ends_at(path), "a1")
        # Not a bookkeeping line, a line without a number, an agent's, or half a line.
        more(path, {"type": "file-history-snapshot", "messageId": "a1", "uuid": "f1"}, {"type": "progress", "uuid": "p1", "parentUuid": "a1"},
             {"type": "custom-title", "customTitle": "x"}, dict(tb.said_by("assistant", "s1", "a1"), isSidechain=True))
        with open(path, "a") as f:
            f.write('{"type":"user","uuid":"cut-off"')
        self.assertEqual(bridge.ends_at(path), "a1")
        self.assertEqual((bridge.went_on_from(path, "a1"), bridge.went_on_from(path, "u1"), bridge.went_on_from(path, None)), (False, True, False))
        with open(path, "a") as f:
            f.write("\n")
        more(path, tb.said_by("user", "u2", "a1"))
        self.assertEqual((bridge.ends_at(path), bridge.went_on_from(path, "a1")), ("u2", True))


class AShellLineSentAgain(unittest.TestCase):
    """6D4: a "!" line whose answer was lost on the way read "Not run: no answer" in the
    pane although it ran, and Enter ran it a second time. It has a uuid now, as a message
    has, and the daemon takes a line it has taken already for the same one (`again`)."""

    def ran(self, d, uuid):
        return tb.until(lambda: any(note.get("uuid") == uuid for note in tb.notes(d, "bash_done")))

    def test_the_same_line_sent_again_is_not_run_twice(self):
        d, _claude = tb.running("d11d4a")
        out = os.path.join(d.cwd, "ran.txt")
        line = {"op": "bash", "command": "echo x >> %s" % out, "uuid": "b1"}
        self.assertEqual(d.handle(dict(line)), {"ok": True})
        self.assertTrue(self.ran(d, "b1"))
        self.assertEqual(d.handle(dict(line)), {"ok": True, "again": True})
        # Another line, or one without a name (an older pane's): run, as before.
        self.assertEqual(d.handle(dict(line, uuid="b2")), {"ok": True})
        self.assertTrue(self.ran(d, "b2"))
        self.assertEqual(d.handle({"op": "bash", "command": line["command"]}), {"ok": True})
        self.assertTrue(tb.until(lambda: len(tb.notes(d, "bash_done")) == 3))
        with open(out) as f:
            self.assertEqual(f.read(), "x\nx\nx\n")
        self.assertEqual([e["d"]["uuid"] for e in tb.log_of(d) if e["k"] == "u" and e["d"].get("type") == "bash"][:2], ["b1", "b2"])

    def test_nor_while_it_still_runs(self):
        d, _claude = tb.running("d11d4b")
        out = os.path.join(d.cwd, "ran.txt")
        # It runs until this test lets it go, however the test ends (a loop of its own
        # here went on for good when an assertion failed before the gate was opened).
        waits, gate = a_command_that_waits(self)
        line = {"op": "bash", "command": "echo x >> %s; %s" % (out, waits["command"]), "uuid": "b1"}
        self.assertEqual(d.handle(dict(line)), {"ok": True})
        self.assertTrue(tb.until(lambda: os.path.exists(out)))
        self.assertEqual(d.handle(dict(line)), {"ok": True, "again": True})
        let_go(gate)
        self.assertTrue(self.ran(d, "b1"))
        with open(out) as f:
            self.assertEqual(f.read(), "x\n")

    def test_a_line_that_was_refused_is_taken_when_it_comes_again(self):
        # Not taken (the folder's question waits): the same line, sent again after the yes, runs.
        d, _claude = tb.running("d11d4c")
        d.wants_trust = True
        line = {"op": "bash", "command": "true", "uuid": "b1"}
        self.assertEqual(d.handle(dict(line))["ok"], False)
        d.wants_trust = None
        self.assertEqual(d.handle(dict(line)), {"ok": True})
        self.assertTrue(self.ran(d, "b1"))

    def test_a_message_and_a_line_are_told_apart_by_their_names_alone(self):
        # One list for both: what the person sent that this daemon took, by its uuid.
        d, _claude = tb.running("d11d4d")
        self.assertEqual(d.handle({"op": "user", "text": "hello", "uuid": "m1"}), {"ok": True})
        self.assertEqual(d.handle({"op": "bash", "command": "true", "uuid": "b1"}), {"ok": True})
        self.assertEqual((d.handle({"op": "user", "text": "hello", "uuid": "m1"}), d.handle({"op": "bash", "command": "true", "uuid": "b1"})),
                         ({"ok": True, "again": True}, {"ok": True, "again": True}))


if __name__ == "__main__":
    unittest.main()
