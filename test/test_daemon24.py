"""Pass 13, the daemon: a folder added to a Claude Code that reads nothing holds no
lock that whatever ends it waits for; nothing is served or written through a slot whose
folder is a link.

python3 -B -m unittest discover -s test -p 'test_daemon24.py'
"""
import errno
import os
import sys
import tempfile
import threading
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_bridge as tb  # noqa: E402
import test_main10 as m10  # noqa: E402

bridge = tb.bridge  # (the tests' own: its state folder is the run's, never the person's)


class Hung(tb.StandIn):
    """A Claude Code that, once `reads` is off, takes nothing of what is written to it:
    a write stays in the pipe's way until it is ended (the pipe breaks then), and with
    `held_open` beyond that (something else has its input open: the writer never
    comes back). With its input closed it does not leave: it is signalled."""

    def __init__(self, argv=()):
        super().__init__(argv)
        self.reads = True
        self.stays = True
        self.held_open = False
        self.in_the_way = threading.Event()  # a write waits in the pipe
        self.broken = threading.Event()
        self.let_go = threading.Event()  # (the test's end: no thread is left in a write)

    def write(self, raw):
        if self.reads:
            return super().write(raw)
        self.in_the_way.set()
        (self.let_go if self.held_open else self.broken).wait(60)
        raise BrokenPipeError(errno.EPIPE, "Broken pipe")

    def end(self, code):
        super().end(code)
        self.broken.set()


def asks(d, cmd):
    """A command sent to the daemon on a thread of its own: the thread, and the list its
    answer goes into (what it raised, as `serve_one` words it)."""
    out = []

    def run():
        try:
            out.append(d.handle(cmd))
        except Exception as e:
            out.append({"ok": False, "error": str(e)})
    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    return thread, out


def layers(claude):
    return [ask["request"]["settings"]["permissions"].get("additionalDirectories") for ask in claude.asked("apply_flag_settings")]


def a_folder():
    return os.path.realpath(tempfile.mkdtemp(prefix="mc-test-extra-"))


RESTART = {"op": "restart", "resume": True, "reason": "restart"}
STUCK = "Claude Code does not take what is written to it"


