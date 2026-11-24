"""What pass 24's tests lens found on the daemon's side (the ledger's 24T20 to 24T31):
no fault of today, but places where a regression would have passed every test, and two
small faults beside them.

24T20: the names a Claude Code above the daemon leaves in its environment (DROP_ENV,
and herdr-core's HC_TERMINAL…, HC_SCOPE) and the loop that takes them out of what the
pane's Claude Code is given: no test named one. With `CLAUDE_CODE_CHILD_SESSION` let
through, the pane's Claude Code says "Transcript saving is off" and saves nothing.
24T31: the shell that is asked for its environment was started WITH those names, and
they were taken out only of its answer: a start-up file that asks whether it is inside
a Claude Code answered with the PATH it has for that.
24T26, 24T27: pins that held less than they name, and rules with no pin at all.
Run: timeout 300 python3 -m unittest discover -s test -p 'test_d24c.py' -v
"""
import json
import os
import shutil
import subprocess
import tempfile
import time
import unittest
import warnings
from unittest import mock

import test_bridge as tb

bridge = tb.bridge

# Written out here, not read from bridge.DROP_ENV: a name that falls out of that list
# must turn a test red. Each is one a Claude Code sets for what it starts (2.1.331).
OF_A_CLAUDE_CODE = (
    "CLAUDECODE", "CLAUDE_PID", "CLAUDE_EFFORT", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_CHILD_SESSION",
    "CLAUDE_CODE_SESSION_ATTENDED", "CLAUDE_CODE_MESSAGING_SOCKET", "CLAUDE_CODE_MESSAGING_TOKEN", "CLAUDE_CODE_EXECPATH",
    "CLAUDE_CODE_SSE_PORT", "CLAUDE_CODE_AGENT_ID", "CLAUDE_CODE_PARENT_SESSION_ID",
)
# …and those of the terminal the daemon may have been started from, and the probe's own.
OF_A_TERMINAL = ("HC_TERMINAL", "HC_TERMINAL_ID", "HC_TERMINAL_SOCKET", "HC_SCOPE", "MY_CLAUDE_ENV_PROBE")
# What a start-up file does that has another PATH inside a Claude Code, and says what it saw.
STARTUP = 'if [ -n "$CLAUDECODE" ]; then PATH="/in-claude-code:$PATH"; fi\nSEEN="${CLAUDECODE:-none}${CLAUDE_CODE_CHILD_SESSION:-}"\nexport PATH SEEN\n'


