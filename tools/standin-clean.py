#!/usr/bin/env python3
"""Takes every stand-in block of my-claude out of a machine's layout, and ends the stand-in
terminals. For the day an app update cannot read a layout with such a block in it: then the
machine's spaces cannot be changed, no pane runs, and the panes' own guard (mod/agent.js,
watch) has nothing to say.

  tools/standin-clean.py [--on MACHINE] [--session NAME] [--dry-run]

  --on       the machine whose layout it is, as `hc machine ls` names it (default: this one)
  --session  the herdr-core session to talk to, as HC_SESSION (default: the usual one)
  --dry-run  says what it would do and writes nothing

It talks to herdr-core through `hc connect`. The document is written only if every node of
every tab in it is of a make this knows (the same makes mod/standin.js writes to): else it
says what it did not recognise and stops. What it writes differs from what it read by the
blocks it names and nothing else, and after writing it reads the document again to see.

A stand-in block is a terminal block whose terminal carries the label `my-claude.agent`,
or one of the stand-in's make (no room: `max` 0 or a size of 0 px) whose terminal is gone.
A block of no room whose terminal lives without that label is somebody else's: left alone.

Exit: 0 done (or nothing to do), 2 the document is not of a known make, 3 anything else.
"""
import argparse
import copy
import json
import os
import subprocess
import sys

DOC = "herdr-app"
LABEL = "my-claude.agent"


class Failed(Exception):
    def __init__(self, message, kind=None):
        super().__init__(message)
        self.kind = kind


