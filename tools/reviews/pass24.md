# Pass 24 (2026-11-24): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD. Note
  the HEAD you start at (`git rev-parse --short HEAD`); main may move while you work:
  run your probes on a `git archive` copy of that HEAD in a folder of your own (the
  whole tree: the python suite needs `tools/` and `ref/`; `ref/gpui-kit.d.ts` is not
  checked in: copy it from the repo's `ref/` where a test asks for it).
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Pass 23 (everything from `# Pass 23` to the end) ran every lens under the rule "the
  ground, not the diff" and was NOT clean. THREE findings at the weight of a high:
  23P1 (one long coloured line in a Write, an Edit, an unfolded Read or a fence cost
  more kit calls than the app gives one frame: "This view could not be re-rendered"
  over the whole pane; code as old as the rows), 23T1 ("/cl " with a blank and Enter
  ran /clear, "/e " stopped the conversation: Enter took the "/" list's pick where no
  list was drawn; old code, found by the tests lens in an oracle's silenced flag),
  23R1 (a server's form of thousands of fields; narrow reach). Mediums: 23H1 to 23H3
  and the SEVEN more the box's fixer found with a random walk (23H4 to 23H10: 23H8 an
  undo that lost a paste silently, 23H10 a paste behind "!" racing Enter that ran
  another command), 23C1 (the form's cap had a hole: a field with no choice drawn and
  a Send that could never send), 23T2 (his own fourteen lines folded into a token by
  an undo), 23T20 (a "!" line whose shell died at the signal and whose job did not:
  the job ran on with no word), 23S1 = 23B3, 23B1, 23W1; lows in every lens.
  Everything was fixed the same day by the main session and seven fixers (card23,
  draw23, box23, d23, c23, w23, box23b: each has a "Left by …" section), and the
  fixes made AFTER a lens reported were seen by no reviewer of that lens: above all
  the box (`mod/boxmarks.js`, `mod/composer.js`: two fixers, 24 commits, a random walk
  with an oracle, then a deletion: `undone`, `into`, `same` gone, every text
  remembered), the daemon's end (`shell_starts`, `end_shells` collecting its dead,
  `end_unsaid`), the form's caps, the row budget, the faults' reader in /status, and
  some forty sentences on screen. That is this pass's work: check that the fixes of
  pass 23 in your lens hold and did not break something else, then look for what is
  still wrong.
  Do not report an open or a declined item again unless you have a new argument (open
  on purpose or declined, low: 23B4 (a mid-turn snapshot's token count), 23C3 (the
  box's one-sentence rule is not to be built: declared), 23C7 (c) (the no-budget
  tolerance kept as `?.` for seventy test draws); 22A1, 22W8's fence, 22C's "Left",
  22T's last line, 21S4, 20A3, 20A2's remainder, 20P1, 20C1, 20C3, 20C6 and the rest
  of 20C2 and 20C4, 21C's "Left", 21Q3's "Left", 20H1 = 20R1, "/m" + "ode bypass" and
  the 44 cells of 22S's table, 18A1, 17A3, 15P2, 15Q2, 16B5, 14P3, 14A2, 14H5's bound
  and chord, 13C4, 13H6, 12H1b, 11P6, 10H3, 10P3, 11H9's `shellLine`, 11R3 / 11C4's
  shared draft, 11C8's write order, Esc held, 14B1; what each "Left by" section lists
  under "Open", "Still open", "Left", "Left open", "Seen, not fixed", "Not fixed",
  "Not done", "Worse", "Found and left open" or "Left as is"; what "Left by bang25"
  and "From Dor" say is the kit's and cannot be mended). DECLARED: a task's runs are
  told by their NAMES (22C3); a form any part of which the card does not draw can
  only be declined (23C1: a single list of 201 choices too: a cost taken on purpose);
  "/cl " and Enter goes to Claude Code as the words it is, and "/mo " and Enter no
  longer completes (Tab does) (23T1). A fix that does not hold is a finding (name the
  item's id).
- The goal of this pass is a CLEAN pass. Twenty-three passes never found nothing.
  What they teach, and what pass 23 added: (1) THE GROUND, NOT THE DIFF: stays the
  rule: the first half of your time on your lens' class of fault over the WHOLE of
  your files, by program (grep for the shape, table every hit, run each hit with
  hostile input), the second half on pass 23's diff. It found a high in its first
  hour (23P1) and the daemon's 23T20 by mutants over the whole file. (2) A WALK WITH
  AN ORACLE FINDS WHAT A TABLE DOES NOT: the box's lens found three faults by hand
  and table; the fixer's random walk (`test/box23-walk.test.mjs`,
  `test/stubs/box23-walk.mjs`: random acts, an oracle after every act, failures
  shrunk) found seven more in the same forty lines, and the main session's one more
  with fresh seeds after the last fix. Where your lens has a state machine (the
  store's events in any order, a card's keys and answers, the daemon's requests and
  signals, the transport's reads, a diagram's source), BUILD ONE in your folder: a
  generator of sequences from a seed, an oracle that knows only what a person would
  expect (not the code's own answer), a few thousand runs, each failure shrunk. A
  lens that reports "clean" says how many sequences it ran. And READ THE ORACLE where
  one exists: 23T1 was a flag the fixer had silenced as "on purpose". (3) A REVIEWER'S
  SMALLEST FIX WAS WRONG THREE TIMES in pass 23 (23T20's one line made every /exit
  under `!make` wait a second; the thermo lens' "every text remembered" build had a
  hole 2 walks in 8,000 found; 22S1's fix guarded only the first step): give the fix,
  and say what you ran over it. (4) THE STAND-IN IS NOT THE APP: the test stub's undo
  left a bare cursor; the app puts the selection back (seen 2026-11-24: below). A
  claim about the kit, the app or Claude Code that no live fact below holds and the
  binary's text does not show is "unverified": say so, and say what one look in the
  app would settle (the main session makes such looks). (5) a fix of a "never ends"
  bounds EVERY iteration by a COUNT; (6) a rule that rests on timing, on order or on
  a count is suspect: look for the fact that makes it exact; (7) state kept to make a
  choice safe is a cost (new in pass 23: the box's sixty-four remembered texts,
  `lineWas`, `limbo`, `cameSelected`; the daemon's `shell_starts` lock and
  `end_unsaid`'s three guards; the row budget's second sum; `faultNoted`'s map); (8)
  a mutant that lives is a finding of its own kind (pass 23: 73 of 239 lived in the
  JS, 30 reachable; 44 of 273 in the daemon, 11 reachable: all pinned now; start
  where those tables did not look: `/tmp/p23-testsjs/mutation-table.tsv`,
  `/tmp/p23-testsd/table.tsv`). So: a finding needs a state a person can reach and a
  consequence he would meet, CONFIRMED BY RUNNING where the code can be run (a probe
  under your own folder in `/tmp`; anything that may not come back runs in a process
  of its own under `timeout 10` with `--max-old-space-size=256`: exit 124 or 134 is
  your finding); "read only" findings are for what cannot be run, and say why; and
  list, for your lens, what the APP or CLAUDE CODE can do by itself between two of
  the mod's steps and what the mod holds that such a moment makes stale. Report what
  you tried and found sound as carefully as what you found wrong.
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
- LIVE FACTS of 2026-11-24 (the test app, 0.1.17; the ledger's "Live look after …"
  sections of pass 23): THE FIELD'S UNDO PUTS THE SELECTION BACK: "abc" selected and
  deleted, undo: "abc" is back and selected; a key typed over a selection is ONE undo
  step and its undo brings the selection back selected; all deleted, a letter typed,
  undo (the letter goes), undo: the whole text is back in ONE change, selected whole;
  a typed letter is an undo step of its own; ctrl+shift+z did not redo. A paste
  leaves a bare cursor behind it (not seen on this machine: `xclip` is forbidden).
  "/cl " and Enter: the row "/cl" goes to Claude Code, which answers "The slash
  command /cl is not available in this session. Available slash commands include:
  …". A Write and a Read of ONE line of 11,893 characters draw plain and wrapped.
  `!sh -c 'trap "" TERM; sleep 300'; echo over` then /exit: both processes gone 8 s
  later, the slot `shells: 0, shells_ended: true`, the rows "exit -15" and "… ran,
  but Claude was not told: Claude Code is not running". /status on a healthy pane
  shows no "Faults" section. Fourteen lines typed with Shift+Enter, all deleted, a
  letter, two undos: the lines stand in the box selected, no token. NOT seen live: a
  form over the caps, a part or a row that cannot be drawn, "Not reading the
  conversation", 23D1's refused line, a held Enter's repeats.
- What is new since the reviewers of pass 23 looked (`git log --oneline 7e1ae94..HEAD --
  mod`, `git diff 7e1ae94 HEAD -- mod/<file>`; the first wave looked at 7e1ae94, the
  second at 41070c0 to a762c2a: each lens' section in the ledger says which). By
  area, with the ledger's section that describes it:
  - **the box** ("## 23H", "Left by box23 … pass 23's fixer of the box", "## 23C",
    "## 23T, the JS half", "Left by box23b", "Live looks after box23b"):
    `mod/boxmarks.js` (every text before an edit across the marks is remembered,
    sixty-four of them, and always asked: `spans`; `undone`, `into` are GONE; `read`'s
    short way only where no text is remembered; `moved`, `rewritten`, `wrote`);
    `mod/composer.js` (`changed` takes the splice from whoever made it: `marksBy`,
    `land`, `type`, `newline`, `unbang`, `backBang`, `put`, a list's pick; `repeated`
    and `lineWas`: a held Enter's repeat; `unbroken`; `limbo`; a long text that is the
    text before his last change, or that ARRIVES SELECTED, is his undo and is not
    folded: `cameSelected`; `submit`: Enter takes a "/" list's pick only where the
    list is drawn for the box as pressed, or the name is whole; `pressedOn`; the line
    over a token with no paste: "…Paste it again, or press Enter again to go on with
    these words in its place."; `same` is gone). Tests: `test/box23-*.test.mjs`,
    `test/box23b-*.test.mjs`, the walk.
  - **rows and their cost** ("## 23P", "Left by draw23", "## 23S", "## 23B", "## 23Q",
    "Left by c23", "Left by w23"): `mod/rowparts.js`, `mod/transcript.js`,
    `mod/highlight.js` (a coloured line is charged by its pieces from the row's
    budget, a block the row cannot pay draws plain; the colourer is handed at most
    16,000 characters a drawing; `Budget.top` calls `take`); `plainNotice` (a note is
    plain lines unless its subtype is Claude Code's, Claude's or the daemon's:
    `MARKED`), `noticeLines` (by `indexOf`, the cut said grouped: "… N more lines are
    not shown"); `mod/store.js` (a retry's line is the main thread's and ends with
    its answer; an unnamed message has its line's row; todos that are no records;
    `faultNoted`: one writer of the pane's faults); `mod/tools.js` (`currentTodo`,
    `todoText`: one telling for the row, the checklist and the heading).
  - **diagrams** ("Left by draw23", "Left by c23"): `mod/mermaid-layout.js` (an xy
    chart's axis lines read in one pass; one exported `clean` and `lines` for every
    kind: entities decoded in pie and git graph labels too), `mod/mermaid.js` (a
    layout that holds NaN or an infinity is no layout).
  - **cards** ("## 23R", "Left by card23", "## 23C", "Left by c23", "Left by w23"):
    `mod/asks.js`, `mod/askwords.js` (`FORM`: at most forty fields and 200 choices
    drawn; `form.more` counts fields over the forty AND choices not drawn; such a
    form can only be declined, Send is not drawn: "This form has more fields or
    choices than are shown: it can only be declined here. Decline it; to fill it in,
    go on in a terminal with /terminal and have Claude ask again."; a permission
    card's long input capped; Esc's verb by the kind of card: `escVerb`).
  - **the pane's frame and its faults** ("Left by card23", "Left by w23"):
    `mod/main.js` `part(...)` (a boundary around each part of a frame that is no
    row), the fault lines ("… could not be drawn: what it shows has a shape my-claude
    does not know. /status lists the fault."), /status' "Faults" section (`faultFacts`;
    a click copies the trace); the title through `unhidden` (`main.js`, `standin.js`);
    `mod/ui.js` (a failed `fonts()` answer is asked again after a minute).
  - **reading the log** ("Left by card23", "Left by w23", "## 23D"): `mod/transport.js`
    (a reader's answer that names no place in the log is a read that failed; empty
    reads slowed; `Session.away`, `onFault`: only a link that is down is "Not
    connected", a fault of the pane's own is "Not reading the conversation");
    `mod/tail.py` (a stream piece and a thinking count are told by the line's HEAD).
  - **the daemon** ("## 23D", "## 23T, the daemon half", "Left by d23"):
    `mod/bridge.py`: `shell_starts` (the look at `stopping`, the line's row and the
    shell's start are one step under one lock; a line refused at a stop says "… was
    not run: this conversation is being put to sleep: send that again"),
    `end_shells` (its list taken once under that lock; the dead collected first; a
    line whose shell died and whose job lives is waited for and killed:
    `group_there`; `left_stayed`), `lines_say` (waits until a line's thread is over),
    `end_unsaid` (the 1 Hz look: Claude Code dead and its pipe held by another).
  - **words** ("## 23W", "Left by w23", "Left by box23b"): some forty sentences
    changed; the list old → new is in "Left by w23" and in w23's report in the ledger.
  - **tests**: `test/card23-*`, `draw23-*`, `box23-*`, `box23b-*`, `thermo23-*`,
    `w23-*` (.test.mjs), `test/test_d23.py`, `test/test_t23.py`; the python suite's own
    limit is 900 s (`MC_TEST_LIMIT_S`).
  - **NOT changed since pass 22's agent lens was clean** ("## 22A", at f195d74):
    `mod/agent.js`, `agentkeys.js`, `agentswitch.js`, `agentlists.js`,
    `agentabsent.js`, `newpane.js`, `keyboard.js`; `standin.js` only in its title
    line. No lens walked them in pass 23: in this pass the agent lens walks them
    whole.
  - **the documents**: `MORNING.md`, `PLAN.md`, `FEATURES.md`, `LOG.md` as the writer
    of pass 23's close left them (its commit: `git log --oneline --grep docs24 -1`,
    if it is in your HEAD; else they are docs23's of 03:55 UTC with the main
    session's lines since, and say pass 23 is running: known, not a finding).
  - **installed**: the person's Mac has the FOURTEENTH install (2026-11-23 14:46 UTC,
    commit 234e0e5): nothing of pass 19's to pass 23's fixes but FB8's first half; it
    HAS the highs of passes 22 and 23. The Mac has not answered since about 15:00
    UTC on 2026-11-23; the fifteenth install waits for it.
  A REAL run's events and files are in the repo: `fixtures/workflow.jsonl` (recorded on
  2.1.330), `fixtures/workflow-run/`. Earlier passes' probes are under `/tmp/p22-*/`
  and `/tmp/p23-*/` (each lens' folder): reuse them, especially `/tmp/p23-ends/` and
  `/tmp/p22-perf/` (the walk of every pattern and every kind of diagram),
  `/tmp/p23-throws/` (what throws on content), `/tmp/p23-thermo/fields.tsv` (462 kept
  names), `/tmp/p23-words/sentences.tsv` (1,165 literals), the two mutation tables.
  Your own folder is `/tmp/p24-<lens>/`; a daemon of your own runs on a slot name
  starting with `p24-`.
- Claude Code on this machine is 2.1.330 since 2026-11-22 (the person's conversations run
  it). The text of its binary is in `/tmp/p9-proto/s330.txt` when it exists
  (`s328.txt` beside it is 2.1.328, what the code's comments cite): greps over them run
  under `timeout`. A claim about Claude Code is checked against 2.1.330's text now.
- The OS sandbox that wrapped every Bash command is OFF since 2026-11-22: nothing but
  these rules keeps a command of yours in its place. You write only in a folder of your
  own under `/tmp` (`$TMPDIR` is unset: name the folder). Never write under
  `~/.local/state/my-claude`: the person's live panes run the helper from there (8S1).
  Start, use and end a daemon of your own within ONE command. The whole suite is green
  (node 4709, python 1454, or a few more; python takes four to nine minutes: bound it
  with `MC_TEST_LIMIT_S=1500 timeout 1600`; a node file that times out at load is rerun
  alone before it is called red): a test that fails is a finding.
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
  `p24-`, with a stand-in for `claude` as the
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