class TheMarkersOfAClaudeCodeAbove(unittest.TestCase):
    """A daemon started below a Claude Code (a session's command opened the app, a test
    app, `herdr-app` typed in a terminal's Claude Code) has that one's markers."""

    def setUp(self):
        self.home = tempfile.mkdtemp(prefix="mc-d24c-home-")
        self.addCleanup(shutil.rmtree, self.home, True)
        above = {name: "from-above" for name in OF_A_CLAUDE_CODE + OF_A_TERMINAL}
        patch = mock.patch.dict(os.environ, dict(above, HOME=self.home, KEPT_AS_IT_IS="yes"))
        patch.start()
        self.addCleanup(patch.stop)

    def clean(self, env):
        for name in OF_A_CLAUDE_CODE + OF_A_TERMINAL:
            self.assertNotIn(name, env, name)
        self.assertEqual([key for key in env if key.startswith("HC_TERMINAL")], [])

    # --- 24T20: none of them reaches the pane's Claude Code, whichever way the shell was asked

    def test_none_comes_back_where_the_shell_answered_on_a_terminal(self):
        answer = dict({name: "exported by the shell" for name in OF_A_CLAUDE_CODE + OF_A_TERMINAL}, PATH="/t", SHELL="/bin/zsh", MINE="1")
        with mock.patch.object(bridge, "user_shell", lambda: "/bin/zsh"), mock.patch.object(bridge, "typed_env", lambda shell, base, timeout=15: dict(answer)):
            env, how = bridge.login_env()
        self.clean(env)
        self.assertEqual((env["PATH"], env["MINE"], how), ("/t", "1", "zsh terminal"))

    def test_none_comes_back_where_the_shell_answered_one_command(self):
        said = bridge.ENV_MARK + "\0PATH=/c\0MINE=1\0" + "".join("%s=exported\0" % name for name in OF_A_CLAUDE_CODE + OF_A_TERMINAL)

        def run(argv, **how):
            return subprocess.CompletedProcess(argv, 0, stdout=said.encode(), stderr=b"")

        with mock.patch.object(bridge, "user_shell", lambda: "/bin/dash"), mock.patch.object(bridge.subprocess, "run", run):
            env, how = bridge.login_env()
        self.clean(env)
        self.assertEqual((env["PATH"], env["MINE"], how), ("/c", "1", "dash -c"))

    def test_none_comes_back_where_no_shell_answered(self):
        with mock.patch.object(bridge, "user_shell", lambda: "/bin/a-shell-nobody-knows"):
            env, how = bridge.login_env()
        self.clean(env)
        self.assertEqual((how, env["KEPT_AS_IT_IS"]), ("fallback", "yes"))
        self.assertTrue(env["PATH"])

    def test_each_name_is_one_of_the_list(self):
        self.assertEqual([name for name in OF_A_CLAUDE_CODE if name not in bridge.DROP_ENV], [])

    # --- 24T31: the shell that is asked does not start with them

    def test_the_shell_on_a_terminal_is_started_without_them(self):
        given = []

        def typed(shell, base, timeout=15):
            given.append(dict(base))
            return {"PATH": "/t"}

        with mock.patch.object(bridge, "user_shell", lambda: "/bin/zsh"), mock.patch.object(bridge, "typed_env", typed):
            bridge.login_env()
        self.assertEqual(len(given), 1)
        self.assertEqual([name for name in OF_A_CLAUDE_CODE if name in given[0]], [])
        self.assertEqual((given[0]["HOME"], given[0]["KEPT_AS_IT_IS"]), (self.home, "yes"))  # (the rest as it is)

    def test_the_shell_asked_with_one_command_is_started_without_them(self):
        given = []

        def run(argv, **how):
            given.append(dict(how["env"]))
            return subprocess.CompletedProcess(argv, 0, stdout=(bridge.ENV_MARK + "\0PATH=/c\0").encode(), stderr=b"")

        with mock.patch.object(bridge, "user_shell", lambda: "/bin/sh"), mock.patch.object(bridge.subprocess, "run", run):
            bridge.login_env()
        self.assertEqual(len(given), 1)
        self.assertEqual([name for name in OF_A_CLAUDE_CODE if name in given[0]], [])
        # (The probe's own word is for the shell's start-up, and it is there.)
        self.assertEqual((given[0]["MY_CLAUDE_ENV_PROBE"], given[0]["KEPT_AS_IT_IS"]), ("1", "yes"))

    def test_a_startup_file_that_asks_for_a_claude_code_answers_as_in_a_terminal(self):
        # The real thing, one command: sh as a login shell reads ~/.profile.
        with open(os.path.join(self.home, ".profile"), "w") as f:
            f.write(STARTUP)
        with mock.patch.object(bridge, "user_shell", lambda: "/bin/sh"):
            env, how = bridge.login_env(timeout=20)
        if "SEEN" not in env:
            self.skipTest("this sh reads no ~/.profile (%s)" % how)
        self.assertEqual(how, "sh -c")
        self.assertEqual(env["SEEN"], "none")
        self.assertNotIn("/in-claude-code", env["PATH"].split(":"))
        self.clean(env)

    def test_and_so_does_one_read_by_a_shell_on_a_terminal(self):
        # The real thing, typed: bash as a new terminal starts it reads ~/.bash_profile.
        bash = shutil.which("bash")
        if not bash:
            self.skipTest("no bash here")
        with open(os.path.join(self.home, ".bash_profile"), "w") as f:
            f.write(STARTUP)
        with mock.patch.object(bridge, "user_shell", lambda: bash), warnings.catch_warnings():
            warnings.simplefilter("ignore", DeprecationWarning)  # (python's word on a fork beside threads)
            env, how = bridge.login_env(timeout=20)
        # (`how` names the shell by the SHELL its answer has, which bash leaves as it found it.)
        if not how.endswith(" terminal") or "SEEN" not in env:
            self.skipTest("bash did not answer on a terminal of its own here (%s)" % how)
        self.assertEqual(env["SEEN"], "none")
        self.assertNotIn("/in-claude-code", env["PATH"].split(":"))
        self.clean(env)


class Slots:
    made = 0

    @classmethod
    def name(cls, word):
        Slots.made += 1
        return "d24c%s%d" % (word, Slots.made)


