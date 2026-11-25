"""The daemon's pure parts and the log reader, against small files in a temporary state
folder. Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import base64
import fcntl
import importlib.util
import io
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest

import atexit  # noqa: E402
import shutil  # noqa: E402

# Every temp folder of a run lives under one folder that goes when the run ends: a run
# makes some two thousand of them, and /tmp is not emptied between runs.
# Under /tmp where there is one: a unix socket's path may be 104 characters on macOS, and
# its own temp folder is half of that already. Named for the run where tools/test.sh
# says which one this is (MC_TEST_RUN): what its own run left it removes as it ends.
_OF = "".join(c for c in os.environ.get("MC_TEST_RUN") or "" if c.isalnum())[:12]
_RUN = tempfile.mkdtemp(prefix="mc-t-%s-" % _OF if _OF else "mc-t-", dir="/tmp" if os.path.isdir("/tmp") else None)
tempfile.tempdir = _RUN
# It goes however the run ends. A run that ends by itself removes it as its last step. One
# that is ended by a signal, or by its own time limit below (which leaves on the spot),
# has no last step: a small process beside this one waits until this one is gone (its
# input closes then, whatever ended it) and removes the folder. Before, 202 such folders
# with 79 MB had gathered in /tmp. (In a session of its own: a signal for this
# process's whole group, as `timeout` sends it, is not for it.)
_SWEEPS = "import shutil,sys\nsys.stdin.buffer.read()\nshutil.rmtree(sys.argv[1],ignore_errors=True)\n"
_BESIDE = subprocess.Popen([sys.executable, "-I", "-S", "-c", _SWEEPS, _RUN], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, start_new_session=True)


def _run_over(mine=os.getpid()):
    if os.getpid() != mine:
        return  # (a copy of this process that a test forked: the folder is not its own to remove)
    shutil.rmtree(_RUN, ignore_errors=True)
    try:
        _BESIDE.stdin.close()
        _BESIDE.wait(5)
    except (OSError, subprocess.SubprocessError):
        pass


atexit.register(_run_over)
from contextlib import redirect_stdout

# A run that hangs is ended, and says where each thread stood: unittest has no time limit
# of its own, and a daemon's test that waits for ever would hold whatever runs the suite.
# The whole suite takes 250 s on a resting box and 530 s beside the reviewers' mutant runs.
import faulthandler  # noqa: E402

faulthandler.dump_traceback_later(float(os.environ.get("MC_TEST_LIMIT_S") or 900), exit=True)

# A thread that throws is a red test. Python prints such a thread's traceback and goes on,
# so a daemon whose `run` threw in a thread of the test's stayed green (25T20: a stand-in
# `save()` that did not take `last` made every closing save throw, for a pass). Each throw
# is kept here and held against the test that runs when it is seen (its end, behind the
# daemons' own: see `_cleanups_and_daemons`), named with the test its thread was started
# under: a thread that outlives its test throws under the next one. A throw behind the
# last test ends the run with 1. A test that MEANS a thread to throw puts a hook of its
# own in place for that while (`mock.patch.object(threading, "excepthook", …)`).
import traceback  # noqa: E402

THROWN = []
_UNDER = [None]


def _thrown(args, plain=threading.excepthook):
    if args.exc_type is not SystemExit:
        thread = args.thread
        THROWN.append("thread %r, started under %s:\n%s" % (getattr(thread, "name", None), getattr(thread, "_mc_under", None) or "no test",
                                                             "".join(traceback.format_exception(args.exc_type, args.exc_value, args.exc_traceback))))
    plain(args)


def _started_under(thread, start=threading.Thread.start):
    thread._mc_under = _UNDER[0]
    return start(thread)


def _run_named(case, result=None, run=unittest.TestCase.run):
    _UNDER[0] = case.id()
    return run(case, result)


def threads_threw():
    """What threads threw since this was last asked, taken: fails where there is any."""
    if THROWN:
        thrown = THROWN[:]
        del THROWN[:len(thrown)]
        raise AssertionError("%d thread%s threw while this test ran:\n%s" % (len(thrown), "" if len(thrown) == 1 else "s", "\n".join(thrown)))


def _threw_behind_the_last_test(mine=os.getpid()):
    if os.getpid() == mine and THROWN:
        sys.stderr.write("\nFAILED: %d thread(s) threw behind the last test:\n%s\n" % (len(THROWN), "\n".join(THROWN)))
        sys.stderr.flush()
        os._exit(1)


threading.excepthook = _thrown
threading.Thread.start = _started_under
unittest.TestCase.run = _run_named
atexit.register(_threw_behind_the_last_test)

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
send = load("send")
# A daemon that ends takes whoever still waits in its socket and then waits a moment for
# one that was connecting right then (26D3: `last_callers`, DOOR_S). The tests' daemons
# look once and do not wait: hundreds of them end in a run of the suite, each caller of
# theirs has connected before the test ends its daemon, and the suite stands near its
# bound. (test_d26_window holds the wait itself, at its real length.)
DOOR_S = bridge.DOOR_S
bridge.DOOR_S = 0.0
# A daemon that starts looks through every slot of the state folder, on a thread of its
# own (tidy_state: what is days old goes). The tests share one state folder for the whole
# run: some thousands of slots by its end, none of them old, and every daemon a test runs
# for real walked them all, a few names at a time between the other threads' turns (pass
# 26: 58 such threads still walked behind test_d26_table, and the first test behind it took
# 27 s where it takes 0.15 alone). The thread a daemon starts for it says here that it was
# asked (TIDIED) and walks nothing; the tidying itself, called by a test, is the real one
# (TIDY), and test_d26_time runs it over the folder as the tests left it, as a daemon does.
TIDY = bridge.tidy_state
TIDIED = []


def _tidy(keep):
    if getattr(threading.current_thread(), "_target", None) is _tidy:
        TIDIED.append(keep)
        return None
    return TIDY(keep)


bridge.tidy_state = _tidy
# The state folder is there from the start, as a daemon makes it before anything else: a
# test run alone does not count on an earlier one having started a daemon.
os.makedirs(bridge.STATE, exist_ok=True)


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
        for sub in ("get_settings", "get_status", "mcp_status", "side_question", "list_permission_rules", "reload_plugins"):
            self.assertTrue(bridge.is_private({"subtype": sub}), sub)
        for sub in ("initialize", "set_permission_mode", "interrupt", "set_model", "rewind_files", "reload_skills"):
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
        self.stays = False  # with its input closed it ends only when the test ends it
        self.deaf = False  # told to stop it answers nothing, and a turn does not end
        self.hears = None  # an event: told to stop it answers only once the test sets it
        self.turn_ends = None  # an event: a turn told to stop ends only once the test sets it
        self.working = False  # a turn is under way
        self.at_close = None  # how much it had been told when its input closed
        self.closed = threading.Event()  # its input was closed
        self.polls = 0  # how often the daemon asked whether it still runs (it does at each round of a wait)
        self.open_when_heard = None  # whether its input was still open when it said that it heard a stop
        self.open_when_over = None  # … and when the turn told to stop said that it was over
        self.done = threading.Event()
        out, self.mouth = os.pipe()
        err, self.err = os.pipe()
        self.stdout = os.fdopen(out, "rb", buffering=0)
        self.stderr = os.fdopen(err, "rb", buffering=0)
        self.stdin = self

    def write(self, raw):
        for message in [json.loads(line) for line in raw.split(b"\n") if line]:
            self.got.append(message)
            if message.get("type") == "user":
                self.working = True
            if message.get("type") == "control_request" and message["request"].get("subtype") == "interrupt" and not self.deaf:
                if self.hears is None:
                    self.stops(message)
                else:
                    threading.Thread(target=lambda: self.hears.wait(5) and self.stops(message), daemon=True).start()

    def stops(self, message):
        """Told to stop it says that it heard; a turn under way ends, and says so."""
        self.open_when_heard = not self.closed.is_set()
        self.says({"type": "control_response", "response": {"subtype": "success", "request_id": message["request_id"], "response": {}}})
        if self.working:
            self.working = False
            if self.turn_ends is None:
                self.over()
            else:
                threading.Thread(target=lambda: self.turn_ends.wait(5) and self.over(), daemon=True).start()

    def over(self):
        self.open_when_over = not self.closed.is_set()
        self.says({"type": "result", "subtype": "error_during_execution", "is_error": True})

    def flush(self):
        pass

    def close(self):
        if self.at_close is None:
            self.at_close = len(self.got)
        self.closed.set()
        if not self.stays:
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
        self.polls += 1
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


# The daemons the test that runs now has made. What each holds open (its slot's lock, its
# log, the pipes of its stand-ins) is closed when the test is over: the whole suite runs
# in one process, a daemon left with its stand-in running kept five files open for good
# (its reader waits on the stand-in), and by its last files the suite held more than a
# thousand. `select` takes no file numbered 1024 or more: the daemon's own in vouch, and
# test_standin_pty's, failed then.
MADE = []


def put_away():
    while MADE:
        d = MADE.pop()
        d.stopping = True  # whatever of it still runs starts nothing more
        started = list(getattr(d, "started", ()))
        for claude in started:
            if claude.poll() is None:
                claude.end(0)  # its reader in the daemon comes to the end
        d.ending.set()
        for thread in threading.enumerate():
            runs = getattr(thread, "_target", None)
            # (Not the three that only look at a clock: they see `stopping` within a
            # second, and write nothing after it.)
            if getattr(runs, "__self__", None) is d and runs.__name__ not in ("watch_file", "flusher", "serve_socket") \
                    and thread is not threading.current_thread():
                thread.join(2)
        for held in [d.lock, d.log.f] + [f for claude in started for f in (claude.stdout, claude.stderr)]:
            try:
                held.close()
            except Exception:
                pass


def _cleanups_and_daemons(case, cleanups=unittest.TestCase.doCleanups):
    try:
        return cleanups(case)
    finally:
        put_away()
        # (As a part of the test, so that it fails as an assertion of its own does.)
        outcome = getattr(case, "_outcome", None)
        if outcome is not None:
            with outcome.testPartExecutor(case):
                threads_threw()


unittest.TestCase.doCleanups = _cleanups_and_daemons


def a_daemon(slot, **opts):
    """A real Daemon in the temporary state folder, in a folder of its own that the person
    trusted, with the shell's environment already known. `d.started` lists every stand-in
    it started. It is put away when the test is over (see MADE). It asks git for no
    branch by itself, and a daemon of the same slot before it, whose lock the test
    closed, says nothing more."""
    cwd = opts.pop("cwd", None) or tempfile.mkdtemp(prefix="mc-test-cwd-")
    trusted = opts.pop("trusted", True)
    for before in MADE:
        if before.slot == slot and before.lock.closed:
            # The test let go of the slot for it: its process is gone, and a process
            # that is gone writes nothing. Here it is an object that lives on, and a
            # thread of it that ends late (a command, the word that Claude Code left)
            # wrote through its own handle into the log the next daemon had just
            # started over: its line stood behind a gap of NUL bytes, and `log_of`
            # broke on it (6T10). A real daemon holds the slot until its process ends.
            with before.last_word:
                before.said_last = True
    d = bridge.Daemon(slot, dict({"cwd": cwd}, **opts))
    MADE.append(d)
    # The look at the branch that a start and every turn's end set off to the side (a
    # real git, on a thread): not here. Its line came when git had answered, between
    # any two lines of a test: a log that was to start over did not (test_link11, most
    # runs of eight), and whatever counted a log's lines raced it. A test of the look
    # itself takes the stand-in out: `del d.note_branch`.
    d.note_branch = lambda: None
    if trusted:
        bridge.trust_folder(cwd)
    d.env, d.env_from = {"PATH": os.environ.get("PATH", ""), "CLAUDE_CONFIG_DIR": CLAUDE_HOME}, "test"
    d.say = lambda text: None
    d.traced = lambda e: None  # (where a guard's catch was raised, for the terminal: `del d.traced` for the daemon's own)
    d.report = lambda *a, **k: None
    # Telling Claude Code of the folder's trust takes a start of its own (see
    # TheYesIsToldBeforeTheConversationStarts): here it cannot be told, and the
    # conversation's own start vouches, as when that start gives no answer.
    d.vouch = lambda folder, env: None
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


def steps(work):
    """How many lines of Python a call runs in this thread: its work, counted. The same at
    every run, whatever else the machine does meanwhile (a clock is not: it called a
    quick search slow on a busy machine)."""
    count = [0]

    def trace(frame, event, arg):
        if event == "line":
            count[0] += 1
        return trace

    before = sys.gettrace()
    sys.settrace(trace)
    try:
        work()
    finally:
        sys.settrace(before)
    return count[0]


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

        # The test's own git commands run without the person's git settings: with
        # core.fsmonitor=true there, the first `git add` in a new repository starts a
        # watcher process that outlives the test (hundreds were left behind).
        apart = dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")

        def git(*args):
            return subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True, timeout=20, env=apart)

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
        self.assertEqual(names_in(bridge.files_raw(repo, max_age=0, trusted=True)), ["a.txt"])
        self.assertFalse(os.path.exists(self.ran))

    def test_names_are_listed_as_they_are_spelled(self):
        # Without -z git spells a name beyond ASCII in octal between quotes, and one with
        # a quote or a tab too: nothing a person types after "@" finds those.
        repo, git = self.repo()
        for name in ("שלום עולם.txt", "docs/קובץ.md", "with space/my file.txt", 'said "so".txt', "two\nlines.txt"):
            os.makedirs(os.path.dirname(os.path.join(repo, name)) or repo, exist_ok=True)
            open(os.path.join(repo, name), "w").close()
        git("add", "docs")
        bridge.trust_folder(repo)  # git is asked only there
        names = names_in(bridge.files_raw(repo, max_age=0))
        self.assertEqual(sorted(names), sorted(["a.txt", "שלום עולם.txt", "docs/קובץ.md", "with space/my file.txt", 'said "so".txt']))

        def found(query):
            return said(bridge.cmd_files, {"cwd": repo, "query": query})["items"]

        self.assertEqual(found("שלום"), ["שלום עולם.txt"])
        self.assertEqual(found("קובץ"), ["docs/קובץ.md"])
        self.assertEqual(found("my file"), ["with space/my file.txt"])
        self.assertEqual(found("said"), ['said "so".txt'])
        self.assertEqual(found(""), ["a.txt", 'said "so".txt', "שלום עולם.txt"])
        self.assertEqual(said(bridge.cmd_files, {"cwd": repo, "warm": True}), {"count": 5})

    def test_asking_for_the_branch_runs_nothing_of_the_folder(self):
        repo, git = self.repo()
        d = a_daemon("g1", cwd=repo)
        del d.note_branch  # (the real look: see a_daemon)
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
        reply = d.handle({"op": "control", "request": {"subtype": "side_question", "question": "why?"}, "wait": 0.01})
        self.assertTrue(reply["timeout"])
        self.assertEqual(self.cancels(claude), [reply["request_id"]])
        # What still comes for it is nobody's: not the log's either.
        d.on_message({"type": "control_response", "response": {"subtype": "error", "request_id": reply["request_id"], "error": "Side question cancelled"}})
        self.assertEqual(answers_in_log(d, reply["request_id"]), [])

    def test_an_answer_the_log_still_wants_is_not_withdrawn(self):
        d, claude = running("wd2")
        reply = d.handle({"op": "control", "request": {"subtype": "set_model", "model": "sonnet"}, "wait": 0.01})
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



def alive(d):
    return [c for c in d.started if c.poll() is None]


class Shell:
    """The person's shell, asked for its environment (a real one takes seconds): it
    answers when the test lets it, so that a start stays under way for as long as the
    test wants."""

    def __init__(self):
        self.asked = threading.Event()
        self.go = threading.Event()

    def login_env(self, timeout=15):
        self.asked.set()
        self.go.wait(20)
        return {"PATH": os.environ.get("PATH", ""), "CLAUDE_CONFIG_DIR": CLAUDE_HOME}, "test"

    def __enter__(self):
        self.patch = mock.patch.object(bridge, "login_env", self.login_env)
        self.patch.start()
        return self

    def __exit__(self, *exc):
        self.go.set()
        self.patch.stop()


class Watched:
    """A daemon's start lock that tells when somebody is waiting for it."""

    def __init__(self, d):
        self.lock = d.starting
        self.waiting = threading.Semaphore(0)
        d.starting = self

    def __enter__(self):
        if not self.lock.acquire(False):
            self.waiting.release()
            self.lock.acquire()
        return self

    def __exit__(self, *exc):
        self.lock.release()

    def waiters(self, count):
        """True once `count` threads have had to wait for the lock."""
        return all(self.waiting.acquire(timeout=10) for _ in range(count))


