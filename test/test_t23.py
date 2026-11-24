"""Pass 23, the tests lens' daemon half (23T21 to 23T26): what a change could break with
every other test file green. Each test here is green as the daemon stands and red on the
one change it is for, a mutant that lived through the whole python suite and that a
person reaches (the lens' table: 273 mutants by program, 44 lived, 11 of them reached).
The change is named above each test. (23T20, the lens' one defect of the daemon itself,
is in test_d23.py with its fix.)

The waits are long: the suite runs on a loaded machine, and a wait here ends as soon as
what it waits for is so.
Run: timeout 200 python3 -m unittest discover -s test -p 'test_t23.py' -v
"""
import json
import os
import tempfile
import threading
import unittest
from unittest import mock

import test_bridge as tb
import test_d21 as d21
import test_d22 as d22

bridge = tb.bridge


class TheFileNamesClaudeCodesProcess(unittest.TestCase):
    """23T21. `claude_pid` in the slot's file is what the next daemon ends when this one
    was killed: the number of the Claude Code that runs, and none once it is over.
    (The change: `self.proc.poll() is None` to `is not None` in `meta`.)"""

    def test_while_it_runs_and_not_after(self):
        d, claude = tb.running("t23t21")
        self.assertEqual(d.meta()["claude_pid"], claude.pid)
        claude.end(0)
        self.assertTrue(tb.until(lambda: d.state == "exited", 15))
        self.assertIsNone(d.meta()["claude_pid"])


class AnErrorExitWithNoCut(unittest.TestCase):
    """23T22. A Claude Code that left with an error is started again only where it
    refused a cut (`cut_refused`)."""

    def test_it_is_not_taken_for_a_refused_cut(self):
        # (The change: `not at` out of the guard. With no cut kept nothing was
        # refused, and `start_without_cut` compares None with None.)
        d, claude = tb.running("t23t22a")
        self.assertIsNone(d.cut.at)
        self.assertIs(d.cut_refused(claude, 1), False)
        self.assertIs(d.cut_refused(claude, 0), False)

    def test_one_that_left_for_another_reason_under_a_cut_is_given_a_moment_and_no_more(self):
        # (The change: `and` to `or` in the wait: its bound in time is gone, and the
        # thread that read Claude Code never comes back from the look.)
        d, claude = tb.running("t23t22b")
        d.keep_cut(at="u-1")
        self.assertEqual(d.cut.at, "u-1")
        said = []
        asks = threading.Thread(target=lambda: said.append(d.cut_refused(claude, 1)), daemon=True)
        asks.start()
        asks.join(bridge.NOT_FOUND_S + 20)
        self.assertEqual(said, [False], "the reader of Claude Code never came back from the look")


class TheFileSaysStoppingBeforeClaudeCodeIsPutDown(d21.Jobs):
    """23T23. An end a signal asked for: the slot's file says `stopping` before Claude
    Code's own end is waited for (seconds, for one that does not leave when its input
    closes). A `stop` saves by itself; the signals' handler does not.
    (The change: the `save()` before `put_down()` in `run` taken out.)"""

    def test_a_signal(self):
        d, thread = d22.ALineThatRunsWhenTheDaemonEnds.serves(self, "t23t23")
        seen = []
        real = d.put_down

        def put_down():
            seen.append(self.kept(d).get("stopping"))
            real()

        d.put_down = put_down
        d.stopping = True  # (what the signals' handler does)
        thread.join(30)
        self.assertFalse(thread.is_alive())
        self.assertEqual(seen, [True])


