# Pass 6 (2026-11-19, night): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD.
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known. Check that the fixes
  of pass 5 in your lens hold and did not break something else (the `# Pass 5` sections
  and every "Left by … fixer" section after them), then look for what is still wrong.
  Do not report an open or a declined item again unless you have a new argument; a fix
  that does not hold is a finding (name the item's id).
- What is new since the reviewers of pass 5 looked is `db6395a..HEAD`
  (`git log --oneline db6395a..HEAD -- mod`, `git diff db6395a HEAD -- mod/<file>`). The
  newest code has been reviewed least:
  - `mod/kept.js` after kept8 and pane9: when a conversation's files go (the pane closed
    by the person, the sweep after 30 days), a message or a draft read too late, the
    `look` armed by a frame, `chmod 700`;
  - `mod/quote.js`: a quoted `@` word in backticks, the scripts that press the copy key
    and their front-app check, a key out for 35 s;
  - `mod/steps.js` and the Background work sheet: earlier steps by pages, Output or
    Summary, the clocks as retained views;
  - `mod/transcript.js`, `mod/rowviews.js`, `mod/rowparts.js` after rows7: rows with
    pictures as views of their own, a figure and a message by pages, diagrams held back
    ("Draw it"), "Fold it" / "Try again" on a row too slow to draw, `lean` alone;
  - `mod/store.js`: a turn cut from outside (`run.cut`), the header's cost over a Claude
    Code that lost its count, a loop's lost wake-up, `/compact`'s place, prompt commands
    in "Go back", words kept to 500,000 characters;
  - `mod/bridge.py`: `cmd_ensure` and a daemon that gives no answer (`wrote_lately`,
    `QUIET_S`), `--replace`, the peer check (`from_claude`, `runs_claude`), a long
    message sent by file, `note()` and `save()` under one lock, the loop's wake-ups
    (`Wakes`, if struct8b's step is merged), a picture kept once;
  - `mod/standin.js` and `mod/agent.js` after agents7: the script that loses no signal,
    the raised `MAKE`, the looks of a closing pane;
  - `mod/keyboard.js`, `mod/asks.js` after pane9: where the Ctrl+G line shows, a digit
    held past a card;
  - `mod/main.js`: `opening` / `stood` / `sayOpening` (the record a pane writes of how it
    opened), `learnTab`'s second look, the header's dot.
- The machine is shared with the person's own work, and memory is what ran out: on
  2026-11-19 the machine's memory guard ended one of his conversations and six of his
  terminals while five agents ran full test runs. So: ONE thing at a time, in the
  foreground. Do not run the whole `tools/test.sh` unless your lens is the tests lens
  (and then once); `tools/test.sh node <files>` or
  `python3 -m unittest discover -s test -p 'test_x.py'` for what you need. To try a break of the code, copy the whole repo ONCE to a folder of
  your own under `/tmp` (`cp -a`, the whole tree: one test reads `MORNING.md`), make one
  break at a time there, run the one test file that should catch it, undo it. No harness
  that runs breaks side by side, no background jobs, no loops that wait on a pid, no
  `sh -c` or `nohup` strings that hold `rm`. A test that fails only under load is a
  finding only if you can point at the real-time wait in it. Breaks of `mod/bridge.py`:
  run python with `-B` and `PYTHONDONTWRITEBYTECODE=1` (its bytecode cache knows a source
  by its size and the second it was written: two breaks of the same length within one
  second ran the first one's code, and a table made that way holds wrong rows).
- Never end a process you did not start; never `pkill` by command line. Never look under
  `~/.claude`, under `~/.config`, or under the slots of `~/.local/state/my-claude/slots/`
  (they hold the person's conversations). Never start an app, a daemon or `claude`
  outside a folder of your own. Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound. If you found
  nothing real, say "clean" and what you checked.
