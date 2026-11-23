"""Pass 7, the protocol lens and what the fixers before left: the daemon reads a session's
file as Claude Code's own loader does (7Q1-7Q4), the options of a start (7Q5, 7Q6), a
start asked of a slot whose daemon is ending or gone (7R4, 7C4b, 7D8), a replaced
process's stderr (7D10), the lists the pane needs whole (6P10), what a one-shot call
imports (7P4).

What Claude Code 2.1.328 does with each file here was asked of the program itself: started
as the daemon starts it, with `--resume-session-at <uuid>` and no message, it leaves with
"No message found with message.uuid of: …" exactly when its loader does not have the row
(the cases are named beside each test: A1 … R5).
Run: python3 -m unittest discover -s test -p 'test_chain12.py'
"""
import base64
import json
import os
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import uuid as uuids
from unittest import mock

import test_bridge as tb
from test_daemon11 import more, started_by_ensure, status_of
from test_daemon12 import Rewound, cut_of, kept
from test_rewind11 import ensure_beside, refuses_unknown, shown

bridge = tb.bridge


# ---------------------------------------------------------------------------------------------
# Session files as Claude Code 2.1.328 writes them: one line a row, no blanks, the keys in
# its order (a row begins with `parentUuid`, its `uuid` stands before its `timestamp`; a
# checkpoint and the other bookkeeping lines begin with `type`). The order matters: the
# daemon tells some lines by how they begin, and Claude Code's own loader does too. A row
# is named here by a short name; its uuid is made from the name.

SID = "11111111-2222-4333-8444-555555555555"
ROWS = {}  # uuid -> the name it was made from
ENDS = {"userType": "external", "entrypoint": "sdk-cli", "cwd": "/w", "sessionId": SID, "version": "2.1.328", "gitBranch": "main"}


def U(name):
    if name is None:
        return None
    made = str(uuids.uuid5(uuids.NAMESPACE_DNS, "chain12." + name))
    ROWS[made] = name
    return made


def named(rows):
    """Rows by the names they were made from, in the order given (a set: sorted)."""
    return [ROWS.get(row, row) for row in (sorted(rows, key=lambda row: ROWS.get(row, row)) if isinstance(rows, (set, frozenset)) else rows)]