def rpc(method, params, session):
    env = dict(os.environ)
    if session:
        env["HC_SESSION"] = session
    request = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
    try:
        done = subprocess.run(
            [os.environ.get("HC", "hc"), "connect"],
            input=request + "\n", capture_output=True, text=True, env=env, timeout=60,
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        raise Failed("hc connect: %s" % error)
    try:
        reply = json.loads(done.stdout.splitlines()[0])
    except (IndexError, ValueError):
        raise Failed("herdr-core answered something else: %s" % (done.stderr or done.stdout).strip()[:200])
    if "error" in reply:
        error = reply["error"]
        raise Failed(error.get("message") or method, (error.get("data") or {}).get("kind"))
    return reply["result"]


def number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def unknown(doc):
    """Why this document is not of a known make (a list of words), or [] when it is."""
    why = []
    if not isinstance(doc, dict) or not isinstance(doc.get("spaces"), list):
        return ["the document has no list of spaces"]

    def node(n, where, depth=0):
        if not isinstance(n, dict) or not isinstance(n.get("id"), str) or depth > 32:
            return why.append("%s: a node without an id" % where)
        here = "%s > %s" % (where, n["id"])
        size = n.get("size")
        if size is not None and not (isinstance(size, dict) and (number(size.get("px")) or number(size.get("weight")))):
            why.append("%s: a size that is neither px nor weight" % here)
        if n.get("type") == "block":
            content = n.get("content")
            if not isinstance(content, dict) or isinstance(content.get("terminal"), str) == isinstance(content.get("mod"), str):
                why.append("%s: a block that shows neither one terminal nor one mod" % here)
        elif n.get("type") in ("row", "column"):
            if not isinstance(n.get("children"), list):
                return why.append("%s: a split without children" % here)
            for child in n["children"]:
                node(child, here, depth + 1)
        else:
            why.append("%s: a node of type %r" % (here, n.get("type")))

    for space in doc["spaces"]:
        if not isinstance(space, dict) or not isinstance(space.get("tabs"), list):
            why.append("a space without a list of tabs")
            continue
        for tab in space["tabs"]:
            name = tab.get("id") if isinstance(tab, dict) else None
            root = tab.get("root") if isinstance(tab, dict) else None
            if not isinstance(name, str) or not isinstance(root, dict):
                why.append("a tab without an id or a root")
            elif root.get("type") != "row" or root.get("id") != name:
                why.append("tab %s: its root is not a row with the tab's id" % name)
            else:
                node(root, "tab %s" % name)
    return why


def no_room(block):
    size = block.get("size")
    return block.get("max") == 0 or (isinstance(size, dict) and size.get("px") == 0)


def plan(doc, terminals, machine):
    """What to take out of a document of a known make: (remove, leave, new document).
    remove and leave: [{tab, name, block, terminal, why}]."""
    def address(terminal):
        return "%s/%s" % (machine, terminal) if machine else terminal

    remove, leave = [], []
    after = copy.deepcopy(doc)

    def walk(n, tab, root):
        kept = []
        for child in n["children"]:
            if child["type"] != "block":
                had = len(child["children"])
                walk(child, tab, False)
                if had and not child["children"]:
                    raise Failed("tab %s: taking the stand-in out would leave the split %s empty; not written" % (tab["id"], child["id"]))
                kept.append(child)
                continue
            terminal = child["content"].get("terminal")
            facts = terminals.get(address(terminal)) if terminal else None
            entry = {"tab": tab["id"], "name": tab.get("name") or "", "block": child["id"], "terminal": terminal}
            if facts and facts.get("labels", {}).get(LABEL):
                remove.append(dict(entry, why="its terminal is a stand-in"))
            elif terminal and no_room(child) and not facts:
                remove.append(dict(entry, why="a block of no room whose terminal is gone"))
            else:
                if terminal and no_room(child):
                    leave.append(dict(entry, why="a block of no room, but its terminal is no stand-in"))
                kept.append(child)
        n["children"] = kept

    for space in after["spaces"]:
        for tab in space["tabs"]:
            walk(tab["root"], tab, True)
    return remove, leave, after


def only_those_gone(before, after, remove):
    """True when `after` is `before` without the blocks named, and nothing else differs."""
    gone = {entry["block"] for entry in remove}
    back = copy.deepcopy(before)

    def strip(n):
        n["children"] = [c for c in n["children"] if not (c.get("type") == "block" and c.get("id") in gone)]
        for child in n["children"]:
            if child.get("type") != "block":
                strip(child)

    for space in back["spaces"]:
        for tab in space["tabs"]:
            strip(tab["root"])
    return json.dumps(back, sort_keys=True) == json.dumps(after, sort_keys=True)


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--on", default=None, metavar="MACHINE")
    parser.add_argument("--session", default=None, metavar="NAME")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    where = args.on or "this machine"
    say = print

    def listed():
        every = rpc("terminal.list", {}, args.session)["terminals"]
        return {t["address"]: t for t in every if t.get("state", "live") == "live"}

    def mine(terminals):
        prefix = "%s/" % args.on if args.on else None
        return sorted(a for a, t in terminals.items()
                      if t.get("labels", {}).get(LABEL) and (a.startswith(prefix) if prefix else "/" not in a))

    try:
        for attempt in range(5):
            got = rpc("doc.get", {"name": DOC, "on": args.on}, args.session)
            doc, version = got["value"], got["version"]
            why = unknown(doc)
            if why:
                say("The layout of %s is not of a make this knows; nothing is written:" % where)
                for line in why[:20]:
                    say("  " + line)
                return 2
            terminals = listed()
            remove, leave, after = plan(doc, terminals, args.on)
            if unknown(after) or not only_those_gone(doc, after, remove):
                raise Failed("the document without the blocks is not what it should be; nothing is written")
            for entry in remove:
                say("block %s (terminal %s) in tab %s %s: %s" % (entry["block"], entry["terminal"], entry["tab"], entry["name"], entry["why"]))
            for entry in leave:
                say("left: block %s (terminal %s) in tab %s %s: %s" % (entry["block"], entry["terminal"], entry["tab"], entry["name"], entry["why"]))
            for space in after["spaces"]:
                for tab in space["tabs"]:
                    if remove and not tab["root"]["children"]:
                        say("tab %s %s is left without a pane: close it" % (tab["id"], tab.get("name") or ""))
            ending = mine(terminals)
            if args.dry_run:
                say("Would take %d block(s) out of the layout of %s (version %s) and end %d stand-in terminal(s)%s. Nothing was written."
                    % (len(remove), where, version, len(ending), ": " + " ".join(ending) if ending else ""))
                return 0
            if remove:
                try:
                    rpc("doc.set", {"name": DOC, "on": args.on, "value": after, "version": version}, args.session)
                except Failed as error:
                    if error.kind == "conflict" and attempt < 4:
                        say("the layout changed meanwhile: read again")
                        continue
                    raise
                # Read again: what is there now has no stand-in block, and is of a known make.
                now = rpc("doc.get", {"name": DOC, "on": args.on}, args.session)["value"]
                still = plan(now, terminals, args.on)[0] if not unknown(now) else None
                if still is None or still:
                    raise Failed("written, but the layout read back is not as expected: look at it (hc connect, doc.get %s)" % DOC)
                say("Took %d block(s) out of the layout of %s." % (len(remove), where))
            else:
                say("No stand-in block in the layout of %s." % where)
            for address in ending:
                try:
                    rpc("terminal.kill", {"terminal": address}, args.session)
                    say("ended %s" % address)
                except Failed as error:
                    # A stand-in is removed as it ends, and the core then answers that it
                    # cannot find what it just ended.
                    if error.kind == "not_found":
                        say("ended %s" % address)
                    else:
                        say("could not end %s: %s" % (address, error))
            return 0
        raise Failed("the layout kept changing; nothing is written")
    except Failed as error:
        say("standin-clean: %s" % error)
        return 3


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
