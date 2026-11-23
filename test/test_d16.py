"""16C2 and 16P1: the daemon and the log's reader.

16C2. An id of the wire that names a file (a run's, an agent's) is checked twice: by the
daemon where the file is opened, and by the pane before it asks. The daemon's rule was
python's `\\w`, every alphabet's letters and digits; the pane's is JavaScript's, ASCII:
"wf_é" was a run to the daemon, which read it back, and none to the pane. One alphabet
now, the pane's (mod/workflow.js `RUN_ID`, `AGENT_ID`): every character is held against
it here, and test/d16-lists.test.mjs runs the pane's own rule beside this one.

16P1. A workflow says where each of its phases and agents stands with every start and end
of an agent, the whole list each time, and the daemon logged each whole: the log grew
with the square of the agents (300 agents: 65 MB) while the run went, when it cannot
start over. The daemon now logs a task's first list whole and after that the rows that
changed (`workflow_progress_delta`); and the reader gives a pane that opens one whole
list of a task, the last, not all that came before it.
Run: timeout 300 python3 -m unittest discover -s test -p 'test_d16.py' -v
"""
import json
import os
import tempfile
import types
import unittest

import test_bridge as tb

bridge = tb.bridge

# The pane's alphabets, as mod/workflow.js writes them (`\w` there is [A-Za-z0-9_]).
PLAIN = set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-")
RUN = PLAIN | {"."}

# (id, a run's, an agent's or a task's)
IDS = [
    ("wf_e2b287e4-384", True, True), ("a5a2deab9480befda", True, True), ("w8x2krw8j", True, True),
    ("wf_1.2", True, False), ("a.b", True, False), (".a", True, False), ("a.", True, False),
    (".", False, False), ("..", False, False), ("...", False, False), ("", False, False),
    # What python's `\w` takes and JavaScript's does not: letters and digits beyond ASCII.
    ("wf_é", False, False), ("wf_１", False, False), ("é", False, False), ("١٢٣", False, False),
    ("wf_ß", False, False), ("ｗｆ", False, False), ("wf_日本", False, False), ("wf_ª", False, False), ("x²", False, False),
    ("wf_\u0301", False, False), ("\u017f", False, False), ("\u212a", False, False),  # (a mark that joins, the long s, the Kelvin sign)
    # What names another folder, or is no name.
    ("../x", False, False), ("a/b", False, False), ("a\\b", False, False), ("a b", False, False), ("a\n", False, False),
    ("\na", False, False), ("a\x00", False, False), ("a\r", False, False), ("~", False, False), ("a:b", False, False),
    # Their lengths: a run's 120, the others' 80.
    ("a" * 80, True, True), ("a" * 81, True, False), ("a" * 120, True, False), ("a" * 121, False, False),
]
NO_WORDS = [None, 7, 7.5, True, ["wf_1"], {"id": "wf_1"}, b"wf_1"]


def flows_after(task_id, run_id=None):
    """What a daemon knows of its workflows after it was told of one (flow_known, on
    what stands in for a daemon: the rule reads nothing else of it)."""
    d = types.SimpleNamespace(flows={})
    bridge.Daemon.flow_known(d, task_id, run_id)
    return d.flows


