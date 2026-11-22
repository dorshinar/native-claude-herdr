# Pass 13 (2026-11-22): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD.
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Check that the fixes of pass 12 in your lens hold and did not break something else
  (everything from `# Pass 12` to the end: the lenses' sections `12R`, `12D`, `12H`,
  `12B`, `12S`, `12A`, `12Q`, `12W`, `12C`, `12P`, `12T`, and every "Left by …" section:
  link23, daemon23, box23, tests23), then look for what is still wrong. Do not report an
  open or a declined item again unless you have a new argument (open on purpose, low:
  12H1b, 11P6, 10H3, 10P3, 11H9's `shellLine`, 11R3 / 11C4's shared draft, 11C8's write
  order; and what each "Left by" section lists under "Open"); a fix that does not hold
  is a finding (name the item's id).
- What is new since the reviewers of pass 12 looked is `b94030b..HEAD`
  (`git log --oneline b94030b..HEAD -- mod`, `git diff b94030b HEAD -- mod/<file>`): pass
  12's own fixes, about 35 of them, reviewed by nobody but the tests lens and their
  authors. Pass 12 found one narrow high that was a regression of a fix of pass 11
  (12H1) and several defects that a fix of pass 11 had opened (12A1, 12P1, 12C1): so
  for each fix ask what it changed for the callers and the states it was not written for.
  - **`mod/transport.js`** (link23, box23, the main session): `asPast(had)` in place of
    the three clearings of `state.returned` (the first read in `run`, `stream`'s
    `opening`, `sleepUntilWoken`): of what the past gave back a record stays where this
    session sent it and its ledger entry has no `log.back`, or its entry is adrift, or
    it stood in `returned` before the read; `unsettled()`; `line()` with `box = false`;
    `hand(entry, cmd, how)` the one writer of `answer` (its guard's `entry.line ||`);
    `cutLoose` with `wholes`; `ashore` clearing `settledAt`; `settle` (`row ||
    spoken(…)`) (`test/link23-back.test.mjs`, `test/box23-line.test.mjs`,
    `test/main12-link.test.mjs`).
  - **`mod/composer.js` and `mod/boxmarks.js`** (box23, the main session): `keptCopies`
    read by both starts (`init`, `late`, and the draft that waited aside: `takeAside`,
    whose kept entry carries `copies`), `BoxMarks.above` taking an item's own `copies`
    at its offset, `BoxMarks.holds(m, words)` asked by `has` and `draftedIn`,
    `copyLines(out)` for `goes()` and `cutCopy`, `spliced(cx, uuids, make)` for `above`
    and `cutCopy` with `redKept` inside, `pastesNow(now, own, e)`, `judged.stays`
    (`goes()`'s "no" remembered), `lapse(over)` asked by `marksTo`, `gaveBack(uuid)`,
    `withAbove`'s `alone` (a kept "!" line comes back as typed where it is all the box
    holds), `toClaude`'s catch (no red line where `log.back`), the lines of `takeLeft`
    (a "!" line "ran"; "Enter here says it to Claude as words") and of `takeReturned`
    (an `anew` give-back that may have run) (`test/box23-*.test.mjs`,
    `test/main12-box.test.mjs`, `test/link23-back.test.mjs`).
  - **`mod/bridge.py`** (daemon23): `heard(proc)` for a Claude Code's lines and its
    end, `write`'s default `WHOEVER` and None as nobody, a `BrokenPipeError` as `Shut`,
    `tidied(*parts)` (the tidy follows no link) and `Daemon.__init__` refusing a slot
    whose folder is a link, `unruled_next` (set by `op_restart`, cleared by `start`),
    `adddir` asking and keeping under `starting`, `let_go` ending the leftover Claude
    Code, `denied` escaping for the rule over the pattern (two levels, as Claude Code
    writes and lists a rule), `with_denial` once per start with `str()` inside,
    `initialized(resp, told)` saying an answer without `workspace_trust_recorded` as
    "not kept" (`test/test_daemon23.py`).
  - **`mod/asks.js`** `repeat` (12H1: a key known to repeat goes on repeating whatever
    the chord; 12H1b is open on purpose); **`mod/agentkeys.js`** `standsFor` (12A1).
  - **found by tests23's tests, fixed by the main session, reviewed by nobody**:
    `mod/composer.js` `withAbove`'s `top(i)` (words typed as a shell line or a command
    are a token at the box's top with words under them: 12T7, a lone "!" ran the
    person's words in a shell), `late`'s aside draft kept as it stood with its `pastes`
    (12T8), `reattach` by `mod/transport.js` `uploadName` (12T9)
    (`test/main12-box.test.mjs`, `test/pane9-late.test.mjs`, `test/box23-late.test.mjs`,
    `test/main11-box.test.mjs`).
  - **this pass's own fixes** (the ledger's sections after `# Pass 13`; for the lenses
    that come after them, and the tests lens): `mod/composer.js` `withAbove`'s one
    rule for words that begin as a shell line or a command (never one with what
    stands under them: `reads(…).begins`, `typedSo`, the redirect of what would land
    under such words; `asMessage(text)`), `knows` also by what waits aside;
    `mod/commands.js` `words` waiting for a paste; `mod/asks.js` `repeat`'s cadence
    (`gap`, `REPEATS_MOST_MS`) and `goesDown(key, { sure, chord })`, the one door for
    a key going down (the box's and the search's submit, a form field's, `sheetKey`,
    the card's `key`, the rename field, Ctrl+Enter's binding: 13C1, 13C2);
    `mod/composer.js` `commandsBack` / `commandBack` (a command that comes back: into
    an empty box as typed, else where ↑ brings it back, with a line: 13C3),
    `tokenNote` / `sayTokens` (13W1), `said()` remembered (`saidOf`: 13P1);
    `mod/tools.js` `unchanged(s)` / `unknown(s)` (a Write that changed nothing, or
    says nothing of what changed), `mod/transcript.js` `hasNumbers`; daemon24, merged
    (`mod/bridge.py`: /add-dir's ask with a bound and the lock let go, a linked slot
    refused by `ensure` too, `opened_own` / `private_folder`, `?` unescaped in a
    rule, `submitUuid` / `sentAsUuid` read back; `unkept(read=False)`); agents24,
    merged (`mod/agent.js`, `mod/agentkeys.js` `labelled`, `mod/keyboard.js`
    `othersIn`, `mod/agentabsent.js`: the ledger's "Left by agents24")
    (`test/main13-box.test.mjs`, `test/main13-keys.test.mjs`, `test/keys7-enter.test.mjs`,
    `test/rows15-write.test.mjs`, `test/test_daemon24.py`, `test/agents24-*.test.mjs`).
  - tests23: tests only; `tools/reviews/mutations-pass12.tsv` (277 single breaks).
- The text of Claude Code 2.1.328's binary is in `/tmp/p9-proto/s328.txt` when it exists
  (`/tmp/claude-strings.txt` is 2.1.326): greps over it run under `timeout`.
- Since 2026-11-21 every Bash command of yours runs in an OS sandbox. It lets a command
  write in more places than you may (the repo, the worktrees, `~/.cache`,
  `~/.local/state/my-claude`, `/tmp`): you write only in a folder of your own under
  `/tmp`. Never write under `~/.local/state/my-claude`: the person's live panes run the
  helper from there (8S1). Each command has its own pid
  namespace and its own network, and a process started in one command is not there for
  the next: start, use and end a daemon of your own within ONE command. In it the
  whole suite is green (node 3087, python 1043; python takes about 220 s of its 300 s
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
  `p13-`, with a stand-in for `claude` as the
  python tests have, ended by you by pid. Never run `xclip` (on this machine it sets
  the person's own clipboard). Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
