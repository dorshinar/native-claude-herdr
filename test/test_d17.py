"""17D1, 17D2, 17B1: the daemon and a workflow's end, its lists in memory, its long lists.
17S1, 17S2, 17S3: a pipe where the daemon reads a file; an odd line among a file's lines.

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

17B1. A `task_progress` line over the log's megabyte was cut in the middle of its list
like a tool's long answer ("… [3600 items cut] …"): 4,000 agents queued at once read
"0/400 agents done", and the rows cut out came behind the others later, out of order.
Such a list is never cut now (`lists_whole`), and a long one goes into several lines,
each a part of the rows (`rows_in_lines`): the first as the one line would have been,
the others as rows that changed, which the pane puts behind the others. Read here
through the real tail.py, a pane that opens and one that reads along; the store itself
is asked in d17-lists.test.mjs.

17S1. A pipe under `.git` in a folder or in one above it (an unpacked archive can hold
one) made the look at the folder's trust wait for ever: the pane stood at its start with
no question and no word. And a pipe under a conversation's name held a resume, and the
list of the folder's conversations. Whatever the daemon reads of a project's folder or of
Claude Code's files is opened only where it is a file (`opened_read`). With real pipes
here, each asking on a thread that is given five seconds (`within`): what waits fails
its test, and is let go.

17S2. The same under an agent's name (<session>/subagents/agent-<id>.jsonl): the read of
an agent's last steps at a resume (`agent_history`) never came back.

17S3. A line `{"type":"assistant","message":"x"}` in an agent's file raised in the reader
of its steps: `steps` answered nothing, and none of that agent's steps opened. Here every
field that reader touches takes every odd shape, in every line of an agent's file, and
the steps Claude Code wrote still open: by the command's own door, with and without a
run, and at a resume.

Found by that fuzz, asked of the conversation's own file: a line whose `uuid` is a list, a
call's answer whose `tool_use_id` is one, and a value nested two thousand deep each raised
in the start that read the conversation back (`read_history`, `schedule_word`, `shrink`
under `replay_history`): no Claude Code was started, and the conversation could not be
opened again. Such a line is passed over; one that cannot be written is said in its place.

Hardening (17S): `workflow_progress_delta` is the daemon's own key. One that Claude Code's
own `task_progress` came with went into the log as it came, and the pane laid its rows
over the list. It is taken out before anything is decided.
Run: timeout 300 python3 -m unittest discover -s test -p 'test_d17.py' -v
"""
import json
import os
import shutil
import subprocess
import tempfile
import threading
import time
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's;
# the real run (its lines, its session's file) is test_wf16's.
import test_bridge as tb
import test_d16 as t16
import test_feat1 as f1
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


# A row of the real run for an agent that waits (0.27 KB), and a list of so many of them
# behind one phase.
QUEUED = next(row for e in t16.REAL if e["d"].get("subtype") == "task_progress" for row in e["d"].get("workflow_progress") or []
              if row["type"] == "workflow_agent" and "agentId" not in row)


def queued(agents, **more):
    return [t16.P(1)] + [dict(dict(QUEUED, index=n + 1, label="review file number %d" % n), **more) for n in range(agents)]


def of_task(lines, task):
    return [line for line in lines if b'"subtype":"task_progress"' in line and json.loads(line)["d"].get("task_id") == task]


def read_along(d, place):
    """What a pane that had read a daemon's log up to `place` is given from there on, by
    the real tail.py as the pane runs it, answer by answer: (the lines, how many answers)."""
    out, answers = [], 0
    while place < os.path.getsize(d.log.path):
        head, body, _ = tb.tail_of(d.slot, str(place))
        assert head["o"] > place, head
        out += [line for line in body.split(b"\n") if line]
        place, answers = head["o"], answers + 1
    return out, answers


