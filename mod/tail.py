"""my-claude tail: new bytes of a session's log, for the pane's long polls.

The pane runs this on Claude's machine many times a second while output streams, so it
imports almost nothing and is kept small: python's start-up is most of what a poll costs
there. bridge.py has the rest. It is run from the copy the pane keeps beside the bridge's
(tail_<hash>.py, imported: `python3 -I -S -c "…import fast_tail…" <slot> <offset> ...`),
or, where that copy is not there yet, as its whole source (`-c <source>`).
"""
import os
import sys
import time

STATE = os.path.join(os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"), "my-claude")


def _own(path, flags):
    """A file of a slot's own that a reader writes (its mark, its cursor), opened under
    its name: the descriptor, or OSError where a link stands there, or what stands
    there is no file or has another name besides (a hard link: a file of somebody
    else's). Nothing of it is written before that is known. bridge.py's `own_fd`."""
    fd = os.open(path, flags | os.O_CREAT | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0), 0o600)
    try:
        found = os.fstat(fd)
        if (found.st_mode & 0o170000) != 0o100000 or found.st_nlink > 1:
            raise OSError("not the slot's own file: %s" % path)
    except OSError:
        os.close(fd)
        raise
    return fd


def _reads(path):
    """A file of a slot's own, opened to be read: the descriptor, or OSError where a
    link stands under its name, or what is no file. Never waiting: a pipe under the
    name (`mkfifo`) made every read wait for its other end. bridge.py's `opened_read`."""
    fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
    try:
        if (os.fstat(fd).st_mode & 0o170000) != 0o100000:
            raise OSError("not a file: %s" % path)
    except OSError:
        os.close(fd)
        raise
    return fd


def _alive(d):
    """Whether a daemon holds the slot: it keeps a lock on it for its whole life. (A pid
    file may be left by a crash or a reboot, and its number may by then be anything's.)
    Asked with a shared lock: readers that ask at once do not take each other for a
    daemon, and a daemon that starts in that moment tries again."""
    try:
        fd = _reads(os.path.join(d, "lock"))
    except OSError:
        return False
    try:
        import fcntl
        fcntl.flock(fd, fcntl.LOCK_SH | fcntl.LOCK_NB)
        return False
    except OSError:
        return True
    finally:
        os.close(fd)


MAX_SNAPSHOT = 4 * 1024 * 1024  # bytes of one answer: the caller's exec returns at most 8 MiB
AHEAD = 2 * 1024 * 1024  # how far past two answers a read of the past looks for the ends of messages, at the most
# What one answer may carry. The caller's exec gives 8 MiB of it and cuts the rest off
# without a word (tried: 9 MiB written, 8,388,608 arrive, exit 0): the line that was cut
# was lost to the pane, and the row it was never came.
ANSWER_MOST = 8 * 1024 * 1024 - 65536


def left_out(line):
    """What an answer holds in place of a line that is too long to travel in one: a line
    of the daemon's own that says so, which the pane shows as an error, under the same
    number and time. (The daemon cuts a long line's lists and strings: bridge.py
    Log.line. One that is there is an older helper's, or made of hundreds of strings
    that are each short: the last word on it is this.)"""
    import re
    m = re.match(rb'\{"s":(\d+),"t":(\d+),', line[:64])
    s, t = (m.group(1), m.group(2)) if m else (b"0", b"0")
    return (b'{"s":%s,"t":%s,"k":"b","d":{"type":"error","text":"Something here is too large to show (%.1f MB) '
            b'and was left out.","left_out":%d}}' % (s, t, len(line) / 1e6, len(line)))
BUSY_NAP = 0.015  # between two looks at a log that is being written
IDLE_NAP = 0.1  # the same for a quiet one: an idle pane's poll costs next to nothing
FRESH_S = 2.0  # written this long ago or less, a log counts as being written
# A read that found news waits this long for what comes right behind it. A daemon writes
# a piece every 35 ms while output streams, and every read is a start of python here: at
# 0.03 the pane starts 17 reads a second (half a core of Claude's machine while output
# streams), at 0.07 it starts 10 (a third less), and the pieces then reach the person 106 ms
# apart instead of 61 (p90 154 instead of 96): text that comes smoothly over ssh is what
# the pane is for, so the short wait stays.
BURST_S = 0.03


def nap(written, now):
    """How long to sleep before the log is looked at again. Output streams in pieces a few
    hundredths of a second apart, and each should leave at once; between turns nothing is
    written for minutes, and the first piece after that may be a tenth of a second late
    (the person's own message is shown by the pane before the log echoes it)."""
    return BUSY_NAP if now - written < FRESH_S else IDLE_NAP