def apart(*jobs):
    """Starts the jobs, each on a thread of its own; answers a function that waits for
    them and gives what each returned."""
    out = [None] * len(jobs)

    def run(i, job):
        try:
            out[i] = job()
        except Exception as e:  # what a caller on the socket would be told
            out[i] = e

    threads = [threading.Thread(target=run, args=(i, job)) for i, job in enumerate(jobs)]
    for t in threads:
        t.start()

    def results():
        for t in threads:
            t.join(20)
        return out

    return results


def sent_at_once(slot, cmd, seconds=20):
    """A command sent the moment the daemon's socket takes it, as the pane's sender does
    for a daemon that was just started (send.py with --wait-sock): it tries until it is
    let in. The socket's file is there from `bind` on and takes nobody until `listen`:
    a test that looked for the file and then connected once was refused in between,
    whenever the daemon's thread was slow there (StartingOver's, three times in whole
    runs beside other work; with 50 ms put between the two, at every run)."""
    deadline = time.time() + seconds
    while True:
        try:
            return bridge.talk(slot, cmd, timeout=seconds)
        except (ConnectionRefusedError, FileNotFoundError):
            if time.time() >= deadline:
                raise
            time.sleep(0.01)


class StartingOver(unittest.TestCase):
    """Claude Code is ended and started in one place, one start at a time."""

    def test_commands_during_a_slow_first_start_leave_one_claude_code(self):
        d = a_daemon("so1")
        d.env = None  # asked of the shell: the first start is under way until it answers
        lock = Watched(d)
        with Shell() as shell:
            first = apart(lambda: d.spawn(d.session_id))
            self.assertTrue(shell.asked.wait(10))
            restarts = apart(lambda: d.handle({"op": "restart", "resume": False, "reason": "clear"}),
                             lambda: d.handle({"op": "restart", "resume": False, "reason": "clear"}))
            self.assertTrue(lock.waiters(2))  # both wait for the start that is under way
            self.assertEqual(d.started, [])
            shell.go.set()
            replies = restarts()
            first()
        self.assertEqual([r["ok"] for r in replies], [True, True])
        self.assertEqual(len(alive(d)), 1)
        self.assertIs(d.proc, alive(d)[0])
        self.assertEqual(len(d.started), 3)  # each one before the last was ended first

    def test_a_daemon_serving_its_socket_starts_one_claude_code_for_a_restart_that_comes_at_once(self):
        d = a_daemon("so2")
        d.env = None
        lock = Watched(d)
        with Shell() as shell:
            serving = threading.Thread(target=d.run)
            serving.start()
            try:
                # As a pane that woke the daemon with /clear: sent the moment the socket is there.
                restart = apart(lambda: sent_at_once("so2", {"op": "restart", "resume": False, "reason": "clear"}))
                self.assertTrue(shell.asked.wait(10), "the first start never asked the shell")
                self.assertTrue(lock.waiters(1), "the restart did not wait for the start under way")
                shell.go.set()
                reply = restart()[0]
                self.assertTrue(isinstance(reply, dict) and reply.get("ok"), reply)
                # (What kept a Claude Code from starting is said by its name, not by a
                # count: the folder's question, a start that failed. The first one's
                # own end is there: the restart ended it.)
                self.assertEqual((notes(d, "untrusted"), [note for note in notes(d, "exit") if note.get("error")]), ([], []))
                self.assertEqual(len(alive(d)), 1)
                self.assertEqual([n["reason"] for n in notes(d, "reset")], ["clear"])
            finally:
                shell.go.set()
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
            self.assertEqual(d.handle({"op": "rewind", "uuid": "u1", "conversation": True}), {"ok": True, "text": "t"})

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
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u2", "conversation": True, "fork": True}), {"ok": True, "text": "t"})
        self.assertIsNotNone(first.poll())
        argv = d.started[-1].argv
        self.assertEqual(argv[argv.index("--resume") + 1], "sess-so4")
        self.assertEqual(argv[argv.index("--resume-session-at") + 1], "a1")
        self.assertIn("--fork-session", argv)
        # (`copy`: the start's own word that the pane goes on in a copy: 6C7.)
        self.assertEqual(notes(d, "reset")[-1], {"type": "reset", "resume": "sess-so4", "reason": "rewind", "at": "a1", "copy": True})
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
        replies = apart(lambda: d.handle({"op": "user", "text": "one", "uuid": "m1"}),
                        lambda: d.handle({"op": "user", "text": "two", "uuid": "m2"}))()
        self.assertEqual(replies, [{"ok": True}, {"ok": True}])
        self.assertEqual(len(d.started), 2)
        self.assertEqual(sorted(m["uuid"] for m in d.started[-1].got if m.get("type") == "user"), ["m1", "m2"])
        self.assertEqual([n["reason"] for n in notes(d, "reset")], ["wake"])

    def test_the_same_message_sent_again_during_a_slow_start_is_written_once(self):
        d = a_daemon("so10")
        d.env = None
        lock = Watched(d)
        with Shell() as shell:
            first = apart(lambda: d.spawn(d.session_id))
            self.assertTrue(shell.asked.wait(10))
            message = {"op": "user", "text": "hello", "uuid": "same-uuid"}
            sends = apart(lambda: d.handle(dict(message)), lambda: d.handle(dict(message)))
            self.assertTrue(lock.waiters(1))  # one waits for the start, the other for the first
            shell.go.set()
            replies = sends()
            first()
        self.assertEqual(sorted(r.get("again", False) for r in replies), [False, True])
        self.assertEqual([m["uuid"] for m in d.started[-1].got if m.get("type") == "user"], ["same-uuid"])
        self.assertEqual(len([e for e in log_of(d) if e["k"] == "u" and e["d"].get("uuid") == "same-uuid"]), 1)

    def test_a_message_that_could_not_be_written_can_be_sent_again(self):
        d, claude = running("so11")
        real = d.write

        def broken(obj, to=None):
            raise RuntimeError("Claude Code is not running")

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
        with Shell() as shell:
            first = apart(lambda: d.spawn(d.session_id))
            self.assertTrue(shell.asked.wait(10))
            d.stopping = True  # as a signal does, or a stop on the socket
            shell.go.set()
            first()
        self.assertEqual((d.started, notes(d, "spawn")), ([], []))
        self.assertTrue(d.up.is_set())

    def test_what_was_asked_of_a_claude_code_that_ended_is_not_waited_for(self):
        d, claude = running("so14")
        asking = apart(lambda: d.handle({"op": "control", "request": {"subtype": "get_usage"}, "wait": 30}))
        self.assertTrue(until(lambda: claude.asked("get_usage")))
        claude.end(0)
        self.assertTrue(asking()[0]["timeout"])  # long before the thirty seconds: the join gives it twenty

    def test_a_turn_that_runs_is_told_to_stop_before_claude_code_is_ended(self):
        d, claude = running("so16")
        d.handle({"op": "user", "text": "work", "uuid": "t1"})
        self.assertEqual(d.state, "running")
        claude.turn_ends = threading.Event()
        # (The turn's end is what the daemon waits for here, not its patience with one
        # that does not end: on a busy machine five seconds can pass in the test's own steps.)
        with mock.patch.object(bridge, "TURN_END_S", 60):
            again = threading.Thread(target=d.handle, args=({"op": "restart", "resume": False},))
            again.start()
            self.assertTrue(until(lambda: claude.asked("interrupt")))
            # It heard, but the turn is not over yet. Not "nothing closed for a moment": the
            # daemon went round its wait several times (each round asks whether Claude Code
            # still runs) and the input is open.
            self.assertTrue(until(lambda: claude.open_when_heard is not None))
            rounds = claude.polls
            self.assertTrue(until(lambda: claude.polls >= rounds + 3))
            self.assertFalse(claude.closed.is_set())
            claude.turn_ends.set()
            again.join(20)
        self.assertEqual((claude.open_when_heard, claude.open_when_over), (True, True))
        told = [m["request"]["subtype"] for m in claude.got if m.get("type") == "control_request"]
        self.assertEqual(told[-1], "interrupt")
        self.assertTrue(claude.closed.is_set())
        # The turn's end was in the log before the process's own.
        said = [(e["k"], e["d"].get("type")) for e in log_of(d)]
        self.assertLess(said.index(("c", "result")), said.index(("b", "exit")))
        # One that has not begun to listen is told nothing: its input closes, and it leaves.
        self.assertEqual(d.state, "starting")
        d.handle({"op": "restart", "resume": False})
        self.assertEqual(d.started[1].asked("interrupt"), [])

    def test_claude_code_at_rest_is_told_to_stop_too_and_its_input_closes_once_it_heard(self):
        # After a turn it writes a suggestion for the next prompt, and with its input
        # closed it finishes that before it leaves (three seconds and more, measured).
        # Told to stop it drops the suggestion and leaves at once.
        d, claude = running("so18")
        answer_to(d, claude, "initialize", {"session_state": "idle"})
        self.assertEqual(d.state, "idle")
        claude.hears = threading.Event()
        # (That it heard is what the daemon waits for here, not its half second of
        # patience with one that says nothing: a busy machine can take that long.)
        with mock.patch.object(bridge, "HEARD_S", 60):
            ending = threading.Thread(target=d.kill_claude)
            ending.start()
            self.assertTrue(until(lambda: claude.asked("interrupt")))
            # Not before it has heard: the daemon went round its wait several times (each
            # round asks whether Claude Code still runs) and the input is open.
            rounds = claude.polls
            self.assertTrue(until(lambda: claude.polls >= rounds + 3))
            self.assertFalse(claude.closed.is_set())
            claude.hears.set()
            ending.join(20)
        self.assertIs(claude.open_when_heard, True)
        self.assertTrue(claude.closed.is_set())
        self.assertEqual(claude.got[claude.at_close - 1]["request"]["subtype"], "interrupt")
        # What the daemon asked for itself is not the pane's to read.
        self.assertEqual([e for e in log_of(d) if (e["d"].get("request") or {}).get("subtype") == "interrupt"], [])
        self.assertEqual(alive(d), [])

    def test_a_turn_that_does_not_end_is_not_waited_for_longer_than_its_time(self):
        d, claude = running("so17")
        claude.deaf = True
        d.handle({"op": "user", "text": "work", "uuid": "t1"})
        with mock.patch.object(bridge, "TURN_END_S", 0.05):
            d.handle({"op": "restart", "resume": False})
        self.assertIsNotNone(claude.poll())
        self.assertEqual(len(alive(d)), 1)
        # Nor is one at rest that does not answer.
        d.state, d.started[-1].deaf = "idle", True
        with mock.patch.object(bridge, "HEARD_S", 0.05):
            d.handle({"op": "restart", "resume": False})
        self.assertEqual((len(d.started[1].asked("interrupt")), d.started[1].poll()), (1, 0))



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
            claude.stays = True
            stop = apart(lambda: bridge.talk("st1", {"op": "stop", "wait": True}, timeout=20))
            self.assertTrue(claude.closed.wait(10))  # told to leave, and still there
            self.assertEqual(len(d.serving), 1)  # the answer waits for it
            claude.end(0)
            reply = stop()[0]
            said = kinds(d)
        self.assertEqual(reply, {"ok": True, "gone": True, "session_id": "sess-st1"})
        self.assertIn("exit", said)  # its last word was in the log before the answer left
        self.assertNotIn("handed_off", kinds(d))
        self.assertIsNone(bridge.read_json(os.path.join(d.dir, "meta.json")).get("handed_off"))

    def test_a_stop_that_was_not_asked_to_wait_answers_at_once_as_before(self):
        with Served("st2") as d:
            claude = d.started[-1]
            claude.stays = True
            reply = bridge.talk("st2", {"op": "stop"}, timeout=20)
            still_there = claude.poll() is None
            self.assertTrue(claude.closed.wait(10))
            claude.end(0)
        self.assertEqual(reply, {"ok": True})
        self.assertTrue(still_there)  # the answer did not wait for Claude Code to end
        self.assertEqual(kinds(d)[-2:], ["exit", "bridge_exit"])

    def test_a_hand_over_is_said_in_the_log_and_in_the_slots_state_until_the_next_start(self):
        with Served("st3") as d:
            d.session_id = "sess-st3"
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

    def test_the_hand_over_is_said_before_the_daemons_end_whoever_ends_claude_code_first(self):
        # The command that stops the daemon and the daemon's own last steps both end
        # Claude Code, each as soon as it can: the note must not wait for the command's turn.
        d, _ = running("st5")
        d.session_id = "sess-st5"
        d.goes_to, d.stopping = "terminal", True  # as the command leaves them before it waits its turn
        d.put_down()  # the daemon's own last steps got there first
        self.assertEqual((kinds(d)[-2:], alive(d)), (["exit", "handed_off"], []))
        d.put_down()  # then the command: nothing is said twice
        self.assertEqual(notes(d, "handed_off"), [{"type": "handed_off", "to": "terminal", "session_id": "sess-st5"}])
        self.assertEqual(d.meta()["handed_off"], "terminal")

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


