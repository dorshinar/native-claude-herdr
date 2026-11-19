# my-claude: a native Claude UI inside Herdr

Goal (from Dor, 2026-11-17 evening): a native UI for Claude Code that runs inside Herdr, feels
smooth over ssh, and supports everything Claude supports. Lives alongside `my-composer`, which
must stay untouched. UI only: Claude Code itself stays the engine.

Working copy: `~/Code/herdr-my-claude` on the cloudtop (this repo, local commits only).
Installed to: `~/Code/dotfiles/herdr-app/mods/my-claude` on dorshinar-mac, symlinked from
`~/.config/herdr-app/mods/my-claude` (same as the other `my-*` mods). Not activated in the live
layout by me: activation is a morning step (see MORNING.md).

## Architecture

```
dorshinar-mac (Herdr app)                      Claude's machine (cloudtop, or the Mac itself)
┌───────────────────────────┐  exec, long-poll  ┌──────────────────────────────────────┐
│ mod my-claude (gpui-kit)  │ ───────────────►  │ bridge.py  (python3, stdlib only)    │
│  store.js   events→state  │  through hc core  │  daemon per pane ("slot")            │
│  transcript.js  rows      │ ◄───────────────  │  runs: claude -p --input-format      │
│  composer   typing local  │   new event bytes │        stream-json --output-format   │
│  asks.js    cards         │                   │        stream-json (host protocol)   │
└───────────────────────────┘                   │  events.jsonl  append-only log       │
                                                │  sock          commands in           │
                                                └──────────────────────────────────────┘
```

- Typing never crosses the wire. Only a finished message does (one `exec`).
- Output streams as token deltas. The mod long-polls `tail.py <slot> <offset>`; the call
  blocks on the remote until there are new bytes, so there is no busy polling.
- The daemon outlives the app and ssh drops. On reconnect the mod reads the log from its offset.
- Sessions are ordinary Claude Code sessions (same transcript files), so `claude --resume <id>`
  in a terminal continues a native session and the native UI can resume a terminal one.
- Protocol reference: `ref/protocol/*.txt` (297 schemas with descriptions, extracted from the
  2.1.326 binary). Recorded real streams: `fixtures/*.jsonl`.

## Files

