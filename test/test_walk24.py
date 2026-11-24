"""The daemon's walk: pass 24's bugs-daemon lens wrote it, and it runs here from now on.
A CHANGE TO THE DAEMON'S END, TO A "!" LINE OR TO HOW CLAUDE CODE'S END IS SAID RUNS THIS.

One walk (stubs/walk24.py, its head says what the acts are): a real `Daemon.run()` in a
process of its own against a stand-in Claude Code that is a process too
(stubs/walk24-claude.py), a seeded sequence of acts 0 to 50 ms apart, then a second
daemon on the slot. THE ORACLE (`judged`), what a person and the slot's file would say:
  - no job of a "!" line is alive behind the daemon's end, WHATEVER THE DAEMON SAYS OF IT:
    a walk's jobs are its own user's, so none can refuse the end, and one that lives is
    red even where the slot's file counts it (`shells`) and a `stayed` row names it (the
    oracle took both for an excuse, the daemon's own word: 24T21); the file says
    `stopped`, `stopping`, `shells_ended`, `shells: 0`, and names no job;
  - nothing of a Claude Code stands behind its `exit` until the next one is started: no
    line it said, none that whoever holds its output said (a turn drawn in a pane whose
    conversation is asleep);
  - each "!" line that was taken has one row that begins and one that ends it, or none
    and one "was not run"; a line that was refused has none;
  - `exit` is said once for each Claude Code that was started;
  - every line of the log is whole JSON, `bridge_exit` is there once and is the last;
  - no `pid`, `sock` or `.tmp` is left in the slot; no thread of a line outlives `run`;
    `ensure` answers JSON; the daemon's process ends by itself, with 0;
  - the next daemon on the slot says nothing of a job nobody has, and ends as well.
Known and not held against the daemon (the lens: "seen again, not reported"): a job in a
session of its own (`setsid`) and one with its output closed outlive the daemon unnamed;
so does whatever held a dead Claude Code's output.

THE SEEDS. `RED`: every walk that was red at the lens' HEAD (39badf1: 97 of its 950
walks and two of six more, all 24D1: `exit` not said of a Claude Code that died holding
its output when the end came before the look had said it), and the two it wrote by
hand. One of the lens' 101 was not the daemon's (2397: the walk's own thread wrote the
slot's file as the process left: see the walk's last lines); it is walked with the
rest. `PLANTED`: the walks that saw the lens' planted fault (23T20 put back: a line
whose shell is over is taken for gone) and are green without it: all walked here on
the daemon as it is, and `SEEN` of them on a copy with the fault, where the oracle must
say so. Then fresh seeds, by the clock, as many as fit in the file's time (MC_WALK24_S
seconds from its start, 50 where none is given; sixteen walks at a time, MC_WALK24_JOBS:
a walk waits far more than it works), each walked twice: as the lens walked, and "wide",
with /restart, /clear and a holder that speaks among the acts.
In every walk the daemon waits a second for a Claude Code's last words, where it waits
three in life (LAST_WORDS_S; MC_WALK24_WORDS=3 walks as in life): a walk whose Claude
Code died holding its output stands that long at its end, and half of the lens' red
walks are such. They are as red at its HEAD with one second as with three (98 and 97
of the 99; 2397 green in both: the walk's own fault, mended in the walk).
`FED`, by hand: a holder that speaks while the daemon lives on, until the look says the
end and behind it (no random walk rests so long); there the look's own bound is two
seconds, thirty in life (MC_WALK24_MOST, read by the walk). `JOBS_LEFT`, by hand: a line
that leaves a job, a moment, /exit. `SEEN_TOO`: both walked on copies of the daemon with
a fault of pass 24's tests lens planted (the end signals nothing and says of all that
they stayed; a Claude Code given up on is still listened to), where the oracle must
say so: the first of the two passed it whole.

More walks than the suite's, all of them walked whatever the time:
    MC_WALK24_SEEDS=400 MC_WALK24_FROM=1 python3 -m unittest discover -s test -p 'test_walk24.py'
A walk that fails is written out in the message with its seed: `MC_WALK24_SEEDS=1
MC_WALK24_FROM=<seed>` walks it again, both ways.

Each walk has a folder of its own under this file's (the state, the config, the home,
the working folder of everything it starts): what is alive with its working folder
there is the walk's, and is ended by its number when the walk is judged. The last test
looks for anything that is still there. Linux: it reads /proc.
Run: timeout 200 python3 -m unittest discover -s test -p 'test_walk24.py' -v
"""
import itertools
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor

