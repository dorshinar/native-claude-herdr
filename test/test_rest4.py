"""The daemon after the fourth pass's leftovers: what runs beside Claude Code runs in its
environment, a conversation's prompts are counted to the file's end, and a log that
starts over keeps the notes that only the log had.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon4 as t4
import test_daemon5 as t5

bridge = tb.bridge

SHOW = "import os; print('|'.join(os.environ.get(k, '-') for k in %r))"


def shown(d, *names):
    """What a "!" command of the person finds under these names in its environment."""
    d.run_shell({"command": '%s -c "%s"' % (sys.executable, SHOW % (names,)), "uuid": "sh-%d" % len(tb.notes(d, "bash_done"))})
    done = tb.notes(d, "bash_done")[-1]
    return (done["stdout"].strip() or done["stderr"]).split("|")


class WhatRunsBesideClaudeCode(unittest.TestCase):
    """A "!" command of the person and the daemon's look at the branch run in the
    environment Claude Code runs in: the person's shell's, and what the pane's options
    add to it. (They ran in the shell's alone: a pane with a config folder or a PATH of
    its own had commands that saw another.) What the daemon sets for one of them only
    stays with that one."""

    def pane(self, slot, **env):
        config = tempfile.mkdtemp(prefix="mc-test-claude2-")
        d = tb.a_daemon(slot, env=dict({"CLAUDE_CONFIG_DIR": config, "MC_PANE_SAYS": "the pane's"}, **env))
        d.env = dict(d.env, MC_SHELL_SAYS="the shell's")
        d.note_branch = lambda: None
        return d, config

    def test_a_command_of_the_person_sees_what_the_panes_options_name(self):
        d, config = self.pane("r4q8a")
        d.spawn(None)
        self.assertEqual(shown(d, "MC_PANE_SAYS", "MC_SHELL_SAYS", "CLAUDE_CONFIG_DIR"), ["the pane's", "the shell's", config])
        # As Claude Code was started: the same three.
        self.assertEqual(shown(d, "MC_PANE_SAYS", "MC_SHELL_SAYS", "CLAUDE_CONFIG_DIR"),
                         [d.ran_in()[k] for k in ("MC_PANE_SAYS", "MC_SHELL_SAYS", "CLAUDE_CONFIG_DIR")])

    def test_it_runs_in_the_shell_the_panes_options_name(self):
        d, _ = self.pane("r4q8b", SHELL="/bin/sh")
        d.env = dict(d.env, SHELL="/no/such/shell")
        d.spawn(None)
        self.assertEqual(shown(d, "MC_PANE_SAYS"), ["the pane's"])

    def test_what_the_daemon_sets_for_claude_code_alone_is_not_the_commands(self):
        d, _ = self.pane("r4q8c")
        seen = {}
        launch = d.launch

        def started(argv, env):
            seen.update(env)
            return launch(argv, env)

        d.launch = started
        d.spawn(None)
        # Claude Code was told to say when a turn starts and ends, and to keep checkpoints…
        self.assertEqual((seen["CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS"], seen["CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING"]), ("1", "1"))
        # …a `claude` the person starts from the box is not; nor is it told how git is asked here.
        self.assertEqual(shown(d, "CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS", "CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING",
                               "GIT_TERMINAL_PROMPT", "GIT_NO_LAZY_FETCH"), ["-", "-", "-", "-"])
        self.assertFalse({"GIT_TERMINAL_PROMPT", "GIT_NO_LAZY_FETCH"} & set(seen))
        # And what the pane's options name is not written into the shell's environment,
        # which the daemon keeps: options that change (a restart) leave nothing behind.
        self.assertNotIn("MC_PANE_SAYS", d.env)

    def test_the_branch_is_asked_as_claude_codes_git_would_see_it(self):
        d, config = self.pane("r4q8d", GIT_TERMINAL_PROMPT="1")
        del d.note_branch
        asked = []
        real = subprocess.run

        def run(argv, **how):
            if "branch" in argv:
                asked.append(how.get("env") or {})
            return real(argv, **how)

        with mock.patch.object(bridge.subprocess, "run", run):
            d.note_branch()
        self.assertEqual(len(asked), 1)
        self.assertEqual([asked[0].get(k) for k in ("MC_PANE_SAYS", "MC_SHELL_SAYS", "CLAUDE_CONFIG_DIR")], ["the pane's", "the shell's", config])
        # Whatever the options say, git fetches nothing by itself here and asks nobody.
        self.assertEqual((asked[0]["GIT_TERMINAL_PROMPT"], asked[0]["GIT_NO_LAZY_FETCH"]), ("0", "1"))

    def test_the_branch_of_a_repository_the_panes_options_name(self):
        # (As Claude's own git sees it: a pane whose options name a repository.)
        apart = dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")
        repo = tempfile.mkdtemp(prefix="mc-test-git-")
        if subprocess.run(["git", "-C", repo, "init", "-q", "-b", "named-by-the-pane"], capture_output=True, env=apart).returncode != 0:
            self.skipTest("no git here (or one without init -b)")
        d, _ = self.pane("r4q8e", GIT_DIR=os.path.join(repo, ".git"))
        del d.note_branch
        d.note_branch()
        self.assertEqual([n["name"] for n in tb.notes(d, "branch")], ["named-by-the-pane"])


def prompt(n, text=None):
    return dict(tb.said_by("user", "u%d" % n, "a%d" % (n - 1) if n > 1 else None, text or "prompt %d" % n), cwd="/work", gitBranch="main")


def work(n, size):
    """What lies between two prompts of a long conversation: an answer, and a tool's
    result of `size` bytes (a user line too, and most of such a file)."""
    result = {"type": "user", "uuid": "t%d" % n, "parentUuid": "a%d" % n, "toolUseResult": {"stdout": "x" * size},
              "message": {"role": "user", "content": [{"tool_use_id": "toolu_%d" % n, "type": "tool_result", "content": "x" * size}]}}
    return [tb.said_by("assistant", "a%d" % n, "u%d" % n), result]


def long_talk(prompts=4, size=200 * 1024, compact=False):
    """A conversation of so many prompts, each followed by work of 2 * `size` bytes."""
    entries = []
    for n in range(1, prompts + 1):
        entries += [prompt(n)] + work(n, size)
    how = {"separators": (",", ":")} if compact else {}
    return b"".join(json.dumps(e, **how).encode() + b"\n" for e in entries)


class Reads:
    """bridge.py's `opened_read` (17S1: a conversation's file is opened by it, no longer
    by `open`), with what was read of each file through it counted (in bytes)."""

    def __init__(self):
        self.count = 0
        self.real = bridge.opened_read

    def __call__(self, path, mode="rb", *more, **how):
        f = self.real(path, mode, *more, **how)
        if "b" not in mode or "r" not in mode:
            return f
        reads = self

        class Counted:
            def __enter__(self):
                return self

            def __exit__(self, *exc):
                f.close()

            def __getattr__(self, name):
                return getattr(f, name)

            def __iter__(self):
                for raw in f:
                    reads.count += len(raw)
                    yield raw

            def read(self, *n):
                got = f.read(*n)
                reads.count += len(got)
                return got

            def readline(self, *n):
                got = f.readline(*n)
                reads.count += len(got)
                return got

        return Counted()


class EarlierConversations(unittest.TestCase):
    """The list of a folder's conversations says how many prompts each has. It counted
    those in a file's first 256 KB: "1 prompt" for a conversation of four. A file is
    counted to its end, and not read whole at every listing: what was counted is kept
    with the place it got to, a listing goes on from there, and reads so much of a
    file and no more. A count that has not reached the end says so."""

    def setUp(self):
        self.cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        self.n = 0

    def file(self, raw, name="talk"):
        folder = os.path.join(bridge.projects_root(), bridge.project_slug(self.cwd))
        os.makedirs(folder, exist_ok=True)
        path = os.path.join(folder, name + ".jsonl")
        with open(path, "wb") as f:
            f.write(raw)
        return path

    def listed(self, name="talk"):
        """One listing, as the pane asks for it: (what it says of that conversation, the bytes it read of the files)."""
        reads = Reads()
        with mock.patch.object(bridge, "opened_read", reads):
            got = t5.ran("sessions", "--cwd", self.cwd)["sessions"]
        return next(x for x in got if x["id"] == name), reads.count

    def test_every_prompt_of_a_long_conversation_is_counted(self):
        for compact in (False, True):  # (as Claude Code writes its lines, and as these tests write theirs)
            raw = long_talk(4, compact=compact)
            self.assertGreater(len(raw), 4 * 256 * 1024)
            self.file(raw, "talk%d" % compact)
            info, _ = self.listed("talk%d" % compact)
            self.assertEqual((info["turns"], info.get("more"), info["first"], info["cwd"], info["branch"]), (4, None, "prompt 1", "/work", "main"))

    def test_what_is_no_prompt_of_the_person_is_not_counted(self):
        noise = [prompt(9, "<local-command-stdout>ok</local-command-stdout>"), prompt(9, "Caveat: the messages below…"),
                 prompt(9, "[Request interrupted by user]"), dict(prompt(9, "a rule file"), isMeta=True), dict(prompt(9, "an agent's"), isSidechain=True),
                 {"type": "assistant", "uuid": "a", "message": {"role": "assistant", "content": [{"type": "text", "text": '"type":"user" is said here'}]}}]
        said = prompt(2, 'the words "type":"tool_result" and "toolUseResult": in a prompt')
        self.file(long_talk(1) + b"".join(json.dumps(e).encode() + b"\n" for e in noise + [said]) + long_talk(1))
        self.assertEqual(self.listed()[0]["turns"], 3)

    def test_a_listing_reads_so_much_of_a_file_and_the_next_goes_on(self):
        raw = long_talk(8)
        path = self.file(raw)
        with mock.patch.object(bridge, "COUNT_MOST", 1024 * 1024):
            first, read = self.listed()
            # Not at the end yet: it says so, and read about that much and the file's two ends.
            self.assertEqual((first["turns"], first["more"]), (3, True))
            self.assertLess(read, 1024 * 1024 + 2 * 200 * 1024 + 256 * 1024 + 192 * 1024 + 4096)
            second, _ = self.listed()
            self.assertEqual((second["turns"], second["more"]), (6, True))
            self.listed()
            last, read = self.listed()
            self.assertEqual((last["turns"], last.get("more")), (8, None))
            # Counted to its end: a listing reads the two ends, and nothing in between.
            self.assertLess(read, 256 * 1024 + 192 * 1024 + 4096)
        # The conversation goes on: only what is new is read.
        with open(path, "ab") as f:
            f.write(long_talk(2, size=1000))
        grown, read = self.listed()
        self.assertEqual((grown["turns"], grown.get("more")), (10, None))
        self.assertLess(read, 256 * 1024 + 192 * 1024 + 4096 + 2 * 2 * 1000 + 4096)
        # A line that is still being written is counted once it is whole.
        with open(path, "ab") as f:
            f.write(json.dumps(prompt(11)).encode()[:-10])
        self.assertEqual(self.listed()[0]["turns"], 10)
        with open(path, "ab") as f:
            f.write(json.dumps(prompt(11)).encode()[-10:] + b"\n")
        self.assertEqual(self.listed()[0]["turns"], 11)

    def test_all_the_files_of_a_listing_together_are_read_so_far_too(self):
        for name in ("one", "two", "three"):
            self.file(long_talk(4), name)
        with mock.patch.object(bridge, "COUNT_ALL", 2 * 1024 * 1024):
            reads = Reads()
            with mock.patch.object(bridge, "opened_read", reads):
                got = t5.ran("sessions", "--cwd", self.cwd)["sessions"]
            self.assertLess(reads.count, 2 * 1024 * 1024 + 2 * 200 * 1024 + 3 * (256 + 192) * 1024 + 4096)
            # One was counted to its end, one as far as the listing's share went; the
            # one that was not reached says what its beginning has. Both: there is more.
            self.assertEqual(sorted((x["turns"], x.get("more")) for x in got), [(1, True), (2, True), (4, None)])
            got = t5.ran("sessions", "--cwd", self.cwd)["sessions"]
            self.assertEqual([(x["turns"], x.get("more")) for x in got], [(4, None)] * 3)

    def test_a_file_written_anew_is_counted_from_its_start(self):
        self.file(long_talk(5))
        self.assertEqual(self.listed()[0]["turns"], 5)
        # Shorter than what was counted.
        self.file(long_talk(2))
        self.assertEqual(self.listed()[0]["turns"], 2)
        # As long or longer, with other lines where the count had got to.
        self.file(long_talk(1, size=3 * 200 * 1024))
        self.assertEqual(self.listed()[0]["turns"], 1)

    def test_what_was_counted_is_kept_for_the_files_that_are_there(self):
        self.file(long_talk(2), "stays")
        gone = self.file(long_talk(2), "goes")
        self.listed("stays")
        kept = os.path.join(bridge.STATE, "cache")
        mine = [n for n in os.listdir(kept) if n.startswith("prompts-")]
        held = [n for n in mine if "stays.jsonl" in (tb.bridge.read_json(os.path.join(kept, n), {}) or {})]
        self.assertEqual(len(held), 1)
        self.assertEqual(sorted(bridge.read_json(os.path.join(kept, held[0]))), ["goes.jsonl", "stays.jsonl"])
        os.unlink(gone)
        self.listed("stays")
        self.assertEqual(sorted(bridge.read_json(os.path.join(kept, held[0]))), ["stays.jsonl"])
        # A record that is broken counts for nothing: the files are counted again.
        with open(os.path.join(kept, held[0]), "w") as f:
            f.write('{"stays.jsonl": "what"')
        self.assertEqual(self.listed("stays")[0]["turns"], 2)
        with open(os.path.join(kept, held[0]), "w") as f:
            f.write('{"stays.jsonl": ["x", null]}')
        self.assertEqual(self.listed("stays")[0]["turns"], 2)


def hook(uuid, name, outcome="error", **more):
    event = name.split(":")[0]
    return dict({"type": "system", "subtype": "hook_response", "hook_id": "h-" + uuid, "hook_name": name, "hook_event": event, "output": "",
                 "stdout": "", "stderr": "it broke" if outcome != "success" else "", "exit_code": 0 if outcome == "success" else 2,
                 "outcome": outcome, "uuid": uuid, "session_id": "sess-" + uuid.split("@")[-1]}, **more)


FALLBACK = {"type": "system", "subtype": "model_fallback", "trigger": "overloaded", "original_model": "claude-x", "fallback_model": "claude-other",
            "content": "claude-x is overloaded. This turn uses claude-other.", "uuid": "n-fallback"}
STOP_HOOK = {"type": "system", "subtype": "stop_hook_summary", "hook_count": 1, "hook_infos": [{"command": "check.sh"}], "hook_errors": ["check.sh: no"],
             "prevented_continuation": True, "stop_reason": "the tests fail", "has_output": True, "level": "warning", "uuid": "n-stop"}
QUIET_STOP = dict(STOP_HOOK, hook_errors=[], prevented_continuation=False, uuid="n-stop-quiet")


def noted_course(slot, **opts):
    """Three turns with what only the log has of them: a hook that failed as the
    conversation started, another model for the second answer, a hook that failed
    after it, and a Stop hook that ended the third turn."""
    talk = t5.Course(slot, **opts)
    # (Each line of Claude Code names its conversation; here only the first needs to.)
    talk.says(dict(hook("n-start", "SessionStart:startup"), session_id=talk.session), hook("n-start-ok", "SessionStart:startup", "success"))
    talk.turn()
    talk.begins()
    talk.says(FALLBACK)
    talk.answers()
    talk.says(hook("n-post", "PostToolUse:Edit"), hook("n-post-ok", "PostToolUse:Edit", "success"))
    talk.ends()
    talk.begins()
    talk.answers()
    talk.says(STOP_HOOK, QUIET_STOP)
    talk.ends()
    return talk


def notes_of(lines):
    """The notes among a log's lines, each with the conversation's message before it."""
    out, last = [], None
    for e in lines:
        d = e["d"]
        if e["k"] == "h" or (e["k"] == "c" and d.get("type") in ("assistant", "user") and not d.get("parent_tool_use_id")):
            last = d.get("uuid")
        elif e["k"] == "c" and d.get("uuid", "").startswith("n-"):
            out.append((last, d["uuid"]))
    return out


# Each behind the message it was said after (the first before any message), and none of
# the two that had nothing to say.
NOTED = [(None, "n-start"), ("u2", "n-fallback"), ("a2", "n-post"), ("a3", "n-stop")]


class TheNotesThatOnlyTheLogHas(unittest.TestCase):
    """Another model answered a turn ("Model changed: …"), a hook failed, a Stop hook
    stopped Claude: Claude Code says so once, and a headless session's file has no word
    of it. The pane showed a warning row, which was gone when the log started over (at
    a turn's end once it is long, at a daemon's start, when Claude Code is started
    again). They are kept as the turns' ends are: each behind the message it came
    after."""

    def test_as_they_are_said_only_those_with_something_to_say_are_kept(self):
        talk = noted_course("r4q10s")
        said = [(uuid, d["uuid"]) for uuid, d, _ in talk.d.each if d.get("type") == "system"]
        self.assertEqual(said, NOTED)
        # (Kept each one, as a turn's end is: the last but one here.)
        each = [bridge.kept("c", d)[0] == bridge.EACH for d in (
            FALLBACK, STOP_HOOK, QUIET_STOP, hook("x", "Stop"), hook("x", "Stop", "success"),
            hook("x", "Stop", "cancelled", exit_code=None), dict(FALLBACK, subtype="model_refusal_fallback"),
            {"type": "system", "subtype": "status"}, {"type": "result"}, dict(FALLBACK, type="user"))]
        self.assertEqual(each, [True, True, False, True, False, True, True, False, True, False])

    def test_under_a_claude_code_that_runs_on_they_stand_where_they_were_said(self):
        talk = noted_course("r4q10a")
        before = talk.lines()
        self.assertEqual(notes_of(before)[:1] + notes_of(before)[2:], [NOTED[0], NOTED[1], ("a2", "n-post"), ("a2", "n-post-ok"), ("a3", "n-stop"), ("a3", "n-stop-quiet")])
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        after = talk.lines()
        self.assertEqual(notes_of(after), NOTED)
        # As they were said, with their times: a row says when.
        was = {e["d"]["uuid"]: (e["t"], e["d"]) for e in before if e["d"].get("uuid", "").startswith("n-")}
        self.assertEqual({e["d"]["uuid"]: (e["t"], e["d"]) for e in after if e["d"].get("uuid", "").startswith("n-")},
                         {uuid: was[uuid] for _, uuid in NOTED})
        # Among the conversation read back, before how the session stands.
        said = [t4.what(e) for e in after]
        self.assertLess(max(i for i, e in enumerate(after) if e["d"].get("uuid", "").startswith("n-")), said.index("b history_end"))
        # Once more, after another turn with a note: nothing twice, nothing lost.
        talk.begins()
        talk.says(dict(FALLBACK, uuid="n-again"))
        talk.answers()
        talk.ends()
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        self.assertEqual(notes_of(talk.lines()), NOTED + [("u4", "n-again")])

    def test_the_daemon_that_comes_next_reads_them_from_the_log_the_one_before_left(self):
        talk = noted_course("r4q10b")
        d = talk.again()
        self.assertEqual(notes_of(tb.log_of(d)), NOTED)
        # And the one after that, whose log had each as it was read back.
        d = talk.again()
        self.assertEqual(notes_of(tb.log_of(d)), NOTED)
        # A note of the Claude Code that runs now, before anything was said to it,
        # stands behind the conversation that was read back.
        talk.says(hook("n-start-2", "SessionStart:resume"))
        self.assertEqual([(uuid, x["uuid"]) for uuid, x, _ in d.each if x.get("type") == "system"][-1], ("a3", "n-start-2"))
        d = talk.again()
        self.assertEqual(notes_of(tb.log_of(d)), NOTED + [("a3", "n-start-2")])

    def test_a_claude_code_started_again_by_the_same_daemon_has_them_too(self):
        talk = noted_course("r4q10c")
        talk.claude.working = False  # (the stand-in was not told that its turns ended)
        self.assertEqual(talk.d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"], True)
        lines = talk.lines()
        marks = [i for i, e in enumerate(lines) if e["k"] == "b" and e["d"].get("type") == "reset"]
        self.assertEqual(notes_of(lines[marks[-1]:]), NOTED)

    def test_a_note_the_file_has_itself_is_there_once(self):
        # (A conversation held in a terminal has some of them in its file, under the
        # name the stream says them by.)
        talk = noted_course("r4q10d")
        kept = {"type": "system", "subtype": "stop_hook_summary", "uuid": "n-stop", "parentUuid": talk.tip, "sessionId": "s", "hookCount": 1,
                "hookErrors": ["check.sh: no"], "preventedContinuation": True, "stopReason": "the tests fail", "level": "warning"}
        talk.written(kept)
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        after = talk.lines()
        self.assertEqual([(e["k"], e["d"].get("subtype")) for e in after if e["d"].get("uuid") == "n-stop"], [("h", "stop_hook_summary")])
        self.assertEqual(notes_of(after), NOTED[:3])
        d = talk.again()
        self.assertEqual([e["k"] for e in tb.log_of(d) if e["d"].get("uuid") == "n-stop"], ["h"])

    def test_a_new_conversation_does_not_take_the_notes_of_the_one_before(self):
        talk = noted_course("r4q10e")
        d = talk.d
        talk.claude.working = False
        self.assertEqual(d.handle({"op": "restart", "resume": False, "reason": "clear"})["ok"], True)
        self.assertEqual(d.last_said, None)
        talk.claude = d.started[-1]
        tb.answer_to(d, talk.claude, "initialize", {"commands": [], "models": [], "session_state": "idle"})
        talk.session, talk.file, talk.tip = "sess-r4q10e-new", [], None  # (its messages are numbered on: u4, a4)
        talk.says(dict(hook("n-new", "SessionStart:clear"), session_id=talk.session))
        talk.turn()
        with t4.quiet():
            self.assertTrue(d.log_over())
        self.assertEqual(notes_of(talk.lines()), [(None, "n-new")])
        # The daemon that comes next reads a log that had both conversations.
        talk.says(hook("n-newer", "PostToolUse:Edit"))
        self.assertEqual(notes_of(tb.log_of(talk.again())), [(None, "n-new"), ("a4", "n-newer")])

    def test_the_daemon_that_comes_next_reads_a_log_that_had_two_conversations(self):
        talk = noted_course("r4q10g")
        d = talk.d
        talk.claude.working = False
        self.assertEqual(d.handle({"op": "restart", "resume": False, "reason": "clear"})["ok"], True)
        talk.claude = d.started[-1]
        talk.session, talk.file, talk.tip = "sess-r4q10g-new", [], None
        talk.says(dict(hook("n-new", "SessionStart:clear"), session_id=talk.session))
        talk.turn()
        talk.says(hook("n-newer", "PostToolUse:Edit"))
        self.assertEqual([(uuid, x["uuid"]) for uuid, x, _ in bridge.each_in(d.log.path) if x.get("type") == "system"],
                         NOTED + [(None, "n-new"), ("a4", "n-newer")])
        # Each conversation has its own. Back in the first (/resume), by the same daemon:
        talk.claude.working = False
        self.assertEqual(d.handle({"op": "restart", "resume": "sess-r4q10g"})["ok"], True)
        lines = talk.lines()
        marks = [i for i, e in enumerate(lines) if e["k"] == "b" and e["d"].get("type") == "reset"]
        self.assertEqual(notes_of(lines[marks[-1]:]), NOTED)
        # …and by the daemon that comes next, in either.
        talk.session = "sess-r4q10g-new"
        self.assertEqual(notes_of(tb.log_of(talk.again())), [(None, "n-new"), ("a4", "n-newer")])

    def test_a_note_of_before_the_messages_read_back_is_not_put_before_them(self):
        # (The file's last six hundred entries are read back: what was said before any
        # message is older than the oldest of them.)
        talk = noted_course("r4q10f")
        real = bridge.read_history
        with mock.patch.object(bridge, "read_history", lambda path, limit=600, leaf=None: real(path, 3, leaf)), t4.quiet():
            self.assertTrue(talk.d.log_over())
        after = talk.lines()
        self.assertEqual([e["d"].get("uuid") for e in after if e["k"] == "h"], ["history-cut", "a2", "u3", "a3"])
        self.assertEqual(notes_of(after), [("a2", "n-post"), ("a3", "n-stop")])


def called(uuid, parent, mid, tool):
    """An entry of Claude's message `mid` that calls a tool, as the session's file has it."""
    return {"type": "assistant", "uuid": uuid, "parentUuid": parent, "sessionId": "s",
            "message": {"id": mid, "role": "assistant", "content": [{"type": "tool_use", "id": tool, "name": "Bash", "input": {"command": tool}}]}}


def answered(uuid, parent, tool, text="ok"):
    return {"type": "user", "uuid": uuid, "parentUuid": parent, "sessionId": "s", "toolUseResult": {"stdout": text},
            "message": {"role": "user", "content": [{"tool_use_id": tool, "type": "tool_result", "content": text}]}}


def thought(uuid, parent, mid):
    return {"type": "assistant", "uuid": uuid, "parentUuid": parent, "sessionId": "s",
            "message": {"id": mid, "role": "assistant", "content": [{"type": "thinking", "thinking": "…"}]}}


def note_to_claude(uuid, parent):
    """What Claude Code keeps between two entries for Claude alone: it is in the chain, and no row."""
    return {"type": "attachment", "uuid": uuid, "parentUuid": parent, "sessionId": "s", "attachment": {"type": "total_tokens_reminder"}}


class CallsMadeSideBySide(unittest.TestCase):
    """Claude makes several calls in one message. The session's file hangs each answer on
    its own call, and what comes next on the answer written last: read back from the
    file's last entry by who follows whom, the other answers were on no path (a call
    read "interrupted" after every start of a daemon), and a call whose answer came
    first was not there at all. Seen with 2.1.328; the shapes below are that file's."""

    def read(self, entries, leaf=None):
        path = tb.transcript("sess-side-%d" % id(entries), tempfile.mkdtemp(prefix="mc-test-cwd-"), entries)
        return [e["uuid"] for e in bridge.read_history(path, leaf=leaf)[0]]

    def test_two_commands_that_ran_one_after_the_other(self):
        # (Each asked first: the second one's answer is the last written.)
        entries = [tb.said_by("user", "p1", None), note_to_claude("n1", "p1"), thought("t1", "n1", "m1"), called("c1", "t1", "m1", "toolu_c"),
                   called("c2", "c1", "m1", "toolu_d"), answered("r1", "c1", "toolu_c"), answered("r2", "c2", "toolu_d"), note_to_claude("n2", "r2"),
                   tb.said_by("assistant", "a1", "n2", "Files created.")]
        self.assertEqual(self.read(entries), ["p1", "t1", "c1", "c2", "r1", "r2", "a1"])

    def test_two_commands_that_ran_at_once_the_first_answering_last(self):
        entries = [tb.said_by("user", "p1", None), thought("t1", "p1", "m1"), called("c1", "t1", "m1", "toolu_a"), called("c2", "c1", "m1", "toolu_b"),
                   answered("r2", "c2", "toolu_b", "second"), answered("r1", "c1", "toolu_a", "first"), note_to_claude("n1", "r1"),
                   tb.said_by("assistant", "a1", "n1", "Both ran.")]
        self.assertEqual(self.read(entries), ["p1", "t1", "c1", "c2", "r2", "r1", "a1"])

    def test_three_calls_and_a_message_after_them_with_two_more(self):
        entries = [tb.said_by("user", "p1", None), called("c1", "p1", "m1", "toolu_1"), called("c2", "c1", "m1", "toolu_2"), called("c3", "c2", "m1", "toolu_3"),
                   answered("r3", "c3", "toolu_3"), answered("r1", "c1", "toolu_1"), answered("r2", "c2", "toolu_2"),
                   called("c4", "r2", "m2", "toolu_4"), called("c5", "c4", "m2", "toolu_5"), answered("r5", "c5", "toolu_5"), answered("r4", "c4", "toolu_4"),
                   tb.said_by("assistant", "a1", "r4", "Done.")]
        self.assertEqual(self.read(entries), ["p1", "c1", "c2", "c3", "r3", "r1", "r2", "c4", "c5", "r5", "r4", "a1"])
        # Cut where a rewind left it: what the file has behind that is no part of it.
        self.assertEqual(self.read(entries, leaf="r2"), ["p1", "c1", "c2", "c3", "r3", "r1", "r2"])

    def test_what_a_rewind_left_behind_stays_out(self):
        # A message taken back, with its answer and a call: each hangs on an entry of
        # the conversation, and none of them is an answer to a call of a message in it.
        entries = [tb.said_by("user", "p1", None), called("c1", "p1", "m1", "toolu_1"), answered("r1", "c1", "toolu_1"), tb.said_by("assistant", "a1", "r1"),
                   tb.said_by("user", "old", "a1", "taken back"), called("oc", "old", "m9", "toolu_9"), answered("or", "oc", "toolu_9"),
                   tb.said_by("user", "p2", "a1", "said instead"), tb.said_by("assistant", "a2", "p2")]
        self.assertEqual(self.read(entries), ["p1", "c1", "r1", "a1", "p2", "a2"])
        # Another try of the same message of Claude's (its own entries, another message's name).
        entries = [tb.said_by("user", "p1", None), called("x1", "p1", "m-first-try", "toolu_x"), called("c1", "p1", "m1", "toolu_1"),
                   answered("r1", "c1", "toolu_1"), tb.said_by("assistant", "a1", "r1")]
        self.assertEqual(self.read(entries), ["p1", "c1", "r1", "a1"])

    def test_entries_of_another_shape_are_read_without_a_failure(self):
        # (A message that is no object, content that is no list, an entry with no parent.
        # Claude Code's loader drops such rows and hangs what hung on them on the row
        # before: so does the read-back, since 7Q2. They were shown until then.)
        entries = [tb.said_by("user", "p1", None), {"type": "assistant", "uuid": "odd1", "parentUuid": "p1", "message": "words"},
                   {"type": "user", "uuid": "odd2", "parentUuid": "odd1", "message": {"role": "user", "content": {"type": "tool_result"}}},
                   {"type": "assistant", "uuid": "odd3", "parentUuid": "odd2", "message": {"id": 7, "content": None}},
                   {"type": "user", "uuid": "odd4", "parentUuid": "odd3"}, tb.said_by("assistant", "a1", "odd4")]
        self.assertEqual(self.read(entries), ["p1", "a1"])

    def test_a_conversation_read_back_has_every_call_answered(self):
        # As the daemon writes it for the pane: no call is left without its answer.
        talk = t5.Course("r4side")
        talk.turn()
        n = talk.begins()
        for e in (called("c1", "u%d" % n, "msg_s", "toolu_a"), called("c2", "c1", "msg_s", "toolu_b"), answered("r2", "c2", "toolu_b"), answered("r1", "c1", "toolu_a")):
            talk.says({"type": e["type"], "uuid": e["uuid"], "parent_tool_use_id": None, "message": e["message"]})
            talk.file.append(e)
        last = t4.entry("assistant", "a%d" % n, "r1", "Both ran.", id="msg_%d" % n, model="claude-x")
        talk.says({"type": "assistant", "uuid": last["uuid"], "parent_tool_use_id": None, "message": last["message"]})
        talk.written(last)
        talk.ends()
        d = talk.again()
        read = [e["d"] for e in tb.log_of(d) if e["k"] == "h"]
        calls = [b["id"] for e in read for b in e["message"]["content"] if isinstance(b, dict) and b.get("type") == "tool_use"]
        answers = [b["tool_use_id"] for e in read for b in e["message"]["content"] if isinstance(b, dict) and b.get("type") == "tool_result"]
        self.assertEqual((calls, answers), (["toolu_a", "toolu_b"], ["toolu_b", "toolu_a"]))


if __name__ == "__main__":
    unittest.main()
