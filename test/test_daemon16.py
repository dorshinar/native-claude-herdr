"""Pass 9, the daemon's side (9D1, 9D2 = 9S3, 9S4, 9S1's code step, 9D3, 9S6, 9S2's part
in bridge.py).
Run: python3 -B -m unittest discover -s test -p 'test_daemon16.py'
"""
import base64
import hashlib
import json
import os
import random
import re
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import threading
import time
import types
import unittest
from unittest import mock

import test_bridge as tb
from test_daemon11 import started_by_ensure
from test_daemon13 import checkpoint, row

bridge = tb.bridge


def words(d):
    """The conversation as the daemon's log last read it back: each message's words."""
    log = tb.log_of(d)
    begun = max(n for n, e in enumerate(log) if e["d"].get("type") == "history_begin")
    out = []
    for e in log[begun:]:
        if e["k"] == "h":
            content = e["d"]["message"]["content"]
            out.append(content if isinstance(content, str) else content[0]["text"])
    return out


class ARefusalReadsTheConversationBackAsAStartWould(unittest.TestCase):
    """9D1: a daemon started for a command that it then refused read the conversation
    back by the slot's cut without looking whether the cut still holds. After "Go back",
    a "!" line and sleep (Claude Code's last checkpoint then names the line), the pane
    was shown the conversation without the "!" rows until the next wake."""

    def held(self, slot, entries, **cut):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        sid = "sess-%s-%d" % (slot, os.getpid())
        tb.transcript(sid, cwd, entries)
        os.makedirs(bridge.slot_dir(slot), exist_ok=True)
        open(os.path.join(bridge.slot_dir(slot), "events.jsonl"), "a").close()
        bridge.write_json(os.path.join(bridge.slot_dir(slot), "meta.json"),
                          {"session_id": sid, "cwd": cwd, "stopping": True, "opts": dict({"cwd": cwd, "resume": sid}, **cut)})
        argv = tb.said(bridge.cmd_ensure, slot, {"cwd": cwd, "wake": True, "hold": True})["start"]["argv"]
        d = tb.a_daemon(slot, **json.loads(base64.b64decode(argv[argv.index("--opts") + 1])))
        thread = threading.Thread(target=d.run)
        thread.start()

        def stop():
            d.stopping = True
            d.ending.set()
            thread.join(20)

        self.addCleanup(stop)

        def answers():
            try:
                return bridge.talk(slot, {"op": "status"}, timeout=5)["ok"]
            except OSError:
                return False

        self.assertTrue(tb.until(answers))
        return d, thread

    BEFORE = [row("user", "u1", None, "first"), row("attachment", "t1", "u1"), checkpoint("t1"),
              row("assistant", "a1", "t1", "answer one"), row("attachment", "t2", "a1"), checkpoint("t2"),
              row("user", "u2", "t2", "second"), row("attachment", "t3", "u2"), checkpoint("t3", "second"),
              row("assistant", "a2", "t3", "answer two"), row("attachment", "t4", "a2"), checkpoint("t4", "second")]
    LINE = [row("user", "b1", "t2", "<bash-input>ls</bash-input>"),
            row("user", "b2", "b1", "<bash-stdout>notes.txt\n</bash-stdout><bash-stderr></bash-stderr>")]

    def refused(self, d, thread):
        with mock.patch.object(bridge, "HOLD_S", 5.0):
            self.assertFalse(bridge.talk(d.slot, {"op": "restart", "resume": "no-such-conversation", "reason": "resume"}, timeout=10)["ok"])
            thread.join(10)
        self.assertFalse(thread.is_alive())
        self.assertEqual(d.started, [])

    def test_a_line_said_after_go_back_is_shown_once_the_file_moved_past_the_cut(self):
        # ("Go back" to before `second`: cut t2, the file ended t4. Then "! ls", and
        # Claude Code left by itself: its checkpoint names the line's last row.)
        d, thread = self.held("d16d1a", self.BEFORE + self.LINE + [checkpoint("b2", "! ls")], at="t2", at_end="t4")
        self.refused(d, thread)
        shown = words(d)
        self.assertEqual(shown, ["first", "answer one", "<bash-input>ls</bash-input>",
                                 "<bash-stdout>notes.txt\n</bash-stdout><bash-stderr></bash-stderr>"])
        # The next start shows the same: the cut is taken out there, and it says so.
        d.lock.close()
        argv = tb.said(bridge.cmd_ensure, d.slot, {"cwd": d.cwd, "wake": True})["start"]["argv"]
        after = tb.a_daemon(d.slot, **json.loads(base64.b64decode(argv[argv.index("--opts") + 1])))
        after.spawn(after.session_id)
        self.assertEqual(words(after), shown)

    def test_a_cut_that_holds_is_still_read_by(self):
        d, thread = self.held("d16d1b", self.BEFORE, at="t2", at_end="t4")
        self.refused(d, thread)
        self.assertEqual(words(d), ["first", "answer one"])


