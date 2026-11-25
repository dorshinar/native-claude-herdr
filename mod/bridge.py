#!/usr/bin/env python3
"""my-claude bridge: keeps a headless Claude Code session alive for the Herdr mod.

Runs on the machine where Claude works. One daemon per pane ("slot"). The daemon runs
`claude -p` with stream-json in both directions (the host protocol Claude Desktop speaks),
appends everything Claude says to an append-only log, and takes commands on a unix socket.
The mod never holds a connection: it calls this file's short commands through `exec`.

  ensure <slot> --cwd DIR [...]     the daemon's state; where none runs, how to start one
                                    (`start.argv`), or with --spawn start it
  tail <slot> <offset> [--wait S]   new log bytes from <offset>; blocks until there are some
  send <slot> <base64 json|@file>   one command for the daemon (user message, control, ...)
  status <slot> | stop <slot> | handed <slot> | list
  sessions --cwd DIR                resumable sessions of a folder
  prompts --cwd DIR                 prompts typed before in a folder (for the up arrow)
  files --cwd DIR --query Q         file search for @ mentions (fallback)
  plugins --cwd DIR | notes | stats | todos --session ID
                                    what Claude Code keeps here: plugins, release notes, activity, tasks
  steps --session ID --agent ID [--before PLACE] [--limit N]
                                    what an agent of a conversation did, a page at a time

Python 3.8+, standard library only.
"""
import os
import sys
import time

VERSION = 2
STATE = os.path.join(os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"), "my-claude")

import base64
import errno
import fcntl
import heapq
import io
import json
import re
import select
import signal
import stat
import threading
import traceback


class Later:
    """A module of python's own that is imported when something of it is first used, and
    is itself what stands under its name from then on. The pane runs a short command at
    every look (`status`, `ensure`, a sheet's question), and each one pays for loading
    this file: six modules that such a command never touches were half of that (23 ms
    of 44 on the machine this was measured on; a `status` took 71 ms and takes 46). A
    daemon uses them all, once."""

    def __init__(self, name):
        self.__dict__["named"] = name

    def module(self):
        found = globals()[self.named] = __import__(self.named)
        return found

    def __getattr__(self, name):
        return getattr(self.module(), name)

    # (What is put in place of one of its functions, as a test does, is put on the module.)
    def __setattr__(self, name, value):
        setattr(self.module(), name, value)

    def __delattr__(self, name):
        delattr(self.module(), name)


calendar, hashlib, mimetypes, shutil, socket, subprocess = (Later(name) for name in ("calendar", "hashlib", "mimetypes", "shutil", "socket", "subprocess"))
BIG = 60000  # longer strings in the log are cut (tool output, file contents)
WORDS = 500000  # …but what the person or Claude wrote in a message only past this (see Said)
DELTA_MS = 35  # stream deltas are merged for this long before they are written
IDLE_REAP_S = 30 * 60  # nobody read the log for this long and Claude is idle: stop
OLD_SLOT_S = 10 * 24 * 3600  # a slot nobody used for this long loses its log (not its session)
OLD_UPLOAD_S = 7 * 24 * 3600
DETACHED_REAP_S = 5 * 60  # the same, after the pane said it closed
FORGOTTEN_S = 24 * 3600  # nobody read the log for a day: stop whatever it is doing
FROZEN_S = 20  # a daemon looks at the clock every second: this long between two looks, and it did not run
WAKE_LATE_S = 10 * 60  # a wake-up that has not come this long after the time it was set for is not coming
# How long Claude Code keeps a schedule that comes again and again, where the answer
# that made it names no age of its own: 7 days (604800000), in 2.1.328 and in 2.1.330
# alike (there an absent `maxAgeMs` is that number: `let{maxAgeMs:s=B}=e`). 2.1.330
# names the age of every such job in its answer (30 days, 2592000000, where nobody set
# another), so an answer that names none is one 2.1.328 wrote. See schedule_age.
SCHEDULE_AGE_S = 7 * 24 * 3600
# …and how long one is held here whose age is not known or is none: "never" (an age of
# 0), and a job first heard of in a list, which names no age (2.1.330's 30 days).
SCHEDULE_HELD_S = 30 * 24 * 3600
# …and no age that is named holds longer than this, a year (365 days): an age of 1e18
# held the daemon that knew of the schedule for ever, as "never" would.
SCHEDULE_MOST_S = 365 * 24 * 3600


def now_ms():
    return int(time.time() * 1000)


def slot_named(name):
    return bool(re.fullmatch(r"[a-z0-9_-]{1,28}", name))


def slot_dir(slot):
    if not slot_named(slot):
        raise SystemExit("bad slot name")
    return os.path.join(STATE, "slots", slot)


def private_folder(path):
    """Makes a folder only its owner can enter: logs, uploads and pictures are the
    person's conversations."""
    try:
        os.makedirs(path, mode=0o700, exist_ok=True)
        # (The folder itself, never one a link in its place names: by its name, a
        # planted `uploads` link took any folder of the person's to 0700.)
        fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_DIRECTORY", 0))
        try:
            os.fchmod(fd, 0o700)
        finally:
            os.close(fd)
    except OSError:
        pass
    return path


def opened_read(path, how="rb", linked=False):
    """A file opened to be read, one of a slot's own where nothing more is said
    (`linked`: wherever its name leads; a file of another's folder may be a link).
    Never what is no file, and never waiting for one: a pipe under a slot's name
    (`mkfifo`) made whoever opened it wait for its other end, `ensure` and the
    daemon's start for ever. OSError says so.
    A session's file and what a project's folder holds are opened here too
    (`linked`): Claude's tools write in both places, and a pipe under a
    conversation's name held a start, a resume, the list of conversations."""
    fd = os.open(path, os.O_RDONLY | getattr(os, "O_NONBLOCK", 0) | (0 if linked else getattr(os, "O_NOFOLLOW", 0)))
    try:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise OSError(errno.EINVAL, "not a file", path)
        return os.fdopen(fd, how) if "b" in how else os.fdopen(fd, how, encoding="utf-8")
    except BaseException:
        os.close(fd)
        raise


def read_json(path, default=None):
    try:
        with opened_read(path, "r", linked=True) as f:
            return json.load(f)
    except Exception:
        return default


def under(value, *names):
    """What a value read from another program's file holds under these names, each inside
    the one before; None where one on the way is no object. Claude Code's own files are
    read by what they should hold: one that is JSON and no object (a list, a word: a
    damaged file), or holds such a thing where an object should be, raised in whoever
    asked, a daemon's start among them (the look at the folder's trust)."""
    for name in names:
        value = value.get(name) if isinstance(value, dict) else None
    return value


TRACE_FRAMES = 12  # of where something was raised, so many frames are said, the last ones (see raised_at)
CONTROLS = re.compile("[\x00-\x08\x0b-\x1f\x7f-\x9f]")  # every control character but a tab and a line's end


def printable(text):
    """A text as it may be written to a terminal: each control character in it by its
    number (`\\x1b`), a tab and a line's end as they are. What a file or another
    program said is in it, and a terminal obeys an escape (its title, its colours, a
    line written over)."""
    return CONTROLS.sub(lambda found: "\\x%02x" % ord(found.group()), text)


def raised_at(e):
    """Where something was raised, as python says it, for a terminal: what a guard
    says of what it caught (`%r`) names the kind and no place, and the place is what
    a defect of the reader's own is found by. The last frames only: a value nested
    deep raises a thousand frames down. What was raised says its message in words of
    a file's (python writes them as they are, where `%r` beside it does not): no
    control character of them reaches the terminal (see printable)."""
    try:
        return printable("".join(traceback.format_exception(type(e), e, e.__traceback__, limit=-TRACE_FRAMES, chain=False)))
    except Exception:
        return ""


def passed_over(what, e):
    """A word on what one of the pane's short commands left out of its answer because
    reading it raised, and where it was raised: for whoever runs the command by hand.
    (The pane reads a command's answer, and what else it wrote only where it failed.)
    So that a defect of the reader's own is not swallowed with the file that showed it."""
    try:
        sys.stderr.write("my-claude: %s was passed over: %r\n%s" % (what, e, raised_at(e)))
    except Exception:
        pass


def opened_new(path, how="w"):
    """A file of the helper's own, opened to be written from nothing, for the person
    alone to read (`how`: "w" for text, "wb" for bytes). What stands under the name
    goes first, and the file is made there or not at all: a temporary file's name can
    be told beforehand, and opened with "w" a link planted under it was followed, so
    the helper's words were written over whatever file of the person's the link
    named. Every temporary under the state folder is opened here (the state file and
    the log's number: write_json, Log.next_gen; what is kept in the cache, the list of
    a folder's files and the fetched release notes among it: cache_write)."""
    try:
        os.unlink(path)
    except FileNotFoundError:
        pass
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), 0o600)
    try:
        return os.fdopen(fd, how) if "b" in how else os.fdopen(fd, how, encoding="utf-8")
    except BaseException:
        os.close(fd)
        raise


class NotOwn(OSError):
    """A file of a slot's own could not be opened to be written: what stands under its
    name is not the slot's own file. Said in the words of the one rule (see no_link)."""


class Linked(NotOwn):
    """…a link stands under its name, or what stands there is a second name of another
    file."""


class NoFile(NotOwn):
    """…a folder stands under its name, or a pipe, or whatever else is no file."""


def own_fd(path, how):
    """opened_own's file, as a descriptor: nothing of it is emptied, written or changed
    before the file that was opened is known to be one of its own."""
    flags = (os.O_RDWR if "+" in how else os.O_WRONLY) | os.O_CREAT | (os.O_APPEND if "a" in how else 0)
    try:
        # (Not waiting: a pipe under the name is opened only once somebody reads it.)
        fd = os.open(path, flags | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0), 0o600)
    except OSError as e:
        if os.path.islink(path):
            raise Linked(NO_LINK % path) from None
        if isinstance(e, IsADirectoryError) or e.errno == errno.ENXIO:
            raise NoFile(no_file(path)) from None  # (a folder; a pipe nobody reads)
        raise
    try:
        found = os.fstat(fd)
        if not stat.S_ISREG(found.st_mode):
            raise NoFile(no_file(path, found.st_mode))
        if found.st_nlink > 1:
            raise Linked(NO_SECOND % path)
        if "a" not in how:
            os.ftruncate(fd, 0)
    except BaseException:
        os.close(fd)
        raise
    return fd


def opened_own(path, how, buffering=-1):
    """A file of a slot's own (its lock, its log, its pid), opened to be written under
    its name, for the person alone to read, and never through a link in its place
    (`how` as `open` takes it: "w", "a", "wb"…). Opened by `open`, a link there was
    followed: the file `events.jsonl` named was emptied at every daemon's start,
    written with the log and taken to 0600 (linked to a shell's rc file: Claude's
    words in a file that is sourced); `pid` likewise; the lock and the helper's log
    were written through. Nor a file that has another name besides (a hard link:
    `O_NOFOLLOW` opens it like any file, and the same happened to it): nothing here
    gives a file of a slot's a second name (each is made under its name, or put in
    its place by a rename), so one that has two is somebody else's file. It is
    emptied only once it is known to be the slot's own, and whether it is to be
    emptied or added to. Linked says so, in the words of the one rule (see no_link);
    tail.py opens its two files the same way."""
    fd = own_fd(path, how)
    try:
        return os.fdopen(fd, how, buffering)
    except BaseException:
        os.close(fd)
        raise


def write_json(path, value):
    # A name of its own for each writer: two threads of a daemon save its state at the
    # same moment, and with one name between them the file came out as both.
    tmp = "%s.%d.%d.tmp" % (path, os.getpid(), threading.get_ident())
    with opened_new(tmp) as f:
        json.dump(value, f)
    os.replace(tmp, path)


def alive(pid):
    if not pid:
        return False
    try:
        os.kill(int(pid), 0)
        return True
    except Exception:
        return False


def project_slug(cwd):
    return re.sub(r"[^A-Za-z0-9]", "-", cwd)


def claude_keeps(env, *path):
    """Where Claude Code keeps one of its files: the conversations of each project, its
    history, plugins, tasks, its own record of the person and of each folder. `env` is
    the environment that Claude Code runs in, which is not this process's own: the
    person's shell or a pane's options may name another folder (CLAUDE_CONFIG_DIR). A
    daemon that looked where its own environment said found no conversation to pick up
    when it started, and never one whose log could start over. Whatever reads a file of
    Claude Code's asks here. No `env`: this process's own, for a short command that was
    told of no conversation (see slot_env)."""
    named = (env or os.environ).get("CLAUDE_CONFIG_DIR")
    if path == (".claude.json",) and not named:
        return os.path.expanduser("~/.claude.json")  # its own record lies beside the usual folder, not in it
    return os.path.join(named or os.path.expanduser("~/.claude"), *path)


def slot_env(slot, env=None):
    """`env` (this process's own when none is given) as far as it says where the Claude
    Code of a slot's conversation keeps its files: the pane runs short commands for a
    conversation (its folder's sessions, the prompts typed before, plugins, tasks), and
    those start with herdr-core's environment, as a daemon does. The slot's daemon wrote
    where that is into the slot's state; of a slot from before it did, the pane's options
    say it. Told of no slot, or of one that never ran, a command reads its own."""
    env = dict(os.environ if env is None else env)
    if isinstance(slot, str) and slot_named(slot):
        meta = read_json(os.path.join(STATE, "slots", slot, "meta.json"), None)
        if isinstance(meta, dict):
            opts = meta.get("opts") if isinstance(meta.get("opts"), dict) else {}
            asked = opts.get("env") if isinstance(opts.get("env"), dict) else {}
            named = meta["config_dir"] if "config_dir" in meta else asked.get("CLAUDE_CONFIG_DIR") or env.get("CLAUDE_CONFIG_DIR")
            if named:
                env["CLAUDE_CONFIG_DIR"] = str(named)
            else:
                env.pop("CLAUDE_CONFIG_DIR", None)
    return env


def projects_root(env=None):
    return claude_keeps(env, "projects")


def find_transcript(session_id, cwd=None, env=None):
    # An id is plain letters, digits, "_" and "-", the first a letter or a digit
    # (`session_named`): nothing that could name another folder, or an option.
    if not session_id or not session_named(str(session_id)):
        return None
    root = projects_root(env)
    if cwd:
        path = os.path.join(root, project_slug(cwd), session_id + ".jsonl")
        if os.path.exists(path):
            return path
    try:
        for name in os.listdir(root):
            path = os.path.join(root, name, session_id + ".jsonl")
            if os.path.exists(path):
                return path
    except OSError:
        pass
    return None


def is_private(request):
    """Whether a request only reads something for the pane to show. Its answer stays out
    of the log: settings and MCP configs hold tokens, some answers are megabytes, and the
    log is kept on disk, sent whole to the pane's computer and read by every reducer
    (which took a sandbox answer's `mode` for the permission mode)."""
    sub = str((request or {}).get("subtype") or "")
    return sub.startswith("get_") or sub in ("mcp_status", "list_permission_rules", "side_question",
                                              "export_conversation", "file_suggestions", "read_file",
                                              "list_directory", "reload_plugins")


def config_file(env=None):
    return claude_keeps(env, ".claude.json")


def home_folder():
    return os.path.realpath(os.path.expanduser("~"))


def above_home(path):
    """Whether a folder is the home folder or holds it. Trust is never kept for such a
    folder and never read from one: it would cover every folder below, for good. (Claude
    Code keeps the home folder's trust for one session; a fresh clone under it asks.)"""
    home = home_folder()
    return path == home or home.startswith(path.rstrip("/") + "/")


def repo_root(at):
    """The nearest folder, from `at` upwards, that holds a .git: a repository's root, or
    the root of one of its linked worktrees. None outside a repository."""
    while True:
        if os.path.lexists(os.path.join(at, ".git")):
            return at
        up = os.path.dirname(at)
        if up == at:
            return None
        at = up


def main_repo(root):
    """For the root of a linked worktree, the root of the repository it belongs to: Claude
    Code keeps one record of trust for both. `root` itself for anything else. The link is
    believed only when it holds from both ends (the repository names this folder back),
    or any folder could call itself a worktree of a trusted repository.
    Each of the three is read only where it is a file (opened_read; wherever its name
    leads: a `.git` may be a link): a pipe under `.git`, in the folder or in one
    above it (an unpacked archive can hold one), made the look at the folder's
    trust wait for ever, and a pane in that folder stood at its start with no
    question and no word."""
    try:
        with opened_read(os.path.join(root, ".git"), "r", linked=True) as f:
            first = f.read(4096).strip()
        if not first.startswith("gitdir:"):
            return root
        link = os.path.normpath(os.path.join(root, first[7:].strip()))
        with opened_read(os.path.join(link, "commondir"), "r", linked=True) as f:
            common = os.path.normpath(os.path.join(link, f.read(4096).strip()))
        if os.path.dirname(link) != os.path.join(common, "worktrees"):
            return root
        with opened_read(os.path.join(link, "gitdir"), "r", linked=True) as f:
            back = os.path.normpath(os.path.join(link, f.read(4096).strip()))
        if os.path.realpath(back) != os.path.join(os.path.realpath(root), ".git"):
            return root
        return os.path.realpath(os.path.dirname(common) if os.path.basename(common) == ".git" else common)
    except (OSError, UnicodeDecodeError):
        return root


def trust_keys(cwd):
    """The folders whose trust covers `cwd`, nearest first, as Claude Code reads its own
    record: the folder and those above it up to its repository's root (and the repository
    a linked worktree belongs to); outside a repository, every folder above it. A
    repository does not inherit from what is around it. Never the home folder or one
    that holds it."""
    at = os.path.realpath(cwd)
    root = repo_root(at)
    keys = []
    while not above_home(at):
        keys.append(at)
        up = os.path.dirname(at)
        if at == root or up == at:
            break
        at = up
    if keys and root:
        main = main_repo(root)
        if main not in keys and not above_home(main):
            keys.append(main)
    return keys


def trust_key(cwd):
    """The folder under whose name Claude Code records the trust of `cwd`: its repository's
    root (for a linked worktree, the repository it belongs to), or outside a repository
    the folder itself."""
    at = os.path.realpath(cwd)
    root = repo_root(at)
    return main_repo(root) if root else at


def trusted_by(cwd, env=None, held=None):
    """Who said that this folder may be worked in. A terminal asks once per folder before
    Claude Code reads the project's settings and hooks and may run them; a
    headless session reads them unasked, so the daemon asks. "claude": Claude Code's own
    record of the answers has it. A folder's path: the person said yes to that folder at
    the pane's question (it is in the pane's list, or `held` by a daemon for its own life
    because it could not be kept: the home folder). None: nobody did."""
    at = os.path.realpath(cwd)
    keys = trust_keys(at)
    projects = under(read_json(config_file(env)), "projects")
    if any(under(projects, key, "hasTrustDialogAccepted") for key in keys):
        return "claude"
    if held and held == at:
        return held
    # The pane's list counts where Claude Code takes the daemon's word, which it does for
    # a folder recorded under the same name as this one: a repository's root and what is
    # on the way down to here, or this very folder outside a repository. Told of a plain
    # folder above, it records nothing and leaves the project's servers and plugins off
    # at every start, without a word: there the person is asked for this folder.
    mine = read_json(os.path.join(STATE, "trusted.json"), [])
    mine = mine if isinstance(mine, list) else []
    name = trust_key(at)
    return next((key for key in keys if key in mine and trust_key(key) == name), None)


def folder_trusted(cwd, env=None, held=None):
    return trusted_by(cwd, env, held) is not None


def repository_of(cwd):
    """The root of the repository a folder is inside, when that is another folder and one
    whose trust can be kept: what a trust question should name, since a yes covers the
    whole repository (as Claude Code's own question does). None otherwise."""
    at = os.path.realpath(cwd)
    root = repo_root(at)
    main = main_repo(root) if root else None
    return main if main and main != at and not above_home(main) and not above_home(at) else None


def trust_folder(cwd):
    """Keeps the person's yes for a folder, and says whether it did: the home folder's, or
    that of a folder holding it, is not kept (see above_home)."""
    at = os.path.realpath(cwd)
    if above_home(at):
        return False
    path = os.path.join(STATE, "trusted.json")
    mine = read_json(path, [])
    mine = mine if isinstance(mine, list) else []
    if at not in mine:
        write_json(path, mine + [at])
    return True


def auto_is_default(env=None):
    """Whether a terminal session of this person starts in auto mode when nothing says
    otherwise. Claude Code does that for accounts it offers auto mode to, tells them once,
    and notes that it told them; a headless session starts in "ask" all the same. `env` is
    the environment Claude Code runs in: it may name another config folder."""
    return bool(under(read_json(config_file(env)), "hasSeenAutoDefaultNotice"))


def find_claude():
    override = os.environ.get("MY_CLAUDE_BIN")
    if override:
        return override
    found = shutil.which("claude")
    if found:
        return found
    for path in ("~/.local/bin/claude", "~/.claude/local/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude"):
        path = os.path.expanduser(path)
        if os.path.exists(path):
            return path
    return "claude"


# ---------------------------------------------------------------------------------------------
# The environment Claude runs in

# herdr-core starts things with its own small environment (no ~/.local/bin, no node). Claude
# and the tools it runs need what the person's interactive shell has: PATH, exported settings.
ENV_MARK = "__MY_CLAUDE_ENV__"
DROP_ENV = (
    "CLAUDECODE", "CLAUDE_PID", "CLAUDE_EFFORT", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_CHILD_SESSION",
    "CLAUDE_CODE_SESSION_ATTENDED", "CLAUDE_CODE_MESSAGING_SOCKET", "CLAUDE_CODE_MESSAGING_TOKEN", "CLAUDE_CODE_EXECPATH",
    "CLAUDE_CODE_SSE_PORT", "CLAUDE_CODE_AGENT_ID", "CLAUDE_CODE_PARENT_SESSION_ID",
)
EXTRA_PATH = ("~/.local/bin", "~/.claude/local", "~/bin", "/opt/homebrew/bin", "/opt/homebrew/sbin", "/usr/local/bin", "~/.bun/bin",
              "~/.local/share/pnpm", "~/.cargo/bin", "~/.deno/bin", "~/go/bin")


def markers_in(env):
    """Which of DROP_ENV an environment holds, in the list's order. Said by `status`
    where it is asked for a terminal (`--cut`), of that short process's own environment:
    herdr-core's, as it is NOW, which is what a terminal the pane opens inherits. (Not
    of a living daemon's start: herdr-core may have been started again since, and a
    slot that sleeps has no daemon to ask.) The pane takes exactly these out of the
    terminal's start (commands.js `terminalArgv`: `env -u NAME`): with a Claude Code
    session's markers inherited, the terminal's Claude Code said "Transcript saving is
    off — inherited CLAUDE_CODE_CHILD_SESSION marker", and what was said there was
    not there when the pane took the conversation back."""
    return [name for name in DROP_ENV if name in env]


def user_shell():
    try:
        import pwd
        shell = pwd.getpwuid(os.getuid()).pw_shell
        if shell and os.path.exists(shell):
            return shell
    except Exception:
        pass
    return os.environ.get("SHELL") or "/bin/sh"


def parse_env0(raw):
    env = {}
    for item in raw.split(b"\0"):
        if b"=" in item:
            k, v = item.split(b"=", 1)
            try:
                env[k.decode()] = v.decode()
            except UnicodeDecodeError:
                pass
    return env


def typed_env(shell, base, timeout=15):
    """Starts the person's shell on a terminal of its own, as a new terminal would, and types
    one line into it that writes the environment to a file. This follows whatever the shell's
    start-up does (a bash that hands over to zsh, fish), which `shell -c` does not."""
    import pty
    import tempfile
    # In a folder of its own (0700, a name nobody can guess): in a shared /tmp a file with
    # a known name could be put there first by someone else, and its PATH believed.
    folder = tempfile.mkdtemp(prefix="my-claude-env-")
    out = os.path.join(folder, "env")
    # (Not started through `subprocess`: it says itself that it is this process's own,
    # and when nobody here waits for it any more. See Own.)
    OWN.begin()
    try:
        pid, fd = pty.fork()
    except BaseException:
        OWN.began()
        raise
    if pid == 0:
        try:
            os.chdir(os.path.expanduser("~"))
            os.execve(shell, [shell, "-l", "-i"], dict(base, MY_CLAUDE_ENV_PROBE="1", TERM=base.get("TERM") or "xterm-256color"))
        finally:
            os._exit(127)
    OWN.began(pid=pid)
    env = None
    try:
        import select
        line = (" command env -0 > '%s.part' && command mv '%s.part' '%s'; exit\n" % (out, out, out)).encode()
        deadline = time.time() + timeout
        typed_at = 0.0
        started = time.time()
        while time.time() < deadline:
            ready, _, _ = select.select([fd], [], [], 0.1)
            if ready:
                try:
                    if not os.read(fd, 65536):
                        break
                except OSError:
                    break
            now = time.time()
            # Typed once the shell had a moment to start, and again if nothing came of it.
            if (not typed_at and now - started > 0.4) or (typed_at and now - typed_at > 5):
                try:
                    os.write(fd, line)
                except OSError:
                    break
                typed_at = now
            if os.path.exists(out):
                with open(out, "rb") as f:
                    env = parse_env0(f.read())
                break
        if env is None and os.path.exists(out):
            with open(out, "rb") as f:
                env = parse_env0(f.read())
    except Exception:
        env = None
    finally:
        shutil.rmtree(folder, ignore_errors=True)
        try:
            os.kill(pid, signal.SIGHUP)
        except Exception:
            pass
        try:
            os.close(fd)
        except Exception:
            pass
        try:
            os.waitpid(pid, os.WNOHANG)
        except Exception:
            pass
        OWN.let_go(pid)
    return env if env and env.get("PATH") else None


def login_env(timeout=15):
    """The environment of the person's interactive shell, or this process's own with a wider PATH."""
    # (The shell that is asked starts WITHOUT a Claude Code's own markers, as a terminal
    # of his does: a start-up file that asks for one, `[ -n "$CLAUDECODE" ]`, would give
    # the PATH it has for Claude Code's tools, and that one was believed.)
    base = {key: value for key, value in os.environ.items() if key not in DROP_ENV}
    shell = user_shell()
    name = os.path.basename(shell)
    how = "fallback"
    env = None
    if name in ("zsh", "bash", "fish"):
        env = typed_env(shell, base, timeout)
        if env:
            how = "%s terminal" % os.path.basename(env.get("SHELL") or shell)
    if env is None and name in ("zsh", "bash", "fish", "ksh", "dash", "sh"):
        flags = ["-l", "-i", "-c"] if name in ("zsh", "bash", "fish") else ["-l", "-c"]
        try:
            # In the home folder, as the terminal above: a shell's start-up acts on the
            # folder it is in (direnv, a version manager), and the session's folder may be
            # one nobody trusted yet.
            res = subprocess.run([shell] + flags + ["printf '%s\\0' " + ENV_MARK + "; env -0"], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                 stderr=subprocess.DEVNULL, timeout=timeout, env=dict(base, MY_CLAUDE_ENV_PROBE="1"), start_new_session=True,
                                 cwd=os.path.expanduser("~"))
            mark = res.stdout.rfind(ENV_MARK.encode() + b"\0")
            if mark >= 0:
                found = parse_env0(res.stdout[mark + len(ENV_MARK) + 1:])
                if found.get("PATH"):
                    env = found
                    how = "%s -c" % name
        except Exception:
            pass
    if env is None:
        env = base
        parts = [p for p in env.get("PATH", "").split(":") if p]
        for extra in EXTRA_PATH:
            extra = os.path.expanduser(extra)
            if extra not in parts and os.path.isdir(extra):
                parts.insert(0, extra)
        env["PATH"] = ":".join(parts)
    for key in list(env):
        if key in DROP_ENV or key == "MY_CLAUDE_ENV_PROBE" or key.startswith("HC_TERMINAL") or key == "HC_SCOPE":
            env.pop(key, None)
    return env, how


def find_claude_in(env):
    override = env.get("MY_CLAUDE_BIN") or os.environ.get("MY_CLAUDE_BIN")
    if override:
        return override
    found = shutil.which("claude", path=env.get("PATH"))
    if found:
        return found
    return find_claude()


# ---------------------------------------------------------------------------------------------
# Keeping log lines small


CUT = re.compile(r"\n… \[\d+ characters cut\] …\n")
# What stands in a long list where its middle was (see lists_cut): an item of its own.
# (Not the words of a string's cut: the pane counts those as characters that are missing.)
ITEMS_CUT = re.compile(r"… \[\d+ items cut\] …")
LINE_MOST = 1 << 20  # a line of the log longer than this is written again with its long lists cut to their ends
LIST_KEEPS = (200, 40, 8, 2)  # …to this many items at each end: the first of these under which the line fits
# …and, when it is still longer, with its strings cut to this many characters: the shortest
# a cut string is in a log (a conversation read back has them so), by which the pane
# knows a cut copy from a text that only quotes the cut's words (store.js `cutOut`).
STRING_KEEPS = 16000


def items_cut(items):
    return any(isinstance(item, str) and ITEMS_CUT.fullmatch(item) for item in items)


def lists_cut(value, keep):
    """`value` with every list of more than twice `keep` items cut to its first and its
    last `keep`, and between them an item that says how many went, as `shrink` says it of
    a string's middle. For a line that is too long with its lists whole: a string has a
    limit, a list had none, and an edit whose patch has 150,000 lines was one line of
    9 MB, more than one answer to the pane holds."""
    if isinstance(value, list):
        if len(value) > 2 * keep + 1:
            value = value[:keep] + ["… [%d items cut] …" % (len(value) - 2 * keep)] + value[-keep:]
        return [lists_cut(v, keep) for v in value]
    if isinstance(value, dict):
        return {k: lists_cut(v, keep) for k, v in value.items()}
    return value


INFINITE = (float("inf"), float("-inf"))
FINITE_DEEP = 200  # how far into a value `finite` goes: what is nested deeper is not said


def finite(value, deep=FINITE_DEEP):
    """`value` with nothing where it has a number JSON has no word for: not a number, or
    an infinity (python reads `NaN` and `Infinity` in a file, and `1e999`, which is
    JSON's own grammar, as infinity). Through lists and objects, so far down; what is
    nested deeper than any file of Claude Code's is nothing too: this never raises."""
    if isinstance(value, float):
        return value if value == value and value not in INFINITE else None
    if isinstance(value, (list, tuple, dict)):
        if deep <= 0:
            return None
        if isinstance(value, dict):
            out = {}
            for key, inner in value.items():
                out[key] = finite(inner, deep - 1)
            return out
        out = []
        for inner in value:
            out.append(finite(inner, deep - 1))
        return out
    return value


def as_json(value, **how):
    """`value` as JSON that any reader takes: the one writer for what the pane reads
    (every line of the log, every command's answer, the socket's). Python writes a
    number that is none as `NaN` or `Infinity`, which is no JSON: the pane's
    `JSON.parse` refuses the whole line, so a row was missing with nothing said, and a
    command's whole answer. Such a number is written as null (see finite), the line
    around it as it is: looked for only where the writing refuses it."""
    try:
        return json.dumps(value, allow_nan=False, **how)
    except ValueError:
        return json.dumps(finite(value), allow_nan=False, **how)


def lists_whole(kind, data):
    """Whether a line of the log is one whose lists the pane keeps as they are, item by
    item, and so needs whole however long the line: what a Claude Code says of itself
    as it starts and when its commands change (its commands, tools, skills, servers),
    and its answer to `initialize` or to a reload (the commands the "/" list is made
    of, the models, the agents; known as the pane knows it, by its `commands`). Cut to
    its ends like a tool's long answer, such a list lost its middle without a word,
    and held a string where the pane reads a command.

    And a workflow's word on its phases and agents (`task_progress`: the whole list,
    or the rows that changed): the pane counts the rows and lays later ones over them,
    each by its name. Cut to its ends, a run of 4,000 agents read "0/400 agents
    done", and the rows that were cut out came behind the others when they next
    changed, out of order. What bounds such a line is where it is made: of a run
    that goes, the daemon puts a long list into several lines (rows_in_lines); of a
    run read back, RUN_ROWS rows of a file of RUN_FILE at the most. (A list no rows
    can be laid over, one with a row that has no name, stays one line however long:
    past what one answer to the pane carries, the reader says that it left it out,
    tail.py `left_out`.)"""
    if kind != "c":
        return False
    if data.get("type") == "system":
        return data.get("subtype") in ("init", "commands_changed", "task_progress")
    if data.get("type") == "control_response":
        outer = data.get("response")
        inner = outer.get("response") if isinstance(outer, dict) else None
        return isinstance(inner, dict) and isinstance(inner.get("commands"), list)
    return False


def uncut(given, whole, blobs=None):
    """`given` with everything `shrink` took out put back from `whole` (the same value
    before it was logged, with pictures kept in `blobs`): the middle of long strings, the
    bytes of pictures and documents. Anything the sender really changed stays as given."""
    if isinstance(given, str):
        return whole if isinstance(whole, str) and given != whole and CUT.search(given) else given
    if isinstance(given, dict) and isinstance(whole, dict):
        out = {k: uncut(v, whole[k], blobs) if k in whole else v for k, v in given.items()}
        if moved_out(given.get("source"), whole.get("source")):
            out["source"] = whole["source"]
        return out
    if isinstance(given, list) and isinstance(whole, list):
        if items_cut(given) and not items_cut(whole):
            return whole  # the log's copy of a long list, cut to its ends (see lists_cut)
        if len(given) == len(whole):
            return [uncut(a, b, blobs) for a, b in zip(given, whole)]
        # Items came or went, so places say nothing: an item that is still the log's copy
        # of one that was asked goes back whole.
        copies = [(shrink(item, blobs), item) for item in whole]
        return [next((item for copy, item in copies if copy == g), g) for g in given]
    return given


CUT_OF = re.compile(r"\n… \[(\d+) characters cut\] …\n")
ITEMS_CUT_OF = re.compile(r"… \[(\d+) items cut\] …")


def copy_of(shown, whole):
    """Whether `shown` is `whole` as a line of the log holds it: the same, or with the
    middle of a long string or of a long list taken out and the count in its place
    (shrink, lists_cut: by any limit a line is written under, each end as long as the
    other). Held to the letter: the two ends are `whole`'s, and the count is what
    lies between them. A text that only holds the cut's words is no copy of another."""
    if isinstance(shown, str):
        if not isinstance(whole, str):
            return False
        if shown == whole:
            return True
        for mark in CUT_OF.finditer(shown):
            half = mark.start()
            if (len(shown) - mark.end() == half and len(whole) == 2 * half + int(mark.group(1))
                    and whole.startswith(shown[:half]) and whole.endswith(shown[mark.end():])):
                return True
        return False
    if isinstance(shown, list):
        if not isinstance(whole, list):
            return False
        if len(shown) == len(whole) and all(copy_of(a, b) for a, b in zip(shown, whole)):
            return True
        keep = (len(shown) - 1) // 2
        mark = ITEMS_CUT_OF.fullmatch(shown[keep]) if len(shown) % 2 and keep and isinstance(shown[keep], str) else None
        return bool(mark and len(whole) == 2 * keep + int(mark.group(1))
                    and all(copy_of(a, b) for a, b in zip(shown[:keep] + shown[keep + 1:], whole[:keep] + whole[-keep:])))
    if isinstance(shown, dict):
        return isinstance(whole, dict) and shown.keys() == whole.keys() and all(copy_of(v, whole[k]) for k, v in shown.items())
    return isinstance(shown, bool) == isinstance(whole, bool) and shown == whole


def was_cut(value):
    """Whether a value holds what stands where a line of the log lost a middle: the
    words of a string's cut, or the item that says how many of a list went."""
    if isinstance(value, str):
        return bool(CUT.search(value))
    if isinstance(value, list):
        return items_cut(value) or any(was_cut(v) for v in value)
    if isinstance(value, dict):
        return any(was_cut(v) for v in value.values())
    return False


def rules_whole(given, asked):
    """The rules an answer of the pane's would have Claude Code write
    (`updatedPermissions`), each one whole: the pane has the LOG's copy of the
    suggestions Claude Code made, in which a rule over 60,000 characters has lost its
    middle (and a long list of rules its own), and sent back as it stood there the
    rule was written to his settings with "… [N characters cut] …" inside it: another
    rule than the one offered, which allows nothing he was asked about.
    `asked`: the suggestions as Claude Code made them. A rule that is the log's copy
    of one of them goes as that one (each of them once: two that read the same in
    the log are two rules); one that is not, and holds a cut, is not sent at all (a
    rule nobody offered whole is not written); any other goes as it was given (the
    pane's own: "accept edits" of a plan). One that is nested deeper than can be
    walked is no rule, and is not sent."""
    left = []
    for rule in asked:
        try:
            left.append((sound(rule), rule))
        except RecursionError:
            pass
    out = [None] * len(given)
    # (First those that stand as they were asked: a rule that only quotes the cut's
    # words is itself, not the copy of a longer one beside it.)
    for exact in (True, False):
        for at, rule in enumerate(given):
            if out[at] is not None:
                continue
            try:
                found = next((i for i, (shown, _whole) in enumerate(left)
                              if (rule == shown if exact else copy_of(rule, shown))), None)
                if found is not None:
                    out[at] = (left.pop(found)[1],)
                elif not exact and not was_cut(rule):
                    out[at] = (rule,)
            except RecursionError:
                pass
    return [rule[0] for rule in out if rule is not None]


def moved_out(shown, source):
    """Whether `shown` is what `shrink` left of a picture's or a document's `source`: the
    same kind of data, emptied, with its size noted."""
    return (isinstance(shown, dict) and isinstance(source, dict) and source.get("type") == "base64"
            and isinstance(source.get("data"), str) and source["data"] != ""
            and shown.get("type") == "base64" and shown.get("data") == "" and "bytes" in shown
            and shown.get("media_type") == source.get("media_type"))


def sound(value):
    """Text the pane can read: half of a letter that takes two units (a lone surrogate: a
    tool's input cut in the middle of an emoji) cannot be written as UTF-8, and the log
    must be. Such a half becomes the replacement character; two halves that belong
    together become their letter. Anything else is returned as it is, through lists and
    dictionaries."""
    if isinstance(value, str):
        try:
            value.encode("utf-8")
            return value
        except UnicodeEncodeError:
            return value.encode("utf-16", "surrogatepass").decode("utf-16", "replace")
    if isinstance(value, list):
        return [sound(v) for v in value]
    if isinstance(value, dict):
        return {sound(k): sound(v) for k, v in value.items()}
    return value


def blob_of(data, media_type, blobs):
    """The file beside the log (in `blobs`) that keeps the bytes of a picture or a
    document, written when it is not there yet; None when it cannot be. `data`: the
    base64 text, as a string or as the bytes of a file's line. Named by how that text
    begins and how long it is."""
    try:
        ext = mimetypes.guess_extension(media_type or "") or ".bin"
        head = data[:4096]
        name = hashlib.sha1((head.encode() if isinstance(head, str) else head) + str(len(data)).encode()).hexdigest()[:20] + ext
        path = os.path.join(blobs, name)
        if not os.path.exists(path):
            # Decoded before the file is made: text that is no base64 left an empty
            # file, which the next line with the same text was told as the picture's.
            raw = base64.b64decode(data)
            if not raw:
                return None
            # (Not through a link in the folder's place, nor in the place of one under
            # the picture's name that names nothing yet.)
            if os.path.islink(blobs) or os.path.islink(path):
                return None
            os.makedirs(blobs, exist_ok=True)
            # In its place whole, or not at all. Written under its own name, a picture
            # whose writer went away in the middle (a reader of the session's file
            # that the daemon's end does not wait for, as the process left; a disk
            # that filled) left its first part there, and every later line with the
            # same picture was told that file: it is there, so it is not written
            # again. (The one writer that may write behind the daemon's last word:
            # no line names what it wrote then, and the next daemon's reading of the
            # same file comes to the same name and finds the picture whole. What a
            # writer left beside it goes with the old pictures: tidy_state.)
            tmp = "%s.%d.%d.tmp" % (path, os.getpid(), threading.get_ident())
            try:
                with opened_new(tmp, "wb") as f:
                    f.write(raw)
                os.replace(tmp, path)
            except BaseException:
                try:
                    os.unlink(tmp)
                except OSError:
                    pass
                raise
        return path
    except Exception:
        return None


MEDIA_TYPE = re.compile(rb'"media_type":"([^"\\]*)"')
BASE64 = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/="
PICTURE_NAMES = (b'"data":"', b'"base64":"')


def pictures_out(raw, blobs=None):
    """A line of a session's file with the bytes of its pictures and documents taken out
    before it is read as JSON. A screenshot is a megabyte or more of base64 in its
    line, twice (2.1.328: in the answer as the API has it, `"source":{…"data":"…"…}`,
    and in what the tool gave, `"file":{"base64":"…"…}`), and nothing that reads an
    agent's file shows it from there. Found by the few bytes before it, so that the
    megabytes are passed over and not read letter by letter: long base64 text under
    one of the two names. In a `source` it is left as `shrink` leaves it (emptied,
    its size noted; with `blobs`, the file that keeps its bytes named); anywhere else
    it is emptied."""
    found = []
    for name in PICTURE_NAMES:
        at = raw.find(name)
        while at >= 0:
            begins = at + len(name)
            ends = raw.find(b'"', begins)
            # (Base64 text of some length: anything else named so is left to whoever reads the line.)
            if ends - begins >= 1000 and not raw[begins:ends].translate(None, BASE64):
                found.append((begins, ends))
            at = raw.find(name, max(begins, ends))
    out = []
    done = 0
    for begins, ends in sorted(found):
        noted = b'"'
        source = raw.rfind(b'"source":{', max(0, begins - 400), begins)
        if source >= 0 and raw.startswith(PICTURE_NAMES[0], begins - len(PICTURE_NAMES[0])) and not re.search(rb"[{}]", raw[source + 10:begins]):
            noted += b',"bytes":%d' % ((ends - begins) * 3 // 4)
            if blobs:
                close = raw.find(b"}", ends)
                media = MEDIA_TYPE.search(raw, source, begins) or MEDIA_TYPE.search(raw, ends, max(ends, close))
                kept = blob_of(raw[begins:ends], media.group(1).decode("utf-8", "replace") if media else "", blobs)
                if kept:
                    noted += b',"path":' + json.dumps(kept).encode("utf-8")
        out += [raw[done:begins], noted]
        done = ends + 1
    return b"".join(out + [raw[done:]]) if out else raw


class Said(str):
    """What the person or Claude wrote in a message, as it is said and in an entry read
    back from the session's file (see said_whole): whole in the log up to WORDS,
    whatever the limit of the line it is in. The rows take the log's copy for the
    text: read back at a line's 16,000, a pasted message or an answer longer than that
    had lost its middle after every daemon's start, for Copy, for a quote, and for the
    box that "Go back" fills to be sent again. And cut at 60,000 as any string is when
    it is said, the person's own message stood cut in its row from the moment it was
    sent, an answer in every pane that had not seen it written piece by piece, and a
    message a Stop gave back in every box but its sender's. (Half a million characters
    is more than Claude writes in one answer, and a line that holds as much is still
    far below what one read of the log carries: see tail.py, MAX_SNAPSHOT.)"""


def said_whole(e):
    """An entry of a session's file, or a message as Claude Code says it, with the words
    of its message marked (see Said): a message of the person's or of Claude's, its
    text as one string or in the parts that are text. Everything else in it is cut at
    its line's own limit: what a tool was given and what it answered, which the cut
    was made for."""
    message = e.get("message")
    content = message.get("content") if isinstance(message, dict) else None
    if e.get("type") not in ("user", "assistant") or not isinstance(content, (str, list)):
        return e
    if isinstance(content, str):
        said = Said(content)
    else:
        said = [dict(part, text=Said(part["text"])) if isinstance(part, dict) and part.get("type") == "text" and isinstance(part.get("text"), str)
                else part for part in content]
    return dict(e, message=dict(message, content=said))


def given_once(result):
    """What a tool gave, without the bytes of a picture or a document it read: Claude Code
    says those twice in the answer's line (2.1.328), as the image Claude is given, which
    is kept in a file beside the log, and here (`file.base64`), where nothing reads
    them. Cut as a long string is, each picture left 60,000 letters of it in its line."""
    file = result.get("file") if isinstance(result, dict) else None
    if isinstance(file, dict) and isinstance(file.get("base64"), str):
        return dict(result, file=dict(file, base64=""))
    return result


RUN_FILE = 4 * 1024 * 1024  # a workflow run's file longer than this is not read (a real one: 3.5 KB; 2,000 rows about 1.5 MB; 30 MB of small values held the reader for 5 s)
RUN_ROWS = 2000  # of its phases and agents, so many are told
RUN_RESULT = 8000  # letters of what it returned: where Claude Code cuts what it tells Claude (2.1.328)
RUN_WAIT = 0.3  # seconds the news of a run's end waits for the run's file (see Daemon.flow_returned)
FILE_NAP = 1.0  # seconds between two looks at the session's file (see Daemon.watch_file)
NEWS_NAP = 0.1  # and for NEWS_SOON seconds after the news of a workflow's end (see Daemon.file_nap)
NEWS_SOON = 2.0
RUNS_KNOWN = 200  # of this Claude Code's workflows, the last so many are known by their task
LISTS_KNOWN = 8  # …and of so many the last list is remembered whatever its length: what the next is told against (see Daemon.on_task_progress)
ROWS_KNOWN = 20000  # …and of more, while all the lists remembered have no more rows than this together
LIST_LINE = LINE_MOST // 2  # bytes of a workflow's rows in one line of the log: more of them go into the next line (see rows_in_lines)


def whole(value):
    """A count or a time read from a file, as a whole number; None for what is no number,
    is below nothing, or is more than a number of the pane's holds exactly."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= 2 ** 53:
        return None
    return int(value)


def plain_row(row):
    """A row of a workflow's progress as its file has it, with its plain values only: a
    word, a number, a yes or no. (The wire's rows hold nothing else; what a file nests
    in one is not told.)"""
    return {key: value for key, value in list(row.items())[:64]
            if isinstance(value, (str, bool)) or whole(value) is not None}


# An id of the wire that names a file or a folder here, or a row the pane opens by it:
# plain letters, digits, "_" and "-", in the pane's own alphabet letter for letter
# (mod/workflow.js `AGENT_ID`, `RUN_ID`). Python's `\w` is every alphabet's letters and
# digits, JavaScript's is ASCII: "wf_é" and "wf_１" were a run's id to the daemon, which
# read the run back, and none to the pane, whose agents' lines then took no click. One
# rule for each kind, asked wherever such an id is taken (test_d16.py holds every
# character against the pane's own rule; d16-lists.test.mjs runs the two side by side).
# (A slot's name has its own, narrower still: `slot_named`.)
PLAIN_ID = re.compile(r"[A-Za-z0-9_-]{1,80}")  # an agent's, a task's, a conversation's (cmd_todos, find_transcript)
RUN_ID = re.compile(r"[A-Za-z0-9_.-]{1,120}")  # a run's: dots too
WORKTREE_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]*")  # a worktree's, as /worktree takes it (mod/commands.js)


def id_named(value):
    """Whether a word is an agent's or a task's id as a file is named by it: letters,
    digits, "_" and "-"."""
    return isinstance(value, str) and bool(PLAIN_ID.fullmatch(value))


def an_option(word):
    """Whether a word handed to Claude Code as an argument would be read as an option of
    its own there: it begins with a dash. Asked of every word of a file's or the
    pane's that becomes an argument by itself (a conversation's id, the entry a
    conversation is cut at)."""
    return isinstance(word, str) and word.startswith("-")


def session_named(value):
    """Whether a word is a conversation's id: as `id_named`, and its first a letter or a
    digit. A conversation's id is a file's name and an argument of Claude Code's too
    (`--resume ID`), where a word that begins with a dash is an option: a file named
    `--dangerously-skip-permissions.jsonl` among a folder's conversations was listed,
    and picked, it was that option. (Claude Code's own are uuids; the rule the pane
    shares for an agent's id, `PLAIN_ID`, is not narrowed: no agent's id is an
    argument.) Asked wherever a conversation is named from outside: where its file is
    looked for (find_transcript: a start whose conversation has no file starts none
    with its name), in the list of a folder's conversations, at `ensure`."""
    return id_named(value) and not an_option(value) and value[0] != "_"


def run_named(run_id):
    """Whether a word is a run's id as a file is named by it: letters, digits, "_", "-"
    and ".", and not dots alone."""
    return isinstance(run_id, str) and bool(RUN_ID.fullmatch(run_id)) and bool(run_id.strip("."))


def worktree_named(name):
    """Whether a word is a worktree's name as the pane's /worktree takes one: a letter
    or a digit, then letters, digits, "_", "." and "-"."""
    return isinstance(name, str) and bool(WORKTREE_NAME.fullmatch(name))


# A workflow's list in the log: THE FORMAT, written here once. Who writes it:
# Daemon.on_task_progress. Who reads it: tail.py `lists_once`, mod/store.js `laidOver`
# (and both say so in a line, and no more).
# A `task_progress` line of the log holds a task's phases and agents under one of two
# keys, or under neither (then it says nothing of the list, and the last one stands):
#   LIST_WHOLE  "workflow_progress"        Claude Code's own key: a list, said whole
#   LIST_ROWS   "workflow_progress_delta"  the daemon's own key, never Claude Code's: rows
# in three shapes:
#   1. a whole list (LIST_WHOLE in one line): it is the task's list from here on,
#      whatever the reader held;
#   2. the rows that changed (LIST_ROWS in one line): each takes the place of the row of
#      its name in the list the reader holds, whole (a row's name: `row_named`); one of
#      a name the list does not have stands behind the others, in the order said;
#   3. a first line plus rows that append (a list too long for one line, whole or
#      changed: `rows_in_lines`): the first line holds the first rows under the key the
#      one line would have had (1 or 2), each line after it the next rows under
#      LIST_ROWS; read in order they give the list as it was said.
# A reader that opens late needs a task's last whole list and every line after it, and
# nothing before (tail.py `lists_once` gives exactly that).
LIST_WHOLE, LIST_ROWS = "workflow_progress", "workflow_progress_delta"


def row_named(row):
    """What a row of a workflow's list goes by where a later word on it is laid over an
    earlier one: its `type` and its `index`, a word and a whole number; None for a row
    that has no such name. The one place the daemon names a row. (The pane's store names
    a row the same: store.js `rowName`.
    A number it would not hold exactly, or one that is no whole number, is no name:
    two rows the daemon tells apart must be two to the pane.)"""
    if not isinstance(row, dict):
        return None
    kind, index = row.get("type"), row.get("index")
    if not isinstance(kind, str) or isinstance(index, bool) or not isinstance(index, int) or abs(index) > 2 ** 53:
        return None
    return kind, index


def rows_in_lines(rows):
    """A workflow's rows in the parts that go into the log one line each: in their
    order, as many to a part as are LIST_LINE bytes at the most, one at the least.
    A list of 4,000 agents that wait is 1.1 MB and one of 40,000 is 11 MB: more than
    a line of the log holds uncut (LINE_MOST), and more than one answer to the pane
    carries (tail.py ANSWER_MOST: such a line never reaches the pane). Each part is a
    line well under the first, with what else the message says.
    (A row is measured as json writes it by itself, every letter beyond ASCII
    spelled out: never less than its bytes in the line.)"""
    parts, size = [[]], 0
    for row in rows:
        length = len(json.dumps(row)) + 1
        if parts[-1] and size + length > LIST_LINE:
            parts.append([])
            size = 0
        parts[-1].append(row)
        size += length
    return parts


def run_file(path, run_id):
    """The file a workflow's run leaves beside a session's file (`path`), or None:
    <session>/workflows/<run id>.json. Named by the run's id alone, which is a word of
    the wire or of the session's file: letters, digits, "_", "-" and ".", so nothing
    that names another folder; and neither it nor its folder is followed where a link
    leads out of the session's own (as an agent's file is not: see agent_file)."""
    if not run_named(run_id):
        return None
    folder = os.path.splitext(path)[0]
    file = os.path.join(folder, "workflows", run_id + ".json")
    if os.path.realpath(file) != os.path.join(os.path.realpath(folder), "workflows", run_id + ".json"):
        return None
    return file


def run_read(file):
    """What a run's file holds, or None: for one that is not there, is no file (a pipe
    under its name is not waited for: opened_read), is longer than RUN_FILE (by what
    was opened, not by a look at its name before), is no JSON or no run (an object
    with the list of its rows). Claude Code writes the file as the run ends, in one
    go and not under another name first: read while it is being written, it is no
    JSON yet."""
    if not file:
        return None
    try:
        with opened_read(file) as f:
            if os.fstat(f.fileno()).st_size > RUN_FILE:
                return None
            raw = f.read(RUN_FILE + 1)
    except OSError:
        return None
    if len(raw) > RUN_FILE:
        return None
    try:
        run = json.loads(raw.decode("utf-8", "replace"))
    except (ValueError, RecursionError):
        return None
    return run if isinstance(run, dict) and isinstance(run.get("workflowProgress"), list) else None


def run_left_by(run, task_id):
    """Whether a run's file is what this task left. A run started again from where it
    stopped (`resumeFromRunId`) keeps the run's id and is another task, and its end
    writes the same file over (2.1.328): the file under a run's id is the last end's,
    and says whose (`taskId`: the real run's file has it). Read for the other task, it
    told the first call's row and the news of the second's end with the wrong run. A
    file that names no task (an earlier Claude Code's: its own reader takes the run's
    id for one) is any task's of the run, as it was."""
    wrote = run.get("taskId")
    return not (isinstance(wrote, str) and wrote) or wrote == task_id


def run_status(run):
    """How a run ended, one of three words; a file without it, as Claude Code reads its
    own: failed where it has an error."""
    if run.get("status") in ("completed", "failed", "killed"):
        return run["status"]
    return "failed" if isinstance(run.get("error"), str) and run["error"] else "completed"


def run_returned(run):
    """What a run that completed returned, as JSON, cut where Claude Code cuts what it
    tells Claude (2.1.328); None for a run that ended any other way or returned
    nothing. The daemon's own word to the pane (`workflow_result`), the same from a
    run read back and from one that ends while the pane looks."""
    if run_status(run) != "completed" or run.get("result") is None:
        return None
    try:
        result = json.dumps(run["result"], ensure_ascii=False, separators=(",", ":"))
    except (TypeError, ValueError, RecursionError):
        return None
    if len(result) <= RUN_RESULT:
        return result
    said = "\n... (truncated %d chars)"
    # (A text is cut as the text it is, so that what goes out is still JSON: cut as
    # JSON it showed as a literal, with every line break written "\n".)
    if isinstance(run["result"], str):
        text = run["result"]
        return json.dumps(text[:RUN_RESULT] + said % (len(text) - RUN_RESULT), ensure_ascii=False, separators=(",", ":"))
    return result[:RUN_RESULT] + said % (len(result) - RUN_RESULT)


def shrink(value, blobs=None, limit=BIG):
    """Cuts very long strings, and moves base64 pictures out of the log into files."""
    if isinstance(value, str):
        if isinstance(value, Said):
            limit = WORDS
        if len(value) > limit:
            half = limit // 2
            return value[:half] + "\n… [%d characters cut] …\n" % (len(value) - limit) + value[-half:]
        return value
    if isinstance(value, list):
        return [shrink(v, blobs, limit) for v in value]
    if isinstance(value, dict):
        source = value.get("source") if value.get("type") in ("image", "document") else None
        # (One that was emptied already, its size noted, stays as it is: see pictures_out.)
        if isinstance(source, dict) and source.get("type") == "base64" and isinstance(source.get("data"), str) \
                and (source["data"] or "bytes" not in source):
            data = source["data"]
            out = dict(value)
            out["source"] = {"type": "base64", "media_type": source.get("media_type"), "data": "", "bytes": len(data) * 3 // 4}
            path = blob_of(data, source.get("media_type"), blobs) if blobs and data else None
            if path:
                out["source"]["path"] = path
            return out
        if value.get("type") in ("thinking", "redacted_thinking"):
            # Signatures and redacted payloads are for the API, never for the eye.
            return {k: ("" if k in ("signature", "data") else shrink(v, blobs, limit)) for k, v in value.items()}
        # (What a tool gave, by its name on the wire and in the session's file.)
        return {k: shrink(given_once(v) if k in ("tool_use_result", "toolUseResult") else v, blobs, limit) for k, v in value.items()}
    return value


# ---------------------------------------------------------------------------------------------
# The transcript file of a session, as history for the pane

SKIP_HISTORY = (
    "api-request", "api-request-blob", "api-request-shape", "mode", "atis-latch", "permission-mode",
    "file-history-snapshot", "file-history-delta", "tools-used", "queue-operation", "last-prompt", "progress",
)
KEEP_HISTORY_KEYS = (
    "type", "subtype", "uuid", "parentUuid", "logicalParentUuid", "timestamp", "message", "isMeta", "isSidechain",
    "toolUseResult", "isApiErrorMessage", "content", "level", "durationMs", "compactMetadata", "isCompactSummary",
    "isVisibleInTranscriptOnly", "interruptedMessageId", "error", "customTitle", "aiTitle", "summary", "title",
    "totalCostUSD", "modelUsage", "permissionMode", "origin", "thinkingDurationMs", "sourceToolUseID", "commandRun",
    "messageCount", "hookCount", "hookErrors", "preventedContinuation", "stopReason",
    # Who decided that a call may run (on the answer's entry): the pane reads from it
    # whether the person was asked, and so how much of the wait was the call's own.
    "permissionDecision",
    # A prompt nobody typed (a loop's wake-up, a schedule): the pane says so in its place.
    "wakeupSource",
)


SCHEDULE_CALLS = ("ScheduleWakeup", "CronCreate", "CronDelete", "CronList")


def when_ms(stamp):
    """A time as a session's file writes it ("2026-11-19T16:12:46.003Z"), in milliseconds
    since 1970; None for anything else."""
    try:
        whole, _, part = stamp.rstrip("Z").partition(".")
        return calendar.timegm(time.strptime(whole, "%Y-%m-%dT%H:%M:%S")) * 1000 + int((part + "000")[:3])
    except (AttributeError, TypeError, ValueError):
        return None


# What a start says of a conversation's file that it could not read back as it is: of one
# message, in the message's place; of what stands beside the messages (a workflow's rows,
# an agent's steps, the schedules) or of what a cut is held against, once; of a file of
# which nothing could be read, once (see Daemon.replay_history). Each such line names
# what was raised (`unread`), and is said by the reading that finds it so and by no
# later one (see an_error_of_the_daemons).
NOT_READ_BACK = "A message of this conversation could not be read back from its file and is missing here; Claude has it all the same."
SOME_NOT_READ_BACK = ("A part of this conversation could not be read from its file, and something may be missing here; "
                      "Claude has it all the same.")
NONE_READ_BACK = "This conversation could not be read back from its file and is not shown here; Claude has it all the same."


def a_time(value):
    """A time as a file or the wire says one (a number: milliseconds), or None for
    anything else. One that is a word was added to and compared where it was asked
    after: at a start, which then started nothing, and by every `status` after it.
    An infinity is no time (`1e999` in a file): a schedule was waited for until it."""
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) and value == value and value not in INFINITE else None


def a_name(value):
    """A schedule's id as a file or the wire says one (a word, or a number), or None:
    what is kept under it is kept by it, and a list is no key."""
    return value if isinstance(value, (str, int)) and not isinstance(value, bool) and value != "" else None


def schedule_age(said, listed=False):
    """For how long (ms) a schedule that comes again and again stands, from when it was
    made, as the answer that made it says: `maxAgeMs` (since 2.1.330: "Age at which a
    recurring job ends; 0 = never"), which Claude Code arms it by again when it picks
    the conversation up; a year at the most (SCHEDULE_MOST_S). An answer that names
    none is 2.1.328's: seven days, as Claude Code itself takes an age that is absent
    (SCHEDULE_AGE_S; held thirty, the daemon stood for a schedule Claude Code had
    ended). Thirty days (SCHEDULE_HELD_S) where the age is not known: a job of a list
    (`listed`), which names none, and an age that is no age (a word). And for "never":
    a schedule nobody ends would hold the daemon that knows of it for good, and one
    that is ended where the daemon does not hear of it never lets go; after that time
    it holds nothing here, though Claude Code may come for it still (the next message
    starts it again)."""
    if "maxAgeMs" not in said:
        return (SCHEDULE_HELD_S if listed else SCHEDULE_AGE_S) * 1000
    age = a_time(said["maxAgeMs"])
    return min(age, SCHEDULE_MOST_S * 1000) if age and age > 0 else SCHEDULE_HELD_S * 1000


def schedule_word(e, content, calls):
    """What one entry of a session's file says of the session's schedules, or None: the
    answer to a call that makes a schedule or ends one, as (the tool, what it gave, the
    command the call named: a loop's, see loop_command), or ("woke", None, None) where a
    loop's wake-up came. `calls`: such calls as the file has had so far and no answer
    to, by their ids. (See Wakes.scheduled.)"""
    if e.get("wakeupSource") == "loop_wakeup":
        return "woke", None, None
    for block in content if isinstance(content, list) else ():
        if not isinstance(block, dict):
            continue
        # (A call's id is a word: one that is a list is no key, and raised here.)
        if block.get("type") == "tool_use" and block.get("name") in SCHEDULE_CALLS and isinstance(block.get("id"), str):
            calls[block["id"]] = block["name"], loop_command(block)
        elif block.get("type") == "tool_result" and isinstance(block.get("tool_use_id"), str) and block["tool_use_id"] in calls:
            tool, command = calls.pop(block["tool_use_id"])
            return tool, e.get("toolUseResult"), command
    return None


def loop_command(block):
    """The command a loop comes again with, as its ScheduleWakeup call names it (`prompt`:
    the person's "/loop …" line, by the loop's own instructions), or None."""
    prompt = block["input"].get("prompt") if isinstance(block.get("input"), dict) else None
    return prompt if isinstance(prompt, str) and prompt else None


def loop_left(pending, tool, result, prompt):
    """A loop's next wake-up as one more word on the schedules leaves it (see
    schedule_word): (the time it is set for, the loop's command), or None. `pending`:
    how it stood before. The rules are Wakes.schedule_said's and Wakes.woke's, for a
    file read in order: a wake-up that came is over, and so is the loop unless its turn
    set another; an answer that is no such thing (the call failed) changes nothing.
    (Nor does a list of the schedules: the wake-up is in it under a number of its own.)"""
    if tool == "woke":
        return None
    if not isinstance(result, dict):
        return pending
    if tool == "ScheduleWakeup":
        return None if result.get("stopped") or not a_time(result.get("scheduledFor")) else (result["scheduledFor"], prompt)
    if tool == "CronDelete" and result.get("endedLoopWakeup"):
        return None
    return pending


def read_history(path, limit=600, leaf=None):
    """The active chain of a transcript, oldest first: user, assistant and system lines.
    `leaf` names the chain's last entry when it is not the one Claude Code picks the
    conversation up at (a rewind; see ends_at: the file's last line, or the one a
    checkpoint names). Followed back as Claude Code follows it (see PickedUp), and on
    past a compaction, to what Claude Code no longer has: a line it drops is passed
    over, and from a row whose parent the file lacks it goes on by time (`damaged` in
    what is given beside the entries counts those rows: the file is damaged there).
    So from a row whose parent Claude Code took out with a compaction, too.
    A long conversation's file runs to hundreds of megabytes: the first pass keeps only
    who follows whom and where each line begins, the second reads the lines that are shown."""
    places = {}  # uuid -> where the line of a shown entry begins
    over = set()  # the lines Claude Code drops and others hang on (see loaded_as), by uuid
    stamps = {}  # uuid -> when the row was written, as the file says it, for every row Claude Code goes on to by time
    links = {}  # uuid -> parent, for every line of the chain, shown or not
    said = {}  # uuid -> the message of Claude's that an entry is a part of, by its id
    answers = {}  # uuid of a call's entry -> the entries that answer it
    calls = {}  # the calls that make a schedule or end one, until each is answered
    scheduled = []  # what the file says of the session's schedules: (uuid, tool, what it gave, when)
    anew, stored = {}, {}  # a message stored anew: the number it stands under -> the one it was sent under, and back
    parts = {}  # uuid -> how many compactions stand before the line in the file
    part, cleared = 0, 0  # …before the line that is read; and before the lines Claude Code's loader reads (see SKIP_OVER)
    keeps = {}  # the compactions that kept rows, by that count behind them: (the anchor, the kept rows where they are listed)
    lost = set()  # the rows whose parent went with a compaction, and that Claude Code hangs on no other: by time from there
    walls = set()  # the compactions' boundaries
    ends = {}  # the compactions, by that count behind them: the summary once it is read, the boundary until then
    again = {}  # a message stored anew that keeps its fresh number (a row has the sent one) -> the number it was sent under
    last = None
    extras = {}
    skip = BESIDE + (b'"type":"last-prompt"',)
    try:
        f = opened_read(path, linked=True)
    except OSError:
        return [], extras
    emptied = False
    if leaf is None:
        view = PickedUp(path)
        try:
            leaf, emptied = view.leaf(), view.empty
        finally:
            view.close()
    with f:
        try:
            start = 0
            long = not read_whole(os.fstat(f.fileno()).st_size)
            for raw in f:
                at, start = start, start + len(raw)
                # The bulky bookkeeping lines are dropped before they are parsed.
                head = raw[:60]
                if any(t in head for t in skip):
                    continue
                e = history_line(raw)
                if e is None:
                    continue
                t = e.get("type")
                if t in ("custom-title", "ai-title", "summary", "cost-state", "agent-color"):
                    extras[t] = e
                    continue
                uuid = e.get("uuid")
                # (A row is known by a word: a line whose `uuid` is a list or an object
                # is none, and raised below, with the start that read the file back.)
                if not uuid or not isinstance(uuid, str) or e.get("isSidechain"):
                    continue
                boundary = t == "system" and e.get("subtype") == "compact_boundary"
                if boundary:
                    part += 1
                    ends[part] = uuid
                    walls.add(uuid)
                    meta = e.get("compactMetadata") if isinstance(e.get("compactMetadata"), dict) else {}
                    listed, segment = meta.get("preservedMessages"), meta.get("preservedSegment")
                    if listed or segment:
                        named = listed if isinstance(listed, dict) else segment if isinstance(segment, dict) else {}
                        # (Rows that are listed, and by no list: which they are is not
                        # known, as where what lists them is no object. A number
                        # there was asked whether it holds a row.)
                        rows = listed.get("uuids") if isinstance(listed, dict) else None
                        if isinstance(rows, list):
                            rows = set(u for u in rows if isinstance(u, str))
                        elif not listed:
                            rows = segment_rows(segment, links, over, anew, walls)
                        else:
                            rows = None
                        keeps[part] = (named.get("anchorUuid"), rows)
                    elif long:
                        cleared = part
                # A message stored anew stands under a fresh number, the one it was sent
                # under beside it: its row is that one's, as Claude Code's own loader
                # gives it back, unless a row has the number already (2.1.328: of the
                # rows the loader has read by then, see the rules above PickedUp). What
                # follows it may name either as its parent.
                sent = sent_under(e) if t == "user" else None
                if sent and (sent not in links or parts[sent] < cleared):
                    if sent in links:
                        # The row it was first stored as stands where the loader reads
                        # nothing: the message is shown once, where Claude Code has
                        # it, and where it first stood what hung on it hangs on the
                        # row before.
                        first = "%s, first stored" % sent
                        for other, up in links.items():
                            if up == sent:
                                links[other] = first
                        links[first], parts[first] = links.pop(sent), parts.pop(sent)
                        over.add(first)
                        places.pop(sent, None)
                        stamps.pop(sent, None)
                        if sent in answers:
                            answers[first] = answers.pop(sent)
                    anew[uuid], stored[sent], uuid = sent, uuid, sent
                elif sent and sent != uuid:
                    again[uuid] = sent
                parent = next((up for up in (e.get("parentUuid"), e.get("logicalParentUuid")) if up and isinstance(up, str)), None)
                hangs = links[uuid] = anew.get(parent, parent)
                parts[uuid] = part
                # A row behind a compaction that hangs on one before it (the row after a
                # message stored anew, whose first row stood there; an answer to a call
                # made before a compaction that ran in the turn). Where the compaction
                # kept rows Claude Code has taken the others out: a message of the
                # person's or Claude's hangs on the last kept row then, and so here
                # behind the anchor, which the kept rows hang behind (they are shown
                # where they stood); any other row has no parent, and it goes on by
                # time. Nor has any row one where Claude Code has nothing from before
                # the compaction (a long file; an earlier compaction that kept rows).
                # (In a file it reads whole, whose compactions kept none, it follows
                # the row to before the compaction: so here.)
                if part and not boundary and parts.get(hangs, part) < part:
                    kept = keeps.get(part)
                    if not kept:
                        if long or keeps:
                            lost.add(uuid)
                    elif t not in ("user", "assistant") and kept[1] is not None and hangs not in kept[1]:
                        lost.add(uuid)
                    elif kept[0] in links and kept[0] != uuid:
                        links[uuid] = kept[0]
                if loaded_as(e) != "row":
                    # Never shown, and no place to go on from: what hangs on it hangs on
                    # the row before. (A line of a kind this daemon does not know is
                    # passed over the same way: the history goes on behind it.)
                    over.add(uuid)
                    continue
                last = uuid
                if e.get("isCompactSummary") and hangs == ends.get(part):
                    ends[part] = uuid
                if not (t == "system" and e.get("subtype") == "file_snapshot"):
                    stamps[uuid] = e.get("timestamp")
                if shown_entry(e) is not None:
                    places[uuid] = at
                # (For the calls of one message, see beside.)
                message = e.get("message") if isinstance(e.get("message"), dict) else {}
                content = message.get("content")
                word = schedule_word(e, content, calls)
                if word:
                    scheduled.append((uuid,) + word + (e.get("timestamp"),))
                if t == "assistant" and isinstance(message.get("id"), str):
                    said[uuid] = message["id"]
                    answers.setdefault(hangs, []).append(uuid)
                elif t == "user" and isinstance(content, list) and any(isinstance(b, dict) and b.get("type") == "tool_result" for b in content):
                    answers.setdefault(hangs, []).append(uuid)
        except OSError:
            return [], extras
        if last is None or emptied:
            return [], extras
        # Walk back from the last line: abandoned branches (rewinds) fall out.
        chain = []
        seen = set()
        times = {}
        damaged = 0
        leaf = anew.get(leaf, leaf)
        at = leaf if leaf in links and leaf not in over else last
        while at and at in links and at not in seen:
            seen.add(at)
            if at in places:
                chain.append(at)
            row, at, passed = at, links[at], set()
            while at in over and at not in passed:
                passed.add(at)
                at = links[at]
            if at and (at not in links or at in seen or row in lost):
                # The file lacks the row before this one: on from the newest row written
                # no later, when that is at most BRIDGE_MS older (see PickedUp.by_time).
                damaged += 1
                at, when = None, when_ms(stamps.get(row))
                for other, stamp in stamps.items() if when is not None else ():
                    if other not in seen:
                        if other not in times:
                            times[other] = when_ms(stamp)
                        # (Of two of one moment: the one that comes first in the file.)
                        if times[other] is not None and when - BRIDGE_MS <= times[other] <= when and (at is None or times[other] > times[at]):
                            at = other
                if at is None and row in lost:
                    # Nothing by time: Claude Code's conversation begins at this row.
                    # What is shown does not: the row stands behind a compaction, and
                    # the history goes on from that one as from any other (where it
                    # kept rows from the anchor they hang behind, else from its
                    # summary), on to what Claude Code no longer has. Read to here
                    # alone, a conversation of hours came back as its last turn.
                    kept = keeps.get(parts[row])
                    at = kept[0] if kept and kept[0] in links else ends.get(parts[row])
        if damaged:
            extras["damaged"] = damaged
        chain.reverse()
        chain = beside(chain, seen, said, answers, places)
        # A message stored anew that the way came through under its fresh number (by
        # time from a row with no parent: so Claude Code has the message, see
        # PickedUp.stands) is the message's one row, there, under the number it was
        # sent under (the pane knows it by that one). The row that has the number, the
        # message as it first stood, is not shown beside it: one message read as two.
        given = {again[uuid]: uuid for uuid in chain if uuid in again}  # (of several on the way: the last)
        if given:
            chain = [again.get(uuid, uuid) for uuid in chain if (given[again[uuid]] == uuid if uuid in again else uuid not in given)]
            for sent, uuid in given.items():
                places[sent], stored[sent] = places[uuid], uuid
        # Of the whole conversation as it is picked up, not of the entries shown alone: a
        # schedule made long before them still stands, one made on a course that was
        # gone back from does not.
        extras["schedules"] = [word[1:] for word in scheduled if word[0] in seen]
        cut = max(0, len(chain) - limit)
        out = []
        if cut:
            out.append({"type": "system", "subtype": "history_cut", "count": cut, "uuid": "history-cut"})
        for uuid in chain[cut:]:
            try:
                f.seek(places[uuid])
                line = history_line(f.readline()) or {}
            except OSError:
                line = {}
            # Claude Code may rewrite the file between the two passes: whatever line begins
            # at that place now is only taken when it is still the entry that was sought.
            # (By the file's own number: the entry shown may carry another, see shown_entry.)
            e = shown_entry(line) if line.get("uuid") == stored.get(uuid, uuid) else None
            if e is not None:
                out.append({k: uuid if k == "uuid" and uuid in stored else e[k] for k in KEEP_HISTORY_KEYS if k in e})
    return out, extras


def segment_rows(segment, links, over, anew, walls):
    """The rows a compaction kept, where its boundary says only where they begin and end
    (`preservedSegment` with no list beside it: an older shape, 2.1.328 writes both):
    walked from the last one back to the first by the rows read so far, past the lines
    Claude Code drops, as PickedUp.kept walks them. None where the walk does not come
    to the first (Claude Code hangs in none of them then; here such a boundary reads as
    it did before the walk was made: every row is taken for one it kept)."""
    if not isinstance(segment, dict):
        return None
    at, first, rows = segment.get("tailUuid"), segment.get("headUuid"), set()
    at, first = anew.get(at, at) if isinstance(at, str) else None, anew.get(first, first) if isinstance(first, str) else None
    passed = set()
    while at and at in links and at not in rows and at not in over:
        rows.add(at)
        if at == first:
            return rows
        if at in walls:
            break  # (a compaction's boundary names no parent)
        at = links[at]
        while at in over and at not in passed:
            passed.add(at)
            at = links[at]
    return None


def beside(chain, seen, said, answers, places):
    """A conversation's entries (`chain`, by who follows whom from its last one) with
    those that hang beside them put in: Claude makes several calls in one message, and
    the file hangs each call on the one before, each answer on its own call, and what
    comes next on the answer that was written last. Followed back from the end, the
    other answers are on no path, nor is a call whose answer came before the first
    one's (seen with 2.1.328: read back, one call of two read "interrupted" and the
    other was not there). So behind the last entry of each message of Claude's come the
    message's calls that are not on the path, and the answers to its calls that are
    not, as the file has them. `said`: the message each of Claude's entries is a part
    of; `answers`: what hangs on an entry, of those two kinds. Nothing else is taken in:
    what a rewind left behind is a message of the person's, or another message of
    Claude's."""
    out = []
    for at, uuid in enumerate(chain):
        out.append(uuid)
        message = said.get(uuid)
        if not message or (at + 1 < len(chain) and said.get(chain[at + 1]) == message):
            continue
        # From the message's entries on the path, back to its first.
        found = []
        look = []
        back = at
        while back >= 0 and said.get(chain[back]) == message:
            look.append(chain[back])
            back -= 1
        while look:
            for hung in answers.get(look.pop(), ()):
                if hung in seen or hung not in places:
                    continue
                if hung in said:
                    if said[hung] != message:
                        continue
                    look.append(hung)  # a call of the message: its answer hangs on it
                seen.add(hung)
                found.append(hung)
        out.extend(sorted(found, key=places.get))
    return out


# What agents did is most of what a long conversation's log held (11 agents: 29.8 MB of
# steps for a conversation of 0.09 MB), written at every daemon's start and each time the
# log starts over, and read by every pane that opens. Read back within these bounds:
AGENTS_READ = 40  # agents of a conversation whose steps are read back: the last ones
AGENTS_ALL = 200  # …and with the agents those started, no more files than this at one reading
AGENT_STEPS = 60  # of one agent's messages: the last ones
AGENT_TAIL = 4 << 20  # …of those in the last so many bytes of its file, its pictures not counted: the rest of it is not read
AGENT_READ = 32 << 20  # …and of the file as it is, pictures and all, no more than this (see pictures_out)
AGENTS_ROOM = 256 << 20  # …and of all the files of one reading together, so much beyond the last AGENT_TAIL of each
AGENT_STRING = 2000  # a string of an agent's step is cut to this in the log (one of the conversation's own: 16,000)
AGENT_DEPTH = 3  # agents started by agents, so deep
# What the log does not have of an agent is read when the pane asks for it, a page at a time (see steps_page):
STEPS_MOST = 200  # messages in one page, at most (AGENT_STEPS when no number is asked for)
STEPS_BYTES = 2 << 20  # …and about so much of them: a page of large messages is a shorter one
STEPS_READ = 16 << 20  # of the agent's file, so much is read for one page, its pictures not counted (AGENT_READ with them)
STEPS_PEEK = 1 << 16  # …and so much more, to say whether anything is before a page that is full
STEP_STRING = 16000  # a string of such a step is cut where one of the conversation's own is in the log


def lines_before(f, end, step, floor=0):
    """The whole lines of an open file that lie before the place `end`, from the last
    one back, each with the place it begins at: (place, line). Read `step` bytes at a
    time, so that a page of a long file costs what the page holds. `floor`: only the
    lines that begin after that place (one that begins there or before it is left out).
    The one loop that reads a file from its end (there were two, the same but for the
    places). A line of many reads is put together once, when its first byte is found:
    joined anew and searched anew at every read, one of 16 MB cost a second."""
    later = []  # of the line that is being read, the pieces found so far: the last one first
    while end > floor:
        size = min(step, end - floor)
        end -= size
        f.seek(end)
        pieces = f.read(size).split(b"\n")
        if len(pieces) > 1:
            # The line that was being read begins in this read, and the lines before it are whole.
            place = end + size - len(pieces[-1])
            found = [(place, b"".join([pieces[-1]] + later[::-1]))]
            for line in pieces[-2:0:-1]:
                place -= len(line) + 1
                found.append((place, line))
            yield from found
            later = []
        # The first is whole only at the file's start: it waits for the read before.
        later.append(pieces[0])
    if end == 0 and later:
        yield 0, b"".join(later[::-1])


def lines_back(f, step, most=None):
    """The whole lines of an open file from its last one back (see lines_before): a
    file's end is found without reading what is before it. `most`: only the lines
    within its last so many bytes (one that begins before them is left out)."""
    end = f.seek(0, os.SEEK_END)
    for _place, line in lines_before(f, end, step, max(0, end - most) if most else 0):
        yield line


def calls_in(entries):
    """The ids of the calls Claude made in these entries. Of what a file's lines hold
    where a message, its blocks or a call's id should be, only what is one counts: a
    call whose id was a list raised here, and the start that read the conversation
    back with it."""
    found = set()
    for e in entries:
        message = e.get("message") if e.get("type") == "assistant" else None
        content = message.get("content") if isinstance(message, dict) else None
        for block in content if isinstance(content, list) else ():
            if isinstance(block, dict) and block.get("type") == "tool_use" and isinstance(block.get("id"), str):
                found.add(block["id"])
    return found


def agent_started(e):
    """The call that started an agent and the agent's id, from the entry that answers the
    call: (tool_use_id, agent id), or None for any other entry."""
    res = e.get("toolUseResult")
    if not isinstance(res, dict) or not isinstance(res.get("agentId"), str):
        return None
    message = e.get("message")
    content = message.get("content") if isinstance(message, dict) else None
    if not isinstance(content, list):
        return None
    tool_id = next((b.get("tool_use_id") for b in content if isinstance(b, dict) and b.get("type") == "tool_result"), None)
    return (tool_id, res["agentId"]) if isinstance(tool_id, str) and tool_id else None


def agent_file(folder, agent_id, run=None):
    """The file Claude Code keeps of one agent of a session, in the session's folder
    (<session>/subagents/agent-<id>.jsonl), or None. The file is named by the id alone:
    letters, digits, "-" and "_", so nothing that names another folder; and neither it
    nor its folder is followed where a link leads out of the session's own.
    `run`: the agent is one of a workflow's run, whose agents' files are in a folder of
    the run's (<session>/subagents/workflows/<run id>/, seen live with 2.1.330: the
    `transcriptDir` of the call's answer). The path is made here, of the session's own
    folder and the run's id as a plain name (run_named): never of a path the wire said."""
    if not id_named(agent_id):
        return None
    if run is not None and not run_named(run):
        return None
    inside = ("subagents",) if run is None else ("subagents", "workflows", run)
    path = os.path.join(folder, *inside, "agent-%s.jsonl" % agent_id)
    if os.path.realpath(path) != os.path.join(os.path.realpath(folder), *inside, "agent-%s.jsonl" % agent_id):
        return None
    return path


PROMPT_READ = 1 << 18  # of an agent's file, so much of its start is read for what it was told
PROMPT_TEXTS = 8  # …and so many messages of it, at most


def agent_told(f):
    """What an agent was told as it began: the words of the messages its file has before
    its first own (a workflow's agent has two, seen live: the person's request as the
    harness relays it, then the task the script worked out for it), oldest first, each
    cut as a step's string is. Read from the start of the open file, PROMPT_READ of it
    at most; a line that is no message is passed over."""
    f.seek(0)
    head = f.read(PROMPT_READ + 1)
    lines = head.split(b"\n")
    if len(head) > PROMPT_READ:
        lines = lines[:-1]  # (the line the read ended in is not whole)
    told = []
    for raw in lines:
        if not raw.strip() or any(t in raw[:60] for t in SKIPPED):
            continue
        e = history_line(pictures_out(raw))
        if e is None or e.get("type") not in ("user", "assistant"):
            continue
        content = (e.get("message") or {}).get("content") if isinstance(e.get("message"), dict) else None
        if e["type"] == "assistant" or isinstance(content, list) and any(isinstance(b, dict) and b.get("type") == "tool_result" for b in content):
            break  # its own first message, or the answer to a call of its: what it was told is over
        text = content if isinstance(content, str) else "\n".join(
            b["text"] for b in content if isinstance(b, dict) and b.get("type") == "text" and isinstance(b.get("text"), str)) \
            if isinstance(content, list) else ""
        if text.strip():
            told.append(shrink(text, None, STEP_STRING))
        if len(told) >= PROMPT_TEXTS:
            break
    return told


SKIPPED = tuple(('"type":"%s"' % t).encode() for t in SKIP_HISTORY)


def agent_step(raw):
    """A line of an agent's file as one of its steps (a message of the agent's, or the
    answer to one of its calls), or None: the prompt it began with is none (the call's
    row has it), nor is Claude Code's bookkeeping."""
    # The bulky bookkeeping lines are dropped before they are parsed, and so is
    # whatever cannot be a message.
    if any(t in raw[:60] for t in SKIPPED):
        return None
    if b'"user"' not in raw and b'"assistant"' not in raw:
        return None
    e = history_line(raw)
    if e is None or e.get("type") not in ("user", "assistant"):
        return None
    # (A line whose `message` is no object is nobody's message: `"message":"x"` raised
    # here, and none of the agent's steps opened.)
    message = e.get("message")
    if not isinstance(message, dict):
        return None
    content = message.get("content")
    if e["type"] == "user" and not (isinstance(content, list) and any(
            isinstance(b, dict) and b.get("type") == "tool_result" for b in content)):
        return None
    return e


def step_shown(raw, tool_id):
    """A line of an agent's file as a page of its steps holds it: (the step as the log
    has one, its long strings cut; its length), or None for a line that is no step.
    And for one that cannot be read as a step, whatever it holds: no line stops the
    others from opening (a value nested two thousand deep is read by json and by
    nothing that walks it a call for each level)."""
    try:
        e = agent_step(raw)
        if e is None:
            return None
        step = shrink(as_logged(e, tool_id), None, STEP_STRING)
        return step, len(json.dumps(step))
    except Exception:
        return None


def as_logged(e, tool_id=None):
    """An agent's step as the log has it: what the pane reads of an entry, and the call
    that started the agent when it is named (`parent_tool_use_id`)."""
    out = {k: e[k] for k in KEEP_HISTORY_KEYS if k in e and k != "isSidechain"}
    if tool_id is not None:
        out["parent_tool_use_id"] = tool_id
    return out


def agent_history(folder, agent_id, tool_id, depth=0, seen=None, blobs=None, room=None):
    """What an agent did, as history entries that name the call that started it
    (`parent_tool_use_id`), the way a running agent's messages are forwarded. Claude Code
    keeps each agent's messages in a file of its own (see agent_file). Its last messages
    (see AGENT_STEPS), sought from the file's end; the prompt it began with is not among
    them (the call's row has it). `seen`: the agents read so far at this reading. Each
    file is read once, whoever names it (one that names itself was read three hundred
    times, and each of those as often again), and no more files than AGENTS_ALL.

    Of the file's end, AGENT_TAIL bytes with the pictures not counted: the log has
    none of their bytes, and counted, an agent that took sixty screenshots was read
    back with four of its last sixty steps (with larger ones, none). They are taken out
    before a line is read (see pictures_out), and of the file as it is no more than
    AGENT_READ is read; of all the files of one reading, AGENTS_ROOM beyond what was
    always read of each (`room`: what is left of that, in a list of its own; forty
    agents full of pictures would be more than a gigabyte read at every start).
    `blobs`: where the log keeps pictures; those in the file's last AGENT_TAIL bytes as
    it is are kept there, as they always were, and of those before them the size alone
    is said."""
    seen = set() if seen is None else seen
    room = [AGENTS_ROOM] if room is None else room
    path = agent_file(folder, agent_id)
    if not path or agent_id in seen or len(seen) >= AGENTS_ALL:
        return []
    seen.add(agent_id)
    kept = []
    read = held = 0
    try:
        # (As a file or not at all, like a page of its steps: a pipe under an agent's
        # name held the start that picked the conversation up, for good.)
        with opened_read(path) as f:
            end = f.seek(0, os.SEEK_END)
            for _place, raw in lines_before(f, end, 1 << 18, max(0, end - max(AGENT_TAIL, min(AGENT_READ, room[0])))):
                read += len(raw) + 1
                raw = pictures_out(raw, blobs if read <= AGENT_TAIL else None)
                held += len(raw) + 1
                if held > AGENT_TAIL:
                    break
                e = agent_step(raw)
                if e is None:
                    continue
                kept.append(e)
                if len(kept) >= AGENT_STEPS:
                    break
    except OSError:
        return []
    room[0] -= max(0, read - AGENT_TAIL)
    kept.reverse()
    out = []
    inner = []
    # An agent it started is read when the call that started it is among these messages:
    # known by the call's answer alone, its steps would have no row to stand under.
    calls = calls_in(kept)
    for e in kept:
        out.append(as_logged(e, tool_id))
        started = agent_started(e)
        if started and started[0] in calls and depth + 1 < AGENT_DEPTH:
            inner.append(started)
    # An agent's own agents: after it, so that the call each belongs to is there first.
    for inner_tool, inner_agent in inner:
        out.extend(agent_history(folder, inner_agent, inner_tool, depth + 1, seen, blobs, room))
    return out


def steps_page(folder, agent_id, before=None, limit=None, tool_id=None, run=None):
    """One page of what an agent of a session did, for the pane's "Steps": the log has an
    agent's last messages only, cut short (see AGENT_STEPS), and the rest is read when
    it is asked for. {"steps": the agent's steps, oldest first, each as the log has an
    agent's step (see as_logged; long strings cut as the conversation's own are,
    pictures left out), "before": where the page before this one ends, or None when
    nothing is before it}.

    `before` says where the page ends: nothing, at the file's end; a number, at that
    place of the file (the `before` of an answer: the page before it); anything else,
    before the step of that uuid (the oldest one the pane has from the log, whose place
    it does not know), and {"unknown": True} when the file has no such step. `limit`:
    how many steps, AGENT_STEPS when it is not said and never more than STEPS_MOST; a
    page also ends when it holds STEPS_BYTES, or when STEPS_READ of the file were read
    for it (AGENT_READ with its pictures, which are taken out before a line is read:
    see pictures_out): it may hold fewer steps, or none, its `before` is where the
    next page goes on, and "unread": True says that it ended there with steps still
    before it or a stretch of the file not looked at (it ended by the steps kept
    alone: sixty steps of 4 MB were 240 MB read, thirty of 16 MB most of the half
    minute the pane gives a call). {"missing": True}: the agent has no file here (see
    agent_file).

    `run`: the agent is one of a workflow's run (agent_file). The log has none of its
    steps and the call's row not its prompt: a page from the file's end (no `before`)
    says what the agent was told too ("told": see agent_told).

    The file is opened as a file or not at all (opened_read): a pipe under an agent's
    name was waited for, by a command the pane gives half a minute."""
    path = agent_file(folder, agent_id, run)
    try:
        limit = int(limit or 0)
    except (TypeError, ValueError):
        limit = 0
    limit = min(limit, STEPS_MOST) if limit > 0 else AGENT_STEPS
    sought = None if before is None or re.fullmatch(r"\d+", str(before)) else str(before).encode("utf-8", "replace")
    steps, held, read, first, full = [], 0, 0, None, False
    told = None  # what a workflow's agent was told, with its last page
    whole = 0  # what was read of the file as it is, where `read` leaves the pictures out
    short = False  # the page ended by what was read for it, not by what it holds
    try:
        if not path:
            raise OSError("no such agent")
        with opened_read(path) as f:
            if run is not None and before is None:
                told = agent_told(f)
            f.seek(0, os.SEEK_END)
            end = f.tell() if before is None or sought is not None else min(int(before), f.tell())
            for place, raw in lines_before(f, end, 1 << 18):
                if sought is not None:
                    # Before the step the pane has: found by its number, from the file's end.
                    read += len(raw) + 1
                    if sought in raw and (history_line(pictures_out(raw)) or {}).get("uuid") == sought.decode("utf-8", "replace"):
                        sought, read = None, 0
                    elif read > STEPS_READ * 4:
                        break
                    continue
                whole += len(raw) + 1
                raw = pictures_out(raw)
                read += len(raw) + 1
                shown = step_shown(raw, tool_id)
                if full:
                    # Whether anything is before a page that is full: a step is, and
                    # the file's first line says that nothing is; looked for so far.
                    if shown is not None or read > STEPS_PEEK:
                        break
                elif shown is not None:
                    steps.append(shown[0])
                    held += shown[1]
                    first = place
                    if len(steps) >= limit or held >= STEPS_BYTES:
                        full, read = True, 0
                    elif read > STEPS_READ or whole > AGENT_READ:
                        short, full, read = True, True, 0
                elif read > STEPS_READ or whole > AGENT_READ:
                    first = place  # the next page goes on before this line
                    short = True
                    break
            else:
                first = None  # the file's first line was reached: nothing is before this page
    except (OSError, ValueError):
        return {"steps": [], "before": None, "missing": True}
    if sought is not None:
        return {"steps": [], "before": None, "unknown": True}
    steps.reverse()
    return dict({"steps": steps, "before": first}, **({"unread": True} if short and first is not None else {}),
                **({"told": told} if told is not None else {}))


def spent_since(result):
    """What Claude Code says a turn's end cost by itself, in dollars: the sum, over the
    models that worked, of `costUSD` in the `result`'s `model_usage_since_last_result`
    (2.1.328, its own word for it: "Sum it over a conversation's results instead of
    subtracting modelUsage totals", whatever a resume or a kill does to the totals).
    None where the result does not say: an older Claude Code, a word that is no such
    thing, a model named without its cost."""
    since = result.get("model_usage_since_last_result")
    if not isinstance(since, dict):
        return None
    costs = [use.get("costUSD") if isinstance(use, dict) else None for use in since.values()]
    if not all(isinstance(cost, (int, float)) and not isinstance(cost, bool) for cost in costs):
        return None
    return float(sum(costs))


def history_line(raw):
    """One line of a transcript file as an object, or None."""
    try:
        e = json.loads(raw.decode("utf-8", "replace"))
    except Exception:
        return None
    return e if isinstance(e, dict) else None


def sent_under(e):
    """The number a line of a session's file was sent under, where the file has the line
    under another; None for any other line. As Claude Code reads the three itself
    (2.1.328, from the program's text): a message a turn took in (a queued command's
    `source_uuid`), a slash command it ran by itself, headless (`submitUuid`, on the
    first of the command's `system` / `local_command` rows), a message stored anew
    under a fresh number (`sentAsUuid`). The pane knows the message by this one."""
    t = e.get("type")
    if t == "attachment":
        att = e.get("attachment")
        under = att.get("source_uuid") if isinstance(att, dict) and att.get("type") == "queued_command" else None
    else:
        under = e.get("submitUuid") if t == "system" else e.get("sentAsUuid") if t == "user" else None
    return under if isinstance(under, str) and under else None


def shown_entry(e):
    """A transcript line as the entry the pane shows, or None for a line it does not show."""
    t = e.get("type")
    if t == "system" and e.get("subtype") == "local_command" and sent_under(e) and isinstance(e.get("content"), str):
        # A slash command of the person's that Claude Code ran by itself: its account of
        # the command, under a number of its own. Shown as the person's line, under
        # the number it was sent under (the pane reads the account as it reads a
        # command typed in a terminal). Read back as a note, the line had no row: the
        # pane took a command that was run for one never taken, put it back into the
        # box, and Enter ran it again.
        return {"type": "user", "uuid": sent_under(e), "timestamp": e.get("timestamp"), "message": {"role": "user", "content": e["content"]}}
    if t in ("user", "assistant", "system"):
        return e
    if t == "attachment":
        # A message typed while Claude worked is kept as a queued command, under a number
        # Claude Code made for it. The number it was sent under is beside it
        # (source_uuid, 2.1.328), and that one is the row's: the pane's row of the
        # message has it, and so does everything the log says of the message (what came
        # after it, a rewind to before it). `origin`: who wrote it (a person's words
        # that begin like one of Claude Code's own wrappers are shown as theirs).
        att = e.get("attachment") if isinstance(e.get("attachment"), dict) else {}
        prompt = att.get("prompt")
        if att.get("type") == "queued_command" and prompt and not att.get("isMeta"):
            # (A number that is no word is none, as for whoever else asks: sent_under.)
            shown = {"type": "user", "uuid": sent_under(e) or e.get("uuid"), "timestamp": e.get("timestamp"),
                     "message": {"role": "user", "content": prompt}}
            if isinstance(att.get("origin"), dict):
                shown["origin"] = att["origin"]
            return shown
    return None


NEWS_TAG = re.compile(r"<([a-z][a-z-]*)>")


def news_tags(content):
    """The tags of news of a task (a message's <task-notification>), a name to what is in
    it, each read where Claude Code puts it: one after another from the start. A report
    (<result>) and what a watch saw (<event>) hold anything, tags of the news's own kind
    too: each goes to its last closing tag, and nothing in it is the news's own. (The
    pane reads them so: store.js `newsTags`.)"""
    begins, ends = content.find("<task-notification>"), content.rfind("</task-notification>")
    told = content[begins + len("<task-notification>"):ends] if 0 <= begins < ends else ""
    tags = {}
    at = 0
    while True:
        found = NEWS_TAG.search(told, at)
        if not found:
            return tags
        name, at = found.group(1), found.end()
        closing = "</%s>" % name
        to = told.rfind(closing) if name in ("result", "event") else told.find(closing, at)
        if to < at:
            continue  # (never closed: no tag, and what follows it is looked at)
        tags.setdefault(name, told[at:to])
        at = to + len(closing)


def in_tags(text):
    """What a "!" line printed, as it stands between the tags of what Claude is told of
    it: `&`, `<` and `>` as entities, the ampersand first, as Claude Code's own "!"
    writes its two parts (2.1.328, `nn`) and reads them back (`R_`; the pane: store.js
    `unescaped`). The command itself is written as it is, there too. Written raw, an
    output that named the tags closed them for whoever read it, and a terminal that
    picked the conversation up showed an output's literal `&lt;` as `<`. The log's own
    account of the line (`bash_done`) has the output as it was."""
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


# How Claude Code's own account of what the person ran begins in a session's file: a "!"
# line as the daemon tells it, a slash command.
WRAPPED = ("<bash-input>", "<command-name>", "<command-message>")


def words_of(e):
    """What the person wrote in an entry of a session's file, whole, as the pane's row of
    it reads (the parts that are text, a line each), or None where it has no words of
    theirs: none at all, or Claude Code's account of a command (the row then reads
    what was typed, which is not what the file has). For the box, when the
    conversation goes back to before the message: the log's copy is cut in its middle
    beyond 60,000 characters."""
    content = ((shown_entry(e) or {}).get("message") or {}).get("content")
    if isinstance(content, list):
        content = "\n".join(part["text"] for part in content if isinstance(part, dict) and part.get("type") == "text" and isinstance(part.get("text"), str))
    if not isinstance(content, str) or not content or content.lstrip().startswith(WRAPPED):
        return None
    return content


def parent_of(path, uuid, found=None):
    """The chain entry before the one with this uuid: None when it is the first, False when
    the file does not have it. A message that a turn took in while it ran is in the file
    under a number of Claude Code's, with the one it was sent under beside it (see
    shown_entry): found by either. `found`: a list that takes the entry itself."""
    return entries_before(path, [uuid], found).get(uuid, False)


def entries_before(path, uuids, found=None, view=None):
    """parent_of for several messages in one reading of the file: each one's entry before
    it in the conversation as Claude Code has it (None: it is the first), by its uuid;
    without those the file does not have. Not always the parent the file names (see
    PickedUp.before): that one may be a line Claude Code drops, or the summary of a
    compaction that kept rows, which Claude Code puts between. Told to end the
    conversation at the summary, it would end it before the rows that were kept.
    `view`: the file as whoever asks has read it so far (it keeps the lines asked for)."""
    wanted = list(dict.fromkeys(u for u in uuids if u and isinstance(u, str)))
    parents = {}
    if not path or not wanted:
        return parents
    mine = view is None
    view = PickedUp(path, wanted) if mine else view
    try:
        for uuid in wanted:
            row = view.row(uuid)
            if row is not None:
                row = view.stands(uuid, row)
                if found is not None and uuid in view.lines_of:
                    found.append(view.lines_of[uuid])
                # (What a compaction's boundary came after is beside it: see read_history.)
                parents[uuid] = view.goes_before(row) or row.logical or None
    finally:
        if mine:
            view.close()
    return parents


# What is said of the files of a message a turn took in (see turn_that_took_in).
TAKEN_IN = ("this message was sent while Claude worked, and Claude Code keeps the files only as they were when a turn began: "
            "go back to the message that began that turn")


def turn_that_took_in(path, uuid):
    """For a message that a turn took in while it ran (see shown_entry): the message that
    began that turn, by its uuid ("" where the file does not say); None for any other
    message. Claude Code keeps a file checkpoint where a turn begins and nowhere else,
    and writes each into the session's file with the message it is of: asked to put the
    files back to before a message it took in, it says "No file checkpoint found",
    under the number the message was sent under and under the one it made for it alike
    (seen with 2.1.328)."""
    began = ""
    try:
        with io.TextIOWrapper(opened_read(path, linked=True), encoding="utf-8", errors="replace") as f:
            for line in f:
                # A cheap look before parsing: a checkpoint's line, or one with the id.
                if "file-history-snapshot" not in line[:80] and uuid not in line:
                    continue
                try:
                    e = json.loads(line)
                except Exception:
                    continue
                if e.get("type") == "file-history-snapshot":
                    began = e.get("messageId") or began
                    continue
                att = e.get("attachment") if e.get("type") == "attachment" else None
                if isinstance(att, dict) and att.get("type") == "queued_command" and uuid in (e.get("uuid"), att.get("source_uuid")):
                    return began
    except (OSError, TypeError):
        pass
    return None


def ends_with(path, uuid, most=4 << 20):
    """Whether a session file has that message among its last entries (its last four
    megabytes: the bulky lines of a turn are written before its messages)."""
    try:
        with opened_read(path, linked=True) as f:
            f.seek(0, 2)
            f.seek(max(0, f.tell() - most))
            return uuid.encode("utf-8", "replace") in f.read()
    except OSError:
        return False


def said_back(path):
    """The entries of a session's file that are of the conversation, from the last one
    back (as read_history takes them: no bookkeeping line, none of an agent's). Read
    from the file's end, only as far as whoever asks goes."""
    with opened_read(path, linked=True) as f:
        for raw in lines_back(f, 1 << 16):
            if any(t in raw[:60] for t in SKIPPED):
                continue
            e = history_line(raw) or {}
            # (A row is known by a word, as read_history takes it: one whose `uuid` is a
            # list was looked up by it, by whoever walked these.)
            if e.get("uuid") and isinstance(e["uuid"], str) and not e.get("isSidechain"):
                yield e


def ends_at(path):
    """Where a conversation's file ends, by the uuid of the entry Claude Code picks the
    conversation up at when nobody names a cut (the entry read_history walks back
    from): the file's last one, or the one a checkpoint names (see PickedUp.leaf).
    None where it has none or cannot be read."""
    view = PickedUp(path)
    try:
        return view.leaf()
    finally:
        view.close()


def went_on_from(path, uuid):
    """Whether a session's file has an entry written after the one named and hung on it:
    the conversation went on from there."""
    try:
        for e in said_back(path) if uuid else ():
            if e["uuid"] == uuid:
                break
            if uuid in (e.get("parentUuid"), e.get("logicalParentUuid")):
                return True
    except (OSError, TypeError):
        pass
    return False


def behind_cut(path, at, was):
    """What a conversation's file has behind a rewind's cut (the entry `at`) on the cut's
    own course, where the file ends in it: the file's last row, by its uuid; None where
    the file does not end so.
    Such rows were written by the Claude Code that was started on the cut, with no
    turn (a turn's end takes the cut out): his "!" lines, and whatever Claude Code
    notes by itself. `was`: where the file ended when the cut was made (`at_end`): what
    was gone back from hangs on the cut too, and is none of these; of a cut with no
    such mark nothing is said. Read from the file's end, as far back as the cut."""
    rows, last = {}, None
    try:
        for e in said_back(path) if at and was else ():
            last = last or e
            rows[e["uuid"]] = e
            if e["uuid"] == at:
                break
        else:
            return None
    except (OSError, TypeError):
        return None
    uuid, passed = last["uuid"], set()
    while uuid != at:
        e = rows.get(uuid)
        if e is None or uuid in passed or uuid == was:
            return None  # (it ends on another course, or on the one that was gone back from)
        passed.add(uuid)
        # (A parent that is no word is none: the row hangs on nothing, and so not on the cut.)
        uuid = e.get("parentUuid") if isinstance(e.get("parentUuid"), str) else None
    return last["uuid"] if passed else None


def picked_up(path, uuid):
    """Whether Claude Code has the entry named when it picks a conversation's file up. It
    follows `parentUuid` alone, back from where the file ends (see ends_at), and where
    the conversation was compacted the entry that begins what was kept names none: what
    it came after is beside it (`logicalParentUuid`), which read_history follows, so
    the pane shows what Claude Code no longer has. Told to end the conversation at an
    entry it did not load (`--resume-session-at`), Claude Code says "No message found
    with message.uuid of: …" and leaves with 1 (2.1.328, seen). Read from the file's
    end, as far back as the chain goes."""
    return bool(uuid) and any(had == uuid for had in picked(path))


def picked(path, view=None):
    """The entries Claude Code has when it picks a conversation's file up (see
    picked_up and PickedUp), by their uuids, from the one it picks it up at back.
    `view`: the file as whoever asks has read it so far."""
    mine = view is None
    view = PickedUp(path) if mine else view
    try:
        leaf = view.leaf()
        if leaf:
            yield from view.chain(leaf)
    finally:
        if mine:
            view.close()

# ---------------------------------------------------------------------------------------------
# A session's file as Claude Code has it once it has picked the conversation up
#
# What the daemon says of a conversation's file (where it ends, which entries Claude Code
# has, what stands before a message) is said as Claude Code's own loader reads it: where
# the two differ the person is refused a "Go back" that would work, or allowed one after
# which Claude Code leaves at once. The loader's rules (2.1.328: read from the program,
# and each one asked of it: started with `--resume-session-at <uuid>` and no message, it
# says "No message found…" exactly of a row it does not have):
#
# - Its rows are the lines of type user, assistant, attachment and system. A `progress`
#   line (older versions wrote them, with a uuid others hang on) is dropped, and so is a
#   message of the person's or Claude's that is damaged: what hangs on such a line hangs
#   on the row before it (see loaded_as).
# - It starts from the file's last row, or from a checkpoint (a `last-prompt` line that
#   names a row, `leafUuid`): see PickedUp.leaf.
# - From there it follows `parentUuid`. A row whose parent it lacks goes on from the
#   newest row written before it, when that one is at most five seconds older
#   (BRIDGE_MS); else the conversation begins there.
# - A compaction's boundary names no parent: what was before it is gone, but for the
#   rows the compaction kept (`compactMetadata.preservedMessages`, or the older
#   `preservedSegment`; 2.1.328's /compact writes both, and keeps Claude's last message).
#   Those are hung in behind the summary (the "anchor"): the first on the anchor, each
#   next on the one before, and what the file hangs on the anchor on the last of them.
# - A message stored anew stands in the file under a fresh number, the one it was sent
#   under beside it (`sentAsUuid`), and what is written after it hangs on the SENT number
#   (the writer goes on from the message as it has it). The loader gives the row its
#   sent number back, unless it has a row under that number when it comes to the line
#   (`Htn(row, rows so far)`): then the row keeps the fresh number, and the sent one is
#   the earlier row's. Which rows it has by then is a matter of how it reads the file:
#   every line of a file of up to SKIP_OVER bytes; of a longer one nothing from before
#   its last compaction that kept no rows, and from before one that kept rows only
#   those, and what a row behind it hangs on (the first row of a message stored anew,
#   as soon as a row follows the message: taken as read here). A message is stored
#   anew when its first row stands before a compaction (it opened the turn that the
#   compaction ran in, and is given again to a Claude Code that resumed): so in a
#   short file, and behind a compaction that kept rows, the sent number stays the
#   first row's, which then goes with the compaction like any row before it (what
#   hung on it hangs on the last kept row), and the row stored anew is a branch that
#   nothing follows.
# - Rows are taken out only at the end of the load, and only where a compaction kept
#   rows: in a short file whose compactions kept none, a row behind the compaction
#   that hangs on one before it (the row after a message stored anew does) is followed
#   there, past the boundary and the summary.

# The lines of a session's file that are neither a row nor a checkpoint, by how they begin
# (see SKIP_HISTORY: bulky, and dropped before they are parsed).
BESIDE = tuple(('"type":"%s"' % t).encode() for t in SKIP_HISTORY if t not in ("last-prompt", "progress"))
BRIDGE_MS = 5000
# Claude Code's loader reads a file up to this long whole; of a longer one it passes over
# what stands before the last compaction (2.1.328: `yue=5242880`, `dropPreBoundaryEntries`).
# Unless its environment says not to (`CLAUDE_CODE_DISABLE_PRECOMPACT_SKIP`): then a
# longer file is read whole too, and thinned before a row of it is taken (`Gsn`,
# behind `xe.length>yue`): the rows that the file's last row (no side chain's) does not
# hang on, by its chain of parents, are dropped where they are half the file's bytes
# or more, but for some that hang on a row of that chain. Taken here as read whole
# all the same. That holds for a message stored anew that a row
# follows: what follows hangs on its sent number, so its first row is on the chain
# and stays, and the row keeps the fresh number. It does not hold where that message
# is the file's last row: its first row, before the compaction, is off the chain and
# goes, and the loader gives the row its sent number where this reader keeps the
# fresh one (the case left open behind a compaction that kept rows in a file that is
# not read whole, here too). READ_WHOLE: whether its environment says so, as the daemon
# of the Claude Code spoken of says it (Daemon.transcript); None: this process's own
# environment says it.
SKIP_OVER = 5 << 20
READ_WHOLE = None


def whole_said(env):
    """Whether an environment tells Claude Code's loader to read every file whole (as
    the program reads the word: 1, true, yes, on)."""
    return str(env.get("CLAUDE_CODE_DISABLE_PRECOMPACT_SKIP") or "").strip().lower() in ("1", "true", "yes", "on")


def read_whole(size):
    """Whether Claude Code's loader reads a session's file of that many bytes whole (a
    long one that its environment has it read whole is thinned after: see SKIP_OVER)."""
    return size <= SKIP_OVER or (whole_said(os.environ) if READ_WHOLE is None else READ_WHOLE)
# The checkpoint before a file's last row is looked for in so much of the file before that
# row: Claude Code writes one with every request it makes, and a file of a version that
# wrote none would be read to its start for nothing, at every look.
MARK_BACK = 8 << 20
UNREAD = object()


def loaded_as(e):
    """How Claude Code's loader takes a line of a session's file: "row", one of the
    conversation's (the person's, Claude's, an attachment, a system note); "over", a
    line with a uuid that it drops, and hangs what hung on it on the row before (a
    `progress` line; a message of the person's or Claude's with no message in it, or
    with content it cannot read: text that is blank where Claude's, no list, a list
    with nothing that has a type); None, bookkeeping."""
    t, uuid = e.get("type"), e.get("uuid")
    if not isinstance(uuid, str) or not uuid:
        return None
    if t == "progress":
        return "over"
    if t not in ("user", "assistant", "attachment", "system"):
        return None
    if t in ("user", "assistant"):
        message = e.get("message")
        content = message.get("content") if isinstance(message, dict) else None
        if isinstance(content, str):
            if t == "assistant" and not content.strip():
                return "over"
        elif not isinstance(content, list) or (content and not any(isinstance(b, dict) and isinstance(b.get("type"), str) for b in content)):
            return "over"
    return "row"


class Row:
    """A line of a session's file that others may hang on, as PickedUp keeps it."""

    __slots__ = ("uuid", "n", "place", "parent", "logical", "how", "type", "stamp", "side", "snapshot", "ends", "boundary", "summary", "kept", "ms", "under")

    def __init__(self, e, how, n, place):
        t = e.get("type")
        att = e.get("attachment") if t == "attachment" and isinstance(e.get("attachment"), dict) else {}
        self.uuid, self.n, self.place, self.how, self.type = e["uuid"], n, place, how, t
        self.parent = e["parentUuid"] if isinstance(e.get("parentUuid"), str) and e["parentUuid"] else None
        self.logical = e["logicalParentUuid"] if isinstance(e.get("logicalParentUuid"), str) and e["logicalParentUuid"] else None
        self.stamp = e.get("timestamp")
        self.side = bool(e.get("isSidechain"))
        self.boundary = t == "system" and e.get("subtype") == "compact_boundary"
        self.summary = bool(e.get("isCompactSummary"))
        self.kept = e.get("compactMetadata") if self.boundary else None
        self.snapshot = t == "system" and e.get("subtype") == "file_snapshot"
        # A conversation ends in none of these: an agent's row, a snapshot of the files,
        # the briefing of a copy, a line Claude Code drops.
        self.ends = how == "row" and not self.side and not self.snapshot and att.get("type") != "fork_briefing"
        self.ms = UNREAD
        # For a message stored anew: the number it was sent under (`uuid` is that one
        # once the row is known to be the number's: see PickedUp.settle).
        self.under = None

    def when(self):
        if self.ms is UNREAD:
            self.ms = when_ms(self.stamp)
        return self.ms


class PickedUp:
    """A session's file as Claude Code has it once it has picked the conversation up (the
    rules: above). Read from the file's end, a line at a time and only as far back as
    whoever asks goes: a conversation's file runs to hundreds of megabytes, and what is
    asked is nearly always of its last turns. Nothing here reads beyond the last
    compaction but for the rows that compaction kept, a message that is looked for by
    its uuid (`row`), a file that is damaged, and the two cases of a message stored
    anew (`settle`: whose the number is that it was sent under; `all_there`: a short
    file whose compactions kept no rows)."""

    def __init__(self, path, wanted=()):
        self.wanted = set(wanted)  # the uuids whose lines are kept whole (see entries_before)
        self.lines_of = {}  # …those lines, by the uuid asked for
        self.rows = {}  # uuid -> Row, of every row passed so far
        self.sent = {}  # the uuid a message was sent under -> the Row of the turn's note of it (see shown_entry)
        # The number a message stored anew was sent under -> its Row (of several, the
        # first in the file), until it is known whose the number is (see settle).
        self.anew = {}
        self.again = {}  # the number a message stored anew was sent under -> the Rows stored anew under it, of those passed so far
        self.way = UNREAD  # the rows of the conversation Claude Code picks up, by uuid (see stands)
        self.whole = True  # Claude Code's loader reads the file whole (see SKIP_OVER)
        self.keeps = False  # a compaction passed so far kept rows
        self.there = UNREAD
        self.marks = []  # the checkpoints passed so far, the newest first: (which line from the end, the line)
        self.boundary = None  # the file's last compaction, once it is passed
        self.last = None  # the file's last row that a conversation ends in, once it is passed
        self.n = 0  # lines read
        self.place = 0  # where the line read last begins
        self.empty = False  # a checkpoint says that the conversation was emptied
        self.all_kept = self.picked = UNREAD
        try:
            self.f = opened_read(path, linked=True)
            size = self.f.seek(0, os.SEEK_END)
            self.lines, self.whole = lines_before(self.f, size, 1 << 16), read_whole(size)
        except (OSError, TypeError):
            self.f, self.lines = None, iter(())

    def close(self):
        if self.f:
            self.f.close()
        self.f, self.lines = None, iter(())

    def more(self):
        """Reads one line more, towards the file's start; False once there is none."""
        try:
            self.place, raw = next(self.lines)
        except (StopIteration, OSError):
            self.close()
            self.given()
            return False
        self.n += 1
        if any(t in raw[:60] for t in BESIDE):
            return True
        e = history_line(raw)
        if e is None:
            return True
        if e.get("type") == "last-prompt":
            self.marks.append((self.n, e))
            return True
        how = loaded_as(e)
        # (A row written twice: the later line is the one Claude Code keeps.)
        if how is None or e["uuid"] in self.rows:
            return True
        # The number a message stored anew was sent under has a row before it: its own.
        if self.anew.pop(e["uuid"], None) is not None and e["uuid"] in self.wanted:
            self.lines_of.pop(e["uuid"], None)  # (the line of this row, not of the one stored anew)
        row = self.rows[e["uuid"]] = Row(e, how, self.n, self.place)
        under = sent_under(e)
        if under:
            self.sent.setdefault(under, row)
            if row.type == "user":
                row.under = under
                self.again.setdefault(under, []).append(row)
                if under not in self.rows:
                    self.anew[under] = row  # (of several, the first in the file)
        for uuid in (row.uuid, under):
            if uuid in self.wanted:
                self.lines_of.setdefault(uuid, e)
        if row.boundary:
            if isinstance(row.kept, dict) and (row.kept.get("preservedMessages") or row.kept.get("preservedSegment")):
                self.keeps = True
            elif not self.whole:
                # Of a long file nothing before this is read: whatever number a
                # message behind it was sent under is that message's.
                self.given()
        if row.boundary and self.boundary is None:
            self.boundary = row
        if self.last is None and row.ends:
            self.last = row
        return True

    def row(self, uuid):
        """The row with that uuid, or the one that was sent under it (see sent_under: a
        message a turn took in, a command Claude Code ran by itself, a message stored
        anew), wherever the file has it; None where it has none."""
        while uuid not in self.rows and uuid not in self.sent and self.more():
            pass
        self.settle(uuid)
        return self.settled(self.rows.get(uuid) or self.sent.get(uuid))

    def stands(self, uuid, row):
        """The row of the message the pane knows by `uuid`: `row` (see row), but for a
        message stored anew that Claude Code has under its fresh number, the sent one
        being another row's (the message as it first stood, before a compaction: see
        the rules above). Where the conversation Claude Code picks up comes through
        the row stored anew, the message is that row: read_history shows it there,
        once, under the number it was sent under, and what stands before it is what
        stands before that row. (Of several on the way: the last.) Asked of the first
        row, a "Go back" that works was refused: Claude Code has nothing before it."""
        others = [one for one in self.again.get(uuid, ()) if one is not row and one.uuid != uuid]
        if others and self.way is UNREAD:
            self.way = set(self.chain(self.leaf()))
        # (Where the compaction kept the message's first row and Claude Code's chain
        # holds it too, the message is that row: answered with the later copy, a "Go
        # back" ended the conversation AT the message, which stayed on screen and
        # went into the box as well.)
        if others and row is not None and row.uuid in self.way:
            return row
        # (Read from the file's end: the first of the list is the last in the file.)
        return next((one for one in others if one.uuid in self.way), row)

    def given(self, anew=None):
        """The messages stored anew that are still asked after (or those named) are
        given the numbers they were sent under: Claude Code's loader has no row under
        such a number when it comes to the message."""
        for under, row in (self.anew if anew is None else anew).items():
            row.uuid = under
            self.rows.setdefault(under, row)
        if anew is None:
            self.anew = {}

    def settle(self, uuid):
        """Whose a number is that a message stored anew was sent under (see the rules
        above): the file is read on until a row under the number comes, which keeps
        it, or to where the loader reads nothing more, and the message has it."""
        while uuid in self.anew and uuid not in self.rows and self.more():
            pass
        if uuid in self.anew:
            self.given({uuid: self.anew.pop(uuid)})

    def settled(self, row):
        """The row, under the number Claude Code has it under."""
        if row is not None and row.under:
            self.settle(row.under)
        return row

    def near(self, uuid):
        """The row with that uuid when it is one written after the last compaction (or one
        that was read already); None for any other. Nothing before a compaction is
        looked for: Claude Code has none of it but what the compaction kept (see kept).
        But for the number a message stored anew was sent under (see settle), and for
        a file of which Claude Code has all (see all_there)."""
        while uuid not in self.rows and self.boundary is None and self.more():
            pass
        self.settle(uuid)
        if uuid not in self.rows and self.boundary is not None:
            self.all_there()
        return self.settled(self.rows.get(uuid))

    def all_there(self):
        """Whether Claude Code has what stands before the file's last compaction too:
        it reads a file of up to SKIP_OVER bytes whole, and takes the rows before the
        last compaction out again only where a compaction of the file kept rows (see
        the rules above). The file is read whole for it."""
        if self.there is UNREAD:
            self.there = False
            if self.whole:
                while not self.keeps and self.more():
                    pass
                self.there = not self.keeps
        return self.there

    def above(self, row, look=None):
        """The row's parent as Claude Code reads it from the file: by `parentUuid`, past
        every line it drops (see loaded_as)."""
        parent, passed = row.parent, set()
        while parent and parent not in passed:
            passed.add(parent)
            over = (look or self.near)(parent)
            if over is None or over.how != "over":
                break
            parent = over.parent
        return parent

    def kept(self):
        """What the file's last compaction kept of the conversation before it, as Claude
        Code hangs it in: (the anchor, the kept rows' uuids from the first on), or None
        where it kept nothing. By the list the boundary carries
        (`compactMetadata.preservedMessages`), else by its `preservedSegment`, walked
        from its last row back to its first. Where the file lacks one of the rows named
        (or the walk does not reach the first), Claude Code hangs in none of them."""
        if self.all_kept is not UNREAD:
            return self.all_kept
        self.all_kept = None
        while self.boundary is None and self.more():
            pass
        meta = self.boundary.kept if self.boundary is not None and isinstance(self.boundary.kept, dict) else {}
        listed, segment = meta.get("preservedMessages"), meta.get("preservedSegment")
        anchor, rows = None, []
        if listed:
            uuids = listed.get("uuids") if isinstance(listed, dict) else None
            if isinstance(uuids, list) and all(isinstance(u, str) for u in uuids):
                anchor, rows = listed.get("anchorUuid"), list(uuids)
        elif isinstance(segment, dict):
            anchor, at, walked = segment.get("anchorUuid"), segment.get("tailUuid"), []
            while isinstance(at, str) and at not in walked:
                one = self.row(at)
                if one is None or one.how != "row":
                    break
                walked.append(at)
                if at == segment.get("headUuid"):
                    rows = walked[::-1]
                    break
                at = self.above(one, self.row)
        if rows and isinstance(anchor, str) and all(self.row(u) is not None and u in self.rows and self.rows[u].how == "row" for u in rows):
            self.all_kept = (anchor, rows)
        return self.all_kept

    def has(self, row):
        """Whether Claude Code has the row: one of the conversation's own, written after
        the last compaction or kept by it."""
        if row.how != "row" or row.side:
            return False
        if self.boundary is None or row.n <= self.boundary.n:
            return True
        kept = self.kept()
        return row.uuid in kept[1] if kept else self.all_there()

    def find(self, uuid):
        """The row with that uuid when Claude Code has it (see has), else None."""
        row = self.near(uuid)
        if row is None and self.boundary is not None:
            kept = self.kept()
            row = self.rows.get(uuid) if kept and uuid in kept[1] else None
        return row if row is not None and self.has(row) else None

    def before(self, row):
        """The row Claude Code hangs this one on once it has loaded the file, by uuid (None:
        on none): its parent as the file has it (see above), but for what a compaction
        kept: the first kept row hangs on the anchor, each next on the one before, and
        what the file hangs on the anchor hangs on the last of them. So does a message
        of the person's or Claude's whose parent went with the compaction. (Of a row
        Claude Code does not have: the parent the file names.)"""
        behind = self.boundary is not None and row.n > self.boundary.n
        kept = self.kept() if behind else None
        if behind:
            if not kept or row.uuid not in kept[1]:
                return self.above(row, self.row)
            at = kept[1].index(row.uuid)
            return kept[1][at - 1] if at else kept[0]
        parent = self.above(row)
        if not parent:
            return None
        one = self.near(parent)
        if one is None or (self.boundary is not None and one.n > self.boundary.n):
            # (Not among the rows after the compaction: one it took, where the file has it at all.)
            kept = self.kept()
            if kept and parent not in kept[1] and row.type in ("user", "assistant") and self.row(parent) is not None:
                return kept[1][-1]
        elif one.boundary or one.summary:
            kept = self.kept()
            if kept and parent == kept[0]:
                return kept[1][-1]
        return parent

    def by_time(self, row, seen):
        """Where Claude Code goes on from a row whose parent it lacks: the newest of its
        rows written no later than this one and not yet on the way (`seen`), when it
        is at most BRIDGE_MS older (of two of one moment: the one that comes first in
        the file); else None, and the conversation begins at this row. Not an agent's
        row, nor a snapshot of the files."""
        at = row.when()
        if at is None:
            return None
        while self.boundary is None and self.more():
            pass
        self.kept()
        self.all_there()
        for under in list(self.anew):
            self.settle(under)
        best = None
        for other in list(self.rows.values()):
            if other.uuid in seen or other.snapshot or not self.has(other):
                continue
            t = other.when()
            if t is not None and t <= at and (best is None or (t, other.n) > (best.when(), best.n)):
                best = other
        return best.uuid if best is not None and at - best.when() <= BRIDGE_MS else None

    def leaf(self):
        """Where Claude Code picks the conversation up: the row its conversation is
        followed back from, by uuid; None where it has none. The file's last row, but
        for what a checkpoint says (the newest `last-prompt` line that names a row,
        `leafUuid`, with no compaction after it):
        - one written by a rewind (`explicit`) with no row after it: there. Another
          host's rewind writes it; so does a terminal's.
        - one that names no row, written so (`leafUuid: null`, `explicit`), with no row
          after it: the conversation was emptied (`empty`).
        - any other, when the file's last row does not come after the row it names:
          there (rows written on another course since, with no checkpoint of their own:
          a turn that died as it began). Unless the last compaction kept rows and the
          checkpoint names no message of the person's or Claude's: then the last row.
        Claude Code has more rules where its own flags are on, and for a file that ends
        in snapshots: not followed here."""
        if self.picked is not UNREAD:
            return self.picked
        self.picked = None
        while self.last is None and self.more():
            pass
        last, named, explicit, told = self.settled(self.last), None, False, False
        # The checkpoints after the last row, as they were written. (Whoever asked
        # something else first may have read the file further back: by their lines.)
        for n, mark in self.marks[::-1]:
            if last is not None and n > last.n:
                continue
            leaf = mark.get("leafUuid")
            if leaf and isinstance(leaf, str):
                explicit, named, told, self.empty = mark.get("explicit") is True or (explicit and leaf == named), leaf, True, False
            elif "leafUuid" in mark and leaf is None and mark.get("explicit") is True:
                explicit, named, told, self.empty = False, None, True, True
        if last is None or self.empty:
            return None
        # None of them says where: the newest one before the last row does, when no
        # compaction came since (looked for no further back than MARK_BACK).
        at = 0
        while not told:
            if at == len(self.marks) and (self.boundary is not None or self.place <= last.place - MARK_BACK or not self.more()):
                break
            for n, mark in self.marks[at:]:
                at += 1
                if n > last.n and not told and (self.boundary is None or n < self.boundary.n):
                    leaf = mark.get("leafUuid")
                    told = "leafUuid" in mark and (bool(leaf) or mark.get("explicit") is True)
                    named = leaf if leaf and isinstance(leaf, str) else None
            if self.boundary is not None and at == len(self.marks):
                break
        self.picked = last.uuid
        row = self.find(named) if named and named != last.uuid else None
        if row is not None and (explicit or not any(uuid == named for uuid in self.chain(last.uuid))):
            if explicit or self.kept() is None or row.type in ("user", "assistant"):
                self.picked = named
        return self.picked

    def chain(self, start):
        """The rows Claude Code has when its conversation is followed back from the row
        `start`, by their uuids, `start` first."""
        seen = set()
        at = start
        while at and at not in seen:
            row = self.find(at)
            # (Under the number Claude Code has it under: a message stored anew is
            # found by the one it stands under in the file too.)
            if row is None or row.uuid in seen:
                break
            at = row.uuid
            seen.add(at)
            yield at
            at = self.before(row)
            if at and (at in seen or self.find(at) is None):
                at = self.by_time(row, seen)

    def goes_before(self, row):
        """The entry before a message in the conversation as Claude Code has it, by uuid;
        None when it is the first (see before). For a row whose parent Claude Code
        lacks: what it goes on from by time (see by_time), which is said of the
        conversation as it is followed back from where Claude Code picks it up."""
        parent = self.before(row)
        if parent and self.find(parent) is None and self.has(row):
            back = self.chain(self.leaf())
            for uuid in back:
                if uuid == row.uuid:
                    return next(back, None)
        return parent


# In place of where a cut's file ended, for a cut that has no such mark: one kept by a
# build from before the mark (see Cut). None is a mark: the file had no end to name.
UNMARKED = object()


class Cut:
    """A rewind's cut, as a slot keeps it. `at`: the entry the conversation ends at until
    a turn is said after it (None: no cut stands). `end`: where the conversation's file
    ended when the cut was made, by which a start knows whether the cut still holds
    (UNMARKED: not said). `copy`: the slot holds a copy that has not begun (/fork,
    "Fork from here"; its first turn names it, see Daemon.on_init), cut where it was
    cut. `refused`: the entry a Claude Code said it does not have when told to end the
    conversation there, as the daemon that asks heard it (None for whoever reads a
    slot's state file alone: it is not kept there).

    One value, asked by its methods. A slot's options keep it under three keys (`at`,
    `at_end`, `fork`), which are what the slot's state file and `status` say, to the
    pane and to a daemon of another build: read from them in one place (`kept`) and
    written to them in one (`keep`)."""

    __slots__ = ("at", "end", "copy", "refused")
    # What the options keep of it: each field's key there, and the field where the key is absent.
    KEPT = {"at": ("at", None), "end": ("at_end", UNMARKED), "copy": ("fork", False)}

    def __init__(self, at=None, end=UNMARKED, copy=False, refused=None):
        self.at, self.end, self.copy, self.refused = at, end, copy, refused

    @classmethod
    def kept(cls, opts, refused=None):
        """The cut a slot's options keep."""
        return cls(refused=refused, **{field: opts.get(key, absent) for field, (key, absent) in cls.KEPT.items()})

    @classmethod
    def keep(cls, opts, **fields):
        """Writes the fields named into a slot's options, in the order they are named,
        and none of the others: each is written alone, as it changes (the thread that
        reads Claude Code writes too: a turn's end takes the cut out, a copy's first
        turn names it). A field as it is where nothing is kept takes its key out."""
        for field, value in fields.items():
            key, absent = cls.KEPT[field]
            if value is absent or (field != "end" and not value):
                opts.pop(key, None)
            else:
                opts[key] = value

    @property
    def was(self):
        """Where the file ended when the cut was made, or None: not known."""
        return None if self.end is UNMARKED else self.end

    def flags(self):
        """What a Claude Code that resumes the conversation is told of it. A rewound
        conversation ends at `at` until something new is said after it. A copy: any
        start before its first turn is a start of the copy: without the flag it would
        resume the conversation it was made from, and the next message would cut
        that one at `at`. (An entry's name is the file's word, and an argument here:
        one that begins with a dash is not passed on, as a conversation's is not:
        see session_named.)"""
        at = self.at if isinstance(self.at, str) and not an_option(self.at) else None
        return (["--resume-session-at", at] if at else []) + (["--fork-session"] if self.copy else [])

    def has(self, uuid, picked):
        """Whether Claude Code has the entry named, and so can end the conversation there:
        it is among the entries Claude Code picks up (`picked(uuid)`, see picked_up), and
        not the one a start already failed on (`refused`: Claude Code said itself that
        it does not have it). The one rule for a cut that is to be made and for one
        that is kept, whoever asks."""
        return bool(uuid) and uuid != self.refused and picked(uuid)

    def fails(self, path):
        """Why the cut no longer holds for the conversation's file, or None while it does.
        "moved": the file no longer ends where it ended when the cut was made (not
        asked of a copy: it is cut where it was cut, whatever the conversation it is
        made from went on to; nor of a cut that has no mark yet, see
        Daemon.cut_undone). "gone": Claude Code does not have the cut's entry (see
        has: an entry from before a compaction; for a copy, also one of a course its
        original went back from since; one it was told to end the conversation at,
        and refused). Told such a cut Claude Code left at once, at every start: the
        conversation could not be started any more. Asked by a daemon of its own cut,
        and of a slot's kept one by whoever says what a start is given (see
        started_with)."""
        if not self.copy and self.end is not UNMARKED and ends_at(path) != self.end:
            return "moved"
        return None if self.has(self.at, lambda uuid: picked_up(path, uuid)) else "gone"

    def said(self, why, path):
        """What the pane is told of the cut once it was taken out for why it `fails`, or
        None: nothing. Undone because the file moved, the conversation went on from
        where it ended before the cut, and what was gone back from is part of it
        again: said where that is so. (What this slot's own Claude Code wrote behind
        the cut, a "!" line, hangs on the cut: nothing went on from the old end.)"""
        if why == "gone":
            return CUT_GONE
        return WENT_ON if went_on_from(path, self.was) else None


# How Claude Code says that it has no such entry (see picked_up), before the entry's uuid.
NOT_FOUND = "No message found with message.uuid of: "


def not_found(text):
    """The entry Claude Code says it does not have, by its uuid, from a line of its
    stderr or an error its `result` names; None for any other words."""
    named = text.partition(NOT_FOUND)[2].split() if isinstance(text, str) else ()
    return named[0] if named else None


# In place of a conversation's name, where Claude Code is started over: the one the slot
# has, whichever that is once the Claude Code before is gone (see Daemon.start_over).
SAME = object()

# What the pane is told when a cut was undone (see Daemon.cut_undone).
WENT_ON = ("This conversation went on somewhere else after you went back to an earlier message, so that point no longer "
           "holds. It is shown whole, as it is now.")
# …and when it named an entry Claude Code does not pick up (see picked_up).
CUT_GONE = ("Claude Code no longer has this conversation as it was where you went back to: it keeps only what came after "
            "the last compaction. It is shown as it is now.")
# What a rewind to such an entry is answered, before anything is ended (the pane writes "Could not rewind: " before it).
NOT_KEPT = ("Claude Code no longer has this conversation as it was before that message: it keeps only what came after "
            "the last compaction. Nothing was changed.")


# How long a process whose arguments read empty is given to show them, read by read (a
# tenth of a second in all; the last read is the last word).
STARTING_NAPS = (0.001, 0.002, 0.005, 0.01, 0.02, 0.03, 0.03, None)


def arguments_of(pid, unknown=()):
    """The arguments a process was started with; none when it is gone (or only its
    number is left, waiting to be collected). `unknown`: what to answer where nobody
    can be asked (no /proc, and `ps` did not run)."""
    if os.path.isdir("/proc/self"):
        for nap in STARTING_NAPS:
            try:
                with open("/proc/%d/cmdline" % pid, "rb") as f:
                    raw = f.read(1 << 16)
            except OSError:
                return []
            if raw:
                return raw.rstrip(b"\0").decode("utf-8", "replace").split("\0")
            # None: it is over, or it was started this very moment. While a process turns
            # into the program it was started as, its arguments read empty (seen for 19 of
            # 400 processes asked right after their start, for up to 5 ms): taken for gone,
            # a live Claude Code was left running beside the next one. So one that is
            # still there, and is no kernel's own, is asked again after a moment.
            stat = stat_of(pid)
            if nap is None or not stat or stat[0] in (b"Z", b"X", b"x") or stat[1] == 2:
                break
            time.sleep(nap)
        return []
    try:
        res = subprocess.run(["ps", "-ww", "-o", "command=", "-p", str(pid)], capture_output=True, text=True, timeout=5)
        text = res.stdout.strip()
        return [] if not text or text.startswith("(") or "<defunct>" in text else text.split()
    except Exception:
        return list(unknown)


def processes():
    """This user's processes, each with its arguments. Linux has them in /proc; elsewhere
    `ps` is asked once, and its answer is cut at spaces (enough to find a flag and the
    value behind it)."""
    out = []
    uid = os.getuid()
    if os.path.isdir("/proc/self"):
        for name in os.listdir("/proc"):
            if not name.isdigit():
                continue
            try:
                if os.stat("/proc/" + name).st_uid != uid:
                    continue
            except OSError:
                continue
            args = arguments_of(int(name))
            if args:
                out.append((int(name), args))
        return out
    try:
        res = subprocess.run(["ps", "-x", "-ww", "-U", str(uid), "-o", "pid=,command="], capture_output=True, text=True, timeout=5)
        for line in res.stdout.split("\n"):
            words = line.split()
            if len(words) > 1 and words[0].isdigit():
                out.append((int(words[0]), words[1:]))
    except Exception:
        pass
    return out


def names_session(args, session_id):
    """Where a command line picks up this conversation (`--resume ID`, `--session-id ID`):
    the place of that flag among its arguments, or -1."""
    for i, arg in enumerate(args):
        if arg in ("--resume", "-r", "--session-id") and args[i + 1:i + 2] == [session_id]:
            return i
        if arg in ("--resume=" + session_id, "--session-id=" + session_id):
            return i
    return -1


def headless(args):
    """Whether a command line is Claude Code as a daemon starts it."""
    return ("stream-json" in args[args.index("--input-format") + 1:][:1] if "--input-format" in args else False) \
        and "--permission-prompt-tool" in args


# This file by its base name: as it is in the mod's folder, and as the pane installs it
# (bridge_<hash>.py; an earlier build wrote bridge-<hash>.py).
BRIDGE_FILE = re.compile(r"bridge([-_][0-9a-f]+)?\.py")


# How a daemon is started from the copy the pane placed (bridge_<hash>.py in the state
# folder): python is given this line, the file's path behind it. The file is read once,
# held against the hash in its name, and what was read is run as the file itself would
# be. Started by its path, python ran whatever stood under the name at that moment: the
# pane checks the copy when it asks how to start (transport.js `LOAD`), and the start
# comes a moment later, in a terminal. (One line, no blank in it: where there is no
# /proc a process's arguments are read from `ps`, line by line and cut at blanks.)
CHECKED = ("_s=__import__('sys');_p=_s.argv[1];_b=open(_p,'rb').read();"
           "__import__('hashlib').sha256(_b).hexdigest()[:16]==_p[-19:-3]or(_s.exit('my-claude:the-helper-is-not-there-as-it-was-placed'));"
           "_s.argv=_s.argv[1:];__file__=_p;exec(compile(_b,_p,'exec'))")
PLACED_FILE = re.compile(r"bridge_[0-9a-f]{16}\.py")


def started_by(path):
    """What python is given to run this file as a daemon: the file itself where it is the
    mod's own (a person at a shell, the tests), the checked start where it is the pane's
    copy (see CHECKED)."""
    return ["-I", "-c", CHECKED, path] if PLACED_FILE.fullmatch(os.path.basename(path)) else ["-I", path]


def kept_from_claude():
    """Settings for the Claude Code a daemon starts on a conversation: every write under
    the state folder denied. What stands there is run or believed outside any sandbox
    and with no card: the pane's helper and its compiled form, `trusted.json`, each
    slot's `meta.json` (the arguments of its next start), the logs. Claude Code has
    nothing to write there. As a rule for the file tools (`Edit(//…)`: two slashes,
    from the root of the file system; it covers Write as well), and for the sandbox
    its commands run in (`sandbox.filesystem.denyWrite`, which goes before what the
    sandbox is allowed). A command that runs outside the sandbox is held by neither:
    that one needs a card, or a rule or a mode of the person's that lets it through
    (auto mode and bypass give no card). Nor is a tool of an MCP server that writes
    files: it is none of Claude Code's file tools, and runs in no sandbox."""
    places = [os.path.abspath(STATE)]
    places += [place for place in [os.path.realpath(STATE)] if place not in places]
    return {"permissions": {"deny": [denied(place) for place in places]},
            "sandbox": {"filesystem": {"denyWrite": list(places)}}}


def denied(place):
    """The rule that denies every write under a folder. (Its name is part of a pattern
    there: written as Claude Code writes a folder into a rule of its own, each
    character a pattern reads as more than itself behind a backslash. A state folder
    under "br[1]ck" denied "br1ck", and its own folder not. And the pattern is what a
    rule holds: Claude Code reads the rule first, where it takes the backslash from
    before a parenthesis and one of every two (2.1.328, read from the program's text:
    its reader of a rule, and its writer, which escapes for the pattern and then for
    the rule). Written for the pattern alone, a folder with a backslash in its name
    was not the one denied, though Claude Code listed the rule back in the daemon's
    words; and one with a bracket or a star was denied and listed in other words,
    its backslashes twice: "not held", in red, at every start. See rules_read. A
    question mark stays as it is, as in Claude Code's own writer: its matcher takes
    a backslash before one for a "[" and an anchor, which no path matches, and the
    rule, listed back in the daemon's words, denied nothing. Bare it is any one
    character: the folder, and one that differs from it there alone.)"""
    pattern = "/%s/**" % re.sub(r"([\\\[\]()|+^$*])", r"\\\1", place)
    return "Edit(%s)" % pattern.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


# Claude Code's own table of the flags that take the word behind them, whatever it is
# (2.1.328, read from the program's text: the scan by which it finds `--settings` before
# anything else is read, `eagerParseCliFlag`). (Its two other tables, of the flags that take
# more words or may take one, pass only words that begin with no "-": none of them is
# `--settings` or `--`, so they change nothing here. The tests hold this against all three.)
TAKES_ONE = frozenset((
    "--prefill --prefill-b64 --deep-link-repo --deep-link-last-fetch --deep-link-cwd-b64 --handle-uri --settings "
    "--managed-settings --initialize-fields --setting-sources --client-data-url --watch-artifact "
    "--watch-artifact-no-autoreact --team-name --agent-id --agent-name --agent-color --parent-session-id "
    "--lead-verify-key --agent-type --model --agent --routine --effort --fast-mode --permission-mode "
    "--inherit-permission-mode --proactivity --debug-file --system-prompt --system-prompt-file "
    "--append-system-prompt --append-system-prompt-file --system-prompt-snapshot --append-subagent-system-prompt "
    "--append-subagent-system-prompt-file --plan-mode-instructions --permission-prompt-tool --permission-prompts "
    "--json-schema --fallback-model --advisor --agents --name -n --allowedTools --allowed-tools --disallowedTools "
    "--disallowed-tools --tools --add-dir --mcp-config --betas --file --channels "
    "--dangerously-load-development-channels --plugin-dir --plugin-dir-no-mcp --plugin-url "
    "--remote-control-session-name-prefix --exec -m --sdk-url --thinking --thinking-display --max-thinking-tokens "
    "--max-turns --max-budget-usd --task-budget --autocompact --rewind-files --resume-session-at "
    "--resume-drops-turn --workload --output-format --input-format --teammate-mode --messaging-socket-path "
    "--session-id --environment --pool --ref --on-branch --correlation-id --metadata --forward-home-settings "
    "--project-config-root --attach-serve --runner-declares --session-began-as-copy"
).split())


def settings_named(args):
    """Where a command line names settings, as Claude Code finds them (see TAKES_ONE):
    the place of each `--settings=…` and of each `--settings` that has a word behind
    it, up to a lone `--`, and not where the word is what the flag before it takes
    (`--append-system-prompt --settings`: a prompt of that one word). Claude Code reads
    the last of them, alone."""
    found = []
    n = 0
    while n < len(args):
        word = args[n]
        if word == "--":
            break
        if word.startswith("--settings="):
            found.append(n)
        elif word == "--settings" and n + 1 < len(args):
            found.append(n)
            n += 1
        elif word in TAKES_ONE:
            n += 1
        n += 1
    return found


RULE = "my-claude's rule that it may not write in my-claude's own folder (%s)"
# Said in red, once (see Daemon.say_unruled). Refused as a layer: only a conversation
# that names settings of its own is given one. Not held: asked of every start.
NOT_TAKEN = "Claude Code did not take " + RULE + ": %s. Your own --settings hold as you wrote them. /restart tries again."
NOT_HELD = "Claude Code does not hold " + RULE + ": %s."
MANAGED_ONLY = "this machine's managed settings allow only their own permission rules"
NOT_AMONG = "it is not among the rules Claude Code lists. /restart tries again"
STARTED_AGAIN = "Claude Code was started again meanwhile"


def with_denial(args):
    """A conversation's own arguments for a start, and whether the daemon's denial
    (kept_from_claude) is still to be given to the Claude Code they start, as a layer.
    Claude Code reads one `--settings`, the last (see settings_named). Where the
    person named none, the daemon's own stands before his arguments, in force from
    Claude Code's first moment (behind them it was the word a flag of his without one
    took, or stood past his `--`). Where he named some, they go as he gave them
    (merged into a copy of his, the denial changed what his file meant), and the
    denial goes as a layer of its own once Claude Code runs (Daemon.start:
    `apply_flag_settings`, before any message; Claude Code joins the lists of the two).
    Each argument as a word, here for whoever asks: a start, and a terminal's (one
    that was no string raised there, in `status --cut`, where a start took it)."""
    args = [str(a) for a in args]
    if settings_named(args):
        return args, True
    return ["--settings", json.dumps(kept_from_claude())] + args, False


# The permission modes: the pane's own list (store.js `PERMISSION_MODES`; held against it
# in test/test_d25b_gone.py).
MODES = ("default", "acceptEdits", "plan", "auto", "bypassPermissions", "dontAsk")


# The program's own word for a mode that the pane knows by another name (2.1.331).
MODE_WORDS = {"manual": "default"}
# The program's two flags that take no value: written with one (`…=false`), each is an
# option the program does not know, and it does not start (2.1.331: see mode_given).
NO_VALUE = ("--dangerously-skip-permissions=", "--allow-dangerously-skip-permissions=")


def mode_given(words):
    """The permission mode Claude Code takes from the words of a start, or None: by the
    program's own rules (2.1.331, read from its text: ledger 26Q2), not by what the
    words look like. `--dangerously-skip-permissions` is "bypass permissions" and
    wins over any `--permission-mode` (the program tries the flag first): beside
    `--permission-mode plan` the daemon and the pane said plan, and the program ran
    in bypass. Else what stands behind the last `--permission-mode` (also written
    as one word, `--permission-mode=plan`), `manual` being the program's word for
    "default". A value that is no mode, or none at all: the program does not start,
    and no mode is named (the pane showed the last one that WAS a mode for a start
    that never came). What stands behind `--` is the prompt.
    Which option takes the word behind it, whatever that word looks like, is Claude
    Code's own table (TAKES_ONE, as settings_named reads it: a conversation named
    "--", a folder named as an option). The daemon had a list of its own for this,
    of the eleven it writes itself: `--append-system-prompt --permission-mode plan`
    (a prompt of one word, and "plan" the message) read as plan, and so did 80 more.
    The options that MAY take a word (`--resume`, `--prompt-suggestions`) take none
    that begins with "-", so they change nothing here (the program's parser,
    2.1.331: `parseOptions`). And the flag written with a value
    (`--dangerously-skip-permissions=false`) is to that parser an option it does
    not know: the program does not start, and no mode is named.
    The pane reads a start's own line by the same rules (store.js `modeGiven`): the
    two are held to ONE table of argument lists (test/d26-modes.json), each in a test
    file of its own."""
    # (Each argument as a word, as a start gives it to the program: see with_denial.)
    words = [str(word) for word in words] if isinstance(words, (list, tuple)) else []
    given, skips = None, False
    n = 0
    while n < len(words):
        word = words[n]
        n += 1
        if word == "--":
            break
        if word == "--dangerously-skip-permissions":
            skips = True
        elif word.startswith(NO_VALUE):
            return None
        elif word == "--permission-mode" or word.startswith("--permission-mode="):
            if word != "--permission-mode":
                mode = word[len("--permission-mode="):]
            elif n < len(words):
                mode = words[n]
                n += 1
            else:
                return None
            mode = MODE_WORDS.get(mode, mode)
            if mode not in MODES:
                return None
            given = mode
        elif word in TAKES_ONE:
            n += 1
    return "bypassPermissions" if skips else given


def pane_daemon(args):
    """Whether a command line is a pane's daemon, of whatever slot: this file, told to
    `serve` (the line cmd_ensure names; "serve" alone is herdr-core's word too), or told
    to start the daemon itself, which keeps that line (`ensure --spawn`)."""
    return ("serve" in args or "--spawn" in args) and any(BRIDGE_FILE.fullmatch(os.path.basename(a)) for a in args)


def runs_claude(args):
    """Whether a command line's program is Claude Code: `claude` by its base name, the
    program itself or the script an interpreter was given (node …/claude; cli.js of the
    npm package). Or the file that name is a link to as Claude Code's own installer
    lays it out, named by its version (…/claude/versions/2.1.328): Claude Code starts
    itself by that file, and one that had a conversation open so was nobody's (see
    holder_of). Not whatever has "claude" among its arguments: the pane's own short
    commands lie in my-claude and name a conversation the same way (`ensure … --resume
    ID`), and so does the command that opens a terminal for one."""
    script = next((a for a in args[1:] if not a.startswith("-")), "")
    for arg in (args[0], script) if args else ():
        if os.path.basename(arg) == "claude" or (os.path.basename(arg) == "cli.js" and "claude-code" in arg):
            return True
        if arg.split("/")[-3:-1] == ["claude", "versions"]:
            return True
    return False


# A blank as Claude Code's scan of a message has it: JavaScript's \s, spelled out. Python's
# own \s lacks U+FEFF and has six that JavaScript's has not (`/dl/report<U+FEFF>@.env`
# went out bare and was read as two files). The pane has the same list (input.js `BLANK`).
BLANKS = "\t\n\x0b\x0c\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
BLANK = re.compile("[%s]" % BLANKS)
# An "@" where Claude Code begins a name: after a blank, or after one of four marks.
NAME_BEGINS = re.compile("[%s\u3002\u3001\uff1f\uff01]@" % BLANKS)
# An "@agent-name" where Claude Code's scan for agents finds one: it reads the message
# whole, so after a mark also inside a word and between quotation marks (input.js `AGENT`).
NAME_AGENT = re.compile("[%s\u3002\u3001\uff1f\uff01]@agent-[0-9A-Za-z_:.@-]" % BLANKS)
# A word that begins with "/" between two blanks: where Claude Code looks for a command or
# a skill named in a message, which no quotation mark keeps it from (input.js `SLASH_WORD`).
NAME_SLASH = re.compile("[%s]/[^%s]*[%s]" % (BLANKS, BLANKS, BLANKS))
# Written bare, a name is read up to the last of A-Z, a-z, 0-9 or "_" in it (a folder:
# before its last "/"): `@notes.` is the file `notes`.
WHOLE_BARE = re.compile(r"[0-9A-Za-z_]/?\Z")


def unnamed(path):
    """Why a file's path cannot be written into a message as a mention that Claude Code
    reads as that path and nothing else ("a … in its name"), or None when it can. A
    quote mark ends a name in quotes, and what follows is read as written. And Claude
    Code takes a name in quotes whole and then ALSO every word of the message that
    begins with "@", the words between the quotes too (`@"README.md @~/.ssh/key"` is two
    files, the second read with no card): a name with a blank and an "@" where a word
    begins has no form at all. And the name it found Claude Code reads only up to a "#"
    and without the blanks at its ends, in quotes too (seen live, 2.1.328: `@note#2.txt`
    attached the file `note`, `@"sp "` the file `sp`): another file than the one named.
    The pane's rule is the same one (input.js `unnamed`; both are fed the same names in
    test/mention11-names.test.mjs). See Daemon.user_frame."""
    if '"' in path:
        return 'a " in its name'
    if "#" in path:
        return 'a "#" in its name'
    if BLANK.match(path[:1]) or BLANK.match(path[-1:]):
        return "a blank at an end of its name"
    if BLANK.search(path) and NAME_BEGINS.search(path):
        return 'a blank and an "@" in its name'
    # (An agent to Claude Code in every form, and no file.)
    if path.endswith(" (agent)"):
        return 'a name that ends in " (agent)"'
    # (The file, and an agent besides: `NAME_AGENT`.)
    if NAME_AGENT.search(path):
        return 'an "@agent-" after \u3002\u3001\uff1f or \uff01 in its name'
    # (Claude Code takes "@[" for the start of a reference that is no file and blanks it
    # out before it looks for names: of `x@[y]z` it reads the file `x`.)
    if "@[" in path:
        return 'an "@[" in its name'
    # (A command or a skill of the session besides, if one is called so: `@"a /deploy b"`.)
    if NAME_SLASH.search(path):
        return 'a word that begins with "/" in its name'
    return None


def named_whole(path):
    """Whether a file's path can be named to Claude Code as a mention at all."""
    return unnamed(path) is None


def mention(path):
    """A file's path as a mention (`@path`; `@"a path"` when it holds a blank, would not
    be read to its end bare, holds a ":" (bare, "server:uri" is also a resource of an
    MCP server to Claude Code), or begins with "agent-" (bare, one of the session's
    agents) or with "[" (bare, the "@[" of `unnamed`)), or None when it has none. The
    pane's rule for a file is the same one (input.js `mention`)."""
    if unnamed(path):
        return None
    quoted = BLANK.search(path) or not WHOLE_BARE.search(path) or ":" in path or path.startswith(("agent-", "["))
    return '@"%s"' % path if quoted else "@" + path


def way_in(args):
    """Whether a command line is a program the person's own commands come through: the
    app (herdr-app; "Herdr" on a Mac), herdr-core (it runs a pane's senders on Claude's
    machine, and every terminal), or ssh's server. That one names itself where its
    arguments were ("sshd: name@pts/0", "sshd-session: name [priv]"): the word before
    the colon. See Daemon.from_claude."""
    name = os.path.basename(args[0].split(":")[0]).lower() if args else ""
    return name in ("herdr", "herdr-app", "herdr-core", "sshd", "sshd-session")


def holder_of(session_id):
    """A Claude Code of this user that has this conversation open, as (pid, arguments):
    one in a terminal (`claude --resume ID`, as /terminal starts it or the person did),
    or a headless one that belongs to no slot any more. None when nobody has. Looked for
    among the processes once, at a start that resumes: two that write one session file
    spoil it."""
    for pid, args in processes():
        at = names_session(args, session_id)
        # (One that copies the conversation writes a file of its own.)
        if at > 0 and pid != os.getpid() and "--fork-session" not in args and runs_claude(args):
            return pid, args
    return None


def stop_other_holders(session_id, keep):
    """A conversation picked up here may still have a process in another pane's slot (a tab
    closed while Claude worked): that one stops first, or two would write one session file."""
    root = os.path.join(STATE, "slots")
    try:
        names = os.listdir(root)
    except OSError:
        return
    for name in names:
        # Whether a daemon lives there is asked first, and the slot's meta is read only
        # then: every slot there ever was is looked at, at every start that resumes, and
        # nearly all of them hold no daemon (no pid file: one name asked after, where
        # a file was read and parsed). A name that is no slot's is nobody's: asked
        # after as a slot it would end this start (see tidy_state).
        if name == keep or not slot_named(name) or not daemon_pid(name):
            continue
        meta = read_json(os.path.join(root, name, "meta.json"), {}) or {}
        if meta.get("session_id") != session_id:
            continue
        # A copy that has not had its first turn still goes by the name of the
        # conversation it copies, and writes a file of its own: it holds nothing.
        if Cut.kept(meta.get("opts") or {}).copy:
            continue
        try:
            # Asked to wait: its Claude Code is gone when it answers (a daemon from before
            # that could be asked answers at once, and is waited for below all the same).
            talk(name, {"op": "stop", "wait": True}, timeout=15)
            for _ in range(80):
                if not daemon_pid(name):
                    break
                time.sleep(0.1)
        except Exception:
            pass


def linked(*parts):
    """The one question asked of a folder of my-claude's own, named by its parts under
    the state folder: is it, or a folder on the way to it, a link? The link, or None.
    Whatever is written or emptied there goes by it: the tidying (tidied), and all
    that is done for a slot (no_link). (Where the state folder itself is, by a link
    or not, is the person's to say.)"""
    path = STATE
    for part in parts:
        path = os.path.join(path, part)
        if os.path.islink(path):
            return path
    return None


# What is said of a slot whose folder is a link, or stands under a `slots` that is one,
# and of a link under one of the names in a slot's folder; of a second name of another
# file there (a hard link); and of what is no file there (a pipe, a folder). The pane
# shows it behind "Not connected: ", and tries again: so each says what the thing is,
# in a word that means one thing ("link" is also what the pane has to the machine),
# and what to do.
NOT_SERVED = "%s is %s, and my-claude serves nothing through one: remove it"
NO_LINK = NOT_SERVED % ("%s", "a symlink")
NO_SECOND = NOT_SERVED % ("%s", "a second name of another file")
NO_PIPE = NOT_SERVED % ("%s", "a pipe")
NO_FOLDER = NOT_SERVED % ("%s", "a folder")
# (Of the cache nothing is served: it is where the helper keeps what it worked out.)
NO_CACHE = "%s is a symlink, and my-claude keeps nothing through one: remove it"
NO_FILE = "%s is not a file, and my-claude serves nothing through it: remove it"


def no_file(path, mode=None):
    """What is said of what is no file under a slot's name, by what it is (`mode`: as
    it was found; looked up where not given)."""
    if mode is None:
        try:
            mode = os.lstat(path).st_mode
        except OSError:
            mode = 0
    return (NO_FOLDER if stat.S_ISDIR(mode) else NO_PIPE if stat.S_ISFIFO(mode) else NO_FILE) % path
# The names in a slot's folder that are opened to be written (the rest is put in its
# place whole, a link there with it: see opened_new, write_json). `seen` is a reader's.
OPENED = ("lock", "pid", "events.jsonl", "events.jsonl.again", "bridge.log", "blobs", "seen")


def no_link(slot):
    """Why nothing is served or written for a slot: its folder, or `slots` itself, is a
    link (see linked), and the folder it names is the person's, whatever stands in it;
    or a link stands under one of the names a daemon opens in it (OPENED), or a file
    there has another name besides, or what stands there is no file (see not_own).
    None for any other slot. A daemon took that folder to 0700 and wrote its lock, its log and
    its socket there; then the daemon alone refused, in a line on a terminal's
    stderr, while `ensure` answered a start at every try, and the lock, a tail's
    mark, `ensure --spawn`'s log and `handed` were still written through the link.
    So `ensure` asks here, and says it to the pane, and the daemon before it makes
    anything; slot_locked, cmd_handed and tail.py ask after the folder alone, by
    `linked` (tail.py by the same two looks: it imports nothing of this file). And
    what is opened in a slot keeps to its name whoever looked (see opened_own)."""
    link = linked("slots", slot)
    return NO_LINK % link if link else next((why for why in (not_own("slots", slot, name) for name in OPENED) if why), None)


def not_own(*parts):
    """Why the file named by its parts under the state folder is not opened to be
    written (see opened_own), in the words the pane is told: a link stands there, or
    a second name of another file (a hard link), or what is no file (a pipe, which
    whoever opens it waits at; a folder: `blobs` is one). None for a file of its own,
    and where nothing stands."""
    path = os.path.join(STATE, *parts)
    try:
        found = os.lstat(path)
    except OSError:
        return None
    if stat.S_ISLNK(found.st_mode):
        return NO_LINK % path
    if stat.S_ISREG(found.st_mode):
        return NO_SECOND % path if found.st_nlink > 1 else None
    return None if parts[-1] == "blobs" and stat.S_ISDIR(found.st_mode) else no_file(path, found.st_mode)


def tidied(*parts):
    """A folder of my-claude's own that the tidying looks into, named by its parts
    under the state folder: where it is, and the names in it. No names where it cannot
    be read, or where it or a folder on the way to it is a link (see linked):
    followed, an old folder anywhere was emptied through a link named as a slot, and
    old files of his went through one named `uploads`, `cache` or a slot's `blobs`.
    The one rule for all that the tidying lists (tidy_state)."""
    path = os.path.join(STATE, *parts)
    if linked(*parts):
        return path, []
    try:
        return path, os.listdir(path)
    except OSError:
        return path, []


def cache_file(name):
    """Where a file of the helper's cache stands (the list of a folder's files, the
    fetched release notes, how far each conversation's prompts were counted): None
    where `cache` is a link (see linked). The folder such a link names is the
    person's: the list was written into it, and a file of his there under the
    temporary's name was removed first. Whoever asks goes without the cache then: an
    "@" list is listed anew at every asking, slow in a large repository and still a
    list."""
    return None if linked("cache") else os.path.join(STATE, "cache", name)


def cache_read(path):
    """A file of the cache (see cache_file) opened to be read as bytes, and when it
    was written. OSError where it is not kept, and where what stands under its name
    is not the cache's own file: a pipe (opened by `open`, every "@" list's question
    waited at it for ever, a process for each pause in the typing), a link or a
    second name of another file (a file is put here by a rename, under one name: see
    cache_write), a folder."""
    if not path:
        raise OSError(errno.ENOENT, "no cache")
    f = opened_read(path)
    found = os.fstat(f.fileno())
    if found.st_nlink > 1:
        f.close()
        raise OSError(errno.EINVAL, "a second name of another file", path)
    return f, found.st_mtime


def cache_write(path, raw):
    """Keeps bytes under a name of the cache (see cache_file), whole or not at all
    (see opened_new). OSError where they could not be kept, and nothing stays under
    the temporary's name then: with a folder under the file's name every asking left
    its whole list there."""
    if not path:
        raise OSError(errno.ENOENT, "no cache")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = "%s.%d" % (path, os.getpid())
    try:
        with opened_new(tmp, "wb") as f:
            f.write(raw)
        os.replace(tmp, path)
    except OSError:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def tidy_state(keep):
    """Old leftovers go: the logs of slots nobody used for days (their meta stays, so the
    pane still finds its session), and uploaded files of past conversations. Of the
    folders that are my-claude's own, and of no link in the place of one (see tidied)."""
    now = time.time()
    for name in tidied("slots")[1]:
        # (What is no slot's name is nobody's here: a `.DS_Store` once Finder opened the
        # folder. Asked after as a slot it ended this thread, at every daemon's start.)
        if name == keep or not slot_named(name):
            continue
        d, held = tidied("slots", name)
        if not held or daemon_pid(name):
            continue
        try:
            newest = max(os.path.getmtime(os.path.join(d, f)) for f in held)
        except OSError:
            continue
        if now - newest < OLD_SLOT_S:
            continue
        # A daemon in its first moment holds the slot's lock and has written no pid yet
        # (it reads the old log first): tidied then, its lock file went, a second daemon
        # could take the slot, and `status` said no daemon over a living one. (Asked
        # here, of an old slot only: the asking makes the lock file where there is none.)
        # (Its lock stays, and a slot that holds nothing else to take is not asked: each
        # asking made a lock file that the loop below then removed, in every old slot
        # at every daemon's start.)
        if not set(held) - {"meta.json", "lock"} or slot_locked(name):
            continue
        for f in held:
            if f in ("meta.json", "lock"):
                continue
            target = os.path.join(d, f)
            try:
                if os.path.isdir(target):
                    shutil.rmtree(target, ignore_errors=True)
                else:
                    os.unlink(target)
            except OSError:
                pass
    # This slot's own: the cursors of readers long gone, pictures of old turns, and a
    # copy of his settings that an earlier version of the daemon kept here (his tokens).
    mine, held = tidied("slots", keep)
    if "settings.json" in held:
        try:
            os.unlink(os.path.join(mine, "settings.json"))
        except OSError:
            pass
    for parts, prefix, age in ((("slots", keep), "cursor-", 600), (("slots", keep, "blobs"), "", OLD_UPLOAD_S),
                               (("uploads",), "", OLD_UPLOAD_S), (("cache",), "", OLD_UPLOAD_S)):
        folder, names = tidied(*parts)
        try:
            for f in names:
                target = os.path.join(folder, f)
                if f.startswith(prefix) and os.path.isfile(target) and now - os.path.getmtime(target) > age:
                    os.unlink(target)
        except OSError:
            pass


def first_text(message):
    """The first words of a message, as a file or the wire has it: its text, or its first
    part that is text. "" for what has none, and for what is no message (a `message`
    that is a string, a `text` that is a list: a line of a damaged file raised here,
    and with it the list of every conversation of its folder)."""
    content = message.get("content") if isinstance(message, dict) else None
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        for block in content:
            if isinstance(block, dict) and block.get("type") == "text" and block.get("text") and isinstance(block["text"], str):
                return block["text"]
    return ""


def is_noise_prompt(text):
    if not isinstance(text, str):
        return True
    t = text.lstrip()
    return (not t) or t.startswith("<") or t.startswith("Caveat:") or t.startswith("[Request interrupted")


COUNT_MOST = 32 << 20  # of one conversation's file, so much is read for its prompts at one listing
COUNT_ALL = 128 << 20  # …and so much of a folder's files together: the next listing goes on


def prompt_in(raw):
    """Whether a line of a conversation's file is a prompt of the person. An answer to a
    tool call is a user line too, and most of a long file: passed over before it is
    parsed (as JSON's own structure the words cannot stand inside a text, where a quote
    is written with a backslash)."""
    if b'"type":"user"' not in raw[:400] and b'"type": "user"' not in raw[:400]:
        return False
    if b'"type":"tool_result"' in raw or b'"type": "tool_result"' in raw:
        return False
    try:
        e = json.loads(raw)
    except Exception:
        return False
    if not isinstance(e, dict) or e.get("type") != "user" or e.get("isMeta") or e.get("isSidechain"):
        return False
    return not is_noise_prompt(first_text(e.get("message")))


def marked(f, place):
    """A mark of what a file holds just before a place: a count that got there goes on
    from it only while those bytes are the ones it read."""
    f.seek(max(0, place - 64))
    return hashlib.sha1(f.read(min(64, place))).hexdigest()[:16]


def count_prompts(path, kept=None, most=COUNT_MOST):
    """How many prompts of the person a conversation's file has, as far as the count
    got: ([count, place, mark], whether that is the file's end, the bytes read for it).
    A long conversation's file runs to hundreds of megabytes and a folder has dozens:
    at most `most` bytes are read here (and a line's rest), and what was counted is
    kept with its place (`kept`, from the listing before), so that a file is read once
    and after that only where it grew. A file written anew (shorter, or other bytes at
    the place) is counted from its start; a last line still being written, once it is
    whole."""
    count, place, mark, read = 0, 0, "", 0
    try:
        with opened_read(path, linked=True) as f:
            try:
                n, at, was = kept
                if isinstance(n, int) and isinstance(at, int) and 0 < at <= os.fstat(f.fileno()).st_size and marked(f, at) == was:
                    count, place, mark = n, at, was
            except (TypeError, ValueError):
                pass
            f.seek(place)
            ended = False
            while read < most:
                raw = f.readline()
                if not raw.endswith(b"\n"):
                    ended = True
                    break
                read += len(raw)
                if prompt_in(raw):
                    count += 1
            if read:
                place += read
                mark = marked(f, place)
            return [count, place, mark], ended or place >= os.fstat(f.fileno()).st_size, read
    except OSError:
        return [count, place, mark], True, read


def session_summary(path):
    """Title, first prompt, last prompt, age and size of one transcript, from its two
    ends (`turns`: the prompts its beginning has; see count_prompts for all of them)."""
    try:
        st = os.stat(path)
    except OSError:
        return None
    info = {"id": os.path.basename(path)[:-6], "mtime": int(st.st_mtime * 1000), "size": st.st_size, "path": path}
    head = b""
    tail = b""
    try:
        with opened_read(path, linked=True) as f:
            head = f.read(256 * 1024)
            if st.st_size > 256 * 1024:
                f.seek(max(256 * 1024, st.st_size - 192 * 1024))
                tail = f.read()
    except OSError:
        return info
    turns = 0
    for raw in head.split(b"\n"):
        if b'"type":"user"' not in raw[:400] and b'"type": "user"' not in raw[:400]:
            if b'"cwd"' in raw and "cwd" not in info:
                m = re.search(rb'"cwd":"((?:[^"\\]|\\.)*)"', raw)
                if m:
                    try:
                        info["cwd"] = json.loads(b'"' + m.group(1) + b'"')
                    except Exception:
                        pass
            continue
        try:
            e = json.loads(raw)
        except Exception:
            continue
        # (A line and each of its words are taken as what they should be, or not at
        # all: a row of the list is words and counts, for the pane to draw.)
        if not isinstance(e, dict) or e.get("type") != "user" or e.get("isMeta") or e.get("isSidechain"):
            continue
        if "cwd" not in info and e.get("cwd") and isinstance(e["cwd"], str):
            info["cwd"] = e["cwd"]
        if "branch" not in info and e.get("gitBranch") and isinstance(e["gitBranch"], str):
            info["branch"] = e["gitBranch"]
        text = first_text(e.get("message"))
        if is_noise_prompt(text):
            continue
        turns += 1
        if "first" not in info:
            info["first"] = text.strip()[:300]
    info["turns"] = turns
    for raw in reversed((tail or head).split(b"\n")):
        if not raw:
            continue
        if b'"last-prompt"' in raw[:40] and "last" not in info:
            try:
                last = json.loads(raw).get("lastPrompt")
                info["last"] = last[:300] if isinstance(last, str) else ""
            except Exception:
                pass
        elif (b'"custom-title"' in raw[:40] or b'"ai-title"' in raw[:40] or b'"summary"' in raw[:30]) and "title" not in info:
            try:
                e = json.loads(raw)
                title = next((word for word in (e.get("customTitle"), e.get("aiTitle"), e.get("summary"), e.get("title")) if isinstance(word, str) and word), None)
                if title:
                    info["title"] = title[:200]
            except Exception:
                pass
        if "last" in info and "title" in info:
            break
    return info


def cmd_sessions(args):
    """The conversations of a folder, the newest first: sessions [--cwd DIR] [--limit N].
    One entry of the folder that cannot be read costs its own row, never the list
    (/resume and /continue ask this, of every conversation of the folder at once):
    what cannot be asked when it was written is not listed (a link that leads nowhere
    or to itself, a file that went since the folder was read), nor a file whose
    summary raises; one whose count of prompts raises keeps its row, with the prompts
    its beginning has. What was raised is said beside the answer (passed_over)."""
    cwd = os.path.abspath(os.path.expanduser(args.get("cwd") or os.getcwd()))
    limit = int(args.get("limit") or 60)
    folder = os.path.join(projects_root(slot_env(args.get("slot"))), project_slug(cwd))
    out = []
    try:
        # (A file whose name is no conversation's id is none: see session_named.)
        names = [n for n in os.listdir(folder) if n.endswith(".jsonl") and session_named(n[:-6])]
    except OSError:
        names = []
    written = []
    for name in names:
        try:
            written.append((os.path.getmtime(os.path.join(folder, name)), os.path.join(folder, name)))
        except OSError:
            continue
    paths = [path for _at, path in sorted(written, key=lambda one: -one[0])][:limit]
    # How far each file's prompts were counted, kept between listings (see count_prompts).
    # (A file of the cache's own, or counted anew: see cache_file, cache_read.)
    private_folder(os.path.join(STATE, "cache"))
    record = cache_file("prompts-%s.json" % hashlib.sha1(folder.encode("utf-8", "replace")).hexdigest()[:16])
    try:
        with cache_read(record)[0] as f:
            was = json.load(f)
    except Exception:
        was = None
    kept = {n: v for n, v in was.items() if n in names} if isinstance(was, dict) else {}
    left = COUNT_ALL
    for path in paths:
        try:
            info = session_summary(path)
        except Exception as e:
            passed_over(path, e)
            continue
        if info and (info.get("first") or info.get("last") or info.get("title")):
            # A count that has not reached the file's end says so (`more`), with what
            # the beginning has when that is further than the count got.
            name = os.path.basename(path)
            try:
                kept[name], whole, read = count_prompts(path, kept.get(name), max(0, min(COUNT_MOST, left)))
                counted = kept[name][0]
            except Exception as e:
                passed_over(path, e)
                counted, whole, read = 0, True, 0
            left -= read
            info["turns"] = max(info.get("turns") or 0, counted)
            if not whole:
                info["more"] = True
            out.append(info)
    if kept != was:
        try:
            cache_write(record, json.dumps(kept).encode("utf-8"))
        except OSError:
            pass
    print(as_json({"cwd": cwd, "sessions": out}))


def cmd_prompts(args):
    """Prompts typed before in a folder, newest first: Claude Code's own history file."""
    cwd = os.path.abspath(os.path.expanduser(args.get("cwd") or os.getcwd()))
    limit = int(args.get("limit") or 100)
    path = claude_keeps(slot_env(args.get("slot")), "history.jsonl")
    prompts = []
    seen = set()
    try:
        with opened_read(path, linked=True) as f:
            f.seek(0, 2)
            size = f.tell()
            f.seek(max(0, size - 4 * 1024 * 1024))
            lines = f.read().split(b"\n")
    except OSError:
        lines = []
    for raw in reversed(lines):
        if not raw:
            continue
        try:
            e = json.loads(raw)
        except Exception:
            continue
        # (A line that is JSON and no object, a prompt that is no words: passed over,
        # each by itself. Either raised here, and no earlier prompt came with Up.)
        if not isinstance(e, dict) or e.get("project") != cwd:
            continue
        text = e.get("display") or ""
        if not text or not isinstance(text, str) or text in seen:
            continue
        seen.add(text)
        prompts.append(text)
        if len(prompts) >= limit:
            break
    print(as_json({"prompts": prompts}))


# Git as the daemon runs it in the person's folder, which may not be trusted yet: a folder's
# own .git/config can name commands. Of what is run here, `ls-files --others` starts the
# folder's core.fsmonitor program (seen); `branch --show-current` starts nothing. Hooks and
# the pager are turned off all the same, as Claude Code does for its own git calls.
# git, where a repository's own configuration can run nothing. Only `ls-files` and
# `branch --show-current` are asked, with their output in a pipe. Of the keys that name a
# command or a file to run:
#   core.fsmonitor (asked at every listing)     off here
#   core.hooksPath, hooks (post-index-change)   pointed at nothing here
#   core.pager, pager.*                         --no-pager, and no terminal
#   remote.*.uploadpack, core.sshCommand, core.gitProxy, credential.helper, url.*.insteadOf:
#       run by a fetch, and a listing fetches by itself in a partial clone that misses the
#       content of a .gitignore: no fetch is started (GIT_NO_LAZY_FETCH, see git_env) and
#       no transport is allowed (protocol.allow)
#   filter.*, diff.* (textconv, external), core.editor, gpg.program: run when content is
#       converted, compared, edited or verified, which neither command does
#   alias.*                                     cannot stand for a command git has itself
#   include.path, includeIf                     more configuration: the same keys, stopped the same way
#   core.attributesFile, core.excludesFile      files that are read, not run
#   safe.directory                              only the person's own settings count for it
# That list is today's: where the person has not said yes to the folder, git is not asked
# at all (see files_raw).
GIT = ("git", "--no-pager", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-c", "protocol.allow=never")


def git_env(env=None):
    """The environment git runs in here: it fetches nothing by itself and asks nobody."""
    return dict(os.environ if env is None else env, GIT_NO_LAZY_FETCH="1", GIT_TERMINAL_PROMPT="0")


def files_raw(cwd, max_age=120, trusted=None, env=None):
    """The folder's files, one a line (git's view of them when it is a repository), as the
    bytes of the list kept for two minutes: listing a large monorepo takes over a second,
    and an "@" asks on every pause in typing. `trusted`: the person said that the folder
    may be worked in (looked up when not given, in the record of the Claude Code that
    runs in `env`). Anywhere else git is not run: the folder's files are walked.
    The kept list is read and written as a file of the cache's own, or not at all (see
    cache_file, cache_read): the list is then listed here, at every asking."""
    cache = cache_file("files-%s.txt" % hashlib.sha1(cwd.encode("utf-8", "replace")).hexdigest()[:16])
    try:
        f, at = cache_read(cache)
        with f:
            if time.time() - at < max_age:
                return f.read()
    except OSError:
        pass
    names = []
    if trusted is None:
        trusted = folder_trusted(cwd, env)
    try:
        # -z: every name as it is spelled. Without it git writes a name with a letter
        # beyond ASCII, a quote or a tab in octal between quotes, which no "@" finds.
        res = trusted and subprocess.run([*GIT, "-C", cwd, "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
                                         capture_output=True, timeout=20, env=git_env())
        if res and res.returncode == 0:
            names = [n for n in res.stdout.split(b"\0") if n]
    except Exception:
        names = []
    if not names:
        for base, dirs, files in os.walk(cwd):
            dirs[:] = [d for d in dirs if not d.startswith(".") and d not in ("node_modules", "target", "dist", "build", "__pycache__")]
            for name in files:
                names.append(os.fsencode(os.path.relpath(os.path.join(base, name), cwd)))
            if len(names) > 50000:
                break
    raw = laid_out(names)
    try:
        cache_write(cache, raw)
    except OSError:
        pass
    return raw


# In a kept list of names: the line after which the names with letters beyond ASCII come.
# No name can be it (a name holds no NUL).
BEYOND = b"\n\0\n"


def laid_out(names):
    """A list of names (bytes) as it is kept: one a line, the plain ASCII ones first and
    the others behind a line of their own, so that a search can go through the many plain
    ones as bytes and look at the few others one by one. A name that cannot be a line
    (it holds a line break) or cannot be said to Claude Code (it is not UTF-8) is left out."""
    plain, others = [], []
    for name in names:
        if b"\n" in name:
            continue
        if name.isascii():
            plain.append(name)
            continue
        try:
            name.decode("utf-8")
        except UnicodeDecodeError:
            continue
        others.append(name)
    return b"\n".join(plain) + (BEYOND + b"\n".join(others) if others else b"")


def two_parts(raw):
    """A kept list's plain names and its others (see laid_out). A list that was not laid
    out so has everything in the first."""
    cut = -1 if raw.isascii() else raw.rfind(BEYOND)
    return (raw, b"") if cut < 0 else (raw[:cut], raw[cut + len(BEYOND):])


def cmd_dirs(args):
    """Folders for a path being typed (after /cd or /add-dir): the children of what is
    typed so far whose names start with its last part, spelled the way it was typed."""
    cwd = os.path.abspath(os.path.expanduser(args.get("cwd") or os.getcwd()))
    typed = args.get("prefix") if isinstance(args.get("prefix"), str) else ""
    limit = int(args.get("limit") or 40)
    head, _, last = typed.rpartition("/")
    shown = head + "/" if "/" in typed else ""
    base = os.path.join(cwd, os.path.expanduser(shown or "."))
    items = []
    try:
        names = sorted(os.listdir(base), key=str.lower)
    except OSError:
        names = []
    low = last.lower()
    for name in names:
        if name.startswith(".") and not last.startswith("."):
            continue
        if low and not name.lower().startswith(low):
            continue
        if os.path.isdir(os.path.join(base, name)):
            items.append(shown + name + "/")
            if len(items) >= limit:
                break
    if typed in ("~", ".."):
        items.insert(0, typed + "/")
    print(as_json({"items": items, "cwd": cwd}))


def name_score(low, query, loose):
    """How well one name (lowered) answers a query: 0 its last part starts with it, 1 its
    last part holds it, 2 its path holds it, 3 its letters are there in order (asked only
    of queries of two letters and more); None when it does not answer it at all."""
    base = low[low.rfind("/") + 1:]
    if base.startswith(query):
        return 0
    if query in base:
        return 1
    if query in low:
        return 2
    if not loose:
        return None
    at = 0
    for ch in query:
        at = low.find(ch, at)
        if at < 0:
            return None
        at += 1
    return 3


MANY = 2000  # where a great many lines hold a query, the first so many are looked at one by one
THICK = 150  # "a great many": the query is found more than once in so many bytes of the list


def search_files(raw, query, limit=40):
    """The names in `raw` (the list's bytes, one name a line) that answer `query`, best
    first (see name_score), then shorter first. A large repository has a couple of
    hundred thousand names and this is asked at every pause in typing after an "@", so
    the names are not scored one by one: one lowered copy of all the bytes is searched
    for the query and only the lines that hold it are looked at. Names that merely have
    its letters in order are sought only when those lines are too few to fill the list.

    A word like `src`, or one letter, is held by most names of a repository: looking at
    each such line takes as long as scoring every name. So a line is kept as its score,
    its length and its place, and only the names that can be among those shown are made
    into text. And where a great many lines hold the query, they are sought best score
    first, a score that fills the list ending the search; of those that do not begin
    with it (they hold it further on in their last part, or in their folders only), the
    first two thousand say how short a name must be to be shown, and the rest of the
    list is searched for lines that short alone."""
    query = query.lower()
    if "\n" in query or "\0" in query or limit < 1:
        return []
    # Names with letters beyond ASCII: lowering them is more than lowering bytes, and a
    # place counted in bytes is not one counted in letters. They are few and kept apart
    # (see laid_out): scored one by one. In a list that was not laid out they are sought
    # among all the lines, and passed over below.
    raw, others = two_parts(raw)
    plain = raw.isascii()
    # Every line begins after a line break and ends at one, the first and the last too.
    # Lowered bytes keep their places.
    raw = b"\n" + raw + b"\n"
    if not query:
        # Nothing typed yet: what lies in the folder itself (the lines without a slash).
        here = re.findall(rb"\n([^/\n]+)(?=\n)", raw) + [n for n in others.split(b"\n") if n and b"/" not in n]
        return [n for _, n in sorted((len(n), n) for n in (name.decode("utf-8", "replace") for name in here))[:limit]]
    loose = len(query) >= 2
    scored = []  # the plain names: (score, length, place), the name being raw[place:place + length]
    beyond = []  # the names with letters beyond ASCII: (score, length, name)

    def keep(score, start, end):
        if plain or raw[start:end].isascii():
            scored.append((score, end - start, start))

    def top():
        """The best `limit`: by score, then shorter first, then by name. Only the plain
        names that can be among them are made into text: those up to the score and the
        length of the last one."""
        found = scored
        if len(found) > limit:
            worst = heapq.nsmallest(limit, found)[-1]
            found = [e for e in found if e[0] < worst[0] or (e[0] == worst[0] and e[1] <= worst[1])]
        named = beyond + [(score, length, raw[place:place + length].decode("ascii")) for score, length, place in found]
        return [n for _, _, n in sorted(named)[:limit]]

    def enough(below):
        """Whether the names found with a score under `below` fill the list."""
        return len(scored) + len([1 for entry in beyond if entry[0] < below]) >= limit

    others = others.split(b"\n") if others else []
    if not plain:
        others += [line for line in raw.split(b"\n") if not line.isascii()]
    for line in others:
        if line:
            name = line.decode("utf-8", "replace")
            score = name_score(name.lower(), query, loose)
            if score is not None:
                beyond.append((score, len(name), name))
    try:
        q = query.encode("ascii")
    except UnicodeEncodeError:
        return top()  # no other name holds such a letter
    low = raw.lower()
    # How thick the query lies in the list, going by sixteen pieces of it (counting
    # through all of it takes as long as the search).
    piece = 8192
    pieces = range(0, len(low), max(piece, len(low) // 16))
    thick = sum(low.count(q, a, a + piece) for a in pieces) * THICK > len(pieces) * piece
    # Every line that holds the query, scored by where it holds it: each is looked at,
    # or the first so many where a great many do.
    many = max(MANY, 8 * limit) if thick else len(low)
    at = low.find(q)
    while at >= 0 and len(scored) < many:
        end = low.find(b"\n", at)
        start = low.rfind(b"\n", 0, at) + 1
        base = low.rfind(b"/", start, end) + 1 or start
        keep(0 if low.startswith(q, base) else 1 if low.find(q, base, end) >= 0 else 2, start, end)
        at = low.find(q, end)
    if at >= 0:
        # There are more: the ones found are a sample, and the list is gone through
        # again, score by score.
        sample = [length for score, length, _ in scored if score == 2]
        inside = [length for score, length, _ in scored if score < 2]
        del scored[:]
        word = re.escape(q)
        rest = rb"[^/\n]*(?=\n)"  # no slash from there to the line's end: in a name's last part
        if b"/" not in q:
            # Where the query begins a name's last part (after a slash or a line break):
            # when those alone fill the list, nothing else can be in it.
            for m in re.finditer(word + rb"(?<=[\n/]" + word + rb")" + rest, low):
                keep(0, low.rfind(b"\n", 0, m.start()) + 1, m.end())
            if enough(1):
                return top()
            # Then wherever a last part holds it: when those fill the list, a name that
            # holds it in its folders only cannot be in it.
            if len(inside) >= limit:
                # A letter that begins no name is held by the last part of most: looking
                # at each took as long as scoring every name. The lines found first have
                # enough such names to fill the list, so none longer than the last of
                # those can be shown: only lines that short are sought (the names that
                # begin with it are all there already, however long).
                longest = heapq.nsmallest(limit, inside)[-1]
                for m in re.finditer(rb"\n(?![^\n]{%d})(?:[^/\n]*/)*(?!" % (longest + 1) + word + rb")[^/\n]+?" + word + rest, low):
                    keep(1, m.start() + 1, m.end())
            else:
                del scored[:]
                for m in re.finditer(word + rest, low):
                    keep(0 if low[m.start() - 1] in b"\n/" else 1, low.rfind(b"\n", 0, m.start()) + 1, m.end())
            if enough(2):
                return top()
        # Then the lines that hold it in a folder's name, or across a slash. They are
        # the many: the sample has enough of them to fill the list, so none longer than
        # the last of those can be shown, and only lines that short are looked at.
        seen = set(place for _, _, place in scored)
        longest = heapq.nsmallest(limit, sample)[-1]
        for m in re.finditer(rb"\n(?![^\n]{%d})[^\n]*?" % (longest + 1) + word, low):
            if m.start() + 1 not in seen:
                keep(2, m.start() + 1, low.find(b"\n", m.end()))
    # (Enough means enough that hold it: a name beyond ASCII that only has the letters
    # was scored above, and must not stand in for a shorter plain one that has them too.)
    if enough(3) or not loose:
        return top()
    # Too few: the names that have the query's letters in order, among those that do not hold it.
    start = 0
    for line in low.split(b"\n"):
        at = 0
        for ch in q:
            at = line.find(ch, at)
            if at < 0:
                break
            at += 1
        if at >= 0 and line and q not in line and (plain or line.isascii()):
            scored.append((3, len(line), start))
        start += len(line) + 1
    return top()


def cmd_files(args):
    """File search under a folder for "@" mentions: names that start with the query first,
    then names that hold it, then paths that hold it, then loose matches."""
    cwd = os.path.abspath(os.path.expanduser(args.get("cwd") or os.getcwd()))
    query = args.get("query") if isinstance(args.get("query"), str) else ""
    limit = int(args.get("limit") or 40)
    # From the list as it is, up to a day old: the daemon renews it after every turn, so an
    # "@" never waits for a large repository to be listed again.
    raw = files_raw(cwd, max_age=86400 if not args.get("warm") else 120, env=slot_env(args.get("slot")))
    if args.get("warm"):
        print(as_json({"count": sum(part.count(b"\n") + 1 for part in two_parts(raw) if part)}))
        return
    print(as_json({"items": search_files(raw, query, limit)}))


# ---------------------------------------------------------------------------------------------
# What Claude Code keeps on this machine, for the sheets that stand in for its terminal screens

NOTES_URL = "https://raw.githubusercontent.com/anthropics/claude-code/refs/heads/main/CHANGELOG.md"


def plugin_about(path):
    """What a plugin's folder says about it: its manifest's words, and what it holds."""
    if not isinstance(path, str) or not os.path.isabs(path) or not os.path.isdir(path):
        return None
    manifest = read_json(os.path.join(path, ".claude-plugin", "plugin.json"), None)
    if not isinstance(manifest, dict):
        manifest = {}
    author = manifest.get("author")
    about = {
        "description": str(manifest.get("description") or "")[:600],
        "title": str(manifest.get("displayName") or "")[:120],
        "author": str((author.get("name") if isinstance(author, dict) else author) or "")[:120],
        "homepage": str(manifest.get("homepage") or manifest.get("repository") or "")[:300],
    }

    def count(folder, test):
        try:
            return sum(1 for n in os.listdir(os.path.join(path, folder)) if test(os.path.join(path, folder, n), n))
        except OSError:
            return 0

    about["skills"] = count("skills", lambda p, n: os.path.isfile(os.path.join(p, "SKILL.md")))
    about["commands"] = count("commands", lambda p, n: n.endswith(".md"))
    about["agents"] = count("agents", lambda p, n: n.endswith(".md"))
    hooks = read_json(os.path.join(path, "hooks", "hooks.json"), None)
    if not isinstance(hooks, dict):
        hooks = manifest.get("hooks") if isinstance(manifest.get("hooks"), dict) else {}
    # A mod of Claude Code's interface is a plugin whose hooks file names code modules.
    about["modules"] = len(hooks["modules"]) if isinstance(hooks.get("modules"), list) else 0
    events = hooks["hooks"] if isinstance(hooks.get("hooks"), dict) else {k: v for k, v in hooks.items() if k != "modules"}
    about["hooks"] = sorted(str(k) for k in events)[:30]
    servers = read_json(os.path.join(path, ".mcp.json"), None)
    servers = servers.get("mcpServers", servers) if isinstance(servers, dict) else manifest.get("mcpServers")
    about["mcp"] = sorted(str(k) for k in servers)[:30] if isinstance(servers, dict) else []
    return about


def nowhere():
    """An empty folder of the daemon's own, to run one of Claude Code's commands where no
    project's settings apply. Emptied when anything got into it."""
    path = os.path.join(private_folder(STATE), "nowhere")
    try:
        if os.path.islink(path) or not os.path.isdir(path):
            os.unlink(path)
        elif os.listdir(path):
            shutil.rmtree(path)
    except OSError:
        pass
    return private_folder(path)


def cmd_plugins(args):
    """The plugins installed on this machine as Claude Code itself lists them (`claude
    plugin list --json`), what each one's folder holds, and where its marketplace comes
    from. `--details ID` is the CLI's own account of one."""
    cwd = os.path.abspath(os.path.expanduser(args.get("cwd") or os.getcwd()))
    if not os.path.isdir(cwd):
        cwd = os.path.expanduser("~")
    # As the daemon runs Claude Code: with the person's shell environment (an nvm or npm
    # install is on no other PATH), and where the conversation's Claude Code keeps its
    # files (another folder has other plugins).
    env, _ = login_env()
    env = slot_env(args.get("slot"), env)
    claude = find_claude_in(env)
    cwd = os.path.realpath(cwd)
    # The command reads the settings of the folder it runs in (the plugins and marketplaces
    # a project names, the environment it sets): in the session's folder only once the
    # person trusts it, by the rule Claude Code itself is started by. Before that in an
    # empty folder, where the person's own settings alone count: the sheet still lists
    # what is installed, without the project's say on what is turned on.
    trusted = folder_trusted(cwd, env)
    run_in = cwd if trusted else nowhere()
    if isinstance(args.get("details"), str):
        name = args["details"]
        if not re.fullmatch(r"[\w@][\w.@:+-]{0,199}", name):
            print(as_json({"error": "not a plugin name"}))
            return
        try:
            res = subprocess.run([claude, "plugin", "details", name], cwd=run_in, capture_output=True, text=True, timeout=40,
                                 stdin=subprocess.DEVNULL, env=env)
            text = re.sub(r"\x1b\[[0-9;]*[A-Za-z]", "", res.stdout or "").strip()
            print(as_json({"text": text[:20000]} if res.returncode == 0 and text
                             else {"error": (res.stderr or res.stdout or "no answer").strip().split("\n")[-1][:300]}))
        except Exception as e:
            print(as_json({"error": str(e)[:300]}))
        return
    out = {"cwd": cwd, "trusted": trusted, "installed": None, "about": {}, "markets": {}}
    try:
        res = subprocess.run([claude, "plugin", "list", "--json"], cwd=run_in, capture_output=True, text=True, timeout=40,
                             stdin=subprocess.DEVNULL, env=env)
        if res.returncode != 0:
            raise RuntimeError((res.stderr or res.stdout or "exit %d" % res.returncode).strip().split("\n")[-1])
        listed = json.loads(res.stdout)
        if isinstance(listed, list):
            # An install made for another project's folder is not this session's.
            def here(p):
                project = p.get("projectPath")
                if not project:
                    return True
                project = os.path.realpath(str(project))
                return cwd == project or cwd.startswith(project.rstrip("/") + "/")

            listed = [p for p in listed if isinstance(p, dict)]
            out["installed"] = [p for p in listed if here(p)][:400]
            out["elsewhere"] = len({p.get("id") for p in listed} - {p.get("id") for p in out["installed"]})
    except Exception as e:
        out["error"] = "claude plugin list: %s" % str(e)[:200]
    paths = []
    if isinstance(args.get("paths"), str):
        try:
            paths = [p for p in json.loads(base64.b64decode(args["paths"]).decode("utf-8")) if isinstance(p, str)]
        except Exception:
            paths = []
    for p in out["installed"] or []:
        paths += [p.get("readFromFolder"), p.get("installPath")]
    for path in paths[:400]:
        # (A folder is named by a word: what else the list holds under that name is no key.)
        if path and isinstance(path, str) and path not in out["about"]:
            about = plugin_about(path)
            if about:
                out["about"][path] = about
    known = read_json(claude_keeps(env, "plugins", "known_marketplaces.json"), {})
    for name, market in (known.items() if isinstance(known, dict) else []):
        source = market.get("source") if isinstance(market, dict) else None
        if isinstance(source, dict):
            out["markets"][name] = {"kind": source.get("source"), "where": source.get("repo") or source.get("path") or source.get("url")}
    print(as_json(out))


def note_sections(path, own=False):
    """A changelog file as its "## version" sections, in the file's order. `own`: the
    fetched copy, a file of the cache's own or not read (see cache_read); Claude
    Code's is read wherever its name leads (its folder is another's, and many a home
    folder's files are links). Neither is waited for: a pipe under either name held
    whoever asked for the release notes for ever."""
    try:
        if own:
            f, at = cache_read(path)
        else:
            f = opened_read(path, linked=True)
            at = os.fstat(f.fileno()).st_mtime
        with io.TextIOWrapper(f, encoding="utf-8", errors="replace") as words:
            text = words.read(4 * 1024 * 1024)
    except OSError:
        return None
    parts = re.split(r"(?m)^(?=## )", text)
    return {"sections": [p for p in parts if p.startswith("## ")], "at": int(at * 1000)}


def version_key(section):
    m = re.match(r"## \[?v?(\d+(?:\.\d+)*)", section)
    return tuple(int(n) for n in m.group(1).split(".")) if m else ()


def cmd_notes(args):
    """Claude Code's release notes, newest first: the copy the CLI keeps (cache/changelog.md
    in its folder), or the one `--fetch` got from where the CLI gets its own, whichever
    reaches further. Nothing is fetched unless asked: the CLI itself does not when
    nonessential traffic is turned off."""
    limit = max(1, min(60, int(args.get("limit") or 6)))
    mine = cache_file("changelog.md")
    out = {}
    if args.get("fetch"):
        try:
            # (Nothing is fetched that could not be kept: the notes are read from the copy.)
            if not mine:
                raise OSError(NO_CACHE % linked("cache"))
            import urllib.request
            with urllib.request.urlopen(urllib.request.Request(NOTES_URL, headers={"User-Agent": "my-claude"}), timeout=15) as res:
                body = res.read(4 * 1024 * 1024)
            if b"\n## " not in body:
                raise ValueError("not a changelog")
            cache_write(mine, body)
        except Exception as e:
            out["fetch_error"] = str(e)[:200]
    best = None
    for path, where in ((claude_keeps(slot_env(args.get("slot")), "cache", "changelog.md"), "claude"), (mine, "fetched")):
        found = note_sections(path, where == "fetched")
        if not found or not found["sections"]:
            continue
        found["sections"].sort(key=version_key, reverse=True)
        if best is None or version_key(found["sections"][0]) > version_key(best["sections"][0]):
            best = dict(found, where=where)
    if not best:
        print(as_json(dict(out, missing=True)))
        return
    print(as_json(dict(out, text="".join(best["sections"][:limit]), count=min(60, len(best["sections"])), shown=min(limit, len(best["sections"])),
                          at=best["at"], where=best["where"])))


def cmd_stats(args):
    """The activity counts Claude Code keeps for its own stats screen (stats-cache.json):
    it brings them up to date only when that screen is opened in a terminal."""
    path = claude_keeps(slot_env(args.get("slot")), "stats-cache.json")
    stats = read_json(path, None)
    if not isinstance(stats, dict):
        print(as_json({"missing": True}))
        return
    keep = {k: stats.get(k) for k in ("lastComputedDate", "modelUsage", "totalSessions", "totalMessages", "longestSession",
                                      "firstSessionDate", "hourCounts")}
    daily = stats.get("dailyActivity")
    keep["dailyActivity"] = daily[-90:] if isinstance(daily, list) else []
    try:
        at = int(os.path.getmtime(path) * 1000)
    except OSError:
        at = None  # (gone since it was read: Claude Code writes it anew under another name first)
    print(as_json({"stats": keep, "at": at}))


def cmd_todos(args):
    """A conversation's task list as Claude Code keeps it (tasks/<session id>/<n>.json)."""
    session = args.get("session") if isinstance(args.get("session"), str) else ""
    tasks = []
    if session_named(session):
        folder = claude_keeps(slot_env(args.get("slot")), "tasks", session)
        try:
            names = [n for n in os.listdir(folder) if n.endswith(".json")]
        except OSError:
            names = []
        for name in names[:500]:
            task = read_json(os.path.join(folder, name), None)
            if isinstance(task, dict) and task.get("id") is not None:
                tasks.append({k: task.get(k) for k in ("id", "subject", "description", "activeForm", "status", "owner", "blockedBy")})
    print(as_json({"tasks": tasks}))


def cmd_steps(args):
    """A page of what one agent of a conversation did (see steps_page):
    steps --session ID --agent ID [--before PLACE or UUID] [--limit N] [--tool CALL ID] [--cwd DIR]
    [--run RUN ID]: the agent is one of that run of a workflow (see agent_file)."""
    session = args.get("session") if isinstance(args.get("session"), str) else ""
    cwd = args.get("cwd") if isinstance(args.get("cwd"), str) else None
    path = find_transcript(session, cwd and os.path.abspath(os.path.expanduser(cwd)), slot_env(args.get("slot")))
    if not path:
        print(as_json({"steps": [], "before": None, "missing": True}))
        return
    one = lambda name: args.get(name) if isinstance(args.get(name), str) and args.get(name) else None  # noqa: E731
    # (A run that is named and is no name is no run: not the session's own agent of that id.)
    run = args.get("run") if "run" in args else None
    print(as_json(steps_page(os.path.splitext(path)[0], args.get("agent"), one("before"), one("limit"), one("tool"),
                                run=run if run is None or isinstance(run, str) else "")))


# ---------------------------------------------------------------------------------------------
# The daemon


def holds(meta):
    """What is under way that would end with the daemon that says `meta` of itself
    (Daemon.meta: a daemon's answer to `status`, the slot's state file), each by its
    name: a turn, or a message that waits for one ("turn"), a question ("question"),
    a "!" command, one that runs or what one left running ("shells": see
    Daemon.shells_held), work in the background ("background"), something the session
    wakes for by itself ("scheduled"). The one place that says it: the daemon asked to
    stop if it rests, `ensure` before it replaces a daemon or tells one to end that
    gives no answer, and what `ensure` tells the pane of a daemon it leaves (`holds`:
    the pane says which, where it is no turn. A job a "!" line left keeps a pane on
    the older build for as long as it lives, and nothing said so)."""
    return [name for name, held in (("turn", meta.get("state") not in ("idle", "exited", "stopped", "starting")), ("question", meta.get("pending")),
                                    ("shells", meta.get("shells")), ("background", meta.get("background")),
                                    ("scheduled", meta.get("scheduled"))) if held]


def rests(meta):
    """Whether nothing is under way that would end with the daemon that says `meta` of
    itself: see `holds`."""
    return not holds(meta)


def should_reap(quiet, state, pending=None, background=0, scheduled=False, detached=None, shells=0):
    """Whether a daemon whose log nobody has read for `quiet` seconds stops itself.
    `shells`: the person's "!" commands that would end with it (Daemon.shells_held):
    work under way, as Claude's own in the background is, a closed pane or not."""
    idle = state in ("idle", "exited", "starting") and not pending and not background and not shells
    # A session with a schedule or a loop wakes by itself: it is given a day.
    limit = FORGOTTEN_S if scheduled else DETACHED_REAP_S if detached else IDLE_REAP_S
    # Nobody looked for a day: whatever it waits for (a question nobody will answer,
    # a command left running) is not coming, and the slot would be held for good.
    return bool((idle and quiet > limit) or quiet > FORGOTTEN_S)


# What becomes of each kind of log line when the log starts over: at a daemon's start, when
# Claude Code is started again, and when the log has grown long (Daemon.log_over). The
# conversation is then read back from the session's file, and what the file does not have
# is written again from what the log said. Every kind of line is named in KEPT, as kind_of
# names it, with what becomes of it. One table: there were three lists and some lines
# written by hand, and a kind that nobody had put in any was lost without a word (the
# usage limits and the goal; then "Model changed" and the hooks' warnings). A kind that is
# not here is of the moment; test_daemon6.py holds every message of the protocol and
# every note of the daemon's own against the table, so that a new one fails there until
# somebody has said what becomes of it.
LAST = "the last of its name"  # how the session stands: written again behind the conversation, in the order said
ANSWER = "as its request"  # Claude Code's answer to a request of the pane's: kept when the request is
EACH = "each one, behind its message"  # a row the file has no word of: behind the message it came after, or the one it names
TOPIC = "the last on its subject, behind its message"  # what stands and makes a row where it is said
NOW = "said anew"  # the daemon knows how it is now and writes that itself (see Daemon.log_over)
FILE = "in a file"  # the session's file has it, or one beside it: read back from there
OVER = "of the moment"  # nothing is kept of it


def hook_that_failed(d):
    """A hook's end is a row only when it failed: one that ran well says nothing."""
    return EACH if d.get("outcome") not in (None, "success") or d.get("exit_code") else OVER


def stop_hook_that_spoke(d):
    """A Stop hook's summary is a row when it stopped Claude or had an error to say."""
    spoke = d.get("prevented_continuation") or d.get("preventedContinuation") or d.get("hook_errors") or d.get("hookErrors")
    return EACH if spoke else OVER


def a_turns_end(d):
    """How a turn ended is a row behind its message. Not what a Claude Code said as it
    left because it did not have the entry the conversation was to end at (see
    picked_up): no turn ended. The start that follows says what became of it
    (CUT_GONE), and read back this stood as "The turn failed" under a turn that had not."""
    return OVER if any(not_found(error) for error in d.get("errors") or ()) else EACH


def an_error_of_the_daemons(d):
    """An error of the daemon's own is a row that says why something the person asked
    for did not happen (a picture that could not be read, a command Claude Code was not
    told of): it stays. Not the word of a start that found the conversation held by
    another Claude Code (`held`): the start that finds it so says it, and one that
    does not must not. Nor the word that something of the conversation's file could
    not be read back (`unread`; by its words where a build before this one said it):
    every reading says its own, and kept, each start wrote the ones before again
    beside it, one line more at every wake."""
    return OVER if d.get("held") or "unread" in d or d.get("text") == NOT_READ_BACK else EACH


def a_word_on_the_folder(d):
    """/cd and /add-dir, as they were said: a row behind its message. Said anew by a
    log that starts over (`again`): how the folder is now, and no row (see log_over)."""
    return NOW if d.get("again") else EACH


def a_word_on_a_plugin(d):
    """Whether a plugin installed: the last word on each plugin, where it was said, and a
    row when that word is "failed". Two things go on purpose. The bracket around a whole
    install (`started`, `completed`) names no plugin and is no row: of the moment. And
    what a Claude Code that is gone said of its plugins: the next one installs them
    again and says its own, so a failure kept from the one before would stand beside
    the new one's word, or beside a plugin that has installed since (TOPIC is one Claude
    Code's: see Daemon.fresh_process)."""
    return TOPIC if d.get("name") else OVER


KEPT = {kind: how for how, kinds in (
    # What a pane cannot read back from the conversation's file, and what Claude Code
    # says once in its life: the commands and models it answers `initialize` with, its
    # tools and its model at a turn's start, the settings, the branch, a plugin's
    # status line as it last was. Only lines that set something and add no row.
    (LAST, (
        "b spawn", "b settings", "b branch",
        "u control_request initialize", "u control_request set_model",
        "c prompt_suggestion", "c system init", "c system commands_changed", "c system session_title_changed",
        "c system background_tasks_changed", "c system ui_status",
    )),
    (ANSWER, ("c control_response",)),
    # Rows that a headless session's file has no word of. How a turn ended: how long it
    # took, what it cost, that it failed and why, that it was stopped. That another
    # model answered it ("Model changed: …"). And the daemon's own notes about one
    # message: how a "!" command of the person ended (the file has what it printed),
    # that a turn was cut for a message sent now and by no Stop (the file has
    # "interrupted"). (A turn's end, a hook's end and a Stop hook's summary, below: when they say something.)
    # And what else the person would miss when he scrolls back after a restart, by one
    # rule: a row that says something no other row says stays behind its message; what
    # was only of the moment goes. Claude Code's notes (`informational`: a Stop hook
    # that kept Claude going, a warning), that the background agents were stopped,
    # that a call was tried again after a permission. (The daemon's own errors and
    # its words on the folder, below.)
    (EACH, (
        "c system model_fallback", "c system model_refusal_fallback", "c system model_refusal_no_fallback",
        "c system model_consent_fallback", "b bash_done", "b for_message",
        "c system informational", "c system agents_killed", "c system permission_retry",
        # That a loop stopped because the Claude Code that had its next wake-up ended (see
        # Daemon.loop_ended): no file says so, and the person waits for the wake-up.
        "b loop_lost",
    )),
    # By the same rule: what Claude Code wrote to memory and what it gave Claude from it
    # (the file keeps the second as an attachment that is no row), its summary of what
    # happened while the person was away, and that it cut a turn itself for a follow-up
    # message (the file has "interrupted", as for a message sent now). And its word that
    # it could not save the conversation: the message that one came after is among those
    # the file is short of, so the daemon marks it with the last message the file has,
    # and it stands behind that one (see Daemon.saved_to, NAMES_ITS_MESSAGE).
    (EACH, (
        "c system memory_saved", "c system memory_recall", "c system away_summary", "c system turn_preempted",
        "c system session_writes_lost",
    )),
    # The last word on each usage limit (the five hours', the week's) and on the goal,
    # and the warning that the instruction files are large (said once in a Claude
    # Code's life). A new Claude Code says its own: what the one before said is over
    # with it.
    (TOPIC, ("c rate_limit_event", "c active_goal", "c system instruction_size_warning")),
    # A log's first line, the mode and the state as they are, how full the context is
    # (asked again: the answer is noted).
    (NOW, ("b bridge", "b context", "c system status", "c system session_state_changed")),
    # The conversation's messages, whole and in pieces, and what the person sent. A
    # workflow's phases come from its run's file (replay_workflows); any other task's
    # end is in the session's file as the message Claude was given.
    (FILE, (
        "b history", "b history_begin", "b history_end", "u user", "u bash",
        "c user", "c assistant", "c attachment", "c stream_event",
        "c system compact_boundary", "c system local_command_output",
        "c system task_started", "c system task_progress", "c system task_updated", "c system task_notification",
    )),
    # The daemon's own: what a start or an end said (a log starts over under a Claude
    # Code that runs).
    (OVER, (
        "b untrusted", "b exit", "b handed_off", "b reset", "b stderr", "b stdout",
        "b reaped", "b bridge_exit",
    )),
    # The pane's: any other request (its answer was read when it came), an answer to a
    # question of Claude Code's (no question waits when a log starts over).
    (OVER, ("u control_request", "u control_response")),
    # Claude Code's: a question and its withdrawal, what is queued, a sign-in (one that
    # failed is over, and is not said again), a turn under way, and what the pane shows
    # for a moment or not at all. (A summary of tool calls restates rows that are read
    # back themselves.)
    (OVER, (
        "c control_request", "c control_cancel_request", "c command_lifecycle", "c conversation_reset", "c keep_alive",
        "c auth_status", "c tool_progress", "c tool_use_summary", "c transcript_mirror", "c tombstone",
        "c api_metrics", "c apply_flag_settings", "c autocompact_state", "c bash_command", "c compact_progress",
        "c hint_clears", "c open_message_selector", "c os_notification", "c queued_notification",
        "c refusal_continuation", "c response_length", "c session_notice", "c set_expanded_view",
        "c set_in_progress_tool_use_ids", "c stream_mode",
        "c system api_error", "c system api_retry",
        "c system cloud_session_delta", "c system code_change_published", "c system control_request_progress",
        "c system dev_intent", "c system elicitation_complete", "c system feedback_draft_queued",
        "c system file_attachments_missing", "c system file_snapshot", "c system files_persisted",
        "c system hook_progress", "c system hook_started", "c system inherited_asks_settled",
        "c system late_allow_not_run",
        "c system mirror_error", "c system notification", "c system peer_message_hold",
        "c system permission_check_status", "c system permission_denied",
        "c system per_turn_effort_changed", "c system post_turn_summary",
        "c system scheduled_task_fire", "c system session_metadata",
        "c system task_summary", "c system thinking", "c system thinking_tokens", "c system turn_duration",
        "c system turn_handoff_available", "c system ui_focus", "c system ui_invalidate",
        "c system ui_log", "c system ui_notify", "c system ui_notify_cancel", "c system ui_placed", "c system ui_scroll",
        "c system ui_toast", "c system upgrade_relay_marker", "c system vcs_state_changed", "c system worker_shutting_down",
    )),
) for kind in kinds}
KEPT.update({"c result": a_turns_end, "c system hook_response": hook_that_failed, "c system stop_hook_summary": stop_hook_that_spoke,
             "b error": an_error_of_the_daemons, "b moved": a_word_on_the_folder, "b dirs": a_word_on_the_folder,
             "c system plugin_install": a_word_on_a_plugin})

# Lines of one kind that are about different things: each has a last word of its own.
SUBJECT = {
    "c system ui_status": lambda d: d.get("plugin"),
    "c rate_limit_event": lambda d: (d.get("rate_limit_info") or d).get("rateLimitType"),
    "c system plugin_install": lambda d: d.get("name"),
}
# A note of the daemon's about one message names the message under this key: it stands
# behind that one, wherever it was said. What the file has itself is left out of it.
# (So does Claude Code's word that the conversation was not saved, under the daemon's mark.)
NAMES_ITS_MESSAGE = {"b bash_done": "out", "b for_message": "uuid", "c system session_writes_lost": "saved_to"}
IN_THE_FILE = ("stdout", "stderr")


def kind_of(kind, d):
    """The name of a log line's kind, as KEPT has it: whose line it is (the daemon's own
    "b", the pane's "u", Claude Code's "c"), its type, and what tells apart lines of one
    type that go different ways (a system message's subtype, what the pane asked for)."""
    t = d.get("type")
    if kind == "c" and t == "system":
        return "c system %s" % d.get("subtype")
    if kind == "u" and t == "control_request":
        name = "u control_request %s" % (d.get("request") or {}).get("subtype")
        return name if name in KEPT else "u control_request"
    return "%s %s" % (kind, t)


def kept(kind, d):
    """What becomes of a log line when the log starts over, and the name it goes by:
    (one of the ways above, name). Where only the last line is kept, the name says
    which earlier one it takes the place of: its kind, with its subject (see SUBJECT)."""
    name = kind_of(kind, d)
    how = KEPT.get(name, OVER)
    if callable(how):
        how = how(d)
    return how, ("%s %s" % (name, SUBJECT[name](d)) if name in SUBJECT else name)


def stands_behind(kind, d, last):
    """Of a line that is kept each one (EACH): (the message it stands behind, the line as
    it is kept), or None for a note about a message that names none. `last`: the
    conversation's message it came after."""
    key = NAMES_ITS_MESSAGE.get(kind_of(kind, d))
    if not key:
        return last, d
    return (d[key], {k: v for k, v in d.items() if k not in IN_THE_FILE}) if d.get(key) else None


def written_as(d):
    """Whose line a kept one is when it is written again: the daemon's own note, or Claude Code's."""
    return "b" if kind_of("b", d) in KEPT else "c"


def each_in(path, most=600):
    """What a log has of the lines that are kept each one (EACH in KEPT: the turns' ends,
    the notes that no file has), each with the conversation's message it stands behind:
    [(uuid, line, when)], oldest first. How a turn ended is in no file of a headless
    Claude Code: the log alone has it, and the log starts over with each daemon. So a
    daemon reads them from the log the one before left, before it starts that over, and
    writes each again behind its message (Daemon.replay_history). One that the log has
    twice (as it was said, and as it was read back) is taken once. A note said before
    a conversation's first message has no message (None): it stands before them all
    (see Daemon.replay_history)."""
    found = {}
    last = None
    own = tuple(('"type":"%s"' % name[2:]).encode() for name, how in KEPT.items() if name.startswith("b ") and (how == EACH or callable(how)))
    try:
        with opened_read(path) as f:
            for raw in f:
                if b'"k":"b"' in raw[:48]:
                    if b'"type":"reset"' in raw and b'"resume":null' in raw:
                        last = None  # a new conversation: nothing so far is a message of it
                        continue
                    if not any(mark in raw for mark in own):
                        continue
                # (Most lines are pieces of answers: passed over before they are parsed.)
                elif not (b'"k":"c"' in raw[:48] or b'"k":"h"' in raw[:48]) or b'"type":"stream_event"' in raw[:120]:
                    continue
                try:
                    e = json.loads(raw)
                    d = e["d"]
                    kind = d.get("type")
                    each = e.get("k") != "h" and kept(e.get("k"), d)[0] == EACH
                except (ValueError, KeyError, TypeError, AttributeError):
                    continue  # a line a crash left half written
                if each:
                    behind = stands_behind(e["k"], d, last)
                    if behind:
                        # (By its words too: two notes of one moment are two, as the two
                        # files left out of one message.)
                        words = d.get("text") if isinstance(d.get("text"), str) else None
                        found.setdefault((kind, d.get("uuid") or (e.get("t"), words)), behind + (e.get("t"),))
                elif (e.get("k") == "h" or kind in ("assistant", "user")) and not d.get("parent_tool_use_id"):
                    last = d.get("uuid") or last  # (an agent's steps are not the conversation's messages)
    except OSError:
        pass
    return list(found.values())[-most:]


def in_parts(f, raw):
    """Writes bytes, all of them, to a file that is written as it is asked (no buffer).
    Such a write may take a part and say how much, with no error (a disk that is nearly
    full): it is asked again for the rest. Gives what each write took, as it took it;
    OSError where one took nothing."""
    done = 0
    while done < len(raw):
        wrote = f.write(raw[done:])
        if not wrote:
            raise OSError(errno.EIO, "nothing was written")
        done += wrote
        yield wrote


class Log:
    def __init__(self, path, blobs):
        self.path = path
        self.blobs = blobs
        self.lock = threading.Lock()
        self.seq = 0
        self.stands = {}  # how the session stands: the last line of each name (LAST in KEPT), in the order written
        self.asked = {}  # the pane's requests that are such lines, by their ids: the name each one's answer stands under
        # A daemon's start is where a pane's reading begins (the conversation so far is read
        # back from the session's file), so the log starts over here: nothing an earlier
        # process wrote lingers (answers that held settings, megabytes of old output), and
        # a line a crash left half written cannot swallow the next one. The generation
        # number tells a reader that holds an offset into the old log.
        try:
            self.next_gen()
            self.f = opened_own(path, "wb", 0)
        except NotOwn:
            raise
        except OSError:
            self.f = opened_own(path, "ab", 0)
            self.f.write(b"\n")
        try:
            os.fchmod(self.f.fileno(), 0o600)  # (the file that was opened, whatever its name names by now)
        except OSError:
            pass
        self.size = self.f.tell()
        # How much of it a log that starts over now would hold again: its length when it
        # last did, or what was read back into it since (see Daemon.replay_history).
        # What it grew by beyond that is what a start-over is for.
        self.began = self.size
        self.written = time.time()  # when the last line was
        # A line that cannot be written (a disk that is full for a moment) is dropped,
        # and whoever wrote it goes on: the thread that reads Claude Code ended on it,
        # for good, with nothing said.
        self.dropped = 0  # lines dropped since one was last written: said with the next that is (see owed)
        self.why = ""  # …and why, in the system's words
        self.torn = False  # the log ends in the first half of a line
        self.short = False  # lines are missing from this log: it starts over when it can (Daemon.tend_log)
        # The dropped lines that cannot wait for that (see LATE), as they were to be
        # written: said behind the word on what is missing (see owed). `still`: asked of
        # each then, whether it holds yet (the daemon's: see Daemon.still_owed).
        self.late = []
        self.still = None
        self.overs = 0  # how often it started over under this daemon (see again): what a line says against an earlier one holds within one
        self.last = False  # the daemon's last word is written: nothing follows it (see append)

    def next_gen(self):
        gen_path = os.path.join(os.path.dirname(self.path), "gen")
        try:
            with opened_read(gen_path, "r") as g:
                gen = int(g.read().strip() or 0)
        except (OSError, ValueError):
            gen = 0
        with opened_new(gen_path + ".tmp") as g:
            g.write(str(gen + 1))
        os.replace(gen_path + ".tmp", gen_path)

    def line(self, kind, data, limit=BIG, t=None):
        """A line as it is written, its number still to come. One that is longer than
        LINE_MOST is written with its long lists cut to their ends (see lists_cut), no
        shorter than it takes; and one that is too long even so (many strings that are
        each under the limit, in no long list: a tool's answer of forty fields) with
        its strings cut shorter, once (STRING_KEEPS). What is longer than one answer to
        the pane carries after that, the reader leaves out and says so (tail.py
        `left_out`). (Not a line whose lists the pane needs whole: see lists_whole.)"""
        t = t or now_ms()
        whole, data = data, shrink(data, self.blobs, limit)
        line = self.written_as(kind, data, t)
        if len(line) > LINE_MOST and lists_whole(kind, data):
            return line
        for keep in LIST_KEEPS:
            if len(line) <= LINE_MOST:
                break
            line = self.written_as(kind, lists_cut(data, keep), t)
        if len(line) > LINE_MOST and limit > STRING_KEEPS:
            # (From the value as it came: a string cut twice would say how much the
            # second cut took, and not the first.)
            line = self.written_as(kind, lists_cut(shrink(whole, self.blobs, STRING_KEEPS), LIST_KEEPS[-1]), t)
        return line

    def written_as(self, kind, data, t):
        line = as_json({"s": 0, "t": t, "k": kind, "d": data}, separators=(",", ":"), ensure_ascii=False)
        try:
            return line.encode("utf-8")
        except UnicodeEncodeError:
            return sound(line).encode("utf-8")

    def append(self, kind, data, limit=BIG, t=None, last=False):
        """Writes a line, and says when (the time that stands in it: `t` for a line that
        is written again, as when it was first said).
        `last`: this line is the daemon's last word (see Daemon.note), and the log
        takes none behind it, whoever asks: looked at here, under the lock a line is
        written under, because the threads that read Claude Code and the commands'
        own write their lines here without asking whether the daemon has ended. (One
        that is still to be made is not made either: a long one writes its pictures
        beside the log. The same for `owed` and `again`.) None is answered for such a
        line: a command that answers by its row (a message, a "!" line) then says that
        it was not taken (see Daemon.user_message, Daemon.shell)."""
        at = t or now_ms()
        if self.last:
            return None
        line = self.line(kind, data, limit, at)
        with self.lock:
            if self.last:
                return None
            self.owed()
            self.seq += 1
            raw = line.replace(b'{"s":0,', b'{"s":%d,' % self.seq, 1) + b"\n"
            if self.dropped or not self.put(raw):
                # Dropped, and counted. What the line leaves with the daemon is kept all
                # the same (below, and by whoever called): a log that starts over says it.
                self.dropped += 1
                self.short = True
                if (kind, data.get("type")) in LATE:
                    self.late.append((kind, data, line))
            self.written = time.time()
            how, name = kept(kind, data)
            if how == ANSWER:
                name = self.asked.pop((data.get("response") or {}).get("request_id"), None)
                how = LAST if name else OVER
            elif how == LAST and kind == "u":
                self.asked[data.get("request_id")] = name + ", answered"
            if name == "b spawn":
                # Another Claude Code: what the one before said of itself is over.
                self.stands = {}
                self.asked.clear()
            elif name == "c result":
                self.stands.pop("c prompt_suggestion", None)  # it was for the turn before
            if how == LAST:
                self.stands.pop(name, None)
                self.stands[name] = line
            self.last = last
        return at

    def put(self, raw):
        """Writes a line's bytes, whole, with the lock held; False where it could not
        (and `why`). What a line that broke in its middle left is ended first, so that
        it swallows none of the next (as at a start: see __init__). A write may take a
        part: see in_parts."""
        try:
            if self.torn:
                raw = b"\n" + raw
            for wrote in in_parts(self.f, raw):
                self.size += wrote
                self.torn = True  # (until the line's end is written)
            self.torn = False
            return True
        except OSError as e:
            self.why = e.strerror or str(e)
            return False

    def owed(self):
        """Says how many lines were dropped, with the lock held, as soon as the log can
        be written again: a line of the daemon's own, which the pane shows as an error.
        Tried before each line that is written, and by the daemon's clock while none is
        (see Daemon.tend_log). Behind it, the dropped lines that cannot wait until
        Claude rests (see LATE), each while it still holds; one the disk has no room
        for yet is dropped again, and comes with the next word on what is missing.
        (Not behind the daemon's last word: see append.)"""
        if not self.dropped or self.last:
            return
        count = self.dropped
        text = ("The pane's helper could not write to disk for a moment (%s): part of what Claude did is missing here. "
                "It comes back when Claude next rests." % self.why)
        line = json.dumps({"s": self.seq + 1, "t": now_ms(), "k": "b", "d": {"type": "error", "text": text, "dropped": count}},
                          separators=(",", ":"), ensure_ascii=False).encode("utf-8", "replace")
        if self.put(line + b"\n"):
            self.seq += 1
            self.dropped = 0
            late, self.late = self.late, []
            for n, (kind, data, line) in enumerate(late):
                if self.still and not self.still(kind, data):
                    continue
                self.seq += 1
                if not self.put(line.replace(b'{"s":0,', b'{"s":%d,' % self.seq, 1) + b"\n"):
                    self.dropped += 1
                    self.late = late[n:]
                    break

    def again(self, lines, since):
        """Starts the log over with these lines (see `line`), as a daemon's start does:
        readers that hold a place in the old one begin again. Not when anything was
        written after line number `since`, which the new lines were made without. Says
        whether it did: not on a disk that takes only a part of it (the disk that made a
        log short of lines is the likeliest to), where the log stays as it was. One
        write, its count not looked at, left the first lines and half a line in the
        log's place and called that whole."""
        with self.lock:
            if self.seq != since or self.last:
                return False
            new = self.path + ".again"
            f = None
            try:
                f = opened_own(new, "wb", 0)
                os.fchmod(f.fileno(), 0o600)
                raw = b"".join(line.replace(b'{"s":0,', b'{"s":%d,' % (since + n), 1) + b"\n" for n, line in enumerate(lines, 1))
                for _took in in_parts(f, raw):
                    pass
                # The number goes up before the new log is in its place and once more
                # after: a reader that came in between holds a number that is neither
                # log's, and begins again too (it may have read either).
                self.next_gen()
                os.replace(new, self.path)
            except OSError:
                try:
                    if f:
                        f.close()
                    os.unlink(new)
                except OSError:
                    pass
                return False
            try:
                self.next_gen()
            except OSError:
                # The new log is in its place all the same, and is the one written from
                # here on: left at "it did not start over", every later line went into
                # the old file, which no reader can open any more.
                pass
            self.f.close()
            self.f = f
            self.seq = since + len(lines)
            self.overs += 1
            self.size = self.began = len(raw)
            self.written = time.time()
            # (A new file, whole: nothing is missing from it, and it ends in no half line.)
            self.dropped, self.torn, self.short, self.late = 0, False, False, []
            return True


# The lines a log that dropped them says as soon as it can be written again, and not
# only once it starts over: each is what keeps it from starting over (that takes a Claude
# Code that runs and rests with no question open). A question's card: the question stays
# open for as long as no pane shows it. The daemon's word that Claude Code left: nothing
# runs that could rest, and the pane said "working".
LATE = (("c", "control_request"), ("b", "exit"))

LOCK_WAIT_S = 1.0  # a daemon tries this long for its slot's lock: readers hold it for a moment to ask
ACCEPT_AGAIN_S = 0.2  # a socket that could not take a command is asked again after this long
LOOK_S = 1.0  # the daemon's own clock: its look at what is over, what was left and who reads comes this often (see Daemon.run)
DOOR_S = 0.05  # a daemon that has taken its socket's name away takes whoever had connected before, until nobody came for this long (see Daemon.last_callers)
DOOR_MOST = 64  # …and no more callers than this (the socket holds sixteen that wait)
LOG_MOST = 30 * 1024 * 1024  # a log that grew by more than this starts over the next time Claude Code rests
LOG_QUIET_S = 2.0  # …and nothing was written to it for this long: Claude Code writes its session file a moment after it speaks
LOG_SHORT_S = 10.0  # a log that is short of lines it could not write: how long between two tries to start it over
LOG_FAILED_S = 600.0  # a log whose start-over raised: so long between two tries at most, doubled from LOG_SHORT_S with each (see Daemon.log_waits)
LOG_LEVEL_S = 20.0  # …and the session file has the last message the log has, or this long has passed
TURN_END_S = 5.0  # a turn told to stop is given this long to end and be written
HEARD_S = 0.5  # Claude Code at rest is given this long to say that it heard (it takes a hundredth of a second)
STUCK_S = 1.0  # a write to Claude Code that another write is in the way of waits this long, where it must not wait for good (see Daemon.write)
VOUCH_S = 20.0  # a Claude Code started to be told of a folder's trust is given this long to answer
LEAVE_S = 6.0  # Claude Code, its input closed, is given this long to leave by itself
NOT_FOUND_S = 0.5  # the stderr of a Claude Code that left is given this long to say why (see cut_refused)
LAST_WORDS_S = 3.0  # what a Claude Code that was ended still says is waited for this long (see kill_claude)
GIVEN_UP_S = 1.0  # …and the line its reader is in the middle of when that wait is given up, this long (see given_up)
LAST_WORDS_MOST_S = 10 * LAST_WORDS_S  # what is said into the output of a Claude Code that is over is taken for this long, and no longer (see end_unsaid)
HOLD_S = 20.0  # a daemon started for a command waits this long for it before it starts Claude Code itself (see Daemon.held)
SHELL_LINGER_S = 0.3  # what a "!" command left behind may still say once its shell has ended (see apart)
SHELL_ENDS_S = 1.0  # a "!" command at its limit is given this long to leave before it is made to
SHELL_DEAF_S = 0.02  # a "!" command's group that refused a signal is looked at once more, this much later, before it is taken for another user's (see Daemon.end_shells)
SHELL_SAYS_S = SHELL_LINGER_S + 1.0  # the "!" commands a daemon's end ended are given this long, all of them together, to write how they ended (see Daemon.lines_say)

# What is answered to a command that would start Claude Code while its daemon is ending.
GOING = "this conversation is being put to sleep: send that again"
# The commands that end or start Claude Code, or run a command of the person's: what a
# daemon that is ending answers GOING to (see Daemon.handle; a message, `user`, comes to
# the same answer by its own door: woken). The pane's table of what it does with each
# command where no Claude Code runs has the same ones start it (transport.js `ROUTES`;
# test/route12-table.test.mjs holds the two against each other).
STARTING = ("bash", "restart", "rewind", "trust")
SENDS_NOW = "interrupt_send_now_v1"  # system/init's word for: this Claude Code takes `interrupt` with send_now
# What is answered when Claude Code was asked for a command and said nothing in time.
NO_ANSWER = "no answer from Claude Code"
# What an answer to a question that waits no more is told (see handle, "respond").
ANSWERED = "the question was already answered (or taken back)"


# In place of the Claude Code a write is for, where it is for whichever runs (see
# Daemon.write). None is one: no Claude Code ran when it was asked which (claude_now).
WHOEVER = object()


class Shut(RuntimeError):
    """Nothing can be written to Claude Code: it is gone, or its input was closed to end it."""


class NotRun(RuntimeError):
    """A "!" line's shell is not started: the daemon is ending (see Daemon.shell)."""


class Stuck(RuntimeError):
    """Another write to Claude Code is in the way, and has been for too long."""


def leave(proc, patience):
    """Closes a Claude Code's input and gives it `patience` seconds to leave by itself;
    one that does not is signalled, its children with it."""
    try:
        proc.stdin.close()
    except Exception:
        pass
    for sig, wait in ((signal.SIGTERM, patience), (signal.SIGKILL, 2), (None, 2)):
        try:
            proc.wait(wait)
            return
        except Exception:
            pass
        if sig is None:
            return
        try:
            os.killpg(proc.pid, sig)
        except Exception:
            try:
                proc.send_signal(sig)
            except Exception:
                pass


def signal_group(pid, sig):
    """A signal for a process started in a group of its own, and all it started there.
    Whether it was delivered: not to a group that is gone, and not to one this process
    may not signal (all that is left in it runs as another user: `!sudo -n server &`).
    Which of the two, `group_there` says, and `group_refuses` a moment later."""
    try:
        os.killpg(pid, sig)
    except OSError:
        return False
    return True


def group_there(group):
    """Whether a process group still has a process in it. (One that may not be told
    anything is there all the same.)"""
    try:
        os.killpg(group, 0)
    except ProcessLookupError:
        return False
    except OSError:
        pass
    return True


def group_refuses(group):
    """Whether a process group is there and this process may not signal it. Asked a
    moment after a signal was refused (see Daemon.end_shells), not read from that one
    refusal: the same answer may be given, for a moment, of a group whose members have
    all ended and are not collected yet (so it is said of macOS; not checked, nobody
    here runs one, and here such a group takes the signal). Collected, that group is
    gone; another user's still refuses."""
    try:
        os.killpg(group, 0)
    except PermissionError:
        return True
    except OSError:
        pass
    return False


COLLECTS = 4096  # so many of a group's ended processes are collected at one look (see collected)


def collected(group):
    """Collects what has ended in the group of a "!" line whose SHELL is over and
    collected (the one process there that the daemon started: nothing else of the
    daemon's is in a line's group). Linux hands what a line's shell left behind to
    the daemon (see adopt_orphans), and until somebody collects such a process its
    group is "there" for group_there, with nobody in it that runs: the daemon's end
    waited its whole moment for a line that had ended at the word, each time. No
    other system hands them over: nothing is found there."""
    if group <= 1:
        return
    for _ in range(COLLECTS):
        try:
            if not os.waitpid(-group, os.WNOHANG)[0]:
                return
        except OSError:
            return


class Own:
    """What this process started itself and has not waited for yet: told apart from
    what Linux hands a daemon (see adopt_orphans), which is collected the moment it
    ends (Daemon.collect). A child of the daemon's own is waited for where it was
    started, and a wait taken from it there loses what it ended with (python then
    says it ended with 0).

    Every start through `subprocess` is kept here from the moment adoption begins
    (own_starts: in its place, `subprocess.Popen` keeps each one, so a site cannot
    be forgotten): Claude Code (Daemon.launch), each "!" line's shell (apart), the
    person's shell asked for its environment (login_env), git (the files of a
    folder, its branch), `claude plugin …` (plugin_details), and `ps` where there
    is no /proc. The one start that is not through `subprocess` says itself:
    typed_env's shell on a terminal of its own. (cmd_ensure's fork is the short
    command's: the daemon is what it starts.)

    Between a start and its keeping the child is there and not known: `flying`
    counts the starts under way, and while one is, nothing is collected (the start
    wakes the collector when it is kept). Under the lock a start cannot begin
    between the question and the collecting."""

    def __init__(self):
        self.lock = threading.Lock()
        self.flying = 0  # starts under way: the child of each may be there, and is not kept yet
        self.procs = {}  # by its number: each process started here, until it has been waited for
        self.pids = set()  # the same, where there is only the number
        self.put_off = False  # something had ended while a start was under way: looked at again when that is kept
        self.wake = None  # what wakes the daemon's collector, where one runs

    def begin(self):
        with self.lock:
            self.flying += 1

    def began(self, proc=None, pid=None):
        """A start that was begun is over: its process is kept (none, where it failed)."""
        with self.lock:
            self.flying -= 1
            if proc is not None and getattr(proc, "pid", None) and proc.returncode is None:
                for old in [old for old, kept in self.procs.items() if kept.returncode is not None]:
                    del self.procs[old]
                self.procs[proc.pid] = proc
            if pid:
                self.pids.add(pid)
            again = self.put_off and not self.flying
            if again:
                self.put_off = False
        if again:
            self.woken()

    def let_go(self, pid):
        """Whoever started that one is done with it: it is collected when it ends."""
        with self.lock:
            self.pids.discard(pid)
        self.woken()

    def woken(self):
        wake = self.wake
        if wake:
            try:
                wake()
            except OSError:
                pass

    def kept(self, pid):
        """The process started here that has this number and was not waited for."""
        proc = self.procs.get(pid)
        return proc if proc is not None and proc.returncode is None else None

    def take(self, pid):
        """Collects a process that has ended, where it is not this process's own;
        whether it was one to collect. (A number of one that was waited for is
        anybody's: what has it now was handed over.)"""
        with self.lock:
            if self.flying:
                self.put_off = True
                return False
            if pid in self.pids or self.kept(pid) is not None:
                return False
            try:
                os.waitpid(pid, os.WNOHANG)
            except OSError:
                pass
            return True

    def end(self, pid):
        """One that has been over for two looks of the daemon and that nobody waited
        for. A process started here keeps what it ended with, for whoever asks its
        `Popen` later; of any other only the number is given back."""
        with self.lock:
            proc = self.kept(pid)
            self.pids.discard(pid)
        try:
            if proc is not None:
                proc.poll()
            else:
                os.waitpid(pid, os.WNOHANG)
        except OSError:
            pass


OWN = Own()


def own_starts():
    """From here on every process started through `subprocess` in this process is
    kept in OWN, and so are the children it has already (by their numbers: before
    adoption every child is its own)."""
    plain = subprocess.Popen
    if not getattr(plain, "kept_own", False):
        class Started(plain):
            kept_own = True

            def __init__(self, *args, **kwargs):
                OWN.begin()
                try:
                    plain.__init__(self, *args, **kwargs)
                finally:
                    OWN.began(self)

        subprocess.Popen = Started
    with OWN.lock:
        OWN.pids.update(children_of_this_process() or ())


def left_runs(left):
    """Whether what a "!" line left running still runs and would end with the daemon:
    `left`, its group and the thread that reads its line's output on (see apart).
    Somebody is in the group, and something still holds that output: by the output it
    is known to be the line's (a group's number alone may be another's by now). The one
    place that says it: it was said three ways, two of them by the output alone."""
    group, reader = left
    return reader.is_alive() and group_there(group)


# What does not show in a text, or changes the order the rest of it is drawn in: the
# pane's table (format.js `HIDDEN`, where every code point was walked; test_d21 holds
# this copy against that line). A "\r" that ends no line is there too: here it is a
# line's end, as every "\r" is.
HIDDEN = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\xad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f"
                    "\u2028-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0d\ufeff\uffa0\ufff0-\ufffb"
                    "\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0000-\U000e0fff]")
LINE_ENDS = re.compile("\r\n|\r|\n")


def fenced(line):
    """A "!" line of the person's as a row of the daemon's names it: its first 200
    characters, on one line (a line's end as "⏎"), each character that does not show
    by its number as the pane writes one (`\\u{202E}`: format.js `unhidden`), between
    more backticks than the line has in a row (and a blank inside them where it ends
    with one, as markdown reads such a quote).
    The row is the daemon's own words around the person's: between single backticks
    and raw, a backtick of the line's ended the quote where the line said, and what
    followed read as the daemon's; and a line break made the pane draw the whole row
    as markdown (it draws a row of one line as it is written): a second line "# x" a
    heading, a link a link."""
    text = "!" + (line if len(line) <= 200 else line[:200] + "…")
    text = HIDDEN.sub(lambda found: "\\u{%X}" % ord(found.group()), LINE_ENDS.sub("⏎", text))
    fence = "`" * (1 + max([len(run) for run in re.findall("`+", text)] or [0]))
    blank = " " if text.endswith("`") else ""
    return fence + blank + text + blank + fence


def left_named(lines):
    """What "!" lines left running, as a row begins that says what became of it: each
    line by its words (see fenced), and five lines at most (the rest by their number,
    as a line whose words are not known)."""
    named = [fenced(line) for line in lines if line]
    if not named:
        return "%s left running by a \"!\" line" % ("A command" if len(lines) == 1 else "%d commands" % len(lines))
    rest = len(lines) - len(named)
    if len(named) > 5:
        named, rest = named[:5], rest + len(named) - 5
    return "What %s%s left running" % (", ".join(named), " and %d more" % rest if rest else "")


def left_ended(lines):
    """The row for what "!" lines left running and the daemon's end ended."""
    return "%s ended with Claude Code." % left_named(lines)


def left_stayed(lines):
    """…for what the daemon's end could not end: it may not signal a job that runs as
    another user (see Daemon.end_shells)."""
    return ("%s could not be ended with Claude Code: it runs as another user. "
            "If it should not run on, look for its process on Claude's machine and end it yourself." % left_named(lines))


def left_orphaned(lines):
    """…and for what the daemon before this one held when it was ended from outside:
    nothing ran at its end, so the job may run on, and nobody here can say (see
    jobs_orphaned). The pane's name for the daemon ("the pane's helper"), and what he
    can do: nothing else names a next step."""
    return ("%s may still be running on Claude's machine, or ended with the pane's helper that held it: "
            "that helper was ended from outside, and nothing here ends the command now. "
            "If it should not run on, look for its process there and end it yourself." % left_named(lines))


JOBS_SAID = 100  # of the jobs a state file says a daemon held, so many are believed (a file's number)


def jobs_orphaned(left):
    """What "!" lines had left running under the daemon whose state file says `left`,
    where that daemon did not end by its own doing: the line of each as the file has
    it (`jobs`), None for one it does not name; or None where there is nothing to
    say. A daemon that ends ends its jobs, says so in the log (Daemon.end_shells)
    and then in its file (`shells_ended`). One that is killed outright says
    nothing and ends nothing: each job is in a group of its own and runs on, held by
    nobody (its output goes nowhere: it ends at its next word, or never). The next
    daemon said `shells: 0` over it with no word. It ends none of them: all it has
    is a count and the lines, and a group's number, had the file one, may be
    another's by now. A file's words: a count that is no count says nothing.
    Not by `stopping`: that is written where a daemon's end BEGINS, and its jobs are
    ended behind Claude Code's own end (six seconds for one that does not leave when
    its input closes): killed in between, it left the job running and this said
    nothing. Only a file that has no `shells_ended` at all is read so: it is of a
    build before the word, whose end ran as far as anybody can tell."""
    count = left.get("shells")
    over = left.get("shells_ended") if "shells_ended" in left else left.get("stopping")
    if over or not isinstance(count, int) or isinstance(count, bool) or count <= 0:
        return None
    jobs = left.get("jobs")
    lines = [job for job in jobs if isinstance(job, str) and job][:JOBS_SAID] if isinstance(jobs, list) else []
    return lines + [None] * (min(count, JOBS_SAID) - len(lines))


SHELL_KEEPS = 1 << 20  # of what a "!" command wrote, so much of its start and so much of its end are kept (see Most)


class Most:
    """What a "!" command wrote to one of its outputs: its start and its end, with the
    middle counted and let go. The row shows thirty thousand characters of it, and the
    whole was kept until the command ended: `!cat` of a log of some gigabytes, or
    anything that does not stop printing, took twice its output from the machine's
    memory within its two minutes (a pipe carries 300 MB a second)."""

    def __init__(self, keeps=SHELL_KEEPS):
        self.keeps = keeps
        self.start = bytearray()
        self.end = bytearray()
        self.lost = 0  # bytes of the middle that are gone

    def add(self, piece):
        room = self.keeps - len(self.start)
        if room > 0:
            self.start += piece[:room]
            piece = piece[room:]
        if piece:
            self.end += piece
            over = len(self.end) - self.keeps
            if over > 0:
                self.lost += over
                del self.end[:over]

    def text(self, limit):
        """As `shrink` cuts a long text, with what is gone counted in (bytes for
        characters there: nobody has them to count)."""
        if not self.lost:
            return shrink(bytes(self.start + self.end).decode("utf-8", "replace"), None, limit)
        start, end = (bytes(part).decode("utf-8", "replace") for part in (self.start, self.end))
        half = limit // 2
        return start[:half] + "\n… [%d characters cut] …\n" % (len(start) - half + self.lost + len(end) - half) + end[-half:]


def apart(argv, cwd, env, limit, running=None, begin=None):
    """Runs a command of the person's in a process group of its own, for `limit` seconds
    at most: what it wrote (stdout, stderr: each a Most), how it ended, whether it was stopped, and,
    where something it started still holds its output, its group with the thread that
    reads that on.
    It is over when its shell is: what the shell left running (`server &`) keeps the
    output open, and waited for until that closed, the row ran to its limit and then
    said "stopped" of a server that nobody had stopped. What such a child still says
    is read for a moment more (SHELL_LINGER_S: a pipeline's last words), and after
    that read and dropped: with its output closed under it, it would end at its next
    word. At the limit the whole group is told to end, and made to a moment later:
    ended alone, the shell left its children running (a pipeline, a build).
    `running`: where its process is kept while it runs.
    `begin`: what is given the start (the process made and kept in `running`, one
    step) to take or to refuse by raising: see Daemon.shell, which keeps the
    process itself, for the daemon's end (Daemon.end_shells)."""
    def start():
        proc = subprocess.Popen(argv, cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                bufsize=0, start_new_session=True)
        if running is not None:
            running.add(proc)
        return proc

    proc = begin(start) if begin else start()
    said = {proc.stdout: Most(), proc.stderr: Most()}
    reading = set(said)
    deadline = time.time() + limit
    over = stopped = killed = None
    try:
        while True:
            now = time.time()
            if over is None and proc.poll() is not None:
                over = now
            if over is not None and (not reading or now - over >= SHELL_LINGER_S):
                break
            if over is None and now >= deadline and not stopped:
                stopped = now
                signal_group(proc.pid, signal.SIGTERM)
            if stopped and not killed and now - stopped >= SHELL_ENDS_S:
                killed = True
                signal_group(proc.pid, signal.SIGKILL)
            if not reading:
                time.sleep(0.02)
                continue
            for pipe in select.select(list(reading), [], [], 0.05)[0]:
                piece = os.read(pipe.fileno(), 1 << 16)
                if piece:
                    said[pipe].add(piece)
                else:
                    reading.discard(pipe)
        if stopped and not killed and reading:
            # Its shell left at the first word; what still holds the output did not.
            signal_group(proc.pid, signal.SIGKILL)
    finally:
        if running is not None:
            running.discard(proc)
    reader = None
    if reading and not stopped:
        def drop():
            for pipe in reading:
                try:
                    while os.read(pipe.fileno(), 1 << 16):
                        pass
                except OSError:
                    pass
                pipe.close()

        reader = threading.Thread(target=drop, daemon=True)
        reader.start()
    for pipe in said:
        if pipe not in reading or stopped:
            pipe.close()
    return said[proc.stdout], said[proc.stderr], proc.returncode, bool(stopped), (proc.pid, reader) if reader else None


class Sent:
    """A request the daemon sent Claude Code, kept until its answer comes."""

    def __init__(self, then, shown):
        self.then = then  # what takes the answer here in the daemon, if anything does
        self.shown = shown  # request and answer are in the log, for the pane to read
        self.answer = None
        self.answered = threading.Event()


class Wakes:
    """What one Claude Code is to wake for by itself, as the daemon heard of it: a loop's
    next wake-up and the schedules that stand (see `scheduled`). Nothing is written or
    asked here: the daemon tells it what Claude Code said, on the wire or in the file of
    a conversation that is picked up, and asks it what holds. One Claude Code's: every
    start has a new one (see Daemon.fresh_process)."""

    def __init__(self):
        # What this Claude Code is to wake for by itself (see `scheduled`): "loop", the next
        # wake-up of a loop, or a schedule's id; each with the time (ms) it is waited for until.
        self.until = {}
        self.calls = {}  # the calls that make a schedule or end one and are not answered yet: id -> tool
        self.loop_prompt = None  # the command the loop comes again with, as its last ScheduleWakeup call named it

    @property
    def scheduled(self):
        """Whether the session wakes by itself: a loop's next wake-up is set, or a
        schedule stands. Those live in Claude Code's process, so such a daemon is given a
        day unread and is not replaced by a newer build. Told from what Claude Code says
        on the wire (2.1.328; nothing there says "no schedule is left" in one word):
        the answer to a ScheduleWakeup call names the time of the next wake-up
        (`scheduledFor`) or says that the loop was ended (`stopped`); a wake-up that
        comes says the time it was set for (`command_lifecycle`, `scheduled_for`), and
        its turn sets the next one or the loop is over; the answers to CronCreate,
        CronDelete and CronList name the schedules that stand. Each is waited for until
        a time, and a little longer (WAKE_LATE_S): a wake-up that was set and never
        comes holds nothing for good. (It was only ever set: after "End loop" the daemon
        stayed for a day unread, and no newer build replaced it while its pane read.)

        A Claude Code that picks a conversation up picks its schedules up with it, those
        that "die when Claude exits" too (seen with 2.1.328: one came again after a
        restart on the same conversation), and says nothing of them. So a start on a
        conversation takes them from where Claude Code does: the answers to the same
        calls in the session's file, each with the time the answer was given (see
        Daemon.replay_history). The daemon knew none of them until the first wake-up, and was
        put to sleep or replaced as if nothing stood.

        Not a loop's next wake-up (ScheduleWakeup): that one is over with the Claude
        Code that set it. Claude Code arms it again after a restart only from a note of
        its own that its terminal's screen keeps, and a Claude Code without a terminal
        (as the daemon runs it) keeps none: seen with 2.1.328, a wake-up set for
        17:46:00 and a restart on the same conversation at 17:43:31, and nothing came.
        Taken from the file, it held the daemon until ten minutes after its time for a
        wake-up that was not coming. (Nor does such a Claude Code set a wake-up by
        itself where a loop's turn set none, the "keepalive" of its terminal: seen
        with CLAUDE_CODE_LOOP_KEEPALIVE=1, nothing was armed and nothing came twenty
        minutes later. A loop whose turn sets no next wake-up is over.)"""
        now = now_ms()
        return any(now < until + WAKE_LATE_S * 1000 for until in list(self.until.values()))

    def schedule_said(self, tool, result, at=None):
        """What the answer to a call that makes a schedule or ends one says the session
        will wake for. An answer that is no such thing (the call failed: its error's
        words) changes nothing. `at`: when the answer was given, for one read from the
        session's file (a schedule that comes again is ended at its age after it was
        made, whenever the daemon hears of it: see schedule_age). Of what the answer holds, a time
        counts where it is a number and an id where it is a word or a number (a_time,
        a_name): the answer may be a file's."""
        if not isinstance(result, dict):
            return
        now = at or now_ms()
        if tool == "ScheduleWakeup":
            # The loop's next wake-up, by the time it is set for; or its end: `stopped`,
            # or no time (Claude Code set none: the loop had grown too old).
            if result.get("stopped") or not a_time(result.get("scheduledFor")):
                self.until.pop("loop", None)
            else:
                self.until["loop"] = result["scheduledFor"]
        elif tool == "CronCreate" and a_name(result.get("id")):
            # One that comes again and again, until it is cancelled or Claude Code ends
            # it, at the age its answer names; one for a single time, until that time
            # (a day, where it names none).
            self.until[result["id"]] = now + schedule_age(result) if result.get("recurring") else a_time(result.get("nextFireAt")) or now + FORGOTTEN_S * 1000
        elif tool == "CronDelete":
            self.until.pop(a_name(result.get("id")), None)
            if result.get("endedLoopWakeup"):
                self.until.pop("loop", None)
        elif tool == "CronList" and isinstance(result.get("jobs"), list):
            # All that stands, a loop's wake-up among it. One that comes again keeps the
            # time it had: the list does not say when it was made, nor its age, and one
            # that the daemon first hears of here was made that age before at the most.
            # The loop's wake-up is listed as a schedule for one time, under a number of
            # its own and with the time it is set for (2.1.328): it stays the loop's.
            # Under its number the daemon no longer knew it for a loop's, held on after
            # the loop was ended, and said nothing when it went with Claude Code.
            loop = self.until.get("loop")
            listed = [job for job in result["jobs"] if isinstance(job, dict) and a_name(job.get("id"))]
            its = next((job["id"] for job in listed if loop and not job.get("recurring") and job.get("nextFireAt") == loop), None)
            self.until = {job["id"]: (self.until.get(job["id"]) or now + schedule_age(job, listed=True)) if job.get("recurring")
                          else a_time(job.get("nextFireAt")) or now + FORGOTTEN_S * 1000
                          for job in listed if job["id"] != its}
            if its:
                self.until["loop"] = loop

    def woke(self, msg):
        """Claude Code began a turn by itself (`command_lifecycle` with `wakeup_source`)."""
        now = now_ms()
        if msg.get("wakeup_source") == "loop_wakeup":
            # The wake-up that was waited for: its turn sets the next one, and a turn
            # that sets none was the loop's last. One that waited in the queue while a
            # turn set a newer one names another time: the newer one still stands.
            if msg.get("scheduled_for") in (None, self.until.get("loop")):
                self.until.pop("loop", None)
            return
        # A schedule's turn. One for a single time is over with it; one that comes again
        # stands. One the daemon knows nothing of holds nothing: the conversation's own
        # are known from its file (see `scheduled`), so this is one the folder's file
        # keeps (made in another conversation: it outlives a restart, by Claude Code's
        # own word, and whoever runs in the folder next has it), or the one word about
        # schedules that were missed. (It was believed for a day from each time it
        # came: no newer build replaced the daemon meanwhile.)
        for name in [name for name, until in self.until.items() if name != "loop" and until <= now + 60000]:
            del self.until[name]

    def calls_said(self, msg):
        """A call that makes a schedule or ends one, and then its answer (see `scheduled`),
        in a message of Claude's or in the answers it is given, as the wire says them."""
        content = (msg.get("message") or {}).get("content")
        for block in content if isinstance(content, list) else ():
            if not isinstance(block, dict):
                continue
            if block.get("type") == "tool_use" and block.get("name") in SCHEDULE_CALLS:
                self.calls[block.get("id")] = block["name"]
                if block["name"] == "ScheduleWakeup":
                    self.loop_prompt = loop_command(block)
                for old in list(self.calls)[:-50]:
                    del self.calls[old]
            elif block.get("type") == "tool_result" and block.get("tool_use_id") in self.calls:
                self.schedule_said(self.calls.pop(block["tool_use_id"]), msg.get("tool_use_result"))

    def loop_gone(self):
        """The loop's next wake-up is not coming (see Daemon.loop_ended): it holds nothing
        any more. Says the time it was set for, or None where none was waited for."""
        return self.until.pop("loop", None)


class Daemon:
    def __init__(self, slot, opts):
        self.slot = slot
        self.dir = slot_dir(slot)
        self.opts = opts
        self.cwd = opts["cwd"]
        private_folder(STATE)
        private_folder(os.path.join(STATE, "uploads"))
        private_folder(os.path.join(STATE, "cache"))
        # (No daemon for a slot whose folder is a link, or under a `slots` that is one:
        # the folder it names would be taken to 0700, and the log, the state file and
        # the socket written into it. `ensure` has said so to the pane: see no_link.
        # Looked at again once the folder is made, and that one made the person's own
        # as `uploads` is, not by its name: a link put there meanwhile was followed.)
        if not no_link(slot):
            private_folder(self.dir)
        if no_link(slot):
            raise SystemExit(no_link(slot))
        # One daemon per slot: a second one (two panes starting it at once) leaves before
        # it touches the log or the socket of the first.
        self.lock = self.own(opened_own, os.path.join(self.dir, "lock"), "a")
        # Tried for a second: a reader that asks whether the slot is held (every tail
        # does, see slot_locked) holds the lock itself for the moment it takes to ask.
        deadline = time.time() + LOCK_WAIT_S
        while True:
            try:
                fcntl.flock(self.lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except OSError:
                if time.time() >= deadline:
                    raise SystemExit("slot %s already has a daemon" % slot)
                time.sleep(0.02)
        # What the log alone has of the conversation's course (EACH in KEPT: how the turns
        # ended, the notes no file has), as the daemon before this one's log has it: read
        # before that starts over (see each_in).
        self.each = each_in(os.path.join(self.dir, "events.jsonl"))
        self.log = self.own(Log, os.path.join(self.dir, "events.jsonl"), os.path.join(self.dir, "blobs"))
        self.log.still = self.still_owed
        self.log_tried = 0.0  # when a log short of lines was last tried to be started over (see tend_log)
        self.log_failed = 0.0  # when a log last could not be started over for what the reading of the session's file raised
        self.log_fails = 0  # …and how many times running: each doubles the wait for the next try (see log_waits)
        self.unread = None  # what a reader of the session's file last raised, until a reading says it (see reads)
        # What the daemon before this one says it left: looked at once, at the first start.
        self.left = read_json(os.path.join(self.dir, "meta.json"), {}) or {}
        self.orphaned = None  # …and the "!" lines' jobs it held when it was ended from outside, until that is said (see say_orphaned)
        self.said_unkept = False  # the pane was told that Claude Code did not keep the folder's trust
        self.said_unread = False  # …that it did not read it (again after a /restart: `unkept`)
        self.vouched = set()  # the folders whose trust this daemon told Claude Code in a start for that alone (see vouch)
        self.adopts = False  # what this daemon's descendants leave behind is handed to it (see adopt_orphans)
        self.ended_before = set()  # children that were over at the last look, and not collected
        self.proc = None
        self.reader = None  # the thread that reads what the running Claude Code says
        self.starting = threading.RLock()  # held by whoever ends or starts Claude Code
        self.sending = threading.Lock()  # one message of the person at a time
        self.shut = None  # the Claude Code whose input the daemon closed, to end it
        self.unheard = None  # the Claude Code whose last words the daemon stopped waiting for (see kill_claude)
        self.taking = set()  # the Claude Codes whose reader is in the middle of a line (see given_up)
        self.lines_heard = 0  # how many lines were taken of what the daemon's Claude Code says (see end_unsaid)
        self.over_seen = None  # (the Claude Code that is over and has not said so, that count), since when, and since when it is over: the main loop's look
        self.over_said = None  # the Claude Code whose end is said (see claude_over)
        self.over_lock = threading.Lock()  # held to look at that and mark it: an end is said once
        self.not_found = None  # the entry a Claude Code said it does not have, when told to end the conversation there
        self.replaced = False  # it ends so that this build's daemon takes its place (see `stop`, cmd_ensure)
        self.door_shut = False  # the socket's name is gone: nobody new is taken (see run, serve_socket)
        self.news = []  # the task news written into the log, by uuid (the last few): see news_once
        self.news_lock = threading.Lock()
        self.flows = {}  # the workflows this Claude Code started: task id → the run's id, or None until the call's answer names it (see flow_known)
        self.news_until = 0.0  # until then the session's file is looked at often: a workflow just ended (see file_nap)
        self.look = threading.Event()  # set where the session's file is to be looked at now, not at the nap's end (see watch_file)
        self.lists = {}  # the last list of each workflow that runs, as it stands in the log: see on_task_progress
        self.session_id = opts.get("resume") or None
        self.model = None
        self.mode = None
        self.title = None
        self.sent = {}  # request_id -> Sent, for requests of the daemon that Claude has not answered
        self.rid = 0
        self.deltas = {}  # (parent, index, kind) -> [template, text]
        self.delta_order = []
        self.delta_lock = threading.Lock()
        self.delta_held = threading.Event()  # set where a piece is held (holds_back): the flusher sleeps until then
        self.thinking_tokens = None
        self.last_read = time.time()
        self.looked_at = self.last_read  # when the main loop last looked at the clock
        self.detached_at = None
        self.started_at = now_ms()
        self.stopping = False
        self.spawns = 0
        self.hold = bool(opts.pop("hold", None))  # the first start is left to the command that follows (see held)
        self.worktree_next = opts.pop("worktree", None)  # one new conversation in a worktree
        self.ask_where = False
        self.fresh = False
        self.said_last = False  # "bridge_exit" is written: nothing is noted after it
        self.last_word = threading.RLock()  # held to look at that and write, and to say the last word
        self.saving = threading.Lock()  # one picture of the state at a time, taken and written (see save)
        self.up = threading.Event()  # set once claude was started, or could not be
        self.env = None  # the person's shell's environment, once it was asked: ran_in asks, and nothing else reads it
        self.env_from = None
        self.env_lock = threading.Lock()  # one asks the shell, and whoever needs its answer meanwhile waits for it
        self.written = []  # uuids of the person's messages handed to Claude Code, and of the "!" lines taken (the last 200)
        self.wants_trust = None  # what to start once the folder is trusted (a session id, or True)
        self.trust_held = None  # a folder the person said yes to that is not kept beyond this daemon (home)
        self.goes_to = None  # where the conversation is to go on, said by the command that stops this daemon ("terminal")
        self.handed_off = None  # the same, once Claude Code is gone and the log says so
        self.ending = threading.Event()  # set with `stopping` by a command: the main loop need not wait out its second
        self.rested = threading.Event()  # set whenever a turn ends: an interrupted one is waited for here
        self.serving = set()  # the threads that are answering a command right now
        self.reported = None
        self.shells = set()  # the threads that run a "!" command of the person right now
        self.shell_asked = {}  # …and the line each was answered yes for, from its answer on (see handle, last_look)
        self.lines_said = set()  # those of them that have their row, or the line that says they were not run (under `last_word`)
        self.shell_procs = set()  # …the shell of each
        self.shell_by = {}  # …and the line of each shell (see end_shells)
        self.lines_met = set()  # the threads of the lines that the daemon's end waits for, until each is over (see lines_say)
        self.shell_lines = {}  # …and the line each of those threads runs, once it has begun (see jobs_held)
        self.shells_ended = False  # the daemon's end has ended what was left of them (see run, jobs_orphaned)
        self.shells_left = []  # (group, reader) of each "!" command whose shell is over and whose output something still holds
        self.left_by = {}  # …and the line that left it, by its group: said when it is ended with the daemon (see end_shells)
        self.left_lock = threading.Lock()  # held while that list is made anew: two "!" lines may end at the same moment
        self.shell_starts = threading.Lock()  # held while a "!" line's shell is started, and while the daemon's end lists what is to end (see shell)
        self.layered = False  # the denial goes as a layer of its own: the conversation names settings (see with_denial)
        self.said_unruled = False  # the pane was told that Claude Code does not hold it (once: see say_unruled)
        self.unruled_next = False  # …and is told again by the next Claude Code that is started (see op_restart)
        self.listing = threading.Lock()  # held while the folder's files are listed anew after a turn (see renew_files)
        self.last_said = None  # the uuid of the conversation's last message that the log has
        # What changed about the folder since a turn last began ("moved", "dirs"): the
        # turn's `init` names the folder and the folders added, and until the next one
        # a log that starts over says them anew (see log_over).
        self.since_init = set()
        # (self.each, above: how each turn ended and the notes no file has, as (the
        # message it came after, the line, when).)
        self.fresh_process()

    @staticmethod
    def own(opened, *how):
        """One of the slot's own files, opened as the daemon starts; where a link stands
        under its name, or what is no file, the daemon ends, and says why (put there
        since the look of no_link: said as that one says it, and no traceback)."""
        try:
            return opened(*how)
        except NotOwn as e:
            raise SystemExit(str(e)) from None

    def fresh_process(self):
        """What the daemon knows of one Claude Code process, as it stands before that
        process has said a word: so when the daemon is made, and again at every start.
        (The one list of these: there were two, and a field in one only is how a new
        Claude Code is taken to know what the one before said.)"""
        self.state = "starting"
        self.exit = None
        # One writer at a time, to this one: a write that stays in the way of the one
        # before, once that is ended (something else holds its input open), is in no
        # way of this one's (a start waited for it with its `initialize`, for good).
        self.stdin_lock = threading.Lock()
        self.pending = {}  # request_id -> subtype, for requests Claude is waiting on
        self.asked = {}  # request id -> the whole input of a permission request
        self.suggested = {}  # request id -> the rules Claude Code suggested with it, whole (see rules_whole)
        self.capabilities = ()  # what this Claude Code said it can do (system/init), once a turn began
        self.defaulted = None  # a mode the daemon itself asked for, until Claude Code confirms it
        self.branch = None  # noted again: the pane starts over with each start
        self.background = 0  # background work is one process's: a new one has none
        self.wakes = Wakes()  # what this Claude Code is to wake for by itself (a loop, schedules)
        self.compacted = False  # the conversation was compacted since the context's size was last asked
        # What the session had cost when the daemon last heard: as its file says when it is
        # picked up (Claude Code goes on from that), then at each turn's end (see on_result).
        self.cost = 0.0
        self.elsewhere = None  # why Claude Code was not started: the conversation is open in a terminal
        self.held_by = None  # …and what has it open there: "terminal", or "another Claude Code" (one no terminal shows)
        self.at_rest = False  # Claude Code said that it is idle, and nothing began since
        self.turn = False  # a turn is under way, or a message waits to begin one (see state_said)
        self.ahead = set()  # the person's messages handed to Claude Code that no turn has begun with, by uuid
        self.told = []  # the messages a "!" line was told to this Claude Code with, by uuid (the last few): see handle, "interrupt"
        self.cut_for = False  # Claude Code said that it cut the turn for a message sent now: its "interrupted" line is to come
        self.tells_state = False  # this Claude Code says itself when it works and when it rests
        # What this Claude Code said of how it stands that makes a row where it is said
        # (TOPIC in KEPT): the last word on each usage limit and on the goal, as (the
        # message it came after, the line, when). A new Claude Code says its own.
        self.topics = []
        self.said_since_model = False  # an answer was written since the person last chose a model

    def loop_ended(self):
        """The Claude Code that had a loop's next wake-up is gone, and the loop with it:
        no Claude Code started on the conversation has that wake-up (see `scheduled`),
        and nothing said so: the pane showed "Wake up … in 20m" and the person waited.
        Said once, as a row that stays behind the message it came after (`loop_lost`:
        the time the wake-up was set for, and the command the loop comes again with,
        for the pane to name). The wake-up holds the daemon no longer."""
        due = self.wakes.loop_gone()
        if due:
            self.note("loop_lost", due=due, prompt=self.wakes.loop_prompt)

    def report(self, state, kind=None):
        """Tells herdr-core how the session stands (OSC 7501), as agents in terminals do:
        `hc ls` shows it and `hc wait mc-<slot>` waits on it."""
        if state == self.reported:
            return
        self.reported = state
        try:
            sys.stdout.write("\033]7501;state=%s:app=claude-code%s\033\\" % (state, ":kind=%s" % kind if kind else ""))
            sys.stdout.flush()
        except Exception:
            pass

    def say(self, text):
        """A line for whoever reads this daemon's terminal (`hc read mc-<slot>`)."""
        try:
            sys.stdout.write("%s  %s\n" % (time.strftime("%H:%M:%S"), text))
            sys.stdout.flush()
        except Exception:
            pass

    def traced(self, e):
        """Where something a guard caught was raised (see raised_at), beside the line
        that says what: for the daemon's terminal alone (its other output: no line of
        the log, which the pane reads). Once for each thing raised: what a reader
        raised is said where it is caught and again by the reading that tells the
        pane of it."""
        try:
            if getattr(e, "mc_traced", False):
                return
            e.mc_traced = True
            sys.stderr.write(raised_at(e))
            sys.stderr.flush()
        except Exception:
            pass

    # -- state file ---------------------------------------------------------------------------

    def state_said(self):
        """How the conversation stands for whoever asks the daemon (`status`, the slot's
        file, herdr-core): Claude Code's own word, but at work only while a turn is
        under way. Claude Code says `idle` when nothing of the session runs any more,
        and so not while an agent or a workflow that a turn left in the background runs
        on: the answer stood there, and a pane that was not shown said "working" for as
        long as the agent took. `state` stays Claude Code's word: by that alone the
        daemon is put to sleep and its log starts over (and such work is counted in
        `background`, which keeps a newer build from replacing the daemon under it)."""
        return "idle" if self.state == "running" and not self.turn else self.state

    def meta(self):
        return {
            "version": VERSION, "slot": self.slot, "cwd": self.cwd, "pid": os.getpid(),
            "claude_pid": self.proc.pid if self.proc and self.proc.poll() is None else None,
            "session_id": self.session_id, "model": self.model, "mode": self.mode, "title": self.title,
            "state": self.state_said(), "pending": list(self.pending.keys()), "started_at": self.started_at,
            "size": self.log.size, "seq": self.log.seq, "exit": self.exit, "opts": self.opts,
            "background": self.background, "scheduled": self.wakes.scheduled,
            # The person's "!" commands that run right now, and what one left running
            # (`!server &`): they end with this process.
            "shells": self.shells_held(),
            # …and the line of each job, for the daemon after one that is ended from
            # outside to name (see jobs_orphaned).
            "jobs": self.jobs_held(),
            # Where the conversation is instead of here: "terminal" is the pane's word for
            # "it went on in a terminal" (a Claude Code no terminal shows is none).
            "handed_off": self.handed_off or self.held_by,
            "stopping": self.stopping,
            # …and its end has come as far as its "!" commands' end (see jobs_orphaned).
            "shells_ended": self.shells_ended,
            # …for another daemon to take its place: said only where it is so (see ends_for).
            **({"replaced": True} if self.replaced else {}),
            # Where this conversation's Claude Code keeps its files, when its environment
            # names a folder: for the short commands the pane runs (see slot_env).
            "config_dir": self.ran_in(ask=False).get("CLAUDE_CONFIG_DIR") or None,
            "file": os.path.abspath(__file__),
        }

    def left_running(self):
        """What the person's "!" lines left running that would end with this daemon: each
        group that still has somebody in it and still holds its line's output (see
        end_shells). A look for whoever asks, the list as it is: one question of the
        system for each such job."""
        return [left for left in list(self.shells_left) if left_runs(left)]

    def shells_held(self):
        """How many of the person's "!" commands would end with this daemon: those that
        run right now, and what a line left running (`!npm run dev &`: its row is long
        over). While there is one the daemon does not rest: it is not replaced by a
        newer build and not put to sleep for being unread, as for Claude's own work in
        the background, until the job is over (seen here, and by the main loop within
        its second) or a day went by with nobody looking. Counted by nothing, such a
        job ended without a word at every install, and half an hour after its tab was
        last shown."""
        return len(self.shells) + len(self.left_running())

    def jobs_held(self):
        """The "!" lines that run right now, and those whose jobs still run (see
        left_running), as they were typed, the first 400 characters of each."""
        by = dict(self.left_by)
        return ([line[:400] for line in list(self.shell_lines.values()) if line]
                + [by[group][:400] for group, _reader in self.left_running() if by.get(group)])

    def rests(self):
        """Whether nothing is under way that would end with this daemon (see `rests`):
        what cmd_ensure reads from `status` before it replaces a daemon, asked of the
        daemon itself (see `stop`)."""
        return rests(self.meta())

    def save(self, last=False):
        # The picture is taken and written in one step. Two threads save at the same
        # moment (a command's and the one that reads Claude Code), and the one that had
        # taken its picture first could write last: the file then said the older state
        # until the next save (not "stopping" after a stop was answered, which `handed`
        # goes by; the state, the mode and the conversation a start reads).
        # And none is made behind the daemon's last word but its own closing one
        # (`last`: see run), whoever asks, on whichever thread: looked at here, under
        # the lock the file is written under, so a save that is under way is over
        # before the closing one begins and none begins behind it. A "!" line that ends
        # by itself as the daemon ends is counted no more where the end lists whom to
        # wait for (see lines_say) and still has its closing save to make: it made it
        # as the process left, and a half-written `meta.json.….tmp` stayed in the slot.
        try:
            with self.saving:
                if self.said_last and not last:
                    return
                write_json(os.path.join(self.dir, "meta.json"), self.meta())
        except Exception:
            pass

    def note(self, kind, **data):
        # The daemon's last word is its last line: a thread that ends late (the branch
        # asked of git) adds nothing after it. Looked at and written in
        # one step: a thread that looked a moment before the last word was said wrote
        # its line behind it (the look and the writing were two steps).
        # (And the log is shut behind that word for the lines that are not noted here,
        # Claude Code's and the person's: see Log.append.)
        with self.last_word:
            if self.said_last:
                return None
            data["type"] = kind
            at = self.log.append("b", data, last=kind == "bridge_exit")
        self.keep("b", data, at)
        return at

    def keeps(self, change, line=None):
        """What a command changes of what the slot's file says (a folder added, the
        mode, the model, where the conversation works), kept in one step with the look
        at the daemon's last word, and whether it was: `change` is run and `line` (a
        note's kind and what it says) is written with it, or behind that word neither
        is. The one door for whoever then ANSWERS by it: kept before the last word, the
        daemon's closing save has it (see run) and the answer is yes; behind it nothing
        of it is held and the command is told to come again (GOING), which the pane
        does once this daemon is gone. Kept first and looked at afterwards, a folder of
        /add-dir stood in the file under an answer that said it did not (the closing
        save came between the keeping and the line), and a mode, a model or a move
        that Claude Code took a moment before its end was answered as taken and stood
        in no file. (The save itself is outside the lock, as every save: see save.)"""
        with self.last_word:
            if self.said_last:
                return False
            change()
            if line:
                self.note(line[0], **line[1])
        self.save()
        return True

    def keep(self, kind, line, at):
        """What a line written to the log leaves with the daemon for when the log starts
        over (see KEPT): one that is kept each time goes with how the turns ended, to be
        said again behind its message; of one that stands and makes a row where it is
        said, the last on its subject."""
        how, name = kept(kind, line)
        behind = stands_behind(kind, line, self.last_said) if how == EACH else None
        if behind:
            self.each.append(behind + (at,))
            del self.each[:-600]
        elif how == TOPIC:
            self.topics = [one for one in self.topics if kept(kind, one[1])[1] != name] + [(self.last_said, line, at)]

    # -- Claude -------------------------------------------------------------------------------

    def argv(self, resume):
        """What Claude Code is started with, up to the conversation's own arguments:
        those stand last, with the daemon's denial where it stands there (see start)."""
        o = self.opts
        argv = [
            find_claude_in(self.ran_in()), "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
            "--include-partial-messages", "--replay-user-messages", "--include-hook-events",
            "--forward-subagent-text", "--permission-prompt-tool", "stdio", "--enable-auth-status",
        ]
        if o.get("skip_permissions_available", True):
            argv.append("--allow-dangerously-skip-permissions")
        if o.get("prompt_suggestions", True):
            argv += ["--prompt-suggestions", "true"]
        if resume:
            # (Where it ends for now, and whether as a copy: kept in the options, and so
            # in the slot's state file, until a turn is said: see Cut.)
            argv += ["--resume", resume] + self.cut.flags()
        elif self.worktree_next:
            # A new conversation in a git worktree of its own, once; Claude Code names it
            # when no name is given. Where it is, is asked when it runs (see "where").
            argv.append("--worktree")
            if worktree_named(self.worktree_next):
                argv.append(self.worktree_next)
            self.ask_where = True
        elif o.get("continue"):
            argv.append("--continue")
        # Asked for once: a conversation that is picked up again is where it is.
        self.worktree_next = None
        for flag, key in (("--model", "model"), ("--permission-mode", "mode"), ("--effort", "effort"), ("--name", "name")):
            if o.get(key):
                argv += [flag, str(o[key])]
        for extra in o.get("add_dirs") or []:
            argv += ["--add-dir", extra]
        return argv

    def mode_next(self):
        """The permission mode the next start is given, as its own line will name it
        (see argv, and the conversation's own arguments, which stand behind: start),
        or None: said in the `reset` line, and in a daemon's first (`bridge`: see
        run). Between that line and the start's the
        history is read back and the person's shell may be asked, a second or more,
        and the pane, which starts its picture over at `reset`, said "ask" under the
        box of a conversation that goes on in "accept edits" (/clear, /restart, a
        rewind): Shift+Tab then walked on from there."""
        mode = self.opts.get("mode")
        return mode_given((["--permission-mode", str(mode)] if mode else []) + with_denial(self.opts.get("args") or [])[0])

    def flag_layer(self, dirs=None):
        """The settings the daemon gives a running Claude Code as a layer of its own
        (`apply_flag_settings`): the denial, where it could not stand in `--settings`
        (see with_denial), and the folders /add-dir added. Always whole: a patch
        replaces the layer's `permissions`, and a patch of the folders alone would take
        the denial out."""
        layer = kept_from_claude() if self.layered else {"permissions": {}}
        dirs = self.opts.get("add_dirs") if dirs is None else dirs
        if dirs:
            layer["permissions"]["additionalDirectories"] = list(dirs)
        return layer

    def layer_answered(self, claude, resp):
        """Claude Code's answer to the denial given as a layer (see start), from the
        Claude Code it was given to. Nothing waits for it: Claude Code reads what is
        written to it one line at a time and has taken the layer before it reads the
        next (2.1.328: the request is awaited in its reading loop), and a start writes
        the request before any message can be (claude_now). A message goes without the
        rule only where Claude Code refused it: said here."""
        if claude is self.proc and resp.get("subtype") != "success":
            self.say_unruled(NOT_TAKEN % (STATE, str(resp.get("error") or "it refused").rstrip(".")))

    def rules_read(self, claude, resp):
        """Whether the denial is among the rules Claude Code holds (`list_permission_rules`,
        asked at every start behind the layer or, with no settings of his, behind
        `initialize`), from the Claude Code that was asked. The layer's "success" says
        that it was read, not that it counts: where the machine's managed settings
        allow only their own rules, every other rule is listed as not in effect. (A
        Claude Code that does not know the question says nothing either way.)"""
        inner = resp.get("response") if resp.get("subtype") == "success" else None
        # (The answer holds them under `state`: seen live, 2.1.328.)
        inner = inner.get("state") if isinstance(inner, dict) else None
        if claude is not self.proc or not isinstance(inner, dict) or not isinstance(inner.get("rules"), list):
            return
        held = set(rule.get("rule") for rule in inner["rules"]
                   if isinstance(rule, dict) and rule.get("behavior") == "deny" and not rule.get("notInEffect"))
        if all(rule in held for rule in kept_from_claude()["permissions"]["deny"]):
            # (In force: a later Claude Code that does not hold it is news again.)
            self.said_unruled = False
        elif inner.get("managedOnly"):
            self.say_unruled(NOT_HELD % (STATE, MANAGED_ONLY))
        else:
            self.say_unruled(NOT_HELD % (STATE, NOT_AMONG))

    def say_unruled(self, text):
        if not self.said_unruled:
            # Once: every wake is a start. Again after a command of the person's that
            # starts Claude Code anew (op_restart: /restart, which the line names as the
            # way to try again; /clear and /resume, whose conversation has no line of
            # its own yet), and once a Claude Code in between held the rule.
            self.said_unruled = True
            self.note("error", text=text)

    def claude_now(self):
        """The Claude Code that runs, once no start is under way. A start writes its
        own requests (`initialize`, the denial as a layer) under this lock: what is
        written to the Claude Code this answers stands behind them. And written for
        this one alone (write's `to`), it goes to no Claude Code started later: a
        message from before a /clear landed in the new conversation, ahead of its
        `initialize` (which Claude Code then takes as a second one: the trust told in
        it is not read)."""
        with self.starting:
            return self.proc

    def launch(self, argv, env):
        """Claude Code's process, in the session's folder. (The tests start a stand-in here.)"""
        return subprocess.Popen(argv, cwd=self.cwd, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, bufsize=0, start_new_session=True)

    def held(self):
        """A daemon started for a command that starts Claude Code itself (`ensure --hold`)
        starts none of its own: started on the slot's conversation first, Claude Code
        ran for the moment before the command ended it for another conversation, or
        for this one cut, with the history read back and whoever else had the
        conversation open stopped. The command comes within a second or two. Where it
        does not come at all (the pane went, the link dropped), the conversation is
        started here after HOLD_S, as it would have been: the person asked for it.
        (Where it came and was refused, nothing is started: see let_go.)"""
        deadline = time.time() + HOLD_S
        while time.time() < deadline and not self.spawns and not self.stopping:
            time.sleep(0.05)
        with self.starting:
            if not self.spawns and not self.stopping:
                self.spawn(self.session_id)

    def spawn(self, resume, undone=None):
        """Starts Claude Code, on the conversation `resume` or on a new one, and says
        whether it did (see start). One start at a time, whoever asks for it: see
        start_over."""
        with self.starting:
            # A daemon that is being stopped starts nothing more.
            return not self.stopping and self.start(resume, undone)

    def start(self, resume, undone=None):
        """True once the start is where it can get: Claude Code runs, or could not be
        started (the log says why), or the folder's question is asked. False when
        nothing was started and whoever asked must be told: the daemon is being stopped,
        or the conversation is open somewhere else (`elsewhere` then says where).
        `undone`: what the pane is still to be told of a cut that whoever asks for the
        start has taken out already (see cut_undone)."""
        self.spawns += 1
        self.unanswered()
        self.fresh_process()
        self.up.clear()
        self.fresh = not resume  # its file, once there, holds nothing the pane has seen
        # A folder nobody has trusted yet: Claude Code is not started in it (it would read
        # and may run the project's hooks) until the person says so.
        # `root`: the repository the folder is in, for the question to name.
        trusted = trusted_by(self.cwd, self.ran_in(), self.trust_held)
        if trusted is None:
            self.state = "stopped"
            self.wants_trust = resume or True
            self.note("untrusted", cwd=os.path.realpath(self.cwd), root=repository_of(self.cwd))
            self.say("waiting for the folder to be trusted: %s" % self.cwd)
            self.save()
            self.up.set()
            return True
        if resume and not self.transcript(resume):
            # Its file is gone: Claude Code would refuse to resume it, at every try.
            self.note("history", session_id=resume, found=False, count=0)
            resume = None
            self.forget()
        self.end_leftover()
        if resume:
            # A conversation picked up here may still have a process in another pane's
            # slot (that pane took it over, or its tab closed while Claude worked): two
            # would write one session file. A copy writes a file of its own.
            copy = bool(self.cut.copy)
            if not copy:
                stop_other_holders(resume, self.slot)
            undone = self.cut_undone(resume) or undone
            self.replay_history(resume, self.cut.at, after=self.behind())
            if undone:
                self.note("error", text=undone)
            self.say_orphaned()
            held = None if copy else holder_of(resume)
            if held:
                # Nothing is started beside it. A terminal's (/terminal, or the person's
                # own `claude --resume`): said as a hand-over, which the pane knows.
                pid, args = held
                if headless(args):
                    self.elsewhere = ("another Claude Code (pid %d on Claude's machine) still works on this conversation: "
                                      "`kill %d` there, then send that again" % (pid, pid))
                    self.held_by = "another Claude Code"
                    self.note("error", text=self.elsewhere, held=True)
                else:
                    self.elsewhere = "this conversation is open in a terminal (claude, pid %d): quit Claude Code there, then send that again" % pid
                    self.held_by = "terminal"
                    self.note("handed_off", to="terminal", session_id=resume, pid=pid)
                self.say(self.elsewhere)
                self.state = "stopped"
                self.save()
                self.up.set()
                return False
        else:
            self.end_cut()
            self.keep_cut(copy=False)
            self.last_said = None  # a conversation that begins: nothing the log has is a message of it
            self.say_orphaned()
        own, self.layered = with_denial(self.opts.get("args") or [])
        argv = self.argv(resume) + own
        env = self.ran_in()
        # File checkpoints, so that code can be rewound to before a message (off by default
        # for a headless session).
        env.setdefault("CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING", "1")
        # Claude Code says when a turn starts and ends, whoever started it (a schedule, a
        # watch, a task that finished): the daemon must not take such a turn for idleness.
        env.setdefault("CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS", "1")
        if trusted != "claude" and trusted not in self.vouched and not above_home(os.path.realpath(self.cwd)) and not self.stopping:
            # The yes was given at the pane's question and Claude Code's own record does
            # not have it: told first, in a start for that alone (see vouch). Its record
            # then has it, and the conversation's own start is told nothing. Once for a
            # daemon, whatever came of it: where Claude Code does not keep the yes, or
            # does not answer, that was one more Claude Code and up to VOUCH_S at every
            # wake and every /clear. (The conversation's own start is told below.)
            self.vouched.add(trusted)
            kept = self.vouch(trusted, env)
            if kept:
                trusted = trusted_by(self.cwd, self.ran_in(), self.trust_held) or trusted
            elif kept is False:
                self.unkept()
        if self.stopping:
            # Told to end while this start was under way (asking the shell takes seconds).
            self.up.set()
            return False
        self.note("spawn", argv=argv[1:], cwd=self.cwd, resume=resume, claude=argv[0], env_from=self.env_from,
                  model=self.opts.get("model"), home=os.path.expanduser("~"))
        self.say("starting claude%s in %s" % (" (resume %s)" % resume if resume else "", self.cwd))
        try:
            self.proc = self.launch(argv, env)
        except Exception as e:
            self.proc = None
            self.state = "exited"
            self.exit = {"error": str(e)}
            self.note("exit", error=str(e))  # the pane writes "Claude Code did not start: " before it
            self.say("Claude Code did not start: %s" % e)
            self.save()
            self.up.set()
            return True
        if self.unruled_next:
            # (Here, where the Claude Code before is the daemon's own no more: see op_restart.)
            self.unruled_next = self.said_unruled = False
        self.up.set()
        proc = self.proc
        self.reader = threading.Thread(target=self.read_stdout, args=(proc,), daemon=True)
        self.reader.start()
        threading.Thread(target=self.read_stderr, args=(proc,), daemon=True).start()
        self.save()
        # The session answers `initialize` with its commands, models and account: logged for the pane.
        # perTaskStopAffordance: the pane can stop each background task by itself, so a Stop
        # ends the turn and leaves background agents and commands running.
        hello = {"subtype": "initialize", "perTaskStopAffordance": True}
        if trusted != "claude":
            # Claude Code's own record still does not have the person's yes: the home
            # folder's is never kept (it holds for one session, so it is told every
            # time), or the start that was to tell it gave no answer or could not keep
            # it. Told here it counts while this process runs, though not for what was
            # read when it started (see vouch).
            hello["workspaceTrust"] = {"accepted": True, "directory": trusted}
        try:
            self.control(hello, then=lambda resp: self.initialized(resp, told="workspaceTrust" in hello))
            if self.layered:
                # Right behind `initialize`, before any message of the person's (claude_now).
                self.control({"subtype": "apply_flag_settings", "settings": self.flag_layer()}, then=lambda resp: self.layer_answered(proc, resp), shown=False)
            self.control({"subtype": "list_permission_rules"}, then=lambda resp: self.rules_read(proc, resp), shown=False)
            # Its settings are large: only what the pane draws with is noted.
            self.control({"subtype": "get_settings"}, then=self.settings_read, shown=False)
            # How full the context is, for the meter: a resumed conversation has no turn to say so yet.
            if resume:
                self.control({"subtype": "get_context_usage", "detail": "summary"}, then=self.context_read, shown=False)
            elif self.ask_where:
                self.ask_where = False
                self.control({"subtype": "get_status"}, then=self.where_read, shown=False)
        except Shut:
            # It ended before it was asked (a launcher that fails at once): the thread
            # that reads it says so. Raised from here it ended the daemon's own thread
            # at its first start, with no word in the log and its pid and socket left.
            pass
        return True

    def vouch(self, folder, env):
        """Tells Claude Code that the person said yes to this folder, in a process started
        for that alone, and says what came of it: True, it is in Claude Code's own record
        now; False, it is not; None, there was no answer. Claude Code reads much of a
        project while it starts (which .mcp.json servers are approved, the project's
        plugins, the hooks and servers its agents name), and what it is told afterwards
        counts for those from its next start only: the first conversation after "Trust
        and start" would run without them, and say nothing. So the conversation's own
        process is started after this one, in a folder Claude Code already trusts. This
        one gets none of the conversation's options (no session to resume, no worktree)
        and no message; it is over in a second or two, once per folder. Told of the trust
        it would at once start the project's MCP servers and run its SessionStart hooks,
        as the conversation's own process does a moment later: it is started without
        both (seen with 2.1.327: the record is kept all the same)."""
        argv = [find_claude_in(env or os.environ), "-p", "--input-format", "stream-json", "--output-format", "stream-json",
                "--verbose", "--permission-prompt-tool", "stdio",
                "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}', "--settings", '{"disableAllHooks":true}']
        try:
            proc = self.launch(argv, env)
        except Exception:
            return None
        kept = None
        try:
            threading.Thread(target=proc.stderr.read, daemon=True).start()  # nobody reads it: it must not fill
            hello = {"subtype": "initialize", "workspaceTrust": {"accepted": True, "directory": folder}}
            proc.stdin.write((json.dumps({"type": "control_request", "request_id": "mc-vouch", "request": hello}) + "\n").encode("utf-8"))
            proc.stdin.flush()
            said = b""
            source = proc.stdout.fileno()
            deadline = time.time() + VOUCH_S
            while kept is None and time.time() < deadline and not self.stopping:
                if not select.select([source], [], [], 0.05)[0]:
                    if proc.poll() is not None:
                        break
                    continue
                piece = os.read(source, 1 << 16)
                if not piece:
                    break
                said += piece
                *lines, said = said.split(b"\n")
                for line in lines:
                    try:
                        answer = (json.loads(line) or {}).get("response") or {}
                    except (ValueError, AttributeError):
                        continue
                    if answer.get("request_id") == "mc-vouch":
                        inner = answer.get("response") if answer.get("subtype") == "success" else None
                        kept = bool(isinstance(inner, dict) and inner.get("workspace_trust_recorded"))
        except Exception:
            pass
        finally:
            leave(proc, LEAVE_S)
        self.say("the folder's trust was told to Claude Code: %s" % {True: "recorded", False: "not recorded", None: "no answer"}[kept])
        return kept

    def unkept(self, read=True):
        """Claude Code did not keep the person's yes (it could not write its record, or
        takes the folder for another than the one named): said in the pane, once.
        `read` False: it did not read it at all, and its record may be whole: asking in
        a terminal cures nothing then, telling it again may: that line is said again
        after a /restart of the person's (op_restart), which it names. (Not the first:
        a record that cannot be written is not written at the next start either, and
        the line stood in the pane once per restart.)"""
        said = "said_unkept" if read else "said_unread"
        if not getattr(self, said):
            setattr(self, said, True)
            off = "the project's MCP servers, plugins and agent hooks may stay off"
            if read:
                self.note("error", text="Claude Code did not keep that this folder is trusted: %s here. "
                                        "Start claude in a terminal in this folder once and answer its question." % off)
            else:
                self.note("error", text="Claude Code did not read that this folder is trusted: %s in this conversation. "
                                        "/restart tells it again." % off)

    def say_orphaned(self):
        """Says once what the daemon before this one left to nobody: the jobs of "!"
        lines it held when it was ended from outside (see jobs_orphaned). An error of
        the daemon's own, behind the conversation that was read back: a row that
        stays. Nothing is ended."""
        lines, self.orphaned = self.orphaned, None
        if lines:
            self.note("error", text=left_orphaned(lines), orphaned=len(lines))

    def end_leftover(self):
        """The Claude Code of the daemon that held this slot before, when it still runs: a
        daemon that was killed, not stopped, leaves it working with nobody to read it,
        and the next one would write the same session file beside it. Known by its
        arguments and not by its number alone, which may be another process's by now."""
        left, self.left = self.left, {}
        self.orphaned = jobs_orphaned(left) or self.orphaned
        pid = left.get("claude_pid")
        if not isinstance(pid, int) or pid <= 1:
            return
        args = arguments_of(pid)
        resumed = args[args.index("--resume") + 1:][:1] if "--resume" in args else []
        if not headless(args) or (resumed and resumed[0] not in (left.get("session_id"), (left.get("opts") or {}).get("resume"))):
            return
        # One whose daemon lives is another slot's (the number was used again): what a
        # killed daemon left belongs to nobody.
        up = parents_of(pid) or []
        if up and pane_daemon(arguments_of(up[0])):
            return
        self.say("ending the Claude Code the daemon before left running (pid %d)" % pid)
        for sig, patience in ((signal.SIGTERM, 3.0), (signal.SIGKILL, 2.0)):
            try:
                os.killpg(pid, sig)  # it was started in a group of its own
            except OSError:
                try:
                    os.kill(pid, sig)
                except OSError:
                    return
            deadline = time.time() + patience
            while time.time() < deadline:
                if not arguments_of(pid):
                    return
                time.sleep(0.02)

    def start_again(self, reason, fork=None):
        """Ends the Claude Code that runs and starts one on the same conversation, as the
        slot keeps it: cut where a rewind left it, and still the copy while it is one
        that has not begun (`fork`: a copy from here, /fork). The one call for "the same
        conversation again": /restart, /fork, a message that wakes Claude Code, the start
        after a cut that was refused. Whoever asks names neither the conversation nor
        its cut (see start_over, which reads both once the Claude Code before is gone)."""
        return self.start_over(SAME, reason, fork=fork)

    def start_over(self, resume, reason=None, at=None, fork=None):
        """Ends the Claude Code that runs and starts one: on the conversation `resume`
        (whole: a cut is of the conversation it was made in), on a new one (None), or on
        the one the slot has (SAME: cut as the slot keeps it, or at the entry `at`, a
        rewind's new cut; with no word on `fork`, as the copy it still is when it has
        not had its first turn). As a copy with `fork`. The
        one place where a process is replaced, and under the one lock every start takes:
        a command that comes while another start is still under way (the daemon's first
        one takes seconds) waits for it, and then ends what that one started. Without
        this a sleeping pane woken by /clear ran two Claude Codes. Says whether it
        started (see start): a stop may have come while it waited, and then nothing is
        done; the one who asked is told to ask again (GOING)."""
        with self.starting:
            if self.stopping:
                return False
            self.kill_claude()
            anew = bool(at)  # a cut named by whoever asks is one made now
            undone = None
            if resume is SAME:
                # Read here, and by nobody who asks: the last words of the Claude Code
                # that was just ended change both. The end of the first turn after a
                # rewind takes the cut out (see on_result), and a copy's first turn
                # names it (see on_init). /restart typed in the first turn after "Go
                # back" passed on the cut it had read before: the turn it ended was cut
                # away again, his message and all Claude did in it, without a word.
                resume = self.session_id
                if fork is None:
                    fork = bool(self.cut.copy)
                elif fork and resume and not anew and not self.cut.copy:
                    # A copy made now of a conversation that is cut (/fork after "Go
                    # back"): the look a start takes at the cut is taken here, while
                    # the slot is not a copy yet. A copy is not asked whether its
                    # file moved (it is cut where it was cut, whatever its original
                    # went on to), and one made now was not asked either: what was
                    # written behind the cut since (a turn Claude Code died in, a "!"
                    # line) was not in the copy, though the pane had shown it last.
                    undone = self.cut_undone(resume)
                at = at or self.cut.at
            # (With no conversation to go on, `forget` below takes both out again.)
            self.keep_cut(copy=bool(fork))
            if at:
                self.cut_at(at, resume, anew)
            else:
                self.end_cut()
            # (`copy`: the pane goes on in a copy from here, whatever the reason: /fork,
            # "Fork from here" in the Rewind sheet, a copy started again before it began.
            # The pane says so in the conversation. `mode`: the one the start that
            # follows is given, where it is given one: see mode_next.)
            mode = self.mode_next()
            self.note("reset", resume=resume or None, reason=reason, at=at if resume else None, **({"copy": True} if fork and resume else {}),
                      **({"mode": mode} if mode else {}))
            if resume:
                self.session_id = resume
            else:
                self.forget()
            return self.spawn(resume or None, undone)

    def copy_said(self):
        """What a `bridge` line says of a slot that holds a copy which has not begun (made
        by /fork or "Fork from here", its first turn still to come: see on_init): that it
        is one. The pane's reading starts over at such a line, with nothing of what it
        showed: the line that says "This is a copy…" there comes again only when the
        daemon says so again, as it does when it starts the copy (see start_over)."""
        return {"copy": True} if self.cut.copy and self.session_id else {}

    def forget(self):
        """The slot holds no conversation any more: a new one begins. A daemon started
        again before that one's first turn must not pick the old one up."""
        self.session_id = None
        self.title = None
        self.opts.pop("resume", None)
        self.end_cut()
        self.keep_cut(copy=False)

    @property
    def cut(self):
        """The rewind's cut the slot keeps, as it stands now (see Cut): with the entry a
        Claude Code of this daemon refused. Read here, by whoever asks anything of it."""
        return Cut.kept(self.opts, self.not_found)

    def keep_cut(self, **fields):
        """Writes what changed of the slot's cut (see Cut.keep), here and nowhere else."""
        Cut.keep(self.opts, **fields)

    def cut_at(self, at, session_id, anew=False):
        """A rewind: the conversation ends at the entry `at` until a turn is said after
        it. Kept with where its file ended when it was cut (`at_end`), by which a start
        knows whether the cut still holds (see cut_undone). A cut that stands is passed
        on as it is (a wake, /restart): its mark stays the one it was made with. One
        made now (`anew`) is marked now, also where it names the entry the slot already
        keeps: after "Go back", a message and a Claude Code that died in its turn (no
        end was said, the cut stood), "Go back" to that message cuts at the same entry
        again. With the old mark the start took the file for moved and the cut out: the
        failed turn was shown again, and his words were in the box as well."""
        if anew or at != self.cut.at:
            path = self.transcript(session_id) if session_id else None
            self.keep_cut(end=self.reads(ends_at, path) if path else None)
        self.keep_cut(at=at)

    def end_cut(self):
        """No cut stands: the conversation is picked up where its file ends."""
        self.keep_cut(at=None, end=UNMARKED)

    def cut_undone(self, session_id):
        """Looks, at a start, whether a rewind's cut (`at`) still holds, takes it out when
        it does not, and gives what the pane is told of it (None: nothing). It holds
        while Claude Code can end the conversation there (see Cut.fails: said, where
        it cannot) and while the conversation's
        file ends where it ended when the cut was made (`at_end`): Claude Code is told where the
        conversation ends. A file that ends elsewhere was written since. By this slot's
        Claude Code after the cut (a "!" line, a compaction: no turn, which would have
        ended the cut), or by another that went on with the conversation as it was: a
        terminal's takes no cut (/terminal, or the person's own `claude --resume` while
        the pane slept). Told the old cut, Claude Code ended the conversation before all
        of that, and nothing said so. Picked up plainly it goes on from what was
        written last, and that is what the pane is shown. Undone: it went on from where
        it ended before the cut, so what was gone back from is part of it again.
        (A cut kept by a build that did not mark it is believed once more, and marked
        here: a start writes the slot's state, and the rule itself, Cut.fails, is also
        asked by those who only read the conversation back: read_from.)"""
        cut = self.cut
        if not cut.at:
            return None
        path = self.transcript(session_id)
        why = self.reads(cut.fails, path)
        if not why:
            if not cut.copy and cut.end is UNMARKED:
                self.keep_cut(end=self.reads(ends_at, path))
            return None
        self.end_cut()
        return self.reads(cut.said, why, path)

    def reads(self, reader, *asked):
        """What a reader of the conversation's file answers (where it ends, whether a
        cut holds, what stands behind one), or None where the reading raises: nothing
        is known then, which every one of them says so (the file has no end, the cut
        has nothing against it and Claude Code is told it, nothing stands behind it).
        These are asked on the way to a start, between the end of one Claude Code and
        the start of the next: one that raised there left the pane with neither, and
        the file is another program's, read by rules of several hundred lines. What
        was raised is said in the daemon's terminal, and to the pane by the reading
        that follows (`unread`: see replay_history), so that a defect of those rules
        is seen."""
        try:
            return reader(*asked)
        except Exception as e:
            self.say("%s raised on the conversation's file: %r" % (getattr(reader, "__name__", "a reader"), e))
            self.traced(e)
            self.unread = e
            return None

    def read_from(self, path):
        """The entry a conversation's file is read back from while its Claude Code runs
        on (a log that starts over, the look at what the file has saved): by the cut,
        while it holds by a start's own rule, and None, the file's end, once it does
        not. Read back by a cut that no longer held, what this Claude Code wrote behind
        it without a turn (a "!" line, a compaction, a turn that never ended) was left
        out. And while it holds: from the file's last row, where that stands behind the
        cut on the cut's own course (see behind_cut). The Claude Code that runs wrote
        it there and has it, and no checkpoint names it yet: read back to the cut
        itself, the pane's rows of a "!" line went with a log that started over. A copy
        is cut where it was cut, as at a start. The cut itself stays: a start takes it
        out, and says so where the conversation went on elsewhere."""
        cut = self.cut
        if not cut.at or self.reads(cut.fails, path):
            return None
        behind = None if cut.copy else self.reads(behind_cut, path, cut.at, cut.was)
        return cut.at if behind is None else behind

    def running(self):
        return bool(self.proc) and self.proc.poll() is None

    def unanswered(self):
        """Claude Code is gone: what it was asked gets no answer, and nobody waits for one."""
        sent, self.sent = self.sent, {}
        for one in sent.values():
            one.answered.set()

    def ran_in(self, ask=True):
        """The environment Claude Code runs in: the person's shell's, and what the pane's
        options add to it. Whatever the daemon runs beside Claude Code for the
        conversation runs in it too (a "!" command, git asked for the
        branch): a command that saw the shell's alone read another config folder and
        another PATH than Claude Code's own tools do. A copy each time: what one of them
        is given besides (Claude Code its own switches, see start; git its guards, see
        git_env) stays with that one, and the pane's options are never written into the
        shell's environment.

        The shell is asked here, once, by whoever needs its environment first: a start,
        or what comes while the first start is under way (a conversation to look up, a
        "!" command). Whoever comes meanwhile waits for the answer.
        Looked up in the daemon's own environment, a conversation was "not there" where
        only the shell's start-up says in which folder Claude Code keeps them.
        `ask=False`: as far as it is known, the daemon's own until then: for the slot's
        state, which every `status` reads and which must be said at once."""
        if ask and self.env is None:
            with self.env_lock:
                if self.env is None:
                    env, self.env_from = login_env()
                    self.env = env
                    self.say("environment from %s, PATH has %d entries" % (self.env_from, len(env.get("PATH", "").split(":"))))
        return dict(os.environ if self.env is None else self.env, **{str(k): str(v) for k, v in (self.opts.get("env") or {}).items()})

    def transcript(self, session_id):
        """The file of a conversation of this folder, where this conversation's Claude
        Code keeps its files (see claude_keeps), or None. (How that Claude Code's
        loader reads a long file is in its environment too: see READ_WHOLE.)"""
        global READ_WHOLE
        env = self.ran_in()
        READ_WHOLE = whole_said(env)
        return find_transcript(session_id, self.cwd, env)

    def saved_to(self):
        """The last message of the conversation that its file has, by its uuid; None where
        it has none. Asked when Claude Code says that it could not save all of the
        conversation, which it says as it leaves: the file is as it stays."""
        path = self.transcript(self.session_id) if self.session_id else None
        entries = (self.reads(read_history, path, 1, self.read_from(path)) or [[]])[0] if path else []
        return entries[-1].get("uuid") if entries else None

    # -- answers to the daemon's own requests (each named where its request is sent) ----------

    def initialized(self, resp, told=False):
        """`initialize` says how the session stands: a resumed one is idle from the start.
        `told`: the request told the folder's trust (see start)."""
        inner = resp.get("response") if resp.get("subtype") == "success" else None
        if not isinstance(inner, dict):
            return
        if inner.get("session_state") and self.state == "starting":
            self.state = inner["session_state"]
        if inner.get("current_permission_mode"):
            self.mode = inner["current_permission_mode"]
        if "workspace_trust_recorded" in inner:
            # Not recorded: the home folder (trusted for this session only), or a record
            # that could not be written.
            self.say("the folder's trust was told to Claude Code: %s" % ("recorded" if inner["workspace_trust_recorded"] else "not recorded"))
            if not inner["workspace_trust_recorded"] and not above_home(os.path.realpath(self.cwd)):
                self.unkept()
        elif told:
            # No word of a trust that was told: Claude Code did not read it (it reads
            # it from the first thing it is told, and something stood before
            # `initialize`), and this session runs as in a folder nobody trusted, the
            # home folder too. Said in a line of its own (as `vouch` takes such an
            # answer: not kept).
            self.say("the folder's trust was told to Claude Code: not read")
            self.unkept(read=False)
        self.save()

    def settings_read(self, resp):
        eff = ((resp.get("response") or {}).get("effective") or {}) if resp.get("subtype") == "success" else {}
        applied = (resp.get("response") or {}).get("applied") or {}
        threading.Thread(target=self.note_branch, daemon=True).start()
        default_mode = (eff.get("permissions") or {}).get("defaultMode")
        self.note("settings", spinnerVerbs=eff.get("spinnerVerbs"), spinnerTipsEnabled=eff.get("spinnerTipsEnabled"),
                  effort=applied.get("effort") or eff.get("effortLevel"), outputStyle=eff.get("outputStyle"),
                  model=applied.get("model"), defaultMode=default_mode)
        # The person's own defaults: model and effort Claude Code takes from the
        # settings by itself. The mode it does not, headless: a pane that named none,
        # with no defaultMode set, starts where a terminal would.
        # Only on a real answer (a failed one says nothing about defaultMode), and
        # never kept as the person's choice: it is worked out again at every start.
        if (resp.get("subtype") == "success" and not self.opts.get("mode") and not default_mode
                and self.mode in (None, "default") and auto_is_default(self.ran_in())):
            self.defaulted = "auto"
            self.control({"subtype": "set_permission_mode", "mode": "auto"}, then=self.mode_defaulted, shown=False)

    def mode_defaulted(self, resp):
        """The answer to the daemon's own "start in auto". Taken: the `status` event right
        behind it finds `defaulted` and so does not keep the mode as the person's choice.
        Refused: nothing of the daemon's stands, and the same mode chosen by the person
        later is theirs."""
        inner = resp.get("response") if resp.get("subtype") == "success" else None
        if isinstance(inner, dict) and inner.get("mode") == self.defaulted:
            self.mode = inner["mode"]
        else:
            self.defaulted = None

    def context_read(self, resp):
        inner = (resp.get("response") or {}) if resp.get("subtype") == "success" else {}
        if inner.get("maxTokens"):
            self.note("context", totalTokens=inner.get("totalTokens"), maxTokens=inner.get("maxTokens"))

    def where_read(self, resp):
        """A session started with --worktree works in the worktree's folder: the daemon
        moves there too, so later starts need no flag."""
        sections = ((resp.get("response") or {}).get("sections") or []) if resp.get("subtype") == "success" else []
        where = next((row.get("value") for sec in sections for row in sec.get("rows") or [] if row.get("label") == "cwd"), None)
        if where and os.path.isdir(where) and where != self.cwd:
            self.moved_to(where, worktree=True)

    def moved_to(self, cwd, noted=True, **how):
        """The session works in another folder from now on, and so do later starts.
        Whether that is kept: behind the daemon's last word it is not (see keeps)."""

        def moved():
            self.cwd = cwd
            self.opts["cwd"] = cwd
            self.opts["moved"] = True
            self.since_init.add("moved")

        if not self.keeps(moved, ("moved", dict(cwd=cwd, **how)) if noted else None):
            return False
        threading.Thread(target=self.note_branch, daemon=True).start()
        return True

    def model_chosen(self, model, resp):
        """A model the person chose stays chosen when Claude Code is started again, once
        Claude Code took it: one it refused would be handed to every later start.
        False where Claude Code took it and the daemon keeps it no more (behind its last
        word: see keeps); whoever asked is then told to come again (see handle)."""
        self.said_since_model = False
        if resp.get("subtype") != "success":
            # "set_model failed" can follow a switch that applied all the same, so the
            # error names the model now in force. Kept when the session moved to it (to
            # the one asked for, when no turn has said yet which one it had).
            now = resp.get("model")
            asked = str(model or "").split("[")[0].lower()
            if isinstance(now, str) and now and now != self.model and (self.model or (asked and asked in now.lower())):

                def moved():
                    self.model = now
                    self.opts["model"] = now

                self.keeps(moved)
            return True  # (Claude Code's own "no" is the answer, whatever is kept)

        def chosen():
            if model and model != "default":
                self.opts["model"] = model
            else:
                self.opts.pop("model", None)

        return self.keeps(chosen)

    def mode_chosen(self, resp):
        """The same for a mode. (A mode that changes by itself is kept from the `status`
        event; one asked for while it already stood brings no such event.)"""
        inner = resp.get("response") if resp.get("subtype") == "success" else None
        if isinstance(inner, dict) and inner.get("mode"):

            def chosen():
                self.mode = inner["mode"]
                self.opts["mode"] = inner["mode"]

            return self.keeps(chosen)
        return True

    def behind(self):
        """What the log alone knows of the conversation's course, by the message each
        thing came after, as it is written behind that message when the conversation is
        read back: how each turn ended and the notes no file has (see each_in), and
        what the running Claude Code last said of its limits and its goal."""
        after = {}
        for uuid, data, t in sorted(self.each + self.topics, key=lambda one: one[2] or 0):
            after.setdefault(uuid, []).append((written_as(data), data, t))
        return after

    def replay_history(self, session_id, leaf=None, put=None, after=None):
        """The conversation so far, from its file, for the pane to show (history_told),
        and whoever asked for it goes on, whatever the reading came to: a start
        starts Claude Code, a daemon that is let go ends. The file is another
        program's and may be damaged, or made to harm: over several passes one more
        line of it was found each time that raised here (a call's input nested two
        thousand deep, a `uuid` that is a list, a schedule's time that is a word), no
        Claude Code was started, the pane stood at "starting", and the conversation
        could not be opened again. Each such line is passed over where it is read
        (history_told); what is raised all the same comes here, is said once
        (SOME_NOT_READ_BACK, with what was raised: where it is a defect of the
        daemon's own it is seen), and what was begun to be told is ended, so that
        the pane is not left reading.
        Not for a log that starts over (`put`): that one does not, then (log_over)."""
        begun = []
        try:
            return self.history_told(session_id, leaf, put, after, begun)
        except Exception as e:
            if put is not None:
                raise
            self.say("the conversation was not read back whole: %r" % (e,))
            self.traced(e)
            self.unread = None
            try:
                self.note("error", text=SOME_NOT_READ_BACK, unread=type(e).__name__)
                if begun:
                    self.note("history_end", session_id=session_id, title=None, cost=None, color=None)
            except Exception:
                pass

    def history_told(self, session_id, leaf, put, after, begun):
        """replay_history's work. `put` takes the lines where they are not for the log
        as it stands (a log that starts over: see log_over); `after`: what is put
        behind an entry, by the entry's uuid (see behind; what was put is taken out
        of it); `begun`: takes a word once the history's beginning is told, until its
        end is.

        Nothing the file holds ends the reading. A message that cannot be told is
        passed over by itself and said in its place (NOT_READ_BACK). What stands
        beside the messages and cannot be (a workflow's rows, an agent's steps, the
        schedules), and what a reader asked for a cut raised before this (`unread`:
        see reads), is said once, behind them (SOME_NOT_READ_BACK), and only where
        no message's line said it already: one line of the file is one line here. A
        file of which nothing can be read costs the history, said in its place
        (NONE_READ_BACK). Each of these lines names what was raised (`unread`)."""
        if put is None:
            put = self.log.append
            note = self.note
        else:
            note = lambda kind, **data: put("b", dict(data, type=kind))  # noqa: E731
        written = put
        told = []  # what was said to be missing, by its words

        def missing(why, text=NOT_READ_BACK):
            if text == SOME_NOT_READ_BACK and told:
                return
            told.append(text)
            self.say("not read back from the conversation's file: %r" % (why,))
            self.traced(why)
            written("b", {"type": "error", "text": text, "unread": type(why).__name__})

        # An entry of a file that cannot be written into the log is passed over by
        # itself, and said in its place: a call's input nested two thousand deep is
        # read by json and by nothing that walks a value a call for each level
        # (shrink), and raised here: the start that picked the conversation up ended
        # on it, and the conversation could not be opened again.
        def put(kind, data, limit=BIG, t=None):
            try:
                return written(kind, data, limit, t)
            except Exception as e:
                if kind != "h":
                    raise
                return missing(e)

        path = self.transcript(session_id)
        if not path:
            note("history", session_id=session_id, found=False, count=0)
            return
        before = self.log.size
        unread = None
        try:
            entries, extras = read_history(path, leaf=leaf)
        except Exception as e:
            if note != self.note:
                raise
            self.say("read_history raised on the conversation's file: %r" % (e,))
            self.traced(e)
            entries, extras, unread = [], {}, e
        # (`damaged`: so many rows of the file name a row before them that it lacks.)
        note("history_begin", session_id=session_id, count=len(entries), path=path, **({"damaged": extras["damaged"]} if extras.get("damaged") else {}))
        begun.append(session_id)
        if unread:
            missing(unread, NONE_READ_BACK)
        has = {e.get("uuid") for e in entries if isinstance(e.get("uuid"), str)}
        if after and has and "history-cut" not in has:
            # A note of before this conversation's first message (a hook that failed
            # as it started), when that message is among those read back: before them
            # all. (The log may have had other conversations: a note names its own.)
            first = [one for one in after.get(None, ()) if one[1].get("type") == "system" and one[1].get("session_id") == session_id]
            for kind, data, t in first:
                put(kind, data, t=t)
            if first:
                # (Put: not once more by whoever says what is left; see log_over.)
                after[None] = [one for one in after[None] if one not in first]
                if not after[None]:
                    del after[None]
        for e in entries:
            try:
                put("h", said_whole(e), limit=16000)
                behind = (after or {}).pop(e.get("uuid"), ())
            except Exception as why:
                missing(why)
                continue
            for kind, data, t in behind:
                # (A note the file has itself, as a terminal's conversation does, was
                # read back with it: the stream says it by the file's own name. One of
                # the daemon's own names the message it is about.)
                if kind == "b" or not data.get("uuid") or data["uuid"] not in has:
                    put(kind, data, t=t)
        if note == self.note and entries:
            # A daemon's start: what Claude Code says before the next message stands
            # behind the conversation's last one.
            self.last_said = entries[-1].get("uuid") or self.last_said
        # (A run's rows by the entry that names the run: one that cannot be told costs its own.)
        for beside, of in [(self.replay_workflows, [e]) for e in entries] + [(self.replay_agents, entries)]:
            try:
                beside(path, of, put)
            except Exception as why:
                missing(why, SOME_NOT_READ_BACK)
        title = None
        for key in ("custom-title", "ai-title", "summary"):
            e = extras.get(key)
            if e:
                # (A title is words: what else a file holds under its name is none, and
                # one nested deep raised where the history's end was written.)
                title = next((word for word in (e.get("customTitle"), e.get("aiTitle"), e.get("summary")) if isinstance(word, str) and word), None)
                if title:
                    break
        if title:
            self.title = title
        # What the session has cost: its file's word, written as a Claude Code leaves. A
        # Claude Code that picks the conversation up goes on from it, and so does the
        # daemon's count (see on_result). Under a Claude Code that runs on (a log that
        # starts over) that word is the one before's, and older than the last turn's.
        cost = (extras.get("cost-state") or {}).get("totalCostUSD")
        # (A number of dollars that JSON has a word for: python reads `NaN`, and
        # `1e999` as infinity, and writes both as words the pane cannot read. In the
        # line of the history's end that was a line the pane passed over: it stayed
        # at reading the history, at every start on that file.)
        cost = cost if isinstance(cost, (int, float)) and not isinstance(cost, bool) and 0 <= cost <= 2 ** 53 else None
        if note == self.note:
            # What Claude Code picks up with the conversation (see Wakes.scheduled), as its
            # file says it in order: made, cancelled, listed, a loop's wake-up come.
            pending = None  # a loop's next wake-up, where the file's last word on it leaves it set
            for tool, result, prompt, stamp in extras.get("schedules") or ():
                try:
                    # (Not a loop's next wake-up: no Claude Code started here has it. See Wakes.scheduled.)
                    if tool not in ("woke", "ScheduleWakeup"):
                        self.wakes.schedule_said(tool, result, when_ms(stamp))
                    pending = loop_left(pending, tool, result, prompt)
                except Exception as why:
                    missing(why, SOME_NOT_READ_BACK)
            self.cost = cost or 0.0
        elif self.cost > (cost or 0):
            cost = self.cost
        if self.unread:
            # What a reader asked for the cut raised (see reads), where no line above says it.
            missing(self.unread, SOME_NOT_READ_BACK)
            self.unread = None
        # The colour /color gave the session: its file keeps the last one. (A word, as the title is.)
        color = (extras.get("agent-color") or {}).get("agentColor")
        note("history_end", session_id=session_id, title=title, cost=cost, color=color if isinstance(color, str) else None)
        del begun[:]
        if note == self.note:
            # The loop that wake-up was to go on with is over (see loop_ended), and a
            # daemon that was killed said nothing as it went; nor did the terminal or
            # the other pane a conversation comes from. Said here, behind the last
            # message. Not where the log has it there already (it was read back just
            # now), and not where the conversation went on past the wake-up's time:
            # that loop was lost at an earlier end, which said so or is long ago.
            last = when_ms(entries[-1].get("timestamp")) if entries else None
            if (pending and (last is None or last < pending[0] + WAKE_LATE_S * 1000)
                    and not any(line.get("type") == "loop_lost" and line.get("due") == pending[0] and uuid in has for uuid, line, _ in self.each)):
                self.note("loop_lost", due=pending[0], prompt=pending[1])
            # What was read back into the log as it stands is what a log that starts
            # over would hold again: not what it grew by. What the log held before it
            # is. (The log began at nothing: a long conversation read back at a
            # daemon's start made it start over at the first rest, and every pane
            # read all of it twice.)
            self.log.began = self.log.size - before

    def replay_workflows(self, path, entries, put):
        """A workflow's phases and agents are not in the session's file. Its run keeps them
        beside it (<session>/workflows/<run id>.json, written when the run ended): told
        to the pane the way a live run tells them, so the row of a past run shows what a
        running one showed. As Claude Code's own events say it: the run began (when:
        `startTime`; its script is the task's `prompt`), where its phases and agents
        stood last with what the run used (`usage`), how it ended (`error` with a run
        that failed), and its end, with what it returned.

        The file is data from disk, of another program: each field is taken as the kind
        it should be or not at all, a row of the progress with its plain values only
        (a word, a number, a yes or no: the wire's rows have nothing else), so many
        rows and no more, and a file past RUN_FILE is not read, nor one a link leads
        to from under the run's name (run_file, run_read). What is long is cut as
        any line of the log is (`shrink`, where the line is written).

        A run that was started again has one file for two calls, the last end's: only
        the call whose task left it is told from it (run_left_by). The other's row says
        what the session's file has of it, as the row of a run with no file does: its
        call's answer and the message that told Claude its end."""
        for e in entries:
            res = e.get("toolUseResult")
            if not (isinstance(res, dict) and res.get("taskType") == "local_workflow" and res.get("taskId")):
                continue
            run = run_read(run_file(path, res.get("runId")))
            if run is None or not run_left_by(run, res["taskId"]):
                continue
            # (A row's message is an object or none, as said_whole takes it: one that
            # is a word, in a row that is no message, was asked for its content.)
            message = e.get("message")
            content = message.get("content") if isinstance(message, dict) else None
            tool_id = next((b.get("tool_use_id") for b in content if isinstance(b, dict) and b.get("type") == "tool_result"), None) \
                if isinstance(content, list) else None
            said = lambda key: run[key] if isinstance(run.get(key), str) and run[key] else None  # noqa: E731
            rows = [plain_row(row) for row in run["workflowProgress"]
                    if isinstance(row, dict) and row.get("type") in ("workflow_agent", "workflow_phase")][:RUN_ROWS]
            status = run_status(run)
            began, took = whole(run.get("startTime")) or None, whole(run.get("durationMs"))
            ended = began + took if began and took is not None else None
            usage = {name: n for name, n in (("total_tokens", whole(run.get("totalTokens"))), ("tool_uses", whole(run.get("totalToolCalls"))),
                                              ("duration_ms", took)) if n is not None}
            base = {"type": "system", "task_id": res["taskId"], "tool_use_id": tool_id}
            # (`workflow_run`: the run's own id, the daemon's word here; the `run_id` of a
            # live task's events is another id, the task's.)
            put("c", dict(base, subtype="task_started", task_type="local_workflow", skip_transcript=True,
                          workflow_name=said("workflowName"), description=said("summary"), prompt=said("script"),
                          workflow_run=res.get("runId")), t=began)
            put("c", dict(base, subtype="task_progress", description=said("summary"), workflow_progress=rows,
                          **({"usage": usage} if usage else {})), t=ended)
            patch = {"status": status}
            if said("error"):
                patch["error"] = said("error")
            if ended:
                patch["end_time"] = ended
            put("c", dict(base, subtype="task_updated", patch=patch), t=ended)
            # The news of its end. What it returned is the daemon's own word here
            # (`workflow_result`: Claude Code tells it to Claude, in a message the
            # session's file has where it was told): as JSON, cut where Claude Code cuts
            # what it tells Claude.
            end = dict(base, subtype="task_notification", status="stopped" if status == "killed" else status)
            if usage:
                end["usage"] = usage
            result = run_returned(run)
            if result:
                end["workflow_result"] = result
            put("c", end, t=ended)

    def log_over(self):
        """Starts the log over while Claude Code runs on, as a daemon's start does, and
        says whether it did. A daemon lives for as long as its pane reads, and every
        pane that opens reads the whole log (at 100 MB: seconds, and hundreds of
        megabytes on both machines). The new log is what a daemon started now would
        write: the conversation so far from its file (the last six hundred entries),
        then how the session stands (LAST in KEPT), which no new Claude Code is there to
        say again; with each turn's end behind the message it ended after, for the rows
        that said how long a turn took and what it cost or why it failed, and the last
        word on each usage limit and on the goal where it was said. Readers find another
        generation and begin again.

        Only when Claude Code rests and all that the log has is in that file or in
        those lines: it said it is idle and nothing began since (a message typed ahead
        starts the next turn at once), no question waits, no background work and no
        "!" command runs (their rows are not in the file), no answer to a request the
        log has is still to come, and the file has the last message (Claude Code writes
        it a moment after it speaks). Looked at by the main loop, once a second."""
        quiet = time.time() - self.log.written
        if not (self.at_rest and self.state == "idle" and self.running() and not self.pending and not self.background
                and not self.shells and not self.stopping and quiet >= LOG_QUIET_S and not self.deltas and not self.thinking_tokens
                and not any(sent.shown for sent in list(self.sent.values()))):
            return False
        since = self.log.seq
        path = self.transcript(self.session_id)
        if not path or (self.last_said and quiet < LOG_LEVEL_S and not ends_with(path, self.last_said)):
            return False
        lines = []

        def put(kind, data, limit=BIG, t=None):
            lines.append(self.log.line(kind, data, limit, t))

        put("b", dict({"type": "bridge", "version": VERSION, "pid": os.getpid(), "cwd": self.cwd, "again": self.log.size}, **self.copy_said()))
        after = self.behind()
        try:
            self.replay_history(self.session_id, self.read_from(path), put, after)
        except Exception as e:
            # The reading raised (see replay_history): the log is not started over
            # with what was read until then, which is less than it has. It stays, and
            # is tried again after a while: every try reads the session's file.
            self.say("the log was not started over, the conversation's file could not be read back: %r" % (e,))
            self.traced(e)
            self.log_raised()
            return False
        # What stands and whose message was not among those read back (the file has the
        # last six hundred) is said behind them: it still holds. (A turn's end without
        # its message has no row to stand behind.)
        for uuid, data, t in self.topics:
            if uuid in after:
                put("c", data, t=t)
        stands = dict(self.log.stands)
        if self.said_since_model and "b spawn" in stands and stands.pop("u control_request set_model, answered", None):
            # A model the person chose, and an answer written since. Behind the history
            # the choice would read as the newer word of the two, and the box named the
            # session's model though another had written the last answer (a fallback for
            # one turn). The choice is left out: the answer says who wrote last, the
            # turn's `init` which model the session runs, and the start's line the name
            # it was chosen by, as a daemon started now would be told it.
            stands.pop("u control_request set_model", None)
            start = json.loads(stands["b spawn"])
            stands["b spawn"] = self.log.line("b", dict(start["d"], model=self.opts.get("model")), t=start["t"])
        lines += list(stands.values())
        # The folder and the folders added, where a /cd or an /add-dir came since a turn
        # last began: the lines above name them as that turn's `init` and the start
        # did, and the pane's header and "@" list were the old folder's until the next
        # turn. No rows: the notes themselves stand behind their message.
        if "moved" in self.since_init:
            put("b", {"type": "moved", "cwd": self.cwd, "again": True})
        if "dirs" in self.since_init:
            put("b", {"type": "dirs", "dirs": list(self.opts.get("add_dirs") or []), "again": True})
        # The mode and the rest as they are now: lines of their own, since the last of
        # each kind in the log says more than that (a status of a turn under way).
        if self.mode:
            put("c", {"type": "system", "subtype": "status", "status": None, "permissionMode": self.mode})
        put("c", {"type": "system", "subtype": "session_state_changed", "state": "idle"})
        was = self.log.size
        if not self.log.again(lines, since):
            return False
        self.log_fails = 0
        self.say("the log had %d bytes: started over with %d" % (was, self.log.size))
        self.save()
        try:
            # How full the context is, for the meter: the file does not say. (From the
            # main loop, which does not wait long for another writer: behind a write
            # that a Claude Code which reads nothing left in the way it saw no word to
            # end any more, and the daemon stayed.)
            self.control({"subtype": "get_context_usage", "detail": "summary"}, then=self.context_read, shown=False, patience=STUCK_S)
        except Exception:
            pass
        return True

    def still_owed(self, kind, data):
        """Whether a line the log dropped and kept (see LATE) is still to be said, now
        that it can be: a question's card while Claude Code waits for its answer, the
        word that Claude Code left while none was started since. (Asked with the log's
        lock held: nothing is written here.)"""
        if kind == "c":
            return data.get("request_id") in self.pending
        return self.state == "exited"

    def log_raised(self):
        """A start-over of the log raised: when, and one time more (see log_waits)."""
        self.log_fails += 1
        self.log_failed = time.time()

    def log_waits(self):
        """For how long a log whose start-over raised is left as it is before the next
        try: LOG_SHORT_S after the first, twice as long after each one more, ten
        minutes at most (LOG_FAILED_S). Every try reads the session's whole file, and
        while a line stands in it that makes the reading raise, every try fails: at
        one each ten seconds a file of hundreds of megabytes was read for as long as
        the daemon lived. A turn's end forgets the wait, not the count (on_result:
        the file has changed, and the next look tries); a log that starts over
        forgets both."""
        return min(LOG_SHORT_S * 2 ** min(self.log_fails - 1, 20), LOG_FAILED_S) if self.log_fails else 0.0

    def tend_log(self):
        """The main loop's look at the log, once a second. A log that grew long starts
        over when Claude Code next rests (see log_over). So does one that is short of
        lines it could not write: read back from the conversation's file it is whole
        again (a turn's end that was dropped left the pane at "working" for good). First
        it is said what is missing, where no other line came to say it with; and a
        start-over that did not come about for such a log is tried again only after a
        while (each try reads the session's file, and a disk that is still full fails
        every one). So is one that raised, for any log (see log_over), after a while
        that grows (log_waits): asked again every second, a session's file of
        hundreds of megabytes was read every second."""
        log = self.log
        if log.dropped:
            with log.lock:
                log.owed()
        short = log.short and not log.dropped and time.time() - self.log_tried >= LOG_SHORT_S
        if time.time() - self.log_failed < self.log_waits():
            return  # (it raised a while ago: see log_over)
        if short or log.size - log.began > LOG_MOST:
            over = False
            try:
                over = self.log_over()
            except Exception as e:
                self.say("the log could not be started over: %r" % (e,))
                self.traced(e)
                self.log_raised()
            if short and not over:
                self.log_tried = time.time()

    def replay_agents(self, path, entries, put):
        """An agent's steps are not in the session's file either (only its call and its
        report are): read from the agent's own file beside it and logged after the
        conversation, so the rows of past agents show what they did, as they did live:
        the last steps of each, cut short (see AGENTS_READ). Not of an agent whose call
        is not among the entries read back (of a long conversation the last six
        hundred are): its steps would have no row to stand under, and stood under the
        conversation's last answer. The newest agents first: where there are more
        files than are read at once, the oldest go without."""
        folder = os.path.splitext(path)[0]
        calls = calls_in(entries)
        started = [found for found in (agent_started(e) for e in entries) if found and found[0] in calls]
        seen = set()
        room = [AGENTS_ROOM]
        for tool_id, agent_id in reversed(started[-AGENTS_READ:]):
            try:
                steps = agent_history(folder, agent_id, tool_id, seen=seen, blobs=self.log.blobs, room=room)
            except Exception:
                steps = []
            for e in steps:
                put("h", e, limit=AGENT_STRING)

    def write(self, obj, patience=None, to=WHOEVER):
        """The one place where Claude Code is written to. It knows when there is nobody to
        write to (Shut: Claude Code is gone, or the daemon closed its input to end it),
        so that a write that crosses with an ending is not taken for a failure. One
        writer at a time; `patience` is how long this one waits for the one before it
        (Stuck after that: a Claude Code that hangs lets a large message fill its pipe,
        and the writer of that one never comes back). `to`: the Claude Code this is
        for, where it is for one alone (a message, a "!" line's word: claude_now).
        None is nobody: none ran when it was asked which, after a launch that failed,
        and taken for "whichever runs" a "!" line's word went to the Claude Code of
        the next conversation, ahead of its `initialize`."""
        if to is not WHOEVER and to is not self.proc:
            raise Shut(STARTED_AGAIN)
        # A message that arrives while Claude is being started (the history is read and
        # the shell's environment asked for first) waits for it.
        if self.state == "starting" and not self.up.is_set():
            self.up.wait(45)
        proc, one_at_a_time = self.proc, self.stdin_lock
        if to is not WHOEVER and to is not proc:
            raise Shut(STARTED_AGAIN)
        if not proc or proc.poll() is not None or proc is self.shut:
            raise Shut("Claude Code is not running")
        raw = (json.dumps(obj, separators=(",", ":")) + "\n").encode("utf-8")
        if not one_at_a_time.acquire(timeout=-1 if patience is None else patience):
            raise Stuck("Claude Code does not take what is written to it")
        try:
            proc.stdin.write(raw)
            proc.stdin.flush()
        except (ValueError, OSError) as e:
            # Closed under this write, or the pipe broke: Claude Code is on its way out.
            # (A broken pipe says by itself that nobody reads there any more, whether
            # or not the end was seen yet: asked of `poll()` alone, a start whose
            # Claude Code left at once raised this from the daemon's own thread.)
            if proc is self.shut or proc.poll() is not None or isinstance(e, BrokenPipeError):
                raise Shut("Claude Code is not running")
            raise
        finally:
            one_at_a_time.release()

    def control(self, request, wait=0, then=None, shown=None, patience=None, to=WHOEVER):
        """One request for Claude Code. `then` takes its answer here in the daemon. `shown`:
        request and answer go into the log for the pane; not what the daemon asks for
        itself, and not a question asked for a sheet, which is answered to the one who
        asked and nowhere else (see is_private). With `wait`, the answer is waited for
        that many seconds. `patience`, `to`: see write."""
        self.rid += 1
        rid = "mc-%d-%d" % (self.spawns, self.rid)
        if shown is None:
            shown = not is_private(request)
        sent = self.sent[rid] = Sent(then, shown)
        try:
            frame = {"type": "control_request", "request_id": rid, "request": request}
            if patience is None and to is WHOEVER:
                self.write(frame)
            else:
                self.write(frame, patience, to)
        except Exception:
            self.sent.pop(rid, None)
            raise
        if shown:
            self.log.append("u", {"type": "control_request", "request_id": rid, "request": request})
        if not wait:
            return {"request_id": rid}
        sent.answered.wait(wait)
        if sent.answer is None and not shown and self.sent.pop(rid, None):
            # Nobody reads this answer any more (one that is shown is still the log's):
            # Claude Code is told, and gives up what it can give up (a side question
            # would otherwise run on for minutes).
            self.withdraw(rid)
        return {"request_id": rid, "response": sent.answer, "timeout": sent.answer is None}

    def ask(self, request, wait, refused, silent=NO_ANSWER, patience=None, to=WHOEVER):
        """One request for Claude Code whose answer a command waits for, `wait` seconds:
        what it answered and None, or None and why there is no answer: Claude Code's
        own reason, `refused` where it gave none, `silent` when nothing came in time.
        `patience`, `to`: see write."""
        answer = self.control(request, wait=wait, patience=patience, to=to)
        if answer.get("timeout"):
            return None, silent
        resp = answer.get("response") or {}
        if resp.get("subtype") != "success":
            return None, resp.get("error") or refused
        return resp.get("response"), None

    def add_dir(self, path):
        """Gives the Claude Code that runs one more folder, and keeps it for every later
        start: the folders as they are kept then and None, or None and why not. Under
        the lock every start takes, which Claude Code runs is read and the folder is
        kept: a start under way had read its arguments already and found the Claude
        Code before ended (nobody was asked: the new one ran without the folder, and
        the pane said it was added), or had its own still to tell (asked ahead of
        `initialize`; and the start's own layer, written whole, took the folder out
        again). The asking itself is done with the lock let go: asked under it, a
        Claude Code that reads nothing, with one write in the way, held the lock for
        good, and whatever ends such a Claude Code waited behind it (/restart, a
        message's wake, the daemon's own end); one that only gave no answer held it
        for the fifteen seconds. So the folder is kept only where the lock, taken
        again, finds what was asked still true: the same Claude Code, the same
        folders (the layer is written whole: of two folders added at once the second
        took the first out). Else that is asked anew: of the Claude Code a start
        brought meanwhile, which has not got the folder from its arguments.
        Kept and said (the `dirs` line) in one step with the look at the daemon's last
        word (see keeps): behind it the folder is not kept, and the reason is GOING."""
        not_taken = "Claude Code did not take the folder"
        asked = None
        while True:
            with self.starting:
                dirs = [d for d in (self.opts.get("add_dirs") or []) if d != path] + [path]
                claude = self.proc if self.running() else None
                if claude is None or asked == (claude, dirs):

                    def added(dirs=dirs):
                        self.opts["add_dirs"] = dirs
                        self.since_init.add("dirs")

                    return (dirs, None) if self.keeps(added, ("dirs", {"dirs": dirs, "added": path})) else (None, GOING)
            asked = (claude, dirs)
            none, why = object(), not_taken  # in place of a reason: no answer came; and what is said of that
            try:
                # (For this one alone, and not waiting long behind another write: Stuck
                # is the daemon's own line for the pane, see serve_one.)
                _, error = self.ask({"subtype": "apply_flag_settings", "settings": self.flag_layer(dirs)}, 15, not_taken, silent=none,
                                    patience=STUCK_S, to=claude)
            except Shut as e:
                error, why = none, str(e)
            # Its own "no" stands. No answer is a "no" only from the one that still
            # runs: one that a start ended under the question is not asked, the one
            # that start brought is (claude_now waits the start out); and one that
            # ended with none after it (it left by itself; the start after it ended at
            # the folder's question, or failed) is nobody: the look under the lock
            # keeps the folder for the next start, as it does a moment later. (Said
            # "no" of that one, the pane read "Claude Code did not take the folder".)
            if error is none:
                if self.claude_now() is not claude or not self.running():
                    asked = None
                    continue
                error = why
            if error:
                return None, error

    def starts(self, work):
        """Runs `work`, which ends or starts Claude Code and says whether it did, under
        the one lock every start takes. None when it did; else what to answer the
        command that asked for it. A daemon that is being stopped starts nothing: said
        at once (the lock may be held for seconds by whoever ends Claude Code), and
        again once the lock is had, before anything is done (a stop may have come while
        a slow start was waited out). It is told to send that again (GOING), which the
        pane does once this daemon is gone (see going). A start that came to nothing
        otherwise found the conversation open elsewhere, and says where."""
        if not self.stopping:
            with self.starting:
                if not self.stopping and work():
                    return None
        return self.going() or {"ok": False, "error": self.elsewhere or GOING}

    def going(self):
        """What a daemon that is being stopped answers to a command that would end or
        start Claude Code, or run a command of the person's: send that again (GOING).
        None while it is not being stopped. The one place that says it: `starts`, and
        `handle` before it looks anything up."""
        return {"ok": False, "error": GOING} if self.stopping else None

    def withdraw(self, rid):
        try:
            self.write({"type": "control_cancel_request", "request_id": rid})
        except Exception:
            pass

    def settled(self, rid):
        """A question of Claude Code's is over: answered from here, or withdrawn there."""
        self.pending.pop(rid, None)
        self.asked.pop(rid, None)
        self.suggested.pop(rid, None)
        if not self.pending and self.state == "requires_action":
            self.state = "running"

    def unsaid(self, e):
        """A note of one of the two threads that read Claude Code failed. They go on
        whatever becomes of a note: one that raised ended the thread, the pipe closed
        under Claude Code, and nothing said so."""
        self.say("a note could not be written: %r" % (e,))
        self.traced(e)

    def heard(self, proc):
        """Whether a Claude Code is the one the daemon has and still listens to: not one
        from before it, and not one whose last words it gave up waiting for (see
        kill_claude). The one rule for what the two threads that read a Claude Code
        take of it, its end too: asked of its lines alone, the end of one given up
        on, read while the next start was under way (that start had no Claude Code of
        its own yet), was the next one's: "exited" with an `exit` line behind the
        start's, until the new Claude Code next said how it stands."""
        return proc is self.proc and proc is not self.unheard

    def read_stderr(self, proc):
        err = io.BufferedReader(proc.stderr, 1 << 14)
        for raw in iter(err.readline, b""):
            text = raw.decode("utf-8", "replace").rstrip()
            # Only of the Claude Code the daemon has, as with what it says (see
            # read_stdout): a late "No message found…" of the one before named the entry
            # the next one is cut at, and that cut was then taken for refused.
            if not self.heard(proc):
                continue
            if text:
                self.refused_in(text)
                try:
                    self.note("stderr", text=text[:4000])
                except Exception as e:
                    self.unsaid(e)

    def read_stdout(self, proc):
        out = io.BufferedReader(proc.stdout, 1 << 16)

        def said():
            # (`taking`: from when this reader has a line until it waits for the next,
            # and said before it asks `heard` of that line: see given_up.)
            self.taking.discard(proc)
            raw = out.readline()
            self.taking.add(proc)
            return raw

        for raw in iter(said, b""):
            line = raw.strip()
            if not line:
                continue
            # Only of the Claude Code the daemon has, and no longer of one it gave up
            # waiting for (see kill_claude): what that one still says is read, so that
            # whoever holds its output open is not held up, and dropped. Taken, it was
            # the next one's word: a turn's end ended the cut the next one was started
            # with, an `init` named the conversation that had just been left.
            if not self.heard(proc):
                continue
            self.lines_heard += 1
            try:
                msg = json.loads(line)
            except Exception:
                try:
                    self.note("stdout", text=line.decode("utf-8", "replace")[:4000])
                except Exception as e:
                    self.unsaid(e)
                continue
            try:
                self.on_message(msg)
            except Shut:
                pass  # what it made the daemon ask next has nowhere to go: Claude Code is being ended
            except Exception as e:
                try:
                    self.note("error", text="a message from Claude Code could not be read (%r); the rest goes on" % (e,))
                except Exception as unsaid:
                    self.unsaid(unsaid)
        self.taking.discard(proc)
        self.claude_over(proc, proc.wait())

    def claude_over(self, proc, code, given_up=False):
        """A Claude Code is over, with `code`: what it leaves with the daemon, and its
        end said where it is the one the daemon has (see heard). On the thread that
        read it, where its output ended; or, of one whose output does not end, by
        whoever gave up on its last words (`given_up`: see there). Said once,
        whichever comes first."""
        self.flush_deltas()
        # Its workflows ended with it, and say no end: the lists they said last go
        # (see on_task_progress: a list is told against one of the same Claude Code).
        for task, had in list(self.lists.items()):
            if had[0][1] is proc:
                self.lists.pop(task, None)
        with self.over_lock:
            first = (self.heard(proc) or (given_up and proc is self.proc)) and proc is not self.over_said
            if first:
                self.over_said = proc
        if first:
            self.state = "exited"
            self.exit = {"code": code}
            self.pending.clear()
            self.unanswered()
            self.note("exit", code=code, session_id=self.session_id)
            self.loop_ended()
            again = self.cut_refused(proc, code)
            if not again:
                self.report("idle" if code == 0 else "error")
            self.say("claude exited with %s" % code)
            self.save()
            if again:
                threading.Thread(target=self.start_without_cut, args=(proc,), daemon=True).start()

    def end_unsaid(self):
        """Claude Code's end is learned where its output ends (read_stdout). One that
        died while something else holds that output open (a child that took the pipe
        along and lives on; a wrapper named by MY_CLAUDE_BIN) said no end: the state
        stayed "running" with no `exit` line, a turn nobody runs, for as long as the
        pipe was held. Looked at by the main loop, once a second: a Claude Code the
        daemon has that is over, whose end is not said and whose reader still reads.
        Where that stood for LAST_WORDS_S with no line read of it, nothing more of it
        is taken and its end is said here as the reader says it (see given_up), as of
        one whose last words an end gave up on (see kill_claude).
        Every other end is over long before: the process ends, its output ends within
        moments, the reader says `exit` and the look finds that said. A reader that
        is still taking what was said (a slow disk) is not at a held pipe: each line
        it takes starts the wait again, but only until the process has been seen over
        for LAST_WORDS_MOST_S, a time no line moves: what a process left in its pipe
        when it died is a pipe's worth and is taken long before, and whoever holds
        that pipe and says a line into it more often than every LAST_WORDS_S kept the
        state "running" for as long as it spoke. And never while a start or an end of
        Claude Code is under way: that one waits for the last words itself, and says
        the end of one it gives up on."""
        proc, reader = self.proc, self.reader
        if (not proc or proc.poll() is None or proc is self.over_said or not self.heard(proc)
                or not reader or not reader.is_alive()):
            self.over_seen = None
            return
        now = time.time()
        was = self.over_seen
        seen = (proc, self.lines_heard)
        if not was or was[0] != seen:
            # (Since when this Claude Code is over: kept through every line of it.)
            was = self.over_seen = (seen, now, was[2] if was and was[0][0] is proc else now)
        late = now - was[2] >= LAST_WORDS_MOST_S
        if not (late or now - was[1] >= LAST_WORDS_S) or not self.starting.acquire(False):
            return
        try:
            if proc is self.proc and reader is self.reader and (late or seen[1] == self.lines_heard):
                self.given_up(proc, reader)
                self.over_seen = None
        finally:
            self.starting.release()

    def given_up(self, proc, reader):
        """Nothing more is taken of a Claude Code that is over and whose output does not
        end, and its end is said: by whoever stopped waiting for its last words, the
        look (end_unsaid) or an end or a start of Claude Code (kill_claude), under the
        lock every start takes. In that order: whoever holds that output may speak
        into it for good, and a line taken behind the `exit` was a turn again (the
        pane read the daemon's end as a turn cut off, and the daemon said `running`
        of a Claude Code whose end was said, with nobody left to say it again). The
        line its reader is in the middle of was taken before, and is waited for
        (GIVEN_UP_S at most: a reader that stands in a line for good holds no end)."""
        self.unheard = proc
        for _ in range(int(GIVEN_UP_S * 100)):
            if proc not in self.taking or not reader.is_alive():
                break
            time.sleep(0.01)
        try:
            self.claude_over(proc, proc.poll(), given_up=True)
        except Exception as e:
            self.unsaid(e)  # (whoever gave up goes on, whatever becomes of a note)

    def refused_in(self, text):
        """Keeps the entry Claude Code names where its words say that it does not have
        it (see not_found): the cut's `refused`, the last one said, while the daemon
        lives. Written here and nowhere else."""
        self.not_found = not_found(text) or self.not_found

    def cut_refused(self, proc, code):
        """Whether the Claude Code that just left did so because it does not have the
        entry it was told to end the conversation at (see picked_up, which should have
        found that before the start: this is for where it did not). Its `result` names
        the error and came before its end; the line on stderr comes by another thread,
        and is given a moment. Not asked of one the daemon ended itself."""
        at = self.cut.at
        if not code or not at or proc is self.shut or self.stopping:
            return False
        deadline = time.time() + NOT_FOUND_S
        while self.cut.refused != at and time.time() < deadline:
            time.sleep(0.01)
        return self.cut.refused == at

    def start_without_cut(self, proc):
        """Starts Claude Code again after it refused the cut (see cut_refused): the start
        finds the cut refused, takes it out, picks the conversation up whole and says
        so. Once: without the cut nothing is refused. Not when anything else was
        started meanwhile."""
        with self.starting:
            cut = self.cut
            if not self.stopping and proc is self.proc and cut.at == cut.refused:
                self.start_again("cut not found")

    def on_message(self, msg):
        """One message of Claude Code's, on the thread that reads them. First what a message
        of its type leaves with the daemon (see ON: each gives the line as it goes into the
        log, or None for one that does not, and whether the slot's file is to be written
        again). Then, for all alike, the line and what is kept of it. Then what follows
        a written line, in the order it always had: what herdr-core is told (by a
        question, by a turn's end, by something said, by Claude Code's own word on its
        state: each goes by what its message knows, and no one rule gives all four),
        and at a turn's end how full the context is."""
        t = msg.get("type")
        if t in ("stream_event", "assistant", "user", "control_request"):
            self.at_rest = False  # something is under way
            if t in ("assistant", "user") and msg.get("uuid") and not msg.get("parent_tool_use_id"):
                self.last_said = msg["uuid"]
                if t == "assistant" and (msg.get("message") or {}).get("model") not in (None, "<synthetic>"):
                    self.said_since_model = True
        if self.holds_back(msg):
            return
        self.flush_deltas()
        on = self.ON.get(t) if isinstance(t, str) else None
        msg, changed = on(self, msg) if on else (msg, False)
        if msg is None:
            return
        at = self.log.append("c", said_whole(msg))
        if t == "user" and self.cut_for and msg.get("uuid") and first_text(msg.get("message")).startswith("[Request interrupted by user"):
            # No Stop of the person's: said behind the line, for when the file is read back.
            self.cut_for = False
            self.note("for_message", uuid=msg["uuid"])
        # (How a turn ended, however it did: one that failed or was stopped has a row too.)
        self.keep("c", msg, at)
        if t == "control_request":
            name = (msg.get("request") or {}).get("tool_name")
            self.report("blocked", "question" if name == "AskUserQuestion" else "permission")
        elif t == "result" and self.state_said() == "idle":
            self.report("idle")
        elif t == "stream_event" or (t == "system" and msg.get("subtype") == "status" and msg.get("status")):
            # (What an agent in the background writes after the turn is no work of the turn's.)
            if not self.pending and (self.turn or not msg.get("parent_tool_use_id")):
                self.report("working")
        elif t == "system" and msg.get("subtype") == "session_state_changed" and not self.pending:
            # Its word as the daemon holds it now (one that named no state changed
            # nothing), in herdr-core's words; a state the daemon has no word for tells
            # nothing: both were told as "blocked". And not while a question waits for
            # the person: "blocked" stands then, as the question's arrival said it,
            # whatever Claude Code says beside it (`running`, once another question was
            # answered, was told as "working" with the card still up in the pane).
            told = {"idle": "idle", "running": "working", "requires_action": "blocked"}.get(self.state_said())
            if told:
                self.report(told, "permission" if told == "blocked" else None)
        if t == "result" and (msg.get("num_turns") or self.compacted):
            # How much fits into the context, as Claude Code counts it: the size it
            # compacts at, which is not the model's own that this `result` names (the
            # meter read "of 600k", and "of 1M" once a turn had ended). Asked at each
            # turn's end, and noted behind it (see context_read). (From the thread that
            # reads Claude Code: it does not wait long for another writer.) At the end
            # of a turn of Claude's, or of a compaction: a "!" line of the person's is
            # two messages to Claude Code, each with a `result` of its own and no turn
            # in it (num_turns 0), and so is a command Claude Code answers itself;
            # nothing in the context changed that the next turn's end does not say.
            self.compacted = False
            try:
                self.control({"subtype": "get_context_usage", "detail": "summary"}, then=self.context_read, shown=False, patience=STUCK_S)
            except Exception:
                pass  # Claude Code is being ended, or does not take what is written: the next turn's end asks again
        if changed:
            self.save()

    def on_command_lifecycle(self, msg):
        """What becomes of a message in Claude Code's queue, and a turn it began by itself."""
        # A message waits to begin a turn from `queued` until Claude Code says anything
        # else of it (started, given back): see `ahead`.
        if msg.get("state") == "queued":
            self.ahead.add(msg.get("command_uuid"))
        else:
            self.ahead.discard(msg.get("command_uuid"))
        if msg.get("wakeup_source"):
            self.wakes.woke(msg)
        return msg, False

    def on_user(self, msg):
        """A message the conversation takes in: the person's, or the answers to Claude's calls."""
        if not msg.get("parent_tool_use_id"):
            self.ahead.discard(msg.get("uuid"))  # (said again as a turn takes it in)
            origin = msg.get("origin")
            if isinstance(origin, dict) and origin.get("kind") == "task-notification" and not self.news_once(msg.get("uuid")):
                return None, False  # (read from the session's file a moment ago: see watch_file)
        self.wakes.calls_said(msg)
        res = msg.get("tool_use_result")
        if isinstance(res, dict) and res.get("taskType") == "local_workflow":
            self.flow_known(res.get("taskId"), res.get("runId"))
        return msg, False

    def flow_known(self, task_id, run_id=None):
        """A workflow of this Claude Code, by its task: said as it starts
        (`task_started`), and by the answer to the call that started it, which alone
        names the run (`runId` "wf_…": the name of the run's file and of the folder
        of its agents' files; the `run_id` the task's events carry is another id, the
        task's own). Both ids are words of the wire: kept only as plain names."""
        if not id_named(task_id):
            return
        if not run_named(run_id):
            run_id = None
        flows = dict(self.flows)
        flows[task_id] = run_id or flows.get(task_id)
        # (A new object each time: the thread that watches the session's file reads it.)
        self.flows = dict(list(flows.items())[-RUNS_KNOWN:])

    def on_task_started(self, msg):
        if msg.get("task_type") == "local_workflow":
            self.flow_known(msg.get("task_id"))
        return msg, False

    def on_task_progress(self, msg):
        """A workflow's word on where its phases and agents stand (LIST_WHOLE).
        Claude Code says the whole list each time, with every agent's start and every
        end: written as said, the log grew with the square of the agents while a run
        went (60 agents 2.8 MB, 300: 65 MB, 1,000: 687 MB), and it cannot start over
        under background work. A task's first list goes into the log whole; of each
        one after it only the rows that changed or are new (LIST_ROWS, another key: a
        reader that knows only the whole list keeps the last one it has), which the
        pane lays over the list it holds, each row by its name. (The keys and the
        three shapes of a list in the log: above `row_named`, the one place that
        says them.) A list that says nothing new leaves no key.

        Whole again whenever the rows alone would not give the pane this list: a row
        with no name or two of one name, a row gone, or the rows that were there in
        another order (a new one stands behind the others: one in their middle is
        such a change). And whenever what a reader has before this line may not hold
        the list these rows are told against: the first of a task in this log (a
        daemon's start, a log that started over) and under this Claude Code (a pane
        that opens reads from the last start), and while lines are missing from the
        log (one of them may have been a list). tail.py `lists_once` counts on that:
        it gives a pane that opens a task's last whole list and what follows it.

        And of a task whose last list the daemon no longer has. It keeps them by
        their rows, ROWS_KNOWN in all (a list counts one more than its rows), and
        forgets the one that spoke longest ago first; never those of the last
        LISTS_KNOWN that spoke, however long. (It kept eight and no more: nine runs
        that spoke in turn each found theirs forgotten, and every list of 60 agents
        went into the log whole, 24.6 MB where eight runs wrote 1.2. By rows, what
        is held is bounded whatever a run's length and whether its end is ever
        said: a list goes with the news of its task's end and with its Claude
        Code's own end, see read_stdout.)

        A list too long for one line, whole or the rows that changed (4,000 agents
        queued at once), goes into several, written here but for the last: each is
        this message with a part of the rows (rows_in_lines), the first under the
        key the one line would have had and the others as rows that changed. Those
        name no row the pane has, so it puts them behind the others in their order:
        the list as it was said, whether the pane read along or opens later
        (lists_once keeps what follows a task's last whole list)."""
        if LIST_ROWS in msg:
            # The daemon's own key, and no word of Claude Code's: one that came with the
            # message went into the log as it came, and the pane laid its rows over
            # the list.
            msg = {key: value for key, value in msg.items() if key != LIST_ROWS}
        rows, task = msg.get(LIST_WHOLE), msg.get("task_id")
        if not isinstance(rows, list) or not isinstance(task, str):
            return msg, False
        names = [row_named(row) for row in rows]
        had = self.lists.pop(task, None)
        if None in names or len(set(names)) != len(names):
            return msg, False
        # (Each row as text: 1 and 1.0 and true are one value to python and three to the pane.)
        now = ((self.log.overs, self.proc), names, [repr(row) for row in rows])
        self.lists[task] = now
        # (Each step by itself: the reader of a Claude Code that ends may take its own out meanwhile.)
        held = sum(len(one[1]) + 1 for one in list(self.lists.values()))
        for old in list(self.lists)[:-LISTS_KNOWN]:
            if held <= ROWS_KNOWN:
                break
            held -= len((self.lists.pop(old, None) or now)[1]) + 1
        whole = not had or had[0] != now[0] or self.log.short or self.log.dropped or names[:len(had[1])] != had[1]
        changed = rows if whole else [row for n, row in enumerate(rows) if n >= len(had[2]) or now[2][n] != had[2][n]]
        parts = rows_in_lines(changed)
        if whole and len(parts) == 1:
            return msg, False
        lines = [{(LIST_WHOLE if whole and not n else LIST_ROWS) if key == LIST_WHOLE else key:
                  part if key == LIST_WHOLE else value
                  for key, value in msg.items() if key != LIST_WHOLE or part} for n, part in enumerate(parts)]
        for line in lines[:-1]:
            self.log.append("c", line)
        return lines[-1], False

    def on_task_notification(self, msg):
        """The news that a task ended. A workflow's says how it ended and not what it
        returned: Claude Code tells that to Claude, in a message that is not on the
        stream (seen live, 2.1.330: no line of it; the session's file has it a moment
        later, see watch_file). The run's file has it (see flow_returned), and the
        line goes into the log with it, as a run read back is told (`workflow_result`:
        see replay_workflows)."""
        known = isinstance(msg.get("task_id"), str) and msg["task_id"] in self.flows
        run_id = self.flows.get(msg["task_id"]) if known else None
        if isinstance(msg.get("task_id"), str):
            self.lists.pop(msg["task_id"], None)  # (see on_task_progress: one that speaks again says its list whole)
        if run_id and msg.get("status") == "completed" and "workflow_result" not in msg:
            result = self.flow_returned(run_id, msg["task_id"])
            if result:
                msg = dict(msg, workflow_result=result)
        if known:
            # (In this order: a watcher the word wakes takes its next nap by the time.)
            self.news_until = time.time() + NEWS_SOON
            self.look.set()
        return msg, False

    def file_nap(self, now=None):
        """How long watch_file sleeps before it looks at the session's file again. A
        second; a tenth for the two seconds after the news of a workflow's end: the
        message that tells Claude the end is in the file a moment after the news (77 ms,
        seen live) and Claude's answer to it follows on the stream, so with a second's
        nap the line of the end could land inside that answer, where a conversation read
        back has it before. Bounded: twenty looks, each the file's size, then a second
        again. The news also ends the nap that is under way (`look`): that one is a
        second long, and slept out, it brought the line 0.13 to 0.98 s after the news
        whatever the naps after it were."""
        return NEWS_NAP if (time.time() if now is None else now) < self.news_until else FILE_NAP

    def flow_returned(self, run_id, task_id):
        """What a run of this conversation returned, from the file the run leaves in the
        session's folder (run_file: the path is the daemon's own, made of the session's
        folder and the run's id; never the `output_file` the news names, a path of the
        wire in a shared temporary folder that holds nothing the run's file lacks).
        Claude Code writes that file as the run ends and does not wait for the writing
        before it says the end (2.1.328 `doa`; live, both within four milliseconds):
        looked for until it is there and whole, for RUN_WAIT at most, on the thread
        that reads Claude Code (nothing else of it is written meanwhile). None where it
        did not come: the session's file says what the run returned a moment later.
        The file of a run that was started again is there and whole before this end
        writes it over, with what the earlier end returned: waited for is the file
        this task left (run_left_by), and the earlier one is never told."""
        path = self.transcript(self.session_id) if self.session_id else None
        file = run_file(path, run_id) if path else None
        if not file:
            return None
        deadline = time.time() + RUN_WAIT
        while True:
            run = run_read(file)
            if run is not None and run_left_by(run, task_id):
                return run_returned(run)
            if time.time() >= deadline:
                return None
            time.sleep(0.02)

    def news_once(self, uuid):
        """Whether news of a task is written into the log now: the first time its uuid
        comes. It has two ways here. What starts a turn is in the session's file alone
        (see watch_file). What a turn that runs takes in is in the file too, and on
        the stream, said again under the same uuid (`isReplay`: seen with 2.1.328, a
        Monitor's events during a command of 24 s): written from both, each event
        stood twice in the pane. Whichever comes first is the one written; one that
        names no uuid cannot be told from another, and is written."""
        if not uuid:
            return True
        with self.news_lock:
            if uuid in self.news:
                return False
            self.news.append(uuid)
            del self.news[:-400]
            return True

    def on_assistant(self, msg):
        """A message of Claude's."""
        self.wakes.calls_said(msg)
        return msg, False

    def on_system(self, msg):
        """Claude Code's word on the session and its turns, by its subtype (see ON_SYSTEM)."""
        sub = msg.get("subtype")
        on = self.ON_SYSTEM.get(sub) if isinstance(sub, str) else None
        return on(self, msg) if on else (msg, False)

    def on_init(self, msg):
        """A turn begins: Claude Code names the session, its model and its mode as they are."""
        if msg.get("session_id") and msg.get("session_id") != self.session_id:
            self.say("session %s" % msg.get("session_id"))
            # A copy has its own name from here on: started again, it is itself.
            self.keep_cut(copy=False)
        self.session_id = msg.get("session_id") or self.session_id
        self.model = msg.get("model") or self.model
        self.mode = msg.get("permissionMode") or self.mode
        self.capabilities = msg.get("capabilities") or ()
        self.since_init.clear()  # (it names the folder and the folders added, as they are)
        self.at_rest = False  # a turn begins
        self.turn = True  # (whoever began it: the person, a schedule, an agent that is done)
        return msg, True

    def on_status(self, msg):
        """What Claude Code is at; the mode, when that changed."""
        if msg.get("permissionMode"):
            self.mode = msg["permissionMode"]
            # The daemon's own start-in-auto is not the person's choice to keep.
            if self.defaulted == self.mode:
                self.defaulted = None
            else:
                self.opts["mode"] = self.mode
            return msg, True
        return msg, False

    def on_session_state_changed(self, msg):
        """Claude Code's own word on whether it works, waits for an answer or rests."""
        self.tells_state = True
        was, self.state = self.state, msg.get("state") or self.state
        if self.state == "idle":
            self.rested.set()
            self.turn = False  # nothing is under way, and nothing waits
            self.ahead.clear()
        elif self.state == "running" and was in ("idle", "starting"):
            self.turn = True  # it rested, and runs: a turn begins (its `init` follows)
        self.at_rest = self.state == "idle"
        return msg, True

    def on_session_title_changed(self, msg):
        self.title = msg.get("title") or self.title
        return msg, True

    def on_compact_boundary(self, msg):
        self.compacted = True
        return msg, False

    def on_session_writes_lost(self, msg):
        # The message this came after may be one that was not saved: marked with
        # the last one the file has, behind which it stands when the conversation
        # is read back (see NAMES_ITS_MESSAGE).
        msg = dict(msg, saved_to=self.saved_to())
        return msg, False

    def on_background_tasks_changed(self, msg):
        # Only what ends with this process counts: an `ambient` task is part of the
        # session's furniture and an `off_host` one works somewhere else, so neither
        # keeps the daemon from resting, being reaped or being replaced.
        self.background = sum(1 for task in msg.get("tasks") or []
                              if isinstance(task, dict) and not task.get("ambient") and not task.get("off_host"))
        return msg, False

    def on_control_request(self, msg):
        """A question of Claude Code's: it waits for an answer (see handle, "respond").
        What it asked is kept whole for that answer: the call's input, and the rules
        it suggested for "always allow" (the log's copy of either may have lost a
        middle: see op_respond). That the rules are kept is said in the line the pane
        reads (`suggestions_kept`, the daemon's own word in the request): a pane then
        offers a rule whose copy is cut, which it must not send to a daemon that
        would hand it on as it stands (one of before this did)."""
        request = msg.get("request") if isinstance(msg.get("request"), dict) else {}
        self.pending[msg.get("request_id")] = request.get("subtype")
        if isinstance(request.get("input"), dict):
            self.asked[msg.get("request_id")] = request["input"]
        kept = isinstance(request.get("permission_suggestions"), list)
        if kept:
            self.suggested[msg.get("request_id")] = request["permission_suggestions"]
        if kept or "suggestions_kept" in request:  # (the word is the daemon's: never Claude Code's own)
            said = {k: v for k, v in request.items() if k != "suggestions_kept"}
            msg = dict(msg, request=dict(said, suggestions_kept=True) if kept else said)
        self.state = "requires_action"
        return msg, True

    def on_control_cancel_request(self, msg):
        """Claude Code took a question back."""
        self.settled(msg.get("request_id"))
        return msg, True

    def on_control_response(self, msg):
        """The answer to a request Claude Code was sent: the daemon's own, or one the pane asked for."""
        resp = msg.get("response") or {}
        sent = self.sent.pop(resp.get("request_id"), None)
        if sent:
            if sent.then:
                try:
                    sent.then(resp)
                except Shut:
                    pass  # it asked for more, and Claude Code is being ended
            sent.answer = resp
            sent.answered.set()
        # Send now's answer: Claude Code cut the turn for the message, and the line
        # that says "interrupted" follows (read by what it says, as the pane reads it).
        if isinstance(resp.get("response"), dict) and resp["response"].get("send_now") == "stopped":
            self.cut_for = True
        # Not for the log: an answer nobody here asked for or still waits for (it may
        # be to a question for a sheet), and one the daemon or a sheet asked for.
        if not sent or not sent.shown:
            return None, False
        return msg, False

    def on_result(self, msg):
        """A turn's end."""
        # A turn's end is not rest: a message typed ahead starts the next turn at
        # once, and Claude Code says `idle` only after the last of them (a daemon that
        # took itself for idle in between was replaced or put to sleep under the
        # queued turn, and `hc wait` returned). Claude Code's own word is waited for;
        # one that says nothing of its state is taken to rest here, as before.
        if self.state != "requires_action" and not self.tells_state:
            self.state = "idle"
        # The turn is over all the same, unless a message waits behind it: said to
        # whoever asks (see state_said), and nothing more of it is waited for when
        # Claude Code is ended. (Claude Code withholds `idle` while an agent or a
        # workflow runs in the background, for as long as that takes.)
        if not (self.ahead and self.tells_state):
            self.turn = False
        self.cut_for = False
        self.rested.set()
        # (The session's file has changed: a log that could not be started over for
        # what the reading raised is tried at the next look, see log_waits.)
        self.log_failed = 0.0
        # A turn after a rewind: the session's file now ends on the new branch.
        if msg.get("num_turns"):
            self.end_cut()
        for error in msg.get("errors") or ():
            self.refused_in(error)
        # What this turn cost: what the session's cost grew by since the daemon last
        # heard it. Said here, in the line that is kept, and not worked out by
        # whoever reads the log: read back, a turn counted from the turn's end
        # before it, where live it had counted from the session's file's last word
        # (written as the Claude Code before left, with what it spent after its last
        # turn), and the first turn read back of a long conversation cost what all
        # of it had. (A crashed turn's end may name no cost: it counts for nothing.)
        total = msg.get("total_cost_usd")
        if isinstance(total, (int, float)) and not isinstance(total, bool):
            # A total below the last one is a new count: this Claude Code did not go
            # on from what the daemon took for the session's cost. (It goes on from
            # the cost its file says for the session of the conversation's last
            # message, when it takes that word for sound; a copy made with
            # --fork-session goes on from the cost of what it was copied from: seen
            # with 2.1.328. The daemon takes the file's last such word, whoever
            # wrote it.) Its turns cost what its own count grows by: counted from
            # the old one, each cost $0 until the new count had passed it. (No total
            # at all is no count: a crashed turn's zeros.)
            if 0 < total < self.cost:
                self.cost = 0.0
            # Where the `result` says itself what was used since the one before, the
            # turn cost that (see spent_since), whatever became of the count: one
            # that started again from an older word of the file, not from nothing,
            # made a turn of $0.10 one of $3.10 by the guess above.
            since = spent_since(msg)
            msg = dict(msg, turn_cost_usd=round(max(0.0, total - self.cost) if since is None else since, 8))
            self.cost = max(self.cost, total)
        threading.Thread(target=self.note_branch, daemon=True).start()
        # A turn may have made or removed files: the "@" list is renewed, off to the side.
        threading.Thread(target=self.renew_files, daemon=True).start()
        return msg, True

    # What takes a message of each type before its line is written (see on_message), and a
    # `system` message of each subtype (see on_system). Any other is written as it comes.
    ON = {
        "command_lifecycle": on_command_lifecycle, "user": on_user, "assistant": on_assistant, "system": on_system,
        "control_request": on_control_request, "control_cancel_request": on_control_cancel_request,
        "control_response": on_control_response, "result": on_result,
    }
    ON_SYSTEM = {
        "init": on_init, "status": on_status, "session_state_changed": on_session_state_changed,
        "session_title_changed": on_session_title_changed, "compact_boundary": on_compact_boundary,
        "session_writes_lost": on_session_writes_lost, "background_tasks_changed": on_background_tasks_changed,
        "task_started": on_task_started, "task_progress": on_task_progress, "task_notification": on_task_notification,
    }

    def holds_back(self, msg):
        """Whether a message is not written now: a piece of an answer, and the count of the
        thinking's tokens, are held and written together a moment later (see flush_deltas);
        a piece of a signature is passed over."""
        t = msg.get("type")
        if t == "stream_event":
            ev = msg.get("event") or {}
            if ev.get("type") == "content_block_delta":
                delta = ev.get("delta") or {}
                kind = delta.get("type")
                if kind == "signature_delta":
                    return True
                field = {"text_delta": "text", "thinking_delta": "thinking", "input_json_delta": "partial_json"}.get(kind)
                if field:
                    key = (msg.get("parent_tool_use_id"), ev.get("index"), kind)
                    with self.delta_lock:
                        held = self.deltas.get(key)
                        if held:
                            held[1] += delta.get(field) or ""
                        else:
                            self.deltas[key] = [msg, delta.get(field) or ""]
                            self.delta_order.append(key)
                    self.delta_held.set()
                    return True
        elif t == "system" and msg.get("subtype") == "thinking_tokens":
            with self.delta_lock:
                self.thinking_tokens = msg
            self.delta_held.set()
            return True
        return False

    def flush_deltas(self):
        with self.delta_lock:
            if not self.deltas and not self.thinking_tokens:
                return
            held = [self.deltas[k] for k in self.delta_order]
            self.deltas = {}
            self.delta_order = []
            tokens = self.thinking_tokens
            self.thinking_tokens = None
        for msg, text in held:
            ev = msg["event"]
            delta = dict(ev["delta"])
            field = {"text_delta": "text", "thinking_delta": "thinking", "input_json_delta": "partial_json"}[delta["type"]]
            delta[field] = text
            out = {"type": "stream_event", "event": {"type": "content_block_delta", "index": ev.get("index"), "delta": delta},
                   "parent_tool_use_id": msg.get("parent_tool_use_id")}
            self.log.append("c", out)
        if tokens:
            self.log.append("c", {"type": "system", "subtype": "thinking_tokens", "estimated_tokens": tokens.get("estimated_tokens")})

    def flusher(self):
        """Writes what holds_back holds, DELTA_MS after a piece was held: the pieces
        that came meanwhile go with it, each block's as one line. It sleeps while
        nothing is held, until a piece is (`delta_held`, set behind every piece once
        it is in the queue, the two places of holds_back). It woke every DELTA_MS for
        the daemon's whole life: 285 times in ten seconds at rest, most of what a
        resting daemon costs, and a person has many.
        The word is taken back BEFORE the queue is: a piece held between the two is
        written by this round and wakes one more that finds nothing; taken back
        behind it, such a piece's word was gone and the piece waited for the next one
        to be written, for good where it was a turn's last. (What is queued and what
        is taken stay under `delta_lock`, as they were.) The daemon's end wakes it."""
        while not self.stopping:
            self.delta_held.wait()
            if self.stopping:
                break
            time.sleep(DELTA_MS / 1000.0)
            self.delta_held.clear()
            try:
                self.flush_deltas()
            except Exception:
                pass

    def kill_claude(self):
        """Ends Claude Code and comes back once it is gone and its last words are in the
        log: what is noted next (a reset, a hand-over) then stands after its `exit`.
        They are waited for a while (LAST_WORDS_S). Where they do not end in that time
        (a child of it holds its output open; the log's disk is slow), nothing more of
        it is taken, and its end is said here (see given_up: unsaid, /exit a moment
        after Claude Code had died with its output held left no `exit` before the
        daemon's own end, which the pane reads as a turn cut off from outside, and
        /restart, /clear and a message that wakes none before their `reset`): whoever
        called goes on to start another, and reads how the slot stands (see
        start_over)."""
        proc, reader = self.proc, self.reader
        if proc and proc.poll() is None:
            self.end_process(proc)
        # (One whose last words were given up on is not waited for a second time: a
        # wake after end_unsaid stood here for LAST_WORDS_S more.)
        if reader and reader is not threading.current_thread() and not (proc and proc is self.unheard):
            reader.join(LAST_WORDS_S)
            if reader.is_alive():
                if proc and proc.poll() is not None:
                    self.given_up(proc, reader)
                else:
                    self.unheard = proc  # (it outlived every signal: nothing is over, and no end is said)

    def collect(self):
        """Collects the processes that were handed to this daemon (see adopt_orphans)
        and have ended, now: nobody else will. Until it is collected such a process
        is there for whoever asks (`kill -0`, a pid file's check, `tail --pid`, a
        wait for a group to be empty), and it was collected a second or two after it
        ended (see reap): what Claude ran in a pane and that waited for a process it
        had not started took those seconds for each, or ran into its limit (this
        program's own tests did), and under a terminal's Claude Code did not: there
        such a process is init's, collected at once.
        Never one of the daemon's own (see Own), and never Claude Code.
        Called when a child of this process ended (see collects) and at each look.
        A call's work has a bound: so many are collected (COLLECTS; the next call is
        asked for where more are left), and where one of the daemon's own stands
        first among those that ended, each child is looked at once."""
        proc = self.proc
        keep = proc.pid if proc is not None else None
        for _ in range(COLLECTS):
            try:
                one = os.waitid(os.P_ALL, 0, os.WEXITED | os.WNOHANG | os.WNOWAIT)
            except OSError:
                return  # (it has no children)
            if one is None:
                return
            if one.si_pid == keep or not OWN.take(one.si_pid):
                break
        else:
            OWN.woken()
            return
        for pid in children_of_this_process() or ():
            if pid != keep and has_ended(pid):
                OWN.take(pid)

    def collects(self):
        """Has `collect` called whenever a child of this process ends, on a thread of
        its own: the system says so with a signal (SIGCHLD), and each signal python
        takes writes a byte into the pipe that thread reads. It sleeps in that read:
        nothing is asked at a pace. The main thread's, once (signals are)."""
        wake, woken = os.pipe()
        os.set_blocking(woken, False)
        own_starts()
        OWN.wake = lambda: os.write(woken, b"\0")
        signal.signal(signal.SIGCHLD, lambda _sig, _frame: None)
        # (A pipe that is full has woken the thread already: nothing is to be said of it.)
        signal.set_wakeup_fd(woken, warn_on_full_buffer=False)

        def collector():
            while True:
                try:
                    if not os.read(wake, 4096):
                        return
                except OSError:
                    return
                try:
                    self.collect()
                except Exception as e:
                    self.traced(e)

        threading.Thread(target=collector, daemon=True).start()

    def reap(self):
        """The look's part in collecting what was handed to this daemon (see collect,
        which does it the moment one ends): once more here, should a signal not have
        come. And what has been over for two looks in a row and is still there is
        collected whoever it is, Claude Code alone left out: a child of the daemon's
        own that nobody waits for (its `Popen` keeps what it ended with: see
        Own.end), and one that was handed over while a start does not come back (the
        folder of a mount that is gone: nothing is collected at once meanwhile)."""
        self.collect()
        over = set(pid for pid in children_of_this_process() or () if has_ended(pid))
        proc = self.proc
        for pid in over & self.ended_before:
            if proc is None or pid != proc.pid:
                OWN.end(pid)
        self.ended_before = over

    def put_down(self):
        """Ends Claude Code for good and, when the conversation goes on elsewhere, says so
        right after Claude Code's own end. The command that stops the daemon does this and
        so do the daemon's last steps, each as soon as it can: whichever comes first, the
        note is in the log before the daemon's own end."""
        with self.starting:
            self.kill_claude()
            if self.goes_to and not self.handed_off:
                # Held and said in one step with the look at the last word: behind it
                # the line is not written and the file not saved, and the daemon held
                # "terminal" all the same (its `status` and the stop's answer said so).
                with self.last_word:
                    if self.said_last:
                        return
                    self.handed_off = self.goes_to
                    self.note("handed_off", to=self.handed_off, session_id=self.session_id)
                self.save()

    def end_process(self, proc):
        """Ends Claude Code the way it ends by itself: with its input closed it runs the
        person's SessionEnd hooks and leaves, in a tenth of a second (measured). But it
        first finishes what it is at: a turn, however long, and after a turn the
        suggestion for the next prompt (three seconds, and more than six were seen). So
        it is told to stop before, as Stop does: a turn ends and is written into the
        session's file, a suggestion is dropped. Each step is over as soon as what it
        waits for happened; only a process that does not leave is signalled. A turn's
        end is waited for only when a turn is under way (`turn`): Claude Code says
        `running` after it too while an agent works in the background, and told to stop
        then it ends no turn (/clear took five seconds more, each time)."""
        busy = self.turn
        stuck = False
        # (Not from the thread that reads Claude Code: no answer could arrive.)
        if self.state in ("running", "requires_action", "idle") and threading.current_thread() is not self.reader:
            heard = threading.Event()
            self.rested.clear()
            try:
                # cancel_queued: what the person typed ahead must not start a turn in a
                # conversation that is being ended. Claude Code gives each such message
                # back (`cancelled`), and the pane puts it into the box again.
                self.control({"subtype": "interrupt", "cancel_queued": True}, then=lambda _answer: heard.set(), shown=False,
                             patience=STUCK_S)
                deadline = time.time() + (TURN_END_S if busy else HEARD_S)
                while proc.poll() is None and time.time() < deadline:
                    if heard.wait(0.02) and (not busy or self.rested.wait(0.02)):
                        break
            except Stuck:
                # Claude Code does not read what is written to it: it will not see its
                # input close either. Signalled at once.
                stuck = True
            except Exception:
                pass
        self.shut = proc
        leave(proc, 0 if stuck else LEAVE_S)

    # -- commands from the pane ---------------------------------------------------------------

    def user_message(self, cmd):
        # One at a time: the same message sent again (its answer was lost on the way, or
        # was slow to come while Claude Code started) waits for the first to be written
        # or not, and is then known by its uuid.
        with self.sending:
            uuid = cmd.get("uuid")
            if uuid and uuid in self.written:
                return {"ok": True, "again": True}
            # Nothing but files that are not named to Claude Code (see user_frame): there
            # is no message left to send, and no Claude Code is woken for it.
            files = cmd.get("files") or []
            if files and not (cmd.get("text") or cmd.get("images") or any(named_whole(path) for path in files)):
                return {"ok": False, "error": "%s has %s, and the message was nothing else. Rename it first." % (files[0], unnamed(files[0]))}
            # (That may wait for a start under way, and a stop may come meanwhile: a
            # message handed over then would go to a Claude Code that is ended next.)
            refused = self.woken()
            if refused:
                return refused
            claude = self.claude_now()
            # Noted before the write, taken back when the write fails: the message can
            # then be sent again.
            if uuid:
                self.written.append(uuid)
                del self.written[:-200]
            try:
                self.write(self.user_frame(cmd), to=claude)
            except Exception:
                if uuid in self.written:
                    self.written.remove(uuid)
                raise
            self.at_rest = False  # a turn will begin
            row = self.log.append("u", {"type": "user", "uuid": uuid, "text": Said(cmd.get("text") or ""), "images": cmd.get("images") or [],
                                        "files": [path for path in files if named_whole(path)], "local": cmd.get("local") or None})
            if row is None:
                # No row behind the daemon's last word (see Log.append): the Claude Code
                # that was handed the message is ended, and "ok" was answered for a
                # message that stands nowhere in the slot. Told to come again, and not
                # known as taken: the pane sends it once more when this daemon is gone.
                if uuid in self.written:
                    self.written.remove(uuid)
                return {"ok": False, "error": GOING}
            if self.state in ("idle", "starting"):
                self.state = "running"
            if uuid:
                self.ahead.add(uuid)  # until Claude Code says that a turn began with it
            if not self.turn:
                # (Claude Code may still say `running` for an agent in the background:
                # the slot's file said that the turn was over, and says so no more.)
                self.turn = True
                self.save()
            return {"ok": True}

    def goes_back(self, parent, has):
        """Whether Claude Code can end the conversation at `parent`, the entry before a
        message (None: before the first one, where a new conversation begins). `has`:
        whether an entry is among those Claude Code picks up (see Cut.has, the one
        rule for a cut that is to be made and for one that is kept)."""
        return not parent or self.cut.has(parent, has)

    def goes_back_to(self, uuids):
        """For each message named that the conversation's file has: whether the
        conversation can go back to before it (see goes_back). The file is read once."""
        path = self.transcript(self.session_id)
        kept = None
        answer = {}
        view = PickedUp(path, [uuid for uuid in uuids if isinstance(uuid, str)])
        try:
            for uuid, parent in entries_before(path, uuids, view=view).items():
                if parent and kept is None:
                    kept = set(picked(path, view))
                answer[uuid] = self.goes_back(parent, lambda entry: entry in kept)
        finally:
            view.close()
        return answer

    def woken(self):
        """Claude Code is there to take what the person sends, a message or a "!"
        command, started again when it had gone (see wake): None. Or what is answered
        instead, with the reason: the daemon is ending, the conversation is held
        somewhere else (a terminal has it, or another Claude Code), or the folder's
        question waits. One answer for both: a "!" command ran in those states all the
        same, with no Claude Code to tell and its row in a log the pane does not show
        there (the question covers it, and the start that follows reads the
        conversation back over it)."""
        refused = self.starts(self.wake)
        if not refused and self.wants_trust:
            refused = {"ok": False, "error": "this folder is not trusted yet: answer the question in the pane first"}
        return refused

    def wake(self):
        """Claude Code is gone but its daemon lives (it exited, or was stopped): a message
        starts it again, as the pane says it will. Looked at under the lock: while a
        start is under way there is nothing to wake."""
        with self.starting:
            return self.running() or self.start_again("wake")

    def user_frame(self, cmd):
        """A message of the person as Claude Code takes it: words, pictures, files named."""
        content = []
        for path in cmd.get("images") or []:
            try:
                # (A picture carried here stands in `uploads`, one of his own wherever he
                # keeps it, by a link too. Never waited for: at a pipe under its name the
                # message stood for ever, and whatever was sent after it.)
                with opened_read(os.path.expanduser(path), linked=True) as f:
                    data = f.read()
                media = mimetypes.guess_type(path)[0] or "image/png"
                content.append({"type": "image", "source": {"type": "base64", "media_type": media, "data": base64.b64encode(data).decode("ascii")}})
            except Exception as e:
                self.note("error", text="cannot read picture %s: %s" % (path, e))
        text = cmd.get("text") or ""
        files = cmd.get("files") or []
        # A name that holds a quote mark is never written as a mention: in quotes the
        # mention ends at that mark and what follows is read as written (`a" @~/.ssh/key
        # "b.txt` was two mentions, and Claude Code read the second file with no card).
        # Nor is one with a blank and an "@" where a word begins: see `unnamed`. Left
        # out, and the pane is told.
        for path in files:
            if not named_whole(path):
                self.note("error", text="Not attached: %s has %s. Rename it first." % (path, unnamed(path)))
        files = [path for path in files if named_whole(path)]
        if files:
            # Each as one mention (`mention`: a name with a blank in quotes).
            text = (text + "\n\n" if text else "") + "\n".join(mention(p) for p in files)
        if text or not content:
            content.append({"type": "text", "text": text})
        msg = {"type": "user", "message": {"role": "user", "content": content}, "parent_tool_use_id": None}
        if self.session_id:
            msg["session_id"] = self.session_id
        if cmd.get("uuid"):
            msg["uuid"] = cmd["uuid"]
        if cmd.get("priority"):
            msg["priority"] = cmd["priority"]
        # What the person himself sent (the pane says who pressed) is said to be a
        # person's own, the message that opens a turn too. Only such messages does Claude
        # Code let into the turn on "Send now" (the call the turn waits for goes on in
        # the background): with any other among those that wait it stops the turn, and
        # the call with it (2.1.328: `delivering` against `stopped`).
        if cmd.get("person"):
            msg["origin"] = {"kind": "human"}
        return msg

    def watch_file(self):
        """What Claude is told that the stream does not carry: a Monitor's events start a
        turn with nothing to say why; and the late result of a call that stepped aside
        for a message sent now (a web search: `detachedToolCall`) is told to Claude as
        news of a task that names the call, with no word on the wire (2.1.328): live,
        the call's row never got its answer. Nor is the news of a workflow's end on
        the stream (seen live, 2.1.330: `task_notification` and nothing after it; the
        file had the message 77 ms later): what failed in the run, Claude Code's count
        of its agents and what it returned were shown only once the file was read
        back. All three are in the session's file, read as it grows. As a row of the person's kind where such news starts a turn, and as a
        queued command's attachment where a turn that runs takes it in: logged as the
        file read back shows either (shown_entry: the same words under the same uuid),
        and once, whether the stream had it too or not (news_once)."""
        path = None
        sid = None
        offset = 0
        nap = FILE_NAP
        while not self.stopping:
            # (A nap the news of a workflow's end cuts short: see file_nap.)
            self.look.wait(nap)
            self.look.clear()
            nap = self.file_nap()
            try:
                if not self.session_id or not (self.proc and self.proc.poll() is None):
                    continue
                if sid != self.session_id or not path or not os.path.exists(path):
                    found = self.transcript(self.session_id)
                    if not found:
                        nap = 2.0  # a conversation has no file before its first turn
                        continue
                    if sid == self.session_id and path:
                        path = found  # the same file, moved with the conversation (/cd)
                    else:
                        # What a picked-up conversation's file holds is the past, shown as
                        # history; a new conversation's file is read from its start.
                        path, sid = found, self.session_id
                        offset = 0 if self.fresh else os.path.getsize(found)
                size = os.path.getsize(path)
                if size <= offset:
                    offset = size
                    continue
                with open(path, "rb") as f:
                    f.seek(offset)
                    chunk = f.read(size - offset)
                cut = chunk.rfind(b"\n")
                if cut < 0:
                    continue
                offset += cut + 1
                # (The workflows of this Claude Code, as their news names them: see flow_known.)
                flows = self.flows
                named = [("<task-id>%s</task-id>" % task).encode() for task in flows]
                for raw in chunk[:cut].split(b"\n"):
                    if b"task-notification" not in raw or not (b"<event>" in raw or b"<task-type>tool_call</task-type>" in raw
                                                               or any(name in raw for name in named)):
                        continue
                    # (A line that is no entry, or an odd one, is passed over by itself:
                    # one that raised here took the rest of what was read with it.)
                    shown = shown_entry(history_line(raw) or {}) or {}
                    message, origin, uuid = shown.get("message"), shown.get("origin"), shown.get("uuid")
                    content = message.get("content") if isinstance(message, dict) else None
                    if (shown.get("type") != "user" or not isinstance(origin, dict) or origin.get("kind") != "task-notification"
                            or not isinstance(content, str)):
                        continue
                    # (News of a task's end the stream has itself, whatever its report
                    # quotes: only what is the news's own tag counts.)
                    tags = news_tags(content)
                    if not ("event" in tags or tags.get("task-type") == "tool_call" or tags.get("task-id") in flows) or not self.news_once(uuid):
                        continue
                    self.log.append("c", {"type": "user", "message": {"role": "user", "content": content}, "uuid": uuid,
                                          "origin": origin, "session_id": self.session_id, "from_file": True})
            except Exception:
                pass

    def note_branch(self):
        """The git branch of the session's folder, noted when it changes."""
        try:
            done = subprocess.run([*GIT, "-C", self.cwd, "branch", "--show-current"], stdout=subprocess.PIPE,
                                  stderr=subprocess.DEVNULL, timeout=4, env=git_env(self.ran_in()))
            name = done.stdout.decode("utf-8", "replace").strip() if done.returncode == 0 else ""
        except Exception:
            name = ""
        if name != self.branch:
            self.branch = name
            self.note("branch", name=name)

    def renew_files(self):
        """The "@" list, listed anew after a turn's end (as the bytes it is kept as: nobody
        reads the names here; Claude Code runs here, so the person said yes to the
        folder). One listing at a time: a "!" line is two messages to Claude Code and so
        two ends at once, and each started its own `git ls-files` beside the other's
        (1.2 s each in a large repository). The one under way began after what both are
        the ends of."""
        if not self.listing.acquire(False):
            return
        try:
            files_raw(self.cwd, 30, True)
        finally:
            self.listing.release()

    def answered_shell(self, cmd):
        """run_shell, on the thread that was counted as a running command when the
        command was answered (see handle): no longer counted, whatever came of it."""
        try:
            self.run_shell(cmd)
        finally:
            self.shells.discard(threading.current_thread())
            self.shell_asked.pop(threading.current_thread(), None)
            self.lines_said.discard(threading.current_thread())

    def run_shell(self, cmd):
        """A "!" command of the person: run here, shown in the pane, and told to Claude in
        the terminal's own messages (bash-input / bash-stdout). Here they start no turn
        (`shouldQuery: False`, always): on purpose, until the person decides otherwise.
        The terminal's do by default: since Claude Code's setting `respondToBashCommands`
        (true where it is not set) its Claude answers after a "!" line, unless the line
        was interrupted, put in the background or aborted."""
        command = cmd.get("command") or ""
        # One that comes while Claude Code is being started (sent to a pane that slept,
        # it wakes the daemon and is the first thing to reach it) waits for the start, as
        # a message does: its row stood before the conversation, which is read back
        # first. One for a Claude Code that has ended (it left by itself: the pane says
        # that the next message starts it again) wakes it, as a message does: the
        # command ran, its row stood above the conversation that the next message's
        # start read back, and Claude Code was never told of it. And where a message is
        # not taken it does not run (see woken). The command was answered that before
        # it came here (see handle): this is for what changed since, and the answer was
        # yes, so the log says it.
        refused = self.woken()
        if refused:
            self.not_run(cmd, command, refused["error"])
            return
        uid = cmd.get("uuid") or hashlib.sha1(("%s%s" % (command, time.time())).encode()).hexdigest()[:32]
        out_id = hashlib.sha1((uid + ":out").encode()).hexdigest()
        out_uuid = "%s-%s-4%s-8%s-%s" % (out_id[:8], out_id[8:12], out_id[13:16], out_id[17:20], out_id[20:32])
        # Its row is the log's alone until Claude Code was told (see log_over).
        self.shells.add(threading.current_thread())
        self.shell_lines[threading.current_thread()] = command
        self.at_rest = False
        # The slot's state says what this daemon holds of the person's (see tend_left),
        # from where a line begins to where it ends, whatever it left. Written only
        # where a line had left a job, the file said `shells: 0` through a line that
        # ran: the daemon after one that was killed then said nothing of the line's
        # process, which ran on (jobs_orphaned), and a daemon that gave no answer in a
        # quiet `!make` was read as resting and told to end (cmd_ensure). (The end's
        # half too: a file that still says 1 tells of a job that is long over.)
        self.save()
        try:
            self.shell(cmd, command, uid, out_uuid)
        finally:
            self.at_rest = False  # (told to Claude Code now: in its file with the next turn at the latest)
            self.shells.discard(threading.current_thread())
            self.shell_lines.pop(threading.current_thread(), None)
            self.save()

    def not_run(self, cmd, command, why):
        """A "!" line that was answered yes does not run after all (see run_shell, and
        shell for one the daemon's end overtook): the log says so, the one sentence
        for both, and the line is not known as taken any more: the same line sent
        again is a new one."""
        with self.sending:
            if cmd.get("uuid") in self.written:
                self.written.remove(cmd.get("uuid"))
        # (Once: the daemon's last word may have said it for this line: see last_look.)
        with self.last_word:
            me = threading.current_thread()
            if me in self.lines_said:
                return
            if me in self.shell_asked:
                self.lines_said.add(me)
            self.note("error", text="%s was not run: %s" % (fenced(command), why))

    def last_look(self):
        """With the lock of the last word held, right before it is said: every "!" line
        that was answered yes and has neither its row nor the line that says it was
        not run gets that line now, from here. Its own thread says it otherwise
        (run_shell, shell), and the daemon's end waits for that thread a while
        (lines_say): one that had not begun by then, or that stood somewhere for
        longer, said it behind the last word, to nobody: "ok" was answered for a
        line that is nowhere in the log. And such a line does not run afterwards:
        its row is written in one step with the look at this word (see shell)."""
        for line, command in list(self.shell_asked.items()):
            if line in self.shells and line not in self.lines_said:
                self.lines_said.add(line)
                self.note("error", text="%s was not run: %s" % (fenced(command), GOING))

    def end_shells(self):
        """The daemon ends, and what still runs of the person's "!" commands with it, each
        in a group of its own (see apart): the shell of one that runs, and what a shell
        that is over left running, where it still holds the command's output (by that
        it is known to be there: a group's number alone may be another's by now).
        Started in the daemon's own group, they ended with its terminal.
        What a line left running is the person's job, and its row said long ago that
        the line was over: the log says that it was ended, and by which line (a row
        that stays: an error of the daemon's own).
        Each is told to end and then made to, as a "!" line at its limit is (see
        apart): after the one word, a job that does not heed it (`trap '' TERM`), or
        that is stopped, ran on with nobody's name on it under a row that said it had
        ended. The moment between the two (SHELL_ENDS_S) is waited only while one of
        them is still there, and at every end of the daemon, one that a signal asked
        for too: Claude Code's own end before it takes longer (see ENDS_S).
        One that this process may not signal (it runs as another user: `!sudo -n
        server &`) is not waited for and not signalled again: the end took its full
        second over it and sent both signals for nothing. And the row is written
        behind the signals, of what they reached: written before them, it said
        "ended" of such a job, which ran on. A second row names what could not be
        ended. (A daemon that is killed before the rows are written has not said
        `shells_ended` either: the next start says what it held, see jobs_orphaned.)
        A group is taken for such a one only where it still refuses a moment after it
        refused the signal (SHELL_DEAF_S, once for all that refused, and a line's
        shell that has ended is collected first: see group_refuses). Gone by then, it
        has ended; one that may be signalled by then is waited for and made to end
        as the others are.
        Last, the lines whose shells were ended write their own rows' ends: lines_say.
        What is to end is listed once, under the lock each line's shell is started
        under (see shell: a line that begins in this moment is in the list, or is not
        run): the shells, and then what lines left running (in that order: a line
        that ends in this moment puts what it left among those before its shell
        leaves the others, so it is in one of the two). Waited for no longer than
        SHELL_ENDS_S: a start that does not come back (the folder of a mount that is
        gone) holds no daemon's end.
        A line that ran when this began is there for as long as its SHELL runs or
        somebody is left in its GROUP (`lives`), and is told and made to end by the
        group. Asked of the shell alone, `!sh -c 'trap "" TERM; server'; echo over`
        and `(server &); wait` were over once the shell had died at the word: the
        job in its group was neither waited for nor made to end, and ran on under a
        row that said "-15" and a file that said `shells: 1` beside `shells_ended`.
        Such a job that stays (it is another user's) is named as what a line left
        running is; and so is what was in the group of a line whose shell had ended
        by itself when this began, whichever of the two lists it stood in.
        Then the slot's file is made to say what is so: what was made to end is gone
        a moment later, and the list of what is left is made anew."""
        self.tend_left()
        listed = self.shell_starts.acquire(timeout=SHELL_ENDS_S)
        try:
            running = list(self.shell_procs)
            lines = dict(self.shell_by)
            self.lines_met.update(list(self.shells))
            with self.left_lock:
                left = self.left_running()
                by = dict(self.left_by)
        finally:
            if listed:
                self.shell_starts.release()
        deaf = set()  # the groups that are there and took no signal
        empty = set()  # the groups of lines' shells seen with nobody in them: not asked again (the number is anybody's from then on)

        def lives(proc):
            """Whether a line that ran when the end began is still there: its shell,
            or whoever is left in its group (what has ended there is collected
            first: see collected)."""
            if proc.poll() is None:
                return True
            if proc.pid not in empty:
                collected(proc.pid)
                if not group_there(proc.pid):
                    empty.add(proc.pid)
            return proc.pid not in empty

        # Each group that is to end, with how it is known to be there still: what a
        # line left, as it is counted; a line by its shell and its group (one that
        # stands in both lists, by the second: it asks no less).
        there = {one[0]: (lambda one=one: left_runs(one)) for one in left}
        there.update((proc.pid, lambda proc=proc: lives(proc)) for proc in running)
        # …and the line of each whose row was written before this began: the rows
        # below name them.
        named = dict((group, by.get(group)) for group, _reader in left)
        for proc in running:
            if proc.returncode is not None and proc.pid not in named and lives(proc):
                named[proc.pid] = lines.get(proc)

        def still(seconds):
            """Those that are there and took their signals, once none is or `seconds`
            went by."""
            deadline = time.time() + seconds
            while True:
                groups = [group for group, runs in there.items() if group not in deaf and runs()]
                if not groups or time.time() >= deadline:
                    return groups
                time.sleep(0.02)

        def told(groups, sig):
            """The signal for each of `groups`: those that refused it and are there."""
            return [group for group in groups if not signal_group(group, sig) and group_there(group)]

        def refused(groups):
            if groups:
                time.sleep(SHELL_DEAF_S)
                for proc in running:
                    proc.poll()
                deaf.update(group for group in groups if group_refuses(group))

        refused(told(list(there), signal.SIGTERM))
        refused(told(still(SHELL_ENDS_S), signal.SIGKILL))
        ended = [line for group, line in named.items() if group not in deaf]
        # (…and what a line that was ended here left in its group, where that stays:
        # the line's own row says how its shell ended, and nothing of the job.)
        stayed = [line for group, line in named.items() if group in deaf] + [
            lines.get(proc) for proc in running if proc.pid in deaf and proc.pid not in named and proc.poll() is not None]
        try:
            if ended:
                self.note("error", text=left_ended(ended), left=len(ended))
            if stayed:
                self.note("error", text=left_stayed(stayed), left=len(stayed), stayed=True)
        except Exception as e:
            self.say("what the \"!\" lines left running is ended, and the log could not be told: %r" % (e,))
            self.traced(e)
        self.lines_say([proc for proc in running if proc.pid in deaf])
        # (What still reads the output of a job that was made to end sees that end a
        # moment later; counted before, the file said `shells: 1` of what was gone.)
        deadline = time.time() + SHELL_LINGER_S
        while time.time() < deadline and any(group not in deaf for group, _reader in self.left_running()):
            time.sleep(0.02)
        self.tend_left()

    def lines_say(self, deaf=()):
        """The daemon's end waits here for the "!" lines whose shells it has just ended:
        each line's own thread still has the end of its row to write (`bash_done`) and
        the slot's file to save. Not waited for, the daemon said its last word as soon
        as the shell was dead (at once behind the second signal; after the first, the
        two threads looked for the shell's end at the same pace and either saw it
        first): what the line's thread wrote behind that word is dropped (see note),
        so /exit during `!make` left a row whose end nobody knew, and the process
        ended that thread inside its save, whose half-written file stayed in the slot.
        One wait for all of them (SHELL_SAYS_S: what a line's output may still say,
        and a moment), not one for each: it is ms where nothing is in the way.
        `deaf`: the shells of lines that run and took no signal (see end_shells). Such
        a line's thread lives for as long as its shell does, and is not waited for
        either: as many threads as there are such shells still running are left.
        Nor is the thread that asks (a thread does not wait for itself), nor one that
        was counted at its command's answer and has not begun (see handle): it says
        that the line was not run, or says nothing.
        A line's thread is waited for until it is OVER, not until it is counted no
        more: it leaves `shells` before its closing save (which says the count
        without it), and asked for those that are counted the wait ended there, or
        never began (a line whose shell died at the word is counted no more long
        before the end comes here): the process could still end inside that save
        (seen as a test of this wait that failed on a loaded machine: the thread
        lived where `run` returned). So: every thread that was counted when the end
        listed what is to end (`lines_met`, see end_shells), or at a look here."""
        me = threading.current_thread()
        deadline = time.time() + SHELL_SAYS_S
        met = self.lines_met
        while time.time() < deadline:
            met.update(list(self.shells))
            lines = [line for line in met if line is not me and line.is_alive()]
            if len(lines) <= len([proc for proc in deaf if proc.poll() is None]):
                break
            time.sleep(0.02)

    def tend_left(self):
        """Forgets each group a "!" line left behind once nothing is in it, or nothing
        holds the line's output any more. Looked at by the main loop, once a second:
        what holds the output may have left the group (`!setsid server &`), and a group
        with nobody in it gives its number back. Kept until the daemon's end, the
        signal of that end went to whichever group of the person had the number by
        then. The slot's state file says how many there are (`shells`): written
        anew when that changed, for whoever reads it of a daemon that gives no answer."""
        with self.left_lock:
            before = len(self.shells_left)
            self.shells_left = self.left_running()
            self.left_by = {group: self.left_by[group] for group, _reader in self.shells_left if group in self.left_by}
            fewer = len(self.shells_left) != before
        if fewer:
            self.save()

    def shell(self, cmd, command, uid, out_uuid):
        mine = []  # the line's shell, once it is started

        def begin(start):
            """The line's row, and its shell started and listed, in one step with the
            look at whether the daemon is ending, under the lock its end takes the list
            of shells under (see end_shells). The line's thread looked last in `woken`
            and nothing looked after: a stop a moment behind that look had its list
            before the shell was in it. The shell was started all the same and nobody
            ended it: the command ran on with no daemon and no end of its row, the end
            waited its whole SHELL_SAYS_S for the line, and the slot's file said
            `shells: 1` beside `shells_ended`, so the next start said nothing of it.
            The row under the lock too: a line that is not run has none."""
            with self.shell_starts:
                if self.stopping:
                    raise NotRun(GOING)
                # (The row in one step with the look at the last word, which says
                # "was not run" for a line without one: see last_look. Behind that
                # word there is no row, and no shell is started under none.)
                with self.last_word:
                    me = threading.current_thread()
                    if self.said_last or me in self.lines_said:
                        raise NotRun(GOING)
                    self.log.append("u", {"type": "bash", "uuid": uid, "out": out_uuid, "command": command})
                    if me in self.shell_asked:
                        self.lines_said.add(me)
                mine.append(start())
                self.shell_by[mine[0]] = command
                self.shell_procs.add(mine[0])
                return mine[0]

        # (Told to the Claude Code that runs now and to no later one: a command that
        # outlived a /clear told its output to the new conversation.)
        claude = self.claude_now()
        started = time.time()
        env = self.ran_in()
        left = None
        try:
            try:
                # In a group of its own, which is ended whole at the limit (see apart).
                out, err, code, stopped, left = apart([env.get("SHELL") or user_shell(), "-c", command], self.cwd, env,
                                                        float(cmd.get("timeout") or 120), None, begin)
            finally:
                # What the line left running is among those that count before its
                # shell leaves the list of those that run: the daemon's end reads
                # the two in the other order, and so finds the job in one of them
                # (see end_shells). The shell left first, in `apart`, and a stop
                # between the two found the job in neither.
                if left:
                    with self.left_lock:
                        self.shells_left = self.left_running() + [left]
                        self.left_by[left[0]] = command
                for proc in mine:
                    self.shell_procs.discard(proc)
                    self.shell_by.pop(proc, None)
            stdout = out.text(30000)
            stderr = err.text(30000)
            if stopped:
                stderr += "\n(stopped after %ss)" % int(cmd.get("timeout") or 120)
                code = 124
        except NotRun as e:
            self.not_run(cmd, command, str(e))
            return
        except Exception as e:
            stdout, stderr, code = "", str(e), 127
        self.note("bash_done", uuid=uid, out=out_uuid, stdout=stdout, stderr=stderr, code=code, ms=int((time.time() - started) * 1000))
        self.told += [uid, out_uuid]
        del self.told[:-40]
        try:
            for mid, text in ((uid, "<bash-input>%s</bash-input>" % command),
                              (out_uuid, "<bash-stdout>%s</bash-stdout><bash-stderr>%s</bash-stderr>" % (in_tags(stdout), in_tags(stderr)))):
                # (`client_composed`: text the person did not type to Claude. Without it Claude
                # Code read these as typed messages, and every word that begins with "@", in the
                # command or in what it printed, as a file to attach: `!cat` of a foreign
                # README put any file it named into the conversation, with no card. Seen live,
                # 2.1.328. Its own "!" does no such reading. `text_not_typed`: nor is a word
                # in it a keyword of the person's, as one he typed to Claude would be.
                # `shouldQuery`: false whatever `respondToBashCommands` says: see above.)
                msg = {"type": "user", "message": {"role": "user", "content": text}, "parent_tool_use_id": None, "uuid": mid,
                       "shouldQuery": False, "client_composed": True, "text_not_typed": True}
                if self.session_id:
                    msg["session_id"] = self.session_id
                self.write(msg, to=claude)
        except Exception as e:
            self.note("error", text="%s ran, but Claude was not told: %s" % (fenced(command), e))

    def came_to_nothing(self, cmd, reply):
        """Whether a daemon that was started for a command (see held) was just told one
        that would have started Claude Code, refused it, and has started nothing: it
        ends then (see let_go). Asked by whoever answers the socket, once the answer is
        sent. (Beside `handle`, not in it: that one holds the commands the daemon takes
        and nothing else, and the pane's table is held against it.)"""
        return bool(self.hold and not self.spawns and cmd.get("op") in STARTING and isinstance(reply, dict) and reply.get("ok") is False)

    def let_go(self):
        """A daemon started for a command, whose command was refused: it ends with
        nothing started, and the conversation sleeps on, as the refusal says ("…nothing
        was changed"). Left to `held`, Claude Code was started on the slot's
        conversation twenty seconds later, at nobody's word: after /resume of a
        conversation that is not there, and on one that had gone to a terminal once the
        terminal's had quit. The pane began to read anew at this daemon's first line:
        the conversation is read back for it, cut where the slot keeps it while that
        cut holds (nothing was shown until Claude Code started); and where it had gone to a
        terminal the slot says so again, as the daemon before left it."""
        with self.starting:
            if self.spawns or self.stopping:
                return
            # The Claude Code a killed daemon left running is ended first, as a start
            # ends it: it has what that daemon handed it and nobody reads it, and the
            # pane takes a message this reading does not have for never taken (it went
            # back into the box while that Claude Code still had it to answer).
            to_terminal = self.left.get("handed_off") == "terminal"  # (read first: that empties `left`)
            self.end_leftover()
            if self.session_id:
                # (By the cut while it holds, as whoever reads back without a start: this
                # daemon took no start's look at it, see cut_undone. Read by a cut the
                # file had moved past, a "!" line said after "Go back" was not shown
                # until the next wake.)
                path = self.transcript(self.session_id)
                self.replay_history(self.session_id, self.read_from(path) if path else None, after=self.behind())
            self.say_orphaned()
            if to_terminal and not self.handed_off:
                self.handed_off = "terminal"
                self.note("handed_off", to="terminal", session_id=self.session_id)
            self.state = "stopped"
            self.stopping = True
            self.save()
            self.ending.set()

    def handle(self, cmd):
        op = cmd.get("op")
        # How things stand may be asked by anybody (see serve_one), and is no look at the
        # conversation: asked every minute by a command of Claude Code's own, a daemon
        # was never put to sleep, and what a closed pane had said was undone. The pane
        # that reads is known by its reader's mark (see unread_for).
        if op != "status":
            self.last_read = time.time()
            self.detached_at = None
        if op == "user":
            return self.user_message(cmd)
        # A daemon that is ending starts nothing more: not Claude Code, and no command of
        # the person either (its end would be written behind the daemon's last word, or
        # the daemon would end under it). Said here, at once, before anything is looked
        # up (a look-up may wait for the shell's answer, a rewind asks Claude Code for
        # the files first); `starts` says the same to a message, and to whatever waited
        # out a start while the stop came.
        going = self.going() if op in STARTING else None
        if going:
            return going
        if op == "bash":
            # Answered before it runs, as a message is: where that would not be taken
            # the command does not run, and the pane says why beside the line, which
            # it puts back into the box.
            # Counted as running from its answer on, and under the lock a message is
            # taken under: a stop that is asked "if you rest" sees it, or it sees the
            # stop (see `stop`).
            with self.sending:
                # The same line sent again (its answer was lost on the way, and the pane
                # said "Not run"): known by its uuid, as a message is, and not run twice.
                uuid = cmd.get("uuid")
                if uuid and uuid in self.written:
                    return {"ok": True, "again": True}
                refused = self.woken()
                if refused:
                    return refused
                shell = threading.Thread(target=self.answered_shell, args=(cmd,), daemon=True)
                # Counted in one step with the look at the daemon's last word: a line
                # that is counted before that word has its row or the line that says it
                # was not run, from its own thread or from the last word itself (see
                # last_look); behind it the line is not taken (GOING). Looked at in
                # `woken` alone, a line whose answer was "ok" began behind that word
                # and said nothing.
                with self.last_word:
                    if self.said_last:
                        return {"ok": False, "error": GOING}
                    if uuid:
                        self.written.append(uuid)
                        del self.written[:-200]
                    self.shells.add(shell)
                    self.shell_asked[shell] = cmd.get("command") or ""
            try:
                shell.start()
            except Exception:
                # (Counted no more: it held the daemon awake for good, and the last
                # word would say of it what whoever asked is told right here.)
                self.shells.discard(shell)
                self.shell_asked.pop(shell, None)
                with self.sending:
                    if uuid in self.written:
                        self.written.remove(uuid)
                raise
            return {"ok": True}
        if op == "control":
            req = cmd.get("request") or {}
            then = None
            kept = []  # whether what Claude Code took is kept for later starts (see keeps)
            if req.get("subtype") == "set_permission_mode":
                then = lambda resp: kept.append(self.mode_chosen(resp))  # noqa: E731
            elif req.get("subtype") == "set_model":
                model = req.get("model")
                then = lambda resp: kept.append(self.model_chosen(model, resp))  # noqa: E731
            answer = self.control(req, wait=float(cmd.get("wait") or 0), then=then)
            if False in kept:
                # Claude Code took it a moment before it was ended, and its answer came
                # behind the daemon's last word: in no file, so not answered as taken.
                return {"ok": False, "error": GOING}
            return dict(answer, ok=True)
        if op == "respond":
            return self.op_respond(cmd)
        if op == "interrupt":
            req = {"subtype": "interrupt"}
            if cmd.get("send_now"):
                # Send now is no Stop: nothing is cancelled with it, and a Claude Code that
                # does not know it is not asked (it would stop the turn, as for a Stop).
                if SENDS_NOW not in self.capabilities:
                    return {"ok": False, "error": "this Claude Code has no Send now"}
                # A "!" line run while Claude works waits in Claude Code's queue as the
                # person's messages do, and is none of them for Claude Code (the daemon
                # tells it, with no word of who typed): with one among those that wait,
                # Send now of any message stops the turn and the call it waits for
                # (2.1.328: `stopped`, where it says `delivering` without the line). The
                # pane's list of what waits has no such line. Not asked, and said why.
                if any(uuid in self.ahead for uuid in list(self.told)):
                    return {"ok": False, "error": "a command you ran is still waiting: Send now would stop Claude instead"}
                req.update({"send_now": True}, **({"message_uuid": cmd["message_uuid"]} if cmd.get("message_uuid") else {}))
            elif cmd.get("cancel_queued"):
                req["cancel_queued"] = True
            return dict(self.control(req, wait=float(cmd.get("wait") or 0)), ok=True)
        if op == "restart":
            return self.op_restart(cmd)
        if op == "rewind":
            return self.op_rewind(cmd)
        if op == "trust":
            # The person's answer to "work in this folder?": remembered, and Claude starts.
            # For the folder itself, or for the repository it is in (what the question named).
            named = os.path.realpath(cmd["cwd"]) if isinstance(cmd.get("cwd"), str) and cmd["cwd"] else None
            here = os.path.realpath(self.cwd)
            if not named or named not in (here, repository_of(here)):
                return {"ok": False, "error": "that is not this conversation's folder"}

            def trusted():
                # The yes is kept here, under the lock every start takes and behind
                # that lock's look at whether the daemon is ending (see starts): a
                # daemon that is told GOING before it comes here has written nothing,
                # and its end waits for a yes that is being written. Kept before
                # that look, a yes whose thread was slow was written behind the
                # daemon's last word.
                if not trust_folder(named):
                    self.trust_held = named
                # Taken by one answer: the same answer come twice starts nothing more.
                waiting, self.wants_trust = self.wants_trust, None
                return not waiting or self.spawn(waiting if isinstance(waiting, str) else self.session_id)

            return self.starts(trusted) or {"ok": True}
        if op == "cd":
            # /cd: Claude Code moves the session and its transcript file; the daemon follows,
            # so a later start is in the new folder. `trusted` answers a needs_trust reply.
            req = {"subtype": "set_cwd", "path": cmd.get("path") or ""}
            if cmd.get("trusted"):
                req["trust_accepted"] = True
                req["trusted_directory"] = cmd["trusted"]
            inner, error = self.ask(req, 30, "the folder could not be changed")
            if error:
                return {"ok": False, "error": error}
            inner = inner or {}
            if inner.get("status") == "ok" and inner.get("cwd") and not self.moved_to(inner["cwd"], noted=bool(inner.get("changed"))):
                # (Claude Code moved, a moment before it was ended, and this daemon
                # keeps the folder no more: see keeps.)
                return {"ok": False, "error": GOING}
            return {"ok": True, "result": inner}
        if op == "adddir":
            # /add-dir has no headless twin: the folder goes into the session's flag settings
            # now, and into --add-dir whenever Claude Code is started again.
            path = os.path.realpath(os.path.join(self.cwd, os.path.expanduser(cmd.get("path") or "")))
            if not os.path.isdir(path):
                return {"ok": False, "error": "no such folder: %s" % path}
            # Behind the daemon's last word nothing is written (see save, note): the
            # folder was in no file and no line, and "ok" was answered with it. Told to
            # come again, as what would start Claude Code is (GOING): the pane sends it
            # once more when this daemon is gone. And the folder is kept, its line
            # written and "ok" answered, or none of the three (see add_dir, keeps):
            # kept first and said afterwards, the daemon's closing save wrote a folder
            # whose line then came behind the last word, under the answer GOING.
            dirs, error = self.add_dir(path)
            if error:
                return {"ok": False, "error": error}
            return {"ok": True, "dirs": dirs, "path": path}
        if op == "detach":
            self.detached_at = time.time()
            return {"ok": True}
        if op == "stop":
            # The daemon ends, and Claude Code with it, within a second or so. Asked to
            # `wait`, the answer comes once Claude Code is gone: whoever continues the
            # conversation elsewhere must not start a second process on its file.
            # `handoff` says where it goes on ("terminal"): noted in the log, after
            # Claude Code's own end, for any pane that reads the log before the next start.
            handoff = str(cmd["handoff"])[:40] if cmd.get("handoff") else None
            if cmd.get("resting"):
                # "Stop if you rest": asked by whoever replaces the daemon of an older
                # build (cmd_ensure), a moment after this daemon said that it rests. A
                # message that came in that moment had its turn ended without a word.
                # Looked at under the lock a message is taken under: either the message
                # is here and the daemon stays, or the daemon is going and the message
                # is told to come again (GOING). One that is being taken right now is
                # not waited for: whoever asks takes a late answer for a hang.
                if not self.sending.acquire(False):
                    return {"ok": False, "busy": True, "meta": self.meta()}
                try:
                    if not self.rests():
                        return {"ok": False, "busy": True, "meta": self.meta()}
                    self.stopping = True
                    self.replaced = True
                finally:
                    self.sending.release()
            if handoff and not self.goes_to:
                self.goes_to = handoff
            self.stopping = True
            self.save()  # the slot's file says that this daemon is ending: see cmd_handed
            self.ending.set()
            if not cmd.get("wait") and not handoff:
                return {"ok": True}
            self.put_down()
            reply = {"ok": True, "gone": not self.running(), "session_id": self.session_id}
            if handoff:
                # Said only where it is in the log and the file (see put_down). A stop
                # that came behind the daemon's last word is told to come again (GOING):
                # the pane asks once more when this daemon is gone, hears nobody, and
                # tells the slot itself (transport.js `handOff`, `handed`).
                if not self.handed_off:
                    return {"ok": False, "error": GOING}
                reply["handed_off"] = handoff
            return reply
        if op == "status":
            return {"ok": True, "meta": self.meta()}
        return {"ok": False, "error": "unknown op %r" % (op,)}

    def op_respond(self, cmd):
        """The pane's answer to a question of Claude Code's (a permission, a choice)."""
        rid = cmd.get("request_id")
        # Only a question that still waits is answered. One that Claude Code took
        # back, or that another pane answered first, was told "ok" all the same: the
        # answer was written to a Claude Code that asked nothing and logged as if it
        # had counted, and the pane took the words of a "no" for delivered. Said with
        # a word of its own (`over`), which the pane tells from a send that failed.
        # Taken out in one step: of two panes that answer at once, one answers.
        kind = self.pending.pop(rid, self)
        if kind is self:
            return {"ok": False, "error": ANSWERED, "over": True}
        try:
            if cmd.get("error"):
                resp = {"subtype": "error", "request_id": rid, "error": cmd["error"]}
            else:
                answer = cmd.get("response") or {}
                # The pane answers from the log's copy of the request, where long strings
                # are cut and pictures emptied: what was taken out goes back in, or a long
                # file would be written with its middle missing. An input that comes back
                # as it was asked is not sent at all: Claude Code then runs its own.
                asked = self.asked.get(rid)
                if asked is not None and isinstance(answer.get("updatedInput"), dict):
                    whole = uncut(answer["updatedInput"], asked, self.log.blobs)
                    # (The log's copy differs from what was asked where half a letter
                    # had to be replaced, see sound: that is no change of the person's.)
                    if whole == asked or whole == sound(asked):
                        answer = {k: v for k, v in answer.items() if k != "updatedInput"}
                    else:
                        answer = dict(answer, updatedInput=whole)
                # …and so the rules "always allow" has Claude Code write: each as it
                # was suggested, never with a cut inside it (see rules_whole).
                if isinstance(answer.get("updatedPermissions"), list):
                    rules = rules_whole(answer["updatedPermissions"], self.suggested.get(rid) or [])
                    if rules != answer["updatedPermissions"]:
                        answer = {k: v for k, v in answer.items() if k != "updatedPermissions"}
                        if rules:
                            answer["updatedPermissions"] = rules
                resp = {"subtype": "success", "request_id": rid, "response": answer}
            self.write({"type": "control_response", "response": resp})
        except Shut:
            self.asked.pop(rid, None)  # (Claude Code is gone, and its question with it)
            self.suggested.pop(rid, None)
            raise
        except Exception:
            # Not answered (Claude Code does not take it just now): it waits on, with
            # what it asked, for the answer that is sent again.
            self.pending[rid] = kind
            raise
        self.settled(rid)
        if not self.pending:
            self.report("working" if self.turn else "idle")  # (a question of an agent's, after the turn)
        self.log.append("u", {"type": "control_response", "response": resp})
        self.save()
        return {"ok": True}

    def op_restart(self, cmd):
        """Claude Code is started over: on the same conversation (/restart, /fork), on
        another (/resume), or on a new one (/clear). What the wire's `resume` says is
        read here and nowhere else: absent or true, the slot's own conversation
        (start_again, which passes SAME); a name, that conversation; false or empty,
        a new one (None)."""
        resume = cmd.get("resume", True)
        # The slot's own conversation, asked for by its name (/resume of the one
        # that is open here, as a pane of an earlier build still sends it): there is
        # no other conversation to go to. Taken for one, the turn under way was
        # stopped and the conversation started whole: the cut "Go back" had made
        # was dropped with no word, and a copy that had not begun was left for its
        # original. While its Claude Code runs nothing is done; where none runs it
        # is started as /restart starts it, with the cut and the copy as the slot
        # keeps them. (Asked for as a copy, `fork`, it is /fork by another name.)
        if isinstance(resume, str) and resume == self.session_id:
            if not cmd.get("fork") and self.proc and self.proc.poll() is None:
                return {"ok": True, "meta": self.meta()}
            resume = True
        # Looked up before anything ends: a name that is no conversation would end
        # the running turn and leave an empty conversation behind.
        if isinstance(resume, str) and not self.transcript(resume):
            return {"ok": False, "error": "there is no conversation %s on Claude's machine: nothing was changed" % resume}

        def restart():
            self.worktree_next = cmd.get("worktree") or None
            if cmd.get("reason") != "wake":
                # (The person's own /restart, what the red line names as the way to try
                # the rule again, and /clear, /resume, a copy: another conversation,
                # with no line of its own. If the rule is not taken, that is said again:
                # by the Claude Code that is started next, from its start on (see start).
                # Let be said again from here on, the one that is still to be ended
                # said it, ahead of `reset`, and the new one's answer was silent.)
                self.unruled_next = True
                # (And a trust that the next one does not read either is said again:
                # "/restart tells it again", and then nothing came. Only a start says
                # that line, so it is let be said from here.)
                self.said_unread = False
            for key in ("model", "mode", "effort", "name", "continue", "args", "add_dirs"):
                if key in cmd:
                    self.opts[key] = cmd[key]
            if resume is True:
                return self.start_again(cmd.get("reason"), fork=cmd.get("fork") or None)
            return self.start_over(resume or None, cmd.get("reason"), fork=bool(cmd.get("fork")))

        return self.starts(restart) or {"ok": True, "meta": self.meta()}

    def op_rewind(self, cmd):
        """Back to before a message of the person: the files Claude changed since, the
        conversation, or both. `dry` only says which files would change."""
        uuid = cmd.get("uuid")
        out = {"ok": True}
        parent = None
        found = []
        if cmd.get("dry"):
            # Whoever only looks is told whether the conversation can go back to
            # before the message at all, and the same of each message in `uuids` (the
            # pane's list of them, asked with no message named): by the rule the
            # rewind itself goes by, below. Of the file alone: no Claude Code is asked.
            out["kept"] = self.goes_back_to(([uuid] if uuid else []) + [u for u in cmd.get("uuids") or [] if isinstance(u, str)][:100])
            if not uuid:
                return out
        if cmd.get("conversation"):
            # Looked up before anything changes: files rewound and then "that message
            # is not in the file" would be half a rewind.
            path = self.transcript(self.session_id)
            parent = parent_of(path, uuid, found)
            if parent is False:
                return {"ok": False, "error": "that message is not in the conversation's file yet"}
            # …and so is whether Claude Code can end the conversation there at all: one
            # told to end it at an entry from before a compaction left at once, after
            # the running one was ended and the files were rewound (see picked_up).
            # (Before the first message nothing is picked up: a new conversation.)
            if not self.goes_back(parent, lambda entry: picked_up(path, entry)):
                return {"ok": False, "error": NOT_KEPT}
        if cmd.get("dry") or cmd.get("code"):
            out["files"], error = self.ask({"subtype": "rewind_files", "user_message_id": uuid, "dry_run": bool(cmd.get("dry"))},
                                           30, "the files could not be rewound")
            # Claude Code's "no" may be an answer (2.1.328: canRewind false, and why):
            # a no all the same. The conversation was rewound behind it, with the
            # files as they were.
            if not error and isinstance(out["files"], dict) and out["files"].get("canRewind") is False:
                error = out["files"].get("error") or "the files could not be rewound"
            if error and error is not NO_ANSWER and "checkpoint" in error:
                # A message a turn took in has none: said in words that say why, with
                # the message that has the checkpoint (see turn_that_took_in).
                began = turn_that_took_in(self.transcript(self.session_id), uuid)
                if began is not None:
                    error = TAKEN_IN
                    if began and cmd.get("dry"):
                        out["began"] = began
            # No answer is a failure whatever was asked; a no is one when the files
            # themselves were to change, and an answer to show when only asked which.
            if error is NO_ANSWER or (error and cmd.get("code") and not cmd.get("dry")):
                return {"ok": False, "error": error}
            if error:
                out["files_error"] = error
            if cmd.get("dry"):
                return out
        if cmd.get("conversation"):
            # Before the first message there is no conversation: a new one, as /clear.
            refused = self.starts(lambda: self.start_over(SAME if parent else None, "rewind", at=parent, fork=cmd.get("fork") or None))
            if refused:
                return refused
            # The message's own words as the file has them, for the box: the pane's
            # row of it has the log's copy (see words_of).
            text = words_of(found[0]) if found else None
            if text is not None:
                out["text"] = text
        return out

    def unread_for(self, now):
        """For how many seconds nobody has read the log, of those this daemon ran. While
        the machine slept, or the daemon was stopped (kill -STOP, a debugger), nobody
        could read it: counted, that time would end the daemon the moment it runs again
        (idle for the night; with a question waiting, after a day), before whoever
        opened the machine has had a look. The main loop looks at the clock every
        second: much more than that between two looks is such a time."""
        away = now - self.looked_at
        self.looked_at = now
        if away > FROZEN_S:
            self.last_read = min(now, self.last_read + away)
        try:
            seen = os.path.getmtime(os.path.join(self.dir, "seen"))
            if seen > self.last_read:
                self.last_read = seen
            # A pane that reads after one said it closed (the tab was opened again, and
            # sent nothing yet): somebody looks.
            if self.detached_at and seen > self.detached_at:
                self.detached_at = None
        except OSError:
            pass
        return now - self.last_read

    def serve_socket(self, server):
        """Takes the commands that come to the socket, each on a thread of its own, for
        as long as the daemon lives. An error of `accept` (the process out of file
        numbers or of memory for a moment) ended this loop, and so did a thread that
        could not be started: the daemon lived on, deaf to every message, Stop and
        answer to a card, and nothing replaced it. It goes on after a moment; the
        caller that got no thread is let go.
        And while the daemon ENDS, until it shuts its door (see run): the loop left at
        `stopping`, and the socket stood there for the second or two that Claude Code
        takes to leave, taking nobody. A message sent in that time connected, waited,
        and was reset when the socket was closed ("the pane's helper did not answer:
        [Errno 104] Connection reset by peer", which is neither the daemon's word that
        it is going nor the sender's that nobody is there: the pane showed that line
        raw). Each is answered now as `handle` answers a daemon that ends: a message is
        told to come again (GOING), `status` says how things stand."""
        while not self.door_shut:
            try:
                conn, _ = server.accept()
            except socket.timeout:
                continue
            except OSError:
                if self.door_shut:
                    break  # (the socket was closed: the daemon has ended)
                time.sleep(ACCEPT_AGAIN_S)
                continue
            self.take(conn)

    def take(self, conn):
        """A caller's command, on a thread of its own (see serve_socket)."""
        try:
            threading.Thread(target=self.serve_one, args=(conn,), daemon=True).start()
        except Exception as e:
            self.say("a command could not be taken: %r" % (e,))
            self.traced(e)
            try:
                conn.close()
            except Exception:
                pass
            time.sleep(ACCEPT_AGAIN_S)

    def last_callers(self, server):
        """The socket's name is gone (see run): whoever connected before that and was
        not taken yet is taken and answered, until nobody came for a moment (DOOR_S),
        and no more of them than DOOR_MOST. Closed with one of them still waiting, the
        socket reset that caller. (The loop that takes callers may be at the socket
        too: each caller comes to one of the two.)"""
        try:
            server.settimeout(DOOR_S)
            for _ in range(DOOR_MOST):
                conn, _ = server.accept()
                self.take(conn)
        except OSError:
            pass  # (nobody more: a wait that ended is one)

    def from_claude(self, conn):
        """Whether the process on the other end was started by this session's Claude Code
        (a command it ran, a script of a tool), or by this daemon in any other way. Such a
        caller could answer the session's own permission questions or switch its mode: the
        socket is the person's, not Claude's. Told by its parents: Claude Code runs each
        command in a session and a process group of the command's own, so those say
        nothing. The pane's own senders come through herdr-core or ssh, never from here.
        A caller that is gone already is refused too: a sender waits for its answer, and
        of one that left nothing can be read any more.

        Another pane's family on this machine is refused the same way: a caller with any
        pane's daemon among its parents, or a Claude Code as a daemon starts it (each
        known by its command line: see pane_daemon, headless). A command of pane A's
        Claude Code passed pane B's check, and what B's daemon then ran for it (a "!"
        command) passed A's: it could answer A's cards. Not held against a caller: a
        parent that this daemon has itself. A Herdr that was started from inside a pane
        (a sandbox for testing this program) has the outer pane's daemon above its
        daemons and above every sender of its panes alike; what the outer Claude Code
        runs besides has that Claude Code among its parents, which such a daemon has not.

        Any other Claude Code on the machine is refused as well: one in a terminal
        (what /terminal starts, an agent's terminal in Herdr) and Claude Code's own
        background host, each known by its program (runs_claude). A command that an
        injected instruction steers there could answer a pane's cards, choose bypass
        and run "!" lines like any pane's own. Counted only as near as the first
        program the person's own commands come through (way_in: the app, herdr-core,
        ssh's server): those run a pane's senders, and in an app that a Claude Code
        started (a sandbox of an agent that works on this program) that Claude Code is
        above them. And, as before, not a parent this daemon has itself: a daemon
        that a Claude Code's command runs (a test's) is that Claude Code's own; a
        pane's is started by herdr-core.

        What this stops, and what it does not. On Linux the daemon has what its
        descendants leave behind handed to itself (adopt_orphans), so a child left
        running with `&`, or one that forked twice to be rid of its parent, still leads
        here and is refused. On macOS there is no such call: once the command's shell
        has returned, such a child belongs to launchd and passes. So does one that a
        command of a Claude Code in a terminal left, on Linux too: nobody is handed
        what that Claude Code's descendants leave behind. On both, a command
        that has another service start a process is not caught, by design: tmux (its
        server runs elsewhere), cron, at, `systemd-run --user`, launchctl, `hc run`,
        ssh to this machine. This stops the accident and the easy path; a determined
        program of the same user can do all the person can.

        Where there is no /proc (macOS) every process's parent is asked of `ps` once,
        and each parent's command line of `ps` again, cut at blanks: a program whose
        path holds a blank is not known by its name. A caller whose parents `ps` does
        not say is refused. A parent whose command line it does not say is known for
        nothing: the caller passes, unless this daemon or its Claude Code is among its
        parents (those are known by their numbers).

        A caller whose parents could not all be read is refused, whoever it is (see
        to_the_top): they are read up to pid 1 and no further than 64 of them, and a
        command of this session's Claude Code that was nested deeper had neither that
        Claude Code nor the daemon among them. It passed. (The pane's own senders are
        a few processes deep.)"""
        try:
            pid = peer_pid(conn)
        except Exception:
            pid = 0
        if pid < 0:
            return True  # gone already, and nothing can be read of it: refused, as below
        if not pid:
            return False  # nothing is known about the caller: as before
        proc = self.proc
        if proc and proc.poll() is None and pid == proc.pid:
            return True
        if pid == os.getpid():
            return False
        # (Where there is no /proc, `ps` is asked once, for the caller's parents and this
        # daemon's own.)
        read = parent_pid if os.path.exists("/proc/self/stat") else ps_parents().get
        watch = peer_handle(conn)
        try:
            parents = parents_of(pid, read)
            # Still the process that connected, not another that got its number since.
            if parents is None or not to_the_top(parents) or (watch is not None and ended(watch)):
                return True
        finally:
            if watch is not None:
                os.close(watch)
        mine = [os.getpid()] + ([proc.pid] if proc and proc.poll() is None else [])
        if any(p in parents for p in mine):
            return True
        own = parents_of(os.getpid(), read) or []
        near = True  # nothing the person's own commands come through is nearer to the caller
        for line in (arguments_of(p) for p in parents if p not in own):
            if pane_daemon(line) or headless(line) or (near and runs_claude(line)):
                return True
            near = near and not way_in(line)
        if not proc or proc.poll() is not None:
            return False
        try:
            # (Its process group says nothing more: a group is of one session.)
            return os.getsid(pid) == os.getsid(proc.pid)
        except Exception:
            return False

    def serve_one(self, conn):
        self.serving.add(threading.current_thread())
        try:
            conn.settimeout(120)
            buf = b""
            while not buf.endswith(b"\n"):
                chunk = conn.recv(65536)
                if not chunk:
                    break
                buf += chunk
            cmd = json.loads(buf.decode("utf-8"))
            unstarted = False
            try:
                if cmd.get("op") != "status" and self.from_claude(conn):
                    reply = {"ok": False, "error": "refused: what Claude Code or a pane's helper started may not drive a pane"}
                else:
                    reply = self.handle(cmd)
                    unstarted = self.came_to_nothing(cmd, reply)
            except Shut as e:
                # Nobody to write to, in a daemon that is ending: it ended Claude Code
                # itself, and says what such a daemon says (GOING: the pane sends the
                # command again when it is gone). Callers are taken through the whole
                # end now (see serve_socket), and "/cd" in that second was answered
                # "Claude Code is not running".
                reply = self.going() or {"ok": False, "error": str(e)}
            except Exception as e:
                reply = {"ok": False, "error": str(e)}
            conn.sendall((as_json(reply) + "\n").encode("utf-8"))
            if unstarted:
                self.let_go()
        except Exception:
            pass
        finally:
            try:
                conn.close()
            except Exception:
                pass
            self.serving.discard(threading.current_thread())

    def run(self):
        sock_path = os.path.join(self.dir, "sock")
        try:
            os.unlink(sock_path)
        except OSError:
            pass
        server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        server.bind(sock_path)
        os.chmod(sock_path, 0o600)
        server.listen(16)
        server.settimeout(1.0)
        with self.own(opened_own, os.path.join(self.dir, "pid"), "w") as f:
            f.write(str(os.getpid()))
        for name in os.listdir(self.dir):
            if name.startswith("cursor-"):
                try:
                    if time.time() - os.path.getmtime(os.path.join(self.dir, name)) > 3600:
                        os.unlink(os.path.join(self.dir, name))
                except OSError:
                    pass
        # (`mode`: the one the start that follows is given, where it is given one, as a
        # `reset` says it: see mode_next. The pane starts its picture over at this line
        # and has a word of its own for the mode only where it saw the conversation
        # asleep first: a daemon that ended under a connected pane and was woken showed
        # "ask" while the history was read back.)
        mode = self.mode_next()
        self.note("bridge", version=VERSION, pid=os.getpid(), cwd=self.cwd, **self.copy_said(), **({"mode": mode} if mode else {}))
        # The slot's state is this daemon's from here on: what the one before left in the
        # file (stopped, handed over) is not read as how things stand while this one starts.
        self.save()
        self.say("my-claude bridge, slot %s, pid %d. The pane reads %s" % (self.slot, os.getpid(), self.log.path))
        threading.Thread(target=self.flusher, daemon=True).start()

        def on_term(_sig, _frame):
            self.stopping = True

        # Before the first start: a daemon told to end while it starts Claude Code (the
        # pane ends a terminal whose name it needs) must still end Claude Code with it.
        # (Signals are the main thread's: a daemon that a test runs on another has none.)
        if threading.current_thread() is threading.main_thread():
            signal.signal(signal.SIGTERM, on_term)
            signal.signal(signal.SIGINT, on_term)
            signal.signal(signal.SIGHUP, on_term)
            # (The same holds for this: it is the whole process's, for good.)
            self.adopts = adopt_orphans()
            if self.adopts:
                self.collects()
        # The first start holds the lock from before the socket answers: a command that
        # comes at once (the pane sends as soon as the socket is there) waits for it.
        with self.starting:
            threading.Thread(target=self.serve_socket, args=(server,), daemon=True).start()
            threading.Thread(target=tidy_state, args=(self.slot,), daemon=True).start()
            threading.Thread(target=self.watch_file, daemon=True).start()
            if self.hold:
                threading.Thread(target=self.held, daemon=True).start()
            else:
                self.spawn(self.session_id)
        while not self.stopping:
            self.ending.wait(LOOK_S)
            if self.stopping:
                break
            if self.adopts:
                self.reap()
            self.end_unsaid()
            self.tend_left()
            self.tend_log()
            quiet = self.unread_for(time.time())
            if should_reap(quiet, self.state, self.pending, self.background, self.wakes.scheduled, self.detached_at, self.shells_held()):
                self.note("reaped", quiet_s=int(quiet), background=self.background, scheduled=self.wakes.scheduled)
                self.say("nobody has looked for %d s: stopping" % int(quiet))
                break
        self.stopping = True
        self.delta_held.set()  # (the flusher sleeps until a piece is held: it ends here)
        self.save()
        self.put_down()
        self.end_shells()
        self.shells_ended = True  # (in the slot's file with the save below: see jobs_orphaned)
        self.state = "stopped"
        with self.last_word:
            self.last_look()
            self.note("bridge_exit")
            self.said_last = True
        self.save(last=True)  # (the slot's file as the daemon leaves it: no save follows, see save)
        # The door is shut in three steps: nobody new is taken (the name is gone: a
        # sender finds no socket and says that nobody is there, `dead`), whoever had
        # connected before is answered (last_callers), and only then is the socket
        # closed: closed first, it reset every caller that still waited in it.
        self.door_shut = True
        try:
            os.unlink(sock_path)
        except OSError:
            pass
        self.last_callers(server)
        try:
            server.close()
        except OSError:
            pass
        try:
            os.unlink(os.path.join(self.dir, "pid"))
        except OSError:
            pass
        # Answers still on their way out leave first (the one to "stop, and wait" above
        # all): the threads that write them end with the process.
        deadline = time.time() + 3
        for thread in list(self.serving):
            thread.join(max(0.0, deadline - time.time()))


# ---------------------------------------------------------------------------------------------
# The short commands


def adopt_orphans():
    """Linux: has the children that this process's descendants leave behind handed to this
    process instead of to init (PR_SET_CHILD_SUBREAPER), and says whether that is so.
    A command of Claude Code that leaves a child running with `&` is then still in the
    daemon's family when its shell has returned: see Daemon.from_claude. Such children
    are collected when they end: see Daemon.collect. No other system has the call."""
    if not sys.platform.startswith("linux"):
        return False
    try:
        import ctypes
        return ctypes.CDLL(None, use_errno=True).prctl(36, 1, 0, 0, 0) == 0
    except Exception:
        return False


def children_of_this_process():
    """The pids of this process's children as Linux lists them; None where it does not.
    They are listed thread by thread, and a thread that ends while this looks is
    passed over (its children are another thread's at the next look): taken for "no
    list", one thread's end made a whole look see no child at all."""
    out = []
    try:
        tasks = os.listdir("/proc/self/task")
    except OSError:
        return None
    for task in tasks:
        try:
            with open("/proc/self/task/%s/children" % task) as f:
                out += [int(pid) for pid in f.read().split()]
        except (FileNotFoundError, ProcessLookupError):
            continue
        except (OSError, ValueError):
            return None
    return out


def stat_of(pid):
    """How a process stands as /proc has it: its state (one letter) and its parent. None
    when the process is gone, and where there is no /proc."""
    try:
        with open("/proc/%d/stat" % pid, "rb") as f:
            # The name, in brackets, may hold anything: the fields are counted after it.
            fields = f.read().rsplit(b")", 1)[1].split()
        return fields[0], int(fields[1])
    except (OSError, ValueError, IndexError):
        return None


def has_ended(pid):
    """Whether a process is over and only waits to be collected."""
    return (stat_of(pid) or (None,))[0] == b"Z"


def peer_pid(conn):
    """The pid of the process on the other end of a unix socket, as it was when it
    connected; 0 when it cannot be told; -1 when that process is gone and its number with
    it (macOS forgets the number once the caller left; Linux keeps it)."""
    import errno
    import struct
    if hasattr(socket, "SO_PEERCRED"):
        return struct.unpack("3i", conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i")))[0]
    try:
        # macOS: LOCAL_PEERPID.
        return struct.unpack("i", conn.getsockopt(0, 0x002, struct.calcsize("i")))[0]
    except OSError as e:
        return -1 if e.errno == errno.ENOTCONN else 0
    except Exception:
        return 0


def peer_handle(conn):
    """A handle on the process that connected (Linux 6.5 and later: SO_PEERPIDFD), which
    tells whether that very process still lives; None where there is none."""
    # The option's number where python has no name for it: 77 on the common machines
    # (another number means something else on a few rare ones, so only on these).
    option = getattr(socket, "SO_PEERPIDFD", 77 if os.uname().machine in ("x86_64", "aarch64", "arm64") else None)
    if not sys.platform.startswith("linux") or option is None:
        return None
    try:
        import struct
        return struct.unpack("i", conn.getsockopt(socket.SOL_SOCKET, option, struct.calcsize("i")))[0]
    except Exception:
        return None


def ended(handle):
    import select
    try:
        return bool(select.select([handle], [], [], 0)[0])
    except Exception:
        return False


def parent_pid(pid):
    """A process's parent as /proc has it; None when the process is gone."""
    return (stat_of(pid) or (None, None))[1]


def ps_parents():
    """Every process's parent, asked of `ps` once: where there is no /proc (macOS)."""
    try:
        out = subprocess.run(["ps", "-axo", "pid=,ppid="], capture_output=True, timeout=5).stdout
        return {int(a): int(b) for a, b in (line.split()[:2] for line in out.splitlines() if len(line.split()) >= 2)}
    except Exception:
        return {}


def parents_of(pid, read=None, most=64):
    """The parents of a process, nearest first, up to pid 1; None when the process itself
    is gone. At most `most` of them: what is nested deeper has a chain that does not
    reach the top, and so has one with a parent that ended as it was read, twice (see
    to_the_top, for whoever asks what is NOT among them). Nothing is kept between calls."""
    if read is None:
        read = parent_pid if os.path.exists("/proc/self/stat") else ps_parents().get
    chain = []
    for _ in range(2):  # a parent that ended while it was read: once more, from the start
        chain, at = [], pid
        while at and at > 1 and len(chain) < most:
            up = read(at)
            if up is None:
                if at == pid:
                    return None
                break
            chain.append(up)
            at = up
        else:
            return chain
    return chain


def to_the_top(parents):
    """Whether a process's parents (see parents_of) were read all the way: the last one
    is pid 1, or 0 (the parent of what the system itself started). A chain that ends
    elsewhere was cut at its limit, or a parent was gone at both looks: what is above
    is not known, and nobody may conclude that something is not among the parents."""
    return not parents or parents[-1] <= 1


def is_stopped(pid):
    """Whether that process was stopped (kill -STOP, a debugger): it lives, and runs
    nothing until it is continued."""
    stat = stat_of(pid)
    if stat or os.path.exists("/proc/self/stat"):
        return bool(stat) and stat[0] in (b"T", b"t")
    try:
        return subprocess.run(["ps", "-o", "state=", "-p", str(pid)], capture_output=True, timeout=5).stdout.strip()[:1] == b"T"
    except Exception:
        return False


def is_daemon(pid, slot):
    """Whether that process is this slot's daemon. After a reboot a pid file's number can
    belong to anything: nothing is told to stop on the word of a stale file. (Where
    nobody can be asked the file is believed, as before.)"""
    words = arguments_of(pid, unknown=("serve", slot))
    return "serve" in words and slot in words


def slot_locked(slot):
    """Whether a daemon holds the slot: it keeps a lock on it for its whole life. Asked
    with a shared lock (as tail.py asks), so that two who ask at once do not take each
    other for a daemon. None holds a slot whose folder is a link (see no_link), and
    the asking makes no lock file in the folder it names, nor through a link under
    the lock's own name."""
    if linked("slots", slot):
        return False
    try:
        with opened_own(os.path.join(slot_dir(slot), "lock"), "a") as f:
            try:
                fcntl.flock(f, fcntl.LOCK_SH | fcntl.LOCK_NB)
                fcntl.flock(f, fcntl.LOCK_UN)
                return False
            except OSError:
                return True
    except OSError:
        return False


def daemon_pid(slot):
    try:
        with opened_read(os.path.join(slot_dir(slot), "pid"), "r") as f:
            pid = int(f.read().strip())
    except Exception:
        return None
    if not alive(pid):
        return None
    # A daemon of this build holds the lock; one from before it is known by what it runs.
    return pid if slot_locked(slot) or is_daemon(pid, slot) else None


def talk(slot, cmd, timeout=130):
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    try:
        s.settimeout(timeout)
        s.connect(os.path.join(slot_dir(slot), "sock"))
        s.sendall((json.dumps(cmd) + "\n").encode("utf-8"))
        buf = b""
        while not buf.endswith(b"\n"):
            chunk = s.recv(65536)
            if not chunk:
                break
            buf += chunk
    finally:
        s.close()  # also when there was no daemon to connect to, or no answer in time
    return json.loads(buf.decode("utf-8")) if buf else {"ok": False, "error": "no answer"}


class Silent(Exception):
    """A daemon gave no answer: no socket to connect to, no word in time, a word that
    cannot be read."""


def heard(slot, cmd, timeout):
    """A daemon's answer to one command (see talk), or `Silent` where none came. Only
    that is taken for no answer: a mistake in what is done with an answer is none, and
    no daemon is told to end for it."""
    try:
        return talk(slot, cmd, timeout=timeout)
    except Exception as e:
        raise Silent(str(e)) from None


HANDED_WAIT_S = 3.0  # a daemon that is just ending is waited for this long by `handed`


def cmd_handed(slot):
    """A terminal took a conversation whose daemon was gone already (no log line can say
    so): the slot's state file says it, as after a daemon's own hand-over. A daemon that
    lives says itself where its conversation is: its file is left alone. One that is
    ending still holds the slot and writes that file last: waited for briefly, and when
    it takes longer the answer says `busy`, so that the pane can ask again."""
    path = os.path.join(slot_dir(slot), "meta.json")
    if linked("slots", slot):
        # (No state file of my-claude's: what stands under its name there is not written again.)
        print(as_json({"ok": False}))
        return
    deadline = time.time() + HANDED_WAIT_S
    while slot_locked(slot):
        if not (read_json(path) or {}).get("stopping"):
            print(as_json({"ok": False}))
            return
        if time.time() >= deadline:
            print(as_json({"ok": False, "busy": True}))
            return
        time.sleep(0.05)
    meta = read_json(path)
    if meta:
        write_json(path, dict(meta, handed_off="terminal"))
    print(as_json({"ok": bool(meta)}))


def parse_flags(argv):
    args = {}
    rest = []
    i = 0
    while i < len(argv):
        a = argv[i]
        if a.startswith("--"):
            key = a[2:].replace("-", "_")
            if i + 1 < len(argv) and not argv[i + 1].startswith("--"):
                args[key] = argv[i + 1]
                i += 2
            else:
                args[key] = True
                i += 1
        else:
            rest.append(a)
            i += 1
    return args, rest


STATE_READ = 1 << 20
QUIET_S = 120  # a log not written for this long: its daemon is at no work that shows


def wrote_lately(slot, within=QUIET_S):
    """Whether the slot's log grew in the last while. A daemon that hangs writes nothing;
    one that only takes long to answer goes on writing."""
    try:
        return time.time() - os.path.getmtime(os.path.join(slot_dir(slot), "events.jsonl")) < within
    except OSError:
        return False


def last_state_said(slot):
    """Claude Code's own last word of its state in the slot's log (`idle`, `running`,
    `requires_action`), since it was last started; nothing when it has said none. A daemon
    of an older build says idle from a turn's `result` on, through every turn that waited
    behind it: Claude Code says idle when the last of them has ended. Read from the end,
    as far back as it takes: a turn's output can be many times one read."""
    try:
        f = opened_read(os.path.join(slot_dir(slot), "events.jsonl"))
    except OSError:
        return None
    with f:
        for raw in lines_back(f, STATE_READ):
            if b"session_state_changed" not in raw and b'"spawn"' not in raw:
                continue
            try:
                e = json.loads(raw.decode("utf-8", "replace"))
            except ValueError:
                continue
            said = e.get("d") if isinstance(e, dict) else None
            if not isinstance(said, dict):
                continue
            if e.get("k") == "b" and said.get("type") == "spawn":
                return None
            if e.get("k") == "c" and said.get("type") == "system" and said.get("subtype") == "session_state_changed":
                return said.get("state")
    return None


def given_in(args):
    """The options a pane was opened with, as it hands them to a command (`--opts`)."""
    return json.loads(base64.b64decode(args["opts"]).decode("utf-8")) if args.get("opts") else {}


def own_program(opts, given):
    """`opts` as read from a slot's state file, with the environment the pane that
    asks gives, or none: then the shell's and the daemon's own say it. The slot's file
    is written by whoever can write in the state folder, and an environment decides
    what runs: the program started as Claude Code (`MY_CLAUDE_BIN`, `PATH`), the shell
    of a "!" line (`SHELL`), code loaded into every child (`LD_PRELOAD`, `BASH_ENV`,
    `NODE_OPTIONS`), which settings, hooks and trusted folders count
    (`CLAUDE_CONFIG_DIR`, `HOME`), where the conversation is sent
    (`ANTHROPIC_BASE_URL`). None of it is the conversation's own: the daemon never
    writes it, it is how the pane was opened. (What else the file keeps for a
    conversation that has begun stays the conversation's: its folder, its mode, its
    other arguments.)"""
    asked = given.get("env") if isinstance(given.get("env"), dict) else None
    rest = {name: value for name, value in opts.items() if name != "env"}
    return dict(rest, env=dict(asked)) if asked else rest


def start_opts(old, given):
    """The options a start in a slot is given: what the slot's state file keeps (`old`)
    and what the pane that asks was opened with (`given`). The one rule for whoever
    starts Claude Code on the conversation of a slot that has no daemon: `ensure`, for
    the next daemon, and the pane's /terminal (see started_with)."""
    kept = old.get("opts") if isinstance(old.get("opts"), dict) else {}
    # The options a pane was opened with are where a slot starts; what was chosen in the
    # pane since (mode, model) is kept in meta and outlives them.
    opts = dict(kept, **given) if not old.get("session_id") else dict(given, **kept)
    # A pane's "start in a worktree" is for its first conversation only: not again for a
    # slot that has one, or that already moved into its worktree.
    if old.get("session_id") or kept.get("moved"):
        opts.pop("worktree", None)
    # "Bypass permissions" chosen in a pane lasts while its daemon does. Kept in the slot it
    # would come back by itself days later; a pane whose props ask for it still gets it.
    # In its place stands the mode the pane was opened with, where it names one: dropped
    # with the bypass, a pane opened with plan started in Claude Code's default mode.
    if kept.get("mode") == "bypassPermissions" and given.get("mode") != "bypassPermissions":
        opts.pop("mode", None)
        if given.get("mode"):
            opts["mode"] = given["mode"]
    return own_program(opts, given)


def started_with(meta, alive, given, slot=None):
    """What Claude Code is started with in a slot now, for whoever goes on with its
    conversation somewhere else (the pane's /terminal; `status` says it as `start`): a
    daemon that lives says its own options (a mode chosen in it holds while it lives);
    for a slot with none, what the next daemon would be given. The pane read the kept
    options itself, and a conversation that slept went on in a terminal in the
    "bypass permissions" chosen days before.

    Without a cut that no longer holds (`slot`: whose conversation's file is looked
    at; given only where the asking is for the cut, `status --cut`, which is the pane's
    /terminal: the file is read back from its end to the cut's entry, 0.6 s on one of
    58 MB, and `status` is asked at every opening and twice a minute by a pane whose
    conversation sleeps): the next start takes such a cut out and picks the
    conversation up whole (see
    Daemon.cut_undone), which is what a terminal does. Said with it, /terminal was
    refused after a "!" line behind "Go back", for a cut that was no longer one. (Where
    the file is not found nothing is known of it, and the cut is said as it is kept.)"""
    meta = meta if isinstance(meta, dict) else {}
    opts = own_program(meta["opts"], given) if alive and isinstance(meta.get("opts"), dict) else start_opts(meta, given)
    cut = Cut.kept(opts)
    if cut.at and slot:
        path = find_transcript(meta.get("session_id"), opts.get("cwd") or meta.get("cwd"), slot_env(slot))
        if path and cut.fails(path):
            opts = dict(opts)
            Cut.keep(opts, at=None, end=UNMARKED)
    return opts


def for_terminal(start):
    """What a terminal's Claude Code is given beside what a start is (started_with):
    the daemon's denial, as the daemon's own Claude Code has it (see with_denial).
    Without it, under "accept edits" in a folder above the state folder, an Edit of a
    slot's `meta.json` passed there with no card. Where the conversation names
    settings of its own, a terminal can be given no layer (`unruled`): the pane says so."""
    args, later = with_denial(start.get("args") or [])
    return {"args": args, "unruled": later}


def ends_for(slot, pid):
    """What the slot's daemon said in its state file of its own end, or None while it
    says none: a daemon writes that it is ending before it answers whoever told it to
    (see `stop`), and that it ends for another to take its place (`replaced`). Of that
    process and no other: a daemon that has just started may stand over the file the
    one before left."""
    left = read_json(os.path.join(slot_dir(slot), "meta.json"), {}) or {}
    return left if left.get("stopping") and left.get("pid") == pid else None


# A daemon that is ending is waited for this long. It ends Claude Code first: a turn's end
# (TURN_END_S), its leaving and the two signals behind that (LEAVE_S, 2, 2), its last words
# (LAST_WORDS_S), and then its own last steps (among them the moment a "!" command that
# does not leave at a word is given, SHELL_ENDS_S, and the one such a command has to write
# how it ended, SHELL_SAYS_S: see Daemon.end_shells). Ten seconds
# were less than that: a Claude Code whose SessionEnd hooks take a while was enough.
ENDS_S = 20.0


def daemon_ended(slot, within=ENDS_S):
    """Waits for the slot's daemon to end (`within` seconds: ENDS_S, where `ensure` has
    that long left), and says whether it has. One that has not still holds the slot:
    nothing can be started beside it."""
    for _ in range(max(1, int(within * 10))):
        if not daemon_pid(slot):
            return True
        time.sleep(0.1)
    return False


WITHIN_S = 60.0  # what one `ensure` may take in all, where its caller does not say (`--within`)
SPARE_S = 5.0  # …of which this much is not waited: python starts, and the answer travels back
ASKED_S = 10.0  # a daemon has this long to answer a question, and to say that it stops
ASKED_LONGER_S = 30.0  # …and up to this long when it is asked once more, before it is taken for hung


class Waits:
    """The time one `ensure` has for all its waits: what its caller gives the whole call
    (`--within`: the pane says `ENSURE_MS` and waits `ENSURE_WAY_MS` longer itself, for
    the way there and back: transport.js), less the spare. Every wait is taken out of it, so whichever way `ensure` goes it has answered
    before its caller stops waiting. (Each wait had a length written where it stood, and
    the pane's sixty seconds were written in the pane: on the hung branch they added up
    to those sixty, the answer never arrived, and every try told the daemon to end again
    and waited a minute; shortened by ten, they still did where a daemon answered and
    then went silent at the word to stop.)"""

    def __init__(self, args):
        try:
            within = float(args.get("within") or WITHIN_S)
        except (TypeError, ValueError):
            within = WITHIN_S
        self.left = max(0.0, within - SPARE_S)

    def take(self, most, least=0.0, keep=0.0):
        """The seconds one wait gets: `most`, or what is left once `keep` is set aside
        for a wait that must follow, and never under `least`: a daemon's time to answer
        is not cut short for a caller in a hurry (it would be taken for hung, and told
        to end with its turn)."""
        took = max(least, min(most, self.left - keep))
        self.left = max(0.0, self.left - took)
        return took


def cmd_ensure(slot, args):
    d = slot_dir(slot)
    # Said here, to the pane, which shows it as the reason, and before anything is
    # made or started (`--spawn` too): see no_link.
    if no_link(slot):
        print(as_json({"error": no_link(slot)}))
        return
    # Nor for a conversation named by what is no conversation's id (see session_named):
    # said the same way, before a daemon that runs is told anything.
    if args.get("resume") and not session_named(args["resume"]):
        print(as_json({"error": "%s is not a conversation's id: nothing was started" % str(args["resume"])[:80]}))
        return
    os.makedirs(d, exist_ok=True)
    waits = Waits(args)
    pid = daemon_pid(slot)
    if not pid and slot_locked(slot):
        # A daemon is starting right now (it holds the slot, its pid is not written yet).
        print(as_json({"started": False, "starting": True, "meta": read_json(os.path.join(d, "meta.json"), {}) or {}}))
        return
    # A daemon on its way out: there is nothing to say of it that holds a moment later.
    # `ensure` has no lock of its own, and two ask at once (two panes of a slot, a
    # pane's second asking): one has the daemon end for this build's and says how to
    # start that; the other met the daemon as it went and answered of it (nothing
    # started: it rests, it gives no answer), and its pane read a log that had ended
    # and showed the conversation asleep. So its end is waited for, and then: where
    # it ends for another, or the person asks for Claude Code, how to start the next,
    # as the first says it (the two starts are one: by the terminal's name, and by the
    # slot a daemon holds); where it was put to sleep, nothing, and that it is gone.
    # One that is still there after all that time is said to be ending (`ending`), and
    # no start is answered: the pane's start then found the terminal's name taken by a
    # daemon that lives, took that for the start it had asked for, and was left with a
    # conversation asleep once the daemon had gone. (A message sent meanwhile is told
    # to come again, and its pane waits for the end itself.)
    left = ends_for(slot, pid) if pid else None
    if left:
        gone = daemon_ended(slot, waits.take(ENDS_S))
        if not (left.get("replaced") or args.get("wake")):
            print(as_json({"started": False, "gone": True}))
            return
        if not gone:
            print(as_json({"started": False, "ending": True, "meta": left}))
            return
        pid = None
    # `--replace`: asked only to have the daemon of an older build replaced, as the pane's
    # clock asks once the conversation rests. Where no daemon lives there is nothing to
    # replace, and nothing is started: asked plainly, the clock woke a conversation that
    # slept, and started Claude Code beside the terminal one had gone on in.
    replace = bool(args.get("replace"))
    if replace and not pid and not left:
        print(as_json({"started": False, "gone": True}))
        return
    # No daemon, and the last one said in the slot's state that it was ending, by itself
    # (put to sleep, stopped, gone for a terminal): the same answer as to whoever met it
    # on its way out, above. Asked plainly a start was answered here, and of a pane's
    # two askings the second came here while the first still waited for that daemon's
    # end: the pane takes a start from either, and Claude Code was started on a
    # conversation that had just been put to sleep. The person's own word starts it
    # (`--wake`), and so does whoever follows a daemon that ended for another
    # (`replaced`). Only of a slot the pane itself leaves asleep when it opens
    # (transport.js `sleeps`): one that has a conversation and its log, or whose
    # conversation went to a terminal. A slot with no conversation yet is started.
    if not pid and not left and not (args.get("wake") or args.get("spawn")):
        last = read_json(os.path.join(d, "meta.json"), {}) or {}
        asleep = (last.get("session_id") and os.path.exists(os.path.join(d, "events.jsonl"))) or last.get("handed_off") == "terminal"
        if last.get("stopping") and not last.get("replaced") and asleep:
            print(as_json({"started": False, "gone": True}))
            return
    if pid:
        try:
            reply = heard(slot, {"op": "status"}, waits.take(ASKED_S, ASKED_S))
            meta = reply.get("meta") or {}
            stale = meta.get("file") != os.path.abspath(__file__)
            # Background commands, watches and schedules end with the process, and so
            # does a "!" command of the person, with what it left running (`!server &`):
            # a daemon that holds any is not replaced under them.
            held = holds(meta)
            # An older daemon's "idle" is not believed against Claude Code's own word: it
            # said so through a turn that waited behind another, and that turn would be cut.
            if stale and not held and meta.get("state") == "idle" and last_state_said(slot) not in (None, "idle"):
                held = ["turn"]
            if not stale:
                print(as_json({"started": False, "meta": meta, "stale": stale}))
                return
            if held:
                # (`holds`: for the pane to say what keeps it on the older build.)
                print(as_json({"started": False, "meta": meta, "stale": stale, "holds": held}))
                return
            # One whose Claude Code does not run (it left, or the conversation is held
            # elsewhere) stays as it is: the daemon that replaces it starts Claude
            # Code, where none ran. For the clock, and for a pane that only opens or
            # connects again (asked plainly: after every install each pane does, and
            # nobody asked for Claude Code). The person's own word starts it (`--wake`:
            # a message, the button under a conversation that does not run).
            if not args.get("wake") and meta.get("state") in ("exited", "stopped"):
                print(as_json({"started": False, "meta": meta, "stale": stale, "asleep": True}))
                return
            # A newer bridge file replaces a resting daemon; the session is picked up again.
            # Told to stop if it still rests: what came since the look (a message, a
            # question, a "!" command) the daemon sees under its own lock, and stays. So
            # does one that refuses whoever asks. (A daemon from before it knew the word
            # stops all the same.)
            told = heard(slot, {"op": "stop", "resting": True}, waits.take(ASKED_S, ASKED_S))
            if not told.get("ok") and daemon_pid(slot):
                # (How it stands now, where it says: what came since the look holds it.)
                meta = told.get("meta") or meta
                print(as_json({"started": False, "meta": meta, "stale": stale, "holds": holds(meta) if isinstance(meta, dict) else []}))
                return
            if not daemon_ended(slot, waits.take(ENDS_S)):
                print(as_json({"started": False, "ending": True, "meta": told.get("meta") or meta}))
                return
        except Silent:
            # The number in the pid file may be another process's by now, believed only
            # because the slot is held: by a daemon that is starting and has not written
            # its own yet (it reads the log of the one before first). Nothing is said of
            # that process, and it is not told to end: the slot's daemon is starting.
            if not is_daemon(pid, slot):
                print(as_json({"started": False, "starting": True, "meta": read_json(os.path.join(d, "meta.json"), {}) or {}}))
                return
            # No answer: taken for hung and told to end, so that another can be started.
            # Not one that was stopped: it is as it was once it is continued, and the
            # signal would wait for that moment and end it then, with whatever Claude
            # was doing. Nothing can be started beside it meanwhile: it holds the slot.
            if is_stopped(pid):
                print(as_json({"started": False, "frozen": True, "meta": read_json(os.path.join(d, "meta.json"), {}) or {}}))
                return
            # (Not for the clock: whether it rests is not known, and whoever opens the
            # pane or sends a message asks plainly.)
            left = read_json(os.path.join(d, "meta.json"), {}) or {}
            if replace:
                print(as_json({"started": False, "silent": True, "meta": left}))
                return
            # Nor is no answer the same as hung: on a loaded machine a daemon in the
            # middle of a turn can take longer than the question waits, and told to end
            # it takes the turn with it (one was, on 2026-11-19: a pane that connected
            # again asked, ten seconds passed, and the command Claude Code was running
            # for the person was gone). One that is at a turn, holds something, or
            # wrote its log a moment ago is left as it is: the pane reads on, and the
            # person has Stop and /restart. The rest is asked once more, for longer.
            # (A slot with no state file says nothing of itself: by its log alone.)
            at_work = (bool(left) and not rests(left)) or wrote_lately(slot)
            if not at_work:
                try:
                    # (For as long as the caller's time allows with the wait for its
                    # end below still to come, see `Waits`: twenty-five seconds of the
                    # pane's sixty where the first question went unanswered.)
                    heard(slot, {"op": "status"}, waits.take(ASKED_LONGER_S, ASKED_S, keep=ENDS_S))
                    at_work = True
                except Silent:
                    pass
            if at_work:
                print(as_json({"started": False, "silent": True, "meta": left}))
                return
            try:
                os.kill(pid, signal.SIGTERM)
            except Exception:
                pass
            # Its end is waited for, as any daemon's that was told to end: half a second
            # later the next one's start was answered whether it had gone or not, and
            # one still there holds the slot (see `ending`, above).
            if not daemon_ended(slot, waits.take(ENDS_S)):
                print(as_json({"started": False, "ending": True, "meta": left}))
                return
    old = read_json(os.path.join(d, "meta.json"), {}) or {}
    kept = old.get("opts") if isinstance(old.get("opts"), dict) else {}
    opts = start_opts(old, given_in(args))
    cwd = args.get("cwd") or opts.get("cwd") or old.get("cwd") or os.path.expanduser("~")
    # A conversation moved with /cd lives in its new folder, wherever its pane was opened.
    if kept.get("moved") and kept.get("cwd") and os.path.isdir(kept["cwd"]):
        cwd = kept["cwd"]
    cwd = os.path.abspath(os.path.expanduser(cwd))
    if not os.path.isdir(cwd):
        print(as_json({"error": "no such folder: %s" % cwd}))
        return
    opts["cwd"] = cwd
    # A slot that ran before picks its session up again, unless told otherwise. The
    # conversation a pane's props name (--resume) is where its slot begins, once: after
    # /clear or /resume the slot has another, or none yet, and a pane that opens again
    # with the same props must not throw it back. `resume_prop` is the mark that the
    # props' conversation was taken.
    if args.get("fresh"):
        opts.pop("resume", None)
    elif old.get("session_id"):
        opts["resume"] = old["session_id"]
    elif args.get("resume") and kept.get("resume_prop") != args["resume"]:
        opts["resume"] = args["resume"]
    if args.get("resume"):
        opts["resume_prop"] = args["resume"]
    # `--hold`: the daemon is started for a command that follows at once and starts
    # Claude Code itself, on another conversation or on this one cut (/resume, /fork,
    # "Go back" of a conversation that sleeps): it leaves the start to that command
    # (see Daemon.held). The word is for that one daemon, and is kept nowhere.
    opts.pop("hold", None)
    if args.get("hold"):
        opts["hold"] = True
    if not args.get("spawn"):
        # The caller starts it as an hc terminal: a process started from a remote exec is
        # ended with it, and a terminal is what herdr-core keeps alive.
        packed = base64.b64encode(json.dumps(opts).encode("utf-8")).decode("ascii")
        print(as_json({"start": {"argv": [sys.executable or "python3"] + started_by(os.path.abspath(__file__)) + ["serve", slot, "--opts", packed]},
                          "cwd": cwd, "name": "mc-" + slot}))
        return
    pid = os.fork()
    if pid == 0:
        os.setsid()
        if os.fork() != 0:
            os._exit(0)
        log = own_fd(os.path.join(d, "bridge.log"), "a")
        null = os.open(os.devnull, os.O_RDONLY)
        os.dup2(null, 0)
        os.dup2(log, 1)
        os.dup2(log, 2)
        try:
            Daemon(slot, opts).run()
        except Exception:
            import traceback
            traceback.print_exc()
        os._exit(0)
    os.waitpid(pid, 0)
    meta = None
    for _ in range(100):
        if daemon_pid(slot) and os.path.exists(os.path.join(d, "sock")):
            try:
                meta = talk(slot, {"op": "status"}, timeout=5).get("meta")
                break
            except Exception:
                pass
        time.sleep(0.05)
    print(as_json({"started": True, "meta": meta}))


def main():
    argv = sys.argv[1:]
    if not argv:
        print(__doc__)
        return 2
    cmd = argv[0]
    args, rest = parse_flags(argv[1:])
    if cmd == "version":
        print(as_json({"version": VERSION, "python": sys.version.split()[0], "claude": find_claude()}))
    elif cmd == "ensure":
        cmd_ensure(rest[0], args)
    elif cmd in ("tail", "send"):
        # The pane runs tail.py's and send.py's source directly (python -c): this file is
        # too long to compile on every poll and every message. This branch is for a person
        # at a shell, and runs the same two files: there is one reader and one sender.
        # Not from the pane's copy of this file (see CHECKED): that one is held against
        # its name before it runs, and what stands beside it under these two names is
        # held against nothing. The pane never asks this of it.
        if PLACED_FILE.fullmatch(os.path.basename(__file__)):
            print(as_json({"error": "%s is not run from the pane's copy of the helper: run bridge.py %s from my-claude's own folder" % (cmd, cmd)}))
            return 2
        beside = os.path.join(os.path.dirname(os.path.abspath(__file__)), cmd + ".py")
        os.execv(sys.executable, [sys.executable, "-I", "-S", beside] + argv[1:])
    elif cmd == "status":
        # Alive from the moment a daemon holds the slot, before it has written its pid.
        pid = daemon_pid(rest[0]) or slot_locked(rest[0])
        meta = read_json(os.path.join(slot_dir(rest[0]), "meta.json"))
        said = {"alive": bool(pid), "meta": meta, "log": os.path.exists(os.path.join(slot_dir(rest[0]), "events.jsonl")),
                "start": started_with(meta, bool(pid), given_in(args), rest[0] if args.get("cut") else None)}
        if args.get("cut"):
            # (Asked for a terminal, as the cut is: the pane's /terminal.)
            said["terminal"] = dict(for_terminal(said["start"]), drop_env=markers_in(os.environ))
        print(as_json(said))
    elif cmd == "handed":
        cmd_handed(rest[0])
    elif cmd == "stop":
        try:
            print(as_json(talk(rest[0], {"op": "stop"}, timeout=10)))
        except Exception as e:
            print(as_json({"ok": False, "error": str(e)}))
    elif cmd == "list":
        out = []
        root = os.path.join(STATE, "slots")
        try:
            for name in sorted(filter(slot_named, os.listdir(root))):
                meta = read_json(os.path.join(root, name, "meta.json")) or {}
                out.append({"slot": name, "alive": bool(daemon_pid(name)), "cwd": meta.get("cwd"), "state": meta.get("state"),
                            "session_id": meta.get("session_id"), "title": meta.get("title")})
        except OSError:
            pass
        print(as_json({"slots": out}))
    elif cmd == "sessions":
        cmd_sessions(args)
    elif cmd == "prompts":
        cmd_prompts(args)
    elif cmd == "files":
        cmd_files(args)
    elif cmd == "dirs":
        cmd_dirs(args)
    elif cmd == "plugins":
        cmd_plugins(args)
    elif cmd == "notes":
        cmd_notes(args)
    elif cmd == "stats":
        cmd_stats(args)
    elif cmd == "todos":
        cmd_todos(args)
    elif cmd == "steps":
        cmd_steps(args)
    elif cmd == "serve":
        opts = given_in(args)
        opts.setdefault("cwd", os.getcwd())
        Daemon(rest[0], opts).run()
    else:
        print(as_json({"error": "unknown command %s" % cmd}))
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
