"""26D1, and pass 26's rule 1 (EVERY DOOR) over the daemon's whole table of commands.

For every command a pane sends, what it is ANSWERED against what the slot then HOLDS (its
file, its log), at three places of the daemon's end:

- before the last word: answered as done, and written;
- while the daemon ends (told to stop, Claude Code gone, the last word not said),
  through its SOCKET, which takes callers until the daemon shuts its door (26D3): the
  answer and the slot agree, and what would start or drive Claude Code is told GOING;
- behind it: not answered as done (GOING, or refused), and NOTHING written;
- exactly in between: the command's own thread (or the thread that takes Claude Code's
  answer for it, or its "!" line's own) is HELD at one line of its way, the daemon ends
  (`run` returns, or stands at a lock that thread has), the thread is let go. One of the
  two, never "answered one way, written the other". Every line where that thread enters
  or leaves one of the daemon's steps (`HOOKED`) is such a place: found by a run of the
  command with nothing held, then held one by one. Not by luck: 26D1 came 4 times in 450
  daemons whose commands fell into the last 200 ms by chance, and "a message answered ok
  with no row" came 0 times.

The oracle is the person's: a thing he was told was done is in the slot, a thing he was
told to send again is not; the log ends with the daemon's last word; no file of the slot
changes behind `run`'s return.

Run: timeout 120 python3 -m unittest discover -s test -p 'test_d26_table.py' -v
(MC_D26_TABLE=path writes every row of the table there, for the ledger.)
"""
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
import types
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest import mock

import test_bridge as tb

bridge = tb.bridge
COUNT = [0]
COUNTING = threading.Lock()

# The daemon's steps a command's thread goes through. Before and behind each of them is a
# place where that thread may stand while the daemon ends.
HOOKED = ("going", "woken", "starts", "write", "control", "add_dir", "keeps", "moved_to", "mode_chosen", "model_chosen", "save", "note",
          "put_down", "spawn", "start_again", "answered_shell", "not_run", "shell")
# (Steps that belong to the command on whichever thread they run: the reader's, the line's.)
ROOTS = {"mode_chosen": "reader", "model_chosen": "reader", "answered_shell": "line"}


class Answers(tb.StandIn):
    """A stand-in Claude Code that answers what the table's commands ask of it as 2.1.331
    does: a folder taken (`apply_flag_settings`: success), a move (`set_cwd`: status ok,
    the folder, changed), a mode (`set_permission_mode`: the mode), a model (success)."""

    def write(self, raw):
        super().write(raw)
        for message in [json.loads(line) for line in raw.split(b"\n") if line]:
            req = message.get("request") or {}
            kind = req.get("subtype")
            if message.get("type") != "control_request" or kind not in ("apply_flag_settings", "set_cwd", "set_permission_mode", "set_model"):
                continue
            inner = {"status": "ok", "cwd": req.get("path"), "changed": True} if kind == "set_cwd" else \
                {"mode": req.get("mode")} if kind == "set_permission_mode" else {}
            if self.code is None:
                self.says({"type": "control_response", "response": {"subtype": "success", "request_id": message["request_id"], "response": inner}})


