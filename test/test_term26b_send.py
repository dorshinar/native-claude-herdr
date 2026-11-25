"""26T1: what the REAL `mod/send.py` prints in each state the pane has to tell apart, run
as the pane runs it (`python3 -I -S -c <its source> <slot> <payload>`), against sockets
made here.

The pane told "the daemon said no" from "nobody answered" by `{ok: false}` alone
(transport.js `send`: `answered`), and send.py writes two `{ok: false}` of its OWN where
a daemon was reached and gave no word: "no answer" (the socket closed with nothing on
it: a daemon that ended under the command) and "the pane's helper did not answer: …"
(the socket failed). A stop the daemon took and never answered read "Claude Code could
not be stopped here (no answer)", and the way back then waited as after a refusal.
send.py marks its own words with a FIELD (`unanswered`; `dead` where nobody was there),
never a sentence to be matched; the daemon's answers pass as they are.

What test/stubs/term25.mjs answers in the daemon's and the sender's place is held
against these by `TheWorldSaysTheSame` (test/term26b-says.mjs prints the world's).
Run: timeout 120 python3 -m unittest discover -s test -p 'test_term26b_send.py' -v
"""
import base64
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SEND = os.path.join(HERE, "..", "mod", "send.py")
with open(SEND, encoding="utf8") as f:
    SOURCE = f.read()


class Daemon:
    """A socket where a slot's daemon has one, and what it does with a caller."""

    def __init__(self, state, slot, serve):
        self.dir = os.path.join(state, "my-claude", "slots", slot)
        os.makedirs(self.dir)
        self.server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.server.bind(os.path.join(self.dir, "sock"))
        self.server.listen(4)
        self.server.settimeout(20)
        self.got = []
        self.serve = serve
        self.thread = threading.Thread(target=self.run, daemon=True)
        self.thread.start()

    def run(self):
        try:
            conn, _ = self.server.accept()
        except OSError:
            return
        try:
            self.serve(self, conn)
        finally:
            conn.close()

    def read(self, conn):
        conn.settimeout(20)
        buf = b""
        while not buf.endswith(b"\n"):
            chunk = conn.recv(65536)
            if not chunk:
                break
            buf += chunk
        self.got.append(json.loads(buf.decode("utf8")))

    def close(self):
        self.server.close()
        self.thread.join(20)


class Sends:
    """A state folder of the test's own, the real sender run in it, a daemon's socket."""

    maxDiff = None

    def setUp(self):
        self.state = tempfile.mkdtemp(prefix="mc-t26b-")
        self.addCleanup(shutil.rmtree, self.state, True)

    def sent(self, slot, cmd=None, payload=None):
        given = payload if payload is not None else base64.b64encode(json.dumps(cmd or {"op": "stop", "wait": True}).encode()).decode()
        out = subprocess.run([sys.executable, "-I", "-S", "-c", SOURCE, slot, given], capture_output=True, text=True, timeout=60,
                             stdin=subprocess.DEVNULL, env=dict(os.environ, XDG_STATE_HOME=self.state))
        self.assertEqual(out.stderr, "")
        return out.returncode, out.stdout

    def served(self, slot, serve):
        daemon = Daemon(self.state, slot, serve)
        self.addCleanup(daemon.close)
        return daemon


