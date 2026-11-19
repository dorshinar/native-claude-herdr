"""Single-line breaks of mod/bridge.py that no test noticed (tools/reviews: the tests4
table), each with the assertion that now does: a page of an agent's steps (`steps`),
a file search for one letter, who is a pane's daemon (`pane_daemon`), Claude Code's last
word of its state (`last_state_said`). Each test was seen to fail with its line broken.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import json
import os
import tempfile
import unittest
from unittest import mock

# The run's temporary state folder and the helpers are test_bridge's; a conversation with
# an agent is made as test_feat1 makes one, an agent's messages as test_daemon6 does.
import test_bridge as tb
import test_daemon6 as t6
import test_feat1 as f1

bridge = tb.bridge

AGENT = "aa11bb"
PROMPT = {"type": "user", "uuid": AGENT + "-p", "parentUuid": None, "isSidechain": True, "agentId": AGENT,
          "message": {"role": "user", "content": "Look around"}}


def other(n, pad=0):
    """A line of the agent's file that is none of its steps (Claude Code's bookkeeping)."""
    return {"type": "progress", "uuid": "p%d" % n, "pad": "x" * pad}


def an_agent(session, lines):
    """A conversation whose agent's file holds these lines: the session's folder, and the file."""
    path = tb.transcript(session, tempfile.mkdtemp(prefix="mc-test-cwd-"), f1.CONVERSATION)
    return os.path.splitext(path)[0], f1.agent_file(path, AGENT, lines)


def named(page):
    return [e["uuid"] for e in page["steps"]]


def every_page(folder, limit=None, most=60):
    """The agent's steps as the pane gathers them: page by page from the file's end,
    each from where the one before said it began, until one says nothing is before it."""
    got, before = [], None
    for _ in range(most):
        page = bridge.steps_page(folder, AGENT, before=before, limit=limit)
        got = named(page) + got
        before = page["before"]
        if before is None:
            return got
    raise AssertionError("the pages never said that nothing is before them")


class APageOfAnAgentsSteps(unittest.TestCase):
    def test_a_stretch_with_no_message_longer_than_one_read_is_gone_through_page_by_page(self):
        # Five messages, then bookkeeping for many reads' worth, then five more.
        lines = [PROMPT] + [t6.wrote(n) for n in range(5)] + [other(n, 200) for n in range(60)] + [t6.wrote(n) for n in range(5, 10)]
        folder, _ = an_agent("sess-t4-stretch", lines)
        with mock.patch.object(bridge, "STEPS_READ", 2000):
            first = bridge.steps_page(folder, AGENT)
            self.assertEqual(named(first), ["%s-t%d" % (AGENT, n) for n in range(5, 10)])
            # The page that begins inside the stretch has no step, and says where it got to.
            inside = bridge.steps_page(folder, AGENT, before=first["before"])
            self.assertEqual(inside["steps"], [])
            self.assertIsInstance(inside["before"], int)
            self.assertLess(inside["before"], first["before"])
            self.assertEqual(every_page(folder), ["%s-t%d" % (AGENT, n) for n in range(10)])

    def test_the_page_before_a_step_found_far_from_the_files_end_is_a_whole_page(self):
        lines = [PROMPT]
        for n in range(40):
            lines += [t6.wrote(n), other(n)]
        folder, file = an_agent("sess-t4-sought", lines)
        with open(file, "rb") as f:
            raw = f.read()
        # What was read to find the step is not what was read for the page: as far from
        # the end as one page may read, the page before it still has what was asked for.
        far = len(raw) - raw.index(b'"%s-t30"' % AGENT.encode())
        with mock.patch.object(bridge, "STEPS_READ", far):
            page = bridge.steps_page(folder, AGENT, before="%s-t30" % AGENT, limit=3)
        self.assertEqual(named(page), ["%s-t%d" % (AGENT, n) for n in (27, 28, 29)])

    def test_a_large_page_that_ends_at_the_agents_first_message_says_nothing_is_before_it(self):
        # (More than is looked through to say whether anything is before a full page.)
        folder, file = an_agent("sess-t4-large", [PROMPT] + [t6.wrote(n, size=3000) for n in range(60)])
        self.assertGreater(os.path.getsize(file), bridge.STEPS_PEEK * 2)
        page = bridge.steps_page(folder, AGENT)
        self.assertEqual((len(page["steps"]), page["before"]), (60, None))

    def test_whether_anything_is_before_a_full_page_is_looked_for_so_far_and_no_further(self):
        def cost(session, stretch):
            lines = [PROMPT] + [other(n, 100) for n in range(stretch)] + [t6.wrote(n) for n in range(20)]
            folder, _ = an_agent(session, lines)
            page = []
            work = tb.steps(lambda: page.append(bridge.steps_page(folder, AGENT, limit=20)))
            # Not known: the page says where it begins, and the next one looks on from there.
            self.assertEqual(len(page[0]["steps"]), 20)
            self.assertIsInstance(page[0]["before"], int)
            return work
        with mock.patch.object(bridge, "STEPS_PEEK", 20000):
            few, many = cost("sess-t4-peek-a", 400), cost("sess-t4-peek-b", 8000)
        self.assertLess(many, few * 1.5, "%d steps of Python behind 8000 lines, %d behind 400" % (many, few))

    def test_a_step_the_file_does_not_have_is_looked_for_so_far_and_no_further(self):
        def cost(session, count):
            lines = [PROMPT]
            for n in range(count):
                lines += [t6.wrote(n), other(n)]
            folder, _ = an_agent(session, lines)
            page = []
            work = tb.steps(lambda: page.append(bridge.steps_page(folder, AGENT, before="%s-t99999" % AGENT)))
            self.assertEqual(page[0], {"steps": [], "before": None, "unknown": True})
            return work
        # (Both files are longer than what is read of a file in one go.)
        with mock.patch.object(bridge, "STEPS_READ", 5000):
            few, many = cost("sess-t4-seek-a", 1500), cost("sess-t4-seek-b", 9000)
        self.assertLess(many, few * 1.5, "%d steps of Python for 9000 messages, %d for 1500" % (many, few))

    def test_a_place_beyond_the_files_end_is_its_end_at_the_same_cost(self):
        folder, file = an_agent("sess-t4-beyond", [PROMPT] + [t6.wrote(n) for n in range(30)])
        size = os.path.getsize(file)
        pages = {}

        def cost(before):
            return tb.steps(lambda: pages.__setitem__(before, bridge.steps_page(folder, AGENT, before=str(before), limit=5)))
        at_end, beyond = cost(size), cost(size + (200 << 18))
        self.assertEqual(pages[size + (200 << 18)], pages[size])
        self.assertEqual(named(pages[size]), ["%s-t%d" % (AGENT, n) for n in range(25, 30)])
        self.assertLess(beyond, at_end * 1.2, "%d steps of Python from beyond the end, %d from the end" % (beyond, at_end))


class AFileSearchForOneLetter(unittest.TestCase):
    def test_a_letter_that_few_names_hold_costs_no_pass_over_every_name(self):
        # (B59 of pass 3: said to change nothing. It changes the work: names that only have
        # a query's letters in order are sought for two letters and more; for one letter
        # there are none, and looking for them went through every name of the folder.)
        def cost(count):
            raw = b"\n".join([b"src/part%05d/file.txt" % n for n in range(count)] + [b"q.txt"])
            found = []
            work = tb.steps(lambda: found.append(bridge.search_files(raw, "q")))
            self.assertEqual(found[0], ["q.txt"])
            return work
        few, many = cost(2000), cost(20000)
        self.assertLess(many, few * 2, "%d steps of Python for 20000 names, %d for 2000" % (many, few))


class WhoIsAPanesDaemon(unittest.TestCase):
    def test_a_file_whose_name_only_holds_this_files_name_is_none(self):
        # The file is known by its whole base name: something else that is told to
        # `serve` is not ended as a pane's daemon because its script's name ends alike.
        for name in ("webbridge.py", "bridge.py.bak", "bridge_0123456789abcdef.pyc", "my-bridge_0a.py", "bridge-site.py"):
            self.assertFalse(bridge.pane_daemon(["python3", os.path.join("/x/tool", name), "serve"]), name)
            self.assertFalse(bridge.pane_daemon(["python3", os.path.join("/x/tool", name), "ensure", "a-slot", "--spawn"]), name)
        self.assertTrue(bridge.pane_daemon(["python3", "/x/my-claude/bridge_0123456789abcdef.py", "serve"]))


class WhatClaudeCodeLastSaidOfItsState(unittest.TestCase):
    def test_a_line_whose_data_is_no_record_is_passed_over(self):
        # (No daemon writes such a line; one in the log must not keep a daemon from being asked.)
        folder = bridge.slot_dir("t4-s1")
        os.makedirs(folder, exist_ok=True)
        lines = [{"s": 1, "t": 1, "k": "b", "d": {"type": "spawn", "argv": ["-p"]}},
                 {"s": 2, "t": 2, "k": "c", "d": {"type": "system", "subtype": "session_state_changed", "state": "running"}},
                 {"s": 3, "t": 3, "k": "c", "d": "session_state_changed"},
                 {"s": 4, "t": 4, "k": "b", "d": ["\"spawn\""]},
                 {"s": 5, "t": 5, "k": "c", "d": None, "note": "session_state_changed"}]
        with open(os.path.join(folder, "events.jsonl"), "wb") as f:
            for line in lines:
                f.write(json.dumps(line, separators=(",", ":")).encode("utf-8") + b"\n")
        self.assertEqual(bridge.last_state_said("t4-s1"), "running")


if __name__ == "__main__":
    unittest.main()
