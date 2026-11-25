"""24H6, the daemon's half: its `reset` line names the mode the next start is given.

In a daemon that lives on (/clear, /restart, a rewind, a copy) the pane starts its
picture over at the `reset` line, and the mode under the box said "ask" until the next
start's own line named it, a second or more later (the history is read back, the shell
may be asked): where that start is given `--permission-mode acceptEdits`, and Shift+Tab
walked on from "ask". The `reset` line says `mode` now, where the start that follows is
given one (bridge.py `mode_next`); the pane's half is test/d25-mode.test.mjs, whose
lines are these.

One thing, two places that say it (the `reset` line here, the start's own words): held
against each other below, by the pane's own rule for a start's line (store.js
`modeGiven`: the last `--permission-mode` that names a mode).
Run: timeout 120 python3 -m unittest discover -s test -p 'test_d25_mode.py' -v
"""
import os
import re
import tempfile
import unittest

import test_bridge as tb

bridge = tb.bridge

with open(os.path.join(tb.MOD, "store.js"), encoding="utf-8") as f:
    STORE = f.read()
# The modes the pane knows, from its own table (not a third copy).
MODES = re.findall(r"'([A-Za-z]+)'", re.search(r"const PERMISSION_MODES = new Set\(\[(.*?)\]\)", STORE, re.S).group(1))


def as_the_pane_reads(argv):
    """The mode a start's line names, as the pane reads it (store.js `modeGiven`). Since
    26Q2 no port of the pane's rule stands here: it and the daemon's `mode_given` are
    held to ONE table of argument lists (test/d26-modes.json: test_d26_modes.py,
    d26-modes.test.mjs), and the daemon's function reads for both."""
    return bridge.mode_given(argv)


def lines(d, since=0):
    """The daemon's own lines from the `since`-th on: each one's kind, and what it says of the mode."""
    out = []
    for e in tb.log_of(d)[since:]:
        if e["k"] != "b":
            continue
        said = e["d"]
        if said.get("type") == "reset":
            out.append(("reset", said.get("mode")))
        elif said.get("type") == "spawn":
            out.append(("spawn", as_the_pane_reads(said["argv"])))
        elif said.get("type") in ("exit", "history_begin", "history_end"):
            out.append((said["type"], None))
    return out


