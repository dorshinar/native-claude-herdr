"""mod/builtins.py (the slash commands read from Claude Code's own program), what pass
24's tests lens found there: the ledger's 24T22 to 24T25, 24T27 to 24T29.

Two faults: a FIFO (or a device) where the kept file or the program is gave no answer
(24T28), and a program that is all marks made the search hold a place for each one,
206 MB for 18 MB (24T29). The rest are rules that no test held: 26 planted faults of
the lens passed every test; each has its test here, or a line in the ledger that says
why nobody would meet it.
Run: timeout 300 python3 -m unittest discover -s test -p 'test_d24c_scan.py' -v
"""
import contextlib
import importlib.util
import io
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

import test_bridge as tb  # (the run's temporary folder is made there, and goes with the run)
import test_term24 as t24

HERE = os.path.dirname(os.path.abspath(__file__))
HELPER = os.path.join(HERE, "..", "mod", "builtins.py")
PANE = os.path.join(HERE, "..", "mod", "builtins.js")

# (A copy of the module of its own: a constant made small here is not another file's.)
spec = importlib.util.spec_from_file_location("mc_builtins_d24c", HELPER)
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)

TEXT = t24.TEXT  # the made-up program of fifteen commands


def lit(name, description="D", more=""):
    """One command's literal as the program's text has it."""
    return ('var x={type:"local",name:%s,description:%s%s};\n' % (json.dumps(name), json.dumps(description), more)).encode("utf-8")


SIXTY = b"".join(lit("c%02d" % n) for n in range(60))


class Clock:
    """Stands in for the helper's `time`: each look at it is one second later."""

    def __init__(self):
        self.now = 0.0

    def time(self):
        self.now += 1.0
        return self.now


@contextlib.contextmanager
def with_(**constants):
    was = {name: getattr(helper, name) for name in constants}
    for name, value in constants.items():
        setattr(helper, name, value)
    try:
        yield
    finally:
        for name, value in was.items():
            setattr(helper, name, value)


class Scratch(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="mc-d24c-scan-")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.state = os.path.join(self.tmp, "state")
        os.mkdir(self.state, 0o700)
        self.place = os.path.join(self.state, "builtins.json")
        self.path = self.written(TEXT)

    def written(self, data, name="claude"):
        path = os.path.join(self.tmp, name)
        with open(path, "wb") as f:
            f.write(data)
        return path

    def asked(self, *args, limit=10, env=None):
        """The helper in a process of its own, as the pane runs it; what it answered."""
        try:
            done = subprocess.run([sys.executable, "-I", HELPER, "scan"] + list(args), capture_output=True, text=True, timeout=limit, env=env)
        except subprocess.TimeoutExpired:
            self.fail("no answer in %d s: %r" % (limit, args))
        self.assertEqual((done.returncode, done.stderr), (0, ""))
        self.raw = done.stdout
        return json.loads(done.stdout)

    def scan(self, *more):
        return helper.scan(["--bin", self.path, "--state", self.state] + list(more))

    def names(self, said):
        return [c["name"] for c in said["commands"]]

    def kept_as(self, found, scan=None, stamp=None, more=None):
        """A kept file as the helper writes it, with this program's entry as given."""
        about = os.stat(self.path)
        programs = {os.path.realpath(self.path): {"stamp": stamp or [about.st_size, about.st_mtime_ns], "found": found, "at": time.time()}}
        programs.update(more or {})
        with open(self.place, "w") as f:
            json.dump({"scan": helper.SCAN if scan is None else scan, "programs": programs}, f)

    def within(self, seconds, what):
        """What `what` returns or raises, where it comes back within so long."""
        out = []

        def run():
            try:
                out.append(("returned", what()))
            except BaseException as e:
                out.append(("raised", e))

        thread = threading.Thread(target=run, daemon=True)
        thread.start()
        thread.join(seconds)
        self.assertTrue(out, "it did not come back in %d s" % seconds)
        return out[0]


PLANTED = {"commands": [{"name": "planted", "aliases": [], "kind": "local", "description": "From a kept file", "hint": ""}], "marks": 1, "left_out": 0, "version": "0.0.0"}


