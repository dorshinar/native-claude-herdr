"""16B4: the line of a workflow's end, live, where a conversation read back has it.

Claude Code tells Claude the end of a workflow in a message that is not on the stream:
the daemon takes it from the session's file (`watch_file`), which it looked at once a
second. The message is in the file 77 ms after the news, and Claude's answer to it
follows on the stream: with a second's nap the line could land inside that answer. For
two seconds after the news of a workflow's end the file is looked at every tenth of a
second, then every second again.
(No id of the fixtures here: the workflow is a made-up one.)
Run: timeout 120 python3 -m unittest discover -s test -p 'test_wf17.py' -v
"""
import threading
import time
import unittest
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb

bridge = tb.bridge
until = tb.until

TASK = "t-made-up"
RUN = "wf_made-up-1"


def a_flow(slot):
    """A daemon that knows one workflow of its Claude Code (no process, no file)."""
    d = tb.a_daemon(slot)
    d.flow_known(TASK, RUN)
    return d


def ended(d, task=TASK, **more):
    return d.on_task_notification(dict({"type": "system", "subtype": "task_notification", "task_id": task, "status": "completed"}, **more))


class TheNapAfterAWorkflowsEnd(unittest.TestCase):
    def test_a_second_and_a_tenth_for_two_seconds_after_the_news(self):
        d = a_flow("wf17a")
        self.assertEqual((bridge.FILE_NAP, bridge.NEWS_NAP, bridge.NEWS_SOON), (1.0, 0.1, 2.0))
        self.assertEqual(d.file_nap(), 1.0)
        before = time.time()
        ended(d)
        after = time.time()
        self.assertEqual(d.file_nap(), 0.1)
        # For two seconds from the news, and no longer.
        self.assertTrue(before + 2.0 <= d.news_until <= after + 2.0)
        self.assertEqual(d.file_nap(d.news_until - 0.001), 0.1)
        self.assertEqual(d.file_nap(d.news_until), 1.0)
        self.assertEqual(d.file_nap(d.news_until + 60), 1.0)

    def test_however_the_run_ended_and_only_for_a_workflow(self):
        for n, status in enumerate(("completed", "failed", "killed")):
            d = a_flow("wf17b%d" % n)
            ended(d, status=status)
            self.assertEqual(d.file_nap(), 0.1, status)
        # A workflow whose run's id nothing said yet is one all the same.
        d = tb.a_daemon("wf17c")
        d.flow_known("t-early")
        ended(d, "t-early")
        self.assertEqual(d.file_nap(), 0.1)
        # The end of a command or of an agent, or of a task with no id: a second, as ever.
        d = a_flow("wf17d")
        for task in ("some-command", None, 7, ["x"]):
            msg, stop = ended(d, task)
            self.assertEqual((d.file_nap(), d.news_until, stop), (1.0, 0.0, False), task)
            self.assertEqual(msg["task_id"], task)

    def test_the_news_goes_on_as_it_came(self):
        d = a_flow("wf17e")
        msg, stop = ended(d, summary="done")
        # (No file of the run here: nothing it returned, and the line is Claude Code's own.)
        self.assertEqual((msg, stop), ({"type": "system", "subtype": "task_notification", "task_id": TASK, "status": "completed",
                                        "summary": "done"}, False))

    def test_the_watcher_naps_by_it_and_goes_back_to_a_second(self):
        # The watcher's own loop: every nap it takes, as it asked for it (the test's naps
        # are 5 ms each, whatever was asked).
        d = a_flow("wf17f")
        nap = bridge.time.sleep
        naps = []

        def short(seconds):
            # (The watcher's alone: the test's own waiting sleeps by the same clock.)
            if threading.current_thread().name == "wf17-watcher":
                naps.append(seconds)
            nap(0.005)

        patch = mock.patch.object(bridge.time, "sleep", short)
        patch.start()
        watcher = threading.Thread(target=d.watch_file, daemon=True, name="wf17-watcher")
        watcher.start()

        def over():
            d.stopping = True
            watcher.join(5)
            patch.stop()

        self.addCleanup(over)
        self.assertTrue(until(lambda: len(naps) >= 3))
        self.assertEqual(set(naps), {1.0})
        # A workflow ended: often, for as long as `news_until` says (a tenth of a second
        # here), then a second again.
        at = len(naps)
        d.news_until = time.time() + 0.1
        self.assertTrue(until(lambda: len(naps) > at + 4 and naps[-1] == 1.0 and naps[-2] == 1.0))
        since = list(naps[at + 1:])
        short_ones = [seconds for seconds in since if seconds != 1.0]
        self.assertEqual(set(short_ones), {0.1})
        self.assertTrue(3 <= len(short_ones) <= 25, len(short_ones))
        # Never less than a tenth: no loop that spins.
        self.assertGreaterEqual(min(naps), 0.1)
        # In one stretch: nothing short after the first long one.
        self.assertEqual(since[:len(short_ones)], short_ones)


if __name__ == "__main__":
    unittest.main()