def look(path):
    """The log's size and when it was last written; (0, 0) when there is none."""
    try:
        st = os.lstat(path)
        # (What is no file is no log: nothing of it is read, see _reads.)
        return (st.st_size, st.st_mtime) if (st.st_mode & 0o170000) == 0o100000 else (0, 0.0)
    except OSError:
        return 0, 0.0


def generation(d):
    """The number of the slot's log: it goes up each time the log starts over."""
    try:
        with open(_reads(os.path.join(d, "gen"))) as g:
            return int(g.read().strip() or 0)
    except (OSError, ValueError):
        return 0


def more_behind(path, end):
    """Whether the log has a whole line behind `end`: what "more" is said of. Not of half
    a line at its end (see fast_tail): a reader told of more asks again at once."""
    try:
        if end >= os.path.getsize(path):
            return False
        with open(_reads(path), "rb") as f:
            f.seek(end)
            for piece in iter(lambda: f.read(1 << 16), b""):
                if b"\n" in piece:
                    return True
    except OSError:
        pass
    return False


def begins(f):
    """Where in the log the conversation it ends with begins: the last whole line that
    starts it over (a `reset`; the daemon's own start, `bridge`: a resumed session's
    history follows that), or 0. Looked for from the end, a megabyte at a time: read
    and split whole to find that line, a log of 31 MB took 0.7 s and 82 MB for each of
    the two askings of its start."""
    end = f.seek(0, 2)
    rest = b""  # the head of the line the megabyte behind this one began in
    whole = False  # past the half of a line the log may end in: that is no line yet
    while end > 0:
        start = max(0, end - (1 << 20))
        f.seek(start)
        chunk = f.read(end - start) + rest
        end = start
        if not whole:
            chunk = chunk[:chunk.rfind(b"\n") + 1]
            if not chunk:
                continue
            whole = True
        # (The first line here may have begun before this megabyte: it waits for the next.)
        cut = chunk.find(b"\n") + 1 if start else 0
        below = len(chunk)
        while True:
            at = max(chunk.rfind(b'"type":"reset"', cut, below), chunk.rfind(b'"type":"bridge"', cut, below))
            if at < 0:
                break
            line = chunk.rfind(b"\n", 0, at) + 1
            # (The daemon's own line, as against one that only holds those words.)
            if b'"k":"b"' in chunk[line:line + 60]:
                return start + line
            below = at
        rest = chunk[:cut]
    return 0


# The two keys a line of a workflow's progress holds its phases and agents under. (The
# format is written once, where it is made: bridge.py, above `row_named`.)
LISTS = ("workflow_progress", "workflow_progress_delta")
LISTED = b'"' + LISTS[0].encode("ascii")  # what either key begins with, in a line's bytes


