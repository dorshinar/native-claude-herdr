"""tools/standin-clean.py against a fake `hc connect` that keeps one machine's document and
terminals in a file. Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
TOOL = os.path.join(HERE, "..", "tools", "standin-clean.py")

FAKE_HC = r'''#!/usr/bin/env python3
import json, os, sys
path = os.environ["FAKE_HC_STATE"]
state = json.load(open(path))
request = json.loads(sys.stdin.readline())
method, params = request["method"], request["params"]
state["calls"].append({"method": method, "on": params.get("on"), "session": os.environ.get("HC_SESSION"), "argv": sys.argv[1:]})
def answer(result=None, error=None, kind=None):
    reply = {"jsonrpc": "2.0", "id": 1}
    if error: reply["error"] = {"message": error, "data": {"kind": kind}}
    else: reply["result"] = result
    json.dump(state, open(path, "w"))
    print(json.dumps(reply))
    sys.exit(0)
if method == "doc.get":
    if state.get("moves"):  # someone else writes between this read and the next write
        state["moves"] -= 1
        state["version"] += 1
        answer({"value": state["doc"], "version": state["version"] - 1})
    answer({"value": state["doc"], "version": state["version"]})
if method == "doc.set":
    if params["version"] != state["version"]: answer(error="the document changed", kind="conflict")
    state["doc"] = params["value"]; state["version"] += 1; state["written"] += 1
    answer({"version": state["version"]})
if method == "terminal.list":
    answer({"terminals": state["terminals"]})
if method == "terminal.kill":
    state["terminals"] = [t for t in state["terminals"] if t["address"] != params["terminal"]]
    state["killed"].append(params["terminal"])
    # As the real core answers for a terminal started with --rm: ended, removed, not found.
    answer(error="%s was removed" % params["terminal"], kind="not_found")
answer(error="unknown method")
'''

P = ["p%032x" % n for n in range(1, 10)]
TB = ["tb%032x" % n for n in range(1, 4)]


def document():
    return {
        "more": {"kept": True},
        "spaces": [{
            "id": "sp%032x" % 1, "name": "work", "folder": "/work",
            "tabs": [
                {"id": TB[0], "name": "claude", "root": {"type": "row", "id": TB[0], "children": [
                    {"type": "block", "id": P[0], "content": {"mod": "my-claude", "props": {"slot": "a"}}},
                    {"type": "block", "id": P[1], "content": {"terminal": "t5"}, "size": {"px": 0}, "max": 0.0},
                ]}},
                {"id": TB[1], "name": "", "root": {"type": "row", "id": TB[1], "children": [
                    {"type": "column", "id": "s%032x" % 7, "size": {"weight": 0.5}, "children": [
                        {"type": "block", "id": P[2], "content": {"terminal": "t1"}},
                        {"type": "block", "id": P[3], "content": {"mod": "my-claude"}},
                    ]},
                    # One made before blocks had `max`, its terminal gone with a restart.
                    {"type": "block", "id": P[4], "content": {"terminal": "t9"}, "size": {"px": 0}},
                    # A stand-in that traded places with a pane: a size of its own, the label says what it is.
                    {"type": "block", "id": P[5], "content": {"terminal": "t6"}, "size": {"weight": 0.5}},
                    # Somebody else's block of no room: its terminal lives and is no stand-in.
                    {"type": "block", "id": P[6], "content": {"terminal": "t2"}, "size": {"px": 0}},
                ]}},
            ],
        }],
    }


def terminals(prefix=""):
    return [
        {"address": prefix + "t1", "state": "live", "labels": {"herdr.tab": TB[1]}},
        {"address": prefix + "t2", "state": "live", "labels": {}},
        {"address": prefix + "t5", "state": "live", "labels": {"my-claude.agent": P[0], "my-claude.slot": "a"}},
        {"address": prefix + "t6", "state": "live", "labels": {"my-claude.agent": P[3]}},
        {"address": prefix + "t7", "state": "live", "labels": {"my-claude.agent": P[8]}},  # no block at all
        {"address": "other/t5", "state": "live", "labels": {"my-claude.agent": P[0]}},  # another machine's
    ]


class Clean(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="mc-clean-")
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)  # run alone, nothing else removes it
        self.hc = os.path.join(self.dir, "hc")
        with open(self.hc, "w") as f:
            f.write(FAKE_HC)
        os.chmod(self.hc, os.stat(self.hc).st_mode | stat.S_IEXEC)
        self.state = os.path.join(self.dir, "state.json")

    def world(self, doc=None, prefix="", **more):
        state = {"doc": doc or document(), "version": 7, "terminals": terminals(prefix), "calls": [], "killed": [], "written": 0}
        state.update(more)
        with open(self.state, "w") as f:
            json.dump(state, f)

    def run_tool(self, *args):
        env = dict(os.environ, HC=self.hc, FAKE_HC_STATE=self.state)
        env.pop("HC_SESSION", None)
        done = subprocess.run([sys.executable, TOOL, *args], capture_output=True, text=True, env=env)
        with open(self.state) as f:
            return done.returncode, done.stdout + done.stderr, json.load(f)

    def test_takes_out_the_stand_in_blocks_and_nothing_else(self):
        self.world()
        code, out, state = self.run_tool()
        self.assertEqual(code, 0, out)
        want = document()
        want["spaces"][0]["tabs"][0]["root"]["children"] = want["spaces"][0]["tabs"][0]["root"]["children"][:1]
        kids = want["spaces"][0]["tabs"][1]["root"]["children"]
        want["spaces"][0]["tabs"][1]["root"]["children"] = [kids[0], kids[3]]
        self.assertEqual(state["doc"], want)
        self.assertEqual(state["written"], 1)
        self.assertEqual(sorted(state["killed"]), ["t5", "t6", "t7"])
        self.assertIn("left: block %s" % P[6], out)
        self.assertIn("ended t5", out)
        self.assertNotIn("could not end", out)
        self.assertEqual([c["on"] for c in state["calls"] if c["method"].startswith("doc.")], [None, None, None])
        self.assertTrue(all(c["argv"] == ["connect"] and c["session"] is None for c in state["calls"]))
        # Again: nothing left to do, nothing written.
        code, out, state = self.run_tool()
        self.assertEqual((code, state["written"]), (0, 1))
        self.assertIn("No stand-in block", out)

    def test_dry_run_says_and_writes_nothing(self):
        self.world()
        code, out, state = self.run_tool("--dry-run")
        self.assertEqual(code, 0, out)
        self.assertEqual((state["doc"], state["written"], state["killed"]), (document(), 0, []))
        for block in (P[1], P[4], P[5]):
            self.assertIn("block %s" % block, out)
        self.assertIn("Would take 3 block(s)", out)
        self.assertIn("t5 t6 t7", out)
        self.assertIn("Nothing was written", out)

    def test_another_machine_and_session(self):
        self.world(prefix="far/")
        code, out, state = self.run_tool("--on", "far", "--session", "mine")
        self.assertEqual(code, 0, out)
        self.assertEqual(sorted(state["killed"]), ["far/t5", "far/t6", "far/t7"])
        self.assertTrue(all(c["session"] == "mine" for c in state["calls"]))
        self.assertEqual({c["on"] for c in state["calls"] if c["method"].startswith("doc.")}, {"far"})
        self.assertEqual(len(state["doc"]["spaces"][0]["tabs"][0]["root"]["children"]), 1)

    def test_a_document_of_an_unknown_make_is_not_written(self):
        def refused(change):
            doc = document()
            change(doc)
            self.world(doc=doc)
            code, out, state = self.run_tool()
            self.assertEqual(code, 2, out)
            self.assertEqual((state["doc"], state["written"], state["killed"]), (doc, 0, []))
            self.assertIn("nothing is written", out)
        tabs = lambda d: d["spaces"][0]["tabs"]
        refused(lambda d: tabs(d)[1]["root"]["children"][0].update(type="stack"))
        refused(lambda d: tabs(d)[1]["root"]["children"][0]["children"][0].update(type="blok"))
        refused(lambda d: tabs(d)[1]["root"].update(type="column"))
        refused(lambda d: tabs(d)[1]["root"].update(id="else"))
        refused(lambda d: tabs(d)[0]["root"]["children"][0].pop("content"))
        refused(lambda d: tabs(d)[0]["root"]["children"][0].update(content={"terminal": "t1", "mod": "x"}))
        refused(lambda d: tabs(d)[0]["root"]["children"][0].update(size={"px": "wide"}))
        refused(lambda d: tabs(d)[0]["root"]["children"][0].pop("id"))
        refused(lambda d: tabs(d)[0]["root"].pop("children"))
        refused(lambda d: tabs(d).append(None))
        refused(lambda d: d.update(spaces="no"))

    def test_a_split_is_not_left_empty(self):
        doc = document()
        doc["spaces"][0]["tabs"][1]["root"]["children"][0]["children"] = [
            {"type": "block", "id": P[7], "content": {"terminal": "t7"}, "size": {"px": 0}, "max": 0},
        ]
        self.world(doc=doc)
        code, out, state = self.run_tool()
        self.assertEqual(code, 3, out)
        self.assertEqual((state["doc"], state["written"], state["killed"]), (doc, 0, []))
        self.assertIn("empty", out)

    def test_a_layout_that_moved_is_read_again(self):
        self.world(moves=1)
        code, out, state = self.run_tool()
        self.assertEqual(code, 0, out)
        self.assertEqual(state["written"], 1)
        self.assertIn("read again", out)
        self.assertEqual(len(state["doc"]["spaces"][0]["tabs"][0]["root"]["children"]), 1)

    def test_a_tab_left_without_a_pane_is_named(self):
        doc = document()
        doc["spaces"][0]["tabs"][0]["root"]["children"].pop(0)
        self.world(doc=doc)
        code, out, state = self.run_tool()
        self.assertEqual(code, 0, out)
        self.assertEqual(state["doc"]["spaces"][0]["tabs"][0]["root"]["children"], [])
        self.assertIn("tab %s claude is left without a pane" % TB[0], out)


if __name__ == "__main__":
    unittest.main()
