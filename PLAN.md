# my-claude: a native Claude UI inside Herdr

Goal (from Dor, 2026-11-17 evening): a native UI for Claude Code that runs inside Herdr, feels
smooth over ssh, and supports everything Claude supports. Lives alongside `my-composer`, which
must stay untouched. UI only: Claude Code itself stays the engine.

Working copy: `~/Code/herdr-my-claude` on the cloudtop (this repo, local commits only).
Installed to: `~/Code/dotfiles/herdr-app/mods/my-claude` on dorshinar-mac, symlinked from
`~/.config/herdr-app/mods/my-claude` (same as the other `my-*` mods). In the live app since
2026-11-19 (MORNING.md says which build is installed where and what has changed since).

## How it works

For a reader who never saw the code.

- **The pane** is a mod: JavaScript that the Herdr app runs and that draws native UI.
  It runs on the Mac, inside the app. Typing happens there and costs no round trip.
- **The helper** (in the code: the daemon, `mod/bridge.py`) runs on Claude's machine,
  which is the cloudtop or the Mac itself. There is one per slot. A slot is the name a
  pane's conversation is kept under; usually one pane has it, two panes may show the
  same one. The helper owns a headless Claude Code (`claude -p`, which speaks lines of
  JSON instead of drawing a terminal screen) and appends every event Claude Code sends
  to a log file (`events.jsonl` in the slot's folder under
  `~/.local/state/my-claude/slots/`).