class WhatTheRegistryHolds(unittest.TestCase):
    """bridge.Own: what the daemon started itself is never collected under whoever waits
    for it. The rules a planted fault passed (the lens' C02, C08, C21)."""

    def test_a_number_that_said_itself_is_not_collected_until_it_is_let_go(self):
        # (typed_env's shell: the one start that is not through `subprocess`.)
        taken, woken = [], []
        pid = 4000101
        self.addCleanup(bridge.OWN.pids.discard, pid)
        with mock.patch.object(bridge.os, "waitpid", lambda pid, how: taken.append(pid)), mock.patch.object(bridge.OWN, "wake", lambda: woken.append(1)):
            bridge.OWN.begin()
            bridge.OWN.began(pid=pid)
            self.assertFalse(bridge.OWN.take(pid))
            self.assertEqual((taken, woken), ([], []))
            bridge.OWN.let_go(pid)
            # (It may have ended while it was held: the collector is woken to look.)
            self.assertEqual(woken, [1])
            self.assertTrue(bridge.OWN.take(pid))
            self.assertEqual(taken, [pid])

    @unittest.skipUnless(os.path.isdir("/proc/self/task"), "no /proc here")
    def test_what_was_started_before_adoption_begins_is_its_own_from_then_on(self):
        child = subprocess.Popen(["sleep", "30"], stdin=subprocess.DEVNULL)
        self.addCleanup(child.wait)
        self.addCleanup(child.kill)
        with bridge.OWN.lock:
            before = set(bridge.OWN.pids)
        taken = []
        try:
            # (`subprocess.Popen` is put back as it was when this is over.)
            with mock.patch.object(subprocess, "Popen", subprocess.Popen):
                bridge.own_starts()
            self.assertIn(child.pid, bridge.OWN.pids)
            with mock.patch.object(bridge.os, "waitpid", lambda pid, how: taken.append(pid)):
                self.assertFalse(bridge.OWN.take(child.pid))
            self.assertEqual(taken, [])
        finally:
            with bridge.OWN.lock:
                bridge.OWN.pids.intersection_update(before)


class ClaudeCodeIsNeverCollected(unittest.TestCase):
    """`collect` and the look's `reap` leave Claude Code to its reader, whatever the
    registry holds (a Claude Code started through `subprocess` is held by that too: here
    it is one the registry does not have). The lens' C11, C12, C17, C18, C20."""

    def setUp(self):
        self.d = tb.a_daemon(Slots.name("col"))
        self.addCleanup(self.d.lock.close)

    @unittest.skipUnless(hasattr(os, "waitid"), "no waitid here")
    def test_not_the_moment_it_ends(self):
        self.d.proc = tb.FakeClaude(4000201)

        class One:
            si_pid = 4000201

        asked, taken = [], []
        with mock.patch.object(bridge.os, "waitid", lambda *a: asked.append(1) or One), mock.patch.object(bridge.os, "waitpid", lambda pid, how: taken.append(pid)), \
                mock.patch.object(bridge, "children_of_this_process", lambda: [4000201, 4000202]), mock.patch.object(bridge, "has_ended", lambda pid: True):
            self.d.collect()
        self.assertEqual((asked, taken), ([1], [4000202]))

    def test_and_not_at_the_look_which_takes_what_was_over_at_two_looks(self):
        d = self.d
        d.proc = tb.FakeClaude(4000301)
        looks, ended = [], []
        with mock.patch.object(d, "collect", lambda: looks.append(1)), mock.patch.object(bridge, "children_of_this_process", lambda: [4000301, 4000302, 4000303]), \
                mock.patch.object(bridge, "has_ended", lambda pid: pid != 4000303), mock.patch.object(bridge.OWN, "end", ended.append):
            d.reap()
            # (Once more what the signal should have done; nothing is ended at its first look.)
            self.assertEqual((looks, ended, d.ended_before), ([1], [], {4000301, 4000302}))
            d.reap()
            self.assertEqual((looks, ended), ([1, 1], [4000302]))


