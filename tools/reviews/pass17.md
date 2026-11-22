# Pass 17 (2026-11-22): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD. Note
  the HEAD you start at (`git rev-parse --short HEAD`); main may move while you work:
  run your probes on a `git archive` copy of that HEAD in a folder of your own.
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Pass 16 (everything from `# Pass 16` to the end) found one high by the definition
  (16R1: typed words lost at a server's request that takes none: an older hole) and
  four mediums (16H1, 16Q1, and 16B1, 16B2 narrow; 16A1, 16R2, 16H2 low-medium);
  everything it found was fixed the
  same day by eight fixers and the main session, and those fixes were seen by NO
  reviewer afterwards. That is this pass's work: check that the fixes of pass 16 in
  your lens hold and did not break something else, then look for what is still wrong.
  Do not report an open or a declined item again unless you have a new argument (open
  on purpose, low: 15P2, 15Q2 (Dor's decision), 16B5, 14P3, 14A2, 14H5's bound and
  chord, 13C4, 13H6, 12H1b, 11P6, 10H3, 10P3, 11H9's `shellLine`, 11R3 / 11C4's shared
  draft, 11C8's write order, Esc held, 14B1's same-length files behind the log's cut;
  what each "Left by" section lists under "Open" or "Seen, not fixed"; what "Left by
  bang25" and "From Dor" say is the kit's and cannot be mended: Backspace at the start
  of a shell line with a command, a double click's selection not carried on by a
  drag); a fix that does not hold is a finding (name the item's id).
- The goal of this pass is a CLEAN pass. Sixteen passes found less each time but never
  nothing, and since pass 12 nearly every serious finding was a narrow door opened by
  the fix before it, or an old hole in a corner no lens had walked (16R1: a card kind
  × a door). So: (1) a finding needs a state a person can reach and a consequence he
  would meet, CONFIRMED BY RUNNING where the code can be run (a probe under your own
  folder in `/tmp`); "read only" findings are for what cannot be run, and say why;
  (2) for each fix of pass 16 in your lens ask what it changed for the callers and
  the states it was not written for, and try those states; (3) walk the corners by
  TABLE where your lens has kinds × doors (every card kind × every way to answer it;
  every task status × every place that draws it; every key × every place the keyboard
  can be); (4) report what you tried and found sound as carefully as what you found
  wrong: a lens that comes back "clean" must say what it ran.
- A LIVE FACT the test stubs do not show (15H1): a key the mod binds in a key context
  around a kit field is the mod's before the field sees it; a bound chord does not
  also arrive as a key going down; an action no handler takes is carried out by the
  app as the mod's command of that name (or fails with a toast). The stand-in context
  throws on `cx.propagate()`. Judge by it where your lens meets a key.
- More LIVE FACTS (2026-11-22, "From Dor: FB5"): `props()` of a prop-less mod pane is
  null; a pane born by `pane.split` is not in `panes()` while its `init` runs and is
  listed, focused, some milliseconds later; at a hot reload every copy starts anew and
  finds itself listed at `init`; copies share the module's state; a copy can replace
  itself by `pane.split {pane: itself, …props}` and `pane.close {pane: itself}`.
- What is new since the reviewers of pass 16 looked (`git log --oneline 1b70c02..HEAD --
  mod`, `git diff 1b70c02 HEAD -- mod/<file>`; each lens of pass 16 looked at a HEAD
  between c794ae2 and 97a63ff: its section's first line in the ledger says which). By
  area, with the ledger's section that describes it:
  - **cards and words** ("Left by wf17", "Left by r16", 16R1 to 16R3): `mod/asks.js`
    `workflowAsk` with `more`, `boxRows`, `belowSays` (a Workflow card: the script, then
    the args and every word a line would cut, in one scrolling box; the title one
    line); `noSays` (a "no" takes the box's words only where its answer has a
    `message`), `answer`, `answerWithText` (a request that takes no words; a form: the
    lines said by `errorWhile`), `wordsSkipped` and `wordsHome` (answers typed on a
    question card come back after a "no" that got through; replaced words come back),
    `respond` (a line above the box goes when its card is answered: `errorPassed`);
    Esc on a card is the KEYS table's row (`on: ['pane', 'card']`; `keyboard.down`
    stops it at the card); `scrolls`; `mod/composer.js` `submit` remembers the first
    card before a paste's wait (16R3).
  - **the workflow, the pane's side** ("Left by wf17", "Left by t16", 16B1 to 16B3,
    16Q2, 16Q3): NEW FILES `mod/workflow.js` (the pure part: `agentState`,
    `AGENT_STATES`, `agentLine`, `flowAgent` with `word` and `tone`, `flowPrompt` and
    its frame for a triggered run, `workflowGroups` making lines only for the agents
    listed, `workflowCounts`, `workflowOutcome`, `workflowResult`, `runNamed`) and
    `mod/tasks.js` (`taskRuns`, `taskPaused`: the one rule of "a task has not ended";
    "paused" is not ended: the row, its agents, Background work, the clocks, the
    row's mark); `mod/store.js` (`unescaped` on a task's end line, `workflow_result`
    standing in either order, `wait` for a usage limit with no time, `laidOver`: a
    list's changed rows laid over the last whole list); `mod/steps.js` /
    `mod/sheets.js` (`rec.stale`, `againSays`, `readAgain` into a record of its own,
    "Nothing written yet", `ticking`); `mod/transcript.js` (an agent's word and reason
    in the dot's tone); `mod/main.js` `countSeconds` → `mod/rowviews.js` `tick(cx)`
    (a run's clock tells its row alone, at rest and under a card: no frame of the
    pane).
  - **the workflow, the daemon's side** ("Left by q16", "Left by d16", 16B2, 16D2,
    16B4): `mod/bridge.py` `run_left_by` (a run started again: its file is told only
    to the task that left it: `replay_workflows`, `flow_returned(run_id, task_id)`),
    `on_task_progress` / `row_named` / `Log.overs` (a workflow's list is logged whole
    the first time and then as its changed rows under `workflow_progress_delta`; whole
    again when rows alone would not rebuild it), `PLAIN_ID` / `RUN_ID` / `id_named` /
    `run_named` (one alphabet, the pane's), `run_returned`'s cut, `RUN_FILE` 4 MB,
    `file_nap`; `mod/tail.py` `lists_once` (a pane that opens is sent a superseded
    list's line without the list).
  - **the daemon** (16D1): `PickedUp.stands` (a message stored anew whose first row a
    compaction kept).
  - **the agent** ("Left by a16"): `mod/main.js` `inFront(tab)`, `inView()`, `was.turn`;
    `mod/agent.js` `say` (news kept from Herdr by the app's word, not by a frame),
    `raiseHeld`, `unwanted` in `attach`, `retireAgain`; `mod/agentswitch.js` `ending`,
    `endsAgain` (a stand-in's end that did not land is asked again).
  - **a pane by a split key** ("From Dor: FB5", "Left by split16"): NEW FILE
    `mod/newpane.js` (`whichIsMine`, `findSelf`, `comesFrom`, `Newcomer`: a copy with
    `props.new` finds its own pane, makes a pane with a slot of its own beside it,
    trades places with it and closes itself), `mod/main.js` `init` / `identity`
    (`madeUp`) / one line in `render`, `mod/keyboard.js` `openViews()`. Seen live once,
    by a command; two native panes in one tab are now an ordinary state.
  - **tests** ("Left by tests15", 15T1 to 15T10; each fixer's new files: `wf17-*`,
    `q16-*`, `t16-*`, `r16-*`, `d16-*`, `a16-*`, `split16-*`, `test_wf17.py`,
    `test_q16.py`, `test_d16.py`, `test_rows16.py`).
  - **documents**: `MORNING.md`, `PLAN.md`, `FEATURES.md`, `LOG.md` brought up to
    today (docs17); the twelfth install (2026-11-22 14:45, commit 123717d) is what
    the person's panes run: everything of pass 15's tests lens and of pass 16 is NOT
    installed.
  A REAL run's events and files are in the repo: `fixtures/workflow.jsonl`,
  `fixtures/workflow-run/` (its conversation id made up since 15T1).
- The text of Claude Code 2.1.328's binary is in `/tmp/p9-proto/s328.txt` when it exists
  (`/tmp/claude-strings.txt` is 2.1.326): greps over it run under `timeout`.
- The OS sandbox that wrapped every Bash command is OFF since 2026-11-22: nothing but
  these rules keeps a command of yours in its place. You write only in a folder of your
  own under `/tmp` (`$TMPDIR` is unset: name the folder). Never write under
  `~/.local/state/my-claude`: the person's live panes run the helper from there (8S1).
  Start, use and end a daemon of your own within ONE command. The whole suite is green
  (node 3487, python 1195; python takes two to four minutes alone: bound it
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
  `p17-`, with a stand-in for `claude` as the
  python tests have, ended by you by pid. Never run `xclip` (on this machine it sets
  the person's own clipboard). Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
