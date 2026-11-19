"""tools/standin-clean.py against a fake `hc connect` that keeps one machine's documents and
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
state["calls"].append({"method": method, "name": params.get("name"), "on": params.get("on"), "session": os.environ.get("HC_SESSION"), "argv": sys.argv[1:]})
# The layout is state["doc"]; any other document is kept by its name.
name = params.get("name")
kept = state if name == "herdr-app" else state["docs"].setdefault(name, {"doc": None, "version": 0})
def answer(result=None, error=None, kind=None):
    reply = {"jsonrpc": "2.0", "id": 1}
    if error: reply["error"] = {"message": error, "data": {"kind": kind}}
    else: reply["result"] = result
    json.dump(state, open(path, "w"))
    print(json.dumps(reply))
    sys.exit(0)
if method == "doc.get":
    if name == "herdr-app" and state.get("moves"):  # someone else writes between this read and the next write
        state["moves"] -= 1
        state["version"] += 1
        answer({"value": state["doc"], "version": state["version"] - 1})
    answer({"value": kept["doc"], "version": kept["version"]})
if method == "doc.set":
    if params["version"] != kept["version"]: answer(error="the document changed", kind="conflict")
    kept["doc"] = params["value"]; kept["version"] += 1
    if name == "herdr-app": state["written"] += 1
    answer({"version": kept["version"]})
if method == "terminal.list":
    if state["written"] and state.get("late"):  # started after the layout was written
        state["terminals"] += state.pop("late")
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
        state = {"doc": doc or document(), "version": 7, "terminals": terminals(prefix), "calls": [], "killed": [], "written": 0, "docs": {}}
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
        self.assertEqual([(c["method"], c["on"]) for c in state["calls"] if c["name"] == "herdr-app"],
                         [("doc.get", None), ("doc.set", None), ("doc.get", None)])
        self.assertTrue(all(c["argv"] == ["connect"] and c["session"] is None for c in state["calls"]))
        # Again: nothing left to do, nothing written.
        code, out, state = self.run_tool()
        self.assertEqual((code, state["written"]), (0, 1))
        self.assertIn("No stand-in block", out)
        # The switch stays as the first run left it, and the last line still names the way back.
        self.assertEqual(state["docs"]["my-claude"]["version"], 1)
        self.assertIn("/agent on", out.strip().splitlines()[-1])

    def test_dry_run_says_and_writes_nothing(self):
        self.world()
        code, out, state = self.run_tool("--dry-run")
        self.assertEqual(code, 0, out)
        self.assertEqual((state["doc"], state["written"], state["killed"]), (document(), 0, []))
        self.assertEqual([c for c in state["calls"] if c["method"] == "doc.set"], [])
        self.assertIn("Would first switch", out)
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

    def test_a_tab_left_without_a_pane_is_taken_out_too(self):
        # The pane's own code (mod/standin.js) refuses a document with a tab of no pane:
        # written so, no pane of that machine would have a stand-in again.
        doc = document()
        doc["spaces"][0]["tabs"][0]["root"]["children"].pop(0)
        # One found so (an earlier make of this tool left such tabs): out as well.
        doc["spaces"][0]["tabs"].append({"id": TB[2], "name": "bare", "root": {"type": "row", "id": TB[2], "children": []}})
        self.world(doc=doc)
        code, out, state = self.run_tool("--dry-run")
        self.assertEqual((code, state["written"]), (0, 0), out)
        self.assertIn("tab %s claude" % TB[0], out)
        self.assertIn("2 tab(s)", out)
        code, out, state = self.run_tool()
        self.assertEqual(code, 0, out)
        self.assertEqual([t["id"] for t in state["doc"]["spaces"][0]["tabs"]], [TB[1]])
        self.assertTrue(all(t["root"]["children"] for s in state["doc"]["spaces"] for t in s["tabs"]))
        self.assertIn("tab %s claude" % TB[0], out)
        self.assertIn("tab %s bare" % TB[2], out)
        self.assertIn("taken out too", out)

    def test_a_tab_of_no_pane_alone_is_taken_out_without_the_switch(self):
        doc = document()
        for tab in doc["spaces"][0]["tabs"]:
            tab["root"]["children"] = [c for c in tab["root"]["children"] if c["id"] in (P[0], P[2], P[3], P[6])]
        doc["spaces"][0]["tabs"].append({"id": TB[2], "name": "bare", "root": {"type": "row", "id": TB[2], "children": []}})
        self.world(doc=doc)
        with open(self.state) as f:
            state = json.load(f)
        state["terminals"] = [t for t in state["terminals"] if "my-claude.agent" not in t["labels"] or t["address"].startswith("other/")]
        with open(self.state, "w") as f:
            json.dump(state, f)
        code, out, state = self.run_tool()
        self.assertEqual(code, 0, out)
        self.assertEqual([t["id"] for t in state["doc"]["spaces"][0]["tabs"]], TB[:2])
        self.assertEqual((state["killed"], state["docs"].get("my-claude", {}).get("doc")), ([], None))
        self.assertNotIn("/agent", out)

    def test_the_switch_is_set_before_anything_is_taken_out(self):
        self.world()
        code, out, state = self.run_tool()
        self.assertEqual(code, 0, out)
        changes = [(c["method"], c["name"]) for c in state["calls"] if c["method"] in ("doc.set", "terminal.kill")]
        self.assertEqual(changes[:2], [("doc.set", "my-claude"), ("doc.set", "herdr-app")])
        self.assertEqual({m for m, _ in changes[2:]}, {"terminal.kill"})
        switch = state["docs"]["my-claude"]["doc"]["agent"]
        self.assertEqual((switch["off"], switch["why"]), (True, "the terminals that stand for Claude panes were taken out with tools/standin-clean.py"))
        self.assertGreater(switch["at"], 1.7e12)  # milliseconds, as the panes show it
        last = out.strip().splitlines()[-1]
        self.assertIn("/agent on", last)
        self.assertIn("switched off", last)

    def test_the_switch_keeps_what_else_the_document_holds(self):
        self.world(docs={"my-claude": {"doc": {"else": [1, 2]}, "version": 4}})
        code, out, state = self.run_tool("--on", "far")
        self.assertEqual(code, 0, out)
        kept = state["docs"]["my-claude"]
        self.assertEqual((kept["doc"]["else"], kept["doc"]["agent"]["off"], kept["version"]), ([1, 2], True, 5))
        self.assertEqual({c["on"] for c in state["calls"] if c["name"] == "my-claude"}, {"far"})
        # One that is off already keeps its reason and its time.
        before = {"agent": {"off": True, "why": "mine", "at": 5}}
        self.world(docs={"my-claude": {"doc": before, "version": 4}})
        code, out, state = self.run_tool()
        self.assertEqual((code, state["docs"]["my-claude"]), (0, {"doc": before, "version": 4}), out)
        self.assertEqual(state["written"], 1)

    def test_a_switch_document_of_an_unknown_make_stops_it(self):
        for value in ("off", {"agent": "off"}, [1]):
            self.world(docs={"my-claude": {"doc": value, "version": 4}})
            code, out, state = self.run_tool()
            self.assertEqual(code, 3, out)
            self.assertEqual((state["doc"], state["written"], state["killed"]), (document(), 0, []))
            self.assertEqual(state["docs"]["my-claude"], {"doc": value, "version": 4})

    def test_a_stand_in_started_meanwhile_ends_too(self):
        # A pane that was past its look at the switch starts one more while the layout is written.
        self.world(late=[{"address": "t8", "state": "live", "labels": {"my-claude.agent": P[3]}}])
        code, out, state = self.run_tool()
        self.assertEqual(code, 0, out)
        self.assertEqual(sorted(state["killed"]), ["t5", "t6", "t7", "t8"])


if __name__ == "__main__":
    unittest.main()
