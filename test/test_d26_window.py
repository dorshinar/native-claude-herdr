"""26D3: what a sender is answered while the daemon ENDS.

The socket stopped taking callers when the daemon was told to stop and stood there until
the daemon's very end, a second or two later (Claude Code takes that long to leave: its
SessionEnd hooks). A message sent in that time connected, waited, and was reset when the
socket was closed: "the pane's helper did not answer: [Errno 104] Connection reset by
peer", which is neither the daemon's word that it is going (GOING: the pane waits for the
end and sends again) nor the sender's that nobody is there (`dead`: the pane starts a
daemon for it). The pane showed that line raw.

The daemon takes callers until it shuts its door: each is answered as a daemon that ends
answers (a message: GOING). Then the socket's name is taken away, whoever had connected
before is answered, and only then is the socket closed.

By the reviewers' probe (/tmp/mc-p26-d/probes/window.py): the REAL send.py, as the pane
runs it, against a daemon whose Claude Code takes its time to leave (there 1.5 s by a
clock; here until every sender was answered, or WAITS_S where none is: no clock decides
what a loaded machine's sender is told).
Run: timeout 120 python3 -m unittest discover -s test -p 'test_d26_window.py' -v
"""
import base64
import json
import os
import socket
import subprocess
import sys
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb

bridge = tb.bridge
WAITS_S = 2.5  # how long senders that get no answer are waited for before Claude Code leaves (the reset came then)


def daemon(slot):
    d = tb.a_daemon(slot)
    # (The senders are children of the test's process, which is this daemon's own: a
    # pane's come through herdr-core, from beside the daemon.)
    d.from_claude = lambda conn: False
    return d


def sent(slot, cmd):
    """The real send.py, as the pane runs it: what it printed, and how long it took."""
    began = time.time()
    out = subprocess.run([sys.executable, "-I", "-S", os.path.join(tb.MOD, "send.py"), slot, base64.b64encode(json.dumps(cmd).encode()).decode()],
                         capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL)
    return json.loads(out.stdout), time.time() - began


