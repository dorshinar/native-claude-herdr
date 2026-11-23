"""Pass 19, the daemon (19D1 to 19D6).

19D1: what a "!" line left running with its output attached (`!npm run dev &`) is work of
the person's that ends with the daemon, and was counted by nothing: the daemon said that
it rested, was replaced by every install and put to sleep half an hour after its tab was
last shown, and the job ended without a word. It counts as a "!" line that runs does
(`shells_held`: in what the daemon says of itself, and in what the main loop asks before
it stops for being unread), for as long as it lives; and where the daemon ends all the
same (the person's own word, a day with nobody looking) the log says which line's job
was ended, before it is.

19D2: a number JSON has no word for (python reads `NaN` and `Infinity` in a file, and
`1e999`, JSON's own grammar, as infinity) in anything shown was written as python's word
for it: the pane's `JSON.parse` refuses the whole line, so the row was missing with
nothing said, and a command's whole answer. One writer for all the pane reads (`as_json`:
the log's lines, every command's answer, the socket's): such a number is null, the line
around it as it was.

19D3: the rows a compaction kept, listed by something that is no list (a number), with a
row that is looked up among them: `read_history` raised. The door held (the history
lost and said, Claude Code started), but with the history went all the daemon knew of
the schedules Claude Code picks up: it took itself for one that wakes for nothing, was
put to sleep after half an hour instead of a day, and the schedule with it.

19D4: a workflow's run whose answer is a row that is no message (`system`) with a
`message` that is a word: what tells the run's rows asked the word for its content, and
the run's rows were lost with a line said.

19D5: a log past LOG_MOST over a file whose reading raises never starts over, and was
tried every ten seconds for the daemon's life, each try a reading of the whole file. The
wait doubles with each try that raised, to ten minutes; a turn's end (the file changed)
is tried at the next look.

19D6: what a guard says of what it caught (`%r`) names the kind and no place: where it
was raised goes to the daemon's terminal beside it (stderr), its last frames, and to no
line of the log.

19Q1: a schedule that comes again and again lives 30 days by default since Claude Code
2.1.330 (7 before), and the answer that made it names its age (`maxAgeMs`; 0: never). The
daemon gave every one seven days: from day 7 on it took itself for one that wakes for
nothing while Claude Code still came for the schedule, was put to sleep half an hour
after its tab was last shown, and the schedule with it. (20Q1: an answer that names no
age is 2.1.328's and lives seven days in either build; thirty are for "never", an age
that is none, and a job first heard of in a list. 20D3: a year at most. test_d20.py.)

19S5: a conversation's id took a leading dash, and an id is an argument of Claude Code's
(`--resume ID`): a file named `--dangerously-skip-permissions.jsonl` among a folder's
conversations was listed, and by a restart that names it or a daemon's options it was
that option of Claude Code's. A conversation's id begins with a letter or a digit.
Run: timeout 200 python3 -m unittest discover -s test -p 'test_d19.py' -v
"""
import ast
import io
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest import mock

import test_bridge as tb
import test_d17 as d17
import test_d18 as d18
import test_daemon7 as t7
import test_daemon8 as t8
import test_feat1 as f1
from test_daemon9a import OLD, a_command_that_waits, ensure, let_go

bridge = tb.bridge
MIN, DAY = 60, 24 * 3600
NAN, INF = float("nan"), float("inf")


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

    def test_the_persons_stop_ends_it_and_the_log_says_which_line_once_it_was_told_to_end(self):
        job = self.a_group()
        d, thread = self.looping("d19d1i", job, 0)
        self.assertTrue(tb.until(lambda: os.path.exists(os.path.join(d.dir, "sock")), 5))
        said_at_the_signal = []
        real = bridge.signal_group

        def signalled(group, sig):
            said_at_the_signal.append((group, sig, [note["text"] for note in ended(d)]))
            return real(group, sig)

        with mock.patch.object(bridge, "signal_group", signalled):
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            thread.join(20)
        self.assertFalse(thread.is_alive())
        words = "What `!npm run dev &` left running ended with Claude Code."
        # (20D2: told to end, and made to where it still counts as there a moment later.
        # This stand-in does: its reader lives to the test's end, and the job is the
        # test's own child, over and not collected yet. The second signal finds nobody.)
        # (21D2: the row is written behind the signals, of what they reached: before
        # them it said "ended" of a job the daemon may not signal.)
        self.assertEqual(said_at_the_signal, [(job.pid, signal.SIGTERM, []), (job.pid, signal.SIGKILL, [])])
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


