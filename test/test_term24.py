"""mod/builtins.py: the slash commands read from Claude Code's own program.
Run: python3 -m unittest test.test_term24   (or the whole: tools/test.sh py)

A made-up program text with every shape a command's literal has there, then the real
programs where this machine has them (skipped where it has not).
"""
import importlib.util
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
HELPER = os.path.join(HERE, "..", "mod", "builtins.py")
VERSIONS = os.path.expanduser("~/.local/share/claude/versions")

spec = importlib.util.spec_from_file_location("mc_builtins_under_test", HELPER)
builtins_py = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builtins_py)

# Each piece is one shape; `JUNK` between them is what stands between two commands in
# the real text (functions, strings with braces, a regular expression).
JUNK = 'function q(e){if(e)return{ok:!0};return"}{"}var Zs=/^(?:\\w+=\\S* )*["{]x\\//,w=`a ${q({b:1})} {`;'
PIECES = [
    # plain
    'var a1={type:"local-jsx",name:"alpha",description:"Alpha does it",argumentHint:"<x>",aliases:["al","alph"]};',
    # a name that is a variable, no `type`: a bundled skill's (the real /ship)
    'var K={name:$o,aliases:["ship"],isHidden:V,userFacingName:()=>V()?$o:"ship",menuDescription:"Ship menu words",'
    'description:"Ship long words for the model",argumentHint:"[low|high] [<pr#>]",reviews:!0,'
    'usage:(e)=>`Usage: ${e} [low|high]\\nWith {no} pull request ${g({a:`in${1}ner`})} days.`},'
    'z={name:q,aliases:["ship:steward"],menuDescription:"Steward menu words",description:"Steward long",argumentHint:"[stop]"};',
    # nested braces, a function, an import
    'var n1={type:"local",name:"nest",requires:{ink:!0,deep:{a:[1,{b:2}]}},isEnabled:()=>x()&&!y,description:"Nested one",load:()=>import("/x.js")};',
    # braces and quotes inside strings, before and behind the mark
    'var b1={description:"an open { brace, a \\" quote and a } too",type:"local-jsx",name:"brace",immediate:!0};',
    'var b2={type:"local",name:"open",description:"only { opens",argumentHint:\'<a "b" {c>\'};',
    # a template literal as the description, and nested ones in a field before another
    'var t1={type:"local",name:"tpl",usage:(e)=>`a ${e?`x{${e}`:"}"} b`,description:`Lists ${n} things`,argumentHint:"[n]"};',
    # two side by side: the second's description stands right behind the first's mark
    'var s=[{type:"local",name:"first",load:()=>x},{description:"The second\'s own",type:"local-jsx",name:"second"}];',
    # a regular expression with a quote and a brace in a function
    'var r1={type:"local",name:"rx",isEnabled:()=>/["{]/.test(x)||y.replace(/\\//g,"{"),description:"Behind a regex"};',
    # a field written as a function of one return; a condition's two branches
    'var g1={type:"local-jsx",name:"getter",get description(){return"From a getter"},get argumentHint(){return"[id]"},get isHidden(){return!1}};',
    'var g2={type:"local-jsx",name:"either",get description(){return f()?"When it holds":"When it does not"},get argumentHint(){return"["+l.join("|")+"]"}};',
    # written twice, for the terminal and without one
    'var d1={type:"local",name:"twice",supportsNonInteractive:!0,description:"",aliases:["two"]},d2={type:"local-jsx",name:"twice",description:"Twice said",aliases:["again"]};',
    # escapes
    'var e1={type:"local",name:"esc",description:"Caf\\u00e9 \\u2014 it\\\'s \\"quoted\\"\\n\\ud83d\\ude00 \\u{1F600} \\x41"};',
    # a description in two halves
    'var c1={type:"prompt",name:"halves",description:"One half, "+"the other half"};',
    # no command: a builder (no name in quotes anywhere), a tool, one hidden for everybody,
    # a name no command has, the mark as words in a string, a schema
    'function ac(e){let o={type:"prompt",name:e.name,description:e.description,aliases:e.aliases};return o}',
    'var T=En({registryToolId:"8dcf",name:"tool",aliases:["t"],description:"A tool",userFacingName:()=>"tool",get inputSchema(){return z()}});',
    'var h1={type:"local",name:"hidden",description:"Never shown",isHidden:!0},h2={type:"local",name:"off",description:"Off",isEnabled:()=>!1};',
    'var u1={type:"local",name:"Not A Name",description:"x"},u2={name:"plain",description:"just an object"};',
    "var w='the words type:\"local\" and aliases:[ in a string',sch=c({name:r().describe(\"Skill name\"),description:r().describe(\"What\"),argumentHint:r().describe('Hint (e.g., \"<file>\")'),aliases:I(r()).optional()});",
]
TEXT = ("\0\0ELF" + JUNK + JUNK.join(PIECES) + JUNK + "\n// Version: 9.8.7\n").encode("utf-8")


