"""One walk of the daemon (test/test_walk24.py): a real `Daemon.run()` on this process's
first thread, as a daemon's own process has it (its signals, its children), against a
stand-in Claude Code that is a process too (walk24-claude.py), and a seeded sequence of
acts on a thread beside it, 0 to 50 ms apart: messages, twelve shapes of "!" line, an
interrupt, an answer, /exit, SIGTERM, a hand-over to a terminal, the stand-in killed,
`ensure` from the same helper and from a changed one. Pass 24's bugs-daemon lens wrote
it (/tmp/p24-daemon/walk.py); the generator is the lens' own, call for call, so that a
seed is the walk it was there.
argv: mod folder, run folder, slot, seed, mode (walk | after: the next daemon on the
slot, which is stopped at once), wide (0 | 1: with /restart, /clear and a holder that
speaks), [acts as JSON: a walk written by hand].
HOW A STAND-IN ENDED is asked of the system for each one the walk starts, without
taking it (`watched`): the walk's own knowledge, whatever the daemon's row says.
MC_WALK24_REAL=1, the real kind: the daemon asks a real shell for its environment (bash
on a terminal of its own for an even seed, `sh -l -c` for an odd one, in the walk's own
home, whose start-up files export a word the walk looks for), and the socket's guard is
the daemon's own: senders that are processes ask through the socket, from below the
daemon (`below`: a child of its process; `left`: one whose parent is gone, which Linux
hands to the daemon) while the test sends from beside it (test_walk24 `outside`). The
acts themselves still come as before, so that every clause of the oracle holds.
Everything it writes is under the run folder, and everything it starts has its working
folder there (which is how the test knows what is this walk's). The journal is
`journal.jsonl` (`after.jsonl`) there."""
import json
import os
import random
import signal
import subprocess
import sys
import threading
import time

mod, run, slot, seed, mode, wide = sys.argv[1:7]
given = json.loads(sys.argv[7]) if len(sys.argv) > 7 and sys.argv[7] else None
wide = wide == "1"
os.environ["XDG_STATE_HOME"] = os.path.join(run, "state")
os.environ["CLAUDE_CONFIG_DIR"] = os.path.join(run, "config")
os.environ["HOME"] = os.path.join(run, "home")
for name in ("state/my-claude", "config", "home", "cwd", "pids"):
    os.makedirs(os.path.join(run, name), exist_ok=True)
sys.path.insert(0, mod)
sys.dont_write_bytecode = True
import bridge  # noqa: E402

# What a Claude Code that was ended still says is waited for a second here, three in
# life (MC_WALK24_WORDS: another): a walk whose Claude Code died holding its output
# stands that long at every end.
bridge.LAST_WORDS_S = float(os.environ.get("MC_WALK24_WORDS") or 1.0)
# …and what whoever holds a dead Claude Code's output says is taken for thirty seconds
# (the look's bound, LAST_WORDS_MOST_S): a walk by hand that waits for the look to say
# such an end names a shorter one (MC_WALK24_MOST). No other walk lasts so long.
bridge.LAST_WORDS_MOST_S = float(os.environ.get("MC_WALK24_MOST") or bridge.LAST_WORDS_MOST_S)
HERE = os.path.dirname(os.path.abspath(__file__))
cwd, P = os.path.join(run, "cwd"), os.path.join(run, "pids")
os.chdir(cwd)
rng = random.Random(int(seed))
T0 = time.time()
journal = open(os.path.join(run, "journal.jsonl" if mode == "walk" else "after.jsonl"), "a", buffering=1)


def wrote(**what):
    what["t"] = round(time.time() - T0, 4)
    journal.write(json.dumps(what, default=repr) + "\n")