class TheRowsACompactionKept(d18.Conversations):
    """19D3: named by no list. Which rows were kept is not known then, as where what
    lists them is no object: the file is read as that one is."""

    SESSION = "sess-d19k"
    AT = ("compactMetadata", "preservedMessages", "uuids")
    ODD = (5, 1.5, True, "x", "", {"a": 1}, {"r2": 1}, 0)
    # What the file with the row hung before the compaction shows (as with its rows
    # listed: that row stands behind the compaction's summary, and the chain goes on
    # from there).
    LOST = [uuid for uuid in d18.SHOWN if uuid not in ("sent-2", "a3", "r3")]

    def read(self, lines):
        entries, extras = bridge.read_history(tb.transcript(self.SESSION, self.cwd, lines))
        return [e.get("uuid") for e in entries], sorted(extras)

    def test_the_file_is_read_as_one_whose_kept_rows_are_not_known(self):
        # (A row that is no message hangs on a row from before the compaction: looked
        # up among the kept ones. And the file without such a row.)
        for which in ("lost", "lines"):
            unknown = self.read(d18.changed(which, 8, self.AT[:-1], "x")[0])
            self.assertEqual(unknown[0], self.LOST if which == "lost" else d18.SHOWN)
            for odd in self.ODD:
                try:
                    self.assertEqual(self.read(d18.changed(which, 8, self.AT, odd)[0]), unknown, "%s, %r" % (which, odd))
                except AssertionError:
                    raise
                except Exception as e:
                    self.fail("%s, %r: %r" % (which, odd, e))
        # A list is the rows it names by words, as before.
        named = self.read(d18.FILES["lost"])
        self.assertEqual(self.read(d18.changed("lost", 8, self.AT, ["a2", 5, ["r2"], "r2"])[0]), named)

    def test_by_every_door_the_history_is_there_and_the_schedule_is_known(self):
        def by(door, lines, run):
            """What that door leaves of the file: the rows shown, what was said of the
            reading, which log it is, and the schedules the daemon knows (on the day
            the file's rows were written: a schedule has an age)."""
            d18.written(self.SESSION, self.cwd, lines, run)
            with mock.patch.object(bridge, "now_ms", lambda: bridge.when_ms(d18.T(120))):
                return told(door)

        def told(door):
            d = self.through(door, door)
            log = tb.log_of(d)
            left = (d18.shown(log), d18.not_read(log), d.unread, d18.generation(d), d.wakes.scheduled, sorted(d.wakes.until), d.meta()["scheduled"],
                    bridge.should_reap(31 * MIN, "idle", d.pending, d.background, d.wakes.scheduled, None, d.shells_held()))
            self.gone(d)
            return left

        for door in d18.DOORS + d18.MORE_DOORS:
            # As the file whose kept rows are listed, by the same door.
            sound = by(door, d18.FILES["lost"], d18.RUN)
            self.assertEqual(by(door, *d18.changed("lost", 8, self.AT, 5)), sound, door)
            rows, not_read, unread, generation, scheduled, until, said, reaped = sound
            self.assertEqual((not_read, unread), ([], None), door)
            if door in ("start", "cut", "back"):
                self.assertEqual(rows[:len(self.LOST)], self.LOST, door)
            if door in ("log over", "behind"):
                self.assertEqual(generation, 3, door)  # (the start's log, and the one that started over)
            if door in ("start", "cut", "log over"):
                # What Claude Code picks up with the conversation: the schedule that
                # stands. By it the daemon is given a day unread, and is not replaced.
                # (The other doors read the file up to a row before the schedule.)
                self.assertEqual((scheduled, until, said, reaped), (True, ["047932ed"], True, False), door)


class TheAnswerOfARunThatIsNoMessage(d18.Conversations):
    """19D4: its `message` is looked at only where it is an object, as `said_whole` does."""

    SESSION = "sess-d19f"

    def test_the_runs_rows_are_told_whatever_its_message_is(self):
        for odd in ("x", 5, 1.5, True, ["x"], "", None, {"content": "x"}, {"content": [5, "x", {"type": "tool_result", "tool_use_id": "toolu_2"}]}):
            for door in ("start", "log over"):
                where = "%r by %s" % (odd, door)
                d18.written(self.SESSION, self.cwd, *d18.changed("flow", 12, ("message",), odd))
                d = self.through(door, where)
                log = tb.log_of(d)
                self.assertEqual(d18.not_read(log), [], where)
                run = [e["d"] for e in log if e["k"] == "c" and e["d"].get("task_id") == "w1" and e["d"].get("type") == "system"]
                self.assertEqual([line["subtype"] for line in run], ["task_started", "task_progress", "task_updated", "task_notification"], where)
                self.assertEqual((run[0]["workflow_run"], [row["label"] for row in run[1]["workflow_progress"]]), ("wf_1", ["plan", "look"]), where)
                # The call it answers is named only where the message names it.
                named = "toolu_2" if isinstance(odd, dict) and isinstance(odd["content"], list) else None
                self.assertEqual({line["tool_use_id"] for line in run}, {named}, where)
                if door == "log over":
                    self.assertEqual(d18.generation(d), 3, where)
                self.gone(d)


class ALogThatCannotStartOver(d18.Conversations):
    """19D5: how often a start-over that raises is tried."""

    SESSION = "sess-d19l"
    raising = d18.TheDoors.raising

    def grown(self):
        """A daemon at rest whose log has grown past LOG_MOST, and where each reading of
        the file is counted (`reads`)."""
        d18.written(self.SESSION, self.cwd, d18.LINES)
        d = self.daemon()
        self.assertTrue(d.spawn(d.session_id))
        d18.at_rest(d)
        d.log.began = d.log.size - bridge.LOG_MOST - 1
        reads = []
        return d, reads, self.raising("read_history", only=lambda *a, **k: reads.append(a) or True)

    def test_the_wait_doubles_to_ten_minutes(self):
        d, reads, raising = self.grown()
        was, gen = tb.log_of(d), d18.generation(d)
        with raising:
            d.tend_log()
            self.assertEqual(len(reads), 1)
            # Ten minutes of the main loop's looks, a look each ten seconds told here
            # (the clock moved by hand): tried after 10 s, 20 s more, 40, 80, 160: five
            # readings where there were sixty.
            for _ in range(60):
                d.log_failed -= bridge.LOG_SHORT_S
                for _ in range(3):
                    d.tend_log()
            self.assertEqual(len(reads), 6)
            # And on: never more than ten minutes between two, however many raised.
            waits = []
            for _ in range(6):
                waits.append(d.log_waits())
                d.log_failed = time.time() - d.log_waits() + 2
                d.tend_log()
                self.assertEqual(len(reads), 6 + len(waits) - 1, waits)
                d.log_failed -= 2
                d.tend_log()
                self.assertEqual(len(reads), 6 + len(waits), waits)
            self.assertEqual(waits, [320.0, 600.0, 600.0, 600.0, 600.0, 600.0])
            d.log_fails = 5000
            self.assertEqual(d.log_waits(), bridge.LOG_FAILED_S)
        self.assertEqual((bridge.LOG_SHORT_S, bridge.LOG_FAILED_S), (10.0, 600.0))
        self.assertEqual((tb.log_of(d), d18.generation(d)), (was, gen))

    def test_a_turns_end_is_tried_at_the_next_look_and_a_log_that_starts_over_forgets(self):
        d, reads, raising = self.grown()
        gen = d18.generation(d)
        with raising:
            for _ in range(4):
                d.tend_log()
                d.log_failed -= d.log_waits()
            self.assertEqual((len(reads), d.log_waits()), (4, 80.0))
            d.log_failed = time.time()
            d.tend_log()
            self.assertEqual(len(reads), 4)
            # A turn's end: the file has changed. The next look at a Claude Code that
            # rests tries, once; and where that raises too, the wait is the longer one.
            d.on_message({"type": "result", "subtype": "success", "num_turns": 1, "session_id": d.session_id})
            d18.at_rest(d)
            d.log.began = d.log.size - bridge.LOG_MOST - 1
            for _ in range(5):
                d.tend_log()
            self.assertEqual((len(reads), d.log_waits()), (5, 160.0))
        self.assertEqual(d18.generation(d), gen)
        # The file reads again, and a turn ended: started over at the next look, and
        # the next one that raises waits ten seconds as the first did.
        d.on_message({"type": "result", "subtype": "success", "num_turns": 1, "session_id": d.session_id})
        d18.at_rest(d)
        d.log.began = d.log.size - bridge.LOG_MOST - 1
        d.tend_log()
        self.assertNotEqual(d18.generation(d), gen)
        self.assertEqual((d.log_fails, d.log_waits()), (0, 0.0))
        self.assertEqual(d18.shown(tb.log_of(d))[:len(d18.SHOWN)], d18.SHOWN)

    def test_a_raise_out_of_the_start_over_itself_waits_the_same_way(self):
        d, _reads, _raising = self.grown()
        tried = []

        def log_over():
            tried.append(len(tried))
            raise KeyError("of the test's")

        d.log_over = log_over
        d.tend_log()
        for _ in range(60):
            d.log_failed -= bridge.LOG_SHORT_S
            d.tend_log()
        self.assertEqual(len(tried), 6)