class TheSendersOwnWords(Sends, unittest.TestCase):
    def test_a_socket_that_closes_with_no_word_is_the_senders_no_answer_and_marked(self):
        daemon = self.served("t26b1", lambda d, conn: d.read(conn))
        code, out = self.sent("t26b1", {"op": "stop", "wait": True, "handoff": "terminal"})
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out), {"ok": False, "error": "no answer", "unanswered": True})
        # (The daemon had the command: nobody can say it was not done.)
        daemon.thread.join(20)
        self.assertEqual(daemon.got, [{"op": "stop", "wait": True, "handoff": "terminal"}])

    def test_a_socket_that_fails_under_the_command_is_marked_too(self):
        # (Closed with the command unread: the caller's read is reset, as bridge.py's
        # door did to a caller it had not taken: "Connection reset by peer".)
        self.served("t26b2", lambda d, conn: time.sleep(0.4))
        code, out = self.sent("t26b2")
        said = json.loads(out)
        self.assertEqual(code, 0)
        self.assertEqual((said["ok"], said.get("unanswered")), (False, True), said)
        self.assertNotIn("dead", said)
        self.assertRegex(said["error"], r"^(no answer|the pane's helper did not answer: .+)$")

    def test_no_daemon_is_dead_and_not_unanswered(self):
        code, out = self.sent("t26b3")
        said = json.loads(out)
        self.assertEqual(code, 0)
        self.assertEqual(sorted(said), ["dead", "error", "ok"])
        self.assertEqual((said["ok"], said["dead"]), (False, True))
        self.assertRegex(said["error"], r"^the pane's helper is not running: ")

    def test_the_daemons_own_no_passes_as_it_is(self):
        going = {"ok": False, "error": "this conversation is being put to sleep: send that again"}

        def serve(d, conn):
            d.read(conn)
            conn.sendall((json.dumps(going) + "\n").encode())

        self.served("t26b4", serve)
        code, out = self.sent("t26b4", {"op": "user", "text": "hello"})
        self.assertEqual((code, json.loads(out)), (0, going))

    def test_the_daemons_own_yes_passes_as_it_is(self):
        gone = {"ok": True, "gone": True, "session_id": "S", "handed_off": "terminal"}

        def serve(d, conn):
            d.read(conn)
            conn.sendall((json.dumps(gone) + "\n").encode())

        self.served("t26b5", serve)
        self.assertEqual(json.loads(self.sent("t26b5")[1]), gone)

    def test_what_it_could_not_send_at_all_ends_with_an_error_and_no_mark(self):
        # (A slot's name that is none; a command it cannot read: nothing was sent.)
        for slot, payload, words in (("No Slot", None, r"^send <slot> <payload>$"), ("t26b6", "@/nonexistent/mc-t26b", r"^the command could not be read: ")):
            code, out = self.sent(slot, payload=payload)
            said = json.loads(out)
            self.assertEqual(code, 2, slot)
            self.assertEqual(sorted(said), ["error", "ok"], slot)
            self.assertRegex(said["error"], words)

    def test_half_an_answer_is_printed_as_it_came(self):
        # (No word of the sender's: what the pane makes of an answer that is none is
        # its own, transport.js `sendTo`: "answered something unexpected".)
        def serve(d, conn):
            d.read(conn)
            conn.sendall(b'{"ok": tr')

        self.served("t26b7", serve)
        code, out = self.sent("t26b7")
        self.assertEqual((code, out), (0, '{"ok": tr\n'))


@unittest.skipUnless(shutil.which("node"), "no node here")
class TheWorldSaysTheSame(Sends, unittest.TestCase):
    """What the walk's world answers in the sender's place (test/stubs/term25.mjs: a stop
    lost as `closed`, a daemon that is gone), against what the real send.py prints in
    the same states. And what it answers in the link's place, which nothing here can
    run (no ssh in the tests): held to ssh's shape alone, said in the ledger."""

    @classmethod
    def setUpClass(cls):
        out = subprocess.run(["node", os.path.join(HERE, "term26b-says.mjs")], capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL)
        assert out.returncode == 0, out.stderr[-600:]
        cls.world = json.loads(out.stdout)

    def test_a_daemon_that_closes_its_socket_with_no_word(self):
        self.served("t26b8", lambda d, conn: d.read(conn))
        code, out = self.sent("t26b8")
        world = self.world["closed"]
        self.assertEqual((world["code"], world["stderr"]), (code, ""))
        self.assertEqual(json.loads(world["stdout"]), json.loads(out))
        # (In the world the stop was done before the socket closed: nobody can say it was not.)
        self.assertEqual(self.world["closedDone"], {"stops": 1, "here": False})

    def test_a_daemon_that_is_gone(self):
        code, out = self.sent("t26b9")
        world = self.world["dead"]
        self.assertEqual((world["code"], world["stderr"]), (code, ""))
        self.assertEqual(json.loads(world["stdout"]), json.loads(out))

    def test_a_link_that_is_down_is_sshs_shape_and_no_word_of_the_senders(self):
        for how in ("refused", "dropped"):
            world = self.world[how]
            self.assertEqual((world["code"], world["stdout"]), (255, ""), how)
            self.assertEqual(len(world["stderr"].strip().splitlines()), 1, how)
        self.assertRegex(self.world["refused"]["stderr"], r"^ssh: connect to host \S+ port 22: ")
        self.assertRegex(self.world["unreachable"]["rejected"], r"^ssh: connect to host ")


if __name__ == "__main__":
    unittest.main()
