"""Pass 12, the daemon: the end of a Claude Code nobody waits for any more says nothing
of the next one; what is written for nobody goes to nobody; the tidying follows no link;
the red line of the rule is the new Claude Code's to say after a /clear; a broken pipe
is a Claude Code that is gone; a folder added while a start is under way; a daemon that
is let go ends what the one before left running.

python3 -B -m unittest discover -s test -p 'test_daemon23.py'
"""
import errno
import json
import os
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_bridge as tb  # noqa: E402
import test_main10 as m10  # noqa: E402

bridge = tb.bridge  # (the tests' own: its state folder is the run's, never the person's)


def since_the_last(d, kind):
    """The daemon's notes behind the last one of a kind, by their type."""
    said = [e["d"].get("type") for e in tb.log_of(d) if e["k"] == "b"]
    return said[len(said) - said[::-1].index(kind):] if kind in said else None


class TheEndOfAClaudeCodeNobodyWaitsFor(unittest.TestCase):
    def test_read_while_the_next_start_is_under_way_it_is_not_the_next_ones_end(self):
        """12D1: its output stayed open past LAST_WORDS_S and closed behind
        `fresh_process()`, before the launch: "exited", with the new Claude Code running."""
        d = tb.a_daemon("d23a")
        d.spawn(None)
        old, reader = d.started[-1], d.reader

        def ends_with_its_output_held_open(code):
            # (Something it started still holds it.)
            if old.code is None:
                old.code = code
            old.done.set()
        old.end = ends_with_its_output_held_open
        launch = d.launch

        def lets_go_then_launch(argv, env):
            # What held the output lets go while the next start is under way.
            self.assertIs(d.unheard, old)
            self.assertIs(d.proc, old, "the start has not come to its own Claude Code yet")
            os.close(old.mouth)
            os.close(old.err)
            reader.join(5)
            self.assertFalse(reader.is_alive())
            return launch(argv, env)
        d.launch = lets_go_then_launch
        with mock.patch.object(bridge, "LAST_WORDS_S", 0.05):
            self.assertTrue(d.handle({"op": "restart", "resume": False, "reason": "clear"})["ok"])
        new = d.started[-1]
        self.assertIsNot(new, old)
        self.assertIsNone(new.poll())
        self.assertEqual((d.state, d.exit, d.meta()["state"]), ("starting", None, "starting"))
        self.assertEqual(since_the_last(d, "reset"), ["spawn"], "no `exit` behind the new conversation's start")

    def test_the_end_of_the_one_the_daemon_has_is_said_as_ever(self):
        d = tb.a_daemon("d23a2")
        d.spawn(None)
        d.started[-1].end(3)
        self.assertTrue(tb.until(lambda: tb.notes(d, "exit")))
        self.assertEqual((d.state, d.exit, tb.notes(d, "exit")[0]["code"]), ("exited", {"code": 3}, 3))


