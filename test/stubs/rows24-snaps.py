# What a pane gets from the REAL tail.py for a recording, by seed (pass 24's bugs-rows
# lens wrote it; stubs/rows24-walk.mjs `snapshots` runs it for the walk's `snap`):
# read 1 = snapshot_lines(path, first) of the first n1 lines (a pane that opens in mid-log),
# then, while the log holds more ("behind"), --past pieces = snapshot_lines(path, limit, offset),
# the log growing between them, then plain reads of what is left (raw lines).
# python3 -I rows24-snaps.py <tail.py> <tmpdir> <out.jsonl> <from> <to> <fixture>...
# A line of <out.jsonl> per seed: { seed, f, first, reads: [{ from, to, given }], level }:
# `given` names a line of the recording by its number, or is the line tail.py made.
import sys, json, os, random, importlib.util
spec = importlib.util.spec_from_file_location("tail", sys.argv[1])
tail = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tail)
tmp, outp, lo, hi = sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
fixtures = sys.argv[6:]
cache = {}
def load(path):
    if path not in cache:
        with open(path, "rb") as f:
            lines = [l for l in f.read().split(b"\n") if l]
        starts = {}
        at = 0
        for i, l in enumerate(lines):
            starts[at] = i
            at += len(l) + 1
        starts[at] = len(lines)
        cache[path] = (lines, starts)
    return cache[path]
p = os.path.join(tmp, "log.jsonl")
with open(outp, "w") as out:
    for seed in range(lo, hi):
        rng = random.Random(seed)
        path = rng.choice(fixtures)
        lines, starts = load(path)
        n = rng.randint(1, len(lines))
        def write(n):
            with open(p, "wb") as f:
                f.write(b"\n".join(lines[:n]) + b"\n")
        def most():
            r = rng.random()
            if r < 0.25:
                return tail.MAX_SNAPSHOT
            if r < 0.5:
                return 250000
            return int(10 ** rng.uniform(2.5, 5.3))
        write(n)
        first = most()
        reads = []
        got, end = tail.snapshot_lines(p, first)
        place = tail.begins(open(p, "rb"))
        offset = place
        guard = 0
        while True:
            guard += 1
            # which lines of the file this answer covers, and what it gave for them
            a, b = starts[offset], starts[end]
            given = []
            k = 0
            for l in got:
                # find the line of the file it is (same bytes), going on from a
                j = None
                for i in range(a, b):
                    if lines[i] == l:
                        j = i
                        a = i + 1
                        break
                if j is None:
                    given.append(l.decode("utf-8"))
                else:
                    given.append(j)
            reads.append({"from": starts[offset], "to": starts[end], "given": given})
            offset = end
            if not tail.more_behind(p, end) or guard > 400:
                break
            n = min(len(lines), n + rng.choice([0, 0, 0, 1, 3, 40]))
            write(n)
            limit = min(most(), 900000 if rng.random() < 0.3 else tail.MAX_SNAPSHOT)
            got, end = tail.snapshot_lines(p, limit, offset)
        out.write(json.dumps({"seed": seed, "f": os.path.basename(path), "first": first, "place": starts[place], "reads": reads, "level": starts[offset], "guard": guard}) + "\n")
os.remove(p)
