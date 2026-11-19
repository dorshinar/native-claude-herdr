"""The daemon and its two small programs after the fourth pass of the reviews: a log that
starts over while its daemon lives, the reader's burst wait and its installed copy, the
file search on a large repository, and the lines of bridge.py that were written twice.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import io
import json
import os
import random
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stdout
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb

bridge, tail, send = tb.bridge, tb.tail, tb.send


def read(*argv):
    """What tail.py answers to these arguments: its header and its body."""
    raw = io.BytesIO()
    out = io.TextIOWrapper(raw, encoding="utf-8", write_through=True)
    with redirect_stdout(out):
        tail.fast_tail(list(argv))
    head, _, body = raw.getvalue().partition(b"\n")
    return json.loads(head), body


class ASlotsName(unittest.TestCase):
    """One rule for a slot's name, for the daemon, the reader and the sender: small plain
    ASCII letters, digits, "-" and "_"."""

    NOT_NAMES = ("café", "naïve", "٣٣٣", "ünï", "slot²", "ß", "../x", "Upper", "x" * 29, "sp ace", "")

    def test_a_name_with_a_letter_beyond_ascii_is_no_name_for_the_reader_either(self):
        for name in self.NOT_NAMES:
            # (A log under that very name, which must not be read.)
            folder = os.path.join(tb.STATE_HOME, "my-claude", "slots", name) if name and "/" not in name else None
            if folder:
                os.makedirs(folder, exist_ok=True)
                with open(os.path.join(folder, "events.jsonl"), "wb") as f:
                    f.write(b'{"s":1,"t":1,"k":"c","d":{"type":"secret"}}\n')
            self.assertEqual(read(name, "0"), ({"error": "bad slot name"}, b""), name)
            if folder:
                self.assertEqual(os.listdir(folder), ["events.jsonl"], name)  # no `seen` was left there
            # As the sender and the daemon say.
            out = io.StringIO()
            with redirect_stdout(out):
                code = send.main([name, "e30="])
            self.assertEqual((code, json.loads(out.getvalue())["ok"]), (2, False), name)
            with self.assertRaises(SystemExit):
                bridge.slot_dir(name)

    def test_the_names_the_daemon_takes_are_the_readers_and_the_senders(self):
        for name in ("a", "daemon4-live", "x_1-2", "0", "x" * 28):
            tb.a_slot(name)
            self.assertEqual(read(name, "0")[0].get("error"), None, name)
            self.assertTrue(bridge.slot_dir(name).endswith("/" + name))
            out = io.StringIO()
            with redirect_stdout(out):
                code = send.main([name, "e30="])
            self.assertEqual((code, json.loads(out.getvalue()).get("dead")), (0, True), name)


def best(work, runs=5):
    times = []
    for _ in range(runs):
        started = time.perf_counter()
        work()
        times.append(time.perf_counter() - started)
    return min(times)


class TheFileSearchOnWhatManyNamesHold(unittest.TestCase):
    """A word that most names of a repository hold (`src`, one letter): the names that
    hold it are scored where they lie, and only those that are shown are made into text."""

    def test_names_of_one_score_and_length_still_come_by_name(self):
        # Hundreds that hold the word in the same place and are as long: which forty are
        # shown is decided by the names alone, wherever they lie in the list.
        rnd = random.Random(4)
        names = ["lib/%03d_same.py" % n for n in range(600)] + ["same/%04d.py" % n for n in range(300)] + \
                ["x/Same%03d" % n for n in range(300)] + ["docs/säme%02d.md" % n for n in range(50)] + ["same.py", "zz/same"]
        rnd.shuffle(names)
        for kept in ("\n".join(names).encode(), bridge.laid_out([n.encode() for n in names])):
            for query in ("same", "sam", "_same", "same/", "s", "py", "sme", "säme", "x/s"):
                for limit in (40, 7, 2000):
                    self.assertEqual(bridge.search_files(kept, query, limit), tb.ranked_as_before(names, query, limit), (query, limit))

    def test_a_word_that_nearly_every_name_holds_is_searched_faster_than_name_by_name(self):
        # (Before, such a word took as long as scoring every name in a loop, or longer:
        # each name that held it was cut out of the list and decoded.)
        names = ["src/" + name for name in tb.many_names(20000)]
        raw = bridge.laid_out([n.encode() for n in names])
        for query in ("src", "s", "src/"):
            self.assertEqual(bridge.search_files(raw, query, 40), tb.ranked_as_before(names, query, 40), query)
            now, before = best(lambda: bridge.search_files(raw, query, 40)), best(lambda: tb.ranked_as_before(names, query, 40), 2)
            self.assertLess(now * 1.8, before, "%s: %.1f ms now, %.1f ms name by name" % (query, now * 1000, before * 1000))

    def test_many_that_hold_a_word_in_whatever_order_they_lie(self):
        # Once many lines that hold the word were found, the rest is searched for lines
        # short enough to be shown: whichever lines came first, the answer is the same.
        rnd = random.Random(8)
        tails = ["a", "bb.py", "index.ts", "Src.md", "x/y/z.go", "lib/src", "deep/er/still/deeper/file.json", "é.txt"]
        names = ["src/%s%d/%s" % (rnd.choice(["web", "app", "srcs", "x"]), n, rnd.choice(tails)) for n in range(1500)] + \
                ["other/%d.py" % n for n in range(200)] + ["src", "srcfile.py", "a/src.c"]
        orders = {"by name": sorted(names), "short first": sorted(names, key=len), "long first": sorted(names, key=len, reverse=True),
                  "mixed": rnd.sample(names, len(names))}
        with mock.patch.object(bridge, "MANY", 30):
            for order, listed in orders.items():
                for kept in (bridge.laid_out([n.encode() for n in listed]), "\n".join(listed).encode()):
                    for query in ("src", "src/", "rc/", "s", "/", "web", "x/", "src/x", "é", "srcs1", "py"):
                        for limit in (3, 40, 500):
                            self.assertEqual(bridge.search_files(kept, query, limit), tb.ranked_as_before(listed, query, limit),
                                             (order, query, limit))

    def test_nothing_typed_yet_looks_at_the_folders_own_names_only(self):
        names = tb.many_names(20000) + ["Ünï.md", "docs/ö.md"]
        raw = bridge.laid_out([n.encode() for n in names])
        self.assertEqual(bridge.search_files(raw, "", 40), tb.ranked_as_before(names, "", 40))
        # (A list of names is not made for it: that took longer than the search itself.)
        with mock.patch.object(bridge, "names_of", side_effect=AssertionError("every name was decoded")):
            self.assertEqual(bridge.search_files(raw, "", 5), tb.ranked_as_before(names, "", 5))
            self.assertEqual(bridge.search_files("\n".join(names).encode(), "", 5), tb.ranked_as_before(names, "", 5))


class TheListOfFilesAfterATurn(unittest.TestCase):
    def test_the_list_is_renewed_at_a_turns_end_and_no_list_of_names_is_built_for_it(self):
        d, claude = tb.running("d4f7")
        for name in ("one.py", "sub/two.py"):
            os.makedirs(os.path.dirname(os.path.join(d.cwd, name)), exist_ok=True)
            open(os.path.join(d.cwd, name), "w").close()
        d.note_branch = lambda: None
        built = []
        names_of = bridge.names_of
        with mock.patch.object(bridge, "names_of", lambda raw: built.append(1) or names_of(raw)):
            d.on_message({"type": "result", "subtype": "success", "num_turns": 1})
            cache = os.path.join(tb.STATE_HOME, "my-claude", "cache",
                                 "files-%s.txt" % bridge.hashlib.sha1(d.cwd.encode()).hexdigest()[:16])
            self.assertTrue(tb.until(lambda: os.path.exists(cache)))
            # (The thread that listed them is over once the file stands.)
            time.sleep(0.05)
        self.assertEqual(built, [])
        self.assertEqual(sorted(bridge.list_files(d.cwd, 86400)), ["one.py", "sub/two.py"])


class Naps:
    """The reader's clock: every sleep is noted and takes no time, and during the first
    one something happens. Everything else is `time` as it is."""

    def __init__(self, during):
        self.slept = []
        self.during = during

    def __getattr__(self, name):
        return getattr(time, name)

    def sleep(self, seconds):
        self.slept.append(seconds)
        if len(self.slept) == 1:
            self.during()


class ABurstLeavesTogether(unittest.TestCase):
    """While output streams a daemon writes a piece every few hundredths of a second, and
    every read is a start of python on Claude's machine: a read that found news waits a
    moment for what comes right behind it."""

    def test_what_is_written_during_the_burst_wait_leaves_with_the_same_read(self):
        first = b'{"s":1,"t":1,"k":"c","d":{"type":"x","n":1}}\n'
        more = [b'{"s":%d,"t":1,"k":"c","d":{"type":"x","n":%d}}\n' % (n, n) for n in (2, 3)]
        slot = tb.a_slot("d4f6b", [b'{"s":0,"t":1,"k":"b","d":{"type":"bridge"}}\n', first])
        log = os.path.join(slot, "events.jsonl")
        offset = os.path.getsize(log) - len(first)

        def two_more_pieces():
            with open(log, "ab") as f:
                f.write(b"".join(more))

        naps = Naps(two_more_pieces)
        with mock.patch.object(tail, "time", naps):
            head, body = read("d4f6b", str(offset), "--wait", "5")
        self.assertEqual((body, head["from"], head["o"]), (first + b"".join(more), offset, offset + len(first + b"".join(more))))
        # One wait, long enough for the two pieces a daemon writes next (one every 35 ms)
        # and no longer than a person would see.
        self.assertEqual(naps.slept, [tail.BURST_S])
        self.assertGreaterEqual(naps.slept[0], 0.06)
        self.assertLessEqual(naps.slept[0], 0.1)

    def test_a_read_that_does_not_wait_and_a_logs_first_read_leave_at_once(self):
        slot = tb.a_slot("d4f6c", [b'{"s":0,"t":1,"k":"b","d":{"type":"bridge"}}\n', b'{"s":1,"t":1,"k":"c","d":{"type":"x"}}\n'])
        size = os.path.getsize(os.path.join(slot, "events.jsonl"))
        for argv in (("d4f6c", "44"), ("d4f6c", "0", "--wait", "5"), ("d4f6c", "44", "--wait", "0")):
            naps = Naps(lambda: None)
            with mock.patch.object(tail, "time", naps):
                head, _ = read(*argv)
            self.assertEqual((head["o"], naps.slept), (size, []), argv)


# ---------------------------------------------------------------------------------------------
# Lines of bridge.py that were written twice and are written once now: what each must
# still answer.


class WhoIsADaemon(unittest.TestCase):
    """A pid file's number can be anything's after a reboot: the process is known for
    the slot's daemon by its arguments."""

    def a_process(self, *argv):
        child = tb.a_process(*argv)
        self.addCleanup(child.wait)
        self.addCleanup(child.kill)
        return child

    def test_a_daemon_is_known_by_what_it_was_started_with(self):
        daemon = self.a_process("-I", "/x/bridge_abc.py", "serve", "d4h6", "--opts", "e30=")
        other = self.a_process("serve", "another-slot")
        plain = self.a_process("d4h6", "something", "else")
        self.assertTrue(tb.until(lambda: "serve" in bridge.arguments_of(daemon.pid)))
        self.assertEqual((bridge.is_daemon(daemon.pid, "d4h6"), bridge.is_daemon(other.pid, "d4h6"), bridge.is_daemon(plain.pid, "d4h6")),
                         (True, False, False))
        # A slot is not known by a part of another's name.
        self.assertFalse(bridge.is_daemon(daemon.pid, "d4h"))
        daemon.kill()
        daemon.wait()
        self.assertFalse(bridge.is_daemon(daemon.pid, "d4h6"))
        # With the lock not held (a daemon from before the lock) the pid file counts by this.
        slot = tb.a_slot("d4h6")
        with open(os.path.join(slot, "pid"), "w") as f:
            f.write(str(other.pid))
        self.assertIsNone(bridge.daemon_pid("d4h6"))
        mine = self.a_process("serve", "d4h6")
        self.assertTrue(tb.until(lambda: "serve" in bridge.arguments_of(mine.pid)))
        with open(os.path.join(slot, "pid"), "w") as f:
            f.write(str(mine.pid))
        self.assertEqual(bridge.daemon_pid("d4h6"), mine.pid)

    def where_ps_is_asked(self, said):
        """As on a machine without /proc: `ps` is asked, and answers this (an error: it
        could not be run)."""
        def run(argv, **how):
            self.asked.append(argv)
            if isinstance(said, Exception):
                raise said
            return subprocess.CompletedProcess(argv, 0, stdout=said if how.get("text") else said.encode(), stderr="")

        def no_proc(path, *a, **k):
            if str(path).startswith("/proc/"):
                raise FileNotFoundError(path)
            return real_open(path, *a, **k)

        self.asked = []
        real_open, real_isdir = open, os.path.isdir
        return (mock.patch.object(bridge.subprocess, "run", run), mock.patch("builtins.open", no_proc),
                mock.patch.object(bridge.os.path, "isdir", lambda p: False if p == "/proc/self" else real_isdir(p)))

    def test_where_ps_is_asked_its_answer_is_read_the_same(self):
        a, b, c = self.where_ps_is_asked("/usr/bin/python3 -I /x/bridge_abc.py serve d4h6m --opts e30=\n")
        with a, b, c:
            self.assertEqual((bridge.is_daemon(4242, "d4h6m"), bridge.is_daemon(4242, "other")), (True, False))
        self.assertEqual({argv[0] for argv in self.asked}, {"ps"})
        self.assertTrue(all("4242" in argv for argv in self.asked))
        # A process that is gone: `ps` names nothing.
        a, b, c = self.where_ps_is_asked("")
        with a, b, c:
            self.assertFalse(bridge.is_daemon(4242, "d4h6m"))

    def test_a_process_nothing_can_be_asked_about_is_taken_for_the_daemon(self):
        # No /proc and no `ps`: the pid file is believed, as it was before either was asked.
        a, b, c = self.where_ps_is_asked(FileNotFoundError("ps"))
        with a, b, c:
            self.assertTrue(bridge.is_daemon(4242, "d4h6n"))
            # (Its arguments are still none for whoever asks for them.)
            self.assertEqual(list(bridge.arguments_of(4242)), [])