def lists_once(lines, at):
    """A workflow says where each of its phases and agents stands with every start and
    end of an agent, the whole list each time, and the last one is the one that counts:
    a run of 300 agents was 65 MB of them in the log (it cannot start over while the
    run goes), all sent to a pane that opened. Of the lines `at` (those that may be
    such: looked at whole here), each that has a later whole list of the same task
    among them is given without its list: {its place: the line as it goes out}.
    The daemon of today writes a task's first list whole and after it the rows that
    changed: those lines are given without their rows the same way, up to the last
    whole list, and each that follows it stands, to be laid over it.

    The line itself stays, with its number and all else it says (what the run does
    now, what it used, that it waits for a usage limit): the pane keeps of each of
    those the last word, line by line, and a list until the next one, so what it holds
    after the last list is what the whole log would have left it with. Only a line
    that reads as the daemon wrote it is touched: any other goes out as it stands."""
    import json
    lean = {}
    whole = set()  # the tasks whose last list was passed, on the way back from the end
    for i in reversed(at):
        try:
            entry = json.loads(lines[i])
            said = entry["d"]
            task = said["task_id"]
            if entry.get("k") != "c" or said.get("type") != "system" or said.get("subtype") != "task_progress" or not isinstance(task, str):
                continue
            if task not in whole:
                if isinstance(said.get(LISTS[0]), list):
                    whole.add(task)
                continue
            if not any(isinstance(said.get(name), list) for name in LISTS):
                continue
            for name in LISTS:
                said.pop(name, None)
            lean[i] = json.dumps(entry, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode("utf-8")
        except (ValueError, KeyError, TypeError, AttributeError, RecursionError):
            continue
    return lean


# What a line is, it says first: the daemon writes its number, its time, whose it is and
# then what Claude Code said, the type before all else (bridge.py `Log.written_as`). So a
# line is asked for how it BEGINS, within HEAD bytes (a number of 16 digits still fits).
# Asked for the same bytes anywhere in it, a tool call whose input holds the object
# {"type":"stream_event"}, or a structured result that holds {"subtype":"thinking_tokens"},
# was a piece of an answer or a count of the thinking: left out of a snapshot behind a
# message's end, and there in a live read, so the call's row was gone when the pane
# opened again.
HEAD = 96
PIECE = b'"k":"c","d":{"type":"stream_event"'  # a piece of an answer, or what begins or ends one
COUNT = b'"k":"c","d":{"type":"system","subtype":"thinking_tokens"'  # the count of the thinking's tokens so far
INIT = b'"k":"c","d":{"type":"system","subtype":"init"'  # what a turn begins with


def snapshot_lines(path, most=MAX_SNAPSHOT, place=0):
    """The whole log without what is only needed live: output for a pane that opens, up to
    `most` bytes of it (the line that takes it over that size is the last one).
    `place`: where in the file to begin, for a pane that reads on through a log longer
    than one answer (only the first answer was without what is needed live only: of a
    log of 31 MB the other 25 came as they stand in the file).

    Of a finished message the pieces are left out (its blocks follow whole), but not the
    lines that say where the message and each of its blocks began: a row stands where it
    first appeared, above what arrived while it was being written, and a thought took
    as long as it took from there. The pieces of a block that never ended stay: a
    message stopped half-way has nothing else, and its row would open empty.

    A response Claude Code stopped reading (its stream stalled or failed) is closed by
    Claude Code itself, with a line that names the blocks that will get no message. That
    line stays, and those blocks' pieces with it: the pane takes such blocks out, or
    keeps them as they stood after the person's own Stop. Without the line, what the
    response had begun would stay as rows that nothing ends (the same request tried
    again without streaming brings whole messages and no new beginning).

    Of a turn's `init` (some kilobytes at the start of every turn: the tools, the
    commands, the skills) one that says what the one before it said is left out; the
    last one stays whatever it says. The pane keeps of each what it says, the last word
    winning, and looks at it in between (the model a turn ran under): so the first stays,
    and each that says something new. What differs at every turn without saying anything
    (the line's own name, the names of the turn's messages) is not held against it.

    Of a workflow's lists of its phases and agents, one of each task goes out, the last
    this reading has: see lists_once."""
    import re
    with open(_reads(path), "rb") as f:
        # From the log's start, what is read begins where the conversation does: a reset
        # starts it over, and so does the daemon's own start. (From the log's start only:
        # a pane that reads on has what came before a reset, and the reset's own line
        # tells it what to do with that.)
        if not place:
            place = begins(f)
        f.seek(place)
        # The file is read as far ahead as two answers and some (as much again as was
        # asked for, AHEAD at the most): where a message ends is near its pieces, and one
        # whose end is further off keeps them, as one that is still being written does.
        # (Read to its end each time, a log of 31 MB was read through three times over;
        # and its start was read whole for the quarter megabyte a second asking takes.)
        # A line longer than that is read whole.
        raw = f.read(most * 2 + min(AHEAD, most * 2))
        if b"\n" not in raw:
            raw += f.readline()
    end = raw.rfind(b"\n") + 1
    lines = raw[:end].split(b"\n")
    del raw
    if lines and not lines[-1]:
        lines.pop()
    # Where each line ends in the file: a snapshot that would be too large for one answer
    # stops at a line, and the reader goes on from there with plain reads.
    ends = []
    at = 0
    for line in lines:
        at += len(line) + 1
        ends.append(at)
    parent = re.compile(rb'"parent_tool_use_id":("(?:[^"\\]|\\.)*"|null)')
    index = re.compile(rb'"index":(\d+)')
    no_message_from = re.compile(rb'"abandoned_blocks":\{[^{}]*"from_block_index":(\d+)')
    last_stop = {}
    message = {}  # for each parent, the line its message under way began at
    block = {}  # for each piece's line, the block it belongs to: (parent, message, index)
    ended = set()  # the blocks that got their end, and the messages that got theirs
    given_up = {}  # for a message Claude Code stopped reading: the first of its blocks that get no message
    says_so = set()  # the lines that say that
    of_the_turn = re.compile(rb'"(?:uuid":"[^"]*"|user_message_uuids":\[[^\]]*\]),?')
    said = None  # what the last `init` said
    last_init = None  # its line
    same = set()  # the `init` lines that say what the one before said
    lists = []  # the lines that may hold a workflow's list
    for i, line in enumerate(lines):
        head = line[:HEAD]
        if PIECE not in head:
            if INIT in head:
                says = of_the_turn.sub(b"", line[line.index(b'"d":'):])
                if says == said:
                    same.add(i)
                said, last_init = says, i
            elif LISTED in line and b'"subtype":"task_progress"' in line:
                lists.append(i)
            continue
        m = parent.search(line)
        who = m.group(1) if m else b"null"
        if b'"message_stop"' in line:
            last_stop[who] = i
            ended.add((who, message.get(who)))
            n = no_message_from.search(line)
            if n:
                given_up[(who, message.get(who))] = int(n.group(1))
                says_so.add(i)
        elif b'"type":"message_start"' in line:
            message[who] = i
        elif b'"type":"content_block_stop"' in line or b'"type":"content_block_delta"' in line:
            n = index.search(line)
            of = (who, message.get(who), n.group(1) if n else None)
            if b'"type":"content_block_stop"' in line:
                ended.add(of)
            else:
                block[i] = of
    lean = lists_once(lines, lists) if len(lists) > 1 else {}
    out = []
    size = 0
    for i, line in enumerate(lines):
        if i in lean:
            line = lean[i]
        elif PIECE in line[:HEAD]:
            m = parent.search(line)
            began = b'"type":"message_start"' in line or b'"type":"content_block_start"' in line
            if i <= last_stop.get(m.group(1) if m else b"null", -1) and not began and i not in says_so and (
                    i not in block or ((block[i] in ended or block[i][:2] in ended)
                                       and int(block[i][2] or 0) < given_up.get(block[i][:2], 1 << 62))):
                continue
        elif COUNT in line[:HEAD] and last_stop and i <= max(last_stop.values()):
            continue
        elif i in same and i != last_init:
            continue
        if size + len(line) >= ANSWER_MOST:
            if out:
                # With it the answer would be more than one may carry: it begins the next.
                return out, place + ends[i - 1]
            line = left_out(line)
        out.append(line)
        size += len(line) + 1
        if size > most:
            return out, place + ends[i]
    return out, place + end


def fast_tail(argv):
    """tail <slot> <offset> [--wait S] [--max N] [--client ID] [--raw] [--past]

    Prints one header line ({"from", "o", "n", "alive", ...}) and then the log's bytes [from, o):
    `n` of them (fewer than `o - from` where the read leaves something out, see below).
    Offset 0 gives a snapshot (the log without finished messages' deltas), and so does
    --past from any offset: for a reader still on its way through a long log. With --client,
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
    # (Plain ASCII, as send.py and the daemon have it: "é" is a small letter too.)
    ok = slot and slot.isascii() and all(c.islower() or c.isdigit() or c in "-_" for c in slot) and len(slot) <= 28
    if not ok:
        sys.stdout.write('{"error":"bad slot name"}\n')
        return
    d = os.path.join(STATE, "slots", slot)
    # Nothing is read or marked through a slot whose folder is a link, or under a
    # `slots` that is one: `seen` and the cursor below were written into the folder
    # the link names, over what stood there under those names. (bridge.py's rule, in
    # its words: `no_link`. test_daemon24.py holds the two against each other.)
    link = next((p for p in (os.path.dirname(d), d) if os.path.islink(p)), None)
    if link:
        import json
        sys.stdout.write(json.dumps({"error": "%s is a symlink, and my-claude serves nothing through one: remove it" % link}) + "\n")
        return
    path = os.path.join(d, "events.jsonl")
    wait = float(opts.get("wait") or 0)
    # A reader that catches up on a long log may ask for more in one answer, up to what
    # one answer may hold. A log's start is that much unless less was asked for.
    limit = min(int(opts.get("max") or 900000), MAX_SNAPSHOT)
    first = min(int(opts.get("max") or MAX_SNAPSHOT), MAX_SNAPSHOT)
    client = opts.get("client")
    deadline = time.time() + wait
    # (Its mark and its cursor, each under its own name and through no link there:
    # opened as bridge.py opens a slot's files, `opened_own`. A link under `seen` had
    # the file it names emptied at every read.)
    try:
        mark = _own(os.path.join(d, "seen"), os.O_WRONLY)
        try:
            os.ftruncate(mark, 0)
            os.utime(mark)  # (the mark is when: an empty file emptied again does not say so everywhere)
        finally:
            os.close(mark)
    except (OSError, TypeError, NotImplementedError):
        pass
    flags = []
    body = b""
    # The log starts over each time a daemon starts, and when it has grown long under a
    # daemon that lives: a reader that holds an offset into the one before (it says which
    # with --gen) begins again.
    gen = generation(d)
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
            lock = os.fdopen(_own(cursor_path, os.O_RDWR | os.O_APPEND), "a+")
        except OSError:
            lock = None
        got = False
        while lock is not None:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                got = True
                break
            except OSError:
                now = time.time()
                if now >= deadline:
                    break
                # Others are ahead in the line: tried again soon while the log is being
                # written, seldom while it is quiet.
                time.sleep(0.01 if now - look(path)[1] < FRESH_S else IDLE_NAP)
        if lock is not None and not got:
            # Others are ahead in the line and the wait is over: nothing for this one.
            sys.stdout.write('{"from":null,"o":null,"n":0,"c":"%s","alive":%s}\n' % (safe, "true" if _alive(d) else "false"))
            return
        if lock is not None:
            lock.seek(0)
            stored = lock.read().strip()
            if stored.isdigit() and not stale:
                offset = max(offset, int(stored)) if not opts.get("reset") else offset
            start = end = offset
        flags.append('"c":"%s"' % safe)
    # A log may end in half a line: a write that broke on a full disk, which the daemon
    # ends before the next line it can write. That is no news yet. Answered (with
    # nothing, and "more"), the pane asked again at once, one start of python each time,
    # for as long as the disk stayed full. `half`: the log's size when it was found so,
    # and it is read again only once it has another.
    half = None
    while True:
        size, written = look(path)
        if size < offset:
            flags.append('"rewound":true')
            offset = start = 0
        if size > offset and size != half:
            snapshot = offset == 0 and not opts.get("raw")
            if snapshot:
                lines, end = snapshot_lines(path, first)
                body = b"\n".join(lines) + (b"\n" if lines else b"")
            else:
                if wait:
                    time.sleep(BURST_S)  # a burst arrives together
                if opts.get("past") and not opts.get("raw"):
                    lines, end = snapshot_lines(path, limit, offset)
                    body = b"\n".join(lines) + (b"\n" if lines else b"")
                else:
                    with open(_reads(path), "rb") as f:
                        f.seek(offset)
                        chunk = f.read(limit)
                        # A line longer than one answer holds is read whole: cut at the limit
                        # it had no end, and the same nothing was answered for ever.
                        if b"\n" not in chunk:
                            chunk += f.readline()
                    cut = chunk.rfind(b"\n") + 1
                    body = chunk[:cut]
                    end = offset + cut
                    if cut > ANSWER_MOST:
                        body = left_out(body[:-1]) + b"\n"  # (that one line: more than an answer carries)
            if generation(d) != gen:
                # The log started over while this was on its way (between the look at
                # its number and the read): what was read may be the new log's, from a
                # place in the old one. (The log's start has a place too: where its
                # conversation begins, `begins`.) Nothing of it goes out.
                flags.append('"rewound":true')
                body = b""
                start = end = 0
                break
            if end > offset:
                if snapshot:
                    flags.append('"snapshot":true')
                if more_behind(path, end):
                    flags.append('"more":true')
                break
            half = size
        now = time.time()
        if now >= deadline:
            break
        time.sleep(nap(written, now))
    if lock is not None:
        try:
            lock.seek(0)
            lock.truncate()
            lock.write(str(end))
            lock.flush()
        except OSError:
            pass
        lock.close()
    # `n`: how many bytes follow this line. A log's start and a piece of the past are
    # shorter than `o - from` by design (what is needed live only is left out), and so is
    # the short line that stands for one too long to send: without the count the pane
    # could not tell such a body from one that was cut on its way at a line's end, and
    # took the cut one whole (transport.js `cameWhole`: the lines behind the cut were
    # missing until the pane was loaded again).
    header = '{"from":%d,"o":%d,"n":%d,"alive":%s%s}\n' % (start, end, len(body), "true" if _alive(d) else "false", "".join("," + f for f in flags))
    out = sys.stdout.buffer
    out.write(header.encode("utf-8"))
    out.write(body)
    out.flush()


if __name__ == "__main__":
    fast_tail(sys.argv[1:])

