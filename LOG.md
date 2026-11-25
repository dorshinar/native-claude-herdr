# Log

Newest at the bottom. Findings, decisions, gotchas about the app's UI kit and about Claude
Code. A section without a date in its heading is of 2026-11-17 or 18 (the first night
run); the later ones say their day, up to 2026-11-24.

## Facts found before building

- Herdr app 0.1.16 on dorshinar-mac, herdr-core 0.1.21. Live layout: `my-layout`. From the Mac
  the cloudtop is machine `dorshinar-herdr`; from the cloudtop the Mac is `dorshinar-mac`.
- Personal mods are symlinks into `~/Code/dotfiles/herdr-app/mods/` on the Mac. A save through
  the symlink does not hot-reload: `touch -h ~/.config/herdr-app/mods/<name>` after writing.
- Mods: JS on gpui-kit, no web view. A mod can be a full pane (`pane.split {mod, props}`,
  `tab.new {mod, props}`), saved with its tab. `exec(cmd, args, {on, timeout})` runs on a
  machine, no stdin, 8 MiB output, timeout max 10 min. Built-ins also include `fs/promises`,
  `net.connect(host, port)`, `websocket`, `fetch`, `crypto`, `zlib`.
- UI kit has: `TextView.markdown`, `Editor` (read-only code view), `list` (variable heights),
  `Textarea` with inline tokens, `Popup`, `Table`, `Collapsible`, `window.paint_path` (vector
  drawing), `.frames()` / `.loop()` / `.spin()` animations.
- A single argv string is capped at 128 KB on Linux: bridge.py is shipped gzip+base64.
- Claude Code 2.1.326. `claude -p --input-format stream-json --output-format stream-json
  --include-partial-messages --verbose` streams `stream_event` deltas (text, thinking), `system`
  events (init with tools/skills/agents/plugins, commands_changed with descriptions and argument
  hints, status, thinking_tokens, hook_started/response) and `result` with usage and cost.
- Control protocol (both directions on the same stream): `control_request` /
  `control_response` / `control_cancel_request`. Host → CLI: initialize, interrupt,
  set_permission_mode, set_model, set_max_thinking_tokens, list_models, file_suggestions,
  get_context_usage, get_usage, mcp_status, rewind_files, rename_session, ... CLI → host:
  can_use_tool (answer: `{behavior:"allow", updatedInput}` or `{behavior:"deny", message}`),
  elicitation, request_user_dialog, hook_callback.
- `claude` in zsh is an alias adding `--allow-dangerously-skip-permissions`; the binary is
  `~/.local/bin/claude`.

## Decisions

- Engine is headless stream-json behind a bridge daemon, not a scrape of the TUI and not a tail
  of the transcript file: only this gives token streaming and structured permission prompts.
- Transport v1 is `exec` long-poll (works for any hc machine with no setup). A socket relay
  through `net.connect` is a possible later speed-up; the transport is behind one module.
- Mod name `my-claude` (the `my-` prefix is how Dor names personal mods).

## Sandbox (works, on the cloudtop)