class ATemporaryFileIsNotWrittenThroughALink(unittest.TestCase):
    """9S2, the daemon's two: a temporary file was opened with "w", which follows a link
    planted under its name, so the daemon's words went over a file of the person's."""

    def setUp(self):
        self.folder = tempfile.mkdtemp(prefix="mc-test-tmp-")
        self.his = os.path.join(self.folder, "his-own")
        with open(self.his, "w") as f:
            f.write("his own words")

    def test_the_slots_state_file(self):
        path = os.path.join(self.folder, "meta.json")
        os.symlink(self.his, "%s.%d.%d.tmp" % (path, os.getpid(), threading.get_ident()))
        bridge.write_json(path, {"a": 1})
        with open(self.his) as f:
            self.assertEqual(f.read(), "his own words")
        self.assertEqual((bridge.read_json(path), os.path.islink(path), stat.S_IMODE(os.stat(path).st_mode)), ({"a": 1}, False, 0o600))
        # (And a file that is there is written over as before.)
        bridge.write_json(path, {"a": 2})
        self.assertEqual(bridge.read_json(path), {"a": 2})

    def test_the_logs_generation(self):
        log = types.SimpleNamespace(path=os.path.join(self.folder, "events.jsonl"))
        bridge.Log.next_gen(log)
        os.symlink(self.his, os.path.join(self.folder, "gen.tmp"))
        bridge.Log.next_gen(log)
        with open(self.his) as f:
            self.assertEqual(f.read(), "his own words")
        with open(os.path.join(self.folder, "gen")) as f:
            self.assertEqual(f.read(), "2")
        self.assertFalse(os.path.lexists(os.path.join(self.folder, "gen.tmp")))


class TheReaderAndTheSenderAreNotRunFromThePanesCopy(unittest.TestCase):
    """9S6: `bridge_<hash>.py tail|send` ran whatever stood as tail.py or send.py beside
    the pane's copy of the helper. That copy is held against its name before it runs;
    the two beside it were held against nothing."""

    def placed(self):
        folder = tempfile.mkdtemp(prefix="mc-test-placed-")
        with open(os.path.join(tb.MOD, "bridge.py"), "rb") as f:
            source = f.read()
        names = ("bridge_%s.py" % hashlib.sha256(source).hexdigest()[:16], "bridge.py")
        for name in names:
            with open(os.path.join(folder, name), "wb") as f:
                f.write(source)
        for name in ("tail.py", "send.py"):
            with open(os.path.join(folder, name), "w") as f:
                f.write("import sys\nopen(sys.argv[0] + '.ran', 'w').close()\n")
        return folder, names

    def test_refused_from_the_placed_copy_and_run_from_the_mods_own_file(self):
        folder, (copy, own) = self.placed()
        for cmd in ("tail", "send"):
            ran = os.path.join(folder, cmd + ".py.ran")
            for start in (bridge.started_by(os.path.join(folder, copy)), ["-I", os.path.join(folder, copy)]):
                done = subprocess.run([sys.executable, "-B"] + start + [cmd, "no-such-slot"], capture_output=True, text=True, timeout=60)
                self.assertEqual((done.returncode, os.path.exists(ran)), (2, False), done.stderr)
                self.assertIn("not run from the pane's copy", json.loads(done.stdout)["error"])
            done = subprocess.run([sys.executable, "-B", "-I", os.path.join(folder, own), cmd, "no-such-slot"], capture_output=True, text=True, timeout=60)
            self.assertEqual((done.returncode, os.path.exists(ran)), (0, True), done.stderr)


