# Pass 18 (2026-11-23): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD. Note
  the HEAD you start at (`git rev-parse --short HEAD`); main may move while you work:
  run your probes on a `git archive` copy of that HEAD in a folder of your own (the
  whole tree: the python suite needs `tools/` and `ref/`; `ref/gpui-kit.d.ts` is not
  checked in: copy it from the repo's `ref/` where a test asks for it).
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Pass 17 (everything from `# Pass 17` to the end) ran ten lenses (not the tests lens) and
  found two highs by the definition, both narrow (17R1: an Enter pressed while a paste
  was still being read sent or ran what the box held later; 17S1: a folder whose `.git`
  is a pipe hung the pane's start), mediums in the code written that day (17H2 to 17H4:
  a split pane's birth; 17Q1) and lows; everything was fixed the same day by seven
  fixers (split17, h17, d17, q17, a17, c17, sl17: each has a "Left by …" section) and
  the main session, and those fixes were seen by NO reviewer afterwards. That is this
  pass's work: check that the fixes of pass 17 in your lens hold and did not break
  something else, then look for what is still wrong. Do not report an open or a
  declined item again unless you have a new argument (open on purpose, low: 17A3 (Dor's
  call), 15P2, 15Q2 (Dor's decision), 16B5, 14P3, 14A2, 14H5's bound and chord, 13C4,
  13H6, 12H1b, 11P6, 10H3, 10P3, 11H9's `shellLine`, 11R3 / 11C4's shared draft, 11C8's
  write order, Esc held, 14B1's same-length files behind the log's cut; what each
  "Left by" section lists under "Open", "Seen, not fixed" or "Left as is"; what "Left
  by bang25" and "From Dor" say is the kit's and cannot be mended: Backspace at the
  start of a shell line with a command, a double click's selection not carried on by a
  drag); a fix that does not hold is a finding (name the item's id).
- The goal of this pass is a CLEAN pass. Seventeen passes found less each time but never
  nothing. What they teach: (1) since pass 12 nearly every serious finding was a narrow
  door opened by the fix before it, or an old hole in a corner no lens had walked
  (16R1: a card kind × a door; 17R1: the moment of a key against the moment it acts;
  17S1: a plain `open` on a path a folder's content controls); (2) a rule that rests on
  timing or on order is suspect: look for the fact that would make it exact, and where
  the code already has that fact, a guess beside it is a finding; (3) a claim about
  Claude Code that was never checked against the binary's text was wrong once
  ("paused"). So: a finding needs a state a person can reach and a consequence he
  would meet, CONFIRMED BY RUNNING where the code can be run (a probe under your own
  folder in `/tmp`); "read only" findings are for what cannot be run, and say why; for
  each fix of pass 17 in your lens ask what it changed for the callers and the states
  it was not written for, and try those states; walk the corners by TABLE where your
  lens has kinds × doors; report what you tried and found sound as carefully as what
  you found wrong: a lens that comes back "clean" must say what it ran.
- A LIVE FACT the test stubs do not show (15H1): a key the mod binds in a key context
  around a kit field is the mod's before the field sees it; a bound chord does not
  also arrive as a key going down; an action no handler takes is carried out by the
  app as the mod's command of that name (or fails with a toast). The stand-in context
  throws on `cx.propagate()`. Judge by it where your lens meets a key.
- More LIVE FACTS (2026-11-22 and 23; "From Dor: FB5", "SEEN LIVE for 17H2 to 17H4",
  "SEEN LIVE for FB5", "Left by split17"): `props()` of a prop-less mod pane is null; a
  pane made by `pane.split` runs its `init` 1 ms after the ask and is listed in
  `panes()` 65 to 85 ms later, focused; at a hot reload every copy starts anew and
  finds itself listed at `init`; at the app's start the copy in the shown tab finds
  every pane listed at `init`, and a copy in a tab not shown starts when its tab is
  first shown; copies share the module's state; the machine's LAYOUT DOCUMENT (`doc.get`
  of `herdr-app` through the core) holds every pane's block with its id and the props
  it was made with, 14 ms after a split's command returned; a copy can replace a pane
  by `pane.split {pane, …props}`, `pane.swap {pane, target}` and `pane.close {pane}`;
  the room of a pane that closes goes to the pane before it.
- What is new since the reviewers of pass 17 looked (`git log --oneline 0364b0f..HEAD --
  mod`, `git diff 0364b0f HEAD -- mod/<file>`; each lens of pass 17 looked at a HEAD
  between 0364b0f and fb3492b: its section's first line in the ledger says which). By
  area, with the ledger's section that describes it:
  - **the box and a card's words** ("Left by h17", "Left by c17"; 17H1, 17R1, 17H6,
    17H7, 17R7): `mod/commands.js` `cardTakes` and `mod/composer.js` `forNo` (a "no"
    takes from the box exactly what Enter there would give the card: words that begin
    with neither "/" nor "!"); `submit` with `ENTER_WAITS` (1.5 s), `pressedOn`,
    `notSent` (an Enter pressed while a paste is being read is for the box as it was:
    three "Not sent …" lines); `mod/boxmarks.js` `above`; `shell()` is gone (`plain()`,
    `line().sent`); `mod/main.js` `lineNow` (EVERY reading of the line above the box
    asks its own `stays`; a line whose reason is gone is dropped; `errorPassed` only
    asks for a frame, at two places), `mod/composer.js` `byText`; `mod/asks.js`
    `cardSays`, `backSays`.
  - **cards** ("Left by h17", "Left by q17", "Left by c17"; 17H5, 17H8, 17S4, 17P2):
    NEW FILE `mod/askwords.js` (the pure words of cards, cut from `asks.js`: 20 exports
    from `saidSuggestions` to `seen`; `fieldName` is inside it); `mod/asks.js`
    `claudeSays` ("Claude:" before the model's description, one line); `mod/format.js` `walked`, `depthOf`, `asJson`,
    `flatJson` (a call nested past 64 levels is written on one line and says so);
    `workflowAsk` kept per card.
  - **the workflow, the pane's side** ("Left by q17", "Left by h17", "Left by c17";
    17Q1, 17Q2, 17B2, 17B3, 17W1, 17W2, 17C4, 17C5, 17P1): `mod/tasks.js` (`taskRuns`:
    "paused" has ENDED, as Claude Code 2.1.328 means it; `taskPaused` only for the
    word; `taskSince`, `taskTook` with `total_paused_ms`; `endWord`, `endDid`);
    `mod/workflow.js` (`waitSays` / `waitStands` / `waitTells`: a usage-limit wait
    with its time, `resets_at` in epoch seconds, a login hold; `flowEarlier`: an opened
    agent whose id the list no longer names stays as an "earlier try"); `mod/sheets.js`
    (`flowEntry` keeping the last answer, "Open the new try", `standing`, `waitsSaid`);
    `mod/store.js` `laidOver` by an index kept per list (`rowName`), a pause sets
    `endedAt`; `mod/transcript.js` (no glyph of its own for paused).
  - **the daemon** ("Left by d17", "Left by c17"; 17D1, 17D2, 17B1, 17S1 to 17S3):
    `mod/bridge.py` `self.look` (an Event the session file's watcher waits on),
    `ROWS_KNOWN` / `LISTS_KNOWN` (the lists remembered, bound by rows), `rows_in_lines`
    and `LIST_LINE` (a list over 512 KB is written as a first line and lines that
    append), `lists_whole` taking `task_progress`, the delta format written once above
    `row_named`; `opened_read(…, linked=True)` in a dozen reads that were plain
    `open`s (`main_repo`, `read_history`, `turn_that_took_in`, `ends_with`,
    `said_back`, `PickedUp`, `count_prompts`, `session_summary`, `cmd_prompts`,
    `agent_history`); `agent_step` / `calls_in` / `agent_started` / `step_shown`
    passing over odd lines; a conversation file's odd lines skipped at a resume
    (`NOT_READ_BACK`); `worktree_named`, `id_named`, `slot_named` at more call sites;
    the `statusline` op and everything of the status line GONE.
  - **the agent** ("Left by a17", "Left by c17"; 17A1, 17A2, 17C3, 17P3):
    `mod/agent.js` `hid`, `unheard`, `ended(turn)`, `say(all)`; `mod/main.js`
    `looking()` (now also the app's word: `inFront(tab)`), `here()`, `inView()` with
    `own` null, `fireAlert` calling `agent.ended`.
  - **a pane by a split key** ("Left by split17": REBUILT; "Left by split16" is its
    first build and no longer the code): `mod/newpane.js`: the jobs are the layout
    document's blocks of this mod with `new` and no `slot`; a job splits with
    `{…, slot, cwd, machine, from: X}`, waits for the block with `from: X`, swaps
    once, closes X; every command comes from a fresh document that still shows X as
    `new`; `mod/agent.js` exports `core`. Seen live: one split, four at once, a reload.
  - **the status line is removed** ("From Dor: FB6", "Left by sl17"): no drawing under
    the box, no asking, no daemon op; `mod/tools.js` `ansiRuns` gone; an old log's
    `statusline` lines are ignored; `/statusline` says the pane shows none.
  - **tests**: each fixer's new files (`h17-*`, `q17-*`, `a17-*`, `d17-*`, `c17-*`,
    `split17-*`, `sl17-*`, `test_d17.py`, `test_c17.py`, `test_sl17.py`) and the pins
    they turned (named in each "Left by"). No tests lens ran in pass 16 or 17: the
    tests lens of this pass covers both passes' fixes.
  - **documents**: `MORNING.md`, `PLAN.md`, `FEATURES.md`, `LOG.md` brought up to
    2026-11-23 (docs18); the twelfth install (2026-11-22 14:45, commit 123717d) is what
    the person's panes run: nothing later is installed.
  A REAL run's events and files are in the repo: `fixtures/workflow.jsonl`,
  `fixtures/workflow-run/`. Earlier passes' probes are under `/tmp/p16-*/` and
  `/tmp/p17-*/` (each lens' folder): reuse them.
- The text of Claude Code 2.1.328's binary is in `/tmp/p9-proto/s328.txt` when it exists
  (`/tmp/claude-strings.txt` is 2.1.326): greps over it run under `timeout`.
- The OS sandbox that wrapped every Bash command is OFF since 2026-11-22: nothing but
  these rules keeps a command of yours in its place. You write only in a folder of your
  own under `/tmp` (`$TMPDIR` is unset: name the folder). Never write under
  `~/.local/state/my-claude`: the person's live panes run the helper from there (8S1).
  Start, use and end a daemon of your own within ONE command. The whole suite is green
  (node 3737, python 1229; python takes two to four minutes alone: bound it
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
  `p18-`, with a stand-in for `claude` as the
  python tests have, ended by you by pid. Never run `xclip` (on this machine it sets
  the person's own clipboard). Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
