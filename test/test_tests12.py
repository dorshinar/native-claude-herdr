"""Pass 7, the tests' own weaknesses (pass 6's tests lens, 6T7-6T12): what a test leaves
running, what a run leaves behind, and the daemon's lines no test held
(tools/reviews/mutations-pass7.tsv).
Run: python3 -m unittest discover -s test -p 'test_tests12.py'
"""
import glob
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon11 as t11
import test_daemon6b as t6b
import test_daemon9a as t9a
from test_daemon11 import more
from test_link11 import log_line, numbers
from test_link12 import turn
from test_rewind11 import news, refuses_unknown

bridge = tb.bridge


class AShellATestLeftWaiting(unittest.TestCase):
    """6T9: test_daemon11's "!" line that is sent again while it runs waited in a loop of
    its own (`while [ ! -e gate ]`), and only the test's last lines opened the gate. An
    assertion that failed before them left the shell looping: until the daemon's two
    minutes for a command were over, or for good where the run ended first (two such
    shells were found after five hours). It waits by the suite's own line now, which
    the test lets go as it ends, however it ends (test_daemon9a `a_command_that_waits`)."""

    def test_the_line_sent_again_while_it_runs_is_let_go_by_a_test_that_fails_before_its_gate(self):
        made, real, until = [], tb.running, tb.until

        def running(slot, **opts):
            d, claude = real("t12t9a", **opts)
            took = d.handle

            # (Ten seconds for the command, not two minutes: a loop nobody lets go is
            # ended by the daemon then, with another code, and this test still fails.
            # And the line has begun before the test goes on to fail: one that the
            # end of its daemon overtakes before its shell is started is not run at
            # all, since 23D1, and the test's own end is such an end.)
            def handle(cmd):
                answer = took(dict(cmd, timeout=10) if cmd.get("op") == "bash" else cmd)
                if cmd.get("op") == "bash" and answer == {"ok": True}:
                    until(lambda: d.shell_procs or tb.notes(d, "bash_done"), 30)
                return answer

            d.handle = handle
            made.append(d)
            return d, claude

        result = unittest.TestResult()
        # It fails where it looks for what the command wrote: before it lets the command go.
        with mock.patch.object(tb, "running", running), mock.patch.object(tb, "until", lambda *a, **k: False):
            t11.AShellLineSentAgain("test_nor_while_it_still_runs").run(result)
        self.assertEqual((len(result.failures), result.errors), (1, []))
        d = made[0]
        self.assertTrue(until(lambda: not d.shells, 30))
        # Let go, not ended by the daemon: the command came to its own end.
        self.assertEqual([note["code"] for note in tb.notes(d, "bash_done")], [0])

    def test_no_other_test_starts_a_loop_of_its_own(self):
        # A shell loop in a test's source: each one here was looked at and has an end of
        # its own. A new one fails this until it has one too (or waits by the suite's
        # line) and is named here.
        ends_by_itself = {
            # Until its gate opens, its run's folder is gone, or its time is over.
            ("test_daemon9a.py", "while [ -d %s ] && [ ! -e %s ] && [ $n -lt %d ]; do"),
            # Over its own arguments, one fewer at each round.
            ("test_daemon9a.py", 'while [ $# -gt 0 ] && [ "$1" != "--" ]; do'),
            # Until the sleeping test has said its number, or six hundred looks (a line
            # planted in the copy of tools/test.sh: a signal at that very line).
            ("test_d25_sh.py", 'while [ ! -e "$D25_PID" ] && [ "$n" -lt 600 ]; do'),
        }
        loops = set()
        for path in sorted(glob.glob(os.path.join(tb.HERE, "test_*.py"))):
            if os.path.samefile(path, __file__):
                continue
            with open(path, encoding="utf-8") as f:
                loops |= {(os.path.basename(path), loop) for loop in re.findall(r"\b(?:while|until)\b[^\n;]*;\s*do\b", f.read())}
        self.assertEqual(loops, ends_by_itself)


