"""builtins.py scan [--bin PROGRAM] [--version V] [--state DIR] [--fresh]

The slash commands that Claude Code's own program defines, read from the program's text:
the pane lists them under "/" beside its own and those a headless Claude Code names, and
runs one in a terminal (commands.js `openInTerminal`). The pane runs this on Claude's
machine as it runs send.py: the source in one argument (builtins.js `scan`).

Prints one JSON object and ends with 0, whatever happened:
  {"version", "binary", "commands": [{"name", "aliases", "kind", "description", "hint",
   "availability"}], "off", "marks", "left_out", "ms", "cached"}, and "reason" where it
has no commands to say. "availability": the logins Claude Code offers the command to, as
its literal says (["claude-ai", "console-profile"]: a login that has one of them); null
where the literal has no such field (every login) or it is no list of plain words.
"gated": true (and only then there) on a command whose literal has an `isEnabled` or an
`isHidden` that is a function or an expression: whether this Claude Code offers it is
not read here, and the pane promises no more of it than "may". "off": the names (and
other names) of the commands the program switches off for everybody in the literal
itself (`isEnabled:()=>!1`: 2.1.331's "version", "wellbeing", "pause-memory"), OFF at
most: no command of the list, and the program's own set of names still holds them, so
Claude Code answers each as "not available here"; the pane says nothing of a terminal
for them.
`--bin`: the program the daemon said it started (the pane hands it on); `--version`: what
that Claude Code said it is. A program that names another version is not this
conversation's: a reason, no command, nothing kept.

How it reads. Claude Code is one file of some hundred megabytes that holds its JavaScript
as text. A command is an object literal there: {type:"local-jsx",name:"config",
aliases:["settings"],description:"…",argumentHint:"…",…}; a bundled skill's is one with
no `type` (it is given to a function that makes the command): {name:$o,aliases:["ship"],
userFacingName:()=>…"ship",menuDescription:"…",description:"…",argumentHint:"…"}.
  - The file is read block by block and searched with bytes.find for the few words that
    stand in such a literal (MARKS_OF). Never decoded whole, never one regular expression
    over all of it: 0.6 s and 30 MB for 400 MB, where the first try took 250 MB of text.
  - From each mark the literal is walked: back to a "{" (the nearest first), and from
    there forward over strings, template literals, regular expressions and nested
    brackets to its "}" (`literal`). A "{" counts only where that walk comes to the mark
    as the name of one of the literal's OWN fields: a brace inside a string, a nested
    object and a neighbour's literal all fail it.
  - The fields are read at the literal's top level only (`fields`): no description of a
    neighbour, which a window of text around the mark gave.
  - A name that is no string (a variable) is the string in `userFacingName`, else the
    first of `aliases`; with neither the command is left out (`left_out` counts them).
Bounded: MARKS marks walked (and no more held), OPENERS braces tried for each, LITERAL
bytes a literal, SECONDS in all; what stands where a file is expected and is none (a
FIFO, a device) is not opened. What it found is kept beside the pane's other state
(`builtins.json`, by the program's path, size and time of change; written whole and
moved into place).
"""
import json
import os
import re
import shutil
import stat
import sys
import time

SCAN = 3  # the reading's rules and the cache's layout: what another number kept is not read
BLOCK = 8 << 20  # bytes read at a time while the marks are looked for
BACK = 12000  # how far before a mark its literal may begin
LITERAL = 48000  # how long a literal may be
MARKS = 4000  # marks walked at most
OPENERS = 64  # braces tried as a literal's beginning, the nearest first
SECONDS = 8.0  # the whole reading
MOST = 400  # commands said at most
KEPT = 4  # programs whose commands are kept
OFF = 64  # names said as switched off at most

KINDS = ("local-jsx", "local", "prompt")
# What is looked for: a command's `type`, and the fields only a command has.
# (`type:"local` is the mark of two kinds: one pass over the file fewer.)
MARKS_OF = [b'type:"local', b'type:"prompt"', b"userFacingName", b"menuDescription:", b"argumentHint:", b"aliases:["]
NAME = re.compile(r"[a-z][a-z0-9_:-]{0,48}")
LOGIN = re.compile(r"[a-z][a-z0-9-]{0,39}")  # a word of `availability`: "claude-ai", "console-profile"
LOGINS = 8  # …and how many of them a command says at most
VERSION = re.compile(rb"// Version: (\d+\.\d+\.\d+[0-9A-Za-z.+-]{0,24})")

