"""7C4: the pane starts a daemon on a new conversation for /clear of a conversation that
sleeps (`ensure --wake --fresh`: transport.js `route`, the word `fresh`). Nothing else
asks for `--fresh`: what the pane counts on is held here.
Run: python3 -m unittest discover -s test -p 'test_route12.py'
"""
import base64
import json
import os
import tempfile
import unittest

import test_bridge as tb

bridge = tb.bridge


def start_of(slot, **args):
    """What `ensure` says the slot's next daemon is started with: its options."""
    argv = tb.said(bridge.cmd_ensure, slot, args)["start"]["argv"]
    return json.loads(base64.b64decode(argv[argv.index("--opts") + 1]))


class AStartOnANewConversation(unittest.TestCase):
    def slot_with_a_conversation(self, slot, **kept):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-" + slot, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        os.makedirs(bridge.slot_dir(slot), exist_ok=True)
        bridge.write_json(os.path.join(bridge.slot_dir(slot), "meta.json"),
                          {"session_id": "sess-" + slot, "cwd": cwd, "opts": dict({"cwd": cwd, "resume": "sess-" + slot}, **kept)})
        return cwd

    def test_the_flags_as_the_pane_writes_them(self):
        args, rest = bridge.parse_flags(["r12a", "--cwd", "/w", "--opts", "e30=", "--wake", "--fresh"])
        self.assertEqual((rest, args.get("wake"), args.get("fresh")), (["r12a"], True, True))

    def test_asked_plainly_the_slot_goes_on_with_its_conversation_and_fresh_with_none(self):
        cwd = self.slot_with_a_conversation("r12b")
        self.assertEqual(start_of("r12b", cwd=cwd, wake=True).get("resume"), "sess-r12b")
        self.assertNotIn("resume", start_of("r12b", cwd=cwd, wake=True, fresh=True))

    def test_the_daemon_started_so_begins_a_new_conversation_with_nothing_of_the_old_ones_cut(self):
        # (A conversation that was rewound keeps where it was cut: not the new one's.)
        cwd = self.slot_with_a_conversation("r12c", at="a1", at_end="a1")
        opts = start_of("r12c", cwd=cwd, wake=True, fresh=True)
        d = tb.a_daemon("r12c", **opts)
        self.assertTrue(d.spawn(d.session_id))
        spawn = tb.notes(d, "spawn")[-1]
        self.assertEqual((d.session_id, spawn["resume"]), (None, None))
        self.assertFalse({"--resume", "--resume-session-at", "--fork-session"} & set(spawn["argv"]))
        self.assertEqual((d.opts.get("at"), d.opts.get("at_end")), (None, None))


if __name__ == "__main__":
    unittest.main()
