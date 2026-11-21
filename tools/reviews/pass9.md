# Pass 9 (2026-11-21): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD.
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known. Check that the fixes
  of pass 8 in your lens hold and did not break something else (everything from `# Pass 8`
  to the end: the lenses' sections `8C`, `8S`, `8D`, `8R`, `8A`, `8B`, `8Q`, `8W`, `8P`,
  `8H`, and every "Left by …" section: pane13, box14, agents14, daemon13, link14,
  oracle14, cut15, rows15), then look for what is still wrong. Do not report an open or
  a declined item again unless you have a new argument; a fix that does not hold is a
  finding (name the item's id).
- What is new since the reviewers of pass 8 looked is `8bcac11..HEAD`
  (`git log --oneline 8bcac11..HEAD -- mod`, `git diff 8bcac11 HEAD -- mod/<file>`). Pass 8
  ended with refactors, and a refactor is new code: it has been reviewed least:
  - `mod/composer.js`: the one way back into the box (`above(items, cx)`, `withAbove`,
    `restored`, `pastesNow(now, own, kept)`, `changedSpan(before, now, fromEnd)` in
    `mod/input.js`), a command the pane sent coming back as typed (`commandSaid`,
    `asSent`, `recalled`, `runsTyped` / `saidHere` in `mod/commands.js`), a blank before
    a command making words, `commandIn`, `lacks()`, the "@" list's agent rows
    (`agentRows`, `agentMention`);
  - `mod/asks.js`: `submitForm` through `wordsBack(…, form)`, `NO_LONGER_WAITS`; the
    store's `filled`;
  - `mod/store.js`: `undelivered(state, uuid, reason, maybeRan, rowAt)`, `notSent`;
  - `mod/transport.js`: `Flight` for the helper on its way and for a start, `ensure(as)`
    with the table `ASKINGS` and `covers`, `kick(fewer)`, `launch` without a caught
    `status`, `handOff` asking again, `--within`, `status --cut`; how the helper is run:
    `BOOT` answering the compiled form's hash, `LOAD`, `RUN`, `viaCopy`, `MISPLACED`;
  - `mod/bridge.py`: the helper's own start (`CHECKED`, `started_by`), what Claude Code
    may not write (`kept_from_claude`, `with_denial`), `Waits` in `cmd_ensure`, a "!"
    line's process group (`apart`, `end_shells`) and its two messages marked
    `client_composed`, a refused command at a held daemon (`came_to_nothing`,
    `let_go`), /resume of the slot's own conversation, the cut as one value (cut15:
    the ledger's "Left by cut15"), `unnamed` / `mention` with the rules the oracle found;
  - `mod/kept.js`: `again(cx)`, `giveUp`;
  - `mod/agent.js`, `mod/agentabsent.js`, `mod/agentkeys.js`, `mod/standin.js`,
    `mod/states.js` after agents14: `misplaced()`, `own`, `left()`, `findOwn`, `notOwn`,
    `mayBeBusy`, `differs`, `daemonSays`, `readToEnd`; `fireAlert` in `mod/main.js`;
  - `mod/quote.js`: "/name" in backticks (`namesSkill`, `slashed`, `skillNames` in
    `mod/input.js`), the refusal behind a command's name; `mod/sheet.js` `arrived`;
  - the tests' oracle of what Claude Code reads from a typed message
    (`test/stubs/mentions.mjs` `reads(message, known)`) and its fuzzes.
- Newer still (`3ccadce..HEAD`: this pass's own fixes, which only the tests lens and the
  next pass look at; the ledger's sections after `# Pass 9` say what each did):
  - by the main session: 9C1-9C5 (`test/main9-{again,taken,kept,enter}.test.mjs`),
    9B1-9B4, 9P3, 9P4 (`test/main9-rows.test.mjs`), 9S5 / 9Q1 (`mod/input.js` `keyword`,
    `unkeyed`; `test/main9-keywords.test.mjs`), 9P1 (`mod/bridge.py` `class Most`), 9D4
    (`rooted_at`), 9W1 (`not_kept_out`) (`test/test_main9.py`);
  - link16: `mod/transport.js` `launch`'s `UNHELD_TRIES`, `ENSURE_WAY_MS` /
    `ENSURE_CALL_MS`, `BOOT`'s `new(t)` (`test/link16-*.test.mjs`, `test/test_link16.py`);
  - daemon16: `mod/bridge.py` `let_go`, `with_denial(args, cwd, kept_in)`,
    `settings_named` / `TAKES_ONE`, `own_program`, `group_there` / `tend_left`,
    `opened_new`, the "!" line's `text_not_typed` (`test/test_daemon16.py`);
  - agents16: `mod/agent.js` `giveBack`, `anothersOwn`, `findOwn`'s null / false,
    `awaited`; `mod/agentkeys.js` `standsFor`; `mod/main.js` `leaves`
    (`test/agents16-*.test.mjs`);
  - enter17: `mod/commands.js` `reads(typed, { files, commands, said })` and `keeps`,
    `mod/composer.js` `submitText` dispatching on it, `shellLine`, `toClaude`
    (`test/enter17-reads.test.mjs`);
  - came17: `mod/store.js` `run.presumed`, `WITHDRAWN`, `undelivered`'s row;
    `mod/transport.js` `came`, `sendsAs`, `arm`, `cameThrough`, `inBox`;
    `mod/composer.js` `cameEnd`, `above(items, cx, below)` (`test/came17-*.test.mjs`).
- Since 2026-11-21 every Bash command of yours runs in an OS sandbox. It lets a command
  write in more places than you may (the repo, the worktrees, `~/.cache`,
  `~/.local/state/my-claude`, `/tmp`): you write only in a folder of your own under
  `/tmp`. Never write under `~/.local/state/my-claude`: the person's live panes run the
  helper from there (8S1). Each command has its own pid
  namespace and its own network, and a process started in one command is not there for
  the next: start, use and end a daemon of your own within ONE command. In it the
  whole suite is green (node 2651, python 940; python takes about 195 s of its 300 s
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
  `p9-`, with a stand-in for `claude` as the
  python tests have, ended by you by pid. Never run `xclip` (on this machine it sets
  the person's own clipboard). Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