class TheCollectorGoesOn(unittest.TestCase):
    """24T27: a collector that ended at its first error left collecting to the look's
    seconds, and nothing said so (the lens' C29); and how much one call does (C30)."""

    def setUp(self):
        self.d = tb.a_daemon(Slots.name("go"))
        self.addCleanup(self.d.lock.close)

    def test_behind_a_call_that_threw(self):
        d = self.d
        calls, traced, pipes = [], [], []
        real = os.pipe

        def pipe():
            pipes.append(real())
            return pipes[-1]

        def collect():
            calls.append(1)
            if len(calls) == 1:
                raise RuntimeError("the first call throws")

        d.collect = collect
        d.traced = traced.append
        was = bridge.OWN.wake
        # (No signal of this process is touched: the collector is woken by hand.)
        with mock.patch.object(bridge.os, "pipe", pipe), mock.patch.object(bridge, "own_starts", lambda: None), \
                mock.patch.object(bridge.signal, "signal", lambda *a: None), mock.patch.object(bridge.signal, "set_wakeup_fd", lambda *a, **k: -1):
            d.collects()
        (wake, woken), = pipes

        def over():
            bridge.OWN.wake = was
            os.close(woken)  # (its read ends, and the thread with it)
            time.sleep(0.05)
            os.close(wake)

        self.addCleanup(over)
        bridge.OWN.wake()
        self.assertTrue(tb.until(lambda: len(traced) == 1))
        self.assertIsInstance(traced[0], RuntimeError)
        bridge.OWN.wake()
        self.assertTrue(tb.until(lambda: len(calls) == 2), "the collector ended at its first error")

    @unittest.skipUnless(hasattr(os, "waitid"), "no waitid here")
    def test_a_thousand_that_ended_are_collected_at_one_call(self):
        # A line's group with a thousand processes over: empty at one look of the end.
        calls = []

        def of_a_group(pid, how):
            calls.append(pid)
            return (5000000 + len(calls), 0) if len(calls) <= 1000 else (0, 0)

        with mock.patch.object(bridge.os, "waitpid", of_a_group):
            bridge.collected(4000401)
        self.assertEqual((len(calls), set(calls)), (1001, {-4000401}))
        # A thousand that were handed over: one call, and no next one is asked for.
        left = list(range(4100000, 4101000))
        taken, woken = [], []

        class One:
            def __init__(self, pid):
                self.si_pid = pid

        def one_waited(pid, how):
            taken.append(pid)
            left.remove(pid)

        with mock.patch.object(bridge.os, "waitid", lambda *a: One(left[0]) if left else None), mock.patch.object(bridge.os, "waitpid", one_waited), \
                mock.patch.object(bridge.OWN, "wake", lambda: woken.append(1)):
            self.d.collect()
        self.assertEqual((len(taken), left, woken), (1000, [], []))


def rule(content, destination="localSettings", tool="Bash"):
    return {"type": "addRules", "behavior": "allow", "destination": destination, "rules": [{"toolName": tool, "ruleContent": content}]}