@unittest.skipUnless(os.path.exists("/proc/self/stat"), "no /proc here")
class HowAProcessStands(unittest.TestCase):
    """What /proc says of a process: its parent, whether it was stopped, whether it is
    over and waits to be collected."""

    def stands(self, pid):
        return bridge.parent_pid(pid), bridge.is_stopped(pid), bridge.has_ended(pid)

    def test_running_stopped_over_and_gone(self):
        child = subprocess.Popen([sys.executable, "-c", "import time\ntime.sleep(60)"])
        self.addCleanup(child.wait)
        self.addCleanup(child.kill)
        self.assertEqual(self.stands(child.pid), (os.getpid(), False, False))
        os.kill(child.pid, signal.SIGSTOP)
        os.waitpid(child.pid, os.WUNTRACED)
        self.assertEqual(self.stands(child.pid), (os.getpid(), True, False))
        os.kill(child.pid, signal.SIGCONT)
        child.kill()
        # Over, and not collected yet: its number is still there.
        self.assertTrue(tb.until(lambda: bridge.has_ended(child.pid)))
        self.assertEqual(self.stands(child.pid), (os.getpid(), False, True))
        child.wait()
        self.assertEqual(self.stands(child.pid), (None, False, False))
        self.assertEqual(bridge.parents_of(child.pid), None)

    def test_a_name_with_brackets_and_letters_in_it_is_not_taken_for_the_fields(self):
        # /proc writes "pid (name) state parent …", and the name is the program's own:
        # this one's reads like a process that ended, whose parent is 7.
        folder = tempfile.mkdtemp(prefix="mc-test-name-")
        named = os.path.join(folder, "x) Z 7 (y")
        os.symlink("/bin/sleep" if os.path.exists("/bin/sleep") else "/usr/bin/sleep", named)
        child = subprocess.Popen([named, "60"])
        self.addCleanup(child.wait)
        self.addCleanup(child.kill)

        def stat():
            with open("/proc/%d/stat" % child.pid) as f:
                return f.read()

        self.assertTrue(tb.until(lambda: ") Z 7 (" in stat()), stat())  # (once it runs the program of that name)
        self.assertEqual(self.stands(child.pid), (os.getpid(), False, False))
        os.kill(child.pid, signal.SIGSTOP)
        os.waitpid(child.pid, os.WUNTRACED)
        self.assertEqual(self.stands(child.pid), (os.getpid(), True, False))
        os.kill(child.pid, signal.SIGCONT)