class AnIdIsThePanesWord(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.mkdtemp(prefix="mc-test-d16-")
        self.session = os.path.join(self.folder, "sess.jsonl")

    def test_the_table(self):
        for word, run, plain in IDS:
            with self.subTest(word=word):
                self.assertEqual(bridge.run_named(word), run)
                self.assertEqual(bridge.id_named(word), plain)

    def test_every_place_that_takes_such_an_id_asks_the_one_rule(self):
        folder = os.path.splitext(self.session)[0]
        for word, run, plain in IDS:
            with self.subTest(word=word):
                # A run's file, and the folder of its agents' files.
                self.assertEqual(bridge.run_file(self.session, word) is not None, run)
                self.assertEqual(bridge.agent_file(folder, "a1", word) is not None, run)
                # An agent's file, with and without a run; a page of its steps.
                self.assertEqual(bridge.agent_file(folder, word) is not None, plain)
                self.assertEqual(bridge.agent_file(folder, word, "wf_1") is not None, plain)
                page = bridge.steps_page(folder, word, run="wf_1")
                self.assertEqual(page.get("missing"), True)
                # A task's id, and the run's the call's answer names for it.
                self.assertEqual(flows_after(word), {word: None} if plain else {})
                self.assertEqual(flows_after("w1", word), {"w1": word if run else None})

    def test_what_is_no_word_is_no_id(self):
        for value in NO_WORDS:
            with self.subTest(value=value):
                self.assertFalse(bridge.run_named(value))
                self.assertFalse(bridge.id_named(value))
                self.assertIsNone(bridge.run_file(self.session, value))
                self.assertIsNone(bridge.agent_file(self.folder, value))
                self.assertEqual(flows_after(value), {})

    def test_every_character_by_the_panes_alphabet(self):
        # Each character there is, alone and behind a plain letter: an id exactly where
        # the pane's alphabet has it (a dot alone is none). Python's `\w` took 137,000
        # of them.
        wrong = []
        for point in range(0x110000):
            ch = chr(point)
            if bridge.run_named("a" + ch) != (ch in RUN) or bridge.run_named(ch) != (ch in RUN and ch != "."):
                wrong.append(("run", hex(point)))
            if bridge.id_named("a" + ch) != (ch in PLAIN) or bridge.id_named(ch) != (ch in PLAIN):
                wrong.append(("plain", hex(point)))
        self.assertEqual(wrong[:20], [])

    def test_a_conversations_tasks_are_listed_by_a_plain_id_only(self):
        # `todos` names a folder by the conversation's id (tasks/<id>): the same rule.
        home = os.path.join(self.folder, "claude")
        for name in ("s1", "sé"):
            os.makedirs(os.path.join(home, "tasks", name))
            with open(os.path.join(home, "tasks", name, "1.json"), "w", encoding="utf-8") as f:
                json.dump({"id": "1", "subject": name}, f)
        import io
        from contextlib import redirect_stdout
        from unittest import mock
        found = {}
        with mock.patch.object(bridge, "slot_env", lambda slot: {"CLAUDE_CONFIG_DIR": home}):
            for name in ("s1", "sé"):
                out = io.StringIO()
                with redirect_stdout(out):
                    bridge.cmd_todos({"session": name})
                found[name] = [t.get("subject") for t in json.loads(out.getvalue())["tasks"]]
        self.assertEqual(found, {"s1": ["s1"], "sé": []})


# ---------------------------------------------------------------------------- 16P1
FIXTURE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "fixtures", "workflow.jsonl")
with open(FIXTURE, encoding="utf-8") as _f:
    REAL = [json.loads(line) for line in _f if line.strip()]
# The real run's last list (two phases, three agents that are done) and a line of it
# that has no list: what a made-up run's lines are made of.
LISTED = [e["d"] for e in REAL if e["d"].get("subtype") == "task_progress" and e["d"].get("workflow_progress")][-1]
BARE = next(e["d"] for e in REAL if e["d"].get("subtype") == "task_progress" and "workflow_progress" not in e["d"])
DONE = [row for row in LISTED["workflow_progress"] if row["type"] == "workflow_agent"]  # the real rows: 0.45 KB and 0.85 KB
LIVE_ONLY = ("state", "durationMs", "resultPreview", "tokens", "toolCalls", "agentId", "startedAt")
T0 = 1795346550959


def a_run(agents, phases=3, at_once=16, task="w8x2krw8j", bare_every=5):
    """What Claude Code says of a run of so many agents while it goes, as the real run
    said it (fixtures/workflow.jsonl): a line with the whole list at each agent's start
    and at each one's end, every phase and every agent known so far in it, the rows as
    the real ones; and now and then a line without a list (the totals alone). Each a
    message's own value: nothing is shared between two."""
    per = agents // phases
    rows = [{"type": "workflow_phase", "index": p + 1, "title": "Phase %d" % (p + 1)} for p in range(phases)]
    said = 0
    for p in range(phases):
        mine = []
        for i in range(per):
            row = {k: v for k, v in DONE[i % 2].items() if k not in LIVE_ONLY}
            row.update(index=p * per + i + 1, label="review-%d" % (p * per + i), phaseIndex=p + 1, phaseTitle="Phase %d" % (p + 1), state="start")
            mine.append(row)
        rows += mine
        started = ended = 0
        while ended < per:
            for what in ("start", "done"):
                if what == "start" and started < per and started - ended < at_once:
                    mine[started].update(state="progress", agentId="a%016d" % (p * per + started), startedAt=T0 + said)
                    started += 1
                elif what == "done" and (started - ended >= at_once or started == per):
                    real = DONE[ended % 2]
                    mine[ended].update({k: real[k] for k in ("durationMs", "resultPreview", "tokens", "toolCalls")}, state="done")
                    ended += 1
                else:
                    continue
                said += 1
                usage = {"total_tokens": 1000 * said, "tool_uses": said, "duration_ms": 100 * said}
                yield json.loads(json.dumps(dict(LISTED, task_id=task, usage=usage, uuid="u-%s-%d" % (task, said), workflow_progress=rows)))
                if said % bare_every == 0:
                    said += 1
                    yield dict(BARE, task_id=task, uuid="u-%s-%d" % (task, said), usage=dict(usage, duration_ms=100 * said))


