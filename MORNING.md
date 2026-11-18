# For the morning

## What happened

The night run stopped at 16:29 on 2026-11-17, minutes after you left, and resumed at 08:14 on
the 18th when you wrote. So this is one morning of work, not a night's. PLAN.md has the phases,
FEATURES.md the full list with status (74 done, 23 partly, 14 not built), LOG.md every finding.

## How to try it

Installed at `~/Code/dotfiles/herdr-app/mods/my-claude`, linked into
`~/.config/herdr-app/mods/`. Your layout, keys and my-composer are untouched, and nothing
shows until you open a pane with it.

Open a native Claude tab in the selected space (its folder, its machine), from a Mac terminal:

```bash
herdr-app do tab.new --name claude --mod my-claude
```

A key for it, if you want one (keys.json, `global`):

```json
"cmd-shift-j": { "command": "tab.new", "args": { "mod": "my-claude", "name": "claude" } }
```

With explicit props (scripts, a second native pane in the same tab, continuing a session):

```bash
herdr-app do tab.new --name claude --mod my-claude \
  --props '{"slot":"wz-123","cwd":"/path/on/that/machine","machine":"dorshinar-herdr","resume":"<session id>"}'
```

- `slot`: a name of your choice (a-z 0-9 - _, up to 28), one per pane. A pane opened without
  props is known by its tab, so only one prop-less native pane per tab.
- Other props: `opts` (`{"model": "...", "mode": "plan", "effort": "high"}`), `font` (a font
  family for Claude's prose).
- It is an ordinary Claude Code session: `claude --resume <id>` in a terminal continues it,
  `/resume` in the pane lists the folder's sessions (terminal ones too), `/terminal` moves
  the conversation to a terminal beside the pane.
- The daemon behind a pane is an hc terminal on Claude's machine named `mc-<slot>`:
  `hc read mc-<slot>` shows its short log, `hc ls` its status (working / blocked / idle),
  `hc wait mc-<slot>` waits for the turn. It stops itself 30 minutes after the last look
  when Claude is idle; the next message wakes it and resumes the conversation.

In the pane: Enter sends, Shift+Enter new line, Esc stops Claude (or answers a prompt
"no"), Shift+Tab next mode, `/` commands and skills, `@` files, `!` a shell command, ↑ earlier
prompts, Cmd+V or drop for pictures and files, 1 2 3 on a prompt. `/help` lists the rest.

## What was checked, and where

| Area | Linux sandbox (real keys and mouse) | Mac sandbox (by command, background window) |
|---|---|---|
| Streaming, thinking, tools, diffs, markdown, tables | yes | yes, over ssh to the cloudtop |
| Permission, question and plan cards | yes (keys 1 2 3, Enter, Esc) | drawn only |
| `/` list, `@` files, ↑ history, Shift+Tab, Esc stop, queue | yes | no |
| Pictures: attach, upload, Claude reads them | yes | yes, upload over ssh |
| Paste from the clipboard | no clipboard there | yes, from a named pasteboard, not Cmd+V itself |
| Mermaid, figures, alerts, bold and italic | yes | yes |
| Resume sheet, mode / model / effort menus | yes | no |
| Session on the Mac itself (not remote) | n/a | yes |
| Sound and notification when not looking | toast seen | not checked |

Stream smoothness on the real path (Mac pane, Claude on the cloudtop): 106 pieces, median gap
64 ms, 90% under 87 ms.

## Please look at these first

- **Typing and keys on the Mac in your real window.** Everything keyboard-driven was
  exercised on Linux only.
- **Cmd+V of a screenshot**, and dropping a file on the pane.
- **The thumbnail of a pasted picture** in the box: in the background test window it showed
  late (that window only repaints when asked); it should be immediate in a visible one.
- **A long real session** (`/resume` one of yours): the app interrupts a view that takes over
  about 50 ms to draw, so the transcript draws 40 rows and pages older ones. On your Mac the
  numbers may differ; if you ever see "This view could not be re-rendered", tell me.
- `/terminal` (hand the conversation to a terminal) and `/copy`: built, not exercised.

## Known gaps

- Mermaid kinds drawn: flowchart, state, mindmap, sequence, pie, xy chart. Gantt, journey,
  quadrant, kanban, gitGraph, class and ER diagrams show as source.
- Herdr's sidebar does not know a native pane's status. Herdr counts only terminals with
  panes; the pane publishes `shared("my-claude.status")[slot]` so `my-spaces` could read it
  (a change in your mod, not done).
- Not built: rewind / checkpoints, fork, export, the usage and rate-limit screens, MCP
  elicitation forms (a plain card stands in), vim mode, the user status line.
- In your layout the pane frame is my-composer, which draws its head line ("my-claude") in a
  60 px band under the pane.
- Once a pane's reader went silent with no error after other panes were closed. I could not
  reproduce it; a watchdog now restarts a reader that is silent for 24 s (4 s after a send).

## Where things are

- Source and tests: `~/Code/herdr-my-claude` on the cloudtop (`node --test test/`, 27 pass).
  `tools/install.sh` copies `mod/` to the Mac and touches the link so open panes reload.
- Sandbox Herdr on the cloudtop: `tools/sandbox.sh up|shot|sync|down`, keys with `tools/x`.
  It is still running (display :97, core session `mc-sandbox`) with test sessions in
  `/tmp/mc-fx`; `tools/sandbox.sh down` stops it.
- The Mac test window is closed and its core session stopped. `/tmp/herdr-my-claude-test`
  on the Mac is its leftover home, safe to delete.