class WrittenForNobody(unittest.TestCase):
    def with_a_launch_that_fails_once(self, slot):
        d = tb.a_daemon(slot)
        launch = d.launch
        failed = []

        def fails_once(argv, env):
            if not failed:
                failed.append(True)
                raise FileNotFoundError("claude")
            return launch(argv, env)
        d.launch = fails_once
        self.assertTrue(d.spawn(None))
        self.assertEqual((d.proc, d.state, d.claude_now()), (None, "exited", None))
        return d

    def test_none_is_nobody(self):
        """12D2: `to=None` meant "whoever runs": what was for the Claude Code that ran
        when none did went to the next one."""
        d = self.with_a_launch_that_fails_once("d23b")
        with self.assertRaises(bridge.Shut) as raised:
            d.write({"type": "user"}, to=None)
        self.assertEqual(str(raised.exception), "Claude Code is not running")
        d.spawn(None)
        claude = d.started[-1]
        with self.assertRaises(bridge.Shut) as raised:
            d.write({"type": "user"}, to=None)
        self.assertEqual(str(raised.exception), bridge.STARTED_AGAIN)
        time.sleep(0.1)
        self.assertEqual(m10.users(claude), [])

    def test_a_shell_line_begun_with_no_claude_code_tells_the_next_one_nothing(self):
        d = self.with_a_launch_that_fails_once("d23b2")
        ran_in = d.ran_in
        between = []

        def a_clear_meanwhile():
            if not between:
                between.append(True)  # (a start asks this too)
                d.spawn(None)
            return ran_in()
        d.ran_in = a_clear_meanwhile
        d.shell({"timeout": 10}, "echo of-the-old", "s1", "s1-out")
        claude = d.started[-1]
        self.assertIsNone(claude.poll())
        time.sleep(0.2)
        self.assertEqual(m10.users(claude), [])
        self.assertEqual([m.get("type") for m in claude.got][:1], ["control_request"], "its first word is the start's own")
        self.assertEqual([note["text"] for note in tb.notes(d, "error")],
                         ["`!echo of-the-old` ran, but Claude was not told: %s" % bridge.STARTED_AGAIN])

    def test_one_that_waited_out_the_next_start_goes_to_nobody_either(self):
        """(The probe's third case: the write comes while the next start is under way.)"""
        d = self.with_a_launch_that_fails_once("d23b3")
        nobody = d.claude_now()
        launch = d.launch
        inside, go = threading.Event(), threading.Event()

        def slow(argv, env):
            inside.set()
            go.wait(10)
            return launch(argv, env)
        d.launch = slow
        starting = threading.Thread(target=lambda: d.spawn(None), daemon=True)
        starting.start()
        self.assertTrue(inside.wait(5))
        said = []

        def writes():
            try:
                d.write({"type": "user", "message": {"role": "user", "content": "from before"}}, to=nobody)
                said.append("written")
            except bridge.Shut as e:
                said.append(str(e))
        writing = threading.Thread(target=writes, daemon=True)
        writing.start()
        time.sleep(0.2)
        go.set()
        writing.join(10)
        starting.join(10)
        self.assertEqual(said, [bridge.STARTED_AGAIN])
        self.assertEqual(m10.users(d.started[-1]), [])

    def test_what_is_for_whoever_runs_is_written_as_ever(self):
        """A request, an answer to a question, a request taken back and the word to
        stop name no Claude Code: they are for the one that runs."""
        d = tb.a_daemon("d23b4")
        d.spawn(None)
        claude = d.started[-1]
        rid = d.control({"subtype": "mcp_status"})["request_id"]
        d.withdraw(rid)
        claude.says({"type": "control_request", "request_id": "q1", "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": {"command": "ls"}}})
        self.assertTrue(tb.until(lambda: "q1" in d.pending))
        self.assertEqual(d.handle({"op": "respond", "request_id": "q1", "response": {"behavior": "allow"}}), {"ok": True})
        d.state = "idle"
        d.end_process(claude)
        kinds = [m["request"]["subtype"] if m.get("type") == "control_request" else m.get("type") for m in claude.got]
        self.assertEqual(kinds[-4:], ["mcp_status", "control_cancel_request", "control_response", "interrupt"])


