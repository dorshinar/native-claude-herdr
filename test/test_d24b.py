"""What running below a pane's own daemon showed (the ledger's last section of pass 24).

24D3: a daemon has what its descendants leave behind handed to itself (adopt_orphans)
and collected such a process only once it had been over for two looks of its loop, a
second apart: for one to two seconds a dead orphan was there for `kill -0`, a pid
file's check, a wait for a group to be empty. Under a terminal's Claude Code it is
init's and gone at once. The daemon collects it the moment it ends (a signal wakes a
thread that does), and never a child of its own: those are kept in a registry of what
the daemon started itself (bridge.Own), so a wait for one still gets what it ended with.

24R1b: the log reader's header named the places it read from and to, and not how many
bytes it sent: a log's start and a piece of the past are shorter than the places are
apart, by design and by any count, so the pane could not tell one that was cut on its
way at a line's end from a whole one (transport.js `cameWhole`; test/r24-read.test.mjs
cuts the real reader's answers at every byte). The header says it: `n`.

24Q3b: "Always allow" sends the rules Claude Code suggested from the LOG's copy of the
request, where a string over 60,000 characters has lost its middle and a long list its
own: the daemon handed them on as they stood, and the rule was written to his settings
with "… [N characters cut] …" inside it. The daemon keeps what was suggested and sends
each rule whole (bridge.rules_whole), and says in the request's line that it does
(`suggestions_kept`), so that a pane offers such a rule only to a daemon that mends it.
Run: timeout 300 python3 -m unittest discover -s test -p 'test_d24b.py' -v
"""
import json
import os
import re
import signal
import subprocess
import sys
import tempfile
import time
import unittest
import warnings
from unittest import mock

import test_bridge as tb

bridge = tb.bridge
LINUX = sys.platform.startswith("linux")

# Claude Code as a process of its own. It answers what it is asked. Before that it
# leaves behind as many processes as its second argument says, as a command of Claude
# Code's does with `&` once its shell has returned: each a `sleep` whose number is
# written to <first argument>-N.
STAND_IN = r"""
import json, subprocess, sys
files, leaves = sys.argv[1], int(sys.argv[2])
for n in range(leaves):
    name = '%s-%d' % (files, n)
    subprocess.Popen(['sh', '-c', 'sleep 40 & echo $! > "$0.tmp"; mv "$0.tmp" "$0"', name], stdin=subprocess.DEVNULL,
                     stdout=subprocess.DEVNULL, start_new_session=True).wait()
for line in sys.stdin:
    m = json.loads(line)
    if m.get('type') == 'control_request':
        print(json.dumps({'type': 'control_response', 'response': {'subtype': 'success', 'request_id': m['request_id'], 'response': {}}}), flush=True)
"""

# What 5T2 of test/agents7-standin.test.mjs does, as a process below the daemon: a
# program in a group of its own that ends while a second process of its group lives a
# moment longer, and the wait until nobody is left in that group. So many times as its
# argument says; it prints how long all of them took.
GROUPS = r"""
import os, subprocess, sys, time
began = time.time()
for n in range(int(sys.argv[1])):
    one = subprocess.Popen(['sh', '-c', '(sleep 0.05) & exit 0'], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, start_new_session=True)
    one.wait()
    deadline = time.time() + 20
    while time.time() < deadline:
        try:
            os.killpg(one.pid, 0)
        except ProcessLookupError:
            break
        time.sleep(0.002)
print(time.time() - began)
"""