# Runs a program and says what it printed and the most memory it held (KB).
MEASURED = (
    "import json, os, subprocess, sys\n"
    "child = subprocess.Popen(sys.argv[1:], stdout=subprocess.PIPE)\n"
    "out = child.stdout.read()\n"
    "used = os.wait4(child.pid, 0)[2]\n"
    "sys.stdout.write(json.dumps({'out': out.decode('utf-8'), 'kb': used.ru_maxrss}))\n"
)


def crude(data):
    """The first try (a window of text around each mark): kept here to show its fault."""
    import re

    text = data.decode("latin-1")
    found = {}
    for m in re.finditer(r'type:"(local-jsx|local|prompt)"', text):
        window = text[max(0, m.start() - 600) : m.end() + 600]
        name = re.search(r'name:"([a-z][a-z0-9:-]{1,30})"', window)
        desc = re.search(r'description:"([^"]{3,160})', window)
        if name:
            found.setdefault(name.group(1), desc.group(1) if desc else "")
    return found


class MadeUp(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="mc-term24-")
        cls.path = os.path.join(cls.tmp, "claude")
        with open(cls.path, "wb") as f:
            f.write(TEXT)
        cls.found = builtins_py.read(cls.path)
        cls.by = {c["name"]: c for c in cls.found["commands"]}

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_the_commands_and_no_others(self):
        self.assertEqual(
            sorted(self.by),
            sorted(["alpha", "ship", "ship:steward", "nest", "brace", "open", "tpl", "first", "second", "rx", "getter", "either", "twice", "esc", "halves"]),
        )
        self.assertEqual(self.found["version"], "9.8.7")
        self.assertNotIn("reason", self.found)

    def test_plain(self):
        self.assertEqual(self.by["alpha"], {"name": "alpha", "aliases": ["al", "alph"], "kind": "local-jsx", "description": "Alpha does it", "hint": "<x>", "availability": None})

    def test_a_name_that_is_a_variable_is_the_string_in_userFacingName_or_the_first_alias(self):
        # (26Q1, "gated": its literal has an `isEnabled` the reading cannot evaluate.)
        self.assertEqual(self.by["ship"], {"name": "ship", "aliases": [], "kind": "", "description": "Ship menu words", "hint": "[low|high] [<pr#>]", "availability": None, "gated": True})
        self.assertEqual(self.by["ship:steward"]["description"], "Steward menu words")
        self.assertEqual(self.by["ship:steward"]["hint"], "[stop]")

    def test_one_with_no_name_in_quotes_is_left_out_and_counted(self):
        self.assertEqual(self.found["left_out"], 1)

    def test_nested_braces_and_braces_in_strings(self):
        self.assertEqual(self.by["nest"]["description"], "Nested one")
        self.assertEqual(self.by["brace"]["description"], 'an open { brace, a " quote and a } too')
        self.assertEqual(self.by["brace"]["kind"], "local-jsx")
        self.assertEqual(self.by["open"]["description"], "only { opens")
        self.assertEqual(self.by["open"]["hint"], '<a "b" {c>')

    def test_template_literals(self):
        self.assertEqual(self.by["tpl"]["description"], "Lists … things")
        self.assertEqual(self.by["tpl"]["hint"], "[n]")

    def test_each_description_is_its_own_literals(self):
        # (The first try gave the first command the second's description.)
        self.assertEqual(crude(TEXT)["first"], "The second's own")
        self.assertEqual(self.by["first"]["description"], "")
        self.assertEqual(self.by["second"]["description"], "The second's own")
        self.assertEqual(self.by["second"]["kind"], "local-jsx")

    def test_a_regular_expression_with_a_quote_and_a_brace(self):
        self.assertEqual(self.by["rx"]["description"], "Behind a regex")

    def test_a_field_written_as_a_function(self):
        self.assertEqual(self.by["getter"]["description"], "From a getter")
        self.assertEqual(self.by["getter"]["hint"], "[id]")
        self.assertEqual(self.by["either"]["description"], "When it does not")
        self.assertEqual(self.by["either"]["hint"], "")

    def test_written_twice_is_one_command(self):
        self.assertEqual(self.by["twice"], {"name": "twice", "aliases": ["two", "again"], "kind": "local", "description": "Twice said", "hint": "", "availability": None})

    def test_escapes_and_halves(self):
        self.assertEqual(self.by["esc"]["description"], "Café — it's \"quoted\" \U0001f600 \U0001f600 A")
        self.assertEqual(self.by["halves"]["description"], "One half, the other half")

    def test_a_mark_across_two_blocks_is_found_once(self):
        was = builtins_py.BLOCK
        try:
            for block in (61, 64, 257, 1000):
                builtins_py.BLOCK = block
                again = builtins_py.read(self.path)
                self.assertEqual(again["commands"], self.found["commands"], block)
                self.assertEqual(again["marks"], self.found["marks"], block)
        finally:
            builtins_py.BLOCK = was