SIGN = re.compile(rb"[{}\[\]()\"'`/,]")
DOUBLE = re.compile(rb'"(?:[^"\\\n]|\\.)*"', re.S)
SINGLE = re.compile(rb"'(?:[^'\\\n]|\\.)*'", re.S)
STRING = re.compile(rb'"(?:[^"\\\n]|\\.)*"|\'(?:[^\'\\\n]|\\.)*\'', re.S)
IN_TEMPLATE = re.compile(rb"`|\$\{|\\.", re.S)
REGEX = re.compile(rb"/(?:[^/\\\[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+/[a-z]*")
KEY = re.compile(rb"\s*(?:(?:get|set|async)\s+)?([A-Za-z_$][\w$]*)\s*([:(])")
BEFORE_REGEX = b"(,=:[!&|?{};+-*%<>~^"
WORD_BEFORE_REGEX = re.compile(rb"(?<![\w$])(?:return|typeof|case|void|throw)$")
ESCAPE = re.compile(r"\\(?:u\{([0-9a-fA-F]{1,6})\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|(\r\n|[\s\S]))")
PLAIN = {"n": "\n", "t": "\t", "r": "\r", "b": "\b", "f": "\f", "v": "\v", "0": "\0", "\n": "", "\r\n": "", "\r": ""}
HOLE = re.compile(r"\$\{[^{}`]*\}")
RETURNS = re.compile(rb"\(\)\s*(?:=>\s*|\{\s*return\b)(.*?)\}?", re.S)
# A tool's literal has some of a command's fields too: these say it is one.
OF_A_TOOL = ("registryToolId", "inputSchema", "inputJSONSchema", "mcpInfo", "isMcp")
# `isEnabled` written so that it holds for everybody (blanks taken out), and `isHidden`
# so that it holds for nobody: neither is a gate.
ALWAYS_ON = (b"()=>!0", b"()=>true", b"(){return!0}", b"(){returntrue}")
NEVER_HIDDEN = (b"!1", b"false")


def template(buf, pos, end, stack):
    """From inside a template literal: where the code goes on (behind its end, or inside
    a `${` that is open from here on), or -1 where it does not end."""
    while True:
        found = IN_TEMPLATE.search(buf, pos, end)
        if not found:
            return -1
        word = found.group()
        if word == b"`":
            return found.end()
        if word == b"${":
            stack.append(84)
            return found.end()
        pos = found.end()


def literal(buf, start, mark, end):
    """The fields of the object literal that begins at `start` (a "{"), at its top level:
    {name: (from, to, form)} with the value's bytes at [from, to) and `form` ":" or "("
    (a method, an accessor). None where this is not the literal `mark` is a field of: the
    walk from `start` does not come to `mark` as a field's name at the top level, or the
    literal does not end before `end`."""
    stack = [123]
    fields = {}
    hit = False
    pos = start + 1
    field = None

    def begins(at):
        found = KEY.match(buf, at, end)
        return (found.group(1).decode("ascii", "replace"), found.end() if found.group(2) == b":" else found.start(2), found.group(2), found.start(1)) if found else None

    def ends(at):
        if field and field[0] not in fields:
            fields[field[0]] = (field[1], at, field[2])

    field = begins(pos)
    hit = bool(field) and field[3] == mark
    while True:
        found = SIGN.search(buf, pos, end)
        if not found:
            return None
        at = found.start()
        if not hit and at > mark:
            return None
        sign = buf[at]
        if sign == 34 or sign == 39:
            whole = (DOUBLE if sign == 34 else SINGLE).match(buf, at, end)
            if not whole:
                return None
            pos = whole.end()
        elif sign == 96:
            pos = template(buf, at + 1, end, stack)
            if pos < 0:
                return None
        elif sign in (123, 91, 40):
            stack.append(sign)
            pos = at + 1
        elif sign in (125, 93, 41):
            opened = stack.pop()
            if sign == 125 and opened == 84:
                pos = template(buf, at + 1, end, stack)
                if pos < 0:
                    return None
                continue
            if opened != {125: 123, 93: 91, 41: 40}[sign]:
                return None
            if not stack:
                ends(at)
                return fields if hit else None
            pos = at + 1
        elif sign == 44:
            pos = at + 1
            if len(stack) == 1:
                ends(at)
                field = begins(pos)
                if field and field[3] == mark:
                    hit = True
        else:
            pos = at + 1
            nxt = buf[at + 1 : at + 2]
            if nxt == b"/":
                line = buf.find(b"\n", at, end)
                pos = end if line < 0 else line + 1
                continue
            if nxt == b"*":
                over = buf.find(b"*/", at + 2, end)
                if over < 0:
                    return None
                pos = over + 2
                continue
            before = at - 1
            while before > start and buf[before] in b" \t\r\n":
                before -= 1
            if buf[before] in BEFORE_REGEX or WORD_BEFORE_REGEX.search(buf, max(start, before - 6), before + 1):
                whole = REGEX.match(buf, at, end)
                if whole:
                    pos = whole.end()


