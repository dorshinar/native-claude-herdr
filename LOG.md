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