class Bounded(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="mc-term24-")
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def written(self, data, name="claude"):
        path = os.path.join(self.tmp, name)
        with open(path, "wb") as f:
            f.write(data)
        return path

    def test_no_more_marks_are_walked_than_the_cap(self):
        many = "".join('var c%d={type:"local",name:"c%d",description:"d"};' % (n, n) for n in range(60)).encode()
        was = builtins_py.MARKS
        try:
            builtins_py.MARKS = 10
            found = builtins_py.read(self.written(many))
        finally:
            builtins_py.MARKS = was
        self.assertEqual(found["marks"], 10)
        self.assertEqual(len(found["commands"]), 10)
        self.assertIn("more than 10 marks", found["reason"])

    def test_a_literal_longer_than_the_cap_is_passed_over_and_the_next_is_read(self):
        huge = 'var a={type:"local",name:"huge",description:"h",big:[' + "1," * 30000 + ']},b={type:"local",name:"small",description:"s"};'
        found = builtins_py.read(self.written(huge.encode()))
        self.assertEqual([c["name"] for c in found["commands"]], ["small"])

    def test_a_brace_that_never_closes_and_quotes_that_never_end(self):
        for text in ['x={type:"local",name:"a",description:"never ends', '{{{{{{type:"local",name:"a"', 'type:"local"', '}}}}type:"local",name:"a"}', '{`${`${`type:"local",name:"a"']:
            found = builtins_py.read(self.written(text.encode()))
            self.assertEqual(found["commands"], [], text)
            self.assertIn("reason", found)

    def test_no_time_left_ends_the_reading(self):
        found = builtins_py.read(self.written(TEXT), until=0)
        self.assertEqual(found["commands"], [])

    def test_it_never_throws(self):
        empty = self.written(b"", "empty")
        noise = self.written(os.urandom(200000) + b'{type:"local",name:' + os.urandom(5000), "noise")
        locked = self.written(TEXT, "locked")
        os.chmod(locked, 0)
        for path in [empty, noise, self.tmp, os.path.join(self.tmp, "absent"), locked]:
            done = subprocess.run([sys.executable, "-I", HELPER, "scan", "--bin", path, "--state", os.path.join(self.tmp, "state")], capture_output=True, text=True, timeout=60)
            self.assertEqual(done.returncode, 0, path)
            self.assertEqual(done.stderr, "", path)
            said = json.loads(done.stdout)
            if path != noise and not (path == locked and os.geteuid() == 0):
                self.assertEqual(said["commands"], [], path)
                self.assertTrue(said["reason"], path)
        # (No program named at all, and a word it does not know. With none named the
        # helper looks where `claude` usually is: on a machine that has one in a place
        # that is not under the home folder, that one is read, and rightly.)
        elsewhere = any(os.path.exists(place) for place in ("/opt/homebrew/bin/claude", "/usr/local/bin/claude"))
        for args in [["scan", "--bin"], ["what"], []]:
            done = subprocess.run([sys.executable, "-I", HELPER] + args + (["--state", self.tmp] if args[:1] == ["scan"] else []), capture_output=True, text=True, timeout=60, env=dict(os.environ, PATH="/nonexistent", HOME=self.tmp))
            self.assertEqual(done.returncode, 0, args)
            said = json.loads(done.stdout)
            if args[:1] == ["scan"] and elsewhere:
                self.assertTrue(said.get("binary"), args)  # (that one, whatever it holds)
            else:
                self.assertEqual(said["commands"], [], args)

    def test_run_as_the_pane_runs_it(self):
        path = self.written(TEXT)
        with open(HELPER, encoding="utf-8") as f:
            source = f.read()
        self.assertLess(len(source.encode("utf-8")), 60000)  # (one argument holds 128 KiB)
        done = subprocess.run([sys.executable, "-I", "-c", source, "scan", "--bin", path, "--state", self.tmp], capture_output=True, text=True, timeout=60)
        said = json.loads(done.stdout)
        self.assertEqual(len(said["commands"]), 15)
        self.assertEqual(said["binary"], os.path.realpath(path))
        self.assertIs(said["cached"], False)


