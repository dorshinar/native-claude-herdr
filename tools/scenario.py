#!/usr/bin/env python3
"""Drives a bridge slot through scripted turns and saves the log as a fixture.

usage: tools/scenario.py [--work DIR] [--out DIR] [--prefix P] <name>...
       (scenarios are defined below; `all` runs every one)
Fixtures land in fixtures/<name>.jsonl. Uses haiku to keep it cheap.

A trial that must leave the checked-in fixtures and the live slots alone names its own
places: --work the folder Claude Code works in, --out where the logs are saved, --prefix
what the slots' names begin with instead of "fx-" (and XDG_STATE_HOME for the slots).

Run by a Claude Code (an agent's Bash tool) it is refused: a daemon's socket answers
only `status` to what a Claude Code ran (bridge.py, from_claude). Have herdr-core run it,
as tools/b does: tools/sandbox.sh hc exec --timeout 600 -- python3 tools/scenario.py …
(or `hc run` for more than ten minutes).
"""
import json
import os
import shutil
import subprocess
import sys
import time
import uuid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "mod"))
import bridge  # noqa: E402

WORK = "/tmp/mc-fx"
OUT = os.path.join(ROOT, "fixtures")
PREFIX = "fx-"
STARTED = []  # the slots whose daemons this run started


def real(slot):
    """A scenario's slot as it is named in this run."""
    return PREFIX + slot[3:] if slot.startswith("fx-") else slot


def talk(slot, cmd, **how):
    return bridge.talk(real(slot), cmd, **how)


def events(slot):
    path = os.path.join(bridge.slot_dir(real(slot)), "events.jsonl")
    out = []
    try:
        with open(path) as f:
            for line in f:
                out.append(json.loads(line))
    except OSError:
        pass
    return out


def wait_for(slot, pred, timeout=180, start=0):
    """Waits for an event after index `start` matching pred; returns (index, event)."""
    deadline = time.time() + timeout
    while time.time() < deadline:
        evs = events(slot)
        for i in range(start, len(evs)):
            if pred(evs[i]["d"], evs[i]):
                return i, evs[i]
        time.sleep(0.3)
    raise SystemExit("timeout waiting in %s" % slot)


def is_result(d, _e):
    return d.get("type") == "result"


def is_ask(d, e):
    return e["k"] == "c" and d.get("type") == "control_request"


def send(slot, text, **extra):
    cmd = {"op": "user", "text": text, "uuid": str(uuid.uuid4())}
    cmd.update(extra)
    return talk(slot, cmd)


def stop(slot):
    """Ends a slot's daemon and waits until it is gone, Claude Code with it."""
    try:
        talk(slot, {"op": "stop", "wait": True}, timeout=40)
    except OSError:
        pass
    deadline = time.time() + 20
    while bridge.slot_locked(real(slot)) and time.time() < deadline:
        time.sleep(0.1)


def start(slot, opts):
    if bridge.slot_locked(real(slot)):
        stop(slot)  # left by a run that did not end
    shutil.rmtree(bridge.slot_dir(real(slot)), ignore_errors=True)
    # A fixed name in a shared /tmp (the fixtures carry it): made private, and never used
    # when it is someone else's or open to others.
    os.makedirs(WORK, mode=0o700, exist_ok=True)
    st = os.lstat(WORK)
    if st.st_uid != os.getuid() or os.path.islink(WORK) or st.st_mode & 0o022:
        sys.exit("%s is not a private folder of this user: move it away first" % WORK)
    import base64
    b64 = base64.b64encode(json.dumps(opts).encode()).decode()
    # --spawn: the daemon is started here. (Without it `ensure` only answers how to start
    # one, for the pane, which starts it as a terminal of its own.)
    STARTED.append(slot)
    subprocess.run([sys.executable, os.path.join(ROOT, "mod", "bridge.py"), "ensure", real(slot), "--cwd", WORK, "--fresh", "--opts", b64, "--spawn"],
                   check=True, stdout=subprocess.DEVNULL)
    # Claude Code is started only in a folder the person trusts, and the daemon asks about
    # any other: this one is the script's own, so it answers.
    i, e = wait_for(slot, lambda d, e: d.get("type") in ("control_response", "untrusted"))
    if e["d"].get("type") == "untrusted":
        talk(slot, {"op": "trust", "cwd": e["d"]["cwd"]})
        wait_for(slot, lambda d, e: d.get("type") == "control_response", start=i)