class World:
    """One daemon that runs for real on a thread, in a slot of its own, with what the
    commands name: a folder to add, a folder to move to, a message's id."""

    def __init__(self, op):
        with COUNTING:
            COUNT[0] += 1
            n = COUNT[0]
        self.op = op
        self.slot = "d26t%d" % n
        self.u = "d26t-u-%d" % n
        self.cwd = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-cwd-"))
        self.extra = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-extra-"))
        self.other = os.path.realpath(tempfile.mkdtemp(prefix="mc-test-other-"))
        self.d = d = tb.a_daemon(self.slot, cwd=self.cwd, trusted=op.trusted)
        d.session_id = "sess-" + self.slot

        def launch(argv, env):
            d.started.append(Answers(argv))
            return d.started[-1]

        d.launch = launch
        self.run = threading.Thread(target=d.run)
        self.snap = None

    def begin(self):
        self.run.start()
        assert tb.until(lambda: os.path.exists(os.path.join(self.d.dir, "sock")) and self.d.up.is_set(), 20), "the daemon never started"
        if self.op.setup:
            self.op.setup(self)
        return self

    def end(self):
        """As a signal ends a daemon (nothing here can wait behind a held thread)."""
        self.d.stopping = True
        self.d.ending.set()

    def over(self, seconds=30):
        self.run.join(seconds)
        assert not self.run.is_alive(), "the daemon never ended"
        self.d.lock.close()

    def away(self):
        """What the daemon holds open is closed as its case ends, not with the test (see
        test_bridge.put_away: a test of a hundred daemons held over a thousand files)."""
        d = self.d
        d.stopping = True
        d.ending.set()
        for claude in d.started:
            if claude.poll() is None:
                claude.end(0)
        for thread in threading.enumerate():
            runs = getattr(thread, "_target", None)
            if getattr(runs, "__self__", None) is d and runs.__name__ not in ("watch_file", "flusher", "serve_socket") \
                    and thread is not threading.current_thread():
                thread.join(2)
        for held in [d.lock, d.log.f] + [f for claude in d.started for f in (claude.stdout, claude.stderr)]:
            try:
                held.close()
            except Exception:
                pass
        if d in tb.MADE:
            tb.MADE.remove(d)

    def ask(self, cmd):
        """A command as the socket's thread takes it (`serve_one`, whole: who asks, what
        is raised), on the thread that calls this."""
        mine, theirs = socket.socketpair()
        try:
            mine.sendall((json.dumps(cmd) + "\n").encode())
            self.d.serve_one(theirs)
            mine.settimeout(10)
            buf = b""
            while not buf.endswith(b"\n"):
                chunk = mine.recv(65536)
                if not chunk:
                    break
                buf += chunk
            return json.loads(buf.decode()) if buf else {"none": True}
        finally:
            mine.close()

    def slot_now(self):
        out = {}
        for name in sorted(os.listdir(self.d.dir)):
            try:
                st = os.stat(os.path.join(self.d.dir, name))
                out[name] = (st.st_ino, st.st_size, st.st_mtime_ns)
            except OSError:
                pass
        return out, self.yes()

    def yes(self):
        return self.cwd in (bridge.read_json(os.path.join(bridge.STATE, "trusted.json"), []) or [])

    def lines(self):
        return tb.log_of(self.d)

    def file(self):
        return bridge.read_json(os.path.join(self.d.dir, "meta.json"), {}) or {}


class Op:
    def __init__(self, name, cmd, marks, done=lambda answer: bool(answer.get("ok")), trusted=True, setup=None, side=None):
        self.name, self.cmd, self.marks, self.done, self.trusted, self.setup, self.side = name, cmd, marks, done, trusted, setup, side


def notes(w, kind):
    return [line["d"] for line in w.lines() if line["k"] == "b" and line["d"].get("type") == kind]


def rows(w, kind, test):
    return [line["d"] for line in w.lines() if line["k"] == "u" and line["d"].get("type") == kind and test(line["d"])]


def a_card(w):
    w.d.on_message({"type": "control_request", "request_id": "q-" + w.slot, "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": {"command": "ls"}}})


def took(answer):
    """Claude Code took a mode or a model, as the answer the pane gets says it."""
    return bool(answer.get("ok")) and (answer.get("response") or {}).get("subtype") == "success"


