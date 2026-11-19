"""The daemon and its two small programs after the third pass of the reviews: what the log
reader gives a pane that opens, how a daemon ends and when it stops itself, where it
keeps its files, what it says. Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import io
import json
import os
import unittest
from unittest import mock
from contextlib import redirect_stdout

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb

bridge, tail = tb.bridge, tb.tail


def read(*argv):
    """What tail.py answers to these arguments: its header and its body."""
    raw = io.BytesIO()
    out = io.TextIOWrapper(raw, encoding="utf-8", write_through=True)
    with redirect_stdout(out):
        tail.fast_tail(list(argv))
    head, _, body = raw.getvalue().partition(b"\n")
    return json.loads(head), body


class AFirstReadOfTheSizeAskedFor(unittest.TestCase):
    """A pane on a slow link asks for less in one answer: of a log's start as well."""

    def test_a_first_read_stops_at_the_size_asked_for_and_the_reader_goes_on_from_there(self):
        lines = [b'{"s":%d,"t":1,"k":"c","d":{"type":"x","text":"%s"}}\n' % (n, b"z" * 1000) for n in range(1, 31)]
        tb.a_slot("d3k6", lines)
        whole = b"".join(lines)
        head, body = read("d3k6", "0", "--max", "5000")
        # The first line that takes it over the size is the last one.
        count = next(n for n in range(1, 31) if len(b"".join(lines[:n])) > 5000)
        self.assertEqual((count, body), (5, b"".join(lines[:5])))
        self.assertEqual((head.get("snapshot"), head.get("more"), head["from"], head["o"]), (True, True, 0, len(body)))
        # What follows comes with plain reads of the same size, and nothing is lost.
        at, rest = head["o"], b""
        while at < len(whole):
            head, more = read("d3k6", str(at), "--max", "5000")
            self.assertLessEqual(len(more), 5000)
            self.assertGreater(head["o"], at)
            rest += more
            at = head["o"]
        self.assertEqual(body + rest, whole)
        # Asked for nothing in particular, a first read is the whole of a log this small;
        # asked for more than one answer may hold, it is what one answer may hold.
        head, body = read("d3k6", "0")
        self.assertEqual((body, head.get("more")), (whole, None))
        with mock.patch.object(tail, "MAX_SNAPSHOT", 3000):
            head, body = read("d3k6", "0", "--max", "999999")
        self.assertEqual((body, head.get("more")), (b"".join(lines[:3]), True))

    def test_a_line_longer_than_the_size_asked_for_still_passes(self):
        lines = [b'{"s":1,"t":1,"k":"c","d":{"type":"x","text":"%s"}}\n' % (b"z" * 9000), b'{"s":2,"t":1,"k":"c","d":{"type":"y"}}\n']
        tb.a_slot("d3k6b", lines)
        head, body = read("d3k6b", "0", "--max", "1000")
        self.assertEqual((body, head["o"], head.get("more")), (lines[0], len(lines[0]), True))


def stopped(parent=None, **more):
    return tb.stream({"type": "message_stop"}, parent, **more)


def given_up(message, index, parent=None):
    """The end Claude Code writes itself for a response it stopped reading: the blocks
    from `index` on get no message."""
    return stopped(parent, api_message_id=message, abandoned_blocks={"api_message_id": message, "from_block_index": index})


def begun(index, kind="text", parent=None):
    return tb.stream({"type": "content_block_start", "index": index, "content_block": {"type": kind}}, parent)


def whole(message, *blocks):
    return json.dumps({"s": 0, "t": 1, "k": "c", "d": {"type": "assistant", "message": {"id": message, "content": list(blocks)}}},
                      separators=(",", ":")).encode()


def shape(line):
    """A kept line in few words: what it is, and of a piece its block and its text."""
    d = json.loads(line)["d"]
    event = d.get("event") or {}
    if event.get("type") == "content_block_delta":
        return (event["index"], event["delta"].get("text") or event["delta"].get("thinking"))
    return event.get("type") or d["type"]


class ASnapshotOfAResponseThatWasGivenUp(unittest.TestCase):
    """Claude Code closes a response whose stream stalled and says which of its blocks get
    no message; the pane takes those out. A pane that opens later must be told too: the
    same request tried again without streaming brings messages and no new beginning, and
    what the first try had begun stayed as rows that nothing ended."""

    def kept(self, name, lines):
        slot = tb.a_slot(name, [line + b"\n" for line in lines])
        return [shape(line) for line in tail.snapshot_lines(os.path.join(slot, "events.jsonl"))[0]]

    def test_the_line_that_names_the_blocks_without_a_message_stays_with_their_pieces(self):
        start = tb.stream({"type": "message_start", "message": {"id": "msg_a"}})
        thought = tb.stream({"type": "content_block_delta", "index": 0, "delta": {"type": "thinking_delta", "thinking": "hm"}})
        lines = [
            b'{"s":0,"t":1,"k":"b","d":{"type":"bridge"}}',
            # A thought that came whole, then an answer and a call the stream stalled in.
            start, begun(0, "thinking"), thought, whole("msg_a", {"type": "thinking", "thinking": "hm"}),
            tb.stream({"type": "content_block_stop", "index": 0}),
            begun(1), tb.piece(1, "Half an "), tb.piece(1, "ans"), begun(2, "tool_use"), given_up("msg_a", 1),
            # The same request without streaming: messages under another name, no beginning.
            whole("msg_b", {"type": "text", "text": "The whole answer"}),
            # A response that ended as they all do loses its pieces and its end, as before.
            tb.stream({"type": "message_start", "message": {"id": "msg_c"}}), begun(0), tb.piece(0, "later"),
            whole("msg_c", {"type": "text", "text": "later"}), tb.stream({"type": "content_block_stop", "index": 0}), stopped(),
        ]
        self.assertEqual(self.kept("d3k3a", lines), [
            "bridge", "message_start", "content_block_start", "assistant", "content_block_start", (1, "Half an "), (1, "ans"),
            "content_block_start", "message_stop", "assistant", "message_start", "content_block_start", "assistant"])

    def test_an_agents_response_is_told_from_claudes_own(self):
        agent = "toolu_1"
        lines = [
            b'{"s":0,"t":1,"k":"b","d":{"type":"bridge"}}',
            tb.stream({"type": "message_start", "message": {"id": "msg_a"}}), begun(0), tb.piece(0, "Claude's"),
            tb.stream({"type": "message_start", "message": {"id": "msg_s"}}, agent), begun(0, parent=agent),
            tb.piece(0, "the agent's", agent), given_up("msg_s", 0, agent),
            whole("msg_a", {"type": "text", "text": "Claude's"}), tb.stream({"type": "content_block_stop", "index": 0}), stopped(),
        ]
        self.assertEqual(self.kept("d3k3b", lines), [
            "bridge", "message_start", "content_block_start", "message_start", "content_block_start", (0, "the agent's"),
            "message_stop", "assistant"])


if __name__ == "__main__":
    unittest.main()