def a_log(path, said, first=1):
    """Those messages as a daemon of before wrote them into its log, one line each;
    the lines as they stand in it."""
    lines = [bridge.Log.written_as(None, "c", bridge.shrink(d), T0 + n).replace(b'{"s":0,', b'{"s":%d,' % n, 1) for n, d in enumerate(said, first)]
    with open(path, "wb") as f:
        f.write(b"".join(line + b"\n" for line in lines))
    return lines


def read_through(path, most=tb.tail.MAX_SNAPSHOT):
    """A pane that opens on a log and reads to its end: the first answer and each one
    after it (`--past`), as fast_tail gives them. (the lines, how many answers)."""
    size = os.path.getsize(path)
    out, place, answers = [], 0, 0
    while place < size:
        lines, after = tb.tail.snapshot_lines(path, most, place)
        assert after > place, (after, place)
        out += lines
        place, answers = after, answers + 1
    assert place == size, (place, size)
    return out, answers


def has_list(line):
    return isinstance(json.loads(line)["d"].get("workflow_progress"), list)


class APaneThatOpensOnARun(unittest.TestCase):
    """tail.py `snapshot_lines`: of a workflow's lists, the last of each task."""

    def setUp(self):
        self.path = os.path.join(tempfile.mkdtemp(prefix="mc-test-d16-"), "events.jsonl")

    def test_a_run_of_150_agents_goes_out_with_one_list(self):
        lines = a_log(self.path, a_run(150))
        size = os.path.getsize(self.path)
        self.assertGreater(size, 14 * 1024 * 1024)  # (16 MB: the square of the agents)
        out, answers = read_through(self.path)
        sent = sum(len(line) + 1 for line in out)
        # Over several answers (one reads ten megabytes ahead): the last list of each
        # reading stays, the last of all among them.
        self.assertGreater(answers, 1)
        self.assertLess(sent, size / 20)
        self.assertEqual(sum(1 for line in out if has_list(line)), answers)
        self.assertEqual(out[-1], lines[-1])
        self.assertEqual(json.loads(out[-1])["d"]["workflow_progress"], json.loads(lines[-1])["d"]["workflow_progress"])
        # Every line is there, under its number, and says all else it said.
        self.assertEqual(len(out), len(lines))
        for was, now in zip(lines, out):
            if was != now:
                was = json.loads(was)
                self.assertIsInstance(was["d"].pop("workflow_progress"), list)
                self.assertEqual(json.loads(now), was)
                self.assertTrue(now.startswith(b'{"s":%d,"t":%d,"k":"c","d":{"type":"system","subtype":"task_progress",' % (was["s"], was["t"])))

    def test_a_line_without_a_list_and_a_list_with_no_later_one_stand_as_they_are(self):
        said = list(a_run(6, phases=1, at_once=2, bare_every=2))
        lines = a_log(self.path, said)
        out, _ = tb.tail.snapshot_lines(self.path)
        last = max(i for i, line in enumerate(lines) if has_list(line))
        self.assertLess(last, len(lines) - 1)  # (the run's last line has no list)
        for i, (was, now) in enumerate(zip(lines, out)):
            if has_list(was) and i < last:
                self.assertFalse(has_list(now))
                self.assertNotIn(b"workflow_progress", now)
            else:
                self.assertEqual(now, was)
        self.assertTrue(has_list(out[last]))
        # One list alone is not read at all.
        only = a_log(self.path, said[:1])
        self.assertEqual(tb.tail.snapshot_lines(self.path)[0], only)

    def test_each_task_keeps_its_own_last_list(self):
        one, two = list(a_run(4, phases=1, at_once=2, task="w1")), list(a_run(4, phases=1, at_once=2, task="w2"))
        said = [d for pair in zip(one, two) for d in pair] + two[-1:]
        lines = a_log(self.path, said)
        out, _ = tb.tail.snapshot_lines(self.path)
        kept = [json.loads(line)["d"]["task_id"] for line in out if has_list(line)]
        self.assertEqual(sorted(kept), ["w1", "w2"])
        last = {json.loads(line)["d"]["task_id"]: i for i, line in enumerate(lines) if has_list(line)}
        self.assertEqual([out[i] for i in last.values()], [lines[i] for i in last.values()])

    def test_what_only_looks_like_such_a_line_is_not_touched(self):
        rows = LISTED["workflow_progress"]
        a_list = dict(LISTED, task_id="w1")
        others = [
            # A tool's answer that quotes one, a person's message, another program's line.
            {"type": "user", "message": {"role": "user", "content": json.dumps({"subtype": "task_progress", "workflow_progress": rows})}},
            {"type": "system", "subtype": "task_progress", "task_id": 7, "workflow_progress": rows},
            {"type": "system", "subtype": "task_progress", "workflow_progress": rows},
            {"type": "system", "subtype": "task_notification", "task_id": "w1", "note": '"subtype":"task_progress"', "workflow_progress": rows},
            {"type": "system", "subtype": "task_progress", "task_id": "w1", "workflow_progress": "none"},
            {"type": "assistant", "subtype": "task_progress", "task_id": "w1", "workflow_progress": rows},
        ]
        lines = a_log(self.path, others + [a_list] + others + [a_list])
        # (And the daemon's own kind of line, a pane's, and one that is no JSON.)
        lines.insert(0, lines[len(others)].replace(b'"k":"c"', b'"k":"u"', 1))
        lines.insert(0, lines[len(others) + 1][:-9] + b" broken")
        with open(self.path, "wb") as f:
            f.write(b"".join(line + b"\n" for line in lines))
        out, _ = tb.tail.snapshot_lines(self.path)
        changed = [i for i, (was, now) in enumerate(zip(lines, out)) if was != now]
        self.assertEqual(changed, [len(others) + 2])
        self.assertEqual(len(out), len(lines))

    def test_a_line_that_would_not_read_back_the_same_stays_whole(self):
        # A number no JSON has, as python writes it: written again it would be a line
        # the pane cannot read. The line stays as it is, list and all. (As the log of
        # a daemon before 19D2 has it: the log's writer says null there now.)
        odd = dict(LISTED, task_id="w1", usage={"total_tokens": 1000000000000007})
        lines = a_log(self.path, [odd, dict(LISTED, task_id="w1")])
        lines[0] = lines[0].replace(b'"total_tokens":1000000000000007', b'"total_tokens":Infinity')
        self.assertIn(b"Infinity", lines[0])
        with open(self.path, "wb") as f:
            f.write(b"".join(line + b"\n" for line in lines))
        self.assertEqual(tb.tail.snapshot_lines(self.path)[0], lines)
        # (And this daemon's own line of it: null, and so written again without its list.)
        written = a_log(self.path, [dict(odd, usage={"total_tokens": float("inf")}), dict(LISTED, task_id="w1")])
        self.assertIn(b'"usage":{"total_tokens":null}', written[0])
        self.assertNotEqual(tb.tail.snapshot_lines(self.path)[0][0], written[0])

    def test_the_reader_goes_on_from_the_right_place(self):
        # An answer that is full ends at a line, and the next goes on behind it: by the
        # file's own places, whatever was left out of the lines before.
        lines = a_log(self.path, a_run(40, phases=2, at_once=4))
        ends, at = [], 0
        for line in lines:
            at += len(line) + 1
            ends.append(at)
        out, place, places = [], 0, []
        while place < at:
            got, place = tb.tail.snapshot_lines(self.path, 20000, place)
            out += got
            places.append(place)
        self.assertGreater(len(places), 3)
        self.assertTrue(set(places) <= set(ends))
        self.assertEqual([json.loads(line)["s"] for line in out], [json.loads(line)["s"] for line in lines])
        self.assertEqual(out[-1], lines[-1])


