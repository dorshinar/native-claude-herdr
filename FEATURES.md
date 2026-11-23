# Feature list

Everything Claude Code shows or accepts, and where it stands in `my-claude`.
Priority: **P0** must work for the pane to be usable, **P1** expected, **P2** nice, **P3** rare.
Status: `part` (partly), `done` (works, checked in a sandbox), `later` (not built), `n/a` (makes no sense natively).
What "checked" means for each area is in MORNING.md: some things were tried only on Linux, or only by command.
Sources: the host protocol schemas (`ref/protocol`), the init and commands of a real session,
the TUI's own behaviour, and my-composer.

Counts on 2026-11-23: 109 done, 7 part, 4 n/a. The rows say what the repo's code does.
The Mac has the fourteenth install of 2026-11-23, which lacks the fixes of review passes
19 and 20: where a row says "not installed yet", that part waits for the fifteenth
install (A2, A4, B1, B2, B10, C7, D10, D17, E1, F6, H9, I1; MORNING.md, "What is
installed where" and "What waits for the fifteenth install").
Words: the pane is the native Claude view; the daemon is the pane's helper on Claude's
machine; a slot is the name a pane's conversation is kept under; a card is the box in
which Claude asks something; a sheet covers the conversation for a while.

## A. Session lifecycle

| # | Feature | P | Status |
|---|---|---|---|
| A1 | Start a new session in a folder, on this machine or a remote one | P0 | done |
| A2 | Session survives app restart, ssh drop, mod reload (daemon + log replay). After an update of the pane (an install) a resting conversation is started again into the new helper; one whose daemon holds something that would end with it keeps the older helper until that has ended, and the pane says so once, in the line over the box: "The pane was updated. This conversation is updated too once the "!" command that still runs has ended, or after /exit (which ends that command)."; for Claude's work in the background "…once Claude's work in the background has ended, or after /exit (which ends that work)."; for a loop or a schedule "…once no loop or schedule is left, or after /exit (a loop ends with it)."; Send now's line then names it too ("Send now comes once the "!" command that still runs has ended (or after /exit): the conversation was started before the pane was updated") (the "!" command's line seen in the test app, the others by tests; the lines are not installed yet) | P0 | done |
| A3 | Resume a session by id; history shown from the transcript file, also what stands before a compaction made in the middle of a turn. A damaged file does not keep the resume stuck: a line that cannot be read back costs at most the history shown, never the start, and one line says what is missing ("A message of this conversation could not be read back from its file and is missing here; Claude has it all the same.", "A part of this conversation could not be read from its file, and something may be missing here; Claude has it all the same.", or "This conversation could not be read back from its file and is not shown here; Claude has it all the same."); a cost in the file that is no number no longer leaves the pane reading the history (by tests; the three lines not seen in the pane) | P0 | done |
| A4 | Resume picker: sessions of this folder with title, first prompt, age, size; one odd file in the folder (a link to nowhere under a conversation's name, a file with a line of another shape) is left out, and the others are listed (it emptied the list, and `/continue` failed); a session id that begins with a dash is refused: a file named like an option of Claude Code's (`--dangerously-skip-permissions.jsonl`) is not listed and not found, and a start that names it is refused (by tests; not installed yet) | P1 | done |
| A5 | `/clear`: new session, old one stays resumable | P1 | done |
| A6 | Continue the most recent session of the folder (`/continue`) | P1 | done |
| A7 | Fork session (`/fork`, or from a message in `/rewind`) | P2 | done |
| A8 | Rename session; title shown in the header (`session_title_changed`) | P1 | done |
| A9 | Hand-off: open this session in a terminal (`claude --resume`), and the reverse; the terminal's Claude Code gets the pane's environment, model and mode, and my-claude's rule that it may not write in my-claude's own folder (not where the tab names its own `--settings`: /terminal says so); refused, with the reason, right after "Go back" or /fork (before the next message) and when the conversation is already open in a terminal | P1 | done |
| A10 | Claude process died / bridge died: clear message, one-click restart; a slot's folder or one of the daemon's own files that is a symlink, a pipe or a second name of another file is refused, with a line that says what it is and what to remove | P0 | done |
| A11 | Auth: `auth_status` (a login command running, its failure), nobody logged in (one card that points at `/terminal`) | P1 | done |
| A12 | Rewind to before a message: code (file checkpoints), conversation, or both; message picker; a message sent while Claude worked has no checkpoint: the sheet says so and offers the conversation only; a skill or project command is offered too; not to before the last compaction (those rows are dimmed: code only) | P2 | done |
| A13 | Export the conversation (`/export [file name]`: clipboard and a file), copy the last answer (`/copy`, `/copy n` the nth-last), copy your own messages and any code block | P2 | done |
| A14 | Extra working directories (`/add-dir`), move session (`/cd`, with the trust question for a folder never used) | P3 | done |
| A15 | Worktree sessions (`EnterWorktree`/`ExitWorktree` shown; `/worktree [name]` or `opts.worktree` starts one) | P3 | done |
| A16 | A folder Claude Code never worked in is asked about before the first start ("Trust and start"); the yes reaches Claude Code before the conversation starts, the home folder is asked each time; a folder whose `.git` (or a parent's) is a pipe no longer holds the start: such a file is opened only where it is a plain file | P1 | done |

## B. Composer

| # | Feature | P | Status |
|---|---|---|---|
| B1 | Local typing, multiline (Shift+Enter), auto-grow, wraps; a key in a very large box stays cheap (what the key put in is found by slices: 0.4 ms at 200 KB, it was 2.6; measured in node; not installed yet) | P0 | done |
| B2 | Enter sends; the draft, long pasted texts and a message on its way are kept per conversation (the pane's slot) across reloads and restarts of the app (`mod/kept.js`); closing the pane removes them, files unused for 30 days go; one read too late waits aside for an empty box. A key that sends acts on the box as it was when pressed, plus a paste that was already on its way (a Mac reads a paste from the clipboard, slowly at times), and a paste never turns the Enter into another kind of act: what a paste alone made into a "/" command or a "!" line is not carried out. Where that does not hold nothing is sent or run, the box stays and a line says why: "Not sent: the paste is still being read. Press Enter again once it is in the box." (the read goes on past 1.5 s; over an empty box too), "Not sent: the paste was still being read. Look at the box, then press Enter again." (the box is no longer the one of the press; the installed build's line ends "Press Enter again."), "Not sent: the paste could not be read. Press Enter again to go on without it." (the read brought nothing). One rule for Enter, the send button, Ctrl+Enter and the scripted `send` / `sendnow`; a file that was attached already and is pasted again does not hold the Enter (by tests: these states exist on a Mac only). A paste over selected text takes its place also when Enter comes inside the clipboard's read (it landed in front of what was selected: "fix the bug in [foo]" with "bar" pasted sent "fix the bug in barfoo"); and after such an Enter a "/" line or a "!" line runs only where each paste added to the line he pressed on, behind what he began it with: a paste over a selection in such a line, one in front of his command or one behind a bare "/" or "!" gives "Not sent: the paste was still being read. Look at the box, then press Enter again." with the box as the paste made it, and so does a file pasted into a "/" line or a "!" line ("!cat" went to Claude as words, with the file); two pastes keyed over one selection land one behind the other (the second landed inside the first); the box put back after an Enter that was not to send keeps a folded paste whose token the Enter's break had touched (by tests; it rests on the kit's Enter writing its break over what is selected, not seen on a Mac). Enter over a selection that is exactly one line break does not send or run the text from before his last edit ("!echo x y z" with "y" replaced by a line break, the break selected, Enter: `echo x y z` ran; seen live in the test app, and seen mended there) (not installed yet) | P0 | done |
| B3 | Send while Claude works: message is queued, shown as queued, cancellable | P0 | done |
| B4 | Stop (Esc / button): interrupt; queued messages are cancelled and come back to the box; background work goes on | P0 | done |
| B5 | `/` menu: commands and skills from the live session (name, hint, description, source) | P0 | done |
| B6 | `@` file mention with fuzzy search on Claude's machine (the daemon lists the folder's files and keeps the list in a cache of its own; where that cache cannot be a file of its own the list still works, slower); files whose names Claude Code would read as two mentions are left out, and the list says how many | P0 | done |
| B7 | Paste or drop images; thumbnails; sent as image blocks | P0 | done |
| B8 | Attach files by drop / paste (copied to Claude's machine, sent as paths); a file whose name cannot be a mention is refused by its name ("Rename it first") | P1 | done |
| B9 | Prompt history with ↑ ↓ (Claude Code's own history of the folder) | P1 | done |
| B10 | `!` bash mode: run a shell command, output into the conversation; only a line typed with "!" is one: a folded paste that begins with "!" (or with a command's name) goes as a message, and words the pane itself puts back in the box never run as a shell line with what stands under them. The "!" typed first is the mark beside the box, not a character in it; Backspace or Esc in an empty shell line leaves it (not Backspace at the start of one that has a command: the kit does not say where the cursor is); Enter in an empty one sends nothing; " !" with a blank before it is words. A shell line entered while a card waits runs and answers nothing: the card still waits (with a file attached it stays in the box, with a line that says why); Esc or a clicked "no" does not take it for the words of the "no". The line is ended whole at its limit ("stopped after 120s"); what it printed is told to Claude with `&`, `<`, `>` as Claude Code's own "!" writes them, and reads back right. It starts no turn: Claude answers nothing after it (the terminal's does by default, `respondToBashCommands`: the session's call since 2026-11-23, not changed so far). A job a line left running with its output attached (`!npm run dev &`) counts as work: the conversation's daemon does not rest, is not replaced at an install and is not put to sleep while the job lives (up to a day unread; it ended with the daemon, unsaid, at every install's reload, half an hour after its tab was last shown, five minutes after the pane closed); where the daemon ends all the same (`/exit`, a move to a terminal, the day) the pane's log says which line's job ended ("What `!npm run dev &` left running ended with Claude Code."); a job that left its line's group (`!setsid server &`) is not counted, one whose output goes elsewhere (`>/dev/null 2>&1 &`) outlives the daemon (seen in the test app: the slot's status counts `!sleep 90 &` until the job is over; the line by tests). An install leaves a pane whose daemon holds such a job on the older helper until the job ends, and the pane says so over the box (A2; seen in the test app); what the daemon's end says ended has ended: a job that ignores the first signal is made to leave a second later; a daemon that was ended from outside while it held a job says so at the next start and ends nothing ("What `!npm run dev &` left running may still be running on Claude's machine, or ended with the helper that held it: that helper was ended from outside, and nothing here ends the command now."; by tests) (not installed yet) | P1 | done |
| B11 | `/memory` (sheet). The `#` shortcut is gone from Claude Code itself (2.1 has none) | P3 | done |
| B12 | Permission mode switch (Shift+Tab cycle and a picker): default, accept edits, plan, auto, bypass | P0 | done |
| B13 | Model picker (the models Claude Code names at its start, `set_model`). Fast mode: `/fast` goes to Claude Code, its state is not shown | P1 | part |
| B14 | Effort level picker (`/effort`; only for a model that names levels) | P1 | done |
| B15 | Prompt suggestions (`prompt_suggestion`): ghost text, Tab accepts | P2 | done |
| B16 | Argument hint for the command being typed | P1 | done |
| B17 | `@agent-<name>` mentions in the `@` list. MCP resources: typed as `@server:uri` Claude reads them with its tool; no list, the protocol has none for a host | P3 | part |
| B18 | Large paste folding (`[Pasted text #1 +16 lines]`); a paste whose token was deleted is gone, and a token with no paste holds Enter once and says so | P2 | done |
| B19 | Side question (`/btw`) without touching the conversation, also while Claude works; follow-ups | P3 | done |
| B20 | Vim mode, custom keybindings: not wanted (Dor, 2026-11-18) | P3 | n/a |
| B21 | Voice dictation | P3 | n/a |
| B23 | Send now: a waiting message reaches Claude at once (click, Ctrl+Enter, `my-claude.sendnow`); shown as Claude Code answers | P1 | done |
| B22 | Ghost text: the box shows what a command takes, dim, after its name (`/cd <folder>`), and the rest of the list's pick; never part of the text | P2 | done |

## C. Transcript

| # | Feature | P | Status |
|---|---|---|---|
| C1 | User messages (text, images, attachments, slash command invocations) | P0 | done |
| C2 | Assistant text, streamed token by token, as markdown | P0 | done |
| C3 | Markdown: headings, lists, links, bold/italic, inline code, quotes, rules | P0 | done |
| C4 | Code blocks: monospace, syntax colours, language label, copy | P0 | done |
| C5 | Tables | P1 | done |
| C6 | GitHub alerts (`> [!NOTE]`, `[!WARNING]`...) | P2 | done |
| C7 | Mermaid, drawn natively: flowchart, state, mindmap, sequence, pie, xy chart, gantt, quadrant, journey, kanban, git graph, timeline, class, ER; other kinds fall back to source; a large diagram stays source until "Draw it": large by its statements (a ";" ends one as a line's end does) and by its longest line, so one with very many statements on a single line is large too (it was laid out inside the row's drawing; by tests; not installed yet) | P1 | done |
| C8 | Thinking: streamed, collapsible, "Thought for Ns", token estimate, redacted thinking | P0 | done |
| C9 | Working line: spinner, the thinking phrases (verbs), elapsed time, tokens, "esc to interrupt" | P0 | done |
| C10 | Turn footer: duration, cost, tokens (`result`, `turn_duration`) | P1 | done |
| C11 | Auto-scroll that sticks to the bottom unless the person scrolled up; "jump to latest" | P0 | done |
| C12 | Select and copy text: Claude's text takes a selection (a double click selects a word; held and dragged on it selects no more: the kit's); what the pane draws itself (the person's own messages, code blocks, tool output, sheets) takes none: a code block and a message have a copy button, a sheet's row of a fact copies its value at a click | P1 | part |
| C13 | Links open in the browser; file paths (tool rows, `path:line` in prose, file links) open in a file view over the transcript | P2 | done |
| C14 | Images in the conversation (sent ones, tool results) | P1 | done |
| C15 | Compaction: boundary marker, summary, progress while compacting | P1 | done |
| C16 | System notices: informational, notification, local command output, api retry, model fallback, refusals, rate limits | P1 | done |
| C17 | Errors: API error, tool error, `result` error subtypes (max turns, budget, execution error) | P0 | done |
| C18 | Hook activity: started / progress / response, stop-hook summary, blocked prompt reason | P2 | done |
| C19 | Memory: recalled / saved banners | P2 | done |
| C20 | Long sessions stay fast (windowed rendering, "show earlier"); a row too slow to draw says so, with "Fold it" / "Try again" | P1 | done |
| C21 | Interrupted marker (`[Request interrupted by user]`) | P1 | done |
| C22 | Plugin UI lines (`ui_status`, `ui_toast`, `ui_log`, `ui_notify`) | P3 | done |
| C23 | Output styles (`/output-style` lists them; shown in `/status`) | P2 | done |

## D. Tools (each: compact row while running, result, expandable detail)

| # | Tool | P | Status |
|---|---|---|---|
| D1 | Generic fallback: name, input JSON, result text, error state, duration | P0 | done |
| D2 | Bash: command, description, streamed/long output folded, exit state, background shells | P0 | done |
| D3 | Read: path, line range; images shown | P0 | done |
| D4 | Edit / MultiEdit: unified diff with line numbers | P0 | done |
| D5 | Write: new file preview / diff; one that changed nothing says "no change", one whose changes Claude Code could not work out says "N lines written" | P0 | done |
| D6 | Glob / Grep: pattern, counts, matches | P1 | done |
| D7 | WebFetch / WebSearch: url or query, sources as links, the search's own summary (real calls) | P1 | done |
| D8 | Task / Agent (subagents): nested transcript, live progress, usage, background agents with their report | P1 | done |
| D9 | TodoWrite / TaskCreate / TaskUpdate / TaskList: checklist, pinned current list | P1 | done |
| D10 | Skill: which skill ran; the row opens to the skill's words, also for a skill an MCP server serves (its row opened to "Launching skill: …"; by tests; not installed yet) | P1 | done |
| D11 | AskUserQuestion: see E2 | P0 | done |
| D12 | ExitPlanMode / EnterPlanMode: see E3 | P0 | done |
| D13 | MCP tools (`mcp__server__tool`): server, tool, input, text/image results | P1 | done |
| D14 | NotebookEdit | P2 | done |
| D15 | ToolSearch, Monitor, TaskStop, ListAgents, SendMessage, TaskCreate / Update / List / Get, worktree tools, wake-ups, findings: all with real calls | P2 | done |
| D16 | Workflow: phases and agents (`workflow_phase`, `workflow_agent`): each agent's state as the terminal tells it (queued, running, done, failed, skipped, blocked, stopped), its kind, model, try, tokens, calls, what it does now or why it failed, a clock while it runs; each phase's done/total; under the row the run's phase and totals; at the end what it returned, what failed and Claude Code's count; the script behind a fold; an ended run stays in Background work; the same after a reload, from the run's file. What it returned shows as the run ends (the daemon reads the run's file with the news of its end, and takes the message to Claude from the session's file: the stream has neither). The call's permission card shows the script as code, the words for the run over it, and under the script everything the call hands it (the args), whole, in the same scrolling box (PgDn reads on; they were cut at 200 characters); a call by name or by file says which, in a title of one line. A click on an agent's line opens that agent in Background work: what it was told, its steps and what it said last, read from its own file (also while it works: "Read again"; a reading again that failed says so beside the button, and the steps say they are as of the last read that worked; an agent that has written nothing yet reads "Nothing written yet: the agent has only begun."). An agent that Claude Code starts again gets a new id: its sheet, where it was open, stays open as an "earlier try", says what became of the agent and has "Open the new try". A paused run has ended, with its own word: "paused" on its row and in Background work, where it is listed with what ended and has no Stop; its agents read stopped, and no clock counts. A run started again (resumed) shows its own result, and the first run's row its own answer. A blocked agent's word and reason are amber, as its dot. The run's clocks go on while Claude rests or a card waits. A run that waits for the usage limit says until when ("waits for the usage limit · resets in 1h 30m", counting down); an agent of it that waits its turn reads "waiting" and no clock counts for it, one that is still at work keeps its word and its clock; a run held because the login changed says "the login changed: continue it from the terminal" on its row and "waiting · login changed" in Background work. Seen with a live run of 2.1.330 (fixtures/workflow.jsonl, fixtures/workflow-run/); the result at the live end, the card and an agent's steps seen live with a second run, the card with long args and the clocks with later ones (2026-11-22); by tests only: "paused", a resumed run, an amber "blocked", a failed "Read again", an earlier try, the wait for the usage limit, the login hold | P2 | done |
| D17 | Cron / ScheduleWakeup / scheduled task fire; a loop that lost its wake-up (its Claude Code stopped) says so, with the /loop line to send again; the daemon stays for a recurring schedule for the age its answer names (`maxAgeMs`, which Claude Code 2.1.330 names for each such job), a year at most; seven days where the answer names none (as Claude Code does); thirty days for a job that never ages and for one first heard of in a list (it was 7 for every one: from day 7 the daemon took itself for one that wakes for nothing, could end itself, and the schedule's turns were missed until the tab was shown again) (by tests; not installed yet) | P3 | done |
| D18 | Tool progress (`tool_progress`: elapsed time on long calls), tool use summaries | P1 | done |
| D19 | Parallel tool calls grouped; collapsed "N tool calls" work log per turn | P1 | done |

## E. Prompts that block Claude

| # | Feature | P | Status |
|---|---|---|---|
| E1 | Permission request: what, why (`decision_reason`), allow once, always allow (suggestions, said in words), deny, deny with feedback (the words in the box go with the "no": exactly what Enter there would give the card, so a line that begins with "/" or "!" is not taken and stays in the box); on a command's card and a Workflow's, Claude's own description of the call is one line after "Claude:", apart from the pane's notes; requests that ask for care start on No; Esc on a card under an open sheet closes the sheet first; an Enter pressed while a paste was still being read answers no card that arrived in that wait, and none that was answered or taken back in it: the words stay, with a line; a "no" that would take the box's words while a paste is still being read is not answered ("Not answered: the paste is still being read. Answer again once it is in the box."); a line above the box that speaks of a card or of an attached file goes when that card or file does. What a card asks a yes for shows its hidden characters written out (`\u{202E}`: text direction marks, characters of no width, the braille blank and the rest of what is drawn as nothing), and a call that holds one huge line with no blank (base64, a data URI) draws at once (its rows took 1.7 s for a megabyte, inside a frame). A skill an MCP server serves (Claude Code 2.1.330 asks for it as `tool_kind:"mcp_skill"`) has a card of its own: the heading "Load this skill?" holds no text of the server's, the skill's name stands in the card's box, "Skill changed." is a warning line of its own where Claude Code's description or the reason begins with it, then "Loads "…"." as a warning where the skill that loads is not the one the call asked for (Claude Code finds a skill by its name, its shown name or an alias), then "From the server "…", version …." from the request's own fields, only for what Claude Code's sentence does not hold already, then what Claude Code says of the skill, then "Text from the server: "…"" for the server's own words of it; a hidden character in any of these is written out (it read "Allow Skill?" and drew none of that; by tests: no such ask was seen; not installed yet) | P0 | done |
| E2 | AskUserQuestion: single / multi select, "other" free text, several questions (option previews are not drawn); answers typed in the box for a card of several questions come back to the box when the card is then skipped ("Skipped: what you typed as an answer did not go. Your words are back in the box."), and so do words a later Enter replaced | P0 | part |
| E3 | Plan approval (ExitPlanMode): plan as markdown; approve (auto-accept / manual), keep planning with feedback | P0 | done |
| E4 | MCP elicitation: a form (text, number, choice, yes/no, checks) and URL mode; a "no" does not take the box's words where the answer carries none: Esc, Decline and Enter leave the words in the box under a form, a link to open or a request with no fields, and Enter there says why nothing went (under a form "Fill in the form above first (Esc cancels it)", else "Not sent: the card above takes no words. Accept or decline it first (Esc declines it).") | P2 | done |
| E5 | `request_user_dialog`: sent only to a host that declares dialog kinds; none are documented, the pane declares none | P3 | n/a |
| E6 | Withdrawn prompts (`control_cancel_request`) disappear | P0 | done |
| E7 | Auto-denied tools shown (`permission_denied`) | P1 | done |
| E8 | Permission rules viewer (`/permissions`: the rules in force, by behaviour and source) | P3 | done |

## F. Status and meta

| # | Feature | P | Status |
|---|---|---|---|
| F1 | Header: title, folder, branch, state, cost, the conversation's color; model, mode and effort in the box; output style in `/status` | P0 | done |
| F2 | Context window meter (`get_context_usage`), `/context` sheet with what fills it | P1 | done |
| F3 | Cost and token usage of the session (`get_session_cost`, `result`); the header's cost goes on over a Claude Code that lost its own count (one that was killed leaves no cost in the session's file) | P1 | done |
| F4 | Session usage per model (`/usage`); plan rate limits (drawn from a recorded reply: none on Vertex) | P2 | done |
| F5 | MCP servers (`/mcp`): state, tools, reconnect, turn off and on | P2 | done |
| F6 | Background tasks (`/tasks`, header chip): list, live output, stop; move a running call to the background; a server's long task is listed ("works outside Claude Code"); a paused task has ended, with its own word ("paused"), and has no Stop; a run that waits for the usage limit reads "waiting · resets in 1h 30m", one held because the login changed "waiting · login changed"; an entry with no start reads "queued", not a clock; the line of a task's end shows `&`, `<`, `>` as they were written; a task that starts again after it ended shows nothing of its first end (its row read "background" over the first run's report, "failed" over it when the second run failed; by tests; not installed yet) | P1 | done |
| F7 | Connection state in the header: connecting, offline (with the last error, and a note in the transcript), asleep, stopped, "cut off", "process stopped", "in a terminal", "not started"; a turn cut off from outside (the helper and Claude Code ended in the middle of it: the machine short of memory, a restart) is said so, not called asleep | P0 | done |
| F8 | Session info: id, version, tools, plugins, skills, agents, memory paths | P2 | done |
| F9 | Status line (the user's `statusLine` command): not wanted, removed (Dor, 2026-11-23). `/config` (also `/settings`) still lists the setting; `/statusline` says that the pane shows none | P3 | n/a |
| F10 | Git branch in the header, refreshed after each turn | P2 | done |
| F11 | "Background work" lists the conversation's agents, running first; Steps shows what each does, thinking included, live; Show in conversation; also in a conversation opened again later (its last steps, and "Show earlier steps" by pages back to where the agent began); a command or Monitor has Output, the others a Summary; a call cut before it ran reads "interrupted", one that ran "stopped" | P1 | done |

## G. Slash commands

Headless Claude accepts these as plain messages: skills, custom and plugin commands, and the
built-ins `/clear /compact /config /context /effort /fast /model /mcp /rename /usage
/output-style /autocompact /init /recap /goal /reload-plugins /reload-skills /security-review
/insights`. TUI-only screens get a native equivalent or a hand-off to a terminal.

| # | Feature | P | Status |
|---|---|---|---|
| G1 | Pass-through commands work and show their output (`local_command_output`) | P0 | done |
| G2 | Native: every command `/help` lists (about forty: `/clear /resume /model /mode /plan /context /usage /copy /export /rewind /fork /tasks /background /diff /mcp /permissions /hooks /memory /skills /agents /plugin /config /stats /release-notes /todos /cd /add-dir /worktree /btw /output-style /color /rename /terminal /status /exit …`); `/effort` is Claude Code's own, with a menu in the box | P1 | done |
| G3 | Unsupported TUI-only command: say so and offer "open in terminal" | P1 | done |
| G4 | Command list updates live (`commands_changed`) | P1 | done |

## H. Herdr integration

| # | Feature | P | Status |
|---|---|---|---|
| H1 | Mod pane: split, zoom, close, focus like any pane; state saved with the tab | P0 | done |
| H2 | Commands for keys (`my-claude.<name>`): open in a new tab, `focus`, `send`, `stop`, `mode` and `mode:<name>` (never bypass), `new`, `resume`, `scroll:…`, `details`, `find`, `history`, `sheet:<command>`, `paste`, `attach:<path>`, `file:<path>`, `sendnow`, `quote`, `fill:<text>`; none answers a card; `send` and `sendnow` go by the Enter's rule while a paste is being read (B2) | P1 | done |
| H3 | Needs-you and finished: notification + sound when not looked at; "finished" only where a turn ended, not where a card went away by itself | P1 | done |
| H4 | Agent status visible to the sidebar: the pane publishes it, `my-spaces` reads it (space row and folded group) | P2 | done |
| H5 | Theme-following colours, the user's fonts, zoom | P0 | done |
| H6 | Works local (Claude on the Mac) and remote (any hc machine) | P0 | done |
| H7 | Does not touch my-composer or the layout files (an open pane adds one zero-size block to its tab: H8) | P0 | done |
| H8 | The pane is one of Herdr's agents (lists, agent keys, Herdr's toasts and sounds) through a stand-in terminal; `agent: false` opts a pane out, `/agent off` every pane (`/status` says since when); a zoomed pane tells Herdr nothing while its window is in front and its tab is shown, at rest and under a card too (no ring over the pane he looks at: by tests, not seen on the Mac); a turn that ends just after he left such a pane is told to Herdr when the ring is due (by tests); two native panes in one tab read the same in the app's list of agents, titled or not: it draws the space and the tab only (left so after a live look on 2026-11-23: `pane.rename` sets the head the app draws over a pane when a tab holds two, nothing in the list); a write of the layout document that meets another writer's change is read again, four writes in a row at most, and is no failure of the pane; a run that goes on while Claude rests reads "Idle" (Herdr's status has no word for background work: left so) | P1 | part |
| H9 | A split key (`pane.split` with `"new": true`; in Dor's keys.json since 2026-11-23: `cmd-alt-j` to the right, `cmd-alt-shift-j` below) opens a new conversation beside the pane you are in, in the same tab, starting in that pane's folder and on its machine; it takes half the room of that pane; several native panes in a tab, each a conversation of its own, kept across a reload. The pane the key makes never holds a conversation, and never shows the tab's: the mod finds it in the app's layout document, which names every pane with its props, and replaces it by a pane with a slot of its own: nothing is guessed by time or order, nothing about it is remembered outside the document, and N presses give N conversations at any key-repeat speed (by tests). Where it cannot be replaced, it says so after two seconds ("The new conversation could not be opened yet: the app's layout could not be read." or ": the app refused the split." or ": the app made no pane for it.", and under it "Trying again."), is tried again five times in its first minute and at the next key, reload or start of the app, and then says "This pane has no conversation of its own. Close it, or press the key again."; one the app did not close says "The new conversation is in the pane beside this one. This pane can be closed." (installed; seen in the test window with the builds before the last simplification: one split beside a terminal, four splits started at once, a reload, two splits in mid-turn; the lines by tests only; not yet by Dor's own key, pressed or held, not in a remote space, not on the Mac). With two native panes in a tab the keyboard stays in the box of the pane it was in across a reload or an install: each copy asks the layout document which pane it is and takes the keyboard only where the app's focused pane is its own (before, the last copy to start took it, and what he typed next went to the other conversation); a key pressed within a second of a reload gives one conversation, up to a second later; a pane left over in a tab of another space is replaced in that space's folder (seen in the test window: the mod's files saved with the keyboard in either pane, and a tab shown again later; letters typed in the first moments of a split go nowhere; not seen: a jump from Herdr's list to each pane's agent, `/agent off`, the app's restart); a pane in a tab of this computer whose Claude runs on a far machine asks the documents of the machines the app lists the mod's panes on first, so its name and the keyboard do not wait for the far machine's answer (with the far link hanging: 20 s), and a second pane opened with a slot another pane has does not go by the other's name for good (by tests; not seen live: it needs a second machine, or two panes on one slot) (not installed yet) | P1 | part |

## I. Keyboard

| # | Feature | P | Status |
|---|---|---|---|
| I1 | Enter send, Shift+Enter newline, Esc stop / close menu, ↑ ↓ history or menu, Tab complete; Enter right after Shift+Enter sends at the first press; a key that is still held down is nobody's new press (it answers, picks and sends nothing more); the mod's keys outlive any write of keys.json: the app builds its keymap anew at every write (a key changed, a blank added, the same bytes, a `touch`) and drops what a mod bound (Tab, ↑ and Esc in the box did nothing), so each pane waits for the write itself and binds its keys again (at once, and each pane once more a moment later; a watch the app let go is asked for again after 30 s), and beside it looks once a second whether the app's keys changed (`mod/keymap.js`; seen in the test window: Tab completes after each kind of write; the installed build has only the look at the app's keys: there a write that changes no key still drops them until a key changes or the mod is loaded again; the wait for the write is not installed yet) | P0 | done |
| I2 | Shift+Tab cycle permission mode; in a field of a card's form it goes to the form's field before, in a sheet's field it does nothing | P0 | done |
| I3 | Cmd+V image paste, drop files | P0 | part |
| I4 | Answer prompts from the keyboard (1/2/3, Enter, Esc); Ctrl+G moves the keyboard between the box and a waiting card; Ctrl+Enter sends now while Claude works | P1 | done |
| I5 | Scroll keys: PgUp/PgDn walk your messages, Shift+PgUp/PgDn top and end; Ctrl+O unfolds every tool call and thought; under a sheet neither moves nor unfolds the conversation behind it (Ctrl+O unfolds on "Background work") | P2 | done |
| I6 | Find (Cmd+F; Ctrl+F on Linux), earlier prompts (Ctrl+R), Ctrl+J, Ctrl+B, Ctrl+V, Esc twice for the rewind list; with the keyboard in a field of a form or of a sheet these bound keys do nothing behind the field (a Mac's paste goes into that field: not yet tried on a Mac) | P2 | done |
| I7 | Quote into the box (`mod/quote.js`): select text in a message (the pane copies it, as the terminal does) and type, or press the Quote button (by the selection; after a double click, at the word; it keeps its own background under the pointer), Ctrl+Q, `/quote`; a whole message by its icon; undoable; never sends; a quoted word that begins with `@` goes in backticks, so a quote never attaches a file; refused while the box holds a command or a shell line | P2 | done |
