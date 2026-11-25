"""25T26 and 25D3: what a daemon answers behind its last word, and who may still write.

25T26: behind `bridge_exit` nothing is written into the slot (24D4: `Daemon.save`,
`Log.append`). Two commands answered as if it were: `/add-dir` said `ok` with the
folders, `stop --handoff` said `handed_off: "terminal"` (and the daemon held it: its
`status` said so), and neither was in the file or the log. Both are now told to come
again, in the words of a daemon that is going (GOING): the pane sends the command once
more when the daemon is gone.

25D3: the writers that stand outside the two doors.
- A picture beside the log (`blob_of`) may be written behind the last word (no line names
  it then; the next daemon's reading comes to the same name), but it stood under its own
  name from its first byte: a writer that went away in the middle left the first part of
  a picture there for good. It is put in its place whole now.
- `trusted.json` is not the slot's: the person's yes for a folder, read by the next start.
  A `trust` that came before the stop is waited for by the daemon's last word (26D1: it
  is written under the lock every start takes); one that comes after is refused before
  it writes.
- The mode a start's words name is read as the pane reads a start's line: the last one
  that IS a mode.
Run: timeout 120 python3 -m unittest discover -s test -p 'test_d25b_gone.py' -v
"""
import json
import os
import re
import tempfile
import threading
import unittest
from unittest import mock

import test_bridge as tb

bridge = tb.bridge
PICTURE = "iVBORw0KGgo=" * 400


def read(path):
    with open(path, "rb") as f:
        return f.read()


def slot_file(d):
    return os.path.join(d.dir, "meta.json")


def run_of(d):
    return [t for t in threading.enumerate() if getattr(getattr(t, "_target", None), "__self__", None) is d and t._target.__name__ == "run"]


class Behind(unittest.TestCase):
    def ended(self, slot):
        """A daemon that ran and has ended by a `stop`: `run` has returned."""
        with tb.Served(slot) as d:
            pass
        self.assertEqual(tb.kinds(d)[-1], "bridge_exit")
        return d

    def held_at_its_end(self, d):
        """The daemon is told to end and stands right before its last word (Claude Code
        is gone, the lines are ended): `go` lets it say it."""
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
        self.assertFalse(d.said_last)
        return go

    def unchanged(self, d, work):
        path = slot_file(d)
        before = (os.stat(path).st_ino, read(path), read(d.log.path), d.log.seq)
        out = work()
        self.assertEqual((os.stat(path).st_ino, read(path), read(d.log.path), d.log.seq), before)
        return out


class AFolderAddedBehindTheLastWord(Behind):
    def test_it_is_told_to_come_again(self):
        d = self.ended("d25bg1")
        folder = tempfile.mkdtemp(prefix="mc-test-dir-")
        reply = self.unchanged(d, lambda: d.handle({"op": "adddir", "path": folder}))
        self.assertEqual(reply, {"ok": False, "error": bridge.GOING})
        self.assertNotIn(folder, json.loads(read(slot_file(d))).get("opts", {}).get("add_dirs") or [])

    def test_the_twin_one_added_while_the_daemon_lives_is_in_the_file_and_the_log(self):
        with tb.Served("d25bg2") as d:
            folder = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-dir-"))
            claude = d.started[-1]
            reply = tb.apart(lambda: d.handle({"op": "adddir", "path": folder}))
            self.assertTrue(tb.until(lambda: claude.asked("apply_flag_settings")))
            tb.answer_to(d, claude, "apply_flag_settings")
            self.assertEqual(reply()[0], {"ok": True, "dirs": [folder], "path": folder})
            self.assertEqual([note["added"] for note in tb.notes(d, "dirs")], [folder])
        self.assertIn(folder, json.dumps(json.loads(read(slot_file(d)))))

    def test_one_added_while_the_daemon_ends_and_before_its_last_word_is_kept(self):
        with tb.Served("d25bg3") as d:
            go = self.held_at_its_end(d)
            folder = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-dir-"))
            self.assertEqual(d.handle({"op": "adddir", "path": folder}), {"ok": True, "dirs": [folder], "path": folder})
            go.set()
        kinds = [kind for kind in tb.kinds(d) if kind in ("dirs", "bridge_exit")]
        self.assertEqual(kinds, ["dirs", "bridge_exit"])
        self.assertIn(folder, json.dumps(json.loads(read(slot_file(d)))))

    def test_no_such_folder_is_said_as_before(self):
        d = self.ended("d25bg4")
        gone = os.path.join(tempfile.mkdtemp(prefix="mc-test-dir-"), "none")
        self.assertEqual(d.handle({"op": "adddir", "path": gone}), {"ok": False, "error": "no such folder: %s" % os.path.realpath(gone)})