class TheBoundsLength(d21.Jobs):
    """23T24. SHELL_SAYS_S is longer than SHELL_LINGER_S: a line whose output is held
    outside its group reads on for SHELL_LINGER_S after its shell ended, and writes
    its row behind that. The daemon's end waits for that row.
    (The change: `SHELL_SAYS_S = 0.05`.)"""

    def test_a_line_whose_output_is_held_outside_its_group_still_has_its_end(self):
        d, thread = d22.ALineThatRunsWhenTheDaemonEnds.serves(self, "t23t24")
        pidfile = os.path.join(d.cwd, "pid-out")
        line = "setsid sh -c 'echo $$ > %s; exec sleep 25' & exec sleep 25" % pidfile
        self.assertEqual(d.handle({"op": "bash", "command": line, "uuid": "r1", "timeout": 60}), {"ok": True})
        self.assertTrue(tb.until(lambda: os.path.exists(pidfile) and os.path.getsize(pidfile) > 1 and d.shell_procs, 15))
        with open(pidfile) as f:
            self.pids.append(int(f.read()))
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        thread.join(30)
        self.assertFalse(thread.is_alive())
        log = tb.log_of(d)
        begun = [n for n, e in enumerate(log) if e["d"].get("type") == "bash"][0]
        self.assertEqual([e["d"]["type"] for e in log[begun:] if e["k"] == "b" and e["d"].get("type") in ("bash_done", "bridge_exit")],
                         ["bash_done", "bridge_exit"])
        # (What the bound is made of: the reading on, and a second for the row.)
        self.assertGreaterEqual(bridge.SHELL_SAYS_S, bridge.SHELL_LINGER_S + 1.0)


class WhatAPluginsFolderSays(unittest.TestCase):
    """23T25. `plugin_about`, which no test ran: what a plugin's folder says of itself
    for the plugin's details.
    (The changes: a `not` dropped from the guard on the path; `!= "modules"` to
    `== "modules"` where the hooks' events are named at the file's top.)"""

    def test_its_manifest_and_what_it_holds(self):
        root = tempfile.mkdtemp(prefix="mc-test-plugin-")
        for folder in (".claude-plugin", "skills/a", "skills/b", "commands", "agents", "hooks"):
            os.makedirs(os.path.join(root, folder))
        for name in ("skills/a/SKILL.md", "commands/c.md", "commands/c.txt", "agents/x.md", "agents/y.md", "agents/z.md"):
            open(os.path.join(root, name), "w").close()
        with open(os.path.join(root, ".claude-plugin", "plugin.json"), "w") as f:
            json.dump({"description": "d" * 700, "displayName": "T", "author": {"name": "n"}, "repository": "r"}, f)
        with open(os.path.join(root, "hooks", "hooks.json"), "w") as f:
            json.dump({"hooks": {"Stop": [], "PreToolUse": []}, "modules": ["m.js"]}, f)
        with open(os.path.join(root, ".mcp.json"), "w") as f:
            json.dump({"mcpServers": {"s": {}}}, f)
        self.assertEqual(bridge.plugin_about(root), {
            "description": "d" * 600, "title": "T", "author": "n", "homepage": "r", "skills": 1, "commands": 1, "agents": 3,
            "modules": 1, "hooks": ["PreToolUse", "Stop"], "mcp": ["s"]})
        for none in (None, 5, "relative", os.path.join(root, "nothing"), os.path.join(root, "commands", "c.md")):
            self.assertIsNone(bridge.plugin_about(none), none)
        # (The events named at the file's top, beside its modules.)
        with open(os.path.join(root, "hooks", "hooks.json"), "w") as f:
            json.dump({"Stop": [], "modules": ["m.js", "n.js"]}, f)
        about = bridge.plugin_about(root)
        self.assertEqual((about["hooks"], about["modules"]), (["Stop"], 2))
        with open(os.path.join(root, ".claude-plugin", "plugin.json"), "w") as f:
            json.dump(["no", "record"], f)
        os.unlink(os.path.join(root, "hooks", "hooks.json"))
        os.unlink(os.path.join(root, ".mcp.json"))
        self.assertEqual(bridge.plugin_about(root), {
            "description": "", "title": "", "author": "", "homepage": "", "skills": 1, "commands": 1, "agents": 3,
            "modules": 0, "hooks": [], "mcp": []})


