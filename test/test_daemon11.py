"""Pass 6, the daemon's side (6D1-6D6, 6H6's part of bridge.py).
Run: python3 -m unittest discover -s test -p 'test_daemon11.py'
"""
import base64
import fcntl
import json
import os
import signal
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

import test_bridge as tb
from test_daemon9a import OLD, ensure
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
        lock = tb.held(folder, fcntl.LOCK_EX)
        self.addCleanup(lock.close)
        return folder

    def test_a_process_that_is_no_daemon_of_the_slot_is_not_told_to_end(self):
        victim = self.a_process("something", "else")
        self.a_stale_slot("d11d5a", victim.pid)
        self.assertEqual(bridge.daemon_pid("d11d5a"), victim.pid)  # believed, while the slot is held
        reply = tb.said(bridge.cmd_ensure, "d11d5a", {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")})
        with self.assertRaises(subprocess.TimeoutExpired):
            victim.wait(0.3)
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
    """`bridge.py status <slot> [--opts …]`, as the pane asks it."""
    argv = ["bridge.py", "status", slot]
    if given is not None:
        argv += ["--opts", base64.b64encode(json.dumps(given).encode()).decode()]
    with mock.patch.object(sys, "argv", argv):
        return tb.said(bridge.main)


def started_by_ensure(slot, cwd, given=None):
    """The options `ensure` packs for the slot's next daemon."""
    args = {"cwd": cwd}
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
        self.assertEqual(status_of("d11d2c", {"mode": "acceptEdits", "effort": "high"})["start"], {"mode": "plan", "env": {"A": "1"}, "effort": "high"})

    def test_a_slot_that_keeps_nothing_starts_with_what_the_pane_was_opened_with(self):
        given = {"model": "haiku", "env": {"CLAUDE_CONFIG_DIR": "/tmp/own"}}
        self.assertEqual(status_of("d11d2d", given), {"alive": False, "meta": None, "log": False, "start": given})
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


if __name__ == "__main__":
    unittest.main()