import test_bridge as tb

LINUX = sys.platform.startswith("linux") and os.path.isdir("/proc/self")
STUBS = os.path.join(tb.HERE, "stubs")
ROOT = os.path.realpath(tempfile.mkdtemp(prefix="mc-w24-"))
BEGAN = time.time()
JOBS = int(os.environ.get("MC_WALK24_JOBS") or 16)
BUDGET = float(os.environ.get("MC_WALK24_S") or 50)
MORE = int(os.environ.get("MC_WALK24_SEEDS") or 0)
# (A thousand seeds to each second of the clock: two runs do not walk the same ones.)
FROM = int(os.environ.get("MC_WALK24_FROM") or 0) or 10000000 + int(BEGAN) % 1000000 * 1000
LEAST = 8  # fresh seeds that are walked whatever the time
BOUND = 45  # seconds for one walk's process: none took nine at the lens

RED = [
    # the lens' first run (seeds 1000 to 1299: 36 red)
    1002, 1004, 1005, 1008, 1009, 1015, 1028, 1032, 1034, 1039, 1046, 1063, 1069, 1089, 1101, 1113, 1128, 1164, 1167, 1185, 1196, 1210,
    1214, 1224, 1239, 1243, 1249, 1254, 1260, 1267, 1271, 1278, 1279, 1286, 1292, 1294,
    # its second (2000 to 2399: 36 red, 2397 by the walk's own thread)
    2004, 2035, 2038, 2048, 2053, 2064, 2085, 2094, 2123, 2133, 2142, 2148, 2150, 2158, 2177, 2184, 2198, 2206, 2223, 2237, 2257, 2261,
    2271, 2275, 2284, 2297, 2319, 2320, 2331, 2332, 2336, 2347, 2351, 2365, 2371, 2397,
    # its third, with the order of the locks recorded (3000 to 3239: 25 red), and two of the six before it
    3002, 3025, 3035, 3049, 3068, 3077, 3085, 3088, 3092, 3115, 3130, 3140, 3150, 3164, 3188, 3194, 3204, 3205, 3207, 3208, 3217, 3224,
    3235, 3237, 3239, 4, 6,
]
# …and the two written by hand: the finding shrunk to two acts (24D1), and a holder that
# speaks (24D2: there the lens looked at the state for twenty seconds; here the end comes).
BY_HAND = {
    "shrunk": [{"act": "user", "text": "hold", "delay": 0.02}, {"act": "stop", "delay": 0.05, "wait": False}],
    "feed": [{"act": "user", "text": "feed", "delay": 0.05}, {"act": "wait", "delay": 1.5}, {"act": "stop", "delay": 0.05, "wait": False}],
}
PLANTED = [1012, 1013, 1014, 1019, 1020, 1021, 1026, 1029, 1035, 1043, 1048, 1050, 1059, 1071, 1081, 1086, 1099, 1108, 1109, 1111, 1124,
           1131, 1132, 1134, 1140, 1142, 1146]
SEEN = [1012, 1013, 1014, 1019, 1020, 1021]
PLANT = ("            return proc.pid not in empty\n", "            return False\n")
# A holder that speaks, and the daemon lives on: until the look has said the end (its
# bound two seconds here: said three to four seconds after the death), and three
# seconds more at a loaded machine's pace; then the end, or a message that wakes.
FED = {
    "fed": [{"act": "user", "text": "feed", "delay": 0.05}, {"act": "wait", "delay": 7.0}, {"act": "stop", "delay": 0.05, "wait": False}],
    "fedwoken": [{"act": "user", "text": "feed", "delay": 0.05}, {"act": "wait", "delay": 7.0}, {"act": "user", "text": "plain", "delay": 0.05},
                 {"act": "wait", "delay": 0.4}, {"act": "stop", "delay": 0.05, "wait": False}],
}
LOOK_BOUND = {"MC_WALK24_MOST": "2"}
# A line that leaves a job behind, a moment, /exit (the lens' three, by hand).
JOBS_LEFT = {
    "bg": [{"act": "bash", "shape": "bg", "delay": 0.02}, {"act": "wait", "delay": 0.6}, {"act": "stop", "delay": 0.05, "wait": False}],
    "two": [{"act": "bash", "shape": "bg", "delay": 0.02}, {"act": "bash", "shape": "bg", "delay": 0.02}, {"act": "wait", "delay": 0.6},
            {"act": "stop", "delay": 0.05, "wait": False}],
    "jobdeaf": [{"act": "bash", "shape": "jobdeaf", "delay": 0.02}, {"act": "wait", "delay": 0.6}, {"act": "stop", "delay": 0.05, "wait": False}],
}
# Two faults of pass 24's tests lens, each planted in a copy of the daemon: what the
# oracle says of each, on which walks.
SEEN_TOO = {
    "stayed": ([("return [group for group in groups if not signal_group(group, sig) and group_there(group)]", "return [group for group in groups if group_there(group)]"),
                ("deaf.update(group for group in groups if group_refuses(group))", "deaf.update(groups)")],
               JOBS_LEFT, None, "ALIVE behind the daemon's end"),
    "listened": ([("        self.unheard = proc\n        for _ in range(int(GIVEN_UP_S * 100)):", "        for _ in range(int(GIVEN_UP_S * 100)):")],
                 FED, LOOK_BOUND, "BEHIND ITS EXIT"),
}


