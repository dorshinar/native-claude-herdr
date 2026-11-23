# Pass 22 (2026-11-24): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD. Note
  the HEAD you start at (`git rev-parse --short HEAD`); main may move while you work:
  run your probes on a `git archive` copy of that HEAD in a folder of your own (the
  whole tree: the python suite needs `tools/` and `ref/`; `ref/gpui-kit.d.ts` is not
  checked in: copy it from the repo's `ref/` where a test asks for it).
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Pass 21 (everything from `# Pass 21` to the end) ran every lens (the tests lens in two
  halves, for the first time since pass 18) and was not clean: no high; mediums 21H1 (a
  pane that started under a held daemon said its line before the log's start, which
  dropped it), 21B1 = 21S1 (a flowchart under every limit of its source made 47,040
  edges inside a row's drawing), 21B2 (a first end's late message ended a task that ran
  again), 21A1 = 21R4 (a far machine listed first, its link hanging: a pane of THIS
  computer had no keyboard for 20 to 40 s), 21A2 = 21R1, 21W1 (MORNING told him to
  install from a folder that may be mid-edit), 21Q1 (an end's line and its message
  paired by counting them: two rows for one end, a result dropped); lows. Everything
  was fixed the same night by the main session and two fixers (a21, d21: each has a
  "Left by …" section), and the fixes made AFTER a lens reported were seen by no
  reviewer of that lens. That is this pass's work: check that the fixes of pass 21 in
  your lens hold and did not break something else, then look for what is still wrong.
  Do not report an open or a declined item again unless you have a new argument (open
  on purpose or declined, low: 21S4, 20A3 (the missing fact: whether a pane made under
  85 ms before a hot reload is in `panes()` at its new copy's `init`), 20A2's
  remainder, 20P1, 20C1, 20C3, 20C6 and the rest of 20C2 and 20C4, 21C's "Left" (the
  `const rewritten` form, the dedupe written twice in `findOwn` and `whichPanes`,
  `findOwn`'s four outcomes), 21Q3's "Left" (`ref/protocol/` predates 2.1.330;
  `tools/schema.py --help`), 20H1 = 20R1, "/m" + "ode bypass", 18A1, 17A3, 15P2, 15Q2,
  16B5, 14P3, 14A2, 14H5's bound and chord, 13C4, 13H6, 12H1b, 11P6, 10H3, 10P3,
  11H9's `shellLine`, 11R3 / 11C4's shared draft, 11C8's write order, Esc held, 14B1;
  what each "Left by" section lists under "Open", "Still open", "Seen, not fixed",
  "Not fixed", "Not done", "Worse", "Found and left open" or "Left as is"; what "Left
  by bang25" and "From Dor" say is the kit's and cannot be mended); a fix that does not
  hold is a finding (name the item's id).
- The goal of this pass is a CLEAN pass. Twenty-one passes found less each time but
  never nothing; passes 20 and 21 had no high. What they teach: (1) nearly every
  serious finding since pass 12 was a narrow door opened by the fix before it, or an
  old hole in a corner no lens had walked; in pass 21 SEVEN of the findings were
  regressions of pass 20's own fixes (21B1, 21B3, 21B2, 21B4, 21A1, 21A2, 21H1), and
  two more were regressions of pass 21's fixes found later the same night (21C1 of
  21B2's, 21C3 of 21B3's); (2) a rule that rests on timing, on order or on a COUNT is
  suspect: look for the fact that would make it exact, and where the wire or the code
  already has that fact, a guess beside it is a finding (21Q1: three fixes in a row
  mended a count of ends and messages, 20B3, 21B2, 21C1, while Claude Code names the
  run on both; 21B1: a size guessed from the source's lines where the parse's own
  count was a call away); (3) state kept to make a choice safe is a cost: ask of every
  remembered thing what would break if it were not kept (new in pass 21: the store's
  `run`, `runs`, `noteOf` and `open`; the box's `mark.was` and `spans`; the daemon's
  `shells_ended`, `shell_lines`, `jobs`; the pane's `heldTold` Set and `failed.news`);
  (4) a claim about Claude Code or about the app that was never checked against the
  binary's text or seen live was wrong five times now (the fifth: "the system's line
  comes first, one message an end"); a stand-in is not Claude Code; (5) a reviewer's
  smallest fix can break what an earlier pass pinned as right: before you name a fix,
  run the suite's nearest walk or table over it; (6) what the app or Claude Code does
  at a moment the mod does not control; (7) a mutant that lives is a finding of its
  own kind: 5 of 77 lived in the JS and 6 of 56 in the daemon and the held line (one
  of them a real fault, 21T3), and each was a branch a person
  can reach. So: a finding needs a state a person can reach and a consequence he would
  meet, CONFIRMED BY RUNNING where the code can be run (a probe under your own folder
  in `/tmp`); "read only" findings are for what cannot be run, and say why; for each
  fix of pass 21 in your lens ask what it changed for the callers and the states it
  was not written for, and try those states; walk the corners by TABLE where your lens
  has kinds × doors; and list, for your lens, what the APP or CLAUDE CODE can do by
  itself between two of the mod's steps and what the mod holds that such a moment makes
  stale. Report what you tried and found sound as carefully as what you found wrong: a
  lens that comes back "clean" must say what it ran.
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
- What is new since the reviewers of pass 21 looked (`git log --oneline adc25e6..HEAD --
  mod`, `git diff adc25e6 HEAD -- mod/<file>`; each lens' section in the ledger says in
  its first line which HEAD it looked at: adc25e6, 06ef94c, 053db41 or 5c870f0). By
  area, with the ledger's section that describes it:
  - **the box and an Enter** ("## 21H", "## 21W", "## 21T", "## 21C"; 21H2, 21H3, 21W2,
    21C2, 21C4, 21T1, 21T2): `mod/composer.js` `paste` notes on its mark the words
    selected at the key (`mark.was`); `land` puts the paste in place of that selection
    while those words still stand there, else at the mark's start, and the selection
    of the moment keeps its words (`on`); `mod/boxmarks.js` `behind(mark, start, put)`;
    `pressedOn`: `filed` (a paste that attached a file to a "/" or "!" line that had
    none at the key) answers `WITH_FILE` ("Not sent: the paste attached a file, and
    with a file this line goes to Claude as words. Take the file off to run it."), and
    a line that had a file at the key takes one more and is sent; `unbroken`'s two
    reselects are for the eye only now (pinned by `test/t21-box.test.mjs`).
  - **the held line** ("## 21H", "Left by d21"; 21H1, 21H4, 21W3, 21D3, 21R5):
    `mod/main.js` `heldSaid` (waits for the log's start, `snapshotAt`; each cause once:
    a Set; the line is `this.error` marked `failed.news`, drawn dim with the info
    sign); `mod/transport.js` `ensure` (an answer without `stale` leaves `stale`,
    `held`, `unwoken`), `renew` (while held, one asking a minute).
  - **rows** ("## 21B", "## 21T", "## 21C", "## 21P", "## 21Q"): `mod/mermaid-layout.js`
    `sourceSize` (a flowchart is large by what `parseFlowchart(text, LARGE.items)`
    makes: `TOO_MANY`; a ";" counts where it ends a statement, in a flowchart only, and
    not in a source large by its length), `parseFlowchart(source, most = MOST)`;
    `mod/store.js`: a task's `run` and `runs` (from `run_id`), a message's
    `origin.runId`: `known`, `again`, `noteOf` (the count of ends and messages is the
    fallback where no run is named), `flow && !again`; `state.open` (the calls of
    Claude's own without an answer: `unanswered` walks these); `skillCall` cleared
    where Claude goes on and at a turn's end; a skill's words only on a meta or
    synthetic message with Claude Code's mark (`SKILL_SAYS` in `mod/tools.js`),
    `source_tool_use_id` read beside `sourceToolUseID`.
  - **the card of a served skill** ("## 21W"; 21W5): the two warnings as whole
    sentences ("This skill changed since it was allowed.", "Another skill loads than
    the one named above: "…".").
  - **the daemon** ("Left by d21"; 21R2, 21D1, 21D2, 21S3): `mod/bridge.py` `run_shell`
    (the state file saved where a "!" line begins and where it ends), `shell_lines`,
    `jobs_held` (`meta.jobs` names the line that runs), `shells_ended` (written behind
    `end_shells`; `jobs_orphaned` is silent on it; a file without the key is read by
    `stopping` as before), `signal_group` (answers whether the signal was delivered;
    `group_there`), `end_shells` (a group that is there and takes no signal is not
    waited for; the rows written BEHIND the signals: `left_ended`, `left_stayed`),
    `fenced(line)` (200 characters, a line's end as "⏎", hidden characters by number,
    a backtick fence longer than any inside).
  - **the pane as an agent** ("Left by a21"; 21A1, 21A2, 21A3): `mod/agent.js`
    `docsFor` (this computer's document first among the machines the app names, also
    by the tab in front; a far machine the app calls unavailable last), `findOwn` and
    `whichPanes` count distinct pane ids; `mod/main.js` `awaitsOwn` / `ownDue` (asks
    at 0, 0.25, 0.75, 1.75, 2.75, 3.75, 4.75 s).
  - **tests**: `test/t21-box.test.mjs`, `test/t21-rows.test.mjs`,
    `test/t21-held.test.mjs`, `test/t21-start.test.mjs`, `test/test_t21.py`, `test/a21-far`,
    `a21-order`, `a21-twins`, `test/d21-held.test.mjs`, `test/test_d21.py` (21); pins
    turned: `pane19-tab` (the back-off), `d20-held` (the held sentences, 21H1's gate),
    `b20-rows` (";" in a sequence diagram), `p20-perf` (20P3: what is kept is what is
    drawn), `test_d19` (no row at the signals), `test_d20` (`WORDS`, `jobs`, the
    `signal_group` stand-ins). The mutation tables of pass 21:
    `/tmp/p21-tests/mutation-table.tsv` (JS), `/tmp/p21-testsd/mutations.tsv` and
    `jsmut.tsv` (the daemon and the held line).
  - **the documents**: `MORNING.md`, `PLAN.md`, `FEATURES.md`, `LOG.md` as docs22 left
    them (the ledger's last "docs" note says at which commit).
  - **installed**: the person's Mac has the FOURTEENTH install (2026-11-23 14:46 UTC,
    commit 234e0e5): nothing of pass 19's, 20's or 21's fixes but FB8's first half.
    The Mac has not answered since about 15:00 UTC on 2026-11-23; the fifteenth
    install waits for it.
  A REAL run's events and files are in the repo: `fixtures/workflow.jsonl` (recorded on
  2.1.330), `fixtures/workflow-run/`. Earlier passes' probes are under `/tmp/p20-*/`
  and `/tmp/p21-*/` (each lens' folder): reuse them. Your own folder is
  `/tmp/p22-<lens>/`; a daemon of your own runs on a slot name starting with `p22-`.
- Claude Code on this machine is 2.1.330 since 2026-11-22 (the person's conversations run
  it). The text of its binary is in `/tmp/p9-proto/s330.txt` when it exists
  (`s328.txt` beside it is 2.1.328, what the code's comments cite): greps over them run
  under `timeout`. A claim about Claude Code is checked against 2.1.330's text now.
- The OS sandbox that wrapped every Bash command is OFF since 2026-11-22: nothing but
  these rules keeps a command of yours in its place. You write only in a folder of your
  own under `/tmp` (`$TMPDIR` is unset: name the folder). Never write under
  `~/.local/state/my-claude`: the person's live panes run the helper from there (8S1).
  Start, use and end a daemon of your own within ONE command. The whole suite is green
  (node 4373, python 1393; python takes two to four minutes alone: bound it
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
  `p22-`, with a stand-in for `claude` as the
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