# A daemon in a process of its own, as a real one is (only a daemon whose `run` is on
# its process's first thread has what its descendants leave handed to itself).
# Arguments: the mod folder, the folder, the slot, the stand-in's file, how many
# processes the stand-in leaves, and the scene: what is done while it runs. It prints
# what the scene found.
A_DAEMON = r"""
import json, os, signal, subprocess, sys, threading, time
sys.path.insert(0, sys.argv[1])
import bridge
cwd, slot, standin, leaves, scene = sys.argv[2:7]
bridge.trust_folder(cwd)
d = bridge.Daemon(slot, {"cwd": cwd})
d.env, d.env_from = {"PATH": os.environ.get("PATH", ""), "SHELL": "/bin/sh", "CLAUDE_CONFIG_DIR": os.environ["CLAUDE_CONFIG_DIR"]}, "test"
d.note_branch = lambda: None
d.vouch = lambda folder, env: None
d.say = lambda text: None
d.report = lambda *a, **k: None
d.launch = lambda argv, env: subprocess.Popen([sys.executable, "-I", "-S", standin, os.path.join(cwd, "left"), leaves], stdin=subprocess.PIPE,
                                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0, start_new_session=True)
said = {}
looks = []
# (A daemon of before the registry has neither: the scenes run on it all the same.)
OWN = getattr(bridge, "OWN", None)
collect = getattr(d, "collect", None)
if collect:
    d.collect = lambda: (looks.append(time.time()), collect())[1]


def until(test, seconds):
    deadline = time.time() + seconds
    while not test() and time.time() < deadline:
        time.sleep(0.01)
    return test()


def there(pid):
    # As `kill -0` asks: one that has ended and is not collected is there.
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except OSError:
        pass
    return True


def state(pid):
    return (bridge.stat_of(pid) or (b"",))[0].decode()


def left():
    names = [os.path.join(cwd, "left-%d" % n) for n in range(int(leaves))]
    assert until(lambda: all(os.path.exists(name) for name in names), 20), "the stand-in left nothing"
    pids = []
    for name in names:
        with open(name) as f:
            pids.append(int(f.read()))
    said["left"] = pids
    # (The shell that wrote a number leaves a moment later: its child is the daemon's then.)
    said["handed"] = until(lambda: all(pid in (bridge.children_of_this_process() or ()) for pid in pids), 10)
    return pids


def ended(pid, most=8.0):
    # Ends one that the stand-in left: how long it was still there, in seconds.
    began = time.perf_counter()
    os.kill(pid, signal.SIGKILL)
    while there(pid) and time.perf_counter() - began < most:
        time.sleep(0.0005)
    return time.perf_counter() - began


def orphans():
    said["gone_in"] = [ended(pid) for pid in left()]


def own():
    # A child of the daemon's own that has ended stands until its starter waits for
    # it, while what was handed over ends around it and wakes the collector.
    pids = left()
    wrong = []
    for n in range(200):
        code = 1 + n % 200
        proc = subprocess.Popen(["sh", "-c", "exit %d" % code], stdin=subprocess.DEVNULL)
        if n % 40 == 0 and pids:
            os.kill(pids.pop(), signal.SIGKILL)
        time.sleep(0.004)
        if proc.wait() != code:
            wrong.append((code, proc.returncode))
    said["wrong"] = wrong


def held():
    # The same inside `subprocess.run`: the shell has ended (7) and its output is held
    # a moment longer by what it left, which is handed to the daemon and ends in turn.
    wrong = []

    def runs():
        for n in range(25):
            done = subprocess.run(["sh", "-c", "sleep 0.03 & exit 7"], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, timeout=30)
            if done.returncode != 7:
                wrong.append(done.returncode)

    threads = [threading.Thread(target=runs) for _ in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(60)
    said["wrong"] = wrong
    said["flying"] = OWN.flying if OWN else 0


def unwaited():
    # A child of the daemon's own that nobody waits for: gone after two looks, and what
    # it ended with is kept for whoever asks later.
    proc = subprocess.Popen(["sh", "-c", "exit 5"], stdin=subprocess.DEVNULL)
    said["stood"] = until(lambda: state(proc.pid) == "Z", 5)
    said["gone"] = until(lambda: not there(proc.pid), 6)
    said["code"] = proc.wait()


def hung():
    # A start that does not come back (the folder of a mount that is gone): nothing is
    # collected at once meanwhile, and what was handed over still goes, after two looks.
    pid, = left()
    if OWN:
        OWN.begin()
    try:
        said["gone_in"] = [ended(pid)]
    finally:
        if OWN:
            OWN.began()


def spin():
    # One of the daemon's own stands, ended and not waited for: the collector does not
    # ask at a pace until it is.
    pid, = left()
    proc = subprocess.Popen(["sh", "-c", "exit 3"], stdin=subprocess.DEVNULL)
    assert until(lambda: state(proc.pid) == "Z", 5)
    del looks[:]
    os.kill(pid, signal.SIGKILL)
    time.sleep(0.7)
    said["looks"] = len(looks)
    said["gone"] = not there(pid)
    said["code"] = proc.wait()


def groups():
    done = subprocess.run([sys.executable, "-I", "-S", "-c", sys.argv[7], "8"], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=120)
    said["took"] = float(done.stdout.strip())


def drive():
    try:
        assert until(lambda: os.path.exists(os.path.join(d.dir, "sock")) and d.up.is_set(), 20), "no start"
        said["adopts"] = d.adopts
        globals()[scene]()
    except BaseException as e:
        sys.stderr.write("drive: %r\n" % (e,))
    finally:
        for pid in said.get("left", ()):
            try:
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass
        d.handle({"op": "stop"})


threading.Thread(target=drive, daemon=True).start()
d.run()
print(json.dumps(said))
"""