def refusal(d, claude, subtype, error=None):
    """Claude Code says no to the daemon's request of that kind, with a reason or without."""
    rid = claude.asked(subtype)[-1]["request_id"]
    inner = {"subtype": "error", "request_id": rid}
    if error:
        inner["error"] = error
    d.on_message({"type": "control_response", "response": inner})


class WhatClaudeCodeIsAskedForACommand(unittest.TestCase):
    """/cd, /add-dir and a rewind of the files each ask Claude Code and wait: what the
    command answers when Claude Code says yes, says no (with a reason or without), or
    says nothing."""

    def asked(self, d, claude, cmd, subtype):
        """The command on a thread of its own, once Claude Code has its question; answers
        a function that waits for the command's reply."""
        before = len(claude.asked(subtype))
        reply = tb.apart(lambda: d.handle(cmd))
        self.assertTrue(tb.until(lambda: len(claude.asked(subtype)) > before))
        return lambda: reply()[0]

    def test_a_change_of_folder(self):
        d, claude = tb.running("d4h6cd")
        d.note_branch = lambda: None
        there = tempfile.mkdtemp(prefix="mc-test-there-")
        reply = self.asked(d, claude, {"op": "cd", "path": there}, "set_cwd")
        self.assertEqual(claude.asked("set_cwd")[-1]["request"], {"subtype": "set_cwd", "path": there})
        tb.answer_to(d, claude, "set_cwd", {"status": "ok", "cwd": there, "changed": True})
        self.assertEqual(reply(), {"ok": True, "result": {"status": "ok", "cwd": there, "changed": True}})
        self.assertEqual((d.cwd, d.opts["cwd"], tb.notes(d, "moved")), (there, there, [{"type": "moved", "cwd": there}]))
        # A folder that must be trusted first: the answer goes back as it is, nothing moves.
        other = tempfile.mkdtemp(prefix="mc-test-other-")
        reply = self.asked(d, claude, {"op": "cd", "path": other, "trusted": other}, "set_cwd")
        self.assertEqual(claude.asked("set_cwd")[-1]["request"],
                         {"subtype": "set_cwd", "path": other, "trust_accepted": True, "trusted_directory": other})
        tb.answer_to(d, claude, "set_cwd", {"status": "needs_trust", "directory": other})
        self.assertEqual((reply(), d.cwd), ({"ok": True, "result": {"status": "needs_trust", "directory": other}}, there))
        # A yes that says nothing more.
        reply = self.asked(d, claude, {"op": "cd", "path": other}, "set_cwd")
        tb.answer_to(d, claude, "set_cwd")
        self.assertEqual((reply(), d.cwd), ({"ok": True, "result": {}}, there))
        # No, with a reason and without.
        reply = self.asked(d, claude, {"op": "cd", "path": "/nowhere"}, "set_cwd")
        refusal(d, claude, "set_cwd", "no such directory: /nowhere")
        self.assertEqual(reply(), {"ok": False, "error": "no such directory: /nowhere"})
        reply = self.asked(d, claude, {"op": "cd", "path": "/nowhere"}, "set_cwd")
        refusal(d, claude, "set_cwd")
        self.assertEqual(reply(), {"ok": False, "error": "the folder could not be changed"})
        # Nothing: Claude Code ended before it answered.
        reply = self.asked(d, claude, {"op": "cd", "path": other}, "set_cwd")
        claude.end(0)
        self.assertEqual((reply(), d.cwd), ({"ok": False, "error": "no answer from Claude Code"}, there))

    def test_another_working_folder(self):
        d, claude = tb.running("d4h6ad")
        extra, more = (os.path.realpath(tempfile.mkdtemp(prefix="mc-test-extra-")) for _ in range(2))
        self.assertEqual(d.handle({"op": "adddir", "path": "/no/such/folder"}), {"ok": False, "error": "no such folder: /no/such/folder"})
        reply = self.asked(d, claude, {"op": "adddir", "path": extra}, "apply_flag_settings")
        self.assertEqual(claude.asked("apply_flag_settings")[-1]["request"]["settings"], {"permissions": {"additionalDirectories": [extra]}})
        tb.answer_to(d, claude, "apply_flag_settings")
        self.assertEqual(reply(), {"ok": True, "dirs": [extra], "path": extra})
        self.assertEqual((d.opts["add_dirs"], tb.notes(d, "dirs")), ([extra], [{"type": "dirs", "dirs": [extra], "added": extra}]))
        # No, with a reason and without: the folder is not kept for later starts either.
        reply = self.asked(d, claude, {"op": "adddir", "path": more}, "apply_flag_settings")
        refusal(d, claude, "apply_flag_settings", "not allowed by policy")
        self.assertEqual(reply(), {"ok": False, "error": "not allowed by policy"})
        reply = self.asked(d, claude, {"op": "adddir", "path": more}, "apply_flag_settings")
        refusal(d, claude, "apply_flag_settings")
        self.assertEqual(reply(), {"ok": False, "error": "Claude Code did not take the folder"})
        # Nothing, which is said in the same words.
        reply = self.asked(d, claude, {"op": "adddir", "path": more}, "apply_flag_settings")
        claude.end(0)
        self.assertEqual(reply(), {"ok": False, "error": "Claude Code did not take the folder"})
        self.assertEqual((d.opts["add_dirs"], len(tb.notes(d, "dirs"))), ([extra], 1))
        # With no Claude Code running nobody is asked: the folder is for the next start.
        self.assertTrue(tb.until(lambda: d.state == "exited"))
        self.assertEqual(d.handle({"op": "adddir", "path": more}), {"ok": True, "dirs": [extra, more], "path": more})

    def rewinding(self, slot):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-" + slot, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1"), tb.said_by("user", "u2", "a1")])
        d = tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot)
        d.spawn(d.session_id)
        return d, d.started[-1]

    def test_a_rewind_of_the_files(self):
        d, claude = self.rewinding("d4h6rw")
        files = {"filesChanged": ["a.py"], "insertions": 3, "deletions": 1}
        # Which files would change.
        reply = self.asked(d, claude, {"op": "rewind", "uuid": "u2", "dry": True, "code": True}, "rewind_files")
        self.assertEqual(claude.asked("rewind_files")[-1]["request"], {"subtype": "rewind_files", "user_message_id": "u2", "dry_run": True})
        tb.answer_to(d, claude, "rewind_files", files)
        self.assertEqual(reply(), {"ok": True, "files": files})
        # A no to that question is an answer to show, with its reason or the daemon's words.
        reply = self.asked(d, claude, {"op": "rewind", "uuid": "u2", "dry": True, "code": True}, "rewind_files")
        refusal(d, claude, "rewind_files", "No file checkpoint found for this message")
        self.assertEqual(reply(), {"ok": True, "files": None, "files_error": "No file checkpoint found for this message"})
        reply = self.asked(d, claude, {"op": "rewind", "uuid": "u2", "dry": True}, "rewind_files")
        refusal(d, claude, "rewind_files")
        self.assertEqual(reply(), {"ok": True, "files": None, "files_error": "the files could not be rewound"})
        # The files themselves: a no is a failure, and the conversation stays as it is.
        reply = self.asked(d, claude, {"op": "rewind", "uuid": "u2", "code": True, "conversation": True}, "rewind_files")
        self.assertEqual(claude.asked("rewind_files")[-1]["request"]["dry_run"], False)
        refusal(d, claude, "rewind_files", "No file checkpoint found for this message")
        self.assertEqual(reply(), {"ok": False, "error": "No file checkpoint found for this message"})
        self.assertEqual((len(d.started), tb.notes(d, "reset")), (1, []))
        # A yes: the files, and then the conversation.
        reply = self.asked(d, claude, {"op": "rewind", "uuid": "u2", "code": True, "conversation": True}, "rewind_files")
        tb.answer_to(d, claude, "rewind_files", files)
        self.assertEqual(reply(), {"ok": True, "files": files})
        self.assertEqual((len(d.started), tb.notes(d, "reset")[-1]["at"]), (2, "a1"))

    def test_a_rewind_that_gets_no_answer_is_a_failure_whatever_was_asked(self):
        for n, cmd in enumerate(({"dry": True}, {"dry": True, "code": True}, {"code": True}, {"code": True, "conversation": True})):
            d, claude = self.rewinding("d4h6rn%d" % n)
            reply = self.asked(d, claude, dict({"op": "rewind", "uuid": "u2"}, **cmd), "rewind_files")
            claude.end(0)
            self.assertEqual(reply(), {"ok": False, "error": "no answer from Claude Code"}, cmd)
            self.assertEqual((len(d.started), tb.notes(d, "reset")), (1, []), cmd)


