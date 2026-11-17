# Feature list

Everything Claude Code shows or accepts, and where it stands in `my-claude`.
Priority: **P0** must work for the pane to be usable, **P1** expected, **P2** nice, **P3** rare.
Status: `todo`, `part` (partly), `done`, `later` (not tonight), `n/a` (makes no sense natively).
Sources: the host protocol schemas (`ref/protocol`), the init and commands of a real session,
the TUI's own behaviour, and my-composer.

## A. Session lifecycle

| # | Feature | P | Status |
|---|---|---|---|
| A1 | Start a new session in a folder, on this machine or a remote one | P0 | todo |
| A2 | Session survives app restart, ssh drop, mod reload (daemon + log replay) | P0 | todo |
| A3 | Resume a session by id; history shown from the transcript file | P0 | todo |
| A4 | Resume picker: sessions of this folder with title, first prompt, age, size | P1 | todo |
| A5 | `/clear`: new session, old one stays resumable | P1 | todo |
| A6 | Continue most recent session of the folder | P1 | todo |
| A7 | Fork session (`--fork-session`) | P2 | todo |
| A8 | Rename session; title shown in the header (`session_title_changed`) | P1 | todo |
| A9 | Hand-off: open this session in a terminal (`claude --resume`), and the reverse | P1 | todo |
| A10 | Claude process died / bridge died: clear message, one-click restart | P0 | todo |
| A11 | Auth problems (`auth_status`), not logged in | P1 | todo |
| A12 | Rewind / checkpoints (`rewind_files`, message selector) | P2 | todo |
| A13 | Export conversation / copy last response | P2 | todo |
| A14 | Extra working directories (`/add-dir`), move session (`/cd`) | P3 | todo |
| A15 | Worktree sessions (`EnterWorktree`/`ExitWorktree` shown; `--worktree` start) | P3 | todo |

## B. Composer