REAL = mode == "walk" and os.environ.get("MC_WALK24_REAL") == "1"
SAID = "said-by-%s" % slot  # what the home's start-up files export: an environment that is the shell's has it
if REAL:
    # The shell that is asked, by the seed: both ways of asking are walked. Its start-up
    # files are the walk's own (a home without any has zsh ask its first questions).
    asked = "/bin/bash" if int(seed) % 2 == 0 and os.path.exists("/bin/bash") else "/bin/sh"
    for name in (".profile", ".bash_profile", ".bashrc", ".zshenv", ".zshrc"):
        with open(os.path.join(run, "home", name), "w") as f:
            f.write("export MC_WALK24_SAID=%s\n" % SAID)
    bridge.user_shell = lambda: asked
    os.environ["SHELL"] = "/bin/sh"  # (a "!" line runs in the shell the lines were written for)
bridge.trust_folder(cwd)
d = bridge.Daemon(slot, {"cwd": cwd})
if not REAL:
    d.env, d.env_from = {"PATH": os.environ.get("PATH", ""), "SHELL": "/bin/sh", "CLAUDE_CONFIG_DIR": os.environ["CLAUDE_CONFIG_DIR"],
                         "HOME": os.environ["HOME"]}, "test"
    d.from_claude = lambda conn: False  # (the suite may itself run below a Claude Code: the socket's own guard is walked in the real kind)
d.note_branch = lambda: None
d.vouch = lambda folder, env: None
d.say = lambda text: None
d.report = lambda *a, **k: None
kids = []
leaves = "slow" if rng.random() < 0.1 else "fast"


def watched(p):
    """How a stand-in ended, as the system says it to the process that started it, asked
    without taking it (the daemon's own wait takes it, and is not disturbed): the code
    it left with, or minus the signal that ended it. Nothing where it was taken before
    the question could be asked: then the walk does not know."""
    try:
        one = os.waitid(os.P_PID, p.pid, os.WEXITED | os.WNOWAIT)
    except OSError:
        return
    if one is not None:
        wrote(ended=p.pid, code=one.si_status if one.si_code == os.CLD_EXITED else -one.si_status)


def launch(argv, env):
    p = subprocess.Popen([sys.executable, "-I", "-S", os.path.join(HERE, "walk24-claude.py"), P, leaves], stdin=subprocess.PIPE,
                         stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0, start_new_session=True, cwd=cwd)
    kids.append(p)
    wrote(launched=p.pid)
    threading.Thread(target=watched, args=(p,), daemon=True).start()
    return p


d.launch = launch
SHAPES = ["instant", "short", "long", "bg", "jobdeaf", "shelldeaf", "innerdeaf", "setsid", "setsidfg", "big", "nostart", "quietbg"]
ACTS = ["user"] * 6 + ["bash"] * 12 + ["interrupt"] * 2 + ["respond"] * 4 + ["die"] * 2 + ["ensure"] * 2 + ["stop", "term", "handover", "stale"]
TEXTS = ["plain", "plain", "card", "long", "die0", "die1", "hold"]
if wide:
    ACTS = ACTS + ["restart"] * 2 + ["clear"]
    TEXTS = TEXTS + ["feed"]
ENDS = ("stop", "term", "handover", "stale")
counter = [0]
# A sender that is a process: one command through the slot's socket, its answer into a
# file (argv: the socket, the command, 1 where it leaves its parent first, the file).
SENDS = """
import json, os, socket, sys, time
sock, cmd, leaves, out = sys.argv[1:5]
if leaves == "1":
    if os.fork():
        os._exit(0)
    time.sleep(0.05)
s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
s.settimeout(20)
try:
    s.connect(sock)
    s.sendall((cmd + "\\n").encode())
    buf = b""
    while not buf.endswith(b"\\n"):
        chunk = s.recv(65536)
        if not chunk:
            break
        buf += chunk
    said = buf.decode() if buf else json.dumps({"none": "no answer"})
except OSError as e:
    said = json.dumps({"none": repr(e)})
with open(out + ".part", "w") as f:
    f.write(said)
os.rename(out + ".part", out)
"""


