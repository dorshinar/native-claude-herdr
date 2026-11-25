"""26D4, and pass 26's rule 3 (THE STAND-IN DAEMON IS A CLAIM TOO): the far side that the
pane's node tests lean on (test/stubs/far.mjs), its DEFAULT answers, against the REAL
`bridge.py status`, `send.py` and `tail.py`.

The real ones run here as the pane runs them (processes of their own), in the tests' own
state folder, for three states made for real: a slot whose daemon ran and was stopped, a
slot that never was, and a daemon that is going (told to stop, before its last word: its
socket answers until it shuts its door, 26D3). The stand-in's answers come from one run
of node (test/d26-far-says.mjs). Held: the SHAPE (which fields an answer has) and the
words the pane goes by (`alive`, `dead`, `stopping`, the sentence of a daemon that is
going, the sender's own sentence, how many bytes a read brought).

What turned in the stand-in (each was a claim nothing real backed):
- `status` had no `start` (the real one always says what the next start is given): the
  pane's own word `asleep` was never said on the default dead far side;
- a send to no daemon said "bridge is not running" (send.py says "the pane's helper is
  not running: [Errno 2] No such file or directory");
- a read's header had no `n` (tail.py says the body's bytes in every header: the pane
  counts by it, and by `o - from` only for an older reader);
- there was no daemon that is going (the default was "it lives" or "nobody is there").
Left as they are, said in the ledger: the default `meta` is {} (a real slot's file has
some twenty fields; a slot that never was has none, and no log), a living daemon's
`status` command answers `ok` without `meta`, and a going daemon's `stop` with a
hand-over answers `ok` without `handed_off`: tests that go by those say them themselves.
Run: timeout 120 python3 -m unittest discover -s test -p 'test_d26_far.py' -v
"""
import base64
import json
import os
import shutil
import subprocess
import sys
import threading
import unittest

import test_bridge as tb

bridge = tb.bridge
MOD = os.path.realpath(tb.MOD)
OPS = [{"op": "user", "uuid": "u1", "text": "hello"}, {"op": "bash", "uuid": "u2", "command": "true"}, {"op": "cd", "path": "/"},
       {"op": "control", "request": {"subtype": "set_permission_mode", "mode": "plan"}, "wait": 1}, {"op": "trust", "cwd": "/"},
       {"op": "restart"}, {"op": "rewind"}, {"op": "interrupt"}, {"op": "status"}, {"op": "detach"}]


def ran(*argv):
    out = subprocess.run([sys.executable, "-I"] + list(argv), capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL)
    return out.stdout


def status(slot):
    return json.loads(ran(os.path.join(MOD, "bridge.py"), "status", slot))


def sent(slot, cmd):
    return json.loads(ran("-S", os.path.join(MOD, "send.py"), slot, base64.b64encode(json.dumps(cmd).encode()).decode()))


def read(slot):
    out = ran("-S", os.path.join(MOD, "tail.py"), slot, "0", "--wait", "0", "--client", "c1")
    header, _, body = out.partition("\n")
    return json.loads(header), len(body.encode())


