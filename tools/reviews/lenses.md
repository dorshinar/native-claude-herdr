# The review loop

Dor's standing instruction (2026-11-18): run every review, fix everything found, run them
again, until a pass comes back clean. Reviews run in subagents; so may fixes.

## How one pass goes

1. One subagent per lens below, a few at a time (they only read; the tests lens alone;
   never more than two agents that run sandboxes or whole test runs: the machine is shared
   with Dor's own work and its memory guard ended one of his conversations), each told: "First read
   `tools/reviews/brief.md` in the repo (what the project is, the rules, the report
   format). Your lens: <the lens text>." For a pass after the first, add: "`tools/reviews/
   findings.md` lists what earlier passes found and what was done about each ([x] fixed,
   [-] declined with the reason). Check that the fixes hold and did not break something
   else, then look for what is still wrong. Do not report a declined item again unless you
   have a new argument."
2. Reviewers are read-only: they must not start the app, a daemon or `claude`, nor touch
   `~/.claude` (one agent's probe once wrote to the real settings file).
3. Collect the findings in `tools/reviews/findings.md` (one line each, `[ ]`), fix them
   (tests first for anything a refactor could break), mark `[x]`, or `[-]` with the reason.
4. `tools/test.sh` (lint, node tests with a timeout, python tests), the sandbox
   (`tools/sandbox.sh sync`, look at the thing), then `tools/install.sh`.
5. Next pass. Clean means: no reviewer reports a real defect.

Fixes are made by fixer agents, each in a worktree of its own, by tests alone since
2026-11-21 (their brief is `tools/reviews/fixer.md`, its first section), grouped so that
no two edit the same part of a file, and merged into `main` one at a time. A fix is new
code: the next pass reviews it like any other.

## Lenses

- **bugs-daemon**: correctness of `mod/bridge.py`, `mod/tail.py`, `mod/send.py`, `mod/builtins.py`,
  `mod/transport.js`, `mod/commands.js`, `mod/sheet.js`, `mod/screens.js`,
  `mod/screens-text.js`: anything written or sent the
  person did not ask for, command execution, paths from ids, secrets shown or logged,
  threads and state, what wakes a sleeping conversation or starts a second process.
- **bugs-rows**: `mod/store.js`, `mod/tools.js`, `mod/transcript.js`, `mod/rowparts.js`,
  `mod/rowviews.js`,
  `mod/format.js`, `mod/states.js`, `mod/notes.js`, `mod/markdown.js`, `mod/highlight.js`,
  `mod/mermaid*.js`, `mod/ui.js`, `mod/verbs.js`, `mod/tasks.js`, `mod/workflow.js`: the same conversation arriving live, as a snapshot and as history must
  give the same rows; rows drawn while a tool's input still streams (every `input.*` may be
  missing); notices shown twice or never; maps that only grow; cache keys.
- **bugs-pane**: `mod/main.js`, `mod/keyboard.js`, `mod/scroll.js`, `mod/composer.js`, `mod/boxmarks.js`, `mod/input.js`,
  `mod/find.js`, `mod/findbar.js`, `mod/builtins.js`, `mod/asks.js`, `mod/askwords.js`, `mod/newpane.js`, `mod/sheets.js`, `mod/steps.js`, `mod/kept.js`, `mod/quote.js`, `mod/clipboard.jxa`: redraw loops, rows as retained views
  (`mod/rowviews.js`: a row not drawn again when it should be, a released view mounted, views
  that pile up), the scroll state as a
  whole (stuck away from the end, yanked while reading), find and prompt search, cards and
  keys (can anything but the person's own key approve), drafts lost or sent by mistake,
  acting on the wrong pane, a tab taking another tab's conversation or a new one (what is
  kept across a reload and a restart of the app), the clipboard and the copy key.
- **agent**: `mod/agent.js`, `mod/standin.js`, `mod/agentkeys.js`, `mod/agentswitch.js`,
  `mod/agentlists.js`, `mod/agentabsent.js`, `mod/newpane.js` (a pane made by a split key: it reads the same layout document) and their lines in `main.js`: the pane as
  one of Herdr's agents through a stand-in terminal and a block written into the layout
  document. Can a write damage the person's window or layout (the whole document is
  written; another writer in between; a shape not seen before); stand-ins left behind or
  made twice (two windows, a reload, a restart, a closed tab); the shell script and its
  fifo (quoting, what a title or folder can inject, modes, macOS `/bin/sh`); focus loops
  between the stand-in and the pane; keys taken from the app; what other mods see
  (`terminals()`, `panes()`, `agents()`); cost per tick; remote machines (id prefixes).
- **thermo**: load the skill `frontend-skills:thermo-nuclear-code-quality-review` and apply
  its bar to `mod/` (drop what only fits React or the Wiz monorepo): giant files, god
  objects, chains grown by accretion, scattered state machines, duplication, leftovers. For
  each: the refactor, its risk, how to verify; say which big ones not to do now.
- **security**: threat model is content handled for the person (Claude's text steered by an
  injection, file names, tool and MCP results, plugin metadata, fetched text) and other
  local processes: command execution, files and modes, the socket, secrets, rendering
  untrusted text and links, things written or sent unasked, the permission flow.
- **performance**: long real sessions: work per frame, per event, per key; timers and
  polling; the daemon's threads and file reads; `tail.py` and `send.py` cost per call; size
  limits (10 MB results, 5,000-line diffs).
- **robustness**: ssh drops, the app reloading the mod at any moment, a message whose send
  timed out, two panes on one slot, a conversation also open in a terminal, the daemon
  replaced or killed, Claude Code crashing or hanging, start-up races, what is left behind.
- **protocol**: every request sent and every message read against `ref/protocol/*.txt`
  (`tools/schema.py`), and `/tmp/claude-strings.txt` when it exists: wrong or missing
  fields, units, messages silently dropped, lifecycle rules, capabilities.
- **tests**: what the tests would not catch: weak assertions, untested logic that has
  bitten (see LOG.md), pure logic stuck in UI modules; give the tests to add.
- **words-and-docs**: keys (conflicts, macOS), commands vs `/help`, words on screen, and
  `MORNING.md` / `FEATURES.md` / `PLAN.md` against the code.
