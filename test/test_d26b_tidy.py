"""26T23: the tidying while slots' files come and go.

A daemon that starts walks every slot of the state folder on a thread of its own
(`tidy_state`), and other daemons start and end meanwhile: a slot's file that the walk
has listed may be gone before the walk looks at it (a `meta.json.….tmp` between its
writing and its move, a socket, a pid file, a reader's cursor). The walk passes such a
slot over for this time (`except OSError: continue`) and goes on.

Until pass 26 every daemon of the suite ran the real walk over the tests' shared state
folder, and that held this by the way; since then the tests' daemons walk nothing
(test_bridge: TIDY, for the suite's time), and nothing held it: with the `except`
turned to another error's, the whole suite passed.

Here, in ONE test and in a state folder of its own: the real walk, pass after pass on
a thread, while four daemons start and end beside it, and in each of their slots (and in
one old slot) a file comes before every listing and goes right behind it, so the walk
meets "listed and gone" at every pass, not by luck. It throws nothing; it takes the
log of the old slot nothing goes in and leaves that of its own daemon's slot; the slot
whose file went is passed over whole, each time, and is tidied by the first pass in
which nothing goes.

Run: timeout 60 python3 -m unittest discover -s test -p 'test_d26b_tidy.py' -v
"""
import os
import tempfile
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb

bridge = tb.bridge
MONTH = 40 * 86400
LOG = "events.jsonl"  # a slot's log, as a daemon names it


class TheTidyingWhileSlotsFilesComeAndGo(unittest.TestCase):
    def a_slot(self, name, age):
        d = os.path.join(bridge.STATE, "slots", name)
        os.makedirs(d, exist_ok=True)
        for one in ("meta.json", LOG):
            path = os.path.join(d, one)
            with open(path, "w") as f:
                f.write("{}\n")
            os.utime(path, (time.time() - age, time.time() - age))
        return d

    def test_a_file_that_goes_between_the_listing_and_the_look_ends_nothing(self):
        state = tempfile.mkdtemp(prefix="mc-test-d26b-tidy-")
        patch = mock.patch.object(bridge, "STATE", state)
        patch.start()
        self.addCleanup(patch.stop)
        old, churned, keeper = (self.a_slot(name, MONTH) for name in ("d26b-old", "d26b-churned", "d26b-keeper"))
        going, went = {"d26b-churned"}, []
        lists = bridge.tidied

        def tidied(*parts):
            """The walk's own listing, with a file of the slot that is there when the
            names are read and gone when the walk looks at them."""
            if len(parts) == 2 and parts[0] == "slots" and parts[1] in going:
                path = os.path.join(bridge.STATE, "slots", parts[1], "meta.json.1.2.tmp")
                with open(path, "w") as f:
                    f.write("{")
                try:
                    return lists(*parts)
                finally:
                    os.unlink(path)
                    went.append(parts[1])
            return lists(*parts)

        passes, threw, stop = [], [], threading.Event()

        def walks():
            try:
                while not stop.is_set() and len(passes) < 20000:
                    tb.TIDY("d26b-keeper")
                    passes.append(len(went))
                    time.sleep(0.002)
            except BaseException as e:  # (whatever it is: the daemon's thread would have died of it)
                threw.append(repr(e))

        def two_more():
            seen = len(passes)
            self.assertTrue(tb.until(lambda: threw or len(passes) >= seen + 2, 30), "the walk stood still")

        with mock.patch.object(bridge, "tidied", tidied):
            walk = threading.Thread(target=walks)
            walk.start()
            try:
                lived = []
                for n in range(4):
                    name = "d26b-lives%d" % n
                    going.add(name)
                    with tb.Served(name) as d:
                        lived.append(d.dir)
                        self.assertEqual(os.path.basename(d.log.path), LOG)
                        two_more()  # while it lives (its slot is listed, and not looked into)
                    two_more()  # and once it has ended: its files are looked at, one of them gone
            finally:
                stop.set()
                walk.join(30)
        self.assertFalse(walk.is_alive())
        self.assertEqual(threw, [])
        self.assertGreaterEqual(len(passes), 16)
        for name in sorted(going):
            self.assertGreaterEqual(went.count(name), 2, name)

        def holds(d):
            return sorted(name for name in os.listdir(d) if name in ("meta.json", LOG))

        # The old slot nothing goes in: its log went, its meta stays. The walk's own: both stay.
        self.assertEqual((holds(old), holds(keeper)), (["meta.json"], [LOG, "meta.json"]))
        # The old slot whose file went at every listing was passed over whole, each time…
        self.assertEqual(holds(churned), [LOG, "meta.json"])
        # …and today's daemons' slots hold what they held, and nothing of the test's file.
        for d in lived:
            self.assertEqual(holds(d), [LOG, "meta.json"], d)
            self.assertEqual([name for name in os.listdir(d) if ".tmp" in name], [], d)
        # The first walk in which nothing goes there tidies it: passed over, not given up.
        once = threading.Thread(target=tb.TIDY, args=("d26b-keeper",))
        once.start()
        once.join(30)
        self.assertFalse(once.is_alive())
        self.assertEqual(holds(churned), ["meta.json"])
        tb.threads_threw()


if __name__ == "__main__":
    unittest.main()