def laid_over(had, changed):
    """The pane's store, in python (store.js `laidOver`): a list with the rows that
    changed laid over it, each in the place of the row of its `type` and `index`, a
    new one behind the others."""
    name = lambda row: (row.get("type"), row.get("index")) if isinstance(row, dict) else None  # noqa: E731
    now = {name(row): row for row in changed}
    rows = [now.pop(name(row), row) for row in (had or [])]
    return rows + list(now.values())


def lists_held(lines):
    """The list of each task a pane holds after it read those lines of a log (bytes),
    as the store keeps it: a whole list stands until the next, the rows that changed
    are laid over it. {task: rows}."""
    held = {}
    for line in lines:
        d = json.loads(line)["d"]
        if d.get("subtype") != "task_progress":
            continue
        if isinstance(d.get("workflow_progress"), list):
            held[d["task_id"]] = d["workflow_progress"]
        elif isinstance(d.get("workflow_progress_delta"), list):
            held[d["task_id"]] = laid_over(held.get(d["task_id"]), d["workflow_progress_delta"])
    return held


def a_daemon_of_ones_own():
    """What `on_task_progress` reads of a daemon: the lists it remembers, its log's
    state, the Claude Code that runs."""
    return types.SimpleNamespace(lists={}, flows={}, proc="claude 1", log=types.SimpleNamespace(overs=0, short=False, dropped=0))