def turn(slot, text, answers=None, timeout=240, **extra):
    """Sends a prompt; answers control requests with `answers(request)`; waits for the result."""
    n = len(events(slot))
    send(slot, text, **extra)
    at = n
    while True:
        i, e = wait_for(slot, lambda d, ev: is_result(d, ev) or is_ask(d, ev), timeout=timeout, start=at)
        d = e["d"]
        if d.get("type") == "result":
            return
        at = i + 1
        req = d["request"]
        resp = answers(req) if answers else {"behavior": "allow", "updatedInput": req.get("input")}
        if resp is None:
            continue
        time.sleep(1.0)  # so the fixture shows the pane a pending prompt for a moment
        talk(slot, {"op": "respond", "request_id": d["request_id"], "response": resp})


def finish(slot, name):
    time.sleep(1.5)
    stop(slot)  # the log is whole once the daemon is gone
    os.makedirs(OUT, exist_ok=True)
    shutil.copy(os.path.join(bridge.slot_dir(real(slot)), "events.jsonl"), os.path.join(OUT, name + ".jsonl"))
    print("saved %s (%d events)" % (os.path.join(OUT, name + ".jsonl"), len(events(slot))))


BYPASS = {"model": "haiku", "mode": "bypassPermissions"}
ASKING = {"model": "haiku", "args": ["--settings", json.dumps({"permissions": {"ask": ["Bash", "Write", "Edit"]}})]}


def tools():
    start("fx-tools", BYPASS)
    turn("fx-tools", (
        "Do these steps in order, one tool call at a time, and keep prose minimal:\n"
        "1. Track the steps with your task list tool (create tasks, mark them done as you go).\n"
        "2. Write a file hello.py with a function greet(name) that returns a greeting, and a main that prints greet('world').\n"
        "3. Read hello.py back.\n4. Edit hello.py: add a docstring to greet.\n5. Run: python3 hello.py\n"
        "6. Grep for 'def ' in *.py.\n7. Glob for *.py.\n"
        "8. Finish with a short markdown summary that has: a heading, a bullet list, a table of steps and results, "
        "a python code block with the final file, and a mermaid flowchart (flowchart TD) of the steps."))
    finish("fx-tools", "tools")


def permission():
    start("fx-perm", ASKING)
    state = {"n": 0}

    def answer(req):
        state["n"] += 1
        if state["n"] == 2:
            return {"behavior": "deny", "message": "The user doesn't want to run this. They said: use printf instead of echo."}
        return {"behavior": "allow", "updatedInput": req.get("input")}

    turn("fx-perm", "Run: echo one > a.txt   Then run: echo two > b.txt   If one is refused, follow what the refusal says. Then say done.", answers=answer)
    finish("fx-perm", "permission")


def question():
    start("fx-ask", BYPASS)

    def answer(req):
        if req.get("tool_name") == "AskUserQuestion":
            inp = dict(req.get("input") or {})
            qs = inp.get("questions") or []
            inp["answers"] = {q["question"]: (q.get("options") or [{}])[1].get("label", "Green") for q in qs}
            return {"behavior": "allow", "updatedInput": inp}
        return {"behavior": "allow", "updatedInput": req.get("input")}

    turn("fx-ask", "Use the AskUserQuestion tool to ask me two things in one call: my favourite colour (Red, Green, Blue) "
                   "and which fruits I like (multi-select: Apple, Banana, Cherry). Then tell me what I chose.", answers=answer)
    finish("fx-ask", "question")


