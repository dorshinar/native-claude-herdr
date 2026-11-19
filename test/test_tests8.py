"""Tests the fifth pass's tests lens found missing in the daemon: single lines that could
be broken with every test still passing (tools/reviews/mutations-pass5.tsv).
Run: python3 -m unittest discover -s test -p 'test_tests8.py'
"""
import os
import subprocess
import sys
import threading
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon7 as t7

bridge = tb.bridge

IDLE = {"type": "system", "subtype": "session_state_changed", "state": "idle"}


class APaneThatClosedAndCameBack(unittest.TestCase):
    """A pane that closes says so (`detach`), and its daemon rests five minutes instead
    of thirty. The pane's next command is the pane, back: thirty again (5M6)."""

    def rests(self, d, quiet):
        return bridge.should_reap(quiet, d.state, d.pending, d.background, d.wakes.scheduled, d.detached_at)

    def test_its_next_command_gives_the_daemon_its_half_hour_again(self):
        d, _ = tb.running("t8m6a")
        d.on_message(IDLE)
        quiet = bridge.DETACHED_REAP_S + 5
        self.assertFalse(self.rests(d, quiet))
        self.assertEqual(d.handle({"op": "detach"}), {"ok": True})
        self.assertTrue(self.rests(d, quiet))
        # Asked how it stands (anybody may): still closed.
        d.handle({"op": "status"})
        self.assertTrue(self.rests(d, quiet))
        # Any other command is the pane's.
        d.handle({"op": "statusline", "input": {}})
        self.assertEqual((d.detached_at, self.rests(d, quiet), self.rests(d, bridge.IDLE_REAP_S + 5)), (None, False, True))


# A stand-in for Claude Code with something of its own that its parent left at once (a
# hook's or a status line's `&`): started by Claude Code with no session of its own, as a
# command of the Bash tool has, so it is in Claude Code's session; and its parents no
# longer lead to Claude Code. What it runs is named third from the end.
LEAVES_ONE_IN_ITS_SESSION = ("import os,subprocess,sys,time\n"
                             "if os.fork() == 0:\n"
                             "    subprocess.Popen([sys.executable,'-I','-S','-c',sys.argv[-3],sys.argv[-2],sys.argv[-1]])\n"
                             "    os._exit(0)\n"
                             "os.wait()\n"
                             "time.sleep(30)\n")
IN_A_GROUP_OF_ITS_OWN = "import os\nos.setpgid(0, 0)\n" + tb.CONNECT


class ACallerInClaudeCodesOwnSession(unittest.TestCase):
    """The last rule of `from_claude`: a caller that no rule about its parents caught (it
    was left by its parent: its parents lead to nobody here) is still Claude Code's when
    it is in Claude Code's session. With that rule answering "no" for everyone every
    test passed (5M6)."""

    setUp = tb.WhoIsCalling.setUp
    tearDown = tb.WhoIsCalling.tearDown
    caller = tb.WhoIsCalling.caller

    def left_by(self, script=tb.CONNECT):
        self.d.proc = subprocess.Popen([sys.executable, "-I", "-S", "-c", LEAVES_ONE_IN_ITS_SESSION, script, "8", self.path],
                                       start_new_session=True)
        self.started.append(self.d.proc)
        conn = self.caller()
        pid = bridge.peer_pid(conn)
        self.addCleanup(end, pid)
        # Left: neither Claude Code nor this process (the daemon's) is above it.
        self.assertTrue(tb.until(lambda: self.d.proc.pid not in (bridge.parents_of(pid) or [self.d.proc.pid])))
        parents = bridge.parents_of(pid)
        self.assertNotIn(os.getpid(), parents)
        return conn, pid

    def test_one_left_in_its_session_and_group_is_refused(self):
        conn, pid = self.left_by()
        self.assertEqual((os.getsid(pid), os.getpgid(pid)), (self.d.proc.pid, self.d.proc.pid))
        self.assertTrue(self.d.from_claude(conn))

    def test_so_is_one_in_a_group_of_its_own_there(self):
        # (As a shell with job control puts what it starts.)
        conn, pid = self.left_by(IN_A_GROUP_OF_ITS_OWN)
        self.assertEqual((os.getsid(pid), os.getpgid(pid)), (self.d.proc.pid, pid))
        self.assertTrue(self.d.from_claude(conn))

    def test_with_no_claude_code_running_it_passes(self):
        # (Whose it was cannot be told any more: as for any caller from outside.)
        conn, pid = self.left_by()
        self.d.proc.kill()
        self.d.proc.wait()
        self.assertFalse(self.d.from_claude(conn))