def unescaped(text):
    """A JavaScript string's inside, as the string it is."""

    def one(found):
        braced, four, two, other = found.groups()
        if braced or four or two:
            code = int(braced or four or two, 16)
            return chr(code) if code < 0x110000 else "\ufffd"
        return PLAIN.get(other, other)

    out = ESCAPE.sub(one, text)
    # (Two halves written apart, "\ud83d\ude00", are one character.)
    return out.encode("utf-16", "surrogatepass").decode("utf-16", "replace") if re.search("[\ud800-\udfff]", out) else out


def said(value):
    """What a field's value says where it is a string: one in quotes, or a template
    (each `${…}` in it an ellipsis). None for anything else: a variable, a function."""
    value = value.strip()
    if len(value) < 2:
        return None
    if value[:1] in (b'"', b"'") and STRING.fullmatch(value):
        return unescaped(value[1:-1].decode("utf-8", "replace"))
    if value[:1] == b"`" and value[-1:] == b"`":
        inside = HOLE.sub("\u2026", value[1:-1].decode("utf-8", "replace"))
        return None if "${" in inside or "`" in inside.replace("\\`", "") else unescaped(inside)
    # (Strings joined with "+": a long description written in two halves.)
    if value[:1] in (b'"', b"'") and not STRING.sub(b"", value).replace(b"+", b"").strip():
        return "".join(strings(value))
    return None


def returned(value):
    """What a field written as a function of one `return` says: `get description(){return
    "…"}` its string, `(){return x()?"a":"b"}` the last of them (what holds where the
    condition does not). None for a longer body, and for one with no string."""
    found = RETURNS.fullmatch(value.strip())
    if not found or b";" in STRING.sub(b"", found.group(1)):
        return None
    whole = found.group(1).strip()
    last = None
    for last in STRING.finditer(whole):
        pass
    # (The whole of what is returned, or a condition's last branch: never a piece of a
    # text put together, `"["+levels+"]"`.)
    if last is None or last.end() != len(whole) or whole[: last.start()].strip()[-1:] not in (b"", b":"):
        return None
    return unescaped(last.group()[1:-1].decode("utf-8", "replace"))


def strings(value):
    """Every string in quotes that stands in a value, in order."""
    return [unescaped(found.group()[1:-1].decode("utf-8", "replace")) for found in STRING.finditer(value)]


def named(text):
    return isinstance(text, str) and NAME.fullmatch(text) is not None


def offered(value):
    """`availability:["claude-ai","console"]` as the list it is, None for anything else
    (a variable, a condition, more words than LOGINS, a word that is none): the pane
    refuses a command only by what it can read here."""
    value = value.strip()
    if value[:1] != b"[" or value[-1:] != b"]" or STRING.sub(b"", value[1:-1]).replace(b",", b"").strip():
        return None
    words = strings(value[1:-1])
    return words if len(words) <= LOGINS and all(LOGIN.fullmatch(word) for word in words) else None