class TheCopyOfARuleToTheLetter(unittest.TestCase):
    """bridge.copy_of, two of its rules that nothing held (the lens' R06, R10; 24T27),
    and what is kept of a question whose Claude Code is gone (R14)."""

    def test_the_two_ends_of_a_cut_text_are_as_long_as_each_other(self):
        cut = "\n… [%d characters cut] …\n"
        whole = "a" * 10 + "m" * 6 + "z" * 4
        self.assertTrue(bridge.copy_of(whole[:7] + cut % 6 + whole[-7:], whole))
        # (Each of these has ends that are `whole`'s and a count that fits its first end.)
        self.assertFalse(bridge.copy_of(whole[:10] + cut % 0 + whole[-4:], whole))
        self.assertFalse(bridge.copy_of(whole[:4] + cut % 12 + whole[-10:], whole))
        self.assertFalse(bridge.copy_of(whole[:8] + cut % 4 + whole[-2:], whole))

    def test_the_count_of_a_cut_list_is_what_lies_between_its_ends(self):
        self.assertTrue(bridge.copy_of([1, 2, "… [5 items cut] …", 8, 9], [1, 2, 3, 4, 5, 6, 7, 8, 9]))
        for whole in ([1, 2, 8, 9], [1, 2, 3, 8, 9], [1, 2, 3, 4, 5, 6, 8, 9], [1, 2] + [0] * 6 + [8, 9]):
            self.assertFalse(bridge.copy_of([1, 2, "… [5 items cut] …", 8, 9], whole), whole)
        # (A list of items that are all alike: told from a shorter one by the count alone.)
        whole = [7] * 500
        for keep in bridge.LIST_KEEPS:
            shown = bridge.lists_cut(whole, keep)
            self.assertTrue(bridge.copy_of(shown, whole), keep)
            self.assertFalse(bridge.copy_of(shown, whole[:-1]), keep)
            self.assertFalse(bridge.copy_of(shown, whole + [7]), keep)
        # …and so a list of rules that is no copy by its count is not sent as that one.
        asked = [rule("run %d" % n) for n in range(9)]
        shown = asked[:2] + ["… [4 items cut] …"] + asked[-2:]
        self.assertEqual(bridge.rules_whole([shown], [asked]), [])
        self.assertEqual(bridge.rules_whole([asked[:2] + ["… [5 items cut] …"] + asked[-2:]], [asked]), [asked])

    def test_an_answer_to_a_claude_code_that_is_gone_keeps_nothing_of_its_question(self):
        d, claude = tb.running(Slots.name("gone"))
        rid = "r-gone"
        suggestions = [rule("npm test:*", "session")]
        claude.says({"type": "control_request", "request_id": rid, "request": {
            "subtype": "can_use_tool", "tool_name": "Bash", "input": {"command": "echo one"}, "tool_use_id": "toolu_1", "permission_suggestions": suggestions}})
        self.assertTrue(tb.until(lambda: rid in d.pending and rid in d.suggested))
        self.assertIn(rid, d.asked)
        with mock.patch.object(d, "write", side_effect=bridge.Shut("Claude Code is gone")):
            with self.assertRaises(bridge.Shut):
                d.op_respond({"request_id": rid, "response": {"behavior": "allow", "updatedPermissions": suggestions}})
        self.assertEqual((rid in d.suggested, rid in d.asked, rid in d.pending), (False, False, False))


class TheEndOfAClaudeCodeIsSaidOnce(unittest.TestCase):
    """claude_over by itself: the two guards that the order of things doubles today (the
    lens' G03, X3). A regression of that order would say an end twice, or the end of a
    Claude Code the daemon does not have."""

    def test_whoever_says_it_again(self):
        d, _claude = tb.running(Slots.name("once"))
        proc = d.proc
        d.claude_over(proc, 0)
        self.assertEqual((len(tb.notes(d, "exit")), d.state), (1, "exited"))
        d.claude_over(proc, 0)
        d.claude_over(proc, 0, given_up=True)
        self.assertEqual(len(tb.notes(d, "exit")), 1)

    def test_not_of_one_that_is_not_the_daemons_whoever_gave_up_on_it(self):
        d, _claude = tb.running(Slots.name("other"))
        was = d.state
        other = tb.FakeClaude(4000501)
        other.ended = 1
        d.claude_over(other, 1, given_up=True)
        d.claude_over(other, 1)
        self.assertEqual((tb.notes(d, "exit"), d.state, d.exit), ([], was, None))


class Reader:
    """A reader that still reads: whoever holds the output has not let go."""

    def __init__(self):
        self.joined = []

    def is_alive(self):
        return True

    def join(self, seconds=None):
        self.joined.append(seconds)