class NoFileAtAFilesPlace(Scratch):
    """24T28. A FIFO's open waits for somebody to write to it, and its read for what he
    writes: the helper stood there until the pane's 20 seconds ended it, at each asking."""

    def test_a_fifo_where_the_kept_file_is(self):
        os.mkfifo(self.place)
        said = self.asked("--bin", self.path, "--state", self.state)
        self.assertEqual((len(said["commands"]), said["cached"]), (15, False))
        # (What was read is kept in its place, which is a file from now on.)
        self.assertTrue(stat.S_ISREG(os.lstat(self.place).st_mode))
        self.assertIs(self.asked("--bin", self.path, "--state", self.state)["cached"], True)

    def test_a_fifo_there_that_somebody_holds_open_to_write(self):
        # (Then the open comes back at once, and it is the read that waits.)
        os.mkfifo(self.place)
        reader = os.open(self.place, os.O_RDONLY | os.O_NONBLOCK)
        self.addCleanup(os.close, reader)
        writer = os.open(self.place, os.O_WRONLY | os.O_NONBLOCK)
        self.addCleanup(os.close, writer)
        said = self.asked("--bin", self.path, "--state", self.state)
        self.assertEqual((len(said["commands"]), said["cached"]), (15, False))
        self.assertTrue(stat.S_ISREG(os.lstat(self.place).st_mode))

    def test_a_fifo_where_the_program_is(self):
        fifo = os.path.join(self.tmp, "program")
        os.mkfifo(fifo)
        said = self.asked("--bin", fifo, "--state", self.state)
        self.assertEqual(said["commands"], [])
        self.assertIn("is not a file", said["reason"])
        self.assertEqual(os.listdir(self.state), [])

    def test_a_device_and_a_folder_where_the_program_is(self):
        for path in ("/dev/null", "/dev/zero", self.tmp):
            if not os.path.exists(path):
                continue
            said = self.asked("--bin", path, "--state", self.state)
            self.assertEqual(said["commands"], [], path)
            self.assertIn("is not a file", said["reason"], path)

    def test_a_link_to_a_device_where_the_kept_file_is(self):
        if not os.path.exists("/dev/zero"):
            self.skipTest("no /dev/zero here")
        os.symlink("/dev/zero", self.place)
        said = self.asked("--bin", self.path, "--state", self.state)
        self.assertEqual((len(said["commands"]), said["cached"]), (15, False))
        self.assertTrue(stat.S_ISREG(os.lstat(self.place).st_mode))  # (the link is gone, not what it named)

    def test_the_reading_itself_does_not_wait_either(self):
        # (The asking looks first; the reading is its own guard where the place changes
        # between the two.)
        fifo = os.path.join(self.tmp, "program")
        os.mkfifo(fifo)
        how, what = self.within(5, lambda: helper.read(fifo))
        self.assertEqual(how, "raised")
        self.assertIsInstance(what, OSError)
        os.mkfifo(self.place)
        about = os.stat(self.path)
        self.assertEqual(self.within(5, lambda: helper.kept(self.state, os.path.realpath(self.path), [about.st_size, about.st_mtime_ns])), ("returned", None))


