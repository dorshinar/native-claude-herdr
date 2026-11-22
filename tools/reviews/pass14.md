# Pass 14 (2026-11-22): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD.
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Check that the fixes of pass 13 in your lens hold and did not break something else
  (everything from `# Pass 13` to the end: the lenses' sections `13B`, `13R`, `13H`,
  `13D`, `13A`, `13Q`, `13S`, `13W`, `13C`, `13P`, `13T`, and every "Left by …" section:
  daemon24, agents24, tests24), then look for what is still wrong. Do not report an
  open or a declined item again unless you have a new argument (open on purpose, low:
  13C4, 13H6, 12H1b, 11P6, 10H3, 10P3, 11H9's `shellLine`, 11R3 / 11C4's shared draft,
  11C8's write order, Esc held; and what each "Left by" section lists under "Open"); a
  fix that does not hold is a finding (name the item's id).
- What is new since the reviewers of pass 13 looked is `b94030b..HEAD` for the lenses
  that ran first and less for the later ones (`git log --oneline b94030b..HEAD -- mod`,
  `git diff b94030b HEAD -- mod/<file>`): pass 13's own fixes, reviewed by nobody but
  the lenses that came after each, the tests lens and their authors. Pass 13 found two
  narrow highs in the pane and two in the key rule, all of one class (something sent
  or run that the person did not ask for), each beside a fix of the pass before: so for
  each fix ask what it changed for the callers and the states it was not written for.
  Two rules were each made one place in pass 13; attack them as rules, not as lines:
  - **"words the pane puts in the box are never a shell line or a command with what
    stands under them"**: `mod/composer.js` `withAbove` (`reads(…).begins`, `typedSo`,
    `below`, `alone`, the token and `tokened`), `asMessage`, `tokenNote` / `sayTokens`,
    and for a command that comes back `commandBack` / `NAMED` / `commandsBack` (into an
    empty box as typed, else where ↑ brings it back with a line: asked by
    `takeReturned` and by `toClaude`'s catch); files are attached again only for what
    lands (`test/main13-box.test.mjs`, `test/main12-box.test.mjs`,
    `test/main10-pane.test.mjs`).
  - **"a key that is still down is nobody's new press"**: `mod/asks.js` `goesDown(key,
    { sure, chord })` over `repeat` (cadence: `gap`, `REPEATS_MOST_MS`) and `pressed`;
    its askers: the box's and the search's submit (`mod/composer.js`), a form field's
    submit and the card's `key` (`mod/asks.js`), `mod/sheet.js` `sheetKey`,
    `mod/screens.js` rename field, `mod/commands.js` Ctrl+Enter
    (`test/main13-keys.test.mjs`, `test/keys7-enter.test.mjs`; the tests' `letGo` /
    `released` in `test/stubs/pane.mjs`).
  - **the rest of pass 13's fixes**: `mod/composer.js` `knows` (what waits aside),
    `said()` / `saidOf` / `shown` (remembered against the box's text and each paste by
    identity); `mod/commands.js` `words` waiting for a paste, `SAID` / `saidHere`;
    `mod/tools.js` `patchless` / `unchanged` / `unknown` (a Write that changed nothing
    or says nothing of what changed), `mod/transcript.js` `hasNumbers`;
    `mod/bridge.py` (daemon24): `add_dir` asking with the lock let go and
    `patience=STUCK_S`, one lock per Claude Code's stdin, `log_over`'s patience,
    `linked` / `no_link` and `cmd_ensure`'s error for a linked slot, `opened_own`
    (`O_NOFOLLOW`), `private_folder`, `denied`'s escaped class without `?`,
    `submitUuid` / `sentAsUuid` read back under the sent uuid, `unkept(read=False)`
    (`test/test_daemon24.py`, `test/daemon24-readback.test.mjs`); `mod/agent.js`,
    `mod/agentkeys.js` (`labelled`), `mod/keyboard.js` (`othersIn`),
    `mod/agentabsent.js` (agents24: `test/agents24-*.test.mjs`).
  - tests24: tests only, for `## 13T`'s items (the ledger's "Left by tests24");
    `tools/reviews/mutations-pass13.tsv` (268 single breaks).
  - **this pass's own fixes** (the ledger's sections after `# Pass 14`: `14D`, `14C`,
    `14H` and "14C, 14H fixed by the main session"; for the lenses that come after
    them, and the tests lens): `mod/commands.js` `namesCommand(text, commands,
    { listed })` (the one answer to "a command for Claude Code by its name"),
    `refused(v)` and `words` (a scripted send waits while any paste is under way, and
    `submit` asks again: `words`); `mod/composer.js` `beginsAs`, `leftPlaced` /
    `commandsPlaced` / `leftUp` (a command a pane that closed left on its way: where
    ↑ brings it back, with a line; `takeLeft` answers the line it said), `free()` (a
    paste under way is a box that is not empty), `opens` / `sayOpened` with
    `mod/boxmarks.js` `cut(mark, open)` (a copy cut from the box's top leaves an
    empty line above a line that would run; the same in `mod/asks.js` `settleWords`),
    `withAbove`'s `coming`; `mod/asks.js` `typed()` (what is typed between two
    Shift+Enter is no repeat's beat); `mod/sheet.js` `sheetKey`'s `typing` (a digit
    in a sheet's field is only asked about); `mod/main.js` `changeFolder` (/cd's
    Enter heard let go) (`test/main14-box.test.mjs`, `test/main14-keys.test.mjs`).
    Then, from the robustness, rows and security lenses (`14R`, `14B`, `14S`):
    `mod/transport.js` `Out.up` / `keptUp` / `found({ up })` / `unsettled()` and
    `mod/composer.js` `keepUp` / `entries()` / `leftPlaced` (what the pane keeps for
    ↑ is kept beside the draft too, a "!" line as well), `leftUp`'s `open()`,
    `named()` (the hello's list and the names Claude Code's start gave), `opens` for
    a "/" alone, `leftUnsent`'s check of a kept entry; `mod/tools.js`
    `unchanged(s, input)` / `unknown`; `mod/store.js` `local-command-stderr`
    (`test/main14-box.test.mjs`, `test/box23-line.test.mjs`,
    `test/rows15-write.test.mjs`, `test/daemon24-readback.test.mjs`).
    From the agent, performance, protocol and words lenses (`14A`, `14P`, `14Q`,
    `14W`): `mod/agent.js` `sweepOthers`' `seen`; `mod/composer.js` `changed(cx,
    { person })` and `shown` (the box as it shows first); `mod/commands.js` `reads`'
    `known` ("name:firstword", "name (MCP)") and `NAMED`; `mod/store.js` the
    `<forked-skill-launch>` tail; `mod/main.js` `errorOf(parts)` (a line of several
    things, each for as long as it holds) with `leftUp`, `takeReturned`'s notes and
    `toClaude`'s catch (the "kept: ↑" line over the box, the token's line apart
    from the red "Not sent"), `sayOpened`'s `stays`
    (`test/agents24-others.test.mjs`, `test/main14-box.test.mjs`,
    `test/main13-box.test.mjs`, `test/small10-returned.test.mjs`).
    daemon25 (14D1 to 14D3, 14S1, 14S2: `mod/bridge.py`, `mod/tail.py`) is on
    `agent/daemon25` until the ledger has a "Left by daemon25".
- The text of Claude Code 2.1.328's binary is in `/tmp/p9-proto/s328.txt` when it exists
  (`/tmp/claude-strings.txt` is 2.1.326): greps over it run under `timeout`.
- Since 2026-11-21 every Bash command of yours runs in an OS sandbox. It lets a command
  write in more places than you may (the repo, the worktrees, `~/.cache`,
  `~/.local/state/my-claude`, `/tmp`): you write only in a folder of your own under
  `/tmp`. Never write under `~/.local/state/my-claude`: the person's live panes run the
  helper from there (8S1). Each command has its own pid
  namespace and its own network, and a process started in one command is not there for
  the next: start, use and end a daemon of your own within ONE command. In it the
  whole suite is green (node 3156, python 1050; python takes about 220 s of its 300 s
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
  `p14-`, with a stand-in for `claude` as the
  python tests have, ended by you by pid. Never run `xclip` (on this machine it sets
  the person's own clipboard). Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
