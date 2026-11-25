"""24D4: nothing is written into the slot behind the daemon's last word.

The daemon's end says `bridge_exit` and saves the slot's file once more; then its process
leaves. A thread that was not waited for wrote behind that: a "!" line that ended by
itself as the daemon ended had left the count of the lines that run (so the end did not
list it among those to wait for: `lines_say`) and stood before its closing save, which it
made while the process left: `meta.json.<pid>.<thread>.tmp` stayed in the slot (the
walk's seed 247, one walk in fifty of that seed, one in seven hundred of all).

The rule is at the two doors, not at a caller: `Daemon.save` (the slot's file) and
`Log.append` / `Log.again` (the log) are nothing once the last word is said, each looked
at under the lock its file is written under: a writing that is under way is over before
the last one begins, and none begins behind it.
Run: timeout 120 python3 -m unittest discover -s test -p 'test_d25_last.py' -v
"""
import ast
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest import mock

import test_bridge as tb

bridge = tb.bridge


def slot_file(d):
    return os.path.join(d.dir, "meta.json")


def read(path):
    with open(path, "rb") as f:
        return f.read()


def half_written(d):
    return [name for name in os.listdir(d.dir) if name.endswith(".tmp")]


class Lines(dict):
    """`Daemon.shell_lines` with a place to stand: a line's thread comes here when its
    row is written and it is counted no more, right before its closing save."""

    def __init__(self):
        dict.__init__(self)
        self.there, self.go = threading.Event(), threading.Event()

    def pop(self, *key):
        out = dict.pop(self, *key)
        self.there.set()
        self.go.wait(40)
        return out


def threads_of(d, name):
    return [t for t in threading.enumerate() if getattr(getattr(t, "_target", None), "__self__", None) is d and t._target.__name__ == name]


