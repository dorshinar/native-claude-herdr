# Pass 23 (2026-11-24): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD. Note
  the HEAD you start at (`git rev-parse --short HEAD`); main may move while you work:
  run your probes on a `git archive` copy of that HEAD in a folder of your own (the
  whole tree: the python suite needs `tools/` and `ref/`; `ref/gpui-kit.d.ts` is not
  checked in: copy it from the repo's `ref/` where a test asks for it).
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Pass 22 (everything from `# Pass 22` to the end) ran every lens and was NOT clean:
  THREE HIGH, the first since pass 19, all three in old diagram code that no pass had
  walked: 22S1 (a gantt's and an xy chart's tick loops had no end of their own: a task
  of 99,000,000 days, an axis of 400 digits), 22P1 (22S1's own fix asked only whether
  the FIRST mark moves: an axis across a power of two), 22P2 (a sequence message's
  pattern let four of its parts take the same blanks: 250 blanks, 3.8 s; 500, no end).
  Each one: three lines of text in Claude's answer, the row's drawing never returns,
  the pane stands still, and again at every start of that conversation. Mediums: 22H1
  (the held line dropped where the log comes in pieces), 22Q1 = 22B5 (a run learned
  only from the system's lines: a conversation read back showed one run's status over
  another's report), 22B1 (a notice of a task that goes on was taken for its end),
  22T1 (the xy half of 22S1 not pinned), 22W1 (the documents); lows. Everything was
  fixed the same night by the main session and one fixer (d22: "Left by d22"), and
  the fixes made AFTER a lens reported were seen by no reviewer of that lens. That is
  this pass's work: check that the fixes of pass 22 in your lens hold and did not
  break something else, then look for what is still wrong.
  Do not report an open or a declined item again unless you have a new argument (open
  on purpose or declined, low: 22A1 (two far machines: a trade), 22W8's fence, 22C's
  "Left" (`noteOf` on the record, the run checks' helper, `flowchart` asked three
  times, the task-ends rule as pure functions), 22T's last line (mutants with no
  reachable state), 21S4, 20A3, 20A2's remainder, 20P1, 20C1, 20C3, 20C6 and the rest
  of 20C2 and 20C4, 21C's "Left", 21Q3's "Left", 20H1 = 20R1, "/m" + "ode bypass" and
  the 44 cells of 22S's table (his own Enter on his own whole line, the paste behind
  it), 18A1, 17A3, 15P2, 15Q2, 16B5, 14P3, 14A2, 14H5's bound and chord, 13C4, 13H6,
  12H1b, 11P6, 10H3, 10P3, 11H9's `shellLine`, 11R3 / 11C4's shared draft, 11C8's
  write order, Esc held, 14B1; what each "Left by" section lists under "Open", "Still
  open", "Seen, not fixed", "Not fixed", "Not done", "Worse", "Found and left open" or
  "Left as is"; what "Left by bang25" and "From Dor" say is the kit's and cannot be
  mended). DECLARED in pass 22 (22C3): a task's runs are told by their NAMES
  (`run_id`, `origin.runId`); where no run is named a message is taken for the task's
  one end; an order of SEVERAL UNNAMED runs is on no wire this pane meets and is not
  a finding. A fix that does not hold is a finding (name the item's id).
- The goal of this pass is a CLEAN pass. Twenty-two passes found less each time but
  never nothing, and pass 22 found MORE than the two before it. What they teach: (1)
  THE GROUND, NOT THE DIFF: every lens of passes 12 to 21 looked at what the last pass
  had changed, and the three highs of pass 22 stood in code nobody had changed since
  it was written. They were found by two reviewers who were told to walk a CLASS of
  fault over the whole of `mod/` (numbers at their ends in every kind of diagram;
  every loop and every pattern whose bound comes from content, 361 patterns and 192
  sources, each run in a process of its own). So in this pass every lens spends its
  first half on its class of fault over the whole ground of its files, by program
  (grep for the shape, then run each hit with hostile input), and only its second
  half on pass 22's diff; (2) a fix of a "never ends" is itself suspect until every
  iteration is bounded by a COUNT (22P1: the fix of 22S1 guarded the first step and
  lasted three hours): for each such fix ask "what input passes the guard and still
  does not end"; (3) a rule that rests on timing, on order or on a count is suspect:
  look for the fact that makes it exact (21Q1; and 22C3 DELETED the counts three
  passes had mended); (4) state kept to make a choice safe is a cost (new in pass 22:
  the box's `undone` and `rewritten`, a landing mark's moved start; the store's
  `words`, `runs` as a set, row keys by run; the card's `…|of`; the daemon's
  `lines_say` wait and its second look at a group that refuses a signal); (5) a claim
  about Claude Code or the app that was never checked against the binary's text or
  seen live was wrong five times; a stand-in is not Claude Code, and the test stub's
  undo places the cursor by hand (22T6); (6) a reviewer's smallest fix can break what
  an earlier pass pinned: run the nearest walk or table over it; (7) a mutant that
  lives is a finding of its own kind (pass 22: 50 of 95 lived in the JS, 19 of them
  through branches a person reaches; all pinned now). So: a finding needs a state a
  person can reach and a consequence he would meet, CONFIRMED BY RUNNING where the
  code can be run (a probe under your own folder in `/tmp`; anything that may not
  come back runs in a process of its own under `timeout 10` with
  `--max-old-space-size=256`: exit 124 or 134 is your finding); "read only" findings
  are for what cannot be run, and say why; walk the corners by TABLE where your lens
  has kinds × doors; and list, for your lens, what the APP or CLAUDE CODE can do by
  itself between two of the mod's steps and what the mod holds that such a moment
  makes stale. Report what you tried and found sound as carefully as what you found
  wrong: a lens that comes back "clean" must say what it ran.
- A LIVE FACT the test stubs do not show (15H1): a key the mod binds in a key context
  around a kit field is the mod's before the field sees it; a bound chord does not
  also arrive as a key going down; an action no handler takes is carried out by the
  app as the mod's command of that name (or fails with a toast). The stand-in context
  throws on `cx.propagate()`. Judge by it where your lens meets a key.
- More LIVE FACTS (2026-11-22 and 23; the ledger: "From Dor: FB5", "The app moved to
  0.1.17 under the pass", "18A1", "From Dor: FB8"): the app is Herdr 0.1.17 (the
  person's Mac and the test app); `props()` of a prop-less mod pane is null; a pane made
  by `pane.split` runs its `init` 1 ms after the ask and is listed in `panes()` 65 to
  85 ms later, focused; at a hot reload every copy starts anew and finds itself listed
  at `init`; at the app's start the copy in the shown tab finds every pane listed at
  `init`, and a copy in a tab not shown starts when its tab is first shown (so after a
  reload a conversation whose tab is not shown has no pane looking at it, and its
  resting daemon ends itself after half an hour: seen 2026-11-23, by design); copies
  share the module's state; a pane's id is the same before and after the app's
  restart; the machine's LAYOUT DOCUMENT (`doc.get` of `herdr-app` through the core)
  holds every pane's block with its id and the props it was made with, 14 ms after a
  split's command returned; a copy can replace a pane by `pane.split {pane, …props}`,
  `pane.swap {pane, target}` and `pane.close {pane}`; the room of a pane that closes
  goes to the pane before it; a pane's close does NOT stall the other copies' calls
  (two splits in mid-turn: the first pane's text went on within 2 s); THE APP BUILDS
  ITS KEYMAP ANEW WHEN keys.json CHANGES, and what a mod bound with `cx.bind_keys` is
  gone from then on, with no word of it (`keys()` shows the app's own keys); 0.1.17
  has `pane.rename` and `pane.resize`, and a pane has a `name`.
- More LIVE FACTS seen on 2026-11-23 in the test app (0.1.17): a write of keys.json of
  ANY kind (a row, a blank, the same bytes, a bare `touch`) drops what a mod bound, and
  `watchFolder(appHome())` reports each such write; with two panes in a tab the app
  draws a head over each pane (the mod's name, or the block's `title` after
  `pane.rename`), and the app's list of agents draws "space · tab" only; after a
  reload the keyboard stays in the box of the native pane it was in, in a shown tab
  and in one shown again later (19A1, seen with two panes); letters typed in the first
  moments of a split go nowhere (not to the old pane's box); Enter over a selection in
  the box sends the line with what was selected; `!sleep 90 &` leaves `shells: 1` in
  the slot's status after the line's own end. NOT seen live: the Mac's clipboard race
  (19S1 is a Mac-only state: the test app runs on Linux, where a paste is in the box
  before the key returns), a served skill's permission card, a schedule past day 7.
- LIVE FACTS of the evening (the test app, 0.1.17; the ledger's "## 20H" and "Pass 20
  closed"): for every Enter the kit's field says "change" BEFORE "submit", in the same
  millisecond, and it says "change" also where the key wrote what stood there (Enter
  over a selected line break); a mod can write a file under the app's home
  (`fs.writeFile(appHome() + …)`), not under `/tmp`; haiku in plan mode is answered by
  `claude-sonnet-5-5` (the turn's `message.model`; `init` still says haiku) and Claude
  Code then says a window of 1,000,000 (`maxTokens`, `contextWindow`); a change of the
  helper's file under a pane whose daemon holds a "!" line's job leaves the daemon in
  place and the line over the box says so; a short turn streams and ends as before the
  flusher's change.
- LIVE FACT of 2026-11-24 (the ledger's "Live looks after pass 22's fixes and d22"):
  `!sleep 300` in the foreground, then /exit: the line's row has its end ("exit -15"),
  then the row "`!sleep 300` ran, but Claude was not told: Claude Code is not running",
  then the conversation sleeps; the slot ends on `shells: 0`, `shells_ended: true`.
- LIVE FACTS of the night of 2026-11-23 (the test app, 0.1.17; the ledger's "Live
  looks after a21 and d21"): the id `pane.split` answers is not the id `pane.close`
  takes for that pane (the focused pane's id from the app's status is); a daemon whose
  "!" job ended by itself is replaced 20 to 30 s later with nothing said, and the line
  over the box goes; a daemon ended with `kill -9` under a running "!" line: the next
  message starts a new one and a row names the line; a one-line row of the daemon's is
  drawn as plain text (a fence's backticks show as written). REAL recordings with run
  ids: `fixtures/rows.jsonl` (one task id, two runs, two ends, no message),
  `fixtures/background.jsonl` (an end's line and, 75 lines later, its message, both
  naming one run), `fixtures/subagent.jsonl` (an end Claude waited for: the line alone).
- What is new since the reviewers of pass 22 looked (`git log --oneline f195d74..HEAD --
  mod`, `git diff f195d74 HEAD -- mod/<file>`; each lens' section in the ledger says in
  its first line which HEAD it looked at: f195d74 or e411047). By area, with the
  ledger's section that describes it:
  - **diagrams** ("## 22S", "## 22P"; 22S1, 22S2, 22P1, 22P2, 22P4):
    `mod/mermaid-scenes.js` `timeTicks` (not finite: no ticks; every loop ends at
    `TICKS_MOST` = 64 marks and where its step does not move the mark; the month loop
    breaks on `!(at <= max + 1)`), `layoutGantt` (null for times no Date holds:
    `DATE_MOST`); `mod/mermaid-layout.js` `layoutXY` (null for bounds that are no
    finite numbers, a step that is none or does not move, more than 100 steps; each
    mark made by its number, `lo + i * step`, 102 at most, and a mark that did not
    move makes no chart), `parseSequence`'s message pattern (no two parts share the
    blanks: the names trimmed in code, the activation's sign taken off the second
    there), `sourceSize` (`LARGE.line` = 1000: one longer line makes a source large in
    every kind but a flowchart).
  - **the box** ("## 22H", "## 22C", "## 22W", "## 22S"; 22H2 to 22H4, 22C1, 22C2,
    22W6, 22S5): `mod/boxmarks.js` `read(now, own, caret)` and `editAt` (a change that
    only put in or only took out is read where the cursor stands), `undone(now,
    caret)` (the short way is not taken where the change puts back, in one step, every
    remembered span), `rewritten(caret)` (a key that wrote what stood there inside a
    landing mark: the mark loses its `was`), `across` (words put in right at the start
    of a mark that has a selection stand in front of it); `mod/composer.js` `marksTo`
    (the caret), `changed` (`marks.rewritten`), `pressedOn`'s landing (a file a slow
    read attached to a "/" line or a shell line: `WITH_FILE`, not "press Enter
    again"), `submit` (a bare shell line is asked of the text Enter was pressed on).
  - **the held line** ("## 22H", "Left by d22"; 22H1, 22D2): `mod/main.js` `heldSaid`
    (not while `session.behind`); `mod/transport.js` `renew` (while something is held
    the asking goes on through a turn and under a card).
  - **rows and the store** ("## 22Q … 22B", "## 22C", "## 22P", "## 22S", "## 22W";
    22Q1 to 22Q3, 22B1 to 22B5, 22C3, 22P3, 22S4, 22W8, 22W9): `mod/store.js`: a
    task's runs by their names ALONE (`known`: the line said this run's end, or, no
    run named, the task has ended; `again`: the task is on a later run; the counts
    `noted` / `told` only name rows where no run is named); the message keeps its run
    and clears `OF_AN_END` where it names a later one; `task_started` clears where it
    names another run than the task's or a run of a task that says ended
    (`SAYS_ENDED`); `OF_AN_END` with `counts` and `failures`; an end's row keyed by
    the run on both the line and the message (`noteOf`; `runs` a set, added to in
    place); a `<task-notification>` with a task id and no `<status>` is a note of its
    own (`<id>#word`), no end; `skillCall` for Claude's own Skill calls only, cleared
    in `assistant()` and at a turn's end; the daemon's `error` note with `left` and no
    `stayed` is a warning; `mod/rowparts.js` `plainNotice` and `mod/transcript.js`
    `noticeRow` (a plugin's note, what a watch saw, a peer's message, a task's
    sentence: plain lines, never markdown, in the row and in find).
  - **cards** ("## 22S", "## 22W"; 22S3, 22W7): `mod/asks.js` `keptOf(v, id, req)`;
    `mod/askwords.js` ("Its version is …."; "The skill that loads is not the one named
    above: "…".").
  - **the daemon** ("Left by d22"; 22D1, 22D3): `mod/bridge.py` `Daemon.lines_say` (the
    end waits, 1.3 s at most for all together, for the threads of the "!" lines whose
    shells it ended to write their rows' ends, before `shells_ended` and
    `bridge_exit`; a deaf line, the asking thread and a thread not yet started are not
    waited for), `end_shells` (a group that refuses a signal counts as deaf only if it
    still refuses 20 ms later, one look for all).
  - **tests**: `test/h22-box.test.mjs`, `h22-held`, `b22-rows`, `s22-diagrams`,
    `s22-pane`, `t22-add`, `t22-box`, `t22-held`, `test/test_d22.py`, d22's node tests;
    five tests of pass 21 written with run ids (22C3). The mutation tables of pass 22:
    `/tmp/p22-tests/mutation-table.tsv` (JS), the daemon half's in the ledger.
  - **NOT changed in pass 22**: `mod/agent.js`, `standin.js`, `agentkeys.js`,
    `agentswitch.js`, `agentlists.js`, `agentabsent.js`, `newpane.js`, `keyboard.js`
    (the agent lens of pass 22 was clean at f195d74: "## 22A").
  - **the documents**: `MORNING.md`, `PLAN.md`, `FEATURES.md`, `LOG.md` as docs23 left
    them on 2026-11-24, written over main at bd7da5d (its commit: `git log --oneline
    --grep docs23 -1`; the ledger's last "docs" note says what the main session changed
    in them since). They say pass 23 is RUNNING and d23 is not merged; each line they
    quote from the pane was held against `mod/` at 1ccb696 (the same code); what MORNING's first screen
    says the installed build still does was run against the code of 234e0e5 (LOG.md's
    last section says how).
  - **installed**: the person's Mac has the FOURTEENTH install (2026-11-23 14:46 UTC,
    commit 234e0e5): nothing of pass 19's to pass 22's fixes but FB8's first half; it
    HAS the three highs of pass 22. The Mac has not answered since about 15:00 UTC on
    2026-11-23; the fifteenth install waits for it.
  A REAL run's events and files are in the repo: `fixtures/workflow.jsonl` (recorded on
  2.1.330), `fixtures/workflow-run/`. Earlier passes' probes are under `/tmp/p21-*/`
  and `/tmp/p22-*/` (each lens' folder): reuse them, especially `/tmp/p22-perf/`
  (`regex-scan.cjs`, `regex-time.cjs`, `cases-*.mjs`, `run-cases.mjs`: the walk of
  every pattern and every kind of diagram) and `/tmp/p22-sec/src/test/p22-extreme.mjs`.
  Your own folder is `/tmp/p23-<lens>/`; a daemon of your own runs on a slot name
  starting with `p23-`.
- Claude Code on this machine is 2.1.330 since 2026-11-22 (the person's conversations run
  it). The text of its binary is in `/tmp/p9-proto/s330.txt` when it exists
  (`s328.txt` beside it is 2.1.328, what the code's comments cite): greps over them run
  under `timeout`. A claim about Claude Code is checked against 2.1.330's text now.
- The OS sandbox that wrapped every Bash command is OFF since 2026-11-22: nothing but
  these rules keeps a command of yours in its place. You write only in a folder of your
  own under `/tmp` (`$TMPDIR` is unset: name the folder). Never write under
  `~/.local/state/my-claude`: the person's live panes run the helper from there (8S1).
  Start, use and end a daemon of your own within ONE command. The whole suite is green
  (node 4448, python 1419, or a few more; python takes two to four minutes alone: bound it
  with `timeout 540`; its own limit is 480 s): a test that fails is a finding.
- A test that passes or fails by a few microseconds tells nothing by its count of reruns:
  `test_link11.py`'s "a log that starts over" failed seven runs of eight and passed
  whenever the call under test was wrapped (a thread's line landing inside it). Find the
  other thread, do not count.
- **Every command has a bound** (`timeout 120 …`, the tool's own timeout). A probe that
  may block on a fifo, a `wait`, a `read` or a socket ALWAYS runs under `timeout`. If
  you have worked for forty minutes, stop probing and report what you have.
- Never end a process you did not start (and never one whose pid you got from `pgrep`);
  never `pkill` by command line. Never look under `~/.claude`, under `~/.config`, or
  under the slots of `~/.local/state/my-claude/slots/` (they hold the person's
  conversations). Never start an app, a terminal or `claude`; a daemon only from a copy
  of your own, with `XDG_STATE_HOME` set to a folder of yours under `/tmp` (without it
  the slot is made under the person's real state folder), on a slot name starting with
  `p23-`, with a stand-in for `claude` as the
  python tests have, ended by you by pid. Never run `xclip` (on this machine it sets
  the person's own clipboard). Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
- **One step per command.** Four agents stood still today on a tool call that never
  answered, three of them for four and a half hours: no long `&&` chains with `rm -rf`
  or `cp -r`, files written with the Write tool, every command under `timeout`. If a
  command gets no answer, do not repeat it in the same form.