def stamp(seconds):
    return "2026-11-20T07:%02d:%02d.%03dZ" % (int(seconds) // 60, int(seconds) % 60, int(round((seconds - int(seconds)) * 1000)))


def user(name, parent, text, at, **more_keys):
    row = {"parentUuid": U(parent), "isSidechain": False, "promptId": "p-" + name, "type": "user",
           "message": {"role": "user", "content": [{"type": "text", "text": text}]}}
    row.update(more_keys)
    row.update({"uuid": U(name), "timestamp": stamp(at), "permissionMode": "default", "promptSource": "sdk"})
    return dict(row, **ENDS)


def assistant(name, parent, text, at):
    row = {"parentUuid": U(parent), "isSidechain": False,
           "message": {"model": "claude-haiku-4-5-20251001", "id": "msg_" + name, "type": "message", "role": "assistant",
                       "content": [{"type": "text", "text": text}], "stop_reason": "end_turn", "usage": {"input_tokens": 3, "output_tokens": 5}},
           "requestId": "req_" + name, "type": "assistant", "uuid": U(name), "timestamp": stamp(at), "madeBy": "model"}
    return dict(row, **ENDS)


def attachment(name, parent, kind, at, **att):
    return dict({"parentUuid": U(parent), "isSidechain": False, "attachment": dict({"type": kind}, **att), "type": "attachment",
                 "uuid": U(name), "timestamp": stamp(at)}, **ENDS)


def boundary(name, logical, at, **meta):
    return dict({"parentUuid": None, "logicalParentUuid": U(logical), "isSidechain": False, "type": "system", "subtype": "compact_boundary",
                 "content": "Conversation compacted", "isMeta": False, "timestamp": stamp(at), "uuid": U(name), "level": "info",
                 "compactMetadata": dict({"trigger": "manual", "preTokens": 25379}, **meta)}, **ENDS)


def kept_rows(anchor, names, segment=True, listed=True):
    """What a boundary says of the rows its compaction kept: 2.1.328 writes both."""
    meta = {}
    if segment:
        meta["preservedSegment"] = {"headUuid": U(names[0]), "anchorUuid": U(anchor), "tailUuid": U(names[-1])}
    if listed:
        meta["preservedMessages"] = {"anchorUuid": U(anchor), "uuids": [U(n) for n in names], "allUuids": [U(n) for n in names]}
    return meta


def summary(name, parent, at):
    row = user(name, parent, "", at, isVisibleInTranscriptOnly=True, isCompactSummary=True)
    row["message"]["content"] = "This session is being continued from a previous conversation that ran out of context."
    return row


def progress(name, parent, at):
    """As 2.0.x wrote it: `parentUuid` first, its type far beyond the line's first sixty bytes."""
    return {"parentUuid": U(parent), "isSidechain": False, "userType": "external", "cwd": "/w", "sessionId": SID, "version": "2.0.60",
            "gitBranch": "main", "type": "progress", "data": {"type": "bash_progress", "output": "", "elapsedTimeSeconds": 2},
            "toolUseID": "bash-progress-0", "parentToolUseID": "toolu_01", "uuid": U(name), "timestamp": stamp(at)}


def checkpoint(leaf, **more_keys):
    return dict({"type": "last-prompt", "lastPrompt": "said", "leafUuid": U(leaf)}, **more_keys, sessionId=SID)


def talk(turns, parent=None):
    """So many turns, a second apart: u1, a1, u2, a2 …"""
    rows = []
    for n in range(1, turns + 1):
        rows += [user("u%d" % n, parent, "message %d" % n, 2 * n), assistant("a%d" % n, "u%d" % n, "answer %d" % n, 2 * n + 1)]
        parent = "a%d" % n
    return rows


def written(rows, path=None, tail=b""):
    path = path or os.path.join(tempfile.mkdtemp(prefix="mc-test-chain-"), SID + ".jsonl")
    with open(path, "wb") as f:
        for row in rows:
            f.write(json.dumps(row, separators=(",", ":"), ensure_ascii=False).encode() + b"\n")
        f.write(tail)
    return path


def has(path, *names):
    """Of the rows named, those Claude Code has by the daemon's reading of the file."""
    got = set(bridge.picked(path))
    return [name for name in names if U(name) in got]


def read_back(path, leaf=None):
    """The messages the pane is shown of the file, by their rows' names."""
    return named(e["uuid"] for e in bridge.read_history(path, leaf=U(leaf))[0] if e["type"] in ("user", "assistant"))


def before(path, name):
    parent = bridge.parent_of(path, U(name))
    return ROWS.get(parent, parent)


def a_pane_on(slot, rows):
    """A daemon on a conversation whose file holds these rows, its Claude Code started;
    the stand-ins leave as Claude Code does when told to end the conversation at a row
    the file's reading here says it does not have (see refuses_unknown)."""
    cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
    folder = os.path.join(bridge.projects_root(), bridge.project_slug(cwd))
    os.makedirs(folder, exist_ok=True)
    path = written(rows, os.path.join(folder, SID + "-" + slot + ".jsonl"))
    d = tb.a_daemon(slot, cwd=cwd, resume=SID + "-" + slot)
    d.spawn(d.session_id)
    return d, path


class TheModeAStartIsGiven(unittest.TestCase):
    """7Q5: "Bypass permissions" chosen in a pane is not kept for the next daemon. The
    pane's own mode went with it: a pane opened with plan started in Claude Code's
    default mode once bypass had been chosen in it."""

    def test_a_kept_bypass_gives_way_to_the_mode_the_pane_was_opened_with(self):
        kept = {"session_id": "S", "opts": {"mode": "bypassPermissions", "model": "a"}}
        self.assertEqual(bridge.start_opts(kept, {"mode": "plan"}), {"mode": "plan", "model": "a"})
        self.assertEqual(bridge.start_opts(kept, {"mode": "acceptEdits"})["mode"], "acceptEdits")
        # (A slot with no conversation yet: the same.)
        self.assertEqual(bridge.start_opts({"opts": {"mode": "bypassPermissions"}}, {"mode": "plan"}), {"mode": "plan"})

    def test_with_no_mode_named_by_the_pane_there_is_none(self):
        kept = {"session_id": "S", "opts": {"mode": "bypassPermissions", "model": "a"}}
        self.assertEqual(bridge.start_opts(kept, {}), {"model": "a"})
        self.assertEqual(bridge.start_opts(kept, {"mode": ""}), {"model": "a"})

    def test_a_pane_that_asks_for_bypass_gets_it_and_any_other_kept_mode_stays(self):
        kept = {"session_id": "S", "opts": {"mode": "bypassPermissions"}}
        self.assertEqual(bridge.start_opts(kept, {"mode": "bypassPermissions"}), {"mode": "bypassPermissions"})
        self.assertEqual(bridge.start_opts({"session_id": "S", "opts": {"mode": "acceptEdits"}}, {"mode": "plan"}), {"mode": "acceptEdits"})


class WhatATerminalIsStartedWith(Rewound):
    """7Q6: /terminal is refused while the slot keeps a cut (a terminal's Claude Code
    takes none). It was refused on any cut the slot's file kept, also one the next
    start would take out: after a "!" line behind "Go back", or once the conversation
    went on somewhere else. `status` says what a start is given (`start`): without a
    cut that no longer holds, by the rule a start goes by."""

    def test_a_cut_that_holds_is_said_and_one_that_does_not_is_left_out(self):
        d = self.rewound("c12q6a")
        # (A daemon that lives says its own options: the cut it holds.)
        self.assertEqual((status_of("c12q6a")["alive"], status_of("c12q6a")["start"].get("at")), (True, "a1"))
        d.handle({"op": "stop", "wait": True})
        d.lock.close()
        status = status_of("c12q6a")
        self.assertEqual((status["alive"], status["start"].get("at"), status["start"].get("at_end")), (False, "a1", "a2"))
        # A "!" line behind the "Go back": the file ends elsewhere, and a start would pick it up whole.
        more(self.path, tb.said_by("user", "b1", "a1", "<bash-input>ls</bash-input>"))
        status = status_of("c12q6a")
        self.assertEqual((status["meta"]["opts"].get("at"), "at" in status["start"], "at_end" in status["start"]), ("a1", False, False))
        # The next daemon is still given the cut: its start takes it out, and says so where the conversation went on.
        self.assertEqual(started_by_ensure("c12q6a", d.cwd).get("at"), "a1")

    def test_so_is_one_whose_entry_claude_code_no_longer_has_and_a_living_daemon_s(self):
        d = self.rewound("c12q6b")
        more(self.path, tb.said_by("user", "b1", "a1", "<bash-input>ls</bash-input>"))
        self.assertEqual((status_of("c12q6b")["alive"], "at" in status_of("c12q6b")["start"]), (True, False))
        d.handle({"op": "stop", "wait": True})
        d.lock.close()
        # (Compacted since, by a Claude Code that left no mark of where the file ended.)
        meta = bridge.read_json(os.path.join(d.dir, "meta.json"))
        del meta["opts"]["at_end"]
        bridge.write_json(os.path.join(d.dir, "meta.json"), meta)
        self.assertEqual(status_of("c12q6b")["start"].get("at"), "a1")
        more(self.path, {"type": "system", "subtype": "compact_boundary", "uuid": "cb", "parentUuid": None, "logicalParentUuid": "b1"},
             tb.said_by("user", "sum", "cb", "summary"))
        self.assertNotIn("at", status_of("c12q6b")["start"])

    def test_a_cut_of_a_conversation_whose_file_is_not_found_is_said_as_it_is_kept(self):
        d = self.rewound("c12q6c")
        d.handle({"op": "stop", "wait": True})
        d.lock.close()
        os.rename(self.path, self.path + ".away")
        self.assertEqual(status_of("c12q6c")["start"].get("at"), "a1")


class AStartAskedOfASlotWhoseDaemonIsGone(unittest.TestCase):
    """7R4: of two askings beside each other, the first met the daemon as it was put to
    sleep, waited for its end and answered that it is gone. The second, four seconds
    later, found no daemon and answered how to start one; the pane takes a start from
    either, and started Claude Code on a conversation that had just been put to sleep.
    A daemon writes that it is ending into the slot's state: asked plainly, `ensure`
    answers what the first asking answered while that word stands."""

    def left_by(self, slot, log=True, **left):
        folder = bridge.slot_dir(slot)
        os.makedirs(folder, exist_ok=True)
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        bridge.write_json(os.path.join(folder, "meta.json"), dict({"state": "stopped", "session_id": "S", "pid": 4242, "cwd": cwd}, **left))
        if log:
            with open(os.path.join(folder, "events.jsonl"), "w") as f:
                f.write(json.dumps({"s": 1, "t": 1, "k": "b", "d": {"type": "bridge_exit"}}) + "\n")
        return cwd

    def test_asked_plainly_after_a_daemon_that_ended_by_itself_nothing_is_started(self):
        cwd = self.left_by("c12r4a", stopping=True)
        self.assertEqual(tb.said(bridge.cmd_ensure, "c12r4a", {"cwd": cwd}), {"started": False, "gone": True})
        # (Gone for a terminal: the same, also once its log was tidied away.)
        cwd = self.left_by("c12r4b", log=False, stopping=True, handed_off="terminal")
        self.assertEqual(tb.said(bridge.cmd_ensure, "c12r4b", {"cwd": cwd}), {"started": False, "gone": True})

    def test_the_persons_own_word_starts_it_and_so_does_whoever_follows_a_daemon_that_ended_for_another(self):
        for n, (left, how) in enumerate((({"stopping": True}, {"wake": True}), ({"stopping": True}, {"wake": True, "fresh": True}),
                                         ({"stopping": True, "replaced": True}, {}))):
            cwd = self.left_by("c12r4c%d" % n, **left)
            reply = tb.said(bridge.cmd_ensure, "c12r4c%d" % n, dict({"cwd": cwd}, **how))
            self.assertEqual((reply.get("name"), "serve" in reply["start"]["argv"]), ("mc-c12r4c%d" % n, True), (left, how))

    def test_so_does_a_slot_whose_daemon_said_nothing_of_its_end_or_left_no_log(self):
        # (It was killed, or its machine went down: the conversation was not put to sleep.
        # Or the slot has no conversation yet: a pane that opens on it starts one.)
        for n, (left, log) in enumerate((({}, True), ({"stopping": True}, False), ({"stopping": True, "session_id": None}, True))):
            cwd = self.left_by("c12r4d%d" % n, log, **left)
            self.assertIn("start", tb.said(bridge.cmd_ensure, "c12r4d%d" % n, {"cwd": cwd}), (left, log))
        self.assertIn("start", tb.said(bridge.cmd_ensure, "c12r4e", {"cwd": tempfile.mkdtemp(prefix="mc-test-cwd-")}))


class ADaemonTakenForHung(unittest.TestCase):
    """7D8: a daemon that gives no answer, rests and wrote nothing for a while is told to
    end, and half a second later the next one's start was answered, gone or not. One
    that was still there held the slot: the pane's start met its name taken by a daemon
    that lives, and took that for the start it had asked for."""

    RESTS = {"state": "idle", "session_id": "S", "pid": 4242, "file": os.path.abspath(bridge.__file__)}

    def asked(self, slot, ends_after):
        with mock.patch.object(bridge, "wrote_lately", lambda slot, within=bridge.QUIET_S: False):
            return ensure_beside(slot, dict(self.RESTS), ends_after=ends_after, silent=True)

    def test_its_end_is_waited_for_before_the_next_is_started(self):
        # (Looked at every tenth of a second: gone after twelve seconds.)
        reply, _told, signals, looks = self.asked("c12d8a", 120)
        self.assertEqual((reply.get("name"), "serve" in reply["start"]["argv"], signals, looks > 120),
                         ("mc-c12d8a", True, [(4242, signal.SIGTERM)], True))

    def test_while_it_is_still_there_no_start_is_answered(self):
        reply, _told, signals, _looks = self.asked("c12d8b", None)
        self.assertEqual((reply, signals), ({"started": False, "ending": True, "meta": self.RESTS}, [(4242, signal.SIGTERM)]))


class ADaemonStartedForACommand(unittest.TestCase):
    """7C4b: /resume of another conversation, /fork and "Go back", asked of a conversation
    that sleeps, started Claude Code twice: the daemon that was started for the command
    started it on the slot's conversation (its history read back, whoever else had it
    open stopped), and the command ended that one for its own. `ensure --hold` starts a
    daemon that leaves the start to the command."""

    def held(self, slot, rows=2):
        """A slot with a conversation, asleep, and the daemon `ensure --wake --hold` starts for it, running."""
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        sid = "sess-%s-%d" % (slot, os.getpid())
        self.path = tb.transcript(sid, cwd, [tb.said_by("user", "u1", None, "first"), tb.said_by("assistant", "a1", "u1", "one"),
                                             tb.said_by("user", "u2", "a1", "second"), tb.said_by("assistant", "a2", "u2", "two")])
        os.makedirs(bridge.slot_dir(slot), exist_ok=True)
        bridge.write_json(os.path.join(bridge.slot_dir(slot), "meta.json"), {"session_id": sid, "cwd": cwd, "stopping": True, "opts": {"cwd": cwd, "resume": sid}})
        argv = tb.said(bridge.cmd_ensure, slot, {"cwd": cwd, "wake": True, "hold": True})["start"]["argv"]
        opts = json.loads(base64.b64decode(argv[argv.index("--opts") + 1]))
        self.assertEqual((opts.get("hold"), opts.get("resume")), (True, sid))
        d = tb.a_daemon(slot, **opts)
        thread = threading.Thread(target=d.run)
        thread.start()

        def stop():
            d.stopping = True
            d.ending.set()
            thread.join(20)

        self.addCleanup(stop)
        self.assertTrue(tb.until(lambda: os.path.exists(os.path.join(d.dir, "sock"))))
        return d, sid

    def spawns(self, d):
        return [(note["resume"], tb.flag(note["argv"], "--resume-session-at"), "--fork-session" in note["argv"]) for note in tb.notes(d, "spawn")]

    def test_it_starts_no_claude_code_and_the_command_that_follows_starts_it_once(self):
        # /fork: a copy of the slot's conversation. "Go back": that conversation, cut. /resume: another one of the folder.
        for n, (cmd, started) in enumerate((({"op": "restart", "resume": True, "fork": True, "reason": "fork"}, ("", None, True)),
                                            ({"op": "rewind", "uuid": "u2", "conversation": True}, ("", "a1", False)),
                                            ({"op": "restart", "resume": "-other", "reason": "resume"}, ("-other", None, False)))):
            d, sid = self.held("c12c4b%d" % n)
            tb.transcript(sid + "-other", d.cwd, [tb.said_by("user", "o1", None, "another conversation")])
            if isinstance(cmd.get("resume"), str):
                cmd = dict(cmd, resume=sid + cmd["resume"])
            time.sleep(0.1)
            self.assertEqual((self.spawns(d), d.started, "hold" in d.opts, "hold" in bridge.read_json(os.path.join(d.dir, "meta.json"))["opts"]), ([], [], False, False))
            self.assertTrue(bridge.talk(d.slot, cmd, timeout=10)["ok"], cmd)
            self.assertEqual(self.spawns(d), [(sid + started[0],) + started[1:]], cmd)
            time.sleep(0.1)
            self.assertEqual(len(d.started), 1)

    def test_where_no_command_comes_it_starts_the_conversation_itself(self):
        with mock.patch.object(bridge, "HOLD_S", 0.2):
            d, sid = self.held("c12c4c")
            self.assertEqual(self.spawns(d), [])
            self.assertTrue(tb.until(lambda: self.spawns(d) == [(sid, None, False)]))
        self.assertEqual(shown(d), ["first", "one", "second", "two"])

    def test_a_daemon_started_without_the_word_starts_claude_code_as_ever(self):
        self.assertNotIn("hold", started_by_ensure("c12c4d", tempfile.mkdtemp(prefix="mc-test-cwd-")))


class WhatAOneShotCommandImports(unittest.TestCase):
    """7P4: the pane runs a short command at every look (`status`, `ensure`, a sheet's
    question), and each pays for loading the helper. A third of that was six modules of
    python's that such a command never uses (mimetypes, calendar, shutil, hashlib,
    socket, subprocess: 23 ms of 44 on this machine)."""

    LATER = ("mimetypes", "calendar", "shutil", "hashlib", "socket", "subprocess")
    ASKED = ("import sys, json\nsys.path.append(sys.argv[1])\nimport bridge\nsys.argv = ['bridge.py'] + sys.argv[2:]\nbridge.main()\n"
             "print(json.dumps(sorted(set(sys.argv[0:0] + %r) & set(sys.modules))))\n" % (list(LATER),))

    def asked(self, *argv):
        """A short command in a python of its own, as the pane runs one: what it printed,
        and which of those modules it had loaded by its end."""
        state = tempfile.mkdtemp(prefix="mc-test-state-")
        done = subprocess.run([sys.executable, "-I", "-B", "-c", self.ASKED, tb.MOD] + list(argv), capture_output=True, timeout=60,
                              env=dict(os.environ, XDG_STATE_HOME=state))
        self.assertEqual(done.returncode, 0, done.stderr)
        said, loaded = done.stdout.decode().strip().split("\n")
        return json.loads(said), json.loads(loaded)

    def test_a_status_and_a_start_asked_of_a_slot_load_none_of_them(self):
        self.assertEqual(self.asked("status", "nobody"), ({"alive": False, "meta": None, "log": False, "start": {}}, []))
        said, loaded = self.asked("ensure", "nobody", "--cwd", tempfile.mkdtemp(prefix="mc-test-cwd-"))
        self.assertEqual((said["name"], loaded), ("mc-nobody", []))

    def test_each_is_there_once_something_of_it_is_used_and_can_be_stood_in_for(self):
        import calendar
        import hashlib
        self.assertEqual(bridge.when_ms("2026-11-20T07:34:43.122Z"), 1795160083122)
        self.assertIs(bridge.calendar, calendar)
        self.assertEqual(bridge.hashlib.sha1(b"x").hexdigest(), hashlib.sha1(b"x").hexdigest())
        # A stand-in put where one of its functions is (as the tests do) is what the daemon calls.
        with mock.patch.object(bridge.shutil, "which", lambda name, path=None: "/stand/in/claude"):
            self.assertEqual(bridge.shutil.which("claude"), "/stand/in/claude")
        self.assertNotEqual(bridge.shutil.which("sh"), "/stand/in/claude")


class ListsThePaneNeedsWhole(unittest.TestCase):
    """6P10: a line of the log over a megabyte has its long lists cut to their ends. So had
    Claude Code's answer to `initialize`: of 3,000 commands the "/" list got the first
    and the last 200, and a string between them where it reads a command."""

    def commands(self, count):
        return [{"name": "skill-%04d" % n, "description": "what the skill does, " + "in some words " * 25, "argumentHint": ""} for n in range(count)]

    def test_the_commands_claude_code_answers_initialize_with_are_all_there(self):
        d, _claude = tb.running("c12p10a")
        answer = {"type": "control_response", "response": {"subtype": "success", "request_id": "r1", "response": {
            "commands": self.commands(3000), "models": [{"value": "default"}], "agents": [{"name": "a%d" % n} for n in range(900)]}}}
        line = d.log.line("c", answer)
        self.assertGreater(len(line), bridge.LINE_MOST)
        said = json.loads(line)["d"]["response"]["response"]
        self.assertEqual(([c["name"] for c in said["commands"]], len(said["agents"])), (["skill-%04d" % n for n in range(3000)], 900))

    def test_so_are_the_lists_a_claude_code_says_of_itself_as_it_starts_and_when_its_commands_change(self):
        d, _claude = tb.running("c12p10b")
        names = ["a-command-with-a-long-name-%05d-%s" % (n, "x" * 40) for n in range(20000)]
        for said in ({"type": "system", "subtype": "init", "slash_commands": names, "tools": names[:500], "skills": names[:900]},
                     {"type": "system", "subtype": "commands_changed", "commands": self.commands(3000)}):
            line = d.log.line("c", said)
            self.assertGreater(len(line), bridge.LINE_MOST)
            self.assertEqual(json.loads(line)["d"], said)

    def test_any_other_line_is_cut_as_it_was(self):
        d, _claude = tb.running("c12p10c")
        # A tool's answer with a list of the same name, and an answer of Claude Code's that has no commands.
        for said in ({"type": "user", "tool_use_result": {"commands": self.commands(3000)}},
                     {"type": "control_response", "response": {"subtype": "success", "request_id": "r2", "response": {"files": self.commands(3000)}}}):
            line = d.log.line("c", said)
            self.assertLess(len(line), bridge.LINE_MOST)
            self.assertIn("items cut", line.decode())


class WhatAReplacedClaudeCodeStillSaysOfAnError(Rewound):
    """7D10: the thread that reads a Claude Code's stderr took every line, whichever
    process said it (as the one for its output did before 7D's `unheard`). A late "No
    message found…" of the one before named the entry the next one is cut at: the daemon
    took that entry for refused, and the next start for a conversation it cannot cut."""

    def test_it_is_not_the_next_one_s_word(self):
        d = self.two_turns("c12d10")
        old = d.started[-1]
        # Ended, its output and its stderr stay open: something it started still holds them.
        old.end = lambda code: old.done.set() if old.code is not None else (setattr(old, "code", code), old.done.set())
        with mock.patch.object(bridge, "LAST_WORDS_S", 0.05):
            self.assertEqual(d.handle({"op": "rewind", "uuid": "u2", "conversation": True}), {"ok": True, "text": "second"})
        self.assertEqual((cut_of(d), kept(d)), ((self.sid, "a1", False), ("a1", "a2")))
        lines = len(tb.log_of(d))
        os.write(old.err, b"No message found with message.uuid of: a1\nsome last word of a hook\n")
        os.close(old.err)
        os.close(old.mouth)
        self.assertTrue(tb.until(lambda: threading.active_count() <= self.threads + 2))
        time.sleep(0.05)
        self.assertEqual((d.not_found, tb.log_of(d)[lines:], d.read_from(self.path)), (None, [], "a1"))
        # The one that runs is heard as ever: what it says of an error is noted.
        os.write(d.started[-1].err, b"a warning of the one that runs\n")
        self.assertTrue(tb.until(lambda: [n["text"] for n in tb.notes(d, "stderr")] == ["a warning of the one that runs"]))

    def setUp(self):
        self.threads = threading.active_count()


class WhatACompactionKept(unittest.TestCase):
    """7Q1: the rows a compaction kept were taken for gone. Claude Code hangs them in
    behind the summary (ref/protocol/system.compact_boundary.txt, `preserved_segment`:
    "Loaders splice the preserved segment at anchor_uuid … so resume includes preserved
    content"; `preserved_messages`: "readers look up each UUID directly and relink
    uuids[i] to uuids[i-1] (uuids[0] to anchor_uuid)"; the binary's `lsr`, which also
    hangs what the file has on the anchor on the last kept row). 2.1.328's own /compact
    writes both keys (seen in a session's file of 2026-11-20: it kept Claude's last
    message, a thinking row and a text row)."""

    def compacted(self, **how):
        """Three turns, of which the compaction kept the last two; then a fourth."""
        meta = {} if how.get("plain") else kept_rows("sum", how.get("names") or ["u2", "a2", "u3", "a3"],
                                                    segment=how.get("segment", True), listed=how.get("listed", True))
        return talk(3) + [boundary("cb", "a3", 8, **meta), summary("sum", "cb", 9),
                          user("u4", "sum", "message 4", 10), assistant("a4", "u4", "answer 4", 11)]

    ALL = ("u1", "a1", "u2", "a2", "u3", "a3", "cb", "sum", "u4", "a4")

    def test_claude_code_has_the_kept_rows_and_nothing_else_from_before(self):
        # Claude Code (cases A1, A2, A3): cb, sum, the kept rows, and what came after.
        for how in ({}, {"listed": False}, {"segment": False}):
            self.assertEqual(has(written(self.compacted(**how)), *self.ALL), ["u2", "a2", "u3", "a3", "cb", "sum", "u4", "a4"], how)

    def test_a_plain_compaction_keeps_none_and_neither_does_a_list_that_names_a_row_the_file_lacks(self):
        # Claude Code (A4, A5): cb, sum, u4, a4. ("tengu_relink_walk_broken": no row is hung in.)
        self.assertEqual(has(written(self.compacted(plain=True)), *self.ALL), ["cb", "sum", "u4", "a4"])
        self.assertEqual(has(written(self.compacted(names=["u2", "a2", "lost", "a3"], segment=False)), *self.ALL), ["cb", "sum", "u4", "a4"])
        # (A segment whose rows do not hang on one another from the last back to the first: the same.)
        self.assertEqual(has(written(self.compacted(names=["u1", "a3"], listed=False)[1:]), *self.ALL), ["cb", "sum", "u4", "a4"])

    def test_the_entry_before_a_message_is_the_one_claude_code_hangs_it_on(self):
        path = written(self.compacted())
        # A kept message: the kept row before it. The first kept row: the anchor.
        self.assertEqual([before(path, name) for name in ("u3", "a2", "u2")], ["a2", "u2", "sum"])
        # The message after the compaction hangs on the summary in the file, and on the
        # last kept row in Claude Code: ended at the summary, the conversation has lost
        # what was kept (case R4: with a checkpoint at the summary Claude Code has no kept row).
        self.assertEqual(before(path, "u4"), "a3")
        # A message from before the kept rows: what the file names, which Claude Code does not have.
        self.assertEqual((before(path, "u1"), before(path, "a1")), (None, "u1"))
        # With nothing kept, the summary is what stands before it.
        self.assertEqual(before(written(self.compacted(plain=True)), "u4"), "sum")

    def test_what_2_1_328_writes_at_a_compact_command(self):
        # As in the file of a live conversation: Claude's last message kept (its thinking
        # and its text, not the person's message before them), the command's rows hung
        # on the summary, each message on a note Claude Code made.
        rows = talk(1) + [attachment("n1", "a1", "prompt_snapshot", 4), checkpoint("n1"),
                          user("u2", "n1", "message 2", 5), attachment("n2", "u2", "total_tokens_reminder", 5),
                          assistant("t2", "n2", "thinking", 6), assistant("a2", "t2", "answer 2", 6.1), checkpoint("a2"),
                          boundary("cb", "a2", 9, **kept_rows("sum", ["t2", "a2"])), summary("sum", "cb", 9),
                          user("c1", "sum", "<local-command-caveat>…</local-command-caveat>", 7, isMeta=True),
                          user("c2", "c1", "<command-name>/compact</command-name>", 7), user("c3", "c2", "<local-command-stdout>Compacted </local-command-stdout>", 9.1),
                          attachment("n3", "c3", "model", 9.2), checkpoint("n3"),
                          user("u3", "n3", "message 3", 20), assistant("a3", "u3", "answer 3", 21), attachment("n4", "a3", "prompt_snapshot", 22), checkpoint("n4")]
        path = written(rows)
        # (Asked of Claude Code with the live file: it has the two kept rows, and not n1 or u2.)
        self.assertEqual(has(path, "u1", "a1", "n1", "u2", "n2", "t2", "a2", "cb", "sum", "c1", "n3", "u3", "n4"), ["t2", "a2", "cb", "sum", "c1", "n3", "u3", "n4"])
        self.assertEqual((before(path, "u3"), before(path, "c1"), before(path, "u2")), ("n3", "a2", "n1"))
        self.assertEqual(bridge.ends_at(path), U("n4"))
        # The pane's read-back is as it was said, all of it.
        self.assertEqual(read_back(path), ["u1", "a1", "u2", "t2", "a2", "sum", "c1", "c2", "c3", "u3", "a3"])

    def test_go_back_to_a_kept_message_and_to_the_one_after_the_compaction(self):
        for n, (to, at) in enumerate((("u3", "a2"), ("u2", "sum"), ("u4", "a3"))):
            d, path = a_pane_on("c12q1a%d" % n, self.compacted())
            refuses_unknown(d, lambda uuid: bridge.picked_up(path, uuid) and (uuid, to) != (U("sum"), "u4"))
            self.assertEqual(d.handle({"op": "rewind", "dry": True, "uuids": [U(name) for name in ("u1", "u2", "u3", "u4")]})["kept"],
                             {U("u1"): True, U("u2"): True, U("u3"): True, U("u4"): True})
            self.assertEqual(d.handle({"op": "rewind", "uuid": U(to), "conversation": True}), {"ok": True, "text": "message %s" % to[1]})
            self.assertEqual((cut_of(d), d.read_from(path), tb.notes(d, "error")), ((d.session_id, U(at), False), U(at), []), to)

    def test_what_went_with_the_compaction_cannot_be_gone_back_to(self):
        d, path = a_pane_on("c12q1b", talk(4)[:6] + self.compacted()[6:])
        self.assertEqual(d.handle({"op": "rewind", "dry": True, "uuids": [U("u1"), U("u2")]})["kept"], {U("u1"): True, U("u2"): True})
        d, path = a_pane_on("c12q1c", self.compacted(names=["u3", "a3"]))
        # (u1 is the first of all: before it a new conversation begins.)
        self.assertEqual(d.handle({"op": "rewind", "dry": True, "uuids": [U("u1"), U("u2"), U("u3")]})["kept"], {U("u1"): True, U("u2"): False, U("u3"): True})
        self.assertEqual(d.handle({"op": "rewind", "uuid": U("u2"), "conversation": True}), {"ok": False, "error": bridge.NOT_KEPT})


class LinesClaudeCodeDrops(unittest.TestCase):
    """7Q2: a `progress` line (files of older Claude Code versions) counted as an entry
    Claude Code has. Its loader drops such lines and hangs what hung on them on the row
    before (the binary's `cen`: `if(oCe(Tr)){…oi.set(Tr.uuid,…parent)…return}` and
    `Tr.parentUuid=oi.get(Tr.parentUuid)`; `oCe`: type "progress" with a uuid). "Go
    back" named the progress line to Claude Code, which left with 1. The other lines it
    takes specially, from the same function: a message of the person's or Claude's that
    is damaged is dropped the same way (`Pi.admit`, `Q7t`); a line of any type but
    user, assistant, attachment, system is no row at all."""

    def with_progress(self, *lines):
        return talk(1) + list(lines) + [user("u2", ROWS[lines[-1]["uuid"]], "message 2", 6), assistant("a2", "u2", "answer 2", 7),
                                        user("u3", "a2", "message 3", 8), assistant("a3", "u3", "answer 3", 9)]

    def test_a_progress_line_is_no_entry_and_what_hangs_on_it_hangs_on_the_row_before(self):
        first = {"type": "progress", "uuid": U("p1"), "parentUuid": U("a1"), "data": {"type": "bash_progress"}}
        for rows in (self.with_progress(progress("p1", "a1", 4)),  # case D1: the key order of 2.0.x
                     self.with_progress(progress("p1", "a1", 4), progress("p2", "p1", 5)),  # D2
                     self.with_progress(first)):  # D3: its type first, as no Claude Code wrote it
            path = written(rows)
            # Claude Code: u1, a1, u2, a2, u3, a3, and neither p1 nor p2.
            self.assertEqual(has(path, "u1", "a1", "p1", "p2", "u2", "a2", "u3", "a3"), ["u1", "a1", "u2", "a2", "u3", "a3"])
            self.assertEqual((before(path, "u2"), read_back(path)), ("a1", ["u1", "a1", "u2", "a2", "u3", "a3"]))

    def test_a_file_does_not_end_in_one(self):
        # (D4. As 2.0.x wrote it the line is not known by how it begins.)
        path = written(talk(2) + [progress("p1", "a2", 9)])
        self.assertEqual((bridge.ends_at(path), has(path, "a2", "p1")), (U("a2"), ["a2"]))

    def test_go_back_names_the_row_before_the_progress_line(self):
        d, path = a_pane_on("c12q2a", self.with_progress(progress("p1", "a1", 4)))
        refuses_unknown(d, lambda uuid: uuid != U("p1"))
        self.assertEqual(d.handle({"op": "rewind", "dry": True, "uuids": [U("u2")]})["kept"], {U("u2"): True})
        self.assertEqual(d.handle({"op": "rewind", "uuid": U("u2"), "conversation": True}), {"ok": True, "text": "message 2"})
        self.assertEqual((cut_of(d), tb.notes(d, "error"), shown(d)), ((d.session_id, U("a1"), False), [], ["message 1", "answer 1"]))

    def test_a_damaged_message_is_dropped_the_same_way_and_an_empty_one_is_not(self):
        def rows(message):
            bad = assistant("bad", "a1", "x", 4)
            bad["message"] = message
            return talk(1) + [bad, user("u2", "bad", "message 2", 6), assistant("a2", "u2", "answer 2", 7)]

        whole = dict(assistant("bad", "a1", "x", 4)["message"])
        # Claude Code (E1): not the row whose message is no object. (E2): the one with no content at all.
        for message, there in (("not an object", False), (dict(whole, content=7), False), (dict(whole, content="  "), False),
                               (dict(whole, content=["text"]), False), (dict(whole, content=[]), True), (dict(whole, content="words"), True)):
            path = written(rows(message))
            self.assertEqual((has(path, "u1", "a1", "bad", "u2"), before(path, "u2")),
                             (["u1", "a1", "bad", "u2"], "bad") if there else (["u1", "a1", "u2"], "a1"), message)
        self.assertEqual(read_back(written(rows("not an object"))), ["u1", "a1", "u2", "a2"])

    def test_a_line_of_a_type_claude_code_does_not_know_is_no_row(self):
        # (E3: Claude Code has no such row; what hung on it goes on by time: see below.)
        other = {"type": "widget", "uuid": U("w1"), "parentUuid": U("a1"), "timestamp": stamp(4)}
        path = written(talk(1) + [other, user("u2", "w1", "message 2", 6), assistant("a2", "u2", "answer 2", 7)])
        self.assertEqual((has(path, "u1", "a1", "w1", "u2", "a2"), before(path, "u2")), (["u1", "a1", "u2", "a2"], "a1"))
        self.assertEqual(read_back(path), ["u1", "a1", "u2", "a2"])


class WhereClaudeCodePicksItUp(unittest.TestCase):
    """7Q3: the daemon read every conversation from its file's last row. Claude Code
    starts from a checkpoint where one says so (the binary's `cen`: the `last-prompt`
    branch keeps the newest `leafUuid` and whether it is `explicit`, a row stored after
    it ends that; `finish` then takes the checkpoint's row, the last row only where it
    comes after it). Another host's `rewind_conversation` writes such a line; a
    terminal's rewind writes one with `rewound` and `cutUuid` beside."""

    def ends(self, *after):
        path = written(talk(2) + list(after))
        return ROWS.get(bridge.ends_at(path)), has(path, "u1", "a1", "u2", "a2", "v2", "b2", "u3"), read_back(path)

    BRANCH = [user("v2", "a1", "another 2", 20), assistant("b2", "v2", "another answer", 21)]

    def test_an_explicit_checkpoint_that_no_row_follows_is_where_the_conversation_ends(self):
        # Claude Code (B1, B2, B6): u1, a1.
        for after in ([checkpoint("a1", explicit=True, rewound=True, cutUuid=U("u2"))], [checkpoint("a1", explicit=True)],
                      [checkpoint("a1", explicit=True), checkpoint("a1")]):
            self.assertEqual(self.ends(*after), ("a1", ["u1", "a1"], ["u1", "a1"]), after)

    def test_one_that_a_row_follows_or_another_checkpoint_took_the_place_of_is_not(self):
        # Claude Code (B5): all, with u3. (B7, B3, B9): all four.
        self.assertEqual(self.ends(checkpoint("a1", explicit=True), user("u3", "a2", "message 3", 20)),
                         ("u3", ["u1", "a1", "u2", "a2", "u3"], ["u1", "a1", "u2", "a2", "u3"]))
        for after in ([checkpoint("a1", explicit=True), checkpoint("a2")], [checkpoint("a1")], []):
            self.assertEqual(self.ends(*after), ("a2", ["u1", "a1", "u2", "a2"], ["u1", "a1", "u2", "a2"]), after)

    def test_rows_written_on_another_course_after_the_last_checkpoint_are_not_where_it_ends(self):
        # Claude Code (B4, R1): u1, a1, u2, a2 (and the note the checkpoint names), not v2 or b2.
        self.assertEqual(self.ends(checkpoint("a2"), *self.BRANCH), ("a2", ["u1", "a1", "u2", "a2"], ["u1", "a1", "u2", "a2"]))
        self.assertEqual(self.ends(attachment("n2", "a2", "prompt_snapshot", 6), checkpoint("n2"), *self.BRANCH),
                         ("n2", ["u1", "a1", "u2", "a2"], ["u1", "a1", "u2", "a2"]))
        # …until a checkpoint is written on that course.
        self.assertEqual(self.ends(checkpoint("a2"), *self.BRANCH, checkpoint("b2")), ("b2", ["u1", "a1", "v2", "b2"], ["u1", "a1", "v2", "b2"]))

    def test_a_checkpoint_that_names_no_row_empties_the_conversation(self):
        # Claude Code (B8): nothing.
        self.assertEqual(self.ends(dict(checkpoint(None), explicit=True)), (None, [], []))
        # (Not one that only lacks the name, as older versions wrote it; nor once a row follows.)
        self.assertEqual(self.ends({"type": "last-prompt", "lastPrompt": "said", "sessionId": SID})[0], "a2")
        self.assertEqual(self.ends(dict(checkpoint(None), explicit=True), user("u3", "a2", "message 3", 20))[0], "u3")

    def test_whatever_of_the_file_was_read_before_it_ends_at_the_same_row(self):
        # (Whoever looks a message up first has read the file far back, with every
        # checkpoint on the way: only those after the last row say where it ends.)
        emptied = dict(checkpoint(None), explicit=True)
        for after in ([checkpoint("a1", explicit=True)], [checkpoint("a1")], [checkpoint("a2"), *self.BRANCH], [emptied],
                      [emptied, user("u3", "a2", "message 3", 20)], [checkpoint("a1", explicit=True), user("u3", "a2", "message 3", 20), checkpoint("u3")],
                      [emptied, user("u3", "a2", "message 3", 20), assistant("a3", "u3", "answer 3", 21)]):
            path = written([checkpoint("u1", explicit=True)] + talk(2) + list(after))
            view = bridge.PickedUp(path)
            self.assertIsNotNone(view.row(U("u1")))
            self.assertEqual((ROWS.get(view.leaf()), view.empty), (ROWS.get(bridge.ends_at(path)), after == [emptied]), after)

    def test_beside_rows_a_compaction_kept(self):
        base = talk(2) + [boundary("cb", "a2", 8, **kept_rows("sum", ["a2"])), summary("sum", "cb", 9),
                          user("u3", "sum", "message 3", 10), assistant("a3", "u3", "answer 3", 11)]
        branch = [user("v3", "sum", "another 3", 20), assistant("b3", "v3", "another answer", 21)]
        rows = ("a1", "a2", "sum", "u3", "a3", "v3", "b3")
        # Claude Code (R2): a checkpoint at a note is passed by the last row. (R3): one at a message of Claude's is not.
        self.assertEqual(has(written(base + [attachment("n3", "a3", "prompt_snapshot", 12), checkpoint("n3")] + branch), *rows), ["a2", "sum", "v3", "b3"])
        self.assertEqual(has(written(base + [checkpoint("a3")] + branch), *rows), ["a2", "sum", "u3", "a3"])
        # (R4, R5): an explicit one at the summary has none of the kept rows; at a kept row, that row and the summary.
        self.assertEqual(has(written(base + [checkpoint("sum", explicit=True)]), *rows), ["sum"])
        self.assertEqual(has(written(base + [checkpoint("a2", explicit=True)]), *rows), ["a2", "sum"])

    def test_a_pane_shows_the_conversation_as_claude_code_has_it(self):
        d, path = a_pane_on("c12q3a", talk(2) + [checkpoint("a1", explicit=True, rewound=True, cutUuid=U("u2"))])
        self.assertEqual((shown(d), cut_of(d)), (["message 1", "answer 1"], (d.session_id, None, False)))
        # What was gone back from can be gone back to no more: Claude Code does not have u2's
        # answer; the message before it, it has.
        self.assertEqual(d.handle({"op": "rewind", "dry": True, "uuids": [U("u1"), U("u2")]})["kept"], {U("u1"): True, U("u2"): True})

    def test_a_cut_holds_while_the_file_ends_where_it_did_whatever_was_written_beside(self):
        # "Go back", a message, and a Claude Code that died before its first checkpoint:
        # the rows of that turn hang on the cut, Claude Code would start from the
        # checkpoint before them. The file has not moved on: the cut stands.
        d, path = a_pane_on("c12q3b", talk(2) + [attachment("n2", "a2", "prompt_snapshot", 6), checkpoint("n2")])
        self.assertEqual(d.handle({"op": "rewind", "uuid": U("u2"), "conversation": True})["ok"], True)
        self.assertEqual((d.opts["at"], d.opts["at_end"]), (U("a1"), U("n2")))
        written([user("v2", "a1", "another 2", 20)], path + ".more")
        with open(path, "ab") as f, open(path + ".more", "rb") as more_rows:
            f.write(more_rows.read())
        self.assertEqual((bridge.ends_at(path), d.read_from(path) is not None), (U("n2"), True))
        with open(path, "ab") as f:
            f.write(json.dumps(checkpoint("v2"), separators=(",", ":")).encode() + b"\n")
        self.assertEqual((bridge.ends_at(path), d.read_from(path)), (U("v2"), None))


class ARowWhoseParentTheFileLacks(unittest.TestCase):
    """7Q4: such a row ended the daemon's walk: the history began there, and "Go back" to
    before it was refused. Claude Code goes on from the newest row written before it
    (the binary's `Tpn`: `if(!V||h.has(V.uuid)){if(V=L8t(y,e,k,h),V)l("tengu_chain_timestamp_fallback",{})}`),
    when that one is at most five seconds older (`L8t`: `h-oe.time<=enr`, `enr=5000`)."""

    def broken(self, gap):
        return [user("u1", None, "message 1", 2), assistant("a1", "u1", "answer 1", 3),
                user("u2", "lost", "message 2", 3 + gap), assistant("a2", "u2", "answer 2", 4 + gap),
                user("u3", "a2", "message 3", 5 + gap), assistant("a3", "u3", "answer 3", 6 + gap)]

    ALL = ("u1", "a1", "u2", "a2", "u3", "a3")

    def test_it_goes_on_from_the_row_written_just_before(self):
        # Claude Code (C1, C2): all six, at one second and at exactly five.
        for gap in (1, 5):
            path = written(self.broken(gap))
            self.assertEqual((has(path, *self.ALL), read_back(path), before(path, "u2")), (list(self.ALL), list(self.ALL), "a1"), gap)
            self.assertEqual(bridge.read_history(path)[1].get("damaged"), 1)

    def test_and_begins_there_when_that_row_is_older_than_five_seconds(self):
        # Claude Code (C3, C4): u2, a2, u3, a3, at 5.001 s and at ten.
        for gap in (5.001, 10):
            path = written(self.broken(gap))
            self.assertEqual((has(path, *self.ALL), read_back(path)), (["u2", "a2", "u3", "a3"], ["u2", "a2", "u3", "a3"]), gap)
            # Before u2 Claude Code has nothing: as before a conversation's first message.
            self.assertEqual((before(path, "u2"), bridge.read_history(path)[1].get("damaged")), (None, 1))

    def test_not_from_an_agents_row_a_snapshot_or_one_already_on_the_way(self):
        side = dict(assistant("s1", "u1", "an agent", 3.5), isSidechain=True)
        snap = dict(attachment("f1", "a1", "x", 3.6), type="system", subtype="file_snapshot")
        del snap["attachment"]
        # (u2's own note is written a moment before it, as Claude Code writes them: it is on the way already.)
        rows = self.broken(1)[:2] + [side, snap, self.broken(1)[2], attachment("n2", "u2", "total_tokens_reminder", 3.9), assistant("a2", "n2", "answer 2", 5)]
        path = written(rows)
        self.assertEqual((has(path, "u1", "a1", "s1", "f1", "u2", "n2", "a2"), before(path, "u2")), (["u1", "a1", "u2", "n2", "a2"], "a1"))
        self.assertEqual(read_back(path), ["u1", "a1", "u2", "a2"])

    def test_go_back_to_before_the_break_and_the_log_says_that_the_file_is_damaged(self):
        d, path = a_pane_on("c12q4a", self.broken(1))
        self.assertEqual((shown(d), tb.notes(d, "history_begin")[-1].get("damaged")), (["message %d" % n if kind == "u" else "answer %d" % n for n in (1, 2, 3) for kind in "ua"], 1))
        self.assertEqual(d.handle({"op": "rewind", "dry": True, "uuids": [U("u1"), U("u2"), U("u3")]})["kept"], {U("u1"): True, U("u2"): True, U("u3"): True})
        self.assertEqual(d.handle({"op": "rewind", "uuid": U("u2"), "conversation": True}), {"ok": True, "text": "message 2"})
        self.assertEqual(cut_of(d), (d.session_id, U("a1"), False))
        # A file that is whole says nothing of it.
        d, path = a_pane_on("c12q4b", talk(2))
        self.assertNotIn("damaged", tb.notes(d, "history_begin")[-1])


class AFileIsReadFromItsEnd(unittest.TestCase):
    """What 7Q1-7Q4 must not cost: a conversation's file runs to hundreds of megabytes,
    and what is asked of it is nearly always of its last turns."""

    def long(self, turns=3000):
        rows = []
        parent = None
        for n in range(1, turns + 1):
            rows += [user("u%d" % n, parent, "message %d" % n, n), assistant("a%d" % n, "u%d" % n, "answer %d" % n, n + 0.5),
                     attachment("n%d" % n, "a%d" % n, "prompt_snapshot", n + 0.6), checkpoint("n%d" % n)]
            parent = "n%d" % n
        return written(rows)

    def test_where_it_ends_and_the_entry_before_a_late_message_take_its_last_lines_only(self):
        path = self.long()
        view = bridge.PickedUp(path)
        self.assertEqual((view.leaf(), view.n <= 4), (U("n3000"), True), view.n)
        view = bridge.PickedUp(path, [U("u2999")])
        self.assertEqual((bridge.entries_before(path, [U("u2999")], view=view), view.n <= 12), ({U("u2999"): U("n2998")}, True), view.n)
        # …and whether Claude Code has a late entry.
        view = bridge.PickedUp(path)
        self.assertEqual((next(uuid for uuid in bridge.picked(path, view) if uuid == U("a2998")), view.n <= 16), (U("a2998"), True), view.n)

    def test_a_file_of_a_version_that_wrote_no_checkpoints_is_not_read_to_its_start_for_one(self):
        rows = talk(1) + [attachment("big%d" % n, "a1" if n == 0 else "big%d" % (n - 1), "x", 4, text="y" * 100000) for n in range(120)]
        path = written(rows)
        with mock.patch.object(bridge, "MARK_BACK", 1 << 20):
            view = bridge.PickedUp(path)
            self.assertEqual((view.leaf(), view.n < 20), (U("big119"), True), view.n)


if __name__ == "__main__":
    unittest.main()
