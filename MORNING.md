# Where it stands

Last written 2026-11-22, during the fourteenth review pass. PLAN.md has the phases
and what is next, FEATURES.md the full list with status (110 done, 6 partly, 3 n/a),
LOG.md every finding, `tools/reviews/findings.md` every review finding and what was done.

## The Mac has today's build

Installed 2026-11-19 eleven times (15:00 commit 42eb1a8, 15:37 commit 0fa256c, 17:22 commit
78e18a5, 19:22 commit 8337669, 19:29 commit a9aa03a, 20:37 commit 5a55b76, 20:57 commit
c744e49, 21:15 commit 4af6434, 21:36 commit 75deac2, 22:38 commit 0632252, 22:59 commit
e282bf2, by the Mac's clock; `tools/install.sh`), each at a moment all your conversations
rested; each time `herdr-app check` passed and the live app's `errors` stayed empty. The
fifth review pass found things in these builds (the ledger's `# Pass 5`); what the last
build has of its fixes: Enter answers a card only when pressed alone (Ctrl+Enter approved
a card); a digit typed after selecting text is the first letter of your reply, not an
answer to a waiting card; Enter held down no longer sends what it only picked; a restart
no longer brings old drafts or "Back in the box" for a sent message; a sleeping
conversation is not woken by the pane's own clock; a pane does not make up a new
conversation when the app's lists are late; a message or an answer over 16,000 characters
is whole again after a restart of the pane's helper; a command run by a Claude Code in a
terminal can no longer drive a pane's helper (it may ask its status, nothing else);
**selecting text and then typing works again** (from the 17:22 build to the 20:57 one a
selection vanished at once, Ctrl+C copied nothing and the typing went nowhere); a quote
never attaches a file through an "@" in it (the word goes in backticks, and a line says
so); "Show earlier steps" in an agent's steps; a loop that stopped with its Claude Code
says so, with the /loop line to send again; your words and Claude's are whole up to
500,000 characters; "Go back" is offered on a skill; a large diagram stays source until
"Draw it"; a row too slow to draw has "Fold it" / "Try again"; the header says "in a
terminal"; closing a pane removes its draft's files (a quit and a reload keep them).

Since the 21st every command of this session runs in an OS sandbox (the machine's
managed settings): the tests are green in it, and the backup's push is yours to run
(`tools/backup.sh`: ssh).

Merged since the last install and waiting for the review passes to end and for the trial of the
remote helper in a second Herdr on the Mac: the stand-in's script loses no signal any more (each native
pane replaces its stand-in once more when its tab is next shown: two layout writes);
`/terminal` hands the pane's own config, model and mode to the terminal's Claude Code;
the header says "not started" while the folder question is open; a reading loop that
was replaced writes nothing any more (it could make a long conversation be read from
its start a second time); the daemon's and the pane's structure work of the fifth pass
(no behaviour changed).

The sixth review pass (2026-11-20, night) found more, and what is fixed of it waits for
the same install: `/terminal` no longer hands a sleeping conversation's old "bypass
permissions" to the terminal, and is refused right after "Go back" or `/fork` ("send a
message here first": the terminal would show, or write into, the wrong conversation); a
"Go back" whose point no longer holds (the conversation went on elsewhere) is dropped
with a line instead of cutting turns away; a "!" line whose answer was lost is not run a
second time; a pane that only opens no longer starts Claude Code under a helper of an
older build; **the pane's first calls after a reload are asked again after a few seconds
instead of being waited out** (3 to 6 s where it was 11 to 67 s: the likeliest cause of
the slow opening you saw); the helper's source reaches the cloudtop by file (it rode in
one command argument and was 16 KB short of the size Linux refuses, after which no
conversation would have started); a helper survives a disk that is full for a moment and
a socket error; on the Mac a Cmd+V whose call the app drops no longer freezes the box; a
"no" on a card brings your typed words back when the answer could not be sent; the
header says "cut off" over a turn that was cut, not "asleep"; `/fork` says that the pane
now goes on in a copy; typing works without a click after `/terminal` hands back; a
message that only quotes the helper's "characters cut" line is not called cut; a quote
cannot name a file to Claude Code through an opened quotation mark after "@", and does
not go into a "!" line; the Rewind list shows the messages from before the last
compaction dimmed, under a line that says only code can be restored there; the
"@" list leaves out files whose names Claude Code would read as two files and says how
many, and such a file dropped on the box is refused by its name; the mode control shows
what the next start will get. Before that install, one thing must be tried in the second
Herdr on the Mac: the new way the helper reaches a remote machine ran against stand-ins
only.

