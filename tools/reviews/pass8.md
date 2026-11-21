# Pass 8 (2026-11-20): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD.
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known. Check that the fixes
  of pass 7 in your lens hold and did not break something else (everything from `# Pass 7`
  to the end: the lenses' sections `7H`, `7C`, `7D`, `7B`, `7S`, `7R`, `7A`, `7Q`, `7P`,
  `7W`, the tests lens's, and every "Left by … fixer" section: pane12, daemon12, route12,
  rows12, keep12, chain12, link12, agents12, tests12), then look for what is still wrong.
  Do not report an open or a declined item again unless you have a new argument; a fix
  that does not hold is a finding (name the item's id).
- What is new since the reviewers of pass 7 looked is `9065db6..HEAD`
  (`git log --oneline 9065db6..HEAD -- mod`, `git diff 9065db6 HEAD -- mod/<file>`). The
  newest code has been reviewed least:
  - `mod/transport.js`: the one table for "start Claude Code" (`route`, `ROUTES`, the rows
    `OWN` / `STARTS` / `NEEDS` / `OTHER` / `BACK` / `NEW` / `ASKS` / `NEVER` over how a
    conversation stands; `wakeHere`); `ensure({replace, wake, fresh, hold})` and a
    stronger asking behind a start under way (`startingAs`); the second asking of a
    dropped call that waits by the megabytes the first can take (`twice`, `readPast`,
    `timed`, `learned`, `Deadlines.tick`); one placing of the helper per machine
    (`bridgePath`, `place`, `underWay`, `bring`, `carry`, `BOOT`, `RUN`); "asleep" at
    once (`meets`, `unmet`); `ending` asked again;
  - `mod/bridge.py`: how the daemon reads Claude Code's session file (class `PickedUp`,
    `loaded_as`, `leaf`, `read_from`, `has_entry`), a rewind's cut (`cut_at(anew)`,
    `cut_holds`, `cut_broken`, `cut_undone`, `cut_fails`, `start_opts`, `started_with`),
    `start_again(reason, fork)` / `SAME`, `ensure --hold` and `Daemon.held`, `STARTING`
    and what a daemon that is ending answers, `daemon_ended` / `ending`, `rests(meta)`,
    the peer check's depth (`to_the_top`), `unheard` / `LAST_WORDS_S`, the log on a full
    disk (`Log.append`, `put`, `in_parts`, `owed`, `late`, `again`), `lists_cut` /
    `lists_whole`, `news_once` / `news_tags`, `spent_since`, `copy_said`, the lazy
    imports (class `Later`), "respond" answering `{ok: false, over: true}`, a "!" line
    taken and then not run (`run_shell`'s refused branch);
  - `mod/tail.py`: `begins`, `snapshot_lines`, the look-ahead;
  - `mod/composer.js`: a paste that begins with "!" (`asMessage`, `pastesNow`), a
    returned message (`takeReturned`, `giveBack`), the deadlines (`session.guard`), the
    "@" list's foot (`notListed`), which file was not attached; `mod/asks.js`: the words
    of a "no" and of a form (`wordsUsed`, `wordsOver`, `wordsHome`, `settleWords`,
    `back`, `lost`);
  - `mod/sheet.js` `freshSheet` / `sheetKey` / `focusSheet` and `mod/keyboard.js` `came`
    (a sheet's first moment); `mod/states.js` `standsAs`;
  - `mod/input.js` (`BLANKS`, `unnamed`, `mention`, `NAME_MARKS`) and `mod/quote.js`
    (`unmention`'s last rule, `quoteText`'s refusals);
  - `mod/tools.js` `cutMarks` / `diffLines` / `lineNumbers`; `mod/store.js` `newsTags`,
    `unanswered`, `COPIED`, the discarded rows (`gone`); `mod/kept.js` `sweepLeft`;
  - `mod/agent.js`, `mod/standin.js`, `mod/agentabsent.js` after agents12 (what Herdr is
    told of a pane: the ledger's "Left by agents12");
  - the tests after tests12 (the ledger's "Left by tests12"): what each new test holds,
    and `tools/reviews/mutations-pass7.tsv`.
- The machine is shared with the person's own work, and memory is what ran out: on
  2026-11-19 the machine's memory guard ended one of his conversations and six of his
  terminals while five agents ran full test runs. So: ONE thing at a time, in the
  foreground. Do not run the whole `tools/test.sh` unless your lens is the tests lens
  (and then once, and only with 30 GB or more available:
  `awk '/MemAvailable/ {print int($2/1048576)}' /proc/meminfo`); `tools/test.sh node
  <files>` or `python3 -B -m unittest discover -s test -p 'test_x.py'` for what you need.
  To try a break of the code, copy the whole repo ONCE to a folder of your own under
  `/tmp` (`cp -a`, the whole tree: one test reads `MORNING.md`), make one break at a time
  there, run the one test file that should catch it, undo it. No harness that runs
  breaks side by side, no background jobs, no loops that wait on a pid, no `sh -c` or
  `nohup` strings that hold `rm`. Breaks of `mod/bridge.py`: run python with `-B` and
  `PYTHONDONTWRITEBYTECODE=1`.
- Since 2026-11-21 every Bash command of yours runs in an OS sandbox. It lets a command
  write in more places than you may (the repo, the worktrees, `~/.cache`,
  `~/.local/state/my-claude`, `/tmp`): you write only in a folder of your own under
  `/tmp`. Never write under `~/.local/state/my-claude`: the person's live panes run the
  helper from there (8S1). Each command has its own pid
  namespace and its own network, and a process started in one command is not there for
  the next: start, use and end a daemon of your own within ONE command. In it the
  whole suite is green since tests12 (node 2362, python 854; python takes 145 to 180 s
  of its 300 s limit): a test that fails in it is a finding. If a command fails on the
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
  `p8-`, with a stand-in for `claude` as the
  python tests have, ended by you by pid. Never run `xclip` (on this machine it sets
  the person's own clipboard). Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