- **The link** between the two is the app's own way to run a command on one of its
  machines (herdr-core's `exec`). The pane opens no port and no connection of its own.
- **Reading.** The pane runs a tiny reader (`mod/tail.py`) that gives the log's bytes
  from where the pane stopped, and waits on Claude's machine until there is something
  new. Everything on screen is drawn from that log: `mod/store.js` turns its events
  into the state of the conversation, the other files draw it. A pane that was closed,
  reloaded or cut off reads the log again and shows the same conversation.
- **Writing.** What the person sends goes back as small commands, one each
  (`mod/send.py` hands it to the helper's socket): a message, an answer to a card, Stop,
  a change of mode or model.
- **Kept on the app's side** (`mod/kept.js`): which conversation a tab has and the
  person's choices, in the app's shared state; a draft, what was pasted into it and a
  message on its way, one file each. So a reload or a restart of the app loses none of
  them.
- **The helper outlives the app** and a dropped connection. It stops itself after a
  while with nobody looking; the next message wakes the conversation.
- **Claude Code stays the engine.** A conversation is an ordinary Claude Code session:
  `claude --resume <id>` in a terminal continues it.
- **In Herdr's agent list** the pane appears through a small stand-in terminal, because
  Herdr lists only terminals as agents (`mod/agent.js`).
- **A pane opened by a split key** (`pane.split` with `"new": true` in its props) is a
  conversation of its own. A pane cannot change its own props and is not told which
  pane it is, so such a pane starts nothing. The app's layout document says it: it
  lists every pane with its id and the props it was made with. The mod reads the
  document, and every pane listed there with `new` and no slot is replaced: a pane
  with a made-up slot, the folder and the machine spelled out is split off it, the two
  trade places, and the old one is closed (`mod/newpane.js`). Nothing is told apart
  by time or by order, and no pane is closed that the document does not name as such
  a pane at that moment.

## Architecture

```
dorshinar-mac (Herdr app)                      Claude's machine (cloudtop, or the Mac itself)
┌───────────────────────────┐  exec, long-poll  ┌──────────────────────────────────────┐
│ mod my-claude (gpui-kit)  │ ───────────────►  │ bridge.py  (python3, stdlib only)    │
│  store.js   events→state  │  through hc core  │  one daemon per slot                 │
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
  2.1.326 binary; LOG.md's later facts were read from 2.1.328). Recorded real streams:
  `fixtures/*.jsonl`.

## Files

| File | What |
|---|---|
| `mod/main.js` | the pane: wiring, render |
| `mod/commands.js` | one table: the slash commands the pane answers (`COMMANDS`), the scripted ones for keys and `herdr-app do` (`SCRIPTED`), the pane's keys and /help's rows (`KEYS`: where each key is taken, what it runs there, and what it is `instead` where its place does not take it), the names that need a terminal (`TERMINAL_ONLY`) |
| `mod/keyboard.js` | where the keyboard is, for one pane (box, a field, a card, a sheet, the pane): the one place every key rule asks; and what a key of the table does in its place now (`does`), by whichever door it comes: its bound action (`act`) or the key going down (`down`). A bound key ends in the mod: nothing is handed on to the app |
| `mod/kept.js` | what the mod keeps, the one reader and writer: tab records and choices in the app's `shared()`, a conversation's draft, pastes and unsent messages in files of their own (one writer for all its panes: `sendingOf`); never `localStorage` (each pane has a stale view of it and writes the whole file) |
| `mod/quote.js` | quote into the box: part of a message once copied (the pane has the system press the copy key when a selection ends; else the person's own copy), a whole message by its icon; where the Quote button comes up (after a double click: at the word) |
| `mod/bridge.py` | daemon on Claude's machine + its commands (ensure, send, sessions, files, prompts); a slot's own files and the cache are opened as files of its own, never through a link, a pipe or a second name of another file |
| `mod/tail.py`, `mod/send.py` | the log reader and the sender the pane runs all the time (kept tiny: python's start-up is their cost) |
| `mod/transport.js` | bridge install, daemon start through `hc run`, the pool of waiting tails, uploads; the one ledger of a message's way out and back (`Out`) |
| `mod/store.js` | pure reducer: protocol events → view state |
| `mod/transcript.js` | transcript rows: markdown, code, thinking, tools, diffs, notices |
| `mod/tools.js` | what each tool call says on its row (pure) |
| `mod/rowparts.js` | what each row shows, part by part, and what unfolds it (pure): the transcript draws from it, find reads it |
| `mod/workflow.js` | a workflow's pure rules: how each agent of a run stands and what its line says, the groups by phase, the counts, the outcome, what the run returned (reads only `format.js` and `tasks.js`) |
| `mod/tasks.js` | whether a task has ended, asked in one place (`taskRuns`); a paused task has ended, with its own word (`taskPaused`) |
| `mod/rowviews.js` | each row as a view of its own, drawn again only when its row changed; made and released by a timer after a frame, never inside one |
| `mod/scroll.js` | where the view stands: the window of rows, following the end, the scroll keys (pure; the kit has no scroll position) |
| `mod/boxmarks.js` | the places that ride the box's text: which lines are which message's copy, where returned messages end, where a paste lands (pure; one mover for every change) |
| `mod/format.js` | how numbers, times, paths and text are said (pure) |
| `mod/markdown.js`, `mod/highlight.js` | text segmenting and syntax colours (pure) |
| `mod/mermaid-layout.js`, `mod/mermaid.js` | diagram parsing and layout (pure), native painting |
| `mod/composer.js`, `mod/input.js` | text box, `/` and `@` lists, attachments, history, controls; the shell line's "!" as a mark beside the field (`bang`); what the pane itself puts back in the box, which never runs as a shell line or a command with the words under it (`withAbove`); `input.js` is what the box decides with no Herdr calls (pure) |
| `mod/asks.js` | permission, question, plan approval cards: their drawing, their state and their keys |
| `mod/askwords.js` | the words of the cards (pure): a card's choices and the answer each one sends, a server's form, what a request holds that its card does not show, a Workflow call as its card says it; `asks.js` draws from it |
| `mod/sheet.js` | the registry of sheets: one way to open, close, draw, size and key what covers the transcript; a sheet's rows of facts, which copy their value at a click (`factRows`) |
| `mod/sheets.js` | what covers the transcript: resume, session, tasks, usage, context, rewind, file, help |
| `mod/steps.js` | an agent's earlier steps in "Background work": read by pages from the daemon, drawn like the log's own |
| `mod/screens.js`, `mod/screens-text.js` | sheets for Claude Code's terminal screens (plugins, settings, release notes, activity, …): drawing, and the pure text behind it |
| `mod/find.js`, `mod/findbar.js` | find in the conversation: matching (pure), the bar and going to a row |
| `mod/states.js`, `mod/notes.js` | limits, logins and what a stopped session says (pure), the login card |
| `mod/clipboard.jxa`, `mod/mod.json` | reading copied files or a picture from the Mac's clipboard; the mod's manifest |
| `mod/mermaid-scenes.js` | gantt, quadrant, journey, kanban, git graph, timeline (pure); class and ER as graphs |
| `mod/agent.js`, `mod/standin.js` | the pane as one of Herdr's agents: the stand-in terminal and its block in the layout document; the script and the document's shapes (pure) |
| `mod/agentkeys.js`, `mod/agentswitch.js`, `mod/agentlists.js`, `mod/agentabsent.js` | the agent's parts: the keyboard handed over at an agent jump, the on/off switch (`/agent`), the app's lists as the agent reads them, panes that do not run |
| `mod/newpane.js` | a pane made by a split key (`new` in its props) is replaced by a pane with a conversation of its own. The panes to replace are the layout document's blocks of this mod with `new` and no slot. Each gets a pane split off it with a made-up slot, the folder and machine of the pane the person was in, and the id of the pane it replaces (`from`); the two trade places and the old one is closed. Every command is given from a fresh reading of the document; nothing is guessed by time or order |
| `mod/ui.js`, `mod/verbs.js`, `mod/icons/` | small shared parts |
| `test/store.test.mjs`, `rows.test.mjs`, `screens.test.mjs`, `format.test.mjs`, `input.test.mjs`, `mermaid.test.mjs`, `standin.test.mjs` | the pure modules alone, on `fixtures/` |
| `test/pure.test.mjs`, `find.test.mjs`, `rowparts.test.mjs`, `asks.test.mjs`, `sheet.test.mjs`, `transport.test.mjs`, `ui.test.mjs` | UI modules loaded against stand-ins for the kit |
| `test/pane.test.mjs`, `commands.test.mjs`, `sheets.test.mjs`, `scroll.test.mjs` | the real pane over a scripted far side; each sheet's words are in `test/golden/sheets.json` |
| `test/stubs/`, `test/drive.mjs` | the stand-ins (kit, app, far side, pane); `drive.mjs` plays the app around a real pane |
| `test/dump.mjs`, `test/rows.mjs`, `test/bench.mjs` | by hand: a fixture as the store has it, as its rows read, how long the pure parts take |
| `test/views.test.mjs`, `viewpane.test.mjs`, `viewtell.test.mjs`, `frames.test.mjs`, `pages.test.mjs`, `cardview.test.mjs` | rows as views, what a frame costs, paging in rows and cards |
| `test/<fixer>-*.test.mjs` (`rows5b-`, `pane6-`, `box23-`, `bang25-`, `keys15-`, `pane15-`, `wf17-`, `r16-`, `t16-`, `a16-`, `d16-`, `split16-`, `split17-`, `h17-`, `q17-`, `a17-`, `d17-`, `c17-`, `sl17-`, …), `test/main<pass>-*.test.mjs`, `test/keys.test.mjs` | each fixer's tests and the main session's, a test per finding; MORNING's key table against /help's |
| `test/agent*.test.mjs`, `test/test_standin_clean.py` | the stand-in agent against a fake core and app |
| `test/test_bridge.py` and the other `test/test_*.py` (`test_daemon25.py`, `test_low15.py`, `test_q16.py`, `test_d16.py`, `test_d17.py`, `test_c17.py`, `test_sl17.py`, …) | python tests: the daemon (real `Daemon` objects over stand-ins for Claude Code), the log reader |
| `tools/test.sh` | everything: lint (`tools/lint.sh`), node tests with a timeout, python tests (two to four minutes alone; the suite ends itself at 480 s) |
| `tools/reviews/` | the review loop: the reviewers' brief (`brief.md`), the lenses (`lenses.md`), the fixers' brief (`fixer.md`), what each pass's reviewers are told (`pass<N>.md`), the ledger of findings (`findings.md`), the tests lens's breaks (`mutations-pass<N>.tsv`) |
| `tools/sandbox.sh`, `tools/x` | sandbox Herdr on the cloudtop, fake keyboard and mouse |
| `tools/mac.sh`, `tools/install.sh` | sandbox Herdr on the Mac, install next to my-composer |
| `tools/backup.sh`, `tools/backup_filter.py` | the backup to GitHub (below): a filtered copy of the history, pushed by Dor |
| `tools/standin-clean.py` | takes every stand-in block out of the layout document by hand |
| `tools/my-composer-standin.patch`, `tools/my-spaces-status.patch` | two patches for Dor's own mods (MORNING.md, "Waiting for you"): the first not applied, the second applied in his dotfiles' working tree |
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
- [x] **P6 Rich renderers.** Bash, Read, Edit/Write diffs, search tools, web tools, subagents,
      todo and task lists, skills, MCP tools, code blocks, tables, images, mermaid. (Every
      row of FEATURES.md's sections C and D is done but C12, selection. The Workflow row
      was widened on 2026-11-22, and its card, its agents' sheet and a paused or
      resumed run after it: FB3 in the ledger.)
- [x] **P7 Sessions.** New, clear, resume picker, fork, rename, compact, context and cost,
      MCP status, model list, rewind. (All done in FEATURES.md; of the model picker's row
      only fast mode's state is not shown.)
- [~] **P8 Herdr integration.** Open commands, hand-off terminal ↔ native, notifications and
      sounds, keys, install next to my-composer. (Installed since 2026-11-19. Open: the
      pane as one of Herdr's agents is "part" in FEATURES.md, a pane by a split key
      (FB5, 2026-11-22; rebuilt on the layout document on 2026-11-23) is built and not
      installed, and what only Dor can try on the Mac's keyboard.)
- [~] **P9 Polish.** Performance on long sessions, empty and error states, MORNING.md. (The
      review loop below is this phase now; the slow opening on Dor's window is open.)

## Rules for myself

- Never test in Dor's live Herdr window. Sandbox only (`tools/sandbox.sh`); see LOG.md.
- `herdr-app check` must pass before a file set is called done.
- If the Mac or the sandbox is unreachable: keep building, add the untested items to MORNING.md.
- Track: tick phases here, feature status in FEATURES.md, findings and decisions in LOG.md.
- Commit to this repo after each working step.

## Next up (in this order)

Read MORNING.md first for the state, LOG.md for the findings that cost time to learn.

**Where the loop stands (2026-11-23, evening):**

- Pass 18 has run nine of its eleven lenses; thermo and tests are out now. It is NOT
  clean. By lens: rows clean; daemon two lows (18D1, 18D2); words lows; protocol one
  low-medium (18Q1); pane and robustness mediums in the split pane and the paste's doors
  (18H1 to 18H3, 18R2 to 18R4); security one of the "run unasked" class, narrow (18S1: an
  Enter in one motion with a paste carried out a "/" line the paste alone made);
  agent two lows (18A2, 18A3; its 18A1 was seen live not to happen on 0.1.17);
  performance one old hole (18P1: a card's rows of a line with no blank, quadratic).
  Everything found is fixed and merged: box18, split18, d18, a18 (each has a "Left by …"
  section) and the main session (18Q1, 18Q2, 18W3 to 18W6, 18S2, 18P1). Those fixes were
  seen by no reviewer but thermo and tests: pass 19 is owed.
- From Dor on the way: FB7 (the Quote button lost its background under the pointer):
  fixed, seen live.
- The app is 0.1.17 on Dor's Mac since 2026-11-23 11:03 UTC, and in the test app. Seen
  live there: a turn, a split key, a split in mid-turn (no stall), the Quote button.
  The Mac's second Herdr ended with the update and was not started again.
- Main: lint 0, node 3937, python 1260. THE THIRTEENTH INSTALL was made on 2026-11-23
  at 13:18 UTC, at Dor's word ("when you get a chance, install the latest build on my
  mac"), from commit 6c2235f: a clean tree, his three conversations idle with nothing
  pending; `check passed`, `errors: []`, every installed file equal to `mod/`; the pane
  in front drew and restarted its resting daemon into the new helper with the same
  conversation. Backup on the Mac: `~/.cache/my-claude-backups/before-install-1123a.*`.
  It has pass 18's five merges, FB5, FB6, FB7; it does NOT have what new18, tidy18 and
  tests18 are doing now. The backup to GitHub was not run.
- Next, in this order: (1) thermo's and tests' findings, fixed; (2) the documents
  brought up (MORNING's "What changed since the installed build" lacks pass 18 and
  FB7); (3) `tools/reviews/pass19.md` and pass 19, all eleven lenses, over what the
  five fixers of pass 18 changed; (4) when a pass is clean, the tree clean and Dor's
  conversations at rest: the thirteenth install.
- Unseen live, for a reviewer or for Dor: a split key whose document cannot be read
  for 2 s (the pane that stays: split18's whole path rests on tests); every state of a
  paste still being read (Mac only: on Linux a paste is in the box before its key
  returns); a damaged conversation file's three error rows in the pane.

**The review loop is the work now** (Dor, 2026-11-18: "run all the reviews again and again
until they are all clean"; subagents may be used to keep the main session's context small).
`tools/reviews/lenses.md` says how a pass goes and what each reviewer looks at;
`tools/reviews/brief.md` is what every reviewer reads first; `tools/reviews/findings.md`
is the ledger of every finding and what was done about it.

How a pass goes: eleven reviewers, each with one lens (bugs in the pane, in the rows, in
the daemon; robustness; security; the agent; the protocol; words and documents; thermo,
which is the code's structure; performance; tests). They only read. The tests lens runs
last and alone: it breaks each of the pass's fixes, one at a time, and looks whether a
test notices. Findings go into the ledger, fixers fix them in worktrees of their own, the
main session merges and looks at each merge live in the sandbox app. Then the next pass.
"Clean" means that no reviewer reports a real defect. A "high" is data or a conversation
lost, something sent or run that the person did not ask for, a crash or a stuck pane.

### The passes

| Pass | Date | Found | Fixed by, and what stays open |
|---|---|---|---|
| 1 | 2026-11-18 | about 110 findings (ten reviewers) | closed |
| 2 | 2026-11-18 | about 95 | closed |
| 3 | 2026-11-19 | about 170 | closed |
| 4 | 2026-11-19 | 88 | closed |
| 5 | 2026-11-19 | 8 high; about 60 findings | closed |
| 6 | 2026-11-19 to 20, night | 5 high; about 70 findings | closed; 6P1 (the helper's way to a remote machine) tried over a real ssh hop on 2026-11-21 |
| 7 | 2026-11-20 | 5 high, about 14 medium | closed; 7A3's layout document not yet compared on the Mac |
| 8 | 2026-11-21 | 2 high (8Q1: a "!" line's output attached the files it named; 8S1: the helper's folder), 1 structural high (8H1: five ways back into the box), about 8 medium, about 30 low | pane13, box14, agents14, daemon13, link14, oracle14, cut15, rows15. Open on purpose: 8D2's one line (the fixer's edits were denied by the permission classifier: for Dor), 8P3 (needs a measurement on his link), lows |
| 9 | 2026-11-21 | 2 narrow high (9C1: a message sent again was swallowed; 9S1: the slot's `meta.json` names what is started), 2 structural (9H1: one owner for what Enter does; 9H2: one owner for a message that came back) | link16, daemon16, agents16, enter17, came17, tests17. Open: 9S1 (the code step is done; the cure is Dor's sandbox write list), 9P2, half of 9P4, 9H2's step (b) |
| 10 | 2026-11-21 | 3 narrow high (10S1, 10C1, 10Q1), 1 structural (10H1: one ledger for a message's way out and back) | arm18, agents18, ledger19, tests19 |
| 11 | 2026-11-21 | 1 narrow high (11B1: a message typed ahead vanished when a killed daemon was woken by a send) | link20, box20, agents20, adrift21, marks21 (`mod/boxmarks.js`), tests22a, tests22b |
| 12 | 2026-11-21 | 2 narrow high (12H1, 12T7), 8 medium, about 30 low; 46 entries | link23, daemon23, box23, tests23, the main session |
| 13 | 2026-11-22 | 4 narrow high, all of one class: something sent or run that the person did not ask for (13H1, 13H2 in the box; 13C1, 13C2 a held Enter); 44 entries | daemon24, agents24, tests24, the main session. Two rules made one place each: composer.js `withAbove` (words the pane puts in the box are never a shell line or a command with what stands under them), asks.js `goesDown` (a key that is still down is nobody's new press) |
| 14 | 2026-11-22 | 5 high by the definition, all narrow: the same class by new doors (14C1, 14H1, 14H2, 14R1) and a cache file opened through a planted link (14S1); 44 entries. Ten lenses; the ledger has no tests lens for it | daemon25, the main session. Closed |
| 15 | 2026-11-22 | no high; 3 medium (15H1: a bound key handed on was run by the app as a command; 15H2: a "!" line under a card was the card's "no"; 15Q1: a "!" line's output with `&`, `<`, `>`), 1 medium-low, lows; 41 entries. Robustness came back clean. The tests lens came last (15T: 522 single breaks of the pass's fixes, 65 that no test noticed, no test that pins a defect) | bang25 (the "!" mark, FB1), keys15, low15, cache15, pane15, wf15 (the workflow row, FB3), the main session. wf16 (the workflow view's next parts: merged at 6378b38 and seen live). tests15 (63 of the 65 breaks have a test, two judged equivalent). The last pass that is in the installed build, but for its tests lens. Open on purpose: 15P2 (low); 15Q2 is for Dor |
| 16 | 2026-11-22 | not clean. 1 high by the definition, narrow and older than pass 15 (16R1: typed words lost when a server's request that takes no words was declined); medium: 16H1 (a Workflow card cut the args at 200 characters), 16Q1 (a run started again was told from the other run's file), and two narrow ones in the rows (16B1, 16B2); low-medium: 16A1 (Herdr rang over a zoomed pane in view), 16R2, 16H2; the rest low; 32 entries. Nine lenses ran: rows, pane, daemon, security, protocol, thermo, performance, robustness, agent. The words lens and the tests lens did not run: folded into pass 17 | wf17 (the card, the agent's sheet), q16 (a resumed run), t16 (`mod/workflow.js`, `mod/tasks.js`, "paused"), r16 (words at cards), d16 (a workflow's list logged as changed rows), a16 (the agent), the main session. All fixed. Beside it: split16 (FB5, a pane by a split key: `mod/newpane.js`, its first build, rebuilt in pass 17). Declined: 16B5 (low). None of it is installed |
| 17 | 2026-11-22 to 23 | not clean. Ten lenses ran: words, pane, daemon, rows, robustness, agent, protocol, security, thermo, performance; the tests lens did not. 2 high by the definition, both narrow (17R1: an Enter pressed while a paste was still being read sent or ran what the box held later; 17S1: a folder whose `.git` is a pipe hung the start). 1 high by consequence in the split code of the day before, its condition not met in the live look (17R2, the same as 17H3: a leftover split pane at the app's start could close another conversation's pane). Medium: 17H2 (two split keys close together crossed), 17Q1 (an opened agent's sheet lost when the agent was retried). Low-medium: 17H1 (a "/" line in the box taken as the words of a "no"), 17H4, 17R3, 17S2, 17C1. The rest low; 46 entries, three of them a finding two lenses made. Rows, agent and performance came back clean by the pass's bar | split17 (`mod/newpane.js` rebuilt on the layout document: 17H2 to 17H4, 17R2 to 17R4), h17 (the Enter after a paste, what a "no" takes from the box, the usage-limit wait), q17 ("paused" is ended, an earlier try, "Claude:" on cards), a17 (the agent), d17 (the daemon: files opened only where they are files, a workflow's lists, its end line), c17 (a line above the box asks its own reason; `mod/askwords.js`; performance), the main session (17W3 to 17W6). All fixed but 17A3 (two native panes in one tab under one name in Herdr's list: for Dor). Beside it: sl17 (FB6: the status line under the box removed). None of it is installed |
| 18 | 2026-11-23 | not clean (thermo and tests still out). Over pass 17's fixes, FB5 as rebuilt and FB6 (`tools/reviews/pass18.md`); the app moved to 0.1.17 under it. 1 of the "run unasked" class, narrow (18S1: an Enter in one motion with a paste carried out a "/" line the paste alone made); mediums 18H1 (a split-key pane that stayed was replaced at the next reload), 18R2, 18P1 (old: a card's rows of a blankless line, quadratic); the rows lens clean; 18A1 seen live not to happen | box18, split18, d18, a18 and the main session: all fixed; pass 19 is owed over those fixes |

Highs per pass from the fifth on: 8, 5, 5, 2 (+1 structural), 2 (+2), 3 (+1), 1, 2, 4,
5, 0, 1, 2. Open items of a pass: `grep '^\[ \] 9\|^\[~\] 9' tools/reviews/findings.md` (for
pass 9; the same for the others). Open on purpose and low, as pass 18's reviewers are
told: 17A3 (Dor's call), 15P2, 15Q2 (Dor's decision), 16B5, 14P3, 14A2, 14H5's bound and
chord, 13C4, 13H6, 12H1b, 11P6, 10H3, 10P3, 11H9's `shellLine`, 11R3 / 11C4's shared
draft, 11C8's write order, and what each "Left by" section of passes 16 and 17 lists as
seen and not fixed. Of pass 17's, in short:

- The box and cards (h17, c17): Esc on the pane with the "/" list open says "no" to a
  card at once (the box's own Esc closes the list first); a "!" line whose paste brings
  a file goes to Claude as words; a card nested 100,000 deep takes 2.2 s for its first
  frame; a line above the box that was dropped does not return if its reason does.
- The workflow view (q17, c17): an earlier try stays only if it was open when its id
  changed, and after "Open the new try" there is no way back; the line of a waiting
  run's row takes no click; a waiting agent's dot keeps its state's colour.
- Whose words a card shows (q17): a form's head takes a server's own title over the
  configured server's name; `decision_reason` is drawn like the pane's "Path:" line;
  the heading "Allow <subagent_type>?" takes the model's word.
- The agent (a17): a turn cut off in the second after he left a zoomed pane is told
  "working, idle" where "blocked" would be the word.
- The daemon (d17, the robustness lens): `read_history` was fuzzed on plain lines only;
  a turn that begins by itself (a Monitor's event) may want the watcher's wake too; an
  end said only by `task_updated` keeps its list (bounded by rows); `watch_file`'s plain
  open is unverified on macOS; `run_status` reads a run file of an unknown status as
  "completed" (read only).
- A pane by a split key (split17), unseen live: a remote machine's layout document,
  Dor's own key held down.
- The status line's leftovers (sl17): fields of the store with no reader left,
  `tools/trimfixture.py` still names `statusline`.

The tests on main, 2026-11-23, after sl17's merge: lint clean, node 3737,
python 1229, all green (python two to four minutes alone; beside other agents'
work a run reached the suite's old limit of 300 s, which is 480 s now).

### Rules of the loop

- From 2026-11-21 every Bash command of the session ran in an OS sandbox (the
  machine's managed settings), until Dor switched it off on the afternoon of
  2026-11-22: since then only these rules keep a command in its place. The repo, the
  worktrees and `~/.local/state/my-claude` were added to what may be written; the last
  is to be taken out again before the sandbox is on again (8S1, 9S1: Dor's to do,
  MORNING.md has the command). The whole suite was green in the sandbox and is green
  without it.
- Fixers work in worktrees of their own, by tests alone (brief in
  `tools/reviews/fixer.md`, its first section). Live looks are the main session's, in
  the one sandbox app, in a pane opened fresh, after every merge.
- **Two agents at a time at most**, since the machine's memory guard ended one of Dor's
  conversations (the ledger: "What ended Dor's wz-141213 turn", "The machine's memory
  comes and goes by itself", "The balloon again, seen whole"). Every agent bounds every
  command, reports after forty minutes, and looks at the available memory before a
  whole test run.
- Fixers are merged into `main` one by one, each merge a command of its own or chained
  with `&&`: a `git merge … ; next` went on after a conflict and committed the
  conflict marks (LOG.md, 2026-11-22, second half). The backup is pushed by Dor
  (`tools/backup.sh`), or by the session at his word.
- The Mac's live app has the build of 13:18 UTC on 2026-11-23 (commit 6c2235f, the
  thirteenth install, made at Dor's word before a pass came back clean). What is fixed
  after it waits for the next install: again a clean tree and his conversations at rest.
- What pass 17 taught, for every fixer and reviewer from now on:
  - **A rule that rests on timing or on order is suspect.** Look for the fact that
    makes it exact. The split pane's first build told births apart by when and in
    what order they came, and two lenses broke it. The layout document names every
    pane with its props: built on that, nothing is guessed.
  - **A line on screen asks its own reason.** A line above the box that waits for
    someone else to take it down stays too long. Now each line carries the question
    "does my reason still hold" and is asked at every reading.
  - **A claim about Claude Code is checked against the binary's text before anything
    is built on it.** "paused" was taken for "held, will go on" and a rule was built
    on that; the text says it has ended.
  - An Enter, and any key, is for the state it was pressed on. Where the act comes
    later (after a paste, a wait), compare with the moment of the press, or do nothing
    and say so.

### The list

Done since this list was last written: pass 17 and its fixes, FB5 rebuilt on the layout
document, FB6 (the status line removed). They are in the table of passes.

1. Pass 18 (`tools/reviews/pass18.md` is what its reviewers are told besides the
   brief): all eleven lenses, the tests lens last and alone. Record it in the ledger,
   fix what it shows, look at each merge live. Again until a pass is clean. 15P2 stays
   queued (low, behind a server flag). The workflow view's further parts (a
   `/workflows` sheet, Stop from the row) wait for Dor's word.
2. To look at live, where the test window can make it: the box without a status line;
   a line above the box leaving with its file; the three "Not sent: the paste …" lines
   (17R1's reach is the Mac's read of the clipboard); a failed "Read again"; Esc
   in a form's field under a sheet; the lines of r16 other than the form's. Not
   makeable at will: "paused", an amber "blocked", an "earlier try", "waiting · resets
   in …". The Mac's own: a zoomed pane and Herdr's ring, Cmd+V of a large screenshot
   then Enter, Dor's own key held down for a split, a split in a remote space.
3. With the Mac reachable (it was not for most of 2026-11-22): the Mac's keys nobody could press
   in the sandbox (Cmd+V in a field of a form or of a sheet, and in the find bar);
   7A3's and 8A1's layout documents in the second Herdr (`tools/mac.sh`; it was left
   open on 2026-11-21 with a tab "real" of Dor's in it: `tools/mac.sh down` only when
   that tab is no longer needed); of the remote helper's trial what was not tried on
   2026-11-21: a paste, a picture, a "!" line, a dropped link.
4. The thirteenth install (the twelfth was made on 2026-11-22 at Dor's word; this one
   brings pass 15's tests lens, the fixes of passes 16 and 17, FB5 and FB6):
   `tools/install.sh`, once a
   pass came back clean, or sooner at Dor's word, the tree is
   clean (never while a fixer's branch is half merged: the install takes whatever
   `mod/` holds) and Dor's running conversations rest by Claude Code's own word. After
   his next restart of the app: read `shared.json` (`my-claude.tabs`: four records,
   three of them tabs that still exist, the same slots) and the slots' list (no new
   `p…` slot). Backups: `~/.cache/my-claude-backups/` here (layout documents) and on
   the Mac (`before-install-1119*`: the mod folder, the app's files for the mod,
   `shared.json`).
5. The slow opening of a pane without props on his window (5I2): each pane writes how
   its opening went (`~/.config/herdr-app/data/my-claude/opening-<slot>.json` on the
   Mac); read it after the next time one of his claude tabs was shown following an
   install or a start of the app, and fix what it shows.
6. For Dor, all at once when the loop is done (he asked to keep questions for the end):
   MORNING.md's "Waiting for you", and the ledger's "For Dor", "to tell Dor" and "From
   Dor" entries.

Backup (asked by Dor, 2026-11-19): `tools/backup.sh` pushes a copy of the history to the
private github.com/dorshinar/native-claude-herdr (main, never forced, and the agents'
branches). The copy has one identity on every commit (Dor Shinar <dors718@gmail.com>;
this repository's own commits up to that day carry the machine's default one) and leaves
out the screenshots early commits carried under shots/. This repository has no remote on
purpose: a plain `git push` would send the history as it is. It was run after every merge
until 2026-11-21; from then the session could not push (ssh was denied in its sandbox).
The sandbox is off since 2026-11-22; the session still does not push without Dor's word.
New commits here are made under the personal identity (the repository's own git config).
Names (the repository's, `my-claude`) are to be changed later, his word.

Also from Dor's hands on it (2026-11-18): the key `cmd-shift-j` opens a native tab; a pane
starts in the folder of the terminal he was in, in auto mode, on his settings' model;
`my-spaces` shows the pane's status (applied on the Mac on his word). Things only he can
try: Cmd+V of a picture, typing on the Mac itself, the agent keys from his keyboard.

From Dor on 2026-11-22 (the ledger's "From Dor" entries): FB1 the "!" as a mark beside
the box, FB2 a sheet's text that took no selection, FB3 the workflow view, FB4
selecting by double click and drag, FB5 "open it like any other pane in herdr, for
example like cmd+d or cmd+shift+d": a pane by a split key. The two keys for FB5 go into
his keys.json by his hand or at his word (MORNING.md has the block). On 2026-11-23: FB6
"we can remove the claude statusline from our ui": the status line under the box is
gone.

