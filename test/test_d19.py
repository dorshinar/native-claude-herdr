"""Pass 19, the daemon (19D1 to 19D6).

19D1: what a "!" line left running with its output attached (`!npm run dev &`) is work of
the person's that ends with the daemon, and was counted by nothing: the daemon said that
it rested, was replaced by every install and put to sleep half an hour after its tab was
last shown, and the job ended without a word. It counts as a "!" line that runs does
(`shells_held`: in what the daemon says of itself, and in what the main loop asks before
it stops for being unread), for as long as it lives; and where the daemon ends all the
same (the person's own word, a day with nobody looking) the log says which line's job
was ended, before it is.
Run: timeout 200 python3 -m unittest discover -s test -p 'test_d19.py' -v
"""
import json
import os
import signal
import subprocess
import sys
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb
from test_daemon9a import OLD, a_command_that_waits, let_go

bridge = tb.bridge
MIN, DAY = 60, 24 * 3600


def asked_to_replace(d):
    """`ensure --replace`, as the pane's clock asks it of a newer build's helper, over the
    real daemon `d`: every answer is the daemon's own, of an older build's file. The
    answer, and what the daemon was told."""
    told = []

    def talk(_slot, cmd, timeout=130):
        told.append(cmd["op"])
        reply = d.handle(dict(cmd))
        return dict(reply, meta=dict(reply["meta"], file=OLD)) if isinstance(reply.get("meta"), dict) else reply

    with mock.patch.object(bridge, "daemon_pid", lambda _slot: None if d.stopping else 4242), mock.patch.object(bridge, "talk", talk), \
            mock.patch.object(bridge, "is_daemon", lambda pid, _slot: pid == 4242), \
            mock.patch.object(bridge, "is_stopped", lambda pid: False), mock.patch.object(bridge.os, "kill", lambda pid, sig: told.append(("signal", pid))):
        reply = tb.said(bridge.cmd_ensure, d.slot, {"cwd": d.cwd, "replace": True})
    return reply, told


def ended(d):
    """The log's lines for what "!" lines left running and the daemon's end ended."""
    return [note for note in tb.notes(d, "error") if "left" in note]


