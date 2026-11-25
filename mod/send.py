"""send <slot> <base64 json | @file> [--wait-sock S]

One command to a slot's daemon over its socket; prints the daemon's answer (one JSON line).
What it says itself is shown in the pane, so in the pane's word for the daemon: its helper.
Its OWN answers in the daemon's place are marked by a field, never by their sentence (the
pane tells "the daemon said no" from "nobody answered" by it: transport.js `send`):
`dead` where no daemon was there to take the command, `unanswered` where one was reached
and gave no word (its socket closed with nothing on it, or failed): the command may have
been taken all the same. A daemon's own answer, a refusal too, passes as it is.
Kept tiny on purpose, like tail.py: the pane runs it for every message and every request,
and starting the whole bridge for that costs five times as long (so it imports next to
nothing, and passes the JSON through without reading it). `@file` names a file that holds
the JSON, for a command too long for one argument; it is removed once read.
"""
import os
import socket
import sys
import time


def say(error, dead=False, unanswered=False):
    text = str(error).replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ")
    mark = (', "dead": true' if dead else "") + (', "unanswered": true' if unanswered else "")
    print('{"ok": false, "error": "%s"%s}' % (text, mark))


def main(argv):
    slot = argv[0] if argv else ""
    ok = 0 < len(slot) <= 28 and all(c.islower() or c.isdigit() or c in "_-" for c in slot) and slot.isascii()
    if not ok or len(argv) < 2:
        say("send <slot> <payload>")
        return 2
    state = os.path.join(os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"), "my-claude")
    sock = os.path.join(state, "slots", slot, "sock")
    given = argv[1]
    wait = 0.0
    if "--wait-sock" in argv:
        try:
            wait = float(argv[argv.index("--wait-sock") + 1])
        except (IndexError, ValueError):
            wait = 0.0
    try:
        if given.startswith("@"):
            path = os.path.expanduser(given[1:])
            with open(path, "rb") as f:
                raw = f.read()
            try:
                os.unlink(path)
            except OSError:
                pass
        else:
            import binascii
            raw = binascii.a2b_base64(given)
    except Exception as e:
        say("the command could not be read: %s" % e)
        return 2
    deadline = time.time() + wait
    while True:
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            s.settimeout(130)
            s.connect(sock)
            break
        except OSError as e:
            s.close()  # (one is made for every try: none is left for python to collect)
            # A daemon that was just started has not made its socket yet.
            if time.time() >= deadline:
                say("the pane's helper is not running: %s" % e, dead=True)
                return 0
            time.sleep(0.05)
    try:
        s.sendall(raw.strip().replace(b"\n", b" ") + b"\n")
        buf = b""
        while not buf.endswith(b"\n"):
            chunk = s.recv(65536)
            if not chunk:
                break
            buf += chunk
        if buf:
            sys.stdout.write(buf.decode("utf-8", "replace").strip() + "\n")
        else:
            say("no answer", unanswered=True)
    except Exception as e:
        say("the pane's helper did not answer: %s" % e, unanswered=True)
    finally:
        s.close()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
