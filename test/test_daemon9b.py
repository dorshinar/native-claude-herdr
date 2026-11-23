"""The daemon after the fifth pass: a file read from its end by one loop, an agent's file
full of pictures, the words of a long message read back whole, what a copy of a
conversation costs, one look at the folder at a time, a loop's wake-up that is not
coming after a start, and Send now while a command of the person's still waits.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import base64
import io
import json
import os
import random
import tempfile
import threading
import time
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb
import test_daemon4 as t4
import test_daemon5 as t5
import test_daemon6 as t6
import test_daemon7 as t7
import test_daemon8 as t8
import test_feat1 as f1
import test_feat2 as f2

bridge = tb.bridge


def lines_of(data, end=None, floor=0):
    """The lines of a file's bytes that begin after `floor` and before `end`, the last one
    first, each with its place: what reading the whole file and cutting it up gives."""
    end = len(data) if end is None else end
    found, place = [], 0
    for line in data[:end].split(b"\n"):
        found.append((place, line))
        place += len(line) + 1
    return [one for one in reversed(found) if not floor or one[0] > floor] if end > floor else []


class AFileReadFromItsEnd(unittest.TestCase):
    """`lines_back` (an agent's last messages, the log's last word of Claude Code's state)
    and `lines_before` (a page of an agent's steps) were one loop written twice, the
    second with the places added (5H5). One loop now, with where to end and how far back
    to go; `lines_back` asks it. And a line of many reads is put together once: it was
    joined and cut up again at every read, and one of 16 MB took a second (5P4)."""

    def test_both_give_the_lines_a_whole_reading_gives(self):
        chance = random.Random(11)
        for n in range(300):
            parts = [bytes(chance.choice(b"abc {}\"") for _ in range(chance.choice([0, 1, 5, 60, 300, 2000]))) for _ in range(chance.randint(0, 30))]
            data = b"\n".join(parts) + (b"\n" if chance.random() < 0.6 else b"")
            step = chance.choice([1, 2, 7, 64, 256, 4096])
            most = chance.choice([None, 0, 1, 10, 500, 5000, len(data), len(data) + 5])
            end = chance.randint(0, len(data))
            floor = chance.choice([0, 0, 1, 7, len(data) // 2])
            said = "file %d: %d bytes, %d at a time, the last %r, before %d, after %d" % (n, len(data), step, most, end, floor)
            self.assertEqual(list(bridge.lines_before(io.BytesIO(data), end, step, floor)), lines_of(data, end, floor), said)
            self.assertEqual(list(bridge.lines_back(io.BytesIO(data), step, most)),
                             [line for _place, line in lines_of(data, None, max(0, len(data) - most) if most else 0)], said)

    def test_there_is_one_loop(self):
        asked = []
        real = bridge.lines_before

        def before(f, end, step, floor=0):
            asked.append((end, step, floor))
            return real(f, end, step, floor)

        data = b"one\ntwo\nthree\n"
        with mock.patch.object(bridge, "lines_before", before):
            self.assertEqual(list(bridge.lines_back(io.BytesIO(data), 4)), [b"", b"three", b"two", b"one"])
            self.assertEqual(list(bridge.lines_back(io.BytesIO(data), 4, 7)), [b"", b"three"])
        self.assertEqual(asked, [(14, 4, 0), (14, 4, 7)])

    def test_a_line_of_many_reads_is_put_together_once(self):
        # (No clock: what each read's bytes are searched with is watched. Joined to all
        # that was read of the line so far and searched again, a line of 4,000 reads
        # had its bytes copied and searched two thousand times over.)
        searched = []

        class Read(bytes):
            def split(self, *how):
                searched.append(len(self))
                return bytes(self).split(*how)

        class Watched(io.BytesIO):
            def read(self, size=-1):
                return Read(super().read(size))

        long = b"first\n" + b"x" * 400000 + b"\nlast\n"
        got = list(bridge.lines_before(Watched(long), len(long), 100))
        self.assertEqual([(place, len(line)) for place, line in got], [(400012, 0), (400007, 4), (6, 400000), (0, 5)])
        self.assertEqual((len(searched), max(searched or [0])), (4001, 100))


def picture(size, n=0, order=("type", "media_type", "data")):
    """A picture as a session's file has it: base64 text of about `size` characters."""
    text = base64.b64encode(random.Random(n).randbytes(size * 3 // 4)).decode()
    source = {"type": "base64", "media_type": "image/png", "data": text}
    return {"type": "image", "source": {k: source[k] for k in order}}


def shot(n, agent="aa11bb", size=40000, **how):
    """The nth message of an agent: the answer to a call that read a screenshot."""
    e = f1.answer("%s-t%d" % (agent, n), "%s-t%d" % (agent, n - 1) if n else None, "toolu_%s_%d" % (agent, n))
    e["message"]["content"][0]["content"] = [picture(size, n, **how)]
    return dict(e, isSidechain=True)


def an_agent_of(lines, session, agent="aa11bb", path=None):
    """A conversation whose agent's own file holds these lines, written as Claude Code
    writes them (no blank between a name and what it names); or an agent's file beside
    the conversation's that is at `path`."""
    path = path or tb.transcript(session, tempfile.mkdtemp(prefix="mc-test-cwd-"), f1.CONVERSATION)
    folder = os.path.join(os.path.splitext(path)[0], "subagents")
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, "agent-%s.jsonl" % agent), "w") as f:
        for e in [{"type": "user", "uuid": agent + "-p", "parentUuid": None, "isSidechain": True, "agentId": agent, "message": {"role": "user", "content": "Look around"}}] + lines:
            f.write(json.dumps(e, separators=(",", ":")) + "\n")
    return path


class AnAgentFullOfPictures(unittest.TestCase):
    """An agent's file is read from its end within bounds (4T2, 4K1), and both bounds
    counted the wrong thing where its steps are screenshots (5P4). The log's reading
    took the file's last 4 MB as they are, which pictures fill though the log has none
    of their bytes: an agent of sixty screenshots of 1.5 MB was read back with four of
    its last sixty steps (of 4 MB: none). A page of steps for the pane ended by the
    steps it kept and never by what was read for them: sixty steps of 4 MB were 240 MB
    read, thirty lines of 16 MB took 22.9 s of the 30 the pane gives a call. Now a
    picture's bytes are taken out of a line before the line is read; the log's reading
    counts what is left, and both read no more than AGENT_READ of the file as it is. A
    page that ended there says so (`unread`)."""

    def test_a_pictures_bytes_are_taken_out_of_a_line_before_it_is_read(self):
        blobs = tempfile.mkdtemp(prefix="mc-test-blobs-")
        for order in (("type", "media_type", "data"), ("data", "media_type", "type"), ("type", "data", "media_type")):
            e = shot(1, size=6000, order=order)
            e["message"]["content"][0]["content"] += [{"type": "text", "text": 'it says "source":{"data":"x"} and } and {'}, picture(40, 2), picture(3000, 3, order=order)]
            raw = json.dumps(e, separators=(",", ":")).encode()
            slim = bridge.pictures_out(raw, blobs)
            self.assertLess(len(slim), 1200, order)
            # What the log makes of the line is the same either way: the size said, the bytes in their file.
            whole = bridge.shrink(e, blobs, 16000)
            self.assertEqual(bridge.shrink(json.loads(slim), blobs, 16000), whole, order)
            kept = [part["source"] for part in whole["message"]["content"][0]["content"] if part["type"] == "image"]
            self.assertEqual([(part["bytes"], part["data"]) for part in kept], [(4500, ""), (30, ""), (2250, "")])
            with open(kept[0]["path"], "rb") as f:
                self.assertEqual(f.read(), base64.b64decode(e["message"]["content"][0]["content"][0]["source"]["data"]))
            # Without a folder for them only the size is said.
            bare = json.loads(bridge.pictures_out(raw))["message"]["content"][0]["content"]
            self.assertEqual([part["source"].get("bytes") for part in bare if part["type"] == "image"], [4500, None, 2250])
            self.assertEqual([part["source"].get("path") for part in bare if part["type"] == "image"], [None, None, None])
        # A line with no picture is the line; text that only looks like one is left to whoever reads it.
        for raw in (b'{"type":"user","message":{"content":"plain"}}', b'{"source":{"type":"text","data":"' + b"not base64! " * 200 + b'"}}',
                    b'{"source":{"type":"base64","data":"' + b"A" * 2000, b'{"content":"' + b"A" * 2000 + b'","text":"say \\"data\\":\\"' + b"A" * 2000 + b'\\""}'):
            self.assertEqual(bridge.pictures_out(raw), raw)

    def test_the_copy_the_tool_keeps_of_a_picture_goes_too(self):
        # (2.1.328 writes a picture that was read twice into the answer's line: for Claude, and as what the tool gave.)
        e = shot(1, size=6000)
        text = e["message"]["content"][0]["content"][0]["source"]["data"]
        e["toolUseResult"] = {"type": "image", "file": {"base64": text, "type": "image/png", "originalSize": 4500, "dimensions": {"originalWidth": 1280}}}
        raw = json.dumps(e, separators=(",", ":")).encode()
        got = json.loads(bridge.pictures_out(raw))
        self.assertLess(len(bridge.pictures_out(raw)), 600)
        self.assertEqual(got["toolUseResult"], {"type": "image", "file": {"base64": "", "type": "image/png", "originalSize": 4500, "dimensions": {"originalWidth": 1280}}})
        self.assertEqual(got["message"]["content"][0]["content"][0]["source"], {"type": "base64", "media_type": "image/png", "data": "", "bytes": 4500})
        # Base64 under the name outside a picture's own part (what a server's tool gave) is emptied, with no size made up.
        self.assertEqual(bridge.pictures_out(b'{"source":{"url":"https://x"},"data":"' + b"A" * 2000 + b'"}'), b'{"source":{"url":"https://x"},"data":""}')

    def test_a_picture_taken_out_already_keeps_its_size_and_its_file(self):
        # (The log shrinks what it writes: a second time over the same picture said 0 bytes and lost its file.)
        once = bridge.shrink(picture(4000), tempfile.mkdtemp(prefix="mc-test-blobs-"), 16000)
        self.assertEqual((once["source"]["bytes"], os.path.exists(once["source"]["path"])), (3000, True))
        self.assertEqual(bridge.shrink(once, tempfile.mkdtemp(prefix="mc-test-blobs-"), 16000), once)

    def test_the_log_gets_an_agents_last_steps_however_large_their_pictures(self):
        # Sixty screenshots of 40,000 characters, where the log reads the file's last 100,000 bytes: two of them fit.
        lines = [shot(n) for n in range(60)]
        with mock.patch.object(bridge, "AGENT_TAIL", 100000):
            d, _path, logged = f1.picked_up("d9p4a", f1.CONVERSATION, {})
            path = an_agent_of(lines, "sess-d9p4a2")
            got = bridge.agent_history(os.path.splitext(path)[0], "aa11bb", "toolu_agent", blobs=d.log.blobs)
        self.assertEqual([e["uuid"] for e in got], ["aa11bb-t%d" % n for n in range(60)])
        sources = [e["message"]["content"][0]["content"][0]["source"] for e in got]
        self.assertEqual({(s["data"], s["bytes"]) for s in sources}, {("", 30000)})
        # The pictures of the file's last bytes are kept beside the log, as they were; of those before, the size is said.
        self.assertEqual([n for n, s in enumerate(sources) if s.get("path")], [58, 59])
        with open(sources[59]["path"], "rb") as f:
            self.assertEqual(f.read(), base64.b64decode(lines[59]["message"]["content"][0]["content"][0]["source"]["data"]))
        # In the log each is as it was read: its size and its file survive the log's own shrinking.
        line = json.loads(d.log.line("h", got[59], bridge.AGENT_STRING))["d"]
        self.assertEqual(line["message"]["content"][0]["content"][0]["source"], sources[59])

    def test_no_more_of_a_file_is_read_than_the_bound_pictures_and_all(self):
        path = an_agent_of([shot(n) for n in range(60)], "sess-d9p4b")
        folder = os.path.splitext(path)[0]
        with mock.patch.object(bridge, "AGENT_TAIL", 100000), mock.patch.object(bridge, "AGENT_READ", 500000):
            got = [e["uuid"] for e in bridge.agent_history(folder, "aa11bb", "toolu_agent")]
        self.assertEqual((got[-1], 11 <= len(got) <= 12), ("aa11bb-t59", True), got)
        # What is not a picture counts as it always did.
        large = an_agent_of([t6.wrote(n, size=3000) for n in range(100)], "sess-d9p4b2")
        with mock.patch.object(bridge, "AGENT_TAIL", 20000):
            got = [e["uuid"] for e in bridge.agent_history(os.path.splitext(large)[0], "aa11bb", "toolu_agent")]
        self.assertEqual((got[-1], 4 <= len(got) <= 6), ("aa11bb-t99", True), got)

    def test_all_the_agents_of_one_reading_share_what_is_read_beyond_their_last_bytes(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        entries = [tb.said_by("user", "u1", None, "Use agents")]
        for n in range(4):
            entries += [f1.call("c%d" % n, entries[-1]["uuid"], "toolu_a%d" % n, description="Look", prompt="Look"),
                        f1.answer("r%d" % n, "c%d" % n, "toolu_a%d" % n, "Done.", agentId="agent%d" % n, status="completed")]
        path = tb.transcript("sess-d9p4c", cwd, entries)
        for n in range(4):
            an_agent_of([shot(k, "agent%d" % n) for k in range(30)], None, "agent%d" % n, path)
        d = tb.a_daemon("d9p4c", cwd=cwd, resume="sess-d9p4c")
        # Each file is 1.2 MB: the first two read (the newest) use the room up, the others get their last bytes.
        with mock.patch.object(bridge, "AGENT_TAIL", 100000), mock.patch.object(bridge, "AGENTS_ROOM", 2000000):
            d.spawn(d.session_id)
        steps = {}
        for e in tb.log_of(d):
            if e["k"] == "h" and e["d"].get("parent_tool_use_id"):
                steps.setdefault(e["d"]["parent_tool_use_id"], []).append(e["d"]["uuid"])
        self.assertEqual({tool: len(got) for tool, got in steps.items()}, {"toolu_a3": 30, "toolu_a2": 22, "toolu_a1": 2, "toolu_a0": 2})

    def test_a_page_ends_by_what_was_read_for_it_and_says_so(self):
        path = an_agent_of([shot(n) for n in range(60)], "sess-d9p4d")
        folder = os.path.splitext(path)[0]
        whole = bridge.steps_page(folder, "aa11bb", limit=60)
        self.assertEqual((len(whole["steps"]), whole["before"], sorted(whole)), (60, None, ["before", "steps"]))
        with mock.patch.object(bridge, "AGENT_READ", 500000):
            page = bridge.steps_page(folder, "aa11bb", limit=60)
            got = [e["uuid"] for e in page["steps"]]
            self.assertEqual((got[-1], 12 <= len(got) <= 13, page["unread"]), ("aa11bb-t59", True, True), got)
            # The next page goes on where this one ended, and the last one says that nothing is unread.
            seen = list(got)
            while page["before"] is not None:
                page = bridge.steps_page(folder, "aa11bb", before=str(page["before"]), limit=60)
                self.assertEqual(page.get("unread"), None if page["before"] is None else True)
                seen = [e["uuid"] for e in page["steps"]] + seen
            self.assertEqual(seen, ["aa11bb-t%d" % n for n in range(60)])
            # A page that ended there on the agent's first step has nothing before it: nothing is unread.
            few = an_agent_of([shot(n) for n in range(len(got))], "sess-d9p4d3")
            page = bridge.steps_page(os.path.splitext(few)[0], "aa11bb", limit=60)
            self.assertEqual((len(page["steps"]), page["before"], "unread" in page), (len(got), None, False))
        # So for long strings that are no pictures: by what is read of them.
        words = an_agent_of([t6.wrote(n, size=30000) for n in range(40)], "sess-d9p4d2")
        with mock.patch.object(bridge, "STEPS_READ", 200000):
            page = bridge.steps_page(os.path.splitext(words)[0], "aa11bb", limit=60)
        self.assertEqual((page["steps"][-1]["uuid"], 6 <= len(page["steps"]) <= 7, page["unread"]), ("aa11bb-t39", True, True))
        # A page that holds what was asked for is not short, whatever is before it.
        page = bridge.steps_page(folder, "aa11bb", limit=10)
        self.assertEqual((len(page["steps"]), "unread" in page, page["before"] is not None), (10, False, True))

    def test_a_page_of_pictures_reads_none_of_their_bytes_as_json(self):
        path = an_agent_of([shot(n, size=400000) for n in range(12)], "sess-d9p4e")
        read = []
        real = bridge.history_line

        def line(raw):
            read.append(len(raw))
            return real(raw)

        with mock.patch.object(bridge, "history_line", line):
            page = t7.steps_of(path, "aa11bb")
        self.assertEqual(([e["message"]["content"][0]["content"][0]["source"] for e in page["steps"]],
                          max(read) < 2000), ([{"type": "base64", "media_type": "image/png", "data": "", "bytes": 300000}] * 12, True))
        # The page before the oldest step the pane has is found the same way.
        with mock.patch.object(bridge, "history_line", line):
            page = t7.steps_of(path, "aa11bb", "--before", "aa11bb-t6", "--limit", "3")
        self.assertEqual(([e["uuid"] for e in page["steps"]], max(read) < 2000), (["aa11bb-t3", "aa11bb-t4", "aa11bb-t5"], True))


def marked(size, mark="MIDDLE"):
    """Words of that many characters with a mark in their middle."""
    half = (size - len(mark)) // 2
    return "a" * half + mark + "z" * (size - len(mark) - half)


def typed(uuid, parent, text):
    """A message as a terminal's Claude Code keeps what was typed there: one string."""
    return {"type": "user", "uuid": uuid, "parentUuid": parent, "sessionId": "s", "message": {"role": "user", "content": text}}


class TheWordsOfALongMessage(unittest.TestCase):
    """Every string that goes into the log is cut in its middle beyond a length ("…
    [N characters cut] …"): 60,000 characters when it is said, 16,000 when the
    conversation is read back from its file. The cut was made for what tools are given
    and answer, and it took the words too: after any daemon's start a pasted message or
    an answer of more than 16,000 characters had lost its middle, the rows take the
    log's copy for the text, and "Go back to before this message" put that copy into
    the box to be sent again (a message of 24,698 characters came back as 16,027 with
    the note in it). The words of the person's and of Claude's messages are read back
    as long as they are when said, and the answer to a rewind of the conversation has
    the message's words from the file, whole (5B1)."""

    LONG = marked(24698)

    def read_back(self, slot, entries, files=None):
        _d, _path, logged = f1.picked_up(slot, entries, files or {})
        return {e["uuid"]: e for e in logged}

    def test_a_message_and_an_answer_read_back_have_their_middle(self):
        answer = marked(50000, "ANSWER")
        got = self.read_back("d9b1a", [tb.said_by("user", "u1", None, self.LONG), tb.said_by("assistant", "a1", "u1", answer),
                                         typed("u2", "a1", self.LONG), tb.said_by("assistant", "a2", "u2", "ok")])
        self.assertEqual(got["u1"]["message"]["content"], [{"type": "text", "text": self.LONG}])
        self.assertEqual(got["a1"]["message"]["content"], [{"type": "text", "text": answer}])
        self.assertEqual(got["u2"]["message"]["content"], self.LONG)

    def test_they_are_cut_where_they_are_when_they_are_said(self):
        # (Past half a million characters since 5B6: see test_daemon10.)
        huge = marked(bridge.WORDS + 5000)
        got = self.read_back("d9b1b", [tb.said_by("user", "u1", None, huge), tb.said_by("assistant", "a1", "u1", "ok")])
        self.assertEqual(got["u1"]["message"]["content"][0]["text"], bridge.shrink(bridge.Said(huge)))
        self.assertEqual(len(bridge.shrink(bridge.Said(huge))), bridge.WORDS + len("\n… [5000 characters cut] …\n"))

    def test_what_a_tool_was_given_and_what_it_answered_are_cut_as_before(self):
        entries = [tb.said_by("user", "u1", None, "write it"),
                   f1.call("a1", "u1", "toolu_w", "Write", file_path="/x/a.txt", content="c" * 40000),
                   f1.answer("u2", "a1", "toolu_w", "r" * 40000, stdout="o" * 40000),
                   {"type": "user", "uuid": "u3", "parentUuid": "u2", "sessionId": "s",
                    "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_x", "content": [{"type": "text", "text": "t" * 40000}]}]}},
                   {"type": "assistant", "uuid": "a2", "parentUuid": "u3", "sessionId": "s",
                    "message": {"id": "msg-a2", "role": "assistant", "content": [{"type": "thinking", "thinking": "h" * 40000, "signature": "s"}]}},
                   {"type": "system", "uuid": "s1", "parentUuid": "a2", "subtype": "local_command", "content": "l" * 40000}]
        got = self.read_back("d9b1c", entries)
        cut = 16000 + len("\n… [24000 characters cut] …\n")
        self.assertEqual([len(got["a1"]["message"]["content"][0]["input"]["content"]), len(got["u2"]["message"]["content"][0]["content"]),
                          len(got["u2"]["toolUseResult"]["stdout"]), len(got["u3"]["message"]["content"][0]["content"][0]["text"]),
                          len(got["a2"]["message"]["content"][0]["thinking"]), len(got["s1"]["content"])], [cut] * 6)

    def test_an_agents_steps_are_cut_as_short_as_before(self):
        said = dict(tb.said_by("assistant", "aa11bb-t1", None, "w" * 30000), isSidechain=True)
        _d, _path, logged = f1.picked_up("d9b1d", f1.CONVERSATION, {"aa11bb": [said]})
        step = [e for e in logged if e.get("parent_tool_use_id")][0]
        self.assertEqual(len(step["message"]["content"][0]["text"]), bridge.AGENT_STRING + len("\n… [28000 characters cut] …\n"))

    def test_a_log_that_starts_over_reads_them_back_the_same(self):
        talk = t5.Course("d9b1e")
        talk.turn()
        talk.file[0] = dict(talk.file[0], message={"role": "user", "content": [{"type": "text", "text": self.LONG}]})
        tb.transcript(talk.session, talk.d.cwd, talk.file)
        with t4.quiet():
            self.assertTrue(talk.d.log_over())
        first = [e["d"] for e in talk.lines() if e["k"] == "h"][0]
        self.assertEqual(first["message"]["content"], [{"type": "text", "text": self.LONG}])

    def test_a_message_the_turn_took_in_too(self):
        took = {"type": "attachment", "uuid": "minted-1", "parentUuid": "a1", "sessionId": "s",
                "attachment": {"type": "queued_command", "prompt": self.LONG, "source_uuid": "sent-1", "origin": {"kind": "human"}}}
        got = self.read_back("d9b1f", [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1"), took, tb.said_by("assistant", "a2", "minted-1")])
        self.assertEqual(got["sent-1"]["message"]["content"], self.LONG)

    def rewound(self, slot, entries, uuid, **how):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-" + slot, cwd, entries)
        d = tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot)
        d.spawn(d.session_id)
        return d, d.handle(dict({"op": "rewind", "uuid": uuid, "conversation": True}, **how))

    def test_a_rewind_answers_with_the_messages_words_from_the_file(self):
        # Longer than the log keeps of any string: the row has it cut, the answer whole.
        huge = marked(bridge.WORDS + 20000)
        entries = [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1"), tb.said_by("user", "u2", "a1", huge), tb.said_by("assistant", "a2", "u2")]
        d, reply = self.rewound("d9b1g", entries, "u2")
        self.assertEqual(reply, {"ok": True, "text": huge})
        self.assertNotEqual([e["d"] for e in tb.log_of(d) if e["k"] == "h" and e["d"]["uuid"] == "u2"][0]["message"]["content"][0]["text"], huge)
        self.assertEqual(tb.flag(d.started[-1].argv, "--resume-session-at"), "a1")
        # For a copy too, and for the conversation's first message (a new conversation begins).
        self.assertEqual(self.rewound("d9b1g2", entries, "u2", fork=True)[1], {"ok": True, "text": huge})
        self.assertEqual(self.rewound("d9b1g3", [tb.said_by("user", "u1", None, huge), tb.said_by("assistant", "a1", "u1")], "u1")[1], {"ok": True, "text": huge})

    def test_the_words_are_what_the_row_reads(self):
        parts = {"type": "user", "uuid": "u2", "parentUuid": "a1", "sessionId": "s",
                 "message": {"role": "user", "content": [{"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "aGVsbG8="}},
                                                         {"type": "text", "text": "look at this"}, {"type": "text", "text": "@/x/notes.md"}]}}
        took = {"type": "attachment", "uuid": "minted-1", "parentUuid": "a1", "sessionId": "s",
                "attachment": {"type": "queued_command", "prompt": [{"type": "text", "text": self.LONG}], "source_uuid": "sent-1"}}
        self.assertEqual([bridge.words_of(e) for e in (parts, typed("u3", "a1", " typed in a terminal\n"), took)],
                         ["look at this\n@/x/notes.md", " typed in a terminal\n", self.LONG])
        # No words of the person's: a picture alone, a command as Claude Code tells it, an answer of a tool, an entry that is no message.
        picture_alone = dict(parts, message={"role": "user", "content": parts["message"]["content"][:1]})
        for e in (picture_alone, typed("u4", "a1", "<bash-input>ls -la</bash-input>"),
                  typed("u5", "a1", "<command-message>loop</command-message>\n<command-name>/loop</command-name>"), typed("u6", "a1", "<command-name>/context</command-name>"),
                  f1.answer("u7", "a1", "toolu_1", "ok"), {"type": "progress", "uuid": "p1"}, typed("u8", "a1", "")):
            self.assertIsNone(bridge.words_of(e), e)

    def test_a_rewind_to_before_a_command_of_the_persons_answers_as_before(self):
        # (Its row reads "!ls -la"; the file has Claude Code's account of it, which is nothing to put into the box.)
        entries = [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1"), typed("sh1", "a1", "<bash-input>ls -la</bash-input>"),
                   typed("sh1-out", "sh1", "<bash-stdout>a.txt</bash-stdout><bash-stderr></bash-stderr>")]
        self.assertEqual(self.rewound("d9b1h", entries, "sh1")[1], {"ok": True})


class WhatACopyCosts(unittest.TestCase):
    """The daemon stamps each turn's end with what the turn cost: what the session's cost
    grew by since the daemon last heard it, counted on from the cost the session's file
    says when the conversation is picked up (4G4). The count only ever rose: a Claude
    Code that counted anew from nothing (it goes on from the cost the file says for the
    session of the conversation's last message, and only from a word it takes for
    sound: the daemon takes the file's last, whoever wrote it) had every turn stamped $0
    until it had spent more than the conversation before it. A total below the last one
    is a new count (5D3). (A copy made with --fork-session goes on from the cost of
    what it was copied from, as a conversation picked up again does: seen with
    2.1.328, where the copy's first turn's end said $0.0889 after the original's
    $0.0859. Both are counted on, as before.)"""

    def picked_up(self, slot, cost):
        """A daemon started on a conversation whose file says what it has cost."""
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-" + slot, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1"),
                                            {"type": "cost-state", "sessionId": "sess-" + slot, "totalCostUSD": cost}])
        d = tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot)
        d.spawn(d.session_id)
        d.note_branch = lambda: None
        self.assertEqual(d.cost, cost)
        return d

    def end(self, d, uuid, total, **more):
        d.on_message(dict({"type": "result", "subtype": "success", "uuid": uuid, "num_turns": 1, "total_cost_usd": total}, **more))
        return t7.results(tb.log_of(d))[-1]

    def test_a_claude_code_that_counts_anew_has_its_turns_stamped_with_what_they_cost(self):
        d = self.picked_up("d9d3a", 5.0)
        self.assertEqual(self.end(d, "r1", 0.02), ("r1", 0.02, 0.02))
        self.assertEqual(self.end(d, "r2", 0.05), ("r2", 0.05, 0.03))
        self.assertEqual(d.cost, 0.05)
        # A command of the person's between two turns still costs nothing.
        self.assertEqual(self.end(d, "r-sh", 0.05, num_turns=0), ("r-sh", 0.05, 0.0))

    def test_one_that_goes_on_from_the_files_word_is_counted_on_as_before(self):
        # A conversation picked up again, and a copy of one: the first turn's end says more than the file did.
        d = self.picked_up("d9d3b", 0.0859331)
        self.assertEqual(self.end(d, "r1", 0.0889131), ("r1", 0.0889131, 0.00298))
        # A crashed turn's zeros are no count: the next turn counts from the last real word.
        self.assertEqual(self.end(d, "r2", 0, subtype="error_during_execution"), ("r2", 0, 0.0))
        self.assertEqual(self.end(d, "r3", 0.0989131), ("r3", 0.0989131, 0.01))