- The Mac went unreachable minutes after Dor left (asleep). Not needed: the Linux build of
  Herdr app 0.1.16 (same version as the Mac's) runs here under Xvfb with software Vulkan
  (lavapipe). Unpacked into `~/.cache/my-claude-sandbox/app`, nothing installed into
  `~/.local`. Own app home (`~/.cache/my-claude-sandbox/home`) and own core session
  (`HC_SESSION=mc-sandbox`), display `:97`.
- `tools/sandbox.sh up|down|app …|hc …|shot name|sync|log`. Screenshots land in `shots/`.
- Welcome overlay: only goes away for good with `"frame.welcomed": "skipped"` in shared.json,
  written while the app is down.
- The sandbox window has no keyboard or pointer: UI is driven through `<mod>.<command>`
  (`tools/sandbox.sh app do my-claude.<command>`) and checked with screenshots.

## UI kit probe results

- A mod pane gets exactly the props it was opened with (no pane id). Identity must come in
  props (`slot`), or be made by the mod and kept in its own storage.
- `TextView.markdown`: headings, lists, nested lists, task lists, tables, links, inline code,
  strikethrough, fenced code with a language label. No syntax colours in fences, alerts are
  plain quotes, `<details>` is flattened. Bold and italic showed no weight change on Linux
  (font faces?): check on the Mac.
- `window.paint_path` works: strokes, cubic curves, filled polygons, arcs (pie), dashes.
- `.frames([...], ms)` and `.loop("opacity", …)` animate without script timers.
- `Editor` read-only shows code but no colours for `language: "typescript"`; per-token
  coloured divs work, so code highlighting can be done by hand.
- `image()` shows PNG and SVG (SVG text included).
- No handlers inside `list` / virtual list rows: the transcript uses a plain scroll area with
  manual windowing so rows can hold buttons, links and selection.
- Fake input works in the sandbox: `tools/xinput.py click|type|key|scroll` (XTEST through
  ctypes; adds the window's offset on the display). So typing, keys, clicks and wheel are
  testable here, not only screenshots.
- A PostToolUse hook formats written JS files with oxfmt (single quotes, 80 columns). Read a
  file again before editing it by exact text.
- Fixtures recorded (haiku): tools, permission, question, plan, subagent, interrupt, slash,
  image, errors. `node test/dump.mjs fixtures/<name>.jsonl` prints what the store makes of one.
- Slash commands in headless mode answer with a synthetic assistant message
  (`model: "<synthetic>"`) and a `result` with `num_turns: 0`.
- An interrupt ends the turn with a `[Request interrupted by user]` user line and a `result`
  of subtype `error_during_execution`: shown as interrupted, not as a failure.

## The real ssh hop (Mac sandbox → cloudtop), 2026-11-18 morning

- Dor woke the Mac. `tools/mac.sh` runs a second Herdr there (own home `/tmp/herdr-my-claude-test`
  with his layouts, mods and keys copied in, own core session `mc-sandbox`), and that core has
  the cloudtop as machine `cloudtop` through `--via 'ssh dorshinar' --session mc-sandbox` (rides
  the existing ssh master, no key touch; lands in the cloudtop's sandbox core, not the live one).
- **A process started from a remote `exec` dies when the call returns** (the double-forked
  daemon was killed). The daemon is now an hc terminal: `hc run --bg --no-parent --rm --name
  mc-<slot> [--on machine] -- python3 -I bridge.py serve <slot> --opts …`. No Herdr labels, so no
  screen shows it; `hc read mc-<slot>` prints its own short log. `ensure` only prepares and
  returns that command line; `ensure --spawn` keeps the fork for scripts and tests.
- **herdr-core's environment is small** (no `~/.local/bin`, no node; `SHELL=/bin/bash`). Claude
  gets the environment of a real interactive shell: bridge.py starts the passwd shell on a pty
  and types one line that dumps `env -0` to a file. That follows Dor's `.bashrc` hand-over to
  zsh, which `shell -c` does not. Falls back to `shell -l -i -c`, then to a wider PATH.
- Round trip Mac → cloudtop through the cores is about 160 ms; python's start on the cloudtop
  was another 150 ms per poll (the 1300-line bridge.py compiled each time). Now:
  - `tail.py` is small and runs as `python3 -I -S -c <source>`: 38 ms.
  - Five tails wait at once while Claude works and take turns on a per-client cursor file
    (flock), so each piece of output leaves with a request that is already there.
  - Measured on the Mac over the real hop: 106 pieces, median gap 64 ms, p90 87 ms.
- `hc exec` does not stream (output comes when the command ends), so a "follow" helper is not
  possible that way. The core API has `terminal.attach` (a raw stream on a framed connection):
  a possible later upgrade, not needed at this cadence.
- Dor's settings.json has custom `spinnerVerbs` (replace mode): the working line must use them.
- In Dor's layout the pane frame is `my-composer`: for a mod pane it draws only its head line
  ("my-claude") in a 60 px band under the pane.

## Findings while building the pane (2026-11-18)

- **A view has about 50 ms to describe itself.** A render that takes longer is interrupted
  and the pane shows "This view could not be re-rendered". Measured here: 85 rows of a real
  long session 49 ms (fine), 105 rows interrupted. So the transcript is drawn newest-first
  within a 22 ms budget, 40 rows by default, at most 80 in a frame, older ones by paging; a
  frame over 36 ms shrinks the window. The engine is fast (2.3 MB of log applied in 85 ms),
  the cost is the number of elements.
- A mod's `localStorage` is one file per distinct props (`data/<mod>/store-<hash>.json`), and
  all prop-less copies share `store.json`. A prop-less pane is therefore known by its tab
  (`tab:<id>` → slot, cwd, machine), which it can only read once it is on screen: right
  after `tab.new`, `spaces()` still names the previous tab as active, and copies that are
  not shown re-run `init` on every save of the mod.
- `fs/promises` reads only under the home folder: pictures are copied with `cp` (a dragged
  screenshot comes from the system's temp folder). Pictures are decoded after the frame
  that first shows them, so a few later frames are scheduled.
- Status: `ESC ] 7501 ; state=working:app=claude-code ESC \` on the daemon's terminal is
  recorded by herdr-core (`hc ls`, `hc wait mc-<slot>`). Herdr's screens count only
  terminals with panes: labelling the daemon terminal with `herdr.space` / `herdr.tab` makes
  the app show it as a pane beside the mod pane, and `terminal.park` strips the labels
  again. So the sidebar cannot be told through the core; each pane also writes
  `shared("my-claude.status")[slot] = { status, title, cwd, machine, at }` for a sidebar mod
  that wants it.
- `!` commands: run by the bridge in the login environment, then told to Claude as
  `<bash-input>` / `<bash-stdout>` user messages with `shouldQuery: false`, always (they
  land in the transcript and start no turn: on purpose, until decided otherwise). The
  terminal's own "!" line starts one by default: with Claude Code's setting
  `respondToBashCommands` (true where it is not set) Claude answers after the line,
  unless it was interrupted, put in the background or aborted.
- Headless sessions are not written to Claude Code's `history.jsonl`: the up arrow walks the
  conversation's own prompts first.
- Once, a pane's read loop went silent with no error (no tail running, nothing rejected),
  after other panes of the mod were closed. Not reproduced. The loop now carries a
  generation and a watchdog: silent for 24 s, or 4 s after a send, and a new loop takes over.
- A stale daemon (older bridge.py) is replaced when the session rests; "starting" counts as
  resting, and `initialize`'s `session_state` now sets the daemon's state.

## 2026-11-18, second half

- **Lost calls.** AGENTS.md: "Closing a mod copy cancels its pending calls". In practice a
  pane's first calls after a save of the mod, or its long polls when another copy closes,
  can vanish: nothing resolves, nothing rejects. So: every far call goes through
  `Session.guard` (a deadline kept by the pane's 1 s clock), no pending promise is shared
  between copies (`bridgePath` used to share one), the read loop restarts when the number
  of my-claude panes drops, and `stalled()` stays as the last net. (A claim about an
  earlier app: on 0.1.17 a pane's close did not stall the other copies' calls, seen live
  on 2026-11-23: the last section. The guards stay.)
- **Asleep on open.** A pane used to start its daemon (and so a Claude process) whenever it
  opened. Now `Session.asleep()` asks `status` first: a cleanly stopped slot with a session
  is shown from its log and woken by the first message. `write()` in the daemon waits for
  Claude's start (the login-shell probe takes seconds), else that first message was refused.
- **Options.** `ensure` let the pane's props override what was chosen in the pane (mode,
  model) on every restart. Kept choices now win once a slot has a session.
- **Rewind.** `rewind_files` needs `CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING=1` in a
  headless session; `dry_run` answers `{canRewind, filesChanged, insertions, deletions}`.
  The conversation is cut with the hidden flag `--resume-session-at <uuid>` (the entry
  before the message: its `parentUuid` in the session file). The cut is only in the file
  once a turn follows, so the daemon keeps `opts.at` until the next `result`.
  `--fork-session` gives the new id at the first turn's `init`.
- **Background work.** `background_tasks_changed` is the level signal (replace the set);
  `task_notification` comes as a system event and, when Claude is told, again as a user
  message `<task-notification>` (in a resumed file only the latter exists). A background
  agent's tool result is a launch note for Claude (`tool_use_result.isAsync`), its report is
  the notification's `summary` (`summary_is_report`). `get_task_output` answers
  `{output, total_bytes, truncated}`; `stop_task`, `background_tasks {tool_use_id?}` work.
  `start_shell_task` is cloud-only.
- **Other requests that answer here:** `get_usage` (session and per-model numbers;
  `rate_limits_available: false` on Vertex), `get_context_usage` (categories with tokens),
  `export_conversation` (`{text, default_filename}`: the terminal's rendering).
- **Scrolling from keys.** The kit only has `scroll_to_item(direct child)`, "smallest
  scroll". Rows are now direct children of the scroll area; a message is brought to the
  top edge by giving its box the view's height for the one frame that asks. A negative
  margin (a probe that takes no room) sent the view to the top instead.
- **Code view.** `EditorState` + `Editor` from gpui-base (as the shipped files mod) shows a
  file read with `readTextFile(path, { on })`; the cursor set on a line brings it into view.
- **/terminal** opens `claude --resume` beside the pane (`terminal.open`). The warning
  "Transcript saving is off" seen there is the sandbox's own: its core was started from a
  Claude session and hands `CLAUDE_CODE_CHILD_SESSION` on. The daemon strips those.


## 2026-11-18, housekeeping and the Mac again

- **The log grows.** A day of tests made one slot's `events.jsonl` 4.6 MB, with a cursor
  file per reader. A daemon's start is where a pane's reading begins anyway (history comes
  from the session file), so the log starts over there (at first only one over 1.5 MB; since
  the first review pass, every time); `gen` in the slot folder
  counts these, `tail.py` answers "rewound" to a reader that names another generation.
  The same start tidies: cursors of readers gone, pictures older than a week, and the logs
  (not the `meta.json`) of slots nobody used for ten days. A slot without a log is started,
  not shown asleep.
- **Context after a reload.** The context count came from `message_start` stream events,
  which a snapshot leaves out for finished messages: the meter and the status line showed
  0 after a pane reopened. It is taken from the whole `assistant` message as well.
- **A closing pane.** Tried for real: with a long stream running, another native pane's tab
  was closed (`tab.close --id`, not `--tab`: four earlier "tests" closed nothing). The reader
  was restarted 0.2 s later ("a copy closed") and the stream went on.
- **Mac, current build**, in the sandbox window by command: gantt and quadrant drawn, a
  live turn over ssh, the status line (the Nerd Font branch glyph is a box with the
  sandbox's font), the file view reading from the cloudtop, the `/diff` sheet. A sheet's
  height now follows the transcript's area: it reached behind the box there.
- `herdr-app do my-claude.<command>` words with spaces need quoting on the far shell
  (`tools/mac.sh sh "…/run.sh do 'my-claude.fill:some words'"`); backticks get executed.
- **Typing no longer redraws the pane.** The text field draws its own text (and grows) with
  no help from the view: 43 characters typed in a 388-row conversation cost 3 frames of
  the pane, where each key used to cost one (14 to 24 ms here). `Composer.changed` asks for
  a frame only when something besides the text changes: first or last character, a list
  open, the kind of input, an error line. The draft is saved by the 1 s clock, not per key.


## 2026-11-18, third round

- **`set_cwd`** is the headless `/cd`: `{status: 'ok', cwd, changed, transcript_relocated}`,
  `{status: 'rejected', reason, message}`, or `{status: 'needs_trust', directory, trust_root?}`,
  answered by sending it again with `trust_accepted` and `trusted_directory`. The trust
  question does come in a headless session (default mode, a folder used only under bypass
  before). An `init` with the new cwd follows a move. The daemon follows only its own
  `set_cwd` (`opts.cwd`, `opts.moved`): `init.cwd` also moves when Claude's shell `cd`s.
- **`/add-dir` says "isn't available in this environment"** headless. `apply_flag_settings`
  with `permissions.additionalDirectories` adds the folder to the running session
  (`list_permission_rules` shows it under `workspaceDirectories`, `init` under
  `additional_directories`); the daemon keeps the list for `--add-dir` at later starts.
- **`/btw` is the `side_question` request**: `{question, history: [{question, response}]}` →
  `{response, synthetic}`. Answers during a turn; nothing is added to the session.
- **The `#` memory shortcut does not exist in 2.1.326** (no trace in the binary).
- **MCP resources**: no request lists them for a host (`file_suggestions` has files only,
  `mcp_read_resource` reads `ui://` only). `@server:uri` in a message is not expanded
  headless; Claude reads it with `ReadMcpResourceTool`, which has its own row now.
- **`/output-style <name>`** works headless and writes `.claude/settings.local.json` of the
  folder, as in the terminal; `initialize` lists `available_output_styles`.
- **`--worktree [name]`** works with `-p`: the worktree is `<repo>/.claude/worktrees/<name>`
  on branch `worktree-<name>`. The daemon asks `get_status` for the cwd right after such a
  start and moves there.
- **The view was not at the end** after `/cd` (which draws every row anew) and could miss it
  when a long conversation opened: the frame that asked for the end was the last frame, and
  the long answers took their height after it. Seen with two 260-line answers. A trace of
  frames (`stats` → `trace`) showed the ask in the right frame and nothing after. Now the
  end is asked for again every 220 ms for a second after the rows last changed
  (`settleSoon`), only while the view follows the conversation.
- A daemon started again before a new conversation's first turn went back to the old one
  (`opts.resume` outlived `/clear`); a fresh start drops it now. A moved slot keeps its
  folder whatever folder its pane names.
- `tools/x focus` took the last window of the display, which stopped being the app's once
  `xsel` had one: it looks the window up by name now.

- **Rows against real calls** (haiku in the sandbox): `NotebookEdit` answers with
  `old_source` / `new_source` (now a diff), `CronCreate` with `{id, humanSchedule, recurring}`,
  `CronList` with `jobs[]`, an MCP tool with its JSON as text. A cron fire starts a turn
  with no user message: only `command_lifecycle {state: started, wakeup_source:
  'schedule_wakeup'}` says why (`loop_wakeup` for a `/loop`); the transcript notes it.
- **Workflow**: the tool answers at once (`async_launched`, `taskId`, `workflowName`,
  `runId`, `summary`, `transcriptDir`, `scriptPath`); `task_progress.workflow_progress` then carries the whole plan each time:
  `workflow_phase {index, title}` and `workflow_agent {index, phaseIndex, label, state,
  tokens, durationMs, resultPreview, model}`. None of it is in the session file.
  From 2.1.328's own text (FB3; no live run looked at yet): an agent's `state` is one of
  `start`, `progress`, `done`, `error`, and the terminal's seven states come from what rides
  with it: `queuedAt` with no `startedAt` is queued; `error` with `skipped` / `blocked` is
  skipped / blocked, with `endedWithRun` (`completed`, `failed`, `stopped`) or one of the
  sentences "Stopped because the workflow was stopped / failed / finished without waiting
  for it" it ended with its run; `cached: true` on a `done` row is an earlier run's answer.
  Optional besides: `phaseTitle, agentId, agentType, isolation, fallbackModel, toolCalls,
  error, startedAt, lastProgressAt, attempt, lastAttemptReason` (`stalled`, `throttled`,
  `user-retry`), `lastToolName, lastToolSummary, promptPreview`; previews are cut at 400
  characters. The whole list is NOT in every `task_progress`: while agents only work on
  (a batch of `progress` rows) it comes at most every 10 s; `usage {total_tokens,
  tool_uses, duration_ms}` (the run's totals), `description` ("<phase>: <label>" of the
  agent that moved last) and `last_tool_name` (that label) come every time, and
  `usage_limit_wait {resets_at}` while the run waits for a limit. `task_started.prompt`
  is the script; a workflow never says `is_backgrounded`. At the end: `task_updated.patch
  {status, end_time, error}`, `task_notification {status, summary, usage, output_file}`
  (behind a server flag also `workflow_progress`, cut past 40 KB to each agent's state,
  counts and error, with `workflow_progress_omitted`), and the message to Claude:
  `<status>` (`killed` for a stopped run), `<summary>`, `<result>` (the return value as
  JSON, cut at 8,000 characters), `<failures>`, `<usage>` with `<agent_count>,
  <agents_done>, <agents_error>, <agents_skipped>, <agents_empty_result>,
  <subagent_tokens>, <tool_uses>, <duration_ms>` (an agent that ended with its run counts
  as an error there), its words with `&`, `<`, `>` as entities. The run's file
  (`<session>/workflows/<runId>.json`, written once, when the run ends; a run cut with the
  process has none): `script, args, result, error, status` (`completed`, `failed`,
  `killed`), `startTime, durationMs, totalTokens, totalToolCalls, workflowProgress,
  summary, workflowName`. The daemon reads it back as the events above, and adds one word
  of its own to the end's news, `workflow_result` (the file's `result` as JSON), for a run
  whose message to Claude the conversation lacks.
  A live run of 2.1.330 (three haiku agents in two phases, 2026-11-22; the pane's log of it
  is `fixtures/workflow.jsonl`, the files it left `fixtures/workflow-run/`) showed the rest:
  - **Two ids.** Every event of the task carries `run_id` ("0mwrqzcim-99128d54": the
    task's run). The call's answer and the files carry `runId` ("wf_e2b287e4-384": the
    workflow's run), which names the run's file and the folder of its agents' files.
    `task_id` / `taskId` joins the two. The pane keeps the second (tools.js `runId`); a
    run read back says it as `workflow_run`, the daemon's word.
  - **No message to Claude on the stream.** After `task_updated {patch: {status,
    end_time}}` and `task_notification {status, output_file, summary, usage, run_id}` the
    stream has `background_tasks_changed`, then the `init` of the turn the news starts,
    and no `user` line with `<task-notification>`. The session's file has that message 77
    ms after the news (`origin {kind: "task-notification", producer: "session-task",
    runId: <the task's run>}`, `<task-id>`, `<tool-use-id>`, `<output-file>`, `<status>`,
    `<summary>`, `<result>`, `<diagnostics>`, `<usage>`): the daemon takes it from there
    for the tasks it knows as workflows (`watch_file`), so the row has what failed and
    Claude Code's count live, and the line of the end stands before the turn it starts.
  - **The result at the end.** The news says nothing of what the run returned. The
    daemon reads it from the run's file as the news comes (`on_task_notification`,
    `workflow_result`). Claude Code starts writing that file and the task's output file
    and says the end without waiting for either (`doa(…)` with no `await`; all three
    within one 4 ms tick of the file system's clock, live): the daemon looks for the
    run's file until it is there and whole, 0.3 s at most. The `output_file`
    (`/tmp/claude-<uid>/<folder>/<session>/tasks/<task>.output`, JSON: `summary,
    agentCount, logs, result, workflowProgress, totalTokens, totalToolCalls`; completed
    runs only) is never opened: a path of the wire in a shared temporary folder, with
    nothing the run's file lacks. The run's file is named by the run's id as a plain
    name and not followed through a link, live and read back.
  - **The agents' files.** `transcriptDir` is `<session>/subagents/workflows/<runId>/`:
    `agent-<agentId>.jsonl` (a sub-agent's transcript: `isSidechain`, `agentId`),
    `agent-<agentId>.meta.json` (`agentType: "workflow-subagent"`, `description` = the
    label, `workflowPhase`, `model`) and `journal.jsonl` (`{type: "launched"}`, `{type:
    "started", key, agentId, label, phase}`, `{type: "result", key, agentId, result,
    toolsUsed, sessionId}`: the agent's whole answer). An agent's file begins with TWO
    `user` messages, both framed by the harness: "[Workflow harness — user request] …"
    (the person's request, relayed, the same for every agent) and "[Workflow harness —
    computed task] … The computed task text follows:" with the script's prompt under it,
    each line two blanks in (`promptFramed: true` on the wire's row). The pane shows the
    second without its frame as the agent's prompt (rowparts.js `flowPrompt`). None of an
    agent's steps is on the stream: `bridge.py steps --run <runId>` reads them, and what
    it was told, from that file (the path made of the session's own folder, never of
    `transcriptDir`).
  - **The request for permission** is `can_use_tool {tool_name: "Workflow", input:
    {script}, description: <the script's meta.description>}`; `task_started.prompt` is
    the same script. A queued agent's row has `queuedAt` and no `agentId` yet.
- **Hooks** (a test `.claude/settings.json`): a PreToolUse hook that exits 2 gives a denied
  tool row with the hook's words and a `hook_response` with `outcome` not success; a
  UserPromptSubmit hook that blocks gives an `informational` line with the reason and the
  original prompt, and a result with no turn.
- **A header without its branch after `/restart`**: the daemon noted the branch only when
  it changed, and the pane had started over. Noted again at every start.
- Frame cost while streaming, 40 rows: 3 to 5 ms, worst 10.
- **A Monitor's events are not in the stream.** A turn they start has no
  `command_lifecycle started` and no user message: only `init`. The session's file has them
  as user messages with `origin.kind: 'task-notification'` and
  `<task-notification><task-id/><summary>Monitor event: "…"</summary><event>…</event>`
  (no `<status>`: read as an end, it closed the watch's row at its first event). The daemon
  tails the file (`watch_file`, from its size when found) and logs those messages; the
  store shows them as notes and counts them on the task.
- `request_user_dialog` is sent only to a host that names dialog kinds in `initialize`;
  the pane names none, so it never comes.
- **Opening a pane woke its sleeping conversation again.** The status line's refresh sent
  its request with "start the daemon if it is gone", so every pane that opened on a
  sleeping conversation started Claude Code. It asks only a daemon that runs now; the last
  status line is in the log and shows all the same. Found by opening an old slot.
- **Line numbers one digit per line** (Dor's first minutes with it, an edit at line 258 of
  his settings): the number column was sized by how many lines the diff has, not by the
  numbers in it. Every test edit so far had been near a file's top.
- **Defaults.** A headless session takes model and effort from the settings by itself
  (`get_settings` → `applied.model`, `applied.effort`: for Dor `claude-fable-5-2` and `xhigh`,
  the latter from `modelSettings`, where `/effort` saves a model's level). The pane showed
  the models list's "default" entry (Opus 5.5), which is the CLI's built-in default, not the
  person's. The mode is different: a terminal starts eligible accounts in auto mode with no
  setting at all (`hasSeenAutoDefaultNotice` in `~/.claude.json` records that it did), a
  headless session starts in "ask". The daemon sets auto once settings are known, when the
  pane named no mode, no `permissions.defaultMode` is set, and that note is there.
- **"Latest" stayed at the end.** The distance from the end is counted from wheel events
  (the kit has no scroll position). Wheeling past the top was counted too, so the count
  never came back to zero; and the button was not redrawn when the count did reach zero
  with nothing else happening. Now bounded by the content's height (each child reports
  its own through `on_size_change`) and redrawn when it flips.


## 2026-11-18, fourth round: three agents, each in a worktree and a sandbox of its own

Tooling: `tools/sandbox.sh` and `tools/x` read `.sandbox-env` in their checkout (own app
home, X display, herdr-core session), so several checkouts can each drive an app. The
slots' state (`~/.local/state/my-claude`) is one for the machine: slot names need a prefix.

### Screens (native sheets for `/plugin /todos /config /sandbox /chrome /release-notes /stats /color /rename`)

- `set_color` is unsupported over stdio in 2.1.326; `/color <name>` as text works, and the
  session file's `agent-color` line carries the colour (read back at `history_end`).
- **`/config key=value` writes `~/.claude/settings.json`** (the person's real file), headless
  as in the terminal. A probe of the agent's added `"verbose": true` there and took it out.
- `max_h` with `overflow_y_scrollbar` clips without scrolling: a scrolling body needs a
  definite height. `scrolled()` in sheet.js measures the body now. After a click inside a sheet Esc did
  nothing: `rootKey` closes it.
- `claude plugin list --json` and `claude plugin details <id>` are fast and say everything
  the plugin screen says. `/stats` is an alias of `/usage` in 2.1.326; `stats-cache.json` is
  only written by the terminal's screen. The changelog cache is not refreshed when
  `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` is set (it ends at 2.1.292 here): "Fetch the
  latest" gets it from GitHub, only on a click.
- Two apps with different versions of the mod deleted each other's `bridge-<hash>.py`:
  copies under a day old are kept, a missing one is copied again.
- The Edit tool on an existing JS file lets the format hook rewrite the whole file: patch
  shared files by script.

### Rows and states (every row seen with a real call or a recorded example)

- WebSearch works on Vertex with haiku. `BashOutput` / `TaskOutput` no longer exist in
  2.1.326; `KillShell` is `TaskStop`. `TodoWrite` needs `CLAUDE_CODE_ENABLE_TASKS=0`.
- A message from another agent (`SendMessage` answered) starts a turn the way a watch
  does: shown as a note ("Message from pinger: pong").
- `auth_status` is the person's `gcpAuthRefresh` / `awsAuthRefresh` command: `output` is its
  stdout, `error` the last stderr chunk, a failure only once it has ended. A headless session
  with nobody logged in does not exit: it answers with a synthetic `authentication_failed`
  message. Plan mode on haiku ran on Sonnet 5.5.
- Found on the way: an empty conversation with a stopped process crashed the view (one
  element added twice); plugin notifications were never raised in a recorded pane.
- `tools/trimfixture.py` (a live log → a small fixture) and `tools/mkstates.py` (states
  built from the schemas); `my-claude.usage:<path>` shows `/usage` from a recorded answer.

### Find (Ctrl+F) and earlier prompts (Ctrl+R)

- **Long markdown collapses for one layout pass**: about 50 lines and up, it drops to about
  10 px whenever the scroll area's children change shape (a row unfolded, rows wrapped or
  moved into a box) or the area is resized. The view then lands in the wrong place and
  stays there (the offset is clamped to the shorter content). This is the cause behind
  "the view was not at the end" above. So the find bar floats (it does not push rows), marks
  are styles on a row's own box, and a row outside the window is reached by starting the
  window at it (`floor`). Ctrl+O (unfold everything) triggers the same collapse.
- `on_size_change` wants a stable id on its element; two reports in one frame mean two
  layout passes. The app's JS runs 3 to 4 times slower than node: the first search of a
  388-row conversation is done in 8 ms slices.

### After the agents

- **A pane without props starts where the terminal beside it is** (Herdr's own rule for a
  new terminal), then the space's folder, then its first terminal's. Dor's `wiz` space has
  no folder of its own: the pane had opened in the machine's home.
- The key in `keys.json` had only been suggested, never added: `cmd-shift-j` is there now
  (both copies), in the object form (`{"command": "tab.new", "args": {…}}`), tried with a real
  key in the sandbox.
- `my-spaces` reads the published status (applied on the Mac on Dor's word; his file had
  uncommitted changes of his own: `git apply -R`, never `git checkout`).


## 2026-11-18, the first review pass (ten reviewers, about 110 findings)

The ledger of every finding is `tools/reviews/findings.md`. What is worth knowing beyond it:

### Protocol facts the code did not know

- **`initialize` without `perTaskStopAffordance: true`** means every interrupt also kills
  background agents and commands ("absence fails closed"). The daemon sends it now.
- **`session_state_changed` only arrives with `CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS=1`** in
  the environment. Without it the daemon guessed "idle" during turns nobody typed (a
  schedule, a watch) and could reap Claude mid-turn. Set now.
- **`--enable-auth-status`** is needed for `auth_status` messages (a login command running).
- **`can_use_tool` may carry `default_to_no` and `suppress_always_allow_rule`** (a call auto
  mode's check held back): the card starts on No, takes no digit, offers no standing rule.
- **A plan approval that sets a mode (`setMode`) clears the mode from before planning.** The
  plain "Approve" sends no `updatedPermissions`, so auto or bypass come back by themselves.
- A control answer's fields are only meaningful for its own request: `get_sandbox_dialog`
  answers `mode: regular`, `get_context_usage` answers `agents: […]`. The store reads an
  answer by the request's subtype; the daemon keeps answers to questions (`get_*`,
  `mcp_status`, …) out of the log altogether.
- `result.modelUsage` covers every model a turn called: the context window is the entry of
  the session's own model. `background_tasks_changed` is one process's: empty at a new one.
- `supersedes` on an assistant message names messages to remove; `peer_message_hold` says a
  message from another session is parked.

### The daemon

- **Claude's stdout was read one byte at a time** (the pipe was unbuffered and `readline`
  on it is a `read(1)` loop): 2.2 s of CPU per megabyte. Read through a buffer now.
- **An approval carried the log's copy of the input**, where strings over 60,000 characters
  are cut: a long Write would have been written with its middle missing. The daemon keeps
  what was asked and puts the cut strings back (`uncut`).
- **Answers to the pane's questions went into the log**: `/config` wrote every setting, the
  environment included, into `events.jsonl`. Such answers go to the asker only; the log
  starts over at every daemon start, so nothing old lingers.
- One daemon per slot is held by a lock (`flock`) for its whole life; a pid file alone
  could name anything after a reboot. `status` says alive from the moment the lock is held.
- The socket refuses commands from the session's own process group: a command Claude runs
  could otherwise answer its own permission question. (A process that leaves the group on
  purpose is not caught.)
- A pane's first folder is checked for trust before Claude Code starts in it
  (`hasTrustDialogAccepted` of the folder or one above it in `~/.claude.json`, or the pane's
  own `trusted.json`): a headless session reads a project's hooks and status line unasked.
- `send.py` is the sender (34 ms where the whole bridge took 106); other one-shot commands
  import the bridge as a module so python keeps its compiled form (68 ms).
- "Bypass permissions" chosen in a pane lasts while its daemon does; auto mode set by the
  daemon is never saved as the person's choice.

### The pane

- A card takes the keyboard only when it arrives while this pane's own box is empty and
  focused, and takes no answer in its first 600 ms. What a card cuts off it says ("N more
  lines not shown") and can show.
- `asleep()` is asked at every connect and an answer that fails is not "no": a morning's
  reconnect used to start Claude Code for every open pane.
- A message whose send "failed" has often arrived: sent again unchanged it keeps its uuid,
  and the daemon does not hand a uuid to Claude twice.
- Tests load the UI modules in node against stand-ins (`test/stubs/`): they caught a
  shadowed name that would have broken every "No" with words.

## 2026-11-18, after the first pass: three refactors and the pane as an agent

### The pane as one of Herdr's agents (`agent.js`, `standin.js`)

Supersedes the "Status:" entry above: reporting on the daemon's terminal is not enough.

- Herdr's agent is a terminal that reports OSC 7501 **and** has a block in a tab's tree.
  That tree lives in each machine's core document `herdr-app`. A mod pane can do neither,
  so each pane keeps a stand-in: a small `sh` script, labelled `my-claude.agent=<pane id>`,
  fed state, title and folder through a fifo, with a block of size `{px: 0}` in the pane's
  tab. Only `doc.get` / `doc.set` through `hc connect` can write that block
  (version-guarded); no app command puts a terminal into a tab without showing it.
- Labels `herdr.space` / `herdr.tab` make Herdr adopt a terminal (visible pane, kept by the
  core). A block written into the document does it without labels, adoption or keep.
- `hidden: true` on a block works but Herdr never counts a hidden agent as looked at: it
  toasts at every turn's end. A zero-size block is drawn with its tab, so toasts, "done"
  and `herdr.seen` behave as for a terminal.
- The app reads a layout document whole or not at all: a block it cannot read makes that
  machine's layout `unavailable` and freezes its structure until a good document is
  written. So `withStandIn` refuses any document or tab it does not fully recognise, checks
  that its result is the input plus one block, and the pane watches after a write that the
  app still reads the layout: if not, it takes the block out, ends the stand-in and turns
  the feature off for that app version (shared key `my-claude.agent`).
- The app drops a block whose terminal is dead within about 2 s. The block lives only in
  the core document: layout files never contain it; `tab.move` keeps it with its tab.
- The app prefixes another machine's ids (`far/tb…`, `far/t3`); that machine's own
  document, labels and `hc` have them bare.
- `agent.next` / `agent.prev` count from the focused pane's agent; from a pane that is no
  agent they count from the list's first. So the pane takes the keys bound to `agent.next`,
  `agent.prev` and `mod.open:attention`, focuses its stand-in, then runs the command. A
  mod's binding in its own key context comes before `keys.json`. Keys are read once per
  run of the app. (Not so since 2026-11-23: the app drops a mod's bindings when
  keys.json changes, and the mod binds its keys again then: the last section.)
- `close()` has 250 ms and also runs when the app quits; a closed pane leaves `panes()`
  about 100 ms in: that is how a closed pane is told from a quitting app.
- Mod panes in tabs not yet shown are not started: after an app restart a pane's status
  is stale until its tab is first shown.
- `localStorage` after an `await` wrote into another mod's store (the `tabs` mod): not
  used here any more.
- Verified against an emulated remote machine (a second core session added through a
  socat `--via` transport), local and remote agents mixed. Not yet on the real Mac hop,
  nor with macOS `/bin/sh` running the script.
- Known: `pane.go` stops on the stand-in and bounces to the pane; 8 px gap at the tab's
  edge; the stand-in is a real terminal (in `terminals()`, `panes()`, `hc ls`, titled
  "Claude Code"), so a native-only tab counts two panes.

### Scroll (`scroll.js`) and what a row shows (`rowparts.js`)

- Wheel events still arrive when the area is at its bottom; the kit keeps its offset when
  rows are added above, and clamps the view when the end spacer shrinks.
- The real view is driven in node (`test/drive.mjs`): the scroll tests were written against
  the old code first, then the state moved into one class.
- Find reads the same parts the transcript draws (`bodyParts`, `rowTexts`): a test checks
  that every id a find names is one the drawing asks about, and every line find reads is
  given to the kit.

### Commands, sheets, asking (`commands.js`, `sheet.js`, `Session.ask`)

- `set_permission_mode` success carries `{ mode }`, `set_model` carries `{ model }`; a
  refusal has `error_code` (`auto_mode_model`). The store sets a mode or model only from a
  confirmed answer: a refused `auto` used to stay in the control, set from the log's echo
  of the request.
- Nothing wakes a sleeping conversation by looking: sheets that need a running Claude Code
  say so and offer to wake it; a sheet that found it asleep asks again once it runs.
- The native markdown view draws no pictures and fetches none (probed with a local
  server): `![alt](url)`, `![alt][ref]` and `<img>` become links.
- `read_history` keeps offsets in a first pass and reads only the shown lines whole: a
  186 MB session file took 2.7 s and held the whole file in memory; now 1.2 s.
- `tools/lint.sh` (oxlint borrowed from another checkout): names that do not exist and
  unused imports, which a merge of three branches leaves behind. A test keeps the tests'
  stand-in for the app's API complete (`what the mod takes from the app exists there`).

### Scroll, second round (SC1 to SC8)

- A pointer event on the scroll area carries the content's box as of the last paint; with
  the surrounding box's bounds that gives the scroll offset. So scrollbar drags are seen
  after all; the kit has no mouse-up outside an element, so a drag released outside the
  rows is seen at the next press or mouse move over them.
- A wheel notch names 63 px and scrolls 78.
- `on_size_change` fires only on change, keyed by id, or by list position without one:
  every child of the scroll area has an id now.
- The long-markdown short pass shows up in the size reports and the kit clamps the view
  for good: the pane puts the view back.
- The scroll tests' random walk runs against a simulated kit scroll area
  (`test/drive.mjs`), with two invariants: never following while the end is out of view;
  "Latest" shown exactly when not following.
- `tail.py`'s snapshot dropped the `message_start` and `content_block_start` lines of
  finished messages: a row was then made only when its whole block arrived, below a note
  that came in mid-thought, and thoughts lost their duration. It keeps those two kinds
  now (`test/snapshot.test.mjs` compares every fixture live and through a snapshot).

### The second review pass: what the fixers learned (2026-11-18, evening)

Daemon and protocol
- Claude Code starts each Bash command in a session and process group of its own: the
  socket's peer check walks the caller's parents (`/proc`; `ps` on macOS, untested there).
- `stop` can wait (`wait: true`) and hand over (`handoff: "terminal"`): it interrupts,
  closes stdin and answers once the process is gone (0.1 s idle, 0.3 s mid-turn). The log
  then carries `handed_off`, which the pane keeps until the next `spawn`.
- One lock around every kill-and-spawn (`start_over`): /clear or /resume on a sleeping
  pane used to start two Claude Codes, the first start still being under way.
- A mode or model is kept in `opts` only once Claude Code confirmed it; a refused
  `/model <typo>` used to be passed to every later start.
- `workspaceTrust {accepted, directory}` in `initialize` tells Claude Code of a trust given
  on the pane's card (the answer says `workspace_trust_recorded`). Trust is not inherited
  past the repository root, and the home folder is never written as trusted.
- `control_cancel_request` withdraws a `side_question` or `mcp_call` the host stopped
  waiting for (the binary aborts them); other requests are not withdrawn.
- `background_tasks` answers success with `backgrounded: false` for a call that is not in
  the foreground (the field is there only when `tool_use_id` was named). Entries of
  `background_tasks_changed` with `ambient` or `off_host` are not work to wait for.
- `git ls-files` runs the folder's `core.fsmonitor` command: every git call in the
  person's folder is made with fsmonitor, hooks and pager off, and names come with `-z`.
  (His git config turns fsmonitor on everywhere: each temp repository of a test run left
  a `git fsmonitor--daemon` behind until the tests ended theirs.)
- The session file (2.1.327): Claude Code's own wrappers are string content at offset 0,
  a client's message keeps its list of parts, and neither carries `isMeta` or `origin`.
  `/loop` begins with a `command-message` tag. Claude Code blocks a bare `sleep 60`.
- `set_permission_mode` and `set_model` may answer success without naming the value: that
  confirms what was asked.

The kit
- About 12,000 builder calls is what a frame can take. Coloured code costs about 0.1 ms a
  line per frame in the app, plain text about 0.007: long blocks open 100 lines at a time,
  at most 200 coloured or 1,000 plain lines drawn at once.
- `cx.new(ViewClass, props)` makes a retained view rebuilt only on `set_props` (probe: a
  transcript of 40 diffs went from 10–12 ms a frame to 3). `cx.new` throws during render
  but works from a timer; props pass by reference; bulk `set_props` loses calls.
- `window().active` is false under Xvfb until the window is focused (`tools/x focus`).
- `/tmp` is a trusted folder in `~/.claude.json` on the cloudtop: the trust sheet shows
  there only with `opts.env.CLAUDE_CONFIG_DIR` pointing elsewhere.

The tests
- The tests' stand-ins for the kit throw on a method name the kit does not have
  (`test/stubs/kit-names.txt`, compared with `ref/gpui-kit.d.ts` when that file is there).
- Every test added in this pass was seen to fail with its guarded line broken.
- A python run keeps all its temp folders under one folder removed at exit.

### Pass 3, the daemon (2026-11-19)

- The daemon's own interrupt before it closes stdin carries `cancel_queued: true`: a message
  typed ahead used to start a turn in a conversation being ended. The queued text comes
  back to the box through the `cancelled` lifecycle.
- A fork stays in `opts.fork` until `init` names another session id: a second start before
  the copy's first turn used to resume the original.
- Before a resuming start the daemon ends a Claude Code an earlier daemon left behind
  (same session, stream-json in its arguments), and does not start beside a terminal's
  `claude --resume <id>`: it answers with an error naming the terminal.
- The daemon is a child subreaper on Linux (`prctl(PR_SET_CHILD_SUBREAPER)`): a child that
  Claude's command left running with `&` is adopted by the daemon and refused by the
  socket. macOS has no such call. tmux, cron, at, `systemd-run --user` and `hc run` pass
  the peer check by design: it stops the accident and the easy path.
- Trust given on the card is told to Claude Code in a short start of its own before the
  conversation's, so project servers and plugins are there in the first conversation.
- Git in a folder nobody trusted: no git at all ("@" walks the files); elsewhere every
  call has fsmonitor, hooks, pager, lazy fetch and every protocol off.
- A pane's `resume` prop is used once per slot (`opts.resume_prop`).
- Each real test session with the person's own Claude config starts his MCP servers (Slack
  opened authorization pages): agents' live sessions now use a temp `CLAUDE_CONFIG_DIR`.
- That short start gets `--strict-mcp-config`, an empty `--mcp-config` and
  `--settings '{"disableAllHooks":true}'`: told of the trust, Claude Code at once starts
  the project's `.mcp.json` servers and runs its SessionStart hooks (probed with 2.1.327,
  a temp config, a server and a hook that write a file), so both ran twice per "Trust and
  start". With the flags neither runs and `workspace_trust_recorded` is still true. A
  start in another (empty) folder with `workspaceTrust.directory` naming the real one
  answers `workspace_trust_recorded: false` and writes nothing: no way round the start in
  the folder itself.

### Pass 3, rows as views, cards, the stand-in (2026-11-19)

- Rows of the transcript are retained views (`mod/rowviews.js`; the kit's rules for such
  views are in that file's head). A frame of the pane on 40 diffs went from 24 ms to 2 ms
  in node, an idle one from 13 ms to 1 ms.
- One pager for cards and rows (`paged` / `pagerTop` / `pager` in `transcript.js`): a
  card's body is also bound to the room the pane has left (`Asks.room`, measured by
  `on_size_change`), with a window of 22 lines when opened.
- `nextCommand()` gives a bare string; a broadcast `focus` ends in the pane the app has in
  front; printable key-downs reach the root's `on_key_down` even with focus in the
  textarea; `set_value` fires no change event.
- The stand-in: `/agent off` (and `on`) is a switch for the whole app, kept in
  the app's shared state (`my-claude.agent`) and, per machine, in the core document `my-claude`
  (`tools/standin-clean.py` writes it before it takes blocks out, so no pane puts them
  back). The zero-size block is first in a tab whose first pane is a native one (an agent
  jump then lands in the pressed pane) and last otherwise; it follows a swap of panes at
  most once a minute. A stand-in whose pane is not shown asks the daemon's status once a
  minute while working, so its row turns Done without the tab being opened.
- Herdr drops keys typed during a tab's first frame after an agent jump (about 50 ms).
- `cx.notify(entity)` is not taken in every call. In a pane opened fresh the task that
  reads the log (spawned in `init`) gets "TypeError: cx.notify(entity) expects a live Entity
  from the current application", with its own context and with one a timer left behind
  alike; inside a timer's callback of the pane the same call is taken. A pane the app
  loaded again after a save of the mod took it in the reader's task too, so a check after
  `tools/sandbox.sh sync` proves nothing about a new pane: look in a tab made with
  `tab.new`. (`rowviews.js`: a refused view is left for `tend`.)
- A scroll area scrolls only with a height of its own (`h`) and no `max_h`: a body that was
  only capped cut its content and did not scroll (the card's body, an opened page, the plan
  box, before the cards' third pass).
- Keys on X11: `is_held` is never true; a held key's first repeat comes about 650 ms after
  the press, then one every 47 ms, each a key-down like any other; now and then a key-up
  lands 2 ms before a repeat. The box's Enter key-down does not reach the root, every
  key-up does. So a held key is known by the key-up not heard yet (`Asks.pressed`).
  `is_held` on macOS is not verified.
- The app hands the pane's root the key-downs of what is typed in the box too: a digit
  there answered a waiting card ("use v1" approved at its 1) until `rootKey` asked where
  the keyboard is. In the Mac's build of 2026-11-18 as well: patched there by one line.
- `herdr-app check <folder>` writes `gpui-kit.d.ts` and `jsconfig.json` into that folder.
- A daemon stopped with SIGSTOP (a sleeping machine looks the same from inside) used to
  be ended by the next pane's `ensure`: no `status` answer in 10 s meant SIGTERM, taken
  when it continued. `ensure` now answers `{started: false, frozen: true}` for a stopped
  process and signals nothing; the idle clock skips gaps over 20 s it did not run in.
- A snapshot of the log keeps the `message_stop` that carries `abandoned_blocks`, with
  the pieces of the blocks it names: a pane opened later drops the same blocks.
- The daemon's last line is `bridge_exit`: `note()` writes nothing after it.
- The context window Claude Code reports is the one its settings name: with
  `autoCompactWindow: 600000` a 1M model answers `get_context_usage` with `maxTokens` and
  `rawMaxTokens` 600000, `autocompactSource: "settings"`, threshold 567000; without the key
  1,000,000, `"model-default"`, 967000. The pane's meter shows that number.
- A nested view whose render takes over about 80 ms is ended with no `catch` and no
  `finally` run; it keeps its old picture until `cx.notify(entity)`. The pane's own cut
  render leaves a "could not be re-rendered" band over a blank body until `cx.notify()`
  from a timer. (`rowviews.js` stamps a view after its row is described and clears what a
  cut drawing left; a pane frame that was cut is asked for again.)
- A row has a budget as a whole (about 6,000 kit calls): blocks past it show their head
  and "Show N more lines".
- A picture's read state lives on the pane, by the picture's path (`v.pictures`): the
  objects a row's parts are made of are new at every frame.
- A test that leaves its pane open keeps a returned message from the next pane on that
  slot (`senders` is the app's, not a pane's): tests close their panes.
- Keyboard, more: a focused element that is no longer drawn leaves the keyboard nowhere
  (the pane's root hears neither key-down nor key-up): a card that goes by itself hands
  the keyboard to the box. Bindings run before key-down listeners; Enter held in the empty
  box fires `submit` at every repeat. The kit's text takes the keyboard on a click, so a
  pane learns from a click that it is the one in use.
- Module state is shared by all panes of the mod, and the app keeps one mod store per set
  of props (panes opened without props share one).
- An absolute first child plus `scroll_to_item(0)` scrolls an area to an exact offset.
- Claude Code asks for the next of parallel calls about 75 ms after an answer.
- Only `ensure` says `frozen` (a daemon stopped with SIGSTOP); the pane says so, with the
  `kill -CONT` that wakes it.
- The log starts over at a turn's end too, once it is past 30 MB and nothing is pending
  (as a daemon's start does: next `gen`, history from the session file; readers get
  "rewound"). The `context` note sets the window when no turn's end has.
- The reader (`tail.py`) is installed beside the bridge copy as `tail_<hash>.py` and run
  from there; its source is no longer sent with every read (200 KB/s of arguments while
  output streams). The wait for a burst stays 0.03 s: 0.07 s saved a third of the reads
  and doubled the gap between pieces on screen (median 61 -> 106 ms).
- A stream-json message's `uuid` is its session-file entry's uuid. `system init` comes at
  every turn's start; after `result` come `command_lifecycle` and
  `session_state_changed idle`.
- An agent's messages (also one started with `run_in_background`) arrive whole with
  `parent_tool_use_id`. The session file does not hold them: Claude Code 2.1.328 writes
  `<session>/subagents/agent-<agentId>.jsonl`, read by the daemon when it replays history.
- The kit's text field has no styled runs and no caret position: ghost text is an overlay
  with an unseen copy of the typed text before the dim hint.
- Send now is the control request `interrupt` with `send_now: true` and the waiting
  message's uuid (capability `interrupt_send_now_v1`). Claude Code 2.1.328 answers
  `delivering` over a running command and moves the command to the background (its result
  carries `backgroundedToDeliverMessage: true`), but only for a message it knows as a
  person's (`origin: {kind: "human"}`): without that it answers `stopped` and ends the
  command. Over an answer being written it answers `stopped`; with nothing waiting,
  `nothing_waiting`. A message with `priority: "now"` waits for a running command to end.
  A mod's `ctrl-enter` in the box wins over the field's own `secondary-enter`.
- Between two turns of a queue Claude Code sends `result`, `completed`, `started` (14 ms
  later), `init`, `status`, and no `session_state_changed` until the final `idle`: the
  daemon is idle only at Claude Code's own `idle` (it used to say idle at `result`, and
  the pane rang "done" between queued turns).
- Where Claude Code keeps its files is asked of the environment the conversation runs
  with (`claude_keeps(env, …)`): a pane with `opts.env.CLAUDE_CONFIG_DIR` finds its own
  history, sessions, plugins, notes.
- A headless session's file has no `system` entries: turn ends (time, cost, "Interrupted")
  are carried from the old log when the log starts over.
- Selection (app 0.1.16): `TextView` has `.selectable()` and nothing else: no selection
  event, no selected text. `window.dispatch_action` of 15 names copied nothing (unhandled
  names run as Herdr commands: `unknown command "shell_root::Copy"`); a chord bound with
  `cx.bind_keys` to `shell_root::Copy` or `input::Copy` copies nothing; with a selection
  standing the copy key copies the words as drawn, and the pane's root hears neither its
  key-down nor its key-up; no copy-on-select, X11 primary stays empty. Code blocks, the
  person's own messages and tool output are the pane's own drawing: a selection across a
  code block leaves the code out. So a mod learns a selection only from the clipboard, and
  can press the copy key only through the system (System Events on a Mac, which needs
  Accessibility and Automation; `xdotool` on Linux): `mod/quote.js`.
- The box's `replace()` is one undo step and fires its change event after the call;
  `set_value` is not undoable. After a press on message text `keyboard.where()` is
  `'pane'`.
- The app's `fs/promises` has only `exists, mkdir, readFile, readdir, rmdir, unlink,
  writeFile` (no `stat`).
- Claude Code 2.1.328: for two commands that each ask, the second `can_use_tool` comes
  after the first's result, and nothing on the wire says "waiting"; read-only commands
  run side by side unasked; a foreground Bash gets `task_started` (`local_bash`,
  `tool_use_id`) about 2.7 s in. In the session file each tool result hangs on its own
  call, the next entry on the result written last. `session_state_changed idle` is
  withheld while a background agent runs (the schema's own words), and an older daemon
  said idle from `result` on: `last_state_said` reads Claude Code's own word.
- A mod's panes that were shown before a hot reload exist again after it, but one whose
  tab is not shown is not drawn, and a pane opened without props learns its tab only when
  drawn (seen on the Mac at the install of 2026-11-19: no stand-in for such a pane).


## 2026-11-19, night: facts from the fifth pass's fixers and from the evening's incident

- **The machine's memory guard.** `systemd-oomd` watches the pressure of the whole user
  service (50% for 20 s) and kills the unit that reclaims most: on the cloudtop that is a
  herdr-core holder unit, with every terminal it holds. A pane's daemon lives in the
  holder's unit like any terminal's program. Five agents' test runs beside the person's
  type check were enough once (the ledger: "What ended Dor's wz-141213 turn"). Since then
  two agents at a time, and `tools/test.sh` runs six test files at a time.
- A killed Claude Code writes no `cost-state` into the session's file: the next one counts
  from nothing (or from an older word of the file). The header adds the daemon's
  `turn_cost_usd` where that is more than the count says (store.js `result`).
- Kit: a view's outermost element needs an id (without it the first frame that draws
  something new drops a kit text's selection and the keyboard: quote7). A picture first
  drawn by a row's own view is painted after that one drawing; `fetchBlob` gives a path
  relative to the app home, which `image()` takes; laying out a 300-node flowchart inside
  a frame cuts it; an absolute child at `bottom(0)` of an `overflow_hidden` box clips at
  the top (rows7). After a tab is shown again the app names the pane focused, but typing
  went nowhere until a click (mended on 2026-11-20: keyboard.js `came` takes the
  keyboard where the app gave it with no press); scripted commands reach only the panes of the tab being
  shown (pane9). A window that is not in front gets no frames: a pane reloaded there is
  not drawn until it is looked at (the Mac's second Herdr).
- The app's fs gives folders 750 and files 640 under umask 027 (755 and 644 under 022) and
  has no chmod. A closed pane is out of `panes()` 5 ms into `close()`; the copy's timers
  come late (those of 20 to 100 ms at 117, those of 130 to 200 at 230) and the copy ends
  at 250 ms (kept8).
- Claude Code 2.1.328: `@` names a file at a word's start, after whitespace or after
  。、？！; backticks, `(@…)`, `@@…`, `\@…` do not attach; a fenced block does attach;
  `@[label](claude-ref:…)` and Google Docs references attach nothing (quote7, pane9).
  Any waiting text whose trimmed form starts with "/" stops the turn at Send now.
  ScheduleWakeup's `prompt` is the person's `/loop …` line; CronList lists a loop's
  wake-up as a one-time job; a loop's wake-up is not restored at a resume. The session
  file keeps `/compact` behind its boundary, stamped when typed. A prompt command's
  wrapper puts `command-message` first and carries `origin: human`; `rewind_files` on its
  uuid answers `canRewind: true` (daemon10). `/restart` appends `b reset` and the
  read-back to the same log (sheet7).
- The stand-in: `hc kill` sends HUP to the group, TERM at 0.5 s and KILL at 1 s; Herdr
  reads a terminal's folder from its first process. Under bash (as `sh`) a caught signal
  can be deferred as `wait` starts, and one that arrives just before a fifo is opened is
  lost: the script of make 2 catches neither HUP nor TERM, and a second process tidies up
  after it (agents7). A pane with props that is not shown ends its stand-in of an older
  make when it begins and makes the new one only when its tab is shown.
- Python's bytecode cache knows a source by its size and the second it was written: two
  breaks of bridge.py of the same length within one second ran the first one's code
  (struct8b). Run breaks with `-B` and `PYTHONDONTWRITEBYTECODE=1`.
- A pane with props opens a 3.85 MB log in 0.6 s on the cloudtop and in 1.4 s on the Mac
  through ssh (one remote command 0.16 s, a megabyte 0.32 s). What was slow on the
  person's window is a pane without props after the mod loads anew: `opening-<slot>.json`
  under the app's data is written by each pane to say where its time went.

## 2026-11-20: facts from the sixth and seventh passes' reviewers and fixers

- Linux refuses a single argument of 131,072 bytes ("Argument list too long"; 131,071
  starts). The helper's source rode in one argument of `python3 -c BOOT …`
  (transport.js `bridgePath`), 115,052 bytes packed at this date; since link11 it goes
  by file (`bring` / `carry`), and only names ride in the argument. herdr-core's local
  `exec` passes arguments apart (two of 100,000 characters each arrived whole); whether a
  remote one does is not known.
- herdr-core (hc 0.1.21) never gives a terminal's address twice: after an ended and
  removed terminal, after `hc server restart`, and after a stop and a start with no
  terminal left, the next address was the next number (t1 … t5). A session of its own for
  such a test: `HC_SESSION=<name> hc …` starts a core of its own; `hc server stop` ends it.
- Claude Code 2.1.328, read from its strings and tried with stand-ins:
  `--resume-session-at` is "ignored outside print mode" (a terminal's `claude --resume`
  shows the conversation whole after "Go back"); on a uuid it did not load it prints "No
  message found with message.uuid of: …" and exits 1. It loads a conversation by
  `parentUuid` alone, and a compaction boundary is written with `parentUuid: null`: what
  stands before a compaction is not in the chain, though the pane's read-back shows it.
  There is a `--resume-drops-turn`, its own guard on a truncating resume. A "!" line and
  a command Claude Code answers itself end with `num_turns: 0`. A `result` carries
  `model_usage_since_last_result` ("Sum it over a conversation's results instead of
  subtracting modelUsage totals"). What a running turn takes in (a Monitor's event, a
  late answer) is written to the session's file as `attachment` / `queued_command` with
  `origin.kind: "task-notification"`, not as a `user` row.
- `hc run` and the app's `terminal.open` take no environment: what `/terminal` hands on
  rides in the terminal's argv (`env KEY=value claude …`), visible in `hc get <t>` until
  `hc rm`, and the same values are in the layout document (`props.opts.env`) and, base64,
  in the daemon terminal's `--opts` (daemon11).
- A first call the app drops while a pane connects was waited out in full (`status` 11 s,
  `ensure` 67 s, the first read 39 s, then the log came in halves): the likeliest
  cause so far of the slow opening on the person's window (6P2). Since link11 each is
  asked again after 3 to 6 s; on a slow link that second asking cost more than it saved
  until link12 (7P1).
- On his Mac the live mods folder holds a link into the dotfiles checkout; a save under
  the link's target reloads nothing, the install's one `touch -h` of the link does.
- Claude Code 2.1.328 (rewind11, live): the wire replays what a running turn takes in
  (`isReplay`, the same uuid as the session file's row); a watch's end notification can
  carry a last `<event>`; Claude Code itself blocks a standalone `sleep N` command.
  `hc get --json` exits 3 when the name is absent.
- The app tells a mod nothing of its own overlays: after the command list (Ctrl+Shift+P)
  closes with Esc over a native pane, typing goes nowhere until a click; the pane is
  named as the keyboard's place throughout, and its box hears only a blur (agents8).
- Claude Code 2.1.328, mentions (mention11, each seen in a session's own file):
  `@"name"` in quotation marks is read as one mention AND every blank-separated word of
  the message that begins with "@" is read too; a bare name ends before a `#`
  (`@note#2.txt` attached `note`) and before a last character that is no letter, digit
  or `_` (`@notes.` attached `notes`); a quoted name is trimmed (`@"sp "` attached
  `sp`); a name ending " (agent)" is an agent mention; `~/` is expanded to home.
- Linux's parent-death signal is tied to the thread that started the child: a child that
  armed it died when that thread ended while the process lived on (mention11's probe).
- Claude Code 2.1.328 (route12, live): a user message whose first line begins with a
  command's name (`/compact`, `/context`) with more lines behind it is taken for that
  command; other words that begin with "/" are read as text; with a blank before the
  "/" the message is read as text. Claude Code has a host request `rewind_conversation`
  (`allow_summarized_target`, `interrupt_if_running`, answers `prefillText`), with no
  schema in ref/protocol (pass 7's protocol lens, from the binary's strings).
- How Claude Code 2.1.328 loads a session file (chain12: asked of the real program with
  `--resume-session-at <uuid>` over 30 crafted files, and read in its strings). Rows are
  `user`, `assistant`, `attachment`, `system`; `progress` rows and damaged messages (a
  message that is no object; Claude's blank text; content that is no list, or a list with
  nothing typed) are dropped and their children re-hung on the row before; an empty
  content list is kept; an unknown type is no row. At a compaction the kept rows
  (`preservedMessages.uuids`) hang behind the anchor, and what the file hangs on the
  anchor hangs on the last kept row; a list naming a missing row keeps none. Its own
  /compact keeps only Claude's last message (thinking and text), anchored at the
  summary. The start point is an explicit `last-prompt` row with nothing after it; a
  plain one wins when the last row does not descend from it (after a compaction that
  kept rows, only if it names a user or assistant row); `leafUuid: null` with
  `explicit` means an empty conversation. Print mode writes plain checkpoints only, with
  each request and at the turn's end. A missing parent is bridged by time only within
  5,000 ms (5.000 yes, 5.001 no); beyond that the conversation begins there.

## 2026-11-21: a "!" line writes no checkpoint

Asked of the real Claude Code 2.1.328 (haiku, print mode, the sandbox): after one turn and a
"!" line the session file ends with the turn's `last-prompt` row (leaf: the turn's last
attachment), then `queue-operation` rows and the line's two `user` rows (`<bash-input>…`,
hung on that attachment; `<bash-stdout>…`, hung on the first): no `last-prompt` row follows
them. So the last checkpoint of a file does not name its last row after a "!" line, and
what reads "where the conversation ends" by checkpoints alone misses the line (8D2).
Later the same day (8D2): Claude Code does write a `last-prompt` checkpoint as it leaves
cleanly, so the line is missed only where Claude Code was ended without one.

## 2026-11-21: what Claude Code 2.1.328 does with a message's marks and with `--settings`

From the binary's text and, where it says so, seen live (haiku, print mode, the test window).
- A typed message's every blank-separated "@" word is read as a file, in a "!" line's two
  messages too, unless the message is marked. `client_composed: true` skips the attachment
  pass and the slash dispatch (seen live: `!echo … @hello.py` attaches nothing); it is a
  mark of the queue only, the stored row keeps none. `text_not_typed: true` is kept on the
  row: no keyword of it counts as the person's, and the text is not scanned at all (files
  written into the text as `@"path"` lines would be dropped: it is no mark for a quote or
  a paste inside a typed message). The "!" line's messages carry both (seen live: Claude
  names what the line printed, reads no file, runs no skill).
- "@x@[y]z" attaches `x` (seen live).
- Keywords: `/(ultra)(code|plan|review|think)/gi`; Claude Code's own defusal writes
  `ultra-$2`. "ultracode" asks for the Workflow tool for a human-origin prompt, and the
  daemon's messages are of human origin.
- `--settings`: only the last one on the command line is read; inline is told from a file
  by "{" … "}". Rules of settings named by the flag are rooted at the file's folder
  (inline: Claude Code's own temporary folder). A `permissions.deny` of `Edit(//abs/**)`
  with `sandbox.filesystem.denyWrite` is honoured over a config that allows (seen live:
  "File is in a directory that is denied by your permission settings").
- `apply_flag_settings` replaces a whole top-level key of its layer with each patch
  (`permissions` whole: /add-dir's patch would drop a denial that travelled there), and
  that layer is merged over the `--settings` one.

## 2026-11-21: a settings layer of its own beside `--settings` (seen live, 2.1.328)

`apply_flag_settings` is a layer beside the one `--settings` names, and Claude Code joins
the lists of the two (its merge: `[...e, ...o]` for arrays). Seen live, haiku, the test
window: a conversation started with `--settings /tmp/mc-fx/good-settings.json`
(`"deny": ["Edit(/denied-here/**)"]`, one slash: from the file's own folder) and given
`apply_flag_settings {"permissions": {"deny": ["Edit(//…/my-claude/**)"]}, "sandbox": …}`
right behind `initialize` refuses a Write under either folder ("File is in a directory
that is denied by your permission settings"). A later patch replaces the layer's whole
`permissions`: /add-dir's now carries the denial with the folders, and after it both
writes are still refused (a Write into the added folder asks, as it should). Not seen:
whether the sandbox takes the layer's `sandbox.filesystem.denyWrite` at once (the binary
has a `refreshConfig` on settings changes; no sandbox was on in the test).
A `--settings` file that is not one JSON object is ignored by Claude Code whole (binary:
a bare `JSON.parse`, a non-object gives no settings; seen live: a file with a comment
does not stop the start); a file that is not there ends it ("Settings file not found").
Claude Code puts the settings file it was named on the sandbox's write-deny list and
under the file tools' settings guard: name it a copy and it guards the copy.

## 2026-11-21: Claude Code reads its input in order, and says which rules it holds (2.1.328, the binary's text)

- stdin is read one frame at a time (`for await (let K of H)`), and a control request is
  awaited inside that loop: `initialize`, and `apply_flag_settings` (`await tt(Je,!0)`;
  only a patch that names `model`, `agent` or `fastMode` can be put off). The settings
  change is told synchronously inside it. So a message written behind the layer's
  request is read with the layer in force, or refused: nothing needs to wait for the
  answer. (The daemon waited up to ten seconds, then said in red that the message had
  gone without the rule, then "took the rule after all": both untrue.)
- A user frame that reaches stdin before `initialize` sets Claude Code's "initialized"
  flag: `initialize` then takes its re-initialize branch, `perTaskStopAffordance` is
  not applied and `workspaceTrust` is not read. The daemon writes a message only to
  the Claude Code that ran when no start was under way (`claude_now`, `write(to=…)`).
- `apply_flag_settings` answers `success` once the layer is stored and parsed. Whether a
  rule counts is another matter: under managed `allowManagedPermissionRulesOnly` the
  rules of every other source are ignored. `list_permission_rules` answers
  `{state: {rules: [{behavior, source, rule (the stored string, verbatim),
  notInEffect?}], managedOnly, originalCwd, workspaceDirectories}}` (under `state`: the
  schema's text does not show that; seen live, haiku, the test window): the daemon asks
  it at every start and says a red line where its rule is not among them. Seen live:
  with the daemon's inline `--settings` and with the layer beside his own file the rule
  is held as `{behavior: "deny", source: "flagSettings", rule:
  "Edit(//…/.local/state/my-claude/**)"}`, his file's own `Edit(/denied-here/**)` beside
  it, also `flagSettings`; `managedOnly` false on this machine, whose managed rules are
  listed as `policySettings`.
- A merged layer that fails the schema is refused whole. The flag source joins the
  file's lists with the inline ones. The sandbox rebuilds its configuration at every
  settings change (Windows defers late denies).


## 2026-11-22: bound keys, the shell line's mark, what a "!" line printed (passes 13 to 15)

The kit and the app (0.1.16), seen live in the test window unless it says otherwise:

- **A key the mod binds in a key context around a kit field is the mod's before the
  field sees it, and an action nobody handles is not the field's afterwards.** Handed
  on from an `on_action` handler with `cx.propagate()`, it goes up to the handlers of
  the same action above (a card's to the pane's); one that nobody takes is carried out
  by the app as the mod's command of the action's name, or fails with a toast where no
  command has that name ("unknown command my_claude_unbang", "my_claude_unbang
  failed"). Seen: Shift+Tab in a field of a server's form changed the permission mode,
  Ctrl+R in /rename's field opened the earlier prompts under the sheet, a Backspace
  handed on deleted nothing. The tests' stand-in for `propagate` reached the field, so
  no test showed it. Now nothing under `mod/` hands an action on (a test reads every
  file for it), and a key's row says what the key is where its place does not take it
  (commands.js `instead`, keyboard.js `does`). (15H1)
- **A bound chord does not also arrive as a key going down.** It comes as its action
  alone; only a key with no binding is heard going down. Both doors ask one decision
  (keyboard.js `does`, through `act` and `down`). (15C3)
- **`window.focus_prev()` from a sheet's only field takes the keyboard out of the
  sheet** (/rename: typing then went nowhere). Shift+Tab in a field of a form goes to
  the form's own field before, which asks.js names (`before`); elsewhere it is nothing.
- **A double click selects its word; held and dragged on, it selects nothing more**, in
  the line or across paragraphs. The same with the pane's own press and release
  handlers switched off: it is the kit's text. A plain drag selects rightly. A mod
  cannot set a selection, and must not take the drag's end for the selection's end:
  after a double click the pane's offer is placed at the word (quote.js `released`).
  `tools/x dblclick` and `dbldrag` drive it. (FB4)
- **The field's undo does not reach behind `set_value`** (seen with the "!" mark of a
  shell line, which is taken out of the text that way). "hello", Home, "!", Ctrl+Z:
  nothing changes and the mark stays. "!ls", Ctrl+Z three times: "! l", then the empty
  shell line. No character doubled, none lost. (15H4)
- The kit says nothing of where the cursor is between frames and has no setter for a
  field's placeholder: Backspace at the start of a shell line that has a command cannot
  leave the mode, and "Ask Claude…" stands beside the mark. (FB1)
- What the pane draws itself takes no selection (the kit gives that to its own text
  view alone). The kit's read-only `Editor` allows selection and copy, a state per
  block: not tried live. Meanwhile a sheet's row of a fact copies its value at a click
  (sheet.js `factRows`). (FB2)

Claude Code 2.1.328, from the binary's text unless it says otherwise:

- **Its own "!" line stores what the command printed with `&`, `<` and `>` as
  entities**, and reads it back unescaped, split once at the last `</bash-stdout>`; the
  command itself stays raw. The pane did neither: a "!" line run in a terminal read
  `Dor &lt;dor@example.com&gt;` in the pane, and a line run in the pane showed wrong in
  a terminal that resumed. Now bridge.py `in_tags` escapes, and store.js `shellSaid`
  splits once at the last `</bash-stdout><bash-stderr>` and unescapes. A row an older
  daemon wrote raw is left as it stands. (15Q1, 15B1)
- **`respondToBashCommands`** (true where it is not set): the terminal's Claude answers
  after a "!" line. The pane's line goes with `shouldQuery: false` and starts no turn,
  on purpose until Dor decides (15Q2; the entry on `!` commands of 2026-11-18 above).
- Its own box: "!" alone and Enter sends nothing; "!" with a picture runs the line and
  the picture goes nowhere; Backspace, Ctrl+U, Esc or Delete at offset 0 of a shell
  line with text leave the mode and keep the text. (15Q)
- A Write that changed nothing answers `type: "update"`, `structuredPatch: []` and
  `originalFile` as a string. It answers the same shape when its differ gives up (after
  5 s or 2^28 steps): there the old file is not what was written. (13B1, 14B1)
- Its test of a command's name is `/^[a-zA-Z0-9_][a-zA-Z0-9:_-]*$/`. An unknown name of
  that shape sent from a pane is delivered to the model, with a reminder. Not
  delivered: a built-in not offered headless, a name a policy gates, a skill with
  `userInvocable === false`, any unknown name under a remote kill switch. (14Q)
- The loader reads every line of a session file of 5 MB or less (5,242,880 bytes). Over
  that it drops the rows before a compaction only behind one that kept nothing; with
  `CLAUDE_CODE_DISABLE_PRECOMPACT_SKIP` it reads the file whole and prunes afterwards.
  A message "stored anew" (a row with `sentAsUuid`, behind the server flag
  `tengu_wobbly_journal`) takes the sent number only where the first row is not among
  those read. Read, not run; whether the flag is on is not known. (14D1, 14Q1, 15Q3)

The tests:

- The python suite takes about 220 s alone in the OS sandbox (218 s, 223 s and 226 s
  measured). Beside other agents' work a run met the suite's own limit of 300 s, all
  green, at its cleanup: the limit is 480 s now (`MC_TEST_LIMIT_S`, test_bridge.py).
  Bound a whole run from outside as well.
- A test that passes or fails by a few microseconds tells nothing by its count of
  reruns: `test_link11.py`'s "a log that starts over" failed seven runs of eight and
  passed whenever the call under test was wrapped (another thread's line landed inside
  it). Find the other thread, do not count.

## 2026-11-22, second half: a pane born of a split, a workflow's wire, a merge that went on (pass 16, FB5)

The app (0.1.16) and a pane's birth, seen live in the test window with a probe mod and
then with the pane itself (the ledger: "From Dor: FB5", "Left by split16"):

- **`props()` of a mod pane opened without props is null.** There is no pane id in it,
  and nothing lets a pane set its own props later.
- **A pane born by `pane.split` is not in `panes()` while its `init` runs.** The pane
  focused then is still the one the person was in. Some milliseconds later the new
  pane is listed, and focused.
- **At a hot reload (a file of the mod saved) every copy starts anew and finds itself
  listed already at its `init`.** At the app's start the same is likely and was not
  seen. So "was I listed at my `init`" tells a birth from a leftover.
- **Copies share the module's state.** Two births close together can be counted there.
- **A copy can replace itself**: `run("pane.split", {pane: itself, direction, mod,
  props})` and then `run("pane.close", {pane: itself})`. The new pane has the keyboard;
  no error.
- **The room of a pane that closes goes to the pane before it**, not to the pane that
  was split off it: after split and close the replacement stood a quarter of the tab
  wide. Hence the swap: the two trade places first (`pane.swap {pane, target}`, once),
  then the old one closes, and the new one has its whole room (half and half with the
  pane the person was in).
- So a pane a split key made (`props: {"new": true}`) begins no conversation. It is
  replaced by a pane with a made-up slot and the folder and machine of the pane he was
  in spelled out (`mod/newpane.js`). The first build, of this day, had each copy look
  for "its own" pane among those that appeared after its `init`. That was a rule of
  time and order, and pass 17 broke it three ways. It is gone: the pane is found in the
  layout document now (2026-11-23, below).
- Seen beside it, older: with two native panes in one tab, both boxes look focused
  after a reload. (Of the builds up to the fourteenth install. Since pass 19's mend
  only one copy takes the keyboard; seen live on 2026-11-23 with two panes: the
  keyboard stays in the pane it was in.)

A workflow on the wire, Claude Code 2.1.328's text against the real run of 2.1.330 (the
protocol lens of pass 16 found these sound: "16Q" in the ledger):

- **A run started again by `resumeFromRunId` keeps its run id and gets a new task id.**
  Its end overwrites the run's file (`<session>/workflows/<runId>.json`) and uses the
  same transcript folder. The file names its writer (`taskId`): a reader that finds
  the file by run id alone tells one run's result on the other's row (16Q1).
- The run's file is written once, at the settle, for completed, failed and killed. The
  engine's throw path writes none; a process that died leaves the journal and the
  agents' transcripts only.
- The `<task-notification>` message is not on the stream. Its parts, their order and
  its eight `<usage>` counts are as the pane reads them; its text is cut at 8,000
  letters after escaping, so a cut may end inside an entity.
- The cadence of the lists (the lens names 10 s and 30 s) and `usage` on every line
  hold, as the earlier entry on a workflow's events has them.
- `withholdScriptFromSdkEvents` gives `prompt: ""`; the run's file still holds the
  script.
- The permission request carries the RESOLVED script for a call by `name` or by
  `scriptPath`, and that script is what runs. `args` and `resumeFromRunId` pass
  unchanged; `title` and `description` are ignored by the schema. So a script with
  args is the ordinary shape of every Workflow card (16H1, 16S).
- Stop: `stop_task` reaches the workflow's kill. Started agents go to `error` with
  `endedWithRun: "stopped"`, never-started ones stay `start`; then `task_notification
  {status: "stopped"}` and a passive `<status>killed</status>` notice. No control
  request reaches one agent.
- `task_updated` has a status `paused` (given to an adopted `local_workflow`; Claude
  Code's own list says "· paused"). Whether a headless Claude Code ever adopts a run is
  not known. The pane took a paused task for one that has not ended, and a
  `usage_limit_wait` with no `resets_at` for a wait (16Q2). Both were wrong: corrected
  on 2026-11-23, below.
- A run started by a scheduled trigger puts "[Workflow harness — automated trigger] …"
  before the task's frame in the agent's prompt (16Q3).
- Unread and worth it: the run file's `logs` (the script's `log()` lines, never on the
  wire).

The daemon and the pane:

- **The daemon logs a workflow's list as changed rows.** Every `task_progress` carried
  the whole list, about one per agent's start and one per end: the log grew with the
  square of the agents (60 agents 2.8 MB, 300: 65 MB, 1,000: 688 MB), and the log's
  30 MB bound waits while background work holds. Now the first list of a task goes
  whole and then only the rows that changed, under another key
  (`workflow_progress_delta`); the store lays them over the last whole list. Whole
  again where rows alone would not rebuild it (a row gone, reordered, unnamed). The
  same runs: 0.13 MB, 0.67 MB, 2.23 MB. Seen live: a real run's row moved by five such
  lines, and a reload in the middle showed the row whole. (16P1)
- python's `\w` is Unicode, JavaScript's is ASCII: an id the daemon took, the pane
  refused. One alphabet for both now (`[A-Za-z0-9_.-]` for a run, `[A-Za-z0-9_-]` for
  the others). (16C2)
- A bound on a file's bytes is no bound on the work: 30 MB of small JSON values held
  the daemon's reader thread for 5 s and took 875 MB. The run's file is read up to
  4 MB. (16D2)
- **"Watched" is not "a frame was drawn".** A pane at rest, or under a card, draws no
  frame; a rule that took a recent frame for "the person looks" let Herdr ring over a
  zoomed pane in view. Since a run's clock tells its row alone (no frame of the pane),
  a run made that the ordinary case. The zoom rule asks the app now: the window is
  active and the pane's tab is shown. (16A1)
- **A line above the box goes when its card is answered.** It used to go at the log's
  next word. On a recorded conversation no word follows: the form went at Esc and
  "Fill in the form above first (Esc cancels it)" stayed. Seen only in the app, on a
  recorded form; the tests did not show it.
- **A "no" carries the box's words only where its answer has a place for them.** A
  server's request that is no form (a link to open, a schema with no fields) is
  declined by `{action: 'decline'}`, which has none: the words were taken and lost.
  The table to walk is card kind × door (Esc, the button, Enter in the box). (16R1)

Working:

- **A chained `git merge … ; next` goes on after a conflict.** The next command (a
  commit of the ledger) committed `bridge.py` with the conflict marks in it; the commit
  after it resolved them. Chain with `&&`, or give a merge a command of its own, and
  look at `git status` before the next commit.
- A fixer's own check can be the thing that reports: r16's walk counted "a shell line
  went as a card's words" 17 times before and after its fix. A message that had come
  back stood above the line, so the box was words with no mark. Read what a count
  counts before taking it for a finding.

## 2026-11-23: the layout document names every pane, what "paused" means, a key is for the moment it was pressed (pass 17, FB5 rebuilt)

The app (0.1.16) and a split, seen live in the test window (the ledger: "SEEN LIVE for
17H2 to 17H4", "SEEN LIVE for FB5", "Left by split17"):

- **The machine's layout document names every pane with the props it was made with.**
  `doc.get` of `herdr-app` through the core, as agent.js reads it (`paneAt`): every
  pane's block is there with its id and its props. A pane split with `{"new": true, …}`
  was in it, props and all, 14 ms after the split's command returned (the first look).
  The app's `panes()` says nothing of props, and a copy's own `props()` does not name
  its pane. So the document is the one place that says which panes were made with
  `new`: nothing about a new pane needs guessing by time or by order.
- **The timings of a split.** The copy of a pane made by `pane.split` starts (`init`)
  1 ms after the ask. It is listed in `panes()`, focused, 65 to 85 ms after its `init`
  (software rendering). A held key repeats every 30 to 50 ms, so two births are both
  unlisted at once as a matter of course. Whether the app repeats a bound chord at all
  was not seen.
- **At the app's start** the copy in the shown tab finds itself and every pane (25
  here, a local space) listed at its `init`. A copy in a tab not shown starts only when
  its tab is first shown.
- **The room of a pane that closes goes to the pane before it** (2026-11-22, above):
  it still holds, and the trade of places before the close stays. It is done only
  where the document has the old pane before the new one.
- What the first build got wrong, each found in a model of the app and none seen live:
  births ordered by when the mod's code ran (for a replacement that is when the mod
  ASKED for the split, for a key's copy its `init`: a key between the two inverts the
  order, 17H2); a leftover `new` pane at the app's start taking the focused tab for
  its own and closing a real conversation's pane (17H3, 17R2); three births at
  key-repeat speed counted as one group, of which only the last was told (17H4, 17R3).
  Every mend of those was another rule of time. The fact made them needless.
- The rules now (`mod/newpane.js`): the jobs are the document's blocks of this mod
  with `new` and no `slot`. A job splits a pane off with `{…, slot, cwd, machine,
  from: X}`, waits for a block with `from: X`, trades places once, closes X. Every
  command is given from a fresh document that still shows X as `new`: nothing else can
  be closed. The document is read at a copy's start and every 60 ms while one waits.
  After 2 s without it a copy goes by its tab, or says "This pane has no conversation
  of its own. Close it, or press the key again." where another pane goes by that tab.
  One rule of time is left: in the module's first second a block without a partner
  waits 100 ms for one more document (a split from before a reload may be in flight).
  (Superseded the same day, in the last section: a copy no longer goes by its tab. A
  pane made with `new` never holds a conversation; it says why it could not be replaced
  and is tried again.)
- Seen: one split beside a terminal (half the tab); four splits started at once (five
  panes, five slots, each `from` another newborn, none left `new`); a reload (the same
  five). By tests: a held key over latencies 0 to 500 ms, 2,000 of 2,000 replaced.
  Unseen: `doc.get` with `on:` a remote machine, Dor's own key held down.

Claude Code 2.1.328, from the binary's text (the protocol lens of pass 17: "17Q" in the
ledger). The first two correct what the pane had built on a guess:

- **"paused" is settled, not held.** Only a workflow gets it, and only from the
  terminal: its dialog, or its hand-off to a background session. No control request
  pauses. It comes as `task_updated {status: "paused", end_time}` and nothing else: no
  closing rows, no `task_notification`, later progress dropped. It never goes on: a
  resume is a new Workflow call and a new task, and the run's file is written `status:
  "killed"`. Claude Code's own list leaves it out of running work, calls its
  unfinished agents "interrupted", lets the time stand at `end_time`, and refuses Stop
  ("Task … is not running (status: paused)"). The pane had said: not ended, agents as
  they stood, Stop stays (t16, from the word alone). Now `tasks.js` `taskRuns('paused')`
  is false: the word "paused", no clock, no Stop, agents stopped.
- **`total_paused_ms` has nothing to do with a paused run.** It is written only for an
  in-process teammate: the time its permission asks waited, its status staying
  "running". Claude Code subtracts it; so do the pane's clocks (`taskSince`,
  `taskTook`).
- **`usage_limit_wait` is `{resets_at}` and nothing else, in epoch SECONDS**, on every
  `task_progress` of the wait (one each 60 s). An empty `{}` cannot come. In a hold
  because the login changed, `resets_at` stays, stale: only `summary` tells ("Paused ·
  login changed · continue it from the terminal"). The store had kept `resets_at` and
  read it as yes or no. The row says "resets in 1h 30m" now.
- **A retried agent gets a new id.** Every attempt of a workflow's agent has a new
  `agentId` under the same `index`. At a usage-limit wait its row is replaced whole by
  one with no `agentId`, no `startedAt`, no `attempt`, for up to 24 h. Rows are known
  by `${type}:${index}`, replaced in place, new ones appended; a list is whole or
  absent; agent ids are never used again. A sheet that found its agent by id in the
  current list lost it at a retry (17Q1): it keeps the last answer now, as an "earlier
  try".
- **The Workflow tool's schema is strict**: a key it does not know never reaches a
  permission request. So "an unknown field on a Workflow card" is not a state (17H5 was
  cosmetic).
- Of what reaches a card: only `can_use_tool` and `elicitation`. An elicitation's
  answer is `{action, content?}`, and a `message` in it is dropped. A permission
  deny's `message` is required.

The pane:

- **An Enter is for the box as it was when it was pressed.** An Enter pressed during a
  paste waited for the paste and then read the box ANEW. A read the app dropped ends
  at its 12 s deadline; whatever the box held then went, a "!" line he was still
  typing among it (17R1). Pass 16 had tied the CARD to the moment of the press and not
  the text. Now the press remembers the box (`pressedOn`), waits 1.5 s at most
  (`ENTER_WAITS`), and where the box is no longer that box plus the paste it sends
  nothing and says so (`notSent`). The general rule: where a key acts later than it
  was pressed, compare with the press, or do nothing and say it.
- **One answer for two doors.** What a "no" takes from the box and what Enter there
  gives the card were asked two ways: "/model opus" ran by Enter and went to Claude as
  the words of a "no" by Esc. Both ask commands.js `cardTakes` now (17H1).
- **A line above the box asks its own reason.** Such a line went in six ways (the next
  turn, a `stays` that somebody had to ask, equal text, an explicit null, …), and three
  findings in a row were lines that outlived their card or file. Now every reading of
  the line asks its `stays` (main.js `lineNow`): "nobody asked" cannot happen. A test
  had hidden one by setting the line to null by hand.
- **Whose words a card shows.** Claude's `description` of a call was drawn like the
  pane's own notes under it; nothing but the place told them apart. It is one line
  after "Claude:" now (17S4). Still drawn like the pane's own "Path:" line:
  `decision_reason`.

The daemon:

- **A plain `open` on a path inside a project folder can hang for ever on a pipe.**
  `.git` (or a parent's), a worktree's `commondir` and `gitdir`: the look at a
  folder's trust read them with `open`, before any trust question: `state=starting`
  and a silent pane (17S1). The same for a conversation's file and the prompts'
  history. They go through `opened_read(…, linked=True)` now, which opens only a plain
  file. Left plain: `watch_file`'s open (reached only where the size exceeds the
  offset; a pipe's size is 0 on Linux, macOS unverified).
- **A sleep under way is slept out.** The watcher of the session's file napped 1 s; a
  shorter nap chosen after the news did not shorten the nap already begun, so the line
  of a workflow's end landed 0.13 to 0.98 s late. The test's naps were all 5 ms and
  could not see it. An `Event` the watcher waits on, set at the news: 0.1 s (17D1).
- What to remember of a workflow's lists is bound by rows, not by a count of tasks
  (nine runs at once each found their list forgotten: 17D2). A list over 512 KB goes
  in several lines, never cut in its middle (17B1).
- A fuzz over an agent's file found more than it was sent for: a line of the
  conversation's file with a list for a `uuid`, or a value nested 2,000 deep, raised at
  a resume, and nothing started.

Working:

- A test that waits for nothing depends on timing: a child that "stays no time" had
  ended, and removed its folder, before the test looked (`test_tests12`, once in a
  whole run beside another). It waits for the test's look now.

## 2026-11-23: the status line under the box is removed at Dor's word (FB6)

- What stands above about the status line is of the builds up to the twelfth install. The
  daemon has no `statusline` op and writes no such line. Across an install: a pane of the
  build before asks a new daemon and gets "unknown op", which it drops; a `statusline`
  line in a log of the build before is a line the store does not know, and is passed over.

## 2026-11-23, second half: the app builds its keymap anew, a pane made with `new` holds no conversation, what a reload leaves (pass 18, FB7, FB8)

The app is Herdr 0.1.17 since 2026-11-23 11:03 UTC, on Dor's Mac (it updated itself and
restarted) and in the test app (herdr-core here was 0.1.22 already). Seen live there
unless it says otherwise (the ledger: "The app moved to 0.1.17 under the pass", "18A",
"The thirteenth install", "From Dor: FB8", "The fourteenth install"):

- **The app builds its keymap anew when keys.json changes, and drops what a mod bound.**
  The keymap is one for the whole app. What a mod bound with `cx.bind_keys` is gone
  from that moment, with no word of it: the keys reach nobody, not even as keys going
  down, and `keys()` shows the app's own keys only. The mod bound its four sets (the
  box's, the find bar's, the pane's and the card's, the agent's) once in a run of the
  module.
  - How it was found. Dor: "I think the tab completions stopped working". The session
    had added two rows to his keys.json that afternoon (FB5's split keys), and his
    pane's log had four mode changes within two seconds. Reproduced in the test app:
    the same two rows added to its keys.json, then "/mo" and Tab: nothing; ↑ and Esc:
    nothing; after a save of the mod's files, Tab completes. On his Mac the mod was
    reloaded at once (`touch -h` of the mod's link), which bound the keys again.
  - The fix (`mod/keymap.js`): every set is bound through `bound(cx, name, bind)`. The
    pane's one-second loop asks `keysLooked(cx)`: when the app's `keys()` are others
    than at the last look, every set is bound again. It is asked by a clock because
    `cx.bind_keys` is illegal in a frame; a set bound twice is the same keys for the
    same actions. Seen with the fix: the keys file changed, Tab still completes.
  - So "Keys are read once per run of the app" (2026-11-18, the pane as an agent) no
    longer holds for the mod: the agent's keys are read from the app's keys at every
    such binding (by the code; not tried in the app).
  - Not covered by that fix, found the same evening: the app builds its keymap anew at
    EVERY write of keys.json, also one that changes nothing (a blank added, the same
    bytes written again, a bare `touch`: each seen live in the test app: "/mo" then
    Tab dead after each). What the file says is no sign then, and `keys()` is the same
    before and after. The mend (28dc13d; seen live: Tab completes after each of the three):
    each pane waits for changes in the app's folder (`keysWatched`, the app's
    `watchFolder`) and binds every set again when keys.json is among them, once at
    once and once more a moment later, should the app's turn come second; the look at
    `keys()` stays beside it for a watch that is refused.
  - The lesson is wider than keys: what the app does by itself between two of the
    mod's steps. No test and no lens had the app's side of it.
- **A pane's close does not stall the other copies' calls.** "Lost calls" (2026-11-18)
  said that a pane's long polls can vanish when another copy closes. Pass 18's agent
  lens built on it (18A1): a split key closes its own pane 100 to 250 ms after the
  key, the other panes notice a closed copy only by the count of mod panes falling
  between two one-second ticks, and a split is +1, +1, −1 (133 of 150 missed in its
  model), so each split would stall the others until `stall()` at 24 s. The live look:
  a turn of 35 s writing 150 lines, a split to the right at 5 s and one down at 30 s.
  The first pane's text went on within 2 s of each (line 23, 58, 134, 150) and its end
  rang in time. The guards stay (the deadline, the generation, the watchdog). If a
  stall after a split is ever seen, the fix named is a counter that `newpane.js` bumps
  where a job closed a pane, read by `watchLoop` as `fewer`.
- **A pane's id outlives the app's restart** (the same id before and after, in the test
  app's `sbx-live3`).
- **After a reload, a copy in a tab that is not shown does not start until its tab is
  shown**, as at the app's start. "Every copy starts anew" (2026-11-22) was seen in the
  tab that was shown. What follows, by design: after an install's reload a
  conversation whose tab is not shown has no pane looking at it. If it rests, its
  daemon ends itself after half an hour, by its own rule ("reaped", exit 0), and
  starts again with the same conversation when the tab is shown. Seen on 2026-11-23
  with two of Dor's conversations after the thirteenth install. A resting daemon of
  the pane in front is started again into the new helper at once, with the same
  session id.
- **The app's log at a reload, new in 0.1.17**: "a reload stranded script tasks that
  will never settle (1 a HostModule's async function, 3 cx.timer.after)". These are
  the old copies' waiting calls, as at every reload. It is no error.
- 0.1.17 has `pane.rename` and `pane.resize`, and a pane has a `name`. What it says it
  changed that touches the mod: scripts can name panes; copies of a mod with the same
  props share localStorage (the mod only reads it: `kept.js` `old`); a text field in a
  dialog keeps the keyboard when one comes back to it.
- **Claude Code on the machine is 2.1.330 since 2026-11-22** (Dor's conversations run
  it). The code's comments cite 2.1.328's text; a claim is checked against 2.1.330's
  now.

A pane by a split key: why its fallback was deleted (the ledger: the main session's
reading under "18C", "Left by new18"):

- The choice was split16's: a pane made with `new` that could not be replaced within
  two seconds "goes on by its tab" and begins a conversation in place. From then on the
  mod had to remember, across the module's life and the app's, that a pane whose props
  still say `new` is no pane to replace. No copy is told its own pane, so the memory
  grew with each pass: `r.kept` in the module (split17), the pane's id in the tab's
  record (`stay`, split18), a count of copies against documents (`unknown`), `staysAs`
  and a choice among panes for the agent (a18).
- Six findings of pass 18 came from it (18H1, 18A2, 18A4, 18C1, 18C2, 18C3). The
  plainest: the count never ended. Where he closed the pane before a document named
  it, `unknown: 1` stayed in the tab's record through a reload and the app's restart,
  and the next split key in that tab was taken for the awaited pane: no split asked,
  the tab's old conversation in place of a new one.
- **The choice bought nothing.** The document cannot be read when herdr-core cannot be
  reached, and then no conversation can be started either.
- The rules now (`mod/newpane.js`, 516 lines down to 390; they supersede "The rules
  now" of the section on the layout document, above): a pane made with `new` and no
  slot NEVER holds
  a conversation: no session, no box, no Agent, for as long as it is there. The jobs
  are the document's blocks of this mod with `new` and no slot, as before. A job has
  one state (`found`, `asked`, `failed`, `closing`, `left`). One that failed or was
  left is not final: the next document tries it again (`renew`). After a reload or the
  app's start the module holds nothing and the document says everything. `kept.js` is
  back to what it was; a tab's record written with `stay` or `unknown` is read without
  them.
- When the document is read: at a copy's start; every 60 ms in the copy's first 2 s
  and while a job of its machine is under way and the document can be read; then five
  tries, 4, 8, 16, 32 and 60 s after the copy was made; then the copy's clock is
  cancelled, and nothing reads until another copy made with `new` starts (a later key,
  a reload, the app's start). Counted: 39 reads in a copy's minute, 9 where the core
  never answers.
- What the pane says: nothing for 2 s; then "The new conversation could not be opened
  yet: the app's layout could not be read." (or ": the app refused the split.", ": the
  app made no pane for it.") and under it "Trying again."; after the last try "The new
  conversation could not be opened: …" and under it "This pane has no conversation of
  its own. Close it, or press the key again." The reason is the machine's, not the
  pane's: no copy knows its pane.
- Given up with the choice: in a space whose document can never be read, a split key
  used to give the tab's own conversation in place; now it gives the pane that says
  why (`tab.new` still opens a conversation there; no such space is known). And a pane
  that said a line is blank for 2 s again after a reload.
- From the tests' model of the app, once it had rooms: with a held key and a close
  that takes 80 ms, the room of a pane that closes goes to whatever stands before it
  at that moment, and the rooms end uneven. That is the app's order.

The pane:

- **A paste never turns the Enter into another kind of act.** The fix of 17R1 compared
  the box with the press and refused where a paste had made a shell line; it let a "/"
  line through (18S1). A clipboard someone else filled, pasted into an empty box with
  Enter in the same motion: "/mode bypass" went out as `set_permission_mode
  bypassPermissions`, with no question. Now the kind of the box (words, a "/" line, a
  shell line: commands.js `boxKind`) is compared with the kind at the press, in one
  place for every door that sends (composer.js `asPressed`: Enter, the send button,
  Ctrl+Enter, the scripted send). The act is carried out in the very step that asked:
  with the check in a method of its own and the act behind an `await`, two Enters on
  one wait were both asked before either acted.
- **On Linux none of these states exists.** There a paste is in the box before its key
  returns; only a Mac asks a script for the clipboard. So every state of a paste still
  being read rests on tests and on Dor's keyboard.
- **A search backwards with no lower bound is quadratic.** asks.js `cardRows` looked
  for a blank with `lastIndexOf(' ', end - 1)`: on a line with no blank every row
  walked back to the line's start (500 KB: 432 ms; 1 MB: 1.7 s, inside a frame). The
  rows are kept only once made, so a frame the kit cut kept nothing and every retry
  ended at the same place (18P1). No lens had timed that loop. Its test counts the
  characters looked at; a clock would flake.
- **A see-through hover colour on something that floats.** The theme's hover colour is
  made to lie on a surface. On the Quote pill, which floats over the rows, it replaced
  the pill's own background and the rows showed through (FB7). The hover lies on a
  layer inside the pill now.
- **In a run that waits for the usage limit, each agent joins the wait by itself**
  (Claude Code 2.1.328's text, 18Q1). The wait begins when the first agent's own
  request is refused. Only an agent that joined gets the row with no id; one in a long
  call, or on a model whose limit is not the one hit, keeps its row and works on. The
  pane had said "waiting" of all of them: one guess in place of another, where the
  list holds the fact. Now only a queued row reads "waiting". And `resets_at` is always
  there, stale in a login hold (store.js said it had no time).

The daemon:

- **A file the daemon did not write is read at doors.** One odd line of a conversation's
  file raised out of `replay_history`: `spawn` raised, no Claude Code started, the
  state stayed "starting" (18D1). Now a line that cannot be told costs that message,
  whatever else raises costs a part, and a file that cannot be read costs the history
  shown; never the start. Each is said once, by one of three lines with the
  exception's kind (`unread`). Such a line is of the moment: kept as the daemon's
  other errors are, every start wrote the earlier ones again and its own.
- **`1e999` is JSON's own grammar, and python reads it as infinity.** `NaN` and
  `Infinity` are python's own words. A cost of that kind went into the line of the
  history's end as a word `JSON.parse` passes over: `history_end` never came, and the
  pane stayed at reading the history at every start on that file. The cost is a number
  from 0 to 2^53 now, or none. In other lines such a value still writes a log line
  that is no JSON (that row is missing, nothing said): open.
- A walk over odd files says what it covers only if it counts it: `test_d18.py`'s walk
  reached 10 of the daemon's 33 guards. It reaches 23 now and asserts them by name;
  each of the other ten is named with the test that holds it.

Working:

- **A test that reads the source for a line cannot fail while a comment holds the
  line** (18T20: the worktree's name in argv). Assert what runs.
- **A stand-in that can never answer what the app answers hides a break.** The stub's
  `props()` answered `{}`; the app answers null for a pane made without props. It
  answers null now, and nothing in `mod/` broke on it.
- python keeps the compiled `mod/__pycache__/bridge.*.pyc` by the source's second and
  size: a break of the same length taken out within the second ran on in the "clean"
  run after it. Breaks are written with the compiled copy removed and
  `PYTHONDONTWRITEBYTECODE=1`.
- A count is a guess, state kept to make a choice safe is a cost, and a claim never
  seen live was wrong twice ("paused"; "the app drops every copy's calls when one
  closes"). PLAN.md, "Rules of the loop", has them as pass 19's reviewers are told.

## 2026-11-23, evening: any write of keys.json, a schedule's thirty days, where Enter's line break went, agents that stood still (pass 19, 17A3)

Pass 19 closed at about 20:45 UTC, not clean, every item fixed (the ledger: from "# Pass
19" to "Pass 19 closed"). None of it is on Dor's Mac, which had not answered since about
15:00 UTC when this was written (it answers again since about 09:00 UTC on 2026-11-24).
Seen live means the test app on 0.1.17; the Mac's own states are by tests.

The app:

- **The app builds its keymap anew at ANY write of keys.json** (19H1): a row, a blank
  line, the same bytes written again, a bare `touch`. Each drops what a mod bound, and
  `keys()` reads the same before and after the last three, so no look at the keys can
  see them. `watchFolder(appHome())` reports each such write: each pane waits on it
  (`mod/keymap.js` `keysWatched`) and binds every set again, at once and 1.2 s later.
  Seen live both ways. Not covered: a keymap built anew with no write at all (none is
  known).
- **What `pane.rename` does and does not do** (17A3, seen live). The app's list of
  agents draws "space · tab" and nothing else: a name given to the mod's pane, or to
  the stand-in's pane, changes nothing in it. Once a tab holds two panes the app draws
  a head over each ("my-claude" by default), and a pane's name replaces that word: it
  is the block's `title` in the layout document. So a name cannot tell two native
  panes of a tab apart in the list. By the agent lens' reading, `standin.js`
  `atItsEnd` rebuilds the block and would drop a name at every move.
- **Which pane a copy is, the layout document says** (19A1; `agentabsent.js`
  `ownPanes`). A copy that started took the keyboard when ANY native pane was the
  app's focused one: with two in a tab the last copy to start won, and what he typed
  next went to the other conversation. Now a copy takes it only where the focused
  pane is its own. Seen live: letters typed in the first moments of a split go
  nowhere, not to the old pane's box.
- A split key's pane, beside "The rules now" above (19H2, 19H4): no pane is asked for
  by a document asked for in the module's first second (`LAND_MS`; `LAG_MS` and
  `SETTLED_MS` are gone), so a key just before a reload gives one conversation; a
  pane left over in a tab of another space takes that space's folder and machine.

Claude Code:

- **2.1.330 keeps a recurring schedule 30 days, and names the age per job** (19Q1):
  `recurringMaxAgeMs:2592000000` where 2.1.328 had 604800000, and CronCreate's answer
  carries `maxAgeMs` ("0 = never"); a resume arms the job again by its own. The
  daemon's seven days were true of the build they were read from and false two days
  later: a claim about Claude Code is a claim about one build. Now `schedule_age`:
  `maxAgeMs` where it is a number above 0, else 30 days ("never" too). (The "else"
  was wrong for an answer that names no age, and was corrected the same evening:
  seven days there. The next section, 20Q1.)
- **2.1.330 asks before it loads a skill an MCP server serves** (19B1, 19S2, 19S3): an
  ordinary `can_use_tool` with `tool_kind:"mcp_skill"`. Of Claude Code's two sentences,
  the description (built by `$co`) holds no skill name: the version, the server, and
  "Skill changed." where the files are not the ones allowed. The name stands in
  `NAi`'s sentence ("Load skill "<name>". It can direct Claude to run code. …"),
  whichever field that goes to. So the card's heading holds no text of the server's.
  Read from the binary's text; no such ask was seen.
- Also read from 2.1.330's text (the ledger, "19Q"): a cancelled MCP task is
  `task_updated {status:"killed"}`; new rows in a session's file (`host-row`,
  `hybrid-organization`, `message_pdf_reads`) are skipped by `read_history`;
  `fixtures/workflow.jsonl` was recorded on 2.1.330, not 2.1.328.

The pane:

- **The texts before and after an Enter cannot always say where its line break went;
  the cursor can** (19S1; `mod/input.js` `enterSpan`). Enter over a selection writes
  its break in place of what was selected, and the box was put back with a bare
  cursor: a paste keyed over the selection landed in front of it ("!rm -rf [build]"
  with "dist" pasted ran `rm -rf distbuild`). Three passes had read that function.
  Assumed still: the kit's Enter writes its break over what is selected and leaves
  the cursor behind it (the stub does; to be seen on a Mac).
- **A reviewer's fix is walked before it is taken** (19S4). The lens' fix was "the box
  still begins with the line of the press". It broke `!echo ⌘V x⏎`: a paste at the
  cursor inside his line with words typed behind it, which 17R1's walk has going. The
  rule kept: a "/" line or a shell line goes only where each paste only added, behind
  what he began the line with (`composer.js` `addedTo`).

The daemon:

- **`detach` is no word to end a job** (19D1). Every pane that closes sends it: a tab
  closed, the app quit, every reload. So a daemon that holds a job a "!" line left
  running (`shells_held`) is treated as one with Claude's own background work: a day
  unread, its pane closed or not. A job that left its line's group (`!setsid …`) is
  counted by nothing; one whose output is not attached outlives the daemon.

Working:

- **An agent that waits on a tool call writes nothing and fails nothing.** d19, pane19
  and the security lens each stood still on a call that never answered, from 15:22 to
  15:46 UTC until they were found at 20:11 UTC; stopped and resumed, nothing lost but
  four and a half hours. Now a check runs in the background, every twenty to forty
  minutes, of how long ago each agent last wrote, and the briefs say "one step per
  command".

## 2026-11-23, evening, later: what the field says at an Enter, whose window the meter shows, a schedule's seven days, a held daemon says so (pass 20)

Pass 20 closed at about 22:00 UTC, not clean: no high, four mediums (20S1, 20H2, 20D1,
20B1), lows. Everything was fixed the same evening or declined with its reason; 20A3 is
open (the ledger: from "# Pass 20" to "Pass 20 closed"). None of it is on Dor's Mac,
which had not answered since about 15:00 UTC when this was written. Seen live means the test app on 0.1.17.

The app:

- **For every Enter the field says "change" before "submit", in the same millisecond,
  and it says "change" also where the text is as it was** (20S1; 0.1.17). Enter over a
  selection that is exactly one line break writes a break over a break: the text does
  not move, so `typed` did not move, and `typed[0]`, the text before his LAST edit,
  was taken for the box before the Enter. "!echo x [y] z", Shift+Enter over "y", the
  break selected, Enter: `echo x y z` ran (seen live). Now a change of his that
  leaves the text as it is makes `typed` that text twice (`composer.js` `rewrote`),
  and `unbroken` selects the rewritten break again. Seen live after it: `echo x ⏎ z`
  ran, the word taken out stays out.
  - How it was found: an event log written from the test app's copy of the mod, under
    the app's home. Writing under /tmp from the mod gave nothing.
- **Which machines' documents a copy asks, beside "Which pane a copy is" above** (20A1,
  20A2, 20C2). The app's `panes()` names every native pane with its machine prefix. A
  copy that does not know its tab asks, in order: the machines the app lists a pane
  of the mod on, the machine of the tab in front (a pane just made is in that tab and
  listed some 80 ms later), then Claude's machine, this computer, the others
  (`agent.js` `docsFor`). Before, Claude's machine came first, and with a far link
  hanging no box had the keyboard for 20 s. A name the document gave is taken back
  (`keyboard.js` `unsure`) when the Agent's later read has more than one pane the copy
  can be: a second pane opened with a slot another pane has read the document before
  its own block was in it. While herdr-core says no, the tab's own panes are asked for
  five times in its five seconds (every look asked: 42 processes).
- **Not known, and 20A3 waits for it:** whether a pane made less than 85 ms before a
  hot reload is in `panes()` when its new copy's `init` runs. "A pane from before the
  load is listed at every `init`" (2026-11-22) was seen for panes older than the 65 to
  85 ms the app takes to list one. Until it is seen, `newpane.js` keeps its full
  second after the load (`LAND_MS`).
- For the Mac, seen by the performance lens: the mod's own draft is written under the
  folder the keys' watch looks at (59 writes a minute while he types). Where the
  watch is recursive, every copy's loop wakes about once a second while he types, and
  binds nothing.

Claude Code:

- **haiku in plan mode is answered by `claude-sonnet-5-5`, and the context window is
  then that model's** (20H1; seen in the test slot's own log; "Plan mode on haiku ran
  on Sonnet 5.5", 2026-11-18, is the same fact). The turn's `message.model` says so;
  `init` still says haiku. The new process says `maxTokens` 1,000,000 where the one
  before it said 200,000, with the same count (56,953: 28% of the one, 6% of the
  other), and the pane's model chip says sonnet-5-5 after the turn. Two lenses called the meter wrong
  ("takes a lower count after a restart") from their stand-in; the live log settled
  it. The meter shows what Claude Code says.
- **An answer that names no `maxAgeMs` lives SEVEN days in 2.1.330 too** (20Q1):
  `let{maxAgeMs:s=B}=e`, B 604800000. 2.1.330 always names the age for a recurring
  job, so the default is reached only by an answer 2.1.328 wrote. "30 days when no
  age is named" was the main session's own claim in pass 19, and false: the protocol
  lens corrected it from the binary's text. A job of 2.1.328's was held 30 days where
  Claude Code arms it for 7.
- The rule now (`bridge.py` `schedule_age(said, listed)`; 20Q1, 20D3): no `maxAgeMs` in
  the answer: 7 days (30 for a job first heard of in a CronList, which names none); a
  number above 0: that, 365 days at most (`maxAgeMs` 1e18 held the daemon for ever);
  named and 0 ("never"), `null` or a word: 30 days. "Absent" is the key not being
  there: JavaScript's default applies to an absent value only.
- A skill an MCP server serves, more (20S4 = 20Q2, 20B2, 20B4; from the binary's text,
  no such ask seen): Claude Code finds a skill by its name, its shown name or an
  alias, so the skill that loads (`mcp_skill.name`) need not be the name the call
  asked for; `server_description` is the server's own text; in its sentence it writes
  the version's first 15 characters and "…"; the suggestion is one rule
  `Skill(<name>@sha256:<64 hex>)` to `userSettings`. Such a skill tells Claude its
  words behind another first line than a folder skill's ("This skill is served by MCP
  server "…" at <uri>. …"; `tools.js` `SKILL_SAYS`).
- Also read from 2.1.330's text (the ledger, "20Q"): CronCreate's structured result is
  `{id, humanSchedule, recurring, durable, nextFireAt?, maxAgeMs?, otherOneShots?}`;
  `--resume [value]` takes the next word only if it is no dash-word; the two "new
  error values" are `api_error` values (`named_profile_unusable`,
  `oauth_refresh_store_refused`), the `error` enum is the same 13.

The pane:

- **A reviewer's smallest fix can break what an earlier pass pinned as right.** Pass
  19 met it once (the lens' fix for 19S4 against 17R1's walk, above). Pass 20 turned
  that walk's oracle on purpose (20S3): a file pasted into a "/" line or a shell line
  now stops the Enter, where the walk had the line going ("!cat" went to Claude as
  words, with the file).
- **The box put back is his own undo, not a text put in its place** (20H2).
  `unbroken` counted it as `setText`, and a token the break had touched lost its
  paste ("could not be read", then "is only these words"). `submitText` already
  counted it rightly.
- **A pattern that reads on to the line's end at each ";" costs the square of the
  line** (20B1; `mermaid-layout.js`). And a bound by lines and characters let one line
  of 3,000 statements through as small: it was laid out inside the row's drawing (73
  ms in node, where 27 ms "never drew" in the app). `statements(line)` cuts in one
  pass; `sourceSize` counts a ";" as a line's end and calls a source with a line over
  500 characters large.
- A loop over characters at every key is 2.6 ms at 200 KB (20P2: `input.js`
  `insertedChunk`, by 2,048-character slices now, 0.40 ms). A text written out at
  every frame is paid behind every key typed under it (20P3: a card's reason of
  60,000 hidden characters, 20 ms a frame; kept once per card now).
- A substring is no test of "the sentence holds the version": version "1" was held by
  "(12 files)" (20B4).

The daemon:

- **Once a job counts as work, an install leaves its pane on the older helper, and
  that has to be said** (20D1, a knock-on of 19D1). `ensure` answered `stale: True,
  shells: 1` and no `mod/*.js` read `shells`. Now `holds(meta)` names what would end
  with a daemon, in order: `turn`, `question`, `shells`, `background`, `scheduled`
  (`rests` is `not holds`), `ensure` answers it with every `stale: True` where the
  daemon stays, and the pane says one line for the first of shells, background,
  scheduled, once (`transport.js` `heldNotice`, `main.js` `heldSaid`). Seen live:
  `!sleep 100 &`, the helper's file changed under the pane: not replaced, and the line
  stands over the box. An older daemon says only the number of its shells; this
  build's `meta.jobs` has each job's line.
- **What the daemon's end says ended has ended** (20D2). `end_shells` wrote "ended"
  and sent one SIGTERM: a job that ignores it, or is stopped, ran on under the row.
  Now it waits while something is still there, SHELL_ENDS_S (1 s) at most, and
  SIGKILLs each group still there. Not made to end: a running line whose shell leaves
  at SIGTERM and whose children do not.
- **A daemon ended by SIGKILL leaves its job owned by nobody** (20R2). The next daemon
  on the slot said `shells: 0` and no word of it. Now the slot's state file has the
  line of each job (`meta()` `jobs`), and a start over a state that says a job was
  held, with no end of the daemon's own, says one `error` note: "What `!npm run dev
  &` left running may still be running on Claude's machine, or ended with the helper
  that held it: that helper was ended from outside, and nothing here ends the command
  now." Nothing is signalled at that start.
- **A thread that wakes on a clock for the daemon's whole life** (20P4). The flusher
  woke every 35 ms: 83% of a resting daemon's CPU (2.3 ms a second, 0.39 now). It
  waits on an Event set behind each piece that is queued, then sleeps DELTA_MS and
  writes. The word is taken back BEFORE the queue is taken: the other way round, a
  piece held between the two waited for the next piece. A first piece is now written
  35 ms after it is held (it was 0 to 35).
- What a guard writes to the daemon's terminal goes through `printable` (20S5): each
  control character but a tab and a line's end by its number. An exception's own
  words passed an ESC of a file's raw.

Working:

- **A watcher that exits when an agent's transcript has not been written for fifteen
  minutes** caught the fourth stalled agent (pass 20's rows lens) in twenty minutes.
  The first three cost four and a half hours (the section above).
- **A test that counts how many cases reach a guard is turned at every change beside
  it** (20C5: `test_d18`'s exact counts were turned five times for two guards). It
  holds the guards by name now. What that gives up: a guard that fewer cases reach
  than before, and at least one still, says nothing.
- **A time in a document is not later than the commit that says it** (20W7). "After
  21:00 UTC" stood in a commit of 20:58, "pass 19 closed at 20:50" for a commit of
  20:45. Times are written as "about HH:MM UTC", from `git log --format='%h %ci'`.
- A lens' probe can leave its own folder: the security lens' daemon probe ended a
  process by a pid from `pgrep` (its own `setsid sleep 41`), and a rerun of pass 19's
  probe rewrote a file under `/tmp/p19-sec/`.

## 2026-11-23 to 24, night: Claude Code names the run, a size is what the parse makes, a count mended three times, a held line that is news (pass 21)

Pass 21 closed at about midnight UTC. It ran every lens over pass 20's fixes and was
not clean: no high, seven mediums (21H1, 21B1 = 21S1, 21B2, 21A1 = 21R4, 21A2 = 21R1,
21W1, 21Q1), lows. Everything was fixed the same night (the main session, a21, d21) or
left with its reason; nothing of it is open (the ledger: from "# Pass 21" to "Pass 21
closed"). None of it is on Dor's Mac, which had not answered since about 15:00 UTC on
2026-11-23 when this was written. Seen live means the test app on 0.1.17.

The app:

- **`machines()`'s "unavailable" covers an offline core AND a document the app cannot
  read** (21A1; `ref/herdr.d.ts`: "Loading ends after the first read, including
  failures; unavailable includes offline cores"). So only for a FAR machine does it
  mean "the ask will hang". The order a copy that does not know its tab asks the
  machines in (`agent.js` `docsFor`; it supersedes the order in the section above):
  this computer first where it is among the machines the app names (those it lists a
  pane of the mod on, and the tab in front's), then the other listed ones, the tab in
  front's, Claude's machine, this computer, the rest; a far machine the app calls
  unavailable last, this computer never. a20's order had put a far machine first
  where the app listed it first: with its link hanging, a pane in a tab of THIS
  computer had no keyboard for 20 to 40 s after every save. Not seen: whether the app
  goes on listing the panes of a machine it calls unavailable.
- **While herdr-core says no, the tab's own panes are asked for seven times in five
  seconds, a second apart at most** (21A2; `main.js` `awaitsOwn`, `ownDue`: 0.25,
  0.75, 1.75, 2.75, 3.75, 4.75 s after the first ask). "Five times" and "up to 250 ms
  later" in the section above are out of date: the last of the five came 3.84 s into
  a wait of 5, a core that came back between was never asked, and the tab's pane made
  up a NEW conversation and kept it. A core that comes back later than about 4.8 s is
  still not asked again.
- The panes a copy can be are counted by their ids, not by their blocks (21A3): a
  copy's own block twice in one document is one pane.
- Seen live: the id `pane.split` answers is not the id `pane.close` takes for that
  pane; the focused pane's id from the app's status is.

Claude Code:

- **Claude Code names the RUN on the wire** (21Q1; held against 2.1.330's text):
  `run_id` on a task's system lines, `origin.runId` on the message of its end. A task
  that is taken up again keeps its id and gets a new run id, and the run ids of one
  task sort in the order the runs began. Not every end has both a line and a message:
  an end Claude waited for has the line alone, one whose news began a turn has no
  message. "The system's line comes first, one message an end" was the fifth claim
  about Claude Code or the app that nobody had checked. Real recordings with run ids:
  `fixtures/rows.jsonl` (one task id, two runs, two ends, no message),
  `fixtures/background.jsonl` (a line and, 75 lines later, its message, one run),
  `fixtures/subagent.jsonl` (the line alone).
- A skill's words come in a message Claude Code marks as its own (`isMeta`,
  `isSynthetic`, `sourceToolUseID`; on the wire `source_tool_use_id`): the first words
  alone say nothing, a message of the person's can begin so (21B4, 21Q3). A skill
  without files says no folder, so a Skill call can have no words at all (21Q2).
- Not known: whether Claude Code starts a workflow again under one task id (21T3),
  and whether two Skill calls' results can both come before either's words.

The pane:

- **Three fixes in a row mended a count where the wire names the fact** (21Q1). 20B3,
  21B2 and 21C1 each mended how a task's ends are counted against their messages, and
  each left a case: an agent Claude waited for, continued in the background, drew two
  rows for one end; after two ends without messages a third end's result was dropped.
  Now the store keeps the task's run and which end each run's line was (`run`,
  `runs`); a message that names its run goes with that run's line; the counts stay
  only where no run is named.
- **What a source costs is what its parse makes, not how many lines it has** (21B1;
  `mermaid-layout.js` `sourceSize`). 20B1's bound was by the source: thirteen lines of
  `a&b&…-->c&d&…` under every limit made 47,040 edges, 1.4 s through the real row.
  A flowchart is now parsed, which is cheap, up to 240 nodes and edges: more is
  large, and nothing is laid out; past 5,000 it is no diagram for any caller. And
  20B1's own rule had cost drawn diagrams: every ";" counted in every kind, inside
  entities too, and a long label made a source large (21B3, 21C3: a ";" counts where
  it ends a statement, in a flowchart only; the line-length rule is gone).
- **A line said before the log's start is read is dropped by the log's first line**
  (21H1; `main.js` `heldSaid`). The first line of this Claude Code took the held line
  for one of a Claude Code before it. The live look that confirmed 20D1 had changed
  the helper under a pane already reading, so it never met a pane that starts.
- **A paste takes the place of what was selected AT ITS KEY, while those words still
  stand there** (21H2, 21H3; `composer.js` `land`, `mark.was`). The cursor of the
  moment is another fact: it keeps its words. Before, a word selected for a second
  paste was selected no more, and the second paste went in before it.
- **Advice that is the act just stopped** (21W2). The line for a file pasted into a
  "/" line or a shell line said "press Enter again", and that Enter sent the line to
  Claude as words with the file: what 20S3 had stopped. It has a line of its own
  (`WITH_FILE`), and not where a file was attached at the key already (21C2).
- A line that is news is not drawn as a failure (21W3): the held line is dim, with
  the info sign; every other line of that place is something that failed.
- A turn's end walked every call of the conversation (21P2, old): a start over
  12,000 short turns took 2.4 s, 0.17 s now (`store.js` `state.open`).

The daemon:

- **`stopping` alone no longer silences the next start** (21D1). It is saved when the
  daemon's end begins; the jobs are ended up to 6 s later. A daemon killed in between
  left the job running and said nothing. Now `shells_ended` is written behind
  `end_shells`, and the next start is silent on that word. A file with no such key is
  read by `stopping` as before: it is of the fourteenth install's helper.
- **The slot's file is written where a "!" line begins and where it ends**, and
  `meta.jobs` names a line that still runs (21R2). During a foreground `!sleep 40`
  the file said `shells: 0`: killed, the next start said nothing. Seen live after it:
  `kill -9` under such a line, a message, and the row names the line.
- **`signal_group` answers whether the signal was delivered, and the rows are written
  behind the signals** (21D2). The "ended" row was written first and every error was
  swallowed: a job of another user's ran on under a row that said it ended. Such a
  job is not waited for and has a row of its own (`left_stayed`). Not seen live.
- **A row of the daemon's names the person's line through `fenced`** (21S3): 200
  characters, a line's end as "⏎", hidden characters by number, a fence of more
  backticks than the line has. The pane draws a one-line row as plain text and a row
  with a line break as markdown, so a line break in his line made the whole row
  markdown. `HIDDEN` in `bridge.py` is a copy of `format.js`'s table; `test_d21`
  holds the two together.
- **An `ensure` answer that says nothing of the build changes nothing in the pane**
  (21D3: `silent`, `frozen`, `starting` read as "this build's" and took the clock's
  asking away). While something that is no turn holds the older helper the pane asks
  once a minute (21R5; the asks had grown to fifteen minutes apart): about 60 ms of
  CPU a minute for each held pane. Seen live: the job ended, the daemon was replaced 20 to 30 s later.
- For the build installed then: the fourteenth install's helper counts only "!" lines
  that still run, so the fifteenth install (made on 2026-11-24 at 12:10 UTC) replaced
  such daemons and ended what a `!… &` had left under them, with no word.

Working:

- **Seven of pass 21's findings were regressions of pass 20's own fixes** (21B1, 21B3,
  21B2, 21B4, 21A1, 21A2, 21H1), and two more were regressions of pass 21's fixes,
  found later the same night (21C1 of 21B2's, 21C3 of 21B3's). Fixes made after a
  lens reported are seen by no reviewer of that lens until the next pass.
- **Three fixes in a row mended a count, and the lens that knew the fact ran last**
  (21Q1). 20B3, 21B2 and 21C1 were each written without asking what Claude Code
  itself says of an end. The fact is in the binary's text and in the repo's own
  recordings; the protocol lens found it, and it should have run first.
- **A mutant that lives is a finding of its own kind.** The tests lens ran with
  mutants for the first time since pass 18, in two halves. The JS: 77 mutants over
  the JS fixes of passes 19 to 21, 72 killed, 5 lived (21T1 to 21T3). The daemon and
  the pane's held line: 56 mutants, 50 killed, 6 lived (21T6 to 21T10). Each of the
  eleven was a branch a person can reach, one was a real fault (21T3), and all are
  pinned. And a test that sets the gate's own flag pins the gate, not the defect
  (21T4 = 21T10: 21H1's test now goes through the pane's real read loop).
- **A document that tells him to run a script says what the script takes** (21W1).
  `tools/install.sh` packs `mod/` as the folder stands, not the last commit.
- **A tool call that never answers, seven times in one day.** Four agents stood still
  before pass 21: three for four and a half hours, the fourth for twenty minutes (the
  two sections above). In pass 21 three more did (d21 among them), and the watcher
  that exits when an agent's transcript has not been written for fifteen minutes
  caught them at fifteen minutes. Pass 22's brief says "one step per command".

## 2026-11-24, night and early morning: a loop ends by a count of its own, a line costs its pieces, who makes the change says the change, an undo arrives selected, the ground and not the diff (passes 22 and 23)

Hours are UTC, read from the commits (`TZ=UTC git log --format='%h %cd' --date=iso-local`). Pass 22
began at 00:02 (9f3c47d; its brief f195d74 at 23:59 the evening before) and closed at
about 02:00 by the ledger (its last fixes, f63d8eb, at 01:50). It ran every lens over
pass 21's fixes and was not clean: THREE HIGH (22S1, 22P1, 22P2, all in diagram code
nobody had changed since it was written), mediums 22H1, 22Q1 = 22B5, 22B1, 22T1, 22W1,
lows. Fixed the same night by the main session (84320c1 at 00:18, 1669956 at 00:27,
8f6b5fa at 00:29, e411047 at 00:34, 099d38d at 00:51, 9abdb48 at 00:55, ba05282 at
00:59, f63d8eb at 01:50) and one fixer, d22 (44668c1, 11b74bb, 55433ab, 5866a07;
merged at 01:08, d843490). Pass 23 began at 01:20 (its brief, 7e1ae94; the ledger's
entry 3d02638 at 01:23), before pass 22's last lens was back, and closed at about
06:20 by the ledger (its entry 39badf1 at 06:25; the last change of the code, dd09641,
at 06:19). It was not clean. Its first wave found one high (23P1), one high by
the definition with a narrow reach (23R1), mediums and lows; fixed by the main session
(2487a1d at 01:41) and three fixers: card23 (a7d1266 at 01:53 to 5e34ab4 at 02:13;
merged at 02:21, ebf904a), draw23 (8827ac5 at 02:07 to 69801b6 at 02:18; merged at
02:31, 41070c0), box23 (2dd7f86 at 02:17 to 1e24415 at 03:17; merged at 03:24,
1ccb696). Its second wave: the daemon lens (the ledger's entry 40e11a3 at 02:50), the
daemon half of the tests lens (88038a8 at 03:09), the thermo lens (bd7da5d at 03:49),
the words lens (fb4e218 at 04:10) and the JS half of the tests lens (6139b7a at
04:30), which found the pass's third finding at the weight of a high (23T1). Fixed by
four fixers: d23 (b10c054 at 03:00 to 550d181 at 03:49; merged at 04:01, 3f8bea8), c23
(7a72056 at 03:54 to 9fd2614 at 04:09; merged at 04:36, 8f6fa46), w23 (a7f51fc at
04:45 to 0518c5f at 05:28; merged at 05:36, 73b6fdf), box23b (3b383a9 at 04:43 to
ba9dd20 at 05:57; merged at 06:05, 6e9dd86), and by the main session (dc728e0 at
06:11, dd09641 at 06:19). Pass 24 began at about 06:30 (the hour is the main
session's; the ledger's heading for it came with 39badf1 at 06:25, and its lenses
looked at that commit): its first wave's eight
reports came into the ledger between 06:36 (605bfb7) and 06:50 (92811a1), after the
commit this section was written at (b243a7f); the next section has them. None of this
is on Dor's Mac, which did not answer from
about 15:00 on 2026-11-23 to about 09:00 on 2026-11-24. Seen live means the test app
on 0.1.17.

The app and its kit:

- **What a frame can take, counted for the first time on long lines** (23P1). A frame
  can take about 12,000 kit calls (`rowparts.js`'s own notes); six heavy rows were a
  frame of 37,000, which the kit cut short (`transcript.js`). A frame that is ended from outside leaves the
  app's own line, "This view could not be re-rendered", over the pane. Real code is
  3.9 pieces of colour a line at the median over this repository's 2,500 pages of 28
  lines, 13 at the most; a `.jsonl` page is 60 to 110 a line.
- **The colourer reads letter by letter**: 1 to 2.5 ms for 1,000 characters; a line of
  500 KB took 400 to 580 ms with nothing drawn yet (draw23's measure).
- Seen live (b227376 at 02:37; main at 41070c0): a Write of ONE line of 11,893
  characters and the Read of it, unfolded: both rows draw, the line plain and wrapped,
  the pane goes on, `errors` `[]`.
- Seen live (368b6d9 at 01:18; main at d843490): `!sleep 300`, then /exit: the line's
  row with "(no output)" and "exit -15", under it in red "`!sleep 300` ran, but Claude
  was not told: Claude Code is not running", then the asleep line; the slot's file
  `shells: 0`, `shells_ended: true`, no `.tmp` left, no `sleep` running.
- **One undo of a select-all and Backspace puts the text back in one step, and
  SELECTED WHOLE** (seen live, 45b8678 at 03:29; box23 had asked): the selection
  comes back, not a bare cursor, and a letter typed next replaces it all. A second
  undo takes off one typed letter: a letter is an undo step of its own.
  ctrl+shift+z did not redo. 23H8's premise (one change) holds. The tests' stand-in
  did not undo so (it left a bare cursor in three guessed places: 23T3); it selects
  what a change took now, where that is more than one character.
- **What the field's undo brings back arrives SELECTED, from however far back** (seen
  live, the ledger's entry in dd09641 at 06:19; box23b had asked; four facts). "abc"
  selected out of "abc def ghi", Backspace, undo: "abc" is back and selected. "ghi"
  selected, "Q" typed over it, ONE undo: "ghi" is back in place of the "Q", selected
  (a key over a selection is one undo step). All deleted, "x" typed, undo: the box is
  empty (the letter went); a second undo: the whole text is back in one change,
  selected whole. The pane builds on it (`cameSelected`, below). NOT seen: that a
  paste leaves a bare cursor behind it: no paste was made in the test app on this
  machine (`xclip` would set Dor's own clipboard).
- Seen live (88b2528 at 04:20; main at 3f8bea8): `!sh -c 'trap "" TERM; sleep 300';
  echo over`, then /exit: 8 s later the shell and the `sleep` that is deaf to TERM are
  both gone; the slot's file `alive: false`, `state: stopped`, `shells: 0`,
  `shells_ended: true`; the rows "exit -15", then "`!sh -c …` ran, but Claude was not
  told: Claude Code is not running", then the asleep line (23T20).
- Seen live (6437b4e at 05:40; main at 73b6fdf): `/status` on a healthy pane is the
  sheet as before, with no "Faults" section.
- Not known, each a question for a Mac (the ledger, "Left by box23", item 10, "Left by
  box23b", item 8, and "Left by draw23"): whether the kit says "change" before
  "submit" for a held Enter's repeats (23H3's fix rests on it; it is the order the
  code's comment has as seen); where the cursor stands after ⌘Z of one typed letter;
  whether a paste leaves a bare cursor; what the kit does with `.w(NaN)`; how long it
  takes to lay out one text of 500 KB. Not known of the app: whether `fonts()` ever
  throws or lists none (only the tests' stand-in did; a list of no fonts is asked
  again after a minute now: `ui.js`, 23C7).

Claude Code (2.1.330; each read in the binary's text and not seen live, but the first):

- **A "/" name Claude Code does not know is answered, not run** (seen live, the
  ledger's entry in dd09641 at 06:19): the pane sent "/cl", and Claude Code answered
  "The slash command /cl is not available in this session. Available slash commands
  include: …"; the session id was the same before and after. So a half-typed name can
  go to Claude Code as the words it is (23T1). Not seen: its answer to other unknown
  names.

- **A `<task-notification>` with a task id and NO `<status>` is a word of a task that
  goes on**, not an end (22B1): a command in the background that "appears to be
  waiting for interactive input". The builder of a notification has 59 callers: 15
  with an id and no status, all notes and no end but one (a hand-back pointer of
  nested agents repeats an end's sentence).
- **A bare `api_retry` every 30 s is an AGENT's request waiting for a usage limit**
  (23B1). The main thread's retry begins with its own `api_error`.
- **At a resume, the end of background work the dead process left is told by a line
  and a message that BOTH name no run** (23Q1): run ids live in memory. Not "several
  unnamed runs": named runs followed by one unnamed end.
- Run ids are of one length (a base-36 time padded to nine, a dash, eight hex): plain
  string comparison orders them (22Q). A workflow's lines carry `run_id`, another id
  than `workflow_run`.
- 2.1.330 DOES write `is_meta` on the wire (23Q; pass 21 had said nobody does). Of its
  79 `system` subtypes all are handled but 21, none of those sent to a local `-p` host
  as far as traced. One name the code reads is dead: `input.bash_id` in `tools.js`.
- Not known: whether /exit ends a schedule Claude Code keeps on disk (the held line's
  last sentence says it does); whether a workflow's task id starts again.

The pane:

- **A loop whose bound comes from content ends by a count of its own** (22S1, 22P1;
  `mermaid-scenes.js` `timeTicks`, `mermaid-layout.js` `layoutXY`). A gantt task of
  99,000,000 days (a date past what a Date holds compares false with everything), a
  duration of 400 digits (a step of Infinity), an axis from 1e16 to 1e16 + 4 (a step
  of 1 does not move 1e16): the row's drawing never returned, node ran out of memory
  within 8 s, and again at every start of that conversation. The first fix asked
  whether the FIRST mark moves; an axis across a power of two stops moving at a later
  mark (9007199254740990 to 9007199254740994; 1,822 of 82,926 ranges around powers
  of two). Now each mark is made by its number (`lo + i * step`, 102 at most), every
  tick loop ends at 64 marks, and what has no sound step is no chart.
- **A pattern whose parts may take the same blanks is n⁴** (22P2; `parseSequence`):
  `A->>` and 250 blanks and `B` took 3.8 s. No two parts of the pattern share the
  blanks now. Held against the old pattern over 2,000,000 random lines (116,091
  messages), none read differently (draw23 did the check again: the first generator
  was unsound, see "Working").
- **What a line of code costs is its pieces, not one sum a line** (23P1;
  `rowparts.js` `CAPS.piece`, `linePieces`, `overLines`, `colourChars`;
  `transcript.js` `Budget`). A coloured line was charged 45 to 60 calls whatever it
  held: a Write of a `.json` with one 30 KB line was 42,733 calls. Now a line's charge
  pays 35 calls of its pieces, the rest is paid from the row's budget, all or nothing,
  3,000 calls a block at most, and a block that is not paid draws its lines plain. A
  cap per block alone bounds no row (fifty blocks of one long line each). The bound,
  stated in the test: a row's first drawing is at most 6,500 calls, any drawing of it
  12,500. Before and after for one 30 KB line: Write 42,733 to 127, Edit of a
  `.min.js` 77,537 to 165.
- **Who makes the change says the change** (23H2; `composer.js` `changed(cx, { said
  })`, `marksBy`, `setText`'s `e`). The pane read from the two texts a splice it had
  made itself, and a paste that begins as the text at its place does was folded short
  by what the two share: an empty box, ⌘V of a log that begins "!", "!" typed before
  the read answered: the box was a shell line, and "press Enter again" ran the log.
  23H10 is the same rule at the last door (`pressedOn`, `addedTo`): "!ls", a paste
  right behind the "!" of words that begin with "l", Enter in the same motion, ran
  `lx -la; rm -rf ~; ls`. A person's own edit is still read from the two texts and
  the cursor: there the texts are all there is.
- **What the marks remember of a text** (23H1, 23H4 to 23H9, then 23C2; `boxmarks.js`
  `spans`, `older`, `remember`, `moved`, `unwritten`). `spans` is a chain of texts,
  not the first alone: box23 made it the last eight an edit took the place of;
  box23b made it the text before EVERY edit that goes across the marks, sixty-four of
  them (thirty-two edits back and the way forward again), always asked, and the short
  way of reading a change is taken only where nothing is remembered. "The same text
  has the same places" is one rule now, and `undone`, `into` and composer's `same`
  are gone. (The thermo lens' own build of that rule remembered a text only where the
  text after the edit was new: two pastes keyed into the empty box, the first lands,
  Backspace, undo: "distx" for "xdist", 2 walks of 8,000.) A bare cursor's place is
  remembered too; a place inside what an edit took is at the edit's start.
- **What an undo brings back is not folded as a new paste** (23H8, 23T2, then the
  main session's dd09641; `composer.js` `limbo`, `typed`, `cameSelected`). 23H8:
  twelve lines and a pasted log, ⌘A, Backspace, ⌘Z, and Claude got the token's words
  for the log, with no paste under way at all. 23T2: fourteen lines typed by hand,
  deleted and undone, stood in the box as one token: sent whole, and no longer his to
  read. The rule in two steps: no fold where the box's text is the text before his
  last change again; and, for an undo from further back, no fold of a long text that
  ARRIVES SELECTED (the text around the selection is the text before, around what the
  change took): the app's undo puts a text back selected, by the live facts above.
  The walk's oracle forgives a folded undo only where the stand-in leaves a bare
  cursor.
- **Enter takes a "/" list's pick only where the list is drawn** (23T1; `composer.js`
  `submitText`, `slash`, `plain`, `opens`). Enter read the box without the blanks at
  its end, so "/cl " was a name still being typed and Enter took the first match of a
  list nobody saw: /clear. Old code; box23 had left it "for the main session" naming
  /background alone, and its walk's oracle fell back to the same reading, so the
  flag never fired. Now `slash` (the function `menu` draws by) is asked of the box as
  he pressed Enter on it: with a blank or a line break behind the name the line goes
  as it is, a command where the name is whole, else to Claude Code. The cost,
  declared: "/mo " and Enter no longer completes (Tab does).
- **A note is markup only where its words are Claude Code's, Claude's or the
  daemon's** (22S4, then 23S1 = 23B3; `rowparts.js` `plainNotice`, `MARKED`). Naming
  the plain kinds one by one left out a hook's name and output, a failed plugin
  install and a note with no plugin named; the rule is said the other way round. A
  plain note's cut at forty lines is said (23B2), since 23W7 as every cut is, by
  `format.js` `notShown`, with the count grouped: "… 99,960 more lines are not shown".
- **A task's runs are told by their names alone** (22Q1, 22C3; `store.js` `laterRun`,
  `runs`). A run is learned from a message too (a conversation read back has the
  messages alone), and the count rules three passes had mended are deleted. Declared:
  where no run is named a message is the task's one end.
- **A boundary around each part of a frame that is no row** (23R2; `main.js` `part`,
  `faults`). The store has a `try` for each line and drawing had one for each row;
  cards, the lists, the heading and the box had none. A card that could not be drawn
  takes no yes by any door (`asks.js` `drew`, `blind`); Esc is its no, in the word of
  the kind of card (`askwords.js` `escVerb`: it denies a permission, keeps planning,
  skips a question, cancels a server's form, declines a server's other request, by
  what Esc SENDS for each). The lines
  that say a fault name the kind of line or row and the kind of fault (23R4;
  `store.js` `lineKind`, `faultSays`, `plainWord`; for a part, `drawSays`: "what it
  shows has a shape my-claude does not know"), and the JS message is kept for
  whoever debugs (the status sheet's "Not understood").
- **The pane's faults have one writer and a reader** (23C7 d; `store.js` `faultNoted`,
  `FAULTS_MOST`, `FAULT_LISTED`; `sheets.js` `faultFacts`, `factRows`' third value).
  Three sites noted a fault and disagreed (a row kept its last fault and said "1" for
  ever, a part had no cap, an agent noted nothing), and nothing read the note. Now the
  first fault of a name is kept with its trace, every one is counted, forty names at
  most; `/status` lists them in a "Faults" section where there is any, a click copies
  one with its trace, and every "… could not be drawn …" line ends "/status lists the
  fault." A part's count is frames, not events.
- **What keeps a conversation from being read has three causes, and only one is the
  link** (23W2; `transport.js` `Session.away`, `onFault`, `unshaped`, `unexpected`;
  `states.js` `awaySays`). A fault of the pane's own under the reading drew "Not
  connected: … It tries again.. Trying again; …", with the link fine. `away` is
  `link`, `answer` (the far side answered, and not with what a read is answered
  with) or `own` (a TypeError, RangeError or ReferenceError of the pane's code); the
  two sentences are made in one place, the retry is said once. Left: the header's dot
  and `/status`' "Link" still say "offline" for all three (`STANDS`).
- **One rule for what a card does not draw of a form** (23C1; `askwords.js`
  `form.more`, `elicitUnshown`, `UNSHOWN_SAYS`): fields over the forty AND choices
  over the two hundred. The cap on choices was one sum over the form while "can only
  be declined" asked about fields alone: a needed list after a 200-choice list drew
  no choice, and Send answered "… is needed" for ever. A form with any part not drawn
  sends nothing; a single list of 201 choices too (the cost, taken on purpose).
  /terminal under such a form moves the conversation and answers the form nothing
  (run in the stubs, 23W3): the request is gone with the Claude Code that asked.
- **One wording for each pair on screen** (23W8, 23W1, 23W3, 23W7; some forty
  sentences). Esc by the kind of card (`escVerb`); a cut by `format.js` `notShown`
  ("⋯ 2,655 characters are not shown ⋯", "… (800 more characters are not shown)");
  "answered something unexpected" for the helper, the log reader and herdr-core
  (`transport.js` `unexpected`, `NO_PLACE`); "No earlier conversation in this folder."
  for /continue and /resume (`sheet.js` `NO_EARLIER`); "one of Claude Code's lines
  (assistant)" for a line that cannot be read, whose: Claude Code's, the pane's own,
  the pane's helper's, the conversation file's; "press Enter again" in every line
  that asks for a second Enter; and "a shell command" in every line, which is the
  help's name for what "!" starts (the documents' prose still says "shell line" and
  ""!" line": the words lens asked which is the project's word, and the main session
  answered for the screen only). The line over a token with no paste ends "… or press
  Enter again to go on with these words in its place": it had said "to send the
  words as they stand" over a "!" line, which that Enter ran.
- A mermaid label's second quote differs by kind (23C7 a; `mermaid-layout.js` `clean`,
  `decoded`): backticks in a flowchart (a markdown text), single quotes in a kanban's
  values. One `clean` for every kind now; entities ("#35;", "&amp;") are decoded in a
  pie's slices and a git graph's ids too; a class's members stay as written.
- **A line of the log is bounded at 1 MB by cutting its LISTS and strings, not its
  records** (23R1; `bridge.py` `LINE_MOST`), so a form of 10,000 fields arrives
  whole: the card bounds it (`askwords.js` `FORM`: forty fields, 200 choices;
  `formOf`, once for a request). A form with more fields is listed and can only be
  declined: fields he could type into and never send would be a lie.
- **The reader says "nothing" only after its wait, except the first read of a log
  that is not a new daemon's** (23R5): that read is asked to wait for nothing, so over
  an empty log the loop asked again at once, a process on Claude's machine each time.
  `transport.js` `breathe`: three such reads in a row are free, each one after them
  waits out 500 ms.
- A line said after the log's FIRST piece is dropped by a later piece (22H1; the held
  line waits while `session.behind`). The live look of pass 21 had a short log.
- A layout that holds NaN or an infinity is no layout (23P3; `mermaid-layout.js`
  `sound`, one walk when it is made): 931 of 2,000 fuzzed quadrants held one.

The daemon:

- **A daemon's end waits for the "!" lines whose shells it ended to write their rows'
  ends** (22D1; `lines_say`, `SHELL_SAYS_S`: 1.3 s for all of them together). The
  main thread said `bridge_exit` as soon as the shell was dead, and the line's own
  thread had not written `bash_done`: the row read "The pane's helper stopped before
  this command ended", and an empty `meta.json.<pid>.<thread>.tmp` stayed in the
  slot. Not `join` on each thread: the asking thread and one not begun raise there.
  What loses the row is the KIND of line, not the machine's odds (22T7): one that
  ignores TERM lost it 3 of 3 before the fix, one that heeds it 0 of 4.
- **A group that refuses a signal is looked at once more 20 ms later** (22D3;
  `group_refuses`, `SHELL_DEAF_S`): gone by then it has ended, signalable by then it
  is made to end, still refusing it is another user's. The premise is NOT checked: on
  this Linux a group whose only member has ended and is not collected takes the
  signal (`/tmp/mc-d22/zombie.py`); that macOS answers EPERM there is the lens'
  memory.
- While something holds the older helper the pane's clock asks through a turn and
  under a card too (22D2; `transport.js` `renew`); the far side replaces nothing
  under a turn (pinned with a real daemon).
- **On Linux the daemon must collect a line's dead before it asks whether its group
  is there** (23T20; `end_shells`, `lives`, `collected`). `end_shells` waited for and
  killed a running "!" line only while its SHELL lived, so a job in its group that
  ignores TERM ran on under a row that said "exit -15". The lens' one-line fix (`or
  group_there(pid)`) was wrong alone: the daemon is handed what its lines' shells
  leave behind, and until somebody collects them the dead are "there"
  (`killpg(group, 0)` succeeded for 1.5 s over a shell and two children that had all
  died at the word: `/tmp/mc-d23/zombie.py`), so every end under `!make` waited its
  whole second. `collected` takes what has ended in the group first
  (`waitpid(-group, WNOHANG)`), then asks. Seen live, above.
- **A "!" line's start and the end's lists are one step under one lock** (23D1;
  `shell_starts`, `not_run`, `apart`'s `begin`). Nothing asked `stopping` between a
  line's answer and its shell's start: a stop within a millisecond started the shell
  behind the end's list, and the command ran on unsaid (2 of 8 with no forcing). Not
  `left_lock`, which the main loop takes every second: a start that does not come
  back (the folder of a mount that is gone) would have stopped every end of the
  daemon. A line the end overtook is not run, has no `bash` row, and says "`!x` was
  not run: this conversation is being put to sleep: send that again" (`not_run`, the
  one writer of that sentence).
- **An end of Claude Code is said once, by the reader or by the loop** (23D2;
  `claude_over`, `end_unsaid`). The end was learned only at its stdout's end; where
  something else holds that pipe, the state stayed `running`. The main loop's second
  now says the end of a Claude Code that is over, whose reader still lives and has
  taken no line for `LAST_WORDS_S`. No holder is known in 2.1.330 (a wrapper under
  `MY_CLAUDE_BIN` is the one known way).
- **The reader asks a line's HEAD for what kind of line it is** (23D3; `tail.py`
  `HEAD`, `PIECE`, `COUNT`, `INIT`): a tool call's input that held the object
  `{"type":"stream_event"}` was left out of a snapshot and of `--past` and was there
  in a live read. All recorded logs read as before (800 readings, the same bytes).
- A daemon's end waits for a line's thread until it is OVER, its closing save too
  (550d181; `lines_met`): `lines_say` asked for the threads still counted, and a
  line's thread leaves that count before its closing `save()`: d22's own pin said so
  at load 17.
- The python suite's own limit is 900 s (467235e at 04:19): beside the reviewers'
  mutant runs the suite took 531 s and was ended at 480 with no test red.

Working:

- **The ground, not the diff** (`tools/reviews/pass23.md`). Every lens of passes 12 to
  21 looked at what the last pass had changed, and pass 22's three highs stood in
  code nobody had changed. Two reviewers found them by walking one CLASS of fault
  over all of `mod/` by program (361 pattern literals, 192 diagram sources, each in a
  process of its own). Pass 23 did so in every lens: its first wave found a high in
  everyday content (one long line in a Write), and its tests lens found old faults in
  both halves (23T20 in the daemon's end, by mutants over the whole file and not the
  last fixes alone; 23T1 in the box, by reading what the walk's oracle forgives).
- **A fix of a "never ends" that guards the first step** (22P1 in 22S1's fix, half an
  hour apart: 8f6b5fa at 00:29, ba05282 at 00:59). Ask of each such fix what input
  passes the guard and still does not end; bound every iteration by a count.
- **A test that patches the thing it pins** (22T7): every test of 22D1 set the wait's
  length or held the line's thread at a gate; with the real constant at 0 all 26
  passed and the fix was gone.
- **A lens' random walk kept as a test** (box23; `test/box23-walk.test.mjs`,
  `test/stubs/box23-walk.mjs`): 44 kinds of act on the Mac stand-in, an oracle after
  every act and send, each failure shrunk and written out in the assertion. After
  the lens' three findings were fixed, 25 of the fresh walks had a flag (119,000 were
  walked before the last fix): 10 were faults (23H4 to 23H9), 15 the oracle's own. Walks of 60 acts found what 30 did not
  (23H8, 23H9); 23H10 was found by reading, and no walk drew it. It is to be run with
  any change to the box (`BOX23_SEEDS=5000` walks fresh seeds).
- **A random generator for a differential check must step in whole numbers** (draw23).
  `seed * 1103515245` in a double loses its low bits: the generator of pass 22's
  check of the sequence pattern drew 15 of its 28 pieces and never a "+", a "-->>" or
  a tab. Done again with a sound one (mulberry32): the pattern's change stands.
- **A reviewer's fix is judged before it is taken**, three times this night: d22 (not
  `join` on each thread), card23 (a form too large is listed, not drawn to forty),
  draw23 (the pieces are charged to the row, and the colourer is bounded too: a cap
  per block left it reading 500 KB).
- **A rule a fixer proposes is built and walked before it is taken** (23C3). box23
  left one sentence for a pass of its own: a paste lands by the box of its key and
  the box now, not by the way between. The thermo lens built it directly: 50 and 16
  flags in the walk, 17 box tests red. Two texts cannot tell a character he deleted
  from the same character typed elsewhere later; the edit-by-edit ride with a memory
  keyed by the text is the right shape, and the deletion to make within it is 23C2
  (remember at every edit that goes across the marks; `undone` goes whole). box23b
  made it, and found the lens' own build of it short by one case (above, "What the
  marks remember").
- In a python test, wait for the stand-in's REQUEST, not for the stand-in (11b74bb):
  `until(lambda: d.started)` and then `answer_to(…, "initialize")` raced the daemon's
  own first request, 1 run of 30.
- **"Also in the installed build" is checked by running** (docs23, for MORNING's first
  screen): `git archive 234e0e5 mod` beside today's `test/`, and the tests of 22S4,
  22B1, 23B1, 23P1, 23H8, 23H10 and 19S1 fail there by their assertions (a Write of
  one 8 KB line: 11,485 calls; "!ls" ran `lx -la; rm -rf ~; ls`); the three chart
  sources of pass 22, each in a process under `timeout 12`: the gantt ran out of
  memory, the xy chart did not return, 250 blanks took 3.1 s. A test that fails
  there for a name it imports says nothing (23S1's `plainNotice`).
  The same for pass 23's second wave (docs24): `test/box23b-t1` is 11 of 15 red there
  ("/cl ", "/r " and "/n " with a blank and Enter ran `clear`, "/e " and "/q " `exit`,
  "/b " `background`, "/mo " `mode`) and `test/box23b-t2` 6 of 9 (fourteen typed
  lines, deleted and undone, stood as "[Pasted text #1 +14 lines]"); `test_d23`'s
  tests of 23T20 fail there at their setup (the slot's file has no `shells` there)
  and say nothing: that claim is read from the installed `end_shells`, which sends
  one SIGTERM to a running line's group and nothing more.
- **A walk with an oracle wherever a lens has a state machine** (pass 24's rule,
  `tools/reviews/pass24.md`). The box's lens found three faults by hand and table;
  the fixer's walk found six more in the same lines, its reading a seventh, and the
  main session one more with fresh seeds after the last fix (26201130: a key typed
  over all his lines, a blank, two undos). So each lens of pass 24 builds one: a
  generator of sequences from a seed, an oracle that knows only what a person would
  expect, a few thousand runs, each failure shrunk; "clean" says how many it ran.
- **Read the oracle** (23T1). The walk's oracle had a fallback that made the flag
  `command-not-shown` never fire, and the fixer had declared the state as on purpose and
  left it for the main session, naming one harmless command. The tests lens read what the
  oracle forgives and found /clear and /exit behind the same door. A walker's own
  cost: about 34 KB a walk held, 1 GB near 30,000: run 15,000 a process (box23b).
- **A reviewer's smallest fix was wrong three times** (pass 23): 23T20's one line
  (above), the thermo lens' build of "every text remembered" (a hole 2 walks of
  8,000 found), 22S1's guard of the first step. A fix comes with what was run over
  it.
- **The stand-in is not the app** (23T3): the test stub's undo left a bare cursor in
  three guessed places; the app puts the selection back. With the stub answering as
  the app does one more fault showed (`marksTo` read where his key ended from where
  the selection BEGINS: a paste landed in the word an undo brought back).
- **A trap for whoever counts killed mutants in python** (d23): a copy changed twice
  within a second to the same length is read from the first change's compiled file;
  `PYTHONDONTWRITEBYTECODE=1`.
- In zsh, `"$n[A-Z]"` in a pattern is an array subscript, not `$n` and a class: a
  `grep -cE "…$n[A-Z]"` in a loop counted the same lines for every pass. `${n}[A-Z]`
  (docs24, checking PLAN's grep for open items).

## 2026-11-24, morning: what is handed over is collected at once, the reader says how much it sent, a run of calls is one line, a command read from Claude Code's own program and typed into a terminal (pass 24's first wave, FB9 to FB11)

Hours are UTC, read from the commits. Pass 24's first wave, eight lenses, reported
between 06:36 and 06:50: not clean, no high, seven findings at the weight of a medium
(24S1, 24S2, 24Q1, 24P1, 24R1, and the agent lens' 24A2 and 24A40, which rest on an app
timing nobody has seen), lows. Fixed by seven fixers, all by tests, each lens' walk
kept as a test: rows24 (merged at 07:47, 2f0b524), r24 (07:50, a903163), d24 (08:03,
2e1685d), cards24 (08:04, 8c1c33a), box24 (08:21, 779c192), a24 (09:30, 91c1e27), d24b
(09:43, 47d8237). Two builders beside them, for what Dor asked that morning: fold24
(FB11, tool calls folded; 09:23, c96cd97) and term24 (FB9, Claude Code's own commands
and a terminal for them; 09:40, 2da9338), which the main session looked at live and
mended (aeffb4a at 10:14). From about 07:20 the main session and its fixers ran below
the daemon of one of Dor's own panes (he had restarted the session there: the
fourteenth install, slot `p725e8204baf4`), and that showed 24D3 and FB10. The pass's
second wave (thermo, the tests lens twice, words), what it changed in this section's
rules, and the fifteenth install, which put all of it on Dor's Mac at 12:10, are the
next section. Seen live means the test app on 0.1.17.

The app and its kit:

- **A mod's `run(name, args)` answers nothing** (null); only `herdr-app do` answers
  `{pane, terminal}` for `terminal.open` (seen live, aeffb4a; term24 had been told
  that `terminal.open` answers `{pane, terminal}` and built on it; the `.d.ts` says
  `null`, and for a mod it is right). So the pane looks for the terminal it asked for in the app's list: the one
  that picks the conversation up (`commands.js` `resumedIn`: its arguments name
  `--resume ID`), or, where there is no conversation yet, the live one that was not
  listed before the ask and runs the asked argv (`builtins.js` `askedFor`), for up to
  5 s (`LISTED_MS`).
- **An item of `panes()` names its pane `pane`**, not `id` (seen live). The terminal's
  pane is found by `panes().find(p => p.terminal === address)`.
- **`pane.zoom {pane}` on a terminal's pane makes the terminal fill the tab.** When
  the terminal's program ends, its pane closes, the zoom ends by itself, and the
  native pane is back whole and has the keyboard (seen live). `terminal.show` does
  not put a terminal in a mod pane's place. `terminal.open` with `place: "right"`
  focuses the new pane.
- **A terminal started through `env` has no `status` until the prompt is up** (seen
  live). Started as `env K=V … claude`, it lists as `agent: "env"` with no `status`;
  once Claude Code's prompt is up it is `agent: claude-code`, `status: idle`. A
  question of Claude Code's own before the prompt gives no status for as long as it
  stands: trust in a folder, and an added folder is asked about at EVERY start ("Your
  answer holds for this session"). So twenty seconds for the prompt was short (the
  first two looks ended in "Not typed in the terminal: Claude Code's prompt did not
  come up there within 20 seconds…", with both panes shown again and the line on the
  clipboard); `PROMPT_MS` is two minutes, and the terminal stays over the tab
  meanwhile. Seen: the question answered at 30 s, the line typed right after.
- **There is no app command that types into a terminal. `hc send <t> <text>` pastes
  AND presses Enter; `hc keys <t> <key>…` presses named keys and no Enter** (seen
  live: `hc keys t156 / s h i p space h i g h` left "/ship high" at the prompt). What
  `hc keys` takes: a small letter, a digit, `space`, `shift+a` for a capital, and
  `' , - . / ; = [ \ ]` and the backtick; also `ctrl+u`, `down`, `enter`. Any of
  `! " # $ % & ( ) * + : < > ? @ ^ _ { | } ~`, or a letter of another script, fails
  the WHOLE call with "unknown key", nothing typed. So the pane types a line in one
  call, a key a character, and a line with any such character is not typed at all
  (`builtins.js` `keysFor`): "/ship:steward", "/ship +bot", "/ship #12", a quoted
  argument. A way to paste without Enter would end that.
- **A key that writes what stood there is no undo step** (seen live, right after the
  pane lens' report): "abc def", "b" selected, "b" typed: the text is the same; ONE
  undo then takes off the "f" ("abc de"), a second the "e". The next undo takes the
  edit before it. The walk's stand-in field keeps no history for such a key now
  (`test/stubs/box23-walk.mjs`, `noted`; `test/box24-stub`), and the lens' fix ("a
  second same-text change is its undo") was not what the app does. Not seen: the
  cursor after the undo of one character; whether the field says "change" for a
  letter typed over the same letter (the stand-in says it for every key).
- Seen live (the ledger, "Merged in pass 24's first wave"; main at 8c1c33a and after):
  26 tasks made with TaskCreate, five done, the sixth started: the checklist's head
  reads "5/26 step 6"; opened, it shows steps 1 to 20 and "… 6 more to-dos are not
  shown"; `errors` `[]`.
- **What an item costs in kit calls** (node, the tests' stand-in kit; rows24, fold24):
  a finding 48, a to-do 21 in a row and 17 over the box, a picture 26, a search
  result 28, a file's chip about 12; a folded run's line 31 with its box (`CAPS.fold`
  32). A frame of fifty folded calls is 448 calls of the pane's own, 995 unfolded.
- A stand-in pane that answers anything answers a boolean field too: `fakePane` drew
  the look before by accident until it had `toolsOpen: false` (the code asks
  `=== true` as well).
- Not known, each with its look written in the ledger ("Left by a24", "Left by r24"):
  whether the app's `exec` hands `stdout` byte for byte (assumed); whether the core
  answers `hc get` for a terminal the app's `terminals()` does not list yet, and how
  long the app takes to list one; whether a `doc.set` that takes the `size` off a
  native pane's block gives it room and keeps its copy; whether the app carries a
  mod's commands out in the order asked, and how long `pane.focus` takes; whether a
  split key's new block stands behind the pane it was pressed in; whether `setShared`
  of a small value at a key costs a redraw and outlives a restart.

Claude Code (2.1.330 and 2.1.331; read in the binary's text unless it says seen):

- **Some "/" commands start only in the terminal UI, or where the host says it is VS
  Code or the desktop app** (FB9). `/ship` is in 2.1.330 and 2.1.331 (`aliases:
  ["ship"]`). A headless session does not list it at its start and answers it with
  "Nothing started. Claude Code's built-in /ship doesn't start in this kind of
  session. Run claude in a terminal, and type it there." (run: a throwaway `claude -p
  "/ship terms"`). The answer comes in Claude's name with `local_command_source`,
  which the store reads as a `command_output` notice. The gate: the terminal UI, or
  an entrypoint of `claude-vscode` or the desktop app. Naming the pane so was NOT
  taken: it would misreport the client; it waits for Dor's word.
- **Where a command stands in the program's text** (`mod/builtins.py`). A command's
  literal has `type:"local…"` (both kinds) or `type:"prompt"`. A BUNDLED SKILL's has
  no `type`: `/ship` is `{name:$o,aliases:["ship"],isHidden:…,userFacingName:…,
  menuDescription:"…",description:"…",argumentHint:"…",…}`, a descriptor given to a
  function that makes the `type:"prompt"` command from it. So the scan goes by six
  marks (`type:"local`, `type:"prompt"`, `userFacingName`, `menuDescription:`,
  `argumentHint:`, `aliases:[`); a literal with no `type` is a command only where it
  has a `name`, a description in words and one of the last four; a tool's literal
  (`registryToolId`, `inputSchema`, `mcpInfo`, `isMcp`) is none. Found: 115 commands
  in 2.1.331 (380 MB, 620 marks, 27 literals left out) and 115 in 2.1.330 (363 MB,
  615 marks, 26 left out). Of the 27, ten are no commands (functions that make one
  from a plugin's, a server's or a skill file's name), and seventeen are commands
  whose name is a constant defined elsewhere and that have no alias (most are skills
  a headless Claude Code names itself). `/loop`'s literal has `name:LPe,
  aliases:["proactive"]`: the scan says "proactive". Descriptions written as code
  are empty (`/passes`, `/sandbox`, `/ultraplan`, `/ultrareview`, `/terminal-setup`,
  `/exit`, `/fast`, `/restart` in 2.1.331). What a login or a flag decides at run
  time is not in the text.
- **Bypass mode does not skip the Bash check "Contains brace with quote character
  (expansion obfuscation)"** (FB10; read from the session's own log: two cards, both
  for a fixer's `cat > file <<'EOF'` with JS in it). The request carries a
  `decision_reason`; the pane's card says it since the second wave (next section).
- **An unknown "/" line goes to the model with a note** that the command did not run
  and that it should ask before running the closest one (edit distance 2 among the
  model-invocable commands: a suggestion only; no prefix match seen). So the sentence
  seen live for "/cl" in pass 23 was Claude's own.
- The `StdoutMessage` union of 2.1.330 resolves to 78 leaves (the protocol lens'
  Table A). Eleven kinds the store does not know, counted for /status "Not
  understood" with no row: `system/worker_shutting_down`, `inherited_asks_settled`,
  `late_allow_not_run`, `mirror_error`, `shell_cwd`, `cloud_session_delta`,
  `task_list_statuses`, `turn_handoff_available`, `file_attachments_missing`,
  `transcript_mirror`, `autocompact_state`. Eight control requests it can originate
  beyond the four known (`request_user_dialog`, `host_auth_token_refresh`,
  `oauth_token_refresh`, `register_device_hooks`, `upload_device_hook_template`,
  `remote_control_work_secret`, `remote_tool_call`, `remote_tools_probe`): the store
  makes a card of any, answered allow or deny, a guess at the answer's shape; whether
  a local `-p` sends any is unverified.
- The elicitation schema has a multi-select in two forms: `{type:"array",
  items:{enum:[…]}}` and `items:{anyOf:[{const,title}]}` (24Q1). Its date and
  date-time are zod's patterns; the text holds two copies of zod that differ on a time
  without seconds and an offset without a colon (the pane passes what both take).
  Claude Code's own form has a model read "today" or "tomorrow at 3pm"; the pane's
  does not.
- **A Claude Code started under a Claude Code session's environment saves no
  transcript** (seen live, 24Q4): a terminal opened from the test app, whose
  herdr-core was started from inside a session, shows "Transcript saving is off —
  inherited CLAUDE_CODE_CHILD_SESSION marker · restart with
  CLAUDE_CODE_FORCE_SESSION_PERSISTENCE=1". The daemon drops such names for its own
  Claude Code (`bridge.py` `DROP_ENV`); `commands.js` `terminalArgv` did not, and does
  since the second wave (`env -u`: next section).
- Live, Claude Code sends a local command's error "as it is", with no tag
  (`local_command_output`); the `<local-command-stderr>` tag stands in the session's
  file and on the `local_command` line. TodoWrite is not offered to a conversation
  that has the Task tools (seen live). A malformed call is answered with
  InputValidationError, but its row is drawn from the call (24B1). Unverified:
  whether 2.1.330 collapses `../` in a path before it asks; whether a local command's
  stderr can carry a server's words; whether an agent's `api_error` is forwarded.

The pane:

- **A row is of a run by its kind and its name alone, never by its state** (fold24;
  `transcript.js` `FOLDED`, `OPEN`, `folded`, `runsIn`, `hides`, `byHand`,
  `broughtUp`; `tools.js` `plainCall`, `callKind`; since the second wave membership
  is `runCall`, by the name and not by a call's steps either: next section). A run is consecutive plain calls
  and thoughts with none of Claude's words, the person's, a note, an agent's row or a
  turn's end between them; it folds once three of its rows are done with, a call
  that ended well among them (with three CALLS needed, a turn of thought, read,
  thought, read was four lines where the look before drew one). Because membership
  does not move with a call's state, the first call of a run is the same from the
  run's first line on, and the run keeps its name (`fold:<the id of its first call's
  row>`, kept in `v.open` like every fold) however it grows and in whatever order
  calls made at once are answered. What stays in sight under the line is asked
  apart (`hides`: a call that runs, failed, was denied or interrupted, one that asks,
  a thought being thought; `byHand`: what he unfolded himself). The line is the
  pane's own drawing at every frame, paid from the frame's sum (`CAPS.fold`); a row
  behind a line costs nothing and has no view. A frame that follows no change reads
  no row; a call that comes or ends reads its run again, whole: 0.65 ms at a run of
  5,000 calls. `/tools open` is the look before, exactly (`OPEN`; `main.js`
  `toolsOpen`, `showTools`), kept for the pane's life and nowhere else.
- **A list in a row is paged and paid like every other block** (24P1, 24P3;
  `transcript.js` `pagedList`, `rowparts.js` `LISTS`, `CAPS`). Folded / a page / an
  item's cost: findings 25 / 50 / 48; a call's to-dos 40 / 100 / 21; pictures 20 / 50
  / 26; a search's results 10 / 50 / 28. The checklist over the box is a window
  around the current to-do (`tools.js` `todosShown`: five before it, the ones that
  come next; `CAPS.checklist` 20), declared at most 500 calls whatever the list
  (measured 404 at 21 to 5,000 to-dos; it was over 12,000 at 648 and over 37,000 at
  2,119, in the pane's own frame at every frame).
- **One diff for a call's head, its body and a find, counted once and made by the
  page** (24P2; `tools.js` `diffOf`: `count`, `stats`, `lines(from, to)`, `text()`). A
  patch is counted by its lines' first characters with nothing made for a line (cold
  code counts 50,000 lines' first characters in 7 to 8 ms in node); the first
  drawing of 50,000 lines makes 28. It is kept by the answer's record, or the
  input's: the store replaces a call's `input` and `result` records and never writes
  into one. `diffLines` stays for a card, which still makes every line.
- **Every field of a call that is a word is read as text where it is read** (24B1;
  `tools.js` `asText`, some seventy places; a count through `numberOr`). No wrapper
  around the input and no list of "fields that may hold a record": either hides the
  field the next tool adds. The check is every field of every recorded call × 11
  hostile values through the store, in a conversation of that call alone (16,632
  runs in 4 to 7 s; a walk of the whole recording for each took 220 s).
- The checklist is taken at a TodoWrite's ANSWER that is no error, from the call's
  own list (24B2; `store.js` `taskListFrom`, `todoOf`): refused, cut short or read
  back with no answer, the list before stays. What stands in
  `<local-command-stderr>` is a note of its own kind (`command_error`), not among
  `MARKED`, so it is plain with no new condition.
- **A read is taken only where its body weighs what the reader says it sent** (24R1,
  24R1b; `transport.js` `cameWhole`, called by `tail()`). The measure is the header's
  `n`; a reader without it is held to `o - from` for a live read, and for a log's
  start and a piece of the past only to a whole last line (those are shorter than
  `o - from` by the reader's design, by any count: "byte length is not `o - from`"
  alone would have refused them for ever). Two differences are no cut: the last line
  break alone missing, and U+FFFD for a letter that is no text (three bytes for one
  to three). Three reads of one place in a row, each short by the same count and of
  whole lines, and the fourth is taken as it came. A read that is not whole is
  `unshaped`: the note quotes the reader's HEADER and nothing of the body. And the
  pause: `failures` was set to 0 as soon as the slot had answered `status`, so a
  reader whose every answer was none was asked again each second; it is over now
  only when a read was taken: 1, 2, 4, 8, 15 s.
- **An answer of the helper's is believed only in its shape** (24R2, 24R3; `sendTo`,
  `bridgeJson`). A send takes a record that says `ok`, true or false; `status` one
  that says `alive`; `ensure` one that says `started`, how to `start`, or an `error`.
  `{}`, `[]`, `5`, `"x"`, `{"ok":"maybe"}` each wrote "had" (the box empty, the
  message in no log); `null` from `status` read as "a daemon was just started".
  Nothing in `send.py` or `bridge.py` answers so as written.
- **A pane asleep where the look hears "no daemon" asks the reader once whether the
  log started over** (24R5; `Session.startedOver`). Only `rewound` counts, not "more
  bytes"; only where the woken loop starts nothing (`sleeps(status)`); the look does
  not wait for the reader (waited for, three tests never ended, and a reader that
  hangs would hold the look ten seconds); one such read at a time. The other way,
  not taken: `status` could say the log's number (`"g"`).
- `faultNoted` answers whether it kept the fault (24R4), and "/status lists the
  fault." stands only then. Left: `states.js` `awaySays` says it either way.
- **What he approves is on the card, whole** (24S1; `askwords.js` `pathAsked`,
  `choicesOf`; `asks.js` `Asks.answer`, the one door of every key, click and
  command). A file tool's path is whole in the heading up to 4,096 characters as
  drawn; past that the card has "Deny" alone. Not "a warning line where it is cut":
  a card that says a path is cut and still takes a yes approves what is not on it.
  The table of every field of every card's input and where it is whole is in the
  ledger ("Left by cards24") and is `test/cards24-s1`'s last test.
- **A server's card is headed by the pane, and the server's words stand under a line
  that says whose they are** (24S2; `askwords.js` `serverAsks`): the heading from
  `mcp_server_name`, quoted; the server's `title`, `display_name`, description,
  message and fields in one ruled block, the message as plain lines. A form's
  content is made with `Object.fromEntries` (24S4: `content = {}` dropped a field
  named `__proto__`). A field of several choices is `readForm`'s type `several`
  (24Q1; `listedOf`, `pickedOf`, `Asks.pickChoice`).
- Every word of someone else's in a notification, a shared status or a list's row
  goes through `format.js` `plainLine(text, max)`: codes out, hidden characters
  written out, blanks folded, cut by characters (24S3). `format.js` `cut` slices by
  units and can split a pair: no helper for a title (a24's `cutWhole`).
- **A key that wrote what stood there is the paste's type-ahead only where it wrote
  ALL of what the paste was keyed over** (24H1; `boxmarks.js` `rewritten`, one
  condition): then the paste goes in before it, as in a plain field; the same
  character over a PART of the selection changed nothing he selected, and the paste
  takes its place. `spans` does not remember `was`.
- **`cameSelected`'s second condition** (24H2; `composer.js` `cameSelected`,
  `cutFrom`): a long text that arrives selected is his undo only where what is
  selected is no longer than what came in, but for what an undo takes: one
  character, a key; and more than one where the box holds the very text his last cut
  left (`cutFrom`: the text before his last change that made the box more than one
  character shorter; one reference, no copy). The lens' wording alone folded his own
  lines where the key the undo takes is their first or last letter.
- A message that came back above a line of his that would run says so for as long
  as it holds (24H3; `composer.js` `TYPED_UNDER`, `withAbove`, `underNote`). The
  box's walk has three bags of acts now (`plan(seed, n, 2)`: a digit or Enter on a
  card, a message given back); added to the wide bag, every seed pass 24 names would
  have been another walk.
- **The agent's rules now** (a24). A stand-in's folder is told to the character or
  not at all: not with a line break or a NUL, not over 1,000 characters (a cut
  folder named ANOTHER folder: the old cut could `cd` into a parent); the fold
  before the quoting had eaten double blanks (`standin.js` `folderLine`). What a pane
  told Herdr belongs to one terminal (`agent.js` `toldTo`), and the stand-ins of one
  pane share its fifo's name, so the oldest is told anew once it is alone
  (`shared`). One `pane.focus` for one coming, asked again after 300, 600, 900 ms
  and then once a second; the looks 40 and 160 ms after the command take the
  keyboard into the box only when the app names the pane and nothing was pressed in
  it since (`agentkeys.js` `arrived`, `keyboard.pressedAt`). The address `hc run`
  answered is kept until the app's list has it (`agentabsent.js` `startedFor`: not
  "fifteen seconds after success", a rule on a time); with none listed the core is
  asked (`agent.js` `unlisted`); of a pane no copy holds, all stand-ins but the
  oldest end at a sweep (`oneTooMany`). A native pane in a place sized in px trades
  places with a stand-in's block, one swap for a document as read (`roomless`,
  `trades`), or loses its `size` where no stand-in is left (`cramped`). A key's word
  is kept for a minute in the app's shared state (`newpane.js`, `my-claude.wants`: a
  third key there, beside `my-claude.tabs` and `my-claude.kept`; written at a key and
  when the pane asked for has come, never by a clock), and a pane goes by the word
  of the key pressed in the nearest pane before it in its tab's document.
- **Claude Code's own commands in the pane** (term24, then aeffb4a; `builtins.js`).
  The scan is asked by the pane's clock (`main.js` `everySecond` → `terminalLook`),
  never by the list or a key: once for each version `init` says, an asking with no
  answer again a minute later, three times; the helper's source goes in one argument
  as `send.py`'s does, so there is no line in `transport.js`. `rows`: the program's
  commands that neither the pane nor the live list has by any name of theirs, a
  name that is none (`^[a-z][a-z0-9_:-]{0,48}$`) is no row, 300 at most, description
  and hint through `plainLine`. The door (`composer.js` `terminalFor`, `inTerminal`):
  only the person's Enter, send button or Ctrl+Enter, on a whole name with nothing
  attached; not where the Enter waited for a paste, not under a card, not while
  Claude works. The hand-over is /terminal's own code (`commands.js`
  `openInTerminal`: one function for both, so its order and its refusals are the
  same). Then `typeThere`: the terminal found (above), its pane zoomed at once, and
  `typeInto`: once the terminal's `status` is `idle`, ONE `hc keys` call; nothing
  that submits. Where the line cannot be typed: the zoom is taken back (only where
  `panes()` says that pane is zoomed), the line is said over the box and put on the
  clipboard (`v.copy` then; `cx.write_to_clipboard` since the second wave, and not
  at all where the terminal ended: next section). Coming back (`back`): while the log says "terminal", a
  terminal that has the conversation is noted; when none has it for two looks in a
  row and the pane is looked at, `session.wakeHere()` runs once (the "Continue here"
  button's own); a pane at rest asks to be drawn every 3 s to learn whether it is
  looked at; no terminal is closed. What was said in the terminal reaches the pane
  by the daemon's start, which reads the conversation's file past what the log has
  (`bridge.py` `replay_history`): by the code, not seen. The hint: his "/" line that
  went to Claude Code is noted, and a `command_output` notice within a minute that
  holds "doesn't start in this kind of session" makes the pane's line.

The daemon and its helpers:

- **What was handed to the daemon is collected the moment it ends** (24D3;
  `bridge.py` `Daemon.collects`, `Daemon.collect`, `COLLECTS`). The daemon is the
  subreaper of everything Claude Code starts (`adopt_orphans`) and collected an
  adopted process only once it had "been over for two looks in a row" of the 1 Hz
  look: a dead orphan stood as a zombie for one to two seconds, and to `kill -0`,
  `tail --pid` or a pid file's check it was ALIVE meanwhile (in a terminal's Claude
  Code it goes to init and is collected at once). Now python takes SIGCHLD and
  writes a byte for each signal into a pipe (`signal.set_wakeup_fd`, set on the main
  thread); a thread sleeps in the read of that pipe and calls `collect`, which asks
  the system which child has ended without taking it (`waitid`, `WNOWAIT`), takes
  it where it is not the daemon's own, and goes on (4,096 a call at most). No pace
  anywhere. The repo's own witness, `agents7-standin`: 82.2 s below the old daemon,
  1.9 s below the new one; 77.5 s below the installed one the session ran under.
  macOS hands nothing over, as before.
- **The registry of the daemon's own children** (`bridge.Own`, `OWN`,
  `own_starts`). Not a line at each start: it stands in for `subprocess.Popen` from
  the moment adoption begins, so a start cannot be forgotten and `subprocess.run` is
  covered (Claude Code, each "!" line's shell, the login shell asked for its
  environment, git, `claude plugin …`, `ps`). The one start that is not through
  `subprocess` says itself: `typed_env`'s shell on a terminal of its own (`pty.fork`:
  `OWN.begin`, `began(pid=…)`, `let_go`); a test reads the source for another. The
  moment between a start and its keeping (`flying`): while a start is under way
  nothing is collected, and the start wakes the collector when it is kept. The
  two-looks rule stays as what is left over: once more `collect` at each look, and
  what has been over for two looks is collected whoever it is, now by its
  `Popen.poll()`, which keeps what it ended with (the look took the wait itself, and
  whoever asked later was told 0). Found on the way: `children_of_this_process`
  answered "no list" when a thread ended while it listed them.
- **The one place a Claude Code's last words are given up on** (24D1;
  `Daemon.given_up(proc, reader)`, `taking`, `GIVEN_UP_S`). Three steps: nothing
  more of it is taken (`unheard = proc`); the line its reader is in the middle of is
  waited for (one second); then its end is said (`claude_over(…, given_up=True)`,
  once). Not the lens' order (the end first): between the two the reader takes what
  the pipe's holder says, behind `exit`. THE ORDER THE PANE NEEDS (`store.js`, `case
  'bridge_exit'`: `cut` where the run still reads `running` or `requires_action`):
  the Claude Code's `exit` line before `bridge_exit` (before `reset` and the next
  `spawn` where another is started), and between them no line that begins a turn.
  The log of before stood as `cut`, the log now as `asleep`.
- **The look's wait has an end no line moves** (24D2; `end_unsaid`, `over_seen`,
  `LAST_WORDS_MOST_S`: ten times `LAST_WORDS_S`, 30 s, made once so that a test that
  shortens the one does not shorten the other). A third process saying a line into
  the dead Claude Code's output more often than every `LAST_WORDS_S` started the
  wait again each time. No holder is known in a real Claude Code.
- **The reader's header says how many bytes follow it** (24R1b; `tail.py`, `"n"`), in
  every answer that names a place and in "not your turn" (`"n":0`):
  `{"from":0,"o":N,"n":N,"alive":false,"g":0,"snapshot":true}`. Why: a log's start
  and a `--past` piece are shorter than `o - from` by design, and the header did not
  say by how much, so a cut on a line's end could not be told. As text a body may
  weigh two bytes more for each letter that is no text; `n` is the bytes sent. The
  installed reader says `n` since the fifteenth install; the pane takes one
  without `n` as before.
- **The rules "Always allow" writes are sent whole** (24Q3, 24Q3b; `Daemon.suggested`
  beside `asked`, `rules_whole`, `copy_of`). The pane answers from the LOG's copy of
  the request, where a rule over 60,000 characters is cut. Not `uncut` by place, as
  for `updatedInput`: the pane sends a CHOICE of the suggestions, and a rule's middle
  would have gone into the rule that stood at its place. A rule is made whole only
  where it is the log's copy of one that was asked, to the letter; one that holds a
  cut and is nobody's copy is not sent. The daemon says in the request's line that
  it keeps them (`suggestions_kept: true`, its own word inside `request`; one that
  came from Claude Code is taken out), and only then does the pane offer a cut rule
  (`askwords.js` `suggested(suggestions, kept)`, `saidSuggestions`, `cutRulesSay`).
- **`builtins.py`: the scan and what it keeps.** Each mark's literal is walked back
  to a "{" (the nearest first, 64 at most, only one that stands where a literal can
  begin) and forward over strings, templates with nested `${…}`, regular
  expressions, comments and nested brackets to its "}"; a "{" counts only where that
  walk comes to the mark as the name of one of the literal's own fields. NOT `mmap`:
  every page a `find` over a mapping touches counts in the process' memory (380
  MB); read in blocks of 8 MB with `os.pread` it is 44 MB. Bounds: 4,000 marks,
  48,000 bytes a literal, 8 s in all, 400 commands; never throws (`{"commands": [],
  "reason": …}`, always exit 0). Kept: `builtins.json` in the state folder
  (`$XDG_STATE_HOME` or `~/.local/state`, then `my-claude`), by the program's real
  path, size and mtime, the four newest programs, written as a new file beside its
  place (O_EXCL, O_NOFOLLOW, 0600) and moved there; a reading with a reason or no
  commands is not kept; what is kept is believed only in its own shape and under the
  helper's own number (`SCAN`). Which program: `--bin` (the pane gives
  `opts.env.MY_CLAUDE_BIN`), else `claude` as the shell finds it, else the four
  places `bridge.py` `find_claude` knows; and where `--version` (what `init` said)
  names another version than the link's target and a file of that name stands
  beside it, that file: an update moves the link, a running conversation stays on
  its program. Numbers: 1.7 to 2.1 s and 44 to 45 MB for a program of 363 to 380 MB;
  kept: 0.06 s. Not tried: a Mach-O on the Mac, a `claude` installed by npm.

Working:

- **A session that runs below a pane's daemon is another machine.** From about 07:20
  every fixer met the same five reds whatever it changed: four of
  `test_daemon6b.WhoIsCallingFromAnotherPane` (each counts the pane daemons among a
  caller's parents: the real one above the suite was one more; mended in the test,
  24T30, and run below a stand-in pane's daemon wherever the suite runs), and
  `agents7-standin` 5T2 (24 shell stand-ins, each waited for: 24D3). The second is
  red until the daemon above the session has 24D3.
- **No command that asks the person** (FB10): a file is written with the Write tool,
  code is run from a file; never a heredoc with code on a command line. In both
  common briefs.
- **Another repo's formatter hook rewrote a whole file of this repo** (953bbcb at
  08:08): an Edit of `mod/main.js` by the main session's Edit tool, in a session that
  starts in the wiz repo, was reformatted whole (oxfmt); the file was rebuilt from
  its two parents. This repo's JS is changed by scripts there.
- The node runtime's folder under pnpm's global store was replaced in the middle of
  a suite run (07:57: 494 files "spawn … ENOENT"): not the repo's; the run was
  repeated.
- **A lens' walk becomes a test, and its seeds stay the same walks**: the fixers kept
  each generator draw for draw (`rows24-walk`, `r24-walk`, `cards24-walk`,
  `test_walk24.py`, `a24-walk`, `a24-newwalk`, the box's third bag), with the lens'
  flagged seeds by name, its planted faults as tests of the oracle, a shrinker, and
  fresh seeds by the clock within a bound of seconds (`ROWS24_SEEDS`, `A24_SEEDS`,
  `A24_FROM`, `MC_WALK24_SEEDS`, `_FROM`, `_S`, `_JOBS`, `_WORDS`, `BOX23_SEEDS`,
  `BOX23_TRACE=1`). A fresh seed in a whole run is how 24A44 was found.
- **A walk's flags are read before they are believed.** Of the box lens' eleven
  "24H1" seeds ten were the stand-in's (it kept an undo step the app does not make);
  of the daemon lens' 101 red walks one was the walk's own thread, which sent `stop`
  to a daemon whose `run` had returned; 171 of the link lens' 310 flagged seeds were
  flags of its earlier oracle; the lens' copy of the box's walk read places from two
  texts, and 66 of its flags were that reading.
- **Why a walk never bit**: the link's resend under a new name needs the send's
  answer lost AND the log not read meanwhile, then Enter again; no walk of 12 drawn
  acts did that, a written walk does (`same-daemon-took-it-twice`).
- A child's high-water mark of memory (`ru_maxrss`) begins at what its parent held:
  measured from the whole suite's process the scan "used" 311 MB; the test measures
  it by a small process of its own.
- A test's frame clock that is too tight fails under load: the form's was 173 ms at
  load 15 and ended a whole run red; 500 ms now (5cae0be). The python suite's limit
  is fifteen minutes, as its comment now says (c3ea373).
- Not established: why the protocol lens' harness of the daemon's reader hung twice
  before its first line.

## 2026-11-24, midday: one rule for a terminal that ended, one decider for a terminal's command, the stand-in is a claim about the app, the fifteenth install (pass 24's second wave)

Hours are UTC, read from the commits. Pass 24's second wave was four lenses over what
no reviewer had seen (the first wave's fixes, fold24, term24): thermo (in the ledger
at 10:29), the tests lens' daemon half (10:48) and JS half (10:51), words (10:52). Not
clean, no high; mediums 24C1 = 24T1, 24C2, 24T20, 24T21, and the gaps 24T2 and 24T6.
Fixed by five fixers, all by tests: fold24b (merged at 11:15, bea086a), term24b (11:24,
3a05383), a24b (11:27, be1d798), t24 (11:49, e641372), d24c (11:54, 50fe8df, the last
commit that changed `mod/`); one pin turned by the main session at 12:01 (3348834).
The fifteenth install was made from 3348834 at 12:10, and pass 24 was closed in the
ledger at 12:11 (6c46559). Seen live means the test app on 0.1.17.

The app and its kit:

- **An ended terminal is no longer in the app's list.** Its pane closes, a zoom ends,
  and the native pane has the keyboard (seen live, with term24). It is never listed
  with a state like "exited": the tests' stand-in had invented that
  (`test/term24-enter.test.mjs` set `state = 'exited'`; it asks `m.ended()` now), and
  `typeInto` knew an ended terminal only by such a state (24C1 = 24T1).
- **`pane.close` of a pane that is not there answers `no pane "…"` and closes
  nothing** (seen live, after a24b asked: `herdr-app do pane.close --pane
  p0000…`). The focused pane stands in only for an argument left out. So an ask of
  the mod's that names a pane which went a moment before does nothing (24A44).
- **`hc keys` refuses ":" and "_"**, with the rest of `! " # $ % & ( ) * + < > ? @ ^
  { | } ~`: a command whose name holds one (`/ship:steward` is a real command of
  2.1.331; `NAMED` allows both) can never be typed by the pane. `hc send` pastes
  and presses Enter, so it is no way round. Open: another way to put such a line
  into a prompt.
- **A terminal started as `env -u NAME … claude` is typed into as any other** (seen
  live: the whole way, Enter to `/exit`, after term24b's merge, in the test app,
  whose herdr-core holds a Claude session's markers), and its Claude Code does not
  say "Transcript saving is off".
- Not known, each with its look in the ledger: whether the app lists a new
  terminal's pane later than the terminal, and whether `argv[0]` is listed as the
  word asked or as a path (both lists every 10 ms after `terminal.open`: 24T3; the
  code now takes either); whether `hc exec` gives a process the environment a
  terminal gets (term24b's `status` rests on it); BSD `env` with `-u` before `K=V`
  (its synopsis has that order; GNU's ran); whether an act of HIS (a click, a
  jump) can land before a command the mod asked earlier, and how long `pane.focus`
  takes; whether `idle` is said while "resume from summary?" stands; `hc` against
  a far machine's terminal (Dor's own setup).

Claude Code (2.1.331; seen in a live request unless it says read):

- **A permission request in bypass mode carries `decision_reason` and
  `matched_ask_rule`.** The reason: "Contains brace with quote character (expansion
  obfuscation)". The rule: `{ source, tool_name, rule_content }`, and the one seen
  (`Bash(rm:*)`, `userSettings`) stands under `allow` in Dor's settings. So the
  name says "the ask rule that matched" and the rule need not be one that asks:
  the card names it and says nothing of what it does.
- **Steps under a call (`parent_tool_use_id`) are in the recordings under `Agent`
  only.** Whether a forked Skill (`context: fork` in its SKILL.md) or anything else
  that works in a sub-context names its own call as the parent is not known: one
  live look (`tools/b show SLOT`). The store hangs steps on ANY tool
  (`store.js` `container`); `rowparts.js` makes a `steps` part only for Task and
  Agent, and a Skill with `children` draws its own body. So such steps, if they
  ever come, are drawn by nothing, before and after 24C3.
- Fourteen of the terminal's commands are offered only to some logins (read, their
  `availability` in 2.1.327; `commands.js` `NEEDS_LOGIN`): thirteen to a claude.ai
  login, `/install-github-app` to claude.ai or a Console key. Without it the
  terminal has no such command either.

The pane:

- **One rule for "the terminal's Claude Code has ended"** (24C1 = 24T1, 24W1;
  `builtins.js` `endedBy(watch, listed, looks)`). It was in the app's list, live,
  and has not been for `looks` looks in a row: 2 of `back` (the pane's clock, a
  second each), 4 of `typeInto` (`GONE_LOOKS * 2`, half a second each). The watch
  (`there`, `gone`) is kept by who looks: `typeInto`'s own, and the `Builtins`
  object for `back`. A list that misses the terminal for a moment is no end; one
  that was never listed has not begun; an address the app answered counts from
  the first time it is listed (`seen`); listed with another state than `live` is
  "not there", by the same count. Before, `back` went by the list and `typeInto`
  only by a listed terminal's state: he quit Claude Code at its trust question,
  the pane took the conversation back at about 5 s, and at 120 s `typeInto` gave
  up, wrote his clipboard over and said "Type it there yourself", with no terminal
  there. Where it ended before the prompt (`ENDED_THERE`): no clipboard, the line
  into the box where the box is empty (never over what he typed), and "Not typed:
  Claude Code ended in the terminal before its prompt came up. Your line: …" for
  as long as the line stands there (`errorWhile`). Seen live. Open (24H5, seen):
  the line put back begins with "/", so the "/" list opens over that sentence.
- **`Builtins.named` is the one place that says whether a name is a command of the
  terminal's Claude Code** (24C2; asked by `composer.js` `terminalFor` alone). By
  the program's own commands once they are read; while they are not, where the
  reading found none (a wrapper as the program) or never answered, by the table of
  before (`commands.js` `TERMINAL_ONLY`, forty-one names), under the same rule of
  whose name it is (`free`: not the pane's, not one the running Claude Code said).
  Such a name is no row of the "/" list. BEFORE it, `needsLogin(name, account)`
  (`submitText`): where the login lacks, nothing ends here and the pane says what
  is missing, whatever the list says (the list names a command, not who has it).
  `terminalOnly`, `reads()`'s kind `screen` and its branch in `composer.js` are
  gone, with two sentences ("/NAME opens a screen in the terminal. …", "/statusline
  sets up the terminal's status line: this pane shows none. …"). What follows from
  one decider: a send nobody pressed for goes to Claude Code as typed for these
  names too; once the list is read, a name of the old table that the program does
  not have goes to Claude Code.
- **The reading of the program's commands is "known" only when it is whole**
  (24T23, and term24b's B33; `builtins.js` `scan` answers `{ rows, whole }`,
  `look`). An answer with a `reason` and no command throws where it is taken: an
  asking that failed, asked again a minute later, three times for a version. One
  with a reason AND commands (the walk of the marks was cut) is not known either:
  its rows stand meanwhile, unless more stand already, and a whole answer always
  takes its place. An answer for a version the conversation runs no more is
  dropped and that version's own asked at the next look (the guard that stood
  there compared a value with itself). Two fixers changed these four lines for two
  reasons, and the merge keeps both. The cost: a program with no table (a wrapper
  script as `MY_CLAUDE_BIN`) is asked three times a pane's life instead of once,
  a tenth of a second each.
- **The typing** (24T2, 24T3, 24W2 to 24W4, 24W9; `typeThere`, `askedFor`). The
  terminal and its pane are looked for together, 5 s and 51 looks in all
  (`LISTED_MS`, `LIST_NAP_MS`): looked for once, a pane listed a look later than
  its terminal was never zoomed. `askedFor` takes the first word of the argv also
  as the path the program was found at, by its last part (`sameProgram`: only ever
  for a bare name that was asked for); every later word as it is. The clipboard is
  written by `cx.write_to_clipboard(line)`, not by `main.js` `copy`, which tells
  the quote service that the text was copied from the conversation (Ctrl+Q would
  have offered his own command line). Where no terminal was found: "Not typed in
  the terminal: no terminal with this conversation appeared in the app's list
  within 5 seconds. If one opened, type the line there yourself (it is on the
  clipboard): …" ("no new terminal" where there is no conversation yet).
- **What a terminal must not inherit** (24Q4; `commands.js` `terminalArgv`,
  `ENV_NAME`, `DROP_MOST`). `bridge.py status <slot> --cut` (what the pane asks
  before it opens a terminal: `Session.startedWith`) says `terminal.drop_env`:
  which of `DROP_ENV` the environment of that short `status` process holds
  (`markers_in`, in the list's order, always a list). That is herdr-core's as it is
  NOW, which is what a terminal inherits; not the daemon's at its start (a slot
  that sleeps has no daemon, and a daemon outlives a herdr-core started again).
  `terminalArgv` takes exactly those out: `env -u NAME … K=V … claude …`, the `-u`
  words ahead of what is set; only a plain name, each once, 32 at most, none the
  pane sets itself. Nothing to drop and nothing to set: the bare `claude` (a shell
  function of his stays reachable). `resumedIn` and `askedFor` find such a
  terminal.
- **The mode a start is given stands until Claude Code names its own** (24H4;
  `store.js` `startMode`, `sleeps`, `startOver`, `modeGiven`, `shownMode`). It was
  lost in TWO places: `transport.js`'s own reset of the state at a log read from
  its start, then the store's reset at the `bridge` line. Now the pane's word of
  what the next start is given (`sleeps`, set at the pane's own `asleep` line) is
  kept over both by `startOver`, and a start's own line names the mode
  it was given (`modeGiven`: `--permission-mode X` in `spawn`'s `argv`). Both go to
  `startMode`, which `shownMode` reads last: `pendingMode`, then Claude Code's
  `mode`, then `startMode`, then "default". Nothing is carried over a daemon's
  first line without the pane's word. Left (24H6): in a LIVING daemon (/clear,
  /restart, a rewind) the chip says "ask" between the `reset` line and the
  start's line; the daemon would have to say the mode in its `reset` line.
- **Why Claude Code asks, on the card** (FB10's pane half; `askwords.js`
  `whyLines`, `whyReason`, `ruleInvolved`, `RULE_IN`, `BYPASS_TOO`; `asks.js`
  `permissionBody`). The reason as ONE plain line (`plainLine`, 600 characters; it
  was drawn with its line breaks and uncapped), then "The rule involved:
  Bash(rm:*) (user settings)": the rule's text one line of 160 characters (a
  project's settings file is whoever wrote it), a tool's name that is none "A rule
  is involved (…)". Where the mode shown is "bypass permissions" as the card is
  drawn, the first line begins "Asked in bypass mode too:" before the reason,
  "Asked in bypass mode too." before the rule alone (the rule is not said to be
  why). A test holds every form of the rule's line free of ask / allow / deny /
  say. Seen on the way, not changed: `Object.hasOwn(SCOPES, s.destination)` takes
  a list of one text for that text.
- **The fold's rules now** (24C3, 24C4, 24W5; fold24b). A row is of a run by its
  kind and NAME alone, its steps too (`tools.js` `runCall`; `plainCall` is a
  `runCall` with no steps: what is one line until unfolded). What goes behind a
  run's line and what a run folds from is ONE sentence (`transcript.js` `settled`:
  ended well, no steps of its own): the lens' fix had left the count at "ended
  well", so a call with steps was one of the three rows a run folds from while
  never going behind the line. "Stays behind the line" is asked in one place
  (`recentRows`' `behind(run, row)`: not unfolded, `hides`, not `byHand`), by the
  drawing and by the count of lost views: written twice, the count did not take a
  line's room where a run's FIRST row is drawn under it, and counted one row more
  than the frame draws. The counts of a line are `grouped`. Open (24C3b): in
  `/tools open` a row is of a run by its STATE (`quiet`), as before the calls
  folded, so a late-ending row of an earlier turn renames the run (`first:
  rows[start]`); membership by name there would make "the look before, exactly"
  inexact.
- `cutFrom` is kept for a cut by any door of his (t24, mutant X09): the condition
  `person &&` is gone. A paste never comes through the field (the pane lands it:
  `pasted`, on the Mac `land`), so the rule held only where the word came in by
  the field. And `Math.min(1, took)` in `cameSelected` is needed (pinned). The
  suggested prompt's "/" rule is `NAMES_FILE`'s first half alone (`composer.js`'s
  getter `suggestion`): the line that asked `terminalFor` there was dead and is
  gone.
- A split key's pane (24A45, 24A46; `newpane.js` `carryOn`, `renew`, `look`). A try
  that learns from its own document that an ask came to nothing asks for the pane
  by that document (`READS`' `again` against the ask's time and `LAND_MS`; it only
  marked the ask failed, and the pane waited for the next try: 4, 8, 16, 32, 60 s).
  A copy's clock does not stop while its last try's document is awaited
  (`HEARD_MS`, half a second; a document that never answers is asked once more).
- A form's bounds as counts a person can pick (24W10; `askwords.js` `counts`,
  `noPick`): a least of 1.5 is 2, a most of 2.5 is 2; where no number fits, "pick
  none" or "no pick fits: decline the form", and one sentence from the check.

The daemon and its helpers:

- **The shell asked for the person's environment starts without the markers**
  (24T31; `bridge.py` `login_env`: `base` is the daemon's environment without
  `DROP_ENV`). They were dropped only from the answer: an rc file that branches on
  `CLAUDECODE` gave another PATH. `HC_TERMINAL…` and `HC_SCOPE` are still in that
  shell's start (herdr-core's own; a terminal of his has them) and are taken out
  of the answer as before. `DROP_ENV` is thirteen names, written out in
  `test_d24c.py`: one that falls out of the list turns a test red.
- **`builtins.py` opens only a file** (24T28; `regular(path)`): `S_ISREG` before
  the open (opening some devices does something), the open with `O_NONBLOCK`,
  `S_ISREG` again on the descriptor. A FIFO at `builtins.json` or at the program's
  path made the helper wait in the open (or, with a writer, in the read) until
  the pane ended it, at each asking. Used for the program and for both readings
  of the kept file; `scan` answers "… is not a file". A link to a file there is
  still read; one to `/dev/zero` in the kept file's place is replaced, not
  written through.
- **The marks are capped where they are found** (24T29; `marks`): the first `MARKS`
  + 1 places in the file's order (4,001), read no further. 18 MB of "aliases:["
  was two million places held: 201.8 MB and 1.19 s, now 21.2 MB and 0.16 s; the
  real 2.1.331 (380 MB) reads the same byte for byte, 45 MB. `marks` also says
  whether its time cut it: a search that ran out before its first mark said "no
  command table in …", the word for a wrapper script, and says "the reading took
  too long: the rest was not read" now. A reading with a reason is not kept.
- **The cache's `SCAN` number** (24T24; `SCAN = 1`): `builtins.json` says under
  which number of the scan's rules it was written; a file under another number
  (one more, one less, a string, a list) is read fresh and nothing of it is
  carried into the new one. To be raised with any change of what the scan finds.
- Where `claude` is looked for with herdr-core's small PATH (24T22; `program`):
  the PATH first, then `~/.local/bin/claude`, `~/.claude/local/claude`,
  `/opt/homebrew/bin/claude`, `/usr/local/bin/claude`, the same four as
  `bridge.py`'s. Broken, the third group is gone silently: pinned now.
- `LAST_WORDS_MOST_S` is pinned as what a person is promised, not as a number: at
  least five times `LAST_WORDS_S` and ten seconds, a minute at most. The collector
  goes on behind a call that threw (pinned: it ended at its first error, and
  collecting fell back to the look's seconds, silently).
- **Open, 24D4** (found by the walk, seed 247): a "!" line's own thread
  (`answered_shell` → `run_shell` → `save`) writes the slot's file 0.3 ms behind
  `run`'s last save, while the process leaves: one `meta.json.<pid>.<thread>.tmp`
  stays in the slot, a few hundred bytes (1 of 700 walks). Nothing waits for that
  thread, and `save` does not ask `said_last` as `note` does. Smallest fix: `save`
  is nothing once the last word is said.

The walks, and what each oracle holds now:

- **The fold** (`test/fold24-walk`, `test/stubs/fold24-walk.mjs`; the thermo lens'
  generator and seeds, kept to the roll). O1: a call that runs, asks, failed, was
  denied or cut short, and a thought being thought, are in sight. O2: every row is
  in sight or under a run's line that stands before it. O3: what he unfolded by a
  run's line stays in sight until he folds it. O4: a call or thought he unfolded by
  its own line is in sight, in either look. O5: through the store, the runs brought
  up from what the log changed are the runs of every row. His clicks are real
  clicks on the line. Four grounds: rows by hand (seeds 1 to 600), with stepped
  calls (1000 to 1499: 148 of 500 flagged before 24C3), through the real store
  line by line (2000 on), `/tools open` beside what he unfolded (3000 on). Three
  plants, each in a process of its own (`FOLD24_PLANT`; the pane is loaded once),
  sixty walks each, the counts pinned: `steps` 15, `failed` 58, `hand` 14 (and 0
  before 24C4: the plant sat in the one of two places that fed only a count).
  Exempt: rows behind "Show earlier" / "Show later"; and 24C3b, excused by name and
  counted (`known.renamed`).
- **The rows** (`rows24-walk`). `same` holds a walk against the store's own reading
  of the whole recording: the code's word, and five plants lived. A sixth kind,
  `scenes`: a recording read whole, then five scenes of the walk's own lines, each
  held to what a PERSON expects (a list that was refused is not the checklist; a
  task updated with null keeps its words; a command's error is plain lines; an
  agent named by no word is among the tasks once, none "[object Object]"). Of the
  suite's 300 seeds the five plants are now found in 210, 300, 300, 174 and 300;
  the code as it is: 0 of 4,000.
- **The cards** (`cards24-walk`). K05 (the card offers no yes) and K31 (the door
  takes none) each covered for the other. K05 has a clause (a file tool's card
  that does not hold its path whole draws no "Allow once" / "Always allow"); K31
  could be seen by no clause, since every key and click takes its key from
  `choicesOf`: it got an ACT, the door (`asks.answer`) asked for a yes whatever
  the card drew.
- **A split key's pane** (`a24-newwalk`, `test/stubs/splits.mjs` `again`). The walk
  excuses nothing by "the app started again" any more: it had let every "(a)
  pane.close|swap of …" pass in any scenario with a restart. The stand-in app
  holds an ask against the mod unless it names a pane made with `new` that began
  nothing and went at the mod's own ask no longer ago than a document can be
  behind (its lag and the time a read takes): the measure is the time since the
  PANE went. 2,910 fresh scenarios clean after the three fixes. Its other excuses
  are still by scenario, not by event.
- **The daemon** (`test_walk24.py`). A `.shell` or `.job` of the walk's own that is
  alive behind the end is red whatever the slot's file counts and a `stayed` row
  names ("ALIVE behind the daemon's end"). And: nothing of a Claude Code stands
  behind its `exit` until the next one is started ("BEHIND ITS EXIT"). The second
  is found by no random seed (a walk lasts under a second, the look's bound for a
  holder that speaks is thirty): two walks by hand reach it, with the bound at two
  seconds (`MC_WALK24_MOST`, read by `test/stubs/walk24.py`). Both faults are
  planted in the suite itself.
- The box's walk makes no undo of a landed paste (its head says so): it could not
  have seen X09.

Working:

- **The stand-in is a claim about the app.** Three faults of pass 24 lived because
  a test's stand-in answered what the app does not: it answered a mod's `run` with
  an object (the app answers nothing), named a pane `id` (the app says `pane`),
  listed an ended terminal with `state: 'exited'` (the app unlists it). Each was
  found only in the app. And once the stand-in was stricter than the app: 24A44, a
  fresh seed that failed for hours, was the stand-in app holding against the mod
  an ask to close a pane that had gone 2 ms before, within the document's lag.
  From pass 25 on, what a stand-in assumes is listed and checked against
  `ref/gpui-kit.d.ts`, `ref/` and the ledger's "Live looks" sections; what nothing
  backs is a finding, with the one look that settles it.
- **An oracle that takes the code's word finds nothing** (the walks above): for
  every walk and every excuse, plant the fault a person would notice and see the
  walk find it within the seeds the suite runs.
- **Two deciders for one thing** are found by grep and by RUNNING the disagreement
  (24C1, 24C2, 24C4, the mode's two resets). A refactor has no red of its own:
  fold24b's test of "one place" holds the drawing and the count to one answer
  through what both ask of the rows' views, and found a real disagreement.
- **A merge by lines is not a merge by meaning.** `mod/builtins.js` (term24b and
  d24c: `look`), `mod/composer.js` (term24b, t24), `mod/bridge.py` (term24b,
  d24c) were each changed by two fixers in one wave. At `look` the main session
  kept both rules by hand, and two pins had to turn (`t24-refused`: the sentence
  as 24W2 words it; `term24b-one`: a wrapper's reading, a reason and no command,
  is an asking that failed, and the table of before still decides). Pass 25 reads
  the three whole.
- **A mutant can be right, and a guard no mutant kills may be dead.** X09 lived
  because the code it removed was the fault. B33's guard compared a value with
  itself; the line of `composer.js`'s `suggestion` that asked `terminalFor` was dead
  by every path, shown over 4,640 texts with the line and without. A mutant that lives is planted
  again on the final code and gets a test or its reason (the tables in "Left by
  t24", "Left by d24c", "Left by a24b", "Left by term24b", "Left by fold24b").
- In the stand-in pane, `d.run(ms)` draws a frame only behind a timer that came
  due: after a command that only asks for a frame (`runLocal('tools', …)`) call
  `d.draw()`, or "the same drawing" is the frame before.
- `agents7-standin` 5T2 ended at its 30 s in every whole node run of the wave (the
  main session's at aeffb4a and at 3348834, and each of the five fixers'): the
  daemon above the session was the fourteenth install's. It is to be run again
  below the fifteenth's; if it still ends there it is a finding, not the
  environment (`tools/reviews/pass25.md`). (It did, and was the test's own
  fault: 25A5, the next section.)

The fifteenth install, as it was made (the ledger, "The fifteenth install, and what
pass 24's second wave came to"):

- 2026-11-24 12:10 UTC, from commit 3348834, with no agent running and Dor's four
  other conversations idle (`p1c7144838d83`, `p60b1678019f0`, `pb1603bc120f7`,
  `pc333005aca7b`). The whole suites at that commit first: node 5,364 tests, 5,363
  pass (5T2, above); python 1,608 OK in 434 s; lint 0.
- A backup of the installed mod on the Mac before it:
  `~/.cache/my-claude-backups/before-install-1124a.tgz` (the two before it:
  `before-install-1123a.*`, `before-install-1123b.*`).
- After it: `herdr-app check` said "check passed"; the app's `errors` was `[]`; 112
  files of `mod/` are equal on both sides by sha256. The Mac's folder holds two
  more, which the app writes there itself (`gpui-kit.d.ts`, `jsconfig.json`):
  they are no difference.
- The reload said once: "a reload stranded script tasks that will never settle (1
  a HostModule's async function, 3 cx.timer.after(ms, fn))". It is the app's own
  warning at a hot reload, as at earlier installs.
- The session that made it runs inside one of his panes (slot `p725e8204baf4`):
  its daemon is replaced when its turn ends, and each other conversation's when
  it next rests. Until then a conversation runs the fourteenth install's daemon
  (no 24D3, a reader without `n`, a job a "!" line left running counted for
  nothing).
- No file of `mod/` changed after 3348834 (to 75c5edb: the ledger, `pass25.md`,
  `lenses.md`): the Mac has all the repo holds.

## 2026-11-24, afternoon: one record of a hand-over, the app splits the focused pane, the program says who has a command, a click opens a list in place, whose words a line is, the sixteenth install (pass 25's first wave)

Hours are UTC, read from the commits. Pass 25's first wave was eight lenses, each
over the whole of its ground at 75c5edb (in the ledger at 12:45, 65dd601): security,
rows, daemon, robustness, performance, pane, agent, protocol. None clean, no high;
mediums 25S1, 25B1, 25R1, 25R2 = 25H2, 25H1, 25A1 (narrow), 25P1 (low to medium).
Fixed by six fixers, each in a worktree from 293499f, all by tests: fold25, c25, a25,
d25, scan25, term25, merged one after the other (0cb1a10 to 8310d37, 14:23), and two
changes of the main session's at the merges (c2e9892, 14:29, the last commit that
changed `mod/` in this wave). The sixteenth install was made from c2e9892 at 14:44. The second
wave (thermo, the tests lens twice, then words) ran after this was written: the
next section. Seen live means the test app on 0.1.17, main at c2e9892.

The app and its kit:

- **`terminal.open {place}` names no pane: it splits the FOCUSED pane**
  (`ref/AGENTS.md`), whichever that is when the app is asked. The pane asked it
  when Claude Code had ended here, a second or more after his Enter: he had gone
  to another tab, and the terminal split and zoomed over the pane he was at
  there, with his line typed (25A1). So `commands.js` `openInTerminal` asks
  `pane.focus {pane}` of this pane first, where the app names another by then
  (`besideThis`: once, then three looks, `FOCUS_LOOKS`), and `terminal.open` only
  once the app names this pane. Which pane "this" is: `builtins.js` `paneNow`, at
  his Enter (the pane the app calls focused, where that is this pane as far as
  the pane knows). Not `pane.split {pane, argv}`, which names a pane and takes no
  `folder` in `ref/AGENTS.md`: Claude Code finds a conversation by the folder it
  starts in. With the keyboard in a layout's terminal block the open fails
  anyway (`ref/`).
- **`pane.zoom` is a toggle** (the app's own word for the command, as
  `builtins.js` quotes it: "Show only this pane of its tab, or all again"):
  asked without a look, where
  he had the native pane zoomed and the app shows the new terminal zoomed in its
  place, the pane's ask un-zoomed it (25A2). `typeThere` looks at `panes()`
  first and asks only where the terminal's pane is not shown alone.
- **A mod's `run` answers nothing** (the live fact of pass 24), so a command the
  app refuses is not carried out and NOTHING is said. The tests' stand-in apps
  say it so now (`splits.mjs`, `a18-both.mjs`: `'throw'` and `'rejects'` are
  `'deaf'`), and `newpane.js` holds lines nothing reaches any more (`WHY.refused`
  and what goes with it; listed in "Left by a25", not deleted until a look says
  whether a mod's `run` can throw at all).
- **`session.nap(ms)` ends at the pane's next second**, whatever `ms` is: a mod
  has no timer outside a view, and a pause is ended by the pane's clock
  (`everySecond` → `session.tick()`). `NAP_MS` 500 and `LIST_NAP_MS` 100 are a
  second each in the app: the typing's "four looks" are four seconds, and
  `builtins.js`'s comment "twice a look of the clock's" is not so. In
  `test/stubs/term24.mjs`'s walks a continuation runs only when `elapse(1000)`
  returns; `term25.mjs` moves the clock a tenth of a second at a time.
- **A closed pane of a fixture was held for as long as the app runs.** Every
  pane's Agent is in `agentabsent.js` `copies` from the pane's first moment, and
  `main.js` `close()` took it out only past the line where a fixture's pane
  returns; the Agent holds the pane, its rows and views. A pane of a real
  conversation was let go of. One line in `close()`. For tests: a pane a test
  makes and does not close is held (`v.close(cx)`); the fold's walk went over a
  512 MB heap at 1,500 walks in one process.
- Seen live with the wave's merges: a click on "26 tool calls: TaskCreate ×26"
  keeps the line where it is, the rows over it unchanged, the run's first calls
  under it, a "Latest" pill; one more click folds it and the view is as before.
  `/statusline`, Enter, ↑ Enter at once: ONE terminal; it takes the pane's
  place; "Yes" at its question: the line typed ONCE, not submitted; `/exit`: the
  pane back, idle, "accept edits". The app's `errors` empty. While the
  conversation was in the terminal the status bar counted 8 agents, 7 after
  (25A6).
- **Herdr 0.1.18 is offered** by the test app ("Herdr 0.1.18 is ready ·
  Restart"): not taken. The pane was built and seen on 0.1.17. Before Dor's app
  takes it: read what changed, restart the TEST app on it, run the live looks
  again.
- Not known, each with its look in the ledger's "Left by" sections: how long the
  app takes to list a terminal it was asked for, and its pane (the world gives 0
  to 6.5 s and 0 to 1.2 s more; `LISTED_MS` is five seconds, and on a far machine
  nobody looked); that a split of a zoomed pane is shown zoomed in its place;
  that the lists miss terminals for a moment (24C1 assumed it); how long
  `pane.focus` takes, whether it shows a hidden pane's tab, and whether
  `focused()` is current for a pane whose tab is not shown; whether the app
  lists the words it was asked (`env -u X claude --resume ID`): `askedFor`
  rests on that alone for five seconds, and `pickedUp` is the fallback at the
  last look; how long a `doc.get` through `hc connect` takes on a far machine or
  under load (if never near half a second, the late reads below are a
  stand-in's fiction); whether an `exec` that was out at a save of the mod's
  files still runs its `.then` in the old module; whether every pane of the mod
  is in `panes()` while a copy's `init` runs; whether a zoom and the keyboard
  survive the stand-in's end and another writer's `doc.set` (25A6 waits for it).

Claude Code (2.1.331, its program's text and the recorded lines):

- **Every built-in a headless session lacks is answered with
  `local_command_outcome: {kind: "unavailable_headless"}`**, under several
  sentences: "/NAME isn't available in this environment.", "/NAME opens an
  interactive panel and isn't available in this environment. Run it from the
  Claude Code terminal instead.", and "… doesn't start in this kind of session
  …", which is 2.1.331's alone and which it says of four names. 2.1.327, .328,
  .330 and .331 all have the kind (by `grep -c` over the programs on this
  machine), so no Claude Code says the sentence without the kind. `store.js`
  keeps the kind on the note as `outcome` (only a short plain word,
  `^[a-z][a-z_]{0,39}$`; none: no field), and `Builtins.hint` goes by `outcome
  === 'unavailable_headless'` (`UNAVAILABLE_HERE`) alone; the export
  `DOES_NOT_START` is gone (25Q1). Not for "… is turned off while … is set."
  (`TURNED_OFF`): Claude Code's sentence stands, and a terminal would not run it
  either. The other kinds (`unknown`, `failed`, `restart_required`): nothing.
- **A command's literal says who is offered it: `availability`**, a list of
  words (`claude-ai`, `console`, `console-profile`); a login that has ONE of
  them has the command (2.1.331's own rule, `Boe`). The helper says it for each
  command (`builtins.py`: at most 8 plain words, `[]` as it is, `null` for no
  such field and for anything that is no list of plain words; `SCAN = 2`, so
  what number 1 kept is read fresh), and `commands.js` `needsLogin(name,
  account, row)` reads it from the row; `NEEDS_LOGIN`, 2.1.327's table, is the
  fallback only where no reading is known. 2.1.331 has such a list on 13
  commands; four terminal rows more than the table knew are claude.ai-only
  (`access`, `install-slack-app`, `use-case`, `autofix-pr`, the last with a
  Console profile too) (25Q2). `/teleport` is written twice (the command, and a
  stand-in of three fields with no list): offered as either literal says.
  `/passes`, `/privacy-settings`, `/remote-control`, `/rc` have no list: the
  program hides them by what the account is at run time, and the pane refuses
  them no more (kept for Dor to judge).
- **What a login says of itself**, as 2.1.331's text has it (`opt()`), read and
  NOT recorded (no answer to `initialize` with an `account` is in the repo): a
  third-party provider says the provider alone; a subscriber a plan and no token
  source; a Console profile neither; else the token's source. The pane refuses
  only where it KNOWS that none of a command's words holds (`HAS_LOGIN`):
  `claude-ai`: a plan was said, or the token came from the environment
  (`MAY_BE_CLAUDE_AI`: such a login says where the token came from and never a
  plan, and may be a subscriber's); `console`: no plan and no third-party
  provider; `console-profile`: no plan, no token source, no third-party
  provider. A word the pane does not know, or an empty list: not refused.
- **The program's `restart` has the alias `update` and runs only in a
  terminal.** The pane has a /restart of its own, so the whole scanned command
  was dropped: "/update" had no row, and with the list drawn Enter picked the
  running Claude Code's `/update-config` and sent it. `Builtins.rows` keeps a
  dropped command's other names that nobody has as a row ("Claude Code's own
  /restart"); not for a command the running Claude Code said by name (25Q3).
- **Two deciders for "which program is claude".** The daemon: the login shell's
  PATH and an exported `MY_CLAUDE_BIN` (`find_claude_in`); the scan's helper:
  herdr-core's PATH, then four places. With two installs the daemon ran one
  version and the helper answered the other's commands. The daemon already says
  which program it started: its start line has `claude` (`argv[0]`) since the
  first daemon. `store.js` `spawn` keeps it (`state.session.program`),
  `builtins.js` `scan` hands it on as `--bin` (one line of a path, 1 to 1,024
  characters; else the pane's own `MY_CLAUDE_BIN`, else the helper's search),
  and the helper holds `--version` against the file: where the file names
  another version, a `reason` ("PATH is Claude Code X, and this conversation
  runs Y"), no command, nothing kept; the pane takes that as an asking that
  failed, and the table of before decides (25D1). The version is the FIRST "//
  Version: X" in the file. Where the daemon starts a wrapper script, the helper
  now reads the wrapper (no table: the table of before).
- **A permission request says whose text its reason is: `decision_reason_type`**,
  eleven values (`other`, `safetyCheck`, `subcommandResults`, `mode`,
  `classifier`, `hook`, `asyncAgent`, `sandboxOverride`, `workingDir`,
  `permissionPromptTool`, `rule`). The reason is a hook author's text under
  `hook`, a model's under `classifier`. With `hook` come
  `decision_reason_hook_source` ("plugin:<name>", "plugin", "skill:<name>",
  "skill", "settings" for any other hook) and `decision_reason_hook_event`
  ("PreToolUse", "tool.check"); `plugin` names the plugin whose own call started
  the run an ask belongs to; `decision_reason_rule_source` is "for the host's
  logs" (`ref/protocol/control.can_use_tool.txt`). The card's "why" by type
  (`askwords.js` `WHO`, `hookNamed`, `whySaid`; the pane's line, then the text
  quoted on its own line):

  | `decision_reason_type` | the pane's line |
  |---|---|
  | none, or one the table lacks | `Claude Code says:` |
  | `other` | `A check of Claude Code's own says:` |
  | `safetyCheck` | `A safety check of Claude Code's says:` |
  | `subcommandResults` | `Claude Code's check of a part of this command says:` |
  | `mode` | `Claude Code says of the mode it is in:` |
  | `classifier` | `The classifier of auto mode, a model, says:` |
  | `hook` | `A hook of the plugin "x" says:`, `A hook of the skill "x" says:`, `A hook of a plugin says:`, `A hook of a skill says:`, `A hook from a settings file says:`, `A hook says:`; with the event `… (PreToolUse) says:` or `… (tool.check) says:`; with no text `… is involved.` |
  | `asyncAgent` | `Claude Code says of an agent:` |
  | `sandboxOverride` | `Claude Code says of its sandbox:` |
  | `workingDir` | `Claude Code says of the working folder:` |
  | `permissionPromptTool` | `The permission tool given at the start says:` |
  | `rule` | with a text `Claude Code says of a rule:`; and, where no rule is named, `A rule from <where> is involved.` by `decision_reason_rule_source` |
  | `matched_ask_rule` (any type) | `A rule from <where> is involved:` then `"Bash(rm:*)"`; a tool's name that is none: `A rule from <where> is involved.`; a source the table lacks: `A rule is involved:` |

  `<where>` (`RULE_IN`): your user settings, this project's settings, this
  project's local settings, your organization's settings, settings given at the
  start, an argument of the start, this conversation. In bypass mode `Asked in
  bypass mode too.` (`BYPASS_TOO`) is a line by itself, only where something
  follows. Nothing of a request stands in a pane's line but a plugin's or a
  skill's name of the shape Claude Code itself holds one to (`NAME`: 1 to 64 of
  letters, digits, ".", "_", "-"), in quotation marks; the text is quoted by
  `format.js` `quotedLine` (a quotation mark of its own, the ones that look like
  it, and a backslash get a backslash before them; 600 characters of a reason,
  160 of a rule's text). The heading of a plugin's own call: `The plugin "tidy"
  asks: …`, `A plugin asks: …` (`pluginNamed`, `fromPlugin`). Not drawn:
  `decision_reason_hook_plugin_id`, `decision_reason_code`. NOTHING live backs a
  hook's request, a request with `plugin`, or that a plugin's `$.ui.ask` arrives
  as AskUserQuestion with `plugin` (25S3 + 25Q4, one design).
- `init`'s `terminal_slash_commands` ("a subset of slash_commands whose UX is
  bound to the local terminal") is read by nobody.
- `sh -c` runs a line's last command in the shell's own place (bash and dash
  both): the `$$` of `sh -c 'sleep 30'` is the `sleep`. dash refuses `kill -TERM
  -- -PID` and `kill -0 -- -PID`; `kill -s NAME -- -PID` is the one spelling of
  a group's signal that bash and dash both take. sh has a command beside it
  ignore INT and QUIT, which everything it starts would inherit.

The pane:

- **ONE record of a hand-over under way** (`builtins.js` `HandOver`, one for a
  slot, kept in the module by machine and slot; `handOverOf`, `handOverBegins`).
  It records, from his Enter (or /terminal): the conversation (`id`), the line,
  the box as he pressed Enter on it (`box`: text and pastes), this pane as the
  app names it (`from`), whether Claude Code has ended here for it (`left`),
  what the app was asked for and which terminals were listed then (`asked`:
  argv, listed, at), whether its terminal was in the list (`seen`), whether it
  is over. Who asks it, and nothing of a hand-over under way is noted in a
  second place:
  - the door (`commands.js` `openInTerminal`): `underWay()` → "Not opened in a
    terminal: one is being opened for this conversation." (with no conversation:
    "…from this pane."). Under way = until the line is typed or given back; for
    a plain /terminal, until its terminal was in the list or `LISTED_MS` is
    over (25R1: a second Enter during the stop opened a second terminal);
  - the typing (`typeThere`, `typeInto`): finds the terminal by `record.asked`
    (`askedFor`), and types nothing while `record.takenBack()` (25S4, 25R3);
  - the way back (`Builtins.back`): concludes nothing while
    `!record.settled()`; then `record.wasOpened(pane)` is the word "a terminal
    was opened from here", said ONCE to each pane, whether a look ever found it
    in the list or not (25R2 = 25H2: a terminal that lived under a second, or
    was never listed, was never seen by `back`'s one-second look, and the pane
    stayed "in a terminal" for good).
  A plain /terminal has no second watcher: nothing is typed, the record is over
  at the ask, and the clock's own look finds the terminal or says after five
  seconds that none came. A pane that closed drops its record; a mod reload in
  the middle of one forgets it, and the pane waits for his word as before pass
  25. For a slot, not a pane: two panes may show one conversation, and TESTS
  REUSE A SLOT (below).
- **"A terminal has the conversation" has one rule** (`endedBy`) for the door,
  the typing and the way back: the door also asks the pane's own watch
  (`heldThere`, `Builtins.has`), which `back` keeps at every look whether the
  conversation is here or there. Its price: for up to two seconds after the
  terminal's Claude Code really ended, Enter on a terminal command says "…is in
  one already, and Claude Code still runs there". The terminals "not new at an
  ask" are those listed now and at the clock's last three looks (`listedBy`,
  `LATELY`): by the list of that moment alone, a list that missed its terminals
  made every one of them new.
- **One way back for a line** (`composer.js` `lineBack(box, why, cx)`), for the
  door's refusals and for what fails later: `giveBack` with the pastes kept
  BEFORE the clear (`inTerminal` cleared the box, and `clear` empties the
  pastes: "[Pasted text #1 +14 lines]" came back as words, 25H1); only into a
  box that is `free()` (empty and no paste on its way); the "/" list closed for
  the text put back (`picks.closed`, as Esc does: 24H5); the line that says why
  stands while the box is as it came back, and over words he typed meanwhile
  for a minute (`OVER_WORDS_MS`), with nothing put into the box. ↑ keeps the
  line written out where a paste was folded in it.
- **`MY_CLAUDE_BIN` behind `env`**: a path with "=" is taken as an assignment
  and `env` runs the next word (with nothing behind it `env` prints the whole
  environment into the terminal). `terminalArgv` throws for "=" anywhere in the
  program, or "-" first, wherever `env` stands before it (25S5).
- **A run's line and the window** (`transcript.js`, `scroll.js`). A click that
  opens a list opens it from its first item, under the thing clicked, and the
  thing stays under the pointer: both. The window keeps its first row and grows
  to what a frame can draw (80) before it leaves rows out at the NEWEST end
  ("Show later (N newer)", "Latest" shows, the end is no longer followed):
  `turnRun` counts what the rows from the window's first on are as children
  (`heldFrom`), `Scroll.span` sets `limit`, `skip` and, in one case, `floor`;
  the kit keeps the view's offset from the content's top, the content over the
  line is unchanged, so nothing has to be put back. The rules now: a run's line
  is drawn where the run begins AND over the oldest row drawn of a run that
  begins earlier, by the same name each frame, and it is one of the frame's
  `limit` children (a row of a run is drawn only where there is room for the
  line as well: `full`); where an unfolded run's line is the frame's last
  child, the line and the run's first twenty calls stay (`UNDER`) and as many
  rows leave at the window's top; a fold from a later page sets a floor at the
  run, as a find's; the runs are those of EVERY row (`recentRows` takes all
  rows and `until`: a run cut by "Show later" said the count of its part). So
  at a click the run's line stays and what does not fit goes behind "Show
  later (N newer)"; on every later page the line is drawn again, over the
  page's first row and under "Show earlier (N more)" (25B1).
- **The frame's sets for `v.open`** (25P1). Every frame asked `behind(run, row)`
  for every row behind a run's line, and with anything in `v.open` built a name
  string per row; nothing bounded the walk (20,000 rows behind lines: 26.5 ms a
  frame with one call open, 0.47 after). `v.open` is read once a frame into the
  ids of the calls and thoughts he unfolded (`byHand`); a run keeps which of
  its rows do not go behind its line (`run.seen`), with what he unfolded merged
  in once per change (`inSight`); the frame goes from one row in sight to the
  next (`stays`, in `recentRows`) and looks at no row behind a line. No test
  can time it (`test/drive.mjs` holds the clock still): `fold25-frames` pins it
  by COUNT, with rows that tell when they are asked.
- **An MCP tool is said by one function** (`tools.js` `mcpTool`: the name with
  blanks, the row's head; `mcpSaid`: `tool (server)`, the run's line and the
  card's heading, `asks.js`). In a run's line a kind is the call's whole name:
  `Read, Read (evil) ×2, Bash (evil)` where it read `Read ×3, Bash` (25S1);
  every name goes through `plainLine`, 64 characters, an MCP tool's two parts
  32 each so that the server is always said; the first twelve kinds, then `… N
  more` (`KINDS`; 300 names of 10,000 characters made a line of 3 MB handed to
  the kit every frame: 25S2).
- **In the look before (`/tools open`) a run is named by its stretch's first
  row** (`OPEN.kin`: the rows that are quiet steps by kind and name, whatever
  state each is in), which no row's end changes; `run.name` is its LINE's name
  where that differs. The cost: two runs of one stretch are kept under one
  name, and a click on either line unfolds both (24C3b).
- **`Asks.waits(ask)`**: the very ask is among the asks and no answer of its id
  is out; asked first by `answer`, `submitForm`, `submitQuestions` and
  `respond`. One that does not wait answers nothing and says nothing (24S5: a
  second click on the drawing of before the answer, two presses both spawned,
  another pane's answer a frame earlier, a request that came under the id of
  one taken back). Not backed: that the kit hands a second click to the handler
  of a drawing that is about to be replaced.
- **Two rules of documents in `newpane.js`** (25A7; in `read`'s and `carryOn`'s
  comments). A document of the layout says nothing older than its ASK and may
  be as old as that however late it answers: "no pane a second after the ask"
  goes by when the document was asked for, not by when it answered. And a
  document asked for before the last one taken was heard says nothing
  (`READS`' `heardAt`): the old rule by the asks' order was one of four orders
  and is this one's special case. What it costs: with reads that take over
  half a second each, the documents taken are a read apart. Reached only with
  herdr-core's answers over half a second late (never seen; nothing backs the
  stand-in's times). And: a copy made anew for a pane that was there is known
  by the app's list (`anew`: made before the module heard a document, with
  every copy's pane in the app's list), its word says where he is NOW and
  comes after every key's word in `wantFor` (24A47's reachable form);
  `copyOf`'s `holding` takes only a copy that knows itself in the pane's tab
  (25A4).
- A path that is no text and not nothing is said as text
  (`tools.js` `describeCall`'s `short`: 24B3).
- `store.js` `reset`: a `mode` that is one of the pane's modes goes to
  `session.startMode`, where `shownMode` reads it until Claude Code names its
  own, as it reads what `spawn` names (24H6).

The daemon:

- **Nothing is written into the slot after the last word, by two doors**
  (24D4). `Daemon.save` is nothing once `said_last`, but for `run`'s own
  closing one (`save(last=True)`): looked at under `saving`, the lock the file
  is written under, so a save under way is over before the closing one begins
  and none begins behind it. `Log.append` takes `last=` (`note` says it for
  `bridge_exit`) and writes no line behind that one, whoever asks; `owed` and
  `again` the same. Why the line's thread was not waited for: a "!" line that
  ends BY ITSELF as the daemon ends has left `shells` before its closing save,
  so it is in no list of whom to wait for (`lines_say`); its save came as the
  process left, and a `meta.json.….tmp` stayed. Not under `last_word`: `note`
  holds that lock while it writes. As a rule of the source
  (`test_d25_last.py`): inside `Daemon` only `save` calls `write_json`; in
  `Log` only `append` and `owed` call `put`. Left (25D3): a picture a reader
  of the session's file takes out (`pictures_out`) is written beside the log
  at no door; `trust_folder` writes `trusted.json` in the STATE folder.
- **The `reset` line says `mode`**: the one the start that follows is given,
  where it is given one (`Daemon.mode_next`: the options' mode and the
  conversation's own arguments behind it, the last `--permission-mode` of
  them, `mode_given`); a start given none has the line it had. Between that
  line and the start's the history is read back and the shell may be asked, a
  second or more, and the pane, which starts its picture over at `reset`,
  said "ask". One case where the two differ, left: his own arguments end in a
  `--permission-mode` that is no mode: `reset` names it, the pane takes none.
  A daemon that runs is the installed one until it is replaced at rest: the
  line has `mode` from the sixteenth install on.
- The collector and a test's judge: `kill(-pid, 0)` says "there" for a group
  whose last processes have ended and wait to be collected, and above a
  session that runs in a pane the collector is the pane's daemon (a subreaper,
  which looks about every two seconds). `agents7-standin` 5T2 ended at its 30
  s for that alone, below the fifteenth install's daemon too: it was the
  test's fault, not the daemon's and not the environment's (25A5; `lives`
  goes by a process in a state other than Z). The product asks `kill -0` of
  ONE process only (`standin.js` `FEED`).

The tests' stand-ins and walks:

- **`test/stubs/term25.mjs` is the world for the hand-over's timing** (`world`,
  `planOf`, `walk`, `shrunk`; 300 seeds, 5 to 16 acts of 26 kinds). Backed by
  `ref/` or a live look: a mod's `run` answers nothing; `terminal.open` splits
  the pane that has the keyboard and fails with a layout's terminal block
  focused; the new pane takes the keyboard; an ended terminal is off the lists,
  its pane closed, the zoom over; `pane.zoom` toggles; no status until the
  prompt, then `idle`; the daemon is gone after a hand-over's stop; a start
  beside a Claude Code that has the conversation is refused with `handed_off`
  (`bridge.py` `holder_of`). Backed by nothing, and done so that the pane is
  safe either way: the times above. A person acts in the box only where he
  sees the pane. Unplanted 0 of 300 flagged (and 0 of the 1,200 after them);
  the tree before, under the same world, 237 of 300. `term24.mjs` answers
  `stop` at once and lists the terminal in the same tick: it hid both mediums.
- **`scan25-walk`**: the box's own Enter in a real pane, twice for each of the
  140 names (the line as typed; on the list's pick), × five logins × Claude
  Code's list there, and × two logins before its list came: 1,960 Enters. It
  found 25Q5 (open): before Claude Code's own list has come, "/doctor" and
  Enter with the list drawn picks the program's `/skill-doctor`.
- **The fold's walk** (`fold24-walk`, 57 tests): new oracles O6 to O9 and the
  line's words whole; two new kinds, `long` and `stream` (a log in Claude
  Code's stream shapes through the real store); the plants `ctrlo`, `fromtwo`
  and `nofail`, which were 0 of 1,500, are found. The walk closes its panes.
- **The rows' walk** (`rows24-walk`, 31 tests): eight scenes of one fact each,
  some asked in the MIDDLE of a scene (`check`), a line made from the state
  where it stands (`late`); thirteen scenes in all. A scene's name for its
  lines ends with "x" (`sc2n1` began `sc2n10`: with more than ten scenes the
  tenth's call was the first's).
- **The daemon's walk** (`test_walk24.py`): the oracle holds HOW a thing ended
  (the walk asks the system by `waitid` with `WNOWAIT`, `watched`; a line that
  sleeps says its signal, -15 or -9, never 0); the plant `takes` is the fifth
  word of `SEEN_TOO`; a real kind (`MC_WALK24_REAL=1`) asks the environment of
  a real shell and sends through the socket from processes `below` the daemon,
  `left` by their parent, and beside it; the by-hand shape `waits`, the act
  `killed`.
- **The split key's walks**: `splits.mjs` `slow` and `core.mjs` `readLate`
  answer a read of the document late, on its way out or back; the stand-in had
  ONE module for both sides of a reload and an old read's answer was taken by
  the new one, a state no app has (`bornAnew`).
- `tools/test.sh` runs what it runs in a process group of its own (a line of
  python makes it: `set -m` wants a terminal, a Mac has no `setsid`) and waits
  with `wait`: a signal is taken at once, the group is told to end, made to
  after two seconds, and the script leaves with the signal's code (129, 130,
  143). Only that group: a process of the caller's in the script's own group
  lives on. `timeout 6 tools/test.sh node`: 25.3 s before, 7.6 to 7.9 s after
  (25H3). The run's folder in /tmp still goes as the script ends, after the
  run. Left: what the tests start in sessions of their own outlives a run
  that was ended; without python3 there is no group.

Working:

- **Six fixers, no conflict by lines, one by meaning.** A hand-over belongs to
  its slot, and tests reuse the slot "t": scan25's tests pressed Enter for 140
  names on panes of one slot, and term25's record refused the second ("one is
  being opened for this conversation"): 17 red in the first whole run after
  the merges. The tests' panes now close before the next on their slot, as
  term25 did for six older files (`daemon11-terminal`, `pane12-terminal`,
  `small10-terminal`, `main11-terminal`, `commands.test`, `term24-env`). And
  one line asked across two fixers' files was made by the main session at the
  merge (`mod/asks.js`: the heading names an MCP tool by `mcpSaid`). `mod/`
  files two fixers changed in this wave: `builtins.js` (scan25, term25),
  `commands.js` (scan25, term25), `store.js` (scan25, d25), `tools.js` (fold25,
  c25): the fixers wrote "for the merge" which lines were their own, and no
  line met another's.
- **The stand-in that answers at once hid both mediums** (rule 1 of the pass,
  proved again): where a stand-in gives a step no time, say so in its head and
  walk the step with time.
- **A reviewer's fix can be one half** (25B1: the pushed line without the
  window; 25S4: the fallback at every look; 25R3: a state the daemon's rule
  does not let a list reach). Each fixer says where it went against the lens.
- **Whole runs at c2e9892**: node 5,606 tests, 5,604 pass, 0 fail, 2 todo
  (25A6's, red on purpose): the first whole node run with nothing red. Python
  1,661 OK in 450 s. Lint 0. The bounded way to call the suite stands:
  `MC_NODE_LIMIT_S=… timeout -k 10 … tools/test.sh node`.

The sixteenth install, as it was made (the ledger, "Pass 25's first wave merged;
the sixteenth install"):

- 2026-11-24 14:44 UTC, from commit c2e9892, with no agent running and Dor's
  other conversations idle (`p1c7144838d83`, `pb1603bc120f7`, `pc333005aca7b`).
- A backup of the installed mod on the Mac before it:
  `~/.cache/my-claude-backups/before-install-1124b.tgz`.
- After it: "check passed", `errors: []`, 112 files of `mod/` equal on both
  sides by sha256 (two more on the Mac that the app writes itself).
- Each conversation's daemon is replaced when it next rests. Until then a
  conversation runs the fifteenth install's daemon (no `mode` in its `reset`
  line, saves and lines behind its last word as before).
- No file of `mod/` changed after c2e9892 up to 512b6ee (the ledger and
  MORNING.md's line of the install): at that hour the Mac had all the repo
  held. Eleven files changed since (the next section).
- Open after it, at 512b6ee: 25A6 (decided, not built: the stand-in is retired while the
  conversation is in a terminal; two `todo` tests in `test/a25-away`), 25Q5,
  25R4 (a message or "Continue here" between `terminal.open` and the
  terminal's process: `transport.js` `route`), 25D3, and what is to judge
  (PLAN.md, "Where the loop stands"). 25Q5, 25R4 and 25D3 are done since (the
  next section).

## 2026-11-24, evening: a page is forty of a frame's children, one way out of the box for a terminal, the stand-in daemon says the daemon's sentences, a test's pane ends with its test, a sentence says what the pane knows (pass 25's second wave, pass 25 closed, the seventeenth install waits)

Hours are UTC, read from the commits. (The ledger's last two sections give hours
two hours ahead of the commits that record them: "about 19:40 UTC" for the second
wave's merge, which 37b15cc records at 17:34; "about 21:45 UTC" for the close and
"21:40 UTC" for the Mac, which b24d673 records at 19:43. The documents go by the
commits.) Pass 25's second wave was three lens runs at 512b6ee (thermo; the tests
lens, a JS half and a daemon half; in the ledger at 15:44, c00c739), then the
words lens at 9bf462d. Not clean, no high: 25C1 medium; 25C2 and 25W1 low to
medium; 25T1 and 25T2 medium as gaps; the rest low. Four fixers from 9bf462d
(fold25b, term25b, t25, d25b), merged at 17:21 to 17:22 (ba70521 to e79c49a); the
words' fixer w25 from 37b15cc, merged at 19:40 (d5d02ae). All by tests: no fixer
ran the app. Pass 25 was closed at b24d673 (19:43). Seen live means the test app
on 0.1.17, main at d5d02ae, and it is one look: `/statusline`, Enter, the terminal
and back.

The pane:

- **A page is forty of a frame's children, whoever turns it** (25C1). The pager
  turned a page by `WINDOW` (40) ROWS. A frame draws up to `MAX_ROWS` (80)
  CHILDREN, and a run folded into its line is one child however many rows it
  holds: past a folded run of 300 calls, six clicks on "Show earlier" in a row
  drew the page that was there. The window is counted by ONE thing now wherever
  it moves: `scroll.js` `held(top, most, upTo)`, what the rows from a row on are
  as a frame draws them, `{ n, until }`: so many children, and the first row
  they do not hold. The frame hands it over with what it drew (`recentRows`
  returns `held`, `keyRow` keeps it as `asDrawn`; it is `transcript.js`
  `heldFrom`). `turn(where)` goes by it both ways: earlier, forty more over what
  is drawn, up to eighty, and past that the frame's first forty stay and what
  was under them is left out with the newest; later, forty more under. `turn`
  is what the two lines (`page`) AND the keys (`key`) call: the lens' fix
  changed `page` alone, and the walk by keys would have kept its dead presses.
  `window` goes by `held` for rows that come under a view that does not follow.
  Measured by fold25b, clicks from the end to the start and back, dead ones in
  brackets: the lens' probe 12 (6) and 11 (6) before, 5 and 4 after; a run of
  1,000: 30 (24) and 29 (24), then 5 and 4; by the keys, presses of "prev" to
  the start: 77 (6 dead), then 23.
- **One walk says what a frame draws: `Children`** (`transcript.js`; 25C5). The
  drawing, the count of the rows whose view was lost and `heldFrom` each went
  through the runs by itself, and what a frame has room for was a rule written
  into all three. `step(i, n, most)` says what comes at a row (the row as a
  child, or, behind its run's line, where the run's next row in sight is), what
  it costs (the row, and the line of a run the walk comes into) and whether a
  frame of `n` children that draws `most` has room; `again()` is the walk as it
  stood before its last step, for a count beside it. Not slower by fold25b's
  measure (`recentRows` of 80 children with no run: a median of 154 µs before,
  149 after).
- **A row that shows nothing is no child, and is held whatever the room**
  (`heldFrom`). Left out for want of room, an answer of no word at the
  conversation's end was the one row of "Show later (1 newer)", and a click on
  that brought nothing: found by the fold's walk in fold25b's own first commit
  (seed 4159 of the long kind). Which rows show nothing is `rowparts.js`' word
  (`textShows`, `thinkingShows`, `turnShows`). NOTHING backs that a real
  conversation has no other row whose drawing answers nothing: such a row
  would be counted as a child, and a page would be one child short for it.
- **`recentRows` returns `until`**, the first row after what the frame holds.
  Rows behind the line of a run the frame draws are held, not "newer": "Show
  later (30 newer)" stood over thirty calls behind a line the page drew, and a
  click changed nothing but that. `keyRow` takes `skip` from it.
- **A `spot` whose row left the frame under the person's own act is forgotten**
  (`scroll.js` `children`, while `pinned`). A run folded from a later page of
  it and unfolded again sent the view to the call that had stood at the top
  edge before the fold, 4,000 px away. fold25's own test of it stood two pages
  down, where that call is not among the rows the unfolding draws; at one page
  it was red on main.
- **The page does not grow under a reader** (w25; `scroll.js` `whole`). With a
  window of 40 to 79 children and a view that does not follow, a call that came
  RUNNING was a child and made the window one larger; when it ended and went
  behind its run's line the window kept that size: one more row over the page's
  first for every call (30 calls: 40 children to 70, the view sent back to his
  row 30 times). `keyRow` notes whether the frame drew all of its window, down
  to the conversation's end, with the count of children agreeing (`whole`), and
  `window` then holds the page to its first row. The same probe now: 40 and 40,
  sent 0 times.
- **The pager counts LINES, grouped** (25W3; `transcript.js` `linesOf`, `main.js`
  `counted`). What a click can bring that the page does not show: a row that
  shows is one, a folded run its one line, an unfolded run its line and what
  stands under it, a row that shows nothing none. Not the line of the run the
  page begins or ends inside: the page draws that itself. It is the unit a
  click turns the page by, so the number falls by what the click brought;
  counted in rows it said "1917 more" over forty lines and fell by 300, then by
  40. The count walks every row it counts (0.4 ms for 12,000, by the code's
  note), so what it came to is kept for each side of the page (`linesKept`)
  until the look, what is unfolded, a row changed outside the log or the runs
  may make it another. A frame its time cut short says no number.
- **w25's rule for a fold: three rows done with, two of them calls that ended
  well** (25W7; `FOLD_FROM` 3 as it was, `CALLS_FROM` 2 new, `FOLDED.least`). Not
  "two calls" alone: two calls with nothing between them would be one line and
  a click for one row saved. Not "three calls": thought, read, thought, read is
  the run the fold is for. So thought, call, thought stays three rows with the
  command on screen, call and call stays two rows, and `callsSay` never says "1
  tool call".
- **Both doors through `toTerminal`** (25C2; `composer.js`). The doors parted in
  `submitText`: Enter on a terminal's command went to `inTerminal`; "/terminal
  LINE" was a command of the pane's, so the box was cleared, `runLocal` ran,
  and the line was handed on alone. term25's one put-back (`lineBack`) covered
  the first door only. `toTerminal(line, typed, said, own, cx)` is the one way
  now: it keeps the box as `{ text, pastes }` BEFORE `clear` (which empties the
  pastes), notes the line for ↑ (`wentAs`: written out where a paste is folded
  in it), calls `openInTerminal(…, own, box)`, and `lineBack` on false.
  `inTerminal` keeps only the three refusals that are of a command's NAME (a
  paste raced, a card, a turn): /terminal with words is his own word to end
  Claude Code here. "/terminal LINE" from the box no longer reaches the command
  table's `run`.
- **The row handed to `needsLogin`** (25C3). `needsLogin(name, account)` read a
  module-level row left by whichever pane's `named` ran last, and cleared it:
  right only because `submitText` called the two back to back, and it failed
  OPEN ("/access" on Vertex with another asker between: a terminal that lacks
  the command). `submitText` takes the row from `terminalFor` and hands it
  over: `needsLogin(name, account, row)`. `namedAs` and `answered` are gone.
- **The list's pick rule** (25Q5; `composer.js` `slash`, `namesOther`). 23T1's
  rule stands: Enter takes a pick only where the list is drawn. What changes is
  the PICK, so that what is highlighted and what Enter runs stay one thing. The
  list picks no row by itself where the word typed is the WHOLE name of a
  command that Enter carries out under that name (the pane's; one the running
  Claude Code said; one of the terminal's by `terminalFor`) and the list's best
  row is another command's. ↓ moves to the first row, Tab completes to it. Such
  a name has its own row first except in two moments: before Claude Code's own
  list came ("/doctor" picked the program's `/skill-doctor`), and before the
  program's commands are read ("/theme" beside a skill `theme-factory` ran the
  skill). The walk's new clause, no name is a row twice, found 2.1.331's
  "routines": a command, and another name of /schedule (`builtins.js` `rows`).
- **`route` asks the record** (25R4; `transport.js`). The daemon refuses a start
  beside a terminal's Claude Code by finding its process (`bridge.py`
  `holder_of`), and in the moment after `terminal.open` there is none yet: a
  message or "Continue here" started Claude Code here, and the terminal's came
  up beside it. `HandOver.coming()` says that the terminal was asked of the app
  for a conversation that left this pane and has neither been listed nor had
  its time. With `at.coming`, a dead daemon of a handed-off conversation stands
  as `left` in `route`, the column of a command that met the hand-over: the
  person's own word is `again` ("…this conversation just went to a terminal:
  send that again to bring it back (quit Claude Code there first)") and nothing
  else starts. `transport.js` imports nothing of the pane's doors, so the
  record names itself there (`terminalComingBy`, called by `builtins.js` as it
  is loaded); `send` and `wakeHere`'s direct start both ask.
- **The waits** (w25; `builtins.js`). `LISTED_MS` is TWENTY seconds for the app
  to list the terminal where a line of his waits to be typed (`typeThere`):
  nothing is lost there but time, and only where the app made no terminal.
  `SOON_MS` stays FIVE where waiting loses something: plain /terminal (nobody
  looks at the list but the clock, once a second, and the pane would say "in a
  terminal" for twenty seconds over a terminal that flashed and went); the
  terminal's pane once the terminal is known; the moment from which a terminal
  listed by other words than asked is taken (`pickedUp`). A start the daemon
  refused is asked again SIX times in all, TEN seconds apart (`RETAKES`,
  `RETAKE_MS`, `HandOver.wasOpened`), in the daemon's own sentence from the
  second: asked once, the pane stayed "in a terminal" for good (seed 2269 of
  the terminal's walk). After a terminal that never was listed, nothing else
  opens while the conversation is away (`unseen`; seed 2135: a second terminal
  beside a first that the app listed 6.5 s after the ask). One that appears
  after the pane said none did is said (`missed`, `kept`, `Builtins` `late`,
  within `LATE_MS`). Both waits are guesses: nothing has shown how long the app
  can take. Tried and taken out: a look of its own for plain /terminal, a tenth
  of a second apart (0ca5720 has it, 8f1b9d4 does not).
- **A refused stop** (w25). `bridge.py` can answer `stop --handoff` with `gone:
  false`, its note already in the log (`put_down`). The pane said "…still
  running here" and forgot the record: "in a terminal" for good, with none
  opened. `record.stillEnding()` keeps it, and `back` takes the conversation
  back ten seconds later (`notBefore`). Whether this build's daemon ever
  answers so was not seen.
- **The typing's look tells the watch** (`sawThere`). A typing that is over at
  once ("/ship +bot": a character the pane cannot type) ended what keeps the
  door shut before the pane's own watch, which the clock keeps once a second,
  had looked; a list that missed the terminal within that second let a second
  one open. Seed 1122 showed the same of the look plain /terminal had for a
  while.
- **What a sentence tells him to do goes by where his line is** (25W6;
  `commands.js` `again(v, box, soon)`): in the box ("Press Enter again"), kept
  for ↑ where he typed something else meanwhile ("Your line is kept: ↑ in an
  empty box brings it back."), or nowhere, where he typed only /terminal ("Run
  /terminal again"). `openInTerminal`'s `own` is still passed, and no sentence
  goes by it.
- **The card's "why" rows say no more than the type tells** (25W1, 25W2;
  `askwords.js` `WHO`). `classifier` comes with Claude Code's own fixed
  sentences where no model gave a verdict: "Auto mode's check says:".
  `permissionPromptTool`: the text is Claude Code's, OF the tool. A hook's
  source `settings` is the protocol's word for any other hook: "A hook says:".
  `other` is the catch-all (an organisation's limit on a server's tool comes
  under it): no row of its own, "Claude Code says:".
- **A message refused with GOING and a line the door put back meet in the box
  as the box's one rule says**: both kept, the message ABOVE his line, the
  box's red "Not sent: … send that again …" and the pane's line "What came back
  stands above what you typed: …" (seed 83: the product was right, and the
  walk's `over` was too strict). And `sayNotes` says its notes BESIDE a line of
  the pane's that still holds (seed 123: "Type it there yourself (it is on the
  clipboard)" was replaced by the note about the box before a frame showed
  it). Only this sayer: any other `v.error = …` still replaces a standing line.
- **`pane.zoom` and the keyboard** (25T8). `ref/AGENTS.md` says a zoom focuses
  the pane it shows alone, and the stand-in says so now. Nothing changed in
  3,000 walks: the terminal has the keyboard from its opening, and the pane
  asks for the keyboard itself before any later `terminal.open` (`besideThis`).
  Whether the app does it is a look still owed.
- Smaller. `typeThere` shows both panes again whoever had shown the terminal
  alone (the oracle's `hidden`, seeds 1685 and 2445: against term25's 25A2 in
  one point). `askSummary` names a tool by `mcpName` / `mcpSaid`, never by
  `display_name` (25C4); the card's heading in `asks.js` still begins `Allow
  ${req.display_name ?? name}?` where the input is no record. The module's
  `askedFor` (a terminal) is `openedFor`; `Builtins.askedFor` (a version) keeps
  its name, because the tests' pane sets that field.

The daemon:

- **GOING behind the last word** (25T26; `bridge.py`). Behind the daemon's last
  word nothing is written, and `/add-dir` answered `ok` and `stop --handoff`
  `handed_off: "terminal"` all the same. Now `/add-dir` answers `{"ok": false,
  "error": GOING}` by the line itself (`note` writes or does not in one step
  with the look at the last word), and the stop says `handed_off` only where
  the daemon holds it: `put_down` holds it and says its line in one step with
  that look. NOT by the `STARTING` door at the head of `handle`: that list is
  held against the pane's table and is asked while the daemon is only ENDING,
  where a folder or a hand-over is still written. The pane's half: `send` waits
  until the daemon is gone and asks once more; nobody answers; `handOff` then
  tells the slot itself (`handed`). Where GOING lasts longer than the send
  waits, the pane says its own sentences (`transport.js` `going`: "…this
  conversation is being put to sleep here. Press Enter again in a moment.",
  "…: run /add-dir again."): the daemon's "send that again" is for a message.
- **Who may still write behind the last word** (25D3). A picture beside the log
  (`blob_of`, by a reader of the session's file) MAY: no line names it then,
  its name is what it is, and the next daemon's reading comes to the same name.
  What was wrong was another thing: written under its own name from its first
  byte, a writer that went away in the middle left the first part of a picture
  for good. It is written beside its name and put in its place whole.
  `trusted.json` MAY too: it is the person's yes for a folder, not the slot's.
- **`mode_given` by the pane's rule**: the last `--permission-mode` that IS a
  mode, with the pane's six modes as `MODES` (held against `store.js`
  `PERMISSION_MODES` by a test: no third copy can drift unseen).
- **The version at a block's edge** (25T25; `builtins.py` `marks`). The program
  is read in blocks of `BLOCK` (8 MiB), each with the tail of the one before. A
  `// Version:` line that began 17 or 18 bytes before an edge read as "2.1.3" or
  "2.1.33": another version at every asking, so that program was refused. A
  match that ends where the block ends while the file goes on is dropped, and
  read whole with the next block. Beside it: two lists of one command that are
  over eight words together say `null` (every login), as one list of nine does.

The tests and their stand-ins:

- **The truthful stand-in daemon, and what it found** (25T3;
  `test/stubs/term25.mjs`, held to `bridge.py` by `term25b-coming`). The
  stand-in took a message while being stopped (the daemon answers GOING),
  answered `restart` beside a live holder with `ok` (the daemon refuses:
  `elsewhere`), and made the terminal's Claude Code a holder from the tick of
  the ask (now `startMs` after it, 0 to 400 ms: backed by nothing). Under the
  truthful one, the product of that day was flagged in 76 of 300 seeds (`two`
  3, `paste` 41, `lost` 74): 25R4, seed 83, seed 123. Once the world also drew
  a refused stop (one in five of the stops that take time) and listed one
  terminal in eighteen at 26.5 s, it found the pane stuck "in a terminal" (8
  of 300 seeds) and seeds 2135 and 2269. And the stand-in was wrong once more:
  its daemon wrote no `handed_off` line for a stop (seed 1372: the start's
  line arrived after the stop's answer, and the pane showed a conversation
  that was nowhere as one that runs here). Still backed by nothing: that the
  app lists a terminal no sooner than its program is a process, and that
  `holder_of` finds that process from its first moment. Left: the walk no
  longer finds seeds 2135 and 2269 planted again (0 of 300 each); `w25-late`
  plants both by hand.
- **`test/stubs/ends.mjs`: a slot for each test pane** (25T6). The mod keeps
  things by a slot for as long as the app runs, a test file is one process,
  every `realPane` was the slot "t" and none was closed: 240 of 473 files made
  a session beside an open one of its slot. The rules stand in one module.
  Every `Session` made while a test runs is closed when that test ends (the
  file's root `beforeEach` / `afterEach`; `Session`'s `super()` passes through
  a class of the tests' own, the mod's class is not changed, the sessions are
  held weakly). A pane made with no word of its slot has a slot no other open
  pane has ("t" is a name: `named('t')` is "t-7"). Two open panes on one slot
  are for a test that asks. After it: THE 17 FILES THAT ASK FOR A SHARED ONE
  (76 sessions, each on a slot the test names): by `realPane({ slot: 't' })`,
  `arm18-reload`, `box20-box`, `composer.test`, `rows3-senders`, `t25-ends`;
  by a slot's own name, `agents24-leaves`, `agents16-leaves`, `kept8-files`,
  `a20-twins`, `small10-head`, `small10-record`, `kept8-look`, `link23-back`,
  `split17-births`, `split17-walks`, `pane19-split`, `pane19-keys`. What can
  bite: the file's `afterEach` runs BEFORE a test's own `t.after`; `ends.mjs`
  first imported inside a test body would make its hooks that test's; a test
  that names "t" by hand beside `realPane()` no longer shares its slot.
- **The python net for threads** (25T20; `test/test_bridge.py`). Python prints a
  thread's traceback and goes on: a stand-in `save()` that took no `last` made
  the closing save of one test's daemon throw, and the test stayed green.
  `threading.excepthook` keeps each throw, `Thread.start` notes the test a
  thread was started under, and each test's end (`_cleanups_and_daemons`)
  fails with what was thrown while it ran; a throw behind the last test ends
  the run with 1; a test that MEANS a thread to throw patches the hook itself.
  The whole suite under it: ONE traceback, 25T20's own.
- **`tools/test.sh` at QUIT, and its strays** (25T23, 25T24). The tests run in a
  group of their own with QUIT as by default, so the terminal's Ctrl+\ does
  not reach them: untrapped, bash went on with the run and dash died and left
  it. `trap 'ended 131' QUIT`. The script's wait before it makes the group end
  is ONE second (it was two: `timeout -k 2` ended the script hard inside that
  wait, and the run lived on with nobody); `-k 5` is what its head says, `-k 1`
  is still too short. And once the run's group is gone, every process that
  WORKS in a folder of this run's own name (`/tmp/mc-t-<run>-…`, which
  `mktemp` made: no other run has it) is ended by `/proc/*/cwd`. A "!" line's
  job of a daemon's test is in a session of its own: 25 `sleep 30` were alive
  25 s after a killed run, none after one second now. Linux only; bash 3.2 as
  `sh` and BSD `kill`, the Mac's, never ran the QUIT trap.
- **The daemon walk's clock** (25T21). `BEGAN` was taken at import, and
  `discover` imports every file first: a whole run walked 16 fresh walks. The
  time (`MC_WALK24_S`, 50 s) starts at the class's first test: 91 and 98 in two
  whole runs. Its oracle holds four clauses more, and every walk ends with
  what a thread that outlived the end does (`behind`).
- **The fold's walk** holds P1 (a click on a pager line brings rows that were
  not drawn) and P2 (what the two lines count is what a click brings). P1 alone
  would have found 25C1: 8 of the suite's hundred long walks on the tree
  before. Weaker since w25: the plant `byrows` is found by 1 of 60 seeds, and
  the directed tests of `fold25b-pager` hold 25C1. The plant `newer` is still
  written in `PLANTS` and no test plants it (the ledger calls it gone). **The
  rows' walk** reads a call's row as `toolRow` DRAWS it, never `row.state`, and
  has a fourteenth scene, `broke`: a turn that fails.
- **A loop the pane spawns holds every test that waits for what was spawned.**
  w25's look for plain /terminal sent 18 older tests into their thirty seconds
  in the whole run.

Working:

- **The lessons of pass 25 are pass 26's four rules** (`tools/reviews/pass26.md`).
  EVERY DOOR: 25H1 was fixed at Enter and stood open at `/terminal LINE`
  (25C2); 24C1's "ended" was fixed in the typing and stood open in `back`
  (25R2). For every fix, all the ways a person, a line of the log or a reload
  reaches the same state, in a table, and the fix's own failing input through
  each. ONE UNIT: where two parts hand each other a number (a count, an index,
  a time, bytes against characters, rows against lines), both mean the same
  thing by it, by running the boundary. THE STAND-IN DAEMON IS A CLAIM TOO:
  what `send`, `stop`, `restart`, `status`, `tail` answer in a stand-in is
  held against `mod/bridge.py`, `mod/tail.py`, `mod/send.py` and the recorded
  logs under `test/fixtures/`. A SENTENCE SAYS WHAT THE PANE KNOWS, NO MORE: in
  each state a sentence can be shown in, every word of it is something the
  code at that line knows.
- **Six files changed hands five to seven times in two passes**, and no fixer
  read one whole: `mod/builtins.js`, `mod/commands.js`, `mod/composer.js`,
  `mod/transcript.js`, `mod/scroll.js`, `mod/askwords.js`. Pass 26's lenses
  read them whole.
- **One conflict by lines** at the second wave's merges: a hand-written close
  in `term25-beside` that t25 deleted and term25b had moved; resolved to t25's
  rule. In the product, none.
- **Whole runs**: at e79c49a node 5,723 tests, 5,721 pass, 0 fail, 2 todo
  (25A6's); python 1,717 OK in 480 s, no traceback; lint 0. With w25 (the
  ledger, "Pass 25 closed"): node 5,787, 5,785 pass, 0 fail, 2 todo; python
  1,717 OK; lint 0. The bounded way to call the suites now:
  `MC_NODE_LIMIT_S=560 H17_SEEDS=40 timeout -k 10 580 tools/test.sh node` (five
  to six minutes); `MC_TEST_LIMIT_S=1500 timeout -k 10 598 tools/test.sh py`
  (eight minutes: near its bound at load 25, so a run that ends at its limit
  under load is run again alone before it is a finding); `timeout 200
  tools/lint.sh`.

The seventeenth install waits (the ledger, "Pass 25 closed"):

- The Mac stopped answering the session's commands at about 19:40 UTC (21:40
  by its clock); the main session takes it for asleep. Dor's panes keep the
  sixteenth install (c2e9892).
- What waits in `mod/` since c2e9892, eleven files (807 lines added, 197
  removed): `askwords.js`, `bridge.py`, `builtins.js`, `builtins.py`,
  `commands.js`, `composer.js`, `main.js`, `rowviews.js`, `scroll.js`,
  `transcript.js`, `transport.js`. Everything in this section but the tests'
  own.
- To be made as the sixteenth was, when the Mac answers and his conversations
  rest: a backup of the installed mod first, then "check passed", `errors: []`
  and the files equal by sha256.
- Open after pass 25, carried to pass 26, all low: 25A6; 25W5 (the documents:
  mended by docs25c in MORNING.md); `/update`'s row where 2.1.331 hides
  `restart` behind a gate; the "to judge" list; each "Left by" section's own
  list; Herdr 0.1.18 not yet looked at (PLAN.md, "Where the loop stands").

## 2026-11-24 to 25, night: the window is a row and a count of children, a hand-over goes by the fact and not the memory, one namer and one table, a list's line says what its keys do, what a command keeps is kept with its answer, where a conversation is has one decider (pass 26's first wave, the seventeenth install still waits)

Hours are UTC, read from the commits. The first wave's eight lenses read
b24d673 and are in the ledger at 20:20 on 2026-11-24 (13be713; the ledger's
section says "written at 20:25"). Six fixers from 13be713, merged at 00:21 on
2026-11-25 (57e91c9 to 0c31cc7; fc16a5f at 00:27 teaches the list's tests the
mark "terminal?"); the ledger's "Pass 26's first wave merged" is 7b342b2, at
00:42 (it is headed "00:55 UTC" and says "seen … 00:45 UTC": the commit is the
earlier, and the documents go by it). Not clean, no high: nine mediums, all in
the window of the conversation, the hand-over to a terminal and the box. All by
tests: no fixer ran the app. Seen live means the test app on 0.1.17: the agent
lens' looks for 25A6 at 20:20 (main at 615b43e), and the main session's after
the merges.

Two files were rewritten around a design, and each design is written at the
head of its file. Read those heads before changing either file: this section
only says what they are and why.

The window (`mod/scroll.js`, scroll26; the account is the file's head, "THE
WINDOW", "ONE UNIT", "THE RULES by which every act moves it", "THE VIEW"):

- **`start` is a ROW, `limit` is CHILDREN, `skip` is never kept.** `start`: the
  row the window begins at while it stays; null while it goes with the end
  (then it is the last `tail` children, plus `more`). `limit`: the children it
  holds at most while it stays, what a frame can draw (`MAX_ROWS`, 80); only a
  find makes it less. `skip`, the rows left out after it, is worked out from
  those at every frame and every act (`fit`). `floor` marks a kept window (a
  find's row; a run folded from a later page of it) and changes nothing that is
  drawn. Gone: `whole`, `base`, `span`, the shrunk `limit`. New: `more` (what
  the end's window is more by after "Show earlier" or a run unfolded there,
  until `follow`).
- **One unit, both ways.** The frame hands over two counts, `transcript.js`
  `heldFrom` (the children from a row on) and the new `heldBack` (the children
  before a row); `scroll.js` asks them as `held(row, most, upTo)` and
  `back(row, most)`. Rows and children are never added to each other. They
  were, twice: 25C1 (a pager that turned by rows), and 26B1 (w25's `whole`
  held `limit` at 79 children, and "Show earlier" raised it to 80 and drew the
  same 79, for good).
- **While the window stays, nothing but the person moves `start`.** Rows that
  come, answers that grow, calls that end, runs that form change what stands
  UNDER it. This is the rule 26B2 broke: an answer's row exists before its
  first word and shows nothing; at the first word it became a child with no
  row having come, the held count did not grow, and each streamed answer
  dropped the page's first row. There is no count to hold the window by any
  more.
- **Every act is one rule.** A page turned moves `start` up, or the window's
  end down, by `WINDOW` (40) children (`turn`: the two lines and the keys).
  Ctrl+O and "/tools" put the window around the row he reads (`around`: `ABOVE`,
  forty, children over it; `main.js` `toggleDetails` only called `reshaped`:
  26H2). A fold clicked leaves `start` (`put`). A find puts `start` at its row
  with a `limit` of its own, so nothing shrunk outlives anything (26H1).
  Reaching the end, "Latest" and the end key let go (`follow`).
- **Decided against the fixer's first reading: Ctrl+O at the END keeps the row
  at the top edge too.** F41 (pass 24, `test/fold24-gaps`) holds it: the look
  changed under his hand. So that frame is a full window: 84 children where it
  was 43, with "Latest" showing. Left for the performance lens: a window put
  around a row could be `tail` children.
- **The walk** (`test/stubs/scroll26-walk.mjs`, `test/scroll26-walk.test.mjs`): a
  real pane, its rows through the store from a log in Claude Code's shapes, a
  person who reads, wheels, pages by the two lines and the keys, clicks runs
  and calls, presses Ctrl+O, says "/tools", finds, has the pane loaded anew.
  The oracle knows what he wrote and what he sees, to the px the stand-in
  knows, and nothing of `limit`, `skip`, `floor`. On the tree of before: 77 of
  its 80 seeds. It does not find 26P1 (0 of 80; a hand test does). Three
  faults no walk finds are not kept as plants, and two of them have no test
  ("Show later"'s number one too many; `laid` not asking for the end again).
  Its stream has the recorded order: 24 of 113 recorded results arrive while
  the message's next block still streams, which the fold's walk never drew.
- **Not backed by `ref/`:** "Show earlier" clicked at the page's top keeps the
  row under the button where it is by giving that row a box less tall than
  the view and trusting the kit to move by the least that shows it. If the kit
  puts the box's top at the edge, the row jumps up by the pad and the button,
  as before. And `test/drive.mjs` had the empty pane's greeting and the top
  pad under one id and one height: a pane opened empty believed its view 16 px
  off (the stand-in's fault).
- **Pins that turned say the design**: a folded run a window begins inside is
  its line (it was drawn row by row there: a second shape of one page); a
  find's window is 17 children; "Show later" keeps the page.

The hand-over (`mod/builtins.js`, `mod/commands.js`, `mod/transport.js`,
`mod/composer.js`; term26; the account is at the head of the hand-over's part
of `builtins.js`, "BY THE FACT, NOT THE MEMORY"):

- **Two facts outlive a pane**: the app's list of terminals (`commands.js`
  `resumedIn`), and the daemon (its log's word `handed_off`, which every pane
  of the slot reads, and `holder_of`, by which it refuses a start beside a
  Claude Code that has the conversation). What a pane remembers is lost at a
  reload of the mod, unknown to a second pane, and wrong after an answer the
  link lost. It used to decide, and 26R1 to 26R4 were four ways of that.
- **THE WAY BACK** (`Builtins.back`): a pane that says "in a terminal" with no
  terminal with the conversation in the list for `LISTED_MS` (20 s), and that
  is looked at, asks the daemon for the start, whatever it remembers. The
  daemon judges. Refused, or lost on the link, it asks again: `RETAKE_MS` (10
  s), doubled each time, to `RETAKE_MOST_MS` (an hour) where the daemon
  refused, to `LINK_MOST_MS` (a minute) where the asking itself failed. Before
  every such asking it asks the daemon's `status` whether Claude Code runs
  here already (an answer the link lost started a second one otherwise), and
  starts nothing where that gets no answer. `RETAKES` (six tries, then never)
  is gone.
- **THE DOOR** (`commands.js` `openInTerminal`) opens a terminal only for a
  conversation that is here, or asleep and never handed off. It asks the slot
  first (`transport.js` `startedWith`: `meta.handed_off`). For one "in a
  terminal" with none listed it opens nothing, says so (`NOT_HERE`), and
  hurries the way back (`sooner`: `SOON_MS`, 5 s).
- **A MESSAGE** to a daemon that is gone asks the slot's status first where the
  pane has read no word of a hand-over (26R5: `handedOff` is the asking pane's
  own reading of the log).
- **What the memory still decides, each with the fact that corrects it**: his
  line and its box (kept beside the draft now, 26H12); "a terminal was asked
  for a moment ago" (`asked` until `settled`); which terminal is the one asked
  for, for the typing alone; `there`; `early`; `bare`, the one conversation "in
  a terminal" the door goes on with, because the pane told him to press Enter
  again, corrected by the list only. `heard` and `wasOpened` are gone (a
  comment at `SOON_MS` still names `wasOpened`). 26R1 is closed by the way
  back: the lens' fix, `handOverBegins` carrying `left` and `notBefore` over,
  was not made.
- **The sentences say what is known.** A stop with no answer is "…no answer came
  when Claude Code was asked to end here. If it has ended, the pane tries to
  take the conversation back." (`NO_ANSWER`); a call that failed with no word
  of the daemon's, "…could not be asked to end here (WHY). If it has ended all
  the same, …"; "could not be stopped here (WHY)" only for a refusal the
  daemon answered (`transport.js` marks the three: `answered`, `unanswered`,
  neither).
- **`hint` and the row's mark** (26Q1). `builtins.py` (`SCAN` 3) says `gated` on
  a command whose literal has an `isEnabled` or `isHidden` that is no constant
  (67 of 2.1.331's 115; 27 of its 45 terminal names, `/update` among them) and
  `off` for the names the program switches off for everybody (eight in
  2.1.331). A gated row is marked `MAY_BE_TERMINAL` ("terminal?"); the hint
  says "may run" for a gated row and for a name without a row, "runs only"
  where the program's list gives the name as a command nothing gates, and
  nothing for an `off` name. `TERMINAL_ONLY` is 38 names, a terminal's in
  2.1.327 AND 2.1.331: Enter on one ends Claude Code here, which a guess does
  not pay for.
- **The box's table** (`test/term26-box.test.mjs`, its head): sixteen refusals of
  `submitText`, `inTerminal` and `toTerminal`'s door walked for one behaviour:
  the box as he pressed Enter on it, a folded paste whole behind its token, no
  "/" list over the sentence, the sentence gone with his next key, nothing
  sent or opened. One column differs on purpose: ↑ has the line only where the
  words left the box. 26H3 is a row of it: the box's Enter with words answered
  a card in its first `FRESH_MS` (600), drawn or not, where every other "yes"
  door refuses that. Left: under a card never drawn the moment has not begun,
  so Enter with words is refused at any age.
- **For a26: `meta.handed_off`** in what `bridge.py status SLOT` answers is
  `"terminal"` from the answer to the stop that hands over, through every
  start the daemon refuses beside the terminal's Claude Code, until the start
  that runs Claude Code here again (`test/test_term26_a6.py`). As the code is,
  that field is `self.handed_off or self.held_by`, and `held_by` is cleared
  nowhere in a daemon that lives (a26's reading): harmless to `awayIn`, whose
  second condition decides.
- **The walk** (`test/stubs/term25.mjs` `planWith`, `test/term25-walk`): the
  robustness lens' three acts are in the repo's walk: the mod loaded anew, a
  second pane on the slot, a link that drops calls or their answers. On the
  tree of before, 64 of the suite's 300 seeds; 26R1 by none (its scenario is
  in `test/term26-facts`). Found by it and fixed: with no conversation yet a
  hand-over was forgotten as soon as the app was asked (`HandOver.end` forgets
  only what has settled).

One namer, one table (`mod/format.js`, `mod/tools.js`; rows26):

- **THE ONE NAMER OF A TOOL**: `format.js` `toolNamed(name, most, serverMost)` →
  `{ tool, server }`, and `toolSaid` → "Read" / "notion search (notion)".
  `tools.js` `callKind` is `toolSaid` at `NAMED_PART` (32). A built-in, and any
  name that is no server's tool, is its name (64 at least); an MCP tool is
  "tool (server)", each part cut on its own; never `display_name`; a name that
  is no text is written out as the value it is; a name past its room is cut
  WITH A COUNT (`plainName`: "xxxxxxx…+9,937"). `NAMED_WHOLE` (128) in a row's
  head and a card's heading: Claude Code holds a name to
  `^[a-zA-Z0-9_-]{1,128}$` by its text, so no name that can be called is cut
  there. The doors are tabled in the ledger ("Left by rows26", item 1): a
  row's head, a run's line, the look before's line, find, the tools a search
  found, the card's heading both ways, the notification, "now: …" of a task
  and of a workflow's agent. The namer is in `format.js` because `workflow.js`
  says a tool too and `tools.js` reads `workflow.js`.
- **ONE TABLE OF WHO DECIDED**: `tools.js` `DECIDED`, by `decision_reason_type`:
  `says` (the card's line before the quoted text; `askwords.js` `whySaid`
  reads it, its own `WHO` is gone), `refused` (the refused row's words),
  `alone` / `unsaid` (the sandbox). The refused row is the pane's words, then
  what was said between quotation marks, one plain line of 220
  (`deniedReason`, `quotedLine`). `subcommandResults` is "Claude Code's check
  of a part of this command", not "a permission rule"; `asyncAgent` is sent
  for a headless session too ("Refused where Claude Code could not ask");
  `sandboxOverride` carries only the bare word `dangerouslyDisableSandbox`, or
  nothing, and is set only where the call's own input asks for it: the pane's
  whole sentence, nothing quoted. Not "Claude asks to run this outside the
  sandbox", as the lens had it: a plugin's own call is not Claude's.
- **`Asks.waits` before any change** of what a card holds or sends (26H10): the
  kit calls a spawned body at once (`ref/gpui-kit.d.ts` `spawn`), so the first
  click's answer is on its way at the second, and the second toggled the pick
  off in the card's state. `st.sending` holds the pick while its answer is out.
- **`Rows.tell` counts a view whose row changed STATE** (`rec.was`) at
  `UNKNOWN_MS` (26P2): 23 edits ending in one read of the log were one paint of
  42,090 kit calls; 8 paints of at most 5,490 now.
- Not backed by anything live: a `permission_denied` of type `hook`,
  `safetyCheck`, `asyncAgent`, `workingDir` or `sandboxOverride` (the recordings
  hold `rule`, `mode`, `subcommandResults`, `classifier`); a tool name with a
  line break or a hidden character (Claude Code may refuse one before it
  reaches the log). Nothing of rows26 was seen drawn.

The "/" list (`mod/input.js`, `mod/composer.js`; list26):

- **The order** (`matches`): a name typed whole (the command's own, then another
  name of one); then the rows whose own name begins with the word, then those
  with a word of their own name that does; then the rows that only another
  name puts there; last, the word inside a name. A row carries `via`, the
  other name it is there for, drawn dim beside the name: `/clear (reset)`.
  Wider than the lens' "name matches first within a rank": "/rese" has /clear
  by "reset" at one rank and /deep-research by a word of its own name at the
  next, and within-a-rank still ran /clear.
- **Decided, and kept for Dor:** where the first row is one that only another
  name puts there ("/qui"), it is the pick, and Enter runs it. The stronger
  guard is one condition in `completes` (the ledger writes it out).
- **The footers** (`keysSay` by `onEnter`; `ENTER_ON_ROW`, `ENTER_ON_WORD`).
  With a row picked: "↵ or tab completes", "↵ runs · tab completes", "↵ opens
  a terminal · tab completes", "↵ says why it cannot run now · tab completes",
  "↵ asks about the folder first · tab completes", "↵ sends it to Claude with
  the file · tab completes", each then " · esc closes". With none: "↵ runs /x
  as typed", "↵ opens a terminal for /x", "↵ says why /x cannot run now", "↵
  asks about the folder first", "↵ sends /x to Claude with the file", "↵ sends
  /x as typed", each then " · ↓ picks a row · esc closes" (the word cut at 24).
  Two deciders for one thing, said plainly: `onEnter` says before the key what
  `submitText` does at it; the walk's FOOT clause and the 72 cells of
  `test/list26-keys` hold the two together.
- **The pick is the ROW** (`Picks`): found again wherever it stands when the
  list is asked. And a list that opens anew picks by itself. **Enter's own
  line break goes through `changed`** (the box is "/x⏎", no "/" list) before
  `submit`: nothing of the list may be forgotten where a list GOES, only where
  one COMES. The first form forgot the pick wherever the box asked for no
  list, and "/", ↓, Enter completed /add-dir instead of /agent.
- **Tab with no row picked keeps his word** (`keepWord`). Read, not run, not
  list26's: Enter on an "@" list takes its pick from `fileLists.get(key)`
  while the list drawn is `fileItems`, the word before's until the search
  answers.

Where a conversation is (`mod/agentlists.js`, `mod/agent.js`,
`mod/agentabsent.js`; a26; 25A6 built):

- **`awayIn(handedOff, id)` is the one decider**, three words: null (here);
  "there" (the slot says handed off AND the app lists a live terminal that
  picks the conversation up, reports a state and has a pane: what Herdr lists
  as an agent); "going" (handed off with no such agent: its prompt is not up,
  no terminal came, or it ended and nobody took the conversation back). Only
  "there" retires the stand-in. Both doors go by it: a pane that runs
  (`main.js` `report()`, by the log's `handed_off`; `agent.js` `elsewhere`,
  `keepAway`), and a pane that does not (`agentabsent.js` `standFor`: its
  daemon's `status` once, then the app's list every five seconds, `awayFor`).
  A third door is a pane in a tab not shown whose stand-in says "idle": the
  copy that RUNS the conversation ends it with its own (`awayStandIns`).
- **Nothing is started for a handed-off conversation until "going" has lasted
  `BACK_MS`** (a second; one clock, `goingAt`): a list that misses a terminal
  at one look is no end. Two guards for this hid each other's plant for 305
  walks; they are one now.
- **Seen in the test app for it** (the agent lens, 20:20 UTC, before it was
  built). With the conversation in a terminal at its prompt the app listed TWO
  agents for the tab, the pane's stand-in and the terminal; `status.agent` was
  the terminal; at the terminal's trust question, before its prompt, it was no
  agent yet (the status bar: 7, then 8). The stand-in ended by hand (`hc
  kill`) while the terminal was zoomed: the app listed the terminal alone at
  once, AND THE ZOOM AND THE KEYBOARD STAYED ON THE TERMINAL; within two
  seconds the mod made a new stand-in and wrote the layout: they still stayed.
  After `/exit` in the terminal: the native pane focused, the new stand-in the
  tab's agent. And after it was built (the main session, after the merges):
  `/statusline`, Enter, "Yes" at the question: ONE agent for the tab.
- **No write where none is needed.** Retiring is `hc kill`; the app takes the
  dead terminal's block out itself; the block is no longer moved while the
  pane says "going" or "there" (`heldMove`). By a26's count in the stand-in
  app, layout writes per hand-over and back: 2 before, 1 after.
- 26A1 (`crowd`, `crowded`: a copy that shares a pane looks again when its
  conversation's copies hold other panes, once per change), 26A2 (`missing`: a
  pane gone from the list is looked into at the next look, not at the sweep),
  26A4 (`attach` looks into its block's place), 26A5 (`standin.js`
  `traded(…, pane)`), 26A6 (the order looked into once more two seconds after
  the mod moved its block). Nothing in `mod/` reads Herdr's `agents()`:
  `awayIn` goes by `terminals()` and `panes()`.

The daemon (`mod/bridge.py`, `mod/store.js`; d26):

- **`Daemon.keeps(change, line)`**: what a command keeps in the slot's file is
  kept in ONE step with the look at the last word, under `last_word`: `change`
  is run and `line` written, or behind that word neither is, and the command
  is told GOING. Through it: `/add-dir`, `/cd` (`moved_to`), a mode and a model
  Claude Code took (`mode_chosen`, `model_chosen`). Beside it: `Log.append`
  answers None for a line it refuses (a message with no row is told GOING);
  `last_look` (a "!" line answered yes has its row or "… was not run" before
  `bridge_exit`); the folder's yes is written under the starts' lock. `stop`
  and a card's answer keep nothing in the slot: "ok" says Claude Code was
  told. The op table is `test/test_d26_table.py`: fifteen commands at four
  places, 146 held places; `MC_D26_TABLE=path` writes every row; add a command
  there.
- **The socket's door.** The loop takes callers until `door_shut`, not until
  `stopping`: a daemon that ends answers each as `handle` does (a message:
  GOING, at once; it waited 1.2 to 1.5 s for "Connection reset by peer").
  Behind the closing save the socket's NAME goes (a sender finds none:
  `dead`), `last_callers` takes whoever had connected (`DOOR_S`, 0.05 s;
  `DOOR_MOST`, 64), and only then is it closed. A command that needs Claude
  Code is told GOING in a daemon that ends. `test_bridge.py` sets `DOOR_S` to
  0 for the tests' daemons.
- **The mode's table** (`test/d26-modes.json`, 35 argument lists; `bridge.py`
  `mode_given` and `store.js` `modeGiven` each read it in a test of its own):
  `--dangerously-skip-permissions` is `bypassPermissions` and wins wherever it
  stands (the program tries the flag first); `manual` is `default`; of two
  modes the last; a value that is no mode, or none: the program does not
  start, and NO mode is named; behind `--` is the prompt; behind one of the
  daemon's eleven options that take a value (`VALUED`) is that value. Each row
  says `by`: `read` (nine, read in 2.1.331's text by the protocol lens) or
  `rule` (26, by the same rules, NOT run against the program). The `bridge`
  line says `mode` as `reset` does. Add a flag there.
- `LOOK_S` names the daemon's own clock. `stop_other_holders` asks whether a
  daemon lives in a slot before it reads the slot's meta (56.6 s of a whole
  test run to 13.5 s; in a person's state folder, milliseconds either way),
  and a folder under `slots` whose name is no slot's no longer ends the start.

The tests:

- **The python suite's cut classes hold no less.** `test_d24`'s two classes run
  the daemon's clock at a quarter and wait in tenths (47 s to 25 s): the tests
  lens' thirteen mutants of pass 24 against the cut file: seven killed, and
  the other six live against the UNCUT file too. `test_d17`'s walk puts
  twenty-five odd lines into one file (10.3 s to 5.6 s): d26's four mutants
  die on it as on the uncut. `test_d18.EveryOddLine` and
  `test_d19.NumbersJsonHasNoWordFor` are not cut: at their floor. The tests'
  daemons no longer walk the whole state folder as they start (`test_bridge.py`
  `TIDY`, `TIDIED`; `test_d26_time.py` holds the real tidying by name): 58 such
  threads lived on behind one test file. Whole run: 583.9 s to 434.4 s, two
  runs at different load (some 80 s either way).
- **What never to plant** (d26's own word). A mutant of the sweep in a copy of
  `tools/test.sh` that widened its prefix to every run's folder
  (`/tmp/mc-t-`) ran for one run of four tests, 21:26:40 to 21:26:55 UTC on
  2026-11-24, and ended every process on the machine that worked under a
  `/tmp/mc-t-*` folder: other fixers' runs of that minute. A red run of that
  minute is run again before it is believed. Mutants of a sweep stay inside
  this run's own name; the decoy test kills the wide one. And two mutants of
  the same length planted in the same second run the kept bytecode of the
  first (the loader knows a source by its second and its size): give each
  planted file a time of its own.
- **The stand-in far side has the real one's shapes** (`test/stubs/far.mjs`,
  held by `test/test_d26_far.py`, which runs the real `bridge.py status`,
  `send.py` and `tail.py`): `status` is `{alive, meta, log, start}`, always
  `start`; a send to no daemon says "the pane's helper is not running: [Errno
  2] No such file or directory"; a read's header is `{from, o, n, alive, g,
  c}`; a daemon that is going answers GOING to `user`, `bash`, `cd`,
  `control`, `trust`, `restart`, `rewind`, `interrupt` and `ok` to `status`,
  `detach`, `stop`. Left: `meta` of a dead slot (some twenty fields in the
  real one), a living daemon's `status` (`{ok, meta}`), a going daemon's
  hand-over.
- `tools/test.sh`: a signal between the start of what it runs and the keeping
  of its number still ends the run (`launching`); every end sweeps (`sweep`).

Live facts added (seen in the test app unless said):

- A terminal at its trust question, before its prompt, is no agent in the
  app's list; at its prompt it is.
- `hc kill` of a pane's stand-in while a terminal is zoomed over the tab leaves
  the zoom and the keyboard on the terminal; so does the mod's write of the
  layout within two seconds.
- A reload of the mod while a terminal has the conversation: the terminal
  stays over the tab, one agent, the slot's daemon gone; thirty seconds later
  the same; `/exit` there: the native pane focused, a new stand-in the tab's
  agent, the conversation here and idle, "accept edits". The app's `errors`
  empty throughout.
- The list: "/res" shows `/restart`, `/resume`, `/deep-research`, then `/clear
  (reset)` last; "/up" shows `/update` and `/upgrade` marked "terminal?" and
  `/powerup` "terminal".
- Read in 2.1.331's text, not run: `version`, `wellbeing` and `pause-memory`
  say `isEnabled:()=>!1`; 67 of its 115 commands carry an `isEnabled` or
  `isHidden` function; it runs `/doctor` headless and has no `/vim`;
  `--dangerously-skip-permissions` is tried before `--permission-mode`;
  `manual` is its word for default; `rule` and `permissionPromptTool` never
  carry a text.
- Not known: whether a far terminal dies with the ssh link (then 26R3 is the
  usual case after the Mac sleeps); whether the app's `terminals()` ever
  misses a live terminal for a look (`endedBy` and `BACK_MS` are built for
  it); which of `init` and the commands' list a real start says first.

Working:

- **One owner for a ground, the walk first, the design written down.** Four of
  the wave's nine mediums were made by the patches before it (26B1, 26H1,
  26R1: w25; 26B2: fold25b). The wider walks said how much was wrong before a
  line was changed: 77 of 80, 64 of 300. PLAN.md, "Rules of the loop", has the
  wave's lessons.
- **One conflict by meaning** at the merges: list26's oracle did not know
  term26's mark "terminal?" (3 red in the first whole run, two of them that).
- **Whole runs** (the ledger, "Pass 26's first wave merged"): node 6,020 tests,
  6,020 pass, 0 fail, 0 todo; python 1,764 OK in 431 s, no traceback; lint 0.
  The first with nothing red and nothing put off. Open from it: 26A7
  (`test/a24-walk.test.mjs` fresh seed 67103061, twins: "layout: a stand-in's
  block has room (undefined, max 0)"; once, not in the second run).
- **Which of the wave's faults are in the installed build** (docs26, by the
  reviewers' probes run on a copy of c2e9892's tree under `/tmp/mc-docs26`):
  `p26f-ctrlo` shows 26H2 there (Ctrl+O takes the row read off the page; a
  second Ctrl+O brings it back, where b24d673 landed him at the end);
  `p26b-slide` shows no 26B2 there (the page keeps its first row and grows 40
  to 70 children, the view sent 30 times: w25's finding); `p26b-dead` shows no
  26B1 (0 dead clicks of 5 in every case). 26H1, 26P1, 26B4 and 26S4 rest on
  w25's code, which was never installed.

The seventeenth install still waits:

- The Mac had not answered at 00:40 UTC on 2026-11-25. Dor's panes keep the
  sixteenth install (c2e9892).
- What waits in `mod/` since c2e9892: 23 files, 2,950 lines added, 608 removed
  (`git diff --stat c2e9892..HEAD -- mod`): the eleven of before and
  `agent.js`, `agentabsent.js`, `agentlists.js`, `asks.js`, `findbar.js`,
  `format.js`, `input.js`, `sheets.js`, `standin.js`, `store.js`, `tools.js`,
  `workflow.js`. The biggest since the fifteenth (35 files; the sixteenth was
  14).
- Pass 26's second wave (thermo, the tests lens twice, then words) runs over
  the six fixers' work, by the main session's word; the ledger has nothing of
  it yet.