class WhereItWasRaised(d18.Conversations):
    """19D6: each guard's catch with its place, in the daemon's terminal alone."""

    SESSION = "sess-d19t"
    raising = d18.TheDoors.raising

    def own(self, d):
        """The daemon's own word of where (the tests' daemons say none), and what its
        terminal has: (the lines said, the other output)."""
        del d.traced
        said, err = [], io.StringIO()
        d.say = said.append
        return said, err

    def frames(self, text):
        return text.count('  File "')

    def test_the_place_itself(self):
        def deep(n):
            return deeper(n - 1) if n else {}["of the test's"]

        def deeper(n):
            return deep(n)  # (two by turns: python says a line that repeats once, with a count)

        try:
            deep(200)
        except KeyError as e:
            at = bridge.raised_at(e)
        self.assertTrue(at.startswith("Traceback (most recent call last):"), at[:80])
        self.assertTrue(at.rstrip().endswith("KeyError: \"of the test's\""), at[-80:])
        self.assertIn("in deep", at)
        # The last frames, so many: where it was raised is among them.
        self.assertEqual((self.frames(at), bridge.TRACE_FRAMES), (12, 12))
        self.assertIn('{}["of the test\'s"]', at)
        # Of something that was never raised, and of what is no exception: no raise here.
        self.assertIn("ValueError: x", bridge.raised_at(ValueError("x")))
        self.assertEqual(bridge.raised_at(None), bridge.raised_at(None))

    def test_a_reading_that_raises_is_said_with_its_place_and_the_log_has_none_of_it(self):
        d18.written(self.SESSION, self.cwd, d18.LINES)
        d = self.daemon()
        said, err = self.own(d)
        with self.raising("read_history"), redirect_stderr(err):
            self.assertTrue(d.spawn(d.session_id))
        self.assertTrue(any("KeyError" in line and "read_history" in line for line in said), said)
        where = err.getvalue()
        # Once for the one thing raised, though two lines speak of it; with the
        # daemon's own function that called the reader, and the line that raised.
        self.assertEqual(where.count("Traceback (most recent call last):"), 1, where)
        self.assertIn("in history_told", where)
        self.assertIn("bridge.py", where)
        self.assertIn("KeyError: \"of the test's: read_history\"", where)
        with open(d.log.path, encoding="utf-8") as f:
            log = f.read()
        self.assertNotIn("Traceback", log)
        self.assertNotIn("in history_told", log)
        self.assertEqual(len(d18.not_read(tb.log_of(d))), 1)

    def test_each_guard_says_where(self):
        # What a cut asks of the file; a part beside the messages; a log that starts
        # over, by the reading and by itself; a message that cannot be told.
        for name, door, kind in (("ends_at", "cut", AttributeError), ("run_read", "start", TypeError), ("said_whole", "start", ValueError)):
            d18.written(self.SESSION, self.cwd, d18.LINES)
            d = self.daemon(**({"at": "a4", "at_end": "a4"} if door == "cut" else {}))
            said, err = self.own(d)
            with self.raising(name, kind, only=(lambda e: e.get("uuid") == "b1") if name == "said_whole" else None), redirect_stderr(err):
                self.assertTrue(d.spawn(d.session_id), name)
            where = err.getvalue()
            self.assertEqual((where.count("Traceback (most recent call last):"), where.count("%s: of the test's: %s" % (kind.__name__, name))), (1, 1), (name, where))
            self.assertTrue(any(kind.__name__ in line for line in said), (name, said))
            self.gone(d)
        d18.written(self.SESSION, self.cwd, d18.LINES)
        d = self.daemon()
        self.assertTrue(d.spawn(d.session_id))
        d18.at_rest(d)
        d.log.began = d.log.size - bridge.LOG_MOST - 1
        said, err = self.own(d)
        with self.raising("read_history"), redirect_stderr(err):
            d.tend_log()
        self.assertEqual((err.getvalue().count("Traceback"), err.getvalue().count("in log_over")), (1, 1), err.getvalue())
        d.log_over = lambda: {}["of the test's"]
        d.log_failed = 0.0
        with redirect_stderr(err):
            d.tend_log()
        self.assertEqual((err.getvalue().count("Traceback"), err.getvalue().count("in tend_log")), (2, 1), err.getvalue())

    def test_a_value_nested_deep_is_said_in_a_few_frames(self):
        deep = {"type": "assistant", "uuid": "deep-1", "parentUuid": "a4", "timestamp": d18.T(50),
                "message": {"id": "m-deep", "role": "assistant", "content": [{"type": "tool_use", "id": "toolu_deep", "name": "Bash", "input": {"x": d18.DEEP}}]}}
        d18.written(self.SESSION, self.cwd, d18.LINES + [deep])
        d = self.daemon()
        said, err = self.own(d)
        with redirect_stderr(err):
            self.assertTrue(d.spawn(d.session_id))
        where = err.getvalue()
        self.assertEqual(where.count("Traceback (most recent call last):"), 1, where[:400])
        self.assertIn("RecursionError", where)
        self.assertLessEqual(self.frames(where), bridge.TRACE_FRAMES)
        self.assertLess(len(where), 6000)

    def test_a_conversation_passed_over_by_the_list_is_said_with_its_place(self):
        d18.written(self.SESSION, self.cwd, d18.LINES)
        out, err = io.StringIO(), io.StringIO()
        with self.raising("session_summary", TypeError), redirect_stdout(out), redirect_stderr(err):
            bridge.cmd_sessions({"cwd": self.cwd})
        self.assertEqual(d18.strict(out.getvalue())["sessions"], [])
        where = err.getvalue()
        self.assertIn("was passed over: TypeError", where)
        self.assertEqual((where.count("Traceback (most recent call last):"), where.count("in cmd_sessions")), (1, 1), where)


