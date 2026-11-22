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


if __name__ == "__main__":
    unittest.main()
