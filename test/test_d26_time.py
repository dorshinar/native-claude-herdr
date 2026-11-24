"""Pass 26, the python suite's time: what a daemon looks through as it starts.

**The tidying.** A daemon that starts looks through every slot of the state folder on a thread of its own
(`tidy_state`). The tests share one state folder for a whole run, so test_bridge puts a
stand-in in that thread's place (it says that it was asked, and walks nothing: see TIDY
there). What the suite held by the way before that, it holds here by name:

  - a daemon that starts still asks for the tidying, with its own slot as the one to keep;
  - the tidying itself, on a thread as the daemon starts it, over the state folder as the
    tests before this one left it (hundreds of slots, daemons that ended, sockets, half a
    dozen kinds of file): it throws nothing, it ends, and of two slots of this test's
    own it takes the log of the one that is a month old and nothing of today's.

**The look for another holder.** A start that resumes a conversation stops a daemon in
another slot that still has it (`stop_other_holders`). It read and parsed the meta of
every slot there ever was to find one: 57 s of a whole run of this suite (1,540 starts,
793,499 metas, 1,738 slots by the run's end). It asks first whether a daemon lives in the
slot, and reads the meta only then. The same slots are stopped as before:

  - a daemon on the conversation is stopped, one on another is not, and of slots where no
    daemon lives no meta is read (red before);
  - a slot whose meta names the conversation and whose daemon is gone is not asked;
  - a name in the folder that is no slot's (Finder's `.DS_Store`, a folder with a space)
    ends nothing: asked after as a slot, it ends whatever asks (`slot_dir`).

Run: timeout 100 python3 -m unittest discover -s test -p 'test_d26_time.py' -v
"""
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb

bridge = tb.bridge


def held():
    """Every file under the state folder's slots, with its size."""
    found = {}
    for where, _folders, files in os.walk(os.path.join(bridge.STATE, "slots")):
        for name in files:
            path = os.path.join(where, name)
            try:
                found[path] = os.lstat(path).st_size
            except OSError:
                pass
    return found


class TheTidyingADaemonStartsWith(unittest.TestCase):
    def test_a_daemon_that_starts_asks_for_it_and_keeps_its_own_slot(self):
        before = len(tb.TIDIED)
        with tb.Served("d26tidy1"):
            self.assertTrue(tb.until(lambda: "d26tidy1" in tb.TIDIED[before:], 10))
        self.assertEqual(tb.TIDIED[before:].count("d26tidy1"), 1)

    def test_the_stand_in_is_the_daemons_thread_only(self):
        # (Called by a test, it is the real one: the tests of the tidying call it so.)
        calls = []
        real = tb.TIDY
        tb.TIDY = lambda keep: calls.append(keep)
        self.addCleanup(setattr, tb, "TIDY", real)
        before = len(tb.TIDIED)
        bridge.tidy_state("d26tidy2")
        self.assertEqual((calls, tb.TIDIED[before:]), (["d26tidy2"], []))

    def test_the_real_one_over_the_folder_as_the_tests_left_it(self):
        # Slots of this test's own beside whatever stands there: one that ended today,
        # one whose files are a month old (its log goes, its meta stays).
        for slot, age in (("d26tidy3", 0), ("d26tidy4", 40 * 86400)):
            d = os.path.join(bridge.STATE, "slots", slot)
            os.makedirs(d, exist_ok=True)
            for name in ("meta.json", "log"):
                path = os.path.join(d, name)
                with open(path, "w") as f:
                    f.write("{}\n")
                os.utime(path, (time.time() - age, time.time() - age))
        old = os.path.join(bridge.STATE, "slots", "d26tidy4")
        thread = threading.Thread(target=tb.TIDY, args=("d26tidy-keep",), daemon=True)
        thread.start()
        thread.join(90)
        self.assertFalse(thread.is_alive(), "the tidying of %d slots did not end" % len(os.listdir(os.path.join(bridge.STATE, "slots"))))
        tb.threads_threw()
        after = held()
        # (Only this test's own slots are judged: a daemon of an earlier test may still
        # be letting go of its files while this one looks.)
        self.assertNotIn(os.path.join(old, "log"), after)
        self.assertIn(os.path.join(old, "meta.json"), after)
        today = os.path.join(bridge.STATE, "slots", "d26tidy3")
        self.assertEqual(sorted(path for path in after if path.startswith(today + os.sep)), [os.path.join(today, "log"), os.path.join(today, "meta.json")])


