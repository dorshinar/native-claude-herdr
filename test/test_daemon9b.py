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
                    b'{"source":{"type":"base64","data":"' + b"A" * 2000, b'{"source":{"url":"https://x"},"data":"' + b"A" * 2000 + b'"}'):
            self.assertEqual(bridge.pictures_out(raw), raw)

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


if __name__ == "__main__":
    unittest.main()