class NothingIsWrittenBehindTheLastWord(unittest.TestCase):
    def ended(self, slot):
        """A daemon that ran and has ended by a `stop`: `run` has returned."""
        with tb.Served(slot) as d:
            d.env["SHELL"] = "/bin/sh"
        self.assertEqual(tb.kinds(d)[-1], "bridge_exit")
        return d

    def test_a_line_that_stood_before_its_closing_save_writes_nothing_behind_the_last_one(self):
        with tb.Served("d25l1") as d:
            d.env["SHELL"] = "/bin/sh"
            d.shell_lines = lines = Lines()
            self.addCleanup(lines.go.set)
            self.assertEqual(d.handle({"op": "bash", "command": "echo hi", "uuid": "r1", "timeout": 20}), {"ok": True})
            self.assertTrue(lines.there.wait(15), "the line did not come to its end")
            line = threads_of(d, "answered_shell")
            self.assertEqual(len(line), 1)
        # `run` has returned: the last word is said and the last save made, with the
        # line's thread still before its own.
        self.assertTrue(line[0].is_alive())
        self.assertEqual([e["d"].get("type") for e in tb.log_of(d) if e["k"] == "b" and e["d"].get("type") in ("bash_done", "bridge_exit")],
                         ["bash_done", "bridge_exit"])
        path = slot_file(d)
        before = (os.stat(path).st_ino, read(path))
        kept = json.loads(before[1])
        self.assertEqual((kept["state"], kept["shells"], kept["jobs"], kept["stopping"], kept["shells_ended"]), ("stopped", 0, [], True, True))
        wrote = []
        real = bridge.write_json
        with mock.patch.object(bridge, "write_json", lambda path, value: (wrote.append(os.path.basename(path)), real(path, value))[1]):
            lines.go.set()
            line[0].join(15)
        self.assertFalse(line[0].is_alive())
        # Not written again: the same file (a save puts a new one in its place), the
        # same bytes, nothing beside it.
        self.assertEqual(wrote, [])
        self.assertEqual((os.stat(path).st_ino, read(path)), before)
        self.assertEqual(half_written(d), [])

    def test_no_save_of_any_caller_behind_the_last_one(self):
        d = self.ended("d25l2")
        path = slot_file(d)
        before = (os.stat(path).st_ino, read(path))
        # What late threads do: the word that Claude Code left, a mode that was chosen,
        # a job that ended, a command's own save.
        d.state, d.mode, d.title = "idle", "plan", "late"
        d.save()
        d.mode_chosen({"subtype": "success", "response": {"mode": "plan"}})
        d.tend_left()
        threads = [threading.Thread(target=d.save) for _ in range(8)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(10)
        self.assertEqual((os.stat(path).st_ino, read(path)), before)
        self.assertEqual(json.loads(before[1])["state"], "stopped")
        self.assertEqual(half_written(d), [])

    def test_the_last_save_is_made_and_says_how_the_daemon_ended(self):
        # (The twin: the rule does not take the daemon's own closing save with it.)
        with tb.Served("d25l3") as d:
            saved = []
            real = d.save
            d.save = lambda *a, **k: (saved.append((d.said_last, a, k)), real(*a, **k))[1]
        self.assertEqual([one for one in saved if one[0]], [(True, (), {"last": True})])
        kept = bridge.read_json(slot_file(d), {})
        self.assertEqual((kept["state"], kept["stopping"], kept["shells_ended"]), ("stopped", True, True))

    def test_a_save_under_way_is_over_before_the_last_one(self):
        # A writing that began before the last word is not cut by it: the daemon's end
        # waits for it, and then writes its own picture, the last.
        with tb.Served("d25l4") as d:
            run = threads_of(d, "run")
            inside, go = threading.Event(), threading.Event()
            self.addCleanup(go.set)
            real = bridge.write_json
            order = []

            def write(path, value):
                me = threading.current_thread().name
                if me == "early":
                    inside.set()
                    go.wait(30)
                order.append((me, value.get("state")))
                return real(path, value)

            with mock.patch.object(bridge, "write_json", write):
                early = threading.Thread(target=d.save, name="early")
                early.start()
                self.assertTrue(inside.wait(10))
                # (As a signal ends it: a `stop` saves on its own thread first, and
                # would stand behind the same writing.)
                d.stopping = True
                d.ending.set()
                run[0].join(1.5)
                self.assertTrue(run[0].is_alive(), "the daemon ended over a save that was under way")
                self.assertFalse(d.said_last)
                go.set()
                early.join(10)
                run[0].join(20)
            self.assertFalse(run[0].is_alive())
        # (Not "the first of all": on a loaded machine the daemon's own save behind its
        # start of Claude Code may come after this test's hand is on write_json, and
        # before `early`: seen once in pass 26, in a whole run.)
        who = [name for name, _state in order]
        self.assertEqual(who.count("early"), 1)
        self.assertLess(who.index("early"), len(who) - 1)
        self.assertEqual(order[-1][1], "stopped")
        self.assertEqual(bridge.read_json(slot_file(d), {})["state"], "stopped")
        self.assertEqual(half_written(d), [])

    def test_no_line_of_any_kind_behind_the_last_word(self):
        d = self.ended("d25l5")
        before = read(d.log.path)
        seq = d.log.seq
        # The threads that read Claude Code and the commands' own write their lines at
        # the log itself: a message of Claude Code, a card, the person's message, a note.
        d.log.append("c", {"type": "assistant", "message": {"role": "assistant", "content": [{"type": "text", "text": "late"}]}})
        d.log.append("c", {"type": "control_request", "request_id": "q1", "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": {}}})
        d.log.append("u", {"type": "user", "uuid": "u-late", "text": "late"})
        d.log.append("b", {"type": "stderr", "text": "late"})
        d.note("exit", code=0)
        self.assertEqual(read(d.log.path), before)
        self.assertEqual(d.log.seq, seq)
        self.assertEqual(tb.kinds(d).count("bridge_exit"), 1)

    def test_a_long_line_behind_the_last_word_writes_no_picture_either(self):
        d = self.ended("d25l6")
        picture = {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "iVBORw0KGgo=" * 400}}
        d.log.append("c", {"type": "user", "message": {"role": "user", "content": [picture]}})
        self.assertEqual(os.listdir(d.log.blobs) if os.path.isdir(d.log.blobs) else [], [])

    def test_the_twin_a_picture_before_the_last_word_is_kept(self):
        with tb.Served("d25l7") as d:
            picture = {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "iVBORw0KGgo=" * 400}}
            d.log.append("c", {"type": "user", "message": {"role": "user", "content": [picture]}})
            self.assertEqual(len(os.listdir(d.log.blobs)), 1)

    def test_the_log_does_not_start_over_behind_the_last_word(self):
        d = self.ended("d25l8")
        before = (os.stat(d.log.path).st_ino, read(d.log.path))
        gen = read(os.path.join(d.dir, "gen"))
        self.assertFalse(d.log.again([d.log.line("b", {"type": "bridge"})], d.log.seq))
        self.assertEqual((os.stat(d.log.path).st_ino, read(d.log.path)), before)
        self.assertEqual(read(os.path.join(d.dir, "gen")), gen)
        self.assertEqual(sorted(name for name in os.listdir(d.dir) if name.endswith((".again", ".tmp"))), [])

    def test_the_twin_a_log_starts_over_while_the_daemon_lives(self):
        with tb.Served("d25l9") as d:
            # (Until no line of the daemon's start came between the count and the asking.)
            self.assertTrue(tb.until(lambda: d.log.again([d.log.line("b", {"type": "bridge", "again": True})], d.log.seq), 10))
            self.assertEqual(tb.log_of(d)[0]["d"], {"type": "bridge", "again": True})

    def test_only_the_last_word_shuts_the_log(self):
        # (A line that only names itself so, written by somebody else, shuts nothing:
        # the log is shut by whoever says that this line is its last.)
        with tb.Served("d25l10") as d:
            d.log.append("c", {"type": "bridge_exit"})
            d.log.append("u", {"type": "bridge_exit"})
            d.note("info", text="still here")
            self.assertEqual(tb.kinds(d)[-1], "info")