class AFolderAddedToAClaudeCodeThatReadsNothing(unittest.TestCase):
    """13D1: /add-dir asked Claude Code under the lock every start takes (12D6), with no
    bound on the wait for the write before it. A Claude Code that reads nothing, with
    one write in the way: the lock was held for good, and /restart, a message's wake,
    `stop` and the daemon's own end waited behind it."""

    def hung(self, slot):
        """A daemon whose Claude Code has stopped reading, with a message of the
        person's in the pipe's way."""
        d = tb.a_daemon(slot)

        def launch(argv, env):
            d.started.append(tb.StandIn(argv) if d.started else Hung(argv))
            return d.started[-1]
        d.launch = launch
        d.spawn(None)
        claude = d.started[-1]
        self.addCleanup(claude.let_go.set)
        d.state = "idle"
        claude.reads = False
        message = asks(d, {"op": "user", "uuid": "u-1", "text": "x" * 100})
        self.assertTrue(claude.in_the_way.wait(5))
        return d, claude, message

    def test_restart_comes_back(self):
        d, claude, (sending, sent) = self.hung("d24a")
        adding, _ = asks(d, {"op": "adddir", "path": a_folder()})
        time.sleep(0.3)  # (the /add-dir is at its write)
        restarting, restarted = asks(d, RESTART)
        restarting.join(8)
        self.assertFalse(restarting.is_alive(), "/restart waits behind the /add-dir, which waits for a Claude Code that reads nothing")
        self.assertEqual((restarted[0]["ok"], len(d.started)), (True, 2))
        self.assertLess(claude.code, 0, "it was signalled")
        sending.join(5)
        self.assertEqual(sent, [{"ok": False, "error": "Claude Code is not running"}])

    def test_the_pane_is_told_and_the_folder_is_not_kept_and_a_stop_ends_it(self):
        d, claude, _ = self.hung("d24b")
        extra = a_folder()
        adding, added = asks(d, {"op": "adddir", "path": extra})
        adding.join(bridge.STUCK_S + 4)
        self.assertEqual(added, [{"ok": False, "error": STUCK}])
        self.assertEqual((d.opts.get("add_dirs"), tb.notes(d, "dirs")), (None, []))
        stopping, stopped = asks(d, {"op": "stop", "wait": True})
        stopping.join(8)
        self.assertFalse(stopping.is_alive())
        self.assertEqual((stopped[0]["ok"], stopped[0]["gone"]), (True, True))
        ended = threading.Thread(target=d.put_down, daemon=True)  # (the daemon's own last step)
        ended.start()
        ended.join(5)
        self.assertFalse(ended.is_alive())

    def test_one_that_gives_no_answer_is_not_waited_for_under_the_lock(self):
        """…and the fifteen seconds of a question nobody answers were spent under it
        too. The /restart that comes meanwhile brings a Claude Code that was started
        without the folder: it is asked, and the folder is kept once it took it."""
        d = tb.a_daemon("d24c")
        d.spawn(None)
        claude = d.started[-1]
        extra = a_folder()
        adding, added = asks(d, {"op": "adddir", "path": extra})
        self.assertTrue(tb.until(lambda: claude.asked("apply_flag_settings")))
        self.assertIsNone(d.opts.get("add_dirs"), "kept before Claude Code took it")
        restarting, restarted = asks(d, RESTART)
        restarting.join(5)
        self.assertFalse(restarting.is_alive(), "/restart waits out the answer to the /add-dir")
        new = d.started[-1]
        self.assertIsNot(new, claude)
        self.assertIsNone(tb.flag(new.argv, "--add-dir"))
        m10.answers(new, "apply_flag_settings")
        adding.join(5)
        self.assertEqual(added, [{"ok": True, "dirs": [extra], "path": extra}])
        self.assertEqual((layers(new), d.opts["add_dirs"]), ([[extra]], [extra]))
        kinds = [m["request"]["subtype"] for m in new.got if m.get("type") == "control_request"]
        self.assertEqual((kinds[0], kinds[-1]), ("initialize", "apply_flag_settings"), "behind the start's own requests")

    def crossed_by(self, d, work):
        """The daemon's `ask`, with `work` done once, right behind the first answer."""
        ask = d.ask
        done = []

        def crossed(request, *a, **k):
            out = ask(request, *a, **k)
            if not done:
                done.append(True)
                work()
            return out
        d.ask = crossed

    def test_a_start_between_the_answer_and_the_keeping(self):
        """The lock is let go for the question: a start that came before the folder was
        kept read its arguments without it."""
        d = tb.a_daemon("d24d")
        d.spawn(None)
        claude = d.started[-1]
        extra = a_folder()
        self.crossed_by(d, lambda: d.handle(RESTART))
        m10.answers(claude, "apply_flag_settings")
        adding, added = asks(d, {"op": "adddir", "path": extra})
        self.assertTrue(tb.until(lambda: len(d.started) == 2))
        new = d.started[-1]
        m10.answers(new, "apply_flag_settings")
        adding.join(5)
        self.assertEqual(added, [{"ok": True, "dirs": [extra], "path": extra}])
        self.assertTrue(tb.flag(new.argv, "--add-dir") == extra or [extra] in layers(new),
                        "the pane was told that the folder is added, and the Claude Code that runs does not have it")
        self.assertEqual([note["added"] for note in tb.notes(d, "dirs")], [extra])

    def test_two_folders_added_at_once(self):
        """The layer is written whole: the second folder's took the first out."""
        d = tb.a_daemon("d24e")
        d.spawn(None)
        claude = d.started[-1]
        extra, more = a_folder(), a_folder()
        for nth in (1, 2, 3):
            m10.answers(claude, "apply_flag_settings", nth=nth)
        second = []
        self.crossed_by(d, lambda: second.append(d.handle({"op": "adddir", "path": more})))
        first = d.handle({"op": "adddir", "path": extra})
        self.assertEqual((second[0]["dirs"], first["dirs"]), ([more], [more, extra]))
        self.assertEqual((layers(claude)[-1], d.opts["add_dirs"]), ([more, extra], [more, extra]))

    def test_a_no_is_said_as_ever(self):
        d = tb.a_daemon("d24f")
        d.spawn(None)
        claude = d.started[-1]
        m10.answers(claude, "apply_flag_settings", response={"subtype": "error", "error": "not that folder"})
        self.assertEqual(d.handle({"op": "adddir", "path": a_folder()}), {"ok": False, "error": "not that folder"})
        self.assertIsNone(d.opts.get("add_dirs"))
        self.assertTrue(d.starting.acquire(False))
        d.starting.release()


class AWriterThatNeverComesBack(unittest.TestCase):
    def test_the_next_claude_code_is_started_all_the_same(self):
        """One writer at a time was one for the daemon: where the write in the way stays
        there once its Claude Code is ended (something else holds that one's input
        open), the next start waited for it with its own first request, under the
        lock every start takes."""
        d = tb.a_daemon("d24g")

        def launch(argv, env):
            d.started.append(tb.StandIn(argv) if d.started else Hung(argv))
            return d.started[-1]
        d.launch = launch
        d.spawn(None)
        claude = d.started[-1]
        self.addCleanup(claude.let_go.set)
        d.state = "idle"
        claude.reads, claude.held_open = False, True
        sending, _ = asks(d, {"op": "user", "uuid": "u-1", "text": "x"})
        self.assertTrue(claude.in_the_way.wait(5))
        restarting, restarted = asks(d, RESTART)
        restarting.join(8)
        self.assertFalse(restarting.is_alive(), "the start waits behind a write to the Claude Code before")
        self.assertTrue(restarted[0]["ok"])
        self.assertTrue(sending.is_alive(), "(the write is still there)")
        new = d.started[-1]
        self.assertEqual([m["request"]["subtype"] for m in new.got][:1], ["initialize"])
        d.write({"type": "user"})
        self.assertEqual(new.got[-1], {"type": "user"})


if __name__ == "__main__":
    unittest.main()