class TrustedFolders(unittest.TestCase):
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

    def test_a_plain_folder_below_one_the_pane_was_told_yes_for_is_asked_about(self):
        # Claude Code takes the daemon's word only for the folder its own record would
        # name: outside a repository, the very folder. Told of the one above it records
        # nothing, and leaves the project's servers and plugins off at every start
        # without a word: so the person is asked here, once, and both then agree.
        above = folder(self.top, "plain")
        below = folder(above, "notes", "today")
        bridge.trust_folder(above)
        self.assertEqual(bridge.trusted_by(above, claude_trusts()), above)
        self.assertIsNone(bridge.trusted_by(below, claude_trusts()))
        d = a_daemon("tr7", cwd=below, trusted=False)
        d.spawn(None)
        self.assertEqual((d.started, notes(d, "untrusted")), ([], [{"type": "untrusted", "cwd": below, "root": None}]))
        self.assertEqual(d.handle({"op": "trust", "cwd": below}), {"ok": True})
        self.assertEqual(d.started[-1].asked("initialize")[0]["request"]["workspaceTrust"], {"accepted": True, "directory": below})
        self.assertIn(below, pane_list())
        # Claude Code's own record of the folder above does cover it, as in a terminal.
        self.assertEqual(bridge.trusted_by(below, claude_trusts(above)), "claude")

    def test_what_the_daemon_vouches_with_is_recorded_under_the_same_name_as_the_folder(self):
        # Inside a repository every folder is recorded under the repository's root, so a
        # yes for the root or for a folder on the way down is one Claude Code takes.
        repo = folder(self.top, "repo")
        folder(repo, ".git")
        deep = folder(repo, "pkg", "src")
        bridge.trust_folder(os.path.join(repo, "pkg"))
        self.assertEqual(bridge.trusted_by(deep, claude_trusts()), os.path.join(repo, "pkg"))
        self.assertEqual(bridge.trust_key(deep), bridge.trust_key(os.path.join(repo, "pkg")))
        self.assertIsNone(bridge.trusted_by(folder(repo, "other"), claude_trusts()))
        main = folder(self.top, "main")
        beside = self.worktree(main, os.path.join(self.top, "beside"))
        bridge.trust_folder(main)
        self.assertEqual(bridge.trusted_by(folder(beside, "src"), claude_trusts()), main)
        self.assertEqual(bridge.trust_key(folder(beside, "src")), main)
        plain = folder(self.top, "loose", "inner")
        self.assertEqual(bridge.trust_key(plain), plain)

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


class PluginsSheet(unittest.TestCase):
    """The sheet asks Claude Code's own command for the plugins; that command reads the
    settings of the folder it runs in."""

    def asked(self, env, **args):
        ran = []

        def run(argv, **how):
            ran.append((argv[1:], how.get("cwd"), sorted(os.listdir(how.get("cwd")))))
            return subprocess.CompletedProcess(argv, 0, stdout="[]", stderr="")

        with mock.patch.object(bridge, "login_env", lambda: (dict(env, PATH="/nowhere"), "test")), \
                mock.patch.object(bridge.subprocess, "run", run):
            return ran, said(bridge.cmd_plugins, args)

    def test_claude_code_is_not_run_in_a_folder_nobody_trusted(self):
        top = folder(tempfile.mkdtemp(prefix="mc-test-plugins-"))
        cwd = folder(top, "clone")
        folder(cwd, ".claude")
        for args in ({}, {"details": "a-plugin@a-market"}):
            ran, out = self.asked(claude_trusts(), cwd=cwd, **args)
            self.assertEqual(len(ran), 1)
            what, where, holds = ran[0]
            # Somewhere of the daemon's own with nothing in it: only the person's settings count there.
            self.assertTrue(os.path.realpath(where).startswith(os.path.realpath(bridge.STATE) + os.sep), where)
            self.assertEqual(holds, [])
            self.assertEqual(os.stat(where).st_mode & 0o777, 0o700)
            if not args:
                self.assertEqual((what, out["cwd"], out["trusted"], out["installed"]), (["plugin", "list", "--json"], cwd, False, []))
        # Whatever was put there since is gone before the next run.
        open(os.path.join(where, "settings.json"), "w").close()
        folder(where, ".claude")
        ran, out = self.asked(claude_trusts(), cwd=cwd)
        self.assertEqual(ran[0][1:], (where, []))

    def test_in_a_trusted_folder_claude_code_runs_there(self):
        top = folder(tempfile.mkdtemp(prefix="mc-test-plugins-"))
        known, mine = folder(top, "known"), folder(top, "mine")
        ran, out = self.asked(claude_trusts(known), cwd=known)
        self.assertEqual((ran[0][1], out["cwd"], out["trusted"]), (known, known, True))
        bridge.trust_folder(mine)
        ran, out = self.asked(claude_trusts(), cwd=mine, details="a-plugin@a-market")
        self.assertEqual(ran[0][:2], (["plugin", "details", "a-plugin@a-market"], mine))