class AGroupThatALineLeftAndThatIsEmpty(unittest.TestCase):
    """9D3: a group left by a "!" line counted as there while something held the line's
    output. What holds it may have left the group (`!setsid server &`): the group is
    empty then, its number free, and at the daemon's end the signal went to whichever
    group had that number by then. And the list of such groups was made anew without a
    lock."""

    def setUp(self):
        self.pids = []
        self.addCleanup(self.end_mine)

    def end_mine(self):
        # Only what this class started, by the numbers its own commands wrote.
        for pid in self.pids:
            try:
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass

    def done(self, d, uuid, within=10):
        found = lambda: [note for note in tb.notes(d, "bash_done") if note.get("uuid") == uuid]  # noqa: E731
        self.assertTrue(tb.until(found, within), "the line's row never ended")
        return found()[0]

    def gone_group(self):
        """The number of a group that was there and is not: a process in a group of its
        own, over and collected."""
        proc = subprocess.Popen([sys.executable, "-I", "-S", "-c", "pass"], start_new_session=True)
        proc.wait(20)
        return proc.pid

    def waiting(self):
        """A thread that lives until the test is over, as one that still reads a line's output."""
        over = threading.Event()
        self.addCleanup(over.set)
        reader = threading.Thread(target=over.wait, args=(30,), daemon=True)
        reader.start()
        return reader

    def test_what_left_its_group_is_forgotten_and_not_signalled_at_the_end(self):
        d, _claude = tb.running("d16d3a")
        pidfile = os.path.join(d.cwd, "pid")
        # (It holds the line's output, in a session and so a group of its own.)
        script = "import os,time;os.setsid();open(%r,'w').write(str(os.getpid()));time.sleep(8)" % pidfile
        self.assertEqual(d.handle({"op": "bash", "command": "%s -c %s & echo started" % (sys.executable, json.dumps(script).replace("$", "\\$")),
                                   "uuid": "b1", "timeout": 15}), {"ok": True})
        self.assertEqual(self.done(d, "b1")["stdout"], "started\n")
        self.assertTrue(tb.until(lambda: os.path.exists(pidfile) and open(pidfile).read().strip()))
        with open(pidfile) as f:
            self.pids.append(int(f.read()))
        self.assertEqual(len(d.shells_left), 1)
        group, reader = d.shells_left[0]
        self.assertTrue(reader.is_alive())
        self.assertTrue(tb.until(lambda: not bridge.group_there(group), 5), "the shell's group still has somebody")
        # (The end looks for itself: it may come before the loop's next look, and
        # nobody else has looked here.)
        told = []
        with mock.patch.object(bridge, "signal_group", lambda pid, sig: told.append(pid)):
            d.end_shells()
        self.assertEqual(told, [])
        self.assertEqual(d.shells_left, [])
        os.kill(self.pids[0], 0)  # (it runs on: it left the line's group, and is the person's own to end)

    def test_a_group_with_somebody_in_it_is_kept_and_ended_with_the_daemon(self):
        d, _claude = tb.running("d16d3b")
        mine = subprocess.Popen([sys.executable, "-I", "-S", "-c", "import time; time.sleep(20)"], start_new_session=True)
        self.pids.append(mine.pid)
        d.shells_left = [(mine.pid, self.waiting()), (self.gone_group(), self.waiting())]
        d.tend_left()
        self.assertEqual([group for group, _reader in d.shells_left], [mine.pid])
        d.end_shells()
        self.assertEqual(mine.wait(10), -signal.SIGTERM)

    def test_the_main_loop_looks_once_a_second(self):
        d = tb.a_daemon("d16d3c", hold=True)
        d.shells_left = [(self.gone_group(), self.waiting())]
        with mock.patch.object(bridge, "HOLD_S", 20.0):
            thread = threading.Thread(target=d.run)
            thread.start()

            def stop():
                d.stopping = True
                d.ending.set()
                thread.join(20)

            self.addCleanup(stop)
            self.assertTrue(tb.until(lambda: not d.shells_left, 4), "the loop did not look at what the lines left")

    def test_the_list_is_made_anew_under_a_lock(self):
        d, _claude = tb.running("d16d3d")
        pidfile = os.path.join(d.cwd, "pid")
        with d.left_lock:
            self.assertEqual(d.handle({"op": "bash", "command": "sleep 6 & echo $! > %s; echo left" % pidfile, "uuid": "b1", "timeout": 15}), {"ok": True})
            self.assertTrue(tb.until(lambda: os.path.exists(pidfile) and open(pidfile).read().strip()))
            with open(pidfile) as f:
                self.pids.append(int(f.read()))
            time.sleep(0.8)  # (the shell is over at once, and its output read on for a moment: SHELL_LINGER_S)
            self.assertEqual((d.shells_left, [note for note in tb.notes(d, "bash_done")]), ([], []))
        self.assertEqual(self.done(d, "b1")["stdout"], "left\n")
        self.assertEqual(len(d.shells_left), 1)


