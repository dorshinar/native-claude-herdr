"""`bridge.py handed SLOT`: the mark a pane leaves when a terminal took a conversation
whose daemon was gone already. Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import fcntl
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
BRIDGE = os.path.join(HERE, "..", "mod", "bridge.py")


class Handed(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.TemporaryDirectory()
        self.dir = os.path.join(self.home.name, "my-claude", "slots", "s")
        os.makedirs(self.dir)

    def tearDown(self):
        self.home.cleanup()

    def bridge(self, *argv):
        out = subprocess.run([sys.executable, BRIDGE] + list(argv), capture_output=True, text=True,
                             env=dict(os.environ, XDG_STATE_HOME=self.home.name), timeout=30).stdout
        return json.loads(out)

    def meta(self, value=None):
        path = os.path.join(self.dir, "meta.json")
        if value is not None:
            with open(path, "w") as f:
                json.dump(value, f)
        with open(path) as f:
            return json.load(f)

    def test_a_slot_whose_daemon_is_gone_is_marked_and_status_says_so(self):
        self.meta({"slot": "s", "session_id": "S", "state": "stopped", "handed_off": None})
        self.assertEqual(self.bridge("handed", "s"), {"ok": True})
        self.assertEqual(self.meta(), {"slot": "s", "session_id": "S", "state": "stopped", "handed_off": "terminal"})
        status = self.bridge("status", "s")
        self.assertEqual(status["alive"], False)
        self.assertEqual(status["meta"]["handed_off"], "terminal")

    def test_a_slot_a_daemon_holds_is_left_alone(self):
        before = self.meta({"slot": "s", "session_id": "S", "state": "idle", "handed_off": None})
        # A daemon keeps a lock on its slot for its whole life.
        with open(os.path.join(self.dir, "lock"), "a") as held:
            fcntl.flock(held, fcntl.LOCK_EX)
            self.assertEqual(self.bridge("handed", "s"), {"ok": False})
        self.assertEqual(self.meta(), before)

    def test_a_slot_nobody_ever_used_gets_no_file(self):
        self.assertEqual(self.bridge("handed", "s"), {"ok": False})
        self.assertFalse(os.path.exists(os.path.join(self.dir, "meta.json")))


if __name__ == "__main__":
    unittest.main()