OPS = [
    Op("user", lambda w: {"op": "user", "uuid": w.u, "text": "plain " + w.u},
       lambda w: {"its row": bool(rows(w, "user", lambda d: d.get("uuid") == w.u))}),
    Op("bash", lambda w: {"op": "bash", "uuid": w.u, "command": "true # " + w.u, "timeout": 20},
       # (Its row, or the one line that says it was not run: the id stands in both.
       # ONE of the two, once: see `one_of_the_two`.)
       lambda w: {"its row, or 'was not run'": any(w.u in json.dumps(line) for line in w.lines())}),
    Op("adddir", lambda w: {"op": "adddir", "path": w.extra},
       lambda w: {"the file": w.extra in ((w.file().get("opts") or {}).get("add_dirs") or []),
                  "the line": any(note.get("added") == w.extra for note in notes(w, "dirs"))}),
    Op("cd", lambda w: {"op": "cd", "path": w.other},
       lambda w: {"the file": w.file().get("cwd") == w.other and (w.file().get("opts") or {}).get("cwd") == w.other,
                  "the line": any(note.get("cwd") == w.other for note in notes(w, "moved"))},
       done=lambda answer: bool(answer.get("ok")) and (answer.get("result") or {}).get("status") == "ok"),
    Op("mode", lambda w: {"op": "control", "request": {"subtype": "set_permission_mode", "mode": "acceptEdits"}, "wait": 20},
       # (For the next start, and as how things stand: what `status` and the pane's rare look read.)
       lambda w: {"the file": (w.file().get("opts") or {}).get("mode") == "acceptEdits", "the file's own word": w.file().get("mode") == "acceptEdits"}, done=took),
    Op("model", lambda w: {"op": "control", "request": {"subtype": "set_model", "model": "opus-d26"}, "wait": 20},
       lambda w: {"the file": (w.file().get("opts") or {}).get("model") == "opus-d26"}, done=took),
    # (Its answer speaks of the START. The yes is the person's word and is kept whenever
    # the command came under the starts' lock before the stop: `side`, never behind the
    # last word and never where the command was told GOING before that lock.)
    Op("trust", lambda w: {"op": "trust", "cwd": w.cwd}, lambda w: {"Claude Code started": len(notes(w, "spawn")) == 1}, trusted=False,
       side=lambda w: w.yes()),
    Op("restart", lambda w: {"op": "restart"}, lambda w: {"Claude Code started over": len(notes(w, "spawn")) == 2}),
    Op("stop", lambda w: {"op": "stop"}, lambda w: {}),
    Op("stop --wait", lambda w: {"op": "stop", "wait": True}, lambda w: {}),
    Op("stop --handoff", lambda w: {"op": "stop", "wait": True, "handoff": "terminal"},
       lambda w: {"the file": w.file().get("handed_off") == "terminal", "the line": len(notes(w, "handed_off")) == 1},
       done=lambda answer: bool(answer.get("ok")) and answer.get("handed_off") == "terminal"),
    Op("status", lambda w: {"op": "status"}, lambda w: {}),
    Op("detach", lambda w: {"op": "detach"}, lambda w: {}),
    # (A Stop and a card's answer keep nothing in the slot: "ok" says that Claude Code was
    # told. Their rows are the log's copy of that, and behind the last word there is none.
    # The daemon's own Stop as it ends Claude Code says `cancel_queued`.)
    Op("interrupt", lambda w: {"op": "interrupt"},
       lambda w: {"Claude Code was told": any((m.get("request") or {}).get("subtype") == "interrupt" and not m["request"].get("cancel_queued")
                                              for claude in w.d.started for m in claude.got)}),
    Op("respond", lambda w: {"op": "respond", "request_id": "q-" + w.slot, "response": {"behavior": "allow"}},
       lambda w: {"Claude Code was told": any(m.get("type") == "control_response" and (m.get("response") or {}).get("request_id") == "q-" + w.slot
                                              for claude in w.d.started for m in claude.got)}, setup=a_card),
]
# What ends the daemon itself, or only asks: done whenever it is asked, and it writes nothing of its own.
ALWAYS = ("stop", "stop --wait", "status", "detach")
# What would start Claude Code or needs one that runs: a daemon that ends tells each to come again.
STARTS = ("user", "bash", "cd", "mode", "model", "trust", "restart", "interrupt")


