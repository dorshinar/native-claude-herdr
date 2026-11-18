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
  - `main.js` the pane (wiring, scripted commands, render), `composer.js` + `input.js` the
    text box, `transcript.js` rows, `tools.js` what a tool call's row says (pure),
    `store.js` a pure reducer from logged events to view state, `sheets.js` / `screens.js`
    / `screens-text.js` what covers the transcript, `asks.js` permission and question
    cards, `find.js` / `findbar.js`, `markdown.js`, `highlight.js`, `mermaid*.js`,
    `states.js`, `notes.js`, `ui.js`, `transport.js` (talking to the daemon).
  - `bridge.py` (python3, stdlib only): a daemon per pane on Claude's machine. It spawns
    `claude -p` in stream-json mode, appends every event to an append-only log
    (`~/.local/state/my-claude/slots/<slot>/events.jsonl`), takes commands on a unix socket
    (`handle(cmd)` by `op`), and has one-shot CLI commands the pane runs by remote exec.
    `tail.py` is the tiny long-poll log reader.
- `test/*.mjs`: `node --test test/` (pure parts, driven by `fixtures/*.jsonl`).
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
  You may run `node --test test/`, `python3 -m py_compile mod/bridge.py mod/tail.py`,
  and read-only shell (`grep`, `wc`, `git log/diff/show`).
- Report only what you can point at: file:line, and why it is a problem here, for this
  program, used this way. Mark what you could not confirm as "unverified".
- Do not repeat what the code's own comments or LOG.md already explain as a known limit,
  unless you have a way around it.

## Report format (under 900 words)

A ranked list, most important first. Each item: `file:line`, one sentence saying what is
wrong, the concrete consequence (who is hurt, when), and the smallest change that fixes
it. Then one line: what you looked at and found sound.