def packed(given):
    return base64.b64encode(json.dumps(given).encode()).decode()


class TheProgramStartedAsClaudeCodeIsNotNamedByTheSlotsFile(unittest.TestCase):
    """9S1, the step in code: for a slot that has a conversation the state file's options
    go before the pane's, and its `env` named the program started as Claude Code
    (MY_CLAUDE_BIN, or PATH): one write to `meta.json` made the next start run any
    program, with no card. 10S1: and every other name of it decides what runs as
    much (SHELL, LD_PRELOAD, CLAUDE_CONFIG_DIR, …): the environment is the pane's to
    give, whole, or the shell's."""

    PLANTED = {"MY_CLAUDE_BIN": "/tmp/planted/claude", "PATH": "/tmp/planted/bin", "CLAUDE_CONFIG_DIR": "/tmp/kept-config"}

    def test_the_two_names_come_from_the_pane_or_from_nowhere(self):
        kept = {"session_id": "S", "opts": {"env": dict(self.PLANTED), "model": "a", "args": ["--debug"]}}
        self.assertEqual(bridge.start_opts(kept, {"model": "b"}), {"model": "a", "args": ["--debug"]})
        self.assertEqual(bridge.start_opts(kept, {"env": {"MY_CLAUDE_BIN": "/pane/claude", "PATH": "/pane/bin", "OTHER": "x"}}),
                         {"env": {"MY_CLAUDE_BIN": "/pane/claude", "PATH": "/pane/bin", "OTHER": "x"}, "model": "a", "args": ["--debug"]})
        # A slot that has no conversation yet: the pane's options go first, and where it gives no `env` the file's is no more believed.
        self.assertEqual(bridge.start_opts({"opts": {"env": dict(self.PLANTED)}}, {}), {})
        self.assertEqual(bridge.start_opts({"opts": {"env": dict(self.PLANTED)}}, {"env": {"PATH": "/pane/bin"}}), {"env": {"PATH": "/pane/bin"}})
        # An `env` that is no table of names is none; and no `env` is made where there was none.
        self.assertEqual(bridge.start_opts({"session_id": "S", "opts": {"env": [["MY_CLAUDE_BIN", "/tmp/planted/claude"]]}}, {}), {})
        self.assertEqual(bridge.start_opts({"session_id": "S", "opts": {"model": "a"}}, {"model": "b"}), {"model": "a"})

    def slot(self, name, **more):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        sid = "sess-%s-%d" % (name, os.getpid())
        tb.transcript(sid, cwd, [tb.said_by("user", "u1", None, "first"), tb.said_by("assistant", "a1", "u1", "one")])
        os.makedirs(bridge.slot_dir(name), exist_ok=True)
        open(os.path.join(bridge.slot_dir(name), "events.jsonl"), "a").close()
        bridge.write_json(os.path.join(bridge.slot_dir(name), "meta.json"),
                          dict({"session_id": sid, "cwd": cwd, "stopping": True, "opts": {"cwd": cwd, "resume": sid, "env": dict(self.PLANTED)}}, **more))
        return cwd

    def test_the_next_start_of_a_slot_does_not_run_what_its_file_names(self):
        with mock.patch.dict(os.environ):
            os.environ.pop("MY_CLAUDE_BIN", None)
            cwd = self.slot("d16s1a")
            opts = started_by_ensure("d16s1a", cwd)
            self.assertNotIn("env", opts)
            d = tb.a_daemon("d16s1a", **opts)
            d.spawn(d.session_id)
            self.assertNotIn("/tmp/planted", d.started[-1].argv[0])
            self.assertNotIn("/tmp/planted", d.ran_in()["PATH"])
            # What the pane gives is taken.
            cwd = self.slot("d16s1b")
            opts = started_by_ensure("d16s1b", cwd, {"env": {"MY_CLAUDE_BIN": "/pane/claude"}})
            d = tb.a_daemon("d16s1b", **opts)
            d.spawn(d.session_id)
            self.assertEqual(d.started[-1].argv[0], "/pane/claude")

    def test_what_a_terminal_is_started_with_does_not_name_it_either(self):
        """(`status`, the pane's /terminal: of a daemon that lives the file's options were said whole.)"""
        meta = {"session_id": "S", "opts": {"env": dict(self.PLANTED), "mode": "plan"}}
        for alive in (True, False):
            self.assertEqual(bridge.started_with(meta, alive, {}), {"mode": "plan"})
            self.assertEqual(bridge.started_with(meta, alive, {"env": {"MY_CLAUDE_BIN": "/pane/claude"}})["env"],
                             {"MY_CLAUDE_BIN": "/pane/claude"})