class TheSlotsFileHasOneDoor(unittest.TestCase):
    """The reviewer's table (every `save()` and every thread of bridge.py) as a rule the
    source is held to: inside the daemon the slot's file is written by `save` alone, and
    the log's lines by `Log.append` alone, so the rule at those two holds for every
    caller and every thread there is and will be."""

    def setUp(self):
        with open(os.path.join(tb.MOD, "bridge.py"), encoding="utf-8") as f:
            self.tree = ast.parse(f.read())

    def within(self, name):
        return [node for node in self.tree.body if isinstance(node, ast.ClassDef) and node.name == name][0]

    def callers(self, cls, called):
        found = []
        for fn in ast.walk(cls):
            if not isinstance(fn, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            for node in ast.walk(fn):
                if isinstance(node, ast.Call):
                    f = node.func
                    if (f.attr if isinstance(f, ast.Attribute) else getattr(f, "id", None)) == called:
                        found.append(fn.name)
        return sorted(set(found))

    def test_the_daemon_writes_its_file_in_save_alone(self):
        self.assertEqual(self.callers(self.within("Daemon"), "write_json"), ["save"])

    def test_the_log_is_written_by_put_alone_which_append_and_owed_call(self):
        log = self.within("Log")
        self.assertEqual(self.callers(log, "put"), ["append", "owed"])
        self.assertEqual(self.callers(log, "in_parts"), ["again", "put"])
        # …and `owed` by `append`, and by the daemon's own look, which is over where its
        # last word is said.
        self.assertEqual(self.callers(log, "owed"), ["append"])
        self.assertEqual(self.callers(self.within("Daemon"), "owed"), ["tend_log"])


# A daemon in a process of its own, as `ensure` has one started (see test_d22): a "!"
# line that ends by itself stands before its closing save (it is counted no more: the
# end does not wait for it) until `run` has returned, and then makes it on a disk that is
# slow for that one rename, while the process leaves.
# Arguments: the mod folder, the folder, the slot.
A_STAND_IN = ("import json,sys\n"
              "for line in sys.stdin:\n"
              "    m = json.loads(line)\n"
              "    if m.get('type') == 'control_request':\n"
              "        print(json.dumps({'type': 'control_response', 'response': {'subtype': 'success', 'request_id': m['request_id'], 'response': {}}}), flush=True)\n")
A_DAEMON_WHOSE_LINE_SAVES_LATE = """
import json, os, subprocess, sys, threading, time
sys.path.insert(0, sys.argv[1])
import bridge
cwd, slot = sys.argv[2:4]
bridge.trust_folder(cwd)
d = bridge.Daemon(slot, {"cwd": cwd})
d.env, d.env_from = {"PATH": os.environ.get("PATH", ""), "SHELL": "/bin/sh", "CLAUDE_CONFIG_DIR": os.environ["CLAUDE_CONFIG_DIR"]}, "test"
d.note_branch = lambda: None
d.vouch = lambda folder, env: None
d.say = lambda text: None
d.launch = lambda argv, env: subprocess.Popen([sys.executable, "-I", "-S", "-c", %r], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                              stderr=subprocess.PIPE, bufsize=0, start_new_session=True)
there, go, late = threading.Event(), threading.Event(), threading.Event()


class Lines(dict):
    def pop(self, *key):
        out = dict.pop(self, *key)
        there.set()
        go.wait(40)
        return out


d.shell_lines = Lines()
rename = os.replace


def slow(src, dst):
    if late.is_set() and threading.current_thread() is not threading.main_thread() and str(src).endswith(".tmp"):
        time.sleep(40)
    return rename(src, dst)


os.replace = slow


def until(test, seconds):
    deadline = time.time() + seconds
    while not test() and time.time() < deadline:
        time.sleep(0.01)
    return test()


def drive():
    try:
        assert until(lambda: os.path.exists(os.path.join(d.dir, "sock")) and d.up.is_set(), 20), "no start"
        assert d.handle({"op": "bash", "command": "echo hi", "uuid": "r1", "timeout": 60}) == {"ok": True}
        assert there.wait(20), "the line did not come to its end"
        assert d.handle({"op": "stop"}) == {"ok": True}
    except BaseException as e:
        sys.stderr.write("drive: %%r\\n" %% (e,))
        d.stopping = True


driver = threading.Thread(target=drive, daemon=True)
driver.start()
d.run()
driver.join(10)
late.set()
go.set()
time.sleep(0.5)
""" % A_STAND_IN


class ADaemonsProcessThatLeavesUnderALateSave(unittest.TestCase):
    def test_nothing_half_written_stays_in_the_slot(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        slot = "d25lp1"
        done = subprocess.run([sys.executable, "-c", A_DAEMON_WHOSE_LINE_SAVES_LATE, tb.MOD, cwd, slot], capture_output=True, text=True,
                              timeout=90, cwd=cwd, stdin=subprocess.DEVNULL)
        self.assertEqual((done.returncode, done.stderr[-2000:]), (0, ""))
        folder = bridge.slot_dir(slot)
        with open(os.path.join(folder, "events.jsonl"), encoding="utf-8") as f:
            lines = [json.loads(line) for line in f if line.strip()]
        kinds = [line["d"].get("type") for line in lines if line["k"] == "b" and line["d"].get("type") in ("bash_done", "bridge_exit")]
        self.assertEqual(kinds, ["bash_done", "bridge_exit"])
        self.assertEqual(lines[-1]["d"].get("type"), "bridge_exit")
        self.assertEqual([name for name in os.listdir(folder) if name.endswith(".tmp")], [])
        kept = bridge.read_json(os.path.join(folder, "meta.json"), {})
        self.assertEqual((kept["state"], kept["shells"], kept["jobs"], kept["stopping"], kept["shells_ended"]), ("stopped", 0, [], True, True))


if __name__ == "__main__":
    unittest.main()
