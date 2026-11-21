# Pass 11 (2026-11-21): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD.
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Check that the fixes of pass 10 in your lens hold and did not break something else
  (everything from `# Pass 10` to the end: the lenses' sections `10D`, `10S`, `10C`,
  `10B`, `10R`, `10Q`, `10A`, `10H`, `10W`, `10P`, `10T`, and every "Left by …" and
  "… by the main session" section: tests17, "The denial as a layer", arm18, agents18,
  ledger19, tests19), then look for what is still wrong. Do not report an open or a
  declined item again unless you have a new argument; a fix that does not hold is a
  finding (name the item's id).
- What is new since the reviewers of pass 10 looked is `1ace53a..HEAD`
  (`git log --oneline 1ace53a..HEAD -- mod`, `git diff 1ace53a HEAD -- mod/<file>`). Pass
  10 ended with a redesign and a refactor, and both are new code, reviewed once or not
  at all:
  - **ledger19** (reviewed by nobody but the tests lens): `mod/transport.js` `class Out`
    (`failed`, `open`), `Session.sent`, `enter` (the bound of 400), `settle` (the one
    writer of `log`), `same` / `sendsAs`, `outbox`, `unsettled`, `gotThrough`, `found`,
    `inBox` / `outOfBox`, `told` / `keeper`; `mod/composer.js` `beside`, `keepSending`,
    `leftBox`, `settleUnsent`, `takeLeft`, `late`; `mod/main.js` drawing the outbox
    (`test/ledger19-states.test.mjs`). `armed`, `arm`, `sentNow`, `came`, `cameThrough`,
    `settleOutbox`, `unsentKept`, `HELD`, `holdUnsent`, `heldStill`, `heldIn` are GONE:
    the ledger's older entries name them as history.
  - **the denial as a layer** (seen by the thermo, words and performance lenses of pass
    10 only, and changed after they looked): `mod/bridge.py` `with_denial(args)`
    answering `(args, later)`, `kept_from_claude`, `class Guard` (one per start),
    `Daemon.layered`, `flag_layer(dirs)`, `guarded(guard, resp)`, `unguarded` (once; said
    again after the person's own /restart), `kept_out` (waits in steps up to `GUARD_S`;
    not for a Claude Code that ended or is not the daemon's any more), `adddir` sending
    the layer whole, `NOT_KEPT_OUT` / `NOT_YET_KEPT_OUT` / `KEPT_OUT_AFTER_ALL`, the note
    kind "said" (`KEPT`'s `"b said"`, `mod/store.js` case `'said'`)
    (`test/test_main10.py`). The copy of his settings (`rooted_at`, `PATH_RULE`,
    `not_kept_out`, the slot's `settings.json`) is GONE. LOG.md's last two entries say
    what Claude Code 2.1.328 does with `--settings` and `apply_flag_settings`.
  - by the main session: 10S1, 10S4 (`own_program(opts, given)`: the pane's whole `env`,
    never the slot file's; `private_folder` by descriptor); 10C1-10C4, 10W3
    (`mod/composer.js` `settleUnsent(cx, drawing)`, `commandBack`, `plain`, `toClaude`'s
    catch; `test/main10-pane.test.mjs`); 10B1 (`mod/store.js` `lifecycle`'s `started`),
    10B3 (a failed entry stays until the next send: now `outbox`); 10R3, 10P2
    (`tidy_state`); 10H2, 10P1, 10W1, 10W2 (above);
  - arm18: `mod/transport.js` `launch` / `terminalIs` (`hc get` once under a taken name
    with no daemon) (`test/arm18-*.test.mjs`; its `sentNow` and `holdUnsent` went into
    the ledger);
  - agents18: `mod/agent.js` `reclaim`, `yielded`, `Agent.close` with `leftovers()`;
    `mod/agentkeys.js` `standsFor`; `test/stubs/core.mjs` `world.focusLag`
    (`test/agents18-*.test.mjs`);
  - tests17 and tests19: tests only (`test/tests17-*`, `test/test_tests17.py`,
    `test/tests19-*`, `test/test_tests19.py`), and `tools/reviews/mutations-pass10.tsv`
    (223 single breaks, which were caught and by what).
- The text of Claude Code 2.1.328's binary is in `/tmp/p9-proto/s328.txt` when it exists
  (`/tmp/claude-strings.txt` is 2.1.326): greps over it run under `timeout`.
- Since 2026-11-21 every Bash command of yours runs in an OS sandbox. It lets a command
  write in more places than you may (the repo, the worktrees, `~/.cache`,
  `~/.local/state/my-claude`, `/tmp`): you write only in a folder of your own under
  `/tmp`. Never write under `~/.local/state/my-claude`: the person's live panes run the
  helper from there (8S1). Each command has its own pid
  namespace and its own network, and a process started in one command is not there for
  the next: start, use and end a daemon of your own within ONE command. In it the
  whole suite is green (node 2764, python 961; python takes about 205 s of its 300 s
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
  `p11-`, with a stand-in for `claude` as the
  python tests have, ended by you by pid. Never run `xclip` (on this machine it sets
  the person's own clipboard). Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
