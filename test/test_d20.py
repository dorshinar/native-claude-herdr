"""Pass 20, the daemon's items.

20Q1: a schedule that comes again and again, made by an answer that names no age
(`maxAgeMs`), lives seven days in Claude Code 2.1.330 as in 2.1.328 (an absent age is
604800000 there); 2.1.330 names the age of every such job, so only an answer 2.1.328
wrote names none. 19Q1 held such a job thirty days. Thirty stay for "never" (0), for an
age that is none, and for a job first heard of in a list (which names no age).

20D3: an age had no upper bound: `maxAgeMs` of 1e18 held the daemon's `scheduled` for
ever. A year at most.

20S5: where a guard's catch was raised goes to the daemon's terminal (19D6) with what
was raised said in its own words, raw: an ESC byte of a file's passed. Each control
character but a tab and a line's end is written by its number.

20D2: the daemon's end wrote "What `!…` left running ended with Claude Code." and sent
one SIGTERM with no look after it: a job that ignores the signal, or is stopped, lived
on under a row that said it had ended. After the word each group has a moment to leave
(SHELL_ENDS_S, as a "!" line at its limit) and is then made to.

20D1: an install left a pane whose daemon holds a job a "!" line left running on the
older helper for as long as the job lives, and nothing said so: `ensure` answered
`stale` and the pane read no more. `ensure` now names what holds the daemon it leaves
(`holds`, by the one reading of what would end with it: `holds(meta)`, of which
`rests` is the "nothing"); the pane says it (test/d20-held.test.mjs).

20R2: a daemon that held such a job and was ended from outside (SIGKILL: nothing ran at
its end) left the job running, owned by nobody, and the next daemon on the slot said
`shells: 0` and no word, though the slot's state file said 1 and no `stopping`. The
start that finds the file so says one line, with the job's line where the file has it
(`jobs`), and ends nothing: the group's number may be a stranger's by now.

20P4: the thread that writes the held pieces of an answer (`flusher`) woke every 35 ms
for the daemon's whole life, at rest too: 285 wakes in ten seconds, most of what a
resting daemon costs, and a person has many. It sleeps until a piece is held.

20C5: "what a line left still runs" was said three ways (two by the output alone) and
"begins with a dash" twice: `left_runs` and `an_option`.
Run: timeout 200 python3 -m unittest discover -s test -p 'test_d20.py' -v
"""
import io
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stderr
from unittest import mock

import test_bridge as tb
import test_daemon8 as t8
from test_daemon9a import OLD, a_command_that_waits, ensure, let_go

bridge = tb.bridge


class TheAgeOfAScheduleWhoseAnswerNamesNone(unittest.TestCase):
    """20Q1, 20D3."""

    HOUR, DAY = t8.HOUR, t8.DAY
    OLD = {"id": "0a1b2c3d", "humanSchedule": "every hour", "recurring": True, "durable": False}  # as 2.1.328 answers
    NEW = dict(OLD, maxAgeMs=2592000000)  # as 2.1.330 answers

    def held(self, answer, made, tool="CronCreate"):
        wakes = bridge.Wakes()
        wakes.schedule_said(tool, answer, at=made)
        return wakes

    def on_day(self, wakes, made, day):
        with mock.patch.object(bridge, "now_ms", lambda: made + int(day * self.DAY)):
            scheduled = wakes.scheduled
        return scheduled, bridge.should_reap(45 * 60, "idle", None, 0, scheduled, None)

    def test_the_two_numbers(self):
        self.assertEqual((bridge.SCHEDULE_AGE_S * 1000, bridge.SCHEDULE_HELD_S * 1000), (604800000, 2592000000))
        self.assertEqual(bridge.SCHEDULE_MOST_S, 365 * 24 * 3600)

    def test_an_answer_that_names_no_age_is_seven_days(self):
        made = bridge.now_ms()
        self.assertEqual(bridge.schedule_age(self.OLD), 7 * self.DAY)
        self.assertEqual(self.held(self.OLD, made).until, {"0a1b2c3d": made + 7 * self.DAY})
        kept, reaped = (True, False), (False, True)
        wakes = self.held(self.OLD, made)
        self.assertEqual([self.on_day(wakes, made, day) for day in (1, 6.9, 7.1, 29.9)], [kept, kept, reaped, reaped])
        # 2.1.330's own answer names thirty days: by its word.
        wakes = self.held(self.NEW, made)
        self.assertEqual([self.on_day(wakes, made, day) for day in (6.9, 7.1, 29.9, 30.1)], [kept, kept, kept, reaped])

    def test_never_and_an_age_that_is_none_are_thirty_days(self):
        made = bridge.now_ms()
        for said in (0, 0.0, "never", None, True, -5, [5], float("nan"), float("inf")):
            self.assertEqual(self.held(dict(self.OLD, maxAgeMs=said), made).until, {"0a1b2c3d": made + 30 * self.DAY}, repr(said))

    def test_a_job_first_heard_of_in_a_list_is_thirty_days(self):
        made = bridge.now_ms()
        listed = {"jobs": [{"id": "77777777", "cron": "0 9 * * *", "prompt": "p", "recurring": True},
                           {"id": "88888888", "cron": "0 9 * * *", "prompt": "p", "recurring": True, "maxAgeMs": 2 * self.DAY}]}
        self.assertEqual(self.held(listed, made, "CronList").until, {"77777777": made + 30 * self.DAY, "88888888": made + 2 * self.DAY})
        self.assertEqual(bridge.schedule_age({"id": "77777777"}, listed=True), 30 * self.DAY)
        # One the daemon knows keeps its time: seven days after 2.1.328's answer.
        wakes = self.held(self.OLD, made)
        wakes.schedule_said("CronList", {"jobs": [dict(self.OLD, cron="0 * * * *", prompt="x")] + listed["jobs"]}, at=made + 3 * self.DAY)
        self.assertEqual(wakes.until, {"0a1b2c3d": made + 7 * self.DAY, "77777777": made + 33 * self.DAY, "88888888": made + 5 * self.DAY})

    def test_a_conversation_picked_up_reads_seven_days_from_an_answer_of_the_older_build(self):
        import shutil
        import tempfile
        now = bridge.now_ms()
        for n, (made, stands) in enumerate(((now - 6 * self.DAY, True), (now - 8 * self.DAY, False))):
            cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
            self.addCleanup(shutil.rmtree, cwd, True)
            self.addCleanup(shutil.rmtree, bridge.os.path.join(bridge.projects_root(), bridge.project_slug(cwd)), True)
            slot = "d20q1a%d" % n
            tb.transcript("sess-" + slot, cwd, t8.Kept().call("toolu_c1", "CronCreate", self.OLD, made, cron="0 * * * *").entries)
            with mock.patch.object(bridge, "holder_of", lambda session: None):
                d = tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot)
                self.assertTrue(d.spawn(d.session_id))
            self.assertEqual((d.wakes.until, d.wakes.scheduled, d.meta()["scheduled"]), ({"0a1b2c3d": made + 7 * self.DAY}, stands, stands))
            d.state = "idle"
            self.assertEqual(d.rests(), not stands)
            tb.put_away()

    def test_an_age_is_a_year_at_the_most(self):
        made = bridge.now_ms()
        year = 365 * self.DAY
        for said, age in ((364 * self.DAY, 364 * self.DAY), (year, year), (400 * self.DAY, year), (1e18, year), (10 ** 400, year), (1.7e308, year)):
            self.assertEqual(bridge.schedule_age({"maxAgeMs": said}), age, repr(said)[:30])
            self.assertEqual(self.held(dict(self.OLD, maxAgeMs=said), made).until, {"0a1b2c3d": made + age}, repr(said)[:30])
        wakes = self.held(dict(self.OLD, maxAgeMs=1e18), made)
        self.assertEqual([self.on_day(wakes, made, day)[0] for day in (364, 366, 4000)], [True, False, False])
        # In a list too.
        listed = {"jobs": [{"id": "99999999", "recurring": True, "maxAgeMs": 10 ** 400}]}
        self.assertEqual(self.held(listed, made, "CronList").until, {"99999999": made + year})


