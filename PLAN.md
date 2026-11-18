# my-claude: a native Claude UI inside Herdr

Goal (from Dor, 2026-11-17 evening): a native UI for Claude Code that runs inside Herdr, feels
smooth over ssh, and supports everything Claude supports. Lives alongside `my-composer`, which
must stay untouched. UI only: Claude Code itself stays the engine.

Working copy: `~/Code/herdr-my-claude` on the cloudtop (this repo, local commits only).
Installed to: `~/Code/dotfiles/herdr-app/mods/my-claude` on dorshinar-mac, symlinked from
`~/.config/herdr-app/mods/my-claude` (same as the other `my-*` mods). Not activated in the live
layout by me: activation is a morning step (see MORNING.md).

## Architecture

```
dorshinar-mac (Herdr app)                      Claude's machine (cloudtop, or the Mac itself)
┌───────────────────────────┐  exec, long-poll  ┌──────────────────────────────────────┐
│ mod my-claude (gpui-kit)  │ ───────────────►  │ bridge.py  (python3, stdlib only)    │
│  store.js   events→state  │  through hc core  │  daemon per pane ("slot")            │
│  view/*     transcript    │ ◄───────────────  │  runs: claude -p --input-format      │
│  composer   typing local  │   new event bytes │        stream-json --output-format   │
│  dialogs    permissions   │                   │        stream-json (host protocol)   │
└───────────────────────────┘                   │  events.jsonl  append-only log       │
                                                │  sock          commands in           │
                                                └──────────────────────────────────────┘
```

- Typing never crosses the wire. Only a finished message does (one `exec`).
- Output streams as token deltas. The mod long-polls `bridge.py tail <slot> <offset>`; the call
  blocks on the remote until there are new bytes, so there is no busy polling.
- The daemon outlives the app and ssh drops. On reconnect the mod reads the log from its offset.
- Sessions are ordinary Claude Code sessions (same transcript files), so `claude --resume <id>`
  in a terminal continues a native session and the native UI can resume a terminal one.
- Protocol reference: `ref/protocol/*.txt` (297 schemas with descriptions, extracted from the
  2.1.326 binary). Recorded real streams: `fixtures/*.jsonl`.

## Files

| File | What |
|---|---|
| `mod/main.js` | the pane: wiring, layout, commands |
| `mod/bridge.py` | daemon on Claude's machine + its commands (ensure, send, sessions, files, prompts) |
| `mod/tail.py` | the log reader the pane runs many times a second (kept tiny) |
| `mod/transport.js` | bridge install, daemon start through `hc run`, the pool of waiting tails, uploads |
| `mod/store.js` | pure reducer: protocol events → view state |
| `mod/transcript.js` | transcript rows: markdown, code, thinking, tools, diffs, notices |
| `mod/tools.js` | what each tool call says on its row (pure) |
| `mod/markdown.js`, `mod/highlight.js` | text segmenting and syntax colours (pure) |
| `mod/mermaid-layout.js`, `mod/mermaid.js` | diagram parsing and layout (pure), native painting |
| `mod/composer.js`, `mod/input.js` | text box, `/` and `@` lists, attachments, history, controls |
| `mod/asks.js` | permission, question, plan approval cards |
| `mod/sheets.js` | what covers the transcript: resume, session, tasks, usage, context, rewind, file, help |
| `mod/mermaid-scenes.js` | gantt, quadrant, journey, kanban, git graph, timeline (pure); class and ER as graphs |
| `mod/ui.js`, `mod/verbs.js`, `mod/icons/` | small shared parts |
| `test/*.mjs` | node tests for the pure parts, driven by `fixtures/` |
| `tools/sandbox.sh`, `tools/x` | sandbox Herdr on the cloudtop, fake keyboard and mouse |
| `tools/mac.sh`, `tools/install.sh` | sandbox Herdr on the Mac, install next to my-composer |
| `tools/scenario.py`, `tools/b`, `tools/schema.py` | fixture recording, bridge by hand, protocol lookup |