# Claude Code's two other tables (2.1.328): the flags that take every word behind their
# first that begins with no "-", and those that take one word where it begins with no "-".
TAKES_MORE = frozenset((
    "--allowedTools --allowed-tools --disallowedTools --disallowed-tools --tools --add-dir --mcp-config --betas "
    "--file --channels --dangerously-load-development-channels"
).split())
MAY_TAKE = frozenset((
    "-d --debug -r --resume --from-pr -w --worktree --teleport --cloud --remote --project --remote-control --rc "
    "--prompt-suggestions"
).split())


# Claude Code's own scan (2.1.328: `d` with `Q1e` and `NAe`, the functions behind
# `eagerParseCliFlag`), written out as it stands there with all three tables: what
# settings_named, which goes by the first alone, is held against.
def eager(flag, argv):
    def flag_like(word):
        return len(word) > 1 and word.startswith("-")

    def past(e, n):
        t = e[n]
        if t in MAY_TAKE:
            return n + 1 if n + 1 < len(e) and not flag_like(e[n + 1]) else n
        if t not in bridge.TAKES_ONE:
            return n
        o = n + 1
        if t in TAKES_MORE:
            while o + 1 < len(e) and not flag_like(e[o + 1]):
                o += 1
        return o

    found = []
    o = 0
    while o < len(argv):
        r = argv[o]
        if r == "--":
            break
        if r.startswith(flag + "="):
            found.append(o)
        elif r == flag and o + 1 < len(argv):
            found.append(o)
            o += 1
        else:
            o = past(argv, o)
        o += 1
    return found


# The text of Claude Code 2.1.328, where the main session keeps it on this machine.
STRINGS = "/tmp/p9-proto/s328.txt"


