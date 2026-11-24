"""Pass 23, the daemon's items.

23D1: nothing asked whether the daemon is ending between a "!" line's second look
(`woken`, on the line's own thread) and the start of its shell, and the daemon's end
listed the shells that run once. A stop in that moment: the shell was started behind the
list, nobody ended it, the end waited its whole SHELL_SAYS_S for the line's thread, the
slot's file said `shells: 1, shells_ended: true`, and the command ran on with no daemon
and no row's end. The look and the start are one step now, under a lock the end takes
its list under: either the line is told that it was not run (the sentence a line that
is not taken has: `not_run`), or its shell is in the list and is ended.
Run: timeout 200 python3 -m unittest discover -s test -p 'test_d23.py' -v
"""
import os
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb
import test_d21 as d21

bridge = tb.bridge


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
        # once the second ran.
        flag = os.path.join(d.cwd, "second-ran")
        for uuid, command in (("s1", "while [ ! -e %s ]; do sleep 0.05; done; echo s1" % flag), ("s2", "touch %s; echo s2" % flag)):
            self.assertEqual(d.handle({"op": "bash", "command": command, "uuid": uuid, "timeout": 20}), {"ok": True})
            self.assertTrue(tb.until(lambda: any(e["d"].get("uuid") == uuid for e in tb.log_of(d) if e["d"].get("type") == "bash"), 10))
        self.assertTrue(tb.until(lambda: len(tb.notes(d, "bash_done")) == 3, 15))
        self.assertEqual(sorted((note["uuid"], note["stdout"], note["code"]) for note in tb.notes(d, "bash_done")[1:]),
                         [("s1", "s1\n", 0), ("s2", "s2\n", 0)])
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        thread.join(20)
        self.assertFalse(thread.is_alive())


if __name__ == "__main__":
    unittest.main()