class TheAgeOfAScheduleThatComesAgain(unittest.TestCase):
    """19Q1: by the answer that made it; seven days where that names none (20Q1), thirty
    for "never" and where the age is not known."""

    HOUR, DAY = t8.HOUR, t8.DAY
    # CronCreate's answer as 2.1.330 gives it (the lens' probe).
    ANSWER = {"id": "0a1b2c3d", "humanSchedule": "every hour", "recurring": True, "durable": False, "maxAgeMs": 2592000000}

    def held(self, answer, made, tool="CronCreate"):
        wakes = bridge.Wakes()
        wakes.schedule_said(tool, answer, at=made)
        return wakes

    def on_day(self, wakes, made, day):
        """Whether the session is taken to wake by itself that many days after `made`,
        and whether its daemon is put to sleep 45 minutes after its tab was last shown."""
        with mock.patch.object(bridge, "now_ms", lambda: made + int(day * self.DAY)):
            scheduled = wakes.scheduled
        return scheduled, bridge.should_reap(45 * 60, "idle", None, 0, scheduled, None)

    def test_the_defaults_are_seven_days_and_thirty(self):
        self.assertEqual((bridge.SCHEDULE_AGE_S * 1000, bridge.SCHEDULE_HELD_S * 1000), (604800000, 2592000000))

    def test_the_age_the_answer_names(self):
        made = bridge.now_ms()
        for said, age in ((2592000000, 30 * self.DAY), (604800000, 7 * self.DAY), (3600000, self.HOUR), (10.5 * self.DAY, 10.5 * self.DAY),
                          (300 * self.DAY, 300 * self.DAY), (400 * self.DAY, 365 * self.DAY)):
            self.assertEqual(self.held(dict(self.ANSWER, maxAgeMs=said), made).until, {"0a1b2c3d": made + age}, said)
        # "Never", a word, anything that is no age: thirty days. An answer that names none (2.1.328's): seven.
        for said in (0, 0.0, "2592000000", "never", None, True, False, -5, [5], {"ms": 5}, float("nan"), float("inf"), json.loads("1e999")):
            self.assertEqual(self.held(dict(self.ANSWER, maxAgeMs=said), made).until, {"0a1b2c3d": made + 30 * self.DAY}, repr(said))
        missing = {key: value for key, value in self.ANSWER.items() if key != "maxAgeMs"}
        self.assertEqual(self.held(missing, made).until, {"0a1b2c3d": made + 7 * self.DAY})
        self.assertEqual([bridge.schedule_age(said) for said in ({}, {"maxAgeMs": 0}, {"maxAgeMs": 1}, {"maxAgeMs": 5000})], [7 * self.DAY, 30 * self.DAY, 1, 5000])
        # One for a single time has no age: until its time, as before.
        once = {"id": "0a0a0a0a", "recurring": False, "nextFireAt": made + 5 * self.HOUR, "maxAgeMs": 2592000000}
        self.assertEqual(self.held(once, made).until, {"0a0a0a0a": made + 5 * self.HOUR})

    def test_the_lens_walk(self):
        made = bridge.now_ms()
        kept, reaped = (True, False), (False, True)
        for name, answer, days in (
                ("2.1.330's answer", self.ANSWER, ((1, kept), (6.9, kept), (7.1, kept), (8, kept), (29.9, kept), (30.1, reaped))),
                ("an answer that names no age", {"id": "0a1b2c3d", "recurring": True}, ((6.9, kept), (7.1, reaped), (29.9, reaped), (30.1, reaped))),
                ("never", dict(self.ANSWER, maxAgeMs=0), ((6.9, kept), (7.1, kept), (29.9, kept), (30.1, reaped))),
                ("seven days by its own word", dict(self.ANSWER, maxAgeMs=604800000), ((6.9, kept), (7.1, reaped), (29.9, reaped))),
                ("sixty days by its own word", dict(self.ANSWER, maxAgeMs=60 * self.DAY), ((30.1, kept), (59.9, kept), (60.1, reaped)))):
            wakes = self.held(answer, made)
            self.assertEqual([(day, self.on_day(wakes, made, day)) for day, _how in days], list(days), name)

    def test_a_list_after_it_keeps_the_time_and_one_first_heard_of_there_has_the_default(self):
        made = bridge.now_ms()
        wakes = self.held(dict(self.ANSWER, maxAgeMs=10 * self.DAY), made)
        listed = {"jobs": [{"id": "0a1b2c3d", "cron": "0 * * * *", "prompt": "x", "recurring": True, "nextFireAt": made + 8 * self.DAY},
                           {"id": "77777777", "cron": "0 9 * * *", "prompt": "p", "recurring": True, "nextFireAt": made + 9 * self.DAY},
                           {"id": "88888888", "cron": "0 9 * * *", "prompt": "p", "recurring": True, "maxAgeMs": 2 * self.DAY},
                           {"id": "99999999", "cron": "0 9 * * *", "prompt": "p", "recurring": True, "maxAgeMs": 0}]}
        wakes.schedule_said("CronList", listed, at=made + 8 * self.DAY)
        self.assertEqual(wakes.until, {"0a1b2c3d": made + 10 * self.DAY, "77777777": made + 38 * self.DAY, "88888888": made + 10 * self.DAY,
                                       "99999999": made + 38 * self.DAY})
        self.assertEqual([self.on_day(wakes, made, day)[0] for day in (9.9, 10.1, 37.9, 38.1)], [True, True, True, False])
        # The lens' own: first heard of in a list on day 8, with the age of the answer.
        wakes = self.held({"jobs": [dict(self.ANSWER, cron="0 * * * *", prompt="x")]}, made + 8 * self.DAY, "CronList")
        self.assertEqual(wakes.until, {"0a1b2c3d": made + 38 * self.DAY})

    def test_on_the_wire(self):
        d, _claude = tb.running("d19q1a")
        d.state = "idle"
        made = bridge.now_ms()
        d.on_message(t7.call("CronCreate", "toolu_c1", cron="0 * * * *", prompt="check"))
        d.on_message(t7.answered("toolu_c1", dict(self.ANSWER, nextFireAt=made + self.HOUR)))
        self.assertLess(abs(d.wakes.until["0a1b2c3d"] - (made + 30 * self.DAY)), 2000)
        with mock.patch.object(bridge, "now_ms", lambda: made + 8 * self.DAY):
            self.assertEqual((d.wakes.scheduled, d.meta()["scheduled"], d.rests()), (True, True, False))
            # A list on day 8 names it and one more: the time held, and the default.
            d.on_message(t7.call("CronList", "toolu_l1"))
            d.on_message(t7.answered("toolu_l1", {"jobs": [{"id": "0a1b2c3d", "cron": "0 * * * *", "prompt": "check", "recurring": True},
                                                           {"id": "77777777", "cron": "0 9 * * *", "prompt": "p", "recurring": True}]}))
        self.assertLess(abs(d.wakes.until["0a1b2c3d"] - (made + 30 * self.DAY)), 2000)
        self.assertEqual(d.wakes.until["77777777"], made + 38 * self.DAY)
        with mock.patch.object(bridge, "now_ms", lambda: made + 31 * self.DAY):
            self.assertEqual((d.wakes.scheduled, d.meta()["scheduled"]), (True, True))
            d.on_message(t7.call("CronDelete", "toolu_d1", id="77777777"))
            d.on_message(t7.answered("toolu_d1", {"id": "77777777"}))
            self.assertEqual((d.wakes.scheduled, d.meta()["scheduled"], d.rests()), (False, False, True))

    def picked_up(self, slot, kept, lines=()):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.addCleanup(shutil.rmtree, cwd, True)
        self.addCleanup(shutil.rmtree, os.path.join(bridge.projects_root(), bridge.project_slug(cwd)), True)
        tb.transcript("sess-" + slot, cwd, list(lines) + kept.entries)
        with mock.patch.object(bridge, "holder_of", lambda session: None):
            d = tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot)
            self.assertTrue(d.spawn(d.session_id))
        return d

    def test_a_conversation_picked_up_reads_the_age_from_its_rows(self):
        now = bridge.now_ms()
        for n, (name, answer, made, until) in enumerate((
                ("2.1.330's, made eight days ago", self.ANSWER, now - 8 * self.DAY, now + 22 * self.DAY),
                ("2.1.330's, made thirty-one days ago", self.ANSWER, now - 31 * self.DAY, now - self.DAY),
                ("one of sixty days, made forty days ago", dict(self.ANSWER, maxAgeMs=60 * self.DAY), now - 40 * self.DAY, now + 20 * self.DAY),
                ("one of two days, made three days ago", dict(self.ANSWER, maxAgeMs=2 * self.DAY), now - 3 * self.DAY, now - self.DAY),
                ("never, made eight days ago", dict(self.ANSWER, maxAgeMs=0), now - 8 * self.DAY, now + 22 * self.DAY),
                ("an age that is a word, made eight days ago", dict(self.ANSWER, maxAgeMs="x"), now - 8 * self.DAY, now + 22 * self.DAY),
                ("2.1.328's, made eight days ago", {"id": "0a1b2c3d", "recurring": True, "durable": False}, now - 8 * self.DAY, now - self.DAY),
                ("2.1.328's, made six days ago", {"id": "0a1b2c3d", "recurring": True, "durable": False}, now - 6 * self.DAY, now + self.DAY))):
            d = self.picked_up("d19q1b%d" % n, t8.Kept().call("toolu_c1", "CronCreate", answer, made, cron="0 * * * *"))
            stands = until > now
            self.assertEqual((d.wakes.until, d.wakes.scheduled, d.meta()["scheduled"], d18.not_read(tb.log_of(d))), ({"0a1b2c3d": until}, stands, stands, []), name)
            # By it the daemon is given a day unread, and no newer build replaces it.
            d.state = "idle"
            self.assertEqual((bridge.should_reap(45 * 60, d.state, d.pending, d.background, d.wakes.scheduled, None, d.shells_held()), d.rests()),
                             (not stands, not stands), name)
            tb.put_away()

    def test_both_ends_a_file_whose_reading_raised_and_a_schedule_past_its_seventh_day(self):
        # (19D3 with it: the rows a compaction kept named by a number, in the file
        # before the schedule's rows. Either defect alone left the daemon knowing no
        # schedule.)
        now = bridge.now_ms()
        lost, _run = d18.changed("lost", 8, ("compactMetadata", "preservedMessages", "uuids"), 5)
        kept = t8.Kept()
        kept.entries = []
        kept.add(tb.said_by("user", "u9", None), parent="a4").call("toolu_c9", "CronCreate", self.ANSWER, now - 8 * self.DAY, cron="0 * * * *")
        # (The file's own rows have a day of their own: their schedule is long over or
        # stands, by the day this runs; the one made eight days ago is what is asked.)
        d = self.picked_up("d19q1c", kept, [line for line in lost if line.get("type") != "last-prompt"])
        self.assertEqual(d18.not_read(tb.log_of(d)), [])
        self.assertEqual((d.wakes.until.get("0a1b2c3d"), d.wakes.scheduled, d.meta()["scheduled"]), (now + 22 * self.DAY, True, True))
        self.assertFalse(bridge.should_reap(45 * 60, "idle", d.pending, d.background, d.wakes.scheduled, None, d.shells_held()))