class TheTidyingFollowsNoLink(unittest.TestCase):
    """12D3 (11S3's class): a link in place of a folder the tidying looks into was
    followed, and what was old in the folder it names was removed."""

    DAY = 24 * 3600

    def setUp(self):
        # A state folder of this test's own: `slots` itself is replaced by a link here.
        self.state = tempfile.mkdtemp(prefix="mc-d23-state-")
        patch = mock.patch.object(bridge, "STATE", self.state)
        patch.start()
        self.addCleanup(patch.stop)

    def put(self, path, age):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w") as f:
            f.write("his\n")
        os.utime(path, (time.time() - age, time.time() - age))
        return path

    def elsewhere(self, *names, age=30 * DAY):
        """A folder of the person's somewhere else, with old files of his."""
        folder = tempfile.mkdtemp(prefix="mc-d23-his-")
        return folder, [self.put(os.path.join(folder, name), age) for name in names]

    def linked(self, folder, *parts):
        link = os.path.join(self.state, *parts)
        os.makedirs(os.path.dirname(link), exist_ok=True)
        os.symlink(folder, link)

    def test_uploads_cache_and_the_slots_pictures(self):
        for parts in (("uploads",), ("cache",), ("slots", "d23-keep", "blobs")):
            folder, files = self.elsewhere("his-old-file.txt")
            os.makedirs(os.path.join(self.state, "slots", "d23-keep"), exist_ok=True)
            self.linked(folder, *parts)
            bridge.tidy_state("d23-keep")
            self.assertEqual([os.path.exists(path) for path in files], [True], parts)

    def test_the_daemons_own_slot(self):
        folder, files = self.elsewhere("settings.json", "cursor-of-his")
        self.linked(folder, "slots", "d23-keep")
        bridge.tidy_state("d23-keep")
        self.assertEqual([os.path.exists(path) for path in files], [True, True])

    def test_the_folder_of_all_slots(self):
        folder, files = self.elsewhere("old-project/notes.txt", "old-project/meta.json", "d23-keep/settings.json",
                                       "d23-keep/cursor-of-his", "d23-keep/blobs/picture.png")
        self.linked(folder, "slots")
        bridge.tidy_state("d23-keep")
        self.assertEqual([os.path.exists(path) for path in files], [True] * 5)

    def test_folders_that_are_no_links_are_tidied_as_ever(self):
        state = self.state
        gone = [self.put(os.path.join(state, *parts), age) for parts, age in (
            (("uploads", "old"), 7 * self.DAY + 60), (("cache", "old"), 7 * self.DAY + 60),
            (("slots", "d23-keep", "blobs", "old.png"), 7 * self.DAY + 60), (("slots", "d23-keep", "cursor-gone"), 601),
            (("slots", "d23-keep", "settings.json"), 0), (("slots", "d23-old", "events.jsonl"), 11 * self.DAY))]
        stays = [self.put(os.path.join(state, *parts), age) for parts, age in (
            (("uploads", "new"), 7 * self.DAY - 60), (("cache", "new"), 7 * self.DAY - 60),
            (("slots", "d23-keep", "blobs", "new.png"), 7 * self.DAY - 60), (("slots", "d23-keep", "cursor-reading"), 599),
            (("slots", "d23-keep", "events.jsonl"), 30 * self.DAY), (("slots", "d23-old", "meta.json"), 11 * self.DAY))]
        bridge.tidy_state("d23-keep")
        self.assertEqual([os.path.exists(path) for path in gone], [False] * len(gone))
        self.assertEqual([os.path.exists(path) for path in stays], [True] * len(stays))


def not_held(claude, nth=1):
    """The stand-in's answer to `list_permission_rules`: it holds none of the daemon's."""
    return m10.answers(claude, "list_permission_rules", nth=nth,
                       response={"subtype": "success", "response": {"state": {"rules": [], "managedOnly": True}}})


