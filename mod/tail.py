"""my-claude tail: new bytes of a session's log, for the pane's long polls.

The pane runs this source with `python3 -I -S -c <source> <slot> <offset> ...` on Claude's
machine many times a second while output streams, so it imports almost nothing and is
kept small: python's start-up is most of what a poll costs there. bridge.py has the rest.
"""
import os
import sys
import time

STATE = os.path.join(os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"), "my-claude")


def _pid_alive(d):
    try:
        with open(os.path.join(d, "pid")) as f:
            os.kill(int(f.read().strip()), 0)
        return True
    except Exception:
        return False


MAX_SNAPSHOT = 4 * 1024 * 1024  # bytes of one answer: the caller's exec returns at most 8 MiB


def snapshot_lines(path):
    """The whole log without what is only needed live: output for a pane that opens.

    Of a finished message the pieces are left out (its blocks follow whole), but not the
    lines that say where the message and each of its blocks began: a row stands where it
    first appeared, above what arrived while it was being written, and a thought took
    as long as it took from there."""
    import re
    with open(path, "rb") as f:
        raw = f.read()
    end = raw.rfind(b"\n") + 1
    lines = raw[:end].split(b"\n")
    if lines and not lines[-1]:
        lines.pop()
    # Where each line ends in the file: a snapshot that would be too large for one answer
    # stops at a line, and the reader goes on from there with plain reads.
    ends = []
    at = 0
    for line in lines:
        at += len(line) + 1
        ends.append(at)
    start = 0
    for i in range(len(lines) - 1, -1, -1):
        line = lines[i]
        if b'"k":"b"' in line[:60] and (b'"type":"reset"' in line or b'"type":"bridge"' in line):
            # A reset starts the conversation over; so does the daemon's own start (a
            # resumed session's history follows that marker).
            start = i
            break
    lines = lines[start:]
    parent = re.compile(rb'"parent_tool_use_id":("(?:[^"\\]|\\.)*"|null)')
    last_stop = {}
    for i, line in enumerate(lines):
        if b'"type":"stream_event"' in line and b'"message_stop"' in line:
            m = parent.search(line)
            last_stop[m.group(1) if m else b"null"] = i
    out = []
    size = 0
    for i, line in enumerate(lines):
        if b'"type":"stream_event"' in line:
            m = parent.search(line)
            began = b'"type":"message_start"' in line or b'"type":"content_block_start"' in line
            if i <= last_stop.get(m.group(1) if m else b"null", -1) and not began:
                continue
        elif b'"subtype":"thinking_tokens"' in line and last_stop and i <= max(last_stop.values()):
            continue
        out.append(line)
        size += len(line) + 1
        if size > MAX_SNAPSHOT:
            return out, ends[start + i]
    return out, end


def fast_tail(argv):
    """tail <slot> <offset> [--wait S] [--max N] [--client ID] [--raw]

    Prints one header line ({"from", "o", "alive", ...}) and then the log's bytes [from, o).
    Offset 0 gives a snapshot (the log without finished messages' deltas). With --client,
    several tails may wait at once: they take turns on a cursor kept for that client, so
    each new piece of the log goes out with the next tail that is already waiting."""
    slot = argv[0]
    offset = int(argv[1]) if len(argv) > 1 and not argv[1].startswith("--") else 0
    opts = {}
    i = 1
    while i < len(argv):
        if argv[i].startswith("--"):
            if i + 1 < len(argv) and not argv[i + 1].startswith("--"):
                opts[argv[i][2:]] = argv[i + 1]
                i += 1
            else:
                opts[argv[i][2:]] = True
        i += 1
    ok = slot and all(c.islower() or c.isdigit() or c in "-_" for c in slot) and len(slot) <= 28
    if not ok:
        sys.stdout.write('{"error":"bad slot name"}\n')
        return
    d = os.path.join(STATE, "slots", slot)
    path = os.path.join(d, "events.jsonl")
    wait = float(opts.get("wait") or 0)
    limit = int(opts.get("max") or 900000)
    client = opts.get("client")
    deadline = time.time() + wait
    try:
        with open(os.path.join(d, "seen"), "w"):
            pass
    except OSError:
        pass
    flags = []
    body = b""
    # The log starts over when a daemon starts with a large one: a reader that holds an
    # offset into the one before (it says which with --gen) begins again.
    try:
        with open(os.path.join(d, "gen")) as g:
            gen = int(g.read().strip() or 0)
    except (OSError, ValueError):
        gen = 0
    stale = opts.get("gen") is not None and str(opts.get("gen")) != str(gen)
    if stale:
        offset = 0
        flags.append('"rewound":true')
    flags.append('"g":%d' % gen)
    start = offset
    end = offset
    lock = None
    cursor_path = None
    if client:
        import fcntl
        safe = "".join(c for c in str(client) if c.isalnum())[:40] or "x"
        cursor_path = os.path.join(d, "cursor-" + safe)
        try:
            lock = open(cursor_path, "a+")
        except OSError:
            lock = None
        got = False
        while lock is not None:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                got = True
                break
            except OSError:
                if time.time() >= deadline:
                    break
                time.sleep(0.01)
        if lock is not None and not got:
            # Others are ahead in the line and the wait is over: nothing for this one.
            sys.stdout.write('{"from":null,"o":null,"c":"%s","alive":%s}\n' % (safe, "true" if _pid_alive(d) else "false"))
            return
        if lock is not None:
            lock.seek(0)
            stored = lock.read().strip()
            if stored.isdigit() and not stale:
                offset = max(offset, int(stored)) if not opts.get("reset") else offset
            start = end = offset
        flags.append('"c":"%s"' % safe)
    while True:
        try:
            size = os.path.getsize(path)
        except OSError:
            size = 0
        if size < offset:
            flags.append('"rewound":true')
            offset = start = 0
        if size > offset:
            if offset == 0 and not opts.get("raw"):
                lines, end = snapshot_lines(path)
                body = b"\n".join(lines) + (b"\n" if lines else b"")
                flags.append('"snapshot":true')
                if end < size:
                    flags.append('"more":true')
            else:
                if wait:
                    time.sleep(0.03)  # a burst arrives together
                with open(path, "rb") as f:
                    f.seek(offset)
                    chunk = f.read(limit)
                    # A line longer than one answer holds is read whole: cut at the limit
                    # it had no end, and the same nothing was answered for ever.
                    if b"\n" not in chunk:
                        chunk += f.readline()
                cut = chunk.rfind(b"\n") + 1
                body = chunk[:cut]
                end = offset + cut
                try:
                    if end < os.path.getsize(path):
                        flags.append('"more":true')
                except OSError:
                    pass
            break
        if time.time() >= deadline:
            break
        time.sleep(0.015)
    if lock is not None:
        try:
            lock.seek(0)
            lock.truncate()
            lock.write(str(end))
            lock.flush()
        except OSError:
            pass
        lock.close()
    header = '{"from":%d,"o":%d,"alive":%s%s}\n' % (start, end, "true" if _pid_alive(d) else "false", "".join("," + f for f in flags))
    out = sys.stdout.buffer
    out.write(header.encode("utf-8"))
    out.write(body)
    out.flush()


if __name__ == "__main__":
    fast_tail(sys.argv[1:])