def command(buf, fields):
    """The command a literal's fields are, None where they are none, "unnamed" where
    they are one whose name stands nowhere as a string, or {"off": [its names]} where
    they are one the literal switches off for everybody."""
    value = lambda key: buf[fields[key][0] : fields[key][1]] if key in fields else b""
    kind = said(value("type")) if fields.get("type", (0, 0, b"("))[2] == b":" else None
    kind = kind if kind in KINDS else ""
    told = [key for key in ("userFacingName", "menuDescription", "argumentHint", "aliases") if key in fields]
    if "name" not in fields or not (kind or (told and "description" in fields)):
        return None
    if any(key in fields for key in OF_A_TOOL):
        return None
    # (Hidden for everybody, said in the literal itself: no row, and nothing said.)
    if value("isHidden").strip() in (b"!0", b"true"):
        return None
    # (Off for everybody, said there too: no row, and its names are said as off.)
    off = value("isEnabled").replace(b" ", b"") in (b"()=>!1", b"()=>false")
    # (A field written as a function says its one `return`: `returned`.)
    plain = lambda key: ((said(value(key)) or returned(value(key))) if fields.get(key, (0, 0, b"("))[2] == b":" else returned(value(key))) or ""
    description = plain("menuDescription") or plain("description")
    # (With no `type`, what says nothing of itself in words is no command: a schema, a
    # tool whose description is a function.)
    if not kind and not description:
        return None
    name = said(value("name")) if fields["name"][2] == b":" else None
    facing = [text for text in strings(value("userFacingName")) if named(text)]
    aliases = [text for text in strings(value("aliases")) if named(text)] if value("aliases").strip()[:1] == b"[" else []
    if not named(name):
        if name is not None:
            return None  # (a name in quotes that no command has: "Bash", "my server")
        name = facing[-1] if facing else aliases[0] if aliases else None
        if name is None:
            return None if off else "unnamed"
    others = []
    for other in facing + aliases:
        if other != name and other not in others:
            others.append(other)
    if off:
        return {"off": [name] + others[:8]}
    gated = ("isEnabled" in fields and value("isEnabled").replace(b" ", b"") not in ALWAYS_ON) or ("isHidden" in fields and value("isHidden").strip() not in NEVER_HIDDEN)
    availability = offered(value("availability")) if fields.get("availability", (0, 0, b"("))[2] == b":" else None
    one = {"name": name, "aliases": others[:8], "kind": kind, "description": " ".join(description.split())[:400], "hint": " ".join(plain("argumentHint").split())[:160], "availability": availability}
    if gated:
        one["gated"] = True
    return one


def marks(fd, size, until):
    """Where the first marks stand in the file, in order, the version it says of itself,
    and whether the search ran out of its time. One mark more than are walked, so that
    the reading can say there were more, and no further: a file that is all marks (18 MB
    of "aliases:[") was two million places held, 200 MB."""
    found = []
    version = None
    keep = max(len(mark) for mark in MARKS_OF) + 32
    most = MARKS + 1
    at = 0
    tail = b""
    while at < size and len(found) < most:
        if time.time() >= until:
            return found, version, True
        block = tail + os.pread(fd, BLOCK, at)
        base = at - len(tail)
        here = []
        for mark in MARKS_OF:
            pos = block.find(mark)
            held = 0
            # (The first `most` of each kind hold the first `most` of all of them.)
            while pos >= 0 and held < most:
                # (One in the overlap was found with the block before.)
                if pos + len(mark) > len(tail) or not tail:
                    here.append(base + pos)
                    held += 1
                pos = block.find(mark, pos + 1)
        found += sorted(set(here))[: most - len(found)]
        if version is None:
            said_so = VERSION.search(block)
            # (Not one that ends where the block ends while the file goes on: its digits
            # may go on too, and "2.1.3" of a 2.1.331 is another version at every asking.
            # The overlap holds its line: it is read whole with the next block.)
            if said_so and said_so.end() == len(block) and at + BLOCK < size:
                said_so = None
            version = said_so.group(1).decode("ascii", "replace") if said_so else None
        at += BLOCK
        tail = block[-keep:]
    return found, version, False


def regular(path):
    """The file at `path`, opened to read. Only a file: a FIFO's open waits for somebody
    to write to it and its read for what he writes (the helper stood there until the
    pane ended it, at each asking), a device has no end. Looked at before it is opened
    (opening some devices does something), opened without waiting, and looked at again."""
    if not stat.S_ISREG(os.stat(path).st_mode):
        raise OSError(0, "it is not a file")
    fd = os.open(path, os.O_RDONLY | getattr(os, "O_NONBLOCK", 0))
    try:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise OSError(0, "it is not a file")
    except BaseException:
        os.close(fd)
        raise
    return fd


