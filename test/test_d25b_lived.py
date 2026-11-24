"""25T27: the mutants of `mod/bridge.py` that lived pass 25's tests lens, each with the test
that kills it (the lens' table: /tmp/mc-p25-t2/lived.tsv; this fixer's: "Left by d25b").

S4   `Daemon.save` looks at the last word outside the lock the file is written under.
L2   `Log.append` does not look again under the lock a line is written under.
M14  a rewind's `reset` line names no mode.
     (These three are the lens' own tests, /tmp/mc-p25-t2/w0/test/test_p25t.py, taken in.)
L6   `Log.owed` behind the last word.
M11  the mode of the next start read from the arguments as given, not as the start has them.
S9   a daemon that ends by a signal, or unread, does not say `stopping` in its file while
     it ends Claude Code and the lines.
S13  a hand-over is in the file only with the daemon's closing save.
E12  the shell on a terminal is not told that it is asked for its environment.
     The end waits for the answers on their way out (this fixer's own mutant: 25D3 leans on it).
Run: timeout 120 python3 -m unittest discover -s test -p 'test_d25b_lived.py' -v
"""
import json
import os
import shutil
import tempfile
import threading
import unittest

import test_bridge as tb

bridge = tb.bridge


def read(path):
    with open(path, "rb") as f:
        return f.read()


def slot_file(d):
    return json.loads(read(os.path.join(d.dir, "meta.json")))


class TheLookIsUnderTheLock(unittest.TestCase):
    def test_a_save_that_waits_for_the_file_while_the_last_word_is_said_writes_nothing(self):
        with tb.Served("d25bl1") as d:
            path = os.path.join(d.dir, "meta.json")
            d.save()
            before = (os.stat(path).st_ino, read(path))
            d.saving.acquire()  # (the closing save is under way)
            try:
                late = threading.Thread(target=d.save)
                late.start()
                late.join(0.5)  # it stands before the lock, having looked or not
                self.assertTrue(late.is_alive())
                d.said_last = True
            finally:
                d.saving.release()
            late.join(10)
            try:
                self.assertEqual((os.stat(path).st_ino, read(path)), before, "a save that waited for the file wrote behind the last word")
            finally:
                d.said_last = False  # (the daemon is ended as every test's is)

    def test_a_line_that_was_being_made_while_the_last_word_was_said_is_not_written(self):
        with tb.Served("d25bl2") as d:
            there, go = threading.Event(), threading.Event()
            self.addCleanup(go.set)
            real = d.log.line

            def line(*args):
                there.set()
                go.wait(10)
                return real(*args)

            d.log.line = line
            late = threading.Thread(target=d.log.append, args=("c", {"type": "assistant", "message": {"role": "assistant", "content": [{"type": "text", "text": "late"}]}}))
            late.start()
            self.assertTrue(there.wait(10))
            d.log.line = real
            before, seq = read(d.log.path), d.log.seq
            with d.log.lock:
                d.log.last = True
            go.set()
            late.join(10)
            try:
                self.assertEqual((read(d.log.path), d.log.seq), (before, seq), "a line made before the last word was written behind it")
            finally:
                d.log.last = False

    def test_what_is_owed_is_not_said_behind_the_last_word(self):
        # (No caller comes here behind the last word: the door holds by itself.)
        with tb.Served("d25bl3") as d:
            pass
        before, seq = read(d.log.path), d.log.seq
        d.log.dropped, d.log.why = 2, "No space left on device"
        with d.log.lock:
            d.log.owed()
        self.assertEqual((read(d.log.path), d.log.seq, d.log.dropped), (before, seq, 2))
        # The twin: before the last word it is said, as an error of the daemon's own.
        with tb.Served("d25bl4") as d:
            d.log.dropped, d.log.why = 2, "No space left on device"
            with d.log.lock:
                d.log.owed()
            self.assertEqual(([note.get("dropped") for note in tb.notes(d, "error")], d.log.dropped), ([2], 0))


class TheResetLineOfEveryStart(unittest.TestCase):
    def test_a_rewind(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-d25bl", cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1"), tb.said_by("user", "u2", "a1"), tb.said_by("assistant", "a2", "u2")])
        d = tb.a_daemon("d25bl5", cwd=cwd, mode="acceptEdits")
        d.session_id = "sess-d25bl"
        d.spawn("sess-d25bl")
        self.assertTrue(d.start_over(bridge.SAME, reason="rewind", at="a1"))
        said = tb.notes(d, "reset")[-1]
        self.assertEqual((said.get("at"), said.get("mode")), ("a1", "acceptEdits"))

    def test_an_argument_of_his_that_is_no_word(self):
        # The pane's options are JSON: `"args": ["--max-turns", 3, …]`. A start takes
        # each as a word (with_denial), and so does the line that names its mode.
        d = tb.a_daemon("d25bl6", args=["--max-turns", 3, "--permission-mode", "plan", 7])
        d.spawn(None)
        d.handle({"op": "restart", "resume": False, "reason": "clear"})
        self.assertEqual(tb.notes(d, "reset")[-1].get("mode"), "plan")
        self.assertEqual(d.mode_next(), "plan")
        argv = tb.notes(d, "spawn")[-1]["argv"]
        self.assertEqual(argv[argv.index("--max-turns"):][:2], ["--max-turns", "3"])


