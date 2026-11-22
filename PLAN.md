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
| `mod/kept.js` | what the mod keeps, the one reader and writer: tab records and choices in the app's `shared()`, a conversation's draft, pastes and unsent messages in files of their own (one writer for all its panes: `sendingOf`); never `localStorage` (each pane has a stale view of it and writes the whole file) |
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
| `mod/boxmarks.js` | the places that ride the box's text: which lines are which message's copy, where returned messages end, where a paste lands (pure; one mover for every change) |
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

Where it stands (2026-11-22; pass by pass, the newest last): pass 8 is done and merged.
Its eleven lenses found two highs (8Q1: a "!" line's output attached the files it named
with "@", seen live and fixed by the main session; 8S1: the helper's folder, fixed by
daemon13 and seen live) and one structural high (8H1: five hand-written ways back into
the box), about eight medium and about thirty low. Its fixers, all merged, each looked
at live in the one sandbox app: pane13 (the box and its pastes), box14 (one way back
into the box), agents14 (what Herdr is told), daemon13 (the helper checked at every
call, what Claude Code may not write, a "!" line's process group), link14 (one `Flight`
for calls on their way, `ensure`'s budget), oracle14 (one oracle of what Claude Code
reads from a typed message, four fuzzes), cut15 (the cut as one value), rows15 (the
rows, 7R7). Left open on purpose: 8D2's one line (the fixer's edits were denied by the
permission classifier: for Dor), 8P3 (needs a live measurement on his link), and lows
(`grep '^\[ \] 8' tools/reviews/findings.md`). Since the 21st every Bash command of
the session runs in an OS sandbox (the machine's managed settings): the repo, the
worktrees and (to be taken out again: 8S1) `~/.local/state/my-claude` were added to
what may be written, the whole suite is green in it (node 3156, python 1050), fixers
work by tests alone (`tools/reviews/fixer.md`, its first section), live looks are the
main session's, and the backup's push is Dor's to run (`tools/backup.sh`: ssh). Pass 9
is done (`tools/reviews/pass9.md`, base `8bcac11`): eleven lenses, two narrow highs
(9C1, a message sent again was swallowed: fixed; 9S1, the slot's `meta.json` names
what is started: the code step done, the cure is Dor's sandbox write list) and two
structural ones (9H1: one owner for what Enter does, `reads`; 9H2: one owner for a
message that came back, step (a)); six fixers merged (link16, daemon16, agents16,
enter17, came17, tests17 for the tests lens's 30 uncaught breaks of 192). Open from
it on purpose: 9S1, 9P2, half of 9P4, 9H2's step (b)
(`grep '^\[ \] 9\|^\[~\] 9' tools/reviews/findings.md`). Pass 10
(`tools/reviews/pass10.md`, base `3ccadce`): ten lenses in, three narrow highs
(10S1: the slot file's whole `env` decided what runs: fixed; 10C1: a returned message
wiped with a copy that arrived: fixed; 10Q1: the copy of his `--settings`: the copy is
gone, the daemon's denial is a layer of its own, "The denial as a layer" in the
ledger) and one structural (10H1: one ledger for a message's way out and back:
ledger19, merged and seen live); fixers arm18, agents18 and ledger19 merged; the tests
lens: 223 breaks, 40 uncaught, tests19 for them (and one defect its tests found in
`settleUnsent`, fixed). Pass 11 (`tools/reviews/pass11.md`, base `1ace53a`) is
done: eleven lenses in, one narrow high (11B1: a message typed ahead vanished when a
killed daemon was woken by a send: link20), no other high; fixers link20, box20 (one
mark for a message's copy in the box), agents20, adrift21 (a message adrift is the
ledger's) and marks21 (`mod/boxmarks.js`: one mover for the box's places) merged;
the wait for the settings layer's answer went (Claude Code reads its input in order)
and Claude Code is asked at every start whether it holds the rule; the tests lens:
319 breaks, 88 uncaught, tests22a and tests22b for them (one defect their tests found:
a cut copy took another message's red line off: `redKept`, now inside `spliced`). Pass 12
(`tools/reviews/pass12.md`, base `48210f3`) is done: eleven lenses in, two narrow
highs (12H1: Shift let go under a held Shift+Enter sent the half-written draft, a
regression of pass 11's fix for Enter after Shift+Enter; 12T7: a lone "!" whose send
failed came back above words typed since and made a shell line of them, found by a
test written for the tests lens), eight mediums, about thirty lows; fixers link23,
daemon23, box23 and tests23 merged, the rest fixed by the main session; the tests
lens: 277 breaks of this pass's fixes, 55 uncaught (30 without effect). Pass 13
(`tools/reviews/pass13.md`, base `b94030b`) is done: eleven lenses in, four narrow
highs, all of one class (something sent or run that the person did not ask for: 13H1,
13H2 in the box; 13C1, 13C2 a held Enter after Ctrl+Enter and after the rename
field), answered by two rules made one place each (composer.js `withAbove` with
`commandsBack`: words the pane puts in the box are never a shell line or a command
with what stands under them; asks.js `goesDown`: a key that is still down is nobody's
new press), a handful of mediums, about thirty lows; fixers daemon24 and agents24
and tests24 merged (the tests lens: 268 breaks of this pass's fixes, 84 uncaught,
12 without effect, no defect in the code). Pass 14
(`tools/reviews/pass14.md`, base `3fc244e`) is under way: ten lenses in, none clean:
the same class again by new doors (a copy cut from the box's top left a "!" line
of his next line; a paste landed behind a command that had come back; a scripted
send with a second paste queued; and what the pane called "kept: ↑" was in its
memory only, lost at a reload), each fixed with its test; daemon25 is out for the
daemon's five. Highs per
pass: 8, 5, 5, 2 (+1 structural), 2 (+2), 3 (+1), 1, 2, 4. The Mac's live app has the build of
22:59 on the 19th (commit e282bf2, the eleventh install); everything since waits for
a review pass that comes back clean, and before that install the new way the helper reaches a remote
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

1. The pass under way (`tools/reviews/pass14.md` is what its reviewers are told besides
   the brief): all eleven lenses, the tests lens last and alone; record in the ledger
   (`# Pass 14`), fix, and again (`pass15.md`), until a pass is clean. Highs per pass
   are in the paragraph above.
2. With the Mac reachable: `tools/mac.sh up`, the remote helper's trial (6P1, now with
   8S1's checked loading: `BOOT` / `LOAD` over a real ssh hop), 7A3's and 8A1's layout
   documents, then the twelfth install.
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