def ours(folder):
    """The numbers of the processes that are alive with their working folder under
    `folder`: a walk's own, and nobody else's."""
    found = []
    for name in os.listdir("/proc"):
        if not name.isdigit():
            continue
        try:
            at = os.readlink("/proc/%s/cwd" % name)
        except OSError:
            continue  # (gone, another user's, or over and not collected: that one has no folder)
        if at == folder or at.startswith(folder + "/"):
            found.append(int(name))
    return found


def ended(pids):
    for pid in pids:
        try:
            os.kill(pid, signal.SIGKILL)
        except OSError:
            pass


def rows(path):
    out, bad = [], []
    try:
        with open(path, "rb") as f:
            raw = f.read()
    except OSError:
        return [], ["no log"]
    if raw and not raw.endswith(b"\n"):
        bad.append("the log does not end with a line's end")
    for n, line in enumerate(raw.split(b"\n")):
        if not line:
            continue
        try:
            out.append(json.loads(line))
        except ValueError:
            bad.append("log line %d is not JSON (%d bytes)" % (n + 1, len(line)))
    return out, bad


def journal_of(path):
    with open(path) as f:
        return [json.loads(line) for line in f if line.strip()]


def ran(argv, run, bound, env=None):
    """One process of a walk, to its end or its bound: its exit code (None: ended here)
    and what it wrote to stderr."""
    proc = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, cwd=run,
                            env=dict(os.environ, **env) if env else None)
    try:
        _out, err = proc.communicate(timeout=bound)
        return proc.returncode, err.decode("utf-8", "replace")
    except subprocess.TimeoutExpired:
        return None, "HUNG: the bound of %d s" % bound
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.communicate()


def walk(seed, mod=tb.MOD, tag="s", wide=False, given=None, env=None):
    """One walk and its judgement: `bad` (what the oracle holds against the daemon),
    `known`, how long the daemon's end took, the acts."""
    name = "%s%s%s" % (tag, "w" if wide else "", seed)
    run = os.path.join(ROOT, name)
    os.makedirs(run)
    began = time.time()
    try:
        return judged(seed, run, "w24%s" % name, mod, wide, given, began, env)
    finally:
        # Whatever the walk started and is still there: the jobs the daemon rightly
        # leaves (a session of their own, a held pipe), and all of it where the walk
        # failed or was ended at its bound.
        for _ in range(5):  # (and what one of those started as it went)
            left = ours(run)
            if not left:
                break
            ended(left)
            time.sleep(0.05)
        shutil.rmtree(run, ignore_errors=True)