class ClaudeCodesExitIsToldToHerdr(unittest.TestCase):
    """23T26. How the session stands is told to Herdr at Claude Code's exit: idle after
    a clean one, an error after any other.
    (The change: `if not again` to `if again` before the `report`.)"""

    def told(self, slot, code):
        d, claude = tb.running(slot)
        said = []
        d.reported = "working"
        d.report = lambda state, kind=None: said.append(state)
        claude.end(code)
        self.assertTrue(tb.until(lambda: d.state == "exited", 15))
        self.assertTrue(tb.until(lambda: tb.notes(d, "exit"), 15))
        tb.until(lambda: said, 10)
        return said

    def test_idle_after_a_clean_exit_and_error_after_another(self):
        self.assertEqual(self.told("t23t26a", 0), ["idle"])
        self.assertEqual(self.told("t23t26b", 1), ["error"])


class WhatAMessageKeepsOfThePanesOwn(unittest.TestCase):
    """23T26. `local` (where the pane has a message's pictures) is logged as it was sent.
    (The change: `cmd.get("local") or None` to `and None`.)"""

    def test_local_is_logged_as_it_came(self):
        d, claude = tb.running("t23t26c")
        tb.answer_to(d, claude, "initialize", {})
        local = {"images": ["/app/data/my-claude/p1.png"]}
        self.assertEqual(d.handle({"op": "user", "text": "look", "uuid": "u-1", "local": local}).get("ok"), True)
        rows = [e["d"] for e in tb.log_of(d) if e["k"] == "u" and e["d"].get("type") == "user"]
        self.assertEqual(rows[-1]["local"], local)
        self.assertEqual(d.handle({"op": "user", "text": "again", "uuid": "u-2"}).get("ok"), True)
        rows = [e["d"] for e in tb.log_of(d) if e["k"] == "u" and e["d"].get("type") == "user"]
        self.assertIsNone(rows[-1]["local"])


class FoldersForAPathBeingTyped(unittest.TestCase):
    """23T26. `dirs` gives forty folders at most, or as many as were asked for.
    (The change: the leave at `len(items) >= limit` never taken.)"""

    def test_forty_at_most_or_as_many_as_asked(self):
        root = tempfile.mkdtemp(prefix="mc-test-dirs-")
        for n in range(45):
            os.mkdir(os.path.join(root, "d%02d" % n))
        self.assertEqual(tb.said(bridge.cmd_dirs, {"cwd": root, "prefix": ""})["items"], ["d%02d/" % n for n in range(40)])
        self.assertEqual(tb.said(bridge.cmd_dirs, {"cwd": root, "prefix": "d0", "limit": 3})["items"], ["d00/", "d01/", "d02/"])


class AShellThatCannotBeStarted(unittest.TestCase):
    """23T26. A "!" line whose shell cannot be started (SHELL names nothing): its row
    ends, with the reason and the code a shell gives for a command it did not find.
    No test ran the line. (The change: `127` to `0` there.)"""

    def test_the_row_ends_and_says_why(self):
        d, _claude = tb.running("t23t26d")
        d.env["SHELL"] = "/nonexistent/zsh"
        d.shell({"timeout": 10}, "echo hi", "s1", "s1-out")
        done = tb.notes(d, "bash_done")[-1]
        self.assertEqual((done["uuid"], done["code"], done["stdout"]), ("s1", 127, ""))
        self.assertIn("/nonexistent/zsh", done["stderr"])
        # (Nothing of it is left counted, and the next line starts.)
        self.assertEqual((len(d.shell_procs), d.shell_by, d.shell_starts.locked()), (0, {}, False))


class WhenTheCountsWereWritten(unittest.TestCase):
    """23T26, the one the lens named and did not write: `/stats` says when Claude Code
    last wrote its counts, in milliseconds, as the pane reads a time.
    (The change: `* 1000` to `* 4000`.)"""

    def test_at_is_the_files_time_in_milliseconds(self):
        config = tempfile.mkdtemp(prefix="mc-test-config-")
        path = os.path.join(config, "stats-cache.json")
        with open(path, "w") as f:
            json.dump({"totalSessions": 4}, f)
        os.utime(path, (1700000000.25, 1700000000.25))
        with mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": config}):
            answer = tb.said(bridge.cmd_stats, {})
        self.assertEqual(answer["stats"]["totalSessions"], 4)
        self.assertEqual(answer["at"], int(os.path.getmtime(path) * 1000))
        self.assertEqual(answer["at"], 1700000000250)


if __name__ == "__main__":
    unittest.main()