class ADaemonOfTheTestsAsksNoGit(unittest.TestCase):
    """The daemon looks at the folder's branch off to the side, on a thread, when Claude
    Code has said its settings and at every turn's end: a real git, whose line is
    written when it has answered. The tests' daemons did that too, and the line came
    between any two lines of the test: a log that was to start over while it came did
    not (`Log.again` refuses when anything was written since: test_link11's
    `log_over()` was false in most runs), and tests stubbed the look only after the
    start had set it off. `a_daemon` gives every daemon the stand-in from the start."""

    def set_off(self, d, claude):
        """What sets the look off, and every thread that started meanwhile, run to its end."""
        started, ran, real = [], [], threading.Thread.start

        def start(thread):
            started.append(thread)
            return real(thread)

        def run(argv, **how):
            ran.append(list(argv))
            return subprocess.CompletedProcess(argv, 0, b"main\n", b"")

        with mock.patch.object(threading.Thread, "start", start), mock.patch.object(bridge.subprocess, "run", run):
            tb.answer_to(d, claude, "get_settings", {"effective": {}, "applied": {}})
            d.on_message({"type": "result", "subtype": "success", "num_turns": 1})
            d.moved_to(d.cwd, noted=False)
            for thread in started:
                thread.join(10)
        return [argv for argv in ran if "branch" in argv]

    def test_no_branch_is_asked_for_and_none_is_noted(self):
        d, claude = tb.running("t12t10a")
        self.assertEqual((self.set_off(d, claude), tb.notes(d, "branch")), ([], []))

    def test_a_test_of_the_look_itself_gets_the_real_one(self):
        d, claude = tb.running("t12t10b")
        del d.note_branch
        self.assertEqual((len(self.set_off(d, claude)), [note["name"] for note in tb.notes(d, "branch")]), (3, ["main"]))


class ADaemonWhoseProcessIsGone(unittest.TestCase):
    """6T10: a test says that a daemon's process has ended by closing its lock, and makes
    the slot's next daemon, which starts the log over. The first daemon is an object
    that lives on in the test's process: a thread of it that ended late wrote its line
    through its own handle, at its own place in the file, and the line stood behind a
    gap of NUL bytes that `log_of` broke on. An artifact of the tests: a real daemon
    holds its slot until its process ends (a second one leaves: test_bridge's
    `test_a_daemon_starts_although_a_reader_is_asking_that_moment`), and says nothing
    after its last word (test_lastword)."""

    def test_it_writes_nothing_into_the_log_the_next_daemon_started_over(self):
        d, _claude = tb.running("t12t10c")
        d.handle({"op": "stop", "wait": True})
        d.lock.close()
        after = tb.a_daemon("t12t10c")
        # A thread of the first that got its answer only now (a command, a look at git).
        self.assertIsNone(d.note("branch", name="late"))
        after.note("branch", name="the next one's")
        with open(after.log.path, "rb") as f:
            self.assertNotIn(b"\0", f.read())
        self.assertEqual([note["name"] for note in tb.notes(after, "branch")], ["the next one's"])

    def test_one_that_still_holds_its_slot_goes_on_writing(self):
        # (The second leaves before it touches anything, and the first is not silenced for it.)
        d, _claude = tb.running("t12t10d")
        with mock.patch.object(bridge, "LOCK_WAIT_S", 0), self.assertRaises(SystemExit):
            tb.a_daemon("t12t10d")
        self.assertIsNotNone(d.note("branch", name="still here"))
        self.assertEqual([note["name"] for note in tb.notes(d, "branch")], ["still here"])


def task_news(n, **more):
    """News of a task as the stream says it: a message of the person's kind, from a task."""
    return dict({"type": "user", "message": {"role": "user", "content": news(n)}, "parent_tool_use_id": None,
                 "origin": {"kind": "task-notification"}}, **more)