def written(d, msg):
    """A message as the daemon writes it into its log (the handler its subtype has)."""
    return bridge.Daemon.ON_SYSTEM[msg["subtype"]](d, msg)[0]


def log_lines(d):
    with open(d.log.path, "rb") as f:
        return [line for line in f.read().split(b"\n") if line]


P = lambda index, **more: dict({"type": "workflow_phase", "index": index, "title": "Phase %d" % index}, **more)  # noqa: E731
A = lambda index, state="start", **more: dict({"type": "workflow_agent", "index": index, "label": "ag%s" % index, "state": state}, **more)  # noqa: E731


def progress(rows, task="w1", **more):
    return dict({"type": "system", "subtype": "task_progress", "task_id": task, "description": "d", "usage": {"tool_uses": 1},
                 "workflow_progress": rows, "uuid": "u", "session_id": "s"}, **more)


class TheRowsThatChanged(unittest.TestCase):
    """bridge.py `Daemon.on_task_progress`: a task's first list whole, then the rows that
    changed, and whole again wherever the rows alone would not do."""

    def told(self, d, rows, task="w1", **more):
        msg = progress(rows, task, **more)
        before = json.dumps(msg)
        out = written(d, msg)
        self.assertEqual(json.dumps(msg), before)  # (Claude Code's own message is not written into)
        return out

    def assertWhole(self, out, rows):
        self.assertEqual(out.get("workflow_progress"), rows)
        self.assertNotIn("workflow_progress_delta", out)

    def assertRows(self, out, rows):
        self.assertNotIn("workflow_progress", out)
        self.assertEqual(out.get("workflow_progress_delta"), rows)

    def test_the_first_list_whole_then_the_rows_that_changed(self):
        d = a_daemon_of_ones_own()
        rows = [P(1), P(2), A(1), A(2)]
        self.assertWhole(self.told(d, rows), rows)
        # An agent begins: its row alone, whole (not what changed in it), under the other key
        # and in the list's place among the line's words; all else as it was said.
        rows = [P(1), P(2), A(1, "progress", agentId="a1"), A(2)]
        out = self.told(d, rows, usage={"tool_uses": 2})
        self.assertRows(out, [rows[2]])
        self.assertEqual(list(out), ["type", "subtype", "task_id", "description", "usage", "workflow_progress_delta", "uuid", "session_id"])
        self.assertEqual({k: v for k, v in out.items() if k != "workflow_progress_delta"},
                         {k: v for k, v in progress(rows, usage={"tool_uses": 2}).items() if k != "workflow_progress"})
        # A new row behind the others, and a changed one.
        rows = rows + [A(3)]
        rows[3] = A(2, "error", error="boom")
        self.assertRows(self.told(d, rows), [rows[3], rows[4]])
        # A row that lost a word (tried again: no `error`) is a changed row.
        rows = rows[:3] + [A(2, "start", attempt=2)] + rows[4:]
        self.assertRows(self.told(d, rows), [rows[3]])
        # The same list again: no list at all, and what else the line says.
        out = self.told(d, rows, usage={"tool_uses": 9})
        self.assertNotIn("workflow_progress", out)
        self.assertNotIn("workflow_progress_delta", out)
        self.assertEqual(out["usage"], {"tool_uses": 9})
        # A line with no list changes nothing of what is remembered.
        bare = {"type": "system", "subtype": "task_progress", "task_id": "w1", "usage": {"tool_uses": 10}}
        self.assertIs(written(d, bare), bare)
        rows = rows[:4] + [A(3, "done")]
        self.assertRows(self.told(d, rows), [rows[4]])

    def test_a_value_that_only_looks_the_same_is_a_change(self):
        # 1, 1.0 and true are one value to python and three to the pane; so are a row's
        # words in another order.
        d = a_daemon_of_ones_own()
        self.told(d, [A(1, cached=1)])
        for value in (True, 1.0, "1", 1):
            self.assertRows(self.told(d, [A(1, cached=value)]), [A(1, cached=value)])
        turned = dict(reversed(list(A(1, cached=1).items())))
        self.assertEqual(list(self.told(d, [turned])["workflow_progress_delta"][0]), list(turned))

    def test_whole_where_the_rows_alone_would_not_give_the_list(self):
        base = [P(1), A(1), A(2)]
        for name, rows in (
                ("a row gone", [P(1), A(1)]),
                ("rows in another order", [P(1), A(2), A(1)]),
                ("a new row in the middle", [P(1), P(2), A(1), A(2)]),
                ("a new row in front", [A(3), P(1), A(1), A(2)]),
                ("a row under another name in its place", [P(1), A(1), A(7)]),
                ("an empty list", [])):
            with self.subTest(name):
                d = a_daemon_of_ones_own()
                self.told(d, base)
                self.assertWhole(self.told(d, rows), rows)
                # …and the next is told against that one.
                self.assertRows(self.told(d, rows + [A(9)]), [A(9)])

    def test_whole_while_a_row_has_no_name_and_until_a_list_was_whole_after(self):
        for name, odd in (
                ("no row", "… [3 items cut] …"), ("no row", None), ("no row", 7), ("no row", ["x"]),
                ("no index", {"type": "workflow_agent"}), ("no type", {"index": 3}),
                ("an index that is no whole number", A(1.5)), ("a number written as another kind", A(2.0)), ("a yes for a number", A(True)),
                ("a word for a number", A("2")), ("a number the pane does not hold exactly", A(2 ** 53 + 1)),
                ("a type that is no word", {"type": 7, "index": 1}), ("a name twice", A(1))):
            with self.subTest(name, odd=odd):
                d = a_daemon_of_ones_own()
                rows = [P(1), A(1)]
                self.told(d, rows)
                self.assertWhole(self.told(d, rows + [odd]), rows + [odd])
                # (What a list with such a row stood on is not what the next is told against.)
                self.assertWhole(self.told(d, rows + [A(2)]), rows + [A(2)])
                self.assertRows(self.told(d, rows + [A(2), A(3)]), [A(3)])
        # (Its name: a negative number and a great one are whole numbers.)
        self.assertEqual(bridge.row_named(A(-1)), ("workflow_agent", -1))
        self.assertEqual(bridge.row_named(A(2 ** 53)), ("workflow_agent", 2 ** 53))

    def test_whole_wherever_a_reader_may_not_have_the_list_before(self):
        rows = [P(1), A(1)]
        more = rows + [A(2)]

        def started_over(d):
            d.log.overs += 1

        def another_claude(d):
            d.proc = "claude 2"

        def short(d):
            d.log.short = True

        def dropped(d):
            d.log.dropped = 1

        for name, becomes in (("the log started over", started_over), ("another Claude Code", another_claude)):
            with self.subTest(name):
                d = a_daemon_of_ones_own()
                self.told(d, rows)
                becomes(d)
                self.assertWhole(self.told(d, more), more)
                self.assertRows(self.told(d, more + [A(3)]), [A(3)])
        for name, becomes in (("lines are missing from the log", short), ("a line was just dropped", dropped)):
            with self.subTest(name):
                d = a_daemon_of_ones_own()
                self.told(d, rows)
                becomes(d)
                self.assertWhole(self.told(d, more), more)
                self.assertWhole(self.told(d, more + [A(3)]), more + [A(3)])  # (for as long as they are)
                d.log.short, d.log.dropped = False, 0
                self.assertRows(self.told(d, more + [A(3), A(4)]), [A(4)])

    def test_each_task_by_itself_and_one_that_ended_is_forgotten(self):
        d = a_daemon_of_ones_own()
        rows = [P(1), A(1)]
        self.assertWhole(self.told(d, rows, "w1"), rows)
        self.assertWhole(self.told(d, rows, "w2"), rows)
        self.assertRows(self.told(d, rows + [A(2)], "w1"), [A(2)])
        self.assertRows(self.told(d, rows + [A(3)], "w2"), [A(3)])
        end = {"type": "system", "subtype": "task_notification", "task_id": "w1", "status": "completed"}
        self.assertEqual(written(d, end), end)
        self.assertEqual(list(d.lists), ["w2"])
        self.assertWhole(self.told(d, rows + [A(2), A(4)], "w1"), rows + [A(2), A(4)])
        # Of so many tasks the list is remembered where they have more rows together than
        # the daemon keeps (17D2: by rows; it was eight lists): one before them says its next whole.
        bridge.ROWS_KNOWN, kept = 0, bridge.ROWS_KNOWN
        self.addCleanup(setattr, bridge, "ROWS_KNOWN", kept)
        for n in range(bridge.LISTS_KNOWN):
            self.told(d, rows, "x%d" % n)
        self.assertEqual(len(d.lists), bridge.LISTS_KNOWN)
        self.assertWhole(self.told(d, rows + [A(3), A(5)], "w2"), rows + [A(3), A(5)])
        # What names no task, or has no list, is written as it came.
        for odd in (progress(rows, 7), progress(rows, None), progress("rows"), progress({"0": A(1)})):
            self.assertIs(written(d, odd), odd)