class NoEscapeReachesTheTerminal(unittest.TestCase):
    """20S5."""

    HOSTILE = "a\x1b]0;title\x07b\x1b[2Jc\rd\x9b31me\x00f\x7fg\x85h"

    def raised(self, kind=ValueError):
        try:
            raise kind(self.HOSTILE + "\ta tab\nand a line")
        except kind as e:
            return e

    def clean(self, text):
        self.assertEqual([c for c in text if (ord(c) < 32 and c not in "\n\t") or 127 <= ord(c) < 160], [], repr(text[-300:]))

    def test_the_rule(self):
        self.assertEqual(bridge.printable("a\tb\nc é ✓ \u2028"), "a\tb\nc é ✓ \u2028")
        self.assertEqual(bridge.printable("\x1b[31m\r\x00\x07\x7f\x9b\x1f\x80\x9f"), "\\x1b[31m\\x0d\\x00\\x07\\x7f\\x9b\\x1f\\x80\\x9f")
        self.assertEqual(bridge.printable(""), "")
        for code in range(0x110):
            kept = bridge.printable(chr(code))
            self.assertEqual(kept == chr(code), not ((code < 32 and code not in (9, 10)) or 127 <= code < 160), code)

    def test_what_was_raised_says_no_escape(self):
        at = bridge.raised_at(self.raised())
        self.clean(at)
        self.assertIn("ValueError: a\\x1b]0;title\\x07b\\x1b[2Jc\\x0dd\\x9b31me\\x00f\\x7fg\\x85h\ta tab\nand a line", at)
        self.assertTrue(at.startswith("Traceback (most recent call last):\n  File "), at[:60])

    def test_the_daemons_terminal_and_a_commands_have_none(self):
        d = tb.a_daemon("d20s5a")
        del d.traced  # (the daemon's own word of where: the tests' daemons say none)
        err = io.StringIO()
        with redirect_stderr(err):
            d.traced(self.raised())
            bridge.passed_over("a conversation", self.raised(OSError))
        said = err.getvalue()
        self.clean(said)
        self.assertEqual((said.count("\\x1b]0;title\\x07"), said.count("Traceback (most recent call last):")), (3, 2), said)