@unittest.skipUnless(LINUX, "only Linux hands a daemon what its descendants leave behind")
class WhatWasHandedOverIsCollectedAtOnce(unittest.TestCase):
    made = 0

    def daemon(self, scene, leaves=0, mod=None):
        """What a daemon's process said of the scene it ran."""
        WhatWasHandedOverIsCollectedAtOnce.made += 1
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        standin = os.path.join(cwd, "standin.py")
        with open(standin, "w") as f:
            f.write(STAND_IN)
        slot = "d24b%s%d" % (scene[:6], self.made)
        done = subprocess.run([sys.executable, "-c", A_DAEMON, mod or tb.MOD, cwd, slot, standin, str(leaves), scene, GROUPS], capture_output=True,
                              text=True, timeout=120, cwd=cwd, stdin=subprocess.DEVNULL)
        self.assertEqual((done.returncode, done.stderr[-2000:]), (0, ""))
        said = json.loads(done.stdout.strip().split("\n")[-1])
        self.assertTrue(said["adopts"])
        if leaves:
            self.assertTrue(said["handed"], "what the stand-in left was not handed to the daemon")
        return said

    def test_one_that_ends_is_gone_within_a_tenth_of_a_second(self):
        # (It stood for one to two seconds: until the second look that saw it over.)
        said = self.daemon("orphans", leaves=5)
        self.assertEqual(len(said["gone_in"]), 5)
        self.assertLess(max(said["gone_in"]), 0.1, said["gone_in"])

    def test_a_child_of_the_daemons_own_keeps_what_it_ended_with_200_times(self):
        said = self.daemon("own", leaves=5)
        self.assertEqual(said["wrong"], [])

    def test_and_so_does_one_that_ended_inside_subprocess_run_200_times(self):
        said = self.daemon("held")
        self.assertEqual((said["wrong"], said["flying"]), ([], 0))

    def test_a_child_of_its_own_that_nobody_waits_for_goes_after_two_looks_and_keeps_its_end(self):
        # (The look took the wait itself: whoever asked later was told 0.)
        said = self.daemon("unwaited")
        self.assertEqual((said["stood"], said["gone"], said["code"]), (True, True, 5))

    def test_while_a_start_does_not_come_back_what_was_handed_over_goes_after_two_looks(self):
        said = self.daemon("hung", leaves=1)
        took, = said["gone_in"]
        self.assertGreater(took, 0.3, "collected at once while a start was under way: its child may be the one")
        self.assertLess(took, 4.0)

    def test_one_of_its_own_that_stands_does_not_make_the_collector_ask_at_a_pace(self):
        said = self.daemon("spin", leaves=1)
        self.assertEqual((said["gone"], said["code"]), (True, 3))
        # (Two looks of the loop and the signals of two ends at most: not hundreds.)
        self.assertLessEqual(said["looks"], 6)

    def test_a_group_whose_processes_have_all_ended_is_empty_at_once_eight_times(self):
        # (5T2's wait, 24 times, took 47 s below a pane's daemon and 0.9 s in a terminal.)
        said = self.daemon("groups")
        self.assertLess(said["took"], 4.0)


