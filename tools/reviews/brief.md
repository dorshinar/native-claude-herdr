# Reviewing my-claude (read this first)

Repo: `/usr/local/google/home/dorshinar/Code/herdr-my-claude` (local scratch repo, branch
`main`). Review the code as it is at HEAD. You are one of several reviewers, each with a
different lens; another session collects the findings and fixes them.

## What it is

A native pane for Claude Code inside the Herdr desktop app. One person uses it, daily, on
his own machines: the pane runs in the app on a Mac, Claude Code runs on a Linux cloudtop
reached over ssh (or on the Mac itself).

- `mod/` is the "mod": plain JavaScript run by the app's embedded runtime, drawing native
  UI with a chained builder API (`div()`, `h_flex()`, `.child()`, `.when(cond, el => …)`,
  `.on_click((e, cx) => …)`, `cx.notify()` redraws, `cx.spawn(async cx => …)`,
  `cx.timer.after/every`). No DOM, no browser, no npm dependencies.
  - `main.js` the pane (wiring, render), `commands.js` the one table of slash commands
    and of scripted commands, `composer.js` + `input.js` the text box (`boxmarks.js`: which of its lines are a message's copy; pure), `scroll.js` the
    scroll state (pure; the kit has no scroll position), `transcript.js` rows,
    `rowparts.js` what each row shows part by part (pure; the drawing and find both read
    it), `rowviews.js` each row as a retained view of its own (`cx.new`: drawn again
    only when its row changed; made and released outside a frame), `tools.js` what a tool call's row says (pure), `store.js` a pure reducer from
    logged events to view state, `sheet.js` the registry of what covers the transcript
    with `sheets.js` / `screens.js` / `screens-text.js` / `steps.js` (an agent's earlier
    steps, by pages) adding to it, `asks.js` permission
    and question cards (`askwords.js`: their words; pure), `tasks.js` + `workflow.js` the rules of background work and of a
    workflow's rows (pure), `newpane.js` a pane made by a split key (found in the layout
    document, replaced by one with a conversation of its own), `find.js` / `findbar.js`, `format.js` every formatter,
    `markdown.js`, `highlight.js`, `mermaid*.js`, `states.js`, `notes.js`, `ui.js`, `verbs.js`,
    `transport.js` (talking to the daemon: `Session.ask` / `Session.far`), `keyboard.js`
    (where the keyboard is, for one pane: the one place every key rule asks), `quote.js`
    (quote into the box), `kept.js` (what outlives a pane: which conversation a tab has
    and the person's choices in the app's shared state, the draft, pastes and a message on
    its way one file each; the app's own storage for a mod loses writes, see LOG.md).
  - `agent.js` + `standin.js` (+ `agentkeys.js`, `agentswitch.js`, `agentlists.js`,
    `agentabsent.js`): the pane as one of Herdr's agents. Herdr lists a terminal
    as an agent, and a mod pane is none, so each pane keeps a small stand-in terminal (a
    shell script fed through a fifo) with a zero-size block written into the machine's
    layout document through `hc connect` (`doc.get` / `doc.set`).
  - `bridge.py` (python3, stdlib only): a daemon per pane on Claude's machine. It spawns
    `claude -p` in stream-json mode, appends every event to an append-only log
    (`~/.local/state/my-claude/slots/<slot>/events.jsonl`), takes commands on a unix socket
    (`handle(cmd)` by `op`), and has one-shot CLI commands the pane runs by remote exec.
    `tail.py` is the tiny long-poll log reader, `send.py` the sender of one command to
    the daemon's socket. `clipboard.jxa` reads copied files or a picture from the Mac's
    clipboard.
- `tools/test.sh` runs everything (lint, node tests with a time limit, python tests).
  `test/*.mjs`: `tools/test.sh node <files>` (never bare `node --test test/`: a process
  per core on a shared machine; pure parts and the real view driven in node against
  stand-ins in `test/stubs/`, with `fixtures/*.jsonl`); `test/test_bridge.py`:
  `python3 -m unittest discover -s test -p 'test_*.py'`; `tools/lint.sh` (names that do
  not exist, unused imports).
- `PLAN.md`: architecture and file table. `LOG.md`: every finding about the UI kit's
  limits and Claude Code's host protocol (read the parts that touch your lens before
  calling something a defect: several odd-looking mechanisms are there because the kit
  has no scroll position, cannot create input state during render, gives a view about
  50 ms to describe itself, and so on). `FEATURES.md`: what exists. `ref/AGENTS.md`,
  `ref/gpui-kit.d.ts`, `ref/herdr.d.ts`: the mod API. `ref/protocol/*.txt` and
  `tools/schema.py <name>`: the protocol's schemas. These reference files are large:
  grep them, do not read them whole.

## Rules

- Read-only. Do not edit, commit, or create files in the repo. Do not start the app, a
  sandbox, a daemon or `claude`; do not send anything to a running daemon or socket; do
  not touch `~/.claude`, `~/.config`, or anything on another machine; no network.
  You may run the tests and the lint above, `python3 -m py_compile mod/*.py`, small
  node or python one-liners that import the pure modules (no files written outside
  `/tmp`), and read-only shell (`grep`, `wc`, `git log/diff/show`).
- Report only what you can point at: file:line, and why it is a problem here, for this
  program, used this way. Mark what you could not confirm as "unverified".
- Do not repeat what the code's own comments or LOG.md already explain as a known limit,
  unless you have a way around it.

## Report format (under 900 words)

A ranked list, most important first. Each item: `file:line`, one sentence saying what is
wrong, the concrete consequence (who is hurt, when), and the smallest change that fixes
it. Then one line: what you looked at and found sound.
