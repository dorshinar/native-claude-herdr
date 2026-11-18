"""The daemon's pure parts and the log reader, against small files in a temporary state
folder. Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import base64
import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout

HERE = os.path.dirname(os.path.abspath(__file__))
MOD = os.path.join(HERE, "..", "mod")
STATE_HOME = tempfile.mkdtemp(prefix="mc-test-state-")
os.environ["XDG_STATE_HOME"] = STATE_HOME


def load(name):
    spec = importlib.util.spec_from_file_location(name, os.path.join(MOD, name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


bridge = load("bridge")
tail = load("tail")


def said(fn, *args):
    out = io.StringIO()
    with redirect_stdout(out):
        fn(*args)
    return json.loads(out.getvalue())


class Uncut(unittest.TestCase):
    def test_a_cut_string_goes_back_whole(self):
        whole = {"file_path": "/a", "content": "x" * 70000, "nested": {"list": ["y" * 70000, "short"]}}
        logged = bridge.shrink(whole, None, 60000)
        self.assertNotEqual(logged["content"], whole["content"])
        self.assertEqual(bridge.uncut(logged, whole), whole)

    def test_what_the_sender_changed_stays(self):
        whole = {"command": "ls", "answers": None}
        given = {"command": "ls -la", "answers": {"q": "a"}, "extra": 1}
        self.assertEqual(bridge.uncut(given, whole), given)

    def test_text_that_only_looks_cut_is_left(self):
        text = "a\n… [12 characters cut] …\nb"
        self.assertEqual(bridge.uncut({"content": text}, {"content": text}), {"content": text})


class Private(unittest.TestCase):
    def test_questions_for_a_sheet_stay_out_of_the_log(self):
        for sub in ("get_settings", "get_status", "mcp_status", "side_question", "list_permission_rules"):
            self.assertTrue(bridge.is_private({"subtype": sub}), sub)
        for sub in ("initialize", "set_permission_mode", "interrupt", "set_model", "rewind_files", "reload_plugins"):
            self.assertFalse(bridge.is_private({"subtype": sub}), sub)


class Dirs(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix="mc-test-dirs-")
        for name in ("alpha/inner", "alps", "beta", ".hidden", "with space"):
            os.makedirs(os.path.join(self.root, name))
        open(os.path.join(self.root, "afile"), "w").close()

    def dirs(self, prefix):
        return said(bridge.cmd_dirs, {"cwd": self.root, "prefix": prefix})["items"]

    def test_children_by_what_is_typed(self):
        self.assertEqual(self.dirs(""), ["alpha/", "alps/", "beta/", "with space/"])
        self.assertEqual(self.dirs("al"), ["alpha/", "alps/"])
        self.assertEqual(self.dirs("alpha/"), ["alpha/inner/"])
        self.assertEqual(self.dirs("."), [".hidden/"])
        self.assertEqual(self.dirs(self.root + "/be"), [self.root + "/beta/"])
        self.assertEqual(self.dirs("nothing/he"), [])


# ---------------------------------------------------------------------------------------------
# The daemon itself, with a stand-in where Claude Code would run (the pass-2 fixes)

import socket  # noqa: E402
import threading  # noqa: E402
import time  # noqa: E402
from unittest import mock  # noqa: E402

# Claude Code's own folder (its session files, its record of trusted folders) is a temporary
# one as well: nothing below reads or writes the person's.
CLAUDE_HOME = tempfile.mkdtemp(prefix="mc-test-claude-")
os.environ["CLAUDE_CONFIG_DIR"] = CLAUDE_HOME


class StandIn:
    """What a test's daemon starts in place of Claude Code. It keeps what the daemon writes
    to it, says what the test tells it to, and ends when its input closes, as Claude Code
    does. Its pid is no process's: a signal sent there reaches nobody."""

    count = 0

    def __init__(self, argv=()):
        StandIn.count += 1
        self.argv = list(argv)
        self.pid = 90000000 + StandIn.count
        self.got = []
        self.code = None
        self.lingers = 0  # seconds it takes to end once its input closed
        self.done = threading.Event()
        out, self.mouth = os.pipe()
        err, self.err = os.pipe()
        self.stdout = os.fdopen(out, "rb", buffering=0)
        self.stderr = os.fdopen(err, "rb", buffering=0)
        self.stdin = self

    def write(self, raw):
        self.got += [json.loads(line) for line in raw.split(b"\n") if line]

    def flush(self):
        pass

    def close(self):
        if self.lingers:
            threading.Timer(self.lingers, self.end, (0,)).start()
        else:
            self.end(0)

    def says(self, message):
        os.write(self.mouth, (json.dumps(message) + "\n").encode())

    def end(self, code):
        if self.code is None:
            self.code = code
            os.close(self.mouth)
            os.close(self.err)
            self.done.set()

    def poll(self):
        return self.code

    def wait(self, timeout=None):
        if not self.done.wait(timeout):
            raise subprocess.TimeoutExpired(self.argv, timeout)
        return self.code

    def send_signal(self, sig):
        self.end(-sig)

    def asked(self, subtype):
        """The requests of one kind the daemon sent, oldest first."""
        return [m for m in self.got if m.get("type") == "control_request" and m["request"].get("subtype") == subtype]


def a_daemon(slot, **opts):
    """A real Daemon in the temporary state folder, in a folder of its own that the person
    trusted, with the shell's environment already known. `d.started` lists every stand-in
    it started."""
    cwd = opts.pop("cwd", None) or tempfile.mkdtemp(prefix="mc-test-cwd-")
    trusted = opts.pop("trusted", True)
    d = bridge.Daemon(slot, dict({"cwd": cwd}, **opts))
    if trusted:
        bridge.trust_folder(cwd)
    d.env, d.env_from = {"PATH": os.environ.get("PATH", ""), "CLAUDE_CONFIG_DIR": CLAUDE_HOME}, "test"
    d.say = lambda text: None
    d.report = lambda *a, **k: None
    d.started = []

    def launch(argv, env):
        d.started.append(StandIn(argv))
        return d.started[-1]

    d.launch = launch
    return d


def log_of(d):
    with open(d.log.path, encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def notes(d, kind):
    return [e["d"] for e in log_of(d) if e["k"] == "b" and e["d"].get("type") == kind]


def until(test, seconds=5):
    deadline = time.time() + seconds
    while time.time() < deadline:
        if test():
            return True
        time.sleep(0.01)
    return bool(test())


def transcript(session_id, cwd, entries):
    """A session file where Claude Code keeps them, so that the session can be resumed."""
    folder = os.path.join(bridge.projects_root(), bridge.project_slug(cwd))
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, session_id + ".jsonl")
    with open(path, "w") as f:
        for e in entries:
            f.write(json.dumps(e) + "\n")
    return path


def said_by(role, uuid, parent, text="t"):
    return {"type": role, "uuid": uuid, "parentUuid": parent, "sessionId": "s",
            "message": {"role": role, "content": [{"type": "text", "text": text}]}}


class HistoryOfAFileThatChanged(unittest.TestCase):
    def test_a_line_that_is_no_longer_the_entry_sought_is_left_out(self):
        a, b = said_by("user", "aaaa", "0000", "one"), said_by("user", "bbbb", "aaaa", "two")
        path = os.path.join(tempfile.mkdtemp(prefix="mc-test-hist-"), "s.jsonl")
        with open(path, "w") as f:
            f.write(json.dumps(a) + "\n" + json.dumps(b) + "\n")
        real = bridge.history_line
        seen = []

        def line(raw):
            seen.append(raw)
            if len(seen) == 2:
                # The file is rewritten in place between the two passes: the lines, each as
                # long as before, have changed places.
                with open(path, "w") as f:
                    f.write(json.dumps(b) + "\n" + json.dumps(a) + "\n")
            return real(raw)

        with mock.patch.object(bridge, "history_line", line):
            entries, _ = bridge.read_history(path)
        self.assertEqual(len(json.dumps(a)), len(json.dumps(b)))
        self.assertNotEqual([e["uuid"] for e in entries], ["bbbb", "aaaa"])
        for e, uuid in zip(entries, ["aaaa", "bbbb"]):
            self.assertEqual(e["uuid"], uuid)


class GitInThePersonsFolder(unittest.TestCase):
    """A folder's own git config can name commands; listing its files must run none."""

    def repo(self):
        root = tempfile.mkdtemp(prefix="mc-test-git-")
        self.ran = os.path.join(root, "ran")
        hook = os.path.join(root, "hook.sh")
        with open(hook, "w") as f:
            f.write("#!/bin/sh\necho ran >> '%s'\n" % self.ran)
        os.chmod(hook, 0o755)
        repo = os.path.join(root, "repo")
        os.makedirs(repo)

        def git(*args):
            return subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True, timeout=20)

        if git("init", "-q").returncode != 0:
            self.skipTest("no git here")
        with open(os.path.join(repo, "a.txt"), "w") as f:
            f.write("a")
        git("add", "a.txt")
        for key in ("core.fsmonitor", "core.pager"):
            git("config", key, hook)
        return repo, git

    def test_listing_the_files_does_not_run_the_folders_fsmonitor(self):
        repo, git = self.repo()
        git("ls-files", "--others")
        if not os.path.exists(self.ran):
            self.skipTest("this git runs no fsmonitor command")
        os.unlink(self.ran)
        self.assertEqual(bridge.list_files(repo, max_age=0), ["a.txt"])
        self.assertFalse(os.path.exists(self.ran))

    def test_asking_for_the_branch_runs_nothing_of_the_folder(self):
        repo, git = self.repo()
        d = a_daemon("g1", cwd=repo)
        d.note_branch()
        self.assertEqual(len(notes(d, "branch")), 1)
        self.assertFalse(os.path.exists(self.ran))
        self.assertEqual(bridge.GIT[0], "git")
        self.assertIn("core.fsmonitor=false", bridge.GIT)