class Hold:
    """Notes every step of `HOOKED` (and every row of the log) that the command's own
    threads enter and leave, and holds the one named by `target` until `go`."""

    def __init__(self, d, target=None):
        self.d, self.target = d, target
        self.op = None  # the thread that answers the command
        self.seen, self.counts = [], {}
        self.held, self.go = threading.Event(), threading.Event()
        # (The daemon's own end, on its own thread, waits at `put_down` while this is
        # shut: see `shut`.)
        self.runner, self.gate = None, threading.Event()
        self.gate.set()
        self.local = threading.local()
        self.lock = threading.Lock()
        self.threads = set()
        for name in HOOKED:
            if hasattr(d, name):
                self.wrap(d, name, name)
        self.wrap(d.log, "append", "row")

    def shut(self, runner):
        """The daemon's own end stands before its `put_down` until `gate` is set. A
        stop's own thread and the daemon's race for that step (whichever comes first
        ends Claude Code and writes where the conversation goes): at load the daemon's
        thread won, and the command's then passed three places where it passes eight.
        The places of a command are those of its own thread when it comes first, and a
        place is held with the end still before it, as for every other command (whose
        end the test starts once the place is held)."""
        self.runner = runner
        self.gate.clear()

    def settled(self):
        """Whether every step that was entered was left, and no "!" line that was
        answered yes is still on its way (its thread may not have come to its first
        step when the command is answered)."""
        with self.lock:
            entered = [key for key in self.counts if key[2] == "in" and self.counts.get((key[0], key[1], "out"), 0) != self.counts[key]]
        return not entered and not self.d.shell_asked

    def role(self, label):
        if threading.current_thread() is self.op:
            return "op"
        return getattr(self.local, "role", None) or ROOTS.get(label)

    def event(self, role, label, phase):
        with self.lock:
            n = self.counts[(role, label, phase)] = self.counts.get((role, label, phase), 0) + 1
            key = (role, label, phase, n)
            self.seen.append(key)
        if key == self.target:
            self.held.set()
            self.go.wait(60)

    def wrap(self, owner, name, label):
        real = getattr(owner, name)
        hold = self

        def step(_self, *args, **kwargs):
            role = hold.role(label)
            if role is None:
                if name == "put_down" and threading.current_thread() is hold.runner:
                    hold.gate.wait(30)
                return real(*args, **kwargs)
            outer = getattr(hold.local, "role", None)
            hold.local.role = role
            hold.threads.add(threading.current_thread())
            try:
                hold.event(role, label, "in")
                try:
                    return real(*args, **kwargs)
                finally:
                    hold.event(role, label, "out")
            finally:
                hold.local.role = outer

        step.__name__ = name  # (a thread of the daemon is known by its target's name and owner: test_bridge.put_away)
        setattr(owner, name, types.MethodType(step, owner))


# The locks a daemon's end takes on its way to the last word.
ENDS_UNDER = ("starting", "last_word", "saving", "shell_starts")


def has_a_lock(d):
    """The lock of the daemon's end that the held thread has, or None: one that is taken
    at three looks in a row (the daemon's own clock takes `starting` for a moment each
    second)."""
    def taken(name):
        lock = getattr(d, name)
        if lock.acquire(False):
            lock.release()
            return False
        return True

    for name in ENDS_UNDER:
        if taken(name) and (time.sleep(0.02) or taken(name)) and (time.sleep(0.02) or taken(name)):
            return name
    return None


def ended(w, seconds):
    """Waits for the daemon to have said its last word, made its closing save and let go
    of its socket (its pid file is gone: `run` then only waits for answers still on
    their way out, the held one's among them): whether it has."""
    return tb.until(lambda: not os.path.exists(os.path.join(w.d.dir, "pid")), seconds)


def judged(w, answer, where):
    """What a person would call wrong, in his words; empty where the answer and the slot agree."""
    op = w.op
    bad = []
    lines = w.lines()
    if not lines or lines[-1]["d"].get("type") != "bridge_exit":
        bad.append("THE LOG DOES NOT END WITH THE LAST WORD")
    if any(".tmp" in name for name in os.listdir(w.d.dir)):
        bad.append("A .tmp STAYED IN THE SLOT")
    marks = op.marks(w)
    done = op.done(answer)
    if answer.get("timeout"):
        bad.append("NO ANSWER IN TIME (the test's own wait)")
    elif op.name in ALWAYS:
        if not done:
            bad.append("NOT ANSWERED: %r" % (answer,))
    elif done and not all(marks.values()):
        bad.append("ANSWERED AS DONE AND NOT WRITTEN: %s" % sorted(name for name, there in marks.items() if not there))
    elif not done and any(marks.values()):
        bad.append("WRITTEN AND NOT ANSWERED AS DONE (%s): %s" % (answer.get("error"), sorted(name for name, there in marks.items() if there)))
    if op.name == "bash":
        bad += one_of_the_two(w)
    return ["%s, %s: %s" % (op.name, where, one) for one in bad]


