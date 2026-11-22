"""Pass 13, the daemon: a folder added to a Claude Code that reads nothing holds no
lock that whatever ends it waits for; nothing is served or written through a slot whose
folder is a link, nor through a link under a name in a slot; the rule that denies the
state folder, held against Claude Code's own matcher; a command and a message read back
under the number each was sent under.

python3 -B -m unittest discover -s test -p 'test_daemon24.py'
"""
import base64
import errno
import io
import json
import os
import re
import stat
import sys
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stdout
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_bridge as tb  # noqa: E402
import test_daemon4 as t4  # noqa: E402
import test_daemon23 as t23  # noqa: E402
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

    def test_a_start_between_the_look_and_the_question(self):
        """13T5: the question is for the Claude Code that was read under the lock, and
        for that one alone. A start that came before it was written: the one that
        start brought was asked in the other's place (ahead of what the loop then asks
        of it by name)."""
        d = tb.a_daemon("d24i")
        d.spawn(None)
        claude = d.started[-1]
        extra = a_folder()
        ask, done = d.ask, []

        def swapped(request, *a, **k):
            if not done:
                done.append(True)
                d.handle(RESTART)
            return ask(request, *a, **k)
        d.ask = swapped
        adding, added = asks(d, {"op": "adddir", "path": extra})
        self.assertTrue(tb.until(lambda: len(d.started) == 2))
        new = d.started[-1]
        for nth in (1, 2):
            m10.answers(new, "apply_flag_settings", nth=nth)
        adding.join(5)
        self.assertEqual(added, [{"ok": True, "dirs": [extra], "path": extra}])
        self.assertEqual((layers(claude), layers(new)), ([], [[extra]]), "asked once, of the one that runs")

    def test_a_request_for_one_claude_code_alone_is_not_written_to_the_next(self):
        """13T5: …with or without a word of how long to wait behind another write."""
        d = tb.a_daemon("d24j")
        d.spawn(None)
        claude = d.started[-1]
        d.handle(RESTART)
        new = d.started[-1]
        self.assertIsNot(new, claude)
        request = {"subtype": "apply_flag_settings", "settings": d.flag_layer([a_folder()])}
        for patience in (None, bridge.STUCK_S):
            with self.assertRaises(bridge.Shut) as raised:
                d.control(request, patience=patience, to=claude)
            self.assertEqual(str(raised.exception), bridge.STARTED_AGAIN)
        self.assertEqual(layers(new), [])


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

    def test_the_main_loop_does_not_wait_for_one_when_the_log_starts_over(self):
        """Its question after the context had no bound either: the loop that sees the
        word to end, and ends Claude Code, stood behind the write for good."""
        talk = t4.Talk("d24h")
        talk.begins()
        talk.answers()
        talk.ends()
        d, over = talk.d, []
        asked = len(talk.claude.asked("get_context_usage"))
        with t4.quiet(), mock.patch.object(bridge, "STUCK_S", 0.05), d.stdin_lock:
            looking = threading.Thread(target=lambda: over.append(d.log_over()), daemon=True)
            looking.start()
            looking.join(5)
            waits = looking.is_alive()
        looking.join(5)
        self.assertFalse(waits, "the main loop waits behind another write")
        self.assertEqual((over, len(talk.claude.asked("get_context_usage")), d.sent.get("mc-1-%d" % d.rid)), ([True], asked, None))


HIS = {"settings.json": "{}", "seen": "what he has seen\n", "cursor-abc": "his cursor\n", "events.jsonl": "{}\n",
       "meta.json": json.dumps({"session_id": "sess-his", "stopping": True, "opts": {}}), "bridge.log": "his log\n"}


def as_it_is(folder):
    """A folder as it stands: every name under it, with its mode and what it holds."""
    found = {".": stat.S_IMODE(os.stat(folder).st_mode)}
    for root, dirs, files in os.walk(folder):
        for name in dirs + files:
            path = os.path.join(root, name)
            held = None
            if name in files:
                with open(path, "rb") as f:
                    held = f.read()
            found[os.path.relpath(path, folder)] = (stat.S_IMODE(os.lstat(path).st_mode), held)
    return found