@unittest.skipUnless(shutil.which("node"), "no node here")
class TheFarSideAgainstTheRealOnes(unittest.TestCase):
    maxDiff = None

    @classmethod
    def setUpClass(cls):
        out = subprocess.run(["node", os.path.join(tb.HERE, "d26-far-says.mjs")], capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL)
        assert out.returncode == 0, out.stderr[-600:]
        cls.far = json.loads(out.stdout)
        # A slot whose daemon ran and was stopped.
        with tb.Served("d26far1", mode="acceptEdits") as d:
            d.session_id = "sess-d26far1"
            d.save()
        cls.dead = {"status": status("d26far1"), "send": sent("d26far1", OPS[0]), "tail": read("d26far1")}
        cls.never = {"status": status("d26far-never"), "send": sent("d26far-never", OPS[0]), "tail": read("d26far-never")}
        # A daemon that is going: told to stop, held before its last word.
        with tb.Served("d26far2") as d:
            d.from_claude = lambda conn: False  # (the senders are children of this process, which is the daemon's own)
            there, go = threading.Event(), threading.Event()
            real = d.end_shells

            def end_shells():
                real()
                there.set()
                go.wait(60)

            d.end_shells = end_shells
            d.session_id = "sess-d26far2"
            d.stopping = True
            d.save()
            d.ending.set()
            assert there.wait(20)
            try:
                cls.going = {"status": status("d26far2"), "sends": {cmd["op"]: sent("d26far2", cmd) for cmd in OPS}, "tail": read("d26far2")}
            finally:
                go.set()

    def test_status_has_the_real_ones_fields_always_with_what_the_next_start_is_given(self):
        for state, real in (("dead", self.dead), ("dead", self.never), ("going", self.going)):
            self.assertEqual(sorted(self.far[state]["status"]), sorted(real["status"]), state)
            self.assertEqual(sorted(real["status"]), ["alive", "log", "meta", "start"])
            self.assertIsInstance(real["status"]["start"], dict)
            self.assertIsInstance(self.far[state]["status"]["start"], dict)
            self.assertEqual(self.far[state]["status"]["alive"], real["status"]["alive"], state)
        # (What the real one's `start` holds for a conversation that sleeps: the kept options.)
        self.assertEqual(self.dead["status"]["start"].get("mode"), "acceptEdits")
        self.assertEqual(self.never["status"], {"alive": False, "meta": None, "log": False, "start": {}})

    def test_a_daemon_that_is_going_says_so_in_its_status(self):
        self.assertEqual((self.going["status"]["alive"], self.going["status"]["meta"]["stopping"]), (True, True))
        self.assertEqual((self.far["going"]["status"]["alive"], self.far["going"]["status"]["meta"]["stopping"]), (True, True))
        # (…and one that lives or is dead does not, in the stand-in: a real slot's file says it of the daemon that left.)
        self.assertNotIn("stopping", self.far["live"]["status"]["meta"])

    def test_a_send_to_nobody_is_said_in_the_senders_own_words(self):
        self.assertEqual(self.dead["send"], self.never["send"])
        self.assertEqual(self.dead["send"], {"ok": False, "error": "the pane's helper is not running: [Errno 2] No such file or directory", "dead": True})
        for op, reply in self.far["dead"]["sends"].items():
            self.assertEqual(reply, self.dead["send"], op)

    def test_a_daemon_that_is_going_tells_the_same_commands_to_come_again(self):
        going = {"ok": False, "error": bridge.GOING}
        real = sorted(op for op, reply in self.going["sends"].items() if reply == going)
        far = sorted(op for op, reply in self.far["going"]["sends"].items() if reply == going and op != "stop")
        self.assertEqual(far, real)
        self.assertEqual(real, sorted(["user", "bash", "cd", "control", "trust", "restart", "rewind", "interrupt"]))
        # The others are answered as by a daemon that lives: `ok`.
        for op in ("status", "detach"):
            self.assertIs(self.going["sends"][op]["ok"], True, op)
            self.assertIs(self.far["going"]["sends"][op]["ok"], True, op)
        # (A daemon that lives takes each, in the stand-in: what it answers is the test's to say.)
        self.assertEqual([op for op, reply in self.far["live"]["sends"].items() if reply.get("ok") is False], [])

    def test_a_reads_header_says_how_many_bytes_it_brought(self):
        for state, real in (("dead", self.dead), ("going", self.going)):
            header, size = real["tail"]
            self.assertEqual((header["n"], header["o"] - header["from"]), (size, size))
            ours = self.far[state]["tail"]
            self.assertEqual((ours["header"]["n"], ours["header"]["o"] - ours["header"]["from"]), (ours["body"], ours["body"]))
            # Every field the stand-in's header has is one the real one has (the real one
            # also names the reader, `c`, and says `snapshot` of a read from the start).
            self.assertEqual(sorted(set(ours["header"]) - set(header)), [], state)
            self.assertEqual(ours["header"]["alive"], header["alive"], state)
        self.assertEqual(self.never["tail"], ({"from": 0, "o": 0, "n": 0, "alive": False, "g": 0, "c": "c1"}, 0))


if __name__ == "__main__":
    unittest.main()