def one_of_the_two(w):
    """A "!" line that was answered yes has its row OR the line that says it was not
    run, never both and neither twice. "…was not run: … send that again" under a row
    that is there (a line that still ran when the daemon said its last word) has him
    send the line again: the command runs twice. The marks above take either for
    "said", and a last word that said it of every line that still ran passed them."""
    row = len(rows(w, "bash", lambda d: d.get("uuid") == w.u))
    not_run = len([1 for note in notes(w, "error") if w.u in str(note.get("text")) and "was not run" in str(note.get("text"))])
    if (row, not_run) in ((0, 0), (1, 0), (0, 1)):
        return []
    return ["ITS ROW %s AND 'was not run' %s" % ("IS THERE" if row == 1 else "%d TIMES" % row, "TOO" if not_run == 1 else "%d TIMES" % not_run)]


def said(answer):
    return "ok" if answer.get("ok") else "GOING" if answer.get("error") == bridge.GOING else "refused: %s" % str(answer.get("error"))[:60]


TABLE = []


def table(op, where, answer, w, note=""):
    TABLE.append((op.name, where, said(answer), ", ".join("%s: %s" % (name, "yes" if there else "no") for name, there in sorted(op.marks(w).items())) or "-",
                  ("the yes: %s" % ("yes" if op.side(w) else "no")) if op.side else "", note))


def before(op):
    w = World(op).begin()
    answer = w.ask(op.cmd(w))
    if op.name == "bash":
        tb.until(lambda: any(w.u in json.dumps(line) for line in w.lines()), 10)
    w.end()
    w.over()
    bad = judged(w, answer, "before the last word")
    if not op.done(answer):
        bad.append("%s, before the last word: NOT DONE: %r" % (op.name, answer))
    if op.side and not op.side(w):
        bad.append("%s, before the last word: THE YES IS NOT KEPT" % op.name)
    table(op, "before", answer, w)
    w.away()
    return bad


def behind(op):
    w = World(op).begin()
    w.end()
    w.over()
    was = w.slot_now()
    answer = w.ask(op.cmd(w))
    time.sleep(0.05)
    bad = judged(w, answer, "behind the last word")
    if w.slot_now() != was:
        bad.append("%s, behind the last word: WRITTEN BEHIND THE LAST WORD" % op.name)
    if op.name not in ALWAYS and (answer.get("ok") is not False or not answer.get("error")):
        bad.append("%s, behind the last word: NOT REFUSED: %r" % (op.name, answer))
    if op.name in STARTS + ("adddir", "stop --handoff") and answer.get("error") != bridge.GOING:
        bad.append("%s, behind the last word: NOT TOLD TO COME AGAIN: %r" % (op.name, answer))
    table(op, "behind", answer, w)
    w.away()
    return bad


def ending(op):
    w = World(op).begin()
    there, go = threading.Event(), threading.Event()
    real = w.d.end_shells

    def end_shells():
        real()
        there.set()
        go.wait(30)

    w.d.end_shells = end_shells
    w.end()
    assert there.wait(20), "the daemon never came to its end"
    try:
        answer = bridge.talk(w.slot, op.cmd(w), timeout=20)
    except OSError as e:
        answer = {"none": str(e)}
    go.set()
    w.over()
    bad = judged(w, answer, "while the daemon ends")
    if "none" in answer:
        bad.append("%s, while the daemon ends: NOT ANSWERED: %r" % (op.name, answer))
    elif op.name in STARTS and answer != {"ok": False, "error": bridge.GOING}:
        bad.append("%s, while the daemon ends: NOT TOLD TO COME AGAIN: %r" % (op.name, answer))
    table(op, "ending", answer, w)
    w.away()
    return bad