def read(path, until=None):
    """The commands in the program at `path`: {"commands", "off", "marks", "left_out",
    "version"}, with "reason" where something kept it from reading all of it."""
    until = time.time() + SECONDS if until is None else until
    fd = regular(path)
    try:
        size = os.fstat(fd).st_size
        where, version, cut = marks(fd, size, until)
        by_name = {}
        off = []
        seen = set()
        left = 0
        walked = 0
        reason = None
        for mark in where:
            if walked >= MARKS:
                reason = "more than %d marks: the rest was not read" % MARKS
                break
            if time.time() >= until:
                reason = "the reading took too long: the rest was not read"
                break
            walked += 1
            base = max(0, mark - BACK)
            buf = os.pread(fd, BACK + LITERAL, base)
            at = mark - base
            brace = at
            for _ in range(OPENERS):
                brace = buf.rfind(b"{", 0, brace)
                if brace < 0:
                    break
                # (Only where a literal can begin: behind "=", "(", ",", "[", ":", an
                # operator or `return`. A brace in a sentence, a function's body, a
                # template's "${" are none: "an open { brace, a \" quote" in a description
                # before the mark read as a literal that began in the middle of it.)
                before = brace - 1
                while before >= 0 and buf[before] in b" \t\r\n":
                    before -= 1
                if before >= 0 and buf[before] not in b"=(,[:?|&" and not buf[max(0, before - 5) : before + 1].endswith(b"return"):
                    continue
                fields = literal(buf, brace, at, min(len(buf), brace + LITERAL))
                if fields is None:
                    continue
                if base + brace in seen:
                    break
                seen.add(base + brace)
                one = command(buf, fields)
                if one == "unnamed":
                    left += 1
                elif one and "off" in one:
                    off += [name for name in one["off"] if name not in off][: 4 * OFF - len(off)]
                elif one:
                    had = by_name.get(one["name"])
                    if had is None:
                        by_name[one["name"]] = one
                    else:
                        # (One command written twice: for the terminal and without one.)
                        for key in ("description", "hint", "kind"):
                            had[key] = had[key] or one[key]
                        had["aliases"] = (had["aliases"] + [a for a in one["aliases"] if a not in had["aliases"]])[:8]
                        # (Gated in either literal: no more than "may" is promised.)
                        if one.get("gated"):
                            had["gated"] = True
                        # (Offered as either literal says: the one that names logins
                        # where the other names none, a login that either names.)
                        if had["availability"] is None or one["availability"] is None:
                            had["availability"] = one["availability"] if had["availability"] is None else had["availability"]
                        else:
                            # (One word more than a command says is kept, and no further: see below.)
                            had["availability"] = (had["availability"] + [w for w in one["availability"] if w not in had["availability"]])[: LOGINS + 1]
                break
        if cut and not reason:
            # (Not "no command table": that is said of a wrapper script, read to its end.)
            reason = "the reading took too long: the rest was not read"
        commands = [by_name[name] for name in sorted(by_name)][:MOST]
        for each in commands:
            # Two lists of one command that are more words together than a command says:
            # nothing is said, as of one list that long (see offered). Cut to the first
            # LOGINS, a login that only a later word names was refused by the pane.
            if each["availability"] is not None and len(each["availability"]) > LOGINS:
                each["availability"] = None
        # (Not a name another literal of the program gives as a command that is on.)
        on = {name for each in commands for name in [each["name"]] + each["aliases"]}
        out = {"commands": commands, "off": sorted(name for name in off if name not in on)[:OFF], "marks": walked, "left_out": left, "version": version}
        if reason or not commands:
            out["reason"] = reason or ("no command found in %s" % path if where else "no command table in %s (%d bytes)" % (path, size))
        return out
    finally:
        os.close(fd)


def program(given=None, version=None):
    """The program this conversation runs: the one named (a bare name as the PATH has
    it, which is how the daemon's start finds it), else `claude` as the shell finds it
    (as bridge.py `find_claude`), its links followed. Where another version is asked
    for and stands beside it under that name (the installer keeps each version as a
    file named for it, and `claude` is a link to the newest), that one: the link moves
    on with an update, a running conversation does not."""
    path = (shutil.which(given) or given) if given else shutil.which("claude")
    for guess in ("~/.local/bin/claude", "~/.claude/local/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude"):
        if path:
            break
        guess = os.path.expanduser(guess)
        path = guess if os.path.exists(guess) else None
    if not path:
        return None
    path = os.path.realpath(path)
    if version and re.fullmatch(r"\d+\.\d+\.\d+[0-9A-Za-z.+-]*", version) and re.fullmatch(r"\d+\.\d+\.\d+.*", os.path.basename(path)):
        beside = os.path.join(os.path.dirname(path), version)
        if os.path.isfile(beside):
            path = beside
    return path


