"""The stand-in's script (mod/standin.js, SCRIPT) in a terminal of its own, as herdr-core
runs it: keys typed there must not end it or stop it (4A4). `hc interrupt` presses Ctrl+C,
the byte (seen in a sandbox: a program with `stty -isig` reads ^C, one without gets SIGINT
from its terminal). Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import json
import os
import pty
import select
import shutil
import signal
import subprocess
import tempfile
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
STANDIN = os.path.join(HERE, "..", "mod", "standin.js")
READ = "import(require('url').pathToFileURL(process.argv[1])).then(m => console.log(JSON.stringify({SCRIPT: m.SCRIPT, FEED: m.FEED})))"


def texts():
    out = subprocess.run(["node", "-e", READ, os.path.abspath(STANDIN)], capture_output=True, text=True, timeout=60)
    return json.loads(out.stdout)


class InATerminal(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.texts = texts()

    def setUp(self):
        self.home = tempfile.mkdtemp(prefix="mc-standin-pty-")
        self.env = dict(os.environ, XDG_STATE_HOME=self.home)
        self.fifo = os.path.join(self.home, "my-claude", "agents", "p1")
        self.seen = b""
        self.pid, self.tty = pty.fork()
        if self.pid == 0:
            os.chdir(self.home)
            os.execve("/bin/sh", ["sh", "-c", self.texts["SCRIPT"], "sh", "p1", "s state=idle:app=claude-code"], self.env)
        self.wait(lambda: os.path.exists(self.fifo), "the fifo was not made")
        self.shown("Nothing runs here.")

    def tearDown(self):
        try:
            os.kill(self.pid, signal.SIGKILL)
        except OSError:
            pass
        try:
            os.close(self.tty)
        except OSError:
            pass
        try:
            os.waitpid(self.pid, 0)
        except OSError:
            pass
        shutil.rmtree(self.home, ignore_errors=True)

    def wait(self, what, why, seconds=5):
        end = time.time() + seconds
        while not what() and time.time() < end:
            time.sleep(0.02)
        self.assertTrue(what(), "timed out: %s" % why)

    def read(self, seconds):
        ready, _, _ = select.select([self.tty], [], [], seconds)
        if ready:
            try:
                self.seen += os.read(self.tty, 65536)
            except OSError:
                pass

    def shown(self, text, seconds=5):
        """True once the terminal has shown `text`."""
        end = time.time() + seconds
        while text.encode() not in self.seen and time.time() < end:
            self.read(0.05)
        self.assertIn(text.encode(), self.seen)

    def lives(self):
        try:
            return os.waitpid(self.pid, os.WNOHANG) == (0, 0)
        except OSError:
            return False

    def feed(self, *lines):
        return subprocess.run(["sh", "-c", self.texts["FEED"], "sh", "p1"] + list(lines), env=self.env, timeout=10).returncode

    def press(self, key):
        os.write(self.tty, key)
        # The terminal makes a signal of it at once, if it makes one at all.
        self.read(0.3)

    def test_ctrl_c_and_the_other_signal_keys_do_not_end_it(self):
        for key, name in ((b"\x03", "ctrl+c"), (b"\x1c", "ctrl+\\"), (b"\x1a", "ctrl+z")):
            self.press(key)
            self.assertTrue(self.lives(), "%s ended the stand-in" % name)
            self.assertEqual(self.feed("t told after %s" % name), 0)
            self.shown("\x1b]2;told after %s\x1b\\" % name)
        self.assertTrue(os.path.exists(self.fifo))

    def test_ctrl_s_does_not_stop_what_it_says(self):
        self.press(b"\x13")
        self.assertEqual(self.feed("s state=working:app=claude-code"), 0)
        # With flow control this would wait for a Ctrl+Q that nobody types.
        self.shown("\x1b]7501;state=working:app=claude-code\x1b\\", seconds=3)

    def test_a_signal_sent_by_hand_does_not_end_it_but_its_terminals_end_does(self):
        for number in (signal.SIGINT, signal.SIGQUIT, signal.SIGTSTP):
            os.kill(self.pid, number)
            self.read(0.3)
            self.assertTrue(self.lives(), "signal %d ended or stopped the stand-in" % number)
            self.assertEqual(self.feed("t told after signal %d" % number), 0)
            self.shown("told after signal %d" % number)
        # What `hc kill` sends (seen: HUP, then TERM): it ends, and takes its fifo along.
        os.kill(self.pid, signal.SIGHUP)
        self.wait(lambda: not self.lives(), "it did not end at HUP")
        # (A moment after it ended: the tidying up is a second process's.)
        self.wait(lambda: not os.path.exists(self.fifo), "its fifo stayed")
        self.wait(lambda: not os.path.exists(self.fifo + ".pid"), "its number stayed")


if __name__ == "__main__":
    unittest.main()