def steps_of(op):
    """Every place the command's threads pass, by a run with nothing held: the whole
    of it, whatever the machine's load. The command is answered, what goes on behind
    its answer (a "!" line's own thread: its shell, its end, its saves) is waited for
    until it is over, and the places are read once the daemon has ENDED and its threads
    are joined. Read when the command was answered, a line's later steps were among
    them only where the line was quick (13 places of 21 in eleven rounds of twelve at
    load), and the count's own assertion went red on a tree nobody had changed."""
    w = World(op).begin()
    hold = Hold(w.d)
    hold.shut(w.run)
    hold.op = threading.current_thread()
    w.ask(op.cmd(w))
    over = tb.until(hold.settled, 30)
    hold.op = None
    hold.gate.set()
    w.end()
    w.over()
    for thread in list(hold.threads):
        if thread is not threading.current_thread():
            thread.join(10)
    w.away()
    assert over, "%s: what the command started never came to its end: %r" % (op.name, hold.seen)
    seen = list(hold.seen)
    # (Behind one step and before the next, with no step between, is one place: held
    # before the next. Each thread's own way: the reader's and the line's are their own.)
    places = []
    for role in ("op", "reader", "line"):
        way = [one for one in seen if one[0] == role]
        places += [one for n, one in enumerate(way) if not (one[2] == "out" and n + 1 < len(way) and way[n + 1][2] == "in")]
    return places


def between(op, target):
    w = World(op).begin()
    hold = Hold(w.d, target)
    hold.shut(w.run)
    out = []

    def asks():
        hold.op = threading.current_thread()
        out.append(w.ask(op.cmd(w)))

    asker = threading.Thread(target=asks)
    asker.start()
    where = "held %s %s %s (%d)" % (target[0], "before" if target[2] == "in" else "behind", target[1], target[3])
    # (A place of the command's own thread is reached before its answer or never; one
    # of the reader's or the line's own thread may come behind the answer: waited for.)
    began = time.time()
    while not hold.held.wait(0.01) and time.time() < began + 30 and (asker.is_alive() or (target[0] != "op" and not hold.settled())):
        pass
    if not hold.held.is_set():
        # (The command never came there: every place is one that a whole run of the
        # command passes, see steps_of, so this is a finding of its own.)
        asker.join(20)
        where += ", NOT REACHED"
        missed = ["%s, %s: THE PLACE WAS NOT REACHED: %r" % (op.name, where, hold.seen)]
    else:
        missed = []
    # A thread held with a lock the daemon's end takes holds that end: the daemon is
    # given a moment to come to the lock. Any other is held until the daemon has ended.
    lock = has_a_lock(w.d) if hold.held.is_set() else None
    hold.gate.set()
    w.end()
    returned = ended(w, 0.15 if lock else 20)
    if not returned and not lock:
        lock = has_a_lock(w.d)  # (a place that was reached behind the look above)
    if not returned and not lock:
        hold.go.set()
        w.over()
        w.away()
        return ["%s, %s: THE DAEMON DID NOT END UNDER A HELD THREAD THAT HAS NONE OF ITS LOCKS" % (op.name, where)]
    was = w.slot_now() if returned else None
    hold.go.set()
    asker.join(30)
    for thread in list(hold.threads):
        if thread is not threading.current_thread():
            thread.join(10)
    w.over()
    time.sleep(0.02)
    if asker.is_alive() or not out:
        w.away()
        return ["%s, %s: THE COMMAND WAS NEVER ANSWERED" % (op.name, where)]
    answer = out[0]
    where += ", the daemon %s" % ("had ended" if returned else "waited for it (%s)" % lock)
    bad = missed + judged(w, answer, where)
    if returned and w.slot_now() != was:
        bad.append("%s, %s: WRITTEN BEHIND THE DAEMON'S END (%s)" % (op.name, where, said(answer)))
    if op.name in ("user", "bash") and not op.done(answer):
        # Told to come again, the same one comes again (the pane's second sending, to
        # this very daemon while it still answers): not known as taken, which would
        # be "ok" for a message that stands nowhere.
        again = w.ask(op.cmd(w))
        if again.get("ok") or again.get("again"):
            bad.append("%s, %s: TOLD TO COME AGAIN, AND THE SAME ONE SENT AGAIN IS ANSWERED AS TAKEN: %r" % (op.name, where, again))
    table(op, where, answer, w)
    w.away()
    return bad


# How many places a whole run of each command passes (see steps_of): the same in every
# run, on any machine at any load. A count that changes is a step added to or taken from
# a command's way (then this table changes with it) or a place found by luck again.
PLACES = {"user": 7, "bash": 21, "adddir": 13, "cd": 13, "mode": 11, "model": 11, "trust": 23, "restart": 25, "stop": 2, "stop --wait": 3,
          "stop --handoff": 8, "status": 0, "detach": 0, "interrupt": 5, "respond": 4}