class AHandOverBehindTheLastWord(Behind):
    def test_it_is_told_to_come_again_and_the_daemon_holds_nothing(self):
        d = self.ended("d25bg5")
        reply = self.unchanged(d, lambda: d.handle({"op": "stop", "wait": True, "handoff": "terminal"}))
        self.assertEqual(reply, {"ok": False, "error": bridge.GOING})
        # What `status` would answer from here on, and what the file says: the same.
        self.assertEqual((d.handed_off, d.meta()["handed_off"], json.loads(read(slot_file(d)))["handed_off"]), (None, None, None))
        self.assertEqual(tb.notes(d, "handed_off"), [])
        # …and the pane knows the sentence (transport.js `GOING`).
        with open(os.path.join(tb.MOD, "transport.js"), encoding="utf-8") as f:
            said = re.search(r"const GOING = /(.*?)/;", f.read()).group(1)
        self.assertRegex(reply["error"], said)

    def test_without_wait_too(self):
        d = self.ended("d25bg6")
        self.assertEqual(d.handle({"op": "stop", "handoff": "terminal"}), {"ok": False, "error": bridge.GOING})
        # (A plain stop of a daemon that has ended is what it was: there is nothing to say.)
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        self.assertEqual(d.handle({"op": "stop", "wait": True}), {"ok": True, "gone": True, "session_id": d.session_id})

    def test_the_twin_a_hand_over_of_a_daemon_that_lives(self):
        with tb.Served("d25bg7") as d:
            d.session_id = "sess-d25bg7"
            reply = d.handle({"op": "stop", "wait": True, "handoff": "terminal"})
            self.assertEqual(reply, {"ok": True, "gone": True, "session_id": "sess-d25bg7", "handed_off": "terminal"})
            # In the file with the answer, not only with the daemon's end.
            self.assertEqual(json.loads(read(slot_file(d)))["handed_off"], "terminal")
        self.assertEqual([(note["to"], note["session_id"]) for note in tb.notes(d, "handed_off")], [("terminal", "sess-d25bg7")])
        self.assertEqual(json.loads(read(slot_file(d)))["handed_off"], "terminal")

    def test_one_that_comes_while_the_daemon_ends_and_before_its_last_word_is_said_and_kept(self):
        with tb.Served("d25bg8") as d:
            go = self.held_at_its_end(d)
            reply = d.handle({"op": "stop", "wait": True, "handoff": "terminal"})
            self.assertEqual((reply["ok"], reply.get("handed_off")), (True, "terminal"))
            go.set()
        self.assertEqual([kind for kind in tb.kinds(d) if kind in ("handed_off", "bridge_exit")], ["handed_off", "bridge_exit"])
        self.assertEqual(json.loads(read(slot_file(d)))["handed_off"], "terminal")

    def test_asked_twice_the_second_behind_the_last_word_says_what_is_written(self):
        with tb.Served("d25bg9") as d:
            self.assertEqual(d.handle({"op": "stop", "wait": True, "handoff": "terminal"}).get("handed_off"), "terminal")
        reply = self.unchanged(d, lambda: d.handle({"op": "stop", "wait": True, "handoff": "terminal"}))
        self.assertEqual((reply["ok"], reply.get("handed_off")), (True, "terminal"))
        self.assertEqual(len(tb.notes(d, "handed_off")), 1)

    def test_the_last_word_said_between_the_look_and_the_line(self):
        # The daemon's own last steps and a hand-over's at the same moment: the line
        # and what the daemon holds are one step with the look at the last word.
        d = self.ended("d25bg10")
        d.goes_to = "terminal"
        self.unchanged(d, d.put_down)
        self.assertIsNone(d.handed_off)