class NewsOfATaskThatNamesNoUuid(unittest.TestCase):
    """6T7: news of a task is written once, whichever of the stream and the session's
    file brings it first, told by its uuid (`news_once`). News that names none cannot be
    told from other news, and is written: answered "seen already" there, every such
    message of the stream was dropped, and no test said so."""

    def said(self, d):
        return [e["d"]["message"]["content"] for e in tb.log_of(d) if e["k"] == "c" and e["d"].get("type") == "user"]

    def test_it_is_written_every_time_it_comes(self):
        d, _claude = tb.running("t12t7a")
        d.on_message(task_news(1))
        d.on_message(task_news(2, uuid=""))
        d.on_message(task_news(2, uuid=None))
        self.assertEqual(self.said(d), [news(1), news(2), news(2)])
        # And one that names itself, once (as before).
        d.on_message(task_news(3, uuid="q3"))
        d.on_message(task_news(3, uuid="q3", isReplay=True))
        self.assertEqual(self.said(d), [news(1), news(2), news(2), news(3)])


class AnEntryClaudeCodeSaidItLacks(unittest.TestCase):
    """6T8, the daemon's lines around a cut that Claude Code refuses ("No message found
    with message.uuid of: …", and it leaves): each broken with every test passing."""

    def a_conversation(self, slot, says=("stderr", "result")):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.sid = "sess-%s-%d" % (slot, os.getpid())
        self.path = tb.transcript(self.sid, cwd, [tb.said_by("user", "u1", None, "first"), tb.said_by("assistant", "a1", "u1", "one"),
                                                  tb.said_by("user", "u2", "a1", "second"), tb.said_by("assistant", "a2", "u2", "two")])
        d = tb.a_daemon(slot, cwd=cwd, resume=self.sid)
        refuses_unknown(d, lambda uuid: False, says)
        d.spawn(d.session_id)
        return d

    def test_either_of_its_two_words_names_the_entry(self):
        # The line on stderr and the `result`'s error say the same: each alone is enough
        # for the daemon to start the conversation again without the cut.
        for n, says in enumerate((("stderr",), ("result",))):
            d = self.a_conversation("t12b34%d" % n, says)
            self.assertEqual(d.handle({"op": "rewind", "uuid": "u2", "conversation": True}), {"ok": True, "text": "second"})
            self.assertTrue(tb.until(lambda: len(d.started) == 3 and d.started[-1].asked("get_context_usage")), says)
            self.assertEqual(([tb.flag(claude.argv, "--resume-session-at") for claude in d.started], d.not_found, "at" in d.opts),
                             ([None, "a1", None], "a1", False), says)

    def test_go_back_to_an_entry_it_said_it_lacks_is_refused_before_anything_ends(self):
        d = self.a_conversation("t12b14")
        claude = d.started[-1]
        d.not_found = "a1"  # (said by a Claude Code of this daemon before: the file's chain has the entry)
        self.assertTrue(bridge.picked_up(self.path, "a1"))
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u2", "conversation": True}), {"ok": False, "error": bridge.NOT_KEPT})
        self.assertEqual((len(d.started), claude.poll(), "at" in d.opts), (1, None, False))

    def test_a_claude_code_that_the_daemon_ended_itself_is_not_asked_why_it_left(self):
        d = self.a_conversation("t12b31")
        claude = d.started[-1]
        d.opts["at"] = d.not_found = "a1"
        self.assertTrue(d.cut_refused(claude, 1))
        # Its input was closed here (a restart, a stop): whoever did that says what comes next.
        d.shut = claude
        self.assertFalse(d.cut_refused(claude, 1))

    def test_nothing_is_started_for_a_refusal_once_another_claude_code_runs(self):
        d = self.a_conversation("t12b32")
        left = d.started[-1]
        d.opts["at"] = d.not_found = "a1"
        # Another was started meanwhile (the person's /restart came first).
        other = tb.StandIn()
        for end in (other.stderr.close, other.stdout.close, lambda: other.end(0)):
            self.addCleanup(end)
        d.proc = other
        d.start_without_cut(left)
        self.assertEqual((len(d.started), d.opts.get("at")), (1, "a1"))
        # For the one that still is the daemon's, it is: whole, and said.
        d.proc = left
        d.start_without_cut(left)
        self.assertEqual((len(d.started), "at" in d.opts, tb.flag(d.started[-1].argv, "--resume-session-at")), (2, False, None))

    def test_a_file_went_on_from_an_entry_only_by_what_was_written_after_it(self):
        folder = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = os.path.join(folder, "s.jsonl")
        # (An entry that hangs on a later one stands before it: Claude Code writes a
        # message again at a file's end when it picks the conversation up.)
        more(path, tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1"), tb.said_by("user", "u2", "a1"),
             tb.said_by("assistant", "a1", "u1"))
        self.assertEqual((bridge.ends_at(path), bridge.went_on_from(path, "a1"), bridge.went_on_from(path, "u1")), ("a1", False, True))