class ARunThroughADaemon(unittest.TestCase):
    """The real daemon and its log: what a run of hundreds of agents puts into it."""

    def run_of(self, slot, agents):
        import test_wf16 as wf
        d, _ = wf.a_session(slot, wf.ANSWERED)
        before = os.path.getsize(d.log.path)
        said = list(a_run(agents))
        for msg in said:
            d.on_message(json.loads(json.dumps(msg)))
        return d, said, os.path.getsize(d.log.path) - before

    def test_300_agents_put_under_two_megabytes_into_the_log(self):
        d, said, grew = self.run_of("d16a", 300)
        whole = sum(len(json.dumps(msg, ensure_ascii=False, separators=(",", ":"))) + 40 for msg in said)
        self.assertGreater(whole, 60 * 1024 * 1024)  # (what it was: 65 MB)
        self.assertLess(grew, 2 * 1024 * 1024)
        lines = [line for line in log_lines(d) if b'"subtype":"task_progress"' in line]
        self.assertEqual(len(lines), len(said))
        # One whole list, the first; and a pane that read every line holds the last.
        self.assertEqual([i for i, line in enumerate(lines) if has_list(line)], [0])
        last = [msg for msg in said if "workflow_progress" in msg][-1]
        self.assertEqual(lists_held(lines), {"w8x2krw8j": last["workflow_progress"]})
        self.assertEqual(len(last["workflow_progress"]), 303)
        # A line without a list is written as it came.
        bare = [msg for msg in said if "workflow_progress" not in msg]
        self.assertEqual([json.loads(line)["d"] for line in lines if b"workflow_progress" not in line], bare)

    def test_a_pane_that_opens_on_it_holds_the_last_list(self):
        d, said, _ = self.run_of("d16b", 60)
        last = [msg for msg in said if "workflow_progress" in msg][-1]["workflow_progress"]
        for most in (tb.tail.MAX_SNAPSHOT, 30000, 4000):
            with self.subTest(most=most):
                out, place = [], 0
                while place < os.path.getsize(d.log.path):
                    got, place = tb.tail.snapshot_lines(d.log.path, most, place)
                    out += got
                self.assertEqual(lists_held(out), {"w8x2krw8j": last})

    def test_after_the_log_started_over_the_first_list_is_whole(self):
        # (Under a run the log does not start over by itself: Log.again, as log_over calls it.)
        d, said, _ = self.run_of("d16c", 12)
        self.assertEqual(d.log.overs, 0)
        self.assertTrue(d.log.again([d.log.line("b", {"type": "bridge", "again": 1})], d.log.seq))
        self.assertEqual(d.log.overs, 1)
        lists = [msg for msg in said if "workflow_progress" in msg]
        again = json.loads(json.dumps(lists[-2])), json.loads(json.dumps(lists[-1]))
        for msg in again:
            d.on_message(msg)
        first, second = [json.loads(line)["d"] for line in log_lines(d) if b'"subtype":"task_progress"' in line]
        self.assertEqual(first["workflow_progress"], lists[-2]["workflow_progress"])
        self.assertNotIn("workflow_progress", second)
        self.assertEqual(lists_held(log_lines(d)), {"w8x2krw8j": lists[-1]["workflow_progress"]})

    def test_a_run_read_back_is_told_whole_as_before(self):
        import test_wf16 as wf
        d, _ = wf.a_session("d16d", resume=True)
        told = [e["d"] for e in tb.log_of(d) if e["k"] == "c" and e["d"].get("subtype") == "task_progress"]
        self.assertEqual(len(told), 1)
        self.assertEqual(len(told[0]["workflow_progress"]), 5)
        self.assertNotIn("workflow_progress_delta", told[0])


