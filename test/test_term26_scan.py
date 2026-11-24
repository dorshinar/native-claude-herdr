"""mod/builtins.py, pass 26: the ledger's 26Q1.

The scan dropped a literal that says `isEnabled:()=>!1` (2.1.331's "version",
"wellbeing", "pause-memory") and told the pane nothing; the program's own set of names
still holds it, so Claude Code answers "/version" as a command that is not available
here, and the pane said "/version runs only in a terminal's Claude Code. /terminal
/version opens one…": following that ended Claude Code here and opened a terminal that
has no such command. Now the helper says the names it dropped as switched off ("off",
OFF at most), and of each command whether a function the reading cannot evaluate gates
it ("gated": an `isEnabled` or an `isHidden` that is no constant), so that the pane
promises no more of such a name than "may". The cache's number went up with both.
Run: timeout 300 python3 -m unittest discover -s test -p 'test_term26_scan.py' -v
"""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

import test_bridge as tb  # noqa: F401  (the run's temporary folder is made there, and goes with the run)

HERE = os.path.dirname(os.path.abspath(__file__))
HELPER = os.path.join(HERE, "..", "mod", "builtins.py")
VERSIONS = os.path.expanduser("~/.local/share/claude/versions")

spec = importlib.util.spec_from_file_location("mc_builtins_term26", HELPER)
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)


def one(name, more="", kind="local-jsx"):
    """One command's literal, as the program writes it."""
    return 'var c_%s={type:"%s",name:"%s",description:"says %s"%s};\n' % (name.replace("-", "_"), kind, name, name, more)


class Scratch(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="mc-term26-scan-")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.state = os.path.join(self.tmp, "state")
        os.makedirs(self.state, 0o700)
        self.n = 0

    def read(self, text):
        self.n += 1
        path = os.path.join(self.tmp, "claude%d" % self.n)
        with open(path, "w") as f:
            f.write("#!/bin/sh\n// Version: 9.8.7\n" + text)
        return path, helper.read(path)

    def found(self, text):
        return self.read(text)[1]


class SwitchedOff(Scratch):
    def test_a_command_the_literal_switches_off_is_no_command_and_its_names_are_said(self):
        found = self.found(one("config") + one("version", ",isEnabled:()=>!1") + one("wellbeing", ',aliases:["breaks","downtime"],isEnabled:()=>false') + one("spaced", ",isEnabled: () => !1"))
        self.assertEqual([c["name"] for c in found["commands"]], ["config"])
        self.assertEqual(found["off"], ["breaks", "downtime", "spaced", "version", "wellbeing"])
        self.assertNotIn("reason", found)

    def test_with_nothing_switched_off_the_list_is_there_and_empty(self):
        self.assertEqual(self.found(one("config"))["off"], [])

    def test_one_hidden_for_everybody_is_neither_a_command_nor_said_as_off(self):
        # (A hidden command still runs where it is typed: the reading knows no more of it.)
        found = self.found(one("config") + one("secret", ",isHidden:!0") + one("quiet", ",isHidden:true"))
        self.assertEqual(([c["name"] for c in found["commands"]], found["off"]), (["config"], []))

    def test_a_command_written_twice_once_off_and_once_on_is_on(self):
        for text in (one("twice", ",isEnabled:()=>!1") + one("twice", ',aliases:["two"]'), one("twice", ',aliases:["two"]') + one("twice", ',aliases:["two"],isEnabled:()=>!1')):
            found = self.found(text)
            self.assertEqual(([c["name"] for c in found["commands"]], found["off"]), (["twice"], []), text)

    def test_an_off_literal_that_is_no_command_says_nothing(self):
        # A tool's literal, one with a name no command has, one with no name in quotes.
        found = self.found(
            one("config")
            + 'var t={type:"local",name:"tool",description:"D",inputSchema:Xy,isEnabled:()=>!1};\n'
            + 'var u={type:"local",name:"My Server",description:"D",isEnabled:()=>!1};\n'
            + 'var w={type:"local",name:Zq,description:"D",isEnabled:()=>!1};\n'
        )
        self.assertEqual((found["off"], found["left_out"]), ([], 0))

    def test_the_names_said_as_off_are_bounded(self):
        found = self.found(one("config") + "".join(one("off%03d" % n, ",isEnabled:()=>!1") for n in range(helper.OFF + 40)))
        self.assertEqual(helper.OFF, 64)
        self.assertEqual(len(found["off"]), helper.OFF)
        self.assertEqual([c["name"] for c in found["commands"]], ["config"])