class TheRedLineIsTheNewClaudeCodes(unittest.TestCase):
    def test_what_the_one_before_answers_as_it_leaves_does_not_silence_the_next(self):
        """12D4: /clear let the line be said again before the Claude Code before was
        ended: that one's answer said it, ahead of `reset`, and the new one's was silent."""
        d = tb.a_daemon("d23d", args=["--settings", json.dumps(m10.OWN)])
        d.spawn(None)
        first = d.started[-1]
        kill = d.kill_claude

        def answers_as_it_leaves():
            if d.proc is first and first.poll() is None:
                not_held(first).join(5)
                self.assertTrue(tb.until(lambda: d.said_unruled))
            return kill()
        d.kill_claude = answers_as_it_leaves
        self.assertTrue(d.handle({"op": "restart", "resume": False, "reason": "clear"})["ok"])
        second = d.started[-1]
        self.assertIsNot(second, first)
        not_held(second).join(5)
        self.assertTrue(tb.until(lambda: since_the_last(d, "spawn") == ["error"]), since_the_last(d, "reset"))
        self.assertTrue(d.said_unruled)

    def test_it_is_said_again_by_the_first_claude_code_that_starts_after_the_persons_word(self):
        """…also where the start his word asked for did not come about."""
        d = tb.a_daemon("d23d2")
        d.spawn(None)
        not_held(d.started[-1]).join(5)
        self.assertTrue(tb.until(lambda: len(tb.notes(d, "error")) == 1))
        launch = d.launch

        def fails(argv, env):
            raise FileNotFoundError("claude")
        d.launch = fails
        self.assertTrue(d.handle({"op": "restart", "resume": False, "reason": "clear"})["ok"])
        self.assertEqual(d.state, "exited")
        d.launch = launch
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "wake"})["ok"])
        not_held(d.started[-1]).join(5)
        self.assertTrue(tb.until(lambda: len(tb.notes(d, "error")) == 2))

    def test_a_wake_alone_does_not_say_it_again(self):
        d = tb.a_daemon("d23d3")
        d.spawn(None)
        not_held(d.started[-1]).join(5)
        self.assertTrue(tb.until(lambda: len(tb.notes(d, "error")) == 1))
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "wake"})["ok"])
        not_held(d.started[-1]).join(5)
        time.sleep(0.3)
        self.assertEqual(len(tb.notes(d, "error")), 1)

    def test_after_the_persons_restart_said_it_again_a_wake_says_nothing_more(self):
        """12T4: his /restart lets the line be said once more, by the Claude Code it
        starts: left standing, that leave had every later wake write the red line again."""
        d = tb.a_daemon("d23d4")
        d.spawn(None)
        not_held(d.started[-1]).join(5)
        self.assertTrue(tb.until(lambda: len(tb.notes(d, "error")) == 1))
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        not_held(d.started[-1]).join(5)
        self.assertTrue(tb.until(lambda: len(tb.notes(d, "error")) == 2), "his own restart says it again")
        for _ in range(2):
            self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "wake"})["ok"])
            not_held(d.started[-1]).join(5)
            time.sleep(0.3)
        said = [note["text"] for note in tb.notes(d, "error")]
        self.assertEqual(said, [bridge.NOT_HELD % (bridge.STATE, bridge.MANAGED_ONLY)] * 2)


class BrokenPipe(tb.StandIn):
    """A Claude Code that is gone, or closed its input, and whose end is not seen yet."""

    def write(self, raw):
        raise BrokenPipeError(errno.EPIPE, "Broken pipe")


class ABrokenPipeIsAClaudeCodeThatIsGone(unittest.TestCase):
    def started_as(self, slot, kind):
        d = tb.a_daemon(slot)

        def launch(argv, env):
            d.started.append(kind(argv))
            return d.started[-1]
        d.launch = launch
        return d

    def test_a_start_whose_claude_code_takes_nothing_does_not_raise(self):
        """12D5: 11D4 held where `poll()` had seen the end. A broken pipe before that
        left the start as OSError: from the daemon's own thread, at its first start."""
        d = self.started_as("d23e", BrokenPipe)
        self.assertTrue(d.spawn(None))
        claude = d.started[-1]
        self.assertIsNone(claude.poll(), "its end is not seen yet")
        self.assertEqual(d.sent, {})
        with self.assertRaises(bridge.Shut) as raised:
            d.write({"type": "user"})
        self.assertEqual(str(raised.exception), "Claude Code is not running")
        claude.end(1)
        self.assertTrue(tb.until(lambda: tb.notes(d, "exit")))
        self.assertEqual(tb.notes(d, "error"), [])

    def test_a_real_launcher_that_closes_its_input_and_lives_on(self):
        d = tb.a_daemon("d23e2")
        procs = []

        def launch(argv, env):
            procs.append(subprocess.Popen(["/bin/sh", "-c", "exec 0<&-; sleep 0.4; exit 3"], cwd=d.cwd, env=env, stdin=subprocess.PIPE,
                                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0, start_new_session=True))
            time.sleep(0.2)  # (it has closed its input, and runs on)
            return procs[-1]
        d.launch = launch
        try:
            self.assertTrue(d.spawn(None))
            self.assertTrue(tb.until(lambda: tb.notes(d, "exit")))
            self.assertEqual(tb.notes(d, "exit")[0]["code"], 3)
        finally:
            for proc in procs:
                if proc.poll() is None:
                    proc.kill()
                proc.wait(5)
                d.reader.join(5)
                for pipe in (proc.stdin, proc.stdout, proc.stderr):
                    pipe.close()

    def test_another_failure_of_the_write_is_no_such_word(self):
        d = self.started_as("d23e3", tb.StandIn)
        d.spawn(None)

        def fails(raw):
            raise OSError(errno.EIO, "Input/output error")
        d.proc.write = fails
        with self.assertRaises(OSError) as raised:
            d.write({"type": "user"})
        self.assertNotIsInstance(raised.exception, bridge.Shut)
        self.assertEqual(raised.exception.errno, errno.EIO)