class TheCollectorsBounds(unittest.TestCase):
    """`collect` by itself, with the system's calls made up."""

    def setUp(self):
        self.d = tb.a_daemon("d24bb-%d" % os.getpid())
        self.addCleanup(self.d.lock.close)

    @unittest.skipUnless(hasattr(os, "waitid"), "no waitid here")
    def test_a_call_collects_so_many_and_asks_for_the_next(self):
        class One:
            si_pid = 4000000

        taken, woken = [], []
        with mock.patch.object(bridge.os, "waitid", lambda *a: One), mock.patch.object(bridge.os, "waitpid", lambda pid, how: taken.append(pid)), \
                mock.patch.object(bridge.OWN, "wake", lambda: woken.append(1)):
            self.d.collect()
        self.assertEqual((len(taken), set(taken), woken), (bridge.COLLECTS, {4000000}, [1]))

    @unittest.skipUnless(hasattr(os, "waitid"), "no waitid here")
    def test_one_of_the_daemons_own_that_stands_first_ends_the_call_after_one_look_at_each_child(self):
        own = subprocess.Popen(["sh", "-c", "exit 4"], stdin=subprocess.DEVNULL)
        self.addCleanup(own.wait)
        asked, taken = [], []

        class One:
            si_pid = own.pid

        with bridge.OWN.lock:
            bridge.OWN.procs[own.pid] = own
        self.addCleanup(bridge.OWN.procs.pop, own.pid, None)
        with mock.patch.object(bridge.os, "waitid", lambda *a: asked.append(1) or One), mock.patch.object(bridge.os, "waitpid", lambda pid, how: taken.append(pid)), \
                mock.patch.object(bridge, "children_of_this_process", lambda: [own.pid, 4000001, 4000002]), \
                mock.patch.object(bridge, "has_ended", lambda pid: True):
            self.d.collect()
        self.assertEqual((asked, taken), ([1], [4000001, 4000002]))
        self.assertEqual(own.wait(), 4)

    @unittest.skipUnless(os.path.isdir("/proc/self/task"), "no /proc here")
    def test_a_thread_that_ends_under_the_look_does_not_hide_every_child(self):
        # (Seen as a look that found nothing handed over, once in thirty runs.)
        own = subprocess.Popen(["sleep", "20"], stdin=subprocess.DEVNULL)
        self.addCleanup(own.wait)
        self.addCleanup(own.kill)
        real = os.listdir
        with mock.patch.object(bridge.os, "listdir", lambda path: ["4000009"] + real(path)):
            self.assertIn(own.pid, bridge.children_of_this_process())
        with mock.patch.object(bridge.os, "listdir", side_effect=OSError("no /proc")):
            self.assertIsNone(bridge.children_of_this_process())

    def test_nothing_is_collected_while_a_start_is_under_way_and_the_start_wakes_the_collector(self):
        taken, woken = [], []
        with mock.patch.object(bridge.os, "waitpid", lambda pid, how: taken.append(pid)), mock.patch.object(bridge.OWN, "wake", lambda: woken.append(1)):
            bridge.OWN.begin()
            try:
                self.assertFalse(bridge.OWN.take(4000003))
                self.assertEqual((taken, woken), ([], []))
            finally:
                bridge.OWN.began()
            self.assertEqual((taken, woken, bridge.OWN.flying, bridge.OWN.put_off), ([], [1], 0, False))
            self.assertTrue(bridge.OWN.take(4000003))
            self.assertEqual(taken, [4000003])

    def test_a_child_that_ends_between_its_start_and_its_keeping_is_not_collected(self):
        # The moment made wide: the start does not come back before its child has
        # ended, and the collector looks meanwhile.
        plain = subprocess.Popen
        looked = []

        def start(self, *args, **kwargs):
            started(self, *args, **kwargs)
            assert tb.until(lambda: bridge.has_ended(self.pid), 5)
            looked.append((bridge.OWN.flying, bridge.OWN.kept(self.pid), bridge.OWN.take(self.pid)))

        started = plain.__init__
        with bridge.OWN.lock:
            before = set(bridge.OWN.pids)
        try:
            with mock.patch.object(subprocess, "Popen", plain), mock.patch.object(plain, "__init__", start):
                bridge.own_starts()
                self.assertIsNot(subprocess.Popen, plain)
                proc = subprocess.Popen(["sh", "-c", "exit 6"], stdin=subprocess.DEVNULL)
                self.assertEqual(looked, [(1, None, False)])
                self.assertEqual((bridge.OWN.flying, bridge.OWN.kept(proc.pid) is proc, bridge.OWN.take(proc.pid)), (0, True, False))
                self.assertEqual(proc.wait(), 6)
                # A start that fails keeps nothing, and is under way no more.
                with self.assertRaises(OSError):
                    subprocess.Popen([os.path.join(tb.HERE, "no-such-program")])
                self.assertEqual(bridge.OWN.flying, 0)
        finally:
            with bridge.OWN.lock:
                bridge.OWN.pids.intersection_update(before)
                bridge.OWN.procs.clear()
        self.assertIs(subprocess.Popen, plain)

    def test_a_number_of_one_that_was_waited_for_is_anybodys(self):
        own = subprocess.Popen(["sh", "-c", "exit 0"], stdin=subprocess.DEVNULL)
        with bridge.OWN.lock:
            bridge.OWN.procs[own.pid] = own
        self.addCleanup(bridge.OWN.procs.pop, own.pid, None)
        taken = []
        with mock.patch.object(bridge.os, "waitpid", lambda pid, how: taken.append(pid)):
            self.assertFalse(bridge.OWN.take(own.pid))
        own.wait()
        with mock.patch.object(bridge.os, "waitpid", lambda pid, how: taken.append(pid)):
            self.assertTrue(bridge.OWN.take(own.pid))
        self.assertEqual(taken, [own.pid])

    def test_the_shell_on_a_terminal_of_its_own_says_itself_that_it_is_the_daemons_and_when_no_more(self):
        seen = []
        real = bridge.OWN.began

        def began(proc=None, pid=None):
            real(proc, pid)
            seen.append((pid, pid in bridge.OWN.pids, bridge.OWN.flying))

        # (A shell that leaves at once, not the person's: nothing of his start-up runs.)
        shell = os.path.join(tempfile.mkdtemp(prefix="mc-test-shell-"), "sh")
        with open(shell, "w") as f:
            f.write("#!/bin/sh\nexit 0\n")
        os.chmod(shell, 0o700)
        with mock.patch.object(bridge.OWN, "began", began), warnings.catch_warnings():
            warnings.simplefilter("ignore", DeprecationWarning)  # (python's word on a fork beside threads)
            self.assertIsNone(bridge.typed_env(shell, dict(os.environ), timeout=3))
        self.assertEqual(len(seen), 1)
        (pid, kept, flying), = seen
        self.assertEqual((kept, flying, pid in bridge.OWN.pids), (True, 0, False))

    def test_every_start_of_a_process_is_one_the_registry_knows(self):
        # A start that is not through `subprocess` (which the registry stands in for
        # from the moment adoption begins: own_starts) says itself that it is the
        # daemon's own: see bridge.Own. One more of them here is one to add there.
        with open(os.path.join(tb.MOD, "bridge.py"), encoding="utf-8") as f:
            source = f.read()
        starts = re.findall(r"\b(?:os\.fork|pty\.fork|os\.forkpty|os\.posix_spawnp?|os\.spawn[lv]p?e?|os\.system|os\.popen)\(", source)
        self.assertEqual(sorted(starts), ["os.fork(", "os.fork(", "pty.fork("])
        self.assertNotIn("multiprocessing", source)
        typed = source[source.index("def typed_env("):source.index("def login_env(")]
        self.assertLess(typed.index("OWN.begin()"), typed.index("pty.fork()"))
        self.assertIn("OWN.began(pid=pid)", typed)
        self.assertIn("OWN.let_go(pid)", typed)
        ensure = source[source.index("def cmd_ensure("):]
        self.assertEqual(ensure.count("os.fork("), 2)


