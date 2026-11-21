# Pass 10 (2026-11-21): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD.
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Check that the fixes of pass 9 in your lens hold and did not break something else
  (everything from `# Pass 9` to the end: the lenses' sections `9R`, `9C`, `9D`, `9S`,
  `9A`, `9B`, `9Q`, `9P`, `9H`, `9W`, the tests lens's, and every "Left by …" and "Fixed
  by the main session" section: link16, daemon16, agents16, enter17, came17), then look
  for what is still wrong. Do not report an open or a declined item again unless you
  have a new argument; a fix that does not hold is a finding (name the item's id).
- What is new since the reviewers of pass 9 looked is `3ccadce..HEAD`
  (`git log --oneline 3ccadce..HEAD -- mod`, `git diff 3ccadce HEAD -- mod/<file>`). Pass 9
  ended with two refactors (enter17, came17), and a refactor is new code: it has been
  reviewed least:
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
  - and this pass's own fixes, for the tests lens and the next pass (the ledger's sections
    after `# Pass 10`): tests17 (`test/tests17-*.test.mjs`, `test/test_tests17.py`); 10S1,
    10S4 (`own_program`: the pane's whole `env`; `private_folder`); 10C1-10C4
    (`mod/composer.js` `settleUnsent(cx, drawing)`, `commandBack`, `plain`, `toClaude`'s
    catch; `test/main10-pane.test.mjs`); 10B1, 10B3 (`mod/store.js` `lifecycle`'s
    `started`, `mod/transport.js` `settleOutbox`); 10R3, 10P2 (`tidy_state`); the denial as
    a layer (`with_denial(args)` answering `(args, later)`, `class Guard`,
    `Daemon.layered`, `flag_layer`, `guarded`, `unguarded`, `kept_out`, `NOT_KEPT_OUT`,
    `NOT_YET_KEPT_OUT`, `KEPT_OUT_AFTER_ALL`, the note kind "said", `GUARD_S`;
    `test/test_main10.py`): `rooted_at`, `not_kept_out`, the slot's `settings.json` named
    above in daemon16's and the main session's lines are GONE; arm18 (`mod/transport.js`
    `sentNow`, `terminalIs`; `mod/composer.js` `holdUnsent`, `heldStill`, `heldIn`,
    `drafted`; `test/arm18-*.test.mjs`); agents18 (`mod/agent.js` `reclaim`, `yielded`,
    `Agent.close`; `mod/agentkeys.js` `standsFor`; `test/agents18-*.test.mjs`); ledger19
    (`mod/transport.js` `class Out`, `Session.sent`, `enter`, `settle`, `same`, `sendsAs`,
    `outbox`, `unsettled`, `gotThrough`, `found`, `inBox` / `outOfBox`; `mod/composer.js`
    `beside`, `keepSending`, `leftBox`; `test/ledger19-states.test.mjs`): `armed`, `arm`,
    `sentNow`, `came`, `cameThrough`, `settleOutbox`, `holdUnsent`, `heldStill`, `heldIn`
    named above are GONE.
- The text of Claude Code 2.1.328's binary is in `/tmp/p9-proto/s328.txt` when it exists
  (`/tmp/claude-strings.txt` is 2.1.326): greps over it run under `timeout`.
- Since 2026-11-21 every Bash command of yours runs in an OS sandbox. It lets a command
  write in more places than you may (the repo, the worktrees, `~/.cache`,
  `~/.local/state/my-claude`, `/tmp`): you write only in a folder of your own under
  `/tmp`. Never write under `~/.local/state/my-claude`: the person's live panes run the
  helper from there (8S1). Each command has its own pid
  namespace and its own network, and a process started in one command is not there for
  the next: start, use and end a daemon of your own within ONE command. In it the
  whole suite is green (node 2743, python 955; python takes about 205 s of its 300 s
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
  `p10-`, with a stand-in for `claude` as the
  python tests have, ended by you by pid. Never run `xclip` (on this machine it sets
  the person's own clipboard). Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