class ANoteThatLookedBeforeTheLastWord(unittest.TestCase):
    """The daemon's last line is "bridge_exit". `note()` looked whether that was said
    and wrote in a second step: a thread that looked a moment before the end (the branch
    asked of git) wrote its line behind the last one. Seen as test_daemon3.py's last
    assertion failing once on a busy machine (5M8)."""

    def test_its_line_is_written_before_the_last_word_not_behind_it(self):
        served = tb.Served("t8m8a")
        d = served.d
        real = d.log.append
        looked, go = threading.Event(), threading.Event()

        def append(kind, data, *more, **how):
            if data.get("name") == "late":
                looked.set()  # the note has looked: the last word is not said yet
                go.wait(10)
            return real(kind, data, *more, **how)

        with served:
            d.log.append = append
            late = threading.Thread(target=lambda: d.note("branch", name="late"))
            late.start()
            self.assertTrue(looked.wait(10))
            # The daemon ends meanwhile. (It said its last word within a moment, with
            # the note still to write; now its end waits for the note.)
            bridge.talk("t8m8a", {"op": "stop"}, timeout=10)
            tb.until(lambda: "bridge_exit" in tb.kinds(d), 0.3)
            go.set()
            late.join(10)
        said = tb.kinds(d)
        self.assertEqual((said[-1], said.count("bridge_exit")), ("bridge_exit", 1))
        self.assertEqual([note["name"] for note in tb.notes(d, "branch")][-1], "late")
        # And what comes after it is not written at all (test_lastword.py).
        d.note("status_line", text="late")
        self.assertEqual(tb.kinds(d)[-1], "bridge_exit")

    def test_a_note_that_comes_while_the_last_word_is_being_said_is_not_written(self):
        # (Between the last line's writing and the daemon's knowing that it is written.)
        served = tb.Served("t8m8c")
        d = served.d
        real = d.keep
        between = []

        def keep(kind, line, at):
            # (What a note does last, with its line written.)
            if line.get("type") == "bridge_exit":
                between.append(threading.Thread(target=lambda: d.note("branch", name="between")))
                between[0].start()
                between[0].join(0.2)
            return real(kind, line, at)

        with served:
            d.keep = keep
        self.assertEqual(len(between), 1)
        between[0].join(10)
        self.assertEqual((tb.kinds(d)[-1], [note["name"] for note in tb.notes(d, "branch")].count("between")), ("bridge_exit", 0))


class TwoThatSaveTheSlotsStateAtOnce(unittest.TestCase):
    """The slot's file is the daemon's state as it was last saved, and each save wrote
    the picture it had taken a moment before, with nothing between two that saved at
    once: the older picture could be written last, and stayed until the next save. Seen
    as test_bridge.py reading "stopping": false after `stop` was answered, once, on a
    busy machine (5M8)."""

    def test_the_older_picture_is_not_the_one_that_stays(self):
        d, _ = tb.running("t8m8b")
        path = os.path.join(d.dir, "meta.json")
        real = bridge.write_json
        taken, go = threading.Event(), threading.Event()

        def write(to, value):
            if to == path and not value["stopping"] and not taken.is_set():
                taken.set()  # the older picture is taken, and slow on its way to the file
                go.wait(10)
            return real(to, value)

        with mock.patch.object(bridge, "write_json", write):
            older = threading.Thread(target=d.save)
            older.start()
            self.assertTrue(taken.wait(10))
            # A stop arrives meanwhile, and saves that the daemon is ending.
            d.stopping = True
            newer = threading.Thread(target=d.save)
            newer.start()
            tb.until(lambda: (bridge.read_json(path) or {}).get("stopping"), 0.3)
            go.set()
            older.join(10)
            newer.join(10)
        self.assertEqual(bridge.read_json(path)["stopping"], True)
        self.assertEqual([name for name in os.listdir(d.dir) if name.endswith(".tmp")], [])