class NothingGoesThroughASlotThatIsALink(unittest.TestCase):
    """13D2: only the daemon refused a slot whose folder is a link (12S1), and only by
    the last part of the way to it. `ensure` still answered a start (the refusal was a
    line in a terminal nobody reads, and every try started another), and the asking
    whether a daemon holds the slot, a tail's mark and cursor, `ensure --spawn`'s log
    and `handed` wrote into the folder the link names."""

    def linked(self, slots_too):
        """A state folder with the slot `d24-linked` in a folder of his, by a link in
        the slot's place or in the place of `slots`: the state folder, his folder, and
        the link."""
        state = tempfile.mkdtemp(prefix="mc-d24-state-")
        his = tempfile.mkdtemp(prefix="mc-d24-his-")
        os.chmod(his, 0o755)
        if slots_too:
            link, folder = os.path.join(state, "slots"), os.path.join(his, "d24-linked")
            os.mkdir(folder, 0o755)
            os.symlink(his, link)
        else:
            link, folder = os.path.join(state, "slots", "d24-linked"), his
            os.makedirs(os.path.join(state, "slots"))
            os.symlink(his, link)
        for name, text in HIS.items():
            with open(os.path.join(folder, name), "w") as f:
                f.write(text)
        return state, his, link

    def each(self):
        """Both ways, each with the daemon's and the reader's state folder there: his
        folder, how it stood, and what is said of the link."""
        for slots_too in (False, True):
            state, his, link = self.linked(slots_too)
            # (No daemon is started by a test that fails: the next step is the fork.)
            for patch in (mock.patch.object(bridge, "STATE", state), mock.patch.object(tb.tail, "STATE", state),
                          mock.patch.object(bridge.os, "fork", side_effect=AssertionError("a daemon was to be started"))):
                patch.start()
                self.addCleanup(patch.stop)
            yield his, as_it_is(his), bridge.NO_LINK % link

    def main(self, *argv):
        out = io.StringIO()
        with mock.patch.object(sys, "argv", ["bridge.py"] + list(argv)), redirect_stdout(out):
            bridge.main()
        return json.loads(out.getvalue())

    def test_ensure_says_why_and_starts_nothing(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        for his, was, why in self.each():
            for args in ({"cwd": cwd}, {"cwd": cwd, "wake": True}, {"cwd": cwd, "spawn": True}):
                self.assertEqual(tb.said(bridge.cmd_ensure, "d24-linked", args), {"error": why}, args)
            self.assertIn(" is a symlink, and my-claude serves nothing through one: remove it", why)  # (14W4)
            self.assertEqual(as_it_is(his), was)

    def test_no_daemon_serves_it(self):
        for his, was, why in self.each():
            made = []
            try:
                with self.assertRaises(SystemExit) as refused:
                    made.append(bridge.Daemon("d24-linked", {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")}))
            finally:
                tb.MADE.extend(made)
            self.assertEqual(str(refused.exception), why)
            self.assertEqual(as_it_is(his), was)

    def test_asking_after_it_writes_nothing(self):
        for his, was, _ in self.each():
            self.assertFalse(bridge.slot_locked("d24-linked"))
            self.assertIsNone(bridge.daemon_pid("d24-linked"))
            self.assertFalse(self.main("status", "d24-linked")["alive"])
            self.assertEqual(tb.said(bridge.cmd_handed, "d24-linked"), {"ok": False})
            self.assertEqual(as_it_is(his), was)

    def test_a_tail_reads_and_marks_nothing(self):
        for his, was, why in self.each():
            for argv in (["d24-linked", "0"], ["d24-linked", "0", "--client", "abc"], ["d24-linked", "0", "--client", "new", "--wait", "0.1"]):
                out = io.TextIOWrapper(io.BytesIO(), encoding="utf-8")
                with mock.patch.object(sys, "stdout", out):
                    tb.tail.fast_tail(argv)
                    out.flush()
                self.assertEqual(out.buffer.getvalue(), (json.dumps({"error": why}) + "\n").encode(), argv)
            self.assertEqual(as_it_is(his), was)

    def test_a_slot_that_is_no_link_is_served_as_ever(self):
        state = tempfile.mkdtemp(prefix="mc-d24-state-")
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        with mock.patch.object(bridge, "STATE", state), mock.patch.object(tb.tail, "STATE", state):
            self.assertEqual((bridge.linked("slots", "d24-plain"), bridge.no_link("d24-plain")), (None, None))
            self.assertEqual(tb.said(bridge.cmd_ensure, "d24-plain", {"cwd": cwd})["name"], "mc-d24-plain")
            self.assertFalse(bridge.slot_locked("d24-plain"))
            d = bridge.Daemon("d24-plain", {"cwd": cwd})
            tb.MADE.append(d)
            self.assertTrue(bridge.slot_locked("d24-plain"))
            out = io.TextIOWrapper(io.BytesIO(), encoding="utf-8")
            with mock.patch.object(sys, "stdout", out):
                tb.tail.fast_tail(["d24-plain", "0", "--client", "abc"])
                out.flush()
            self.assertEqual(json.loads(out.buffer.getvalue().split(b"\n")[0])["alive"], True)
            self.assertEqual(sorted(set(os.listdir(os.path.join(state, "slots", "d24-plain"))) & {"seen", "cursor-abc", "lock"}), ["cursor-abc", "lock", "seen"])

    def test_the_tidying_asks_the_same_question(self):
        """(12D3 / 12S1's rule and this one are one: `linked`.)"""
        for his, was, why in self.each():
            self.assertEqual(bridge.tidied("slots", "d24-linked")[1], [])
            self.assertEqual(bridge.NO_LINK % bridge.linked("slots", "d24-linked"), why)
            self.assertEqual(bridge.no_link("d24-linked"), why)


class NoLinkUnderANameInASlot(unittest.TestCase):
    """13S1: the rule stopped at the slot's folder. A link under a name in a slot's own
    folder was followed: the file `events.jsonl` named was emptied at every daemon's
    start, written with the log and taken to 0600; `pid` and a tail's `seen` likewise;
    `lock`, a cursor, `bridge.log` and the pictures' folder were written through."""

    # The names a daemon opens to write, and a reader's two.
    DAEMONS = ("lock", "pid", "events.jsonl", "events.jsonl.again", "bridge.log", "blobs")
    READERS = ("seen", "cursor-abc")

    def slot_with(self, name, look=True):
        """A slot of its own folder, with a link under one name in it to a file of his
        outside the state folder (a folder, for `blobs`): his folder, how it stands,
        and the link. `look`: the daemon's look before it starts sees the link."""
        state = tempfile.mkdtemp(prefix="mc-d24-state-")
        his = tempfile.mkdtemp(prefix="mc-d24-his-")
        os.chmod(his, 0o755)
        folder = os.path.join(state, "slots", "d24-own")
        os.makedirs(folder)
        target = os.path.join(his, "his")
        if name == "blobs":
            os.mkdir(target, 0o755)
        else:
            with open(target, "w") as f:
                f.write("his words\n")
            os.chmod(target, 0o644)
        link = os.path.join(folder, name)
        os.symlink(target, link)
        patches = [mock.patch.object(bridge, "STATE", state), mock.patch.object(tb.tail, "STATE", state),
                   mock.patch.object(bridge.os, "fork", side_effect=AssertionError("a daemon was to be started"))]
        if not look:
            patches.append(mock.patch.object(bridge, "no_link", lambda slot: None))
        for patch in patches:
            patch.start()
            self.addCleanup(patch.stop)
        return his, as_it_is(his), link

    def daemon(self):
        d = bridge.Daemon("d24-own", {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")})
        tb.MADE.append(d)
        return d

    def tail(self, *argv):
        out = io.TextIOWrapper(io.BytesIO(), encoding="utf-8")
        with mock.patch.object(sys, "stdout", out):
            tb.tail.fast_tail(list(argv))
            out.flush()
        return json.loads(out.buffer.getvalue().split(b"\n")[0])

    def test_ensure_says_why_and_no_daemon_starts(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        for name in self.DAEMONS + self.READERS[:1]:
            with self.subTest(name=name):
                his, was, link = self.slot_with(name)
                for args in ({"cwd": cwd}, {"cwd": cwd, "spawn": True}):
                    self.assertEqual(tb.said(bridge.cmd_ensure, "d24-own", args), {"error": bridge.NO_LINK % link})
                with self.assertRaises(SystemExit) as refused:
                    self.daemon()
                self.assertEqual(str(refused.exception), bridge.NO_LINK % link)
                self.assertFalse(bridge.slot_locked("d24-own"))
                self.assertEqual(as_it_is(his), was)

    def test_a_link_put_there_after_the_look_is_not_opened_either(self):
        """(The look is for the reason, said before anything is made. What keeps to
        the name is the opening itself.)"""
        for name in ("lock", "events.jsonl"):
            with self.subTest(name=name):
                his, was, link = self.slot_with(name, look=False)
                with self.assertRaises(SystemExit) as refused:
                    self.daemon()
                self.assertEqual(str(refused.exception), bridge.NO_LINK % link)
                self.assertEqual(as_it_is(his), was)
        his, was, link = self.slot_with("pid", look=False)
        d = self.daemon()
        d.stopping = True  # (a daemon that does run here starts nothing, and is over at once)
        with self.assertRaises(SystemExit) as refused:
            d.run()
        self.assertEqual((str(refused.exception), as_it_is(his)), (bridge.NO_LINK % link, was))

    def test_a_log_that_starts_over(self):
        his, was, link = self.slot_with("events.jsonl.again", look=False)
        d = self.daemon()
        self.assertFalse(d.log.again([], d.log.seq))
        self.assertEqual((as_it_is(his), os.path.lexists(link)), (was, False), "the link goes, and what it names stays")
        self.assertTrue(d.log.again([], d.log.seq))

    def test_a_picture_is_not_kept_through_one(self):
        his, was, link = self.slot_with("blobs", look=False)
        self.assertIsNone(bridge.blob_of(base64.b64encode(b"a picture").decode(), "image/png", link))
        self.assertEqual(as_it_is(his), was)

    def test_nor_through_a_link_under_the_pictures_own_name(self):
        """13T10 (p06): a link that names nothing yet is no picture that is there: the
        file it names was made, with the picture in it."""
        data = base64.b64encode(b"a picture").decode()
        name = os.path.basename(bridge.blob_of(data, "image/png", tempfile.mkdtemp(prefix="mc-d24-blobs-")))
        his, blobs = tempfile.mkdtemp(prefix="mc-d24-his-"), tempfile.mkdtemp(prefix="mc-d24-blobs-")
        os.symlink(os.path.join(his, "not there yet"), os.path.join(blobs, name))
        was = as_it_is(his)
        self.assertIsNone(bridge.blob_of(data, "image/png", blobs))
        self.assertEqual(as_it_is(his), was)

    def test_a_reader_marks_nothing_through_one(self):
        for name in self.READERS:
            with self.subTest(name=name):
                his, was, _ = self.slot_with(name)
                self.assertEqual(self.tail("d24-own", "0", "--client", "abc")["alive"], False)
                self.assertEqual(as_it_is(his), was)

    def test_asking_after_the_lock(self):
        his, was, _ = self.slot_with("lock")
        self.assertFalse(bridge.slot_locked("d24-own"))
        self.assertEqual(as_it_is(his), was)

    def test_the_slots_own_files_are_the_persons_alone_and_written_as_ever(self):
        state = tempfile.mkdtemp(prefix="mc-d24-state-")
        for patch in (mock.patch.object(bridge, "STATE", state), mock.patch.object(tb.tail, "STATE", state)):
            patch.start()
            self.addCleanup(patch.stop)
        d = self.daemon()
        d.note("error", text="a line")
        self.tail("d24-own", "0", "--client", "abc")
        self.tail("d24-own", "0", "--client", "abc")
        folder = os.path.join(state, "slots", "d24-own")
        modes = {name: stat.S_IMODE(os.stat(os.path.join(folder, name)).st_mode) for name in ("lock", "events.jsonl", "seen", "cursor-abc")}
        self.assertEqual(set(modes.values()), {0o600}, modes)
        self.assertEqual(stat.S_IMODE(os.stat(folder).st_mode), 0o700)
        with open(os.path.join(folder, "cursor-abc")) as f:
            self.assertEqual(int(f.read()), os.path.getsize(os.path.join(folder, "events.jsonl")))

    def test_a_longer_log_of_a_daemon_before_is_emptied_and_the_persons_alone(self):
        """13T9, 13T10 (p31): opened under its name, the log still starts over: what a
        daemon before wrote there, longer than what this one has written, does not
        stand behind this one's lines; nor in the file a log that starts over is made
        in. And a log that others could read is the person's alone from here on."""
        state = tempfile.mkdtemp(prefix="mc-d24-state-")
        for patch in (mock.patch.object(bridge, "STATE", state), mock.patch.object(tb.tail, "STATE", state)):
            patch.start()
            self.addCleanup(patch.stop)
        folder = os.path.join(state, "slots", "d24-own")
        os.makedirs(folder)
        log = os.path.join(folder, "events.jsonl")
        before = json.dumps({"s": 1, "t": 0, "k": "b", "d": {"type": "error", "text": "of the daemon before"}}) + "\n"
        for path in (log, log + ".again"):
            with open(path, "w") as f:
                f.write(before * 200)
            os.chmod(path, 0o644)
        d = self.daemon()
        d.note("error", text="a line")
        with open(log) as f:
            self.assertNotIn("of the daemon before", f.read())
        self.assertEqual([note["text"] for note in tb.notes(d, "error")], ["a line"])
        self.assertEqual((os.path.getsize(log), stat.S_IMODE(os.stat(log).st_mode)), (d.log.size, 0o600))
        self.assertTrue(d.log.again([], d.log.seq))
        self.assertEqual((os.path.getsize(log), stat.S_IMODE(os.stat(log).st_mode)), (0, 0o600))


class ALinkPutInTheSlotsPlaceAfterTheLook(unittest.TestCase):
    def test_the_folder_it_names_is_not_taken_to_0700_and_no_daemon_starts(self):
        """13S2: the daemon looked, made the folder and then took it to 0700 by its
        name: a link put there in between was followed."""
        state = tempfile.mkdtemp(prefix="mc-d24-state-")
        his = tempfile.mkdtemp(prefix="mc-d24-his-")
        os.chmod(his, 0o755)
        os.makedirs(os.path.join(state, "slots"))
        link = os.path.join(state, "slots", "d24-late")
        os.symlink(his, link)
        was = as_it_is(his)
        no_link, looks = bridge.no_link, []

        def late(slot):
            looks.append(slot)
            return None if len(looks) == 1 else no_link(slot)
        made = []
        with mock.patch.object(bridge, "STATE", state), mock.patch.object(bridge, "no_link", late):
            try:
                with self.assertRaises(SystemExit) as refused:
                    made.append(bridge.Daemon("d24-late", {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")}))
            finally:
                tb.MADE.extend(made)
        self.assertEqual((str(refused.exception), as_it_is(his)), (bridge.NO_LINK % link, was))


# Claude Code's matcher of a path against a pattern of a permission rule, from the
# program's text (2.1.328: `gi` and its table `Ud`, the bundled gitignore matcher; the
# class `wi` around it, for one pattern).
UD = re.compile(r"(\*+(?=.))|(\\*)(/\*\*(?![^/])|\w+|[\s\S]?)", re.ASCII)


def gi(e):
    """The regular expression a pattern is matched with, as Claude Code compiles it."""
    r = e[1:] if e[:1] == "\ufeff" else e
    o = r.rstrip()
    if not o:
        return ""
    rooted, deep = re.match(r"/?(\*\*/)?", o).group(0, 1)
    y = "^(?:.*\\/)?" if deep else "^" if rooted or re.search(r"/[\s\S]", r) else "(?:^|\\/)"
    o = o[len(rooted):] + (" " if o != r and o.endswith("\\") else "")
    k = R = ""
    P = None
    for found in UD.finditer(o):
        O, N, D, L, W = found.group(0), found.group(1), found.group(2) or "", found.group(3) or "", found.start()
        z = W + len(O) == len(o)
        H = D[len(D) % 2:]
        if k and (L == "]" or not O[len(D):]):
            if R:
                y = k + "[" + y + H + L
            elif L and H == D:
                y = k + "[" + re.sub(r"[0-z]-[0-z]", lambda ee: "" if ee.group(0)[0] > ee.group(0)[2] else ee.group(0), y) + D + "]"
            else:
                y = k + "[]"
            k = ""
        elif not k and L == "[":
            k, R, y = y + D, D, ""
        elif N or L == "?" or L[:1] == "/":
            if L == "/**" and not z:
                more = (D[1:] or D) + "(?:\\/[^\\/]+)*"
            else:
                more = D + ("[^\\/]*" if N else "[^\\/]" if L == "?" else "\\/" if L == "/" else "\\/.+")
            y = (k + "[" if k else "") + y + more
            k = ""
        elif L == "*" and z:
            y += D[1:] + "[^/]" + ("+" if P == "/" and len(D) < 2 else "*")
        elif D and re.search(r"\s", L):
            y += D if z and H == D else H + " "
        else:
            y += (D or ("\\" if L and L in ".$()+^{|*" else "")) + L
        P = L
    return y + ("$" if o.endswith("/") else "(?=$|\\/$)")


def matched(pattern, path):
    """Whether a path (from the root, with no slash before it) is under a pattern: the
    path itself, or a folder above it (`wi`: each folder on the way is asked, with a
    slash behind it)."""
    reads = re.compile(gi(re.sub(r"^!?(\\(?=[!#]))?", "", pattern)), re.I)
    parts = path.split("/")
    return any(reads.search("/".join(parts[:n]) + ("/" if n < len(parts) else "")) for n in range(1, len(parts) + 1))


class TheRuleAsClaudeCodeMatchesWithIt(unittest.TestCase):
    """13Q1: the rule that denies the state folder escaped "?", which Claude Code's own
    writer of a rule never does: its matcher reads a backslash before "?" as a "[" and
    an anchor, which no path matches. For a state folder with "?" on its way the rule
    was listed back in the daemon's words, counted as held, and denied nothing.
    (test_daemon23's port went by what Claude Code takes the backslash from to show a
    pattern, not by what it matches with.)"""

    PLACES = ("/h/.local/state/my-claude", "/h/my state/my-claude", "/h/a (1)/my-claude", "/h/br[1]ck/a*b/my-claude",
              "/h/back\\slash/my-claude", "/h/what?/my-claude", "/h/a|b+c^d$e/my-claude", "/h/x{1}/my-claude",
              "/h/!bang/#hash/my-claude", "/h/trail /my-claude", "/h/tab\there/my-claude")

    def test_the_port_compiles_what_claude_code_compiles(self):
        """(What the port is held against: `gi` itself, run on these.)"""
        for pattern, compiled in (
                ("/h/x", "^h\\/x(?=$|\\/$)"), ("/h/what?/my-claude", "^h\\/what[^\\/]\\/my-claude(?=$|\\/$)"),
                ("/h/what\\?/my-claude", "^h\\/what\\[^\\/]\\/my-claude(?=$|\\/$)"),
                ("/h/br\\[1\\]ck/a\\*b/my-claude", "^h\\/br\\[1]ck\\/a\\*b\\/my-claude(?=$|\\/$)"),
                ("/h/back\\\\slash/my-claude", "^h\\/back\\\\slash\\/my-claude(?=$|\\/$)"), ("/h/a \\(1\\)/s", "^h\\/a \\(1\\)\\/s(?=$|\\/$)"),
                ("/h/a\\|b\\+c\\^d\\$e/s", "^h\\/a\\|b\\+c\\^d\\$e\\/s(?=$|\\/$)"), ("/h/x{1}/s", "^h\\/x\\{1}\\/s(?=$|\\/$)"),
                ("/h/!bang/#hash/s", "^h\\/!bang\\/#hash\\/s(?=$|\\/$)"), ("/h/trail\\ /s", "^h\\/trail \\/s(?=$|\\/$)"),
                ("/h/tab\\\there/s", "^h\\/tab here\\/s(?=$|\\/$)"), ("/h/tab\there/s", "^h\\/tab\there\\/s(?=$|\\/$)"),
                ("/h/trail /s", "^h\\/trail \\/s(?=$|\\/$)"), ("/h/ends\\ ", "^h\\/ends (?=$|\\/$)"), ("/h/a.b/s", "^h\\/a\\.b\\/s(?=$|\\/$)"),
                ("*.py", "(?:^|\\/)[^\\/]*\\.py(?=$|\\/$)"), ("a/**/b", "^a(?:\\/[^\\/]+)*\\/b(?=$|\\/$)"), ("/a[0-9]b", "^a[0-9]b(?=$|\\/$)"),
                ("/h/x/", "^h\\/x\\/$")):
            self.assertEqual(gi(pattern), compiled, pattern)
        self.assertEqual((matched("/h/x", "h/x/slots/a/meta.json"), matched("/h/x", "h/x"), matched("/h/x", "h/xy/f"), matched("/h/x", "g/h/x")),
                         (True, True, False, False))
        self.assertFalse(matched("/h/what\\?/s", "h/what?/s/f"), "a backslash before it is no way to say a question mark")

    def test_the_rule_denies_the_folder_and_none_beside_it(self):
        for place in self.PLACES:
            rule = bridge.denied(place)
            name, held = t23.read_rule(rule)
            self.assertEqual((name, held[:2], held[-3:]), ("Edit", "//", "/**"), place)
            pattern = held[1:-3]  # (from the root; and what is under a folder is asked of the folder)
            for inside in (place, place + "/trusted.json", place + "/slots/x/meta.json"):
                self.assertTrue(matched(pattern, inside[1:]), "not denied: %r by %r" % (inside, pattern))
            for beside in (place.replace("my-claude", "other") + "/f", place + "x/f", "/g" + place + "/f", os.path.dirname(place) + "/f"):
                self.assertFalse(matched(pattern, beside[1:]), "denied as well: %r by %r" % (beside, pattern))
            self.assertEqual(t23.written_rule(name, held), rule, "listed in other words than written: %r" % place)

    def test_a_question_mark_stands_for_itself_among_others(self):
        """(Bare, it is any one character but a slash: the folder is denied, and one
        that differs from it there alone. Claude Code's own writer leaves it so.)"""
        pattern = t23.read_rule(bridge.denied("/h/what?/my-claude"))[1][1:-3]
        self.assertEqual(pattern, "/h/what?/my-claude")
        self.assertEqual([matched(pattern, path) for path in ("h/what?/my-claude/f", "h/whatX/my-claude/f", "h/what/my-claude/f", "h/what/x/my-claude/f")],
                         [True, True, False, False])


# A slash command Claude Code runs by itself, headless, as it writes it into the session's
# file (2.1.328, read from the program's text: `Yb`, `xxe`): two `system` /
# `local_command` rows under numbers of its own, the first with the number the person's
# line was sent under beside it. (test/daemon24-readback.test.mjs holds the pane
# against what is read back of them.)
COMMAND = "<command-name>/cost</command-name>\n            <command-message>cost</command-message>\n            <command-args></command-args>"


def local_command(uuid, parent, content, **more):
    return dict({"type": "system", "subtype": "local_command", "content": content, "level": "info", "timestamp": "2026-11-21T10:00:00.000Z",
                 "uuid": uuid, "parentUuid": parent, "isMeta": False, "sessionId": "s"}, **more)


class TheNumberAMessageWasSentUnder(unittest.TestCase):
    """13Q2: a slash command Claude Code ran by itself is in the session's file as rows
    of its own, the sent number only in `submitUuid`; a message "stored anew" stands
    under a fresh number with the sent one in `sentAsUuid` (Claude Code's own loader
    gives it back). Read back, neither had a row under the number it was sent under:
    after a log that started over the pane took the command for never taken, put it
    back into the box, and Enter ran it twice."""

    def rows(self, hangs_on):
        """`hangs_on`: the number what follows the message stored anew names as its
        parent (the one it is kept under, or the one it was sent under)."""
        return [tb.said_by("user", "u1", None, "hello"), tb.said_by("assistant", "a1", "u1", "hi"),
                local_command("s1", "a1", COMMAND, submitUuid="sent-1"),
                local_command("s2", "s1", "<local-command-stdout>Total cost: $0.10</local-command-stdout>"),
                dict(tb.said_by("user", "fresh-2", "s2", "and now this"), sentAsUuid="sent-2"),
                tb.said_by("assistant", "a2", hangs_on, "done")]

    def test_what_is_read_back_has_each_under_its_sent_number(self):
        for hangs_on in ("fresh-2", "sent-2"):
            with self.subTest(hangs_on=hangs_on):
                path = tb.transcript("sess-d24q-%s" % hangs_on, tempfile.mkdtemp(prefix="mc-test-cwd-"), self.rows(hangs_on))
                history, extras = bridge.read_history(path)
                self.assertEqual([(e["type"], e["uuid"]) for e in history],
                                 [("user", "u1"), ("assistant", "a1"), ("user", "sent-1"), ("system", "s2"), ("user", "sent-2"), ("assistant", "a2")])
                self.assertNotIn("damaged", extras)
                self.assertEqual(history[2], {"type": "user", "uuid": "sent-1", "timestamp": "2026-11-21T10:00:00.000Z",
                                              "message": {"role": "user", "content": COMMAND}})
                self.assertEqual(history[4]["message"]["content"], [{"type": "text", "text": "and now this"}])

    def test_the_daemon_reads_it_back_so(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-d24q", cwd, self.rows("fresh-2"))
        d = tb.a_daemon("d24q", cwd=cwd, resume="sess-d24q")
        d.spawn("sess-d24q")
        back = [e["d"] for e in tb.log_of(d) if e["k"] == "h"]
        self.assertEqual([e["uuid"] for e in back if e["type"] == "user"], ["u1", "sent-1", "sent-2"])
        self.assertEqual(tb.notes(d, "history_end")[-1].get("found", True), True)

    def test_each_is_found_by_its_sent_number(self):
        """(For whoever goes back to before it, as a message a turn took in is found.)"""
        path = tb.transcript("sess-d24q2", tempfile.mkdtemp(prefix="mc-test-cwd-"), self.rows("fresh-2"))
        found = []
        self.assertEqual(bridge.entries_before(path, ["sent-1", "sent-2", "u1", "nobody"], found), {"sent-1": "a1", "sent-2": "s2", "u1": None})
        self.assertEqual(sorted(e["uuid"] for e in found), ["fresh-2", "s1", "u1"])
        self.assertEqual((bridge.sent_under(self.rows("x")[2]), bridge.sent_under(self.rows("x")[3]), bridge.sent_under(self.rows("x")[4]),
                          bridge.sent_under(self.rows("x")[0])), ("sent-1", None, "sent-2", None))

    def test_one_stored_anew_beside_the_row_it_was_first_stored_as(self):
        """(Claude Code's loader leaves the later one its fresh number then: one row.)"""
        rows = [tb.said_by("user", "sent-2", None, "and now this"), dict(tb.said_by("user", "fresh-2", None, "and now this"), sentAsUuid="sent-2"),
                tb.said_by("assistant", "a2", "sent-2", "done")]
        path = tb.transcript("sess-d24q3", tempfile.mkdtemp(prefix="mc-test-cwd-"), rows)
        self.assertEqual([(e["type"], e["uuid"]) for e in bridge.read_history(path)[0]], [("user", "sent-2"), ("assistant", "a2")])

    def test_a_command_row_with_no_sent_number_is_a_note_as_ever(self):
        rows = [tb.said_by("user", "u1", None, "hello"), local_command("s1", "u1", "/nope x"), tb.said_by("assistant", "a1", "s1", "hi")]
        path = tb.transcript("sess-d24q4", tempfile.mkdtemp(prefix="mc-test-cwd-"), rows)
        self.assertEqual([(e["type"], e["uuid"]) for e in bridge.read_history(path)[0]], [("user", "u1"), ("system", "s1"), ("assistant", "a1")])

    def test_the_row_it_was_first_stored_as_stays_where_it_hangs(self):
        """13T10 (p07): …and what hangs on that number hangs on the first row's parent,
        not on the later one's (stored anew on another course: the answer between
        fell out of what was read back)."""
        rows = [tb.said_by("user", "u1", None, "hello"), tb.said_by("assistant", "a1", "u1", "hi"),
                tb.said_by("user", "sent-2", "a1", "and now this"),
                dict(tb.said_by("user", "fresh-2", "u1", "stored anew"), sentAsUuid="sent-2"),
                tb.said_by("assistant", "a2", "sent-2", "done")]
        path = tb.transcript("sess-d24q5", tempfile.mkdtemp(prefix="mc-test-cwd-"), rows)
        history = bridge.read_history(path)[0]
        self.assertEqual([(e["type"], e["uuid"]) for e in history], [("user", "u1"), ("assistant", "a1"), ("user", "sent-2"), ("assistant", "a2")])
        self.assertEqual(history[2]["message"]["content"], [{"type": "text", "text": "and now this"}])

    def test_a_leaf_named_by_the_fresh_number(self):
        """13T10 (p10): whoever names the row to end at by the number the file has it
        under (a checkpoint, a rewind) means the row: read back up to it, and not to
        the file's last line."""
        path = tb.transcript("sess-d24q6", tempfile.mkdtemp(prefix="mc-test-cwd-"), self.rows("fresh-2"))
        for leaf in ("fresh-2", "sent-2"):
            with self.subTest(leaf=leaf):
                self.assertEqual([e["uuid"] for e in bridge.read_history(path, leaf=leaf)[0]], ["u1", "a1", "sent-1", "s2", "sent-2"])

    def test_each_number_is_read_of_the_kind_of_row_that_has_it(self):
        """13T10 (p15, p16): `submitUuid` of a command's own row, `sentAsUuid` of a
        message: the same word on a row of another kind renames nothing, and a
        `system` row that is no command's account stays a note."""
        rows = [dict(tb.said_by("user", "u1", None, "hello"), submitUuid="sent-0"),
                dict(tb.said_by("assistant", "a1", "u1", "hi"), sentAsUuid="sent-1", submitUuid="sent-1"),
                dict(local_command("s1", "a1", "a note of Claude Code's", submitUuid="sent-2"), subtype="informational"),
                local_command("s2", "s1", COMMAND, sentAsUuid="sent-3"),
                tb.said_by("assistant", "a2", "s2", "done")]
        self.assertEqual([bridge.sent_under(e) for e in rows], [None, None, "sent-2", None, None])
        path = tb.transcript("sess-d24q7", tempfile.mkdtemp(prefix="mc-test-cwd-"), rows)
        self.assertEqual([(e["type"], e["uuid"]) for e in bridge.read_history(path)[0]],
                         [("user", "u1"), ("assistant", "a1"), ("system", "s1"), ("system", "s2"), ("assistant", "a2")])


if __name__ == "__main__":
    unittest.main()