def judged(seed, run, slot, mod, wide, given, began, env=None):
    bad, known = [], []
    argv = [sys.executable, "-B", os.path.join(STUBS, "walk24.py"), mod, run, slot, str(seed)]
    code, err = ran(argv + ["walk", "1" if wide else "0", json.dumps(given) if given else ""], run, BOUND, env)
    wall = time.time() - began
    if code != 0:
        bad.append("the daemon's process: exit %r %s" % (code, err[-400:]))
    journal = []
    try:
        journal = journal_of(os.path.join(run, "journal.jsonl"))
    except (OSError, ValueError) as e:
        bad.append("journal: %r" % (e,))
    end = ([j["end"] for j in journal if "end" in j] or [None])[0]
    acts = [j for j in journal if "act" in j]
    launched = [j["launched"] for j in journal if "launched" in j]
    returned = end["returned"] if end else 1e9
    if end is None:
        bad.append("no end in the journal")
    folder = os.path.join(run, "state", "my-claude", "slots", slot)
    log, wrong = rows(os.path.join(folder, "events.jsonl"))
    bad += wrong
    notes = [r["d"] for r in log if r.get("k") == "b" and isinstance(r.get("d"), dict)]
    kinds = [n.get("type") for n in notes]
    if kinds.count("bridge_exit") != 1 or (log and log[-1].get("d", {}).get("type") != "bridge_exit"):
        bad.append("bridge_exit: %d times, last row %r" % (kinds.count("bridge_exit"), log[-1].get("d", {}).get("type") if log else None))
    # The lines.
    begun = [r["d"] for r in log if r.get("k") == "u" and r["d"].get("type") == "bash"]
    dones = [n for n in notes if n.get("type") == "bash_done"]
    notrun = [n for n in notes if n.get("type") == "error" and "was not run" in (n.get("text") or "")]
    silent = 0
    for j in acts:
        a, r = j["act"], j["answer"]
        if not isinstance(a, dict) or a["act"] != "bash" or j["t"] > returned or not isinstance(r, dict):
            continue
        u = r.get("uuid")
        b, dn = len([x for x in begun if x.get("uuid") == u]), len([x for x in dones if x.get("uuid") == u])
        if r.get("ok") is not True:
            if b or dn:
                bad.append("a refused line %s (%s) has rows: %d begun, %d ended" % (u, a["shape"], b, dn))
            continue
        if b > 1 or dn > 1 or (b == 1 and dn != 1) or (b == 0 and dn):
            bad.append("line %s (%s): %d begin rows, %d end rows" % (u, a["shape"], b, dn))
        if b == 0 and dn == 0:
            silent += 1
        if a["shape"] == "nostart" and dn == 1 and [x for x in dones if x.get("uuid") == u][0].get("code") != 127:
            known.append("nostart ran (the toggle lost its race)")
    if len(notrun) != silent:
        (bad if len(notrun) > silent else known).append("lines answered yes with no row: %d, \"was not run\" rows: %d" % (silent, len(notrun)))
    # `exit`, once for each Claude Code.
    if kinds.count("exit") != len(launched):
        bad.append("exit said %d times for %d Claude Codes" % (kinds.count("exit"), len(launched)))
    # …and nothing of a Claude Code behind its `exit`, until the next one is started:
    # what it said, or what whoever holds its output says from then on. (A line of it
    # there is a turn again for the pane, of a conversation that is asleep.)
    over, behind = False, []
    for r in log:
        said = r.get("d") if isinstance(r.get("d"), dict) else {}
        if r.get("k") == "b" and said.get("type") in ("exit", "spawn"):
            over = said["type"] == "exit"
        elif over and (r.get("k") == "c" or (r.get("k") == "b" and said.get("type") == "stdout")):
            behind.append(said.get("type"))
    if behind:
        bad.append("BEHIND ITS EXIT: %d line(s) of a Claude Code (%s)" % (len(behind), ", ".join(sorted(set(str(kind) for kind in behind)))))
    # Who lives: by the numbers the walk's own commands wrote, of what is this walk's.
    time.sleep(0.4)
    mine = set(ours(run))
    alive = {}
    for name in sorted(os.listdir(os.path.join(run, "pids"))):
        if "." not in name or name.endswith(".tmp"):
            continue
        try:
            with open(os.path.join(run, "pids", name)) as f:
                pid = int(f.read().strip())
        except (OSError, ValueError):
            continue
        if pid in mine:
            alive.setdefault(name.rsplit(".", 1)[1], []).append(name)
    meta = None
    try:
        with open(os.path.join(folder, "meta.json")) as f:
            meta = json.load(f)
    except (OSError, ValueError) as e:
        bad.append("meta.json: %r" % (e,))
    stayed = [n for n in notes if n.get("stayed")]
    jobs = alive.get("shell", []) + alive.get("job", [])
    if jobs:
        # Whatever the file counts and a `stayed` row names: that is the daemon's own
        # word, and a daemon that signalled nothing and said of all that they stayed
        # passed here. A walk's jobs are its own user's: every one can be ended.
        word = "named as one that stayed" if meta and meta.get("shells") == len(jobs) and stayed else "unnamed"
        bad.append("ALIVE behind the daemon's end, %s: %s (file shells=%r)" % (word, jobs, meta and meta.get("shells")))
    if mine & set(launched):
        bad.append("Claude Code's stand-in lives behind the daemon's end: %r" % (sorted(mine & set(launched)),))
    for role in ("setsid", "quiet", "holder", "feeder"):
        if alive.get(role):
            known.append("%s lives (%d)" % (role, len(alive[role])))
    if meta is not None:
        want = {"stopping": True, "shells_ended": True, "shells": len(jobs), "state": "stopped"}
        got = {k: meta.get(k) for k in want}
        if got != want:
            bad.append("the file says %r, expected %r (jobs %r)" % (got, want, meta.get("jobs")))
        if meta.get("jobs") and not jobs:
            bad.append("the file names jobs %r and none lives" % (meta.get("jobs"),))
    left = [n for n in os.listdir(folder) if n.endswith(".tmp") or n in ("pid", "sock")] if os.path.isdir(folder) else []
    if left:
        bad.append("left in the slot: %r" % (left,))
    if end:
        if end.get("lines_alive"):
            bad.append("%d line threads alive where run returned" % end["lines_alive"])
        for kind, out, err in end.get("asks", []):
            try:
                json.loads(out.strip().split("\n")[-1])
            except ValueError:
                bad.append("%s answered %r %r" % (kind, out[-200:], err[-200:]))
    # The next daemon on the slot.
    code, err = ran(argv + ["after", "0"], run, 30)
    if code != 0:
        bad.append("the next daemon: exit %r %s" % (code, err[-300:]))
    log2, wrong = rows(os.path.join(folder, "events.jsonl"))
    bad += ["next: " + w for w in wrong]
    notes2 = [r["d"] for r in log2 if r.get("k") == "b" and isinstance(r.get("d"), dict)]
    orphaned = [n for n in notes2 if n.get("orphaned")]
    if orphaned and not jobs:
        bad.append("the next daemon says of a job nobody has: %r" % (orphaned[0].get("text"),))
    if jobs and not orphaned and not (meta and meta.get("shells_ended")):
        bad.append("the next daemon says nothing of %d job(s) left" % len(jobs))
    if not notes2 or notes2[-1].get("type") != "bridge_exit":
        bad.append("the next daemon's last row: %r" % (notes2[-1].get("type") if notes2 else None,))
    return {"seed": seed, "wide": wide, "bad": bad, "known": known, "took": end.get("took") if end else None, "wall": round(wall, 2),
            "acts": [j["act"] for j in acts if isinstance(j["act"], dict)],
            "rests": [j["answer"] for j in acts if isinstance(j["act"], dict) and j["act"]["act"] == "wait"]}


