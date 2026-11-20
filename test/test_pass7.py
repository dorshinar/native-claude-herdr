"""Pass 7, what the main session fixed in the daemon itself.
Run: python3 -m unittest discover -s test -p 'test_pass7.py'
"""
import os
import unittest

import test_bridge as tb


class ALineTakenAndThenNotRun(unittest.TestCase):
    """7H4: a "!" line is answered before it runs, and is looked at once more as it
    starts (a stop or a question may have come between). One that was answered yes and
    then not run stayed known by its uuid: sent again (the pane kept it, its answer
    having been lost) it was answered "again", as if it had run, and never ran."""

    def test_it_runs_when_it_comes_again(self):
        d, _claude = tb.running("p7h4a")
        out = os.path.join(d.cwd, "ran.txt")
        line = {"op": "bash", "command": "echo x >> %s" % out, "uuid": "b1"}
        # Taken at the answer, refused at its start.
        real, answers = d.woken, [None, {"ok": False, "error": "the folder's question waits"}]
        d.woken = lambda: answers.pop(0) if answers else real()
        self.assertEqual(d.handle(dict(line)), {"ok": True})
        self.assertTrue(tb.until(lambda: any("was not run" in (note.get("text") or "") for note in tb.notes(d, "error"))))
        self.assertFalse(os.path.exists(out))
        # The same line again: taken as new, and run once.
        self.assertEqual(d.handle(dict(line)), {"ok": True})
        self.assertTrue(tb.until(lambda: any(note.get("uuid") == "b1" for note in tb.notes(d, "bash_done"))))
        with open(out) as f:
            self.assertEqual(f.read(), "x\n")
        self.assertEqual(d.handle(dict(line)), {"ok": True, "again": True})


if __name__ == "__main__":
    unittest.main()