class AFolderAddedWhileAStartIsUnderWay(unittest.TestCase):
    def layers(self, claude):
        return [ask["request"]["settings"]["permissions"].get("additionalDirectories") for ask in claude.asked("apply_flag_settings")]

    def test_the_claude_code_that_start_brings_has_the_folder(self):
        """12D6: /add-dir found the Claude Code before ended, asked nobody, and named
        the folder for the next start: the one under way had its arguments already."""
        d = tb.a_daemon("d23f")
        d.spawn(None)
        extra = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-extra-"))
        launch = d.launch
        inside, go = threading.Event(), threading.Event()

        def slow(argv, env):
            inside.set()
            go.wait(10)
            return launch(argv, env)
        d.launch = slow
        starting = threading.Thread(target=lambda: d.handle({"op": "restart", "resume": False, "reason": "clear"}), daemon=True)
        starting.start()
        self.assertTrue(inside.wait(5))
        said = []
        adding = threading.Thread(target=lambda: said.append(d.handle({"op": "adddir", "path": extra})), daemon=True)
        adding.start()
        time.sleep(0.3)
        go.set()
        starting.join(10)
        new = d.started[-1]
        m10.answers(new, "apply_flag_settings")  # (where it is asked)
        adding.join(5)
        self.assertEqual(said, [{"ok": True, "dirs": [extra], "path": extra}])
        self.assertTrue(tb.flag(new.argv, "--add-dir") == extra or [extra] in self.layers(new),
                        "the pane was told that the folder is added, and the Claude Code that runs does not have it")
        kinds = [m["request"]["subtype"] for m in new.got if m.get("type") == "control_request"]
        self.assertEqual(kinds[0], "initialize", "and what gives it stands behind the start's own requests")
        self.assertEqual((d.opts["add_dirs"], [note["added"] for note in tb.notes(d, "dirs")]), ([extra], [extra]))

    def test_a_start_that_gives_its_own_layer_does_not_take_the_folder_out_again(self):
        """…and with settings of his the start's layer, written whole behind the
        folder's, replaced it."""
        d = tb.a_daemon("d23f2", args=["--settings", json.dumps(m10.OWN)])
        extra = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-extra-"))
        control = d.control
        held = threading.Event()

        def slow_initialize(request, **more):
            if request.get("subtype") == "initialize" and not held.is_set():
                held.set()
                time.sleep(0.4)  # the moment between `up` and the start's own requests
            return control(request, **more)
        d.control = slow_initialize
        starting = threading.Thread(target=lambda: d.spawn(None), daemon=True)
        starting.start()
        self.assertTrue(held.wait(5))
        claude = d.started[-1]
        said = []
        adding = threading.Thread(target=lambda: said.append(d.handle({"op": "adddir", "path": extra})), daemon=True)
        adding.start()
        starting.join(10)
        m10.answers(claude, "apply_flag_settings", nth=2)
        adding.join(5)
        self.assertEqual([one.get("ok") for one in said], [True])
        kinds = [m["request"]["subtype"] for m in claude.got if m.get("type") == "control_request"]
        self.assertEqual(kinds[:2], ["initialize", "apply_flag_settings"])
        self.assertEqual(self.layers(claude), [None, [extra]], "the last layer it was given names the folder")