def told(result):
    """A walk that failed, for the message: what is held against it, and its acts."""
    acts = " ".join("%s%s" % (a["act"], ":" + (a.get("shape") or a.get("text") or a.get("how") or "") if a["act"] in ("bash", "user", "die") else "")
                    for a in result["acts"])
    return "seed %s%s, the end took %s s: %s\n    %s\n    %s" % (result["seed"], " (wide)" if result["wide"] else "", result["took"],
                                                               " ## ".join(result["bad"])[:900], acts, json.dumps(result["acts"]))


WALKED = {}


def named():
    """The named walks, each once for the whole file, JOBS at a time: the red ones and
    the two by hand, the planted ones on the daemon as it is, and `SEEN` on a copy
    with the fault (None where the fault's line is not there to plant it in)."""
    if not WALKED:
        mod = os.path.join(ROOT, "planted")
        os.makedirs(mod)
        with open(os.path.join(tb.MOD, "bridge.py"), encoding="utf-8") as f:
            source = f.read()
        with open(os.path.join(mod, "bridge.py"), "w", encoding="utf-8") as f:
            f.write(source.replace(*PLANT))
        with ThreadPoolExecutor(JOBS) as pool:
            walked = {
                "red": [pool.submit(walk, seed) for seed in RED],
                "hand": [pool.submit(walk, 1, tag=name, given=acts) for name, acts in sorted(BY_HAND.items())],
                "planted": [pool.submit(walk, seed) for seed in PLANTED],
                "seen": [pool.submit(walk, seed, mod=mod, tag="p") for seed in SEEN] if source.count(PLANT[0]) == 1 else None,
                "fed": [pool.submit(walk, 1, tag=name, given=acts, env=LOOK_BOUND) for name, acts in sorted(FED.items())],
                "jobs": [pool.submit(walk, 1, tag=name, given=acts) for name, acts in sorted(JOBS_LEFT.items())],
            }
            for fault, (edits, walks, env, _word) in sorted(SEEN_TOO.items()):
                copy = source
                for old, new in edits:
                    copy = copy.replace(old, new) if copy is not None and copy.count(old) == 1 else None
                if copy is not None:
                    os.makedirs(os.path.join(ROOT, fault))
                    with open(os.path.join(ROOT, fault, "bridge.py"), "w", encoding="utf-8") as f:
                        f.write(copy)
                # (A short tag: the walk's name stands twice in its socket's path, which the
                # system holds to 107 characters, and the suite's own folder is long.)
                walked[fault] = copy and [pool.submit(walk, 1, mod=os.path.join(ROOT, fault), tag=fault[:2] + name, given=acts, env=env)
                                          for name, acts in sorted(walks.items())]
            for name, some in walked.items():
                WALKED[name] = some and [one.result() for one in some]
    return WALKED