class AConversationNamedLikeAnOption(d18.Conversations):
    """19S5: no conversation, wherever one is named from outside."""

    SESSION = "0f8fad5b-d9cb-469f-a165-70867728950e"  # an id as Claude Code makes them
    OPTION = "--dangerously-skip-permissions"
    LINES = [d18.said("user", "u1", None, "hello", 0), d18.said("assistant", "a1", "u1", "hi", 1)]

    def test_the_rule(self):
        for name in (self.SESSION, "sess-d18", "S", "good-1", "a_b", "0abc", "d18-1", "A-_", "a" * 80):
            self.assertTrue(bridge.session_named(name), name)
        for name in (self.OPTION, "-p", "-", "_", "_x", "--", "", None, 5, ["a"], "a b", "é1", "../a", "a" * 81, "a.b"):
            self.assertFalse(bridge.session_named(name), repr(name))
        # (An agent's id is no argument, and its rule is the pane's own: as it was.)
        self.assertEqual([bridge.id_named(name) for name in ("-", "_", "-a", "a-")], [True] * 4)

    def test_such_a_file_is_not_listed_and_not_found(self):
        for name in (self.OPTION, "-p", "_x", self.SESSION, "good-1"):
            tb.transcript(name, self.cwd, self.LINES)
        self.assertEqual(sorted(row["id"] for row in printed(bridge.cmd_sessions, {"cwd": self.cwd})["sessions"]), [self.SESSION, "good-1"])
        self.assertEqual([bool(bridge.find_transcript(name, self.cwd)) for name in (self.OPTION, "-p", "_x", self.SESSION, "good-1")],
                         [False, False, False, True, True])
        # Nor are tasks kept under such a name read.
        self.assertEqual(printed(bridge.cmd_todos, {"session": self.OPTION}), {"tasks": []})

    def argv(self, d):
        return [word for claude in d.started for word in claude.argv]

    def test_a_restart_that_names_it_is_refused_with_words(self):
        tb.transcript(self.OPTION, self.cwd, self.LINES)
        tb.transcript(self.SESSION, self.cwd, self.LINES)
        d = self.daemon()
        self.assertTrue(d.spawn(d.session_id))
        d.started[-1].working = False
        reply = d.handle({"op": "restart", "resume": self.OPTION, "reason": "resume"})
        self.assertEqual(reply, {"ok": False, "error": "there is no conversation %s on Claude's machine: nothing was changed" % self.OPTION})
        self.assertEqual((len(d.started), d.session_id, self.OPTION in self.argv(d)), (1, self.SESSION, False))
        self.assertEqual(tb.flag(d.started[0].argv, "--resume"), self.SESSION)

    def test_a_daemon_whose_options_name_it_starts_without_it_and_says_so(self):
        tb.transcript(self.OPTION, self.cwd, self.LINES)
        d = tb.a_daemon(self.slot, cwd=self.cwd, resume=self.OPTION)
        self.assertTrue(d.spawn(d.session_id))
        self.assertEqual((len(d.started), self.OPTION in self.argv(d), "--resume" in self.argv(d)), (1, False, False))
        # (The pane's words for it: "This conversation's file was not found: starting without its history.")
        self.assertEqual([(note["session_id"], note["found"]) for note in tb.notes(d, "history")], [(self.OPTION, False)])
        self.assertIsNone(d.session_id)

    def test_ensure_refuses_it_with_words_before_anything_is_told_or_started(self):
        tb.transcript(self.OPTION, self.cwd, self.LINES)
        for lives in (False, True):
            reply, told, signals = ensure(self.slot, {"file": OLD, "state": "idle"}, lives=lives, resume=self.OPTION, cwd=self.cwd)
            self.assertEqual(reply, {"error": "%s is not a conversation's id: nothing was started" % self.OPTION}, lives)
            self.assertEqual((told, signals), ([], []), lives)
        # An id as Claude Code makes them, and one of the tests' own: started, with its name.
        for n, name in enumerate((self.SESSION, "sess-d18")):
            reply, _told, _signals = ensure("%s-%d" % (self.slot, n), {}, lives=False, resume=name, cwd=self.cwd)
            self.assertIn("serve", reply["start"]["argv"], name)
            opts = json.loads(bridge.base64.b64decode(reply["start"]["argv"][-1]))
            self.assertEqual(opts.get("resume"), name)

    def test_an_ordinary_conversation_is_listed_found_and_started_by_its_name(self):
        tb.transcript(self.SESSION, self.cwd, self.LINES)
        tb.transcript("sess-d19o", self.cwd, self.LINES)
        d = self.daemon()
        self.assertTrue(d.spawn(d.session_id))
        self.assertEqual(tb.flag(d.started[-1].argv, "--resume"), self.SESSION)
        d.started[-1].working = False
        self.assertEqual(d.handle({"op": "restart", "resume": "sess-d19o", "reason": "resume"})["ok"], True)
        self.assertEqual((len(d.started), tb.flag(d.started[-1].argv, "--resume")), (2, "sess-d19o"))

    def test_an_entry_named_like_an_option_is_no_argument_either(self):
        self.assertEqual(bridge.Cut(at="a4").flags(), ["--resume-session-at", "a4"])
        self.assertEqual(bridge.Cut(at="a4", copy=True).flags(), ["--resume-session-at", "a4", "--fork-session"])
        for at in (self.OPTION, "-p", ["a4"], 5):
            self.assertEqual((bridge.Cut(at=at).flags(), bridge.Cut(at=at, copy=True).flags()), ([], ["--fork-session"]), repr(at))
        # Through a start: a row of the file named so, and the slot cut at it.
        lines = self.LINES + [d18.said("user", self.OPTION, "a1", "more", 2), d18.said("assistant", "a2", self.OPTION, "yes", 3)]
        tb.transcript(self.SESSION, self.cwd, lines)
        d = self.daemon(at=self.OPTION, at_end="a2")
        self.assertTrue(d.spawn(d.session_id))
        self.assertEqual((len(d.started), self.OPTION in self.argv(d), tb.flag(d.started[0].argv, "--resume")), (1, False, self.SESSION))