ROUNDS = int(os.environ.get("MC_D26_ROUNDS") or 20)
SPIN = "import time\nend = time.time() + 120\nwhile time.time() < end:\n    sum(range(20000))\n"


class Load:
    """A load of the test's own: this thread, and every thread and process started from
    it meanwhile, on ONE processor, with three busy loops beside them there (processes
    of the test's own, ended as it ends; each ends by itself after two minutes). Where
    the system pins nothing (a Mac) the loops run all the same."""

    def __enter__(self):
        self.was = os.sched_getaffinity(0) if hasattr(os, "sched_setaffinity") else None
        if self.was:
            os.sched_setaffinity(0, {max(self.was)})
        self.loops = [subprocess.Popen([sys.executable, "-I", "-S", "-c", SPIN]) for _ in range(3)]
        return self

    def __exit__(self, *_exc):
        for loop in self.loops:
            loop.kill()
        for loop in self.loops:
            loop.wait(10)
        if self.was:
            os.sched_setaffinity(0, self.was)


class EveryCommandAtTheDaemonsEnd(unittest.TestCase):
    maxDiff = None

    @classmethod
    def setUpClass(cls):
        # The test's daemons run side by side in one process and share its state folder:
        # `trusted.json` is read and written again in two steps, one writer at a time
        # here. And a Claude Code's last words, and a "!" line's own, are waited for a
        # third of a second, not three and one (the stand-ins say none), and so is the
        # line a reader is in the middle of (a second): a held reader and a held line
        # hold each end that long.
        writing, real = threading.Lock(), bridge.trust_folder

        def trust_folder(cwd):
            with writing:
                return real(cwd)

        cls.patches = [mock.patch.object(bridge, "trust_folder", trust_folder), mock.patch.object(bridge, "LAST_WORDS_S", 0.3),
                       mock.patch.object(bridge, "SHELL_SAYS_S", 0.3), mock.patch.object(bridge, "GIVEN_UP_S", 0.3)]
        for one in cls.patches:
            one.start()

    @classmethod
    def tearDownClass(cls):
        for one in cls.patches:
            one.stop()
        path = os.environ.get("MC_D26_TABLE")
        if path:
            with open(path, "w", encoding="utf-8") as f:
                for row in sorted(TABLE, key=lambda row: ([op.name for op in OPS].index(row[0]), row[1])):
                    f.write("\t".join(row) + "\n")

    def test_before_the_last_word_it_is_done_and_written(self):
        bad = [one for op in OPS for one in before(op)]
        self.assertEqual(bad, [])

    def test_behind_the_last_word_it_is_refused_and_nothing_is_written(self):
        bad = [one for op in OPS for one in behind(op)]
        self.assertEqual(bad, [])

    def test_while_the_daemon_ends_its_socket_answers_and_the_answer_and_the_slot_agree(self):
        with ThreadPoolExecutor(8) as pool:
            bad = [one for some in pool.map(ending, OPS) for one in some]
        self.assertEqual(bad, [])

    def test_held_at_every_line_between_the_answer_and_the_slot_agree(self):
        places = [(op, target) for op in OPS for target in steps_of(op)]
        # (Every command passes every line of its way: 146 places.)
        self.assertEqual({op.name: len([1 for other, _target in places if other is op]) for op in OPS}, PLACES)
        with ThreadPoolExecutor(16) as pool:
            bad = [one for some in pool.map(lambda place: between(*place), places) for one in some]
        self.assertEqual(bad, [], "%d of %d places" % (len(set(one.split(":")[0] for one in bad)), len(places)))

    def test_the_places_of_every_command_are_the_same_round_after_round_at_load(self):
        """Twenty rounds (MC_D26_ROUNDS) on one processor shared with three busy loops:
        the very same places each time, not only as many."""
        rounds = []
        with Load():
            for _ in range(ROUNDS):
                rounds.append({op.name: steps_of(op) for op in OPS})
        self.assertEqual([{name: len(places) for name, places in one.items()} for one in rounds], [PLACES] * ROUNDS)
        self.assertEqual([one for one in rounds if one != rounds[0]], [])


if __name__ == "__main__":
    unittest.main()
