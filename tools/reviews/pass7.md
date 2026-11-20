# Pass 7 (2026-11-20): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD.
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known. Check that the fixes
  of pass 6 in your lens hold and did not break something else (everything from `# Pass 6`
  to the end: the lenses' sections `6H`, `6W`, `6D`, `6C`, `6B`, `6A`, `6P`, `6R`, `6Q`,
  `6S`, the tests lens's, and every "Left by … fixer" section: daemon11, link11, pane11,
  rewind11, agents8, mention11), then look for what is still wrong. Do not report an open
  or a declined item again unless you have a new argument; a fix that does not hold is a
  finding (name the item's id).
- What is new since the reviewers of pass 6 looked is `425daf3..HEAD`
  (`git log --oneline 425daf3..HEAD -- mod`, `git diff 425daf3 HEAD -- mod/<file>`). The
  newest code has been reviewed least:
  - `mod/bridge.py`: a rewind's cut kept with the file's last entry and dropped when it no
    longer holds (`cut_at`, `whole`, `cut_holds`, `read_from`, `picked_up`, `cut_broken`,
    `cut_refused` / `uncut`); what a start is given (`start_opts`, `status`'s `start`);
    `ensure --wake`, `rests(meta)`, `heard` / `Silent`, `ends_for` and the `replaced`
    mark; a "!" line under a uuid; `Log.append` that survives a failed write (`put`,
    `owed`, `tend_log`, `unsaid`), `lists_cut` / `uncut` for a line over 1 MB,
    `serve_socket` going on; `spent_since`; `watch_file` with `news_once`; how the
    helper's source is placed (`BOOT` in `mod/transport.js` checks a hash, writes beside,
    renames);
  - `mod/transport.js`: `bring` / `carry` (the helper by file), `Session.twice` and every
    re-ask of a dropped call (`status`, `ensure`, the first read, a late piece, `hc run`),
    `mark` / `missed` / `arrived`, `named` / `shell`, `startsClaude` / `onlyStarts` /
    `takeBack`, `asleepWith`, `unwoken`;
  - `mod/tail.py`: `snapshot_lines(place)`, `--past`, `ANSWER_MOST`, `left_out`;
  - `mod/states.js` `standsAs` and its four readers in `mod/main.js` (`standing`,
    `header`, `emptyState`, `stoppedNote`); `mod/keyboard.js` `came` / `loose` /
    `pressed` with `keyboardCame`;
  - `mod/composer.js`: the deadlines around a paste, a kept picture, an attached file
    (`session.guard`), `taken` / `giveBack`, `late`; `mod/asks.js`: `answer`, `respond`,
    `wordsBack`, `forget`, `cutItems`;
  - `mod/quote.js`: `otherPress`, `claimKey`, `pressCopy`, `unmention` for an opened
    quotation mark, `quoteText`'s refusal; `mod/input.js` and the "@" list's rule for a
    name that cannot be a mention (mention11);
  - `mod/commands.js` `terminalArgv` and `/terminal`'s refusals; `mod/sheets.js`:
    `compactedAway`, `rewindChoices`, `readTask` / `readDue`, `loadFile`;
  - `mod/agentabsent.js` `waitsListed`; `mod/agent.js` `anothers(address)`;
    `mod/standin.js` `FEED`; `mod/kept.js` `sweepLeft`; `mod/scroll.js` `land()`;
  - `mod/store.js`: `cutOut`'s floor, `COPIED`, `dropAsk` / `closeAsk` / `answered`, the
    `asleep` case in `fromBridge`.
- The machine is shared with the person's own work, and memory is what ran out: on
  2026-11-19 the machine's memory guard ended one of his conversations and six of his
  terminals while five agents ran full test runs. So: ONE thing at a time, in the
  foreground. Do not run the whole `tools/test.sh` unless your lens is the tests lens
  (and then once); `tools/test.sh node <files>` or
  `python3 -m unittest discover -s test -p 'test_x.py'` for what you need. To try a break
  of the code, copy the whole repo ONCE to a folder of your own under `/tmp` (`cp -a`,
  the whole tree: one test reads `MORNING.md`), make one break at a time there, run the
  one test file that should catch it, undo it. No harness that runs breaks side by side,
  no background jobs, no loops that wait on a pid, no `sh -c` or `nohup` strings that
  hold `rm`. Breaks of `mod/bridge.py`: run python with `-B` and
  `PYTHONDONTWRITEBYTECODE=1`.
- **Every command has a bound** (`timeout 120 …`, the tool's own timeout): in pass 6 a
  fixer and a reviewer each stood still for three hours and had to be stopped. A probe
  that may block on a fifo, a `wait`, a `read` or a socket ALWAYS runs under `timeout`.
  If you have worked for forty minutes, stop probing and report what you have.
- Never end a process you did not start; never `pkill` by command line. Never look under
  `~/.claude`, under `~/.config`, or under the slots of `~/.local/state/my-claude/slots/`
  (they hold the person's conversations). Never start an app, a terminal or `claude`; a
  daemon only from a copy of your own, on a slot name starting with `p7-`, with a
  stand-in for `claude` as the python tests have, ended by you by pid. Do not print the
  environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