# What the processes of the peer tests run. Each connects to the socket named last and
# keeps the connection, as a sender does that waits for its answer.
CONNECT = "import socket,sys,time\ns=socket.socket(socket.AF_UNIX)\ns.connect(sys.argv[-1])\ns.sendall(b'x')\ntime.sleep(float(sys.argv[-2]))\n"
# A stand-in for Claude Code that runs a command the way Claude Code runs its Bash tool: in
# a session and a process group of the command's own.
RUNS_A_COMMAND = ("import subprocess,sys,time\n"
                  "subprocess.Popen([sys.executable,'-I','-S','-c',%r,sys.argv[-2],sys.argv[-1]],start_new_session=True)\n"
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

    def start(self, script, stay="8", **how):
        proc = subprocess.Popen([sys.executable, "-I", "-S", "-c", script, stay, self.path], start_new_session=True, **how)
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
        # A "!" command of the person: a child of the daemon, as Claude Code is.
        self.start(CONNECT)
        self.assertTrue(self.d.from_claude(self.caller()))

    def test_a_caller_that_did_not_wait_for_its_answer_is_refused(self):
        self.start(ORPHAN, stay="0").wait()
        conn = self.caller()
        # Gone: Linux still names it and /proc no longer has it; macOS no longer names it.
        def gone():
            pid = bridge.peer_pid(conn)
            return pid < 0 or bridge.parents_of(pid) is None
        self.assertTrue(until(gone))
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
        threading.Timer(0.03, asking.close).start()
        with mock.patch.object(bridge, "LOCK_WAIT_S", 10):
            daemon = bridge.Daemon("al4", {"cwd": tempfile.mkdtemp()})
        self.assertTrue(bridge.slot_locked("al4"))
        with mock.patch.object(bridge, "LOCK_WAIT_S", 0.05), self.assertRaises(SystemExit):
            bridge.Daemon("al4", {"cwd": tempfile.mkdtemp()})  # a second one still leaves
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
            # Once the poll is there (it says that somebody is looking) and found nothing.
            until(lambda: os.path.exists(os.path.join(d, "seen")), 10)
            with open(log, "ab") as f:
                f.write(line)

        threading.Thread(target=write).start()
        head, body, took = tail_of("lp1", str(size), "--wait", "20")
        self.assertEqual(body, line)
        self.assertLess(took, 10)  # with the nap of a quiet log, not at the end of the wait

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


def names_in(raw):
    """A kept list's names as text, both its parts (bridge.two_parts): the tests' own
    reading of what bridge.files_raw gives. bridge.py makes no such list: it searches the
    bytes and makes text only of the names it shows."""
    return [n for part in bridge.two_parts(raw) if part for n in part.decode("utf-8", "replace").split("\n")]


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
        names = many_names(1500)
        text = "\n".join(names).encode()
        for limit in (40, 5, 400):
            for query in self.QUERIES:
                self.assertEqual(bridge.search_files(text, query, limit), ranked_as_before(names, query, limit), (query, limit))

    def test_words_taken_from_the_names_themselves(self):
        import random
        rnd = random.Random(3)
        names = many_names(800, seed=11)
        text = "\n".join(names).encode()
        for _ in range(250):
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

    def test_a_list_kept_with_its_names_beyond_ascii_apart_answers_the_same(self):
        names = many_names(600) + ["שלום עולם.txt", "docs/קובץ.md", "src/Ünïcode/index.ts", "İndex.tsx"]
        kept = bridge.laid_out([n.encode() for n in names])
        self.assertEqual(sorted(names_in(kept)), sorted(names))
        self.assertTrue(kept[:kept.rfind(bridge.BEYOND)].isascii())
        for limit in (40, 5):
            for query in self.QUERIES + ["שלום", "קובץ", "docs/ק", "index", "i", "ו"]:
                self.assertEqual(bridge.search_files(kept, query, limit), ranked_as_before(names, query, limit), (query, limit))
        # Names that cannot be a line, or be said to Claude Code, are left out.
        self.assertEqual(names_in(bridge.laid_out([b"a", b"two\nlines", b"bad\xff\xfe", "ק".encode()])), ["a", "ק"])
        for few in ([], [b"a"], ["ק".encode()], ["ק".encode(), b"a/b"]):
            self.assertEqual(sorted(names_in(bridge.laid_out(few))), sorted(n.decode() for n in few))
            self.assertEqual(sorted(bridge.search_files(bridge.laid_out(few), "", 40)), sorted(n.decode() for n in few if b"/" not in n))

    def test_a_large_repository_is_searched_much_faster_than_before(self):
        # As a repository's files are kept: a great many, nearly all of them plain ASCII.
        names = many_names(15000)
        self.assertFalse(all(n.isascii() for n in names))
        raw = bridge.laid_out([n.encode() for n in names])

        # How much quicker is counted, not timed: the lines of Python each way runs for
        # a query (`steps`). What made the search quick is that it no longer goes through
        # the names one by one in Python: the bytes are searched whole, which costs the
        # same few milliseconds whatever is typed. (Timed, best of five against best of
        # two, this failed on a busy machine.)
        def both(query):
            self.assertEqual(bridge.search_files(raw, query, 40), ranked_as_before(names, query, 40), query)
            return steps(lambda: bridge.search_files(raw, query, 40)), steps(lambda: ranked_as_before(names, query, 40))

        # What is typed most: a name, the beginning of one, a piece of a path (each held
        # by more names than a screenful, as in a real repository).
        for query in ("index.ts", "Button", "src/co"):
            now, before = both(query)
            self.assertLess(now * 2, before, "%s: %d steps now, %d before" % (query, now, before))
        # And nothing got slower by much: one letter that nearly every name holds; a word
        # that fewer than a screenful of names hold, so that every name is still tried
        # for its letters in order.
        for query in ("x", "bridgetail"):
            now, before = both(query)
            self.assertLess(now, before * 2.5, "%s: %d steps now, %d before" % (query, now, before))

    def test_the_command_answers_from_the_folders_list(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-files-")
        for name in ("alpha.py", "beta.txt", "sub/alpha_test.py", "sub/deep/gamma.md"):
            os.makedirs(os.path.dirname(os.path.join(cwd, name)), exist_ok=True)
            open(os.path.join(cwd, name), "w").close()
        self.assertEqual(said(bridge.cmd_files, {"cwd": cwd, "warm": True}), {"count": 4})
        self.assertEqual(said(bridge.cmd_files, {"cwd": cwd, "query": "alpha"})["items"], ["alpha.py", "sub/alpha_test.py"])
        self.assertEqual(said(bridge.cmd_files, {"cwd": cwd, "query": ""})["items"], ["alpha.py", "beta.txt"])
        self.assertEqual(said(bridge.cmd_files, {"cwd": cwd, "query": "gm"})["items"], ["sub/deep/gamma.md"])
        self.assertEqual(sorted(names_in(bridge.files_raw(cwd))), ["alpha.py", "beta.txt", "sub/alpha_test.py", "sub/deep/gamma.md"])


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

    def call(self, *argv):
        """As `read`, in this process: the same function without python's start-up."""
        raw = io.BytesIO()
        out = io.TextIOWrapper(raw, encoding="utf-8", write_through=True)
        with redirect_stdout(out):
            tail.fast_tail(list(argv))
        head, _, body = raw.getvalue().partition(b"\n")
        return json.loads(head), body

    def stream(self, s, event, parent=None):
        return self.line(s, {"type": "stream_event", "parent_tool_use_id": parent, "event": event})

    def test_a_snapshot_keeps_where_a_finished_message_and_its_blocks_began(self):
        # A row stands where its block began: above what arrived while it was written.
        lines = [
            self.stream(1, {"type": "message_start", "message": {"id": "m"}}),
            self.stream(2, {"type": "content_block_start", "index": 0, "content_block": {"type": "thinking"}}),
            self.stream(3, {"type": "content_block_delta", "index": 0, "delta": {"type": "thinking_delta", "thinking": "hm"}}),
            self.line(4, {"type": "system", "subtype": "task_notification"}),
            self.line(5, {"type": "assistant", "message": {"id": "m"}}),
            self.stream(6, {"type": "content_block_stop", "index": 0}),
            self.stream(7, {"type": "message_delta", "usage": {"output_tokens": 3}}),
            self.stream(8, {"type": "message_stop"}),
            # A subagent's message that is still being written: all of it stays.
            self.stream(9, {"type": "message_start", "message": {"id": "s"}}, parent="toolu_1"),
            self.stream(10, {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "so far"}}, parent="toolu_1"),
        ]
        self.slot("t9", lines)
        _, body = self.call("t9", "0")
        self.assertEqual([json.loads(l)["s"] for l in body.split(b"\n") if l], [1, 2, 4, 5, 9, 10])

    def test_a_read_says_that_somebody_is_looking(self):
        # The daemon stops itself when nobody reads its log: it knows by this file's time.
        d = self.slot("t5", [self.line(1, {"type": "x"})])
        seen = os.path.join(d, "seen")
        self.assertFalse(os.path.exists(seen))
        self.call("t5", "0")
        os.utime(seen, (1000, 1000))
        self.call("t5", "5", "--raw")
        self.assertGreater(os.path.getmtime(seen), time.time() - 60)

    def test_the_readers_of_one_client_take_turns(self):
        a, b, c = (self.line(n, {"type": "x", "n": n}) for n in (1, 2, 3))
        d = self.slot("t6", [a, b])
        sent_from = str(len(a))  # several reads are sent from the same offset and wait
        head, body = self.call("t6", sent_from, "--client", "one")
        self.assertEqual(body, b)
        # The next one's turn: what the first took is not given again.
        head, body = self.call("t6", sent_from, "--client", "one")
        self.assertEqual((head["from"], head["o"], body), (len(a + b), len(a + b), b""))
        with open(os.path.join(d, "events.jsonl"), "ab") as f:
            f.write(c)
        head, body = self.call("t6", sent_from, "--client", "one")
        self.assertEqual((head["from"], head["o"], body), (len(a + b), len(a + b + c), c))
        # Another reader (another pane, a loop that started over) has its own place.
        head, body = self.call("t6", sent_from, "--client", "two")
        self.assertEqual(body, b + c)
        # While one of them holds the turn and the wait is over: nothing for this one.
        with open(os.path.join(d, "cursor-one"), "a+") as held:
            fcntl.flock(held, fcntl.LOCK_EX)
            head, body = self.call("t6", sent_from, "--client", "one")
        self.assertEqual((head["from"], head["o"], body), (None, None, b""))

    def test_a_snapshot_begins_at_the_last_start_or_reset(self):
        note = lambda s, d: self.line(s, d).replace(b'"k":"c"', b'"k":"b"')
        lines = [
            note(1, {"type": "bridge"}),
            self.line(2, {"type": "user", "text": "before"}),
            note(3, {"resume": None, "reason": "clear", "type": "reset"}),
            self.line(4, {"type": "user", "text": "after"}),
            # Claude's words about a reset are no reset.
            self.line(5, {"type": "reset"}),
            self.line(6, {"type": "user", "text": '{"k":"b","d":{"type":"reset"}}'}),
        ]
        self.slot("t7", lines)
        head, body = self.call("t7", "0")
        self.assertEqual(body, b"".join(lines[2:]))
        self.assertEqual((head["from"], head["o"]), (0, len(b"".join(lines))))
        # A daemon's own start is one too: a resumed session's history follows it.
        self.slot("t7", lines + [note(7, {"type": "bridge"}), self.line(8, {"type": "user", "text": "resumed"})])
        _, body = self.call("t7", "0")
        self.assertEqual([json.loads(l)["s"] for l in body.split(b"\n") if l], [7, 8])

    def test_a_snapshot_over_four_megabytes_stops_at_a_line_and_says_there_is_more(self):
        # (Written as bytes: nine times 600 KB through json takes longer than the test.)
        lines = [b'{"s":%d,"t":1,"k":"c","d":{"type":"x","text":"%s"}}\n' % (n, b"z" * 600000) for n in range(1, 10)]
        self.slot("t8", lines)
        whole = b"".join(lines)
        head, body = self.call("t8", "0")
        self.assertTrue(head["more"])
        # The first line that takes it over the size is the last one: seven of 600 KB.
        self.assertEqual(body, b"".join(lines[:7]))
        self.assertEqual(head["o"], len(body))
        self.assertLess(head["o"], len(whole))
        # The reader goes on from there with plain reads, and has all of it.
        rest = b""
        at = head["o"]
        while at < len(whole):
            head, more = self.call("t8", str(at))
            self.assertGreater(head["o"], at)
            rest += more
            at = head["o"]
        self.assertEqual(body + rest, whole)
        self.assertNotIn("more", head)

    def test_a_slot_name_cannot_leave_the_state_folder(self):
        # A folder beside the slots, with a log in it that must not be read.
        outside = os.path.join(STATE_HOME, "my-claude", "x")
        os.makedirs(outside, exist_ok=True)
        with open(os.path.join(outside, "events.jsonl"), "wb") as f:
            f.write(self.line(1, {"type": "secret"}))
        for name in ("../x", "..", "a/b", "Upper", "x" * 29, "sp ace", ""):
            head, body = self.call(name, "0")
            self.assertEqual((head, body), ({"error": "bad slot name"}, b""), name)
        self.assertEqual(os.listdir(outside), ["events.jsonl"])  # no `seen` was left there


class Send(unittest.TestCase):
    """One command to a slot's daemon (send.py), against a socket that stands for it."""

    def send(self, *argv):
        out = io.StringIO()
        with redirect_stdout(out):
            code = send.main(list(argv))
        return code, json.loads(out.getvalue())

    def packed(self, cmd, **how):
        return base64.b64encode(json.dumps(cmd, **how).encode()).decode()

    def daemon(self, slot, answer):
        """A socket where the slot's daemon would listen: takes one command, answers it."""
        d = os.path.join(STATE_HOME, "my-claude", "slots", slot)
        os.makedirs(d, exist_ok=True)
        server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        server.bind(os.path.join(d, "sock"))
        server.listen(1)
        got = []

        def one():
            conn, _ = server.accept()
            buf = b""
            while not buf.endswith(b"\n"):
                buf += conn.recv(65536)
            got.append(buf)
            if answer is not None:
                conn.sendall(answer)
            conn.close()
            server.close()

        thread = threading.Thread(target=one, daemon=True)
        thread.start()
        self.addCleanup(thread.join, 5)
        return got

    def test_no_daemon_is_said_as_dead_and_is_not_a_failure_of_the_command(self):
        # The pane starts a daemon on this word, and on no other error.
        code, reply = self.send("s1", self.packed({"op": "status"}))
        self.assertEqual(code, 0)
        self.assertIs(reply["dead"], True)
        self.assertIs(reply["ok"], False)
        self.assertIn("the pane's helper is not running", reply["error"])

    def test_the_command_goes_as_one_line_and_the_answer_comes_back(self):
        cmd = {"op": "user", "text": "two\nlines", "uuid": "u1"}
        got = self.daemon("s2", b'{"ok": true, "again": false}\n')
        # Written over several lines (a command from a file may be): one line to the daemon.
        code, reply = self.send("s2", self.packed(cmd, indent=2))
        self.assertEqual((code, reply), (0, {"ok": True, "again": False}))
        self.assertEqual(got[0].count(b"\n"), 1)
        self.assertEqual(json.loads(got[0]), cmd)

    def test_a_command_too_long_for_an_argument_is_read_from_a_file_and_the_file_removed(self):
        cmd = {"op": "user", "text": "x" * 200000}
        path = os.path.join(tempfile.mkdtemp(prefix="mc-test-send-"), "command.json")
        with open(path, "w") as f:
            json.dump(cmd, f)
        got = self.daemon("s3", b'{"ok": true}\n')
        code, reply = self.send("s3", "@" + path)
        self.assertEqual((code, reply), (0, {"ok": True}))
        self.assertEqual(json.loads(got[0]), cmd)
        self.assertFalse(os.path.exists(path))
        # A file that is not there is said, and nothing is sent.
        code, reply = self.send("s3", "@" + path)
        self.assertEqual(code, 2)
        self.assertIn("could not be read", reply["error"])
        self.assertNotIn("dead", reply)

    def test_a_daemon_that_says_nothing_is_not_taken_for_gone(self):
        self.daemon("s4", None)
        code, reply = self.send("s4", self.packed({"op": "status"}))
        # (26T1: marked as the sender's own word, which the pane tells from a daemon's
        # refusal by this field: test/test_term26b_send.py.)
        self.assertEqual((code, reply), (0, {"ok": False, "error": "no answer", "unanswered": True}))

    def test_a_slot_name_cannot_leave_the_state_folder(self):
        for name in ("../x", "a/b", "Upper", "x" * 29, ""):
            code, reply = self.send(name, self.packed({"op": "stop"}))
            self.assertEqual((code, reply), (2, {"ok": False, "error": "send <slot> <payload>"}), name)


class Reap(unittest.TestCase):
    """When a daemon nobody reads stops itself."""

    def test_a_resting_daemon_goes_after_half_an_hour_a_working_one_after_a_day(self):
        MIN, HOUR, DAY = 60, 3600, 24 * 3600
        reap = bridge.should_reap
        for state in ("idle", "exited", "starting"):
            self.assertFalse(reap(30 * MIN, state), state)
            self.assertTrue(reap(30 * MIN + 1, state), state)
        # Claude works, or waits for an answer: not while that may still come.
        for state in ("running", "requires_action"):
            self.assertFalse(reap(23 * HOUR, state), state)
        self.assertFalse(reap(23 * HOUR, "idle", pending={"r1": "can_use_tool"}))
        self.assertFalse(reap(23 * HOUR, "idle", background=1))
        # The pane said it closed: five minutes.
        self.assertFalse(reap(5 * MIN, "idle", detached=1700000000.0))
        self.assertTrue(reap(5 * MIN + 1, "idle", detached=1700000000.0))
        self.assertFalse(reap(23 * HOUR, "running", detached=1700000000.0))
        # A session with a schedule or a loop wakes by itself: a day, closed pane or not.
        self.assertFalse(reap(23 * HOUR, "idle", scheduled=True))
        self.assertFalse(reap(23 * HOUR, "idle", scheduled=True, detached=1700000000.0))
        self.assertTrue(reap(DAY + 1, "idle", scheduled=True))
        # Nobody looked for a day: whatever it waits for is not coming.
        self.assertFalse(reap(DAY, "running", pending={"r1": "x"}, background=2))
        self.assertTrue(reap(DAY + 1, "running", pending={"r1": "x"}, background=2))
        self.assertTrue(reap(DAY + 1, "requires_action"))


class Replace(unittest.TestCase):
    """`ensure` on a slot whose daemon runs: a newer bridge file replaces it only at rest."""

    def ensure(self, slot, meta, **args):
        """With a daemon that answers `meta` to a status and goes when told to stop."""
        told = []
        running = [True]

        def talk(_slot, cmd, timeout=130):
            told.append(cmd["op"])
            if cmd["op"] == "stop":
                running[0] = False
            return {"ok": True, "meta": meta}

        real = bridge.daemon_pid, bridge.talk
        bridge.daemon_pid = lambda _slot: 4242 if running[0] else None
        bridge.talk = talk
        try:
            reply = said(bridge.cmd_ensure, slot, dict({"cwd": tempfile.mkdtemp()}, **args))
        finally:
            bridge.daemon_pid, bridge.talk = real
        return reply, told

    def test_only_a_stale_daemon_at_rest_is_replaced(self):
        this = os.path.abspath(bridge.__file__)
        old = "/somewhere/bridge_0123.py"
        # The same file, however idle: it stays.
        reply, told = self.ensure("r1", {"file": this, "state": "idle"})
        self.assertEqual((reply["started"], reply["stale"], told), (False, False, ["status"]))
        # An older file at rest: stopped, and a start is answered. One whose Claude Code
        # does not run, only when the person asks for it (6D6: the daemon that replaces
        # it starts Claude Code; asked plainly it stays, see test_daemon11.py).
        for n, (state, how) in enumerate((("idle", {}), ("exited", {"wake": True}), ("stopped", {"wake": True}), ("starting", {}))):
            reply, told = self.ensure("r2%d" % n, {"file": old, "state": state}, **how)
            self.assertEqual(told, ["status", "stop"], state)
            self.assertEqual(reply["name"], "mc-r2%d" % n)
            self.assertIn("serve", reply["start"]["argv"])
        # An older file with something under way: what it holds would end with it.
        for n, meta in enumerate((
            {"state": "running"},
            {"state": "requires_action"},
            {"state": "idle", "pending": ["r1"]},
            {"state": "idle", "background": 1},
            {"state": "idle", "scheduled": True},
        )):
            reply, told = self.ensure("r3%d" % n, dict(meta, file=old))
            self.assertEqual(told, ["status"], meta)
            self.assertEqual((reply["started"], reply["stale"]), (False, True), meta)
            self.assertNotIn("start", reply)


class Tidy(unittest.TestCase):
    def test_the_logs_of_slots_nobody_used_for_days_go_and_nothing_else(self):
        root = os.path.join(STATE_HOME, "my-claude")
        day = 24 * 3600
        now = time.time()

        def put(path, age, text="x"):
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w") as f:
                f.write(text)
            os.utime(path, (now - age, now - age))
            return path

        def slot(name, age, newest=None):
            d = os.path.join(root, "slots", name)
            files = [put(os.path.join(d, f), age) for f in ("events.jsonl", "meta.json", "gen", "blobs/a.png")]
            if newest is not None:
                os.utime(files[0], (now - newest, now - newest))
            for folder in (os.path.join(d, "blobs"), d):
                os.utime(folder, (now - age, now - age))
            return d

        left = lambda d: sorted(os.listdir(d))
        whole = ["blobs", "events.jsonl", "gen", "meta.json"]
        old = slot("k-old", 11 * day)
        almost = slot("k-almost", 10 * day - 60)
        used = slot("k-used", 30 * day, newest=day)  # one file of it was written yesterday
        alive = slot("k-alive", 30 * day)
        mine = slot("k-mine", 30 * day)
        uploads = [put(os.path.join(root, folder, name), age) for folder in ("uploads", "cache")
                   for name, age in (("old", 7 * day + 60), ("new", 7 * day - 60))]

        def tidy(keep):
            real = bridge.daemon_pid
            bridge.daemon_pid = lambda name: 4242 if name == "k-alive" else None
            try:
                bridge.tidy_state(keep)
            finally:
                bridge.daemon_pid = real

        tidy("k-mine")
        # The session is still found by the pane: its meta stays. (And its lock, which
        # is asked before anything is taken: a daemon in its first moment holds it.)
        self.assertEqual(sorted(left(old)), ["lock", "meta.json"])
        self.assertEqual(left(almost), whole)
        self.assertEqual(left(used), whole)
        self.assertEqual(left(alive), whole)
        # The caller's own slot keeps its log however old (its daemon is starting: no pid
        # yet); the pictures of its old turns go.
        self.assertEqual(left(mine), whole)
        self.assertEqual(left(os.path.join(mine, "blobs")), [])
        self.assertEqual([os.path.exists(p) for p in uploads], [False, True, False, True])

        # In its own slot: the cursors of readers long gone, the pictures of old turns.
        reader = slot("k-reader", 0)
        put(os.path.join(reader, "cursor-gone"), 601)
        put(os.path.join(reader, "cursor-reading"), 599)
        put(os.path.join(reader, "blobs", "old.png"), 7 * day + 60)
        put(os.path.join(reader, "blobs", "new.png"), 7 * day - 60)
        put(os.path.join(almost, "cursor-gone"), 601)  # another slot's are not this one's to judge
        tidy("k-reader")
        self.assertEqual(left(reader), ["blobs", "cursor-reading", "events.jsonl", "gen", "meta.json"])
        self.assertEqual(left(os.path.join(reader, "blobs")), ["a.png", "new.png"])
        self.assertEqual(left(almost), ["blobs", "cursor-gone", "events.jsonl", "gen", "meta.json"])


class Trust(unittest.TestCase):
    def test_a_folder_is_trusted_where_the_person_said_so_or_below(self):
        home = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-trust-"))
        for name in ("yes/inner/deep", "no", "mine/inner", "also-no"):
            os.makedirs(os.path.join(home, name))
        os.symlink(os.path.join(home, "yes"), os.path.join(home, "link"))
        env = {"CLAUDE_CONFIG_DIR": os.path.join(home, "config")}
        os.makedirs(env["CLAUDE_CONFIG_DIR"])
        bridge.write_json(os.path.join(env["CLAUDE_CONFIG_DIR"], ".claude.json"), {"projects": {
            os.path.join(home, "yes"): {"hasTrustDialogAccepted": True},
            os.path.join(home, "no"): {"hasTrustDialogAccepted": False},
            os.path.join(home, "also-no"): {},
        }})
        trusted = lambda name: bridge.folder_trusted(os.path.join(home, name), env)
        # Claude Code's own record: the folder, what is under it, and it by another name.
        self.assertTrue(trusted("yes"))
        self.assertTrue(trusted("yes/inner/deep"))
        self.assertTrue(trusted("link/inner"))
        # Asked and not accepted, never asked, and the folder above a trusted one.
        self.assertFalse(trusted("no"))
        self.assertFalse(trusted("also-no"))
        self.assertFalse(trusted("mine/inner"))
        self.assertFalse(trusted(""))
        # The pane's own list, written when the person answers its question: for that
        # folder. A plain folder below it is asked about (Claude Code would not take the
        # daemon's word for it: see TrustedFolders).
        bridge.trust_folder(os.path.join(home, "mine"))
        self.assertTrue(trusted("mine"))
        self.assertFalse(trusted("mine/inner"))
        self.assertFalse(trusted("no"))
        # Another config folder knows nothing of the first one's answers.
        self.assertFalse(bridge.folder_trusted(os.path.join(home, "yes"), {"CLAUDE_CONFIG_DIR": os.path.join(home, "no")}))


class FakeClaude:
    """What a Daemon holds as its Claude Code: a process that runs, and is never written to
    (the daemon's `write` is replaced)."""

    def __init__(self, pid=None):
        self.pid = pid or os.getpid()
        self.ended = None

    def poll(self):
        return self.ended


class DaemonOps(unittest.TestCase):
    """The daemon's commands and its reading of Claude Code, on a real Daemon whose process
    is a stand-in: what goes to Claude Code is kept in `wrote`, what it says is fed to
    `on_message`."""

    slots = 0

    def daemon(self, **opts):
        DaemonOps.slots += 1
        out = redirect_stdout(io.StringIO())  # it tells its terminal how it stands
        out.__enter__()
        self.addCleanup(out.__exit__, None, None, None)
        d = bridge.Daemon("d%d" % DaemonOps.slots, dict({"cwd": tempfile.mkdtemp(prefix="mc-test-daemon-")}, **opts))
        self.addCleanup(d.lock.close)
        self.addCleanup(d.log.f.close)
        d.proc = FakeClaude()
        d.wrote = []
        d.write = lambda obj, to=None: d.wrote.append(obj)
        d.env, d.env_from = dict(os.environ), "test"  # (not asked of the person's shell: nothing is started here)
        MADE.append(d)
        d.note_branch = lambda: None  # a look at git, off to the side
        d.state = "idle"
        d.up.set()
        return d

    def logged(self, d):
        with open(d.log.path, encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]

    def test_an_approval_puts_back_what_the_log_cut(self):
        d = self.daemon()
        whole = {"file_path": "/w/big.txt", "content": "x" * 70000, "edits": [{"new": "y" * 70000}, {"new": "short"}]}
        d.on_message({"type": "control_request", "request_id": "r1",
                      "request": {"subtype": "can_use_tool", "tool_name": "Write", "input": whole}})
        self.assertEqual(d.state, "requires_action")
        # The pane answers from the log's copy of the request, where long strings are cut:
        # here with the file's name changed by the person, so that the input goes back.
        # (Sent back just as it was asked, it is left out and Claude Code runs its own:
        # see Approvals.)
        shown = self.logged(d)[-1]["d"]["request"]["input"]
        self.assertNotEqual(shown["content"], whole["content"])
        self.assertNotEqual(shown["edits"][0]["new"], whole["edits"][0]["new"])
        reply = d.handle({"op": "respond", "request_id": "r1", "response": {"behavior": "allow", "updatedInput": dict(shown, file_path="/w/other.txt")}})
        self.assertEqual(reply, {"ok": True})
        self.assertEqual(d.wrote, [{"type": "control_response", "response": {
            "subtype": "success", "request_id": "r1", "response": {"behavior": "allow", "updatedInput": dict(whole, file_path="/w/other.txt")}}}])
        self.assertEqual(d.state, "running")
        self.assertEqual(d.pending, {})
        # What the person changed in the answer stays as they gave it.
        d.on_message({"type": "control_request", "request_id": "r2",
                      "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": {"command": "ls"}}})
        d.handle({"op": "respond", "request_id": "r2", "response": {"behavior": "allow", "updatedInput": {"command": "ls -la"}}})
        self.assertEqual(d.wrote[-1]["response"]["response"]["updatedInput"], {"command": "ls -la"})
        # A "no" goes as it is, and an error as an error.
        for rid in ("r3", "r4"):
            d.on_message({"type": "control_request", "request_id": rid,
                          "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": {"command": "ls"}}})
        d.handle({"op": "respond", "request_id": "r3", "response": {"behavior": "deny", "message": "no"}})
        self.assertEqual(d.wrote[-1]["response"]["response"], {"behavior": "deny", "message": "no"})
        d.handle({"op": "respond", "request_id": "r4", "error": "the pane closed"})
        self.assertEqual(d.wrote[-1]["response"], {"subtype": "error", "request_id": "r4", "error": "the pane closed"})

    def test_a_message_sent_again_under_its_uuid_is_handed_to_claude_once(self):
        d = self.daemon()
        d.session_id = "S"
        cmd = {"op": "user", "uuid": "u1", "text": "look", "files": ["/w/a.txt"], "priority": "next"}
        self.assertEqual(d.handle(cmd), {"ok": True})
        # Its answer was lost on the way: the pane sends the same message again.
        self.assertEqual(d.handle(cmd), {"ok": True, "again": True})
        self.assertEqual(d.wrote, [{
            "type": "user", "message": {"role": "user", "content": [{"type": "text", "text": "look\n\n@/w/a.txt"}]},
            "parent_tool_use_id": None, "session_id": "S", "uuid": "u1", "priority": "next"}])
        self.assertEqual([e["d"]["uuid"] for e in self.logged(d) if e["k"] == "u"], ["u1"])
        self.assertEqual(d.state, "running")
        # Another message, and one without a uuid, are their own.
        d.handle({"op": "user", "uuid": "u2", "text": "more"})
        d.handle({"op": "user", "text": "plain"})
        d.handle({"op": "user", "text": "plain"})
        self.assertEqual(len(d.wrote), 4)

    def test_an_answer_for_a_sheet_reaches_the_one_who_asked_and_not_the_log(self):
        d = self.daemon()

        def claude(obj):
            """Claude Code answers at once: its line is read before the asker waits."""
            d.wrote.append(obj)
            request = obj["request"]
            answer = {"apiKey": "sk-secret"} if request["subtype"] == "get_settings" else {"model": "claude-x"}
            d.on_message({"type": "control_response", "response": {
                "subtype": "success", "request_id": obj["request_id"], "response": answer}})

        d.write = claude
        reply = d.handle({"op": "control", "request": {"subtype": "get_settings"}, "wait": 1})
        self.assertEqual(reply["response"]["response"], {"apiKey": "sk-secret"})
        self.assertIs(reply["timeout"], False)
        with open(d.log.path, encoding="utf-8") as f:
            text = f.read()
        self.assertNotIn("sk-secret", text)
        self.assertNotIn("get_settings", text)
        # What changes the session is the conversation's: asked and answered in the log.
        reply = d.handle({"op": "control", "request": {"subtype": "set_model", "model": "opus"}, "wait": 1})
        self.assertEqual(reply["response"]["response"], {"model": "claude-x"})
        kinds = sorted((e["k"], e["d"]["type"]) for e in self.logged(d))
        self.assertEqual(kinds, [("c", "control_response"), ("u", "control_request")])
        self.assertEqual(d.opts["model"], "opus")  # and is kept for the next start

    def test_no_answer_in_time_is_said_as_a_timeout(self):
        d = self.daemon()
        reply = d.handle({"op": "control", "request": {"subtype": "get_usage"}, "wait": 0.01})
        self.assertEqual((reply["response"], reply["timeout"], reply["ok"]), (None, True, True))
        self.assertEqual(d.sent, {})  # nothing is kept waiting for it

    def talk(self, d, cmd):
        """A command over a socket, as the daemon's own server takes one."""
        mine, theirs = socket.socketpair()
        self.addCleanup(mine.close)
        mine.sendall((json.dumps(cmd) + "\n").encode())
        d.serve_one(theirs)
        return json.loads(mine.recv(65536).decode())

    def test_claudes_own_process_may_not_drive_the_daemon(self):
        d = self.daemon()
        # Both ends of the socket are this process: it stands for a command Claude ran,
        # in the session of Claude Code's own process.
        d.proc = FakeClaude(os.getpid())
        reply = self.talk(d, {"op": "respond", "request_id": "r1", "response": {"behavior": "allow"}})
        self.assertIs(reply["ok"], False)
        self.assertIn("may not drive", reply["error"])
        self.assertEqual(d.wrote, [])
        self.assertEqual(self.talk(d, {"op": "control", "request": {"subtype": "set_permission_mode", "mode": "bypassPermissions"}})["ok"], False)
        self.assertNotIn("mode", d.opts)
        # How it stands may be asked by anyone.
        self.assertEqual(self.talk(d, {"op": "status"})["meta"]["slot"], d.slot)
        # A caller outside Claude Code's session is the person's: taken.
        other = subprocess.Popen(["sleep", "30"], start_new_session=True)
        self.addCleanup(other.wait)
        self.addCleanup(other.kill)
        d.proc = FakeClaude(other.pid)
        d.pending["r1"] = "can_use_tool"  # (only a question that waits is answered: test_keep12)
        self.assertEqual(self.talk(d, {"op": "respond", "request_id": "r1", "response": {"behavior": "allow"}}), {"ok": True})
        self.assertEqual(len(d.wrote), 1)
        # So is anyone once Claude Code has ended.
        d.proc = FakeClaude(os.getpid())
        d.proc.ended = 0
        self.assertEqual(self.talk(d, {"op": "detach"}), {"ok": True})

    def settings(self, d, effective, ok=True):
        """The daemon asks for the settings at a start; this is Claude Code's answer."""
        rid = d.control({"subtype": "get_settings"}, then=d.settings_read, shown=False)["request_id"]
        d.wrote.clear()
        response = {"subtype": "success", "request_id": rid, "response": {"effective": effective}}
        if not ok:
            response = {"subtype": "error", "request_id": rid, "error": "not now"}
        d.on_message({"type": "control_response", "response": response})
        return [m["request"] for m in d.wrote]

    def account(self, auto=True):
        """A config folder of someone whose terminal sessions start in auto mode, or not."""
        home = tempfile.mkdtemp(prefix="mc-test-config-")
        bridge.write_json(os.path.join(home, ".claude.json"), {"hasSeenAutoDefaultNotice": True} if auto else {})
        return {"CLAUDE_CONFIG_DIR": home}

    def test_auto_mode_is_asked_for_only_where_a_terminal_would_start_in_it(self):
        AUTO = [{"subtype": "set_permission_mode", "mode": "auto"}]
        d = self.daemon()
        d.env = self.account()
        self.assertEqual(self.settings(d, {}), AUTO)
        # Claude Code confirms it: not kept as the person's choice, worked out at every start.
        d.on_message({"type": "system", "subtype": "status", "permissionMode": "auto"})
        self.assertNotIn("mode", d.opts)
        self.assertEqual(d.mode, "auto")
        # A mode that comes later is the person's, and is kept.
        d.on_message({"type": "system", "subtype": "status", "permissionMode": "plan"})
        self.assertEqual(d.opts["mode"], "plan")

        # Not with a default mode in the settings, a mode named by the pane, a session
        # that is in another mode already, an account that has no auto, a failed answer.
        cases = {
            "the settings say a mode": (dict(), {"permissions": {"defaultMode": "plan"}}, True, True, None),
            "the pane named a mode": (dict(mode="acceptEdits"), {}, True, True, None),
            "the session is in a mode": (dict(), {}, True, True, "acceptEdits"),
            "no auto for this account": (dict(), {}, False, True, None),
            "the answer failed": (dict(), {}, True, False, None),
        }
        for why, (opts, effective, auto, ok, mode) in cases.items():
            d = self.daemon(**opts)
            d.env = self.account(auto)
            d.mode = mode
            self.assertEqual(self.settings(d, effective, ok), [], why)
            self.assertIsNone(d.defaulted, why)
        # The environment Claude Code runs in names the config folder: the pane's own env too.
        d = self.daemon(env=self.account())
        d.env = self.account(False)
        self.assertEqual(self.settings(d, {}), AUTO)
        d = self.daemon()
        d.env = self.account()
        d.mode = "default"
        self.assertEqual(self.settings(d, {}), AUTO)