class WhatTheDaemonsEndSaysEndedHasEnded(unittest.TestCase):
    """20D2."""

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
        output (`before`: what the shell does first, `trap '' TERM;`): the line, the
        job's number, its group."""
        pidfile = os.path.join(d.cwd, "pid-%s" % uuid)
        line = "%ssleep %d & echo $! > %s; echo started" % (before, seconds, pidfile)
        self.assertEqual(d.handle({"op": "bash", "command": line, "uuid": uuid, "timeout": 15}), {"ok": True})
        done = lambda: [note for note in tb.notes(d, "bash_done") if note.get("uuid") == uuid]  # noqa: E731
        self.assertTrue(tb.until(done, 10), "the line's row never ended")
        self.assertTrue(tb.until(lambda: not d.shells, 5))
        with open(pidfile) as f:
            self.pids.append(int(f.read()))
        return line, self.pids[-1], d.shells_left[-1][0]

    def said(self, d):
        return [note["text"] for note in tb.notes(d, "error") if "left" in note]

    def state_of(self, pid):
        return (bridge.stat_of(pid) or (None,))[0]

    def test_a_job_that_ignores_the_word_is_made_to_end(self):
        d = self.resting("d20d2a")
        line, job, group = self.leaves(d, "trap '' TERM; ")
        # Each signal for the job's group as it is sent, and each look the daemon takes
        # between the two (it looks, and rests a fiftieth of a second: `still`).
        sent, looks = [], []
        signalled, slept, me = bridge.signal_group, time.sleep, threading.current_thread()

        def signal_group(pid, sig):
            if pid == group:
                sent.append((sig, time.time()))
            return signalled(pid, sig)

        def sleep(seconds):
            if threading.current_thread() is me and len(sent) == 1:
                looks.append(seconds)
            return slept(seconds)

        with mock.patch.object(bridge, "signal_group", signal_group), mock.patch.object(bridge.time, "sleep", sleep):
            d.end_shells()
        self.assertEqual(self.said(d), ["What `!%s` left running ended with Claude Code." % line])
        self.assertTrue(tb.until(lambda: not bridge.group_there(group), 3), "the job runs on under a row that says it ended")
        # It had its moment to leave by itself, and no longer: the word, then the end,
        # the moment between them (a bound from below: no load makes that shorter)…
        self.assertEqual([sig for sig, _at in sent], [signal.SIGTERM, signal.SIGKILL])
        self.assertGreaterEqual(sent[1][1] - sent[0][1], bridge.SHELL_ENDS_S * 0.9)
        # …and no longer, by what the daemon asked for, not by the clock (the whole end
        # within SHELL_ENDS_S + 1.5 s was red at load 40, where each rest takes longer
        # than it asks): the rests between the two signals come to one moment, the one
        # look for a group that refused among them, and not to two.
        self.assertLessEqual(sum(looks), bridge.SHELL_ENDS_S + bridge.SHELL_DEAF_S + 0.02, looks[-5:])
        self.assertGreater(len(looks), 3)

    def test_a_job_that_is_stopped_is_made_to_end(self):
        d = self.resting("d20d2b")
        _line, job, group = self.leaves(d)
        os.kill(job, signal.SIGSTOP)
        self.assertTrue(tb.until(lambda: self.state_of(job) in (b"T", None), 3))
        self.assertEqual(d.meta()["shells"], 1)
        d.end_shells()
        self.assertEqual(len(self.said(d)), 1)
        self.assertTrue(tb.until(lambda: not bridge.group_there(group), 3), "a stopped job is still there")

    def test_one_that_leaves_at_the_word_is_not_waited_for(self):
        d = self.resting("d20d2c")
        _line, job, group = self.leaves(d)
        signals = []
        real = bridge.signal_group

        def signalled(to, sig):
            signals.append((to, sig))
            return real(to, sig)  # (21D2: whether it was delivered)

        began = time.time()
        with mock.patch.object(bridge, "signal_group", signalled), mock.patch.object(bridge, "SHELL_ENDS_S", 30.0):
            d.end_shells()
        took = time.time() - began
        self.assertEqual(signals, [(group, signal.SIGTERM)])
        self.assertLess(took, 10.0)
        self.assertTrue(tb.until(lambda: not bridge.group_there(group), 2))

    def test_two_jobs_one_of_which_stays(self):
        d = self.resting("d20d2d")
        _line, _first, leaves = self.leaves(d, uuid="b1")
        _line, _second, stays = self.leaves(d, "trap '' TERM; ", uuid="b2")
        signals = []
        real = bridge.signal_group

        def signalled(to, sig):
            signals.append((to, sig))
            return real(to, sig)  # (21D2: whether it was delivered)

        with mock.patch.object(bridge, "signal_group", signalled):
            d.end_shells()
        self.assertEqual(signals, [(leaves, signal.SIGTERM), (stays, signal.SIGTERM), (stays, signal.SIGKILL)])
        self.assertTrue(tb.until(lambda: not bridge.group_there(stays) and not bridge.group_there(leaves), 3))

    def test_a_line_that_runs_and_ignores_the_word_is_made_to_end_too(self):
        d = self.resting("d20d2e")
        ready = os.path.join(d.cwd, "ready")
        line = "trap '' TERM; echo $$ > %s; sleep 25" % ready
        self.assertEqual(d.handle({"op": "bash", "command": line, "uuid": "b1", "timeout": 30}), {"ok": True})
        self.assertTrue(tb.until(lambda: os.path.exists(ready) and open(ready).read().strip() and d.shell_procs, 5))
        shell = list(d.shell_procs)[0].pid
        self.pids.append(shell)
        d.end_shells()
        self.assertTrue(tb.until(lambda: not bridge.group_there(shell), 3), "the line's shell runs on past the daemon's end")
        # No word of a job: the line's own row says how it ended.
        self.assertEqual(self.said(d), [])
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells, 5))

    def test_nothing_of_the_persons_runs_and_nothing_is_waited_for(self):
        d = self.resting("d20d2f")
        began = time.time()
        with mock.patch.object(bridge, "SHELL_ENDS_S", 30.0):
            d.end_shells()
        self.assertLess(time.time() - began, 10.0)
        self.assertEqual(self.said(d), [])