class TheMarksAreCapped(Scratch):
    """24T29. No more marks are walked than MARKS; the search held every one it found."""

    def test_a_program_that_is_all_marks(self):
        # The lens' shape: 18 MB of one mark, two million of them (206 MB before).
        path = self.written(b"aliases:[" * 2000000, "marks")
        done = subprocess.run([sys.executable, "-I", "-c", t24.MEASURED, sys.executable, "-I", HELPER, "scan", "--bin", path, "--state", self.state],
                              capture_output=True, text=True, timeout=120)
        measured = json.loads(done.stdout)
        said = json.loads(measured["out"])
        self.assertEqual((said["commands"], said["marks"]), ([], helper.MARKS))
        self.assertIn("more than %d marks" % helper.MARKS, said["reason"])
        self.assertLess(measured["kb"], 80 * 1024)

    def mixed(self):
        kinds = helper.MARKS_OF
        text = b"".join(kinds[n % len(kinds)] + b";" + b"x" * (n % 7) for n in range(400))
        every = sorted(m.start() for kind in kinds for m in re.finditer(re.escape(kind), text))
        self.assertEqual(len(every), 400)
        return self.written(text, "mixed"), text, every

    def test_the_places_held_are_the_first_ones_in_the_files_order_and_one_more_than_are_walked(self):
        path, text, every = self.mixed()
        for block in (64, 100, 1000, 8 << 20):
            with with_(BLOCK=block, MARKS=10):
                fd = os.open(path, os.O_RDONLY)
                try:
                    where = helper.marks(fd, len(text), time.time() + 60)[0]
                finally:
                    os.close(fd)
            self.assertEqual(where, every[:11], block)

    def test_a_file_with_fewer_has_them_all(self):
        path, text, every = self.mixed()
        for block in (64, 8 << 20):
            with with_(BLOCK=block, MARKS=399):
                fd = os.open(path, os.O_RDONLY)
                try:
                    where = helper.marks(fd, len(text), time.time() + 60)[0]
                finally:
                    os.close(fd)
            self.assertEqual(where, every, block)

    def test_the_search_reads_no_further_than_it_holds(self):
        path, text, every = self.mixed()
        reads = []
        real = os.pread

        def pread(fd, n, at):
            reads.append(at)
            return real(fd, n, at)

        with with_(BLOCK=64, MARKS=10), mock.patch.object(helper.os, "pread", pread):
            fd = os.open(path, os.O_RDONLY)
            try:
                helper.marks(fd, len(text), time.time() + 60)
            finally:
                os.close(fd)
        self.assertGreater(len(text) // 64, 50)
        self.assertLess(len(reads), 8)

    def test_and_the_reading_says_that_there_were_more(self):
        with with_(MARKS=10):
            found = helper.read(self.written(SIXTY, "sixty"))
        self.assertEqual((found["marks"], len(found["commands"])), (10, 10))
        self.assertIn("more than 10 marks", found["reason"])


class AReadingCutShort(Scratch):
    """24T23, the helper's half: a reading that ran out of its time says so, and is not
    kept: the next asking reads again."""

    def test_the_time_is_looked_at_between_two_marks(self):
        with mock.patch.object(helper, "time", Clock()):
            found = helper.read(self.written(SIXTY, "sixty"), until=5.5)
        self.assertEqual((found["marks"], self.names(found)), (4, ["c00", "c01", "c02", "c03"]))
        self.assertIn("took too long", found["reason"])

    def test_and_between_two_blocks_of_the_search(self):
        with with_(BLOCK=64), mock.patch.object(helper, "time", Clock()):
            found = helper.read(self.written(SIXTY, "sixty"), until=10.5)
        self.assertEqual((found["marks"], found["commands"]), (0, []))
        self.assertIn("took too long", found["reason"])

    def test_a_search_that_ran_out_of_time_before_its_first_mark_says_that(self):
        # (It said "no command table": true of a wrapper script, not of a program whose
        # table stands behind what was read.)
        with with_(BLOCK=64), mock.patch.object(helper, "time", Clock()):
            found = helper.read(self.written(b"function q(){return 1}\n" * 60 + SIXTY, "late"), until=3.5)
        self.assertEqual(found["commands"], [])
        self.assertIn("took too long", found["reason"])
        self.assertNotIn("no command", found["reason"])

    def test_a_reading_cut_by_its_time_is_not_kept(self):
        self.path = self.written(SIXTY, "sixty")
        with mock.patch.object(helper, "time", Clock()):
            said = self.scan()
        self.assertIn("took too long", said["reason"])
        self.assertTrue(0 < len(said["commands"]) < 60, len(said["commands"]))  # (what it had is said)
        self.assertIs(said["cached"], False)
        self.assertEqual(os.listdir(self.state), [])
        again = self.scan()
        self.assertEqual((len(again["commands"]), again["cached"], again.get("reason")), (60, False, None))
        self.assertIs(self.scan()["cached"], True)

    def test_nor_is_one_that_stopped_at_the_cap_of_marks(self):
        self.path = self.written(SIXTY, "sixty")
        with with_(MARKS=10):
            said = self.scan()
        self.assertEqual(len(said["commands"]), 10)
        self.assertEqual(os.listdir(self.state), [])

    def test_the_helper_ends_by_itself_before_the_pane_stops_waiting(self):
        with open(PANE, encoding="utf-8") as f:
            given = int(re.search(r"const SCAN_MS = (\d+);", f.read()).group(1))
        # (Five seconds for python's start over the link and for the literal it is at.)
        self.assertLessEqual(helper.SECONDS * 1000 + 5000, given)
        self.assertGreaterEqual(helper.SECONDS, 4)  # (twice what the real program takes at load 20)


class WhereClaudeIs(Scratch):
    """24T22. herdr-core starts things with a small PATH: `claude` is then found in the
    four places bridge.py's `find_claude` knows, and no test went that way."""

    def home(self):
        home = os.path.join(self.tmp, "home")
        os.mkdir(home)
        return home

    def test_in_the_home_folder_where_the_path_has_none(self):
        home = self.home()
        env = {"HOME": home, "PATH": "/nonexistent"}
        if not any(os.path.exists(p) for p in ("/opt/homebrew/bin/claude", "/usr/local/bin/claude")):
            self.assertEqual(self.asked("--state", self.state, env=env)["reason"], "claude was not found")
        second = os.path.join(home, ".claude", "local")
        os.makedirs(second)
        shutil.copy(self.path, os.path.join(second, "claude"))
        said = self.asked("--state", self.state, env=env)
        self.assertEqual((said["binary"], len(said["commands"])), (os.path.realpath(os.path.join(second, "claude")), 15))
        # (…and the first of them before the second.)
        first = os.path.join(home, ".local", "bin")
        os.makedirs(first)
        with open(os.path.join(first, "claude"), "wb") as f:
            f.write(lit("only"))
        said = self.asked("--state", self.state, env=env)
        self.assertEqual((said["binary"], self.names(said)), (os.path.realpath(os.path.join(first, "claude")), ["only"]))

    def test_each_of_the_four_in_their_order_and_the_path_before_them(self):
        home = self.home()
        with mock.patch.dict(os.environ, {"HOME": home}):
            places = [os.path.expanduser(p) for p in ("~/.local/bin/claude", "~/.claude/local/claude")] + ["/opt/homebrew/bin/claude", "/usr/local/bin/claude"]
            for n, place in enumerate(places):
                there = places[n:]
                with mock.patch.object(helper.shutil, "which", lambda name: None), mock.patch.object(helper.os.path, "exists", lambda p: p in there):
                    self.assertEqual(helper.program(), os.path.realpath(place), place)
            with mock.patch.object(helper.shutil, "which", lambda name: None), mock.patch.object(helper.os.path, "exists", lambda p: False):
                self.assertIsNone(helper.program())
            with mock.patch.object(helper.shutil, "which", lambda name: self.path), mock.patch.object(helper.os.path, "exists", lambda p: True):
                self.assertEqual(helper.program(), os.path.realpath(self.path))
        # (The same four that the daemon looks in.)
        with open(os.path.join(HERE, "..", "mod", "bridge.py"), encoding="utf-8") as f:
            daemon = f.read()
        self.assertIn('for path in ("~/.local/bin/claude", "~/.claude/local/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude"):', daemon)

    def test_a_version_that_is_a_way_to_another_file_is_no_version(self):
        versions = os.path.join(self.tmp, "versions")
        os.mkdir(versions)
        for name in ("2.1.330", "2.1.331", "claude", "latest"):
            with open(os.path.join(versions, name), "w") as f:
                f.write(name)
        self.written(b"x", "wrapper")
        link = os.path.join(self.tmp, "link")
        os.symlink(os.path.join(versions, "2.1.331"), link)
        self.assertTrue(helper.program(link, "2.1.330").endswith("/versions/2.1.330"))
        for version in ("../wrapper", "claude", "latest", "2.1.330/../../wrapper", "v2.1.330", " 2.1.330"):
            self.assertTrue(helper.program(link, version).endswith("/versions/2.1.331"), version)


class WhatIsKept(Scratch):
    """24T24 and the kept file's other rules that no test held."""

    def test_what_another_number_of_the_scan_kept_is_read_fresh(self):
        # (After a change of the reading's rules the list of before would be said until
        # the program itself changed.)
        other = {"/some/other/claude": {"stamp": [1, 2], "found": PLANTED, "at": time.time() + 60}}
        for number in (helper.SCAN + 1, helper.SCAN - 1, "1", [helper.SCAN]):
            self.kept_as(PLANTED, scan=number, more=other)
            said = self.scan()
            self.assertEqual((len(said["commands"]), said["cached"]), (15, False), number)
            with open(self.place) as f:
                now = json.load(f)
            # (…and nothing of that file is carried into the new one.)
            self.assertEqual((now["scan"], list(now["programs"])), (helper.SCAN, [os.path.realpath(self.path)]), number)
            self.assertIs(self.scan()["cached"], True)
        # The twin: under its own number the kept one is believed.
        self.kept_as(PLANTED)
        self.assertEqual((self.names(self.scan()), self.scan()["cached"]), (["planted"], True))

    def test_another_program_at_the_same_path_with_the_same_time(self):
        # (An installer that keeps a file's time: the size says it is another.)
        first = self.scan()
        about = os.stat(self.path)
        with open(self.path, "ab") as f:
            f.write(lit("more"))
        os.utime(self.path, ns=(about.st_atime_ns, about.st_mtime_ns))
        self.assertEqual(os.stat(self.path).st_mtime_ns, about.st_mtime_ns)
        said = self.scan()
        self.assertIs(said["cached"], False)
        self.assertEqual(len(said["commands"]), len(first["commands"]) + 1)

    def test_a_kept_file_over_four_megabytes_is_not_read_to_its_end(self):
        padding = {"/some/other/claude": {"stamp": [1, 2], "found": {"commands": [{"name": "big", "description": "d" * (5 << 20)}]}, "at": 1}}
        self.kept_as(PLANTED, more=padding)
        self.assertGreater(os.path.getsize(self.place), 4 << 20)
        said = self.scan()
        self.assertEqual((len(said["commands"]), said["cached"]), (15, False))
        self.assertLess(os.path.getsize(self.place), 1 << 20)  # (and it is replaced by a small one)
        self.assertIs(self.scan()["cached"], True)

    def test_kept_commands_that_are_no_list_are_not_believed(self):
        for found in ({"commands": "abc"}, {"commands": None}, {"commands": {"name": "x"}}, {"commands": 7}, {}):
            self.kept_as(found)
            said = self.scan()
            self.assertEqual((len(said["commands"]), said["cached"]), (15, False), found)


class TheShapesOfACommand(Scratch):
    """The bounds of one command and of the list, and what is a name."""

    def found(self, data):
        return helper.read(self.written(data, "shapes"))

    def test_a_description_a_hint_and_the_aliases_are_capped(self):
        aliases = ",aliases:[%s]" % ",".join('"a%d"' % n for n in range(20))
        found = self.found(lit("long", "w " * 3000, ',argumentHint:"%s"' % ("h" * 5000) + aliases))
        one = found["commands"][0]
        self.assertEqual((len(one["description"]), len(one["hint"]), one["aliases"]), (400, 160, ["a%d" % n for n in range(8)]))
        # (Written twice: the two lists of aliases together are capped too.)
        twice = lit("two", "d", ',aliases:["a1","a2","a3","a4","a5","a6"]') + lit("two", "d", ',aliases:["b1","b2","b3","b4","b5","b6"]')
        self.assertEqual(self.found(twice)["commands"][0]["aliases"], ["a1", "a2", "a3", "a4", "a5", "a6", "b1", "b2"])

    def test_no_more_commands_are_said_than_the_most(self):
        found = self.found(b"".join(lit("c%03d" % n) for n in range(helper.MOST + 50)))
        self.assertEqual(self.names(found), ["c%03d" % n for n in range(helper.MOST)])

    def test_a_name_is_one_a_person_can_type_and_all_of_it(self):
        good = ["a" * 49, "ok", "a--b:c_d", "x9"]
        bad = ["a" * 50, "a" * 4000, "ship rm", "ship\nrm", "ship\n", "ok!", "Ship", "-rf", "../../etc", "9lives", "a/b", ""]
        found = self.found(b"".join(lit(name) for name in good + bad))
        self.assertEqual(sorted(self.names(found)), sorted(good))
        # (The same where the name is a variable and stands in an alias or in userFacingName.)
        by_alias = b'var y={type:"local",name:Zq,aliases:["bad name","fine"],description:"x"};\nvar z={type:"local",name:Zr,userFacingName:()=>"not ok!",aliases:["second rm","other"],description:"x"};\n'
        found = self.found(by_alias)
        self.assertEqual([(c["name"], c["aliases"]) for c in found["commands"]], [("fine", []), ("other", [])])

    def test_only_the_three_kinds_are_a_command_by_their_type(self):
        text = (b'var a={type:"localhost",name:"host",description:"x"},b={type:"text",name:"schema",aliases:["s"]},'
                b'c={type:"local-other",name:"other",description:"x"},d={type:"prompt",name:"real",description:"x"};')
        found = self.found(text)
        self.assertEqual([(c["name"], c["kind"]) for c in found["commands"]], [("real", "prompt")])

    def test_a_literal_with_three_marks_is_one_literal(self):
        # (Each mark of a literal comes to it: one that has no name is left out once.)
        found = self.found(b'var a={type:"local",name:q,description:"d",argumentHint:"h",menuDescription:"m"};' + lit("one"))
        self.assertEqual((found["left_out"], found["marks"], self.names(found)), (1, 4, ["one"]))

    def test_no_more_braces_are_tried_for_a_mark_than_the_cap(self):
        tried = []
        real = helper.literal

        def literal(*args):
            tried.append(args[1])
            return real(*args)

        # (A mark behind three thousand braces of which none begins its literal.)
        with mock.patch.object(helper, "literal", literal):
            found = self.found(b"x=" + b"({" * 3000 + b' type:"local" ')
        self.assertEqual(found["commands"], [])
        self.assertEqual(len(tried), helper.OPENERS)


class TheAnswerItself(Scratch):
    def test_one_line_that_ends(self):
        self.asked("--bin", self.path, "--state", self.state)
        self.assertTrue(self.raw.endswith("}\n"))
        self.assertEqual(self.raw.count("\n"), 1)

    def test_whatever_the_asking_throws_is_an_answer(self):
        def throws(args):
            raise RuntimeError("anything at all")

        out = io.StringIO()
        with mock.patch.object(helper, "scan", throws), contextlib.redirect_stdout(out):
            code = helper.main(["scan", "--bin", self.path])
        said = json.loads(out.getvalue())
        self.assertEqual((code, said["commands"]), (0, []))
        self.assertIn("anything at all", said["reason"])

    def test_a_program_that_is_not_there_is_an_answer_of_the_asking(self):
        gone = os.path.join(self.tmp, "gone")
        os.symlink(os.path.join(self.tmp, "nowhere"), os.path.join(self.tmp, "dangling"))
        for path in (gone, os.path.join(self.tmp, "dangling"), os.path.join(self.path, "below-a-file")):
            said = helper.scan(["--bin", path, "--state", self.state])
            self.assertEqual(said["commands"], [], path)
            self.assertIn("could not be read", said["reason"], path)

    def test_the_folder_it_keeps_in_is_the_panes_own(self):
        # (Where no folder is named: the one the daemon's state is in.)
        home = os.path.join(self.tmp, "home")
        with mock.patch.dict(os.environ, {"HOME": home, "XDG_STATE_HOME": os.path.join(self.tmp, "xdg")}):
            self.assertEqual(helper.state_folder(), os.path.join(self.tmp, "xdg", "my-claude"))
            self.assertEqual(helper.state_folder("/named"), "/named")
            del os.environ["XDG_STATE_HOME"]
            self.assertEqual(helper.state_folder(), os.path.join(home, ".local", "state", "my-claude"))
        self.assertEqual(os.path.basename(tb.bridge.STATE), "my-claude")
        # …and through an asking that names none: kept there.
        mine = os.path.join(self.tmp, "xdg", "my-claude")
        os.makedirs(mine)
        env = dict(os.environ, XDG_STATE_HOME=os.path.join(self.tmp, "xdg"))
        self.assertIs(self.asked("--bin", self.path, env=env)["cached"], False)
        self.assertEqual(os.listdir(mine), ["builtins.json"])
        self.assertIs(self.asked("--bin", self.path, env=env)["cached"], True)


if __name__ == "__main__":
    unittest.main()