class ALogThatOwesAWord(unittest.TestCase):
    """6T8: a line the log could not take is dropped and counted, and the next line that
    can be written is preceded by the word on what is missing. While that word itself
    cannot be written, no later line is: written, it stood in the log before the word
    on the lines that came before it."""

    def test_no_later_line_is_written_before_the_word_on_what_is_missing(self):
        d = tb.a_daemon("t12b57")
        log, put, full = d.log, d.log.put, [True]

        def some_room(raw):
            # A disk with room for a short line only: not for the first one, nor for the word on it.
            return False if full[0] and (b'"dropped"' in raw or b"long" in raw) else put(raw)

        log.put = some_room
        log.append("c", {"type": "x", "text": "long"})
        log.append("c", {"type": "x", "text": "two"})
        self.assertEqual((log.dropped, tb.log_of(d)), (2, []))
        full[0] = False
        log.append("c", {"type": "x", "text": "three"})
        self.assertEqual([(e["d"].get("dropped"), e["d"].get("text", "")[:28]) for e in tb.log_of(d)],
                         [(2, "The pane's helper could not "), (None, "three")])
        self.assertEqual((log.dropped, log.short), (0, True))


class APaneThatReadsOn(unittest.TestCase):
    """6T8: from the log's start a pane is given the log from where its conversation
    begins (the last line that starts it over). One that reads on from a place of its
    own has what stands there: looked for from any place, a reset behind the pane's
    place moved the reading past everything in between."""

    def test_it_gets_the_log_from_its_place_whatever_starts_over_behind_that(self):
        lines = [log_line(1, {"type": "bridge"}, "b")] + turn(1) + [log_line(20, {"type": "reset", "reason": "clear"}, "b")] + turn(3)
        path = os.path.join(tb.a_slot("t12x05", lines), "events.jsonl")
        out, _end = tb.tail.snapshot_lines(path, tb.tail.MAX_SNAPSHOT, len(lines[0]))
        self.assertEqual((numbers(b"\n".join(out))[0], 20 in numbers(b"\n".join(out))), (11, True))
        # From the log's start: where the conversation begins.
        out, _end = tb.tail.snapshot_lines(path)
        self.assertEqual(numbers(b"\n".join(out))[0], 20)


class AMadeUpFamilyAndTheTestsOwnNumber(unittest.TestCase):
    """The daemon's rule for who may call it is tested on made-up processes
    (test_daemon6b's TheFamilyRule), with the test's own process in the table under its
    real number. Under an OS sandbox a command's processes are numbered from 1, and
    the test's own number was one of the made-up ones now and then (22, 500): it took
    that one's place in the table, and two tests failed, in some runs only."""

    def test_the_table_holds_whatever_number_the_tests_own_process_has(self):
        for pid in (7, 10, 22, 40, 70, 500):
            for case in (t6b.TheFamilyRule("test_who_is_refused"),
                         t9a.WhereThereIsNoProc("test_a_parent_whose_command_line_ps_does_not_say_is_known_for_nothing")):
                result = unittest.TestResult()
                with mock.patch.object(os, "getpid", lambda: pid):
                    case.run(result)
                self.assertEqual(([text[-300:] for _, text in result.failures], result.errors), ([], []), pid)