| File | What |
|---|---|
| `mod/main.js` | the pane: wiring, render |
| `mod/commands.js` | one table: the slash commands the pane answers (`COMMANDS`), the scripted ones for keys and `herdr-app do` (`SCRIPTED`), the names that need a terminal (`TERMINAL_ONLY`) |
| `mod/bridge.py` | daemon on Claude's machine + its commands (ensure, send, sessions, files, prompts) |
| `mod/tail.py`, `mod/send.py` | the log reader and the sender the pane runs all the time (kept tiny: python's start-up is their cost) |
| `mod/transport.js` | bridge install, daemon start through `hc run`, the pool of waiting tails, uploads |
| `mod/store.js` | pure reducer: protocol events → view state |
| `mod/transcript.js` | transcript rows: markdown, code, thinking, tools, diffs, notices |
| `mod/tools.js` | what each tool call says on its row (pure) |
| `mod/rowparts.js` | what each row shows, part by part, and what unfolds it (pure): the transcript draws from it, find reads it |
| `mod/rowviews.js` | each row as a view of its own, drawn again only when its row changed; made and released by a timer after a frame, never inside one |
| `mod/scroll.js` | where the view stands: the window of rows, following the end, the scroll keys (pure; the kit has no scroll position) |
| `mod/format.js` | how numbers, times, paths and text are said (pure) |
| `mod/markdown.js`, `mod/highlight.js` | text segmenting and syntax colours (pure) |
| `mod/mermaid-layout.js`, `mod/mermaid.js` | diagram parsing and layout (pure), native painting |
| `mod/composer.js`, `mod/input.js` | text box, `/` and `@` lists, attachments, history, controls |
| `mod/asks.js` | permission, question, plan approval cards |
| `mod/sheet.js` | the registry of sheets: one way to open, close, draw, size and key what covers the transcript |
| `mod/sheets.js` | what covers the transcript: resume, session, tasks, usage, context, rewind, file, help |
| `mod/screens.js`, `mod/screens-text.js` | sheets for Claude Code's terminal screens (plugins, settings, release notes, activity, …): drawing, and the pure text behind it |
| `mod/find.js`, `mod/findbar.js` | find in the conversation: matching (pure), the bar and going to a row |
| `mod/states.js`, `mod/notes.js` | limits, logins and what a stopped session says (pure), the login card |
| `mod/clipboard.jxa`, `mod/mod.json` | reading a picture from the Mac's clipboard; the mod's manifest |
| `mod/mermaid-scenes.js` | gantt, quadrant, journey, kanban, git graph, timeline (pure); class and ER as graphs |
| `mod/agent.js`, `mod/standin.js` | the pane as one of Herdr's agents: the stand-in terminal and its block in the layout document; the script and the document's shapes (pure) |
| `mod/agentkeys.js`, `mod/agentswitch.js`, `mod/agentlists.js`, `mod/agentabsent.js` | the agent's parts: the keyboard handed over at an agent jump, the on/off switch (`/agent`), the app's lists as the agent reads them, panes that do not run |
| `mod/ui.js`, `mod/verbs.js`, `mod/icons/` | small shared parts |
| `test/store.test.mjs`, `rows.test.mjs`, `screens.test.mjs`, `format.test.mjs`, `input.test.mjs`, `mermaid.test.mjs`, `standin.test.mjs` | the pure modules alone, on `fixtures/` |
| `test/pure.test.mjs`, `find.test.mjs`, `rowparts.test.mjs`, `asks.test.mjs`, `sheet.test.mjs`, `transport.test.mjs`, `ui.test.mjs` | UI modules loaded against stand-ins for the kit |
| `test/pane.test.mjs`, `commands.test.mjs`, `sheets.test.mjs`, `scroll.test.mjs` | the real pane over a scripted far side; each sheet's words are in `test/golden/sheets.json` |
| `test/stubs/`, `test/drive.mjs` | the stand-ins (kit, app, far side, pane); `drive.mjs` plays the app around a real pane |
| `test/dump.mjs`, `test/rows.mjs`, `test/bench.mjs` | by hand: a fixture as the store has it, as its rows read, how long the pure parts take |
| `test/views.test.mjs`, `viewpane.test.mjs`, `viewtell.test.mjs`, `frames.test.mjs`, `pages.test.mjs`, `cardview.test.mjs` | rows as views, what a frame costs, paging in rows and cards |
| `test/agent*.test.mjs`, `test/test_standin_clean.py` | the stand-in agent against a fake core and app |
| `test/test_bridge.py` and the other `test/test_*.py` | python tests: the daemon (real `Daemon` objects over stand-ins for Claude Code), the log reader |
| `tools/test.sh` | everything: lint (`tools/lint.sh`), node tests with a timeout, python tests |
| `tools/reviews/` | the review loop: the reviewers' brief, the lenses, the ledger of findings |
| `tools/sandbox.sh`, `tools/x` | sandbox Herdr on the cloudtop, fake keyboard and mouse |
| `tools/mac.sh`, `tools/install.sh` | sandbox Herdr on the Mac, install next to my-composer |
| `tools/scenario.py`, `tools/b`, `tools/schema.py` | fixture recording, bridge by hand, protocol lookup |

## Phases

Status marks: [ ] todo, [~] in progress, [x] done, [!] blocked (see LOG.md).

- [x] **P0 Probes.** Record protocol fixtures (permission ask, AskUserQuestion, tools, subagent,
      interrupt, slash command, image, resume, plan mode). Bring up sandbox Herdr. Probe the UI
      kit: mod pane props, list vs scroll area, markdown quality, textarea tokens, paint_path.
- [x] **P1 Bridge.** Daemon, event log with coalesced deltas, socket commands, long-poll tail,
      history import on resume, session list, file search, attachments. Tested on the cloudtop.
- [x] **P2 Store.** Reducer + node tests on fixtures.
- [x] **P3 Transcript.** User and assistant messages, streaming markdown, thinking, tool rows,
      working line with the thinking phrases, auto-scroll, turn footer.
- [x] **P4 Composer.** Multiline, send, queue while busy, stop, slash menu, @ files, images and
      files, prompt history, bash mode, mode / model / effort controls.
- [x] **P5 Blocking flows.** Permission card (once / always / deny with feedback), questions,
      plan approval, MCP elicitation.
- [~] **P6 Rich renderers.** Bash, Read, Edit/Write diffs, search tools, web tools, subagents,
      todo and task lists, skills, MCP tools, code blocks, tables, images, mermaid.
- [~] **P7 Sessions.** New, clear, resume picker, fork, rename, compact, context and cost,
      MCP status, model list, rewind.
- [~] **P8 Herdr integration.** Open commands, hand-off terminal ↔ native, notifications and
      sounds, keys, install next to my-composer.
- [~] **P9 Polish.** Performance on long sessions, empty and error states, MORNING.md.

## Rules for myself

- Never test in Dor's live Herdr window. Sandbox only (`tools/sandbox.sh`); see LOG.md.
- `herdr-app check` must pass before a file set is called done.
- If the Mac or the sandbox is unreachable: keep building, add the untested items to MORNING.md.
- Track: tick phases here, feature status in FEATURES.md, findings and decisions in LOG.md.
- Commit to this repo after each working step.

## Next up (in this order)

Read MORNING.md first for the state, LOG.md for the findings that cost time to learn.

**The review loop is the work now** (Dor, 2026-11-18: "run all the reviews again and again
until they are all clean"; subagents may be used to keep the main session's context small).
`tools/reviews/lenses.md` says how a pass goes and what each reviewer looks at;
`tools/reviews/brief.md` is what every reviewer reads first; `tools/reviews/findings.md`
is the ledger of every finding and what was done about it.

Where it stands (2026-11-19): pass 2 (about 95 findings) is fixed and merged. Pass 3 ran
with all eleven lenses (about 110 findings); the daemon, tidy, views, agents and link
fixers are merged, each fix with a test that fails without it. Fixers work in worktrees
and sandboxes of their own (`tools/newagent.sh NAME DISPLAY`, brief in
`tools/reviews/fixer.md`) and are merged into `main` one by one.

1. Still out: `cards3` (cards: 3S2, 3S3, 3S6, 3P5, 3T1, 3X8, 3T3) and `tests2` (the tests
   the mutation table asks for: 3X2–3X13). Merge each, run `tools/test.sh`, look in the
   sandbox in a pane opened fresh (`tab.new`), not one reloaded by `sync`.
2. Then the ledger's open pass-3 items (`grep '^\[ \]' tools/reviews/findings.md`): what
   the fixers left (3K, 3G, 3V, 3M), words and docs (3W), thermo (3H), and what the
   bugs-pane and performance reviewers report.
3. Pass 4: all eleven lenses of `tools/reviews/lenses.md` on the merged code; fix; again,
   until a pass is clean.
4. The Mac: the stand-in was proven there in a second Herdr over the real hop (ledger:
   FOR-DOR-2). The live app still has the build of 2026-11-18. Install with
   `tools/install.sh` when the Mac is reachable (back up the layout documents first, as in
   `~/.cache/my-claude-backups/`), run the python suite there (3L3), then `tools/mac.sh
   down` to close the second window.
5. For Dor, all at once when the loop is done (he asked to keep questions for the end):
   FOR-DOR-1 (a patch to my-composer so no typed letter is lost at an agent jump:
   `tools/my-composer-standin.patch`), FOR-DOR-3 (the my-spaces status patch is doubled by
   the stand-in and can be reverted), and the side effects listed in the ledger ("to tell
   Dor").

Also from Dor's hands on it (2026-11-18): the key `cmd-shift-j` opens a native tab; a pane
starts in the folder of the terminal he was in, in auto mode, on his settings' model;
`my-spaces` shows the pane's status (applied on the Mac on his word). Things only he can
try: Cmd+V of a picture, typing on the Mac itself, the agent keys from his keyboard.

