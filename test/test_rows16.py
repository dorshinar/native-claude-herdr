"""Pass 16, the rows lens. 16B2: a workflow that returned a text longer than Claude
Code's cut showed it as a JSON literal: the daemon cut the JSON, not the text."""
import importlib.util
import json
import os
import unittest

spec = importlib.util.spec_from_file_location("bridge_rows16", os.path.join(os.path.dirname(__file__), "..", "mod", "bridge.py"))
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)


class WhatARunReturned(unittest.TestCase):
    def run_of(self, result):
        return {"status": "completed", "result": result}

    def test_a_long_text_is_cut_as_text_and_is_still_json(self):
        text = "# Report\n\n" + "- a finding with a \"quote\" and a line break\n" * 400
        self.assertGreater(len(text), bridge.RUN_RESULT)
        said = bridge.run_returned(self.run_of(text))
        back = json.loads(said)
        self.assertIsInstance(back, str)
        self.assertTrue(back.startswith(text[: bridge.RUN_RESULT]))
        self.assertRegex(back, r"\n\.\.\. \(truncated %d chars\)$" % (len(text) - bridge.RUN_RESULT))

    def test_a_short_text_and_any_other_value_go_as_they_did(self):
        self.assertEqual(bridge.run_returned(self.run_of("ok")), '"ok"')
        self.assertEqual(bridge.run_returned(self.run_of({"a": 1})), '{"a":1}')
        big = {"rows": ["x" * 50] * 400}
        said = bridge.run_returned(self.run_of(big))
        self.assertTrue(said.startswith('{"rows":["xxxx'))
        self.assertRegex(said, r"\n\.\.\. \(truncated \d+ chars\)$")
        self.assertIsNone(bridge.run_returned(self.run_of(None)))


def _t(s):
    return "2026-11-22T10:%02d:%02d.000Z" % divmod(s, 60)


def _msg(role, u, parent, s, text="t", **more):
    return dict({"type": role, "uuid": u, "parentUuid": parent, "sessionId": "s", "timestamp": _t(s),
                 "message": dict({"role": role, "content": [{"type": "text", "text": text}]}, **({"id": "m" + u} if role == "assistant" else {}))}, **more)


def _boundary(u, after, s, kept, anchor):
    return {"type": "system", "subtype": "compact_boundary", "uuid": u, "parentUuid": None, "logicalParentUuid": after, "timestamp": _t(s),
            "content": "Conversation compacted",
            "compactMetadata": {"trigger": "auto", "preTokens": 5, "preservedSegment": {"headUuid": kept[0], "anchorUuid": anchor, "tailUuid": kept[-1]},
                                "preservedMessages": {"anchorUuid": anchor, "uuids": kept, "allUuids": kept}}}


class GoBackOnAMessageStoredAnew(unittest.TestCase):
    """16D1 (behind Claude Code's flag for messages stored anew; a regression of 15B2's
    fix): where the compaction KEPT the message's first row and the row stored anew is
    on Claude Code's chain as well, "Go back" on the message ended the conversation at
    the message itself: it stayed on screen and went into the box too."""

    HEAD = [_msg("user", "u1", None, 0, "first"), _msg("assistant", "a2", "u1", 5, "answer"), _msg("user", "sent-3", "a2", 60, "the message")]
    ANEW = [_msg("user", "S5", "B4", 121, "summary", isCompactSummary=True), _msg("user", "fresh-6", "S5", 122, "the message", sentAsUuid="sent-3")]

    def before(self, rows):
        import tempfile
        with tempfile.TemporaryDirectory(prefix="mc-rows16-") as folder:
            path = os.path.join(folder, "s.jsonl")
            with open(path, "w", encoding="utf-8") as f:
                for e in rows:
                    f.write(json.dumps(e) + "\n")
            before = bridge.parent_of(path, "sent-3")
            return before, [e.get("uuid") for e in bridge.read_history(path, leaf=before)[0]]

    def test_the_first_row_kept_and_the_stored_anew_row_last(self):
        kept = [_boundary("B4", "sent-3", 120, ["a2", "sent-3"], "S5")]
        self.assertEqual(self.before(self.HEAD + kept + self.ANEW), ("a2", ["u1", "a2"]))

    def test_the_same_with_claudes_answer_and_with_the_first_row_not_kept(self):
        kept = [_boundary("B4", "sent-3", 120, ["a2", "sent-3"], "S5")]
        self.assertEqual(self.before(self.HEAD + kept + self.ANEW + [_msg("assistant", "a7", "sent-3", 130, "done")]), ("a2", ["u1", "a2"]))
        only = [_boundary("B4", "sent-3", 120, ["a2"], "S5")]
        self.assertEqual(self.before(self.HEAD + only + self.ANEW), ("a2", ["u1", "a2"]))


class ARunsFileIsBounded(unittest.TestCase):
    def test_the_bound_is_megabytes_not_tens_of_them(self):
        # (16D2: 30 MB of small values held the reader thread for 5 s, a card behind it.)
        self.assertLessEqual(bridge.RUN_FILE, 4 * 1024 * 1024)


if __name__ == "__main__":
    unittest.main()