| # | Feature | P | Status |
|---|---|---|---|
| B1 | Local typing, multiline (Shift+Enter), auto-grow, wraps | P0 | todo |
| B2 | Enter sends; draft kept per pane across reloads | P0 | todo |
| B3 | Send while Claude works: message is queued, shown as queued, cancellable | P0 | todo |
| B4 | Stop (Esc / button): interrupt, with queued messages cancelled or kept | P0 | todo |
| B5 | `/` menu: commands and skills from the live session (name, hint, description, source) | P0 | todo |
| B6 | `@` file mention with fuzzy search on Claude's machine (`file_suggestions`) | P0 | todo |
| B7 | Paste or drop images; thumbnails; sent as image blocks | P0 | todo |
| B8 | Attach files by drop / paste (copied to Claude's machine, sent as paths) | P1 | todo |
| B9 | Prompt history with ↑ ↓ (Claude Code's own history of the folder) | P1 | todo |
| B10 | `!` bash mode: run a shell command, output into the conversation | P1 | todo |
| B11 | `#` memory shortcut / `/memory` | P3 | todo |
| B12 | Permission mode switch (Shift+Tab cycle and a picker): default, accept edits, plan, auto, bypass | P0 | todo |
| B13 | Model picker (`list_models`, `set_model`), fast mode | P1 | todo |
| B14 | Effort / thinking level picker (`/effort`, `set_max_thinking_tokens`) | P1 | todo |
| B15 | Prompt suggestions (`prompt_suggestion`): ghost text, Tab accepts | P2 | todo |
| B16 | Argument hint for the command being typed | P1 | todo |
| B17 | `@agent` mentions, MCP resource mentions | P3 | todo |
| B18 | Large paste folding (`[Pasted text +N lines]`) | P2 | todo |
| B19 | Side question (`/btw`) without touching the conversation | P3 | todo |
| B20 | Vim mode, custom keybindings | P3 | later |
| B21 | Voice dictation | P3 | n/a |

## C. Transcript

| # | Feature | P | Status |
|---|---|---|---|
| C1 | User messages (text, images, attachments, slash command invocations) | P0 | todo |
| C2 | Assistant text, streamed token by token, as markdown | P0 | todo |
| C3 | Markdown: headings, lists, links, bold/italic, inline code, quotes, rules | P0 | todo |
| C4 | Code blocks: monospace, syntax colours, language label, copy | P0 | todo |
| C5 | Tables | P1 | todo |
| C6 | GitHub alerts (`> [!NOTE]`, `[!WARNING]`...) | P2 | todo |
| C7 | Mermaid, drawn natively: flowchart, sequence, pie, bar/line chart, gantt, state, others fall back to source | P1 | todo |
| C8 | Thinking: streamed, collapsible, "Thought for Ns", token estimate, redacted thinking | P0 | todo |
| C9 | Working line: spinner, the thinking phrases (verbs), elapsed time, tokens, "esc to interrupt" | P0 | todo |
| C10 | Turn footer: duration, cost, tokens (`result`, `turn_duration`) | P1 | todo |
| C11 | Auto-scroll that sticks to the bottom unless the person scrolled up; "jump to latest" | P0 | todo |
| C12 | Select and copy text | P1 | todo |
| C13 | Links open in the browser; file paths open in Herdr's file viewer | P2 | todo |
| C14 | Images in the conversation (sent ones, tool results) | P1 | todo |
| C15 | Compaction: boundary marker, summary, progress while compacting | P1 | todo |
| C16 | System notices: informational, notification, local command output, api retry, model fallback, refusals, rate limits | P1 | todo |
| C17 | Errors: API error, tool error, `result` error subtypes (max turns, budget, execution error) | P0 | todo |
| C18 | Hook activity: started / progress / response, stop-hook summary, blocked prompt reason | P2 | todo |
| C19 | Memory: recalled / saved banners | P2 | todo |
| C20 | Long sessions stay fast (windowed rendering, "show earlier") | P1 | todo |
| C21 | Interrupted marker (`[Request interrupted by user]`) | P1 | todo |
| C22 | Plugin UI lines (`ui_status`, `ui_toast`, `ui_log`, `ui_notify`) | P3 | todo |
| C23 | Output styles (shown in header; `/output-style`) | P2 | todo |

## D. Tools (each: compact row while running, result, expandable detail)

| # | Tool | P | Status |
|---|---|---|---|
| D1 | Generic fallback: name, input JSON, result text, error state, duration | P0 | todo |
| D2 | Bash: command, description, streamed/long output folded, exit state, background shells | P0 | todo |
| D3 | Read: path, line range; images shown | P0 | todo |
| D4 | Edit / MultiEdit: unified diff with line numbers | P0 | todo |
| D5 | Write: new file preview / diff | P0 | todo |
| D6 | Glob / Grep: pattern, counts, matches | P1 | todo |
| D7 | WebFetch / WebSearch: url or query, sources | P1 | todo |
| D8 | Task / Agent (subagents): nested transcript, live progress, usage, background | P1 | todo |
| D9 | TodoWrite / TaskCreate / TaskUpdate / TaskList: checklist, pinned current list | P1 | todo |
| D10 | Skill: which skill ran | P1 | todo |
| D11 | AskUserQuestion: see E2 | P0 | todo |
| D12 | ExitPlanMode / EnterPlanMode: see E3 | P0 | todo |
| D13 | MCP tools (`mcp__server__tool`): server, tool, input, text/image results | P1 | todo |
| D14 | NotebookEdit | P2 | todo |
| D15 | ToolSearch, ListAgents, SendMessage, Monitor, TaskStop, TaskGet | P2 | todo |
| D16 | Workflow: phases and agents (`workflow_phase`, `workflow_agent`) | P2 | todo |
| D17 | Cron / ScheduleWakeup / scheduled task fire | P3 | todo |
| D18 | Tool progress (`tool_progress`: elapsed time on long calls), tool use summaries | P1 | todo |
| D19 | Parallel tool calls grouped; collapsed "N tool calls" work log per turn | P1 | todo |

## E. Prompts that block Claude

| # | Feature | P | Status |
|---|---|---|---|
| E1 | Permission request: what, why (`decision_reason`), allow once, always allow (suggestions), deny, deny with feedback; edited input | P0 | todo |
| E2 | AskUserQuestion: single / multi select, "other" free text, several questions, previews | P0 | todo |
| E3 | Plan approval (ExitPlanMode): plan as markdown; approve (auto-accept / manual), keep planning with feedback | P0 | todo |
| E4 | MCP elicitation (form and URL mode) | P2 | todo |
| E5 | `request_user_dialog` (generic host dialogs) | P3 | todo |
| E6 | Withdrawn prompts (`control_cancel_request`) disappear | P0 | todo |
| E7 | Auto-denied tools shown (`permission_denied`) | P1 | todo |
| E8 | Permission rules viewer (`list_permission_rules`) | P3 | todo |

## F. Status and meta

| # | Feature | P | Status |
|---|---|---|---|
| F1 | Header: title, folder, branch, machine, model, permission mode, output style | P0 | todo |
| F2 | Context window meter (`get_context_usage`), auto-compact warning | P1 | todo |
| F3 | Cost and token usage of the session (`get_session_cost`, `result`) | P1 | todo |
| F4 | Plan usage / rate limits (`get_usage`, `rate_limit_event`) | P2 | todo |
| F5 | MCP servers and their state (`mcp_status`), reconnect / toggle | P2 | todo |
| F6 | Background tasks list (`background_tasks_changed`), stop, read output | P1 | todo |
| F7 | Connection state: connecting, live, reconnecting, offline (with last error) | P0 | todo |
| F8 | Session info: id, version, tools, plugins, skills, agents, memory paths | P2 | todo |
| F9 | Status line (the user's `statusLine` command) | P3 | later |
| F10 | VCS state changes (branch in header refreshes) | P2 | todo |

## G. Slash commands

Headless Claude accepts these as plain messages: skills, custom and plugin commands, and the
built-ins `/clear /compact /config /context /effort /fast /model /mcp /rename /usage
/output-style /autocompact /init /recap /goal /reload-plugins /reload-skills /security-review
/insights`. TUI-only screens get a native equivalent or a hand-off to a terminal.

| # | Feature | P | Status |
|---|---|---|---|
| G1 | Pass-through commands work and show their output (`local_command_output`) | P0 | todo |
| G2 | Native: `/clear`, `/resume`, `/model`, `/effort`, `/rename`, `/context`, `/usage`, `/copy`, `/export`, `/help`, `/status`, `/mcp` | P1 | todo |
| G3 | Unsupported TUI-only command: say so and offer "open in terminal" | P1 | todo |
| G4 | Command list updates live (`commands_changed`) | P1 | todo |

## H. Herdr integration

| # | Feature | P | Status |
|---|---|---|---|
| H1 | Mod pane: split, zoom, close, focus like any pane; state saved with the tab | P0 | todo |
| H2 | Commands for keys: open in new tab / split, focus box, stop, mode, model, new, resume | P1 | todo |
| H3 | Needs-you and finished: notification + sound when not looked at | P1 | todo |
| H4 | Agent status visible to the sidebar (space / tab status) | P2 | todo |
| H5 | Theme-following colours, the user's fonts, zoom | P0 | todo |
| H6 | Works local (Claude on the Mac) and remote (any hc machine) | P0 | todo |
| H7 | Does not touch my-composer or the live layout | P0 | todo |

## I. Keyboard

| # | Feature | P | Status |
|---|---|---|---|
| I1 | Enter send, Shift+Enter newline, Esc stop / close menu, ↑ ↓ history or menu, Tab complete | P0 | todo |
| I2 | Shift+Tab cycle permission mode | P0 | todo |
| I3 | Cmd+V image paste, drop files | P0 | todo |
| I4 | Answer prompts from the keyboard (1/2/3, Enter, Esc) | P1 | todo |
| I5 | Scroll keys (PgUp/PgDn/Home/End), expand/collapse all (Ctrl+O), toggle thinking | P2 | todo |
