# Pass 12 (2026-11-21): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD.
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Check that the fixes of pass 11 in your lens hold and did not break something else
  (everything from `# Pass 11` to the end: the lenses' sections `11B`, `11D`, `11R`,
  `11C`, `11Q`, `11S`, `11A`, `11H`, `11W`, `11P`, `11T`, `11L1`, and every "Left by …"
  and "… fixed by the main session" section: link20, box20, agents20, adrift21, marks21,
  tests22a, tests22b), then look for what is still wrong. Do not report an open or a declined item
  again unless you have a new argument (the open ones of pass 11, low, on purpose: 11P6,
  10H3, 10P3, 11H9's `shellLine`, 11R3 / 11C4's shared draft, 11C8's write order; and
  what each "Left by" section lists under "Open"); a fix that does not hold is a finding
  (name the item's id).
- What is new since the reviewers of pass 11 looked is `48210f3..HEAD`
  (`git log --oneline 48210f3..HEAD -- mod`, `git diff 48210f3 HEAD -- mod/<file>`). Pass
  11 ended with a new module and several fixes on top of fixes; the newest code has been
  reviewed least, some of it by nobody but the tests lens:
  - **`mod/boxmarks.js`** (marks21; reviewed by nobody but the tests lens): `BoxMarks`
    (`text`, `copies`, `landing`, `were`, `known`), `across(edit)` the one mover, the
    splices `above`, `cut`, `renumbered`, `read(now, own)`, `came`, `rest`, `moved`,
    `reach` (the short way for a key below the last place); and its users in
    `mod/composer.js`: `marks`, `placed()`, `has`, `alone`, `shown`, `unmarked`,
    `leftBox` (with what it remembers), `settleUnsent`, `takeLeft` and its three lines,
    `takeReturned` (the `anew` line), `toClaude`'s catch (four cases of the entry's
    `log`), `reattach`'s rule for a kept file, `pastesNow(now, own)`, `init`,
    `keepSending`, `entries` (`test/marks21-*.test.mjs`, `test/box20-*.test.mjs`,
    `test/main11-box.test.mjs`). The one rule: a mark holds while its lines stand whole.
  - **the ledger after link20 and adrift21** (`mod/transport.js`): `Out.log` with four
    values (null, 'shown', `{ back, maybeRan }`, 'adrift') and `Out.loose`,
    `settle(anyway, loose)` their one writer (it also calls `takenBack`), `cutLoose`,
    `ashore` (`anew`), `unsettled` (a shown entry while its copy stands; an adrift one
    wherever), `enter`'s two bounds (400 entries, `LEDGER_CHARS`), `givenBack`, `found`,
    `line`, `nameTaken`, `startedWith` laying status's `terminal` over `start`;
    `mod/store.js` `readBack`, `history.of`, `spoken`; `mod/kept.js` `sendingOf(slot)` /
    `take()` (one writer of the `sending` file per conversation)
    (`test/link20-*.test.mjs`, `test/adrift21-*.test.mjs`).
  - **the daemon's denial, third shape** (`mod/bridge.py`; the main session's): no wait
    any more. `with_denial`, `kept_from_claude`, `denied`, `Daemon.layered` (set by
    `start`), `flag_layer`, `start`'s requests in order (`initialize`,
    `apply_flag_settings` where layered, `list_permission_rules`, `get_settings`) under
    `except Shut`, `layer_answered`, `rules_read` (the answer's rules are under `state`:
    seen live), `say_unruled` / `said_unruled` and its resetters, `NOT_TAKEN` /
    `NOT_HELD` / `MANAGED_ONLY` / `NOT_AMONG`, `claude_now`, `write(obj, to=…)` (two
    checks), `user_message` and `shell` writing `to`, `STARTED_AGAIN`, `slot_named`,
    `tidy_state` (a link skipped, the leftover `settings.json`), `for_terminal` and
    status's `terminal`; `mod/commands.js` /terminal's `unruled` line
    (`test/test_main10.py`, `test/test_main11.py`, `test/main11-terminal.test.mjs`).
    LOG.md's last three entries say what Claude Code 2.1.328 does.
  - **agents20** (`mod/agent.js` `sweepOthers`, `endOrphans` with its second look,
    `remade` as a set, `kin`, `disowns`, `close`'s `gone`; `mod/agentkeys.js`
    `standsFor`, `frame`; `test/agents20-*.test.mjs`).
  - **11L1** (`mod/asks.js` `pressed(key, sure, chord)`, `repeat(key, chord)`; the box
    says its chord, `mod/composer.js` near the field's "submit"; found by a live look:
    the kit says nothing of an Enter let go under Shift) (`test/keys7-enter.test.mjs`);
    `mod/input.js` `changedSpan` as plain loops.
  - `mod/composer.js` `redKept(uuids, change)` (a cut copy and a give-back landing
    above leave a red line that is another message's; `above`, `cutCopy`;
    `test/main11-box.test.mjs`, `test/tests22-box.test.mjs`): reviewed by nobody.
  - tests22a, tests22b: tests only (`test/tests22-*`, `test/test_tests22.py`), and
    `tools/reviews/mutations-pass11.tsv` (319 single breaks, which were caught and by what).
  - **this pass's own fixes** (the ledger's sections after `# Pass 12`; for the tests
    lens, which comes after them, and the next pass): link23 (`mod/transport.js`
    `asPast(had)` in place of the three clearings of `returned`, `unsettled` keeping a
    "!" line, `cutLoose` with `wholes`; `mod/composer.js` `withAbove`'s `alone` line;
    `test/link23-back.test.mjs`); daemon23 (`mod/bridge.py` `heard(proc)`, `write`'s
    `WHOEVER` and None, `tidied(*parts)` and `Daemon.__init__` refusing a linked slot,
    `unruled_next`, a `BrokenPipeError` as `Shut`, `adddir` under `starting`, `let_go`
    ending the leftover, `denied` escaping for the rule over the pattern,
    `with_denial` once per start, `initialized(resp, told)`; `test/test_daemon23.py`);
    box23 (`mod/composer.js` `keptCopies`, `late`, `copyLines`, `spliced`,
    `judged.stays`, `pastesNow(now, own, e)`; `mod/boxmarks.js` `above` with an item's
    own `copies`, `holds(m, words)`; `mod/transport.js` `line()` with `box = false`,
    `hand(entry, cmd, how)`; `test/box23-*.test.mjs`); the main session's (12H1
    `mod/asks.js` `repeat` for a key known to repeat; 12H2 `mod/boxmarks.js`
    `lapse(over)` asked by `marksTo`; 12H4 no red line where `log.back`; 12H5
    `gaveBack(uuid)`; 12A1 `mod/agentkeys.js` `standsFor`; 12W1, 12W2 the lines of
    `takeReturned` and `takeLeft`; 12P1 `ashore` clearing `settledAt`; 12P3 `settle`;
    `test/main12-box.test.mjs`, `test/main12-link.test.mjs`, `test/keys7-enter.test.mjs`,
    `test/agents20-keys.test.mjs`).
  - GONE since pass 11's reviewers looked (the ledger's older entries name them as
    history): `class Guard`, `kept_out`, `GUARD_S`, `NOT_YET_KEPT_OUT`,
    `KEPT_OUT_AFTER_ALL`, `NOT_KEPT_OUT`, `guarded`, `unguarded`, the note kind "said";
    `Session.adrift`, the `unsent` getter; composer.js `copies` as a field, `movedMarks`,
    `marksWere`, `holds`, `holdsWhole`, `cameEnd` and `landing` as fields (getters now).
- The text of Claude Code 2.1.328's binary is in `/tmp/p9-proto/s328.txt` when it exists
  (`/tmp/claude-strings.txt` is 2.1.326): greps over it run under `timeout`.
- Since 2026-11-21 every Bash command of yours runs in an OS sandbox. It lets a command
  write in more places than you may (the repo, the worktrees, `~/.cache`,
  `~/.local/state/my-claude`, `/tmp`): you write only in a folder of your own under
  `/tmp`. Never write under `~/.local/state/my-claude`: the person's live panes run the
  helper from there (8S1). Each command has its own pid
  namespace and its own network, and a process started in one command is not there for
  the next: start, use and end a daemon of your own within ONE command. In it the
  whole suite is green (node 3003, python 1011; python takes about 205 s of its 300 s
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
  `p12-`, with a stand-in for `claude` as the
  python tests have, ended by you by pid. Never run `xclip` (on this machine it sets
  the person's own clipboard). Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