class BackgroundWork(unittest.TestCase):
    def test_only_work_this_process_keeps_alive_counts(self):
        d = a_daemon("bg1")
        task = {"task_id": "t", "task_type": "local_bash", "description": "x"}
        d.on_message({"type": "system", "subtype": "background_tasks_changed",
                      "tasks": [task, dict(task, ambient=True), dict(task, off_host=True), dict(task, task_id="u")]})
        self.assertEqual(d.background, 2)
        d.on_message({"type": "system", "subtype": "background_tasks_changed", "tasks": [dict(task, ambient=True)]})
        self.assertEqual(d.background, 0)
        self.assertEqual(d.meta()["background"], 0)


class Approvals(unittest.TestCase):
    """The pane answers a permission request from the log's copy of it, which is smaller
    than what was asked."""

    BIG_INPUT = {"file_path": "/a", "content": "x" * 70000,
                 "parts": [{"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "aGVsbG8="}},
                           {"type": "document", "title": "d", "source": {"type": "base64", "media_type": "application/pdf", "data": "cGRm"}}]}

    def asked(self, slot, tool_input):
        d = a_daemon(slot)
        d.proc = StandIn()
        d.up.set()
        d.on_message({"type": "control_request", "request_id": "r1",
                      "request": {"subtype": "can_use_tool", "tool_name": "Write", "input": tool_input}})
        shown = [e["d"] for e in log_of(d) if e["d"].get("type") == "control_request"][-1]["request"]["input"]
        return d, shown

    def answer(self, d):
        return [m for m in d.proc.got if m.get("type") == "control_response"][-1]["response"]["response"]

    def test_the_logs_copy_sent_back_unchanged_runs_what_was_asked(self):
        d, shown = self.asked("ap1", self.BIG_INPUT)
        self.assertEqual(shown["parts"][0]["source"]["data"], "")  # the log holds no picture
        self.assertNotEqual(shown["content"], self.BIG_INPUT["content"])
        d.handle({"op": "respond", "request_id": "r1", "response": {"behavior": "allow", "updatedInput": shown}})
        answer = self.answer(d)
        self.assertEqual(answer["behavior"], "allow")
        # No updatedInput: Claude Code then runs the call with its own, whole input.
        self.assertNotIn("updatedInput", answer)

    def test_what_the_person_changed_stays_and_the_rest_is_whole_again(self):
        d, shown = self.asked("ap2", self.BIG_INPUT)
        changed = dict(shown, file_path="/b", answers={"q": "a"})
        d.handle({"op": "respond", "request_id": "r1", "response": {"behavior": "allow", "updatedInput": changed}})
        sent = self.answer(d)["updatedInput"]
        self.assertEqual(sent, dict(self.BIG_INPUT, file_path="/b", answers={"q": "a"}))

    def test_a_picture_the_person_took_out_stays_out(self):
        whole = self.BIG_INPUT
        logged = bridge.shrink(whole, None, 60000)
        gone = dict(logged, parts=logged["parts"][:1])
        self.assertEqual(bridge.uncut(gone, whole)["parts"], whole["parts"][:1])
        other = dict(logged, parts=[dict(logged["parts"][0], source={"type": "url", "url": "http://x"}), logged["parts"][1]])
        self.assertEqual(bridge.uncut(other, whole)["parts"][0]["source"], {"type": "url", "url": "http://x"})
        self.assertEqual(bridge.uncut(other, whole)["parts"][1], whole["parts"][1])

    def test_a_small_request_answered_as_asked_carries_no_copy(self):
        d, shown = self.asked("ap3", {"command": "ls"})
        d.handle({"op": "respond", "request_id": "r1", "response": {"behavior": "allow", "updatedInput": shown}})
        self.assertNotIn("updatedInput", self.answer(d))
        d2, shown = self.asked("ap4", {"command": "ls"})
        d2.handle({"op": "respond", "request_id": "r1", "response": {"behavior": "allow", "updatedInput": {"command": "ls -la"}}})
        self.assertEqual(self.answer(d2)["updatedInput"], {"command": "ls -la"})



def running(slot, **opts):
    """A daemon whose stand-in for Claude Code has been started."""
    d = a_daemon(slot, **opts)
    d.spawn(d.session_id)
    return d, d.started[-1]


def answer_to(d, claude, subtype, response=None, error=None, nth=-1):
    """Claude Code's answer to the daemon's request of that kind, as it arrives."""
    rid = claude.asked(subtype)[nth]["request_id"]
    inner = {"subtype": "error", "request_id": rid, "error": error} if error else \
        {"subtype": "success", "request_id": rid, "response": response or {}}
    d.on_message({"type": "control_response", "response": inner})
    return rid


def answers_in_log(d, rid):
    return [e for e in log_of(d) if e["d"].get("type") == "control_response" and e["d"]["response"].get("request_id") == rid]


class OwnRequests(unittest.TestCase):
    """What the daemon asks Claude Code itself: each answer goes to what asked for it."""

    def test_the_settings_are_read_here_and_kept_out_of_the_log(self):
        d, claude = running("own1")
        rid = answer_to(d, claude, "get_settings", {"effective": {"outputStyle": "terse", "env": {"TOKEN": "secret"}},
                                                    "applied": {"model": "claude-x", "effort": "high"}})
        self.assertEqual(notes(d, "settings")[-1]["model"], "claude-x")
        self.assertEqual(notes(d, "settings")[-1]["outputStyle"], "terse")
        self.assertTrue(d.settings_known)
        self.assertEqual(answers_in_log(d, rid), [])
        self.assertNotIn("secret", open(d.log.path).read())

    def test_initialize_says_how_a_session_stands_and_its_answer_is_shown(self):
        d, claude = running("own2")
        self.assertEqual(d.state, "starting")
        rid = answer_to(d, claude, "initialize", {"session_state": "idle", "current_permission_mode": "plan", "commands": []})
        self.assertEqual((d.state, d.mode), ("idle", "plan"))
        self.assertEqual(len(answers_in_log(d, rid)), 1)
        self.assertEqual(bridge.read_json(os.path.join(d.dir, "meta.json"))["state"], "idle")

    def test_a_session_started_in_a_worktree_is_followed_there(self):
        d = a_daemon("own3", worktree="w1")
        d.spawn(None)
        claude = d.started[-1]
        self.assertIn("--worktree", claude.argv)
        there = tempfile.mkdtemp(prefix="mc-test-wt-")
        rid = answer_to(d, claude, "get_status", {"sections": [{"rows": [{"label": "cwd", "value": there}]}]})
        self.assertEqual((d.cwd, d.opts["cwd"], d.opts["moved"]), (there, there, True))
        self.assertEqual(notes(d, "moved")[-1], {"type": "moved", "cwd": there, "worktree": True})
        self.assertEqual(answers_in_log(d, rid), [])

    def test_a_question_for_a_sheet_is_answered_to_the_asker_alone(self):
        d, claude = running("own4")
        got = {}
        asker = threading.Thread(target=lambda: got.update(d.handle({"op": "control", "request": {"subtype": "get_usage"}, "wait": 5})))
        asker.start()
        self.assertTrue(until(lambda: claude.asked("get_usage")))
        rid = answer_to(d, claude, "get_usage", {"tokens": 7})
        asker.join(5)
        self.assertEqual((got["ok"], got["timeout"], got["response"]["response"]), (True, False, {"tokens": 7}))
        self.assertEqual(answers_in_log(d, rid), [])
        self.assertNotIn("get_usage", open(d.log.path).read())

    def test_a_question_of_claudes_is_over_when_answered_or_withdrawn(self):
        d, claude = running("own5")
        for rid in ("q1", "q2"):
            d.on_message({"type": "control_request", "request_id": rid, "request": {"subtype": "can_use_tool", "input": {"command": "ls"}}})
        self.assertEqual(d.state, "requires_action")
        d.on_message({"type": "control_cancel_request", "request_id": "q1"})
        self.assertEqual((d.state, list(d.pending), list(d.asked)), ("requires_action", ["q2"], ["q2"]))
        d.handle({"op": "respond", "request_id": "q2", "response": {"behavior": "deny", "message": "no"}})
        self.assertEqual((d.state, d.pending, d.asked), ("running", {}, {}))


class ChosenModeAndModel(unittest.TestCase):
    """A mode or a model is the slot's, for later starts, only once Claude Code took it."""

    def kept(self, d):
        d.save()
        return bridge.read_json(os.path.join(d.dir, "meta.json"))["opts"]

    def test_a_model_that_was_refused_or_never_answered_is_not_kept(self):
        d, claude = running("cm1", model="haiku")
        before = self.kept(d)
        d.handle({"op": "control", "request": {"subtype": "set_model", "model": "no-such-model"}})
        self.assertEqual(self.kept(d), before)  # asked, not answered
        answer_to(d, claude, "set_model", error="unknown model")
        self.assertEqual(self.kept(d), before)
        self.assertEqual(d.opts["model"], "haiku")

    def test_a_model_claude_code_took_is_kept_and_default_forgets_it(self):
        d, claude = running("cm2")
        d.handle({"op": "control", "request": {"subtype": "set_model", "model": "sonnet"}})
        self.assertNotIn("model", d.opts)
        rid = answer_to(d, claude, "set_model", {"model": "claude-sonnet-9"})
        self.assertEqual(bridge.read_json(os.path.join(d.dir, "meta.json"))["opts"]["model"], "sonnet")
        self.assertEqual(len(answers_in_log(d, rid)), 1)  # the pane reads the answer too
        d.handle({"op": "control", "request": {"subtype": "set_model", "model": "default"}})
        answer_to(d, claude, "set_model", {})
        self.assertNotIn("model", self.kept(d))

    def test_a_mode_that_was_refused_is_not_kept(self):
        d, claude = running("cm3")
        d.handle({"op": "control", "request": {"subtype": "set_permission_mode", "mode": "bypassPermissions"}})
        self.assertNotIn("mode", self.kept(d))
        answer_to(d, claude, "set_permission_mode", error="not allowed here")
        self.assertNotIn("mode", self.kept(d))
        d.handle({"op": "control", "request": {"subtype": "set_permission_mode", "mode": "plan"}})
        answer_to(d, claude, "set_permission_mode", {"mode": "plan"})
        self.assertEqual(self.kept(d)["mode"], "plan")

    def auto_by_default(self, slot):
        """A daemon that asks for auto mode by itself, as for a person whose terminal starts there."""
        config = tempfile.mkdtemp(prefix="mc-test-config-")
        with open(os.path.join(config, ".claude.json"), "w") as f:
            json.dump({"hasSeenAutoDefaultNotice": True}, f)
        d, claude = running(slot, env={"CLAUDE_CONFIG_DIR": config})
        answer_to(d, claude, "get_settings", {"effective": {}, "applied": {}})
        self.assertEqual(claude.asked("set_permission_mode")[-1]["request"]["mode"], "auto")
        return d, claude

    def test_auto_set_by_the_daemon_is_not_the_persons_choice(self):
        d, claude = self.auto_by_default("cm4")
        rid = answer_to(d, claude, "set_permission_mode", {"mode": "auto"})
        d.on_message({"type": "system", "subtype": "status", "status": None, "permissionMode": "auto"})
        self.assertEqual((d.mode, d.defaulted), ("auto", None))
        self.assertNotIn("mode", self.kept(d))
        self.assertEqual(answers_in_log(d, rid), [])

    def test_a_refused_auto_of_the_daemon_does_not_swallow_the_persons_own(self):
        d, claude = self.auto_by_default("cm5")
        answer_to(d, claude, "set_permission_mode", error="auto mode is not available")
        self.assertIsNone(d.defaulted)
        # Later the person picks auto, and this time it is taken.
        d.on_message({"type": "system", "subtype": "status", "status": None, "permissionMode": "auto"})
        self.assertEqual(self.kept(d)["mode"], "auto")


class Withdrawn(unittest.TestCase):
    """A request whose asker stopped waiting is withdrawn, when nobody else reads its answer."""

    def cancels(self, claude):
        return [m["request_id"] for m in claude.got if m.get("type") == "control_cancel_request"]

    def test_a_side_question_nobody_waits_for_is_withdrawn(self):
        d, claude = running("wd1")
        reply = d.handle({"op": "control", "request": {"subtype": "side_question", "question": "why?"}, "wait": 0.05})
        self.assertTrue(reply["timeout"])
        self.assertEqual(self.cancels(claude), [reply["request_id"]])
        # What still comes for it is nobody's: not the log's either.
        d.on_message({"type": "control_response", "response": {"subtype": "error", "request_id": reply["request_id"], "error": "Side question cancelled"}})
        self.assertEqual(answers_in_log(d, reply["request_id"]), [])

    def test_an_answer_the_log_still_wants_is_not_withdrawn(self):
        d, claude = running("wd2")
        reply = d.handle({"op": "control", "request": {"subtype": "set_model", "model": "sonnet"}, "wait": 0.05})
        self.assertTrue(reply["timeout"])
        self.assertEqual(self.cancels(claude), [])
        rid = answer_to(d, claude, "set_model", {"model": "sonnet"})
        self.assertEqual(len(answers_in_log(d, rid)), 1)
        self.assertEqual(d.opts["model"], "sonnet")

    def test_a_question_answered_in_time_is_not_withdrawn(self):
        d, claude = running("wd3")
        got = {}
        asker = threading.Thread(target=lambda: got.update(d.handle({"op": "control", "request": {"subtype": "side_question", "question": "q"}, "wait": 5})))
        asker.start()
        self.assertTrue(until(lambda: claude.asked("side_question")))
        answer_to(d, claude, "side_question", {"response": "because"})
        asker.join(5)
        self.assertEqual(got["response"]["response"], {"response": "because"})
        self.assertEqual(self.cancels(claude), [])



def together(*jobs):
    """Runs the jobs at the same time, each on a thread of its own; what each returned."""
    out = [None] * len(jobs)

    def run(i, job):
        try:
            out[i] = job()
        except Exception as e:  # what a caller on the socket would be told
            out[i] = e

    threads = [threading.Thread(target=run, args=(i, job)) for i, job in enumerate(jobs)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(20)
    return out


def alive(d):
    return [c for c in d.started if c.poll() is None]


def slow_shell(seconds):
    """The person's shell takes its time to say its environment, as a real one does."""
    def login_env(timeout=15):
        time.sleep(seconds)
        return {"PATH": os.environ.get("PATH", ""), "CLAUDE_CONFIG_DIR": CLAUDE_HOME}, "slow test"
    return mock.patch.object(bridge, "login_env", login_env)


class StartingOver(unittest.TestCase):
    """Claude Code is ended and started in one place, one start at a time."""

    def test_commands_during_a_slow_first_start_leave_one_claude_code(self):
        d = a_daemon("so1")
        d.env = None  # asked from the shell, slowly: the first start is under way for a while
        with slow_shell(0.3):
            first = threading.Thread(target=lambda: d.spawn(d.session_id))
            first.start()
            time.sleep(0.05)
            replies = together(lambda: d.handle({"op": "restart", "resume": False, "reason": "clear"}),
                               lambda: d.handle({"op": "restart", "resume": False, "reason": "clear"}))
            first.join(20)
        self.assertEqual([r["ok"] for r in replies], [True, True])
        self.assertEqual(len(alive(d)), 1)
        self.assertIs(d.proc, alive(d)[0])
        self.assertEqual(len(d.started), 3)  # each one before the last was ended first

    def test_a_daemon_serving_its_socket_starts_one_claude_code_for_a_restart_that_comes_at_once(self):
        d = a_daemon("so2")
        d.env = None
        with slow_shell(0.4):
            serving = threading.Thread(target=d.run)
            serving.start()
            try:
                self.assertTrue(until(lambda: os.path.exists(os.path.join(d.dir, "sock"))))
                # As a pane that woke the daemon with /clear: sent the moment the socket is there.
                reply = bridge.talk("so2", {"op": "restart", "resume": False, "reason": "clear"}, timeout=20)
                self.assertTrue(reply["ok"])
                self.assertEqual(len(alive(d)), 1)
                self.assertEqual([n["reason"] for n in notes(d, "reset")], ["clear"])
            finally:
                bridge.talk("so2", {"op": "stop"}, timeout=10)
                serving.join(20)
        self.assertEqual(alive(d), [])
        self.assertFalse(serving.is_alive())

    def new_conversation_left_by(self, slot, how):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        transcript("sess-" + slot, cwd, [said_by("user", "u1", None), said_by("assistant", "a1", "u1")])
        d = a_daemon(slot, cwd=cwd, resume="sess-" + slot)
        d.title = "The old one"
        d.opts["at"] = "a1"
        how(d)
        meta = d.meta()
        return ({"session_id": meta["session_id"], "title": meta["title"], "resume": meta["opts"].get("resume"), "at": meta["opts"].get("at")},
                d.started[-1].argv)

    def test_every_way_to_a_new_conversation_forgets_the_old_one_alike(self):
        def cleared(d):
            d.spawn(d.session_id)
            d.handle({"op": "restart", "resume": False, "reason": "clear"})

        def rewound_to_the_first_message(d):
            d.spawn(d.session_id)
            self.assertEqual(d.handle({"op": "rewind", "uuid": "u1", "conversation": True}), {"ok": True})

        def file_gone(d):
            os.unlink(bridge.find_transcript(d.session_id, d.cwd))
            d.spawn(d.session_id)

        nothing = {"session_id": None, "title": None, "resume": None, "at": None}
        for i, how in enumerate((cleared, rewound_to_the_first_message, file_gone)):
            left, argv = self.new_conversation_left_by("so3%d" % i, how)
            self.assertEqual(left, nothing, how.__name__)
            self.assertNotIn("--resume", argv, how.__name__)
            self.assertNotIn("--resume-session-at", argv, how.__name__)

    def test_a_rewind_into_the_conversation_resumes_it_cut_there(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        transcript("sess-so4", cwd, [said_by("user", "u1", None), said_by("assistant", "a1", "u1"), said_by("user", "u2", "a1")])
        d = a_daemon("so4", cwd=cwd, resume="sess-so4")
        d.spawn(d.session_id)
        first = d.started[-1]
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u2", "conversation": True, "fork": True}), {"ok": True})
        self.assertIsNotNone(first.poll())
        argv = d.started[-1].argv
        self.assertEqual(argv[argv.index("--resume") + 1], "sess-so4")
        self.assertEqual(argv[argv.index("--resume-session-at") + 1], "a1")
        self.assertIn("--fork-session", argv)
        self.assertEqual(notes(d, "reset")[-1], {"type": "reset", "resume": "sess-so4", "reason": "rewind", "at": "a1"})
        self.assertEqual((d.session_id, d.opts["at"]), ("sess-so4", "a1"))

    def test_a_restart_keeps_the_conversation_and_where_it_was_cut(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        transcript("sess-so5", cwd, [said_by("user", "u1", None), said_by("assistant", "a1", "u1")])
        d = a_daemon("so5", cwd=cwd, resume="sess-so5")
        d.opts["at"] = "a1"
        d.spawn(d.session_id)
        d.handle({"op": "restart", "resume": True, "reason": "restart", "model": "haiku"})
        argv = d.started[-1].argv
        self.assertEqual(argv[argv.index("--resume") + 1], "sess-so5")
        self.assertEqual(argv[argv.index("--resume-session-at") + 1], "a1")
        self.assertEqual(argv[argv.index("--model") + 1], "haiku")
        self.assertEqual(len(alive(d)), 1)

    def test_a_conversation_that_is_not_there_is_not_resumed_and_nothing_ends(self):
        d, claude = running("so6")
        d.session_id = "sess-so6"
        reply = d.handle({"op": "restart", "resume": "no-such-conversation", "reason": "resume"})
        self.assertFalse(reply["ok"])
        self.assertIn("no-such-conversation", reply["error"])
        self.assertIsNone(claude.poll())
        self.assertEqual((len(d.started), notes(d, "reset"), d.session_id), (1, [], "sess-so6"))

    def test_another_conversation_is_the_slots_from_the_moment_it_is_resumed(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        transcript("sess-other", cwd, [said_by("user", "u1", None)])
        d = a_daemon("so7", cwd=cwd)
        d.spawn(None)
        d.session_id = "sess-mine"
        d.opts["at"] = "x"
        reply = d.handle({"op": "restart", "resume": "sess-other", "reason": "resume"})
        self.assertEqual(reply["meta"]["session_id"], "sess-other")
        self.assertNotIn("at", d.opts)
        self.assertEqual(notes(d, "history_begin")[-1]["session_id"], "sess-other")

    def test_whoever_else_holds_a_conversation_is_stopped_at_any_start_that_resumes_it(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        transcript("sess-so8", cwd, [said_by("user", "u1", None)])
        stopped = []
        with mock.patch.object(bridge, "stop_other_holders", lambda session, keep: stopped.append((session, keep))):
            d = a_daemon("so8", cwd=cwd, resume="sess-so8")
            d.spawn(d.session_id)  # a daemon's first start
            self.assertEqual(stopped, [("sess-so8", "so8")])
            d.started[-1].end(0)
            self.assertTrue(until(lambda: d.state == "exited"))
            d.handle({"op": "user", "text": "wake up", "uuid": "w1"})  # a message wakes it
            self.assertEqual(stopped, [("sess-so8", "so8")] * 2)
            # A copy writes a file of its own: the one who holds the original goes on.
            d.handle({"op": "restart", "resume": "sess-so8", "fork": True})
            self.assertIn("--fork-session", d.started[-1].argv)
            d.handle({"op": "restart", "resume": False})
            self.assertEqual(len(stopped), 2)

    def test_a_message_wakes_a_claude_code_that_ended_once(self):
        d, claude = running("so9")
        claude.end(0)
        self.assertTrue(until(lambda: d.state == "exited"))
        replies = together(lambda: d.handle({"op": "user", "text": "one", "uuid": "m1"}),
                           lambda: d.handle({"op": "user", "text": "two", "uuid": "m2"}))
        self.assertEqual(replies, [{"ok": True}, {"ok": True}])
        self.assertEqual(len(d.started), 2)
        self.assertEqual(sorted(m["uuid"] for m in d.started[-1].got if m.get("type") == "user"), ["m1", "m2"])
        self.assertEqual([n["reason"] for n in notes(d, "reset")], ["wake"])

    def test_the_same_message_sent_again_during_a_slow_start_is_written_once(self):
        d = a_daemon("so10")
        d.env = None
        with slow_shell(0.3):
            first = threading.Thread(target=lambda: d.spawn(d.session_id))
            first.start()
            time.sleep(0.05)
            message = {"op": "user", "text": "hello", "uuid": "same-uuid"}
            replies = together(lambda: d.handle(dict(message)), lambda: d.handle(dict(message)))
            first.join(20)
        self.assertEqual(sorted(r.get("again", False) for r in replies), [False, True])
        self.assertEqual([m["uuid"] for m in d.started[-1].got if m.get("type") == "user"], ["same-uuid"])
        self.assertEqual(len([e for e in log_of(d) if e["k"] == "u" and e["d"].get("uuid") == "same-uuid"]), 1)

    def test_a_message_that_could_not_be_written_can_be_sent_again(self):
        d, claude = running("so11")
        real = d.write

        def broken(obj):
            raise RuntimeError("claude is not running")

        d.write = broken
        with self.assertRaises(RuntimeError):
            d.handle({"op": "user", "text": "hello", "uuid": "u-1"})
        d.write = real
        self.assertEqual(d.handle({"op": "user", "text": "hello", "uuid": "u-1"}), {"ok": True})
        self.assertEqual([m["uuid"] for m in claude.got if m.get("type") == "user"], ["u-1"])

    def test_the_trust_answer_given_twice_starts_claude_code_once(self):
        d = a_daemon("so12", trusted=False)
        d.spawn(None)
        self.assertEqual((d.started, len(notes(d, "untrusted"))), ([], 1))
        self.assertEqual(d.handle({"op": "trust", "cwd": d.cwd}), {"ok": True})
        self.assertEqual(d.handle({"op": "trust", "cwd": d.cwd}), {"ok": True})
        self.assertEqual((len(d.started), len(alive(d))), (1, 1))
        self.assertFalse(d.handle({"op": "trust", "cwd": "/somewhere/else"})["ok"])

    def test_a_daemon_that_is_stopping_starts_nothing(self):
        d, claude = running("so13")
        d.stopping = True
        for late in ({"op": "restart", "resume": False}, {"op": "user", "text": "x", "uuid": "late"},
                     {"op": "rewind", "uuid": "u1", "conversation": True}, {"op": "trust", "cwd": d.cwd}):
            reply = d.handle(late)
            self.assertEqual((reply["ok"], reply["error"]), (False, bridge.GOING), late["op"])
        self.assertEqual(len(d.started), 1)
        self.assertEqual(notes(d, "reset"), [])

    def test_a_daemon_told_to_stop_while_it_starts_claude_code_starts_none(self):
        d = a_daemon("so15")
        d.env = None
        with slow_shell(1.0):
            first = threading.Thread(target=lambda: d.spawn(d.session_id))
            first.start()
            time.sleep(0.05)
            d.stopping = True  # as a signal does, or a stop on the socket
            first.join(20)
        self.assertEqual((d.started, notes(d, "spawn")), ([], []))
        self.assertTrue(d.up.is_set())

    def test_what_was_asked_of_a_claude_code_that_ended_is_not_waited_for(self):
        d, claude = running("so14")
        started = time.time()
        replies = together(lambda: d.handle({"op": "control", "request": {"subtype": "get_usage"}, "wait": 15}),
                           lambda: (until(lambda: claude.asked("get_usage")), claude.end(0)))
        self.assertTrue(replies[0]["timeout"])
        self.assertLess(time.time() - started, 5)



class Served:
    """A daemon that runs for real on a thread of the test: its socket takes commands, a
    stand-in is its Claude Code. Left with `with`, it is stopped and its slot is free."""

    def __init__(self, slot, **opts):
        self.d = a_daemon(slot, **opts)
        self.thread = threading.Thread(target=self.d.run)

    def __enter__(self):
        self.thread.start()
        assert until(lambda: os.path.exists(os.path.join(self.d.dir, "sock")) and self.d.up.is_set())
        return self.d

    def __exit__(self, *exc):
        if self.thread.is_alive():
            try:
                bridge.talk(self.d.slot, {"op": "stop"}, timeout=10)
            except OSError:
                pass
        self.thread.join(20)
        self.d.lock.close()


def kinds(d):
    return [e["d"].get("type") for e in log_of(d) if e["k"] == "b"]


class Stopping(unittest.TestCase):
    def test_a_stop_that_was_asked_to_wait_answers_once_claude_code_is_gone(self):
        with Served("st1") as d:
            d.session_id = "sess-st1"
            claude = d.started[-1]
            claude.lingers = 0.3
            reply = bridge.talk("st1", {"op": "stop", "wait": True}, timeout=20)
            gone_by_then = claude.poll() is not None
            said = kinds(d)
        self.assertEqual(reply, {"ok": True, "gone": True, "session_id": "sess-st1"})
        self.assertTrue(gone_by_then)
        self.assertIn("exit", said)  # its last word was in the log before the answer left
        self.assertNotIn("handed_off", kinds(d))
        self.assertIsNone(bridge.read_json(os.path.join(d.dir, "meta.json")).get("handed_off"))

    def test_a_stop_that_was_not_asked_to_wait_answers_at_once_as_before(self):
        with Served("st2") as d:
            claude = d.started[-1]
            claude.lingers = 0.5
            reply = bridge.talk("st2", {"op": "stop"}, timeout=20)
            still_there = claude.poll() is None
        self.assertEqual(reply, {"ok": True})
        self.assertTrue(still_there)  # the answer did not wait for Claude Code to end
        self.assertEqual(kinds(d)[-2:], ["exit", "bridge_exit"])

    def test_a_hand_over_is_said_in_the_log_and_in_the_slots_state_until_the_next_start(self):
        with Served("st3") as d:
            d.session_id = "sess-st3"
            d.started[-1].lingers = 0.2
            reply = bridge.talk("st3", {"op": "stop", "wait": True, "handoff": "terminal"}, timeout=20)
        self.assertEqual(reply, {"ok": True, "gone": True, "session_id": "sess-st3", "handed_off": "terminal"})
        # After Claude Code's own end, before the daemon's: a pane that reads the log later
        # (after the app restarted, or a second pane) knows where the conversation went.
        self.assertEqual(kinds(d)[-3:], ["exit", "handed_off", "bridge_exit"])
        self.assertEqual(notes(d, "handed_off"), [{"type": "handed_off", "to": "terminal", "session_id": "sess-st3"}])
        self.assertEqual(bridge.read_json(os.path.join(d.dir, "meta.json"))["handed_off"], "terminal")
        lines, _ = tail.snapshot_lines(d.log.path)
        self.assertTrue(any(b'"handed_off"' in line for line in lines))
        # The next daemon of the slot starts Claude Code again: the hand-over is over.
        with Served("st3") as again:
            self.assertIsNone(again.meta()["handed_off"])
            self.assertEqual(notes(again, "handed_off"), [])
            kept = bridge.read_json(os.path.join(again.dir, "meta.json"))
            self.assertEqual((kept["handed_off"], kept["started_at"]), (None, again.started_at))

    def test_nothing_is_started_beside_a_conversation_that_was_handed_over(self):
        with Served("st4") as d:
            bridge.talk("st4", {"op": "stop", "wait": True, "handoff": "terminal"}, timeout=20)
            # What still reaches the daemon in its last moment starts no second Claude Code.
            self.assertFalse(d.handle({"op": "restart", "resume": True})["ok"])
            self.assertFalse(d.handle({"op": "user", "text": "x", "uuid": "late"})["ok"])
            self.assertEqual((len(d.started), alive(d)), (1, []))



def folder(*parts):
    path = os.path.join(*parts)
    os.makedirs(path, exist_ok=True)
    return os.path.realpath(path)


def claude_trusts(*folders):
    """An environment in which Claude Code's own record says these folders were trusted."""
    config = tempfile.mkdtemp(prefix="mc-test-config-")
    with open(os.path.join(config, ".claude.json"), "w") as f:
        json.dump({"projects": {path: {"hasTrustDialogAccepted": True} for path in folders}}, f)
    return {"CLAUDE_CONFIG_DIR": config}


def pane_list():
    return bridge.read_json(os.path.join(bridge.STATE, "trusted.json"), []) or []


def home_is(path):
    return mock.patch.object(bridge, "home_folder", lambda: path)


class Trust(unittest.TestCase):
    """Which folders count as trusted: as Claude Code reads its own record, and never by
    way of the home folder."""

    def setUp(self):
        self.top = folder(tempfile.mkdtemp(prefix="mc-test-trust-"))
        os.makedirs(os.path.join(bridge.STATE), exist_ok=True)

    def test_trust_in_a_repository_covers_its_subfolders(self):
        repo = folder(self.top, "repo")
        folder(repo, ".git")
        sub = folder(repo, "a", "b")
        self.assertFalse(bridge.folder_trusted(sub, claude_trusts()))
        self.assertTrue(bridge.folder_trusted(sub, claude_trusts(repo)))
        self.assertTrue(bridge.folder_trusted(repo, claude_trusts(repo)))
        self.assertTrue(bridge.trust_folder(repo))
        self.assertTrue(bridge.folder_trusted(sub, claude_trusts()))

    def test_a_plain_folders_trust_covers_plain_folders_below_it(self):
        plain = folder(self.top, "plain")
        self.assertTrue(bridge.folder_trusted(folder(plain, "x", "y"), claude_trusts(plain)))

    def test_a_repository_inside_a_trusted_plain_folder_still_asks(self):
        plain = folder(self.top, "plain")
        repo = folder(plain, "clone")
        folder(repo, ".git")
        env = claude_trusts(plain)
        bridge.trust_folder(plain)
        self.assertFalse(bridge.folder_trusted(repo, env))
        self.assertFalse(bridge.folder_trusted(folder(repo, "src"), env))
        self.assertTrue(bridge.folder_trusted(folder(plain, "notes"), env))

    def test_a_repository_inside_a_trusted_repository_still_asks(self):
        outer = folder(self.top, "outer")
        folder(outer, ".git")
        inner = folder(outer, "vendor", "inner")
        with open(os.path.join(inner, ".git"), "w") as f:
            f.write("gitdir: /nowhere\n")  # a submodule or a stray file: a root all the same
        self.assertFalse(bridge.folder_trusted(folder(inner, "src"), claude_trusts(outer)))

    def worktree(self, main, where):
        """A linked worktree of `main` as git lays it out, the link written from both ends."""
        wt = folder(where)
        link = folder(main, ".git", "worktrees", "w1")
        with open(os.path.join(wt, ".git"), "w") as f:
            f.write("gitdir: %s\n" % link)
        with open(os.path.join(link, "commondir"), "w") as f:
            f.write("../..\n")
        with open(os.path.join(link, "gitdir"), "w") as f:
            f.write(os.path.join(wt, ".git") + "\n")
        return wt

    def test_a_linked_worktree_is_trusted_with_its_repository(self):
        main = folder(self.top, "main")
        inside = self.worktree(main, os.path.join(main, ".claude", "worktrees", "w1"))
        self.assertTrue(bridge.folder_trusted(folder(inside, "src"), claude_trusts(main)))
        main2 = folder(self.top, "main2")
        beside = self.worktree(main2, os.path.join(self.top, "beside"))
        self.assertTrue(bridge.folder_trusted(beside, claude_trusts(main2)))
        self.assertFalse(bridge.folder_trusted(beside, claude_trusts()))
        # A folder that only claims to be a worktree of a trusted repository is none.
        fake = folder(self.top, "fake")
        with open(os.path.join(fake, ".git"), "w") as f:
            f.write("gitdir: %s\n" % os.path.join(main2, ".git", "worktrees", "w1"))
        self.assertFalse(bridge.folder_trusted(fake, claude_trusts(main2)))

    def test_trust_in_the_home_folder_is_not_written_and_not_handed_down(self):
        home = folder(self.top, "home", "me")
        child = folder(home, "code", "clone")
        with home_is(home):
            self.assertFalse(bridge.trust_folder(home))
            self.assertFalse(bridge.trust_folder(os.path.dirname(home)))
            self.assertNotIn(home, pane_list())
            # Whatever Claude Code's record or an older list of the pane says about them.
            bridge.write_json(os.path.join(bridge.STATE, "trusted.json"), pane_list() + [home, os.path.dirname(home)])
            env = claude_trusts(home, os.path.dirname(home), "/")
            self.assertFalse(bridge.folder_trusted(home, env))
            self.assertFalse(bridge.folder_trusted(child, env))
            self.assertFalse(bridge.folder_trusted(os.path.dirname(home), env))
            self.assertTrue(bridge.folder_trusted(child, claude_trusts(os.path.dirname(child))))

    def test_a_yes_in_the_home_folder_holds_for_that_daemon_only(self):
        home = folder(self.top, "home", "me")
        with home_is(home):
            d = a_daemon("tr1", cwd=home, trusted=False)
            d.spawn(None)
            self.assertEqual((d.started, notes(d, "untrusted")), ([], [{"type": "untrusted", "cwd": home, "root": None}]))
            self.assertEqual(d.handle({"op": "trust", "cwd": home}), {"ok": True})
            self.assertEqual(len(alive(d)), 1)
            self.assertNotIn(home, pane_list())
            # While that daemon lives the answer stands, and each Claude Code it starts is told.
            d.handle({"op": "restart", "resume": False})
            self.assertEqual(len(alive(d)), 1)
            for claude in d.started:
                self.assertEqual(claude.asked("initialize")[0]["request"]["workspaceTrust"], {"accepted": True, "directory": home})
            # The next daemon asks again, and so does one in a folder below.
            for slot, cwd in (("tr2", home), ("tr3", folder(home, "fresh-clone"))):
                again = a_daemon(slot, cwd=cwd, trusted=False)
                again.spawn(None)
                self.assertEqual((again.started, len(notes(again, "untrusted"))), ([], 1), cwd)

    def test_the_yes_at_the_panes_question_is_told_to_claude_code(self):
        d = a_daemon("tr4", trusted=False)
        here = os.path.realpath(d.cwd)
        d.spawn(None)
        d.handle({"op": "trust", "cwd": d.cwd})
        hello = d.started[-1].asked("initialize")[0]["request"]
        self.assertEqual(hello["workspaceTrust"], {"accepted": True, "directory": here})
        self.assertTrue(hello["perTaskStopAffordance"])
        self.assertIn(here, pane_list())
        # Told again at later starts for as long as Claude Code's own record lacks it.
        d.handle({"op": "restart", "resume": False})
        self.assertEqual(d.started[-1].asked("initialize")[0]["request"]["workspaceTrust"]["directory"], here)

    def test_a_folder_claude_code_trusts_itself_is_not_vouched_for(self):
        cwd = folder(self.top, "known")
        d = a_daemon("tr5", cwd=cwd, trusted=False, env=claude_trusts(cwd))
        d.spawn(None)
        self.assertNotIn("workspaceTrust", d.started[-1].asked("initialize")[0]["request"])

    def test_the_question_names_the_repository_and_a_yes_to_it_covers_it(self):
        repo = folder(self.top, "repo")
        folder(repo, ".git")
        sub = folder(repo, "pkg")
        d = a_daemon("tr6", cwd=sub, trusted=False)
        d.spawn(None)
        self.assertEqual(notes(d, "untrusted"), [{"type": "untrusted", "cwd": sub, "root": repo}])
        self.assertFalse(d.handle({"op": "trust", "cwd": self.top})["ok"])
        self.assertFalse(d.handle({"op": "trust"})["ok"])
        self.assertEqual(d.started, [])
        self.assertEqual(d.handle({"op": "trust", "cwd": repo}), {"ok": True})
        self.assertIn(repo, pane_list())
        self.assertNotIn(sub, pane_list())
        self.assertEqual(d.started[-1].asked("initialize")[0]["request"]["workspaceTrust"], {"accepted": True, "directory": repo})
        self.assertTrue(bridge.folder_trusted(folder(repo, "other"), claude_trusts()))



# What the processes of the peer tests run. Each connects to the socket named last and
# keeps the connection, as a sender does that waits for its answer.
CONNECT = "import socket,sys,time\ns=socket.socket(socket.AF_UNIX)\ns.connect(sys.argv[-1])\ns.sendall(b'x')\ntime.sleep(float(sys.argv[-2]))\n"
# A stand-in for Claude Code that runs a command the way Claude Code runs its Bash tool: in
# a session and a process group of the command's own.
RUNS_A_COMMAND = ("import subprocess,sys,time\n"
                  "subprocess.Popen([sys.executable,'-c',%r,sys.argv[-2],sys.argv[-1]],start_new_session=True)\n"
                  "time.sleep(30)\n" % CONNECT)
# A process that belongs to nobody here: its parent ends at once.
ORPHAN = "import os,sys\nif os.fork():\n    os._exit(0)\nos.setsid()\n" + CONNECT


class WhoIsCalling(unittest.TestCase):
    """The socket is the person's: what this session's Claude Code started may not use it."""

    def setUp(self):
        self.d = a_daemon("peer%d" % (StandIn.count + int(time.time() * 1000) % 100000))
        self.path = os.path.join(tempfile.mkdtemp(prefix="mc-test-peer-"), "sock")
        self.server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.server.bind(self.path)
        self.server.listen(4)
        self.server.settimeout(10)
        self.started = []

    def tearDown(self):
        for proc in self.started:
            try:
                os.killpg(proc.pid, 9)
            except OSError:
                pass
            proc.wait()
        self.server.close()

    def start(self, script, stay="20", **how):
        proc = subprocess.Popen([sys.executable, "-c", script, stay, self.path], start_new_session=True, **how)
        self.started.append(proc)
        return proc

    def caller(self):
        conn, _ = self.server.accept()
        conn.settimeout(10)
        self.assertEqual(conn.recv(1), b"x")
        self.addCleanup(conn.close)
        return conn

    def test_a_command_that_claude_code_ran_is_refused_though_it_has_a_session_of_its_own(self):
        self.d.proc = self.start(RUNS_A_COMMAND)
        conn = self.caller()
        pid = bridge.peer_pid(conn)
        self.assertNotEqual(os.getsid(pid), os.getsid(self.d.proc.pid))  # which is all the old check looked at
        self.assertIn(self.d.proc.pid, bridge.parents_of(pid))
        self.assertTrue(self.d.from_claude(conn))

    def test_a_caller_from_outside_passes(self):
        self.d.proc = self.start(RUNS_A_COMMAND)
        self.caller()
        self.start(ORPHAN).wait()
        conn = self.caller()
        self.assertNotIn(os.getpid(), bridge.parents_of(bridge.peer_pid(conn)))
        self.assertFalse(self.d.from_claude(conn))

    def test_a_caller_from_outside_passes_when_no_claude_code_runs(self):
        self.start(ORPHAN).wait()
        self.assertFalse(self.d.from_claude(self.caller()))

    def test_what_the_daemon_itself_started_is_refused(self):
        # A "!" command of the person, the status line: children of the daemon, as Claude Code is.
        self.start(CONNECT)
        self.assertTrue(self.d.from_claude(self.caller()))

    def test_a_caller_that_did_not_wait_for_its_answer_is_refused(self):
        self.start(ORPHAN, stay="0").wait()
        conn = self.caller()
        self.assertTrue(until(lambda: bridge.parents_of(bridge.peer_pid(conn)) is None))
        self.assertTrue(self.d.from_claude(conn))

    def test_the_daemons_own_process_may_call(self):
        # As the tests above do with bridge.talk, and as nothing else does.
        here = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        here.connect(self.path)
        here.sendall(b"x")
        self.addCleanup(here.close)
        self.assertFalse(self.d.from_claude(self.caller()))

    def test_parents_are_read_the_same_from_ps(self):
        table = bridge.ps_parents()
        if not table:
            self.skipTest("no ps here")
        self.assertEqual(table[os.getpid()], os.getppid())
        self.assertEqual(bridge.parents_of(os.getpid())[0], os.getppid())
        self.assertEqual(bridge.parents_of(os.getpid(), read=table.get)[0], os.getppid())
        self.assertIsNone(bridge.parents_of(99999999))



import fcntl  # noqa: E402


def a_slot(name, lines=(b'{"s":1,"t":1,"k":"c","d":{"type":"x"}}\n',)):
    d = os.path.join(STATE_HOME, "my-claude", "slots", name)
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, "events.jsonl"), "wb") as f:
        f.write(b"".join(lines))
    return d


def tail_of(*argv):
    """What tail.py answers, run as the pane runs it: its header, its body, how long it took."""
    started = time.time()
    out = subprocess.run([sys.executable, "-I", "-S", os.path.join(MOD, "tail.py"), *argv], capture_output=True,
                         env=dict(os.environ, XDG_STATE_HOME=STATE_HOME), timeout=30).stdout
    head, _, body = out.partition(b"\n")
    return json.loads(head), body, time.time() - started


def held(d, how):
    """The slot's lock taken the way a daemon holds it (LOCK_EX) or a reader tests it (LOCK_SH)."""
    f = open(os.path.join(d, "lock"), "a")
    fcntl.flock(f, how | fcntl.LOCK_NB)
    return f


class WhoHoldsTheSlot(unittest.TestCase):
    """A slot is alive while a daemon holds its lock, whatever a pid file says."""

    def test_a_pid_file_left_behind_does_not_make_a_slot_alive(self):
        d = a_slot("al1")
        with open(os.path.join(d, "pid"), "w") as f:
            f.write(str(os.getpid()))  # a number that names a living process, as after a reboot
        head, _, _ = tail_of("al1", "0")
        self.assertIs(head["alive"], False)
        head, _, _ = tail_of("al1", "5", "--client", "c1")
        self.assertIs(head["alive"], False)

    def test_a_slot_whose_lock_is_held_is_alive_before_any_pid_file(self):
        d = a_slot("al2")
        lock = held(d, fcntl.LOCK_EX)
        try:
            head, _, _ = tail_of("al2", "0")
            self.assertIs(head["alive"], True)
            self.assertTrue(bridge.slot_locked("al2"))
        finally:
            lock.close()
        head, _, _ = tail_of("al2", "0")
        self.assertIs(head["alive"], False)
        self.assertFalse(bridge.slot_locked("al2"))

    def test_readers_that_ask_at_once_do_not_take_each_other_for_a_daemon(self):
        d = a_slot("al3")
        asking = held(d, fcntl.LOCK_SH)
        try:
            self.assertFalse(bridge.slot_locked("al3"))
            head, _, _ = tail_of("al3", "0")
            self.assertIs(head["alive"], False)
        finally:
            asking.close()

    def test_a_daemon_starts_although_a_reader_is_asking_that_moment(self):
        d = a_slot("al4")
        asking = held(d, fcntl.LOCK_SH)
        threading.Timer(0.2, asking.close).start()
        daemon = bridge.Daemon("al4", {"cwd": tempfile.mkdtemp()})
        self.assertTrue(bridge.slot_locked("al4"))
        started = time.time()
        with self.assertRaises(SystemExit):
            bridge.Daemon("al4", {"cwd": tempfile.mkdtemp()})  # a second one still leaves
        self.assertLess(time.time() - started, 3)
        daemon.lock.close()


class LongPolls(unittest.TestCase):
    def test_a_quiet_log_is_looked_at_seldom_and_a_fresh_one_often(self):
        now = 1000.0
        self.assertEqual(tail.nap(now - 0.5, now), tail.BUSY_NAP)
        self.assertEqual(tail.nap(now - 60, now), tail.IDLE_NAP)
        self.assertLessEqual(tail.BUSY_NAP, 0.02)
        self.assertGreaterEqual(tail.IDLE_NAP, 0.1)

    def test_what_is_written_into_a_quiet_log_still_leaves_with_the_poll_that_waits(self):
        d = a_slot("lp1")
        log = os.path.join(d, "events.jsonl")
        old = time.time() - 600
        os.utime(log, (old, old))
        size = os.path.getsize(log)
        line = b'{"s":2,"t":1,"k":"u","d":{"type":"user"}}\n'

        def write():
            with open(log, "ab") as f:
                f.write(line)

        threading.Timer(0.4, write).start()
        head, body, took = tail_of("lp1", str(size), "--wait", "5")
        self.assertEqual(body, line)
        self.assertLess(took, 3)  # long before the wait is over: with the nap of a quiet log, python's own start, and room

    def test_a_reader_that_asks_for_more_gets_up_to_four_megabytes(self):
        row = b'{"s":1,"t":1,"k":"c","d":{"type":"x","text":"' + b"z" * 9000 + b'"}}\n'
        a_slot("lp2", [row] * 700)  # 6.3 MB
        head, body, _ = tail_of("lp2", str(len(row)), "--raw")
        self.assertLess(len(body), 1000000)  # as before, when nothing is asked
        head, body, _ = tail_of("lp2", str(len(row)), "--raw", "--max", "3000000")
        self.assertGreater(len(body), 2900000)
        self.assertLessEqual(len(body), 3000000)
        head, body, _ = tail_of("lp2", str(len(row)), "--raw", "--max", "50000000")
        self.assertGreater(len(body), 4 * 1024 * 1024 - len(row))
        self.assertLessEqual(len(body), 4 * 1024 * 1024)
        self.assertTrue(head["more"])
        self.assertEqual(head["o"], len(row) + len(body))
        self.assertTrue(body.endswith(b"\n"))



class OneSender(unittest.TestCase):
    """`bridge.py send`, for a person at a shell, is send.py: there is one sender."""

    def send(self, *argv):
        done = subprocess.run([sys.executable, os.path.join(MOD, "bridge.py"), "send", *argv], capture_output=True, text=True,
                              env=dict(os.environ, XDG_STATE_HOME=STATE_HOME), timeout=30)
        return json.loads(done.stdout)

    def test_a_command_in_a_file_is_read_and_the_file_removed(self):
        a_slot("os1")
        path = os.path.join(tempfile.mkdtemp(prefix="mc-test-send-"), "command.json")
        with open(path, "w") as f:
            json.dump({"op": "status"}, f)
        reply = self.send("os1", "@" + path)
        self.assertEqual((reply["ok"], reply["dead"]), (False, True))
        self.assertFalse(os.path.exists(path))

    def test_a_command_reaches_a_daemon_and_its_answer_comes_back(self):
        with Served("os2") as d:
            reply = self.send("os2", base64.b64encode(json.dumps({"op": "status"}).encode()).decode(), "--wait-sock", "5")
            self.assertEqual((reply["ok"], reply["meta"]["slot"]), (True, "os2"))
            self.assertEqual(reply["meta"]["pid"], os.getpid())



def ranked_as_before(names, query, limit=40):
    """The file search as it was, every name scored in a loop: what the quicker one must
    still answer."""
    query = query.lower()
    scored = []
    loose = len(query) >= 2
    for name in names:
        if not name:
            continue
        low = name.lower()
        cut = low.rfind("/")
        base = low[cut + 1:]
        if not query:
            if cut >= 0:
                continue
            score = 0
        elif base.startswith(query):
            score = 0
        elif query in base:
            score = 1
        elif query in low:
            score = 2
        elif loose:
            at = 0
            for ch in query:
                at = low.find(ch, at)
                if at < 0:
                    break
                at += 1
            if at < 0:
                continue
            score = 3
        else:
            continue
        scored.append((score, len(name), name))
    scored.sort()
    return [n for _, _, n in scored[:limit]]


def many_names(count, seed=7):
    """File names as a large repository has them, the same ones at every run."""
    import random
    rnd = random.Random(seed)
    words = ["src", "app", "web", "core", "utils", "Button", "index", "main", "test", "README", "config", "portal", "graph",
             "Table", "store", "bridge", "tail", "send", "handler", "schema", "types", "api", "common", "ui", "icons", "hooks",
             "service", "model", "view", "list", "item", "form", "page", "layout", "theme", "query", "mutation", "fragment"]
    ends = [".ts", ".tsx", ".py", ".go", ".md", ".json", ".gql", ".css", "", ".test.ts", ".spec.tsx"]
    names = ["README.md", "Makefile", "package.json", "go.mod", ".gitignore", "docs/Ünïcode notes.md", "docs/İstanbul.txt",
             "a/b/c/d/e/f/g/deep.txt", "with space/file name.txt", "x/y", "x/yy/y", "UPPER/CASE/FILE.TXT"]
    seen = set(names)
    while len(names) < count:
        depth = rnd.randint(0, 6)
        parts = [rnd.choice(words) + (str(rnd.randint(0, 40)) if rnd.random() < 0.3 else "") for _ in range(depth)]
        name = "/".join(parts + [rnd.choice(words) + rnd.choice(["", "-" + rnd.choice(words), rnd.choice(words).title()]) + rnd.choice(ends)])
        if name not in seen:
            seen.add(name)
            names.append(name)
    return names


class FileSearch(unittest.TestCase):
    QUERIES = ["", "a", "in", "ind", "index", "INDEX", "button", "Button", "src/co", "src/", "btn", "idx", "zzzz", "readme", "ünï",
               "notes", "x/y", "y", "deep", "file name", "case/file", ".tsx", "test.ts", "bridgetail", "mkfl", "pkg", "go.", "/",
               "store12", "handlerpage", "apicommonui", "q", "tt", "portal/graph", "istanbul"]

    def test_the_answers_and_their_order_are_what_they_were(self):
        names = many_names(6000)
        text = "\n".join(names).encode()
        for limit in (40, 5, 400):
            for query in self.QUERIES:
                self.assertEqual(bridge.search_files(text, query, limit), ranked_as_before(names, query, limit), (query, limit))

    def test_words_taken_from_the_names_themselves(self):
        import random
        rnd = random.Random(3)
        names = many_names(3000, seed=11)
        text = "\n".join(names).encode()
        for _ in range(300):
            name = rnd.choice(names)
            a = rnd.randrange(len(name))
            query = name[a:a + rnd.randint(1, 9)]
            if rnd.random() < 0.3:
                query = "".join(c for c in query if rnd.random() < 0.7)  # letters left out: a loose match
            self.assertEqual(bridge.search_files(text, query, 40), ranked_as_before(names, query, 40), query)

    def test_small_lists_and_odd_ones(self):
        for names in ([], [""], ["one"], ["a/b", "", "c"], ["İ/İİ.txt", "i/x.txt", "plain.txt"]):
            for query in ("", "a", "i", "x.t", "ix", "plain"):
                self.assertEqual(bridge.search_files("\n".join(names).encode(), query, 40), ranked_as_before(names, query, 40), (names, query))
        self.assertEqual(bridge.search_files(b"a\nb", "a\nb", 40), [])

    def test_a_large_repository_is_searched_much_faster_than_before(self):
        # As git lists a repository: names beyond ASCII come spelled out in ASCII.
        names = [n for n in many_names(60000) if n.isascii()]
        raw = "\n".join(names).encode()

        def best(work):
            times = []
            for _ in range(3):
                started = time.perf_counter()
                work()
                times.append(time.perf_counter() - started)
            return min(times)

        # What is typed most: the beginning of a name, a name, a piece of a path.
        for query in ("Button.tsx", "butt", "src/co", "index.ts", "store"):
            self.assertEqual(bridge.search_files(raw, query, 40), ranked_as_before(names, query, 40), query)
            now, before = best(lambda: bridge.search_files(raw, query, 40)), best(lambda: ranked_as_before(names, query, 40))
            self.assertLess(now * 2, before, "%s: %.0f ms now, %.0f ms before" % (query, now * 1000, before * 1000))
        # And nothing got slower by much: one letter that nearly every name holds; a word
        # that fewer than a screenful of names hold, so that every name is still tried
        # for its letters in order.
        for query in ("x", "bridgetail", "schema12"):
            self.assertEqual(bridge.search_files(raw, query, 40), ranked_as_before(names, query, 40), query)
            now, before = best(lambda: bridge.search_files(raw, query, 40)), best(lambda: ranked_as_before(names, query, 40))
            self.assertLess(now, before * 2, "%s: %.0f ms now, %.0f ms before" % (query, now * 1000, before * 1000))

    def test_the_command_answers_from_the_folders_list(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-files-")
        for name in ("alpha.py", "beta.txt", "sub/alpha_test.py", "sub/deep/gamma.md"):
            os.makedirs(os.path.dirname(os.path.join(cwd, name)), exist_ok=True)
            open(os.path.join(cwd, name), "w").close()
        self.assertEqual(said(bridge.cmd_files, {"cwd": cwd, "warm": True}), {"count": 4})
        self.assertEqual(said(bridge.cmd_files, {"cwd": cwd, "query": "alpha"})["items"], ["alpha.py", "sub/alpha_test.py"])
        self.assertEqual(said(bridge.cmd_files, {"cwd": cwd, "query": ""})["items"], ["alpha.py", "beta.txt"])
        self.assertEqual(said(bridge.cmd_files, {"cwd": cwd, "query": "gm"})["items"], ["sub/deep/gamma.md"])
        self.assertEqual(sorted(bridge.list_files(cwd)), ["alpha.py", "beta.txt", "sub/alpha_test.py", "sub/deep/gamma.md"])


class History(unittest.TestCase):
    def write(self, entries):
        path = os.path.join(tempfile.mkdtemp(prefix="mc-test-hist-"), "s.jsonl")
        with open(path, "w") as f:
            for e in entries:
                f.write(json.dumps(e) + "\n")
        return path

    def entry(self, uuid, parent, role="user", text="t"):
        return {"type": role, "uuid": uuid, "parentUuid": parent, "sessionId": "s",
                "message": {"role": role, "content": [{"type": "text", "text": text}]}}

    def test_the_branch_that_ends_the_file_is_the_conversation(self):
        path = self.write([self.entry("a", None), self.entry("b", "a", "assistant"), self.entry("c", "b"),
                           self.entry("d", "c", "assistant"), self.entry("c2", "b"), self.entry("d2", "c2", "assistant")])
        entries, _ = bridge.read_history(path)
        self.assertEqual([e["uuid"] for e in entries], ["a", "b", "c2", "d2"])
        entries, _ = bridge.read_history(path, leaf="d")
        self.assertEqual([e["uuid"] for e in entries], ["a", "b", "c", "d"])

    def test_a_long_conversation_keeps_its_end_and_says_what_was_left(self):
        chain = [self.entry("u%d" % i, "u%d" % (i - 1) if i else None, text="n%d" % i) for i in range(10)]
        entries, _ = bridge.read_history(self.write(chain), limit=4)
        self.assertEqual(entries[0], {"type": "system", "subtype": "history_cut", "count": 6, "uuid": "history-cut"})
        self.assertEqual([e["uuid"] for e in entries[1:]], ["u6", "u7", "u8", "u9"])
        self.assertEqual(entries[-1]["message"]["content"][0]["text"], "n9")

    def test_lines_that_are_not_the_conversation(self):
        side = dict(self.entry("s", "a", "assistant"), isSidechain=True)
        queued = {"type": "attachment", "uuid": "q", "parentUuid": "a", "timestamp": "T",
                  "attachment": {"type": "queued_command", "prompt": "typed meanwhile"}}
        other = {"type": "attachment", "uuid": "o", "parentUuid": "q", "attachment": {"type": "hook"}}
        path = self.write([self.entry("a", None), side, queued, other, {"type": "custom-title", "customTitle": "T1"},
                           self.entry("b", "o", "assistant")])
        with open(path, "ab") as f:
            f.write(b'{"type":"progress","uuid":"p","parentUuid":"b"}\n')  # bookkeeping: never part of the chain
            f.write(b"not json\n")
            f.write(b'[1, 2]\n')
            f.write(b'{"type":"user","uuid":"z","parentUuid":"b","message":{"role":"user","content":"caf\xff"}}\n')
        entries, extras = bridge.read_history(path)
        self.assertEqual([e["uuid"] for e in entries], ["a", "q", "b", "z"])
        self.assertEqual(entries[1]["message"], {"role": "user", "content": "typed meanwhile"})
        self.assertEqual(entries[3]["message"]["content"], "caf\ufffd")
        self.assertEqual(extras["custom-title"]["customTitle"], "T1")
        self.assertEqual(bridge.read_history(os.path.join(os.path.dirname(path), "none.jsonl")), ([], {}))

    def test_the_entry_before_a_message(self):
        path = self.write([self.entry("a", None), self.entry("b", "a", "assistant"), self.entry("c", "b")])
        self.assertEqual(bridge.parent_of(path, "c"), "b")
        self.assertIsNone(bridge.parent_of(path, "a"))
        self.assertIs(bridge.parent_of(path, "nope"), False)

    def test_an_id_cannot_name_another_folder(self):
        self.assertIsNone(bridge.find_transcript("../../etc/passwd", "/tmp"))
        self.assertIsNone(bridge.find_transcript("", "/tmp"))


class Ensure(unittest.TestCase):
    """What a slot starts with: the pane's options, what was chosen since, where it moved."""

    def ensure(self, slot, meta=None, **args):
        d = bridge.slot_dir(slot)
        os.makedirs(d, exist_ok=True)
        if meta is not None:
            bridge.write_json(os.path.join(d, "meta.json"), meta)
        given = args.pop("opts", None)
        if given is not None:
            args["opts"] = base64.b64encode(json.dumps(given).encode()).decode()
        reply = said(bridge.cmd_ensure, slot, args)
        packed = reply["start"]["argv"][-1]
        return json.loads(base64.b64decode(packed).decode()), reply

    def test_what_was_chosen_in_the_pane_outlives_its_props(self):
        here = tempfile.mkdtemp()
        opts, _ = self.ensure("e1", {"session_id": "S", "opts": {"mode": "auto", "cwd": here}}, cwd=here, opts={"mode": "plan"})
        self.assertEqual(opts["mode"], "auto")
        self.assertEqual(opts["resume"], "S")
        opts, _ = self.ensure("e2", {"opts": {"mode": "auto"}}, cwd=here, opts={"mode": "plan"})
        self.assertEqual(opts["mode"], "plan")  # no conversation yet: the pane's word

    def test_a_moved_conversation_stays_where_it_moved(self):
        a, b = tempfile.mkdtemp(), tempfile.mkdtemp()
        opts, reply = self.ensure("e4", {"session_id": "S", "opts": {"cwd": b, "moved": True}}, cwd=a)
        self.assertEqual(opts["cwd"], b)
        self.assertEqual(reply["cwd"], b)

    def test_a_worktree_is_for_the_first_conversation_only(self):
        here = tempfile.mkdtemp()
        opts, _ = self.ensure("e5", {"session_id": "S", "opts": {}}, cwd=here, opts={"worktree": "w"})
        self.assertNotIn("worktree", opts)
        opts, _ = self.ensure("e6", None, cwd=here, opts={"worktree": "w"})
        self.assertEqual(opts["worktree"], "w")

    def test_bypass_chosen_in_a_pane_is_not_kept_for_later(self):
        here = tempfile.mkdtemp()
        opts, _ = self.ensure("e7", {"session_id": "S", "opts": {"mode": "bypassPermissions"}}, cwd=here)
        self.assertNotIn("mode", opts)
        opts, _ = self.ensure("e8", {"session_id": "S", "opts": {"mode": "bypassPermissions"}}, cwd=here, opts={"mode": "bypassPermissions"})
        self.assertEqual(opts["mode"], "bypassPermissions")  # the pane's props ask for it


class LogFile(unittest.TestCase):
    def test_the_log_starts_over_at_each_start_and_says_so(self):
        d = tempfile.mkdtemp(prefix="mc-test-log-")
        path = os.path.join(d, "events.jsonl")
        with open(path, "w") as f:
            f.write('{"s":7,"t":1,"k":"c","d":{"secret":"old"}}\n{"s":8,"t":1,"k":"c","d":{"torn":')
        log = bridge.Log(path, os.path.join(d, "blobs"))
        log.append("b", {"type": "bridge"})
        text = open(path).read()
        self.assertNotIn("old", text)
        self.assertEqual(text.count("\n"), 1)
        self.assertEqual(json.loads(text)["s"], 1)
        self.assertEqual(open(os.path.join(d, "gen")).read(), "1")
        bridge.Log(path, os.path.join(d, "blobs"))
        self.assertEqual(open(os.path.join(d, "gen")).read(), "2")


class Tail(unittest.TestCase):
    def slot(self, name, lines):
        d = os.path.join(STATE_HOME, "my-claude", "slots", name)
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "events.jsonl"), "wb") as f:
            f.write(b"".join(lines))
        return d

    def read(self, *argv):
        out = subprocess.run([sys.executable, "-I", "-S", os.path.join(MOD, "tail.py"), *argv], capture_output=True,
                             env=dict(os.environ, XDG_STATE_HOME=STATE_HOME), timeout=20).stdout
        head, _, body = out.partition(b"\n")
        return json.loads(head), body

    def line(self, s, d):
        return (json.dumps({"s": s, "t": 1, "k": "c", "d": d}, separators=(",", ":")) + "\n").encode()

    def test_whole_lines_from_an_offset(self):
        a, b = self.line(1, {"type": "x"}), self.line(2, {"type": "y"})
        self.slot("t1", [a, b, b'{"s":3,"t":1,"k":"c","d":{"half":'])
        head, body = self.read("t1", str(len(a)), "--raw")
        self.assertEqual((head["from"], head["o"]), (len(a), len(a) + len(b)))
        self.assertEqual(body, b)

    def test_a_line_longer_than_one_answer_still_passes(self):
        big = self.line(1, {"type": "x", "text": "z" * 5000})
        after = self.line(2, {"type": "y"})
        self.slot("t2", [big, after])
        head, body = self.read("t2", "1", "--raw", "--max", "1000")
        self.assertGreater(head["o"], head["from"])
        self.assertTrue(body.endswith(b"\n"))

    def test_an_offset_past_the_end_or_another_generation_starts_over(self):
        a = self.line(1, {"type": "x"})
        d = self.slot("t3", [a])
        head, _ = self.read("t3", "99999")
        self.assertTrue(head.get("rewound"))
        with open(os.path.join(d, "gen"), "w") as f:
            f.write("5")
        head, _ = self.read("t3", str(len(a)), "--gen", "4")
        self.assertTrue(head.get("rewound"))

    def test_a_snapshot_leaves_out_the_pieces_of_finished_messages(self):
        lines = [
            self.line(1, {"type": "bridge"}).replace(b'"k":"c"', b'"k":"b"'),
            self.line(2, {"type": "stream_event", "parent_tool_use_id": None, "event": {"type": "content_block_delta"}}),
            self.line(3, {"type": "stream_event", "parent_tool_use_id": None, "event": {"type": "message_stop"}}),
            self.line(4, {"type": "assistant", "message": {"id": "m"}}),
            self.line(5, {"type": "stream_event", "parent_tool_use_id": None, "event": {"type": "content_block_delta"}}),
        ]
        self.slot("t4", lines)
        head, body = self.read("t4", "0")
        self.assertTrue(head.get("snapshot"))
        kept = [json.loads(l)["s"] for l in body.split(b"\n") if l]
        self.assertEqual(kept, [1, 4, 5])


if __name__ == "__main__":
    unittest.main()