class SaidOnce(unittest.TestCase):
    """20C5."""

    def test_a_word_that_claude_code_would_read_as_an_option(self):
        self.assertEqual([bridge.an_option(word) for word in ("-p", "--resume", "-", "a-b", "_x", "", None, 5, ["-p"])],
                         [True, True, True, False, False, False, False, False, False])
        # Its two askers: a conversation's id, and the entry a conversation is cut at.
        self.assertEqual([bridge.session_named(word) for word in ("-p", "_x", "a-b", "0f8fad5b-d9cb")], [False, False, True, True])
        flags = lambda at: bridge.Cut(at, bridge.UNMARKED, False).flags()  # noqa: E731
        self.assertEqual([flags(at) for at in ("u-1", "-u1", "--fork-session", None)], [["--resume-session-at", "u-1"], [], [], []])

    def test_what_a_line_left_still_runs(self):
        over = threading.Event()
        self.addCleanup(over.set)
        reads = threading.Thread(target=over.wait, args=(30,), daemon=True)
        reads.start()
        done = threading.Thread(target=lambda: None)
        done.start()
        done.join()
        mine = subprocess.Popen([sys.executable, "-I", "-S", "-c", "import time; time.sleep(20)"], start_new_session=True)
        self.addCleanup(mine.wait, 10)
        self.addCleanup(mine.kill)
        gone = subprocess.Popen([sys.executable, "-I", "-S", "-c", "pass"], start_new_session=True)
        gone.wait(20)
        self.assertEqual([bridge.left_runs(left) for left in ((mine.pid, reads), (mine.pid, done), (gone.pid, reads), (gone.pid, done))],
                         [True, False, False, False])

    def test_the_dash_is_looked_for_in_one_place(self):
        with open(bridge.__file__, encoding="utf-8") as f:
            text = f.read()
        # A word looked at for its dash: in `an_option`, and nowhere else for an argument
        # (`runs_claude` looks for a script among a command line's words: another question).
        self.assertEqual(re.findall(r"^.*startswith\(\"-\"\).*$", text, re.M),
                         ['    return isinstance(word, str) and word.startswith("-")', '    script = next((a for a in args[1:] if not a.startswith("-")), "")'])