class TheResetLineNamesTheModeOfTheNextStart(unittest.TestCase):
    def daemon(self, slot, sid="sess-d25m", **opts):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript(sid, cwd, [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")])
        d = tb.a_daemon(slot, cwd=cwd, **opts)
        d.session_id = sid
        d.spawn(sid)
        return d

    def test_the_pane_knows_the_modes(self):
        self.assertEqual(MODES, ["default", "acceptEdits", "plan", "auto", "bypassPermissions", "dontAsk"])

    def test_clear(self):
        d = self.daemon("d25m1", mode="acceptEdits")
        at = len(tb.log_of(d))
        self.assertTrue(d.handle({"op": "restart", "resume": False, "reason": "clear"})["ok"])
        # (The lines the pane's test walks: Claude Code's end, the reset, the start.)
        self.assertEqual(lines(d, at), [("exit", None), ("reset", "acceptEdits"), ("spawn", "acceptEdits")])
        self.assertEqual(tb.notes(d, "reset")[-1], {"type": "reset", "resume": None, "reason": "clear", "at": None, "mode": "acceptEdits"})

    def test_restart_reads_the_history_back_between_the_two_lines(self):
        d = self.daemon("d25m2", mode="acceptEdits")
        at = len(tb.log_of(d))
        self.assertTrue(d.handle({"op": "restart"})["ok"])
        self.assertEqual(lines(d, at), [("exit", None), ("reset", "acceptEdits"), ("history_begin", None), ("history_end", None), ("spawn", "acceptEdits")])
        self.assertEqual(tb.notes(d, "reset")[-1], {"type": "reset", "resume": "sess-d25m", "reason": None, "at": None, "mode": "acceptEdits"})

    def test_a_copy_and_a_wake(self):
        d = self.daemon("d25m3", mode="plan")
        self.assertTrue(d.handle({"op": "restart", "fork": True, "reason": "fork"})["ok"])
        self.assertEqual(tb.notes(d, "reset")[-1], {"type": "reset", "resume": "sess-d25m", "reason": "fork", "at": None, "copy": True, "mode": "plan"})
        self.assertTrue(d.handle({"op": "restart", "reason": "wake"})["ok"])
        self.assertEqual(tb.notes(d, "reset")[-1]["mode"], "plan")
        self.assertEqual(lines(d)[-1], ("spawn", "plan"))

    def test_the_mode_he_chose_in_the_daemon_is_the_one_named(self):
        # Shift+Tab to "plan": the daemon keeps it for its next start.
        d = self.daemon("d25m4", mode="acceptEdits")
        d.mode_chosen({"subtype": "success", "response": {"mode": "plan"}})
        at = len(tb.log_of(d))
        d.handle({"op": "restart", "resume": False, "reason": "clear"})
        self.assertEqual(lines(d, at), [("exit", None), ("reset", "plan"), ("spawn", "plan")])

    def test_the_mode_a_restart_itself_asks_for(self):
        d = self.daemon("d25m5", mode="acceptEdits")
        at = len(tb.log_of(d))
        d.handle({"op": "restart", "mode": "bypassPermissions"})
        self.assertEqual([one for one in lines(d, at) if one[0] in ("reset", "spawn")], [("reset", "bypassPermissions"), ("spawn", "bypassPermissions")])

    def test_a_start_that_is_given_none_has_a_line_that_names_none(self):
        # (The line as it was: said only where it is so, as `copy` is.)
        d = self.daemon("d25m6")
        at = len(tb.log_of(d))
        d.handle({"op": "restart", "resume": False, "reason": "clear"})
        self.assertEqual(tb.notes(d, "reset")[-1], {"type": "reset", "resume": None, "reason": "clear", "at": None})
        self.assertEqual(lines(d, at), [("exit", None), ("reset", None), ("spawn", None)])

    def test_the_two_lines_say_the_same_whatever_the_options(self):
        # The `reset` line's word against the start's own words, as the pane reads
        # each: the mode of the options, one among the conversation's own arguments
        # (in both spellings; they stand behind, and the last is the one taken), both,
        # his own settings named too (the daemon's then go another way: with_denial).
        own = [[], ["--permission-mode", "plan"], ["--permission-mode=plan"], ["--verbose", "--permission-mode", "dontAsk", "--debug"],
               ["--permission-mode", "plan", "--permission-mode=auto"], ["--settings", "{}", "--permission-mode", "plan"],
               ["--permission-mode"], ["--name", "x"]]
        n = 0
        for mode in (None, "acceptEdits", "bypassPermissions"):
            for args in own:
                n += 1
                opts = dict(({"mode": mode} if mode else {}), **({"args": args} if args else {}))
                d = self.daemon("d25m7x%d" % n, **opts)
                d.handle({"op": "restart", "resume": False, "reason": "clear"})
                said = [one for one in lines(d) if one[0] in ("reset", "spawn")][-2:]
                self.assertEqual([kind for kind, _mode in said], ["reset", "spawn"], opts)
                self.assertEqual(said[0][1], said[1][1], opts)
                # (26Q2: an option without its value, and the program does not start: no mode is named.)
                want = None if args == ["--permission-mode"] else \
                    "auto" if "--permission-mode=auto" in args else "dontAsk" if "dontAsk" in args else "plan" if any("plan" in a for a in args) else mode
                self.assertEqual(said[0][1], want, opts)

    def test_the_words_of_a_start_and_the_mode_they_name(self):
        for words, mode in (([], None), (["--permission-mode", "plan"], "plan"), (["--permission-mode=plan"], "plan"),
                            (["--permission-mode", "plan", "--permission-mode", "acceptEdits"], "acceptEdits"),
                            (["--permission-mode=plan", "-p", "--permission-mode", "auto"], "auto"),
                            (["--permission-mode"], None), (["--permission-mode="], None), (["--permission-modes", "plan"], None),
                            (["-p", "--model", "--permission-mode"], None)):
            self.assertEqual(bridge.mode_given(words), mode, words)


if __name__ == "__main__":
    unittest.main()