class APictureIsThereWholeOrNotAtAll(unittest.TestCase):
    def setUp(self):
        self.blobs = os.path.join(tempfile.mkdtemp(prefix="mc-test-blobs-"), "blobs")

    def test_a_writer_that_went_away_in_the_middle_leaves_no_picture_under_its_name(self):
        # (As a process that leaves under the write, and as a disk that fills: the
        # file's first part is written and the rest is not.)
        real = bridge.opened_new

        class Half:
            def __init__(self, f):
                self.f = f

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                self.f.close()

            def write(self, raw):
                self.f.write(raw[: len(raw) // 2])
                self.f.flush()
                raise OSError(28, "No space left on device")

        with mock.patch.object(bridge, "opened_new", lambda path, how="w": Half(real(path, how))), \
                mock.patch.object(bridge, "opened_own", lambda path, how="w", *more: Half(real(path, how))):
            self.assertIsNone(bridge.blob_of(PICTURE, "image/png", self.blobs))
        self.assertEqual(os.listdir(self.blobs), [], "a part of a picture stayed")
        # The same picture again: written now, whole.
        path = bridge.blob_of(PICTURE, "image/png", self.blobs)
        self.assertEqual(read(path), bridge.base64.b64decode(PICTURE))
        self.assertEqual(os.listdir(self.blobs), [os.path.basename(path)])

    def test_a_process_that_leaves_under_the_write_leaves_none_either(self):
        # A daemon's own process: a thread writes a picture (a megabyte and more, slowly)
        # while the process leaves. What stays is no file under the picture's name.
        script = (
            "import importlib.util, os, sys, threading, time\n"
            "spec = importlib.util.spec_from_file_location('bridge', os.path.join(sys.argv[1], 'bridge.py'))\n"
            "bridge = importlib.util.module_from_spec(spec)\n"
            "spec.loader.exec_module(bridge)\n"
            "class Slow:\n"
            "    def __init__(self, f):\n"
            "        self.f = f\n"
            "    def __enter__(self):\n"
            "        return self\n"
            "    def __exit__(self, *exc):\n"
            "        self.f.close()\n"
            "    def write(self, raw):\n"
            "        self.f.write(raw[:len(raw) // 2])\n"
            "        self.f.flush()\n"
            "        open(sys.argv[2] + '.there', 'w').close()\n"
            "        time.sleep(30)\n"
            "for name in ('opened_new', 'opened_own'):\n"
            "    real = getattr(bridge, name)\n"
            "    setattr(bridge, name, lambda path, how='w', *more, real=real: Slow(real(path, how)))\n"
            "threading.Thread(target=bridge.blob_of, args=(sys.argv[3], 'image/png', sys.argv[2]), daemon=True).start()\n"
            "deadline = time.time() + 20\n"
            "while not os.path.exists(sys.argv[2] + '.there') and time.time() < deadline:\n"
            "    time.sleep(0.01)\n"
            "os._exit(0 if os.path.exists(sys.argv[2] + '.there') else 3)\n"
        )
        done = tb.subprocess.run([tb.sys.executable, "-c", script, tb.MOD, self.blobs, PICTURE], capture_output=True, text=True, timeout=60)
        self.assertEqual((done.returncode, done.stderr), (0, ""))
        name = os.path.basename(bridge.blob_of(PICTURE, "image/png", os.path.join(tempfile.mkdtemp(prefix="mc-test-blobs-"), "other")))
        left = os.listdir(self.blobs)
        self.assertNotIn(name, left, "the first part of a picture stands under the picture's name")
        # What stayed is the writer's own file beside it, and the next asking writes the picture whole.
        self.assertEqual([one for one in left if not one.endswith(".tmp")], [])
        path = bridge.blob_of(PICTURE, "image/png", self.blobs)
        self.assertEqual((os.path.basename(path), read(path)), (name, bridge.base64.b64decode(PICTURE)))

    def test_what_a_writer_left_beside_it_goes_with_the_old_pictures(self):
        # (tidy_state: every file of a slot's `blobs` that is older than an upload may be.)
        with tb.Served("d25bg20") as d:
            os.makedirs(d.log.blobs, exist_ok=True)
            old, new = os.path.join(d.log.blobs, "aa.png.1.2.tmp"), os.path.join(d.log.blobs, "bb.png.1.2.tmp")
            for path in (old, new):
                with open(path, "wb") as f:
                    f.write(b"half")
            long_ago = tb.time.time() - bridge.OLD_UPLOAD_S - 60
            os.utime(old, (long_ago, long_ago))
            bridge.tidy_state(d.slot)
            self.assertEqual(sorted(os.listdir(d.log.blobs)), ["bb.png.1.2.tmp"])

    def test_the_twins_a_picture_is_written_once_and_named_by_what_it_is(self):
        path = bridge.blob_of(PICTURE, "image/png", self.blobs)
        self.assertEqual((read(path), oct(os.stat(path).st_mode & 0o777)), (bridge.base64.b64decode(PICTURE), "0o600"))
        about = os.stat(path)
        self.assertEqual(bridge.blob_of(PICTURE, "image/png", self.blobs), path)
        self.assertEqual((os.stat(path).st_ino, os.stat(path).st_mtime_ns), (about.st_ino, about.st_mtime_ns))
        self.assertEqual(os.listdir(self.blobs), [os.path.basename(path)])
        # Text that is no base64 leaves nothing; nor is anything written through a link in the folder's place.
        self.assertIsNone(bridge.blob_of("", "image/png", self.blobs))
        elsewhere = tempfile.mkdtemp(prefix="mc-test-blobs-")
        os.symlink(elsewhere, os.path.join(elsewhere, "link"))
        self.assertIsNone(bridge.blob_of(PICTURE, "image/png", os.path.join(elsewhere, "link")))
        self.assertEqual(os.listdir(elsewhere), ["link"])

    def test_a_reader_of_the_sessions_file_behind_the_last_word(self):
        # The one writer outside the two doors, held as it is: its line is not written
        # (the log's door), its picture is (whole, under the name the next daemon's
        # reading of the same file comes to).
        with tb.Served("d25bg21") as d:
            pass
        raw = json.dumps({"type": "user", "message": {"role": "user", "content": [
            {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": PICTURE}}]}}, separators=(",", ":")).encode()
        before = read(d.log.path)
        out = bridge.pictures_out(raw, d.log.blobs)
        d.log.append("h", json.loads(out))
        self.assertEqual(read(d.log.path), before)
        named = json.loads(out)["message"]["content"][0]["source"]["path"]
        self.assertEqual((os.path.dirname(named), read(named)), (d.log.blobs, bridge.base64.b64decode(PICTURE)))
        again = bridge.Log(os.path.join(tempfile.mkdtemp(prefix="mc-test-log-"), "events.jsonl"), d.log.blobs)
        self.addCleanup(again.f.close)
        self.assertEqual(json.loads(bridge.pictures_out(raw, again.blobs))["message"]["content"][0]["source"]["path"], named)


class TheFoldersThePersonTrusted(unittest.TestCase):
    """`trusted.json` is the person's yes, kept for every later start: not the slot's.
    Since 26D1 it is written under the lock every start takes, behind that lock's look
    at the stop: never behind the daemon's last word (test_d26_table holds a `trust`
    at every line of its way)."""

    def test_a_yes_that_came_before_the_stop_is_waited_for_by_the_daemons_last_word(self):
        folder = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-cwd-"))
        with tb.Served("d25bg30", cwd=folder, trusted=False) as d:
            run, = run_of(d)
            inside, go = threading.Event(), threading.Event()
            self.addCleanup(go.set)
            real = bridge.write_json

            def write(path, value):
                if os.path.basename(path) == "trusted.json":
                    inside.set()
                    go.wait(30)
                return real(path, value)

            answered = []
            with mock.patch.object(bridge, "write_json", write):
                asks = threading.Thread(target=lambda: answered.append(bridge.talk("d25bg30", {"op": "trust", "cwd": folder}, timeout=20)))
                asks.start()
                self.assertTrue(inside.wait(10), "the yes never came to its file")
                d.stopping = True
                d.ending.set()
                run.join(1.0)
                self.assertTrue(run.is_alive(), "the daemon's process would have left under the writing of trusted.json")
                # (The pin that turned with 26D1: the last word was said under the writing,
                # and only the process's leaving waited for it.)
                self.assertFalse(d.said_last, "the last word was said under a yes that was being written")
                go.set()
                run.join(20)
                asks.join(20)
            self.assertFalse(run.is_alive())
        self.assertIn(folder, bridge.read_json(os.path.join(bridge.STATE, "trusted.json"), []))
        self.assertEqual([name for name in os.listdir(bridge.STATE) if name.endswith(".tmp")], [])
        # (Its start was refused: the daemon was going. The pane sends it again, and that start finds the yes.)
        self.assertEqual(answered, [{"ok": False, "error": bridge.GOING}])
        self.assertTrue(bridge.folder_trusted(folder, d.env))

    def test_a_yes_that_comes_after_the_stop_writes_nothing(self):
        folder = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-cwd-"))
        with tb.Served("d25bg31", cwd=folder, trusted=False) as d:
            pass
        wrote = []
        with mock.patch.object(bridge, "write_json", lambda path, value: wrote.append(path)):
            self.assertEqual(d.handle({"op": "trust", "cwd": folder}), {"ok": False, "error": bridge.GOING})
        self.assertEqual(wrote, [])
        self.assertNotIn(folder, bridge.read_json(os.path.join(bridge.STATE, "trusted.json"), []))


class TheModeAStartsWordsName(unittest.TestCase):
    def test_the_daemons_modes_are_the_panes(self):
        with open(os.path.join(tb.MOD, "store.js"), encoding="utf-8") as f:
            pane = re.findall(r"'([A-Za-z]+)'", re.search(r"const PERMISSION_MODES = new Set\(\[(.*?)\]\)", f.read(), re.S).group(1))
        self.assertEqual(sorted(bridge.MODES), sorted(pane))
        self.assertEqual(len(pane), 6)

    def test_one_that_is_no_mode_names_none(self):
        # The pin that turned with 26Q2: "the last one that IS a mode" was the pane's rule
        # of pass 25, and the program's is another: with a value that is no mode (or with
        # none) it does not start, and no mode is named. (The whole table, by the
        # program's rules, for the daemon and the pane: test/d26-modes.json.)
        for words in (["--permission-mode", "acceptEdits", "--permission-mode", "sometimes"],
                      ["--permission-mode=plan", "--permission-mode=Plan"],
                      ["--permission-mode", "sometimes"],
                      ["--permission-mode", "plan", "--permission-mode"],
                      ["--permission-mode", "plan", "--permission-mode="],
                      ["--permission-mode", "--permission-mode=plan"],
                      ["--permission-mode", "--verbose", "--permission-mode", "auto"],
                      ["--permission-mode=dontAsk", "--permission-mode", "--debug"]):
            self.assertIsNone(bridge.mode_given(words), words)

    def test_the_reset_line_and_the_starts_own_name_the_same_one(self):
        # d25's one case where the two lines differed: his own arguments end in one that
        # is no mode. (26Q2: both name none then: the program does not start.)
        import test_d25_mode as m

        for n, (mode, args, want) in enumerate(((None, ["--permission-mode", "sometimes"], None), ("acceptEdits", ["--permission-mode", "sometimes"], None),
                                                ("plan", ["--permission-mode=auto", "--permission-mode=never"], None),
                                                ("plan", ["--permission-mode=auto", "--permission-mode=manual"], "default"))):
            d = tb.a_daemon("d25bg4%d" % n, **dict(({"mode": mode} if mode else {}), args=args))
            d.session_id = "sess-d25bg4%d" % n
            d.spawn(None)
            d.handle({"op": "restart", "resume": False, "reason": "clear"})
            said = [one for one in m.lines(d) if one[0] in ("reset", "spawn")][-2:]
            self.assertEqual(said, [("reset", want), ("spawn", want)], (mode, args))


if __name__ == "__main__":
    unittest.main()