class Gated(Scratch):
    def gated(self, more):
        found = self.found(one("cmd", more))
        self.assertEqual([c["name"] for c in found["commands"]], ["cmd"], more)
        return found["commands"][0].get("gated", False)

    def test_a_function_or_an_expression_the_reading_cannot_evaluate_gates_the_command(self):
        for more in (
            ",isEnabled:()=>Xy()",
            ',isEnabled:()=>ke("tengu_flag",!1)',
            ",isEnabled:Xy",
            ",isEnabled(){return Xy()}",
            ",isEnabled:()=>!0,isHidden:Yy",
            ",get isHidden(){return!Xy()}",
            ",isHidden:!Xy()",
        ):
            self.assertIs(self.gated(more), True, more)

    def test_what_holds_for_everybody_gates_nothing_and_the_field_is_not_there(self):
        for more in ("", ",isEnabled:()=>!0", ",isEnabled:()=>true", ",isEnabled: () => !0", ",isEnabled(){return!0}", ",isHidden:!1", ",isHidden:false", ",isEnabled:()=>!0,isHidden:!1"):
            found = self.found(one("cmd", more))
            self.assertNotIn("gated", found["commands"][0], more)

    def test_a_command_written_twice_is_gated_where_either_literal_is(self):
        for text in (one("twice", ",isEnabled:()=>Xy()") + one("twice"), one("twice") + one("twice", ",isEnabled:()=>Xy()")):
            self.assertIs(self.found(text)["commands"][0].get("gated"), True, text)


class TheCache(Scratch):
    def asked(self, *args):
        done = subprocess.run([sys.executable, "-I", HELPER, "scan", "--state", self.state] + list(args), capture_output=True, text=True, timeout=30)
        self.assertEqual((done.returncode, done.stderr), (0, ""))
        return json.loads(done.stdout)

    def test_what_was_kept_before_the_names_were_said_is_read_fresh(self):
        self.assertEqual(helper.SCAN, 3)
        path, _ = self.read(one("config") + one("version", ",isEnabled:()=>!1") + one("ship", ",isEnabled:()=>Xy()"))
        about = os.stat(path)
        old = {"commands": [{"name": "config", "aliases": [], "kind": "local-jsx", "description": "D", "hint": "", "availability": None}], "marks": 1, "left_out": 0, "version": "9.8.7"}
        with open(os.path.join(self.state, "builtins.json"), "w") as f:
            json.dump({"scan": 2, "programs": {os.path.realpath(path): {"stamp": [about.st_size, about.st_mtime_ns], "found": old, "at": 1}}}, f)
        said = self.asked("--bin", path)
        self.assertIs(said["cached"], False)
        self.assertEqual(said["off"], ["version"])
        self.assertEqual([c.get("gated", False) for c in said["commands"]], [False, True])
        again = self.asked("--bin", path)
        self.assertEqual((again["cached"], again["off"], [c.get("gated", False) for c in again["commands"]]), (True, ["version"], [False, True]))

    def test_the_helper_still_fits_one_argument(self):
        with open(HELPER, encoding="utf-8") as f:
            self.assertLess(len(f.read().encode("utf-8")), 60000)  # (one argument holds 128 KiB)


class TheRealProgram(unittest.TestCase):
    """Where this machine has Claude Code 2.1.331: what the protocol lens read of its
    text (/tmp/mc-p26-q): three commands switched off, and /update's command gated."""

    def test_the_three_it_switches_off_and_the_gate_of_update(self):
        path = os.path.join(VERSIONS, "2.1.331")
        if not os.path.isfile(path):
            self.skipTest("no %s on this machine" % path)
        found = helper.read(path)
        self.assertNotIn("reason", found)
        names = {c["name"] for c in found["commands"]}
        for name in ("version", "wellbeing", "pause-memory"):
            self.assertIn(name, found["off"])
            self.assertNotIn(name, names)
        by_alias = {alias: c for c in found["commands"] for alias in c["aliases"]}
        self.assertIs(by_alias["update"].get("gated"), True)
        self.assertEqual(by_alias["update"]["name"], "restart")
        # (One that nothing gates, for the difference.)
        self.assertNotIn("gated", {c["name"]: c for c in found["commands"]}["theme"])


if __name__ == "__main__":
    unittest.main()
