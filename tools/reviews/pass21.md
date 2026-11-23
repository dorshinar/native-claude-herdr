# Pass 21 (2026-11-23, night): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD. Note
  the HEAD you start at (`git rev-parse --short HEAD`); main may move while you work:
  run your probes on a `git archive` copy of that HEAD in a folder of your own (the
  whole tree: the python suite needs `tools/` and `ref/`; `ref/gpui-kit.d.ts` is not
  checked in: copy it from the repo's `ref/` where a test asks for it).
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Pass 20 (everything from `# Pass 20` to the end) ran ten lenses and was not clean: no
  high; mediums 20S1 (Enter over a selection that is exactly one line break took the
  text before his LAST EDIT for the box before the Enter: the words that edit had
  taken out were sent; seen live), 20H2 (the box put back after an Enter inside a
  clipboard's read lost the paste behind a token), 20D1 (a pane whose daemon holds a
  "!" line's job stays on the older helper after an install and nothing said so),
  20B1 (a diagram of thousands of statements on one line was laid out inside a row's
  drawing); lows. Everything was fixed the same evening by the main session (the box,
  the card, the keymap, the rows) and two fixers (d20, a20: each has a "Left by …"
  section), and NONE of those fixes was seen by a reviewer. The tests lens did not run
  in pass 20: it is part of this pass. That is this pass's work: check that the fixes
  of pass 20 in your lens hold and did not break something else, then look for what is
  still wrong. Do not report an open or a declined item again unless you have a new
  argument (open on purpose or declined, low: 20A3 (the missing fact: whether a pane
  made under 85 ms before a hot reload is in `panes()` at its new copy's `init`), 20P1
  (one streaming answer of 300 KB), 20C1, 20C3, 20C6 and the rest of 20C2 and 20C4
  (refactors that are changes of their own), 20H1 = 20R1 (the context meter after a
  restart: settled by the live log, no bug), "/m" + "ode bypass" pasted behind what he
  typed (his own act, as "/mode " + "bypass"), 18A1, 17A3, 15P2, 15Q2, 16B5, 14P3,
  14A2, 14H5's bound and chord, 13C4, 13H6, 12H1b, 11P6, 10H3, 10P3, 11H9's
  `shellLine`, 11R3 / 11C4's shared draft, 11C8's write order, Esc held, 14B1's
  same-length files behind the log's cut; what each "Left by" section lists under
  "Open", "Still open", "Seen, not fixed", "Not fixed", "Not done", "Worse", "Found
  and left open" or "Left as is"; what "Left by bang25" and "From Dor" say is the
  kit's and cannot be mended); a fix that does not hold is a finding (name the item's
  id).
- The goal of this pass is a CLEAN pass. Twenty passes found less each time but never
  nothing; pass 20 had no high for the first time since pass 17. What they teach: (1)
  nearly every serious finding since pass 12 was a narrow door opened by the fix before
  it, or an old hole in a corner no lens had walked (20S1: three passes had read
  `typed[0]` as "the box before the Enter"; 20B1: a pattern nobody had timed on one
  long line); (2) a rule that rests on timing, on order or on a COUNT is suspect: look
  for the fact that would make it exact, and where the code already has that fact, a
  guess beside it is a finding (20S1 was settled by writing down what the field
  really says and when: "change" before "submit", and "change" also for a text left as
  it was); (3) state kept to make a choice safe is a cost: ask of every remembered
  thing what would break if it were not kept (new in pass 20: the box's `rewrote`,
  `mod/keyboard.js` `unsure()`, the daemon's `jobs` in its state file and `holds`, the
  flusher's Event); (4) a claim about Claude Code or about the app that was never
  checked against the binary's text or seen live was wrong four times now (the fourth:
  "30 days where no age is named", the main session's own, false in both builds); and
  a stand-in is not Claude Code: two lenses called the context meter wrong from their
  stand-in's numbers (20H1); (5) a reviewer's smallest fix can break what an earlier
  pass pinned as right (19S4's "the box still begins with the line of the press"
  against 17R1's walk): before you name a fix, run the suite's nearest walk or table
  over it; (6) what the app or Claude Code does at a moment the mod does not control
  (FB8). So: a finding needs a state a person can reach and a consequence he would
  meet, CONFIRMED BY RUNNING where the code can be run (a probe under your own folder
  in `/tmp`); "read only" findings are for what cannot be run, and say why; for each
  fix of pass 20 in your lens ask what it changed for the callers and the states it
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
- What is new since the reviewers of pass 20 looked (`git log --oneline b57c960..HEAD --
  mod`, `git diff b57c960 HEAD -- mod/<file>`; each lens of pass 20 looked at b57c960
  or 78042b1: its section's first line in the ledger says which). By area, with the
  ledger's section that describes it:
  - **the box and an Enter** ("## 20H"; 20S1, 20H2, 20S2, 20S3, 20W1, 20C4, 20P2):
    `mod/composer.js` `changed` (a change of his that leaves the text as it is makes
    `typed` that text twice and sets `rewrote`), `unbroken` (selects a rewritten break
    again; puts the box back through `pastesNow(before, true)` and `place`, as his own
    undo), `land` + `mod/boxmarks.js` `behind(mark, start, put)` (a later paste keyed at
    that place starts behind ALL that went in; its end is where `across` left it),
    `pressedOn` (a paste that changed the files of a "/" line or a shell line stops the
    Enter; `late` is gone: how long an Enter waits is `asPressed`'s timer alone),
    `WAS_READ` ("…Look at the box, then press Enter again."), `mod/input.js`
    `insertedChunk` (by 2,048-character slices, then by characters).
  - **the card of a served skill** ("## 20H", "## 20W", "## 20B"; 20S4, 20Q2, 20W2 to
    20W4, 20B4): `mod/askwords.js` `skillSays(req, why)`: "Skill changed." (from the
    description or the reason), "Loads "…"." as a warning where `mcp_skill.name` is not
    the name asked for (compared trimmed, without a leading "/"), "From the server "…",
    version …." only for what Claude Code's sentence or the reason does not hold (the
    version looked for as its first 15 characters and "…"), Claude Code's sentence,
    "Text from the server: "…"" (`server_description`); every server text quoted, cut,
    then written out; `mod/asks.js`: the heading "Load this skill?", the reason and
    Claude's line of a command kept once per card (20P3).
  - **the mod's keys** (20H5, 20H6): `mod/keymap.js` `written` (each pane sets a later
    binding of its own; it is made once: `lateAt`), `keysWatched` (an empty answer is
    asked again after 30 s; the folder with a slash at its end is the folder).
  - **rows** ("## 20B"): `mod/mermaid-layout.js` `statements(line)` (one pass),
    `sourceSize` (a ";" ends a statement as a line's end does; a line over 500
    characters is large); `mod/tools.js` `SKILL_SAYS` read by `mod/store.js` (a served
    skill's words are kept with its call's row; the first line taken off);
    `mod/store.js` `task_started` over an ended task takes `OF_AN_END` off.
  - **the daemon** ("Left by d20"; 20D1, 20D2, 20R2, 20Q1, 20D3, 20S5, 20C5, 20P4):
    `mod/bridge.py` `holds(meta)` (what holds a daemon that is no turn: shells,
    background, scheduled; `rests` is its negation; `ensure` answers `holds` with every
    stale daemon it leaves), `end_shells` (SIGTERM, up to `SHELL_ENDS_S`, then SIGKILL,
    running "!" lines too, at every end), `jobs` in `meta` and the state file and ONE
    `error` note at a start over a state that says a job was held and no end of the
    daemon's own, `schedule_age` (no `maxAgeMs`: 7 days; 0, a non-age, a job first
    heard of in a CronList: 30; a named age: a year at most), `printable()` for
    `raised_at`, `left_runs`, `an_option`, the flusher waiting on an Event set behind
    each queued piece (cleared before the flush). The pane's side: `mod/transport.js`
    and `mod/main.js` read `holds`: one line per cause over the box, once ("The pane
    was updated. This conversation is updated too once the "!" command that still runs
    has ended, or after /exit (which ends that command)."), and Send now's line names
    the cause. d20's own "Not done": the pane does not name the job's line; the clock
    still asks `ensure --replace` every 15 minutes; a running line whose shell leaves at
    SIGTERM while its children do not; a one-time schedule's `nextFireAt` has no cap.
  - **the pane as an agent** ("Left by a20"; 20A1, 20A2, 20C2, 20C5): `mod/agent.js`
    `docsFor(view, null)` (first the machines the app lists a pane of the mod on, then
    the machine of `focused().tab`, then Claude's and the rest), `findOwn` taking a
    `sure` name back through `mod/keyboard.js` `unsure()` when the document has more
    than one pane the copy can be (counted over the whole document for a slot copy),
    `mod/main.js` `awaitsOwn` backing off (0, 250, 750, 1750, 3750 ms), `mod/standin.js`
    `modPanes(doc, mod)` as the one walk (`findPane`, `findPanes`, `tabsIn` gone). Said
    by a20 as worse: R loses its true name at its Agent's next look once a twin exists;
    after a "no" the pane begins up to 250 ms later; with `/agent off` nothing reads
    the document again.
  - **tests**: `test/s20-box.test.mjs`, `test/b20-rows.test.mjs`, `test/p20-perf.test.
    mjs`, `test/b19-skill.test.mjs` (rewritten), `test/keymap.test.mjs`,
    `test/test_d20.py` (39), `test/d20-held.test.mjs`, `test/a20-far`, `a20-order`,
    `a20-twins`, `a20-walk`; pins turned: 17R1's walk in `test/h17-box.test.mjs` (a
    shell line with a file no longer goes), the tests that quote `WAS_READ`,
    `test_daemon9a` (four), `test_d19` (one), `test_daemon8` / `test_daemon9b` (seven
    days again), `test_d18` (guard names, not counts), `pane19-tab`, `standin.test`.
    Pass 19's and pass 20's fixes have had NO tests lens: `tools/reviews/
    mutations-pass18.tsv` and `mutations-pass18-daemon.tsv` are the last tables.
  - **installed**: the person's Mac has the FOURTEENTH install (2026-11-23 14:46 UTC,
    commit 234e0e5): nothing of pass 19's or pass 20's fixes but FB8's first half. The
    Mac has not answered since about 15:00 UTC; the fifteenth install waits for it.
  A REAL run's events and files are in the repo: `fixtures/workflow.jsonl` (recorded on
  2.1.330), `fixtures/workflow-run/`. Earlier passes' probes are under `/tmp/p19-*/`
  and `/tmp/p20-*/` (each lens' folder): reuse them. Your own folder is
  `/tmp/p21-<lens>/`; a daemon of your own runs on a slot name starting with `p21-`.
- Claude Code on this machine is 2.1.330 since 2026-11-22 (the person's conversations run
  it). The text of its binary is in `/tmp/p9-proto/s330.txt` when it exists
  (`s328.txt` beside it is 2.1.328, what the code's comments cite): greps over them run
  under `timeout`. A claim about Claude Code is checked against 2.1.330's text now.
- The OS sandbox that wrapped every Bash command is OFF since 2026-11-22: nothing but
  these rules keeps a command of yours in its place. You write only in a folder of your
  own under `/tmp` (`$TMPDIR` is unset: name the folder). Never write under
  `~/.local/state/my-claude`: the person's live panes run the helper from there (8S1).
  Start, use and end a daemon of your own within ONE command. The whole suite is green
  (node 4241, python 1368; python takes two to four minutes alone: bound it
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
  `p21-`, with a stand-in for `claude` as the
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