class OneListingOfTheFolderAtATime(unittest.TestCase):
    """Every turn's end lists the folder's files anew for the "@" list, off to the side
    (a turn may have made or removed files). A "!" line of the person's is two messages
    to Claude Code and so two ends at once, and each started its own `git ls-files`
    beside the other's: 1.2 s each in a large repository, twice the work for one list
    (5P7). One listing at a time: an end that comes while one is under way starts none."""

    def test_two_ends_at_once_list_the_folder_once(self):
        d, _ = tb.running("d9p7a")
        d.note_branch = lambda: None
        asked, go = [], threading.Event()

        def files(*args):
            asked.append(args)
            go.wait(5)

        with mock.patch.object(bridge, "files_raw", files):
            d.on_message({"type": "result", "subtype": "success", "num_turns": 0})
            d.on_message({"type": "result", "subtype": "success", "num_turns": 0})
            self.assertTrue(tb.until(lambda: asked))
            self.assertFalse(tb.until(lambda: len(asked) > 1, 0.3))
            go.set()
            self.assertTrue(tb.until(lambda: not d.listing.locked()))
            # The next end lists again: where Claude Code runs, which the person said yes to.
            d.on_message({"type": "result", "subtype": "success", "num_turns": 1})
            self.assertTrue(tb.until(lambda: len(asked) == 2))
        self.assertEqual(asked, [(d.cwd, 30, True)] * 2)

    def test_a_listing_that_fails_does_not_hold_the_next_one(self):
        d, _ = tb.running("d9p7b")
        d.note_branch = lambda: None
        asked = []

        def files(*args):
            asked.append(args)
            raise OSError("no such folder")

        with mock.patch.object(bridge, "files_raw", files), mock.patch.object(threading, "excepthook", lambda *a: None):
            for n in (1, 2):
                d.on_message({"type": "result", "subtype": "success", "num_turns": 1})
                self.assertTrue(tb.until(lambda: len(asked) == n and not d.listing.locked()), n)


