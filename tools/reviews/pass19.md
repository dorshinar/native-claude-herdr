# Pass 19 (2026-11-23): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD. Note
  the HEAD you start at (`git rev-parse --short HEAD`); main may move while you work:
  run your probes on a `git archive` copy of that HEAD in a folder of your own (the
  whole tree: the python suite needs `tools/` and `ref/`; `ref/gpui-kit.d.ts` is not
  checked in: copy it from the repo's `ref/` where a test asks for it).
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Pass 18 (everything from `# Pass 18` to the end) ran all eleven lenses and was not
  clean: one finding of the "run unasked" class, narrow (18S1: an Enter in one motion
  with a paste carried out a "/" line the paste alone made), mediums (18H1: a split-key
  pane that stayed was replaced at the next reload; 18R2: the scripted send beside the
  Enter's rule; 18P1: a card's rows of a line with no blank, quadratic, old), lows, a
  rows lens that came back clean, and 288 single breaks of the tests lens (46 real
  gaps, all filled). Everything was fixed the same day by eight fixers (box18, split18,
  d18, a18, then new18, tidy18, tests18, testsd18: each has a "Left by …" section) and
  the main session, and the fixes of the second four were seen by NO reviewer. That is
  this pass's work: check that the fixes of pass 18 in your lens hold and did not break
  something else, then look for what is still wrong. Do not report an open or a
  declined item again unless you have a new argument (open on purpose, low: 18A1 (seen
  live not to happen on 0.1.17), 17A3, 15P2, 15Q2, 16B5, 14P3, 14A2, 14H5's bound and
  chord, 13C4, 13H6, 12H1b, 11P6, 10H3, 10P3, 11H9's `shellLine`, 11R3 / 11C4's shared
  draft, 11C8's write order, Esc held, 14B1's same-length files behind the log's cut;
  what each "Left by" section lists under "Open", "Seen, not fixed", "Not fixed",
  "Found and left open" or "Left as is"; what "Left by bang25" and "From Dor" say is
  the kit's and cannot be mended); a fix that does not hold is a finding (name the
  item's id).
- The goal of this pass is a CLEAN pass. Eighteen passes found less each time but never
  nothing. What they teach: (1) since pass 12 nearly every serious finding was a narrow
  door opened by the fix before it, or an old hole in a corner no lens had walked
  (18S1: the fix of 17R1 guarded "!" and not "/"; 18P1: a loop nobody had timed); (2) a
  rule that rests on timing, on order or on a COUNT is suspect: look for the fact that
  would make it exact, and where the code already has that fact, a guess beside it is a
  finding (pass 18: `unknown`, a count of copies against documents, never ended; the
  whole choice it served was deleted); (3) state kept to make a choice safe is a cost:
  ask of every remembered thing what would break if it were not kept, and whether the
  choice that needs it buys anything; (4) a claim about Claude Code or about the app
  that was never checked against the binary's text or seen live was wrong twice
  ("paused"; "the app drops every copy's calls when one closes": not so on 0.1.17);
  (5) what the app does at a moment the mod does not control was the day's worst miss:
  the app builds its keymap anew when keys.json changes and drops what the mod bound
  (FB8: every bound key of the box dead until a reload; no test and no lens had the
  app's side of it). So: a finding needs a state a person can reach and a consequence
  he would meet, CONFIRMED BY RUNNING where the code can be run (a probe under your own
  folder in `/tmp`); "read only" findings are for what cannot be run, and say why; for
  each fix of pass 18 in your lens ask what it changed for the callers and the states
  it was not written for, and try those states; walk the corners by TABLE where your
  lens has kinds × doors; and list, for your lens, what the APP or CLAUDE CODE can do
  by itself between two of the mod's steps (a file of the app's changing, a reload, a
  copy closing, an update, a restart, a document written by another writer) and what
  the mod holds that such a moment makes stale. Report what you tried and found sound
  as carefully as what you found wrong: a lens that comes back "clean" must say what it
  ran.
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
- What is new since the reviewers of pass 18 looked (`git log --oneline 9d52870..HEAD --
  mod`, `git diff 9d52870 HEAD -- mod/<file>`; each lens of pass 18 looked at a HEAD
  between 9d52870 and 6c2235f: its section's first line in the ledger says which). By
  area, with the ledger's section that describes it:
  - **every door that sends from the box** ("Left by box18", "Left by tidy18"; 18R2,
    18R3, 18H2, 18H3, 18W2, 18S1, 18C4): `mod/composer.js` `asPressed(cx, act)` (the
    press, the wait of at most `ENTER_WAITS`, `pressedOn`, `notSent`: ONE place, called
    by `submit` and by `mod/commands.js` `words`, the scripted send; no `words` option
    any more), `pressedOn` comparing `mod/commands.js` `boxKind` (words, a "/" line, a
    shell line) now against the press: a paste may add to a message, never turn the
    Enter into another kind of act; a paste under way remembers what the read gave and
    whether all of it is in the box; `NOT_READ`'s words; `mod/asks.js` `answer`: a "no"
    that would take words while a paste is being read is not answered ("Not answered:
    the paste is still being read…", by `cardSays`); `mod/main.js` `sendNowKey` asks
    `free()`.
  - **a pane by a split key** ("Left by new18": the code as it stands; "Left by
    split18" and most of "Left by a18"'s 18A2 are its history and NO LONGER the code):
    `mod/newpane.js` (390 lines): a pane made with `new` and no `slot` NEVER holds a
    conversation; a job has one `state` (`found`, `asked`, `failed`, `closing`,
    `left`); `renew(machine)` puts failed and left jobs back to work at the next
    document; reads at a copy's start, every 60 ms for 2 s and while a job is under
    way, then five tries at 4, 8, 16, 32 and 60 s, then none; two lines of words for a
    pane that waits and one for a pane that gave up; nothing is kept outside the
    module (`mod/kept.js` is as before split18); `mod/agentabsent.js` `tabsOwn` is
    `props => !props.slot && !props.new`.
  - **the pane as an agent** ("Left by a18", "Left by tidy18"; 18A3, 18C6):
    `mod/agentlists.js` `WRITES`, `readAgain`, `rewritten` (a version conflict of the
    layout document means read again, at most `WRITES` writes: one rule for `attach`,
    `switchOn`, `settle`, `standFor`'s `placeBlock`, and `probe`, now bounded);
    `mod/agent.js` `settle` (`movedAt` set after the write, `order` reset at a
    conflict); `mod/agentswitch.js` `switchOn`.
  - **the mod's keys** ("From Dor: FB8"): NEW FILE `mod/keymap.js` (`bound(cx, name,
    bind)`: every set is bound through it; `keysLooked(cx)`, asked by the pane's
    one-second loop `watchLoop`: when the app's `keys()` are others than at the last
    look, every set is bound again); the four sets: `mod/composer.js` (the box),
    `mod/findbar.js`, `mod/keyboard.js` (the pane and the card), `mod/agentkeys.js`
    (from the app's own keys).
  - **the daemon** ("Left by d18", "Left by tidy18", "Left by testsd18"; 18D1, 18D2,
    18S3, 18C5): `mod/bridge.py` `replay_history` (a door around `history_told`: an odd
    line costs at most the history shown, said once: `NOT_READ_BACK`,
    `SOME_NOT_READ_BACK`, `NONE_READ_BACK`, each with `unread`, none kept across
    starts), the per-line guards, `Daemon.reads`, `log_over` returning False and
    `tend_log`'s back-off, `behind_cut`, `under()`, `cmd_sessions`' three guards,
    `cmd_prompts`, `cmd_stats`, `cmd_plugins`, the cost taken only as a number from 0 to
    2^53; gone: `lines_left_out`, `LINES_LOST`, `cut_holds`, `list_files`, `names_of`.
    Left open by testsd18, held by the doors: `read_history` raising on a compaction
    whose `preservedMessages.uuids` is a number; `replay_workflows` on a run's answer
    that is a `system` row whose `message` is a word; `NaN` / `1e999` in other lines
    writing a non-JSON log line.
  - **the workflow's rows, cards, words** (the main session: 18Q1, 18W3, 18W6, 18S2,
    18P1, FB7): `mod/workflow.js` `agentLine` (in a run that waits, only a QUEUED row
    reads "waiting"; a running row keeps its word and its clock), `waitStands`
    ("waiting · login changed"); `mod/sheets.js` (an opened agent waits only where its
    row is queued; /help's sentence); `mod/format.js` `HIDDEN` (more code points
    written out, the braille blank); `mod/asks.js` `cardRows` (a blank is looked for in
    the row's last quarter only); `mod/quote.js` `quoteChip` (the hover on a layer
    inside the pill).
  - **tests** ("Left by tests18", "Left by testsd18", "Left by tidy18"): the files
    `tests18-*`, `test_tests18.py`, `box18-box`, `new18-*`, `a18-*`, `tidy18-conflict`,
    `keymap.test.mjs`, `test_d18.py` (`EveryOddLine` asserts which of 33 guards its
    floor reaches: 23, by name and count); `test/stubs/mac.mjs` (one stand-in for the
    Mac's clipboard script), `test/stubs/splits.mjs` (rooms), `test/stubs/herdr.mjs`,
    `core.mjs`, `a16-world.mjs` (props null); the tables
    `tools/reviews/mutations-pass18.tsv` and `mutations-pass18-daemon.tsv`.
  - **installed**: the person's Mac has the thirteenth install (2026-11-23 13:18 UTC,
    commit 6c2235f: pass 18's first five merges, FB5, FB6, FB7; NOT new18, tidy18,
    tests18, testsd18 nor FB8's fix); the next install follows as soon as his
    conversations rest. His keys file has two rows for a pane by a split key
    (`cmd-alt-j`, `cmd-alt-shift-j`).
  A REAL run's events and files are in the repo: `fixtures/workflow.jsonl`,
  `fixtures/workflow-run/`. Earlier passes' probes are under `/tmp/p17-*/` and
  `/tmp/p18-*/` (each lens' folder): reuse them.
- Claude Code on this machine is 2.1.330 since 2026-11-22 (the person's conversations run
  it). The text of its binary is in `/tmp/p9-proto/s330.txt` when it exists
  (`s328.txt` beside it is 2.1.328, what the code's comments cite): greps over them run
  under `timeout`. A claim about Claude Code is checked against 2.1.330's text now.
- The OS sandbox that wrapped every Bash command is OFF since 2026-11-22: nothing but
  these rules keeps a command of yours in its place. You write only in a folder of your
  own under `/tmp` (`$TMPDIR` is unset: name the folder). Never write under
  `~/.local/state/my-claude`: the person's live panes run the helper from there (8S1).
  Start, use and end a daemon of your own within ONE command. The whole suite is green
  (node 3998, python 1282; python takes two to four minutes alone: bound it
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
  `p19-`, with a stand-in for `claude` as the
  python tests have, ended by you by pid. Never run `xclip` (on this machine it sets
  the person's own clipboard). Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