def strict_log(d):
    """Every line of a daemon's log, read as the pane reads it (no NaN, no Infinity)."""
    with open(d.log.path, encoding="utf-8") as f:
        return [d18.strict(raw) for raw in f if raw.strip()]


def printed(command, *args):
    """What a command printed, read as the pane reads it."""
    out = io.StringIO()
    with redirect_stdout(out):
        command(*args)
    return d18.strict(out.getvalue())


class NumbersJsonHasNoWordFor(d18.Conversations):
    """19D2, at the one door and through it."""

    SESSION = "sess-d19"
    # The lens' cases: (which file, the line, the place, the value, the row that has it).
    CASES = (
        ("lines", 1, ("message", "usage"), {"input_tokens": NAN}, "a1"),
        ("upto", 5, ("toolUseResult", "scheduledFor"), INF, "r2"),
        ("lines", 16, ("toolUseResult", "took"), NAN, "r5"),
        ("lines", 8, ("compactMetadata", "preTokens"), INF, "cb"),
        ("upto", 18, ("toolUseResult", "nextFireAt"), INF, "r6"),
        ("run", 0, ("durationMs",), NAN, None),
        ("run", 0, ("result",), {"ok": NAN}, None),
        ("run", 0, ("workflowProgress", 0, "index"), INF, None),
    )

    def put(self, value, at, odd):
        """`value` with `odd` at that place, the place made where the value has none."""
        value = json.loads(json.dumps(value))
        where = value
        for key in at[:-1]:
            where = where[key]
        where[at[-1]] = odd
        return value

    def test_the_writer(self):
        say = bridge.as_json
        self.assertEqual(say({"a": 1.5, "b": [1, "x", None, True]}), json.dumps({"a": 1.5, "b": [1, "x", None, True]}))
        for odd in (NAN, INF, -INF, json.loads("1e999"), json.loads("-1e999"), json.loads("NaN"), json.loads("Infinity")):
            self.assertEqual(say(odd), "null", repr(odd))
            self.assertEqual(d18.strict(say({"a": [1, {"b": odd, "c": "NaN"}, (odd, 2)], "d": 1e308, "e": 2 ** 60})),
                             {"a": [1, {"b": None, "c": "NaN"}, [None, 2]], "d": 1e308, "e": 2 ** 60}, repr(odd))
        # As the log writes: its own separators, and letters as they are.
        self.assertEqual(say({"k": "é", "n": NAN}, separators=(",", ":"), ensure_ascii=False), '{"k":"é","n":null}')
        # Bounded: what is nested deeper than FINITE_DEEP is nothing, and nothing raises.
        self.assertEqual(bridge.finite([[NAN]], 2), [[None]])
        self.assertEqual(bridge.finite([[[NAN]]], 2), [[None]])
        self.assertEqual(bridge.finite({"a": {"b": {"c": 1}}}, 2), {"a": {"b": None}})
        deep = at = []
        for _ in range(5000):
            at.append([])
            at = at[0]
        at.append(NAN)
        told = d18.strict(say([deep, NAN, 7]))
        self.assertEqual(told[1:], [None, 7])
        depth = 0
        while told:
            told, depth = told[0], depth + 1
        self.assertEqual(depth, bridge.FINITE_DEEP)
        # A value that has no such number is not walked, however deep.
        with mock.patch.object(bridge, "finite", side_effect=AssertionError("walked")):
            say({"a": [1.5, {"b": 2}]})

    def test_a_time_is_finite(self):
        for odd in (INF, -INF, NAN, json.loads("1e999"), "5", True, None, [5]):
            self.assertIsNone(bridge.a_time(odd), repr(odd))
        for time_ in (0, 5, 1.5, 1795431735357, 1e308, -1):
            self.assertEqual(bridge.a_time(time_), time_)

    def test_each_case_of_the_lens_keeps_its_row(self):
        for which, n, at, odd, row in self.CASES:
            where = "%s %d, %r = %r" % (which, n, at, odd)
            if which == "run":
                lines, run = d18.LINES, self.put(d18.RUN, at, odd)
            else:
                src = d18.FILES[which]
                lines, run = src[:n] + [self.put(src[n], at, odd)] + ([] if which == "upto" else src[n + 1:]), d18.RUN
            d18.written(self.SESSION, self.cwd, lines, run)
            d = self.through("start", where)
            try:
                log = strict_log(d)
            except ValueError as e:
                self.fail("%s: a line of the log is no JSON: %s" % (where, e))
            self.assertEqual(d18.not_read(log), [], where)
            if row:
                self.assertEqual(d18.shown(log), d18.SHOWN[:d18.SHOWN.index(row) + 1] if which == "upto" else d18.SHOWN, where)
            else:
                flow = [e["d"] for e in log if e["d"].get("workflow_run") == "wf_1"]
                self.assertTrue(flow, where)
            # The number itself is nothing in the line, and the line's other words stand.
            if at == ("message", "usage"):
                self.assertEqual([e["d"]["message"]["usage"] for e in log if e["k"] == "h" and e["d"].get("uuid") == "a1"], [{"input_tokens": None}])
            if at == ("compactMetadata", "preTokens"):
                cut = [e["d"] for e in log if e["k"] == "h" and e["d"].get("uuid") == "cb"]
                self.assertEqual([(c["compactMetadata"]["preTokens"], c["compactMetadata"]["trigger"]) for c in cut], [(None, "manual")], where)
            # What the daemon holds of it is a time or none: how it stands can be said.
            d18.strict(json.dumps(d.meta()))
            self.assertEqual([until for until in d.wakes.until.values() if until != until or until in (INF, -INF)], [], where)
            self.assertEqual([e["d"] for e in log if e["d"].get("type") == "loop_lost" and e["d"].get("due") is None], [], where)
            self.gone(d)

    def test_an_agents_step_with_such_a_number(self):
        path = d18.written(self.SESSION, self.cwd, d18.LINES)
        steps = f1.steps_of("aa11bb")
        f1.agent_file(path, "aa11bb", [dict(steps[0], odd=NAN)] + steps[1:-1] + [self.put(steps[-1], ("message", "usage"), {"output_tokens": INF})])
        d = self.through("start")
        log = strict_log(d)
        inner = [e["d"] for e in log if e["k"] == "h" and e["d"].get("parent_tool_use_id") == "toolu_2"]
        self.assertEqual([step["message"]["usage"] for step in inner if "usage" in step.get("message", {})], [{"output_tokens": None}])
        # And by its pages, as the pane asks for an agent's earlier steps.
        page = printed(bridge.cmd_steps, {"session": self.SESSION, "cwd": self.cwd, "agent": "aa11bb", "tool": "toolu_2", "limit": "40"})
        self.assertEqual([step["message"]["usage"] for step in page["steps"] if "usage" in step.get("message", {})], [{"output_tokens": None}])
        self.assertGreaterEqual(len(page["steps"]), 3)

    def test_such_a_number_in_every_place_of_the_file(self):
        # Every place of every line once, and of the run's file, with no number and
        # with an infinity in turn, by a start: all that the walk of every odd line
        # holds (test_d18: Claude Code started, at most one line said, the bracket
        # closed, every line of the log JSON, what the daemon holds of its kind).
        places = [("lines", n, at) for n, line in enumerate(d18.LINES) for at in d17.places(line)] + [("run", 0, at) for at in d17.places(d18.RUN)]
        for i, (which, n, at) in enumerate(places):
            d18.EveryOddLine.started(self, which, n, at, (NAN, INF, -INF)[i % 3], "start")

    def test_the_commands_answer_json(self):
        config = tempfile.mkdtemp(prefix="mc-test-config-")
        self.addCleanup(shutil.rmtree, config, True)
        session = "11111111-2222-3333-4444-555555555555"
        os.makedirs(os.path.join(config, "tasks", session))
        with mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": config}):
            with open(os.path.join(config, "stats-cache.json"), "w") as f:
                f.write('{"totalSessions": NaN, "totalMessages": 1e999, "modelUsage": {"claude-x": {"inputTokens": -Infinity, "outputTokens": 7}},'
                        ' "dailyActivity": [{"date": "2026-11-22", "messageCount": Infinity}], "hourCounts": {"9": 2}}')
            stats = printed(bridge.cmd_stats, {})["stats"]
            self.assertEqual((stats["totalSessions"], stats["totalMessages"], stats["modelUsage"], stats["dailyActivity"], stats["hourCounts"]),
                             (None, None, {"claude-x": {"inputTokens": None, "outputTokens": 7}}, [{"date": "2026-11-22", "messageCount": None}], {"9": 2}))
            with open(os.path.join(config, "tasks", session, "1.json"), "w") as f:
                f.write('{"id": "1", "subject": "do it", "status": "pending", "blockedBy": [NaN, "2", 1e999]}')
            self.assertEqual(printed(bridge.cmd_todos, {"session": session})["tasks"],
                             [{"id": "1", "subject": "do it", "description": None, "activeForm": None, "status": "pending", "owner": None, "blockedBy": [None, "2", None]}])

    def test_every_command_prints_through_the_one_writer(self):
        # (By the daemon's own text: a command that is added and prints python's JSON
        # is the next member of this class.)
        with open(bridge.__file__, encoding="utf-8") as f:
            tree = ast.parse(f.read())
        prints = [n for n in ast.walk(tree) if isinstance(n, ast.Call) and ast.unparse(n.func) == "print"]
        by_json = [ast.unparse(n.args[0].func) for n in prints if n.args and isinstance(n.args[0], ast.Call)
                   and ast.unparse(n.args[0].func) in ("json.dumps", "as_json")]
        self.assertGreater(len(by_json), 40)
        self.assertEqual(set(by_json), {"as_json"})

    def test_the_sockets_answer(self):
        d = tb.a_daemon("d19d2s")
        d.handle = lambda cmd: {"ok": True, "meta": {"cost": NAN, "until": INF, "title": "t"}}
        ours, theirs = socket.socketpair()
        self.addCleanup(ours.close)
        ours.settimeout(10)
        ours.sendall(b'{"op":"status"}\n')
        d.serve_one(theirs)
        raw = b""
        while not raw.endswith(b"\n"):
            piece = ours.recv(65536)
            if not piece:
                break
            raw += piece
        self.assertEqual(d18.strict(raw.decode("utf-8")), {"ok": True, "meta": {"cost": None, "until": None, "title": "t"}})


if __name__ == "__main__":
    unittest.main()