def state_folder(given=None):
    return given or os.path.join(os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"), "my-claude")


def kept(folder, path, stamp):
    """What was read of this very program before, or None."""
    try:
        with os.fdopen(regular(os.path.join(folder, "builtins.json")), "rb") as f:
            all_ = json.loads(f.read(4 << 20).decode("utf-8"))
        had = all_["programs"][path] if all_.get("scan") == SCAN else None
        return had["found"] if had and had["stamp"] == stamp and isinstance(had["found"].get("commands"), list) else None
    except Exception:
        return None


def keep(folder, path, stamp, found):
    """Kept for the next asking: written beside its place as a new file of the person's
    own, and moved there whole. Never a reason to fail."""
    try:
        if not os.path.isdir(folder):
            return
        place = os.path.join(folder, "builtins.json")
        try:
            with os.fdopen(regular(place), "rb") as f:
                all_ = json.loads(f.read(4 << 20).decode("utf-8"))
            programs = all_["programs"] if all_.get("scan") == SCAN and isinstance(all_.get("programs"), dict) else {}
        except Exception:
            programs = {}
        programs[path] = {"stamp": stamp, "found": found, "at": time.time()}
        newest = sorted(programs, key=lambda p: programs[p].get("at", 0) if isinstance(programs[p], dict) else 0)[-KEPT:]
        beside = "%s.tmp%d" % (place, os.getpid())
        try:
            os.unlink(beside)
        except OSError:
            pass
        fd = os.open(beside, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), 0o600)
        try:
            with os.fdopen(fd, "wb") as f:
                f.write(json.dumps({"scan": SCAN, "programs": {p: programs[p] for p in newest}}).encode("utf-8"))
            os.replace(beside, place)
        except Exception:
            try:
                os.unlink(beside)
            except OSError:
                pass
    except Exception:
        pass


def scan(args):
    began = time.time()
    flag = lambda name: args[args.index(name) + 1] if name in args and args.index(name) + 1 < len(args) else None
    path = program(flag("--bin"), flag("--version"))
    if not path:
        return {"commands": [], "reason": "claude was not found"}
    try:
        about = os.stat(path)
    except OSError as e:
        return {"commands": [], "binary": path, "reason": "%s could not be read: %s" % (path, e.strerror or e)}
    if not stat.S_ISREG(about.st_mode):
        return {"commands": [], "binary": path, "reason": "%s is not a file" % path}
    stamp = [about.st_size, about.st_mtime_ns]
    folder = state_folder(flag("--state"))
    found = None if "--fresh" in args else kept(folder, path, stamp)
    cached = found is not None
    if not cached:
        try:
            found = read(path, began + SECONDS)
        except Exception as e:
            return {"commands": [], "binary": path, "reason": "%s could not be read: %s" % (path, getattr(e, "strerror", None) or e)}
    # Which program is `claude` was decided twice (the daemon: its login shell's PATH;
    # here: herdr-core's, then four places), and with two installs the list of one was
    # answered for a conversation that runs the other. Whatever led here: a program
    # that names another version than this conversation's Claude Code said is not its
    # program. (One that names none is read as it is: nothing says it is another.)
    asked, said = flag("--version"), found.get("version")
    if asked and isinstance(said, str) and re.fullmatch(r"\d+\.\d+\.\d+[0-9A-Za-z.+-]*", asked) and said != asked:
        return {"commands": [], "binary": path, "version": said, "reason": "%s is Claude Code %s, and this conversation runs %s" % (path, said, asked)}
    if not cached and found["commands"] and not found.get("reason"):
        keep(folder, path, stamp, found)
    return dict(found, binary=path, cached=cached, ms=int((time.time() - began) * 1000))


def main(argv):
    try:
        out = scan(argv[1:]) if argv[:1] == ["scan"] else {"commands": [], "reason": "usage: builtins.py scan [--bin PATH] [--version V]"}
    except Exception as e:  # (whatever it is: the pane's list goes without these)
        out = {"commands": [], "reason": "the commands could not be read: %r" % (e,)}
    sys.stdout.write(json.dumps(out) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