class ACommandSentTheMomentTheSocketIsThere(unittest.TestCase):
    """test_bridge's StartingOver sends a restart "the moment the socket is there". It
    looked for the socket's file and connected once: the file is there from `bind` on,
    and nobody is let in before `listen`. Where the daemon's thread was slow between
    the two the sender was refused, nothing waited for the start under way, and the
    test failed ten seconds later: three times in whole runs beside other work, never
    alone. It sends as the pane's sender does now, which tries until it is let in."""

    def test_it_holds_for_a_daemon_that_is_slow_between_bind_and_listen(self):
        refused, waited, talk, chmod = threading.Event(), [], bridge.talk, os.chmod

        def talks(slot, cmd, timeout=130):
            try:
                return talk(slot, cmd, timeout=timeout)
            except ConnectionRefusedError:
                refused.set()
                raise

        def slow(path, mode, *more, **how):
            # (Not before the sender came and was refused once: the order that failed.)
            if str(path).endswith("/sock"):
                waited.append(refused.wait(10))
            return chmod(path, mode, *more, **how)

        result = unittest.TestResult()
        with mock.patch.object(bridge, "talk", talks), mock.patch.object(bridge.os, "chmod", slow):
            tb.StartingOver("test_a_daemon_serving_its_socket_starts_one_claude_code_for_a_restart_that_comes_at_once").run(result)
        self.assertEqual((waited, result.failures, result.errors), ([True], [], []))


# A run of the suite, as far as its folder goes: it says where the folder is and which
# process waits beside it, and stays for as long as the test says; one that stays no time
# ends when the test has looked at the folder and closes its input (it ended before the
# look once, in a whole run beside another: the folder was gone and the test failed).
A_RUN = ("import sys, test_bridge, time; print(test_bridge._RUN, test_bridge._BESIDE.pid, flush=True); "
         "stays = float(%r); time.sleep(stays) if stays else sys.stdin.read()")
# In python's place for tools/test.sh: it leaves a folder named for the run, says the
# run's name, and where told to has the script that started it ended.
LEAVES_A_FOLDER = ('#!/bin/sh\nmkdir "/tmp/mc-t-$MC_TEST_RUN-left" && printf %s "$MC_TEST_RUN" > "$MC_TEST_SAID"\n'
                   'if [ -n "${MC_TEST_ENDS:-}" ]; then kill -TERM "$PPID"; fi\n')