class TheLooksSecondStep(unittest.TestCase):
    """24T26. `test_a_line_every_hundredth_of_a_second` (test_d24) passes without the
    word that lets a late giving-up past the look's second step: a line has to be taken
    between the two steps for it to matter, a window of microseconds. Here the line is
    taken there by hand. (The lens' G06, G13; and the bound's own length: G07, G12.)"""

    def looked(self, late, moved):
        d = tb.a_daemon(Slots.name("look"))
        self.addCleanup(d.lock.close)
        proc = tb.FakeClaude(4000601)
        proc.ended = 1
        d.proc, d.reader = proc, Reader()
        now = time.time()
        # (Over since `since`; the count of its lines has stood for longer than LAST_WORDS_S.)
        since = now - (bridge.LAST_WORDS_MOST_S + 1 if late else bridge.LAST_WORDS_S + 1)
        d.over_seen = ((proc, d.lines_heard), now - (bridge.LAST_WORDS_S + 1), since)
        given = []
        d.given_up = lambda proc, reader: given.append((proc, reader))
        real = d.starting

        class Starting:
            def acquire(self, blocking=True):
                if moved:
                    d.lines_heard += 1  # (the reader took a line between the look's two steps)
                return real.acquire(blocking)

            def release(self):
                real.release()

        d.starting = Starting()
        d.end_unsaid()
        return d, given

    def test_a_line_between_the_two_steps_does_not_put_off_what_is_late(self):
        d, given = self.looked(late=True, moved=True)
        self.assertEqual(given, [(d.proc, d.reader)])
        self.assertIsNone(d.over_seen)

    def test_the_twins(self):
        # Not late yet: a line between the two steps starts the wait again, as it did.
        d, given = self.looked(late=False, moved=True)
        self.assertEqual(given, [])
        self.assertIsNotNone(d.over_seen)
        # No line: given up as ever.
        d, given = self.looked(late=False, moved=False)
        self.assertEqual(given, [(d.proc, d.reader)])
        d, given = self.looked(late=True, moved=False)
        self.assertEqual(given, [(d.proc, d.reader)])

    def test_how_long_a_holder_that_speaks_is_listened_to(self):
        # 24T27. "Exited" within a minute of Claude Code's death whoever speaks into its
        # output, and never sooner than last words take that come slowly (test_d24's
        # twin takes them for three seconds with LAST_WORDS_S at half a second).
        self.assertGreaterEqual(bridge.LAST_WORDS_MOST_S, 5 * bridge.LAST_WORDS_S)
        self.assertGreaterEqual(bridge.LAST_WORDS_MOST_S, 10)
        self.assertLessEqual(bridge.LAST_WORDS_MOST_S, 60)


class TheEndWaitsOnceAndOnlyForOneThatIsOver(unittest.TestCase):
    """kill_claude's wait for the last words (the lens' G11, X4)."""

    def ended(self, over, given_up_before=False):
        d = tb.a_daemon(Slots.name("end"))
        self.addCleanup(d.lock.close)
        proc = tb.FakeClaude(4000701)
        proc.ended = 1 if over else None
        d.proc, d.reader = proc, Reader()
        given, signalled = [], []
        d.given_up = lambda proc, reader: given.append(proc)
        d.end_process = signalled.append
        if given_up_before:
            d.unheard = proc
        d.kill_claude()
        return d, d.reader.joined, given, signalled

    def test_one_the_look_gave_up_on_is_not_waited_for_again(self):
        # (A message that wakes after the look had said the end stood three seconds more.)
        d, joined, given, signalled = self.ended(over=True, given_up_before=True)
        self.assertEqual((joined, given, signalled), ([], [], []))

    def test_one_that_is_over_is_waited_for_once_and_given_up_on(self):
        d, joined, given, signalled = self.ended(over=True)
        self.assertEqual((joined, given, signalled), ([bridge.LAST_WORDS_S], [d.proc], []))

    def test_one_that_outlives_every_signal_is_not_said_to_be_over(self):
        d, joined, given, signalled = self.ended(over=False)
        self.assertEqual((joined, given, signalled), ([bridge.LAST_WORDS_S], [], [d.proc]))
        self.assertIs(d.unheard, d.proc)  # (nothing more of it is taken; no `exit`: nothing is over)


class TheReaderCountsBytes(unittest.TestCase):
    """24T26. tail.py's `n` is the bytes behind its header.
    `test_half_a_letter_is_counted_as_the_bytes_that_were_sent` (test_d24b) passes with
    `n` counted in letters: half a letter is one byte and one letter. A whole one is not."""

    def test_a_letter_of_two_bytes_counts_two(self):
        def line(s, d, kind="c"):
            return (json.dumps({"s": s, "t": 1, "k": kind, "d": d}, separators=(",", ":"), ensure_ascii=False) + "\n").encode("utf-8")

        first = line(1, {"type": "x"})
        said = line(2, {"type": "user", "uuid": "u5", "text": "café, naïve, 日本語, 😀"}, "u")
        self.assertGreater(len(said), len(said.decode("utf-8")) + 10)
        name = Slots.name("n")
        tb.a_slot(name, [first, said])
        at = str(len(first))
        for argv in ((at,), (at, "--raw"), (at, "--client", "abc"), ("0",)):
            head, body, _took = tb.tail_of(name, *argv)
            self.assertEqual(head["n"], len(body), argv)
            self.assertIn("café".encode("utf-8"), body, argv)
        head, body, _took = tb.tail_of(name, at)
        self.assertEqual((head["n"], body), (len(said), said))


if __name__ == "__main__":
    unittest.main()