class AJobTheDaemonBeforeLeftToNobody(unittest.TestCase):
    """20R2."""

    # (21S3 = 21W4: the pane's name for the daemon, and what he can do.)
    WORDS = ("may still be running on Claude's machine, or ended with the pane's helper that held it: "
             "that helper was ended from outside, and nothing here ends the command now. "
             "If it should not run on, look for its process there and end it yourself.")

    def setUp(self):
        self.pids = []
        self.addCleanup(self.end_mine)

    def end_mine(self):
        for pid in self.pids:
            try:
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass

    def after(self, slot, left, **opts):
        """A daemon on a slot whose state file says `left` of the daemon before."""
        os.makedirs(bridge.slot_dir(slot), exist_ok=True)
        bridge.write_json(os.path.join(bridge.slot_dir(slot), "meta.json"), left)
        return tb.a_daemon(slot, **opts)

    def orphaned(self, d):
        return [note for note in tb.notes(d, "error") if "orphaned" in note]

    def started(self, slot, left):
        d = self.after(slot, left)
        signals = []
        with mock.patch.object(bridge, "signal_group", lambda group, sig: signals.append((group, sig))), \
                mock.patch.object(bridge.os, "killpg", lambda group, sig: signals.append((group, sig))), \
                mock.patch.object(bridge.os, "kill", lambda pid, sig: signals.append((pid, sig))):
            self.assertTrue(d.spawn(d.session_id))
        self.assertEqual(signals, [], "something was signalled at the start")
        return d

    def test_the_words(self):
        say = bridge.left_orphaned
        self.assertEqual(say(["npm run dev &"]), "What `!npm run dev &` left running " + self.WORDS)
        self.assertEqual(say(["a &", None, "b &"]), "What `!a &`, `!b &` and 1 more left running " + self.WORDS)
        self.assertEqual(say([None]), "A command left running by a \"!\" line " + self.WORDS)
        self.assertEqual(say([None, None]), "2 commands left running by a \"!\" line " + self.WORDS)
        # The daemon's own end says its line as before.
        self.assertEqual(bridge.left_ended(["npm run dev &"]), "What `!npm run dev &` left running ended with Claude Code.")
        self.assertEqual(bridge.left_ended([None]), "A command left running by a \"!\" line ended with Claude Code.")

    def test_a_state_that_says_a_job_was_held_and_no_end(self):
        d = self.started("d20r2a", {"shells": 1, "jobs": ["npm run dev &"], "state": "idle", "stopping": False, "pid": 4242})
        notes = self.orphaned(d)
        self.assertEqual([(note["text"], note["orphaned"]) for note in notes], [("What `!npm run dev &` left running " + self.WORDS, 1)])
        # A row that stays, as the daemon's other errors: behind its message at every later start.
        self.assertEqual(bridge.kept("b", notes[0])[0], bridge.EACH)
        # Said once: this daemon's next start has no second word, and holds nothing of it.
        self.assertEqual((d.meta()["shells"], d.meta()["jobs"]), (0, []))
        self.assertTrue(d.start_again("restart"))
        self.assertEqual(len([e for e in tb.log_of(d) if e["d"].get("type") == "error" and "orphaned" in e["d"]]), 1)

    def test_what_the_file_says_of_it(self):
        named = "What `!a &` left running " + self.WORDS
        for n, (left, said) in enumerate((
                ({"shells": 1}, ["A command left running by a \"!\" line " + self.WORDS]),
                ({"shells": 2, "jobs": ["a &"]}, ["What `!a &` and 1 more left running " + self.WORDS]),
                ({"shells": 1, "jobs": ["a &", "b &"]}, ["What `!a &`, `!b &` left running " + self.WORDS]),
                ({"shells": 1, "jobs": "a &"}, ["A command left running by a \"!\" line " + self.WORDS]),
                ({"shells": 2, "jobs": [5, None, "a &", ["x"], ""]}, ["What `!a &` and 1 more left running " + self.WORDS]),
                ({"shells": 1, "jobs": ["a &"], "stopping": None}, [named]),
                ({"shells": 1, "jobs": ["x" * 300]}, ["What `!%s…` left running %s" % ("x" * 200, self.WORDS)]),
                # It ended by its own doing (its own end said what it ended), or held none.
                # (21D1: by the word written behind its jobs' end, `shells_ended`. `stopping`
                # is written where the end begins: it says so only in a file of a build
                # before the word, as this row's.)
                ({"shells": 1, "jobs": ["a &"], "stopping": True}, []),
                ({"shells": 1, "jobs": ["a &"], "stopping": True, "shells_ended": True}, []),
                ({"shells": 1, "jobs": ["a &"], "stopping": True, "shells_ended": False}, [named]),
                ({"shells": 0, "jobs": []}, []),
                ({"shells": 0, "jobs": ["a &"]}, []),
                ({}, []),
                # A number that is none.
                ({"shells": True, "jobs": ["a &"]}, []),
                ({"shells": "1", "jobs": ["a &"]}, []),
                ({"shells": -1}, []),
                ({"shells": [1]}, []),
                ({"shells": 1.5}, []),
                ({"shells": 10 ** 30, "jobs": ["a &"]}, ["What `!a &` and 99 more left running " + self.WORDS]))):
            d = self.started("d20r2b%d" % n, left)
            self.assertEqual([note["text"] for note in self.orphaned(d)], said, left)
            tb.put_away()

    def test_behind_the_conversation_that_is_read_back(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.addCleanup(shutil.rmtree, cwd, True)
        self.addCleanup(shutil.rmtree, os.path.join(bridge.projects_root(), bridge.project_slug(cwd)), True)
        tb.transcript("sess-d20r2c", cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        left = {"session_id": "sess-d20r2c", "shells": 1, "jobs": ["npm run dev &"], "opts": {"cwd": cwd}}
        with mock.patch.object(bridge, "holder_of", lambda session: None):
            d = self.after("d20r2c", left, cwd=cwd, resume="sess-d20r2c")
            self.assertTrue(d.spawn(d.session_id))
        kinds = [e["d"].get("type") for e in tb.log_of(d)]
        order = [kind for kind in kinds if kind in ("history_begin", "history_end", "error", "spawn")]
        self.assertEqual(order, ["history_begin", "history_end", "error", "spawn"])
        self.assertEqual(len(self.orphaned(d)), 1)

    def test_a_daemon_that_is_let_go_says_it_too(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.addCleanup(shutil.rmtree, cwd, True)
        self.addCleanup(shutil.rmtree, os.path.join(bridge.projects_root(), bridge.project_slug(cwd)), True)
        tb.transcript("sess-d20r2d", cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        left = {"session_id": "sess-d20r2d", "shells": 1, "jobs": ["npm run dev &"], "opts": {"cwd": cwd}}
        d = self.after("d20r2d", left, cwd=cwd, resume="sess-d20r2d", hold=True)
        d.let_go()
        self.assertEqual((d.started, len(self.orphaned(d))), ([], 1))

    def test_a_real_job_and_a_daemon_that_ran_no_end(self):
        d, claude = tb.running("d20r2e")
        d.env["SHELL"] = "/bin/sh"
        tb.answer_to(d, claude, "initialize", {})
        d.state, d.at_rest = "idle", True
        pidfile = os.path.join(d.cwd, "pid")
        line = "sleep 25 & echo $! > %s; echo started" % pidfile
        self.assertEqual(d.handle({"op": "bash", "command": line, "uuid": "b1", "timeout": 15}), {"ok": True})
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells, 10))
        with open(pidfile) as f:
            job = int(f.read())
        self.pids.append(job)
        # What the daemon says of itself, and the slot's file with it.
        self.assertEqual((d.meta()["shells"], d.meta()["jobs"]), (1, [line]))
        kept = lambda: bridge.read_json(os.path.join(d.dir, "meta.json"), {})  # noqa: E731
        self.assertTrue(tb.until(lambda: kept().get("jobs") == [line], 5), kept())
        self.assertEqual((kept()["shells"], kept()["stopping"]), (1, False))
        # Ended from outside: nothing of its end runs, and the slot is free.
        d.lock.close()
        after = tb.a_daemon("d20r2e", cwd=d.cwd)
        self.assertTrue(after.spawn(after.session_id))
        self.assertEqual([note["text"] for note in self.orphaned(after)], ["What `!%s` left running %s" % (line, self.WORDS)])
        self.assertEqual((after.meta()["shells"], after.meta()["jobs"]), (0, []))
        os.kill(job, 0)  # (it runs on: nothing was ended)
        self.assertEqual(self.state_of(job) in (b"S", b"R"), True)

    def state_of(self, pid):
        return (bridge.stat_of(pid) or (None,))[0]

    def test_a_job_that_is_over_is_in_no_state(self):
        d, claude = tb.running("d20r2f")
        d.env["SHELL"] = "/bin/sh"
        tb.answer_to(d, claude, "initialize", {})
        d.state, d.at_rest = "idle", True
        pidfile = os.path.join(d.cwd, "pid")
        line = "sleep 25 & echo $! > %s; echo started" % pidfile
        self.assertEqual(d.handle({"op": "bash", "command": line, "uuid": "b1", "timeout": 15}), {"ok": True})
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells, 10))
        with open(pidfile) as f:
            job = int(f.read())
        self.pids.append(job)
        group = d.shells_left[0][0]
        os.kill(job, signal.SIGTERM)
        self.assertTrue(tb.until(lambda: not bridge.group_there(group), 5))
        d.tend_left()
        kept = bridge.read_json(os.path.join(d.dir, "meta.json"), {})
        self.assertEqual((kept["shells"], kept["jobs"], d.meta()["jobs"]), (0, [], []))
        d.lock.close()
        after = tb.a_daemon("d20r2f", cwd=d.cwd)
        self.assertTrue(after.spawn(after.session_id))
        self.assertEqual(self.orphaned(after), [])