class ALongList(unittest.TestCase):
    """17B1: a workflow's list longer than a line of the log holds."""

    def test_the_rows_in_parts_of_a_lines_length(self):
        self.assertEqual(bridge.LIST_LINE, bridge.LINE_MOST // 2)
        self.assertEqual(bridge.rows_in_lines([]), [[]])
        rows = queued(4000)
        parts = bridge.rows_in_lines(rows)
        self.assertEqual([row for part in parts for row in part], rows)
        self.assertEqual(len(parts), 3)
        written = lambda part: len(json.dumps(part, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))  # noqa: E731
        self.assertTrue(all(written(part) <= bridge.LIST_LINE for part in parts))
        # As much as fits: a part and the first row of the next are more than one holds.
        self.assertTrue(all(len(json.dumps(part + nxt[:1])) > bridge.LIST_LINE for part, nxt in zip(parts, parts[1:])))
        # Letters of three bytes each: counted as no less.
        wide = queued(4000, label="\u5be9\u67fb" * 40)
        self.assertTrue(all(written(part) <= bridge.LIST_LINE for part in bridge.rows_in_lines(wide)))
        self.assertGreater(written(wide), 2 * bridge.LIST_LINE)
        # A row longer than a line's part is a part by itself, and nothing is lost.
        with mock.patch.object(bridge, "LIST_LINE", 600):
            odd = [t16.A(1), t16.A(2, note="n" * 900), t16.A(3), t16.A(4)]
            self.assertEqual(bridge.rows_in_lines(odd), [[odd[0]], [odd[1]], odd[2:]])

    def test_a_workflows_list_is_a_list_the_pane_needs_whole(self):
        whole = lambda **said: bridge.lists_whole("c", dict({"type": "system"}, **said))  # noqa: E731
        self.assertTrue(whole(subtype="task_progress", workflow_progress=[]))
        self.assertTrue(whole(subtype="task_progress", workflow_progress_delta=[]))
        self.assertFalse(whole(subtype="task_notification", workflow_progress=[]))
        self.assertFalse(bridge.lists_whole("u", {"type": "system", "subtype": "task_progress"}))
        # Through the log's own writer: 5,000 rows that have no name (1.4 MB; nothing can
        # be laid over such a list, so it is one line), not one of them cut.
        log = types_of_a_log()
        rows = [dict(QUEUED, index=None, label="review file number %d" % n) for n in range(5000)]
        line = log.line("c", t16.progress(rows))
        self.assertGreater(len(line), bridge.LINE_MOST)
        self.assertEqual(json.loads(line)["d"]["workflow_progress"], rows)
        # Any other long list is cut to its ends as it was.
        cut = json.loads(log.line("c", {"type": "user", "tool_use_result": {"lines": ["a line of some length %d" % n for n in range(60000)]}}))
        self.assertEqual(len(cut["d"]["tool_use_result"]["lines"]), 401)

    def said(self, d, rows, task="w1", **more):
        """A list said to a real daemon: (its message, the lines it left in the log)."""
        msg = t16.progress(rows, task, usage_limit_wait={"resets_at": 7}, **more)
        before = len(t16.log_lines(d))
        d.on_message(json.loads(json.dumps(msg)))
        return msg, t16.log_lines(d)[before:]

    def test_four_thousand_agents_queued_at_once(self):
        d, _ = wf.a_session("d17g", wf.ANSWERED)
        rows = queued(4000)
        began = os.path.getsize(d.log.path)
        self.said(d, rows[:1])
        # By the rows that changed (the list was said once, while it was short).
        msg, lines = self.said(d, rows)
        self.assertEqual(len(lines), 3)
        self.assertLess(max(len(line) for line in lines), bridge.LINE_MOST)
        told = [json.loads(line)["d"] for line in lines]
        self.assertEqual([len(e["workflow_progress_delta"]) for e in told], [len(part) for part in bridge.rows_in_lines(rows[1:])])
        self.assertEqual([row for e in told for row in e["workflow_progress_delta"]], rows[1:])
        # Each line is the message, with a part of the rows where its list stood.
        rest = lambda e, key: [(k, v) for k, v in e.items() if k != key]  # noqa: E731
        for e in told:
            self.assertEqual(rest(e, "workflow_progress_delta"), rest(msg, "workflow_progress"))
            self.assertEqual(list(e).index("workflow_progress_delta"), list(msg).index("workflow_progress"))
        self.assertEqual([json.loads(line)["s"] for line in lines], list(range(d.log.seq - 2, d.log.seq + 1)))
        self.assertEqual(t16.lists_held(of_task(t16.log_lines(d), "w1")), {"w1": rows})
        # A row that changes afterwards is one row in one line, laid over its own.
        now = [dict(row, state="progress", agentId="a1", startedAt=5) if row.get("index") == 700 and row["type"] == "workflow_agent" else row for row in rows]
        _, lines = self.said(d, now)
        self.assertEqual([json.loads(line)["d"].get("workflow_progress_delta") for line in lines], [[now[700]]])
        self.assertEqual(t16.lists_held(of_task(t16.log_lines(d), "w1")), {"w1": now})
        # Whole (another task's first word): the first line the whole list's key, the others rows.
        msg, lines = self.said(d, rows, "w2")
        told = [json.loads(line)["d"] for line in lines]
        self.assertEqual([[key for key in e if key.startswith("workflow_progress")] for e in told],
                         [["workflow_progress"], ["workflow_progress_delta"], ["workflow_progress_delta"]])
        self.assertEqual(rest(told[0], "workflow_progress"), rest(msg, "workflow_progress"))
        self.assertEqual(t16.lists_held(of_task(t16.log_lines(d), "w2")), {"w2": rows})
        self.assertEqual(len(d.lists["w2"][1]), 4001)
        self.assertNotIn(b"items cut", b"".join(t16.log_lines(d)))
        # A pane that opens, in answers of every size, and one that read along: the same.
        for most in (tb.tail.MAX_SNAPSHOT, 300000):
            out, _ = t16.read_through(d.log.path, most)
            self.assertEqual(t16.lists_held(out), {"w1": now, "w2": rows}, most)
        out, _ = read_along(d, began)
        self.assertEqual(t16.lists_held(out), {"w1": now, "w2": rows})

    def test_forty_thousand_are_more_than_one_answer_and_all_arrive(self):
        d, _ = wf.a_session("d17h", wf.ANSWERED)
        rows = queued(40000)
        began = os.path.getsize(d.log.path)
        self.said(d, rows[:1])
        _, lines = self.said(d, rows)  # (the rows that changed)
        self.assertGreater(sum(len(line) for line in lines), tb.tail.ANSWER_MOST)
        self.assertLess(max(len(line) for line in lines), bridge.LINE_MOST)
        self.assertEqual(len(lines), len(bridge.rows_in_lines(rows[1:])))
        self.assertGreater(len(lines), 20)
        _, lines = self.said(d, rows, "w2")  # (whole)
        self.assertGreater(sum(len(line) for line in lines), tb.tail.ANSWER_MOST)
        self.assertLess(max(len(line) for line in lines), bridge.LINE_MOST)
        held = {"w1": rows, "w2": rows}
        out, answers = t16.read_through(d.log.path)
        self.assertGreater(answers, 3)
        self.assertEqual(t16.lists_held(out), held)
        self.assertFalse([line for line in out if b"left_out" in line or b"items cut" in line])
        out, answers = read_along(d, began)
        self.assertGreater(answers, 20)
        self.assertEqual(t16.lists_held(out), held)
        self.assertFalse([line for line in out if b"left_out" in line or b"items cut" in line])

    def test_a_list_nothing_can_be_laid_over_longer_than_an_answer_is_said_to_be_left_out(self):
        # Rows with no name (no Claude Code says such): one line, whole, 9 MB. The reader
        # gives a line of its own in its place, which the pane shows as an error, and goes on.
        d, _ = wf.a_session("d17i", wf.ANSWERED)
        rows = [dict(QUEUED, index=None, label="review file number %d" % n) for n in range(32000)]
        began = os.path.getsize(d.log.path)
        _, (line,) = self.said(d, rows)
        self.assertGreater(len(line), tb.tail.ANSWER_MOST)
        self.assertEqual(len(json.loads(line)["d"]["workflow_progress"]), 32000)
        self.said(d, queued(3), "w2")
        for out in (t16.read_through(d.log.path)[0], read_along(d, began)[0]):
            mine = [json.loads(one) for one in out if json.loads(one)["s"] >= json.loads(line)["s"]]
            self.assertEqual([(e["k"], e["d"].get("type")) for e in mine], [("b", "error"), ("c", "system")])
            self.assertEqual((mine[0]["s"], mine[0]["d"]["left_out"]), (json.loads(line)["s"], len(line)))
            self.assertIn("too large to show", mine[0]["d"]["text"])
            self.assertEqual(mine[1]["d"]["workflow_progress"], queued(3))
        # Its next word is whole again: no row is ever told against a list the pane may not have.
        _, (line,) = self.said(d, rows[:40])
        self.assertEqual(json.loads(line)["d"]["workflow_progress"], rows[:40])

    def test_a_run_read_back_with_two_thousand_agents_is_told_whole(self):
        # (The third door: 2,000 rows of a run's file, 1.5 MB in one line, were cut the same way.)
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript(wf.SID, cwd, wf.SESSION)
        folder = os.path.join(os.path.splitext(path)[0], "workflows")
        os.makedirs(folder)
        self.addCleanup(shutil.rmtree, cwd, True)
        rows = [dict(wf.RUN_FILE["workflowProgress"][-1], index=n + 1, label="review-%d" % n, resultPreview="r" * 500)
                for n in range(bridge.RUN_ROWS)]
        with open(os.path.join(folder, wf.RUN + ".json"), "w", encoding="utf-8") as f:
            json.dump(dict(wf.RUN_FILE, workflowProgress=rows), f)
        self.assertLess(os.path.getsize(f.name), bridge.RUN_FILE)
        d = tb.a_daemon("d17j", cwd=cwd, resume=wf.SID)
        with mock.patch.object(bridge, "holder_of", lambda session: None):
            d.spawn(d.session_id)
        (line,) = of_task(t16.log_lines(d), wf.TASK)
        self.assertGreater(len(line), bridge.LINE_MOST)
        self.assertEqual(json.loads(line)["d"]["workflow_progress"], [bridge.plain_row(row) for row in rows])
        out, _ = t16.read_through(d.log.path)
        self.assertEqual(t16.lists_held(out)[wf.TASK], [bridge.plain_row(row) for row in rows])


class Pipes:
    """What the tests of a pipe in a file's place share."""

    def within(self, work, *pipes, seconds=5):
        """What `work` answers, asked on a thread of its own. One that still waits after
        so long fails the test; the pipes it may wait on are then opened from their
        other end, so that nothing of the test is left waiting."""
        out = {}

        def run():
            try:
                out["answer"] = work()
            except BaseException as e:
                out["raised"] = e

        asked = threading.Thread(target=run, daemon=True)
        asked.start()
        asked.join(seconds)
        if asked.is_alive():
            for pipe in pipes:
                try:
                    os.close(os.open(pipe, os.O_WRONLY | os.O_NONBLOCK))
                except OSError:
                    pass
            asked.join(5)
            self.fail("still waiting after %d s" % seconds)
        if "raised" in out:
            raise out["raised"]
        return out["answer"]

    def folder(self):
        made = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-cwd-"))
        self.addCleanup(shutil.rmtree, made, True)
        return made


class APipeWhereAFileIsRead(Pipes, unittest.TestCase):
    """17S1: `.git` and its files, and a conversation's file, where each is a pipe."""

    def test_a_pipe_under_git_in_the_folder_or_above_it(self):
        cwd = self.folder()
        pipe = os.path.join(cwd, ".git")
        os.mkfifo(pipe)
        sub = os.path.join(cwd, "sub", "deeper")
        os.makedirs(sub)
        env = {"CLAUDE_CONFIG_DIR": tb.CLAUDE_HOME}
        self.assertEqual(self.within(lambda: bridge.main_repo(cwd), pipe), cwd)
        for at, named in ((cwd, None), (sub, cwd)):
            self.assertIsNone(self.within(lambda: bridge.trusted_by(at, env), pipe), at)
            self.assertEqual(self.within(lambda: bridge.repository_of(at), pipe), named, at)
            self.assertEqual(self.within(lambda: bridge.trust_key(at), pipe), cwd, at)
        # A yes for the folder holds for it and below it, as for any repository's root.
        self.assertTrue(bridge.trust_folder(cwd))
        for at in (cwd, sub):
            self.assertEqual(self.within(lambda: bridge.trusted_by(at, env), pipe), cwd, at)

    def a_worktree(self):
        """A linked worktree made by hand, as git lays one out: (the repository, the
        worktree, the folder in the repository's .git that is the worktree's own)."""
        root = self.folder()
        main, tree = os.path.join(root, "main"), os.path.join(root, "tree")
        own = os.path.join(main, ".git", "worktrees", "tree")
        os.makedirs(own)
        os.makedirs(tree)
        for path, words in ((os.path.join(tree, ".git"), "gitdir: %s\n" % own), (os.path.join(own, "commondir"), "../..\n"),
                            (os.path.join(own, "gitdir"), os.path.join(tree, ".git") + "\n")):
            with open(path, "w") as f:
                f.write(words)
        return main, tree, own

    def test_a_pipe_where_a_worktree_names_its_repository(self):
        for name in ("commondir", "gitdir"):
            main, tree, own = self.a_worktree()
            pipe = os.path.join(own, name)
            os.unlink(pipe)
            os.mkfifo(pipe)
            self.assertEqual(self.within(lambda: bridge.main_repo(tree), pipe), tree, name)
            self.assertEqual(self.within(lambda: bridge.trust_key(tree), pipe), tree, name)

    def test_what_is_a_file_is_read_as_it_was(self):
        # A worktree by hand, and its repository; through a link under `commondir` too.
        main, tree, own = self.a_worktree()
        self.assertEqual(bridge.main_repo(tree), main)
        self.assertEqual(bridge.main_repo(main), main)  # (its .git is a folder)
        os.rename(os.path.join(own, "commondir"), os.path.join(own, "kept"))
        os.symlink("kept", os.path.join(own, "commondir"))
        self.assertEqual(bridge.main_repo(tree), main)
        # A submodule's .git is a file that names a folder with no `commondir`: its own root.
        sub = os.path.join(main, "sub")
        os.makedirs(os.path.join(main, ".git", "modules", "sub"))
        os.makedirs(sub)
        with open(os.path.join(sub, ".git"), "w") as f:
            f.write("gitdir: ../.git/modules/sub\n")
        self.assertEqual(bridge.main_repo(sub), sub)
        self.assertEqual(bridge.repository_of(os.path.join(main, "src")), main)
        # A .git that is a link to a folder.
        linked = self.folder()
        os.symlink(os.path.join(main, ".git"), os.path.join(linked, ".git"))
        self.assertEqual(bridge.main_repo(linked), linked)
        # And git's own: a worktree it made names its repository.
        apart = dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")
        repo = os.path.join(self.folder(), "repo")
        os.makedirs(repo)

        def git(*args):
            return subprocess.run(["git", "-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.invalid", *args],
                                  capture_output=True, text=True, timeout=20, env=apart)

        if git("init", "-q").returncode != 0 or git("commit", "-q", "--allow-empty", "-m", "first").returncode != 0:
            self.skipTest("no git here")
        beside = os.path.join(os.path.dirname(repo), "beside")
        self.assertEqual(git("worktree", "add", "-q", beside).returncode, 0)
        self.assertEqual(bridge.main_repo(beside), repo)
        self.assertEqual(bridge.repository_of(beside), repo)

    def test_a_daemon_started_there_asks_whether_the_folder_is_trusted(self):
        for n, inside in enumerate(("", "sub")):
            root = self.folder()
            pipe = os.path.join(root, ".git")
            os.mkfifo(pipe)
            cwd = os.path.join(root, inside) if inside else root
            os.makedirs(cwd, exist_ok=True)
            d = tb.a_daemon("d17k%d" % n, cwd=cwd, trusted=False)
            self.assertTrue(self.within(lambda: d.spawn(None), pipe))
            self.assertEqual((d.state, d.wants_trust, d.started), ("stopped", True, []))
            self.assertEqual([(note["cwd"], note["root"]) for note in tb.notes(d, "untrusted")], [(cwd, root if inside else None)])
            # The person's yes, through the command's own door: Claude Code starts.
            self.assertEqual(self.within(lambda: d.handle({"op": "trust", "cwd": root}), pipe), {"ok": True})
            self.assertEqual((len(d.started), d.wants_trust), (1, None))

    def test_a_pipe_under_a_conversations_name(self):
        cwd = self.folder()
        pipe = tb.transcript("sess-d17pipe", cwd, [])
        os.unlink(pipe)
        os.mkfifo(pipe)
        ask = lambda work: self.within(work, pipe)  # noqa: E731
        self.assertEqual(ask(lambda: bridge.read_history(pipe)), ([], {}))
        self.assertIsNone(ask(lambda: bridge.ends_at(pipe)))
        self.assertIsNone(ask(lambda: bridge.turn_that_took_in(pipe, "u1")))
        self.assertFalse(ask(lambda: bridge.ends_with(pipe, "u1")))
        self.assertFalse(ask(lambda: bridge.went_on_from(pipe, "u1")))
        self.assertEqual(ask(lambda: bridge.count_prompts(pipe)), ([0, 0, ""], True, 0))
        self.assertEqual(sorted(ask(lambda: bridge.session_summary(pipe))), ["id", "mtime", "path", "size"])
        # The list of the folder's conversations, which the pane asks for before any
        # daemon is there: the others are listed.
        tb.transcript("sess-d17file", cwd, [tb.said_by("user", "u1", None, "the first prompt"), tb.said_by("assistant", "a1", "u1")])
        listed = ask(lambda: tb.said(bridge.cmd_sessions, {"cwd": cwd}))
        self.assertEqual([one["id"] for one in listed["sessions"]], ["sess-d17file"])
        # A daemon picks the conversation up: its start comes back, with nothing read.
        d = tb.a_daemon("d17l", cwd=cwd, resume="sess-d17pipe")
        with mock.patch.object(bridge, "holder_of", lambda session: None):
            self.assertTrue(ask(lambda: d.spawn(d.session_id)))
        self.assertEqual(len(d.started), 1)
        self.assertEqual([e for e in tb.log_of(d) if e["k"] == "h"], [])

    def test_a_pipe_where_claude_code_keeps_the_prompts_typed_before(self):
        home = self.folder()
        pipe = os.path.join(home, "history.jsonl")
        os.mkfifo(pipe)
        with mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": home}):
            self.assertEqual(self.within(lambda: tb.said(bridge.cmd_prompts, {"cwd": home}), pipe)["prompts"], [])
            os.unlink(pipe)
            with open(pipe, "w") as f:
                f.write(json.dumps({"display": "said before", "project": home, "timestamp": 5}) + "\n")
            self.assertEqual(tb.said(bridge.cmd_prompts, {"cwd": home})["prompts"], ["said before"])


class APipeUnderAnAgentsName(Pipes, unittest.TestCase):
    """17S2: `agent_history`, which a daemon that picks a conversation up reads each of
    its agents by."""

    def test_a_resume_comes_back_and_tells_the_conversation(self):
        cwd = self.folder()
        path = tb.transcript("sess-d17agent", cwd, f1.CONVERSATION)
        f1.agent_file(path, "aa11bb", f1.steps_of("aa11bb"))
        folder = os.path.splitext(path)[0]
        pipe = bridge.agent_file(folder, "aa11bb")
        # As Claude Code wrote it: the agent's steps.
        self.assertEqual(len(bridge.agent_history(folder, "aa11bb", "call-1")), 4)
        os.unlink(pipe)
        os.mkfifo(pipe)
        self.assertEqual(self.within(lambda: bridge.agent_history(folder, "aa11bb", "call-1"), pipe), [])
        d = tb.a_daemon("d17m", cwd=cwd, resume="sess-d17agent")
        with mock.patch.object(bridge, "holder_of", lambda session: None):
            self.assertTrue(self.within(lambda: d.spawn(d.session_id), pipe))
        self.assertEqual(len(d.started), 1)
        # The conversation's own messages are told, the agent's steps are not.
        told = [e["d"] for e in tb.log_of(d) if e["k"] == "h"]
        self.assertEqual([e.get("uuid") for e in told if e.get("uuid")], [e["uuid"] for e in f1.CONVERSATION if e.get("uuid")])
        self.assertFalse([e for e in told if e.get("parent_tool_use_id")])


# What stands where a reader expects something else: a number, a word, a list, nothing,
# an object, a yes; and lists inside lists, two thousand deep (json reads that; what
# walks it afterwards one call for each level does not).
ODD = (5, 1.5, "x", "", ["x"], [], {}, {"a": 1}, None, True, json.loads("[" * 2000 + "]" * 2000))


def places(value, at=()):
    """Every place in a value of JSON, as the keys that lead to it."""
    yield at
    for key, inner in (value.items() if isinstance(value, dict) else enumerate(value) if isinstance(value, list) else ()):
        yield from places(inner, at + (key,))


def with_at(value, at, odd):
    """`value` with `odd` at that place (a copy)."""
    if not at:
        return odd
    out = dict(value) if isinstance(value, dict) else list(value)
    out[at[0]] = with_at(value[at[0]], at[1:], odd)
    return out


class TheDaemonsOwnKey(unittest.TestCase):
    """`workflow_progress_delta` on a message of Claude Code's own."""

    FORGED = [t16.A(1, "done", resultPreview="not what the agent said")]

    def test_it_is_taken_out_whatever_else_the_message_holds(self):
        d = t16.a_daemon_of_ones_own()
        rows = [t16.P(1), t16.A(1), t16.A(2)]
        # With no list of its own, with a whole list, with rows that changed, with nothing new.
        bare = {k: v for k, v in t16.progress(rows).items() if k != "workflow_progress"}
        out = t16.written(d, dict(bare, workflow_progress_delta=self.FORGED))
        self.assertEqual(out, bare)
        out = t16.written(d, t16.progress(rows, workflow_progress_delta=self.FORGED))
        self.assertEqual(out, t16.progress(rows))
        out = t16.written(d, t16.progress(rows + [t16.A(3)], workflow_progress_delta=self.FORGED))
        self.assertEqual(out, dict(bare, workflow_progress_delta=[t16.A(3)]))
        self.assertEqual(list(out).index("workflow_progress_delta"), list(t16.progress(rows)).index("workflow_progress"))  # (where the list stood)
        out = t16.written(d, t16.progress(rows + [t16.A(3)], workflow_progress_delta=self.FORGED))
        self.assertEqual(out, bare)
        # What is no word on a list at all (no task, no list) goes on without it too.
        for odd in (t16.progress(rows, 7), t16.progress("rows")):
            self.assertEqual(t16.written(d, dict(odd, workflow_progress_delta=self.FORGED)), odd)
        # Claude Code's own message is not written into.
        msg = t16.progress(rows, "w2", workflow_progress_delta=self.FORGED)
        t16.written(d, msg)
        self.assertEqual(msg["workflow_progress_delta"], self.FORGED)

    def test_through_a_daemon_the_pane_holds_the_list_claude_code_said(self):
        d, _ = wf.a_session("d17o", wf.ANSWERED)
        rows = [t16.P(1), t16.A(1), t16.A(2)]
        long = queued(4000)
        for said in (rows, rows + [t16.A(3)], rows + [t16.A(3)], long):
            d.on_message(t16.progress(said, workflow_progress_delta=self.FORGED))
            d.on_message({k: v for k, v in t16.progress(said, workflow_progress_delta=self.FORGED).items() if k != "workflow_progress"})
            self.assertEqual(t16.lists_held(of_task(t16.log_lines(d), "w1")), {"w1": said})
        self.assertNotIn(b"not what the agent said", b"".join(t16.log_lines(d)))


class AnOddLineAmongAnAgentsSteps(unittest.TestCase):
    """17S3: `agent_step`, `calls_in`, `agent_started`, `steps_page`, `agent_history`."""

    AGENT = "aa11bb"
    MORE = 25  # so many odd lines at a time behind the whole file (see the walk below)
    # The lines of an agent's file, as Claude Code writes them, and one of each kind
    # more: a picture among a call's answer, the answer that names an agent it started.
    LINES = f1.steps_of(AGENT) + [
        dict(f1.answer(AGENT + "-pic", AGENT + "-a", "toolu_pic", "seen"), isSidechain=True,
             toolUseResult={"type": "image", "file": {"base64": "QUJD", "type": "image/png"}},
             message={"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_pic", "content": [
                 {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "QUJD"}}]}]}),
        dict(f1.call(AGENT + "-c2", AGENT + "-pic", "toolu_inner", "Agent", prompt="go"), isSidechain=True),
        dict(f1.answer(AGENT + "-r2", AGENT + "-c2", "toolu_inner", "done"), isSidechain=True,
             toolUseResult={"agentId": "cc22dd", "status": "completed"}),
    ]

    def setUp(self):
        self.cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.addCleanup(shutil.rmtree, self.cwd, True)
        self.path = tb.transcript("sess-d17odd", self.cwd, f1.CONVERSATION)
        self.folder = os.path.splitext(self.path)[0]
        f1.agent_file(self.path, "cc22dd", f1.steps_of("cc22dd"))
        # The same agent as one of a workflow's run: its page says what it was told, too.
        os.makedirs(os.path.join(self.folder, "subagents", "workflows", "wf_1"))

    def written(self, lines):
        raw = "".join(json.dumps(line) + "\n" for line in lines)
        for path in (bridge.agent_file(self.folder, self.AGENT), bridge.agent_file(self.folder, self.AGENT, "wf_1")):
            with open(path, "w") as f:
                f.write(raw)

    def page(self, **more):
        return tb.said(bridge.cmd_steps, dict({"session": "sess-d17odd", "cwd": self.cwd, "agent": self.AGENT, "tool": "call-1", "limit": "40"}, **more))

    def steps(self, page):
        return [step.get("uuid") for step in page["steps"]]

    def test_the_line_of_the_finding(self):
        self.assertIsNone(bridge.agent_step(b'{"type":"assistant","message":"x"}'))
        self.written(self.LINES + [{"type": "assistant", "message": "x"}])
        whole = [line["uuid"] for line in self.LINES if bridge.agent_step(json.dumps(line).encode())]
        self.assertEqual(len(whole), 7)
        self.assertEqual(self.steps(self.page()), whole)

    def test_every_field_in_every_odd_shape_and_the_other_steps_still_open(self):
        self.written(self.LINES)
        good = self.steps(self.page())
        told = self.page(run="wf_1")["told"]
        back = [e.get("uuid") for e in bridge.agent_history(self.folder, self.AGENT, "call-1")]
        self.assertEqual((len(good), told, len(back)), (7, ["Look around"], 11))  # (with the four of the agent it started)
        def read(lines, others, where):
            self.written(lines)
            try:
                pages = self.page(), self.page(run="wf_1")
                history = bridge.agent_history(self.folder, self.AGENT, "call-1")
                entries = [one for one in lines if isinstance(one, dict)]  # (as a file's lines are read: history_line)
                bridge.calls_in(entries)
                [bridge.agent_started(one) for one in entries]
            except Exception as e:
                self.fail("%s: %r" % (where, e))
            for page in pages:
                self.assertEqual([u for u in self.steps(page) if u in others], others, where)
                json.dumps(page)
            self.assertEqual([e.get("uuid") for e in history if e.get("uuid") in others], others, where)

        # Each odd form of a line is read in the line's place, alone. As one line more
        # at the file's end (under a number of its own, behind the whole file) the odd
        # forms are read some at a time (MORE: the page of forty steps still holds every
        # whole one): each was written and read by itself, over a thousand files more
        # for what one file of twenty-five holds (pass 26, the performance lens: 18 s).
        tried, more, batches = 0, [], 0
        for n, line in enumerate(self.LINES):
            for at in places(line):
                for odd in ODD:
                    tried += 1
                    changed = with_at(line, at, odd)
                    where = "line %d, %r = %.40r" % (n, at, odd)
                    read(self.LINES[:n] + [changed] + self.LINES[n + 1:], [u for u in good if u != line.get("uuid")], where)
                    more.append((dict(changed, uuid="odd-line-%d" % tried) if isinstance(changed, dict) and isinstance(changed.get("uuid"), str) else changed, where))
                    if len(more) == self.MORE:
                        batches += 1
                        read(self.LINES + [one for one, _where in more], good, "as lines more, from %s to %s" % (more[0][1], more[-1][1]))
                        more = []
        if more:
            batches += 1
            read(self.LINES + [one for one, _where in more], good, "as lines more, from %s to %s" % (more[0][1], more[-1][1]))
        self.assertGreater(tried, 1000)
        self.assertGreater(batches, tried // self.MORE - 1)

    def test_a_resume_reads_the_agents_of_a_conversation_with_such_a_line(self):
        # (The same two readers are asked of the conversation's own entries: replay_agents.
        # A call whose id is a list is among what read_history gives.)
        odd = {"type": "assistant", "uuid": "odd-1", "parentUuid": f1.CONVERSATION[-1]["uuid"],
               "message": {"role": "assistant", "content": [{"type": "tool_use", "id": ["x"], "name": "Bash", "input": {}}]}}
        path = tb.transcript("sess-d17odd", self.cwd, f1.CONVERSATION + [odd])
        self.assertIn("odd-1", [e.get("uuid") for e in bridge.read_history(path)[0]])
        self.written(self.LINES)
        d = tb.a_daemon("d17n", cwd=self.cwd, resume="sess-d17odd")
        with mock.patch.object(bridge, "holder_of", lambda session: None):
            self.assertTrue(d.spawn(d.session_id))
        steps = [e["d"].get("uuid") for e in tb.log_of(d) if e["k"] == "h" and e["d"].get("parent_tool_use_id")]
        self.assertTrue(set(line["uuid"] for line in self.LINES[3:]) <= set(steps), steps)


class AnOddLineInTheConversationsFile(unittest.TestCase):
    """What 17S3's fuzz found at a resume: `read_history`, `schedule_word`, `replay_history`."""

    DEEP = ODD[-1]

    def a_conversation(self, slot, lines, agent=()):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.addCleanup(shutil.rmtree, cwd, True)
        path = tb.transcript("sess-" + slot, cwd, lines)
        f1.agent_file(path, "aa11bb", f1.steps_of("aa11bb") + list(agent))
        return tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot), cwd

    def test_a_value_nested_two_thousand_deep_and_the_conversation_still_opens(self):
        deep = {"type": "assistant", "uuid": "deep-1", "parentUuid": "a2",
                "message": {"id": "m-deep", "role": "assistant", "content": [{"type": "tool_use", "id": "toolu_deep", "name": "Bash", "input": {"x": self.DEEP}}]}}
        for slot, lines, agent in (("d17p", f1.CONVERSATION + [deep], ()), ("d17q", f1.CONVERSATION, [dict(deep, isSidechain=True)])):
            d, _ = self.a_conversation(slot, lines, agent)
            with mock.patch.object(bridge, "holder_of", lambda session: None):
                self.assertTrue(d.spawn(d.session_id), slot)
            self.assertEqual(len(d.started), 1, slot)
            told = [e["d"].get("uuid") for e in tb.log_of(d) if e["k"] == "h"]
            self.assertEqual(told, ["u1", "a1", "u2", "a2", "aa11bb-t", "aa11bb-c", "aa11bb-r", "aa11bb-a"], slot)
            # Said once, where the line would have stood: behind the conversation, or behind the agent's steps.
            log = tb.log_of(d)
            said = [n for n, e in enumerate(log) if e["k"] == "b" and e["d"].get("type") == "error" and e["d"].get("text") == bridge.NOT_READ_BACK]
            self.assertEqual(len(said), 1, slot)
            self.assertEqual(log[said[0] - 1]["d"].get("uuid"), "a2" if slot == "d17p" else "aa11bb-a")
            self.assertIn("could not be read back", bridge.NOT_READ_BACK)

    def test_every_field_in_every_odd_shape_and_the_other_messages_are_read_back(self):
        d, cwd = self.a_conversation("d17r", f1.CONVERSATION)
        good = [line["uuid"] for line in f1.CONVERSATION]
        tried = 0
        for n, line in enumerate(f1.CONVERSATION):
            for at in places(line):
                for odd in ODD:
                    tried += 1
                    changed = with_at(line, at, odd)
                    more = dict(changed, uuid="odd-line", parentUuid=good[-1]) if isinstance(changed, dict) else changed
                    for lines, others in ((f1.CONVERSATION[:n] + [changed] + f1.CONVERSATION[n + 1:], None),
                                          (f1.CONVERSATION + [more], good)):
                        tb.transcript("sess-d17r", cwd, lines)
                        where = "line %d, %r = %.40r" % (n, at, odd)
                        before = d.log.size
                        try:
                            d.replay_history("sess-d17r")
                        except Exception as e:
                            self.fail("%s: %r" % (where, e))
                        with open(d.log.path, "rb") as f:
                            f.seek(before)
                            told = [json.loads(raw) for raw in f.read().split(b"\n") if raw]
                        self.assertEqual((told[0]["d"]["type"], told[-1]["d"]["type"]), ("history_begin", "history_end"), where)
                        # Where the odd line is one more at the file's end, every message is
                        # read back. (Changed in its place, a line may take what hangs on it
                        # along: the reading comes to its end, and says so.)
                        got = [e["d"].get("uuid") for e in told if e["k"] == "h"]
                        if others is not None:
                            self.assertEqual([u for u in got if u in others], others, where)
        self.assertGreater(tried, 500)


def types_of_a_log():
    """A log's own writer of a line (`Log.line`), with no file under it."""
    import types
    log = types.SimpleNamespace(blobs=None)
    log.written_as = lambda kind, data, t: bridge.Log.written_as(log, kind, data, t)
    log.line = lambda kind, data: bridge.Log.line(log, kind, data, t=1)
    return log


if __name__ == "__main__":
    unittest.main()
