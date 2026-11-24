"""25T21: the daemon walk's fresh seeds have the file's time from the class's first test.

test_walk24 walks fresh seeds "by the clock, as many as fit in the file's time": the clock
began when the file was imported. A whole run (`unittest discover`) imports every test
file first and comes to this class minutes later: the time was over before the first
fresh walk, and every whole run walked the eight seeds that are walked whatever the time
(sixteen walks), where the file alone walks 68 to 112.
Here the file's last test in a process of its own, as a whole run has it: imported, then
a while of other tests, then the class; the walks themselves stood in for (a walk that
takes a fiftieth of a second and is green), so that what is counted is the clock alone.
Run: timeout 60 python3 -m unittest discover -s test -p 'test_d25b_walk.py' -v
"""
import os
import subprocess
import sys
import unittest

import test_bridge as tb

# argv: how long the other tests take between the import and the class.
A_WHOLE_RUN = """
import os, sys, time, unittest
import test_walk24 as w
time.sleep(float(sys.argv[1]))
walked = []


def walk(seed, tag="s", wide=False, **more):
    time.sleep(0.02)
    walked.append((seed, wide))
    return {"seed": seed, "wide": wide, "bad": [], "known": [], "took": 0, "acts": []}


w.walk = walk
result = unittest.TextTestRunner(stream=open(os.devnull, "w")).run(unittest.TestSuite([w.TheDaemonsWalk("test_3_fresh_walks")]))
print(len(walked), len(set(walked)), w.LEAST, result.wasSuccessful(), len(result.skipped))
"""


class TheFreshWalksOfAWholeRun(unittest.TestCase):
    def fresh(self, between, budget="1"):
        env = dict(os.environ, MC_WALK24_S=budget)
        for name in ("MC_WALK24_SEEDS", "MC_WALK24_FROM", "MC_WALK24_JOBS"):
            env.pop(name, None)
        done = subprocess.run([sys.executable, "-c", A_WHOLE_RUN, str(between)], cwd=tb.HERE, env=env, capture_output=True, text=True, timeout=120)
        self.assertEqual(done.returncode, 0, done.stderr[-2000:])
        walked, distinct, least, green, skipped = done.stdout.split()
        if skipped != "0":
            self.skipTest("the walk is not run here (it reads /proc)")
        self.assertEqual((green, walked), ("True", distinct))
        return int(walked), int(least)

    def test_the_time_is_the_classes_not_the_imports(self):
        # A second of walking, and the class begins a second and a half after the
        # import: sixteen walks at a time, a fiftieth of a second each.
        walked, least = self.fresh(1.5)
        self.assertGreater(walked, 4 * 2 * least, "the fresh walks' time was over before the class began: only the least were walked")

    def test_the_twin_the_time_still_bounds_them(self):
        # (No time at all: the seeds that are walked whatever the time, each both ways,
        # and what the sixteen walkers had drawn before they looked at the clock.)
        walked, least = self.fresh(0, budget="0.000001")
        self.assertGreaterEqual(walked, 2 * least)
        self.assertLessEqual(walked, 2 * least + 16)


if __name__ == "__main__":
    unittest.main()