def a_slot(name, session, pid=None):
    """A slot's folder as a daemon that is gone left it: its meta, and a pid file where asked."""
    d = os.path.join(bridge.STATE, "slots", name)
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, "meta.json"), "w") as f:
        json.dump({"session_id": session, "state": "stopped", "opts": {}}, f)
    if pid is not None:
        with open(os.path.join(d, "pid"), "w") as f:
            f.write("%d\n" % pid)
    return d


class TheLookForAnotherHolder(unittest.TestCase):
    SESSION = "sess-d26-held"

    def looked(self, keep="d26-elsewhere"):
        """One look for another holder of the conversation, by the daemon of that slot:
        the metas it read, and whom it asked to stop."""
        read, asked = [], []
        real_read, real_talk = bridge.read_json, bridge.talk

        def read_json(path, *rest):
            read.append(path)
            return real_read(path, *rest)

        def talk(slot, cmd, **more):
            asked.append((slot, cmd.get("op")))
            return real_talk(slot, cmd, **more)

        with mock.patch.object(bridge, "read_json", read_json), mock.patch.object(bridge, "talk", talk):
            bridge.stop_other_holders(self.SESSION, keep)
        return read, asked

    def test_the_one_on_the_conversation_is_stopped_and_no_meta_is_read_where_no_daemon_lives(self):
        gone = [a_slot("d26-gone-%d" % n, self.SESSION) for n in range(3)]
        with tb.Served("d26-holds") as holds, tb.Served("d26-other") as other, tb.Served("d26-asks") as asks:
            holds.session_id, other.session_id, asks.session_id = self.SESSION, "sess-d26-another", self.SESSION
            holds.save()
            other.save()
            asks.save()
            # (The one that asks has the conversation itself, and is not its own "other".)
            read, asked = self.looked("d26-asks")
            self.assertEqual(asked, [("d26-holds", "stop")])
            self.assertEqual((holds.stopping, other.stopping, asks.stopping), (True, False, False))
        self.assertEqual([path for path in read if os.path.dirname(path) in gone], [])
        # (And of the two where one lives, both: the conversation is the meta's word.)
        self.assertEqual(sorted(os.path.basename(os.path.dirname(path)) for path in read if "d26-holds" in path or "d26-other" in path), ["d26-holds", "d26-other"])

    def test_a_slot_whose_daemon_is_gone_is_not_asked(self):
        # (Its pid file stayed, as a daemon that was killed leaves it: a process that is over.)
        over = subprocess.Popen([sys.executable, "-c", "pass"])
        over.wait(20)
        a_slot("d26-killed", self.SESSION, over.pid)
        a_slot("d26-never", self.SESSION)
        _read, asked = self.looked()
        self.assertEqual(asked, [])

    def test_a_name_that_is_no_slots_ends_nothing(self):
        slots = os.path.join(bridge.STATE, "slots")
        os.makedirs(slots, exist_ok=True)
        store = os.path.join(slots, ".DS_Store")
        with open(store, "w") as f:
            f.write("Bud1")
        self.addCleanup(os.unlink, store)
        spaced = a_slot("Not A Slot", self.SESSION, os.getpid())
        self.addCleanup(shutil.rmtree, spaced, True)
        try:
            _read, asked = self.looked()
        except SystemExit as e:
            self.fail("the look ended what asked: %r" % (e,))
        self.assertEqual(asked, [])


if __name__ == "__main__":
    unittest.main()