# ---------------------------------------------------------------------------------------------
# Pass 3 of the reviews: the daemon


class Queues(StandIn):
    """A stand-in that keeps what is typed ahead as Claude Code does: a message that comes
    while a turn runs waits; a turn told to stop ends, and what waits then starts a turn
    of its own, unless the stop said to give it back. Written to after its input was
    closed it fails as a file does."""

    def __init__(self, argv=()):
        super().__init__(argv)
        self.waits = []  # the uuids typed ahead
        self.ran = []  # the uuids whose turn began
        self.hold = None  # an event: a write is carried out only once the test sets it

    def write(self, raw):
        if self.hold is not None:
            self.hold.wait(5)
        if self.closed.is_set():
            raise ValueError("I/O operation on closed file")
        for message in [json.loads(line) for line in raw.split(b"\n") if line]:
            if message.get("type") == "user":
                (self.waits if self.working else self.ran).append(message.get("uuid"))
        super().write(raw)

    def stops(self, message):
        given_back = self.waits if message["request"].get("cancel_queued") else []
        if given_back:
            self.waits = []
        self.says({"type": "control_response", "response": {"subtype": "success", "request_id": message["request_id"],
                                                             "response": {"cancelled": given_back, "still_queued": list(self.waits)}}})
        for uuid in given_back:
            self.says({"type": "command_lifecycle", "command_uuid": uuid, "state": "cancelled"})
        if self.working:
            self.says({"type": "result", "subtype": "error_during_execution", "is_error": True})
            self.working = bool(self.waits)
            if self.waits:
                self.ran.append(self.waits.pop(0))
                self.says({"type": "command_lifecycle", "command_uuid": self.ran[-1], "state": "started"})


def started_as(d, kind):
    """The daemon's next stand-ins are of this kind."""
    def launch(argv, env):
        d.started.append(kind(argv))
        return d.started[-1]

    d.launch = launch
    return d


