# Pass 5 (2026-11-19, evening): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD.
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known. Check that the fixes
  in your lens hold and did not break something else, then look for what is still wrong.
  Do not report an open or a declined item again unless you have a new argument; a fix
  that does not hold is a finding (name the item's id).
- What is new since the reviewers of pass 4 looked is `f75ea5d..HEAD`
  (`git log --oneline f75ea5d..HEAD -- mod`, `git diff f75ea5d HEAD -- mod/<file>`). The
  newest code has been reviewed least: `mod/kept.js` (what outlives a pane), `mod/quote.js`
  and copy on select, `identity()` / `standsFor()` in `main.js`, the upgrade path
  (`last_state_said`, `Session.stale`, `Session.renew`), `pane_daemon` and the refusal of
  one pane's Claude at another pane's socket, the `KEPT` table and what a log that starts
  over keeps, the `steps` command, a turn's stamped cost, `Budget` (ROW, SHEET) and
  `porter` / `ported` / `roomy` in `ui.js`, the tail of an answer being written, the
  pane's clock in `main.js`, the folder question and who pressed, off-host tasks, a
  search's answer in words, stand-ins after a reload with no pane shown.
- Two fixers work now in worktrees of their own (`~/Code/herdr-my-claude-wt/daemon8` on
  4V1, 4V2, 4V4 in `bridge.py`; `…/tests4` on tests): leave their folders alone, and do
  not report what their items say.
- The machine is loaded by other agents' test runs. Run `tools/test.sh` at most once;
  otherwise `tools/test.sh node <files>` for the files you need. A test that fails only
  under load is a finding only if you can point at the real-time wait in it. Never end a
  process you did not start; never `pkill` by command line.
- To try a break of the code, copy the whole repo to a folder of your own under `/tmp`
  (`cp -a`, the whole tree: one test reads `MORNING.md`) and work there.
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound. If you found
  nothing real, say "clean" and what you checked.