The seventh pass (2026-11-20, morning) went over all of that again and found what the
night's fixes had opened or left: 5 high, about 14 medium. Fixed and waiting for the
same install: **a long paste that begins with "!" is a message, never a shell line**
(it ran every pasted line; old, found only now), and a pasted text whose first line is
a command's name (`/compact` …) is text too; a key already on its way cannot answer the
folder question or pick in a sheet that just got the keyboard (one rule for every
sheet); `/restart` or `/fork` typed while the first turn after "Go back" runs keeps that
turn; **a message you typed ahead that comes back when Claude Code ends is in the draft
at once, tab shown or not** (a "Not sent" row stays only where no box took the words:
another pane, after a reload; or where Claude Code refused the message or may have run
it); the words of
a "no" survive a reload while the answer is out; **a paste you deleted from the box is
gone** (it stayed kept and could ride out in the next message if the same token text
came back by ↑, a quote or a suggestion): a token with no paste holds Enter once and
says so; a quote of `@,@~/…` names no file (my own fix of the night was too narrow); a
command nested 65 processes deep under Claude Code no longer passes the helper's peer
check; a late line from a Claude Code that was replaced cannot rename the session or
leave a card waiting; "start Claude Code" is one table (what each command does where
none runs), and `/clear` on a sleeping conversation starts Claude Code once, on the new conversation; a diff with a very
long line shows every later line beside its own number; an agent's result that quotes
`<event>` tags makes no false line; a failed "!" line no longer overwrites what you
typed meanwhile, ↑ recalls it; `/terminal` is refused a third way: when the conversation
is already open in a terminal whose Claude Code still runs. Fixed since, and waiting for
the same install: "Go back" is no longer refused for turns a compaction kept; on a slow
link the second asking waits by the megabytes the first can take (the night's "ask
twice" had made a 3.9 MB log take 30 s instead of 12 at 3 s a megabyte; your link,
0.32 s a megabyte, never got there); a turn cut off from outside is "Needs you" in
Herdr until you show its tab, and the pane rings no "done" for it; a "!" line's output
no longer attaches the files it names with "@" (found by pass 8, seen live, fixed).
From passes 8 and 9, waiting for the same install: a blank before a pane command makes
it words (" /clear" goes to Claude as text); a quote is refused while the box holds a
command, and a "/name" inside a quote stands in backticks; a "!" line is ended whole at
its limit, children and all, and says "(stopped after 120s)"; what it prints is kept
by its start and its end, never whole (a `!cat` of gigabytes no longer takes the
machine's memory); messages a Stop gives back stand in the box in the order you typed
them, with no "Not sent" bubble left above, and sent again they go (one was swallowed);
the send button keeps a line break you typed last; `/plan`, `/fork` and `/background`
with a paste behind the name keep the paste a paste (one that began with "!" became a
shell line); Claude Code's file tools and its sandboxed commands cannot write in
my-claude's own folder (`~/.local/state/my-claude`; a command outside the sandbox or
an MCP tool still can, where your mode and rules let it through, behind a card
otherwise): where your tab names no `--settings`, by settings the
pane's helper gives it at the start; where it names some, yours go to Claude Code
exactly as you wrote them and that one rule is given on top once Claude Code runs,
before it reads any message of yours (what Claude Code does by itself before your
first message runs before the rule). At every start Claude Code is asked whether it
holds the rule, and a red line says so if it does not: it refused, the rule is not
among those it lists, or the machine's managed settings allow only their own rules. /terminal gives the terminal's Claude
Code the same rule, and says so where it cannot (a tab that names its own `--settings`).
And a tab's `opts.env` is taken from the tab alone at every start, never from the
slot's kept state. From pass 10: a command of Claude Code's that waited ("/deploy")
comes back alone, or is kept for ↑ with a line, never above your draft; a message that
came back is no longer wiped with the copy of one that arrived after all; a message
Claude Code had started is not given back to be sent twice when it ends before saying
it back; a command that did not go keeps its red bubble until your next send; "Not
sent: no answer" survives a reload as the same message (sent again, Claude Code does
not run it twice); a terminal name still taken no longer costs four seconds at a
start; with two panes on one conversation the keyboard goes to the pane you clicked
also while the other is busy reading, and closing both leaves no agent behind in
Herdr's list. From pass 11: where a message's send got no answer and its words came
back to the box, the pane knows which lines of the box are that message: when the
log shows it arrived after all, only those lines go (your draft, other messages and
files you attached since stay, the cursor too), and no copy and no red "Not sent"
come for a message the log already shows; a message typed ahead when the pane's
helper is killed and started again comes back to the box instead of vanishing; a
message never goes to a Claude Code started after the one it was written for ("Not
sent: Claude Code was started again meanwhile", the words back); two panes on one
conversation each keep their own message on its way across a reload; an agent for a
closed pane on another machine leaves Herdr's list within a minute. From pass 12:
Enter right after Shift+Enter sends (it was taken for the same key still held),
and a held Shift+Enter whose Shift you let go first sends nothing; a word you type
again after its message arrived is yours (it was cut as that message's copy); a "!"
line on its way when the pane is reloaded comes back as a line and runs once; a
message that wakes a conversation whose Claude Code then fails to start comes back
to the box; a "!" typed alone, or a "!" line you had drafted, that comes back above
words you typed since stands there as a paste's token and makes no shell line of
your words (Enter ran them). From pass 13: the same for anything the pane itself puts
back in the box (words of yours that begin with "!" or as a command, above other
words, stand as a paste's token, and a line over the box says so); a command of
Claude Code's ("/deploy") that comes back while you typed something else is not put
over your words: ↑ in an empty box brings it back, and a line says so; a key that
answered a card, picked in a list or sent with Ctrl+Enter counts as held until you
let it go (a held Enter after Ctrl+Enter or after naming the conversation sent what
was in the box); a Write that changed nothing says "no change"; /add-dir no longer
holds the pane while Claude Code is slow to answer; my-claude's own state folder of
a conversation (`~/.local/state/my-claude/slots/…`) is refused where it is a symlink,
with a line that says so (your project folder may be one).
From pass 14: what the pane keeps "where ↑ brings it back" (a command or a "!" line
that did not go while you typed something else) is kept across a reload of the pane
too, and sent again it is the same message, not a second one; a command that was on
its way when a pane closed comes back the same way, not as a token above your draft;
a sentence that begins with a path ("/tmp/out.png looks wrong") is words wherever
the pane puts it back in the box;
when a message's copy is taken out of the box above a line of yours that begins with
"!" or "/", an empty line stays above it and a line says why (Enter ran it); a "!"
line or a command that comes back while a paste is still being read waits for ↑
instead of joining the paste; digits typed fast in the rename field all arrive; a
Write over a large file whose changes Claude Code could not work out says "N lines
written", not "no change". In a shell line the "!" is the mark beside the box, not a
character in it: typed first it goes there; Backspace or Esc in an empty shell line leaves it, and
Enter in an empty one sends nothing.

**At 20:27 your wz-141213 turn was cut, and not by the pane.** The machine's memory guard
(`systemd-oomd`: "memory pressure … 69.30% > 50.00% for > 20s") killed the herdr-core
holder unit that held every terminal made since the 17th: the pane's helper with its
Claude Code and the format / lint / type-check it was running, six of your own terminals
in wz-142473, wz-141213 and wz-6174 (herdr-core started them again at once: t4x, t4y,
t55, t5s, t5v, t5w), and three zero-size stand-ins (remade by themselves). That unit held
31 GB then; my fixers and their test runs were in the same user service beside it. The
conversation sleeps with its log whole: a message wakes it, the cut check has to run
again. Since then at most two agents work at a time and a test run uses six processes,
not twenty-three. The ledger has the journal lines ("What ended Dor's wz-141213 turn").
Later that night the third part showed: the cloudtop is a virtual machine with a memory
balloon, which takes most of what is free, many times a day (caught live: 72 GB "used"
with 8 GB of programs, 13 GB twenty seconds later; the day's `sar` has the same spikes
at 16:30, 17:10 and 18:30 UTC; and seen whole on the 20th at 07:00 UTC: a ramp of four
minutes from nothing to 59.7 GB, 18 GB left available, then all given back at once). The guard
goes by the pressure that taking makes. So it can happen with your type check alone;
what to do about it is the machine's (the guard's limit for your user service, or
herdr-core's holder units marked to be avoided): yours to decide.
What the pane did with it was wrong in two ways, both fixed in the 21:15 build after I
did the same to a sandbox conversation: the note under the conversation said "asleep" as
if it had come to rest (it now says that Claude was cut off in the middle of its work,
from outside, and that nothing is lost); and the header's cost would have stood still
after the wake until the new Claude Code's own count had passed the old $82.64 (a killed
Claude Code leaves no cost in the session's file, the next one counts from nothing): the
header now goes on from what the conversation had reached.

Known and not yet fixed: after the mod loads anew (an install, a start of the app) your
pane of a long conversation stood on the bare mark for a quarter of a minute and more,
and was at the conversation's end only after about a minute. It is not the log's size
and not the link: a copy of the wz-6174 log (3.9 MB) in a pane with props is at its end
in 0.6 s on the cloudtop and in 1.4 s on the Mac through ssh. What is slow is particular
to a pane without props on your window, which I may not start in a sandbox; so each pane
now writes how its own opening went (`~/.config/herdr-app/data/my-claude/opening-<slot>.json`:
when it was made, drawn, began, started, when the log arrived and was read, when it stood
at the end). The next time one of your claude tabs is shown after an install or a start
of the app, that file says where the time went. The first record (the 21st, 08:41, the
eleventh install's build): a log of 1.74 MB stood at its end in 2.2 s, nothing slow, no
call dropped; the next ones will be of the twelfth install.
Before it: everything of the second and third review passes, the pane as one of Herdr's
agents, and what you asked for that day, each tried in the sandbox and in a second Herdr
on the Mac. What you will notice:

- **The pane is in Herdr's Agents list** (working, needs you, done, idle, with the
  conversation's title). That is what was missing: your build was from the day before the
  stand-in existed.
- **Which conversation a tab has is kept safely now** (the 17:22 install). The app's
  storage for a mod loses records: on your window two of four tabs (wz-6174, wz-143138)
  were no longer in the file, and at the app's next start their panes would have opened
  empty, with the conversations still running behind. The records now live in the app's
  shared state (`shared.json`, `my-claude.tabs`); all four are there (wz-143138's space
  was torn down since; its record stays). Drafts, long
  pasted texts (what "[Pasted text #1 +16 lines]" stands for) and a message on its way are
  kept one file each under
  `data/my-claude/kept/`. Not yet seen live: a start of the app with this build (tested
  in the second Herdr with a pane that has props); after your next restart the three
  tabs should show their conversations.
- **"of 600k"** on the context meter is your own `autoCompactWindow` setting, not the
  model's window: `/context` says so, and the meter keeps that one number.
- **Quote**: select text in Claude's message and start typing: the selection goes into
  the box first as `> …`, then your words. Or press the Quote button that comes by the
  pointer, Ctrl+Q, `/quote`; the quote icon under a message takes all of it; Cmd+Z takes
  a quote out again. Selecting copies, as in the terminal: the app does not tell a mod
  what is selected, so the pane has macOS press Cmd+C, and **macOS asks once to allow
  Herdr under Privacy & Security → Accessibility** (and Automation for System Events).
  Not allowed: the hint says to press Cmd+C yourself, and the rest is the same.
  `/quote auto off` stops the copying, `/quote auto` tries again.
- **Send now** (Ctrl+Enter), **the agents' steps** in "Background work", **ghost text**,
  **Ctrl+G** (the keyboard to a waiting card and back): see below.
- A digit answers a card only while the keyboard is on the card (Ctrl+G brings it there
  past a draft), or on the pane with the box empty.

The layout document got one zero-size block per native tab (two writes, nothing else
changed; compared block by block). Backups from before: on the Mac
`~/.cache/my-claude-backups/before-install-1119.HfX3po/` (the mod folder, layouts, keys),
on the cloudtop `~/.cache/my-claude-backups/doc-{cloudtop,mac}-20261119-121235.json`.
`/agent off` in any native pane takes the stand-ins out; `tools/standin-clean.py` cleans
by hand.

Earlier that day one line was changed in the Mac's build without waiting for you, because
it was a hole: **a digit typed in the box while a permission card waited answered the
card** ("no, use v1" approved the call at its "1"). `tools/hotfix_digit.py` did it; the
file as it was is `~/.cache/my-claude-backups/main.js.before-digit-hotfix` on the Mac.

## How to try it

Installed at `~/Code/dotfiles/herdr-app/mods/my-claude`, linked into
`~/.config/herdr-app/mods/`. my-composer and your layout files are untouched; keys.json
has one new binding (below). Nothing shows until you open a pane with it; an open pane
keeps one zero-size block in its tab, in herdr-core's `herdr-app` document (see the fifth
round).

Open a native Claude tab in the selected space (its folder, its machine), from a Mac terminal:

```bash
herdr-app do tab.new --name claude --mod my-claude
```

The key for it is bound (keys.json, `global`): Cmd+Shift+J.

```json
"cmd-shift-j": { "command": "tab.new", "args": { "mod": "my-claude", "name": "claude" } }
```

With explicit props (scripts, a second native pane in the same tab, continuing a session):

```bash
herdr-app do tab.new --name claude --mod my-claude \
  --props '{"slot":"wz-123","cwd":"/path/on/that/machine","machine":"dorshinar-herdr","resume":"<session id>"}'
```

- `slot`: a name of your choice (a-z 0-9 - _, up to 28), one per pane. A pane opened without
  props is known by its tab, so only one prop-less native pane per tab.
- Other props: `opts` (`{"model": "...", "mode": "plan", "effort": "high"}`), `font` (a font
  family for Claude's prose), `agent` (`false` keeps the pane out of Herdr's agents). What
  you choose in the pane later (mode, model) outlives them. `opts.env` is added to Claude
  Code's environment: its `PATH`, or `MY_CLAUDE_BIN` (a full path), decides which `claude`
  is started, and `CLAUDE_CONFIG_DIR` which settings, hooks and MCP servers it runs with.
- It is an ordinary Claude Code session: `claude --resume <id>` in a terminal continues it,
  `/resume` in the pane lists the folder's sessions (terminal ones too), `/terminal` moves
  the conversation to a terminal beside the pane.
- The daemon behind a pane (on screen "the pane's helper", in /status "Helper") is an hc terminal on Claude's machine named `mc-<slot>`:
  `hc read mc-<slot>` shows its short log, `hc ls` its status (working / blocked / idle),
  `hc wait mc-<slot>` waits for the turn. It stops itself when Claude is idle and nobody
  looked for 30 minutes (5 after its pane closed); after a day without a look, whatever
  it is doing. A pane that opens on a sleeping conversation shows it as it was and
  starts nothing; the next message wakes it.

## In the pane

| Key | Does |
|---|---|
| Enter | send; in a list, take its pick |
| Ctrl+Enter | send now, while Claude works: the box's message, or with an empty box the waiting ones, reach Claude at once. What Claude waits for goes on in the background; an answer it is writing is cut |
| Shift+Enter, Ctrl+J | new line |
| Esc | close what is open; else say no to what Claude asks; else stop Claude. Twice on an empty box: the rewind list |
| Shift+Tab | next permission mode |
| ↑ ↓ | earlier prompts (empty box), or move in a list |
| Tab | complete the list's pick; take the suggested prompt (empty box) |
| / @ ! | commands and skills; files of the folder; (first character) a shell command: Backspace or Esc on an empty one leaves it |
| Cmd+V or Ctrl+V, drop | attach pictures and files; a long pasted text folds |
| 1 2 3, or ← → then Enter | answer what Claude asks |
| Ctrl+G | the keyboard to the card of what Claude asks, and back to the box: with a draft in the box the card does not take it by itself |
| PgUp PgDn (Mac: fn+↑ fn+↓) | your message before, after; with Shift: the top, the end. Home, End (Mac: fn+← fn+→) too, while the keyboard is not in the box. While a card waits with more than it shows: PgUp PgDn read the card |
| Ctrl+O | unfold every tool call and thought, or fold them back |
| Ctrl+B | what Claude waits for goes on in the background |
| Cmd+F (Ctrl+F on Linux) | find in the conversation: Enter or ↓ next, Shift+Enter or ↑ the one before |
| Ctrl+R | search earlier prompts: Enter or Tab puts one in the box; Ctrl+R again, the next older |
| Ctrl+Q | quote into the box what you selected in a message: select text there (the pane copies it; after /quote auto off, copy it yourself: Cmd+C, on Linux Ctrl+C), then type (the quote goes in first, while the Quote button shows), or use this key, /quote, or the Quote button by the selection |
| Herdr's agent keys (next, the one before, whoever needs you) | as keys.json binds them, count from this pane |

The pane's own commands (`/help` lists them): `/clear /resume /model /mode /plan /context
/usage /copy /export /rewind /fork /continue /tasks /background /diff /mcp /permissions /hooks
/memory /skills /agents /output-style /cd /add-dir /worktree /btw /terminal /status /stop
/exit /restart /plugin /config /stats /release-notes /todos /sandbox /chrome /color /rename
/agent /quote`. Everything else that starts with `/` goes to Claude Code. `/copy 2` copies
the answer before the last, `/export name.md` writes to that file, `/marketplace` is
`/plugin`.

Keys of your own (keys.json: `"<key>": "my-claude.<name>"`; they act on the native pane that
has the keyboard; `focus`, `scroll`, `details` and `file` on every native pane of the tab
shown). After moving one of Herdr's agent keys in keys.json, restart the app: the pane
reads them once. `focus`, `send` (words for Claude; a `/` command or a `!` line needs
Enter in the pane), `stop`, `new`, `resume`, `mode`, `mode:<name>` (never bypass),
`scroll:prev|next|top|bottom`, `details`, `find`, `history`, `sheet:<command>`, `paste`,
`attach:<path>`, `file:<path>`, `fill:<text>`, `sendnow`, `quote`. No command answers a card: only its
own keys and buttons do. What a key of your own sends is not marked as typed by you: Claude
Code treats it as a program's message (its Send now stops the running call instead of
moving it to the background).

## New in the third round

- **`/cd <folder>`** moves the conversation (Claude Code moves its transcript too). A folder
  Claude Code never worked in is asked about first, as in the terminal. The pane's slot
  stays in the new folder from then on. Folders complete while you type (Tab), here and
  after `/add-dir`.
- **`/add-dir <folder>`** gives Claude one more folder; kept for the slot's later starts.
- **`/worktree [name]`** starts a new conversation in a git worktree of its own
  (`claude --worktree`); the header shows its folder and branch.
- **`/btw <question>`** answers beside the conversation, also while Claude works. `/btw`
  again while the answer is open follows up.
- **`/output-style`** lists your styles (Israeli among them) and sets one.
- **`/skills`, `/agents`** sheets; `/status` also shows what Claude Code's own `/status` says.
- **`/exit`** puts the conversation to sleep (its process ends); the next message wakes it.
- **Rows checked against real calls**: a notebook cell edit is a diff, cron jobs
  (schedule, list, cancel), an MCP tool's JSON, MCP resources, a workflow with its phases
  and agents (also in a conversation opened again later: read from the run's folder), hooks
  that block a tool or a prompt. A turn a schedule started says so. (What a workflow's row
  says more since FB3: how each agent stands and what it does now, the run's totals, what
  it returned, its script. Seen with a live run of three agents. Since then, by tests on
  that run's own log and files and not yet looked at live: what the run returned shows as
  it ends, not only after a reload; the permission card of the call shows the script as
  code; a click on an agent's line opens that agent in Background work, with what it was
  told, its steps and its last words read from its own file, and "Read again" while it
  works. Not from this pane: skip or restart one agent, pause a run.)
- **Watches.** A `Monitor`'s events wake Claude with nothing in the stream to say why; the
  pane reads them from the session's file and shows each ("Watch for …: tick 2") before
  the turn it starts. The Watch row counts them.
- **The view stays at the end.** Long text takes its height a moment after the frame that
  describes it; a long conversation could open (or a `/cd` could leave it) somewhere in the
  middle. The end is now asked for again for a second after the rows last changed.

## New in the second round

- **Background work.** The header chip and `/tasks` list background commands and agents,
  with live output and Stop. A running command or agent gets a "background" button (Ctrl+B,
  as in the terminal). The transcript says when background work ends.
- **Rewind and fork.** The small arrow under each of your messages (or `/rewind`): restore
  code, conversation or both to before that message, or fork from there. `/fork` copies the
  whole conversation.
- **Files.** Paths open in a file view over the transcript: the icon on Read / Edit / Write
  rows, `path:line` written in prose, file links.
- **Diagrams.** Gantt, quadrant, journey, kanban, git graph, timeline, class and ER are
  drawn now (flowchart, state, mindmap, sequence, pie, xy were before).
- **Sheets.** `/usage`, `/context`, `/diff`, `/mcp` (reconnect, turn off), `/permissions`,
  `/hooks`, `/memory`, `/export`.
- **Your status line** (`~/.claude/statusline.sh`) runs on Claude's machine and shows under
  the box in its colours.
- **MCP elicitation** is a real form (text, number, choice, yes/no).
- **Hand-off** to a terminal and back works; a sleeping conversation stays asleep on open.
- **Typing costs nothing.** The text field draws its own text; the pane is drawn again only
  when something else changes (a list opens, the first character, an error line). Before,
  every key redrew the transcript.
- **Sturdier link.** Every call to the far side has a deadline; the reader restarts when
  another native pane closes (the app cancels a mod's pending calls then). Tried: a tab
  closed during a long stream, the stream went on.
- **Housekeeping.** A slot's log starts over each time its daemon starts; old
  cursors, pictures and the logs of slots unused for ten days are removed.

## New in the fourth round

- **Find**: Ctrl+F (Cmd+F on a Mac) searches the whole conversation; Enter / Shift+Enter
  walk the matches, the row is brought into view and marked, folded rows open. **Ctrl+R**
  searches earlier prompts and puts one in the box.
- **Sheets for the terminal's screens**: `/plugin`, `/config`, `/stats`, `/release-notes`,
  `/todos`, `/sandbox`, `/chrome`, `/color`, `/rename` (asks for the name).
- **Every row seen**: agents list, messages between agents, task tools, worktree tools,
  skills, wake-ups, findings, web search with its sources, refusals; logins and limits
  from recorded examples. Nobody logged in: one card that points at `/terminal`.
- **Defaults**: a pane starts in auto mode where your terminal would, shows the model your
  settings name before the first turn, and opens in the folder of the terminal you were in.
- **Sidebar**: `my-spaces` shows a native pane's status on its space.
- `cmd-shift-j` opens a native tab.

## New in the fifth round

- **The pane is one of Herdr's agents.** It is in the agent lists with its state (working,
  blocked, idle) and the conversation's title; the keys for the next agent, the one
  before and whoever needs you land on it and count from it; Herdr rings and toasts for
  it as for a terminal, and the pane's own sound and note stay quiet meanwhile.
  How: Herdr lists only terminals, so each pane keeps a stand-in terminal (a script that
  runs nothing) with a zero-size block in its tab, written to herdr-core's `herdr-app`
  document, never to a layout file. If the app cannot read the layout after such a
  write, the block comes out and this turns itself off for that version of the app.
  `/status` says whether Herdr lists the pane ("Herdr agent").
- **To leave a pane out**: `"agent": false` in its props (`"props": {"agent": false}` in
  the key's `args`). Props are fixed when a pane opens.
- **`/plan`** sets plan mode, as in the terminal; `/help` names each command's other names.

## New in the sixth round (the second review pass)

Eleven reviewers went through the merged code, each with one lens; about 95 findings, all
fixed with a test that fails without the fix (node tests 264 → 520, python 19 → 129).

- **Only your own key approves, trusts or changes the mode.** The trust question no longer
  takes the Enter that ends a message being typed, and comes back if it was closed. No
  command answers a card; a `mode` sent from outside (`herdr-app do my-claude.mode`) needs
  the keyboard in the pane; bypass cannot be bound to a key. Claude's own Bash command can no longer
  talk to the pane's daemon.
- **The card shows what you approve.** A long command or diff opens 50 lines at a time
  on a card, 100 in a row, with line numbers and colours; the page before folds away
  ("Show 100 lines before" brings it back), and it always says how much it does not show.
- **One Claude Code per conversation.** /clear or /resume in a sleeping pane used to start
  two; /terminal hands over only once the first is gone, and the pane remembers the
  hand-over across a reload.
- **Sleeping and broken links.** A long sleeping conversation is shown whole (it stopped at
  4 MB). A link that hangs says "Not connected". A daemon that died leaves no stale card;
  a queued message that comes back says when it may have run already.
- **Rows.** Long output opens in pages and find reaches all of it; the "background" button
  works; searches inside agents show their counts; nothing keeps spinning after Claude
  Code ends; paths under the home folder show as `~`; a picture in an answer shows as a
  link; nested secrets in /config are hidden.
- **Speed.** Idle and waiting panes stop redrawing; a Read is coloured only as far as it
  shows; file search behind "@" is about eight times faster on a large repository; the
  history of a 186 MB conversation loads in half the time.
- **Scroll.** Opening a fold at the end keeps following; "Show earlier" and PgUp keep your
  place; "Latest" shows exactly when the end is out of view; scrollbar drags are seen.
- **Words.** One key table (below and in /help), aliases in /help, /plan, "conversation"
  and "Claude's machine" throughout.
- **If the layout ever goes wrong** because of the agent stand-in: `tools/standin-clean.py`
  takes every stand-in block out (`--dry-run` first).

## Asked for on 2026-11-19, built the same day

- **See what an agent does.** `/tasks` (the header's chip, "Background work") lists the
  conversation's agents, running first. "Steps" on one opens its prompt, its thoughts
  (click a "Thought", or Ctrl+O for all), every call with its output, its text, the report
  last; it follows the newest step while the agent runs. "Show in conversation" closes
  the sheet and brings the agent's call to the top of the conversation, folded as it
  was; "Latest" (or Shift+PgDn) goes back to the end. The wheel over the sheet scrolls
  the sheet only. A conversation opened again later has the last 60 steps of each of
  its last 40 agents, long texts cut at 2,000 characters.
- **Ghost text.** Type `/cd`: the dim `<folder>` after it is a hint, not text (Enter sends
  only what you typed, Tab does not insert it). While the "/" list is open the rest of the
  picked name shows the same way: that is what Tab completes.
- **Quote.** Select text in Claude's message (drag, or double-click a word): the pane
  copies it (see the top) and a Quote button comes by the pointer for half a minute.
  Typing then puts the quote into the box first, as `> …` at the cursor, then what you
  type; the button, Ctrl+Q and `/quote` do the same without typing; nothing is sent. A
  code block: its Copy button, then Ctrl+Q. A whole message: the quote icon under yours,
  or at the end of the line under Claude's answer. Esc, a scroll or a click in the
  conversation drop the offer; Cmd+Z in the box takes a quote out.
- **Send now.** A message waiting while Claude works has "Send now" beside its ×, and
  Ctrl+Enter (Ctrl on a Mac too) sends what waits, or the words in the box, at once. What
  Claude waits for (a long command) goes on in the background, as in the terminal; an
  answer it is writing is cut where it stands. Other waiting messages and background work
  are left alone.

## New in the seventh round (the third review pass)

Eleven reviewers again, on the merged second-pass fixes; about 170 findings with what the
fixers met on the way, fixed as before (a test that fails without the fix). One of them
broke 531 single lines of the code in a copy to see which the tests would not notice: 167
then, 126 of those caught since (node tests 520 → 3156, python 129 → 1050 by now). The fourth pass
(88 findings), the fifth (about 60), the sixth (about 70), the seventh, the eighth and
the ninth, the tenth, the eleventh the twelfth and the thirteenth are done, fixed the same way; the fourteenth is under way.

- **Each row is a view of its own.** A frame of the pane on a conversation of 40 diffs
  takes 2 ms instead of 24, an idle one 1 instead of 13: a row is drawn again only when it
  changed. (A day's worth of this had a bug only a newly opened pane showed: rows stayed
  as first drawn. Found in the sandbox, fixed, tested; the Mac never had that build.)
- **Long rows stay fast.** A row draws only so much unasked: an agent with fifteen open
  edits shows the newest whole and "Show N more lines" on the rest. A picture in a tool's result (a screenshot Claude read) shows.
- **One pager.** A long command on a card and a long block in a row page the same way, in
  the same words; a card stays inside the pane, its buttons on screen.
- **The card shows what you approve, part two.** One endless line is drawn as marked rows
  with its end in reach; a call that runs outside the sandbox, in the background, or
  replaces every occurrence says so on the card; a file's whole path is named. A plain
  yes sends the call back as Claude Code asked it (no copy of its input). A card and its
  box scroll in a short pane, the buttons stay on screen.
- **Cards, part three.** Hidden characters in a command (a right-to-left override, zero
  width) are written out; the "Always allow" rule is bounded; PgUp PgDn read a long card;
  a "no" carries pasted text whole and keeps what was attached; a path is called
  "outside" only when it is.
- **Keys.** A digit typed in the box is a letter, not an answer (see the top of this
  file). A key held down answers nothing: not the Enter that sent a message and is still
  down when a card or the trust question appears, not a digit that repeats.
- **Trust.** "Trust and start" tells Claude Code in a short start of its own, so the
  project's servers and plugins are there in the first conversation; that start runs none
  of the project's servers or hooks itself.
- **The link.** A message on its way when the pane closes comes back to the box with a line
  saying it may have arrived; a cancelled queued message returns to the pane that sent it,
  with its attachments; mode and model no longer flicker on quick presses; a pane told to
  resume asks first and starts nothing by itself; nothing starts beside a terminal's
  Claude Code.
- **Long conversations open fast again.** A conversation's log starts over at a turn's
  end once it is past 30 MB (the pane shows the same rows); "@" file search is three to
  eight times faster in a large repository; the log reader is installed once instead of
  being sent with every read.
- **Sleep.** A daemon that was frozen (the machine slept, or SIGSTOP) is no longer ended by
  the next pane that opens: it goes on where it was, a question still waiting.
- **The daemon.** Claude's own commands cannot reach it even through a child left running
  (Linux); git is run with hooks, fsmonitor and fetching off, and not at all in a folder
  nobody trusted; a conversation copied with /fork stays the copy across a restart.
- **The agent stand-in.** `/agent off` (and `on`) turns the stand-ins off for every pane
  and `/status` says since when and why; `tools/standin-clean.py` turns them off before it
  cleans, so nothing puts a block back. In a tab whose first pane is a native one the
  block is first, so an agent jump lands in the pane you pressed for. A pane whose tab is
  not shown turns Done within seconds of its turn's end.

## What was checked, and where

| Area | Linux sandbox (real keys and mouse) | Mac sandbox (by command, background window) |
|---|---|---|
| Streaming, thinking, tools, diffs, markdown, tables | yes | yes, over ssh to the cloudtop |
| Permission, question and plan cards | yes (keys 1 2 3, Enter, Esc) | drawn only |
| `/` list, `@` files, ↑ history, Shift+Tab, Esc stop, queue | yes | no |
| Pictures: attach, upload, Claude reads them | yes | yes, upload over ssh |
| Paste from the clipboard | text, with folding | a picture from a named pasteboard, not Cmd+V itself |
| Mermaid, figures, alerts, bold and italic | yes, all kinds | yes (gantt and quadrant of the new kinds looked at) |
| Resume sheet, mode / model / effort menus | yes | no |
| Status line, file view, `/diff` sheet | yes | yes, over ssh (file read from the cloudtop) |
| Background tasks, rewind, fork, other sheets, the form | yes | no |
| `/cd` with the trust question, `/add-dir`, `/worktree`, `/btw`, `/output-style` | yes | no |
| Session on the Mac itself (not remote) | n/a | yes (first build) |
| Sound and notification when not looking | toast seen | not checked |

Stream smoothness on the real path (Mac pane, Claude on the cloudtop): 106 pieces, median gap
64 ms, 90% under 87 ms.

## Please look at these first

- **Typing and keys on the Mac in your real window.** Everything keyboard-driven was
  exercised on Linux only. PgUp / PgDn are fn+↑ / fn+↓ on a Mac keyboard.
- **Cmd+V of a screenshot**, and dropping a file on the pane; Cmd+V with the keyboard on
  the pane or on a card, not in the box.
- **The first drag-select in Claude's text**: macOS asks once to allow Herdr to press the
  copy key (Privacy & Security → Accessibility, and Automation for System Events). Only
  you can see what it asks and whether it names Herdr.
- **Ctrl+Enter** (Send now): since macOS 15 the system may take that key itself ("Show
  Contextual Menu"); if nothing happens, say so.
- **Herdr's next start**: the three native tabs should show their conversations, and no new
  conversation should appear (best after the next install: see the top).
- **A long real session** (`/resume` one of yours): the app interrupts a view that takes over
  about 50 ms to draw, so the transcript draws 40 rows and pages older ones. If you ever
  see "This view could not be re-rendered", tell me. The pane's own line for a row the app
  cut twice is "This row took too long to draw." with "Fold it" or "Try again".
- **The status line's glyphs**: the branch icon is from a Nerd Font. In the test window it
  drew as a box; it shows if the pane's code font (your terminal font) has it.

## Known gaps

- Sidebar status: Herdr itself knows a pane that is one of its agents; only a pane that is
  not (`"agent": false`, or `/agent off`) publishes `shared("my-claude.status")[slot] =
  { status, space, tab, … }` in Herdr's own words (working, blocked, done until looked at,
  idle) and takes it back when it closes. Your `my-spaces` reads it since 2026-11-18 (`statusOf(w)`, 13 lines,
  applied to the working tree of `~/Code/dotfiles` on your word, not committed; your own
  uncommitted changes in that file are untouched). To take it out:
  `git apply -R /tmp/my-spaces-status.patch` there (the patch is also in `tools/` here);
  not `git checkout`, which would drop your changes too.
- Vim mode: not wanted. No list of MCP resources in `@` (the protocol gives a host none;
  `@server:uri` typed by hand works, Claude reads it with its tool). Plan rate limits could
  not be tried (they show in `/usage` when the account has them).
- Scroll keys go by your messages, not by screenfuls: the UI kit can only bring an element
  into view.
- The agent: its stand-in is a real terminal (`hc ls` shows it); `pane.go` stops on it for a
  moment; 8 px gap at the tab's edge; after an app restart a tab not yet shown follows its
  conversation within seconds once any native pane is shown; with none shown it stays as
  it was. Tried on the Mac in a second Herdr
  (2026-11-19), and in your window since the first install. Herdr drops what is typed in the first 50 ms or so
  after an agent jump (one to three characters at a script's speed).
- In your layout the pane frame is my-composer, which draws its head line ("my-claude") in a
  60 px band under the pane.

## Where things are

- Source and tests: `~/Code/herdr-my-claude` on the cloudtop (`tools/test.sh`: lint, node tests with a timeout, python tests; all pass, the python ones also on the Mac's Python 3.9).
  `tools/install.sh` copies `mod/` to the Mac and touches the link so open panes reload.
- Sandbox Herdr on the cloudtop: `tools/sandbox.sh up|shot|sync|down`, keys with `tools/x`.
  It is still running (display :97, core session `mc-sandbox`) with a live test session in
  `/tmp/mc-fx` and fixture tabs; `tools/sandbox.sh down` stops it.
- The second Herdr window for tests on the Mac has ended (its last line: "mod memory was
  nearly used up"); `tools/mac.sh up` starts it again, `tools/mac.sh down` closes it
  (its home is `~/.cache/herdr-my-claude-test` there). `/tmp/herdr-my-claude-test` on the
  Mac is an older leftover, safe to delete.
