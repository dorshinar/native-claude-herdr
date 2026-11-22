"""17D1, 17D2, 17B1: the daemon and a workflow's end, its lists in memory, its long lists.

17D1. The message that tells Claude a workflow's end is in the session's file 77 ms after
the news (seen live), and the daemon's watcher slept out the second it was in the middle
of before it looked: the line reached the log after 0.13 to 0.98 s, inside Claude's
answer. The news now wakes the watcher. Held here on the real `watch_file` with the
daemon's clock in the test's hand (`WatchClock`): its naps are counted, not timed.

17D2. The daemon remembered the last list of eight workflows: nine that spoke in turn
each found theirs forgotten, and every list went into the log whole (9 runs of 60
agents: 24.6 MB against 1.2 MB for 8). Remembered now by their rows: the lists of the
last eight that spoke whatever their length, and of more while all of them together
have no more than ROWS_KNOWN rows; the oldest forgotten first, the one that speaks never.
A list goes with its task's end, however it ended, and with its Claude Code's.
Run: timeout 300 python3 -m unittest discover -s test -p 'test_d17.py' -v
"""
import json
import os
import threading
import time
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's;
# the real run (its lines, its session's file) is test_wf16's.
import test_bridge as tb
import test_d16 as t16
import test_wf16 as wf

bridge = tb.bridge


class WatchClock:
    """The daemon's clock and its watcher's naps, in the test's hand: bridge's `time` for
    the thread of the test and for the watcher (every other thread has the real one),
    and the word the watcher waits on (`look`, in place of the daemon's Event).

    The time stands still. `advance` moves it, and stops at the end of each nap of the
    watcher on its way until the watcher has looked and naps again: so what the watcher
    did by a given time is the same at every run, whatever the machine does meanwhile.
    A nap ends when its time has come; one taken on the word (`look.wait`) also when the
    word is said, a plain `time.sleep` only by its time (as the watcher slept before
    17D1: the same clock shows that the line then came late)."""

    class Word:
        def __init__(self, clock):
            self.clock = clock

        def set(self):
            with self.clock.turn:
                self.clock.said = True
                self.clock.turn.notify_all()

        def clear(self):
            with self.clock.turn:
                self.clock.said = False

        def is_set(self):
            return self.clock.said

        def wait(self, timeout=None):
            return self.clock.nap(timeout, True)

    def __init__(self, d):
        self.turn = threading.Condition()
        self.now = time.time()
        self.test = threading.current_thread()
        self.watcher = threading.Thread(target=d.watch_file, daemon=True, name="d17-watcher")
        self.until = None  # while the watcher naps: when the nap ends
        self.woken = False  # …and whether the word ends it too
        self.said = False  # the word
        self.over = False  # the test is over: no nap holds the watcher any more
        self.naps = []  # every nap the watcher began: (when, how long)
        self.look = self.Word(self)

    def time(self):
        return self.now if threading.current_thread() in (self.test, self.watcher) else time.time()

    def sleep(self, seconds):
        me = threading.current_thread()
        if me is self.watcher:
            self.nap(seconds, False)
        elif me is self.test:
            self.advance(seconds)
        else:
            time.sleep(seconds)

    def __getattr__(self, name):
        return getattr(time, name)

    def nap(self, seconds, woken):
        with self.turn:
            self.naps.append((self.now, seconds))
            self.until, self.woken = self.now + seconds, woken
            self.turn.notify_all()
            while not self.over and self.now < self.until and not (woken and self.said):
                self.turn.wait()
            self.until = None
            return self.said

    def naps_on(self):
        """Whether the watcher is in a nap that nothing ends yet (or is gone); with `turn` held."""
        return not self.watcher.is_alive() or (self.until is not None and self.now < self.until and not (self.woken and self.said))

    def settle(self):
        """Waits until the watcher has done what the time and the word let it do, and naps
        (with `turn` held). The limit is for a watcher that hangs, not for a slow one."""
        limit = time.time() + 20
        while not self.naps_on():
            if time.time() > limit:
                raise AssertionError("the watcher did not come back to a nap")
            self.turn.wait(0.05)

    def settled(self):
        with self.turn:
            self.settle()

    def start(self):
        self.watcher.start()
        with self.turn:
            while self.until is None:
                self.turn.wait(0.05)

    def advance(self, seconds):
        with self.turn:
            end = self.now + seconds
            while True:
                self.settle()
                if not self.watcher.is_alive() or self.until > end:
                    self.now = end
                    return
                self.now = self.until
                self.turn.notify_all()

    def stop(self):
        with self.turn:
            self.over = True
            self.turn.notify_all()