def sent(cmd, leaves, u):
    """What a sender below the daemon was answered (see SENDS), or `none` with why."""
    out = os.path.join(run, "sent-%s" % u)
    p = subprocess.Popen([sys.executable, "-I", "-S", "-c", SENDS, os.path.join(d.dir, "sock"), json.dumps(cmd), "1" if leaves else "0", out],
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd=cwd)
    until(lambda: os.path.exists(out) or (p.poll() is not None and not leaves), 8)
    try:
        p.wait(2)
    except subprocess.TimeoutExpired:
        p.kill()
        p.wait()
    try:
        with open(out) as f:
            return json.loads(f.read())
    except (OSError, ValueError) as e:
        return {"none": repr(e)}


def line_of(shape, u):
    f = lambda role: "%s/%s.%s" % (P, u, role)  # noqa: E731
    return {
        "instant": "echo hi",
        "short": "sleep 0.2; echo done",
        "long": "echo $$ > %s; sleep 30" % f("shell"),
        "bg": "sleep 30 & echo $! > %s; echo started" % f("job"),
        "jobdeaf": "(trap '' TERM; exec sleep 30) & echo $! > %s; wait" % f("job"),
        "shelldeaf": "trap '' TERM; echo $$ > %s; sleep 30; echo over" % f("shell"),
        "innerdeaf": "sh -c 'trap \"\" TERM; echo $$ > %s; sleep 30'; echo over" % f("job"),
        "setsid": "setsid sleep 30 & echo $! > %s; echo started" % f("setsid"),
        "setsidfg": "setsid sleep 30 & echo $! > %s; echo $$ > %s; sleep 30" % (f("setsid"), f("shell")),
        "big": "head -c 5000000 /dev/zero | tr '\\0' x",
        "nostart": "echo never",
        "quietbg": "sleep 30 >/dev/null 2>&1 & echo $! > %s; echo started" % f("quiet"),
        # (By hand alone, not among SHAPES, which the seeds draw from: a shell that
        # stays one, waiting for what it runs. `sh -c` runs a line's last command in
        # the shell's own place, and what ends that ends the line's output with it.)
        "waits": "sleep 30 & echo $$ > %s; wait" % f("shell"),
    }[shape]


def make(n):
    """The walk's acts. (The order of the draws is the lens': a seed's walk depends on it.)"""
    acts, ended = [], False
    for _ in range(n):
        act = {"act": rng.choice(ACTS), "delay": rng.choice([0, 0, 0.001, 0.003, 0.01, 0.02, 0.05, rng.random() * 0.05])}
        if act["act"] == "bash":
            act["shape"] = rng.choice(SHAPES)
        if act["act"] == "user":
            act["text"] = rng.choice(TEXTS)
        if act["act"] == "die":
            act["how"] = rng.choice(["kill", "term"])
        if act["act"] == "stop":
            act["wait"] = rng.random() < 0.3
        acts.append(act)
        ended = ended or act["act"] in ENDS
    if not any(a["act"] in ("stop", "term", "handover") for a in acts):
        acts.append({"act": rng.choice(["stop", "term", "handover"]), "delay": rng.random() * 0.05, "wait": False})
    return acts


def until(test, seconds):
    deadline = time.time() + seconds
    while not test() and time.time() < deadline:
        time.sleep(0.005)
    return test()


