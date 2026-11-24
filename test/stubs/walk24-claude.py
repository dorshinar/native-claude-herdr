"""A stand-in Claude Code for the daemon's walk (test/test_walk24.py), a process of its
own. argv: the walk's folder for pid files, how it leaves at its input's end (fast |
slow). It answers what it is asked, and does what a message's text says:
  plain   an answer and the turn's end
  card    asks for a permission
  long    a turn that does not end
  die0    dies (exit 0), die1 (exit 1)
  hold    starts a child that keeps its output and says nothing, and dies (exit 1)
  feed    the same, and the child says a line five times a second
What it leaves running writes its number into the folder, and ends by itself in 30 s."""
import json
import os
import subprocess
import sys
import threading
import time

pids, leaves = sys.argv[1], sys.argv[2]
lock = threading.Lock()
asked = [0]
FEEDS = """
import json, sys, time
began = time.time()
while time.time() - began < 30:
    time.sleep(0.2)
    print(json.dumps({'type': 'assistant', 'message': {'role': 'assistant', 'content': [{'type': 'text', 'text': 'fed'}]}}), flush=True)
"""


def out(obj):
    with lock:
        sys.stdout.write(json.dumps(obj) + "\n")
        sys.stdout.flush()


def result(subtype="success"):
    out({"type": "result", "subtype": subtype, "is_error": subtype != "success"})
    out({"type": "system", "subtype": "session_state_changed", "state": "idle"})


def keeps(role, argv):
    """A child that keeps this process's output, in a session of its own, named in the
    walk's folder by its number."""
    child = subprocess.Popen(argv, stdin=subprocess.DEVNULL, start_new_session=True)
    name = os.path.join(pids, "%s-%d" % (role, child.pid))
    with open(name + ".tmp", "w") as f:
        f.write(str(child.pid))
    os.rename(name + ".tmp", name + "." + role)


for line in sys.stdin:
    try:
        m = json.loads(line)
    except ValueError:
        continue
    kind = m.get("type")
    if kind == "control_request":
        out({"type": "control_response", "response": {"subtype": "success", "request_id": m["request_id"], "response": {}}})
        if (m.get("request") or {}).get("subtype") == "interrupt":
            result("error_during_execution")
    elif kind == "control_response":
        result()
    elif kind == "user":
        text = m.get("message", {}).get("content")
        if not isinstance(text, str):
            text = json.dumps(text)
        if text.startswith("<bash-"):
            continue
        out({"type": "system", "subtype": "session_state_changed", "state": "running"})
        if "card" in text:
            asked[0] += 1
            out({"type": "control_request", "request_id": "q%d-%d" % (os.getpid(), asked[0]),
                 "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": {"command": "ls"}, "tool_use_id": "t%d" % asked[0]}})
        elif "long" in text:
            pass
        elif "die0" in text:
            os._exit(0)
        elif "die1" in text:
            os._exit(1)
        elif "feed" in text:
            keeps("feeder", [sys.executable, "-I", "-S", "-c", FEEDS])
            os._exit(0)
        elif "hold" in text:
            keeps("holder", ["sleep", "30"])
            os._exit(1)
        else:
            out({"type": "assistant", "message": {"role": "assistant", "content": [{"type": "text", "text": "ok"}]}})
            result()
if leaves == "slow":
    time.sleep(0.5)
