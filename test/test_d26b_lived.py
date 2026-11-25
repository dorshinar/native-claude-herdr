"""26T25: what the tests lens' mutants lived through, each held by name.

Planted in the daemon, each of these passed the whole suite (ledger, 26T25; the "!"
line's last word and the mode's own field are held in test_d26_table, the real numbers
in test_d26b_real):

- `Log.append`'s second look at the last word (under the lock a line is written under):
  without it a line whose thread had passed the first look was answered as written;
- the socket's NAME is gone before the last callers are taken (`run`): taken first, a
  sender that came a moment later found a socket nobody takes from, and was reset;
- the loop that takes callers ends with the daemon (`door_shut`);
- answers still on their way out are waited for before `run` returns;
- a "!" line that is over is counted no more (`shell_asked`, `lines_said`);
- `DOOR_MOST`, as the file has it;
- `builtins.py` `keep()`: the programs kept under ANOTHER scan number are not carried
  into the new file (which says this scan's number: `kept` would then answer what an
  older reading made of a program as this one's).

Run: timeout 60 python3 -m unittest discover -s test -p 'test_d26b_lived.py' -v
"""
import importlib.util
import json
import os
import socket
import tempfile
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb
import test_d26_table as table
from test_d26b_real import the_real_one

bridge = tb.bridge
spec = importlib.util.spec_from_file_location("mc_builtins_d26b", os.path.join(tb.MOD, "builtins.py"))
builtins = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builtins)


def op_named(name):
    return [op for op in table.OPS if op.name == name][0]


class ALineBetweenTheLogsTwoLooks(unittest.TestCase):
    def test_it_is_not_written_behind_the_last_word_and_not_answered_as_written(self):
        d = tb.a_daemon("d26b-k24")
        log = d.log
        at, go = threading.Event(), threading.Event()
        makes = log.line

        def line(kind, data, *rest):
            made = makes(kind, data, *rest)
            if data.get("uuid") == "late":
                # (Past the first look, its line made, not yet at the lock.)
                at.set()
                go.wait(20)
            return made

        log.line = line
        out = []
        late = threading.Thread(target=lambda: out.append(log.append("u", {"type": "user", "uuid": "late", "text": "late"})))
        late.start()
        self.assertTrue(at.wait(10))
        self.assertIsNotNone(log.append("b", {"type": "bridge_exit"}, last=True))
        go.set()
        late.join(10)
        self.assertEqual(out, [None])
        lines = tb.log_of(d)
        self.assertEqual(lines[-1]["d"].get("type"), "bridge_exit")
        self.assertEqual([one for one in lines if one["d"].get("uuid") == "late"], [])
        # (The twin: before the last word the same line is written and its time answered.)
        e = tb.a_daemon("d26b-k24b")
        self.assertIsInstance(e.log.append("u", {"type": "user", "uuid": "early", "text": "early"}), int)
        self.assertEqual([one["d"].get("uuid") for one in tb.log_of(e)][-1], "early")