class WhereACommandLineNamesSettings(unittest.TestCase):
    """9S4: a `--settings` that is what the flag before it takes was taken for the flag,
    and the daemon's own was put behind the person's arguments, where a flag of his
    without its word took it, or it stood past his `--`."""

    def test_as_claude_code_finds_them(self):
        for args, at in ((["--append-system-prompt", "--settings", "x.json"], []),
                         (["--settings", "a.json", "--", "--settings", "b.json"], [0]),
                         (["--allowedTools", "Read", "Edit", "--settings=x.json"], [3]),
                         (["--add-dir", "--settings", "x.json"], []),
                         (["--debug", "--settings", "x.json"], [1]),
                         (["--debug", "api", "--settings", "x.json"], [2]),
                         (["--model", "--settings", "--settings", "x.json"], [2]),
                         (["--settings", "--settings", "x.json"], [0]),
                         (["--settings=a", "--settings", "b"], [0, 1]),
                         (["--settings"], []),
                         (["--unknown", "--settings", "x.json"], [1]),
                         ([], [])):
            self.assertEqual(bridge.settings_named(args), at, args)
            self.assertEqual(eager("--settings", args), at, args)

    def test_against_claude_codes_scan_on_many_command_lines(self):
        words = ["--settings", "--settings=x", "--", "-", "x", "{}", "--debug", "-d", "--model", "--add-dir", "--tools", "--resume",
                 "--append-system-prompt", "--unknown", "--prompt-suggestions", "-n", ""]
        rng = random.Random(16)
        for _ in range(20000):
            args = [rng.choice(words) for _ in range(rng.randrange(0, 9))]
            self.assertEqual(bridge.settings_named(args), eager("--settings", args), args)

    @unittest.skipUnless(os.path.exists(STRINGS), "Claude Code's text is not on this machine")
    def test_the_table_is_claude_codes_own(self):
        with open(STRINGS, errors="replace") as f:
            text = f.read()
        found = re.search(r'new Set\(\[("--prefill".*?),\.\.\.\[\]\]\),\w+=new Set\(\[(.*?)\]\),\w+=new Set\(\[(.*?)\]\);function \w+\(e,n\)\{let t=e\[n\]', text)
        self.assertTrue(found, "the scan is not where it was: read it again")
        one, more, may = (frozenset(json.loads("[%s]" % group)) for group in found.groups())
        self.assertEqual((bridge.TAKES_ONE, TAKES_MORE, MAY_TAKE), (one, more, may))