class AFolderAddedASecondTime(unittest.TestCase):
    def test_it_is_listed_once_and_named_once_to_the_next_claude_code(self):
        """12T6: /add-dir of a folder the session has already. Listed twice, the pane
        said it twice, and every later start named it twice."""
        d = tb.a_daemon("d23g")
        d.spawn(None)
        claude = d.started[-1]
        extra, more = (os.path.realpath(tempfile.mkdtemp(prefix="mc-test-extra-")) for _ in range(2))
        said = []
        for nth, path in enumerate((extra, more, extra), 1):
            m10.answers(claude, "apply_flag_settings", nth=nth)
            said.append(d.handle({"op": "adddir", "path": path}))
        self.assertEqual(said[-1], {"ok": True, "dirs": [more, extra], "path": extra})
        self.assertEqual(claude.asked("apply_flag_settings")[-1]["request"]["settings"], {"permissions": {"additionalDirectories": [more, extra]}})
        self.assertEqual(tb.notes(d, "dirs")[-1], {"type": "dirs", "dirs": [more, extra], "added": extra})
        self.assertTrue(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"])
        argv = d.started[-1].argv
        self.assertEqual([argv[i + 1] for i, word in enumerate(argv) if word == "--add-dir"], [more, extra])


class LetGo(unittest.TestCase):
    """12B1: a daemon started for a command that was refused reads the conversation
    back and ends. The pane takes what such a reading does not have for never taken
    (store.js `readBack`), which holds where the Claude Code a killed daemon left
    running was ended first, as a start ends it."""

    def setUp(self):
        self.started = []

    def tearDown(self):
        for proc in self.started:
            if proc.poll() is None:
                proc.kill()
            proc.wait()

    def held(self, slot, **left):
        session = "sess-%s-%d" % (slot, os.getpid())
        proc = tb.a_process(*tb.CLAUDES, "--resume", session)
        self.started.append(proc)
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript(session, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        os.makedirs(bridge.slot_dir(slot), exist_ok=True)
        bridge.write_json(os.path.join(bridge.slot_dir(slot), "meta.json"), dict({"session_id": session, "claude_pid": proc.pid, "opts": {"cwd": cwd}}, **left))
        return tb.a_daemon(slot, cwd=cwd, resume=session, hold=True), proc

    def test_it_ends_the_claude_code_the_daemon_before_left_before_it_reads_the_file(self):
        d, left = self.held("d23g")
        replay = d.replay_history
        ran = []

        def read_back(*a, **k):
            ran.append(bool(bridge.arguments_of(left.pid)))
            return replay(*a, **k)
        d.replay_history = read_back
        d.save()  # (as a daemon's first step: the slot's state is its own from there on)
        self.assertIsNone(bridge.read_json(os.path.join(d.dir, "meta.json"))["claude_pid"], "no later daemon is told of it")
        d.let_go()
        self.assertEqual(ran, [False], "it still ran when the file was read")
        self.assertEqual(left.wait(5), -signal.SIGTERM)
        self.assertEqual((d.state, d.stopping, d.started), ("stopped", True, []))
        self.assertEqual([note.get("found", True) for note in tb.notes(d, "history_end")] or [note["type"] for note in tb.notes(d, "history")], [True])

    def test_the_slots_word_of_a_terminal_is_still_said(self):
        """(Ending what was left empties what the daemon before said: read first.)"""
        d, left = self.held("d23g2", handed_off="terminal")
        d.let_go()
        self.assertEqual(left.wait(5), -signal.SIGTERM)
        self.assertEqual([(note["to"], note["session_id"]) for note in tb.notes(d, "handed_off")], [("terminal", d.session_id)])

    def test_one_whose_command_started_claude_code_ends_nothing_here(self):
        d, left = self.held("d23g3")
        d.spawns = 1  # (its command came, and started)
        d.let_go()
        self.assertIsNone(left.poll())
        self.assertFalse(d.stopping)


class ASlotThatIsALink(unittest.TestCase):
    def test_no_daemon_serves_it(self):
        """12S1: a daemon for `slots/x` → a folder of his took that folder to 0700 and
        wrote its lock, its log and its socket there (and its tidying went through it)."""
        import stat
        state = tempfile.mkdtemp(prefix="mc-d23-state-")
        his = tempfile.mkdtemp(prefix="mc-d23-his-")
        os.chmod(his, 0o755)
        with open(os.path.join(his, "settings.json"), "w") as f:
            f.write("{}")
        os.makedirs(os.path.join(state, "slots"))
        os.symlink(his, os.path.join(state, "slots", "d23-linked"))
        made = []
        with mock.patch.object(bridge, "STATE", state):
            try:
                with self.assertRaises(SystemExit) as refused:
                    made.append(bridge.Daemon("d23-linked", {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")}))
            finally:
                tb.MADE.extend(made)
        self.assertIn("is a symlink", str(refused.exception))
        self.assertEqual((stat.S_IMODE(os.stat(his).st_mode), os.listdir(his)), (0o755, ["settings.json"]))


# Claude Code's reader and writer of a permission rule, from the program's text (2.1.328:
# `A`, `R`, `EM`, `Dr`, `yNi`, `g`, `yn`), and its reader of a pattern's escapes (`BSr`).
def unescaped(text, char, last=False):
    """Where a character stands with no backslash before it that counts (an even run)."""
    places = range(len(text) - 1, -1, -1) if last else range(len(text))
    for n in places:
        if text[n] == char:
            run = len(text[:n]) - len(text[:n].rstrip("\\"))
            if run % 2 == 0:
                return n
    return -1


def read_rule(rule):
    """A rule as Claude Code reads it: the tool's name and what the rule holds."""
    if "(" not in rule and ")" not in rule:
        return rule, None
    opens, closes = unescaped(rule, "("), unescaped(rule, ")", last=True)
    name = rule[:opens] if opens >= 0 else ""
    if opens == -1 or closes <= opens or closes != len(rule) - 1 or "(" in name or ")" in name:
        return None, None  # malformed
    held = rule[opens + 1:closes]
    return name, held.replace("\\(", "(").replace("\\)", ")").replace("\\\\", "\\")


def written_rule(name, held):
    """…and as it writes one: how it keeps a rule, and lists it (`list_permission_rules`)."""
    return "%s(%s)" % (name, held.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)"))


def named_by(pattern):
    """The one name a pattern stands for, or None where it holds a character a pattern
    reads as more than itself with no backslash before it, or a backslash before any other.
    (A question mark is taken for itself: it is any one character, the name's own with
    the others, and a backslash before it is no way to say it. What the matcher makes
    of a pattern: test_daemon24.py `gi`.)"""
    out, n = "", 0
    while n < len(pattern):
        if pattern[n] == "\\":
            if n + 1 == len(pattern) or pattern[n + 1] not in "\\[]!#()|+^$* \t":
                return None
            out += pattern[n + 1]
            n += 2
        elif pattern[n] in "[]()|+^$*":
            return None
        else:
            out += pattern[n]
            n += 1
    return out


class TheRuleAsClaudeCodeReadsIt(unittest.TestCase):
    """12S2, 12Q1: Claude Code reads a rule before it reads the pattern in it, and keeps
    and lists the rule as it writes one. Escaped for the pattern alone, a state folder
    with a backslash in its name was not the folder denied, and one with a bracket, a
    star or a question mark was listed in other words than the daemon's: "not held",
    in red, at every start."""

    PLACES = ("/h/.local/state/my-claude", "/h/br[1]ck/a*b (c)?/s", "/h/back\\slash/s", "/h/a\\(b\\)/s", "/h/ends\\", "/h/two\\\\/s",
              "/h/a|b+c^d$e/s", "/h/(", "C:\\Users\\me (1)\\state")

    def test_the_pattern_it_reads_is_the_folder_and_the_rule_it_lists_is_the_one_written(self):
        for place in self.PLACES:
            rule = bridge.denied(place)
            name, held = read_rule(rule)
            self.assertEqual(name, "Edit", place)
            self.assertEqual((held[:1], held[-3:]), ("/", "/**"), place)
            self.assertEqual(named_by(held[1:-3]), place, "the pattern Claude Code reads names another folder: %r" % held)
            self.assertEqual(written_rule(name, held), rule, "listed in other words than written: %r" % place)

    def test_the_port_reads_claude_codes_own_examples(self):
        """(What the port is held against: rules as Claude Code writes them itself.)"""
        self.assertEqual(read_rule("Bash"), ("Bash", None))
        self.assertEqual(read_rule("Bash(echo \\(hi\\))"), ("Bash", "echo (hi)"))
        self.assertEqual(read_rule("Read(//c/a\\\\b)"), ("Read", "//c/a\\b"))
        self.assertEqual((read_rule("Bash(echo (hi)"), read_rule("Bash(echo")), (("Bash", "echo (hi"), (None, None)))
        self.assertEqual(written_rule("Bash", "echo (hi) \\ x"), "Bash(echo \\(hi\\) \\\\ x)")
        self.assertEqual((named_by("a\\[1\\]"), named_by("a[1]"), named_by("a\\b")), ("a[1]", None, None))

    def test_the_rules_read_back_count_as_held_in_claude_codes_words(self):
        d = tb.a_daemon("d23s2")
        d.spawn(None)
        with mock.patch.object(bridge, "STATE", "/h/br[1]ck/a*b (c)?/s"):
            listed = [written_rule(*read_rule(rule)) for rule in bridge.kept_from_claude()["permissions"]["deny"]]
            d.rules_read(d.proc, {"subtype": "success", "response": {"state": {"rules": [
                {"behavior": "deny", "source": "flagSettings", "rule": rule} for rule in listed], "managedOnly": False}}})
        self.assertEqual(tb.notes(d, "error"), [])


class ATerminalsArguments(unittest.TestCase):
    def test_an_argument_that_is_no_string_is_passed_as_a_start_passes_it(self):
        """12S4: `status --cut` raised on it, where the daemon's own start takes it."""
        beside = bridge.for_terminal({"args": ["--max-turns", 5]})
        self.assertEqual(beside, {"args": ["--settings", json.dumps(bridge.kept_from_claude()), "--max-turns", "5"], "unruled": False})
        self.assertEqual(bridge.for_terminal({"args": ["--settings", "/w/mine.json", 5]}), {"args": ["--settings", "/w/mine.json", "5"], "unruled": True})


class TheTrustThatWasNotRead(unittest.TestCase):
    """12Q2: Claude Code reads the folder's trust from the first thing it is told, where
    that is `initialize`; its answer then says what came of it. An answer with no word
    of it, to a start that told the trust, was passed over."""

    def started(self, slot, **env):
        d = tb.a_daemon(slot)
        d.env = dict(d.env, **env)
        d.spawn(None)
        return d, d.started[-1]

    def test_no_word_of_a_trust_that_was_told_is_said(self):
        d, claude = self.started("d23q")
        self.assertIn("workspaceTrust", tb.hello(claude))
        tb.answer_to(d, claude, "initialize", {"commands": [], "session_state": "idle"})
        # (13W5: a line of its own. A terminal's question cures nothing of it.)
        self.assertEqual([note["text"] for note in tb.notes(d, "error")], [
            "Claude Code did not read that this folder is trusted: the project's MCP servers, plugins and agent hooks "
            "may stay off in this conversation. /restart tells it again."])
        self.assertEqual(d.state, "idle")

    def test_where_none_was_told_or_it_was_recorded_nothing_is_said(self):
        d, claude = self.started("d23q2")
        tb.answer_to(d, claude, "initialize", {"commands": [], "workspace_trust_recorded": True})
        self.assertEqual(tb.notes(d, "error"), [])
        d = tb.a_daemon("d23q3")
        d.env = dict(d.env, **tb.claude_trusts(os.path.realpath(d.cwd)))
        d.spawn(None)
        self.assertNotIn("workspaceTrust", tb.hello(d.started[-1]))
        tb.answer_to(d, d.started[-1], "initialize", {"commands": []})
        self.assertEqual(tb.notes(d, "error"), [])


if __name__ == "__main__":
    unittest.main()
