# Pass 16 (2026-11-22): what a reviewer of this pass is told besides the brief

- You are read-only (the rules in `tools/reviews/brief.md`). The repo is
  `/usr/local/google/home/dorshinar/Code/herdr-my-claude`, branch `main`, at HEAD.
- Your lens is named in your task; its text is in `tools/reviews/lenses.md` under "Lenses".
- The ledger `tools/reviews/findings.md` lists what earlier passes found and what was done:
  `[x]` fixed, `[-]` declined with the reason, `[ ]` open and known, `[~]` done in part.
  Pass 15 (everything from `# Pass 15` to the end) found no high finding; what it found
  was fixed the same day by five fixers and the main session, and most of those fixes
  were seen by NO reviewer afterwards. That is this pass's work: check that the fixes
  of pass 15 in your lens hold and did not break something else, then look for what is
  still wrong. Do not report an open or a declined item again unless you have a new
  argument (open on purpose, low: 15P2, 15Q2 (Dor's decision), 14P3, 14A2, 14H5's
  bound and chord, 13C4, 13H6, 12H1b, 11P6, 10H3, 10P3, 11H9's `shellLine`, 11R3 /
  11C4's shared draft, 11C8's write order, Esc held, 14B1's same-length files behind
  the log's cut; what each "Left by" section lists under "Open"; what "Left by bang25"
  and "From Dor" say is the kit's and cannot be mended: Backspace at the start of a
  shell line with a command, a double click's selection not carried on by a drag; and
  the tests lens' items 15T1 to 15T10, which a tests fixer is closing while you read);
  a fix that does not hold is a finding (name the item's id).
- The goal of this pass is a CLEAN pass. Fifteen passes found less each time but never
  nothing, and since pass 12 nearly every serious finding was a narrow door opened by
  the fix before it. So: (1) a finding needs a state a person can reach and a
  consequence he would meet, CONFIRMED BY RUNNING where the code can be run (a probe
  under your own folder in `/tmp`); "read only" findings are for what cannot be run,
  and say why; (2) for each fix of pass 15 in your lens ask what it changed for the
  callers and the states it was not written for, and try those states; (3) report
  what you tried and found sound as carefully as what you found wrong: a lens that
  comes back "clean" must say what it ran.
- A LIVE FACT the test stubs do not show (15H1): a key the mod binds in a key context
  around a kit field is the mod's before the field sees it; a bound chord does not
  also arrive as a key going down; an action no handler takes is carried out by the
  app as the mod's command of that name (or fails with a toast). The stand-in context
  throws on `cx.propagate()`. Judge by it where your lens meets a key.
- What is new since the reviewers of pass 15 looked (`git log --oneline 1eb5e2e..HEAD --
  mod`, `git diff 1eb5e2e HEAD -- mod/<file>`; each lens of pass 15 looked at a HEAD
  between 1eb5e2e and a3ee70c: its section's first line in the ledger says which). By
  area, with the ledger's section that describes it:
  - **keys** ("15H", "Left by pane15"): `mod/commands.js` `keyedOn` and a KEYS row's
    `instead`; `mod/keyboard.js` `does(place, key)` (the one decision), `act`, `down`
    (`main.js` `rootKey`, `cardKey`), `takes`, `fieldBefore` with asks.js `before` (the
    form's own field before), `typed()`; `pastesThere` with `findbar.js` `findTyped`;
    `scrolls` and Ctrl+O's row under a sheet (`unfolds` / `unfoldsOn`); `tasksKey` is
    gone.
  - **the box** ("Left by bang25", "Left by pane15", 15C1, 15S1, 15S2, 15W1):
    `mod/composer.js` the mark (`bang`, `text`, `range`, `setRange`, `setValue`,
    `swallow`, `unmark`, `unbang`, `backBang`, `bare`), `insert(range, text)` used by
    `put` and `land`, `type()` saying `person`, `submitText` (Enter in an empty shell
    line; a shell line under a card runs and answers nothing; a "!" line with a file
    under a card stays with a line said by `errorWhile`), `shell()`, `opens`'
    `trimEnd`, `leftUnsent`'s checks of `copies` and of a file's path; `mod/asks.js`
    `answer` (a "no" does not take a shell line for its words), the card's hint.
  - **quoting** (FB4): `mod/quote.js` `released` after a double click (the place and
    the source are the word's row).
  - **rows** ("Left by low15"): `mod/store.js` `shellSaid`, `unescaped` (a "!" line's
    output; a local command that threw); `mod/main.js` the line above the box read
    once a frame.
  - **the workflow** ("From Dor": FB3, "Left by wf15", "Left by wf16", 15W3, 15W4):
    `mod/rowparts.js` `agentState`, `agentLine`, `workflowGroups`, `workflowCounts`,
    `flowAgent`, `flowPrompt`; `mod/tools.js` case 'Workflow' (the head, the line under
    it, the Result part, the script fold, `runId` kept); `mod/store.js`' task lines of
    a `local_workflow` (`workflow_progress`, `workflow_result`, the report, an ended
    workflow listed in Background work); `mod/transcript.js` `workflowBody` (the clock
    by `countSeconds` → `rows.refresh()`, a click on an agent's line); `mod/asks.js`
    `workflowAsk` (the permission card: the script as code, by name, by file, args);
    `mod/steps.js` / `mod/sheets.js` one agent of a run in Background work ("Steps",
    "Prompt", "Read again"); `mod/bridge.py` `replay_workflows`, `on_task_notification`
    (the result at the live end), `run_file` / `run_read` / `run_returned`,
    `watch_file`'s take of the `<task-notification>` message from the session's file,
    `agent_file(folder, id, run)` and `steps --run`, `steps_page` by `opened_read`.
    A REAL run's events and files are in the repo: `fixtures/workflow.jsonl`,
    `fixtures/workflow-run/`.
  - **the daemon** ("Left by low15", "Left by cache15"): `read_history`'s `lost` going
    on from its compaction, `segment_rows`, `PickedUp.stands` asked by
    `entries_before`; `in_tags` (a "!" line's output escaped for Claude); `cache_file`
    / `cache_read` / `cache_write`, `NO_CACHE`, `cmd_sessions`' prompts file,
    `user_frame`'s read of a picture; the python suite's own limit (480 s).
  - **the agent** ("Left by low15"): `mod/agentabsent.js` `standFor` asks the switch
    again after `daemonSays`, `start` and `placeBlock`.
  - **documents**: `MORNING.md`, `PLAN.md`, `FEATURES.md`, `LOG.md` were rewritten
    (docs15); the twelfth install was made on 2026-11-22 at 14:45 (commit 123717d).
- The text of Claude Code 2.1.328's binary is in `/tmp/p9-proto/s328.txt` when it exists
  (`/tmp/claude-strings.txt` is 2.1.326): greps over it run under `timeout`.
- Since 2026-11-21 every Bash command of yours runs in an OS sandbox. It lets a command
  write in more places than you may (the repo, the worktrees, `~/.cache`,
  `~/.local/state/my-claude`, `/tmp`): you write only in a folder of your own under
  `/tmp`. Never write under `~/.local/state/my-claude`: the person's live panes run the
  helper from there (8S1). Each command has its own pid
  namespace and its own network, and a process started in one command is not there for
  the next: start, use and end a daemon of your own within ONE command. In it the
  whole suite is green (node 3281, python 1142; python takes about 226 s alone: bound it with `timeout 540`; its own 480 s s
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
  `p16-`, with a stand-in for `claude` as the
  python tests have, ended by you by pid. Never run `xclip` (on this machine it sets
  the person's own clipboard). Do not print the environment (it holds tokens).
- Report as the brief says (under 900 words, ranked, `file:line`, consequence, smallest
  fix). For each finding add its weight (high: data or a conversation lost, something
  sent or run unasked, a crash or a stuck pane; medium: wrong on screen or a wrong
  answer in a state a person reaches; low: the rest) and how you confirmed it (ran it,
  a test, read only). Last line: what you looked at and found sound, and what you did
  not get to. If you found nothing real, say "clean" and what you checked.