def do(act):
    kind = act["act"]
    counter[0] += 1
    u = "u%d" % counter[0]
    if kind == "user":
        return d.handle({"op": "user", "text": act["text"], "uuid": u})
    if kind == "bash":
        shape = act["shape"]
        # (The real kind's environment is the shell's, once it was asked: until then
        # there is none to change, and the line runs.)
        if shape == "nostart" and d.env is not None:
            d.env["SHELL"] = "/nonexistent/sh"
        if act.get("overtaken"):
            # (By hand: the line's thread stands before its first look until the
            # daemon's end has begun. Answered yes, and not run: no seed is sure of it.)
            real = d.run_shell
            d.run_shell = lambda cmd: (until(lambda: d.stopping, 20), real(cmd))[1]
        try:
            r = d.handle({"op": "bash", "command": line_of(shape, u), "uuid": u, "timeout": 60})
            if shape == "nostart":
                time.sleep(0.03)
        finally:
            if d.env is not None:
                d.env["SHELL"] = "/bin/sh"
        return dict(r, uuid=u, shape=shape)
    if kind == "killed":
        # The walk ends the shell of a line that says its number, and the shell alone:
        # what it runs (`waits`) holds the line's output on, so nothing but the system
        # tells the daemon that its shell is over (by hand: no seed draws this).
        for name in sorted(os.listdir(P)):
            if name.endswith(".shell"):
                with open(os.path.join(P, name)) as f:
                    pid = int(f.read().strip())
                os.kill(pid, signal.SIGTERM)
                return {"killed": pid}
        return {"skipped": True}
    if kind in ("below", "left"):
        # What the daemon's own process started asks through the socket: a message, an
        # answer to a card, a mode, a "!" line; or how things stand, which anybody may.
        cmd = {"user": {"op": "user", "text": "plain", "uuid": u}, "bash": {"op": "bash", "command": "echo driven", "uuid": u, "timeout": 20},
               "mode": {"op": "control", "request": {"subtype": "set_permission_mode", "mode": "bypassPermissions"}},
               "respond": {"op": "respond", "request_id": (list(d.pending) or ["none"])[0], "response": {"behavior": "allow", "updatedInput": {"command": "ls"}}},
               "status": {"op": "status"}}[act["op"]]
        return {"uuid": u, "op": act["op"], "said": sent(cmd, kind == "left", u)}
    if kind == "wait":
        return {"state": d.state, "meta_state": d.meta().get("state"), "lines_heard": d.lines_heard}
    if kind == "until":
        # (By hand: the walk goes on once a thing has happened, with a bound far from
        # how long it takes, not after a rest that a loaded machine outlasts: a line's
        # shell or its job has said its number, Claude Code's end is said, no line runs.)
        def numbered(role):
            names = [name for name in os.listdir(P) if name.endswith("." + role)]
            return len([name for name in names if os.path.getsize(os.path.join(P, name))]) >= act.get("count", 1)

        came = until({"shell": lambda: numbered("shell"), "job": lambda: numbered("job"), "exited": lambda: d.state == "exited",
                      "done": lambda: not d.shells}[act["what"]], 30)
        return {"came": came, "state": d.state}
    if kind == "interrupt":
        return d.handle({"op": "interrupt"})
    if kind == "respond":
        waiting = list(d.pending)
        if not waiting:
            return {"skipped": True}
        return d.handle({"op": "respond", "request_id": waiting[0], "response": {"behavior": "allow", "updatedInput": {"command": "ls"}}})
    if kind == "stop":
        return d.handle(dict({"op": "stop"}, **({"wait": True} if act.get("wait") else {})))
    if kind == "handover":
        return d.handle({"op": "stop", "handoff": "terminal"})
    if kind == "restart":
        return d.handle({"op": "restart"})
    if kind == "clear":
        return d.handle({"op": "restart", "resume": False, "reason": "clear"})
    if kind == "term":
        os.kill(os.getpid(), signal.SIGTERM)
        return {"signalled": True}
    if kind == "die":
        live = [p for p in kids if p.poll() is None]
        if not live:
            return {"skipped": True}
        os.kill(live[-1].pid, signal.SIGKILL if act["how"] == "kill" else signal.SIGTERM)
        return {"killed": live[-1].pid}
    if kind in ("ensure", "stale"):
        helper = os.path.join(mod, "bridge.py") if kind == "ensure" else os.path.join(run, "stale", "bridge.py")
        if kind == "stale" and not os.path.exists(helper):
            os.makedirs(os.path.dirname(helper), exist_ok=True)
            with open(os.path.join(mod, "bridge.py"), "rb") as src, open(helper, "wb") as dst:
                dst.write(src.read())
        asks.append((kind, subprocess.Popen([sys.executable, "-I", "-S", "-B", helper, "ensure", slot, "--cwd", cwd, "--within", "20"],
                                            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=os.environ)))
        wrote(asked=asks[-1][1].pid)
        return {"asked": asks[-1][1].pid}
    raise ValueError(kind)


asks = []
said = {}
returned = threading.Event()


def stop_seen():
    until(lambda: d.stopping, 600)
    said["stopping_at"] = time.time()