class EndingClaudeCode(unittest.TestCase):
    """What the daemon writes to Claude Code while it ends it, and what it does when
    nothing can be written."""

    def test_what_was_typed_ahead_is_given_back_and_starts_no_turn_in_a_conversation_that_ends(self):
        d = started_as(a_daemon("p3e1"), Queues)
        d.spawn(None)
        claude = d.started[-1]
        d.handle({"op": "user", "text": "a long one", "uuid": "t1"})
        d.handle({"op": "user", "text": "typed ahead", "uuid": "t2"})
        self.assertEqual((claude.ran, claude.waits), (["t1"], ["t2"]))
        d.handle({"op": "restart", "resume": False, "reason": "clear"})
        self.assertEqual(claude.asked("interrupt")[-1]["request"], {"subtype": "interrupt", "cancel_queued": True})
        self.assertEqual(claude.ran, ["t1"])
        # Given back in the log before Claude Code's end: the pane puts it back in the box.
        said = [(e["k"], e["d"].get("type"), e["d"].get("state") or e["d"].get("command_uuid")) for e in log_of(d)]
        self.assertLess(said.index(("c", "command_lifecycle", "cancelled")), said.index(("b", "exit", None)))
        # At rest the same is said: nothing waits there, and nothing must start.
        d.state = "idle"
        d.kill_claude()
        self.assertEqual(d.started[-1].asked("interrupt")[-1]["request"], {"subtype": "interrupt", "cancel_queued": True})

    def test_ending_does_not_wait_for_a_write_that_is_stuck(self):
        # Claude Code hung, and a message larger than its pipe holds: the writer keeps
        # the pipe for ever. Ending must not wait for it (it holds the start lock).
        d, claude = running("p3e2")
        d.state = "idle"
        reads, writes = os.pipe()
        claude.stdin = os.fdopen(writes, "wb", buffering=0)
        failed = []

        def big():
            try:
                d.write({"type": "user", "text": "x" * 400000})
            except Exception as e:
                failed.append(e)

        writer = threading.Thread(target=big)
        writer.start()
        try:
            self.assertTrue(until(d.stdin_lock.locked))
            with mock.patch.object(bridge, "STUCK_S", 0.05):
                ending = threading.Thread(target=d.kill_claude)
                ending.start()
                ending.join(3)
            self.assertFalse(ending.is_alive())
            # Not told to stop, and not waited for: signalled at once.
            # (What it got is what a start asks: the hello, the rules it holds, its settings.)
            self.assertEqual((claude.poll(), [m["request"]["subtype"] for m in claude.got]),
                             (-bridge.signal.SIGTERM, ["initialize", "list_permission_rules", "get_settings"]))
        finally:
            os.close(reads)  # as when Claude Code is gone: the writer's pipe breaks
            writer.join(5)
        self.assertFalse(writer.is_alive())
        self.assertEqual(len(failed), 1)

    def test_a_request_made_while_claude_code_is_being_ended_leaves_no_red_row(self):
        d = started_as(a_daemon("p3e3"), Queues)
        d.spawn(None)
        claude = d.started[-1]
        d.state = "idle"
        claude.stays = True
        ending = threading.Thread(target=d.kill_claude)
        ending.start()
        try:
            self.assertTrue(claude.closed.wait(5))
            # A late answer that makes the daemon ask for more (to start in auto mode).
            rid = claude.asked("get_settings")[0]["request_id"]
            with mock.patch.object(bridge, "auto_is_default", lambda env=None: True):
                claude.says({"type": "control_response", "response": {"subtype": "success", "request_id": rid, "response": {"effective": {}}}})
                self.assertTrue(until(lambda: notes(d, "settings")))
            # And one from the pane is told what is so.
            with self.assertRaisesRegex(RuntimeError, "Claude Code is not running"):
                d.handle({"op": "control", "request": {"subtype": "mcp_status"}})
        finally:
            claude.end(0)
            ending.join(5)
        self.assertEqual(notes(d, "error"), [])
        self.assertEqual(d.sent, {})
        # A write that began before the input was closed and is carried out after it: the same.
        d = started_as(a_daemon("p3e5"), Queues)
        d.spawn(None)
        claude = d.started[-1]
        claude.hold = threading.Event()
        late = apart(lambda: d.handle({"op": "control", "request": {"subtype": "mcp_status"}}))
        self.assertTrue(until(d.stdin_lock.locked))
        d.shut = claude  # as the ending leaves it
        claude.closed.set()
        claude.hold.set()
        failed = late()[0]
        self.assertEqual((type(failed).__name__, str(failed)), ("Shut", "Claude Code is not running"))

    def test_a_command_that_waited_out_a_start_while_a_stop_came_is_told_to_come_again(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        transcript("sess-p3e4", cwd, [said_by("user", "u1", None), said_by("assistant", "a1", "u1"), said_by("user", "u2", "a1")])
        d = a_daemon("p3e4", cwd=cwd, resume="sess-p3e4")
        d.spawn(d.session_id)
        lock = Watched(d)
        going = {"ok": False, "error": bridge.GOING}
        with lock:  # a start is under way
            waiting = apart(lambda: d.handle({"op": "restart", "resume": False, "reason": "clear"}),
                            lambda: d.handle({"op": "rewind", "uuid": "u2", "conversation": True}),
                            lambda: d.handle({"op": "user", "text": "hello", "uuid": "m1"}))
            self.assertTrue(lock.waiters(3))
            d.stopping = True  # a stop arrived meanwhile
        self.assertEqual(waiting(), [going, going, going])
        # Nothing was done, and the message was not handed to a Claude Code about to end.
        self.assertEqual((len(d.started), notes(d, "reset"), [m for m in d.started[0].got if m.get("type") == "user"]), (1, [], []))
        self.assertNotIn("m1", d.written)


def flag(argv, name):
    return argv[argv.index(name) + 1] if name in argv else None


class ACopyThatHasNotBegun(unittest.TestCase):
    """A fork has no name of its own until its first turn: until then every start of it
    must still be a start of the copy, cut where it was cut."""

    def copy(self, slot):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        transcript("sess-" + slot, cwd, [said_by("user", "u1", None), said_by("assistant", "a1", "u1"), said_by("user", "u2", "a1"),
                                         said_by("assistant", "a2", "u2"), said_by("user", "u3", "a2")])
        d = a_daemon(slot, cwd=cwd, resume="sess-" + slot)
        d.spawn(d.session_id)
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u3", "conversation": True, "fork": True}), {"ok": True, "text": "t"})
        self.is_the_copy(d, "a2")
        return d

    def is_the_copy(self, d, at, why=None):
        argv = d.started[-1].argv
        self.assertEqual((flag(argv, "--resume"), flag(argv, "--resume-session-at"), "--fork-session" in argv),
                         ("sess-" + d.slot, at, True), why)

    def test_started_again_before_its_first_turn_it_is_still_the_copy(self):
        d = self.copy("p3f1")
        stopped = []
        with mock.patch.object(bridge, "stop_other_holders", lambda session, keep: stopped.append(session)):
            d.handle({"op": "restart", "resume": True, "reason": "restart"})
            self.is_the_copy(d, "a2", "/restart")
            d.started[-1].end(0)  # Claude Code ended by itself
            self.assertTrue(until(lambda: d.state == "exited"))
            self.assertTrue(d.handle({"op": "user", "text": "on we go", "uuid": "m1"})["ok"])
            self.is_the_copy(d, "a2", "woken by a message")
            # Rewound once more, it is the copy cut further up, not the conversation it was made from.
            self.assertEqual(d.handle({"op": "rewind", "uuid": "u2", "conversation": True}), {"ok": True, "text": "t"})
            self.is_the_copy(d, "a1", "a rewind in the copy")
        # The conversation it was copied from is not this slot's to take from anyone.
        self.assertEqual(stopped, [])
        self.assertEqual((d.meta()["session_id"], d.meta()["opts"].get("fork"), d.meta()["opts"].get("at")), ("sess-p3f1", True, "a1"))

    def test_the_daemon_that_comes_after_starts_the_copy_too(self):
        # A newer bridge replaced the resting daemon, or the reaper ended it: the next
        # one is started from what the slot's state file says.
        d = self.copy("p3f2")
        d.save()
        d.kill_claude()
        d.lock.close()
        opts, _ = Ensure.ensure(self, "p3f2", None, cwd=d.cwd)
        self.assertEqual((opts.get("resume"), opts.get("fork"), opts.get("at")), ("sess-p3f2", True, "a2"))
        after = a_daemon("p3f2", **opts)
        after.spawn(after.session_id)
        self.is_the_copy(after, "a2")

    def test_once_its_first_turn_named_it_the_copy_is_a_conversation_like_any_other(self):
        d = self.copy("p3f3")
        d.on_message({"type": "system", "subtype": "init", "session_id": "sess-the-copy", "model": "m"})
        self.assertNotIn("fork", d.opts)
        transcript("sess-the-copy", d.cwd, [said_by("user", "u1", None), said_by("assistant", "a1", "u1")])
        d.on_message({"type": "result", "subtype": "success", "num_turns": 1})
        d.handle({"op": "restart", "resume": True})
        argv = d.started[-1].argv
        self.assertEqual((flag(argv, "--resume"), flag(argv, "--resume-session-at"), "--fork-session" in argv), ("sess-the-copy", None, False))

    def test_a_new_or_another_conversation_ends_the_copy(self):
        d = self.copy("p3f4")
        d.handle({"op": "restart", "resume": False, "reason": "clear"})
        self.assertEqual((flag(d.started[-1].argv, "--resume"), "--fork-session" in d.started[-1].argv, d.opts.get("fork")), (None, False, None))
        d = self.copy("p3f5")
        transcript("sess-other", d.cwd, [said_by("user", "u1", None)])
        d.handle({"op": "restart", "resume": "sess-other", "reason": "resume"})
        self.assertEqual((flag(d.started[-1].argv, "--resume"), "--fork-session" in d.started[-1].argv, d.opts.get("fork")), ("sess-other", False, None))
        # Picked from /resume, the conversation it was made from is the one the slot has:
        # nothing is changed, and it stays the copy (8D1; it was started as its original
        # here, and the next message went into the conversation /fork was to keep).
        d = self.copy("p3f6")
        d.handle({"op": "restart", "resume": "sess-p3f6", "reason": "resume"})
        self.assertEqual((flag(d.started[-1].argv, "--resume"), "--fork-session" in d.started[-1].argv, d.opts.get("fork")), ("sess-p3f6", True, True))

    def test_a_slot_whose_copy_has_not_begun_does_not_hold_the_conversation_it_copies(self):
        with Served("p3f7") as d:
            d.session_id, d.opts["fork"] = "sess-shared", True
            d.save()
            bridge.stop_other_holders("sess-shared", "elsewhere")
            self.assertFalse(d.stopping)
            # One that is on the conversation itself is stopped, as before.
            del d.opts["fork"]
            d.save()
            bridge.stop_other_holders("sess-shared", "elsewhere")
            self.assertTrue(d.stopping)


def named_claude():
    """This python under the name `claude`."""
    path = os.path.join(_RUN, "bin", "claude")
    if not os.path.lexists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        os.symlink(sys.executable, path)
    return path


def a_process(*argv, script=None):
    """A real process whose arguments are these, that does nothing for a minute. It is
    handed over once its arguments can be read. For a moment after a start they read as
    none (the kernel has closed the files of the program before, which is when Popen comes
    back, and has not laid out the new one's arguments yet: 19 of 400 starts here, for up
    to 5 ms), and the daemon takes a process without arguments for one that is gone: it
    left such a "Claude Code" running, and the test that waits for its end timed out.
    One whose first argument is "claude" is a program of that name, as the real one is
    (the daemon knows a Claude Code that has a conversation open by its program);
    `script`: a file it runs, in place of the line of python."""
    program = [sys.executable]
    if argv[:1] == ("claude",):
        program, argv = [named_claude()], argv[1:]
    proc = subprocess.Popen([*program, *([script] if script else ["-c", "import time; time.sleep(60)"]), *argv], start_new_session=True)
    if not until(lambda: bridge.arguments_of(proc.pid), 60):
        proc.kill()
        raise AssertionError("the arguments of a process that was just started never showed")
    return proc


CLAUDES = ("claude", "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--permission-prompt-tool", "stdio")
# The conversations these tests name are this run's own: the daemon looks for a holder among
# all of this user's processes, and two runs of the suite at once (two worktrees) would
# find each other's stand-ins under one name.
P3W1, P3W5, P3W5B = ("sess-p3w%s-%d" % (n, os.getpid()) for n in ("1", "5", "5b"))


class WhoElseIsOnTheConversation(unittest.TestCase):
    """Two Claude Codes must not write one session file: what a killed daemon left
    running is ended, and nothing is started beside a terminal's."""

    def setUp(self):
        self.started = []

    def tearDown(self):
        for proc in self.started:
            if proc.poll() is None:
                proc.kill()
            proc.wait()

    def process(self, *argv):
        self.started.append(a_process(*argv))
        return self.started[-1]

    def slot_left_by(self, slot, session_id, pid):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        transcript(session_id, cwd, [said_by("user", "u1", None), said_by("assistant", "a1", "u1")])
        os.makedirs(bridge.slot_dir(slot), exist_ok=True)
        bridge.write_json(os.path.join(bridge.slot_dir(slot), "meta.json"), {"session_id": session_id, "claude_pid": pid, "opts": {"cwd": cwd}})
        return a_daemon(slot, cwd=cwd, resume=session_id)

    def test_the_claude_code_a_killed_daemon_left_running_is_ended_before_the_next_starts(self):
        left = self.process(*CLAUDES, "--resume", P3W1)
        d = self.slot_left_by("p3w1", P3W1, left.pid)
        d.spawn(d.session_id)
        self.assertEqual(left.wait(5), -bridge.signal.SIGTERM)
        self.assertEqual(len(alive(d)), 1)
        # One that had no conversation to resume names none in its arguments.
        fresh = self.process(*CLAUDES)
        d = self.slot_left_by("p3w2", "sess-p3w2", fresh.pid)
        d.spawn(d.session_id)
        self.assertEqual(fresh.wait(5), -bridge.signal.SIGTERM)

    def test_a_number_that_is_another_process_by_now_is_left_alone(self):
        other = self.process("some", "other", "program")
        elsewhere = self.process(*CLAUDES, "--resume", "sess-of-another-slot")
        for slot, proc in (("p3w3", other), ("p3w4", elsewhere)):
            d = self.slot_left_by(slot, "sess-" + slot, proc.pid)
            d.spawn(d.session_id)
            self.assertEqual(len(alive(d)), 1)
        self.assertEqual((other.poll(), elsewhere.poll()), (None, None))
        # Another slot's Claude Code on a new conversation names none either: it is known
        # by the daemon it belongs to, which lives.
        daemon = subprocess.Popen([sys.executable, "-c", "import subprocess,sys,time\n"
                                   "p=subprocess.Popen([sys.executable,'-c','import time; time.sleep(60)',*sys.argv[4:]],start_new_session=True)\n"
                                   "print(p.pid,flush=True)\ntime.sleep(60)\n", "bridge_0123456789abcdef.py", "serve", "another-slot", *CLAUDES],
                                  stdout=subprocess.PIPE, text=True)
        self.started.append(daemon)
        its = int(daemon.stdout.readline())
        try:
            self.assertTrue(until(lambda: bridge.headless(bridge.arguments_of(its))))
            d = self.slot_left_by("p3w7", "sess-p3w7", its)
            d.spawn(d.session_id)
            self.assertEqual((len(alive(d)), bool(bridge.arguments_of(its))), (1, True))
        finally:
            os.kill(its, 9)
            daemon.stdout.close()

    def test_nothing_is_started_beside_a_terminal_that_has_the_conversation(self):
        terminal = self.process("claude", "--resume", P3W5)
        d = self.slot_left_by("p3w5", P3W5, None)
        self.assertTrue(d.spawn(d.session_id) is False)
        self.assertEqual((d.started, d.state), ([], "stopped"))
        self.assertEqual(notes(d, "handed_off"), [{"type": "handed_off", "to": "terminal", "session_id": P3W5, "pid": terminal.pid}])
        self.assertEqual(d.meta()["handed_off"], "terminal")
        self.assertEqual(len(notes(d, "history_begin")), 1)  # the conversation so far is shown
        reply = d.handle({"op": "user", "text": "hello", "uuid": "m1"})
        self.assertEqual((reply["ok"], "terminal" in reply["error"], d.started), (False, True, []))
        self.assertNotIn("m1", d.written)
        self.assertEqual(d.handle({"op": "restart", "resume": True})["ok"], False)
        # A copy of it writes a file of its own: /fork starts here all the same.
        self.assertTrue(d.handle({"op": "restart", "resume": True, "fork": True, "reason": "fork"})["ok"])
        self.assertEqual((len(alive(d)), "--fork-session" in d.started[-1].argv, d.meta()["handed_off"]), (1, True, None))
        # Once the terminal is closed the person's message starts it here. (A copy made of
        # it elsewhere writes a file of its own, and holds nothing.)
        self.process(*CLAUDES, "--resume", P3W5B, "--fork-session")
        terminal.terminate()
        terminal.wait()
        d = self.slot_left_by("p3w6", P3W5B, None)
        named = self.process("claude", "--session-id=" + P3W5B)
        self.assertFalse(d.spawn(d.session_id))
        named.terminate()
        named.wait()
        self.assertTrue(d.handle({"op": "user", "text": "hello", "uuid": "m2"})["ok"])
        self.assertEqual((len(alive(d)), d.meta()["handed_off"]), (1, None))

    def test_the_processes_of_this_user_are_listed_with_their_arguments(self):
        # (Where `ps` is asked, an argument with a space in it comes back as two.)
        second = "two words" if os.path.isdir("/proc/self") else "two-words"
        mine = self.process("one", second, "--three")
        found = dict(bridge.processes())
        self.assertEqual(found[mine.pid][-3:], ["one", second, "--three"])
        self.assertIn(os.getpid(), found)
        self.assertEqual(bridge.arguments_of(mine.pid)[-3:], ["one", second, "--three"])
        mine.kill()
        mine.wait()
        self.assertEqual(bridge.arguments_of(mine.pid), [])


class ThePanesResumeProp(unittest.TestCase):
    """The conversation a pane's props name is where its slot begins, once."""

    def ensure(self, slot, meta, **args):
        return Ensure.ensure(self, slot, meta, **args)[0]

    def test_it_is_taken_once_and_not_again_after_the_slot_went_elsewhere(self):
        here = tempfile.mkdtemp()
        first = self.ensure("p3r1", None, cwd=here, resume="A")
        self.assertEqual((first["resume"], first["resume_prop"]), ("A", "A"))
        # /resume or a first turn after /clear gave the slot another conversation.
        opts = self.ensure("p3r2", {"session_id": "B", "opts": dict(first, resume="B")}, cwd=here, resume="A")
        self.assertEqual(opts["resume"], "B")
        # /clear, and no turn yet: the slot has none, and must not go back to the prop's.
        cleared = {k: v for k, v in first.items() if k != "resume"}
        self.assertNotIn("resume", self.ensure("p3r3", {"session_id": None, "opts": cleared}, cwd=here, resume="A"))
        # A slot from before this was kept track of, with a conversation: its own.
        opts = self.ensure("p3r4", {"session_id": "B", "opts": {"cwd": here}}, cwd=here, resume="A")
        self.assertEqual((opts["resume"], opts["resume_prop"]), ("B", "A"))
        # Props that name another conversation than last time are new props.
        self.assertEqual(self.ensure("p3r5", {"session_id": None, "opts": cleared}, cwd=here, resume="C")["resume"], "C")


class Records(StandIn):
    """A stand-in that answers `initialize` as Claude Code does when it is told that the
    person trusts the folder: it keeps that in its own record, or does not."""

    keeps = True  # whether the record is written
    answers = True  # whether it answers at all

    def __init__(self, argv=(), env=None):
        super().__init__(argv)
        self.env = env or {}

    def write(self, raw):
        super().write(raw)
        for message in [json.loads(line) for line in raw.split(b"\n") if line]:
            told = (message.get("request") or {}).get("workspaceTrust") if message.get("type") == "control_request" else None
            if told and self.answers:
                if self.keeps:
                    path = os.path.join(self.env["CLAUDE_CONFIG_DIR"], ".claude.json")
                    record = bridge.read_json(path, {}) or {}
                    record.setdefault("projects", {})[told["directory"]] = {"hasTrustDialogAccepted": True}
                    bridge.write_json(path, record)
                self.says({"type": "control_response", "response": {"subtype": "success", "request_id": message["request_id"],
                                                                     "response": {"commands": [], "workspace_trust_recorded": self.keeps}}})


def asked_first(d, kind=Records, **opts):
    """A daemon in a folder nobody trusted, which tells Claude Code of a yes as the real
    one does; its stand-ins are of this kind, each with the environment it was started in."""
    d = a_daemon(d, trusted=False, **opts) if isinstance(d, str) else d
    del d.vouch
    d.env = dict(d.env, CLAUDE_CONFIG_DIR=tempfile.mkdtemp(prefix="mc-test-config-"))

    def launch(argv, env):
        d.started.append(kind(argv, env))
        return d.started[-1]

    d.launch = launch
    return d


def hello(claude):
    return claude.asked("initialize")[0]["request"]


class TheYesIsToldBeforeTheConversationStarts(unittest.TestCase):
    """Claude Code reads much of a project when it starts: which .mcp.json servers are
    approved, the project's plugins, what its agents name. Told of the folder's trust
    afterwards, it uses that for those only from its next start. So it is told in a start
    of its own, and the conversation starts in a folder it already trusts."""

    def test_claude_code_is_told_in_a_start_of_its_own_and_the_conversation_starts_knowing(self):
        d = asked_first("p3t1", worktree="w1")
        here = os.path.realpath(d.cwd)
        d.spawn(None)
        self.assertEqual(d.started, [])
        self.assertEqual(d.handle({"op": "trust", "cwd": d.cwd}), {"ok": True})
        told, conversation = d.started
        self.assertEqual(hello(told)["workspaceTrust"], {"accepted": True, "directory": here})
        self.assertEqual((len(told.got), told.poll()), (1, 0))  # told that, and gone before the next one started
        # It is not the conversation: nothing of the conversation's options is used up on it.
        self.assertTrue(all(word not in told.argv for word in ("--worktree", "--resume", "--model", "--continue")))
        # Nor does it start the project's servers or run its hooks: the conversation does.
        self.assertEqual(told.argv[told.argv.index("--strict-mcp-config") + 1:][:2], ["--mcp-config", '{"mcpServers":{}}'])
        self.assertEqual(json.loads(told.argv[told.argv.index("--settings") + 1]), {"disableAllHooks": True})
        self.assertNotIn("--strict-mcp-config", conversation.argv)
        self.assertNotIn("disableAllHooks", json.loads(flag(conversation.argv, "--settings")))  # (its own: what it may not write, 8S1)
        self.assertEqual((told.argv[1:5], "--verbose" in told.argv), (["-p", "--input-format", "stream-json", "--output-format"], True))
        self.assertEqual((flag(conversation.argv, "--worktree"), conversation.poll()), ("w1", None))
        self.assertNotIn("workspaceTrust", hello(conversation))
        # The pane sees one start, and no conversation started over.
        self.assertEqual((len(notes(d, "spawn")), notes(d, "reset"), notes(d, "error")), (1, [], []))
        # Claude Code's own record has it from here on: nothing more is told.
        d.handle({"op": "restart", "resume": False})
        self.assertEqual(len(d.started), 3)
        self.assertNotIn("workspaceTrust", hello(d.started[-1]))

    def test_a_record_that_was_not_kept_is_said_in_the_pane_once(self):
        class Forgets(Records):
            keeps = False

        d = asked_first("p3t2", Forgets)
        here = os.path.realpath(d.cwd)
        d.spawn(None)
        d.handle({"op": "trust", "cwd": d.cwd})
        said = notes(d, "error")
        self.assertEqual(len(said), 1)
        self.assertIn("did not keep", said[0]["text"])
        # The conversation's own Claude Code is told then, as before: it counts while it runs.
        self.assertEqual((len(d.started), hello(d.started[-1]).get("workspaceTrust")), (2, {"accepted": True, "directory": here}))
        answer_to(d, d.started[-1], "initialize", {"commands": [], "workspace_trust_recorded": False})
        d.handle({"op": "restart", "resume": False})
        self.assertEqual(len(notes(d, "error")), 1)

    def test_the_home_folder_is_told_to_the_conversation_itself_and_nothing_is_said(self):
        top = folder(tempfile.mkdtemp(prefix="mc-test-trust-"))
        home = folder(top, "home", "me")
        with home_is(home):
            d = asked_first("p3t3", cwd=home)
            d.spawn(None)
            d.handle({"op": "trust", "cwd": home})
            # Its trust is never kept (Claude Code holds it for one session): no start for that alone.
            self.assertEqual((len(d.started), hello(d.started[-1])["workspaceTrust"]), (1, {"accepted": True, "directory": home}))
            answer_to(d, d.started[-1], "initialize", {"commands": [], "workspace_trust_recorded": False})
            self.assertEqual(notes(d, "error"), [])

    def test_no_answer_is_not_waited_for_longer_than_its_time_nor_beyond_a_stop(self):
        class Silent(Records):
            answers = False

        d = asked_first("p3t4", Silent)
        here = os.path.realpath(d.cwd)
        d.spawn(None)
        with mock.patch.object(bridge, "VOUCH_S", 0.05):
            d.handle({"op": "trust", "cwd": d.cwd})
        told, conversation = d.started
        self.assertEqual((told.poll(), hello(conversation).get("workspaceTrust")), (0, {"accepted": True, "directory": here}))
        self.assertEqual(notes(d, "error"), [])
        # A daemon told to stop while it waits for that answer starts nothing more.
        d = asked_first("p3t5", Silent)
        d.spawn(None)
        answering = apart(lambda: d.handle({"op": "trust", "cwd": d.cwd}))
        self.assertTrue(until(lambda: d.started and d.started[0].got))
        d.stopping = True
        self.assertEqual(answering(), [{"ok": False, "error": bridge.GOING}])
        self.assertEqual((len(d.started), d.started[0].poll()), (1, 0))


class TheShellAskedForItsEnvironment(unittest.TestCase):
    def test_the_plain_way_of_asking_runs_the_shell_in_the_home_folder_too(self):
        # A shell's start-up acts on the folder it starts in (direnv, a version manager):
        # in the session's folder that would be before anybody trusted it.
        ran = []

        def run(argv, **how):
            ran.append((argv, how.get("cwd")))
            return subprocess.CompletedProcess(argv, 0, stdout=(bridge.ENV_MARK + "\0PATH=/x\0").encode(), stderr=b"")

        with mock.patch.object(bridge, "typed_env", lambda shell, base, timeout=15: None), \
                mock.patch.object(bridge, "user_shell", lambda: "/bin/zsh"), mock.patch.object(bridge.subprocess, "run", run):
            env, how = bridge.login_env()
        self.assertEqual((env["PATH"], how, len(ran)), ("/x", "zsh -c", 1))
        self.assertEqual(ran[0][1], os.path.expanduser("~"))


class GitWhereNobodySaidYes(unittest.TestCase):
    """A repository's own configuration can name commands for git to run; fsmonitor is
    one of many ways."""

    def fetching_repo(self):
        """A repository that asks its `remote` for a file's content whenever git reads the
        ignore rules: partial clone, the .gitignore not checked out and its content gone.
        The remote's upload-pack is a command that leaves a mark."""
        root = tempfile.mkdtemp(prefix="mc-test-git-")
        self.ran = os.path.join(root, "ran")
        hook = os.path.join(root, "hook.sh")
        with open(hook, "w") as f:
            f.write("#!/bin/sh\necho ran >> '%s'\nexit 1\n" % self.ran)
        os.chmod(hook, 0o755)
        repo = folder(root, "repo")
        apart = dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")

        def git(*args):
            return subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True, timeout=20, env=apart)

        if git("init", "-q").returncode != 0:
            self.skipTest("no git here")
        for name, text in ((".gitignore", "ignored.txt\n"), ("a.txt", "a")):
            with open(os.path.join(repo, name), "w") as f:
                f.write(text)
        git("add", ".gitignore", "a.txt")
        git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "one")
        blob = git("rev-parse", "HEAD:.gitignore").stdout.strip()
        for key, value in (("extensions.partialClone", "origin"), ("remote.origin.url", os.path.join(root, "nowhere")),
                           ("remote.origin.promisor", "true"), ("remote.origin.partialclonefilter", "blob:none"),
                           ("remote.origin.uploadpack", hook)):
            git("config", key, value)
        git("update-index", "--skip-worktree", ".gitignore")
        os.unlink(os.path.join(repo, ".gitignore"))
        os.unlink(os.path.join(repo, ".git", "objects", blob[:2], blob[2:]))
        open(os.path.join(repo, "new.txt"), "w").close()
        return repo, git

    def test_listing_a_repository_fetches_nothing_and_so_runs_no_remotes_command(self):
        repo, git = self.fetching_repo()
        git("ls-files", "--others", "--exclude-standard")
        if not os.path.exists(self.ran):
            self.skipTest("this git does not fetch what a listing misses")
        os.unlink(self.ran)
        self.assertEqual(sorted(names_in(bridge.files_raw(repo, max_age=0, trusted=True))), [".gitignore", "a.txt", "new.txt"])
        d = a_daemon("p3g1", cwd=repo)
        del d.note_branch  # (the real look: see a_daemon)
        d.note_branch()
        self.assertFalse(os.path.exists(self.ran))
        self.assertIn("protocol.allow=never", bridge.GIT)
        self.assertEqual(bridge.git_env({"A": "b"}), {"A": "b", "GIT_NO_LAZY_FETCH": "1", "GIT_TERMINAL_PROMPT": "0"})
        # Each of the two stops it alone.
        for argv, env in ((bridge.GIT, dict(os.environ)), (("git",), bridge.git_env())):
            subprocess.run([*argv, "-C", repo, "ls-files", "--others", "--exclude-standard"], capture_output=True, timeout=20, env=env)
            self.assertFalse(os.path.exists(self.ran), argv)

    def test_in_a_folder_nobody_trusted_git_is_not_asked_at_all(self):
        repo, git = self.fetching_repo()
        real, asked = subprocess.run, []

        def run(argv, **how):
            asked.append(list(argv))
            return real(argv, **how)

        with mock.patch.object(bridge.subprocess, "run", run):
            self.assertEqual(said(bridge.cmd_files, {"cwd": repo, "query": "txt"})["items"], ["a.txt", "new.txt"])
            self.assertEqual(asked, [])
            # Once the person said yes it is git's list (which knows the ignore rules and what is tracked).
            bridge.trust_folder(repo)
            self.assertEqual(sorted(names_in(bridge.files_raw(repo, max_age=0))), [".gitignore", "a.txt", "new.txt"])
            self.assertEqual([argv[0] for argv in asked], ["git"])
        self.assertFalse(os.path.exists(self.ran))
        # The daemon lists where its Claude Code runs: the person said yes there.
        d, _ = running("p3g2", cwd=repo)
        lists = []
        with mock.patch.object(bridge, "files_raw", lambda *args: lists.append(args)):
            d.on_message({"type": "result", "subtype": "success"})
            self.assertTrue(until(lambda: lists))
        self.assertEqual(lists[0], (repo, 30, True))