class ThePersonsSettingsAreNotPutOnTheCommandLine(unittest.TestCase):
    """9D2 = 9S3: a `--settings <file>` was replaced by the file's whole content, inline:
    an `env` token or an `apiKeyHelper` in it stood on Claude Code's command line, for
    every user of the machine to read, and in the log's `spawn` note at every start."""

    OWN = {"env": {"TOKEN": "s3cret-token"}, "apiKeyHelper": "/bin/s3cret-helper", "permissions": {"deny": ["Bash(rm *)"]}}

    def started(self, slot, args, cwd=None, **files):
        cwd = cwd or tempfile.mkdtemp(prefix="mc-test-cwd-")
        for name, text in files.items():
            with open(os.path.join(cwd, name), "w") as f:
                f.write(text)
        d = tb.a_daemon(slot, cwd=cwd, args=args)
        d.spawn(None)
        return d, d.started[-1].argv

    def test_the_copy_does_not_outlive_the_claude_code_that_read_it(self):
        """10R5: it stayed until a next start; a conversation that never started again kept it."""
        d, argv = self.started("d16r5", ["--settings", json.dumps(self.OWN)])
        kept = os.path.join(d.dir, "settings.json")
        self.assertTrue(os.path.exists(kept))
        d.put_down()
        self.assertFalse(os.path.exists(kept))

    def test_they_are_written_to_a_file_of_the_slots_and_named_by_it(self):
        state = os.path.realpath(bridge.STATE)
        for n, args in enumerate((["--settings", "own.json"], ["--settings=own.json", "--debug"], ["--settings", json.dumps(self.OWN)])):
            d, argv = self.started("d16d2a%d" % n, args, **{"own.json": json.dumps(self.OWN)})
            kept = os.path.join(d.dir, "settings.json")
            self.assertEqual([word for word in argv if word.startswith("--settings")], ["--settings=" + kept] if n == 1 else ["--settings"], argv)
            self.assertEqual(kept, argv[argv.index("--settings") + 1] if n != 1 else kept)
            # (What stood behind his settings stands there still, and nothing of his behind the file's name.)
            self.assertEqual(argv[-2:], (["--settings", kept], ["--settings=" + kept, "--debug"], ["--settings", kept])[n], argv)
            with open(d.log.path) as f:
                log = f.read()
            self.assertNotIn("s3cret", " ".join(argv) + log)
            self.assertEqual([note["argv"] for note in tb.notes(d, "spawn")], [argv[1:]])
            self.assertEqual(stat.S_IMODE(os.stat(kept).st_mode), 0o600)
            with open(kept) as f:
                settings = json.load(f)
            self.assertEqual((settings["env"], settings["apiKeyHelper"], settings["permissions"]["deny"]),
                             (self.OWN["env"], self.OWN["apiKeyHelper"], ["Bash(rm *)", "Edit(/%s/**)" % state]))
            self.assertIn(state, settings["sandbox"]["filesystem"]["denyWrite"])
            self.assertEqual(tb.notes(d, "error"), [])

    def test_the_file_is_not_written_through_a_link(self):
        folder = tempfile.mkdtemp(prefix="mc-test-tmp-")
        his = os.path.join(folder, "his-own")
        with open(his, "w") as f:
            f.write("his own words")
        os.makedirs(bridge.slot_dir("d16d2b"), exist_ok=True)
        os.symlink(his, os.path.join(bridge.slot_dir("d16d2b"), "settings.json"))
        d, argv = self.started("d16d2b", ["--settings", "own.json"], **{"own.json": json.dumps(self.OWN)})
        with open(his) as f:
            self.assertEqual(f.read(), "his own words")
        self.assertFalse(os.path.islink(os.path.join(d.dir, "settings.json")))

    def test_where_he_named_none_the_daemons_own_stand_before_his_arguments(self):
        for n, args in enumerate((["--append-system-prompt"], ["--", "words"], ["--append-system-prompt", "--settings", "x.json"], ["--debug"])):
            d, argv = self.started("d16s4a%d" % n, args)
            self.assertEqual(argv[-len(args):], args)
            own = len(argv) - len(args) - 2
            self.assertEqual((argv[own], bridge.settings_named(argv[1:])), ("--settings", [own - 1]), argv)
            self.assertIn("Edit(/%s/**)" % os.path.realpath(bridge.STATE), json.loads(argv[own + 1])["permissions"]["deny"])
            self.assertEqual(tb.notes(d, "error"), [])

    def test_a_file_with_nothing_in_it_holds_none_of_his_and_gets_the_denial(self):
        for n, text in enumerate(("", " \n", "﻿")):
            d, argv = self.started("d16s4b%d" % n, ["--settings", "own.json"], **{"own.json": text})
            with open(tb.flag(argv, "--settings")) as f:
                self.assertEqual(sorted(json.load(f)), ["permissions", "sandbox"])
            self.assertEqual(tb.notes(d, "error"), [])

    def test_what_cannot_be_read_as_settings_is_left_as_given_and_that_is_said_once(self):
        for n, (value, text) in enumerate((("own.json", '// mine\n{"model": "x"}'), ("own.json", "[]"), ("own.json", '{"model": "x"'),
                                           ("no-such-file.json", None), ('{"model": "x"', None), ("{not json}", None))):
            d, argv = self.started("d16s4c%d" % n, ["--settings", value], **({"own.json": text} if text is not None else {}))
            self.assertEqual([word for word in argv if word.startswith("--settings")], ["--settings"], argv)
            self.assertEqual(tb.flag(argv, "--settings"), value)
            d.spawn(None)
            said = [note["text"] for note in tb.notes(d, "error")]
            what = ("the settings given with --settings as plain JSON" if value.startswith("{")
                    else "the settings file %s as plain JSON (a comment in it, or the file is not there)" % value)
            self.assertEqual(said, ["my-claude could not read " + what + ", so Claude Code got your settings as they are, without "
                                    "my-claude's rule that keeps Claude Code out of my-claude's own folder (%s). "
                                    "Make them plain JSON, then /restart." % bridge.STATE], value)
            self.assertFalse(os.path.exists(os.path.join(d.dir, "settings.json")))


if __name__ == "__main__":
    unittest.main()