class WhatHoldsADaemonThatIsLeft(unittest.TestCase):
    """20D1, the far side's half."""

    def setUp(self):
        self.pids = []
        self.addCleanup(self.end_mine)

    def end_mine(self):
        for pid in self.pids:
            try:
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass

    def test_each_thing_by_its_name(self):
        says = bridge.holds
        for state in ("idle", "exited", "stopped", "starting"):
            self.assertEqual(says({"state": state, "pending": [], "shells": 0, "background": 0, "scheduled": False}), [], state)
        for state in ("running", "requires_action", None, "something new"):
            self.assertEqual(says({"state": state}), ["turn"], state)
        self.assertEqual(says({}), ["turn"])
        self.assertEqual(says({"state": "idle", "pending": ["r1"]}), ["question"])
        self.assertEqual(says({"state": "idle", "shells": 1}), ["shells"])
        self.assertEqual(says({"state": "idle", "background": 2}), ["background"])
        self.assertEqual(says({"state": "idle", "scheduled": True}), ["scheduled"])
        self.assertEqual(says({"state": "running", "pending": ["r1"], "shells": 2, "background": 1, "scheduled": True}),
                         ["turn", "question", "shells", "background", "scheduled"])

    def test_resting_is_holding_nothing(self):
        # Every meta of these values at these places: `rests` as it was written before.
        was = lambda meta: bool(meta.get("state") in ("idle", "exited", "stopped", "starting") and not meta.get("pending")  # noqa: E731
                                and not meta.get("shells") and not meta.get("background") and not meta.get("scheduled"))
        n = 0
        for state in ("idle", "exited", "stopped", "starting", "running", "requires_action", None):
            for pending in ([], ["r1"], None):
                for shells in (0, 1, None):
                    for background in (0, 3, None):
                        for scheduled in (False, True, None):
                            meta = {"state": state, "pending": pending, "shells": shells, "background": background, "scheduled": scheduled}
                            self.assertIs(bridge.rests(meta), was(meta), meta)
                            self.assertEqual(bridge.rests(meta), not bridge.holds(meta), meta)
                            n += 1
        self.assertEqual(n, 7 * 81)

    def test_ensure_names_it_of_a_daemon_it_leaves(self):
        for n, (meta, held) in enumerate((
                ({"file": OLD, "state": "idle", "shells": 1}, ["shells"]),
                ({"file": OLD, "state": "running", "shells": 1}, ["turn", "shells"]),
                ({"file": OLD, "state": "idle", "background": 1}, ["background"]),
                ({"file": OLD, "state": "idle", "scheduled": True}, ["scheduled"]),
                ({"file": OLD, "state": "requires_action", "pending": ["r1"]}, ["turn", "question"]))):
            for how in ({}, {"replace": True}, {"wake": True}):
                reply, told, signals = ensure("d20d1a%d" % n, meta, **how)
                self.assertEqual((reply, [cmd["op"] for cmd in told], signals), ({"started": False, "meta": meta, "stale": True, "holds": held}, ["status"], []), (meta, how))

    def test_only_of_an_older_daemon_that_stays(self):
        this = bridge.os.path.abspath(bridge.__file__)
        # This build's daemon: nothing is to be replaced, and nothing is named.
        reply, _told, _ = ensure("d20d1b0", {"file": this, "state": "idle", "shells": 1})
        self.assertEqual(reply, {"started": False, "meta": {"file": this, "state": "idle", "shells": 1}, "stale": False})
        # An older one that rests is replaced: a start, and no word of anything held.
        reply, told, _ = ensure("d20d1b1", {"file": OLD, "state": "idle", "shells": 0})
        self.assertEqual(([cmd["op"] for cmd in told], "start" in reply, "holds" in reply), (["status", "stop"], True, False))
        # One whose Claude Code does not run is left asleep: it holds nothing.
        reply, _told, _ = ensure("d20d1b2", {"file": OLD, "state": "exited"}, replace=True)
        self.assertEqual(reply, {"started": False, "meta": {"file": OLD, "state": "exited"}, "stale": True, "asleep": True})

    def test_a_daemon_that_says_no_to_the_stop_is_named_by_how_it_stands_now(self):
        meta = {"file": OLD, "state": "idle"}
        now = dict(meta, shells=1)
        reply, _told, _ = ensure("d20d1c0", meta, stops={"ok": False, "busy": True, "meta": now})
        self.assertEqual(reply, {"started": False, "meta": now, "stale": True, "holds": ["shells"]})
        reply, _told, _ = ensure("d20d1c1", meta, stops={"ok": False, "error": "refused: …"})
        self.assertEqual(reply, {"started": False, "meta": meta, "stale": True, "holds": []})
        reply, _told, _ = ensure("d20d1c2", meta, stops={"ok": False, "busy": True, "meta": ["no object"]})
        self.assertEqual(reply, {"started": False, "meta": ["no object"], "stale": True, "holds": []})

    def test_an_older_idle_that_claude_code_does_not_say_is_a_turn(self):
        d, _claude = tb.running("d20d1d")
        d.on_message({"type": "system", "subtype": "session_state_changed", "state": "running"})
        meta = {"file": OLD, "state": "idle"}
        reply, told, _ = ensure("d20d1d", meta, replace=True)
        self.assertEqual((reply, [cmd["op"] for cmd in told]), ({"started": False, "meta": meta, "stale": True, "holds": ["turn"]}, ["status"]))

    def asked(self, d, **how):
        """`ensure` of a newer build's helper over the real daemon `d`, every answer the
        daemon's own (of an older build's file): the answer, and what the daemon was told."""
        told = []

        def talk(_slot, cmd, timeout=130):
            told.append(cmd["op"])
            reply = d.handle(dict(cmd))
            return dict(reply, meta=dict(reply["meta"], file=OLD)) if isinstance(reply.get("meta"), dict) else reply

        with mock.patch.object(bridge, "daemon_pid", lambda _slot: None if d.stopping else 4242), mock.patch.object(bridge, "talk", talk), \
                mock.patch.object(bridge, "is_daemon", lambda pid, _slot: pid == 4242), \
                mock.patch.object(bridge, "is_stopped", lambda pid: False), mock.patch.object(bridge.os, "kill", lambda pid, sig: told.append(("signal", pid))):
            reply = tb.said(bridge.cmd_ensure, d.slot, dict({"cwd": d.cwd}, **how))
        return reply, told

    def test_a_real_job_a_line_left_running(self):
        d, claude = tb.running("d20d1e")
        d.env["SHELL"] = "/bin/sh"
        tb.answer_to(d, claude, "initialize", {})
        d.state, d.at_rest = "idle", True
        pidfile = os.path.join(d.cwd, "pid")
        line = "sleep 25 & echo $! > %s; echo started" % pidfile
        self.assertEqual(d.handle({"op": "bash", "command": line, "uuid": "b1", "timeout": 15}), {"ok": True})
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells, 10))
        with open(pidfile) as f:
            job = int(f.read())
        self.pids.append(job)
        group = d.shells_left[0][0]
        for how in ({}, {"wake": True}, {"replace": True}):
            reply, told = self.asked(d, **how)
            self.assertEqual((reply["started"], reply["stale"], reply["holds"], reply["meta"]["shells"], reply["meta"]["jobs"], "start" in reply, told, d.stopping),
                             (False, True, ["shells"], 1, [line], False, ["status"], False), how)
        # The job over: nothing holds it, and the clock's asking replaces it.
        os.kill(job, signal.SIGTERM)
        self.assertTrue(tb.until(lambda: not bridge.group_there(group), 5))
        reply, told = self.asked(d, replace=True)
        self.assertEqual((told, "holds" in reply, d.stopping, d.replaced), (["status", "stop"], False, True, True))
        self.assertIn("serve", reply["start"]["argv"])

    def test_a_line_that_runs(self):
        d, claude = tb.running("d20d1f")
        tb.answer_to(d, claude, "initialize", {})
        d.state, d.at_rest = "idle", True
        line, gate = a_command_that_waits(self)
        self.assertEqual(d.handle(line), {"ok": True})
        self.assertTrue(tb.until(lambda: d.shell_procs))
        reply, told = self.asked(d, replace=True)
        # (21R2: a line that runs is named too, for the daemon after one that is killed under it.)
        self.assertEqual((reply["stale"], reply["holds"], reply["meta"]["jobs"], told), (True, ["shells"], [line["command"]], ["status"]))
        let_go(gate)
        self.assertTrue(tb.until(lambda: tb.notes(d, "bash_done") and not d.shells))