def plan():
    start("fx-plan", {"model": "haiku", "mode": "plan"})

    def answer(req):
        return {"behavior": "allow", "updatedInput": req.get("input")}

    turn("fx-plan", "Plan (do not implement) adding a README.md that describes hello.py. Keep the plan to five lines, then call ExitPlanMode.",
         answers=answer)
    finish("fx-plan", "plan")


def subagent():
    start("fx-sub", BYPASS)
    turn("fx-sub", "Use the Task tool (general-purpose subagent) to list the files in this folder and report how many there are. "
                   "Then repeat its answer in one line.")
    finish("fx-sub", "subagent")


def interrupt():
    start("fx-int", BYPASS)
    n = len(events("fx-int"))
    send("fx-int", "Run this bash command exactly: sleep 40   Then say done.")
    wait_for("fx-int", lambda d, e: d.get("type") == "assistant" and any(b.get("type") == "tool_use" for b in d["message"]["content"]), start=n)
    time.sleep(2.5)
    send("fx-int", "queued while busy: say hi after you finish")
    time.sleep(1.0)
    talk("fx-int", {"op": "interrupt", "cancel_queued": True, "wait": 20})
    wait_for("fx-int", is_result, start=n)
    time.sleep(1)
    turn("fx-int", "Reply with just: still here")
    finish("fx-int", "interrupt")


def slash():
    start("fx-slash", BYPASS)
    turn("fx-slash", "Reply with just: ok")
    for text in ("/context", "/usage", "/effort low", "/rename fixture session"):
        n = len(events("fx-slash"))
        send("fx-slash", text)
        try:
            wait_for("fx-slash", lambda d, e: is_result(d, e) or (d.get("type") == "command_lifecycle" and d.get("state") in ("completed", "cancelled")),
                     timeout=60, start=n)
        except SystemExit:
            print("no end for", text)
        time.sleep(1.5)
    n = len(events("fx-slash"))
    send("fx-slash", "/compact")
    wait_for("fx-slash", lambda d, e: is_result(d, e) or (d.get("subtype") == "status" and d.get("compact_result")), timeout=180, start=n)
    time.sleep(3)
    finish("fx-slash", "slash")


def image():
    start("fx-img", BYPASS)
    import struct
    import zlib

    def png(w, h, rgb):
        raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))

        def chunk(t, d):
            c = struct.pack(">I", len(d)) + t + d
            return c + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)

        return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")

    path = os.path.join(WORK, "blue.png")
    with open(path, "wb") as f:
        f.write(png(64, 64, (40, 80, 220)))
    turn("fx-img", "What colour is this picture? One word.", images=[path])
    turn("fx-img", "Read the file blue.png with the Read tool and say its colour again in one word.")
    finish("fx-img", "image")


def errors():
    start("fx-err", BYPASS)
    turn("fx-err", "Run: ls /definitely/not/here   Then read the file /definitely/not/here.txt   Then say what failed in one line.")
    finish("fx-err", "errors")


SCENARIOS = {f.__name__: f for f in (tools, permission, question, plan, subagent, interrupt, slash, image, errors)}

if __name__ == "__main__":
    names = sys.argv[1:]
    while names and names[0] in ("--work", "--out", "--prefix") and len(names) > 1:
        if names[0] == "--work":
            WORK = os.path.abspath(names[1])
        elif names[0] == "--out":
            OUT = os.path.abspath(names[1])
        else:
            PREFIX = names[1]
        names = names[2:]
    if not names or names == ["all"]:
        names = list(SCENARIOS)
    unknown = [name for name in names if name not in SCENARIOS]
    if unknown:
        sys.exit("no such scenario: %s (there are: %s)" % (", ".join(unknown), ", ".join(SCENARIOS)))
    try:
        for name in names:
            print("==", name)
            SCENARIOS[name]()
    finally:
        # A scenario that gave up half-way leaves no daemon and no Claude Code behind.
        for slot in STARTED:
            if bridge.slot_locked(real(slot)):
                stop(slot)