class ASenderWhileTheDaemonEnds(unittest.TestCase):
    def setUp(self):
        # (The door's wait as a real daemon has it: the suite's other daemons do not wait, see test_bridge.)
        self.assertGreater(tb.DOOR_S, 0)
        door = mock.patch.object(bridge, "DOOR_S", tb.DOOR_S)
        door.start()
        self.addCleanup(door.stop)

    def test_every_message_sent_while_claude_code_leaves_is_told_going_or_that_nobody_is_there(self):
        d = daemon("d26w1")
        run = threading.Thread(target=d.run)
        run.start()
        self.assertTrue(tb.until(lambda: os.path.exists(os.path.join(d.dir, "sock")) and d.up.is_set(), 20))
        claude = d.started[-1]
        claude.stays = True  # with its input closed it takes its time to leave (its SessionEnd hooks)
        said = {}

        def one(n, cmd):
            answer, took = sent(d.slot, cmd)
            said[n] = (answer, took, claude.poll() is None)

        with mock.patch.object(bridge, "LEAVE_S", 60.0):
            self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
            self.assertTrue(claude.closed.wait(20), "the daemon never came to end Claude Code")
            # The daemon ends, and waits for Claude Code to leave. (The lens' four, and one that only asks.)
            senders = [threading.Thread(target=one, args=(n, {"op": "user", "uuid": "d26w1-%d" % n, "text": "hello"})) for n in range(4)]
            senders.append(threading.Thread(target=one, args=("status", {"op": "status"})))
            for thread in senders:
                thread.start()
            deadline = time.time() + WAITS_S
            for thread in senders:
                thread.join(max(0.0, deadline - time.time()))
            self.assertTrue(run.is_alive() and not d.said_last)
            claude.end(0)
            run.join(30)
            for thread in senders:
                thread.join(60)
        self.assertFalse(run.is_alive())
        status = said.pop("status")
        self.assertEqual((status[0].get("ok"), (status[0].get("meta") or {}).get("stopping"), status[2]), (True, True, True))
        words = {n: ("GOING" if answer.get("error") == bridge.GOING else "dead" if answer.get("dead") else answer) for n, (answer, _took, _there) in said.items()}
        # While the daemon ends, each is told that it is going, and while it still ends:
        # the reset came with the socket's close, after the whole end.
        self.assertEqual(words, dict.fromkeys(range(4), "GOING"))
        self.assertEqual([n for n, (_answer, _took, there) in said.items() if not there], [], "answered only when Claude Code had left: %r" % (said,))
        # Behind the end nobody is there, and the sender says so.
        late, _took = sent(d.slot, {"op": "user", "uuid": "d26w1-late", "text": "hello"})
        self.assertEqual((late.get("ok"), late.get("dead")), (False, True), late)
        # None of them has a row: nothing was taken.
        self.assertEqual([e for e in tb.log_of(d) if e["k"] == "u" and e["d"].get("type") == "user"], [])
        self.assertEqual(tb.kinds(d)[-1], "bridge_exit")

    def test_callers_that_wait_in_the_socket_are_answered_before_it_is_closed(self):
        # The loop that takes callers is slow (here: not there at all), so three callers
        # have connected and said their command when the daemon ends: closed under them,
        # the socket reset each one.
        d = daemon("d26w2")
        d.serve_socket = lambda server: None
        run = threading.Thread(target=d.run)
        run.start()
        path = os.path.join(d.dir, "sock")
        self.assertTrue(tb.until(lambda: os.path.exists(path) and d.up.is_set(), 20))
        callers = []
        for n in range(3):
            caller = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            self.addCleanup(caller.close)
            caller.settimeout(10)
            caller.connect(path)
            caller.sendall((json.dumps({"op": "user", "uuid": "d26w2-%d" % n, "text": "hello"}) + "\n").encode())
            callers.append(caller)
        d.stopping = True
        d.ending.set()
        run.join(30)
        self.assertFalse(run.is_alive())
        answers = []
        for caller in callers:
            try:
                answers.append(json.loads(caller.makefile("rb").readline() or b'"nothing"'))
            except OSError as e:
                answers.append(str(e))
        self.assertEqual(answers, [{"ok": False, "error": bridge.GOING}] * 3)
        # …and the name went first: whoever comes now finds no socket.
        self.assertFalse(os.path.exists(path))
        self.assertEqual(tb.kinds(d)[-1], "bridge_exit")

    def test_no_more_callers_are_taken_at_the_end_than_its_count(self):
        # The last look at the socket ends: by nobody having come for a moment, and by a
        # count where callers keep coming (a socket that always has one more).
        d = daemon("d26w3")
        taken = []
        d.take = taken.append

        class Endless:
            waits = []

            def settimeout(self, seconds):
                self.waits.append(seconds)

            def accept(self):
                return object(), None

        d.last_callers(Endless())
        self.assertEqual((len(taken), Endless.waits), (bridge.DOOR_MOST, [bridge.DOOR_S]))

    def test_the_loop_takes_callers_while_the_daemon_stops_and_ends_when_the_door_is_shut(self):
        d = daemon("d26w4")
        taken = []
        d.take = taken.append

        class Server:
            calls = 0

            def accept(self):
                Server.calls += 1
                if Server.calls == 2:
                    d.stopping = True  # (told to stop: this caller and the next are still taken)
                if Server.calls >= 4:
                    d.door_shut = True
                    raise OSError(9, "Bad file descriptor")
                return Server.calls, None

        d.serve_socket(Server())
        self.assertEqual(taken, [1, 2, 3])

    def test_slash_cd_while_the_daemon_ends_is_told_to_come_again(self):
        # (Claude Code is ended first: "Claude Code is not running" was the answer, and
        # the pane showed it under a /cd that only came a moment early.)
        with tb.Served("d26w5") as d:
            there, go = threading.Event(), threading.Event()
            self.addCleanup(go.set)
            real = d.end_shells

            def end_shells():
                real()
                there.set()
                go.wait(30)

            d.end_shells = end_shells
            d.stopping = True
            d.ending.set()
            self.assertTrue(there.wait(20))
            answers = [bridge.talk(d.slot, cmd, timeout=10) for cmd in (
                {"op": "cd", "path": d.cwd}, {"op": "control", "request": {"subtype": "set_permission_mode", "mode": "plan"}, "wait": 5}, {"op": "interrupt"})]
            self.assertEqual(answers, [{"ok": False, "error": bridge.GOING}] * 3)
            # (The twin: where the daemon is not ending, what is raised is said as it is.)
            go.set()


class TheTwinADaemonThatLives(unittest.TestCase):
    def test_a_claude_code_that_left_by_itself_is_said_as_before(self):
        d, claude = tb.running("d26w6")
        claude.end(0)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        mine, theirs = socket.socketpair()
        self.addCleanup(mine.close)
        mine.sendall((json.dumps({"op": "interrupt"}) + "\n").encode())
        d.serve_one(theirs)
        mine.settimeout(5)
        self.assertEqual(json.loads(mine.makefile("rb").readline()), {"ok": False, "error": "Claude Code is not running"})


if __name__ == "__main__":
    unittest.main()