def piece(text, index=0, kind="text_delta", field="text"):
    """A piece of an answer as Claude Code streams it."""
    return {"type": "stream_event", "event": {"type": "content_block_delta", "index": index, "delta": {"type": kind, field: text}}, "parent_tool_use_id": None}


class TheFlusherSleepsWhileNothingIsHeld(unittest.TestCase):
    """20P4."""

    def flushing(self, slot):
        """A daemon with its flusher running, as `run` starts it, and the calls of
        `flush_deltas` that thread made (each with the time)."""
        d, _claude = tb.running(slot)
        calls = []
        real = d.flush_deltas

        def counted():
            if threading.current_thread() is thread:
                calls.append(time.time())
            return real()

        d.flush_deltas = counted
        thread = threading.Thread(target=d.flusher, daemon=True)
        thread.start()

        def over():
            d.stopping = True
            d.delta_held.set()
            thread.join(5)

        self.addCleanup(over)
        return d, calls, thread

    def pieces(self, d):
        return [e["d"]["event"]["delta"] for e in tb.log_of(d) if e["k"] == "c" and e["d"].get("type") == "stream_event"]

    def test_at_rest_it_does_not_wake(self):
        d, calls, thread = self.flushing("d20p4a")
        time.sleep(1.0)
        self.assertEqual(len(calls), 0, "the flusher woke %d times in a second with nothing held" % len(calls))
        self.assertTrue(thread.is_alive())

    def test_one_piece_with_nothing_after_it_is_written_within_its_time(self):
        d, calls, _thread = self.flushing("d20p4b")
        time.sleep(0.2)
        began = time.time()
        d.on_message(piece("alone"))
        self.assertTrue(tb.until(lambda: self.pieces(d), 2), "a piece waited for the next one")
        took = time.time() - began
        self.assertEqual(self.pieces(d), [{"type": "text_delta", "text": "alone"}])
        # (Its 35 ms, and what a machine at work adds.)
        self.assertGreaterEqual(took, bridge.DELTA_MS / 1000.0 * 0.5)
        self.assertLess(took, 1.5)
        # …and nothing more: it sleeps again.
        time.sleep(0.5)
        self.assertLessEqual(len(calls), 2)
        self.assertEqual((d.deltas, d.delta_order), ({}, []))

    def test_the_count_of_the_thinkings_tokens_alone_is_written_too(self):
        d, _calls, _thread = self.flushing("d20p4c")
        d.on_message({"type": "system", "subtype": "thinking_tokens", "estimated_tokens": 41})
        tokens = lambda: [e["d"] for e in tb.log_of(d) if e["k"] == "c" and e["d"].get("subtype") == "thinking_tokens"]  # noqa: E731
        self.assertTrue(tb.until(tokens, 2))
        self.assertEqual(tokens(), [{"type": "system", "subtype": "thinking_tokens", "estimated_tokens": 41}])

    def test_pieces_that_come_together_are_one_line(self):
        d, _calls, _thread = self.flushing("d20p4d")
        for letter in "abcde":
            d.on_message(piece(letter))
        d.on_message(piece("{", 1, "input_json_delta", "partial_json"))
        self.assertTrue(tb.until(lambda: "".join(p.get("text", "") for p in self.pieces(d)) == "abcde" and any("partial_json" in p for p in self.pieces(d)), 2))
        time.sleep(0.2)
        said = self.pieces(d)
        self.assertEqual(("".join(p.get("text", "") for p in said), "".join(p.get("partial_json", "") for p in said)), ("abcde", "{"))
        self.assertLessEqual(len(said), 4)

    def test_a_piece_held_right_behind_a_flush_does_not_wait_for_the_next(self):
        # Whatever the moment: as the flusher takes what is held, just after it has, and
        # once it is back. A piece held where the flusher had looked already and was not
        # yet asleep again stayed until the next piece came (nothing does, here).
        d, _calls, thread = self.flushing("d20p4e")
        counted = d.flush_deltas
        late = []

        def with_one_more():
            counted()
            if threading.current_thread() is thread and not late:
                late.append(True)
                d.holds_back(piece("behind"))  # (as the thread that reads Claude Code holds it)

        d.flush_deltas = with_one_more
        d.on_message(piece("first"))
        self.assertTrue(tb.until(lambda: [p.get("text") for p in self.pieces(d)] == ["first", "behind"], 2), self.pieces(d))
        early = []
        real_lock = d.delta_lock

        class Before:
            """The queue's lock, with one more piece held just before the flusher takes it."""

            def __enter__(self):
                if threading.current_thread() is thread and not early:
                    early.append(True)
                    with real_lock:
                        d.deltas[(None, 0, "text_delta")][1] += " and more"
                    d.delta_held.set()
                return real_lock.__enter__()

            def __exit__(self, *a):
                return real_lock.__exit__(*a)

        d.delta_lock = Before()
        d.on_message(piece("second"))
        self.assertTrue(tb.until(lambda: [p.get("text") for p in self.pieces(d)] == ["first", "behind", "second and more"], 2), self.pieces(d))
        d.delta_lock = real_lock
        time.sleep(0.3)
        self.assertEqual((d.deltas, d.thinking_tokens), ({}, None))

    def flushers(self, d):
        return [t for t in threading.enumerate() if getattr(getattr(t, "_target", None), "__self__", None) is d and t._target.__name__ == "flusher"]

    def test_the_daemons_own_loop_at_rest_and_its_end(self):
        d = tb.a_daemon("d20p4f", hold=True)
        calls = []
        real = d.flush_deltas
        d.flush_deltas = lambda: (calls.append(threading.current_thread()), real())[1]
        hold = mock.patch.object(bridge, "HOLD_S", 30.0)
        hold.start()
        self.addCleanup(hold.stop)
        thread = threading.Thread(target=d.run)

        def stop():
            d.stopping = True
            d.ending.set()
            thread.join(20)

        self.addCleanup(stop)
        thread.start()
        self.assertTrue(tb.until(lambda: self.flushers(d), 5))
        flusher = self.flushers(d)[0]
        time.sleep(1.2)
        self.assertEqual([t for t in calls if t is flusher], [], "the flusher woke at rest")
        # A piece is written while the loop runs, and the thread ends with the daemon.
        d.holds_back(piece("x"))
        self.assertTrue(tb.until(lambda: [t for t in calls if t is flusher], 2))
        stop()
        self.assertFalse(thread.is_alive())
        self.assertTrue(tb.until(lambda: not flusher.is_alive(), 3), "the flusher sleeps on after the daemon's end")


if __name__ == "__main__":
    unittest.main()
