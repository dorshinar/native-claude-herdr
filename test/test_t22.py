"""Pass 22, the tests lens' daemon half: what its mutants lived through, and the row
behind a line's end at a daemon's end (seen live, pinned nowhere).

22T7: at a daemon's end under a "!" line that runs the log says, in this order, the
line's own end (`bash_done`), "… ran, but Claude was not told: Claude Code is not
running", and the daemon's last word. On the REAL path, no thread held at a gate: a
line that does not heed the word is ended by the second signal, and the daemon said its
last word at once behind that (before 22D1 the row's end was lost there every time).
22T8: a line that took no signal and whose shell has ended meanwhile is waited for.
Run: cd test && timeout 200 python3 -m unittest discover -s . -p 'test_p22t.py' -v
"""
import os
import signal
import threading
import time
from unittest import mock

import test_bridge as tb
import test_d21 as d21
import test_d22 as d22

bridge = tb.bridge

NOT_TOLD = "`!%s` ran, but Claude was not told: Claude Code is not running"


class TheRowsBehindALineAtTheDaemonsEnd(d21.Jobs):
    def ended(self, slot, end, body):
        d, thread = d22.ALineThatRunsWhenTheDaemonEnds.serves(self, slot)
        pidfile = os.path.join(d.cwd, "pid-runs")
        line = "echo $$ > %s; %s" % (pidfile, body)
        self.assertEqual(d.handle({"op": "bash", "command": line, "uuid": "r1", "timeout": 60}), {"ok": True})
        self.assertTrue(tb.until(lambda: os.path.exists(pidfile) and os.path.getsize(pidfile) > 1 and d.shell_procs, 5))
        with open(pidfile) as f:
            self.pids.append(int(f.read()))
        self.assertTrue(tb.until(lambda: self.kept(d).get("shells") == 1, 3))
        end(d)
        thread.join(20)
        self.assertFalse(thread.is_alive())
        log = tb.log_of(d)
        begun = [n for n, e in enumerate(log) if e["d"].get("type") == "bash"][0]  # (from the line's own row on)
        rows = [(e["d"]["type"], e["d"].get("code") if e["d"]["type"] == "bash_done" else e["d"].get("text"))
                for e in log[begun:] if e["k"] == "b" and e["d"].get("type") in ("bash_done", "error", "bridge_exit")]
        return d, line, rows

    def says(self, slot, end, body, code):
        d, line, rows = self.ended(slot, end, body)
        self.assertEqual(rows, [("bash_done", code), ("error", NOT_TOLD % line), ("bridge_exit", None)])
        self.assertEqual([name for name in os.listdir(d.dir) if name.endswith(".tmp")], [])
        kept = self.kept(d)
        self.assertEqual((kept["shells"], kept["jobs"], kept["shells_ended"]), (0, [], True))

    def stop(self, d):
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})

    def test_a_stop_under_a_line_that_heeds_the_word(self):
        self.says("p22t7a", self.stop, "exec sleep 25", -signal.SIGTERM)

    def test_a_stop_under_a_line_that_does_not_heed_the_word(self):
        # (No gate: the second signal, and the daemon's next step at once behind it.)
        self.says("p22t7b", self.stop, "trap '' TERM; sleep 25", -signal.SIGKILL)

    def test_a_signal_under_a_line_that_does_not_heed_the_word(self):
        self.says("p22t7c", lambda d: setattr(d, "stopping", True), "trap '' TERM; sleep 25", -signal.SIGKILL)


class ALineThatTookNoSignalAndEndedMeanwhile(d21.Jobs):
    def test_its_thread_is_waited_for(self):
        d = self.resting("p22t8")
        go = threading.Event()
        line = threading.Thread(target=go.wait, args=(20,), daemon=True)
        line.start()
        d.shells.add(line)
        self.addCleanup(d.shells.discard, line)
        self.addCleanup(go.set)
        timer = threading.Timer(0.5, go.set)
        timer.start()
        self.addCleanup(timer.cancel)
        began = time.time()
        with mock.patch.object(bridge, "SHELL_SAYS_S", 20.0):
            d.lines_say([d22.ACollectedShell(1)])  # (its shell has ended: `poll` says so)
        self.assertGreaterEqual(time.time() - began, 0.4, "a line whose shell has ended was not waited for")
        line.join(5)
        self.assertFalse(line.is_alive())