@unittest.skipUnless(LINUX, "the walk knows what a walk left alive by /proc")
class TheDaemonsWalk(unittest.TestCase):
    def green(self, results):
        red = [r for r in results if r["bad"]]
        self.assertEqual(len(red), 0, "%d of %d walks:\n%s" % (len(red), len(results), "\n".join(told(r) for r in red[:12])))

    def test_1_the_walks_that_were_red_at_the_lens(self):
        results = named()["red"] + named()["hand"]
        self.green(results)
        # (What they are about: a Claude Code that died holding its output. Seen here.)
        self.assertGreater(len([r for r in results if any(k.startswith(("holder lives", "feeder lives")) for k in r["known"])]), len(RED) // 2)

    def test_2_the_walks_that_saw_the_planted_fault(self):
        self.green(named()["planted"])
        # …and the oracle still sees it: on a copy of the daemon with the fault.
        seen = named()["seen"]
        self.assertIsNotNone(seen, "the line the fault is planted in is not there as it was: plant it where `lives` now answers")
        unseen = [r["seed"] for r in seen if not any(b.startswith("ALIVE behind the daemon's end") for b in r["bad"])]
        self.assertEqual(unseen, [], "walks that no longer see a job left alive behind the daemon's end")

    def test_2b_the_oracle_takes_nobodys_word(self):
        # 24T21. The walks by hand are green on the daemon as it is…
        self.green(named()["fed"] + named()["jobs"])
        # (…and are what they are about: the look had said the end, while the holder
        # spoke, when the walk's long rest was over.)
        self.assertEqual([r["rests"][0].get("state") for r in named()["fed"]], ["exited"] * len(FED))
        # …and red on a daemon that signals nothing at its end and says of every job
        # that it stayed (the oracle passed it: the file counted the job, a row named
        # it), and on one that still listens to a Claude Code it gave up on.
        for fault, (_edits, walks, _env, word) in sorted(SEEN_TOO.items()):
            seen = named()[fault]
            self.assertIsNotNone(seen, "the lines the fault %r is planted in are not there as they were" % fault)
            unseen = [(r["seed"], r["bad"]) for r in seen if not any(b.startswith(word) for b in r["bad"])]
            self.assertEqual(unseen, [], "walks that do not see the fault %r" % fault)

    def test_3_fresh_walks(self):
        deadline = BEGAN + BUDGET
        seeds, lock, results = ((seed, wide) for seed in itertools.count(FROM) for wide in (False, True)), threading.Lock(), []

        def walker():
            while True:
                with lock:
                    seed, wide = next(seeds)
                    if seed - FROM >= (MORE or LEAST) and (MORE or time.time() > deadline):
                        return
                results.append(walk(seed, tag="f", wide=wide))

        threads = [threading.Thread(target=walker, daemon=True) for _ in range(JOBS)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(BOUND * 4 if not MORE else None)
        self.assertEqual([thread for thread in threads if thread.is_alive()], [])
        sys.stderr.write("(test_walk24: %d fresh walks, seeds %d to %d, %d s since the file began) "
                         % (len(results), FROM, FROM + len(results) // 2, time.time() - BEGAN))
        self.green(results)

    def test_9_nothing_is_left_behind(self):
        # The oracle's own look, over every walk of this file: nothing that a walk
        # started is alive, and no walk's folder is left.
        left = ours(ROOT)
        try:
            self.assertEqual(left, [])
        finally:
            ended(left)
        self.assertEqual(sorted(os.listdir(ROOT)), sorted(name for name in ["planted"] + list(SEEN_TOO) if os.path.isdir(os.path.join(ROOT, name))))


if __name__ == "__main__":
    unittest.main()
