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
  a pane at that moment. A pane made with `new` never holds a conversation: while it
  cannot be replaced (the document unread, the split refused) it says so, and it is
  tried again whenever the document is next read. Nothing about it is remembered
  outside the document.
- **Which pane a copy is**, the same document says (`mod/agentabsent.js` `ownPanes`):
  a copy opened with a slot is the block with that slot, a copy known by its tab is
  that tab's block without a slot and without `new`. A copy that starts takes the
  keyboard only where the app's focused pane is its own, so with two native panes in
  a tab the keyboard stays where it was across a reload.
- **The mod's keys** are bound through one place (`mod/keymap.js`). The app builds its
  keymap anew at every write of keys.json, also one that changes no key (a blank, the
  same bytes, a `touch`), and drops what a mod bound. Each pane waits for a write in
  the app's folder (`keysWatched`, the app's `watchFolder`) and binds the mod's keys
  again, at once and once more 1.2 s later. Beside it the pane's one-second clock
  looks at the app's keys (`keysLooked`), for a watch that is refused.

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
  2.1.326 binary; LOG.md's later facts were read from 2.1.328; the machine runs 2.1.330
  since 2026-11-22, and a claim is checked against its text now). Recorded real streams:
  `fixtures/*.jsonl`.

## Files

| File | What |
|---|---|
| `mod/main.js` | the pane: wiring, render |
| `mod/commands.js` | one table: the slash commands the pane answers (`COMMANDS`), the scripted ones for keys and `herdr-app do` (`SCRIPTED`), the pane's keys and /help's rows (`KEYS`: where each key is taken, what it runs there, and what it is `instead` where its place does not take it), the names that need a terminal (`TERMINAL_ONLY`) |
| `mod/keyboard.js` | where the keyboard is, for one pane (box, a field, a card, a sheet, the pane): the one place every key rule asks; and what a key of the table does in its place now (`does`), by whichever door it comes: its bound action (`act`) or the key going down (`down`). A bound key ends in the mod: nothing is handed on to the app. Also what a copy knows of its own pane (`known`, `own`, `inFront`: the name the layout document gave it, else the pane its Agent holds, else the only native pane of its tab): `named()` goes by it |
| `mod/keymap.js` | the one place that binds the mod's keys (`bound`: the box's set, the find bar's, the pane's and the card's, the agent's), and binds them again: at a write of keys.json (`keysWatched`: each pane's wait on the app's `watchFolder(appHome())`; every set again at once and 1.2 s later, each set by itself) and when the app's own keys are others than at the last look (`keysLooked`, asked by the pane's one-second loop). The app builds its keymap anew at every write of keys.json, one that changes no key too, and drops a mod's bindings |
| `mod/kept.js` | what the mod keeps, the one reader and writer: tab records and choices in the app's `shared()`, a conversation's draft, pastes and unsent messages in files of their own (one writer for all its panes: `sendingOf`); never `localStorage` (each pane has a stale view of it and writes the whole file) |
| `mod/quote.js` | quote into the box: part of a message once copied (the pane has the system press the copy key when a selection ends; else the person's own copy), a whole message by its icon; where the Quote button comes up (after a double click: at the word) |
| `mod/bridge.py` | daemon on Claude's machine + its commands (ensure, send, sessions, files, prompts); a slot's own files and the cache are opened as files of its own, never through a link, a pipe or a second name of another file; one writer of JSON for everything the pane reads (`as_json`: a number JSON has no word for is null); what counts as the person's work that would end with the daemon (`shells_held`: a "!" line that runs, and a job one left running) |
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
| `mod/boxmarks.js` | the places that ride the box's text: which lines are which message's copy, where returned messages end, where a paste lands (pure; one mover for every change; `spans`: a text put back as it was has its landing places again) |
| `mod/format.js` | how numbers, times, paths and text are said (pure) |
| `mod/markdown.js`, `mod/highlight.js` | text segmenting and syntax colours (pure) |
| `mod/mermaid-layout.js`, `mod/mermaid.js` | diagram parsing and layout (pure), native painting |
| `mod/composer.js`, `mod/input.js` | text box, `/` and `@` lists, attachments, history, controls; the shell line's "!" as a mark beside the field (`bang`); what the pane itself puts back in the box, which never runs as a shell line or a command with the words under it (`withAbove`); the one place where a key that sends acts on the box as it was pressed, plus a paste already on its way (`asPressed`, with `pressedOn` and `notSent`: Enter, the send button, Ctrl+Enter and the scripted send all go through it; a "/" line or a shell line goes only where each paste under way added to it, `addedTo`); an Enter that is not to send is taken out again with what it stood in place of selected again (`unbroken`); `input.js` is what the box decides with no Herdr calls (pure), among it where Enter wrote its line break and over how much, by the cursor (`enterSpan`) |
| `mod/asks.js` | permission, question, plan approval cards: their drawing, their state and their keys |
| `mod/askwords.js` | the words of the cards (pure): a card's choices and the answer each one sends, a server's form, what a request holds that its card does not show, a Workflow call as its card says it, a skill an MCP server serves (`skillAsked`, `skillSays`); `asks.js` draws from it |
| `mod/sheet.js` | the registry of sheets: one way to open, close, draw, size and key what covers the transcript; a sheet's rows of facts, which copy their value at a click (`factRows`) |
| `mod/sheets.js` | what covers the transcript: resume, session, tasks, usage, context, rewind, file, help |
| `mod/steps.js` | an agent's earlier steps in "Background work": read by pages from the daemon, drawn like the log's own |
| `mod/screens.js`, `mod/screens-text.js` | sheets for Claude Code's terminal screens (plugins, settings, release notes, activity, …): drawing, and the pure text behind it |
| `mod/find.js`, `mod/findbar.js` | find in the conversation: matching (pure), the bar and going to a row |
| `mod/states.js`, `mod/notes.js` | limits, logins and what a stopped session says (pure), the login card |
| `mod/clipboard.jxa`, `mod/mod.json` | reading copied files or a picture from the Mac's clipboard; the mod's manifest |
| `mod/mermaid-scenes.js` | gantt, quadrant, journey, kanban, git graph, timeline (pure); class and ER as graphs |
| `mod/agent.js`, `mod/standin.js` | the pane as one of Herdr's agents: the stand-in terminal and its block in the layout document; the script and the document's shapes (pure) |
| `mod/agentkeys.js`, `mod/agentswitch.js`, `mod/agentlists.js`, `mod/agentabsent.js` | the agent's parts: the keyboard handed over at an agent jump, the on/off switch (`/agent`), the app's lists as the agent reads them, panes that do not run. `agentlists.js` also holds the one rule for a write of the layout document that met another writer's change: read again, `WRITES` (4) writes in a row at most (`readAgain`, `rewritten`); every writer of the agent code asks it. `agentabsent.js` `tabsOwn` says which panes a tab's conversation has: those with no slot and no `new`; `ownPanes(doc, slot, tab)` beside it is the one answer to "which pane am I", by the props each block of the layout document was made with. Three ask it and no second rule stands anywhere: the Agent (`agent.js` `locate`), the keyboard (`agent.js` `whichPanes`, `main.js` `whoAmI`: only where the answer is one pane), and what stands for a tab's pane where the tab's record is gone (`main.js` `standsFor`) |
| `mod/newpane.js` | a pane made by a split key (`new` in its props) is replaced by a pane with a conversation of its own, and never holds one itself. The panes to replace are the layout document's blocks of this mod with `new` and no slot. Each gets a pane split off it with a made-up slot, the folder and machine of the pane the person was in, and the id of the pane it replaces (`from`); the two trade places and the old one is closed. Every command is given from a fresh reading of the document; nothing is guessed by time or order. A job has one state (`found`, `asked`, `failed`, `closing`, `left`); a failed or left one is tried again at the next document (`renew`): five times in a copy's first minute, then at a later key, a reload, the app's start. Meanwhile the pane says why it has no conversation. A pane is asked for only by a document that was asked for a full second (`LAND_MS`) after the module was loaded: what the module before it asked for is in the document by then, so a key just before a reload gives one conversation. A pane left over in a tab of another space is replaced in that space's folder and on its machine (`carryOn`). Nothing is kept outside the module (until 2026-11-23 such a pane could "go on by its tab", and the tab's record had to remember it: deleted) |
| `mod/ui.js`, `mod/verbs.js`, `mod/icons/` | small shared parts |
| `test/store.test.mjs`, `rows.test.mjs`, `screens.test.mjs`, `format.test.mjs`, `input.test.mjs`, `mermaid.test.mjs`, `standin.test.mjs` | the pure modules alone, on `fixtures/` |
| `test/pure.test.mjs`, `find.test.mjs`, `rowparts.test.mjs`, `asks.test.mjs`, `sheet.test.mjs`, `transport.test.mjs`, `ui.test.mjs` | UI modules loaded against stand-ins for the kit |
| `test/pane.test.mjs`, `commands.test.mjs`, `sheets.test.mjs`, `scroll.test.mjs` | the real pane over a scripted far side; each sheet's words are in `test/golden/sheets.json` |
| `test/stubs/`, `test/drive.mjs` | the stand-ins (kit, app, far side, pane); `drive.mjs` plays the app around a real pane. Among them: `mac.mjs` (the Mac and its clipboard script, one stand-in for the eight test files that pasted there), `splits.mjs` (the app's split, swap and close, with each pane's room), `core.mjs` and `a18-both.mjs` (a fake core; both writers of the layout document in one world), `herdr.mjs` (the app: `props()` of a pane made without props is null, as live) |
| `test/dump.mjs`, `test/rows.mjs`, `test/bench.mjs` | by hand: a fixture as the store has it, as its rows read, how long the pure parts take |
| `test/views.test.mjs`, `viewpane.test.mjs`, `viewtell.test.mjs`, `frames.test.mjs`, `pages.test.mjs`, `cardview.test.mjs` | rows as views, what a frame costs, paging in rows and cards |
| `test/<fixer>-*.test.mjs` (`rows5b-`, `pane6-`, `box23-`, `bang25-`, `keys15-`, `pane15-`, `wf17-`, `r16-`, `t16-`, `a16-`, `d16-`, `split16-`, `split17-`, `h17-`, `q17-`, `a17-`, `d17-`, `c17-`, `sl17-`, `box18-`, `a18-`, `new18-`, `tidy18-`, `tests18-`, `pane19-`, `s19-`, `b19-`, …), `test/main<pass>-*.test.mjs`, `test/keys.test.mjs`, `test/keymap.test.mjs` | each fixer's tests and the main session's, a test per finding; MORNING's key table against /help's; the mod's keys bound again after the app's keys changed and after any write of keys.json. Of pass 19: `pane19-keys` (88: the keyboard with two native panes in a tab, panes × who he is in × moments, in the two-writers world of `a18-both.mjs`), `pane19-tab`, `pane19-split`, `pane19-settle`, `s19-box` (60: a paste over a selection with Enter inside the read, by three doors; lines refused and lines added to; `enterSpan` over every span of a text), `b19-skill` (a served skill's card). Of 2026-11-23: `box18-box` (every door that sends × every state of a paste, as a table), `new18-doors`, `new18-reads`, `new18-agent`, `new18-record` (a pane by a split key), `a18-absent`, `a18-conflict`, `a18-split`, `tidy18-conflict` (the agent beside it, a write that met another's), `tests18-*` (nine files: what the tests lens' breaks asked for) |
| `test/agent*.test.mjs`, `test/test_standin_clean.py` | the stand-in agent against a fake core and app |
| `test/test_bridge.py` and the other `test/test_*.py` (`test_daemon25.py`, `test_low15.py`, `test_q16.py`, `test_d16.py`, `test_d17.py`, `test_c17.py`, `test_sl17.py`, `test_d18.py`, `test_tests18.py`, `test_d19.py`, …) | python tests: the daemon (real `Daemon` objects over stand-ins for Claude Code), the log reader. `test_d18.py` walks every place of a conversation's file with odd values through every door of a start, and asserts which of the daemon's 35 guards the walk reaches (21) and which test holds each of the rest (14). `test_d19.py` (47): a job a "!" line left running as a table through the real daemon, the one writer of JSON, a schedule's age |
| `tools/test.sh` | everything: lint (`tools/lint.sh`), node tests with a timeout, python tests (two to four minutes alone; the suite ends itself at 480 s) |
| `tools/reviews/` | the review loop: the reviewers' brief (`brief.md`), the lenses (`lenses.md`), the fixers' brief (`fixer.md`), what each pass's reviewers are told (`pass<N>.md`), the ledger of findings (`findings.md`), the tests lens's breaks (`mutations-pass<N>.tsv`; pass 18's in two tables, the second `mutations-pass18-daemon.tsv`) |
| `tools/sandbox.sh`, `tools/x` | sandbox Herdr on the cloudtop, fake keyboard and mouse |
| `tools/mac.sh`, `tools/install.sh` | sandbox Herdr on the Mac, install next to my-composer |
| `tools/backup.sh`, `tools/backup_filter.py` | the backup to GitHub (below): a filtered copy of the history, pushed by the session since Dor's word of 2026-11-23 (before: by Dor) |
| `tools/standin-clean.py` | takes every stand-in block out of the layout document by hand |
| `tools/my-composer-standin.patch`, `tools/my-spaces-status.patch` | two patches for Dor's own mods (MORNING.md, "Decided for you", item 10): the first not applied, the second applied in his dotfiles' working tree |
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
      pane as one of Herdr's agents is "part" in FEATURES.md; a pane by a split key
      (FB5, 2026-11-22; rebuilt on the layout document and then made simpler on
      2026-11-23) is installed and its two keys are in Dor's keys.json, and no key was
      pressed for it on the Mac yet; and what only Dor can try on the Mac's keyboard.)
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

**Where the loop stands (2026-11-23, late evening, after 21:00 UTC):**

- Pass 18 is closed and installed (its row in the table of passes; the thirteenth and
  the fourteenth install).
- Pass 19 is closed (20:50 UTC; the ledger: "Pass 19 closed"). It was NOT clean. Seven
  lenses ran over pass 18's fixes: pane, robustness, daemon, agent, protocol, rows,
  security. Thermo, performance, words-and-docs and tests did not: they would have
  looked at the tree pass 20 looks at, and run there. One high (19H1 = 19R1: the mod's
  bound keys died at ANY write of keys.json, a blank or a `touch` too). Mediums: 19A1
  (with two native panes in a tab the keyboard ended in the other pane's box after a
  reload), 19S1 (a paste over a selection landed in front of it when Enter came inside
  the clipboard's read, and that was sent or run), 19Q1 (Claude Code 2.1.330 keeps a
  recurring schedule 30 days, the daemon held it 7), 19D1 (old: a job a "!" line left
  running counted for nothing and ended with the daemon, unsaid). The rest low; the
  rows lens clean by the pass's bar. Every 19 item is `[x]` in the ledger.
- Two fixers, each with a "Left by …" section in the ledger: pane19 (19A1, 19A2, 19A4,
  19H2, 19H4: one answer to "which pane am I", `ownPanes`, asked by the keyboard, the
  Agent and `standsFor`) and d19 (19D1 to 19D6, 19Q1, 19S5: `mod/bridge.py` only). And
  the main session's own fixes: 19H1 and 19H3 (`mod/keymap.js`, 28dc13d), 19B1 (the
  card of a skill an MCP server serves), 19S1 to 19S4 (322ee34: `enterSpan`, `spans`,
  `addedTo`; the skill card's heading).
- 17A3 is closed by a live look (`[-]`): the app's list of agents draws "space · tab"
  only, and `pane.rename` sets the head the app draws over a pane when a tab holds
  two, nothing in the list. Nothing was built.
- d19, pane19 and the security lens each stood still for about four and a half hours
  on a tool call that never answered (from 15:22 to 15:46 UTC); found at 20:11 UTC,
  stopped and resumed, nothing lost. ("Rules of the loop" has what follows from it.)
- From Dor on the way, earlier that day: FB7 (the Quote button lost its background
  under the pointer): fixed, seen live. FB8 ("the tab completions stopped working"):
  the app builds its keymap anew when keys.json changes and drops the mod's keys; the
  session's own edit of his keys file had done it. Fixed (`mod/keymap.js`), seen live;
  its rest is 19H1. And his word "dude
  just do whatever. don't ask for my approval": the two split keys are in his keys
  file, the backup is pushed (1744 commits), and the calls that were listed as his
  are the session's now, said afterwards: 17A3 is closed; 15Q2 and FB3's further parts
  stay open.
- Installed: still THE FOURTEENTH install (2026-11-23 14:46 UTC, commit 234e0e5, by the
  session once his two live conversations were idle: `check passed`, `errors: []`,
  every installed file equal to `mod/`). The Mac has all of pass 18 and nothing of pass
  19's fixes (of the keys, only FB8's first half, `keysLooked`). The Mac stopped
  answering at about 15:00 UTC and has not answered since (asked every two minutes;
  the last look was after 21:00 UTC). THE FIFTEENTH INSTALL waits for it alone: the
  session makes it as soon as the Mac answers and his conversations rest, without
  asking, a backup first. Until then, on the Mac: a save or a `touch` of keys.json
  that changes nothing still kills the pane's bound keys (Tab, ↑, Esc) until a key
  changes or the mod is loaded again; with two native panes in a tab the keyboard can
  land in the other pane's box after an install or a reload; 19S1's paste race is
  open. Backups on the Mac: `~/.cache/my-claude-backups/before-install-1123a.*` and
  `before-install-1123b.*`.
- The app is 0.1.17 on Dor's Mac since 2026-11-23 11:03 UTC, and in the test app. Seen
  live there with pass 19's fixes: two native panes in a tab, the mod's files saved
  with the keyboard in either: what is typed next lands in that pane; another tab
  shown, the files saved, the tab shown again: the keyboard is in the pane it was in
  (19A1); letters typed in the first moments of a split go nowhere, not to the old
  pane's box; one native pane alone: the box's Tab completes as before; a touch, a
  blank, the same bytes of keys.json: Tab completes after each (19H1); `!sleep 90 &`:
  the slot's status says `shells: 1` after the line's own end and 0 once the job
  ended (19D1); Enter over a selection in a shell line ran the whole line (19S1's
  Enter alone); `errors` stayed `[]`. The Mac's second Herdr ended with the update and
  was not started again.
- Pass 20 is running (`tools/reviews/pass20.md`): all eleven lenses over pass 19's
  fixes, none of which a reviewer has seen. Pass 19's other four lenses (thermo,
  performance, words-and-docs, tests) run as part of it.
- Main: lint 0, node 4190, python 1329 (at 0365371 and after; b57c960 is the ledger's
  and pass 20's brief).
- Next, in this order: (1) pass 20's findings, fixed, each merge looked at live;
  (2) pass 21 if pass 20 is not clean; (3) the fifteenth install when the Mac answers;
  (4) the backup script again (`tools/backup.sh`) after a clean state.
- Unseen live, for a reviewer or for Dor: 19S1's race itself (a Mac's clipboard read;
  the test app is Linux); pane19's steps 4 to 6 (a jump from Herdr's list to each of
  two panes' agents, the same with `/agent off`, the app's restart with the split pane
  focused); d19's error row after `/exit` with a job left running; an install over a
  pane that holds such a job; a served skill's card; a recurring schedule past day 7.
  From before: a split key while the layout document cannot be read (the two lines of
  a pane that waits, the line of one that gave up, the replacement at the next try:
  new18's "Only live" list, by tests only); a split in a remote space; Dor's own key,
  pressed and held; every state of a paste still being read (Mac only: on Linux a
  paste is in the box before its key returns); a damaged conversation file's three
  error rows in the pane; the agent keys followed after a change of keys.json.
- Seen, not checked: after a sync the test pane's context meter read 6% where it had
  read 28% before (the daemon restarted into the new helper and resumed the session;
  no turn since).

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
| 15 | 2026-11-22 | no high; 3 medium (15H1: a bound key handed on was run by the app as a command; 15H2: a "!" line under a card was the card's "no"; 15Q1: a "!" line's output with `&`, `<`, `>`), 1 medium-low, lows; 41 entries. Robustness came back clean. The tests lens came last (15T: 522 single breaks of the pass's fixes, 65 that no test noticed, no test that pins a defect) | bang25 (the "!" mark, FB1), keys15, low15, cache15, pane15, wf15 (the workflow row, FB3), the main session. wf16 (the workflow view's next parts: merged at 6378b38 and seen live). tests15 (63 of the 65 breaks have a test, two judged equivalent). The last pass that was in the twelfth install, but for its tests lens. Open on purpose: 15P2 (low); 15Q2 (the session's call since 2026-11-23) |
| 16 | 2026-11-22 | not clean. 1 high by the definition, narrow and older than pass 15 (16R1: typed words lost when a server's request that takes no words was declined); medium: 16H1 (a Workflow card cut the args at 200 characters), 16Q1 (a run started again was told from the other run's file), and two narrow ones in the rows (16B1, 16B2); low-medium: 16A1 (Herdr rang over a zoomed pane in view), 16R2, 16H2; the rest low; 32 entries. Nine lenses ran: rows, pane, daemon, security, protocol, thermo, performance, robustness, agent. The words lens and the tests lens did not run: folded into pass 17 | wf17 (the card, the agent's sheet), q16 (a resumed run), t16 (`mod/workflow.js`, `mod/tasks.js`, "paused"), r16 (words at cards), d16 (a workflow's list logged as changed rows), a16 (the agent), the main session. All fixed. Beside it: split16 (FB5, a pane by a split key: `mod/newpane.js`, its first build, rebuilt in pass 17). Declined: 16B5 (low). Installed with the thirteenth install |
| 17 | 2026-11-22 to 23 | not clean. Ten lenses ran: words, pane, daemon, rows, robustness, agent, protocol, security, thermo, performance; the tests lens did not. 2 high by the definition, both narrow (17R1: an Enter pressed while a paste was still being read sent or ran what the box held later; 17S1: a folder whose `.git` is a pipe hung the start). 1 high by consequence in the split code of the day before, its condition not met in the live look (17R2, the same as 17H3: a leftover split pane at the app's start could close another conversation's pane). Medium: 17H2 (two split keys close together crossed), 17Q1 (an opened agent's sheet lost when the agent was retried). Low-medium: 17H1 (a "/" line in the box taken as the words of a "no"), 17H4, 17R3, 17S2, 17C1. The rest low; 46 entries, three of them a finding two lenses made. Rows, agent and performance came back clean by the pass's bar | split17 (`mod/newpane.js` rebuilt on the layout document: 17H2 to 17H4, 17R2 to 17R4), h17 (the Enter after a paste, what a "no" takes from the box, the usage-limit wait), q17 ("paused" is ended, an earlier try, "Claude:" on cards), a17 (the agent), d17 (the daemon: files opened only where they are files, a workflow's lists, its end line), c17 (a line above the box asks its own reason; `mod/askwords.js`; performance), the main session (17W3 to 17W6). All fixed but 17A3 (two native panes in one tab under one name in Herdr's list: closed by a live look on 2026-11-23, nothing built: pass 19's row). Beside it: sl17 (FB6: the status line under the box removed). Installed with the thirteenth install |
| 18 | 2026-11-23 | not clean. All eleven lenses, over pass 17's fixes, FB5 as rebuilt and FB6 (`tools/reviews/pass18.md`); the app moved to 0.1.17 under it. 1 of the "run unasked" class, narrow (18S1: an Enter in one motion with a paste carried out a "/" line the paste alone made); mediums 18H1 (a split-key pane that stayed was replaced at the next reload), 18R2 (the scripted send beside the Enter's rule), 18P1 (old: a card's rows of a blankless line, quadratic), 18C1 (a count kept in a tab's record never ended); high by the letter only through a damaged file: 18D1 (a resume that raised on an odd line: nothing started); the rows lens clean; 18A1 seen live not to happen. The tests lens in two halves: 288 single breaks, 65 that no test noticed, 46 of them real gaps | box18, split18, d18, a18, new18 (the split pane by deleting the choice split18 and a18 had mended), tidy18, tests18, testsd18, the main session (18Q1, 18Q2, 18W3 to 18W6, 18S2, 18P1). All fixed; 18A1 declined. Beside it, from Dor: FB7 (the Quote button's background), FB8 (the mod's keys after a change of keys.json: `mod/keymap.js`). All of it is installed (the thirteenth and the fourteenth install) |
| 19 | 2026-11-23 | not clean. Seven lenses ran, over pass 18's fixes (`tools/reviews/pass19.md`): pane, robustness, daemon, agent, protocol, rows, security; thermo, performance, words and tests did not and run in pass 20. 1 high, by FB8's own weight (19H1 = 19R1: the mod's bound keys died at any write of keys.json, a blank or a `touch` too; FB8's fix looked at the app's keys, which read the same after such a write); mediums 19A1 (with two native panes in a tab the keyboard ended in the other pane's box after a reload), 19S1 (the "run unasked" class, narrow: a paste over a selection landed in front of it when Enter came inside the clipboard's read), 19Q1 (Claude Code 2.1.330 keeps a recurring schedule 30 days, the daemon held it 7), 19D1 (old: a job a "!" line left running counted for nothing); the rest low; the rows lens clean by the pass's bar (one low, 19B1: the card of a skill an MCP server serves) | pane19 (the keyboard with two native panes in a tab: `ownPanes`, one answer to "which pane am I"; 19A1, 19A2, 19A4, 19H2, 19H4), d19 (`mod/bridge.py`: 19D1 to 19D6, 19Q1, 19S5), the main session (19H1, 19H3, 19B1, 19S1 to 19S4). All fixed, every item `[x]`. Beside it: 17A3 closed by a live look (the app's list of agents draws "space · tab" only). Three agents stood still for four and a half hours on a tool call that never answered; nothing lost. None of it is installed: the Mac has not answered since about 15:00 UTC, and the fifteenth install waits for it |
| 20 | 2026-11-23 | running. All eleven lenses, over pass 19's fixes (`tools/reviews/pass20.md`); pass 19's other four lenses (thermo, performance, words-and-docs, tests) run as part of it; the goal is a clean pass | |

Highs per pass from the fifth on: 8, 5, 5, 2 (+1 structural), 2 (+2), 3 (+1), 1, 2, 4,
5, 0, 1, 2, 1, 1 (pass 18: 18S1; 18D1 and 18P1 are high by the letter in a state only a
damaged file or a megabyte line with no blank makes; pass 19: 19H1). Open items of a pass:
`grep '^\[ \] 9\|^\[~\] 9' tools/reviews/findings.md` (for
pass 9; the same for the others). Open on purpose and low, as pass 20's reviewers are
told: 18A1 (seen live not to happen on 0.1.17), 17A3 (closed by a live look: the app's
list draws "space · tab" only), 15P2, 15Q2
(the session's call), 16B5, 14P3, 14A2, 14H5's bound and
chord, 13C4, 13H6, 12H1b, 11P6, 10H3, 10P3, 11H9's `shellLine`, 11R3 / 11C4's shared
draft, 11C8's write order, Esc held, 14B1's same-length files behind the log's cut, and
what each "Left by" section of passes 16 to 19 lists as seen and not fixed. Of pass
19's, in short:

- The keys (19H1): a keymap the app builds anew with no write of keys.json at all is
  not covered (none is known).
- The keyboard with two native panes in a tab (pane19): two panes opened alike (two
  with one slot, two without props in a tab) get the keyboard after a save only once
  an Agent holds one of them (some seconds), or by a press with the Agent off: before,
  the last copy to start took it 80 ms on. A copy opened with a slot whose document
  cannot be read at its start, and that does not know its tab, gets the keyboard when
  it learns the tab (one to two and a half seconds; it was 80 ms). Letters typed in the
  first moments of a split go nowhere (seen live). A recording without a slot beside
  the tab's pane is still one of "the tab's own": neither is sure of its pane then.
- A pane by a split key (pane19): a key within a second of a save waits the second
  out; a document more than a second behind still gives two panes (never seen: 14 ms).
- The box (19S1, 19S4): assumed, not seen on a Mac: the kit's Enter writes its break
  over what is selected and leaves the cursor behind it (the stub does).
- The skill card (19B1, 19S2): whether such an ask reaches him at all is unverified
  (it needs an MCP server that serves skills); the card was not seen live.
- The daemon (d19): a job that left its line's group (`!setsid server &`) is counted
  by nothing; one whose output is not attached (`!server >/dev/null 2>&1 &`) outlives
  the daemon, as before. Closing the pane is not a word to end a job: a daemon that
  holds one stays a day unread, its pane closed or not (decided by d19; five minutes
  for a closed pane is one word in `should_reap`). A schedule that says "0 = never" is
  given 30 days. With Claude Code 2.1.328 (no `maxAgeMs`) a recurring schedule is held
  30 days though that build ends it after 7. Unverified: the server config
  `tengu_kairos_cron_config` may override the 30 days. `Cut.flags()` passes no `at`
  that begins with a dash, silently: the cut is then not told to Claude Code. The
  values of `--model`, `--name`, `--permission-mode`, `--effort` are unchecked for a
  leading dash (each takes a value). `store.js` "reaped" says "Its schedule ended with
  it" and nothing of a job (the daemon's own line does). `test_d18`'s header still
  says "some 560 starts" (577 now).

Of pass 18's, in short:

- The box (box18): "/mode " typed, "bypass" pasted and Enter in one motion is carried
  out, and "!echo " with a paste runs with what the paste brought (the same kind, by
  the rule); a path with words pasted into an empty box with Enter in one motion is
  held back once; a read the app dropped keeps a "no" with words from going for up to
  12 s; the three lines open "Not sent:" over a shell line and a "/" line too.
- A pane by a split key (new18): a document over a second behind the layout with a key
  pressed in that second gives one empty conversation too many (never seen: 14 ms); a
  leftover `new` pane in another machine's tab waits out its minute; after a reload a
  pane that said a line is blank for 2 s again; in a space whose document can never be
  read a split key gives only the pane that says so.
- The daemon (d18, testsd18): a slot's own `meta.json` that is a list raises. (Mended
  in pass 19, and no longer open: a NaN, an Infinity or a `1e999` that went into the
  log as a word that is no JSON, 19D2; `read_history` raising on a compaction whose
  `preservedMessages.uuids` is a number, 19D3; `replay_workflows` on a run's answer
  whose `message` is a word, 19D4.)
- The agent (a18, after new18): a recording that stands before a propless pane in its
  tab is still taken for the tab's pane; with a split pane in the middle of a tab,
  `pane.go` past the edge pane lands on its block (AG1's limit).
- The tests (tidy18): `keys15-handed`'s `execs` is always empty, so its check cannot
  fail.
- FB8: the installed fix looks at the app's keys, so a keymap the app builds anew with
  the keys unchanged is not covered. One such case is known since the evening of
  2026-11-23: a write of keys.json that changes no key (the same bytes, a `touch`). It
  became 19H1. The mend (`keysWatched`: each pane waits for a write in the app's
  folder; seen live: a touch, a blank, the same bytes: Tab still completes) is
  committed (28dc13d) and waits for the fifteenth install.

Of pass 17's, in short:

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

The tests on main, 2026-11-23, after pass 19's last merge (d19, at 0365371): lint clean,
node 4190, python 1329, all green (python two to four minutes alone; beside other agents'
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
- **An agent that stands still says nothing.** On 2026-11-23 d19, pane19 and the
  security lens each waited about four and a half hours on a tool call that never
  answered (from 15:22 to 15:46 UTC until 20:11 UTC); they were stopped and resumed,
  and nothing was lost but the time. Since then the main session keeps a check in the
  background of how long ago each agent last wrote, every twenty to forty minutes,
  and the briefs say "one step per command".
- Fixers are merged into `main` one by one, each merge a command of its own or chained
  with `&&`: a `git merge … ; next` went on after a conflict and committed the
  conflict marks (LOG.md, 2026-11-22, second half). The backup (`tools/backup.sh`) is
  pushed by the session since Dor's word of 2026-11-23.
- The Mac's live app has the build of 14:46 UTC on 2026-11-23 (commit 234e0e5, the
  fourteenth install; the thirteenth, at 13:18 UTC, was made at Dor's word before a
  pass came back clean). What is fixed after it goes in with the next install, which
  the session makes without asking after each clean state: the tests green, a clean
  tree, his conversations at rest. The fifteenth (all of pass 19's fixes) waits for
  the Mac alone, which has not answered since about 15:00 UTC on 2026-11-23: it is
  made as soon as the Mac answers and his conversations rest, a backup first.
- Dor's word of 2026-11-23 ("dude just do whatever. don't ask for my approval"): a call
  that was listed as his is made by the main session and said afterwards, in
  MORNING.md's "Decided for you, say if you want otherwise". Whatever is overwritten
  for it gets a backup first (his keys file: `keys.before-1123.json`).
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
- What pass 18 and its day taught, as pass 19's reviewers are told
  (`tools/reviews/pass19.md`):
  - **A narrow door opened by the fix before it.** Since pass 12 nearly every serious
    finding was that, or an old hole in a corner no lens had walked (18S1: the fix of
    17R1 guarded "!" and not "/"; 18P1: a loop nobody had timed). For each fix, ask
    what it changed for the callers and the states it was not written for.
  - **A count is a guess.** A rule that rests on timing, on order or on a count is
    suspect: look for the fact that would make it exact, and where the code already
    has that fact, a guess beside it is a finding. `unknown` counted copies against
    documents and never ended; the whole choice it served was deleted.
  - **State kept to make a choice safe is a cost.** Ask of every remembered thing what
    would break if it were not kept, and whether the choice that needs it buys
    anything. "A pane that could not be replaced goes on by its tab" needed `r.kept`,
    `stay`, `unknown` and `staysAs`, and bought nothing: where the document cannot be
    read, no conversation can be started either.
  - **A claim never seen live.** A claim about Claude Code or about the app that was
    never checked against the binary's text or seen live was wrong twice: "paused",
    and "the app drops every copy's calls when one closes" (not so on 0.1.17).
  - **What the app does by itself between the mod's steps** was the day's worst miss:
    the app builds its keymap anew when keys.json changes and drops what the mod bound
    (FB8). No test and no lens had the app's side of it. So list what the app or
    Claude Code can do by itself between two of the mod's steps (a file of the app's
    changing, a reload, a copy closing, an update, a restart, a document written by
    another writer), and what the mod holds that such a moment makes stale.
  - A finding is confirmed by running where the code can be run; a lens that comes
    back clean says what it ran.
- What pass 19 taught, as pass 20's reviewers are told (`tools/reviews/pass20.md`):
  - **An old hole in a function three passes had read.** 19S1 was the Enter's own
    line break over a SELECTION. The texts before and after cannot always say which of
    two line breaks Enter wrote; the cursor can. Where the code already has the fact,
    a guess beside it is a finding.
  - **A claim true of one build is a claim about that build.** A schedule's seven days
    were read from 2.1.328's text, and were false of 2.1.330 two days later (19Q1). It
    is the third claim about Claude Code or the app that was wrong, after "paused" and
    "the app drops every copy's calls when one closes".
  - **What the app does at a moment the mod does not control** was the pass's worst
    again: the app builds its keymap anew at EVERY write of keys.json (FB8, 19H1).
  - **A reviewer's fix is walked before it is taken.** The security lens' fix for 19S4
    was "the box still begins with the line of the press". It broke `!echo ⌘V x⏎`, a
    paste at the cursor inside his line with words typed behind it, which 17R1's walk
    has going. The rule kept: each paste only added, behind what he began the line
    with (`addedTo`).
  - State kept to make a choice safe is a cost, and pass 19 added some: `boxmarks.js`
    `spans`, what a copy knows of its own pane (`keyboard.js`), the daemon's
    `shells_held`. Pass 20 is told to ask of each what would break if it were not kept.

### The list

Done since this list was last written: pass 19 and its fixes (two fixers and the main
session), 17A3 closed by a live look. They are in the table of passes and in "Where
the loop stands". Not done: the fifteenth install (the Mac does not answer).

1. Pass 20 (`tools/reviews/pass20.md` is what its reviewers are told besides the
   brief): all eleven lenses, the tests lens last and alone. It is running. Record it
   in the ledger, fix what it shows, look at each merge live. Pass 21 if it is not
   clean, and again until a pass is. 15P2 stays queued (low, behind a server flag).
2. The calls that were Dor's and are the session's since his word of 2026-11-23, said
   afterwards in MORNING.md ("Decided for you, say if you want otherwise"): 17A3 is
   closed (looked at live: `pane.rename` changes nothing in Herdr's list; nothing
   built). Open: 15Q2 (whether a "!" line makes Claude answer) and the workflow view's
   further parts (a `/workflows` sheet, Stop from the row).
3. To look at live, where the test window can make it: a split key with herdr-core
   stopped (new18's "Only live" list: the two lines, the replacement at the next try,
   the last line after a minute); a resume of a conversation with one line damaged by
   hand (d18: how the three lines read as rows); a line above the box leaving with its
   file; a failed "Read again"; Esc in a form's field under a sheet; the lines of r16
   other than the form's. Of pass 19: the row "What `!sleep 300 &` left running ended
   with Claude Code." after `/exit` (an error row, and again behind its message after
   the next wake); an install over a pane that holds such a job (the pane stays on the
   older daemon until the job is over); a recurring CronCreate under 2.1.330 (`status`
   says `scheduled` on day 8); pane19's steps 4 to 6 (a jump from Herdr's list to each
   of two panes' agents, `/agent off`, the app's restart with the split pane focused)
   and its step 10 (the tab's entry removed from `shared("my-claude.tabs")`: the tab's
   pane shows its own conversation). Not makeable at will: "paused", an amber "blocked", an
   "earlier try", "waiting · resets in …". Not makeable on Linux at all: the states of
   a paste still being read (the three "Not sent: the paste …" lines, "Not answered: the
   paste is still being read …"), 19S1's race, a served skill's card (it needs an MCP
   server that serves skills). The Mac's own, for Dor (MORNING.md, "Only you can do
   or see"): the split keys pressed and held, a split in a remote space, Cmd+V of a
   large screenshot then Enter, the same file pasted twice, "/mode bypass" pasted with
   Enter in one motion, a zoomed pane and Herdr's ring; and after the fifteenth
   install: a word selected in the box, Cmd+V over it and Enter in one motion (19S1),
   two native panes in a tab after an install (type without clicking; a jump from
   Herdr's list to each pane's agent).
4. With the Mac: the Mac's keys nobody could press in the sandbox (Cmd+V in a field of
   a form or of a sheet, and in the find bar); 7A3's and 8A1's layout documents in the
   second Herdr (`tools/mac.sh up` starts it again: it ended with the app's update on
   2026-11-23); of the remote helper's trial what was not tried on 2026-11-21: a paste,
   a picture, a "!" line, a dropped link.
5. The fifteenth install (`tools/install.sh`) as soon as the Mac answers: it has not
   since about 15:00 UTC on 2026-11-23. It brings all of pass 19's fixes. After it, an
   install after each clean state: the tests green, the tree
   clean (never while a fixer's branch is half merged: the install takes whatever
   `mod/` holds) and Dor's running conversations at rest by Claude Code's own word.
   Made by the session without asking, as the fourteenth was; a backup of the installed
   mod on the Mac first (`~/.cache/my-claude-backups/before-install-<date>*`). The
   daemons behind his panes are the fourteenth install's until it: they count no job
   a "!" line left running, so the fifteenth install's reload still ends such a job
   unsaid (19D1 as it was). After an
   install's reload a conversation whose tab is not shown has no pane looking at it,
   and its resting daemon ends itself after half an hour: by design, it starts again
   with the same conversation when the tab is shown. Still owed after a restart of the
   app: read `shared.json` (`my-claude.tabs`) and the slots' list for a conversation
   nobody asked for (the app restarted on 2026-11-23 at its update; not read since).
6. The backup again (`tools/backup.sh`) after a clean state: it was last pushed on
   2026-11-23, at 1744 commits.
7. The slow opening of a pane without props on his window (5I2): each pane writes how
   its opening went (`~/.config/herdr-app/data/my-claude/opening-<slot>.json` on the
   Mac); read it after the next time one of his claude tabs was shown following an
   install or a start of the app, and fix what it shows.
8. For Dor: nothing waits for an answer since 2026-11-23. MORNING.md says what was
   decided for him and what only he can do or see; the ledger has the "For Dor", "to
   tell Dor" and "From Dor" entries.

Backup (asked by Dor, 2026-11-19): `tools/backup.sh` pushes a copy of the history to the
private github.com/dorshinar/native-claude-herdr (main, never forced, and the agents'
branches). The copy has one identity on every commit (Dor Shinar <dors718@gmail.com>;
this repository's own commits up to that day carry the machine's default one) and leaves
out the screenshots early commits carried under shots/. This repository has no remote on
purpose: a plain `git push` would send the history as it is. It was run after every merge
until 2026-11-21; from then the session could not push (ssh was denied in its sandbox),
and after the sandbox went off on 2026-11-22 it did not push without Dor's word. That
word came on 2026-11-23: the backup was pushed that day (1744 commits), and the session
pushes it itself since.
New commits here are made under the personal identity (the repository's own git config).
Names (the repository's, `my-claude`) are to be changed later, his word.

Also from Dor's hands on it (2026-11-18): the key `cmd-shift-j` opens a native tab; a pane
starts in the folder of the terminal he was in, in auto mode, on his settings' model;
`my-spaces` shows the pane's status (applied on the Mac on his word). Things only he can
try: Cmd+V of a picture, typing on the Mac itself, the agent keys from his keyboard.

From Dor on 2026-11-22 (the ledger's "From Dor" entries): FB1 the "!" as a mark beside
the box, FB2 a sheet's text that took no selection, FB3 the workflow view, FB4
selecting by double click and drag, FB5 "open it like any other pane in herdr, for
example like cmd+d or cmd+shift+d": a pane by a split key. On 2026-11-23: FB6 "we can
remove the claude statusline from our ui": the status line under the box is gone. FB7
"the quote button loses background on hover": it keeps it. "when you get a chance,
install the latest build on my mac": the thirteenth install. "dude just do whatever.
don't ask for my approval you're on bypass permissions": the two keys for FB5 went into
his keys.json (`cmd-alt-j`, `cmd-alt-shift-j`), the backup was pushed, and the calls
that were his are the session's. FB8 "I think the tab completions stopped working, check
that": that edit of his keys file had dropped the mod's keys; fixed in `mod/keymap.js`.