class APaneThatOpensOnTheRowsThatChanged(unittest.TestCase):
    """tail.py `snapshot_lines` over a log of today's daemon: a task's last whole list and
    the rows that changed after it; what stood before that list goes without its rows."""

    def test_the_last_whole_list_and_what_follows_it(self):
        path = os.path.join(tempfile.mkdtemp(prefix="mc-test-d16-"), "events.jsonl")
        d = a_daemon_of_ones_own()
        rows = [P(1), A(1), A(2)]
        said = [progress(rows), progress(rows[:2] + [A(2, "progress")]), progress(rows[:2] + [A(2, "done")])]
        # (A row gone: the list whole again, in the run's middle.)
        said += [progress([P(1), A(2, "done")]), progress([P(1), A(2, "done"), A(3)]), progress([P(1), A(2, "done"), A(3, "done")])]
        other = [progress(rows, "w2"), progress(rows + [A(3)], "w2")]
        wrote = [written(d, msg) for msg in said[:2] + other[:1] + said[2:] + other[1:]]
        kinds = ["whole" if "workflow_progress" in m else "rows" if "workflow_progress_delta" in m else "none" for m in wrote]
        self.assertEqual(kinds, ["whole", "rows", "whole", "rows", "whole", "rows", "rows", "rows"])
        lines = a_log(path, wrote)
        out, _ = tb.tail.snapshot_lines(path)
        self.assertEqual(len(out), len(lines))
        for i, (was, now) in enumerate(zip(lines, out)):
            if i in (0, 1, 3):  # w1's first list and the rows after it, before its last whole list
                was = json.loads(was)
                self.assertTrue(was["d"].pop("workflow_progress", None) or was["d"].pop("workflow_progress_delta", None))
                self.assertEqual(json.loads(now), was)
                self.assertNotIn(b"workflow_progress", now)
            else:
                self.assertEqual(now, was)
        self.assertEqual(lists_held(out), {"w1": said[-1]["workflow_progress"], "w2": other[-1]["workflow_progress"]})
        self.assertEqual(lists_held(out), lists_held(lines))

    def test_rows_with_no_whole_list_in_the_reading_stand(self):
        # A reader that goes on through a long log has the list they are laid over.
        path = os.path.join(tempfile.mkdtemp(prefix="mc-test-d16-"), "events.jsonl")
        d = a_daemon_of_ones_own()
        said = [progress([P(1)] + [A(n) for n in range(1, k)]) for k in range(2, 12)]
        lines = a_log(path, [written(d, msg) for msg in said])
        with open(path, "wb") as f:
            f.write(b"".join(line + b"\n" for line in lines[1:]))
        self.assertEqual(tb.tail.snapshot_lines(path)[0], lines[1:])


if __name__ == "__main__":
    unittest.main()