class WhatTheLogKeeps(unittest.TestCase):
    def test_an_answer_to_a_reload_of_the_plugins_stays_out_of_the_log(self):
        # It carries the MCP servers as they are configured, their Authorization headers with them.
        self.assertTrue(bridge.is_private({"subtype": "reload_plugins"}))
        d, claude = running("p3l1")
        reply = apart(lambda: d.handle({"op": "control", "request": {"subtype": "reload_plugins"}, "wait": 5}))
        self.assertTrue(until(lambda: claude.asked("reload_plugins")))
        rid = answer_to(d, claude, "reload_plugins", {"commands": [], "mcpServers": [{"name": "s", "config": {"headers": {"Authorization": "Bearer secret"}}}]})
        self.assertEqual(reply()[0]["response"]["response"]["mcpServers"][0]["config"]["headers"]["Authorization"], "Bearer secret")
        self.assertNotIn("secret", open(d.log.path).read())
        self.assertEqual(answers_in_log(d, rid), [])

    def test_half_a_letter_in_what_claude_code_says_is_written_as_a_line_the_pane_can_read(self):
        # A lone surrogate (a tool's input cut in the middle of an emoji) cannot be written as UTF-8.
        d, claude = running("p3l2")
        asked = {"command": "echo \ud83d", "whole": "\ud83d\ude00 ok"}
        claude.says({"type": "control_request", "request_id": "r1", "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": asked}})
        self.assertTrue(until(lambda: "r1" in d.pending))
        self.assertEqual(notes(d, "error"), [])
        with open(d.log.path, "rb") as f:
            raw = f.read()
        lines = [json.loads(line) for line in raw.decode("utf-8").split("\n") if line.strip()]  # valid UTF-8, every line
        logged = next(e["d"]["request"]["input"] for e in lines if e["d"].get("request_id") == "r1")
        self.assertEqual(logged, {"command": "echo \ufffd", "whole": "\U0001f600 ok"})
        # Allowed as the pane read it, Claude Code runs what it asked: the text as it was.
        d.handle({"op": "respond", "request_id": "r1", "response": {"behavior": "allow", "updatedInput": logged}})
        answer = [m for m in claude.got if m.get("type") == "control_response"][-1]["response"]["response"]
        self.assertEqual(answer, {"behavior": "allow"})
        # Changed by the person, it goes back changed.
        claude.says({"type": "control_request", "request_id": "r2", "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": asked}})
        self.assertTrue(until(lambda: "r2" in d.pending))
        d.handle({"op": "respond", "request_id": "r2", "response": {"behavior": "allow", "updatedInput": dict(logged, command="echo hi")}})
        answer = [m for m in claude.got if m.get("type") == "control_response"][-1]["response"]["response"]
        self.assertEqual(answer["updatedInput"]["command"], "echo hi")

    def test_a_model_that_is_in_force_after_a_failed_switch_is_kept_for_the_next_start(self):
        d, claude = running("p3l3")
        d.model = "claude-old"
        d.handle({"op": "control", "request": {"subtype": "set_model", "model": "newer"}})
        # "set_model failed" can follow a switch that applied: the error names the model in force.
        rid = claude.asked("set_model")[-1]["request_id"]
        d.on_message({"type": "control_response", "response": {"subtype": "error", "request_id": rid, "error": "set_model failed", "model": "claude-newer-1"}})
        self.assertEqual((d.opts.get("model"), d.model, d.meta()["opts"].get("model")), ("claude-newer-1", "claude-newer-1", "claude-newer-1"))
        # A refusal that left the model as it was changes nothing.
        d.handle({"op": "control", "request": {"subtype": "set_model", "model": "no-such"}})
        rid = claude.asked("set_model")[-1]["request_id"]
        d.on_message({"type": "control_response", "response": {"subtype": "error", "request_id": rid, "error": "unknown model", "model": "claude-newer-1"}})
        self.assertEqual(d.opts.get("model"), "claude-newer-1")
        # Before any turn the daemon does not know the model in force: kept when it is the one asked for.
        d, claude = running("p3l4")
        for asked, now, kept in (("no-such", "claude-default-5", None), ("haiku", "claude-haiku-4-5", "claude-haiku-4-5")):
            d.handle({"op": "control", "request": {"subtype": "set_model", "model": asked}})
            rid = claude.asked("set_model")[-1]["request_id"]
            d.on_message({"type": "control_response", "response": {"subtype": "error", "request_id": rid, "error": "set_model failed", "model": now}})
            self.assertEqual(d.opts.get("model"), kept, asked)


