# my-claude: a native Claude UI inside Herdr

Goal (from Dor, 2026-11-17 evening): a native UI for Claude Code that runs inside Herdr, feels
smooth over ssh, and supports everything Claude supports. Lives alongside `my-composer`, which
must stay untouched. UI only: Claude Code itself stays the engine.

Working copy: `~/Code/herdr-my-claude` on the cloudtop (this repo, local commits only).
Installed to: `~/Code/dotfiles/herdr-app/mods/my-claude` on dorshinar-mac, symlinked from
`~/.config/herdr-app/mods/my-claude` (same as the other `my-*` mods). In the live app since
2026-11-19 (MORNING.md says which build and what is merged since).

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
| `mod/commands.js` | one table: the slash commands the pane answers (`COMMANDS`), the scripted ones for keys and `herdr-app do` (`SCRIPTED`), the pane's keys and /help's rows (`KEYS`), the names that need a terminal (`TERMINAL_ONLY`) |
| `mod/keyboard.js` | where the keyboard is, for one pane (box, a field, a card, a sheet, the pane): the one place every key rule asks |
| `mod/kept.js` | what the mod keeps, the one reader and writer: tab records and choices in the app's `shared()`, a pane's draft, pastes and unsent message in files of their own; never `localStorage` (each pane has a stale view of it and writes the whole file) |
| `mod/quote.js` | quote into the box: part of a message once copied (the pane has the system press the copy key when a selection ends; else the person's own copy), a whole message by its icon |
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
| `mod/steps.js` | an agent's earlier steps in "Background work": read by pages from the daemon, drawn like the log's own |
| `mod/screens.js`, `mod/screens-text.js` | sheets for Claude Code's terminal screens (plugins, settings, release notes, activity, …): drawing, and the pure text behind it |
| `mod/find.js`, `mod/findbar.js` | find in the conversation: matching (pure), the bar and going to a row |
| `mod/states.js`, `mod/notes.js` | limits, logins and what a stopped session says (pure), the login card |
| `mod/clipboard.jxa`, `mod/mod.json` | reading copied files or a picture from the Mac's clipboard; the mod's manifest |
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
| `test/<fixer>-*.test.mjs` (`rows5b-`, `pane6-`, `store5-`, `tests3-`, …), `test/keys.test.mjs` | each fixer's tests, a test per finding; MORNING's key table against /help's |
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

Where it stands (2026-11-21, 13:00 by the Mac's clock): pass 7 is done and merged:
all its fixers (pane12, daemon12, route12, rows12, keep12, chain12, link12, agents12,
tests12) and the main session's own (7H2, 7H4, 7S1, the words of 7W4-7W10, 7R8); every
high of pass 7 is fixed. Since the 21st every Bash command of the session runs in an OS
sandbox (the machine's managed settings): the repo, the worktrees and (to be taken out
again: 8S1) `~/.local/state/my-claude` were added to what may be written, the whole suite is green in it (node 2362, python 854), fixers have no
sandbox app of their own any more (`tools/reviews/fixer.md`, its first section), live
looks are the main session's in the one sandbox app, and the backup's push is Dor's to
run (`tools/backup.sh`: ssh). Pass 8 is under way (`tools/reviews/pass8.md`, base
`9065db6`): eight of its eleven lenses have been given out and six have reported
(bugs-pane, security, bugs-daemon, robustness, agent, bugs-rows: one high, 8S1, the
helper's folder; about seven medium; ids `8…` in the ledger); out now: the fixers
daemon13 (8S1, 8D1-8D4, 8R2) and pane13 (8C1-8C4, 8S2, 8S4) and the lenses protocol,
performance, words-and-docs; thermo and tests go last. Waiting for a place: the rest
of 8R (transport.js, kept.js) and 8A, 8B. The Mac's live app has the build of
22:59 on the 19th (commit e282bf2, the eleventh install); everything since waits for
the eighth pass, and before that install the new way the helper reaches a remote
machine (6P1) must be tried in the Mac's second Herdr (`tools/mac.sh up`: it has
ended): it ran against stand-ins only. Three agents of the night stood still and were stopped or
nudged: every agent is told to bound every command, to report after forty minutes, and
to look at the available memory before a whole test run (the balloon: the ledger's
"The balloon again, seen whole"). Fixers work in worktrees of their own, by tests
alone (`git worktree add`; brief in `tools/reviews/fixer.md`, its first section), **two at
a time at most** since the machine's memory guard ended one of Dor's conversations
(the ledger: "What ended Dor's wz-141213 turn", "The machine's memory comes and goes by
itself"), and are merged into `main` one by one; every merge is looked at in the sandbox
in a pane opened fresh; the backup is pushed by Dor (`tools/backup.sh`).

1. Finish pass 8 (`tools/reviews/pass8.md` is what its reviewers are told besides the
   brief; `9065db6..HEAD`): its findings are in the ledger (`# Pass 8`), grouped by area
   (`grep '^\[ \]' tools/reviews/findings.md`) so that no two fixers edit the same part
   of a file; still to do: the fixers that are out, the rest of 8R with 8P (transport.js,
   kept.js), 8A with 8B, then the thermo lens and the tests lens (alone).
2. Pass 9 on what pass 8's fixes changed (write `tools/reviews/pass9.md` from pass8.md:
   the base commit, the newest code, the lessons); again, until a pass is clean. Highs
   per pass: 8, 5, 5, and 2 in pass 8 so far (8S1, 8Q1; 8Q1 is fixed).
3. The Mac: the next build goes to the live app with `tools/install.sh` once his running
   conversations rest by Claude Code's own word (never while a fixer's branch is half
   merged: the install takes whatever `mod/` holds). After his next restart of the app:
   read `shared.json` (`my-claude.tabs`: four records, three of them tabs that still exist, the same slots) and the slots'
   list (no new `p…` slot). Backups: `~/.cache/my-claude-backups/` here (layout documents)
   and on the Mac (`before-install-1119*`: the mod folder, the app's files for the mod,
   `shared.json`). `tools/mac.sh down` closes the second window when it is no longer
   needed.
4. The slow opening of a pane without props on his window (5I2): each pane writes how
   its opening went (`~/.config/herdr-app/data/my-claude/opening-<slot>.json` on the
   Mac); read it after the next time one of his claude tabs was shown following an
   install or a start of the app, and fix what it shows.
5. For Dor, all at once when the loop is done (he asked to keep questions for the end):
   the ledger's "For Dor" and "to tell Dor" entries.

Backup (asked by Dor, 2026-11-19): `tools/backup.sh` pushes a copy of the history to the
private github.com/dorshinar/native-claude-herdr (main, never forced, and the agents'
branches). The copy has one identity on every commit (Dor Shinar <dors718@gmail.com>;
this repository's own commits up to that day carry the machine's default one) and leaves
out the screenshots early commits carried under shots/. This repository has no remote on
purpose: a plain `git push` would send the history as it is. Run it after every merge.
New commits here are made under the personal identity (the repository's own git config).
Names (the repository's, `my-claude`) are to be changed later, his word.

Also from Dor's hands on it (2026-11-18): the key `cmd-shift-j` opens a native tab; a pane
starts in the folder of the terminal he was in, in auto mode, on his settings' model;
`my-spaces` shows the pane's status (applied on the Mac on his word). Things only he can
try: Cmd+V of a picture, typing on the Mac itself, the agent keys from his keyboard.