class WhatARunLeavesInTmp(unittest.TestCase):
    """6T12: everything a run of the python tests makes is under one folder in /tmp,
    removed as the run ends (`atexit`). A run that was ended by a signal or by its own
    time limit never came to that: 202 such folders, 79 MB, had gathered. A process
    beside the run removes the folder once the run is gone, whatever ended it, and
    tools/test.sh removes what its own run still left, by the run's name."""

    def a_run(self, stays, **env):
        environment = dict({k: v for k, v in os.environ.items() if k != "MC_TEST_RUN"}, **dict({"MC_TEST_LIMIT_S": "30"}, **env))
        run = subprocess.Popen([sys.executable, "-B", "-c", A_RUN % stays], cwd=tb.HERE, env=environment, stdin=subprocess.PIPE,
                               stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, start_new_session=True)
        self.addCleanup(run.stdout.close)
        self.addCleanup(run.stdin.close)
        self.addCleanup(run.wait, 10)
        self.addCleanup(run.kill)
        folder, beside = run.stdout.readline().split()
        self.addCleanup(shutil.rmtree, folder, True)
        self.assertTrue(os.path.isdir(folder) and os.path.basename(folder).startswith("mc-t-"), folder)
        if not stays:
            run.stdin.close()
        return run, folder, int(beside)

    def test_the_folder_goes_when_the_run_is_ended_by_a_signal(self):
        for sig in (signal.SIGTERM, signal.SIGHUP, signal.SIGKILL):
            run, folder, _ = self.a_run(60)
            os.killpg(run.pid, sig)  # (to its whole group, as `timeout` ends a run: the one that waits beside it is not in it)
            self.assertEqual(run.wait(10), -sig)
            self.assertTrue(tb.until(lambda: not os.path.exists(folder), 20), sig)

    def test_and_when_its_time_limit_ends_it(self):
        run, folder, _ = self.a_run(60, MC_TEST_LIMIT_S="1")
        self.assertEqual(run.wait(10), 1)
        self.assertTrue(tb.until(lambda: not os.path.exists(folder), 20))

    def test_a_run_that_ends_by_itself_removes_it_and_leaves_nothing_waiting(self):
        run, folder, beside = self.a_run(0)
        self.assertEqual(run.wait(20), 0)
        self.assertFalse(os.path.exists(folder))
        if os.path.isdir("/proc/self"):
            self.assertFalse(os.path.exists("/proc/%d" % beside))

    def test_a_copy_of_the_run_that_a_test_forked_does_not_take_the_folder_with_it(self):
        # (The copy's last steps are run by hand: it has no thread for the time limit, and
        # python's own end waits for that thread.)
        forks = ("import atexit, os, test_bridge\npid = os.fork()\nif pid == 0:\n    atexit._run_exitfuncs()\n    os._exit(0)\n"
                 "os.waitpid(pid, 0)\nprint(os.path.isdir(test_bridge._RUN))\n")
        done = subprocess.run([sys.executable, "-B", "-c", forks], cwd=tb.HERE, capture_output=True, text=True, timeout=30,
                              env=dict(os.environ, MC_TEST_LIMIT_S="30"))
        self.assertEqual((done.returncode, done.stdout.strip()), (0, "True"), done.stderr[-500:])

    def test_the_folder_is_named_for_the_run_that_the_script_started(self):
        _, folder, _ = self.a_run(0, MC_TEST_RUN="ab12CD34")
        self.assertTrue(os.path.basename(folder).startswith("mc-t-ab12CD34-"), folder)
        # (A name is letters and digits: nothing else of it reaches the path.)
        _, folder, _ = self.a_run(0, MC_TEST_RUN="../so/me*")
        self.assertTrue(os.path.basename(folder).startswith("mc-t-some-"), folder)

    def script(self, **env):
        """tools/test.sh with a stand-in for python: how it ended, and its run's name."""
        if not os.path.isdir("/tmp"):
            self.skipTest("no /tmp here")
        bin = tempfile.mkdtemp(prefix="mc-test-bin-")
        said = os.path.join(bin, "said")
        with open(os.path.join(bin, "python3"), "w") as f:
            f.write(LEAVES_A_FOLDER)
        os.chmod(os.path.join(bin, "python3"), 0o755)
        done = subprocess.run([os.path.join(tb.HERE, "..", "tools", "test.sh"), "py"], capture_output=True, timeout=60,
                              env=dict(os.environ, PATH=bin + os.pathsep + os.environ.get("PATH", ""), MC_TEST_SAID=said, **env))
        with open(said) as f:
            name = f.read()
        for left in glob.glob("/tmp/mc-t-%s*" % name):
            self.addCleanup(shutil.rmtree, left, True)
        return done.returncode, name

    def test_the_script_removes_what_its_own_run_left_and_nothing_of_another(self):
        others = [tempfile.mkdtemp(prefix=prefix, dir="/tmp") for prefix in ("mc-t-", "mc-t-zzzzzzzz-")] if os.path.isdir("/tmp") else []
        for other in others:
            self.addCleanup(shutil.rmtree, other, True)
        code, name = self.script(MC_TEST_RUN="zzzzzzzz")  # (its own name, whatever it is started with)
        self.assertEqual((code, len(name), name.isalnum(), name == "zzzzzzzz"), (0, 8, True, False))
        self.assertEqual(glob.glob("/tmp/mc-t-%s*" % name), [])
        self.assertEqual([os.path.isdir(other) for other in others], [True, True])

    def test_and_when_it_is_told_to_end(self):
        code, name = self.script(MC_TEST_ENDS="1")
        self.assertEqual((code, glob.glob("/tmp/mc-t-%s*" % name)), (143, []))


if __name__ == "__main__":
    unittest.main()
