# Pass 20 (2026-11-23): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD. Note
  the HEAD you start at (`git rev-parse --short HEAD`); main may move while you work:
  run your probes on a `git archive` copy of that HEAD in a folder of your own (the
  whole tree: the python suite needs `tools/` and `ref/`; `ref/gpui-kit.d.ts` is not
  checked in: copy it from the repo's `ref/` where a test asks for it).
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Pass 19 (everything from `# Pass 19` to the end) ran seven lenses (pane, robustness,
  daemon, agent, protocol, rows, security) and was not clean: one high (19H1: the mod's
  bound keys died at any write of the app's keys.json, a blank or a `touch` too),
  mediums (19A1: with two native panes in a tab the keyboard ended in the other pane's
  box after a reload; 19S1: a paste over a selection landed in front of it when Enter
  came inside the clipboard's read, and that was sent or run; 19Q1: Claude Code 2.1.330
  keeps a recurring schedule 30 days, the daemon held it 7; 19D1: a job a "!" line left
  running counted for nothing), lows. Everything was fixed the same day by two fixers
  (pane19, d19: each has a "Left by …" section) and the main session (19H1, 19B1, 19S1
  to 19S4), and NONE of those fixes was seen by a reviewer. Pass 19's other four lenses
  (thermo, performance, words-and-docs, tests) were not run: they are part of this
  pass. That is this pass's work: check that the fixes of pass 19 in your lens hold and
  did not break something else, then look for what is still wrong. Do not report an
  open or a declined item again unless you have a new argument (open on purpose, low:
  18A1 (seen live not to happen on 0.1.17), 17A3 (closed by a live look: the app's list
  draws "space · tab" only), 15P2, 15Q2, 16B5, 14P3, 14A2, 14H5's bound and chord,
  13C4, 13H6, 12H1b, 11P6, 10H3, 10P3, 11H9's `shellLine`, 11R3 / 11C4's shared draft,
  11C8's write order, Esc held, 14B1's same-length files behind the log's cut; what
  each "Left by" section lists under "Open", "Seen, not fixed", "Not fixed", "Not
  done", "Found and left open" or "Left as is"; what "Left by bang25" and "From Dor"
  say is the kit's and cannot be mended); a fix that does not hold is a finding (name
  the item's id).
- The goal of this pass is a CLEAN pass. Nineteen passes found less each time but never
  nothing. What they teach: (1) since pass 12 nearly every serious finding was a narrow
  door opened by the fix before it, or an old hole in a corner no lens had walked
  (19S1: the Enter's own line break over a SELECTION, in a function three passes had
  read; 18S1: the fix of 17R1 guarded "!" and not "/"); (2) a rule that rests on
  timing, on order or on a COUNT is suspect: look for the fact that would make it
  exact, and where the code already has that fact, a guess beside it is a finding (19S1
  again: the texts alone cannot say which of two line breaks Enter wrote, the cursor
  can; pass 18: `unknown`, a count that never ended); (3) state kept to make a choice
  safe is a cost: ask of every remembered thing what would break if it were not kept
  (new this pass: `mod/boxmarks.js` `spans`, `mod/keyboard.js` what a copy knows of
  its own pane, the daemon's `shells_held`); (4) a claim about Claude Code or about the
  app that was never checked against the binary's text or seen live was wrong three
  times ("paused"; "the app drops every copy's calls when one closes"; a schedule's
  seven days, true of 2.1.328 and false two days later); (5) what the app or Claude
  Code does at a moment the mod does not control was pass 19's worst (FB8 / 19H1: the
  app builds its keymap anew at EVERY write of keys.json). So: a finding needs a state
  a person can reach and a consequence he would meet, CONFIRMED BY RUNNING where the
  code can be run (a probe under your own folder in `/tmp`); "read only" findings are
  for what cannot be run, and say why; for each fix of pass 19 in your lens ask what it
  changed for the callers and the states it was not written for, and try those states;
  walk the corners by TABLE where your lens has kinds × doors; and list, for your lens,
  what the APP or CLAUDE CODE can do by itself between two of the mod's steps (a file
  of the app's changing, a reload, a copy closing, an update, a restart, a document
  written by another writer) and what the mod holds that such a moment makes stale.
  Report what you tried and found sound as carefully as what you found wrong: a lens
  that comes back "clean" must say what it ran.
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
- What is new since the reviewers of pass 19 looked (`git log --oneline 234e0e5..HEAD --
  mod`, `git diff 234e0e5 HEAD -- mod/<file>`; each lens of pass 19 looked at a HEAD
  between 234e0e5 and 29ac91a: its section's first line in the ledger says which). By
  area, with the ledger's section that describes it:
  - **the mod's keys** (19H1, 19H3; "## 19H"): `mod/keymap.js` `keysWatched` (a loop
    on `watchFolder(appHome())`: any write of keys.json, or of the folder itself, binds
    every set again at once and once more 1.2 s later; a refused watch is asked again
    after 30 s; an empty answer ends the loop), `again` (each set by itself: one that
    throws does not stop the others, and the look is repeated), beside `keysLooked`
    (the app's `keys()` compared each second).
  - **every door that sends from the box** (19S1, 19S4; "## 19S"): `mod/input.js`
    `enterSpan(now, before, caret)` (where Enter wrote its break and over how much;
    `withoutEnter` and `enterAt` go by it), `mod/composer.js` `unbroken` (selects again
    what the break stood in place of), `mod/boxmarks.js` `spans` (the text and where
    each paste lands, remembered when an edit reaches into what was selected there:
    that text again has them), `mod/composer.js` `pressedOn` with `addedTo` (a "/" line
    or a shell line goes only where each paste under way ADDED to the box it found,
    behind the first character typed after the "/" or "!": nothing deleted, by the two
    texts). On purpose NOT "the box still begins with the line of the press": a paste
    at the cursor inside his line with words typed behind it goes (17R1's walk).
  - **the card of a served skill** (19B1, 19S2, 19S3; "## 19B", "## 19S"):
    `mod/askwords.js` `skillAsked`, `skillSays`, used by `mod/asks.js` `permissionBody`
    (heading "Load this skill from an MCP server?" with no server text; the name in the
    JSON box; "Skill changed." a warning line where the description or the reason
    begins with it; the server and version from the request's fields, quoted and cut;
    then Claude Code's sentence unless the reason is the same).
  - **the keyboard with two native panes in a tab, and a pane by a split key** ("Left
    by pane19"; 19A1, 19A2, 19A4, 19H2, 19H4): `mod/agentabsent.js` `ownPanes(doc,
    slot, tab)` (the one answer to "which pane am I", used by the Agent's `locate`,
    `findOwn`, `findIn`, by `mod/keyboard.js` `whichPanes` → `whoAmI` → `known`, and
    by `mod/main.js` `standsFor`); a copy that starts takes the keyboard only when the
    app's focused pane is ITS OWN, once; `named()` goes by that; `standsFor` takes only
    a stand-in of a pane that goes by the tab, and with more than one native pane waits
    for the document (5 s, then a new conversation); `mod/agent.js` `settle` / `astray`
    (`met` is "in a row"); `mod/newpane.js`: a pane is asked for only by a document
    asked for a full `LAND_MS` after the module loaded (`LAG_MS`, `SETTLED_MS` gone),
    `carryOn` takes the space that has `job.tab`. Said by pane19 as worse than before:
    two panes opened alike get the keyboard only once an Agent holds one (seconds) or
    by a press; a slot pane whose document is unread at start gets the keyboard when it
    learns its tab (1 to 2.5 s), not at 80 ms.
  - **the daemon** ("Left by d19"; 19D1 to 19D6, 19Q1, 19S5): `mod/bridge.py`
    `shells_held()` (running "!" lines plus live groups of `shells_left`: it feeds
    `meta()["shells"]`, so `rests`, "stop if you rest", replace and `should_reap`
    follow; a daemon holding one gets a day unread, a closed pane too), `end_shells`
    (at the daemon's end one `error` note "What `!…` left running ended with Claude
    Code." before the kill), `as_json` with `finite` (ONE writer for the log, every
    command's print and the socket's answer: a number JSON has no word for is null),
    `a_time` (no infinities), guards at the line in `read_history` and
    `replay_workflows` (35 guards, 21 reached by `EveryOddLine`'s floor, 14 held by a
    test), `tend_log`'s wait doubling from 10 s to ten minutes, a guard's last 12
    frames to stderr once per exception, `schedule_age` (`maxAgeMs` where it is a
    positive number, else 30 days; 0 = "never" is 30 days too), `session_named` (a
    session id begins with a letter or digit: `find_transcript`, `cmd_sessions`,
    `cmd_todos`, `cmd_ensure`; `PLAIN_ID` itself is not narrowed), `Cut.flags()` drops
    an `at` that begins with a dash.
  - **tests**: `test/keymap.test.mjs`, `test/s19-box.test.mjs` (60), `test/b19-skill.
    test.mjs`, `test/pane19-keys` (88), `pane19-tab`, `pane19-split`, `pane19-settle`,
    `test/test_d19.py` (47); pins turned in `a17-news`, `split16-pane`,
    `route12-rename`, `new18-doors`, `test_d16`, `test_d18`, `test_tests18`,
    `test_daemon8`, `test_daemon9b`, `test_bridge.py` (`a_daemon` stubs `traced`). The
    tables of pass 18's tests lens: `tools/reviews/mutations-pass18.tsv`,
    `mutations-pass18-daemon.tsv`.
  - **installed**: the person's Mac has the FOURTEENTH install (2026-11-23 14:46 UTC,
    commit 234e0e5): nothing of pass 19's fixes but FB8's first half (`keysLooked`).
    The Mac has not answered since about 15:00 UTC; the fifteenth install waits for it.
  A REAL run's events and files are in the repo: `fixtures/workflow.jsonl` (recorded on
  2.1.330), `fixtures/workflow-run/`. Earlier passes' probes are under `/tmp/p18-*/`
  and `/tmp/p19-*/` (each lens' folder): reuse them. Your own folder is
  `/tmp/p20-<lens>/`; a daemon of your own runs on a slot name starting with `p20-`.
- Claude Code on this machine is 2.1.330 since 2026-11-22 (the person's conversations run
  it). The text of its binary is in `/tmp/p9-proto/s330.txt` when it exists
  (`s328.txt` beside it is 2.1.328, what the code's comments cite): greps over them run
  under `timeout`. A claim about Claude Code is checked against 2.1.330's text now.
- The OS sandbox that wrapped every Bash command is OFF since 2026-11-22: nothing but
  these rules keeps a command of yours in its place. You write only in a folder of your
  own under `/tmp` (`$TMPDIR` is unset: name the folder). Never write under
  `~/.local/state/my-claude`: the person's live panes run the helper from there (8S1).
  Start, use and end a daemon of your own within ONE command. The whole suite is green
  (node 4190, python 1329; python takes two to four minutes alone: bound it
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
  `p20-`, with a stand-in for `claude` as the
  python tests have, ended by you by pid. Never run `xclip` (on this machine it sets
  the person's own clipboard). Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