class ANewConversationTakesNothingOfTheOldOne(unittest.TestCase):
    """`start_over` with no conversation to go on begins a new one: whatever it was told
    of a copy (`fork`) or of where the old one was cut (`at`) is not kept for the next
    start (5T1: `forget` takes both out; `start_over` asked for a conversation before
    it kept either, which was the same thing said twice)."""

    def test_neither_a_copy_nor_a_cut_is_kept_or_asked_of_claude_code(self):
        d, _ = tb.running("t8t1a")
        d.session_id = "an-old-conversation"
        d.opts.update(fork=True, at="entry-of-the-old-one")
        self.assertTrue(d.start_over(None, "clear", at="entry-of-the-old-one", fork=True))
        self.assertEqual((d.opts.get("fork"), d.opts.get("at"), d.session_id), (None, None, None))
        argv = d.started[-1].argv
        self.assertEqual([a for a in argv if a in ("--fork-session", "--resume-session-at", "--resume")], [])
        self.assertEqual(tb.notes(d, "reset")[-1], {"type": "reset", "resume": None, "reason": "clear", "at": None})
        # With one to go on, both are kept: a daemon started again goes on as the copy, cut there.
        for name in ("sess-t8t1b", "sess-t8t1c"):
            tb.transcript(name, d.cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        self.assertTrue(d.start_over("sess-t8t1b", "resume", at="a1", fork=True))
        self.assertEqual((d.opts.get("fork"), d.opts.get("at"), d.session_id), (True, "a1", "sess-t8t1b"))
        argv = d.started[-1].argv
        self.assertEqual((tb.flag(argv, "--resume"), tb.flag(argv, "--resume-session-at"), "--fork-session" in argv), ("sess-t8t1b", "a1", True))
        # And one that is neither a copy nor cut forgets what the one before was.
        self.assertTrue(d.start_over("sess-t8t1c", "resume"))
        self.assertEqual((d.opts.get("fork"), d.opts.get("at"), d.session_id), (None, None, "sess-t8t1c"))

    def test_nor_where_the_folder_still_waits_to_be_trusted(self):
        # (No Claude Code is started there: what the slot's file says is what the next
        # start goes by.)
        d = tb.a_daemon("t8t1d", trusted=False)
        d.session_id = "an-old-conversation"
        d.opts.update(fork=True, at="entry-of-the-old-one")
        self.assertTrue(d.start_over(None, "clear", at="entry-of-the-old-one", fork=True))
        self.assertEqual((d.started, [note["type"] for note in tb.notes(d, "untrusted")]), ([], ["untrusted"]))
        self.assertEqual((d.opts.get("fork"), d.opts.get("at"), d.session_id), (None, None, None))
        kept = bridge.read_json(os.path.join(d.dir, "meta.json"))
        self.assertEqual((kept["opts"].get("fork"), kept["opts"].get("at"), kept["session_id"]), (None, None, None))


class WhatASessionStillWakesFor(unittest.TestCase):
    """Two small rules of `schedule_said` and `woke` that no test held (the minor rows
    W02 and W05 of mutations-pass5.tsv)."""

    def test_a_loop_that_says_stopped_is_over_whatever_time_its_answer_names(self):
        # (2.1.328 says 0 with it; the word is what counts.)
        d, _ = tb.running("t8w2a")
        at = bridge.now_ms() + 71000
        d.on_message(t7.call("ScheduleWakeup", "toolu_w1", delaySeconds=60))
        d.on_message(t7.answered("toolu_w1", {"scheduledFor": at, "clampedDelaySeconds": 60, "wasClamped": False}))
        self.assertTrue(d.wakes.scheduled)
        d.on_message(t7.call("ScheduleWakeup", "toolu_w2", stop=True))
        d.on_message(t7.answered("toolu_w2", {"scheduledFor": at, "stopped": True, "cancelledWakeups": 1}))
        self.assertEqual((d.wakes.scheduled, d.wakes.until), (False, {}))

    def test_a_schedules_turn_that_begins_a_little_early_ends_the_one_for_that_time_and_no_other(self):
        d, _ = tb.running("t8w5a")
        soon, later = bridge.now_ms() + 30000, bridge.now_ms() + 600000
        for n, at in enumerate((soon, later)):
            d.on_message(t7.call("CronCreate", "toolu_c%d" % n, cron="30 14 28 2 *", prompt="remind me", recurring=False))
            d.on_message(t7.answered("toolu_c%d" % n, {"id": "0a0a0a0%d" % n, "humanSchedule": "once", "recurring": False, "nextFireAt": at}))
        self.assertEqual(sorted(d.wakes.until), ["0a0a0a00", "0a0a0a01"])
        # Its turn begins half a minute before the time it named: that one is over, the
        # one for ten minutes from now stands.
        d.on_message(t7.woke("schedule_wakeup"))
        self.assertEqual((sorted(d.wakes.until), d.wakes.scheduled), (["0a0a0a01"], True))


def end(pid):
    try:
        os.kill(pid, 9)
    except OSError:
        pass


if __name__ == "__main__":
    unittest.main()
