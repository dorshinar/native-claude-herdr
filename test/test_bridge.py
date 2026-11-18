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
send = load("send")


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
        self.assertIn("bridge is not running", reply["error"])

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
        self.assertEqual((code, reply), (0, {"ok": False, "error": "no answer"}))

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

    def ensure(self, slot, meta):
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
            reply = said(bridge.cmd_ensure, slot, {"cwd": tempfile.mkdtemp()})
        finally:
            bridge.daemon_pid, bridge.talk = real
        return reply, told

    def test_only_a_stale_daemon_at_rest_is_replaced(self):
        this = os.path.abspath(bridge.__file__)
        old = "/somewhere/bridge_0123.py"
        # The same file, however idle: it stays.
        reply, told = self.ensure("r1", {"file": this, "state": "idle"})
        self.assertEqual((reply["started"], reply["stale"], told), (False, False, ["status"]))
        # An older file at rest: stopped, and a start is answered.
        for n, state in enumerate(("idle", "exited", "stopped", "starting")):
            reply, told = self.ensure("r2%d" % n, {"file": old, "state": state})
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
        # The session is still found by the pane: its meta stays.
        self.assertEqual(left(old), ["meta.json"])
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
        # The pane's own list, written when the person answers its question.
        bridge.trust_folder(os.path.join(home, "mine"))
        self.assertTrue(trusted("mine"))
        self.assertTrue(trusted("mine/inner"))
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
    is a stand-in: what goes to Claude Code is kept in `sent`, what it says is fed to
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
        d.sent = []
        d.write = d.sent.append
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
        # The pane answers from the log's copy of the request, where long strings are cut.
        shown = self.logged(d)[-1]["d"]["request"]["input"]
        self.assertNotEqual(shown["content"], whole["content"])
        reply = d.handle({"op": "respond", "request_id": "r1", "response": {"behavior": "allow", "updatedInput": shown}})
        self.assertEqual(reply, {"ok": True})
        self.assertEqual(d.sent, [{"type": "control_response", "response": {
            "subtype": "success", "request_id": "r1", "response": {"behavior": "allow", "updatedInput": whole}}}])
        self.assertEqual(d.state, "running")
        self.assertEqual(d.pending, {})
        # What the person changed in the answer stays as they gave it.
        d.on_message({"type": "control_request", "request_id": "r2",
                      "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": {"command": "ls"}}})
        d.handle({"op": "respond", "request_id": "r2", "response": {"behavior": "allow", "updatedInput": {"command": "ls -la"}}})
        self.assertEqual(d.sent[-1]["response"]["response"]["updatedInput"], {"command": "ls -la"})
        # A "no" goes as it is, and an error as an error.
        d.handle({"op": "respond", "request_id": "r3", "response": {"behavior": "deny", "message": "no"}})
        self.assertEqual(d.sent[-1]["response"]["response"], {"behavior": "deny", "message": "no"})
        d.handle({"op": "respond", "request_id": "r4", "error": "the pane closed"})
        self.assertEqual(d.sent[-1]["response"], {"subtype": "error", "request_id": "r4", "error": "the pane closed"})

    def test_a_message_sent_again_under_its_uuid_is_handed_to_claude_once(self):
        d = self.daemon()
        d.session_id = "S"
        cmd = {"op": "user", "uuid": "u1", "text": "look", "files": ["/w/a.txt"], "priority": "next"}
        self.assertEqual(d.handle(cmd), {"ok": True})
        # Its answer was lost on the way: the pane sends the same message again.
        self.assertEqual(d.handle(cmd), {"ok": True, "again": True})
        self.assertEqual(d.sent, [{
            "type": "user", "message": {"role": "user", "content": [{"type": "text", "text": "look\n\n@/w/a.txt"}]},
            "parent_tool_use_id": None, "session_id": "S", "uuid": "u1", "priority": "next"}])
        self.assertEqual([e["d"]["uuid"] for e in self.logged(d) if e["k"] == "u"], ["u1"])
        self.assertEqual(d.state, "running")
        # Another message, and one without a uuid, are their own.
        d.handle({"op": "user", "uuid": "u2", "text": "more"})
        d.handle({"op": "user", "text": "plain"})
        d.handle({"op": "user", "text": "plain"})
        self.assertEqual(len(d.sent), 4)

    def test_an_answer_for_a_sheet_reaches_the_one_who_asked_and_not_the_log(self):
        d = self.daemon()

        def claude(obj):
            """Claude Code answers at once: its line is read before the asker waits."""
            d.sent.append(obj)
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
        self.assertEqual(d.waiters, {})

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
        self.assertEqual(d.sent, [])
        self.assertEqual(self.talk(d, {"op": "control", "request": {"subtype": "set_permission_mode", "mode": "bypassPermissions"}})["ok"], False)
        self.assertNotIn("mode", d.opts)
        # How it stands may be asked by anyone.
        self.assertEqual(self.talk(d, {"op": "status"})["meta"]["slot"], d.slot)
        # A caller outside Claude Code's session is the person's: taken.
        other = subprocess.Popen(["sleep", "30"], start_new_session=True)
        self.addCleanup(other.wait)
        self.addCleanup(other.kill)
        d.proc = FakeClaude(other.pid)
        self.assertEqual(self.talk(d, {"op": "respond", "request_id": "r1", "response": {"behavior": "allow"}}), {"ok": True})
        self.assertEqual(len(d.sent), 1)
        # So is anyone once Claude Code has ended.
        d.proc = FakeClaude(os.getpid())
        d.proc.ended = 0
        self.assertEqual(self.talk(d, {"op": "detach"}), {"ok": True})

    def settings(self, d, effective, ok=True):
        """The daemon asks for the settings at a start; this is Claude Code's answer."""
        rid = d.control({"subtype": "get_settings"}, quiet="settings")["request_id"]
        d.sent.clear()
        response = {"subtype": "success", "request_id": rid, "response": {"effective": effective}}
        if not ok:
            response = {"subtype": "error", "request_id": rid, "error": "not now"}
        d.on_message({"type": "control_response", "response": response})
        return [m["request"] for m in d.sent]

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


if __name__ == "__main__":
    unittest.main()
