# For the morning

## What happened

The night run stopped at 16:29 on 2026-11-17, minutes after you left, and resumed at 08:14 on
the 18th when you wrote. So this is a few hours of work, not a night's. PLAN.md has the phases,
FEATURES.md the full list with status, LOG.md every finding.

## How to try it

Installed at `~/Code/dotfiles/herdr-app/mods/my-claude`, linked into
`~/.config/herdr-app/mods/`. Your layout, keys and my-composer are untouched.

Open a native Claude tab in the selected space (its folder, its machine), from a Mac terminal:

```bash
herdr-app do tab.new --name claude --mod my-claude
```

A key for it, if you want one (keys.json, `global`):

```json
"cmd-shift-j": { "command": "tab.new", "args": { "mod": "my-claude", "name": "claude" } }
```

With explicit props (scripts, a second native pane in the same tab):

```bash
herdr-app do tab.new --name claude --mod my-claude \
  --props '{"slot":"wz-123","cwd":"/path/on/that/machine","machine":"dorshinar-herdr","resume":"<session id>"}'
```

- `slot`: a name of your choice (a-z 0-9 - _), one per pane. Without props a pane is known
  by its tab, so only one prop-less native pane per tab.
- The session is an ordinary Claude Code session: `claude --resume <id>` in a terminal
  continues it, and `/resume` in the pane lists the folder's sessions (terminal ones too).
- The daemon behind a pane is an hc terminal on Claude's machine named `mc-<slot>`:
  `hc read mc-<slot>` shows its short log. It stops itself 30 minutes after the last look
  when Claude is idle; the next message wakes it and resumes the conversation.

In the pane: Enter sends, Shift+Enter new line, Esc stops Claude (or answers a prompt
"no"), Shift+Tab next mode, `/` commands, `@` files, Cmd+V or drop for pictures, 1 2 3 on a
prompt. `/help` lists the pane's own commands.

## Could not test (needs you)

- **Real keyboard and mouse on macOS.** The Mac sandbox window is in the background, so there
  I drove the pane by commands. Typing, arrows in lists, clicks, wheel and drag were tested
  only in the Linux sandbox on the cloudtop (fake X input).
- **Cmd+V of a picture.** Uses my-composer's `clipboard.jxa`. Attaching by path, the copy to
  the cloudtop and Claude reading it are tested on the Mac; the clipboard read itself is not.
- **Sound and notification** when Claude finishes or needs you in a pane you are not looking at.
- **Bold and italic in markdown.** They showed no weight change on Linux; look once on the Mac.

## Known gaps

See FEATURES.md for the full status. The larger ones:

- Mermaid is shown as source, not drawn yet.
- `!` shell commands are sent to Claude as text, not run directly.
- Herdr's sidebar does not know a native pane's status (working / needs you).
- Pictures in an old conversation (resume) show a placeholder, not the picture.
- In your layout the pane frame is my-composer, which draws its head line ("my-claude") in a
  60 px band under the pane.