class TheNewsWakesTheWatcher(unittest.TestCase):
    """17D1: the real `watch_file` on a thread, by the daemon's own clock."""

    def watched(self, slot):
        """A daemon on the real run's conversation, its watcher started and at its file's
        end, in the middle of a second-long nap: (daemon, session's folder, clock)."""
        d, folder = wf.a_session(slot, wf.ANSWERED, resume=True)
        clock = WatchClock(d)
        d.look = clock.look
        patch = mock.patch.object(bridge, "time", clock)
        patch.start()

        def over():
            d.stopping = True
            clock.stop()
            clock.watcher.join(5)
            patch.stop()

        self.addCleanup(over)
        clock.start()
        wf.run_live(d, [line for line in wf.LIVE if line.get("subtype") != "task_notification"])
        clock.advance(2 * bridge.FILE_NAP)  # (it has found the file, and is at its end)
        clock.advance(0.4 * bridge.FILE_NAP)
        self.assertEqual(clock.naps[-1], (clock.now - 0.4 * bridge.FILE_NAP, bridge.FILE_NAP), "in the middle of a long nap")
        return d, folder, clock

    def from_file(self, d):
        return [e["d"]["uuid"] for e in tb.log_of(d) if e["d"].get("from_file")]

    def news(self, d, **more):
        for line in wf.LIVE:
            if line.get("subtype") == "task_notification":
                d.on_message(dict(json.loads(json.dumps(line)), **more))

    def test_the_line_of_the_end_is_in_the_log_within_the_short_naps(self):
        d, folder, clock = self.watched("d17a")
        began = len(clock.naps)
        at = clock.now
        self.news(d)
        clock.settled()
        # The message is in the file 77 ms later, as seen live.
        clock.advance(0.077)
        self.assertEqual(self.from_file(d), [])
        with open(folder + ".jsonl", "a") as f:
            f.write(json.dumps(wf.NEWS) + "\n")
        # Looked for every hundredth of a second from there: when the log has the line.
        took = None
        for _ in range(200):
            if self.from_file(d):
                took = clock.now - at
                break
            clock.advance(0.01)
        self.assertEqual(self.from_file(d), [wf.NEWS["uuid"]])
        # Within one short nap of the file's having it: not at the end of the second
        # that was under way (0.6 s after the news, here).
        self.assertLessEqual(took, 0.077 + bridge.NEWS_NAP + 1e-6, "the line came %.3f s after the news" % took)
        # The news set off one look, and short naps from there: nothing that spins.
        since = clock.naps[began:]
        self.assertEqual(since[0], (at, bridge.NEWS_NAP))
        self.assertEqual(len([nap for nap in since if nap[0] == at]), 1)
        # Short for the two seconds after the news, then a second again; never shorter.
        clock.advance(bridge.NEWS_SOON + 3 * bridge.FILE_NAP)
        since = [seconds for _, seconds in clock.naps[began:]]
        short = [seconds for seconds in since if seconds != bridge.FILE_NAP]
        self.assertEqual(set(short), {bridge.NEWS_NAP})
        self.assertEqual(since[:len(short)], short)
        self.assertTrue(19 <= len(short) <= 21, len(short))
        self.assertGreaterEqual(len(since) - len(short), 2)
        self.assertGreaterEqual(min(seconds for _, seconds in clock.naps), bridge.NEWS_NAP)

    def test_only_the_end_of_a_workflow_wakes_it(self):
        d, folder, clock = self.watched("d17b")
        began = len(clock.naps)
        # The end of a command or of an agent, a task with no id: the nap goes on.
        for task in ("some-command", None, 7):
            self.news(d, task_id=task)
            clock.settled()
        self.assertEqual(len(clock.naps), began)
        self.assertFalse(clock.look.is_set())
        # A workflow's, however it ended.
        for n, status in enumerate(("failed", "stopped", "killed")):
            self.news(d, status=status)
            clock.settled()
            self.assertEqual(len(clock.naps), began + n + 1, status)
            self.assertEqual(clock.naps[-1], (clock.now, bridge.NEWS_NAP))

    def test_the_watcher_ends_within_a_nap_of_the_daemons_stop(self):
        d, folder, clock = self.watched("d17c")
        d.stopping = True
        clock.advance(bridge.FILE_NAP)  # (the 0.6 s left of its nap, and no nap after it)
        clock.watcher.join(5)
        self.assertFalse(clock.watcher.is_alive())
        self.assertEqual(clock.naps[-1][0] + clock.naps[-1][1], clock.now - 0.4 * bridge.FILE_NAP)