class ACommandThatWouldStartClaudeCode(unittest.TestCase):
    """A message, a restart, a rewind of the conversation and the answer to the folder's
    question each end or start Claude Code. One rule for all four: under the one lock; a
    daemon that is being stopped starts nothing and says "send that again"; a start that
    came to nothing because the conversation is open elsewhere says where."""

    def commands(self, d):
        return ({"op": "restart", "resume": True, "reason": "restart"},
                {"op": "rewind", "uuid": "u2", "conversation": True},
                {"op": "user", "text": "hello", "uuid": "m-%s" % d.slot},
                {"op": "trust", "cwd": d.cwd})

    def a_conversation(self, slot, **opts):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-" + slot, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1"), tb.said_by("user", "u2", "a1")])
        return tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot, **opts)

    def test_a_daemon_that_is_being_stopped_answers_at_once_though_the_lock_is_held(self):
        # (The lock is held for seconds by whoever ends Claude Code: the answer does not wait for it.)
        d = self.a_conversation("d4h6g1")
        d.spawn(d.session_id)
        d.stopping = True
        going = {"ok": False, "error": bridge.GOING}
        holding, release = threading.Event(), threading.Event()

        def hold():
            with d.starting:
                holding.set()
                release.wait(20)

        holder = threading.Thread(target=hold)
        holder.start()
        self.assertTrue(holding.wait(5))
        try:
            started = time.time()
            self.assertEqual(tb.apart(*[lambda cmd=cmd: d.handle(cmd) for cmd in self.commands(d)])(), [going] * 4)
            self.assertLess(time.time() - started, 5)
        finally:
            release.set()
            holder.join(5)
        self.assertEqual((len(d.started), tb.notes(d, "reset")), (1, []))

    def test_a_conversation_that_is_open_elsewhere_is_said_to_each_of_them(self):
        terminal = tb.a_process("claude", "--resume", "sess-d4h6e1")
        self.addCleanup(terminal.wait)
        self.addCleanup(terminal.kill)
        d = self.a_conversation("d4h6e1")
        self.assertFalse(d.spawn(d.session_id))
        where = "this conversation is open in a terminal (claude, pid %d): quit Claude Code there, then send that again" % terminal.pid
        restart, rewind, user, _ = self.commands(d)
        for cmd in (restart, rewind, user):
            self.assertEqual(d.handle(cmd), {"ok": False, "error": where}, cmd["op"])
        self.assertEqual((d.started, d.written), ([], []))
        # The folder's question, answered where the conversation is in a terminal.
        terminal2 = tb.a_process("claude", "--resume", "sess-d4h6e2")
        self.addCleanup(terminal2.wait)
        self.addCleanup(terminal2.kill)
        d = self.a_conversation("d4h6e2", trusted=False)
        self.assertTrue(d.spawn(d.session_id))  # the question is asked
        self.assertEqual(d.wants_trust, "sess-d4h6e2")
        self.assertEqual(d.handle({"op": "trust", "cwd": d.cwd}), {
            "ok": False, "error": where.replace(str(terminal.pid), str(terminal2.pid))})
        self.assertEqual((d.started, d.wants_trust), ([], None))

    def test_the_folders_answer_that_waited_out_a_start_while_a_stop_came_is_told_to_come_again(self):
        d = self.a_conversation("d4h6g2", trusted=False)
        d.spawn(d.session_id)
        lock = tb.Watched(d)
        with lock:  # a start is under way
            waiting = tb.apart(lambda: d.handle({"op": "trust", "cwd": d.cwd}))
            self.assertTrue(lock.waiters(1))
            d.stopping = True  # a stop arrived meanwhile
        self.assertEqual(waiting(), [{"ok": False, "error": bridge.GOING}])
        # Nothing was started; the yes itself is kept, and the question still stands for
        # the daemon that comes next.
        self.assertEqual((d.started, d.wants_trust), ([], "sess-d4h6g2"))
        self.assertTrue(bridge.folder_trusted(d.cwd))

    def test_a_restart_that_is_told_to_come_again_changed_nothing(self):
        d = self.a_conversation("d4h6g3", model="haiku")
        d.spawn(d.session_id)
        before = json.loads(json.dumps(d.opts))
        lock = tb.Watched(d)
        with lock:
            waiting = tb.apart(lambda: d.handle({"op": "restart", "resume": True, "model": "opus", "mode": "plan", "worktree": "w1"}))
            self.assertTrue(lock.waiters(1))
            d.stopping = True
        self.assertEqual(waiting(), [{"ok": False, "error": bridge.GOING}])
        # The slot's options are what the next daemon starts with: a command that was not
        # carried out has not changed them (it is sent again, to that one).
        self.assertEqual((d.opts, d.worktree_next, len(d.started)), (before, None, 1))

    def test_a_stop_that_came_while_a_start_was_waited_out_is_said_before_a_terminal_found_earlier(self):
        terminal = tb.a_process("claude", "--resume", "sess-d4h6g4")
        self.addCleanup(terminal.wait)
        self.addCleanup(terminal.kill)
        d = self.a_conversation("d4h6g4")
        self.assertFalse(d.spawn(d.session_id))
        self.assertIn("terminal", d.elsewhere)
        lock = tb.Watched(d)
        restart, rewind, user, _ = self.commands(d)
        with lock:
            waiting = tb.apart(lambda: d.handle(restart), lambda: d.handle(rewind), lambda: d.handle(user))
            self.assertTrue(lock.waiters(3))
            d.stopping = True
        # (The next daemon looks for the terminal itself, and says so if it is still there.)
        self.assertEqual(waiting(), [{"ok": False, "error": bridge.GOING}] * 3)


if __name__ == "__main__":
    unittest.main()