class TheReaderSaysHowMuchItSent(unittest.TestCase):
    """`n` in the header of every answer of tail.py: the bytes that follow that line."""

    made = 0

    def line(self, s, d, kind="c"):
        return (json.dumps({"s": s, "t": 1, "k": kind, "d": d}, separators=(",", ":")) + "\n").encode()

    def piece(self, s, text):
        return self.line(s, {"type": "stream_event", "parent_tool_use_id": None,
                             "event": {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": text}}})

    def a_turn(self):
        """A log with a finished answer: its pieces are what a log's start and a piece
        of the past leave out."""
        head = [self.line(1, {"type": "bridge"}, "b"), self.line(2, {"type": "user", "uuid": "u1", "text": "a question"}, "u"),
                self.line(3, {"type": "stream_event", "parent_tool_use_id": None, "event": {"type": "message_start"}})]
        pieces = [self.piece(4 + n, "word " * 8) for n in range(12)]
        rest = [self.line(16, {"type": "stream_event", "parent_tool_use_id": None, "event": {"type": "message_stop"}}),
                self.line(17, {"type": "assistant", "message": {"id": "m1", "role": "assistant", "content": [{"type": "text", "text": "word " * 96}]}}),
                self.line(18, {"type": "system", "subtype": "session_state_changed", "state": "idle"})]
        return head, pieces, rest

    def slot(self, lines):
        TheReaderSaysHowMuchItSent.made += 1
        name = "d24br%d" % self.made
        return name, tb.a_slot(name, lines)

    def read(self, *argv):
        head, body, _took = tb.tail_of(*argv)
        return head, body

    def test_the_headers_shape(self):
        # The fields in their order, as the pane's stand-ins and the walk's far side write them.
        name, _d = self.slot([self.line(1, {"type": "x"})])
        out = subprocess.run([sys.executable, "-I", "-S", os.path.join(tb.MOD, "tail.py"), name, "0"], capture_output=True,
                             env=dict(os.environ, XDG_STATE_HOME=tb.STATE_HOME), timeout=30).stdout
        head, _, body = out.partition(b"\n")
        self.assertEqual(head, b'{"from":0,"o":%d,"n":%d,"alive":false,"g":0,"snapshot":true}' % (len(body), len(body)))

    def test_a_live_read_and_one_with_a_client_say_the_bytes_between_the_places(self):
        head, pieces, rest = self.a_turn()
        name, _d = self.slot(head + pieces + rest)
        at = len(b"".join(head))
        for flags in ((), ("--client", "abc"), ("--client", "abc", "--reset"), ("--raw",)):
            said, body = self.read(name, str(at), *flags)
            self.assertEqual((said["n"], said["n"]), (len(body), said["o"] - said["from"]), flags)
            self.assertEqual(body, b"".join(pieces + rest), flags)

    def test_a_logs_start_and_a_piece_of_the_past_say_less_than_the_places_are_apart(self):
        head, pieces, rest = self.a_turn()
        name, _d = self.slot(head + pieces + rest)
        whole = len(b"".join(head + pieces + rest))
        start, body = self.read(name, "0")
        self.assertEqual((start["snapshot"], start["from"], start["o"]), (True, 0, whole))
        self.assertEqual(start["n"], len(body))
        self.assertLess(start["n"], whole)
        self.assertNotIn(b"content_block_delta", body)
        at = len(head[0])
        past, body = self.read(name, str(at), "--past")
        self.assertEqual((past["from"], past["o"], past["n"]), (at, whole, len(body)))
        self.assertLess(past["n"], whole - at)
        self.assertNotIn("snapshot", past)
        # (Behind a place another log held: read from its start, and said so.)
        with open(os.path.join(tb.STATE_HOME, "my-claude", "slots", name, "gen"), "w") as f:
            f.write("3")
        again, body = self.read(name, str(at), "--gen", "2")
        self.assertEqual((again["rewound"], again["from"], again["n"]), (True, 0, len(body)))
        self.assertLess(again["n"], whole)

    def test_a_read_in_pieces_says_each_pieces_bytes(self):
        head, pieces, rest = self.a_turn()
        name, _d = self.slot(head + pieces + rest)
        at, got, reads = 0, b"", 0
        while True:
            said, body = self.read(name, str(at), "--max", "400", *(("--past",) if at else ()))
            self.assertEqual(said["n"], len(body))
            got, at, reads = got + body, said["o"], reads + 1
            if not said.get("more"):
                break
            self.assertLess(reads, 60)
        self.assertGreater(reads, 3)
        # (What he said, the answer and the last line are there; which of the lines
        # between a short read leaves out is the reader's own matter: test_bridge.py.)
        for whole in (head[1], rest[1], rest[2]):
            self.assertIn(whole, got)

    def test_nothing_new_no_log_and_a_log_that_ends_in_half_a_line_say_none(self):
        name, d = self.slot([self.line(1, {"type": "x"})])
        size = os.path.getsize(os.path.join(d, "events.jsonl"))
        self.assertEqual(self.read(name, str(size)), ({"from": size, "o": size, "n": 0, "alive": False, "g": 0}, b""))
        with open(os.path.join(d, "events.jsonl"), "ab") as f:
            f.write(b'{"s":2,"t":1,"k":"c","d":{"type":"ha')
        self.assertEqual(self.read(name, str(size)), ({"from": size, "o": size, "n": 0, "alive": False, "g": 0}, b""))
        self.assertEqual(self.read("d24brnone", "0"), ({"from": 0, "o": 0, "n": 0, "alive": False, "g": 0}, b""))
        self.assertEqual(self.read("d24brnone", "0", "--client", "abc"), ({"from": 0, "o": 0, "n": 0, "alive": False, "g": 0, "c": "abc"}, b""))

    def test_a_line_too_long_for_one_answer_says_the_short_lines_bytes(self):
        long = self.line(2, {"type": "x", "text": "z" * (tb.tail.ANSWER_MOST + 4096)})
        name, _d = self.slot([self.line(1, {"type": "x"}), long, self.line(3, {"type": "y"})])
        at = len(self.line(1, {"type": "x"}))
        said, body = self.read(name, str(at))
        self.assertEqual((said["from"], said["o"], said["n"]), (at, at + len(long), len(body)))
        self.assertLess(said["n"], 400)
        self.assertEqual(json.loads(body)["d"]["left_out"], len(long) - 1)
        # …and so on the way through a log from its start, and through a piece of the past.
        for begin, flags in ((0, ()), (at, ("--past",))):
            place, got = begin, b""
            for _ in range(8):
                said, body = self.read(name, str(place), *(flags if place else ()))
                self.assertEqual(said["n"], len(body), (flags, place))
                place, got = said["o"], got + body
                if not said.get("more"):
                    break
            self.assertEqual(place, at + len(long) + len(self.line(3, {"type": "y"})))
            self.assertIn(b'"left_out":%d' % (len(long) - 1), got)
            self.assertLess(len(got), 2000)

    def test_half_a_letter_is_counted_as_the_bytes_that_were_sent(self):
        # (As text it weighs two more where it arrives: U+FFFD. The pane allows for that.)
        broken = b'{"s":2,"t":1,"k":"u","d":{"type":"user","uuid":"u5","text":"caf\xc3"}}\n'
        name, _d = self.slot([self.line(1, {"type": "x"}), broken])
        at = len(self.line(1, {"type": "x"}))
        said, body = self.read(name, str(at))
        self.assertEqual((said["n"], body), (len(broken), broken))
        self.assertEqual(len(body.decode("utf-8", "replace").encode("utf-8")), said["n"] + 2)

    def test_the_log_started_over_under_the_read_nothing_goes_out_and_none_is_said(self):
        name, d = self.slot([self.line(1, {"type": "x"}), self.line(2, {"type": "y"})])
        with open(os.path.join(d, "gen"), "w") as f:
            f.write("1")
        gens = iter([1, 2])
        out = tb.io.BytesIO()

        class Out:
            buffer = out

            @staticmethod
            def write(text):
                out.write(text.encode())

        with mock.patch.object(tb.tail, "STATE", os.path.join(tb.STATE_HOME, "my-claude")), \
                mock.patch.object(tb.tail, "generation", lambda d: next(gens, 2)), mock.patch.object(tb.tail.sys, "stdout", Out):
            tb.tail.fast_tail([name, "0"])
        head, _, body = out.getvalue().partition(b"\n")
        said = json.loads(head)
        self.assertEqual((said["rewound"], said["from"], said["o"], said["n"], body), (True, 0, 0, 0, b""))


def rule(content, destination="localSettings", tool="Bash"):
    return {"type": "addRules", "behavior": "allow", "destination": destination, "rules": [{"toolName": tool, "ruleContent": content}]}


LONG = "echo " + "".join("%07d " % n for n in range(9000))  # 72,005 characters, no two parts of it alike
ACCEPT = {"type": "setMode", "mode": "acceptEdits", "destination": "session"}


class TheRulesAlwaysAllowWrites(unittest.TestCase):
    """What a daemon sends Claude Code as `updatedPermissions`, against what it was
    asked with and what the pane read of that in the log."""

    made = 0

    def same(self, got, want, what=None):
        # (Not assertEqual: its word on two long values that differ is a diff of them,
        # which takes minutes to make for a rule of 72,000 characters.)
        if got != want:
            said = [json.dumps(value, ensure_ascii=False, default=repr) for value in (got, want)]
            self.fail("%s: %d characters as JSON against %d: %s… against %s…" % (what, len(said[0]), len(said[1]), said[0][:300], said[1][:300]))

    def asked(self, suggestions, **more):
        """A daemon whose Claude Code asked with these suggestions: the daemon, the
        stand-in, the request's id, and the request as the LOG holds it."""
        TheRulesAlwaysAllowWrites.made += 1
        d, claude = tb.running("d24bq%d" % self.made)
        rid = "r%d" % self.made
        request = dict({"subtype": "can_use_tool", "tool_name": "Bash", "input": {"command": "echo one"}, "tool_use_id": "toolu_1"}, **more)
        if suggestions is not None:
            request["permission_suggestions"] = suggestions
        claude.says({"type": "control_request", "request_id": rid, "request": request})
        self.assertTrue(tb.until(lambda: rid in d.pending))

        def logged():
            # (The question is counted a moment before its line is written, and a long
            # line is half there for a moment: looked at again.)
            try:
                with open(d.log.path, encoding="utf-8") as f:
                    lines = [json.loads(line) for line in f if line.strip()]
            except ValueError:
                return None
            return next((e["d"]["request"] for e in lines if e["k"] == "c" and e["d"].get("request_id") == rid), None)

        self.assertTrue(tb.until(lambda: logged() is not None, 10))
        return d, claude, rid, logged()

    def answered(self, d, claude, rid, response):
        self.same(d.handle({"op": "respond", "request_id": rid, "response": response}), {"ok": True})
        return [m for m in claude.got if m.get("type") == "control_response"][-1]["response"]["response"]

    def test_a_rule_the_logs_copy_had_cut_is_written_whole(self):
        suggestions = [rule(LONG), rule("npm test:*", "session")]
        d, claude, rid, logged = self.asked(suggestions)
        shown = logged["permission_suggestions"]
        self.assertIn("characters cut", shown[0]["rules"][0]["ruleContent"])
        self.assertNotEqual(shown[0], suggestions[0])
        # As a pane sends them: from the log's copy, as they stand there.
        answer = self.answered(d, claude, rid, {"behavior": "allow", "updatedPermissions": shown})
        self.same(answer, {"behavior": "allow", "updatedPermissions": suggestions})
        self.assertNotIn("characters cut", json.dumps(answer, ensure_ascii=False))
        self.same((d.suggested, d.asked), ({}, {}))

    def test_the_cut_rule_alone_or_behind_another_and_in_any_order(self):
        suggestions = [rule("npm test:*", "session"), rule(LONG), rule(LONG[::-1], "userSettings")]
        for picks in ([1], [2, 1], [2, 0], [1, 0, 2]):
            d, claude, rid, logged = self.asked(suggestions)
            shown = logged["permission_suggestions"]
            answer = self.answered(d, claude, rid, {"behavior": "allow", "updatedPermissions": [shown[i] for i in picks]})
            self.same(answer["updatedPermissions"], [suggestions[i] for i in picks], picks)

    def test_a_list_of_rules_cut_to_its_ends_goes_whole(self):
        # (A line over a megabyte is written with its long lists cut to their ends.)
        many = {"type": "addRules", "behavior": "allow", "destination": "session",
                "rules": [{"toolName": "Bash", "ruleContent": "run %d %s" % (n, "x" * 2000)} for n in range(700)]}
        d, claude, rid, logged = self.asked([many])
        shown = logged["permission_suggestions"]
        self.assertTrue(bridge.items_cut(shown[0]["rules"]))
        self.assertLess(len(shown[0]["rules"]), 700)
        answer = self.answered(d, claude, rid, {"behavior": "allow", "updatedPermissions": shown})
        self.same(answer["updatedPermissions"], [many])

    def test_the_line_says_that_the_rules_are_kept_and_only_then(self):
        d, _claude, _rid, logged = self.asked([rule("a")])
        self.assertIs(logged["suggestions_kept"], True)
        self.same(list(logged)[-1], "suggestions_kept")
        # No suggestions, none kept, and the word is not there: Claude Code's own is not taken either.
        for suggestions, more in ((None, {}), (None, {"suggestions_kept": True}), ("addRules", {"suggestions_kept": True})):
            d, _claude, rid, logged = self.asked(suggestions, **more)
            self.assertNotIn("suggestions_kept", logged, (suggestions, more))
            self.assertNotIn(rid, d.suggested)
        # (An empty list is a list: nothing to keep, and nothing a pane offers.)
        d, _claude, rid, logged = self.asked([])
        self.same((logged["suggestions_kept"], d.suggested[rid]), (True, []))

    def test_what_was_asked_goes_to_claude_code_as_it_was_asked(self):
        # (The word is in the log's line alone: nothing of the request is changed for
        # the daemon's own use.)
        suggestions = [rule(LONG)]
        d, _claude, rid, _logged = self.asked(suggestions)
        self.same(d.suggested[rid], suggestions)
        self.same(d.asked[rid], {"command": "echo one"})

    def test_a_rule_that_holds_a_cut_and_is_no_copy_of_one_that_was_asked_is_not_sent(self):
        suggestions = [rule(LONG), rule("npm test:*", "session")]
        cut = bridge.shrink(LONG)
        for what, given, sent in (
                ("another place", [dict(rule(cut), destination="userSettings")], None),
                ("another tool", [rule(cut, tool="Read")], None),
                ("one letter of its end changed", [rule(cut[:-1] + "!")], None),
                ("a count that is not what lies between", [rule(cut.replace("[12005 characters", "[12006 characters"))], None),
                ("the halves of another rule", [rule(bridge.shrink(LONG[::-1]))], None),
                ("a deny rule with the same words", [dict(rule(cut), behavior="deny")], None),
                ("…beside a whole one, which goes", [rule(cut, tool="Read"), suggestions[1]], [suggestions[1]]),
                ("the same cut rule twice: once", [rule(cut), rule(cut)], [suggestions[0]]),
                ("a list with the item of a cut", [dict(rule("x"), rules=[{"toolName": "Bash"}, "… [3 items cut] …", {"toolName": "Read"}])], None),
                ("no rule at all, with the words", ["a\n… [5 characters cut] …\nb", 7, None], [7, None])):
            d, claude, rid, _logged = self.asked(suggestions)
            answer = self.answered(d, claude, rid, {"behavior": "allow", "updatedPermissions": given})
            self.same(answer.get("updatedPermissions"), sent, what)
            self.same(answer["behavior"], "allow", what)
            self.assertNotIn("cut] …", json.dumps(answer, ensure_ascii=False), what)

    def test_what_the_pane_made_itself_and_what_is_whole_goes_as_it_was_given(self):
        quotes = rule('echo "… [4321 characters cut] …"')  # (a rule that quotes the cut's words is whole)
        suggestions = [rule("npm test:*", "session"), quotes]
        for given in ([ACCEPT], [suggestions[0]], [quotes, ACCEPT], [], [rule("not one that was asked")]):
            d, claude, rid, _logged = self.asked(suggestions)
            answer = self.answered(d, claude, rid, {"behavior": "allow", "updatedPermissions": given})
            self.same(answer, {"behavior": "allow", "updatedPermissions": given}, given)
        # With no suggestion asked at all (a plan's "accept edits"), and where it is no list.
        d, claude, rid, _logged = self.asked(None)
        self.same(self.answered(d, claude, rid, {"behavior": "allow", "updatedPermissions": [ACCEPT]})["updatedPermissions"], [ACCEPT])
        d, claude, rid, _logged = self.asked([rule(LONG)])
        self.same(self.answered(d, claude, rid, {"behavior": "allow", "updatedPermissions": "all"})["updatedPermissions"], "all")
        # A rule that is the words of another's copy is itself where it was asked as
        # it stands: one of each then, the one asked so first.
        twin = rule(bridge.shrink(LONG))
        self.same(bridge.rules_whole([twin], [rule(LONG), twin]), [twin])
        self.same(bridge.rules_whole([twin, twin], [rule(LONG), twin]), [twin, rule(LONG)])
        self.same(bridge.rules_whole([twin, twin, twin], [rule(LONG), twin]), [twin, rule(LONG)])
        self.same(bridge.rules_whole([twin], [rule(LONG)]), [rule(LONG)])
        self.same(bridge.rules_whole([twin], []), [])

    def test_half_a_letter_in_a_rule_goes_back_as_it_was_asked(self):
        # (The log's copy has the replacement character there: see bridge.sound.)
        broken = rule("echo \ud83d")
        d, claude, rid, logged = self.asked([broken])
        shown = logged["permission_suggestions"]
        self.same(shown[0]["rules"][0]["ruleContent"], "echo \ufffd")
        self.same(self.answered(d, claude, rid, {"behavior": "allow", "updatedPermissions": shown})["updatedPermissions"], [broken])

    def test_an_answer_that_was_not_taken_keeps_what_was_suggested_for_the_next(self):
        suggestions = [rule(LONG)]
        d, claude, rid, logged = self.asked(suggestions)
        with mock.patch.object(d, "write", side_effect=bridge.Stuck("in the way")):
            with self.assertRaises(bridge.Stuck):
                d.op_respond({"request_id": rid, "response": {"behavior": "allow", "updatedPermissions": logged["permission_suggestions"]}})
        self.assertIn(rid, d.suggested)
        answer = self.answered(d, claude, rid, {"behavior": "allow", "updatedPermissions": logged["permission_suggestions"]})
        self.same(answer["updatedPermissions"], suggestions)
        # Taken back by Claude Code: gone with the question.
        d, claude, rid, _logged = self.asked(suggestions)
        claude.says({"type": "control_cancel_request", "request_id": rid})
        self.assertTrue(tb.until(lambda: rid not in d.pending))
        self.assertNotIn(rid, d.suggested)

    def test_the_copy_of_a_value_is_told_to_the_letter(self):
        for limit in (bridge.BIG, bridge.STRING_KEEPS):
            self.assertTrue(bridge.copy_of(bridge.shrink(LONG, None, limit), LONG), limit)
        self.assertTrue(bridge.copy_of("short", "short"))
        self.assertFalse(bridge.copy_of("short", "shorter"))
        self.assertFalse(bridge.copy_of(bridge.shrink(LONG), LONG + "x"))
        self.assertFalse(bridge.copy_of(bridge.shrink(LONG), "x" + LONG[1:]))
        whole = list(range(500))
        for keep in bridge.LIST_KEEPS:
            self.assertTrue(bridge.copy_of(bridge.lists_cut(whole, keep), whole), keep)
            self.assertFalse(bridge.copy_of(bridge.lists_cut(whole, keep), whole + [1]), keep)
            self.assertFalse(bridge.copy_of(bridge.lists_cut(whole, keep), whole[:-1] + [0]), keep)
        self.assertFalse(bridge.copy_of(["… [3 items cut] …"], [1, 2, 3]))
        self.assertFalse(bridge.copy_of({"a": 1}, {"a": 1, "b": 2}))
        self.assertFalse(bridge.copy_of({"a": True}, {"a": 1}))
        self.assertTrue(bridge.copy_of({"a": [1, {"b": bridge.shrink(LONG)}]}, {"a": [1, {"b": LONG}]}))
        # A text of many cuts' words, and a value nested deeper than python walks: an answer, soon.
        marks = "\n… [5 characters cut] …\n" * 20000
        began = time.time()
        self.assertFalse(bridge.copy_of(marks, LONG))
        # (No rule: not sent. What stands beside it is judged as ever.)
        deep = rule("x")
        for _ in range(100000):
            deep = [deep]
        cut = rule(bridge.shrink(LONG))
        self.same(bridge.rules_whole([deep, rule("a"), cut, ACCEPT], [rule("a"), rule(LONG)]), [rule("a"), rule(LONG), ACCEPT])
        self.same(bridge.rules_whole([cut], [deep, rule(LONG)]), [rule(LONG)])
        self.assertLess(time.time() - began, 5)


if __name__ == "__main__":
    unittest.main()