class Kept(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="mc-term24-")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.state = os.path.join(self.tmp, "state")
        os.mkdir(self.state, 0o700)
        self.path = os.path.join(self.tmp, "claude")
        with open(self.path, "wb") as f:
            f.write(TEXT)

    def scan(self, *more):
        return builtins_py.scan(["--bin", self.path, "--state", self.state] + list(more))

    def test_kept_by_path_size_and_time_and_read_again_when_one_changes(self):
        first = self.scan()
        self.assertIs(first["cached"], False)
        place = os.path.join(self.state, "builtins.json")
        self.assertEqual(stat.S_IMODE(os.stat(place).st_mode), 0o600)
        self.assertEqual(os.listdir(self.state), ["builtins.json"])  # (nothing left beside it)
        second = self.scan()
        self.assertIs(second["cached"], True)
        self.assertEqual(second["commands"], first["commands"])
        self.assertIs(self.scan("--fresh")["cached"], False)
        # Another program under the same path: another size, or the same size later.
        with open(self.path, "ab") as f:
            f.write(b'var more={type:"local",name:"more",description:"More"};')
        third = self.scan()
        self.assertIs(third["cached"], False)
        self.assertIn("more", [c["name"] for c in third["commands"]])
        about = os.stat(self.path)
        os.utime(self.path, ns=(about.st_atime_ns, about.st_mtime_ns + 1_000_000_000))
        self.assertIs(self.scan()["cached"], False)
        self.assertIs(self.scan()["cached"], True)

    def test_what_is_kept_is_not_believed_when_it_is_no_such_file(self):
        place = os.path.join(self.state, "builtins.json")
        for kept in [b"", b"{", b"[]", b'{"scan": 1}', b'{"scan": 1, "programs": 7}', json.dumps({"scan": 1, "programs": {os.path.realpath(self.path): {"stamp": "x", "found": 3}}}).encode(), json.dumps({"scan": 999, "programs": {}}).encode()]:
            with open(place, "wb") as f:
                f.write(kept)
            said = self.scan()
            self.assertIs(said["cached"], False, kept)
            self.assertEqual(len(said["commands"]), 15, kept)
            self.assertIs(self.scan()["cached"], True, kept)

    def test_no_state_folder_no_file_and_nothing_fails(self):
        gone = os.path.join(self.tmp, "no-such-folder")
        said = builtins_py.scan(["--bin", self.path, "--state", gone])
        self.assertEqual(len(said["commands"]), 15)
        self.assertFalse(os.path.exists(gone))

    def test_a_link_in_the_temporary_files_place_is_not_written_through(self):
        target = os.path.join(self.tmp, "precious")
        with open(target, "w") as f:
            f.write("mine")
        os.symlink(target, os.path.join(self.state, "builtins.json.tmp%d" % os.getpid()))
        self.scan()
        with open(target) as f:
            self.assertEqual(f.read(), "mine")
        self.assertIs(self.scan()["cached"], True)

    def test_a_reading_that_found_nothing_is_not_kept(self):
        with open(self.path, "wb") as f:
            f.write(b"#!/bin/sh\nexec node cli.js\n")
        self.assertEqual(self.scan()["commands"], [])
        self.assertFalse(os.path.exists(os.path.join(self.state, "builtins.json")))

    def test_only_the_newest_programs_are_kept(self):
        for n in range(builtins_py.KEPT + 2):
            path = os.path.join(self.tmp, "claude%d" % n)
            shutil.copy(self.path, path)
            builtins_py.scan(["--bin", path, "--state", self.state])
        with open(os.path.join(self.state, "builtins.json")) as f:
            self.assertEqual(len(json.load(f)["programs"]), builtins_py.KEPT)