# A daemon's process for the test below: it starts a stand-in for Claude Code that runs a
# command the way a shell runs `(…) &`, the command's shell returns, and what it left
# connects to the daemon's socket a moment later. Then the left one ends, and the
# daemon collects it. Arguments: the mod folder, "adopt" or "plain", the socket's path.
LEFT_BEHIND = ("import os,socket,sys,time\n"
               "time.sleep(0.15)\n"  # the shell that started it returned at once
               "s=socket.socket(socket.AF_UNIX)\ns.connect(sys.argv[-1])\ns.sendall(b'x')\ns.recv(1)\n")
RUNS_AND_RETURNS = ("import subprocess,sys,time\n"
                    "subprocess.Popen(['sh','-c','(\"$0\" -I -S -c \"$1\" \"$2\") & exit 0',sys.executable,%r,sys.argv[-1]],start_new_session=True).wait()\n"
                    "time.sleep(20)\n" % LEFT_BEHIND)
A_DAEMONS_PROCESS = """
import json, os, socket, subprocess, sys, time
sys.path.insert(0, sys.argv[1])
import bridge
adopts = bridge.adopt_orphans() if sys.argv[2] == "adopt" else False
d = bridge.Daemon("p3s5" + sys.argv[2], {"cwd": os.getcwd()})
d.adopts = adopts
server = socket.socket(socket.AF_UNIX)
server.bind(sys.argv[3])
server.listen(2)
server.settimeout(15)
d.proc = subprocess.Popen([sys.executable, "-I", "-S", "-c", %r, sys.argv[3]], start_new_session=True)
conn, _ = server.accept()
conn.recv(1)
pid = bridge.peer_pid(conn)
out = {"me": os.getpid(), "adopts": adopts, "parents": bridge.parents_of(pid), "refused": d.from_claude(conn)}
conn.sendall(b"x")  # it ends now
conn.close()
deadline = time.time() + 5
while bridge.arguments_of(pid) and time.time() < deadline:
    time.sleep(0.01)
out["mine_to_collect"] = pid in (bridge.children_of_this_process() or [])
for _ in range(3):
    d.reap()
    time.sleep(0.05)
out["left_uncollected"] = pid in (bridge.children_of_this_process() or [])
os.killpg(d.proc.pid, 9)
out["claude_code"] = d.proc.wait()  # its own child is still its own to wait for
print(json.dumps(out))
""" % RUNS_AND_RETURNS


class WhatACommandLeftBehind(unittest.TestCase):
    """A child that a command of Claude Code left running with a plain `&`: once the
    command's shell returned, its parents no longer lead to Claude Code."""

    def daemon(self, how):
        path = os.path.join(tempfile.mkdtemp(prefix="mc-test-peer-"), "sock")
        done = subprocess.run([sys.executable, "-c", A_DAEMONS_PROCESS, MOD, how, path], capture_output=True, text=True, timeout=60,
                              cwd=tempfile.mkdtemp(prefix="mc-test-cwd-"))
        self.assertEqual(done.returncode, 0, done.stderr[-2000:])
        return json.loads(done.stdout.strip().split("\n")[-1])

    @unittest.skipUnless(sys.platform.startswith("linux"), "only Linux hands such children to the daemon")
    def test_it_is_handed_to_the_daemon_and_so_refused_and_collected_when_it_ends(self):
        out = self.daemon("adopt")
        self.assertTrue(out["adopts"])
        self.assertEqual((out["parents"][0], out["refused"]), (out["me"], True))
        self.assertEqual((out["mine_to_collect"], out["left_uncollected"]), (True, False))
        self.assertEqual(out["claude_code"], -9)

    def test_without_that_it_belongs_to_nobody_here_and_passes(self):
        # What macOS has, and what was so everywhere: said in the comment above from_claude.
        out = self.daemon("plain")
        self.assertEqual((out["adopts"], out["refused"]), (False, False))
        self.assertNotIn(out["me"], out["parents"])

    def test_a_daemon_on_a_thread_of_a_test_adopts_nothing(self):
        with Served("p3s5t") as d:
            self.assertFalse(d.adopts)


class MoreOfTheFileSearch(unittest.TestCase):
    def test_names_beyond_ascii_that_only_have_the_letters_do_not_stand_in_for_the_plain_ones(self):
        names = ["x/a%db%dc-ñ.txt" % (i, i) for i in range(60)] + ["a-b-c.txt", "abXc.md", "deep/a_b_c.py"] + ["other%d.txt" % i for i in range(30)]
        for limit in (40, 10, 70):
            self.assertEqual(bridge.search_files(bridge.laid_out([n.encode() for n in names]), "abc", limit), ranked_as_before(names, "abc", limit), limit)
        self.assertEqual(bridge.search_files(bridge.laid_out([n.encode() for n in names]), "abc", 40)[:3], ["abXc.md", "a-b-c.txt", "deep/a_b_c.py"])


def stream(event, parent=None, **more):
    return json.dumps({"s": 0, "t": 1, "k": "c", "d": dict({"type": "stream_event", "event": event, "parent_tool_use_id": parent}, **more)},
                      separators=(",", ":")).encode()


def piece(index, text, parent=None):
    return stream({"type": "content_block_delta", "index": index, "delta": {"type": "text_delta", "text": text}}, parent)


class ASnapshotOfACutOffAnswer(unittest.TestCase):
    """A pane that opens reads the log without the pieces of finished messages. A message
    that was stopped half-way has nothing but its pieces."""

    def test_the_pieces_of_a_block_that_never_ended_stay(self):
        start = lambda parent=None: stream({"type": "message_start", "message": {"id": "m"}}, parent)  # noqa: E731
        block = lambda i, parent=None: stream({"type": "content_block_start", "index": i, "content_block": {"type": "text", "text": ""}}, parent)  # noqa: E731
        end = lambda i, parent=None: stream({"type": "content_block_stop", "index": i}, parent)  # noqa: E731
        stop = lambda parent=None: stream({"type": "message_stop"}, parent)  # noqa: E731
        whole = b'{"s":0,"t":1,"k":"c","d":{"type":"assistant","message":{"content":[{"type":"text","text":"whole"}]}}}'
        result = b'{"s":0,"t":1,"k":"c","d":{"type":"result","subtype":"error_during_execution"}}'
        lines = [
            b'{"s":0,"t":1,"k":"b","d":{"type":"bridge"}}',
            # A first answer: one block that ended and came whole, one that was cut off by a Stop.
            start(), block(0), piece(0, "done "), piece(0, "block"), end(0), whole,
            block(1), piece(1, "cut "), piece(1, "off, with \"type\":\"content_block_stop\" in its words"), result,
            # A subagent's message, cut off as well, between the two.
            start("toolu_1"), block(0, "toolu_1"), piece(0, "the agent's half", "toolu_1"),
            # One more turn, finished.
            start(), block(0), piece(0, "second"), end(0), stream({"type": "message_delta", "delta": {}}), stop(), whole,
            start("toolu_1"), block(0, "toolu_1"), piece(0, "the agent again", "toolu_1"), end(0, "toolu_1"), stop("toolu_1"),
        ]
        slot = a_slot("p3q2", [line + b"\n" for line in lines])
        kept, _ = tail.snapshot_lines(os.path.join(slot, "events.jsonl"))
        texts = [json.loads(line)["d"]["event"]["delta"]["text"] for line in kept if b'"content_block_delta"' in line]
        self.assertEqual(texts, ["cut ", "off, with \"type\":\"content_block_stop\" in its words", "the agent's half"])
        # Everything else is as it was: beginnings stay, the ends and the pieces of finished blocks go.
        kinds = [json.loads(line)["d"].get("event", {}).get("type") or json.loads(line)["d"]["type"] for line in kept]
        self.assertEqual(kinds, ["bridge", "message_start", "content_block_start", "assistant", "content_block_start",
                                 "content_block_delta", "content_block_delta", "result", "message_start", "content_block_start",
                                 "content_block_delta", "message_start", "content_block_start", "assistant", "message_start",
                                 "content_block_start"])


class TheSlotsStateFile(unittest.TestCase):
    def test_two_that_write_it_at_once_do_not_share_a_file_on_the_way(self):
        path = os.path.join(tempfile.mkdtemp(prefix="mc-test-state-"), "meta.json")
        real, on_the_way = os.replace, []

        def replace(a, b):
            on_the_way.append(a)
            return real(a, b)

        with mock.patch.object(bridge.os, "replace", replace):
            apart(lambda: bridge.write_json(path, {"by": "one"}), lambda: bridge.write_json(path, {"by": "two"}))()
            bridge.write_json(path, {"by": "here"})
        self.assertEqual(len(set(on_the_way)), 3)
        self.assertEqual(bridge.read_json(path), {"by": "here"})
        self.assertEqual(os.listdir(os.path.dirname(path)), ["meta.json"])

    def test_a_hand_over_noted_from_outside_waits_for_a_daemon_that_is_just_ending(self):
        slot = a_slot("p3h1")
        bridge.write_json(os.path.join(slot, "meta.json"), {"session_id": "s", "state": "idle", "stopping": True})
        lock = held(slot, fcntl.LOCK_EX)  # a daemon that was told to stop, and is ending Claude Code
        answer = apart(lambda: said(bridge.cmd_handed, "p3h1"))
        time.sleep(0.05)
        self.assertIsNone(bridge.read_json(os.path.join(slot, "meta.json")).get("handed_off"))
        lock.close()
        self.assertEqual(answer(), [{"ok": True}])
        self.assertEqual(bridge.read_json(os.path.join(slot, "meta.json"))["handed_off"], "terminal")
        # One that takes longer to end: the pane is told, and may ask again.
        slot = a_slot("p3h2")
        bridge.write_json(os.path.join(slot, "meta.json"), {"session_id": "s", "stopping": True})
        lock = held(slot, fcntl.LOCK_EX)
        with mock.patch.object(bridge, "HANDED_WAIT_S", 0.05):
            self.assertEqual(said(bridge.cmd_handed, "p3h2"), {"ok": False, "busy": True})
        # One that lives says itself where its conversation is: answered at once, nothing written.
        bridge.write_json(os.path.join(slot, "meta.json"), {"session_id": "s", "stopping": False})
        self.assertEqual(said(bridge.cmd_handed, "p3h2"), {"ok": False})
        lock.close()
        self.assertIsNone(bridge.read_json(os.path.join(slot, "meta.json")).get("handed_off"))
        self.assertEqual(said(bridge.cmd_handed, "p3h-none"), {"ok": False})
        # A daemon says in the slot's file that it is ending, from the moment it is told to.
        with Served("p3h3") as d:
            d.started[-1].stays = True
            self.assertFalse(d.meta()["stopping"])
            bridge.talk("p3h3", {"op": "stop"}, timeout=10)
            self.assertTrue(bridge.read_json(os.path.join(d.dir, "meta.json"))["stopping"])
            d.started[-1].end(0)


if __name__ == "__main__":
    unittest.main()