class ALoopsWakeUpAfterAStart(unittest.TestCase):
    """A start on a conversation takes the conversation's schedules from its file (4V2),
    and took a loop's next wake-up with them: the last ScheduleWakeup answer's time.
    A Claude Code started on the conversation does not have that wake-up. It arms one
    again only from a note its terminal's screen keeps, and the daemon's Claude Code has
    no terminal (seen with 2.1.328: a wake-up set for 17:46:00, a restart on the same
    conversation at 17:43:31, nothing came; nothing is armed by itself after a loop's
    turn that set none either, whatever CLAUDE_CODE_LOOP_KEEPALIVE says). So the daemon
    said "scheduled" until ten minutes after the time: a day unread before it slept,
    and no newer build in its place, for a wake-up that was not coming (5Q4). What a
    schedule call made (CronCreate) Claude Code does pick up, and so does the daemon."""

    def picked_up(self, slot, kept, **opts):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-" + slot, cwd, kept.entries)
        d = tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot, **opts)
        d.spawn(d.session_id)
        return d

    def at_rest(self, d):
        """Whether the daemon would be put to sleep after an hour unread, and whether a newer build replaces it."""
        reply, told = tb.Replace().ensure(d.slot + "-e", dict(d.meta(), file="/somewhere/bridge_0123.py"))
        return bridge.should_reap(3600, d.state, d.pending, d.background, d.wakes.scheduled), told == ["status", "stop"]

    def test_a_loops_next_wake_up_is_not_picked_up_with_the_conversation(self):
        now = bridge.now_ms()
        for name, kept in (
                ("set for a time that is to come", t8.Kept().call("toolu_w1", "ScheduleWakeup", {"scheduledFor": now + t8.HOUR // 3, "clampedDelaySeconds": 1200}, now)),
                ("set for a minute ago", t8.Kept().call("toolu_w1", "ScheduleWakeup", {"scheduledFor": now - 60000}, now - 5 * 60000)),
                ("set again by the turn a wake-up began", t8.Kept().call("toolu_w1", "ScheduleWakeup", {"scheduledFor": now - 60000}, now - 5 * 60000)
                 .woke("loop_wakeup", now - 59000).call("toolu_w2", "ScheduleWakeup", {"scheduledFor": now + 60000}, now - 50000))):
            d = self.picked_up("d9q4a%d" % len(tb.MADE), kept)
            self.assertEqual((d.wakes.until, d.wakes.scheduled, d.meta()["scheduled"], self.at_rest(d)), ({}, False, False, (True, True)), name)

    def test_a_schedule_beside_it_is_picked_up_all_the_same(self):
        now = bridge.now_ms()
        kept = t8.Kept().call("toolu_c1", "CronCreate", t8.every("aa"), now - t8.HOUR).call("toolu_w1", "ScheduleWakeup", {"scheduledFor": now + 60000}, now - 60000)
        d = self.picked_up("d9q4b", kept.call("toolu_c2", "CronCreate", t8.once("bb", now + t8.HOUR), now - 30000))
        self.assertEqual((d.wakes.until, d.wakes.scheduled, self.at_rest(d)), ({"aa": now - t8.HOUR + 30 * t8.DAY, "bb": now + t8.HOUR}, True, (False, False)))

    def test_while_the_claude_code_that_set_it_runs_it_stands_and_a_restart_ends_it(self):
        talk = t4.Talk("d9q4c")
        d = talk.d
        talk.begins()
        at = bridge.now_ms() + 150000
        made, answer = t7.call("ScheduleWakeup", "toolu_w1", delaySeconds=150), t7.answered("toolu_w1", {"scheduledFor": at, "clampedDelaySeconds": 150, "wasClamped": False})
        talk.says(made, answer)
        for said in (made, answer):
            talk.written(dict(said, parentUuid=talk.file[-1]["uuid"], toolUseResult=said.get("tool_use_result"), timestamp=t8.stamp(bridge.now_ms())))
        talk.ends()
        self.assertEqual((d.wakes.until, d.wakes.scheduled, self.at_rest(d)), ({"loop": at}, True, (False, False)))
        # A log that starts over reads the file under the Claude Code that runs on: what it set stands.
        with t4.quiet():
            self.assertTrue(d.log_over())
        self.assertEqual(d.wakes.until, {"loop": at})
        # Claude Code started again on the same conversation: the loop was the other one's.
        d.started[-1].working = False
        self.assertEqual(d.handle({"op": "restart", "resume": True, "reason": "restart"})["ok"], True)
        self.assertEqual((d.wakes.until, d.wakes.scheduled), ({}, False))


class SendNowWhileACommandWaits(unittest.TestCase):
    """Send now asks Claude Code to take a waiting message into the running turn, and
    Claude Code does that only while every message that waits is a person's own: with any
    other among them it stops the turn, and the call the turn waits for with it. A "!"
    line run while Claude works is told to Claude Code in two messages that wait in the
    same queue and are no person's for it (the daemon writes them), and the pane's list
    of what waits has no such line: Send now of the message typed after it stopped the
    turn (seen with 2.1.328: `stopped`, the running command ended, "interrupted"). The
    daemon knows the messages it wrote for a "!" line and which of them Claude Code has
    not begun with: while one waits, Send now is not asked, and the answer says why
    (5Q6)."""

    WHY = "a command you ran is still waiting: Send now would stop Claude instead"

    def a_line_during_a_turn(self, slot):
        d, claude = f2.working(slot)
        self.assertEqual(d.handle({"op": "bash", "command": "true", "uuid": "sh1"}), {"ok": True})
        self.assertTrue(tb.until(lambda: len(f2.frames(claude, "user")) == 3 and not d.shells))
        line = [m["uuid"] for m in f2.frames(claude, "user")][1:]
        self.assertEqual((line[0], [m["message"]["content"][:12] for m in f2.frames(claude, "user")][1:]), ("sh1", ["<bash-input>", "<bash-stdout"]))
        for uuid in line:
            d.on_message({"type": "command_lifecycle", "command_uuid": uuid, "state": "queued"})
        self.assertEqual(d.handle({"op": "user", "text": "say hi", "uuid": "t2", "person": True}), {"ok": True})
        d.on_message({"type": "command_lifecycle", "command_uuid": "t2", "state": "queued"})
        return d, claude, line

    def test_send_now_is_not_asked_while_the_line_waits_and_the_answer_says_why(self):
        d, claude, line = self.a_line_during_a_turn("d9q6a")
        for named in ({"message_uuid": "t2"}, {}):
            self.assertEqual(d.handle(dict({"op": "interrupt", "send_now": True, "wait": 5}, **named)), {"ok": False, "error": self.WHY})
        # Claude Code was asked nothing, the turn runs on, and the log has no request.
        self.assertEqual((claude.asked("interrupt"), claude.working, claude.waits), ([], True, line + ["t2"]))
        self.assertEqual([e for e in f2.logged(d, "control_request", "u") if e["request"].get("subtype") == "interrupt"], [])

    def test_once_claude_code_has_begun_with_the_line_send_now_is_asked_as_before(self):
        d, claude, line = self.a_line_during_a_turn("d9q6b")
        # (Claude Code says of each of the two that it began; one alone still waits.)
        d.on_message({"type": "command_lifecycle", "command_uuid": line[0], "state": "started"})
        self.assertEqual(d.handle({"op": "interrupt", "send_now": True, "message_uuid": "t2", "wait": 5})["ok"], False)
        d.on_message({"type": "command_lifecycle", "command_uuid": line[1], "state": "started"})
        reply = d.handle({"op": "interrupt", "send_now": True, "message_uuid": "t2", "wait": 5})
        self.assertEqual((reply["ok"], reply["response"]["response"]["send_now"]), (True, "delivering"))
        self.assertEqual(claude.asked("interrupt")[-1]["request"], {"subtype": "interrupt", "send_now": True, "message_uuid": "t2"})

    def test_a_line_run_while_claude_rests_holds_nothing_and_a_stop_is_a_stop(self):
        # (Told at once: Claude Code never says that it waits.)
        d, claude = f2.working("d9q6c")
        self.assertEqual(d.handle({"op": "bash", "command": "true", "uuid": "sh1"}), {"ok": True})
        self.assertTrue(tb.until(lambda: len(f2.frames(claude, "user")) == 3 and not d.shells))
        d.handle({"op": "user", "text": "say hi", "uuid": "t2", "person": True})
        self.assertEqual(d.handle({"op": "interrupt", "send_now": True, "message_uuid": "t2", "wait": 5})["ok"], True)
        # Stop is Stop's, whatever waits.
        d, claude, line = self.a_line_during_a_turn("d9q6d")
        d.handle({"op": "interrupt", "cancel_queued": True, "wait": 5})
        self.assertEqual(claude.asked("interrupt")[-1]["request"], {"subtype": "interrupt", "cancel_queued": True})

    def test_the_next_claude_code_knows_nothing_of_the_line(self):
        d, claude, line = self.a_line_during_a_turn("d9q6e")
        self.assertEqual(d.told, line)
        claude.working = False
        self.assertEqual(d.handle({"op": "restart", "resume": False, "reason": "clear"})["ok"], True)
        self.assertEqual((d.told, d.ahead), ([], set()))


if __name__ == "__main__":
    unittest.main()