## Phases

Status marks: [ ] todo, [~] in progress, [x] done, [!] blocked (see LOG.md).

- [x] **P0 Probes.** Record protocol fixtures (permission ask, AskUserQuestion, tools, subagent,
      interrupt, slash command, image, resume, plan mode). Bring up sandbox Herdr. Probe the UI
      kit: mod pane props, list vs scroll area, markdown quality, textarea tokens, paint_path.
- [x] **P1 Bridge.** Daemon, event log with coalesced deltas, socket commands, long-poll tail,
      history import on resume, session list, file search, attachments. Tested on the cloudtop.
- [x] **P2 Store.** Reducer + node tests on fixtures.
- [x] **P3 Transcript.** User and assistant messages, streaming markdown, thinking, tool rows,
      working line with the thinking phrases, auto-scroll, turn footer.
- [x] **P4 Composer.** Multiline, send, queue while busy, stop, slash menu, @ files, images and
      files, prompt history, bash mode, mode / model / effort controls.
- [x] **P5 Blocking flows.** Permission card (once / always / deny with feedback), questions,
      plan approval, MCP elicitation.
- [~] **P6 Rich renderers.** Bash, Read, Edit/Write diffs, search tools, web tools, subagents,
      todo and task lists, skills, MCP tools, code blocks, tables, images, mermaid.
- [~] **P7 Sessions.** New, clear, resume picker, fork, rename, compact, context and cost,
      MCP status, model list, rewind.
- [~] **P8 Herdr integration.** Open commands, hand-off terminal ↔ native, notifications and
      sounds, keys, install next to my-composer.
- [~] **P9 Polish.** Performance on long sessions, empty and error states, MORNING.md.

## Rules for myself

- Never test in Dor's live Herdr window. Sandbox only (`tools/sandbox.sh`); see LOG.md.
- `herdr-app check` must pass before a file set is called done.
- If the Mac or the sandbox is unreachable: keep building, add the untested items to MORNING.md.
- Track: tick phases here, feature status in FEATURES.md, findings and decisions in LOG.md.
- Commit to this repo after each working step.

## Next up (in this order)

Read MORNING.md first for the state, LOG.md for the findings that cost time to learn.

Done since the first list (2026-11-18): background work sheet, usage, context, export,
rewind and fork, file view, the other mermaid kinds, scroll keys, hand-off both ways,
a sleeping conversation stays asleep on open, deadlines for every far call, large pastes,
the elicitation form, the status line, sheets for /diff /mcp /permissions /hooks /memory,
branch in the header, /continue, agent mentions. Installed on the Mac.

Third round (2026-11-18): `/skills`, `/agents`, `/cd`, `/add-dir`, `/worktree`, `/btw`,
`/output-style`, the view settling at the end. Installed on the Mac.

1. Whatever Dor reports from his real window (keys on macOS, Cmd+V, long sessions).
2. Sidebar status: `my-spaces` could read `shared("my-claude.status")`. His mod: ask first.
3. What is still `part` in FEATURES.md needs something this machine does not have: plugin
   UI lines (a plugin that sends them), WebSearch and plan limits (not on Vertex), an auth
   failure, `request_user_dialog`, Cmd+V on the Mac itself.
4. Vim mode (the only feature not built).
5. A workflow's agents in a conversation opened again: the progress is not in the session
   file; the run's folder (`transcriptDir` in the tool result) has it.

Frame cost was measured again (2026-11-18): 3 to 5 ms a frame while a 150-line answer
streams, 10 to 14 ms for a frame that draws every row anew. Nothing to do there.

Working loop: edit `mod/`, `node --test test/`, `tools/sandbox.sh sync`, look with
`tools/sandbox.sh shot <name>` (keys and mouse: `tools/x`), then `tools/install.sh` to update
the Mac. Commit after each working step. A new fixture from a markdown answer:
`tools/mkfixture.py answer.md fixtures/name.jsonl`.
