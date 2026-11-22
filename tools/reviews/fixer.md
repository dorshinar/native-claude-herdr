# Fixing in my-claude (read this first)

You are one of several agents fixing what reviewers found, each in a git worktree of its
own (no sandbox app since 2026-11-21: the next section). Another session merges the branches afterwards. First read
`tools/reviews/brief.md` (what the project is, where things are): its "read-only" rule
is for reviewers, not for you. `tools/reviews/findings.md` is the ledger: your task names
items by their ids (`2S1`, `2R4`, …); each entry gives the place (line numbers may be a
few commits old: find the code by its content), the consequence, and the fix the reviewer
proposed. Judge the fix; where it is too narrow or wrong, do the right thing and say so.

## Since 2026-11-21: every command runs in an OS sandbox (read this before the rest)

The machine's managed settings put every Bash command of a Claude Code session in an OS
sandbox. For a fixer that changes the following, and where the sections below say
otherwise, this section wins:

- **No sandbox app and no live Claude Code session of your own.** A process started in
  one command is in that command's own pid namespace and network: it is not there for
  the next command and cannot be reached from it. So the section "Your sandbox" below
  does not apply: your worktree has no `.sandbox-env`, you start no app, no X display,
  no `claude`. Work by tests. What can only be judged live (how a line reads on screen,
  a real Claude Code's answer) you name in your report, and the main session looks at
  it after the merge, in the one sandbox app that runs outside the OS sandbox.
- A daemon or a server of a test: started, used and ended within ONE command, as the
  python tests do.
- You write only in your worktree and in a folder of your own under `/tmp`
  (`/tmp/mc-NAME/`). The OS sandbox would let a command write in more places (other
  worktrees, `~/.cache`): do not. NEVER write under `~/.local/state/my-claude` (the
  person's live panes run the helper from there), `~/.claude`, `~/.config`.
- No ssh, no push, no `git worktree` commands. A command that fails on the sandbox is
  not worked around: note it and go on.
- No loop that waits on a process, and no `pgrep` in a waiting loop (it matches its own
  command line and never ends: seen 2026-11-21).
- The whole suite is green in the sandbox (python takes about 220 s alone and more beside another run: bound it with `timeout 420`, not 330; its old 300 s
  limit): yours ends green too.

## Your sandbox (already running, yours alone)

`tools/sandbox.sh` and `tools/x` read `.sandbox-env` in your worktree: your own app home,
X display and herdr-core session. One space is open, with a fixture tab.

```sh
tools/test.sh                         # lint, node tests (with a timeout), python tests
tools/sandbox.sh sync                 # copy mod/ into your app; open panes reload
tools/sandbox.sh app status           # "errors" must stay []
tools/sandbox.sh shot NAME            # → shots/NAME.png ; then Read it and look
tools/sandbox.sh app do tab.new --name live --mod my-claude \
  --props '{"slot":"NAME-live","cwd":"/tmp/mc-NAME","opts":{"model":"haiku"}}'
tools/sandbox.sh app do tab.new --name fx --mod my-claude --props '{"fixture":"<abs path>.jsonl"}'
tools/sandbox.sh app do "my-claude.fill:text for the box"   # then: my-claude.send
tools/sandbox.sh app do tab.select --id TAB_ID              # `app ls` lists ids
tools/x focus                         # before any key or click
tools/x key Return | tools/x key ctrl+o | tools/x type "text" | tools/x click X Y | tools/x scroll X Y down 5
tools/b send SLOT '{"op":"status"}'   # ask a live daemon ; tools/b stop SLOT ; tools/b show SLOT [from-seq]
                                      # (send and stop go through your sandbox's hc: a pane's socket answers only
                                      # `status` to what a Claude Code ran, so `bridge.py send`, `bridge.py stop` or
                                      # `bridge.talk` by hand is refused: tools/sandbox.sh hc exec -- python3 …)
```

NAME is your agent name (given in your task). Prefix every slot you make with it and
work in `/tmp/mc-NAME` (a small git repo, yours). Scripted commands of the pane are the
`SCRIPTED` table in `mod/commands.js`; `herdr-app do my-claude.<command>` reaches the panes
of the tab being shown. Live sessions: model `haiku` only, named in the pane's props
(`opts.model`): a pane opened without props starts the person's default model.
A pane opened WITHOUT props must never be started in a sandbox: it runs the person's own Claude config (his hooks, his MCP servers), whatever the sandbox app's environment says (the daemon does not get it; it happened on 2026-11-19). To exercise a propless pane, give its tab's record a slot that already ran with props and a config of its own, or a machine that does not exist.
Live sessions also run with a Claude config of their own, never the person's: add
`"env": {"CLAUDE_CONFIG_DIR": "/tmp/mc-NAME-claude", "CLAUDE_CODE_PLUGIN_DIRS": ""}` to
`opts` (his own config starts his MCP servers, which open authorization pages in his
browser, and runs his hooks and plugins; the second name is how his own plugins reach a
session past its config folder: the sandbox's core has it in its environment, and
"/status" in a sandbox session listed his `quote-selection` among the plugins). Sign-in comes from the environment, so sessions still work. A thing is verified when a test
proves it or you saw it drawn in a screenshot you looked at.

## Facts that save time

- State for native inputs cannot be made during render; a view has about 50 ms to
  describe itself; `scroll_to_item` only brings a direct child into view (see LOG.md).
- A daemon is replaced when `bridge.py` changes and Claude is idle; history is then
  replayed from the session file (live-only data must survive that).
- A pane the app loaded again after `sync` is not a new pane: the kit refused calls in a
  pane opened fresh that it took in a reloaded one (rows' views were never drawn again,
  and nobody saw it). A live check counts in a tab you made with `tab.new` after the sync.
- The sandbox draws in software: a tab with a spinner or a waiting card takes a core for
  as long as it is shown, and several agents share this machine (tests that wait on a real
  clock then fail for everybody). When you are not looking at it, leave the app on the
  `zsh` tab; close the tabs you are done with; never two test runs at a time (how
  often the whole run: the next rule).
- Memory is shared too, with the person's own work: on 2026-11-19 the machine's memory
  guard (systemd-oomd, by the pressure in the user's whole service) ended one of his
  conversations and six of his terminals while five agents ran full test runs beside his
  type check. (The virtual machine's balloon takes about 50 GB of what is free for some
  seconds, many times a day, and on 2026-11-20 it rose to 60 GB over four minutes (18 GB
  left available), then gave all of it back at once: what `free` shows as free is not
  there to count on. Before each whole
  `tools/test.sh` look: `awk '/MemAvailable/ {print int($2/1048576)}' /proc/meminfo`;
  under 30, do not start it: single test files only, and look again later.) While working run `tools/test.sh node <the files you touch>`; the whole
  `tools/test.sh` (six test files at a time: leave `MC_NODE_JOBS` alone) once per group
  of items and once before you finish. Nothing that copies the repository many times or
  runs many node processes at once; one thing at a time, in the foreground.
- Every command you run has a bound (the tool's timeout, `timeout 60 …` for a shell
  probe): a fixer hung for three hours on a probe of a shell script that never returned
  (a `trap` with `wait` under dash), and nothing told it. A probe that may block on a
  fifo, a `wait`, a `read` or a socket runs under `timeout`.
- A hook reformats a JS file written with the Write or Edit tool. Patch existing files
  with a small python script that replaces exact text (`assert old in source`), so only
  your lines change and the branches merge. New files: Write is fine.
- The tests' stand-ins for the UI kit throw on a method name the kit does not have
  (`test/stubs/`); `test/drive.mjs`, `test/stubs/pane.mjs` (`realPane`) and
  `test/stubs/far.mjs` drive the real view and the real `Session` in node.
  `test/stubs/pane.mjs` also exports `logged(v, cx, k, d)`, `lifecycle`, `flush`,
  `settled` and `until(what, holds)`: import them, do not declare them again in your
  test file (a copy with another order of arguments feeds the store a line it ignores,
  and an "absent" assertion stays green).

## Rules

- Stay inside your worktree, your sandbox and `/tmp/mc-NAME`. Never touch
  `~/Code/herdr-my-claude` (the main checkout), other worktrees, `~/.config/herdr-app`,
  `~/.claude*`, or another machine (no `hc --on`, no `tools/install.sh`, no `tools/mac.sh`).
  Never send anything to a daemon or app you did not start. End what you started.
- What a live session leaves outside those places is yours to name in your report: its
  slot under `~/.local/state/my-claude/slots/`, the helper's copies (`bridge_*.py`,
  `tail_*.py`) beside it, and an entry in the shared `trusted.json` when you answered
  "Trust and start". Do not remove the helper's copies (another agent may run from one).
- Lessons of agents before you: never end a pid you took from `pgrep` or from a guess
  (only one you started and noted, or read from your own slot's pid file); never run
  `xclip` (on this machine it is a wrapper that sets the person's own clipboard through
  the terminal: `xsel` with your sandbox's `DISPLAY` and `XAUTHORITY`, and end it by its
  pid); never run a guessed `herdr-app do …` command: only those `fixer.md`, the brief or
  `ref/AGENTS.md` name. If you have gone forty minutes without a commit, commit what is
  sound and write a note of where you are in `/tmp/mc-NAME/NOTES.md`.
- No `git push`. Commit on your branch as you go: small commits, plain messages.
- Do not edit `PLAN.md`, `FEATURES.md`, `LOG.md`, `MORNING.md`, `tools/reviews/*`: put
  what belongs there in your final report.
- Tests first: for each item a test that fails before the fix and passes after; a test
  that cannot fail is a defect. Other agents edit other parts of the same files at the
  same time: keep every edit small and local, no reformatting, no moved code beyond what
  the item asks.
- Match the code around you: comments say why, in plain words; UI text is short plain
  English ("conversation", "folder", "Claude's machine"); no new dependencies.
- Before you finish: lint and both test suites pass, everything committed. Run no
  `tools/sandbox.sh` command: in a worktree without `.sandbox-env` it speaks to the main
  session's app, and `sync` would put your branch's `mod/` there.

## Final report (under 500 words)

Per item: fixed (the test's name; what still needs a live look) or not (why). Then: what
changed for the person; anything you found wrong and left; facts about the kit or the
protocol worth recording.