class WhatTheSlotsFileSaysWhileTheDaemonEnds(unittest.TestCase):
    def held(self, d, name):
        """`d`'s own step of that name stands until `go`: `there` says that it came to it."""
        there, go = threading.Event(), threading.Event()
        self.addCleanup(go.set)
        real = getattr(d, name)

        def step(*args, **more):
            if threading.current_thread() in self.runs:
                there.set()
                go.wait(30)
            return real(*args, **more)

        setattr(d, name, step)
        return there, go

    def test_a_daemon_ended_by_a_signal_says_so_before_it_ends_claude_code(self):
        # As a signal ends it, and as being unread does: nobody saved for it. Ending
        # Claude Code and the lines takes seconds, and `handed` and `ensure` read the
        # file meanwhile.
        with tb.Served("d25bl7") as d:
            self.runs = [t for t in threading.enumerate() if getattr(getattr(t, "_target", None), "__self__", None) is d and t._target.__name__ == "run"]
            self.assertEqual(slot_file(d)["stopping"], False)
            there, go = self.held(d, "put_down")
            d.stopping = True
            d.ending.set()
            self.assertTrue(there.wait(20))
            self.assertEqual(slot_file(d)["stopping"], True, "the daemon ends Claude Code and its file says that it lives")
            go.set()

    def test_a_hand_over_is_in_the_file_when_the_stop_is_answered(self):
        # Not only with the daemon's closing save: the pane asks the slot right after the answer.
        with tb.Served("d25bl8") as d:
            self.runs = [t for t in threading.enumerate() if getattr(getattr(t, "_target", None), "__self__", None) is d and t._target.__name__ == "run"]
            # (The daemon's own thread stands before its next save: what the file says
            # when the stop is answered is what the stop's own steps wrote.)
            _there, go = self.held(d, "save")
            reply = d.handle({"op": "stop", "wait": True, "handoff": "terminal"})
            self.assertEqual(reply.get("handed_off"), "terminal")
            self.assertFalse(d.said_last)
            self.assertEqual(slot_file(d)["handed_off"], "terminal", "the stop is answered and the slot's file does not say where the conversation went")
            go.set()

    def test_the_end_waits_for_an_answer_on_its_way_out(self):
        # A command that came before the end and is still at work when `run` has said
        # its last word: the process does not leave under it (three seconds at most).
        with tb.Served("d25bl9") as d:
            run, = [t for t in threading.enumerate() if getattr(getattr(t, "_target", None), "__self__", None) is d and t._target.__name__ == "run"]
            inside, go = threading.Event(), threading.Event()
            self.addCleanup(go.set)
            real = d.handle

            def handle(cmd):
                if cmd.get("op") == "detach":
                    inside.set()
                    go.wait(30)
                return real(cmd)

            d.handle = handle
            asks = threading.Thread(target=lambda: bridge.talk("d25bl9", {"op": "detach"}, timeout=20))
            asks.start()
            self.assertTrue(inside.wait(10))
            d.stopping = True
            d.ending.set()
            self.assertTrue(tb.until(lambda: d.said_last, 10))
            run.join(1.0)
            self.assertTrue(run.is_alive(), "the daemon left under a command it was answering")
            go.set()
            run.join(20)
            asks.join(20)
            self.assertFalse(run.is_alive())


class TheShellOnATerminalIsToldThatItIsAsked(unittest.TestCase):
    @unittest.skipUnless(shutil.which("bash"), "no bash here")
    def test_its_environment_has_the_probes_word(self):
        # The person's start-up files may look for it (and not start what a terminal
        # of his starts): the shell asked with one command is told (test_d24c), and so
        # is the one that is started on a terminal of its own.
        home = tempfile.mkdtemp(prefix="mc-test-home-")
        with open(os.path.join(home, ".bash_profile"), "w") as f:
            f.write('if [ -n "$MY_CLAUDE_ENV_PROBE" ]; then export D25B_TOLD=asked; else export D25B_TOLD=a-terminal; fi\n')
        env = bridge.typed_env(shutil.which("bash"), {"HOME": home, "PATH": os.environ.get("PATH", "/usr/bin:/bin")}, timeout=20)
        if not env:
            self.skipTest("this bash did not answer on a terminal")
        self.assertEqual((env.get("D25B_TOLD"), env.get("MY_CLAUDE_ENV_PROBE")), ("asked", "1"))


if __name__ == "__main__":
    unittest.main()