class TheDoorAsTheDaemonEnds(unittest.TestCase):
    def ended(self, slot, during=None):
        """A daemon that ran and ended, and what a sender found right behind its last callers."""
        d = tb.a_daemon(slot)
        run = threading.Thread(target=d.run)
        run.start()
        path = os.path.join(d.dir, "sock")
        self.assertTrue(tb.until(lambda: os.path.exists(path) and d.up.is_set(), 20))
        found = []
        takes = d.last_callers

        def last_callers(server):
            takes(server)
            s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            try:
                s.settimeout(2)
                s.connect(path)
                found.append("a socket nobody takes from")
            except OSError as e:
                found.append(type(e).__name__)
            finally:
                s.close()

        d.last_callers = last_callers
        loops = [thread for thread in threading.enumerate() if getattr(getattr(thread, "_target", None), "__name__", "") == "serve_socket"
                 and getattr(thread._target, "__self__", None) is d]
        if during:
            during(d)
        d.stopping = True
        d.ending.set()
        run.join(30)
        after = during and during(d, True)
        self.assertFalse(run.is_alive())
        d.lock.close()
        return d, found, loops, after

    def test_a_sender_that_comes_behind_the_last_callers_finds_no_socket(self):
        _d, found, _loops, _ = self.ended("d26b-d03")
        self.assertEqual(found, ["FileNotFoundError"])

    def test_the_loop_that_takes_callers_ends_with_the_daemon(self):
        _d, _found, loops, _ = self.ended("d26b-d08")
        self.assertEqual(len(loops), 1)
        loops[0].join(5)
        self.assertFalse(loops[0].is_alive())

    def test_an_answer_on_its_way_out_is_waited_for(self):
        slow = threading.Thread(target=time.sleep, args=(0.7,))

        def during(d, returned=False):
            if returned:
                return slow.is_alive()
            slow.start()
            d.serving.add(slow)

        _d, _found, _loops, still = self.ended("d26b-d11", during)
        self.assertIs(still, False, "the daemon's run returned under a thread that was still answering")
        slow.join(5)

    def test_the_count_of_last_callers_as_the_file_has_it(self):
        # (Sixteen may wait in the socket; four times that are taken, and no more.)
        self.assertEqual((the_real_one().DOOR_MOST, bridge.DOOR_MOST), (64, 64))


class ALineThatIsOver(unittest.TestCase):
    def test_it_is_counted_no_more(self):
        op = op_named("bash")
        with mock.patch.object(bridge, "SHELL_SAYS_S", 0.3):
            w = table.World(op).begin()
            try:
                self.assertTrue(w.ask(op.cmd(w)).get("ok"))
                self.assertTrue(tb.until(lambda: any(note.get("type") == "bash_done" for note in [line["d"] for line in w.lines()]), 20))
                self.assertTrue(tb.until(lambda: not w.d.shells and not w.d.shell_asked and not w.d.lines_said, 10),
                                (w.d.shells, w.d.shell_asked, w.d.lines_said))
            finally:
                w.end()
                w.over()
                w.away()
        # …and the last word says nothing of it.
        self.assertEqual(table.one_of_the_two(w), [])
        self.assertEqual([note for note in table.notes(w, "error") if "was not run" in str(note.get("text"))], [])


class WhatWasKeptUnderAnotherScanNumber(unittest.TestCase):
    def kept_after(self, scan):
        folder = tempfile.mkdtemp(prefix="mc-test-d26b-scan-")
        place = os.path.join(folder, "builtins.json")
        had = {"stamp": [1, 2], "found": {"commands": [{"name": "old", "aliases": []}]}, "at": time.time()}
        with open(place, "w") as f:
            json.dump({"scan": scan, "programs": {"/opt/old/claude": had}}, f)
        builtins.keep(folder, "/opt/new/claude", [3, 4], {"commands": [{"name": "new", "aliases": []}]})
        with open(place) as f:
            now = json.load(f)
        return folder, now

    def test_its_programs_are_not_carried_into_the_new_file(self):
        folder, now = self.kept_after(builtins.SCAN - 1)
        self.assertEqual((now["scan"], sorted(now["programs"])), (builtins.SCAN, ["/opt/new/claude"]))
        self.assertIsNone(builtins.kept(folder, "/opt/old/claude", [1, 2]))
        self.assertEqual(builtins.kept(folder, "/opt/new/claude", [3, 4])["commands"][0]["name"], "new")

    def test_the_same_numbers_are(self):
        folder, now = self.kept_after(builtins.SCAN)
        self.assertEqual((now["scan"], sorted(now["programs"])), (builtins.SCAN, ["/opt/new/claude", "/opt/old/claude"]))
        self.assertEqual(builtins.kept(folder, "/opt/old/claude", [1, 2])["commands"][0]["name"], "old")


if __name__ == "__main__":
    unittest.main()
