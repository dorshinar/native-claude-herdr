"""Tests the fifth pass's tests lens found missing in the daemon: single lines that could
be broken with every test still passing (tools/reviews/mutations-pass5.tsv).
Run: python3 -m unittest discover -s test -p 'test_tests8.py'
"""
import os
import subprocess
import sys
import unittest

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb

bridge = tb.bridge

IDLE = {"type": "system", "subtype": "session_state_changed", "state": "idle"}


class APaneThatClosedAndCameBack(unittest.TestCase):
    """A pane that closes says so (`detach`), and its daemon rests five minutes instead
    of thirty. The pane's next command is the pane, back: thirty again (5M6)."""

    def rests(self, d, quiet):
        return bridge.should_reap(quiet, d.state, d.pending, d.background, d.scheduled, d.detached_at)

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


def end(pid):
    try:
        os.kill(pid, 9)
    except OSError:
        pass


if __name__ == "__main__":
    unittest.main()
