# Pass 15 (2026-11-22): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD.
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Check that the fixes of pass 14 in your lens hold and did not break something else
  (everything from `# Pass 14` to the end: the lenses' sections `14D`, `14C`, `14H`,
  `14R`, `14B`, `14S`, `14A`, `14P`, `14Q`, `14W`, the "fixed by the main session"
  notes under them, "Left by daemon25", "Left by bang25" when it is there, and "From
  Dor"), then look for what is still wrong. Do not report an open or a declined item
  again unless you have a new argument (open on purpose, low: 14P3, 14A2, 14H5's bound
  and chord, 13C4, 13H6, 12H1b, 11P6, 10H3, 10P3, 11H9's `shellLine`, 11R3 / 11C4's
  shared draft, 11C8's write order, Esc held, 14B1's same-length files behind the
  log's cut; and what each "Left by" section lists under "Open"); a fix that does not
  hold is a finding (name the item's id).
- The goal of this pass is a CLEAN pass. Fourteen passes found less each time but never
  nothing, and since pass 12 nearly every serious finding was a narrow door opened by
  the fix before it. So: (1) a finding needs a state a person can reach and a
  consequence he would meet, CONFIRMED BY RUNNING where the code can be run (a probe
  under your own folder in `/tmp`); "read only" findings are for what cannot be run,
  and say why; (2) for each fix of pass 14 in your lens ask what it changed for the
  callers and the states it was not written for, and try those states; (3) report
  what you tried and found sound as carefully as what you found wrong: a lens that
  comes back "clean" must say what it ran.
- What is new since the reviewers of pass 14 looked is `3fc244e..HEAD`
  (`git log --oneline 3fc244e..HEAD -- mod`, `git diff 3fc244e HEAD -- mod/<file>`):
  pass 14's own fixes, seen by the lenses that came after each and by their authors.
  By area:
  - **the box** (`mod/composer.js`, `mod/boxmarks.js`, `mod/commands.js`,
    `mod/asks.js`, `mod/quote.js`, `mod/main.js`): `namesCommand(text, commands,
    { listed })` with `NAMED` and `reads`' `known` (the one answer to "a command for
    Claude Code by its name"), `named()`, `beginsAs`, `commandIn`; `refused(v)` and
    `words` / `submit`'s `words` (a scripted send); `leftPlaced` / `commandsPlaced` /
    `commandsBack` / `keepUp` / `leftUp` and `takeLeft` answering its line (a command
    or a "!" line that did not go and is kept where ↑ brings it back: on the ledger
    as `Out.up` (`mod/transport.js` `keptUp`, `found({ up })`, `unsettled()`,
    `boxed`), written by `entries()`, read again by the pane after); `free()`;
    `opens` / `sayOpened` with `BoxMarks.cut(mark, open)` and `asks.js`
    `settleWords` (an empty line left above a line that would run); `withAbove`'s
    `coming`; `leftUnsent`'s check of a kept entry; `changed(cx, { person })` with
    `asks.typed()`; `shown` (the box as it shows first); `main.js` `errorOf(parts)`
    (a line of several things, each for as long as it holds) with `leftUp`,
    `takeReturned`'s notes, `toClaude`'s catch (the "kept: ↑" line over the box;
    the token's line apart from the red "Not sent"); and, when "Left by bang25" is
    in the ledger, the shell line's mark: `Composer.bang`, `text()` / `range()` /
    `setRange` / `setValue` / `swallow` / `unbang`, the key context `MyClaudeBang`
    (the "!" of a shell line is the mark beside the field, not a character in it;
    everything that reads the box still sees it as the text's first character).
  - **keys** (`mod/asks.js`, `mod/sheet.js`, `mod/main.js`): `typed()` and `gap`;
    `sheetKey`'s `typing` (a digit in a sheet's field is only asked about);
    `changeFolder` (/cd's Enter heard let go).
  - **rows** (`mod/tools.js`, `mod/store.js`): `unchanged(s, input)` / `unknown`; the
    `local-command-stderr` tag; the `<forked-skill-launch>` tail.
  - **sheets** (`mod/sheet.js`): `factRows`: a click on a row copies its value.
  - **the daemon** (`mod/bridge.py`, `mod/tail.py`; daemon25): a message stored anew
    as Claude Code's loader gives it back (`settle`, `all_there`, `read_whole`,
    `SKIP_OVER`, `READ_WHOLE`; `read_history`'s anchor behind a kept-rows
    compaction); `own_fd` (no second name, opened without truncation or waiting,
    looked at, then emptied), `opened_new(path, how)`, `opened_read`, `NotOwn` /
    `NoFile`, `no_link`'s words; `add_dir` for a Claude Code that ended under the
    question; `unkept(read)` with `said_unread`.
  - **the agent** (`mod/agent.js`): `sweepOthers`' `seen`.
  - tests: `test/main14-box.test.mjs`, `test/main14-keys.test.mjs`,
    `test/test_daemon25.py`, `test/copy25-facts.test.mjs`, `test/bang25-box.test.mjs`
    when it is there, and the changed older ones the ledger names.
- The text of Claude Code 2.1.328's binary is in `/tmp/p9-proto/s328.txt` when it exists
  (`/tmp/claude-strings.txt` is 2.1.326): greps over it run under `timeout`.
- Since 2026-11-21 every Bash command of yours runs in an OS sandbox. It lets a command
  write in more places than you may (the repo, the worktrees, `~/.cache`,
  `~/.local/state/my-claude`, `/tmp`): you write only in a folder of your own under
  `/tmp`. Never write under `~/.local/state/my-claude`: the person's live panes run the
  helper from there (8S1). Each command has its own pid
  namespace and its own network, and a process started in one command is not there for
  the next: start, use and end a daemon of your own within ONE command. In it the
  whole suite is green (node 3215, python 1118; python takes about 220 s alone: bound it with `timeout 420`; its old 300 s
  limit): a test that fails in it is a finding. If a command fails on the
  sandbox, do not work around it: say so.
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
  `p15-`, with a stand-in for `claude` as the
  python tests have, ended by you by pid. Never run `xclip` (on this machine it sets
  the person's own clipboard). Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
- Already found in this pass and being fixed while you read (do not report them again;
  their sections `15H`, `15D`, `15B`, `15A` are in the ledger): 15H1 (an action handed
  on with `cx.propagate()` is run by the app as a command: commands.js `keyedOn`,
  keyboard.js `takes`; fixer keys15), 15D1, 15D2, 15B1, 15B2, 15A1 (fixer low15). A
  LIVE FACT that 15H1 taught, which the stubs do not show: a key the mod binds in a key
  context around a kit field is the mod's before the field sees it, and an action no
  handler takes is not the field's afterwards: the app carries it out as the mod's
  command of that name (or says "… failed"). Judge by it where your lens meets a key.
- "Left by bang25" is in the ledger (the shell line's mark; and what the main session
  changed after it: Enter in an empty shell line sends nothing, `backBang`).
- Merged since (new for you to look at, `1eb5e2e..HEAD -- mod`): 15H1's fix (keys15 and
  the main session): commands.js `keyedOn` runs a key's `run` where its place takes it
  and its row's `instead` where not, and nothing is ever handed on; keyboard.js
  `takes`, `fieldBefore` (the form's own field before: asks.js `before`), `typed()`;
  `pastesThere`; `scrolls` under a sheet; sheets.js `typed: false`; `unfolds: true` on
  the Background work sheet. Seen live in the test window: the ledger's notes under 15H.
  Also found and in work or for Dor, not to be reported again: 15Q1 (with low15), 15Q2,
  15Q3. The robustness lens came back clean (`15R`).