def drive():
    try:
        if not until(lambda: os.path.exists(os.path.join(d.dir, "sock")) and d.up.is_set(), 20):
            wrote(error="no start")
            d.stopping = True
            return
        if mode == "after":
            time.sleep(0.3)
            wrote(act="stop", answer=d.handle({"op": "stop"}))
            return
        acts = given if given is not None else make(rng.randint(3, 14))
        if REAL and given is None:
            # (Draws of their own: the walk's acts are the seed's, with these among them.)
            more = random.Random(int(seed) + 7919)
            for _ in range(more.randint(1, 3)):
                acts.insert(more.randint(0, len(acts)), {"act": more.choice(["below", "below", "left"]), "delay": more.choice([0, 0.003, 0.02]),
                                                         "op": more.choice(["user", "user", "bash", "mode", "respond", "status"])})
        wrote(acts=acts)
        for act in acts:
            time.sleep(act["delay"])
            # (A command that comes once the daemon's `run` is over reaches nobody: its
            # socket is gone. Here it would reach an object that lives on.)
            if returned.is_set():
                wrote(act=act, answer={"unsent": True})
                continue
            try:
                answer = do(act)
            except BaseException as e:
                answer = {"raised": repr(e)}
            wrote(act=act, answer=answer, u="u%d" % counter[0])
        # (a walk whose last end was refused, a stale ask that stopped nothing: it ends all the same)
        if not until(lambda: d.stopping, 3.0):
            wrote(act={"act": "stop", "delay": 0, "late": True}, answer=d.handle({"op": "stop"}))
    except BaseException as e:
        wrote(error="drive: %r" % (e,))
        d.stopping = True


threading.Thread(target=stop_seen, daemon=True).start()
driver = threading.Thread(target=drive, daemon=True)
driver.start()
d.run()
said["took"] = round(time.time() - said.get("stopping_at", time.time()), 3)
said["returned"] = round(time.time() - T0, 3)


def stands(name):
    try:
        about = os.stat(os.path.join(d.dir, name))
    except OSError:
        return None
    return [about.st_ino, about.st_size, about.st_mtime_ns]


# How the slot's file and its log stand where `run` returned: the daemon's last word is
# said, and nothing is written behind it (the test looks again when this process is gone).
said["stood"] = dict((name, stands(name)) for name in ("meta.json", "events.jsonl"))
# …and in every walk, whatever state it left the daemon in, what a thread that outlived
# the end does: a save (a line's closing one), a note, a line of Claude Code's; and a
# hand-over that comes now, which is answered as done only where it is written.
d.save()
d.note("stderr", text="behind the last word")
d.log.append("c", {"type": "assistant", "message": {"role": "assistant", "content": [{"type": "text", "text": "behind the last word"}]}})
if mode == "walk":
    wrote(act={"act": "handover", "delay": 0, "behind": True}, answer=d.handle({"op": "stop", "handoff": "terminal"}))
# The command the walk is in the middle of comes to its end before this process does,
# as a daemon's `run` waits for the threads that answer one (a `stop` that came as the
# daemon ended wrote the slot's file from this thread while the process left: a
# `meta.json.….tmp` stayed, in one of the lens' 950 walks).
returned.set()
driver.join(10)
said["threads"] = sorted("%s" % (getattr(t, "_target", None) and t._target.__name__) for t in threading.enumerate() if t is not threading.main_thread())
said["kids"] = [(p.pid, p.poll()) for p in kids]
said["lines_alive"] = len([t for t in d.lines_met if t.is_alive()]) + len([t for t in d.shells if t.is_alive()])
said["env_from"] = d.env_from
said["env_said"] = (d.env or {}).get("MC_WALK24_SAID") == SAID
for kind, p in asks:
    try:
        o, e = p.communicate(timeout=25)
        said.setdefault("asks", []).append((kind, o.decode()[-20000:], e.decode()[-300:]))
    except Exception as e:
        p.kill()
        said.setdefault("asks", []).append((kind, "HUNG", repr(e)))
wrote(end=said)
