# Log

Newest at the bottom. Findings, decisions, gotchas. Dates are 2026-11-17/18 (night run).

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
  `<bash-input>` / `<bash-stdout>` user messages with `shouldQuery: false` (they land in the
  transcript and start no turn).
- Headless sessions are not written to Claude Code's `history.jsonl`: the up arrow walks the
  conversation's own prompts first.
- Once, a pane's read loop went silent with no error (no tail running, nothing rejected),
  after other panes of the mod were closed. Not reproduced. The loop now carries a
  generation and a watchdog: silent for 24 s, or 4 s after a send, and a new loop takes over.
- A stale daemon (older bridge.py) is replaced when the session rests; "starting" counts as
  resting, and `initialize`'s `session_state` now sets the daemon's state.
