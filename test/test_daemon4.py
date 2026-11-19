"""The daemon and its two small programs after the fourth pass of the reviews: a log that
starts over while its daemon lives, the reader's burst wait and its installed copy, the
file search on a large repository, and the lines of bridge.py that were written twice.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import io
import json
import os
import random
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stdout
from unittest import mock

# The run's temporary state folder and Claude config, and the helpers, are test_bridge's.
import test_bridge as tb

bridge, tail, send = tb.bridge, tb.tail, tb.send


def read(*argv):
    """What tail.py answers to these arguments: its header and its body."""
    raw = io.BytesIO()
    out = io.TextIOWrapper(raw, encoding="utf-8", write_through=True)
    with redirect_stdout(out):
        tail.fast_tail(list(argv))
    head, _, body = raw.getvalue().partition(b"\n")
    return json.loads(head), body


class ASlotsName(unittest.TestCase):
    """One rule for a slot's name, for the daemon, the reader and the sender: small plain
    ASCII letters, digits, "-" and "_"."""

    NOT_NAMES = ("café", "naïve", "٣٣٣", "ünï", "slot²", "ß", "../x", "Upper", "x" * 29, "sp ace", "")

    def test_a_name_with_a_letter_beyond_ascii_is_no_name_for_the_reader_either(self):
        for name in self.NOT_NAMES:
            # (A log under that very name, which must not be read.)
            folder = os.path.join(tb.STATE_HOME, "my-claude", "slots", name) if name and "/" not in name else None
            if folder:
                os.makedirs(folder, exist_ok=True)
                with open(os.path.join(folder, "events.jsonl"), "wb") as f:
                    f.write(b'{"s":1,"t":1,"k":"c","d":{"type":"secret"}}\n')
            self.assertEqual(read(name, "0"), ({"error": "bad slot name"}, b""), name)
            if folder:
                self.assertEqual(os.listdir(folder), ["events.jsonl"], name)  # no `seen` was left there
            # As the sender and the daemon say.
            out = io.StringIO()
            with redirect_stdout(out):
                code = send.main([name, "e30="])
            self.assertEqual((code, json.loads(out.getvalue())["ok"]), (2, False), name)
            with self.assertRaises(SystemExit):
                bridge.slot_dir(name)

    def test_the_names_the_daemon_takes_are_the_readers_and_the_senders(self):
        for name in ("a", "daemon4-live", "x_1-2", "0", "x" * 28):
            tb.a_slot(name)
            self.assertEqual(read(name, "0")[0].get("error"), None, name)
            self.assertTrue(bridge.slot_dir(name).endswith("/" + name))
            out = io.StringIO()
            with redirect_stdout(out):
                code = send.main([name, "e30="])
            self.assertEqual((code, json.loads(out.getvalue()).get("dead")), (0, True), name)


def best(work, runs=5):
    times = []
    for _ in range(runs):
        started = time.perf_counter()
        work()
        times.append(time.perf_counter() - started)
    return min(times)


class TheFileSearchOnWhatManyNamesHold(unittest.TestCase):
    """A word that most names of a repository hold (`src`, one letter): the names that
    hold it are scored where they lie, and only those that are shown are made into text."""

    def test_names_of_one_score_and_length_still_come_by_name(self):
        # Hundreds that hold the word in the same place and are as long: which forty are
        # shown is decided by the names alone, wherever they lie in the list.
        rnd = random.Random(4)
        names = ["lib/%03d_same.py" % n for n in range(600)] + ["same/%04d.py" % n for n in range(300)] + \
                ["x/Same%03d" % n for n in range(300)] + ["docs/säme%02d.md" % n for n in range(50)] + ["same.py", "zz/same"]
        rnd.shuffle(names)
        for kept in ("\n".join(names).encode(), bridge.laid_out([n.encode() for n in names])):
            for query in ("same", "sam", "_same", "same/", "s", "py", "sme", "säme", "x/s"):
                for limit in (40, 7, 2000):
                    self.assertEqual(bridge.search_files(kept, query, limit), tb.ranked_as_before(names, query, limit), (query, limit))

    def test_a_word_that_nearly_every_name_holds_is_searched_faster_than_name_by_name(self):
        # (Before, such a word took as long as scoring every name in a loop, or longer:
        # each name that held it was cut out of the list and decoded.)
        names = ["src/" + name for name in tb.many_names(20000)]
        raw = bridge.laid_out([n.encode() for n in names])
        for query in ("src", "s", "src/"):
            self.assertEqual(bridge.search_files(raw, query, 40), tb.ranked_as_before(names, query, 40), query)
            now, before = best(lambda: bridge.search_files(raw, query, 40)), best(lambda: tb.ranked_as_before(names, query, 40), 2)
            self.assertLess(now * 2.5, before, "%s: %.1f ms now, %.1f ms name by name" % (query, now * 1000, before * 1000))

    def test_many_that_hold_a_word_in_whatever_order_they_lie(self):
        # Once many lines that hold the word were found, the rest is searched for lines
        # short enough to be shown: whichever lines came first, the answer is the same.
        rnd = random.Random(8)
        tails = ["a", "bb.py", "index.ts", "Src.md", "x/y/z.go", "lib/src", "deep/er/still/deeper/file.json", "é.txt"]
        names = ["src/%s%d/%s" % (rnd.choice(["web", "app", "srcs", "x"]), n, rnd.choice(tails)) for n in range(1500)] + \
                ["other/%d.py" % n for n in range(200)] + ["src", "srcfile.py", "a/src.c"]
        orders = {"by name": sorted(names), "short first": sorted(names, key=len), "long first": sorted(names, key=len, reverse=True),
                  "mixed": rnd.sample(names, len(names))}
        with mock.patch.object(bridge, "MANY", 30):
            for order, listed in orders.items():
                for kept in (bridge.laid_out([n.encode() for n in listed]), "\n".join(listed).encode()):
                    for query in ("src", "src/", "rc/", "s", "/", "web", "x/", "src/x", "é", "srcs1", "py"):
                        for limit in (3, 40, 500):
                            self.assertEqual(bridge.search_files(kept, query, limit), tb.ranked_as_before(listed, query, limit),
                                             (order, query, limit))

    def test_nothing_typed_yet_looks_at_the_folders_own_names_only(self):
        names = tb.many_names(20000) + ["Ünï.md", "docs/ö.md"]
        raw = bridge.laid_out([n.encode() for n in names])
        self.assertEqual(bridge.search_files(raw, "", 40), tb.ranked_as_before(names, "", 40))
        # (A list of names is not made for it: that took longer than the search itself.)
        with mock.patch.object(bridge, "names_of", side_effect=AssertionError("every name was decoded")):
            self.assertEqual(bridge.search_files(raw, "", 5), tb.ranked_as_before(names, "", 5))
            self.assertEqual(bridge.search_files("\n".join(names).encode(), "", 5), tb.ranked_as_before(names, "", 5))


class TheListOfFilesAfterATurn(unittest.TestCase):
    def test_the_list_is_renewed_at_a_turns_end_and_no_list_of_names_is_built_for_it(self):
        d, claude = tb.running("d4f7")
        for name in ("one.py", "sub/two.py"):
            os.makedirs(os.path.dirname(os.path.join(d.cwd, name)), exist_ok=True)
            open(os.path.join(d.cwd, name), "w").close()
        d.note_branch = lambda: None
        built = []
        names_of = bridge.names_of
        with mock.patch.object(bridge, "names_of", lambda raw: built.append(1) or names_of(raw)):
            d.on_message({"type": "result", "subtype": "success", "num_turns": 1})
            cache = os.path.join(tb.STATE_HOME, "my-claude", "cache",
                                 "files-%s.txt" % bridge.hashlib.sha1(d.cwd.encode()).hexdigest()[:16])
            self.assertTrue(tb.until(lambda: os.path.exists(cache)))
            # (The thread that listed them is over once the file stands.)
            time.sleep(0.05)
        self.assertEqual(built, [])
        self.assertEqual(sorted(bridge.list_files(d.cwd, 86400)), ["one.py", "sub/two.py"])


if __name__ == "__main__":
    unittest.main()