class AJobALineLeftRunning(unittest.TestCase):
    """19D1. The table: what the daemon says of itself, whether it rests, whether it is
    put to sleep unread, whether a newer build replaces it × nothing of the person's
    runs, a "!" line runs, a line left a job running, that job is over."""

    def setUp(self):
        self.pids = []
        self.addCleanup(self.end_mine)

    def end_mine(self):
        # Only what this class started, by the numbers its own commands wrote.
        for pid in self.pids:
            try:
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass

    def resting(self, slot):
        d, claude = tb.running(slot)
        d.env["SHELL"] = "/bin/sh"
        tb.answer_to(d, claude, "initialize", {})
        d.state, d.at_rest = "idle", True
        return d

    def leaves(self, d, uuid="b1", seconds=25):
        """A "!" line whose shell is over at once and leaves a `sleep` with the line's
        output: the line as it was run, and the job's number (its group is the line's)."""
        pidfile = os.path.join(d.cwd, "pid-%s" % uuid)
        line = "sleep %d & echo $! > %s; echo started" % (seconds, pidfile)
        self.assertEqual(d.handle({"op": "bash", "command": line, "uuid": uuid, "timeout": 15}), {"ok": True})
        done = lambda: [note for note in tb.notes(d, "bash_done") if note.get("uuid") == uuid]  # noqa: E731
        self.assertTrue(tb.until(done, 10), "the line's row never ended")
        self.assertEqual((done()[0]["stdout"], done()[0]["code"]), ("started\n", 0))
        self.assertTrue(tb.until(lambda: not d.shells, 5))
        with open(pidfile) as f:
            self.pids.append(int(f.read()))
        return line, self.pids[-1]

    def cells(self, d):
        """What is asked of a daemon without ending it: what it says of itself, whether
        that rests (both doors), whether it stops unread: after 31 minutes, 6 minutes
        after the pane said it closed, after a day."""
        meta = d.meta()
        asked = lambda quiet, detached=None: bridge.should_reap(quiet, d.state, d.pending, d.background, d.wakes.scheduled,  # noqa: E731
                                                                 detached, d.shells_held())
        return (meta["shells"], bridge.rests(meta), d.rests(), asked(31 * MIN), asked(6 * MIN, time.time()), asked(DAY + 1))

    def stays(self, d):
        """Asked to stop if it rests, and asked for by a newer build: it stays, twice."""
        reply = d.handle({"op": "stop", "resting": True})
        self.assertEqual((reply.get("ok"), reply.get("busy"), reply["meta"]["shells"], d.stopping), (False, True, 1, False))
        reply, told = asked_to_replace(d)
        self.assertEqual((told, reply["started"], reply["stale"], "start" in reply, d.stopping), (["status"], False, True, False, False))
        self.assertEqual(reply["meta"]["shells"], 1)

    def goes(self, d):
        reply, told = asked_to_replace(d)
        self.assertEqual((told, d.stopping, d.replaced), (["status", "stop"], True, True))
        self.assertIn("serve", reply["start"]["argv"])

    def test_nothing_of_the_persons_runs(self):
        d = self.resting("d19d1a")
        self.assertEqual(self.cells(d), (0, True, True, True, True, True))
        self.goes(d)

    def test_a_line_that_runs(self):
        d = self.resting("d19d1b")
        line, gate = a_command_that_waits(self)
        self.assertEqual(d.handle(line), {"ok": True})
        self.assertTrue(tb.until(lambda: [e for e in tb.log_of(d) if e["d"].get("type") == "bash"]))
        self.assertEqual(self.cells(d), (1, False, False, False, False, True))
        self.stays(d)
        let_go(gate)
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells))
        self.assertEqual(self.cells(d), (0, True, True, True, True, True))
        self.goes(d)

    def test_a_job_a_line_left_running(self):
        d = self.resting("d19d1c")
        _line, job = self.leaves(d)
        self.assertEqual(len(d.shells_left), 1)
        self.assertTrue(bridge.group_there(d.shells_left[0][0]))
        # (The line's row is over, and no "!" line runs: the job alone holds the daemon.)
        self.assertEqual((len(d.shells), d.state_said()), (0, "idle"))
        self.assertEqual(self.cells(d), (1, False, False, False, False, True))
        self.stays(d)
        # And as often as it is asked: no look takes the job off the list.
        self.assertEqual(self.cells(d), (1, False, False, False, False, True))
        os.kill(job, 0)  # (it runs on)

    def test_a_job_that_is_over(self):
        d = self.resting("d19d1d")
        _line, job = self.leaves(d)
        self.assertEqual(self.cells(d)[:3], (1, False, False))
        group = d.shells_left[0][0]
        os.kill(job, signal.SIGTERM)  # (it ends by itself, as far as the daemon knows)
        self.assertTrue(tb.until(lambda: not bridge.group_there(group), 5))
        # Whoever asks sees it at once: the main loop has not looked (none runs here).
        self.assertEqual(len(d.shells_left), 1)
        self.assertEqual(self.cells(d), (0, True, True, True, True, True))
        self.goes(d)

    def test_two_lines_each_left_one(self):
        d = self.resting("d19d1e")
        _line, first = self.leaves(d, "b1")
        _line, second = self.leaves(d, "b2")
        self.assertEqual(self.cells(d)[:3], (2, False, False))
        group = d.shells_left[0][0]
        os.kill(first, signal.SIGTERM)
        self.assertTrue(tb.until(lambda: not bridge.group_there(group), 5))
        self.assertEqual(self.cells(d), (1, False, False, False, False, True))
        os.kill(second, 0)

    def test_the_rule_itself(self):
        reap = bridge.should_reap
        for state in ("idle", "exited", "starting"):
            self.assertTrue(reap(31 * MIN, state), state)
            self.assertFalse(reap(31 * MIN, state, shells=1), state)
            self.assertFalse(reap(23 * 3600, state, shells=1, detached=1700000000.0), state)
            self.assertFalse(reap(DAY, state, shells=2), state)
            # Nobody looked for a day: it goes, as with anything else it holds.
            self.assertTrue(reap(DAY + 1, state, shells=1), state)
        self.assertTrue(reap(6 * MIN, "idle", detached=1700000000.0, shells=0))

    def test_the_slots_file_says_that_the_daemon_holds_one(self):
        # (For whoever reads it of a daemon that gives no answer: it is not told to end.)
        d = self.resting("d19d1f")
        _line, job = self.leaves(d)
        kept = lambda: bridge.read_json(os.path.join(d.dir, "meta.json"), {})  # noqa: E731
        self.assertTrue(tb.until(lambda: kept().get("shells") == 1, 5), kept().get("shells"))
        self.assertFalse(bridge.rests(kept()))
        group = d.shells_left[0][0]
        os.kill(job, signal.SIGTERM)
        self.assertTrue(tb.until(lambda: not bridge.group_there(group), 5))
        d.tend_left()  # (the main loop's look, once a second)
        self.assertEqual((d.shells_left, d.left_by, kept().get("shells")), ([], {}, 0))
        self.assertTrue(bridge.rests(kept()))

    def a_group(self, seconds=20):
        """A process of this test's in a group of its own, as what a line left: ended by
        the test's end at the latest."""
        mine = subprocess.Popen([sys.executable, "-I", "-S", "-c", "import time; time.sleep(%d)" % seconds], start_new_session=True)
        self.pids.append(mine.pid)
        self.addCleanup(mine.wait, 10)
        return mine

    def waiting(self):
        """A thread that lives until the test is over, as one that still reads a line's output."""
        over = threading.Event()
        self.addCleanup(over.set)
        reader = threading.Thread(target=over.wait, args=(30,), daemon=True)
        reader.start()
        return reader

    def looping(self, slot, job, unread):
        """A daemon's own main loop (one that was started for a command and has started no
        Claude Code yet), holding `job` as what a line left, its log unread for so long."""
        d = tb.a_daemon(slot, hold=True)
        d.shells_left, d.left_by = [(job.pid, self.waiting())], {job.pid: "npm run dev &"}
        d.last_read = d.looked_at = time.time()
        d.last_read -= unread
        hold = mock.patch.object(bridge, "HOLD_S", 30.0)
        hold.start()
        thread = threading.Thread(target=d.run)

        def stop():
            d.stopping = True
            d.ending.set()
            thread.join(20)
            hold.stop()

        self.addCleanup(stop)
        thread.start()
        return d, thread

    def test_the_main_loop_does_not_stop_unread_while_the_job_lives_and_does_once_it_is_over(self):
        job = self.a_group()
        d, thread = self.looping("d19d1g", job, 31 * MIN)
        self.assertFalse(tb.until(lambda: d.stopping, 2.5), "put to sleep under the job a line left running")
        self.assertEqual((tb.notes(d, "reaped"), job.poll()), ([], None))
        job.terminate()
        job.wait(10)
        self.assertTrue(tb.until(lambda: d.stopping, 5), "the loop did not see that the job was over")
        thread.join(20)
        self.assertEqual(len(tb.notes(d, "reaped")), 1)
        # Nothing was ended with it: no line says so.
        self.assertEqual(ended(d), [])

    def test_after_a_day_unread_it_goes_and_the_log_says_what_ended_with_it(self):
        job = self.a_group()
        d, thread = self.looping("d19d1h", job, DAY + 60)
        self.assertTrue(tb.until(lambda: d.stopping, 5))
        thread.join(20)
        self.assertEqual(job.wait(10), -signal.SIGTERM)
        kinds = [e["d"].get("type") for e in tb.log_of(d)]
        self.assertEqual([kind for kind in kinds if kind in ("reaped", "error", "bridge_exit")], ["reaped", "error", "bridge_exit"])
        self.assertEqual([note["text"] for note in ended(d)], ["What `!npm run dev &` left running ended with Claude Code."])

    def test_the_persons_stop_ends_it_and_the_log_says_which_line_before_it_is_ended(self):
        job = self.a_group()
        d, thread = self.looping("d19d1i", job, 0)
        self.assertTrue(tb.until(lambda: os.path.exists(os.path.join(d.dir, "sock")), 5))
        said_at_the_signal = []
        real = bridge.signal_group

        def signalled(group, sig):
            said_at_the_signal.append((group, [note["text"] for note in ended(d)]))
            real(group, sig)

        with mock.patch.object(bridge, "signal_group", signalled):
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            thread.join(20)
        self.assertFalse(thread.is_alive())
        words = "What `!npm run dev &` left running ended with Claude Code."
        self.assertEqual(said_at_the_signal, [(job.pid, [words])])
        self.assertEqual(job.wait(10), -signal.SIGTERM)
        log = tb.log_of(d)
        line = [e for e in log if e["d"].get("type") == "error" and "left" in e["d"]]
        self.assertEqual([(e["k"], e["d"]) for e in line], [("b", {"type": "error", "text": words, "left": 1})])
        self.assertEqual(log[-1]["d"]["type"], "bridge_exit")
        # A row that stays: written again behind its message by every later start.
        self.assertEqual(bridge.kept("b", line[0]["d"])[0], bridge.EACH)

    def test_a_real_lines_job_is_named_by_the_line_and_ended(self):
        d = self.resting("d19d1j")
        line, job = self.leaves(d)
        group = d.shells_left[0][0]
        d.end_shells()
        self.assertEqual([note["text"] for note in ended(d)], ["What `!%s` left running ended with Claude Code." % line])
        self.assertTrue(tb.until(lambda: not bridge.group_there(group), 5), "the job was not ended with the daemon")

    def test_no_line_where_nothing_was_ended(self):
        # No job; a line that still runs (its own row says how it ended); a job that
        # was over before the daemon ended; one that left the line's group (9D3).
        d = self.resting("d19d1k")
        d.end_shells()
        line, gate = a_command_that_waits(self)
        self.assertEqual(d.handle(line), {"ok": True})
        self.assertTrue(tb.until(lambda: d.shell_procs))
        d.end_shells()
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells, 10))
        _line, job = self.leaves(d)
        group = d.shells_left[0][0]
        os.kill(job, signal.SIGTERM)
        self.assertTrue(tb.until(lambda: not bridge.group_there(group), 5))
        d.end_shells()
        gone = subprocess.Popen([sys.executable, "-I", "-S", "-c", "pass"], start_new_session=True)
        gone.wait(20)
        d.shells_left, d.left_by = [(gone.pid, self.waiting())], {gone.pid: "setsid server &"}
        told = []
        with mock.patch.object(bridge, "signal_group", lambda pid, sig: told.append(pid)):
            d.end_shells()
        self.assertEqual((told, d.shells_left, d.left_by, ended(d)), ([], [], {}, []))

    def test_a_log_that_cannot_be_told_does_not_keep_the_job(self):
        d = self.resting("d19d1l")
        job = self.a_group()
        d.shells_left = [(job.pid, self.waiting())]
        said = []
        d.say = said.append

        real = d.note

        def note(kind, **data):
            if "left" in data:
                raise OSError(28, "No space left on device")
            return real(kind, **data)

        d.note = note
        d.end_shells()
        self.assertEqual(job.wait(10), -signal.SIGTERM)
        self.assertEqual(len(said), 1)
        self.assertIn("No space left", said[0])

    def test_the_lines_words(self):
        say = bridge.left_ended
        self.assertEqual(say(["npm run dev &"]), "What `!npm run dev &` left running ended with Claude Code.")
        self.assertEqual(say(["a &", "b &"]), "What `!a &`, `!b &` left running ended with Claude Code.")
        # A job whose line is not known (none is, by how the list is made) is counted.
        self.assertEqual(say([None]), "A command left running by a \"!\" line ended with Claude Code.")
        self.assertEqual(say([None, None]), "2 commands left running by a \"!\" line ended with Claude Code.")
        self.assertEqual(say(["a &", None]), "What `!a &` and 1 more left running ended with Claude Code.")
        # Bounded: five lines by their words, 200 characters of each.
        self.assertEqual(say(["%d &" % n for n in range(8)]),
                         "What `!0 &`, `!1 &`, `!2 &`, `!3 &`, `!4 &` and 3 more left running ended with Claude Code.")
        long = say(["x" * 5000])
        self.assertEqual(long, "What `!%s…` left running ended with Claude Code." % ("x" * 200))
        json.dumps(long)


if __name__ == "__main__":
    unittest.main()