class TheListsRemembered(unittest.TestCase):
    """17D2: `Daemon.lists`, bounded by rows; forgotten at every end."""

    ENDS = ("completed", "failed", "stopped", "killed")

    def in_turn(self, slot, count, agents=60):
        """So many runs at once through a real daemon, each saying its next word in turn:
        (daemon, what the log grew by, {task: its last list})."""
        d, _ = wf.a_session(slot, wf.ANSWERED)
        before = os.path.getsize(d.log.path)
        last = {}
        for group in zip(*[t16.a_run(agents, task="wrun%05d" % n) for n in range(count)]):
            for msg in group:
                if "workflow_progress" in msg:
                    last[msg["task_id"]] = json.loads(json.dumps(msg["workflow_progress"]))
                d.on_message(msg)
        return d, os.path.getsize(d.log.path) - before, last

    def test_twelve_runs_in_turn_put_under_two_megabytes_into_the_log(self):
        d, grew, last = self.in_turn("d17d", 12)
        self.assertLess(grew, 2 * 1024 * 1024, "%.2f MB" % (grew / 1e6))
        lines = [line for line in t16.log_lines(d) if b'"subtype":"task_progress"' in line]
        # One whole list of each run, its first; a pane that read every line holds each one's last.
        self.assertEqual(len([line for line in lines if t16.has_list(line)]), 12)
        self.assertEqual(len(last), 12)
        self.assertEqual(t16.lists_held(lines), last)
        self.assertEqual(sorted(d.lists), sorted(last))
        # They end, each in another way: no list is left in memory.
        for n, task in enumerate(sorted(last)):
            d.on_message({"type": "system", "subtype": "task_notification", "task_id": task, "status": self.ENDS[n % 4]})
            self.assertNotIn(task, d.lists, self.ENDS[n % 4])
        self.assertEqual(d.lists, {})

    def test_the_bound_is_in_rows_and_the_last_eight_stay_whatever_their_length(self):
        self.assertEqual((bridge.LISTS_KNOWN, bridge.ROWS_KNOWN), (8, 20000))
        rows = lambda n: [t16.P(1)] + [t16.A(i) for i in range(1, n)]  # noqa: E731
        told = lambda d, task, n: t16.written(d, t16.progress(rows(n), task))  # noqa: E731
        whole = lambda out: "workflow_progress" in out  # noqa: E731
        d = t16.a_daemon_of_ones_own()
        # (A list counts one more than its rows: 31 each.)
        with mock.patch.object(bridge, "ROWS_KNOWN", 100), mock.patch.object(bridge, "LISTS_KNOWN", 2):
            for task in ("t0", "t1", "t2"):
                self.assertTrue(whole(told(d, task, 30)))
            self.assertEqual(list(d.lists), ["t0", "t1", "t2"])
            # One more is more than the bound: the one that spoke longest ago goes.
            told(d, "t3", 30)
            self.assertEqual(list(d.lists), ["t1", "t2", "t3"])
            # By when each last spoke, not by when it began.
            self.assertFalse(whole(told(d, "t1", 31)))
            told(d, "t4", 28)
            self.assertEqual(list(d.lists), ["t3", "t1", "t4"])
            self.assertTrue(whole(told(d, "t2", 31)))
            self.assertEqual(list(d.lists), ["t1", "t4", "t2"])
            # A list longer than the whole bound: it is remembered, and the one before it
            # (the last two whatever their length), and nothing else.
            self.assertTrue(whole(told(d, "long", 500)))
            self.assertEqual(list(d.lists), ["t2", "long"])
            self.assertEqual(told(d, "long", 501).get("workflow_progress_delta"), [t16.A(500)])
            self.assertEqual(told(d, "t2", 32).get("workflow_progress_delta"), [t16.A(31)])
            # Lists without a row are bounded too.
            for n in range(300):
                t16.written(d, t16.progress([], "none%d" % n))
            self.assertLessEqual(len(d.lists), 100)
        # As it is: nine in turn, and three hundred, each told by its rows.
        d = t16.a_daemon_of_ones_own()
        for count in (9, 300):
            for task in range(count):
                told(d, "w%d" % task, 60)
            self.assertEqual([whole(told(d, "w%d" % task, 61)) for task in range(count)], [False] * count, count)
        # Past the bound in rows (300 lists of 61 rows and 34 of 60 count 20,674): the
        # eleven that spoke longest ago go, and the oldest's next is whole again.
        for task in range(300, 334):
            told(d, "w%d" % task, 60)
        self.assertEqual(list(d.lists)[0], "w11")
        self.assertEqual(len(d.lists), 323)
        self.assertTrue(whole(told(d, "w0", 62)))
        self.assertFalse(whole(told(d, "w333", 61)))

    def test_a_claude_codes_end_forgets_the_lists_of_its_workflows(self):
        d, _ = wf.a_session("d17e", wf.ANSWERED)
        for msg in list(t16.a_run(12))[:8]:
            d.on_message(msg)
        self.assertEqual(list(d.lists), ["w8x2krw8j"])
        # One of another Claude Code's (a daemon knows of none, in fact): not this end's.
        other = object()
        d.lists["elsewhere"] = ((d.log.overs, other), [], [])
        d.started[-1].end(0)
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        self.assertEqual(list(d.lists), ["elsewhere"])
        # A reset is such an end: the Claude Code before is ended, and its reader with it.
        d, _ = wf.a_session("d17f", wf.ANSWERED)
        for msg in list(t16.a_run(12))[:8]:
            d.on_message(msg)
        first = d.proc
        self.assertEqual([had[0][1] for had in d.lists.values()], [first])
        self.assertTrue(d.start_over(None))
        self.assertIsNot(d.proc, first)
        self.assertEqual(d.lists, {})


if __name__ == "__main__":
    unittest.main()