class WhichProgram(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="mc-term24-")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.versions = os.path.join(self.tmp, "versions")
        os.mkdir(self.versions)
        for version in ("2.1.330", "2.1.331"):
            with open(os.path.join(self.versions, version), "w") as f:
                f.write(version)
        self.link = os.path.join(self.tmp, "claude")
        os.symlink(os.path.join(self.versions, "2.1.331"), self.link)

    def test_the_link_is_followed(self):
        self.assertEqual(builtins_py.program(self.link), os.path.realpath(os.path.join(self.versions, "2.1.331")))

    def test_the_version_the_conversation_runs_where_it_stands_beside(self):
        self.assertTrue(builtins_py.program(self.link, "2.1.330").endswith("/versions/2.1.330"))
        self.assertTrue(builtins_py.program(self.link, "2.1.331").endswith("/versions/2.1.331"))

    def test_a_version_that_is_not_there_or_is_no_version(self):
        for version in ("2.1.999", "../../etc/passwd", "", None, "claude"):
            self.assertTrue(builtins_py.program(self.link, version).endswith("/versions/2.1.331"), version)

    def test_a_program_that_is_not_kept_by_version_is_itself(self):
        other = os.path.join(self.tmp, "wrapper")
        with open(other, "w") as f:
            f.write("x")
        with open(os.path.join(self.tmp, "2.1.330"), "w") as f:
            f.write("x")
        self.assertEqual(builtins_py.program(other, "2.1.330"), os.path.realpath(other))


class TheRealPrograms(unittest.TestCase):
    """Where this machine has Claude Code's own programs: what the pane needs of them."""

    def scanned(self, version):
        path = os.path.join(VERSIONS, version)
        if not os.path.isfile(path):
            self.skipTest("no %s on this machine" % path)
        tmp = tempfile.mkdtemp(prefix="mc-term24-")
        self.addCleanup(shutil.rmtree, tmp, True)
        # Its memory is measured by a small process of its own: a child's high-water
        # mark begins at what its parent held when it was started, and in the whole
        # suite this process holds 300 MB (the helper "used" 311 MB there, and 45 alone).
        done = subprocess.run([sys.executable, "-I", "-c", MEASURED, sys.executable, "-I", HELPER, "scan", "--bin", path, "--state", tmp], capture_output=True, text=True, timeout=120)
        measured = json.loads(done.stdout)
        return json.loads(measured["out"]), measured["kb"]

    def check(self, version):
        said, used = self.scanned(version)
        by = {c["name"]: c for c in said["commands"]}
        self.assertEqual(said["version"], version)
        self.assertNotIn("reason", said)
        self.assertGreater(len(by), 80)
        for name, words in [("ship", "pull request"), ("config", "settings"), ("hooks", "hook"), ("statusline", "status line"), ("export", "Export")]:
            self.assertIn(name, by)
            self.assertIn(words, by[name]["description"], name)
        self.assertIn("settings", by["config"]["aliases"])
        self.assertTrue(by["ship"]["hint"].startswith("[low|medium|high"))
        self.assertEqual(by["export"]["hint"], "[filename]")
        # Each name is one a person can type, each description one line.
        for c in said["commands"]:
            self.assertRegex(c["name"], r"^[a-z][a-z0-9_:-]*$")
            self.assertNotIn("\n", c["description"])
            self.assertLessEqual(len(c["description"]), 400)
        # Bounded: its own limit in time (three seconds on a quiet machine), 100 MB.
        self.assertLess(said["ms"], builtins_py.SECONDS * 1000 + 2000)
        self.assertLess(used, 100 * 1024)

    # The programs this machine has, the newest first. (The two tests named 2.1.331 and
    # 2.1.330: where an update had tidied both away each was skipped, and nothing said
    # that the reading had never met the program the pane runs.)
    def present(self):
        names = [n for n in os.listdir(VERSIONS) if re.fullmatch(r"\d+\.\d+\.\d+", n) and os.path.isfile(os.path.join(VERSIONS, n))] if os.path.isdir(VERSIONS) else []
        return sorted(names, key=lambda n: tuple(int(part) for part in n.split(".")), reverse=True)

    def test_the_newest_program_here(self):
        present = self.present()
        if not present:
            self.skipTest("no program of Claude Code under %s" % VERSIONS)
        self.check(present[0])

    def test_the_one_before_it(self):
        present = self.present()
        if len(present) < 2:
            self.skipTest("fewer than two programs of Claude Code under %s" % VERSIONS)
        self.check(present[1])


if __name__ == "__main__":
    unittest.main()
