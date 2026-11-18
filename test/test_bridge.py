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
        opts, _ = self.ensure("e3", {"session_id": "S", "opts": {"mode": "auto"}}, cwd=here, opts={"mode": "plan"}, restart=True)
        self.assertEqual(opts["mode"], "plan")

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
