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


bridge.trust_folder(cwd)
d = bridge.Daemon(slot, {"cwd": cwd})
d.env, d.env_from = {"PATH": os.environ.get("PATH", ""), "SHELL": "/bin/sh", "CLAUDE_CONFIG_DIR": os.environ["CLAUDE_CONFIG_DIR"],
                     "HOME": os.environ["HOME"]}, "test"
d.note_branch = lambda: None
d.vouch = lambda folder, env: None
d.say = lambda text: None
d.report = lambda *a, **k: None
d.from_claude = lambda conn: False  # (the suite may itself run below a Claude Code: the socket's own guard is not what is walked)
kids = []
leaves = "slow" if rng.random() < 0.1 else "fast"


def launch(argv, env):
    p = subprocess.Popen([sys.executable, "-I", "-S", os.path.join(HERE, "walk24-claude.py"), P, leaves], stdin=subprocess.PIPE,
                         stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0, start_new_session=True, cwd=cwd)
    kids.append(p)
    wrote(launched=p.pid)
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
        if shape == "nostart":
            d.env["SHELL"] = "/nonexistent/sh"
        try:
            r = d.handle({"op": "bash", "command": line_of(shape, u), "uuid": u, "timeout": 60})
            if shape == "nostart":
                time.sleep(0.03)
        finally:
            d.env["SHELL"] = "/bin/sh"
        return dict(r, uuid=u, shape=shape)
    if kind == "wait":
        return {"state": d.state, "meta_state": d.meta().get("state"), "lines_heard": d.lines_heard}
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
            wrote(act=act, answer=answer)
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
# The command the walk is in the middle of comes to its end before this process does,
# as a daemon's `run` waits for the threads that answer one (a `stop` that came as the
# daemon ended wrote the slot's file from this thread while the process left: a
# `meta.json.….tmp` stayed, in one of the lens' 950 walks).
returned.set()
driver.join(10)
said["threads"] = sorted("%s" % (getattr(t, "_target", None) and t._target.__name__) for t in threading.enumerate() if t is not threading.main_thread())
said["kids"] = [(p.pid, p.poll()) for p in kids]
said["lines_alive"] = len([t for t in d.lines_met if t.is_alive()]) + len([t for t in d.shells if t.is_alive()])
for kind, p in asks:
    try:
        o, e = p.communicate(timeout=25)
        said.setdefault("asks", []).append((kind, o.decode()[-20000:], e.decode()[-300:]))
    except Exception as e:
        p.kill()
        said.setdefault("asks", []).append((kind, "HUNG", repr(e)))
wrote(end=said)
