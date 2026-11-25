# my-claude: a native Claude UI inside Herdr

Goal (from Dor, 2026-11-17 evening): a native UI for Claude Code that runs inside Herdr, feels
smooth over ssh, and supports everything Claude supports. Lives alongside `my-composer`, which
must stay untouched. UI only: Claude Code itself stays the engine.

Working copy: `~/Code/herdr-my-claude` on the cloudtop (this repo, local commits only).
Installed to: `~/Code/dotfiles/herdr-app/mods/my-claude` on dorshinar-mac, symlinked from
`~/.config/herdr-app/mods/my-claude` (same as the other `my-*` mods). In the live app since
2026-11-19 (MORNING.md says which build is installed where and what has changed since).

## How it works

For a reader who never saw the code.

- **The pane** is a mod: JavaScript that the Herdr app runs and that draws native UI.
  It runs on the Mac, inside the app. Typing happens there and costs no round trip.
- **The helper** (in the code: the daemon, `mod/bridge.py`) runs on Claude's machine,
  which is the cloudtop or the Mac itself. There is one per slot. A slot is the name a
  pane's conversation is kept under; usually one pane has it, two panes may show the
  same one. The helper owns a headless Claude Code (`claude -p`, which speaks lines of
  JSON instead of drawing a terminal screen) and appends every event Claude Code sends
  to a log file (`events.jsonl` in the slot's folder under
  `~/.local/state/my-claude/slots/`).
- **The link** between the two is the app's own way to run a command on one of its
  machines (herdr-core's `exec`). The pane opens no port and no connection of its own.
- **Reading.** The pane runs a tiny reader (`mod/tail.py`) that gives the log's bytes
  from where the pane stopped, and waits on Claude's machine until there is something
  new. Everything on screen is drawn from that log: `mod/store.js` turns its events
  into the state of the conversation, the other files draw it. A pane that was closed,
  reloaded or cut off reads the log again and shows the same conversation.
- **Writing.** What the person sends goes back as small commands, one each
  (`mod/send.py` hands it to the helper's socket): a message, an answer to a card, Stop,
  a change of mode or model.
- **Kept on the app's side** (`mod/kept.js`): which conversation a tab has and the
  person's choices, in the app's shared state; a draft, what was pasted into it and a
  message on its way, one file each. So a reload or a restart of the app loses none of
  them.
- **The helper outlives the app** and a dropped connection. It stops itself after a
  while with nobody looking; the next message wakes the conversation.
- **Claude Code stays the engine.** A conversation is an ordinary Claude Code session:
  `claude --resume <id>` in a terminal continues it.
- **In Herdr's agent list** the pane appears through a small stand-in terminal, because
  Herdr lists only terminals as agents (`mod/agent.js`).
- **A pane opened by a split key** (`pane.split` with `"new": true` in its props) is a
  conversation of its own. A pane cannot change its own props and is not told which
  pane it is, so such a pane starts nothing. The app's layout document says it: it
  lists every pane with its id and the props it was made with. The mod reads the
  document, and every pane listed there with `new` and no slot is replaced: a pane
  with a made-up slot, the folder and the machine spelled out is split off it, the two
  trade places, and the old one is closed (`mod/newpane.js`). Nothing is told apart
  by time or by order, and no pane is closed that the document does not name as such
  a pane at that moment. A pane made with `new` never holds a conversation: while it
  cannot be replaced (the document unread, the split refused) it says so, and it is
  tried again whenever the document is next read. Nothing about it is remembered
  outside the document.
- **Which pane a copy is**, the same document says (`mod/agentabsent.js` `ownPanes`):
  a copy opened with a slot is the block with that slot, a copy known by its tab is
  that tab's block without a slot and without `new`. A copy that starts takes the
  keyboard only where the app's focused pane is its own, so with two native panes in
  a tab the keyboard stays where it was across a reload.
- **The mod's keys** are bound through one place (`mod/keymap.js`). The app builds its
  keymap anew at every write of keys.json, also one that changes no key (a blank, the
  same bytes, a `touch`), and drops what a mod bound. Each pane waits for a write in
  the app's folder (`keysWatched`, the app's `watchFolder`) and binds the mod's keys
  again, at once and once more 1.2 s later. Beside it the pane's one-second clock
  looks at the app's keys (`keysLooked`), for a watch that is refused.
- **What only a terminal's Claude Code can do goes to a terminal** (since
  2026-11-24). A headless Claude Code refuses some of its own "/" commands ("…
  doesn't start in this kind of session"). The pane does not rebuild them. A small
  helper reads the commands out of Claude Code's own program on Claude's machine
  (`mod/builtins.py`); the "/" list shows those that neither the pane nor the
  headless Claude Code has, marked "terminal"; Enter on one hands the conversation
  to `claude --resume` in a terminal that fills the tab, with the line typed into
  its prompt and not submitted, and the pane takes the conversation back when no
  terminal has it any more (`mod/builtins.js`, `mod/commands.js` `openInTerminal`).

## Architecture

```
dorshinar-mac (Herdr app)                      Claude's machine (cloudtop, or the Mac itself)
┌───────────────────────────┐  exec, long-poll  ┌──────────────────────────────────────┐
│ mod my-claude (gpui-kit)  │ ───────────────►  │ bridge.py  (python3, stdlib only)    │
│  store.js   events→state  │  through hc core  │  one daemon per slot                 │
│  transcript.js  rows      │ ◄───────────────  │  runs: claude -p --input-format      │
│  composer   typing local  │   new event bytes │        stream-json --output-format   │
│  asks.js    cards         │                   │        stream-json (host protocol)   │
└───────────────────────────┘                   │  events.jsonl  append-only log       │
                                                │  sock          commands in           │
                                                └──────────────────────────────────────┘
```

- Typing never crosses the wire. Only a finished message does (one `exec`).
- Output streams as token deltas. The mod long-polls `tail.py <slot> <offset>`; the call
  blocks on the remote until there are new bytes, so there is no busy polling.
- The daemon outlives the app and ssh drops. On reconnect the mod reads the log from its offset.
- Sessions are ordinary Claude Code sessions (same transcript files), so `claude --resume <id>`
  in a terminal continues a native session and the native UI can resume a terminal one.
- Protocol reference: `ref/protocol/*.txt` (297 schemas with descriptions, extracted from the
  2.1.326 binary; LOG.md's later facts were read from 2.1.328; the machine runs 2.1.330
  since 2026-11-22, and a claim is checked against its text now). Recorded real streams:
  `fixtures/*.jsonl`.

## Files

| File | What |
|---|---|
| `mod/main.js` | the pane: wiring, render; each part of a frame that is no row (the heading, the working line, the lists, the card, the box, what covers the conversation) is drawn inside a boundary of its own (`part`): one that throws leaves a line in its place and the frame goes on; the JS error is kept in `faults` (one writer, `store.js` `faultNoted`: a part, a row, an agent, a fault under the reading of the log) and `/status` lists them (`sheets.js` `faultFacts`); since pass 25 `close()` closes the Agent of a fixture's pane too (a closed pane of a recording was held by `agentabsent.js` `copies` for as long as the app ran), and the one call of `recentRows` hands it every row and `until`; since pass 25's second wave: the two pager lines say how many LINES are that way, grouped (`counted`: `view.lines(a, b)`, transcript.js `linesOf`; no number in a frame its time cut short, `view.cut`), and a click on one calls `pos.page(way)`; `askSummary` (the notification "… needs you") names a tool by `mcpName` / `mcpSaid`, never by the request's `display_name`, every value through `asText` and `plainLine`; `/add-dir` refused with GOING says "…: run /add-dir again." (`transport.js` `going`); since pass 26: Ctrl+O (`toggleDetails`) puts the window around the row he reads (`pos.around()`, where it only called `reshaped`); `askSummary` names a tool by `tools.js` `callKind` (the one namer: 32 + 32), says a server's form as its card's heading does (`askwords.js` `serverAsks`) and any other request as "Claude Code asks: <subtype>"; `report()` says `away` (`agentlists.js` `awayIn(session.handedOff, id)`), and `publish()` says nothing under `my-claude.status` while the conversation is away |
| `mod/commands.js` | one table: the slash commands the pane answers (`COMMANDS`), the scripted ones for keys and `herdr-app do` (`SCRIPTED`), the pane's keys and /help's rows (`KEYS`: where each key is taken, what it runs there, and what it is `instead` where its place does not take it), the names that need a terminal as the pane carries them (`TERMINAL_ONLY`, thirty-eight names since pass 26, forty-one before: only the fallback of `builtins.js` `named`, for as long as the program's own commands are not read) and the logins some of them need (`NEEDS_LOGIN`, `needsLogin`: asked before anything else of Enter on a terminal's command; `terminalOnly` is gone); the one hand-over of a conversation to a terminal, for /terminal and for Enter on a command only the terminal's Claude Code has (`openInTerminal`, `terminalArgv`, `resumedIn`; beside the pane: `BESIDE`); `terminalArgv` takes the names the slot's `status --cut` says under `terminal.drop_env` out of the terminal's environment (`env -u NAME … K=V … claude …`; the bare `claude` where nothing is to drop or set); `/tools [open | folded]`. Since pass 25: `needsLogin(name, account, row)` goes by the row's `availability` (a list: a login that has ONE of its words, `HAS_LOGIN`; `null`: every login) and by `NEEDS_LOGIN` only where the row says nothing of it, and refuses only where the pane KNOWS the login has none; the row is HANDED to it, `needsLogin(name, account, row)`, by `composer.js` `submitText`, which has it from `terminalFor` (until pass 25's second wave it reached it through a module-level `namedAs`, what `builtins.js` `named` answered last, whichever pane had asked: 25C3; `namedAs` and `answered` are gone); `openInTerminal` makes and asks the one record of a hand-over (`builtins.js` `HandOver`), asks `resumedIn` and `heldThere` at the door and `resumedIn` again once Claude Code has ended here, and gets the keyboard back into this pane before `terminal.open` (`besideThis`: `pane.focus {pane}` once, three looks, `FOCUS_LOOKS`: the app splits the FOCUSED pane); `terminalArgv` refuses a `MY_CLAUDE_BIN` with "=" in it or "-" first wherever `env` stands before it; since w25: what a refusal tells him to do goes by where his line is (`again(v, box, soon)`: "Press Enter again", "Run /terminal again", "Your line is kept: ↑ in an empty box brings it back."), `openInTerminal(v, cx, line, own, box)` takes the box from both doors (`own` is passed and no sentence goes by it), says "one was opened … and waits for its prompt" once the record is `seen`, opens nothing after a terminal that never was listed while the conversation is away (`HandOver.unseen`), says GOING to the stop in its own sentence (`transport.js` `going`), and tells the record of a stop answered with Claude Code still running (`stillEnding`); since pass 26 (term26): `TERMINAL_ONLY` is thirty-eight names, only those that are a terminal's in every version seen (2.1.327 and 2.1.331: `doctor`, `checkup` and `vim` are out and go to Claude Code as typed); THE DOOR opens a terminal only for a conversation that is here, or asleep and never handed off: it asks the slot first (`session.startedWith()`: `meta.handed_off`), and for one that is "in a terminal" with none listed it opens nothing, says `NOT_HERE` ("…this conversation went to a terminal, and none with it is in the app's list. The pane tries to take the conversation back.") and hurries the way back (`Builtins.sooner`), but for the record's `bare()`; a stop with no answer is `NO_ANSWER` ("…no answer came when Claude Code was asked to end here. If it has ended, the pane tries to take the conversation back."), a call that failed with no word of the daemon's "…could not be asked to end here (WHY). If it has ended all the same, …", and "could not be stopped here (WHY)" stays for a refusal the daemon answered |
| `mod/builtins.py` | the "/" commands Claude Code's own program defines, read from the program's text (`scan`: six marks, each mark's literal walked to its braces; a bundled skill's descriptor has no `type`; `os.pread` in blocks, never `mmap`; bounds on marks, braces, bytes and time; never throws); kept in `builtins.json` in the state folder by the program's real path, size and mtime, the four newest programs, under the scan's number (`SCAN`: what another number kept is read fresh); only a file is opened, the program and the kept file alike (`regular`: `S_ISREG` before and after an open with `O_NONBLOCK`, so a FIFO there is answered at once); the marks walked are capped while they are found (`marks`: `MARKS` + 1 places, read no further), and a reading its time cut short says so in `reason` and is not kept; run on Claude's machine as `python3 -I -c <source> scan`, as `send.py` is. Since pass 25 (`SCAN = 2`): `--bin` is the program the daemon's start line names, handed on by the pane (a bare name by `shutil.which`), and `--version` is held against the file: where the file names another version the answer is a `reason` ("PATH is Claude Code X, and this conversation runs Y") with no command and nothing kept; each command says its `availability` as its literal has it (at most 8 plain words, `[]` as it is, `null` for no such field and for anything that is no list of plain words; a command written twice is offered as either literal says, and two lists that are over eight words together say `null`, as one list of nine does); since d25b `marks` drops a `// Version:` match that ends where a block of `BLOCK` (8 MiB) ends while the file goes on: it is read whole with the next block, whose overlap holds the line (17 or 18 bytes before an edge it read "2.1.3" or "2.1.33", and that program was refused at every asking); since pass 26 (`SCAN = 3`, term26's 26Q1): a command whose literal has an `isEnabled` or `isHidden` that is no constant says `"gated": true` (67 of 2.1.331's 115), and the names the program switches off for everybody (`isEnabled:()=>!1`: `version`, `wellbeing`, `pause-memory` and their other names, eight in 2.1.331) are said under `"off"` where they were dropped unsaid; `test/golden/scan-2.1.331.json` is made anew by the helper from the real 2.1.331 |
| `mod/builtins.js` | what the pane does with that scan: asked by the pane's clock once for each version `init` says (`terminalLook`, `look`: an asking that failed, or whose answer has a `reason`, is asked again a minute later, three times for a version; `scan` answers `whole`, and a cut reading's rows stand meanwhile; an answer for a version the conversation runs no more is dropped); the third group of the "/" list, marked "terminal" (`rows`: the program's commands that neither the pane nor the live list has by any name); THE ONE PLACE that says whether a name is a command of the terminal's Claude Code (`named`: the program's commands once read, else `commands.js` `TERMINAL_ONLY`, under the same rule of whose name it is); a line typed into the terminal's prompt and not submitted (`typeThere`, `typeInto`, `keysFor`: one `hc keys` call, only once the terminal's `status` is `idle`, two minutes at most, `PROMPT_MS`; the terminal and its pane found in the app's lists, `openedFor` (it was `askedFor` until pass 25's second wave), `LISTED_MS`; its pane zoomed); the one rule for "the terminal's Claude Code ended" (`endedBy`: it was in the app's list, live, and has not been for so many looks in a row: four of `typeInto`, two of `back`; `ENDED_THERE`: the line goes back into an empty box, no clipboard); the pane's line where Claude Code says a command is not available in this kind of session (`hint`: by the note's `outcome`, `UNAVAILABLE_HERE`, since pass 25, not by one sentence; not where a setting turned the command off, `TURNED_OFF`); and the pane taking the conversation back when no terminal has it any more (`back`, then `session.wakeHere()`). Since pass 25: THE ONE RECORD of a hand-over under way, one for a slot, kept in this module (`HandOver`, `handOverOf`, `handOverBegins`: the conversation, the line, the box as he pressed Enter on it, this pane as the app names it, `left`, `asked` with the terminals listed then, `seen`, `over`; the door asks `underWay()`, the typing `asked` and `takenBack()`, the way back `settled()` and `wasOpened()`); `paneNow` (this pane as the app names it, at his Enter); `listedBy` (the terminals listed now and at the clock's last three looks) and `heldThere` / `Builtins.has` (the door asks the watch `back` keeps: one rule, `endedBy`, for the door, the typing and the way back); the typing finds its terminal by what was asked (`openedFor`; `pickedUp` only from `SOON_MS`, five seconds, after the ask); a plain /terminal has no second watcher (`back` finds the terminal or says after `SOON_MS` that none came); `scan` hands the program of the start line as `--bin` (`state.session.program`); `rows` keeps the free other names of a command whose name the pane has as a row ("/update": `Claude Code's own /restart`), and no name is a row twice (2.1.331's "routines" is a command and another name of /schedule); since pass 25's second wave and w25: the waits are two, `LISTED_MS` (twenty seconds: the app's time to list the terminal where a line of his waits to be typed, `typeThere`) and `SOON_MS` (five: plain /terminal, the terminal's pane once the terminal is known, the moment from which `pickedUp` is asked); `HandOver.coming()` (the terminal was asked of the app and has neither been listed nor had its time: `transport.js` `route` starts nothing here meanwhile, told through `terminalComingBy`), `unseen()` (asked, over, never listed, the conversation away: the door opens nothing else), `stillEnding()` and `notBefore` (a stop answered with Claude Code still running: `back` takes the conversation back ten seconds later), `missed()` and `kept()` (the pane said none appeared: one that appears within `LATE_MS` is said by `Builtins` `late`), `wasOpened(who)` (a start the daemon refused is asked again `RETAKES` times, six, `RETAKE_MS` apart, ten seconds); `sawThere` (the typing's look tells the pane's watch); `NOT_LISTED` says "tries to take the conversation back"; `typeThere` shows both panes again whoever had shown the terminal alone; the module's `askedFor` (a terminal) is `openedFor`, and `Builtins.askedFor` (a version) keeps its name; since pass 26 (term26) THE HAND-OVER GOES BY THE FACT, NOT THE MEMORY, and the design is written at the head of the hand-over's part of this file ("BY THE FACT, NOT THE MEMORY": the two facts that outlive a pane, the app's list of terminals and the daemon; THE WAY BACK, THE DOOR, A MESSAGE; what the memory still decides, each with the fact that corrects it): `Builtins.back` asks the daemon for the start where the pane says "in a terminal" and no terminal with the conversation is listed, `LISTED_MS` after its first look that found it so and only while looked at, whatever it remembers; asked again `RETAKE_MS` (10 s) later and twice as long each time, to `RETAKE_MOST_MS` (an hour) where the daemon refused and `LINK_MOST_MS` (a minute) where the asking itself failed; before every such asking it asks the daemon's `status` whether Claude Code runs here already (`STATUS_MS`); `sooner` (his Enter at the door: `SOON_MS`); the record forgets only what has settled (`HandOver.end`) and has `early()` and `bare()` (26R1 is closed by the way back, not by carrying `left` and `notBefore` over from a predecessor as the lens proposed: `handOverBegins` makes a new record as before); `RETAKES`, `heard` and `wasOpened` are gone (a comment at `SOON_MS` still names `wasOpened`); `pickedUp` is asked at the last look alone (26S4); `hint` says "/NAME may run in a terminal's Claude Code…" for a gated row and for a name without a row, "runs only" where the program's list gives the name as a command nothing gates, and nothing for a name the helper says is `off`; the row of a gated command is marked `MAY_BE_TERMINAL` ("terminal?") where an ungated one says `IN_TERMINAL` ("terminal") |
| `mod/keyboard.js` | where the keyboard is, for one pane (box, a field, a card, a sheet, the pane): the one place every key rule asks; and what a key of the table does in its place now (`does`), by whichever door it comes: its bound action (`act`) or the key going down (`down`). A bound key ends in the mod: nothing is handed on to the app. Also what a copy knows of its own pane (`known`, `own`, `inFront`: the name the layout document gave it, else the pane its Agent holds, else the only native pane of its tab): `named()` goes by it; a name the document gave is taken back (`unsure`) when the Agent's later read has more than one pane the copy can be |
| `mod/keymap.js` | the one place that binds the mod's keys (`bound`: the box's set, the find bar's, the pane's and the card's, the agent's), and binds them again: at a write of keys.json (`keysWatched`: each pane's wait on the app's `watchFolder(appHome())`; every set again at once and 1.2 s later, each set by itself) and when the app's own keys are others than at the last look (`keysLooked`, asked by the pane's one-second loop). The app builds its keymap anew at every write of keys.json, one that changes no key too, and drops a mod's bindings |
| `mod/kept.js` | what the mod keeps, the one reader and writer: tab records and choices in the app's `shared()`, a conversation's draft, pastes and unsent messages in files of their own (one writer for all its panes: `sendingOf`); never `localStorage` (each pane has a stale view of it and writes the whole file) |
| `mod/quote.js` | quote into the box: part of a message once copied (the pane has the system press the copy key when a selection ends; else the person's own copy), a whole message by its icon; where the Quote button comes up (after a double click: at the word) |
| `mod/bridge.py` | daemon on Claude's machine + its commands (ensure, send, sessions, files, prompts); a slot's own files and the cache are opened as files of its own, never through a link, a pipe or a second name of another file; one writer of JSON for everything the pane reads (`as_json`: a number JSON has no word for is null); what counts as the person's work that would end with the daemon (`shells_held`: a "!" line that runs, and a job one left running); what holds a daemon that an install leaves in place (`holds`: a turn, a question, shells, background work, a schedule; `ensure` answers it with `stale`, and `meta` names each held job's line in `jobs`, a line that still runs too; the slot's file is saved where a "!" line begins and where it ends); the daemon's rows for what a "!" line left running (`left_ended`, `left_stayed` for a job it may not signal, `left_orphaned` at the start after a daemon that was ended from outside: `shells_ended` in the slot's file says whether the end ran), each written behind the signals; how such a row names the person's line (`fenced`: 200 characters, one line, hidden characters by number from `HIDDEN`, a copy of `format.js`'s table); how long a schedule that comes again stands (`schedule_age`); a daemon's end waits, 1.3 s at most for all together, for the "!" lines whose shells it ended to write their rows' ends (`lines_say`, `SHELL_SAYS_S`), and a group that refuses a signal counts as another user's only if it still refuses 20 ms later (`group_refuses`, `SHELL_DEAF_S`); a "!" line's start and the end's lists of what is to end are under one lock (`shell_starts`), and a line the end overtook is not run and says so (`not_run`); the end collects a line's dead before it asks whether its group is there, so a job that ignores TERM under a shell that heeded it is ended too (`lives`, `collected`); a Claude Code that is over while something else holds its output is said to be over by the main loop (`end_unsaid`, `claude_over`); the one place where a Claude Code's last words are given up on (`given_up`: nothing more of it is taken, the line its reader is in is waited for one second, `taking`, `GIVEN_UP_S`, then its end is said: `exit` stands before `bridge_exit`), and the look's wait has an end that no line moves (`LAST_WORDS_MOST_S`, ten times `LAST_WORDS_S`); what was handed to the daemon is collected the moment it ends (`collects`, `collect`: SIGCHLD through a pipe, `waitid` with `WNOWAIT`), told from the daemon's own children by a registry of what this process started (`Own`, `OWN`, `own_starts`: it stands in for `subprocess.Popen`; `flying`: a start under way), with the two-looks rule as what is left over; the rules "Always allow" writes are sent whole (`suggested` beside `asked`, `rules_whole`, `copy_of`; the request's line says `suggestions_kept`); the names of a Claude Code session's own markers (`DROP_ENV`): taken out for the daemon's own Claude Code, out of the start of the shell that is asked for the person's environment (`login_env`'s `base`), and said to the pane for a terminal's (`markers_in`: `status <slot> --cut` says `terminal.drop_env`, by the environment of that short `status` process). Since pass 25: nothing is written into the slot behind the daemon's last word, by two doors (`Daemon.save`: none once `said_last`, but for `run`'s own closing `save(last=True)`, looked at under `saving`, the lock the file is written under; `Log.append(last=)`: no line behind the one that is `bridge_exit`, whoever asks, `owed` and `again` the same); the `reset` line says `mode`, the one the start that follows is given, where it is given one (`Daemon.mode_next`, `mode_given`: the options' mode and the conversation's own arguments behind it, the last `--permission-mode` of them that IS a mode: the pane's rule word for word, with the pane's six modes as `MODES`, held against `store.js` `PERMISSION_MODES` by a test); since d25b, behind the last word `/add-dir` and `stop --handoff` answer `{"ok": false, "error": GOING}` unless the folder or the hand-over IS written (`put_down` holds `handed_off` and says its line in one step with the look at the last word); a picture beside the log (`blob_of`) is written beside its name and put in its place whole; since pass 26 (d26): `Daemon.keeps(change, line)` is the one door for what a command keeps in the slot's file (the folder of /add-dir, `moved_to` for /cd, `mode_chosen`, `model_chosen`): `change` is run and `line` written in ONE step with the look at the last word, under `last_word`, and behind that word neither is and the command is told GOING; `Log.append` answers None for a line it refuses, so a message with no row is taken out of `written` and told GOING; a "!" line answered yes has its row or "… was not run" before `bridge_exit` (`last_look`); the folder's yes (`trust`) is written inside the work the starts' lock holds; THE SOCKET'S DOOR: the loop takes callers until `door_shut` (not until `stopping`), a daemon that ends answers each as `handle` does (a message: GOING, at once), then the socket's name goes, `last_callers` takes whoever had connected (until nobody came for `DOOR_S`, 0.05 s, and `DOOR_MOST`, 64, at most), and only then is it closed; a command that needs Claude Code is told GOING in a daemon that ends (`serve_one`); `mode_given` reads a start's words by the PROGRAM's rules (`--dangerously-skip-permissions` is `bypassPermissions` and wins; `manual` is `default`, `MODE_WORDS`; of two modes the last; a value that is no mode, or none: no mode named; behind `--` the prompt; behind one of the daemon's own eleven options that take a value, `VALUED`, its value), held with `store.js` `modeGiven` to ONE table, `test/d26-modes.json`; the daemon's first line (`bridge`) says `mode` as `reset` does; the daemon's own clock has a name (`LOOK_S`); `stop_other_holders` asks whether a daemon lives in a slot before it reads the slot's meta, and skips a name that is no slot's |
| `mod/tail.py`, `mod/send.py` | the log reader and the sender the pane runs all the time (kept tiny: python's start-up is their cost); the reader tells a stream piece and a thinking count by a line's head, not by those words anywhere in it (`HEAD`, `PIECE`, `COUNT`); its header says how many bytes follow it (`"n"`), in every answer |
| `mod/transport.js` | bridge install, daemon start through `hc run`, the pool of waiting tails, uploads; the one ledger of a message's way out and back (`Out`); what holds an older daemon behind an updated pane, and the pane's words for it (`heldBy`, `heldNotice`, `sendNowLater`, one table: `HELD`); while something that is no turn holds it the far side is asked once a minute (`renew`), through a turn and under a card too, and an `ensure` answer that says nothing of the build changes nothing of this; a reader's answer that names no place in the log is a read that failed, and reads that bring nothing and come back at once are slowed past the third in a row (`breathe`); what keeps a conversation from being read, the link, the far side's answer or the pane's own code (`Session.away`, `onFault`, `unexpected`); a read is taken only where its body weighs what the reader says it sent (`cameWhole`: the header's `n`, else `o - from` for a live read), and one that does not is read again from the same place, at growing waits; a send and the helper's answers are believed only in their shape (`sendTo`, `bridgeJson`); a pane asleep where the look hears "no daemon" asks the reader once whether the log started over (`Session.startedOver`); since pass 25's second wave `route(cmd, how, at)` takes `at.coming`: with a terminal asked of the app and not yet known to be there, a dead daemon of a handed-off conversation stands as `left`, so a message or "Continue here" starts nothing here and is told `AGAIN` ("this conversation just went to a terminal: send that again to bring it back (quit Claude Code there first)"); the hand-over's record names itself here (`terminalComingBy`: this file imports nothing of the pane's doors), `send` and `wakeHere` both ask it; `going(e)` (exported) says whether an error is the daemon's GOING; since pass 26 (term26): before anything is started for a daemon that is gone, a pane that has read no word of a hand-over asks the slot's `status` (26R5: `handedOff` is the asking pane's own reading of the log, and another pane's hand-over was unknown to it), and `startedWith` takes "in a terminal" from the slot's `meta.handed_off` (`wentToTerminal`); a failed stop says which of three it was (`answered`, `unanswered`, or the asking itself failed) for the door's three sentences |
| `mod/store.js` | pure reducer: protocol events → view state; a task's ends are told apart by the run Claude Code names (`laterRun`, `runs`, `lineNote`), never by counting; a line that cannot be read costs one row that says whose line and which kind of fault (`lineKind`, `faultSays`, `plainWord`), not the JS message; the same words for a part that cannot be drawn (`drawSays`, `OWN_FAULT`, `FAULT_LISTED`), and the pane's note of its own faults (`faultNoted`, forty names at most; it answers whether the fault is kept, and "/status lists the fault." is said only then); the checklist is taken at a TodoWrite's answer that is no error (`taskListFrom`, `todoOf`); what a local command printed as its error is a note of its own kind, plain (`command_error`); a call's `input` and `result` records are replaced and never written into; the mode a start is given stands until Claude Code names its own (`startMode`, from the start line's `--permission-mode`, `modeGiven`, or from the pane's word of what the next start is given, `sleeps`, kept over the store's and the transport's reset by `startOver`; `shownMode` reads it last). Since pass 25: the daemon's `reset` line names the mode of the start that follows, and the `reset` case takes it as `startMode` where it is one of the pane's modes; `spawn` keeps the program the daemon started (`session.program`, the start line's `claude`); the note of a local command keeps `local_command_outcome.kind` as `outcome` (a short plain word, or no field); since pass 26 (d26): `modeGiven` reads a start's line by the program's rules with its two tables (`MODE_WORDS`, `VALUED`), the same as `bridge.py` `mode_given` and held to it by `test/d26-modes.json`; the `bridge` case takes the line's `mode` as `startMode` where it is one of the pane's modes (a daemon woken under a connected pane said "ask" while the history was read back) |
| `mod/transcript.js` | transcript rows: markdown, code, thinking, tools, diffs, notices; what a row may cost a frame (`Budget`: its calls, and the 16,000 characters a drawing gives the colourer, `colours`); a row that throws is a line that says its kind (`rowOrError`); a plain tool call is one line and opens by nothing but a click, Ctrl+O or find (`toolRow`), and runs of tool calls are one line each (`FOLDED` beside `OPEN`, the look before, which `/tools open` gives back; one machinery for both: `folded`, `runsIn`, `hides`, `byHand`, `broughtUp`; a run is named `fold:<its first call's row>`; what goes behind a run's line and what a run folds from is one sentence, `settled`: ended well, no steps of its own; "stays behind the line" is asked in one place, in `recentRows` (`stays` since pass 25, it was `behind`), by the drawing and by the count of lost views alike; a line's counts are grouped); a long list in a row is paged (`pagedList`: findings, to-dos, pictures, a search's results). Since pass 25: a run's line is drawn where the run begins AND over the oldest row drawn of a run that begins earlier, and is one of the frame's `limit` children (`full`); a click on a run's line keeps the window's first row (`turnRun`, with `heldFrom` and `scroll.js` `span`; `UNDER`: the line and twenty calls stay where the line is the frame's last child); `recentRows` takes every row and `until`, so a line says its whole run on every page; what he unfolded is read once a frame (`byHand`), a run keeps which of its rows stay in sight (`run.seen`, `inSight`), and a frame looks at no row behind a line (`shapeOf`); a line names a kind by the call's whole name, twelve kinds and then "… N more" (`byKind`, `KINDS`); in the look before a run is named by its stretch's first row, and `run.name` is its line's where that differs (`lineName`); since pass 25's second wave ONE walk says what a frame draws (`Children`: `step(i, n, most)` says what comes at a row, what it costs and whether the frame has room; `again()` is the walk as it stood): the drawing, the count of lost views and `heldFrom` go by it; `heldFrom(shape, top, most, upTo)` counts the rows from a row on as a frame's CHILDREN (a folded run is one; a row that shows nothing is none and is held whatever the room), and `recentRows` hands it to `scroll.js` as `held`, with `until` (the first row after what the frame holds) and `lines` (`linesOf`: how many LINES the rows from `a` to `b` are, for the pager's counts, kept from frame to frame in `linesKept`); since w25 a run folds once `FOLD_FROM` (3) of its rows are done with and `CALLS_FROM` (2) of them are calls that ended well (`FOLDED.least`), so `callsSay` never says "1 tool call"; since pass 26 (scroll26): the frame hands the window its two counts, `heldFrom` (the children from a row on) and the new `heldBack` (the children before a row), which `scroll.js` asks as `held` and `back`; a click on a run's line goes through `turnRun` to `pos.put` (`span` is gone); a folded run that a window begins inside is drawn as its line there too (it was drawn row by row: a second shape of one page); and (rows26) `callsSay` and the look before's `stepsSay` name a call by `tools.js` `callKind`, the head of a row by `toolNamed(name, 128, 32)` |
| `mod/tools.js` | what each tool call says on its row (pure); which to-do is the current one and how it reads, for the row and for the checklist over the box (`currentTodo`, `todoText`), and which to-dos the open checklist shows (`todosShown`); every field of a call that is a word is read as text (`asText`, a count through `numberOr`); a diff counted once and made by the page asked for (`diffOf`: `count`, `stats`, `lines(from, to)`, `text()`; `diffLines` stays for a card); which calls are of a run, by the name alone (`runCall`: none of Task, Agent, Workflow, AskUserQuestion, ExitPlanMode), which of them are one line until unfolded (`plainCall`: a `runCall` with no steps of its own) and what kind a run's line counts a call as (`callKind`: since pass 25 a server's tool with its server, each part 32 characters at most, a built-in's name 64). Since pass 25 one function says an MCP tool: `mcpTool` (the name with blanks: the row's head) and `mcpSaid` (`tool (server)`: the run's line, and the card's heading in `asks.js`); a path that is no text and not nothing is said as text (`describeCall`'s `short`); since pass 26 (rows26): THE ONE NAMER of a tool is `format.js` `toolNamed` / `toolSaid`, and `callKind` is `toolSaid` at 32; every title and fact at the end of a head is one plain line (`plainLine(…, 300)`); ONE TABLE of who decided, `DECIDED` by `decision_reason_type` (`decidedBy`): `says` (the card's line before the quoted text: `askwords.js` `whySaid` reads it), `refused` (the refused row's words), `alone` and `unsaid` (the sandbox); `deniedReason` is the pane's words, then what was said between quotation marks, one plain line of 220 (`REFUSAL`, `format.js` `quotedLine`): `Refused by a permission rule: "…"`, and `Refused: "…"` for a type the table lacks |
| `mod/rowparts.js` | what each row shows, part by part, and what unfolds it (pure): the transcript draws from it, find reads it; the caps (`CAPS`), among them what a coloured line is charged (`piece`, `linePieces`, `overLines`: a block the row cannot pay draws its lines plain) and `colourChars`; which notes are markup (`plainNotice`: only those whose words are Claude Code's, Claude's or the daemon's) and a plain note's forty lines (`noticeLines`); the lists that page and what an item costs (`LISTS`, `CAPS`: findings 25 folded, 50 a page; a call's to-dos 40 and 100; pictures 20 and 50; results 10 and 50; `CAPS.checklist` 20 over the box; `CAPS.fold` 32 calls for a run's line) |
| `mod/workflow.js` | a workflow's pure rules: how each agent of a run stands and what its line says, the groups by phase, the counts, the outcome, what the run returned (reads only `format.js` and `tasks.js`) |
| `mod/tasks.js` | whether a task has ended, asked in one place (`taskRuns`); a paused task has ended, with its own word (`taskPaused`) |
| `mod/rowviews.js` | each row as a view of its own, drawn again only when its row changed; made and released by a timer after a frame, never inside one; since pass 26 (rows26) `Rows.tell` counts a view whose row is in another state than its last drawing drew (`rec.was`) at `UNKNOWN_MS` (8), as one whose surroundings changed: 23 edits ending together were ONE paint of 42,090 kit calls, now 8 paints of at most 5,490 |
| `mod/scroll.js` | where the view stands: the window of rows, following the end, the scroll keys (pure; the kit has no scroll position); since pass 25 `span`: the window keeps its first row and grows to what a frame can draw before it leaves rows out at the newest end, for a run of calls unfolded or folded by its line (`transcript.js` `turnRun`); since pass 25's second wave the window is counted by a frame's CHILDREN wherever it moves: `held(top, most, upTo)` (what the rows from a row on are as a frame draws them; the frame hands it over through `keyRow`, `asDrawn`), `first`, and `turn(where)`, a page of `WINDOW` (40) children up to `MAX_ROWS` (80), which the two pager lines (`page`) AND the keys (`key`) call; `keyRow` takes `until`, `held` and `cut`; a `spot` whose row left the frame under the person's own act is forgotten; since w25 `whole`: a view that does not follow keeps the page's first row while rows come (`window` holds the count the last whole frame had). SINCE PASS 26 (scroll26) ALL OF THAT IS ONE DESIGN, written at the head of the file ("THE WINDOW", "ONE UNIT", "THE RULES by which every act moves it", "THE VIEW"): `start` is the ROW the window begins at while it stays, null while it goes with the end; `limit` the CHILDREN it holds at most while it stays (`MAX_ROWS`; only a find makes it less); `tail` the children it is while it goes with the end (`WINDOW`), `more` what it is more there after "Show earlier" or a run unfolded at the end, until `follow`; `skip` is never set, worked out from those at every frame and act (`fit`); `floor` marks a kept window (a find's row, a run folded from a later page of it). The frame hands over two counts, `held(row, most, upTo)` and `back(row, most)`; rows and children are never added. Five rules: the window goes with the end exactly while the view does (`chasing`, `hold`); while it stays nothing but the person moves `start`; a page turned moves `start` or the window's end by `WINDOW` children (`turn`, for the two lines and the keys); Ctrl+O and "/tools" put it around the row he reads (`around`: `ABOVE`, forty, children over it), a fold clicked leaves it (`put`); a find puts `start` at its row with a small `limit` (`holdAt`), and "Latest", the end key and reaching the end let go (`follow`). `whole`, `base`, `span` and the shrunk `limit` are GONE |
| `mod/boxmarks.js` | the places that ride the box's text: which lines are which message's copy, where returned messages end, where a paste lands (pure; one mover for every change; `spans`: the text before every edit that goes across the marks is remembered, sixty-four of them, and a text that stands in the box again has its landing places again; the short way of reading a change is taken only where nothing is remembered; whoever makes a change says its splice, and only a change of the person's is read from the two texts and the cursor; a key that wrote what stood there is the person's new key before a paste only where it wrote all that the paste was keyed over, `rewritten`) |
| `mod/format.js` | how numbers, times, paths and text are said (pure); the one wording of a cut (`notShown`: "1,234 more lines are not shown"); a text for a notification, a status or a list's row: colour codes out, hidden characters written out, one line, cut by characters (`plainLine`); someone else's words on a card, as one plain line between quotation marks, a quotation mark of its own and a backslash with a backslash before them (`quotedLine`, pass 25); since pass 26 (rows26) THE ONE NAMER OF A TOOL: `toolNamed(name, most, serverMost)` → `{ tool, server }` and `toolSaid` → "Read" / "notion search (notion)": a built-in, and any name that is no server's tool, is its name; an MCP tool is "tool (server)", each part cut on its own; never `display_name`; a name that is no text is written out as the value it is; `NAMED_PART` (32: a run's line, a notification, "now: …"; a name alone has 64 there) and `NAMED_WHOLE` (128: a row's head, a card's heading); a name longer than its room is cut WITH A COUNT (`plainName`: "xxxxxxx…+9,937"); `plainCounted` (someone else's sentence on a card: past 600 characters "… (N more characters are not shown)"); `mcpName`, `mcpTool`, `mcpSaid` live here now (`workflow.js` says a tool too, and `tools.js` reads `workflow.js`) |
| `mod/markdown.js`, `mod/highlight.js` | text segmenting and syntax colours (pure) |
| `mod/mermaid-layout.js`, `mod/mermaid.js` | diagram parsing and layout (pure), native painting; when a source is large and stays source until asked (`sourceSize`, `LARGE`: 120 lines, 6,000 characters, a line over 1,000 in every kind but a flowchart, 240 nodes and edges of a flowchart); every loop whose bound comes from content ends by a count of its own; a layout that holds a number that is none is no layout (`sound`, `laid`) |
| `mod/composer.js`, `mod/input.js` | text box, `/` and `@` lists, attachments, history, controls; the shell line's "!" as a mark beside the field (`bang`); what the pane itself puts back in the box, which never runs as a shell line or a command with the words under it (`withAbove`); the one place where a key that sends acts on the box as it was pressed, plus a paste already on its way (`asPressed`, with `pressedOn` and `notSent`: Enter, the send button, Ctrl+Enter and the scripted send all go through it; a "/" line or a shell line goes only where each paste under way added to it, `addedTo`); an Enter that is not to send is taken out again with what it stood in place of selected again (`unbroken`); Enter takes the "/" list's pick only where the list is drawn for the box as he pressed (`slash`, as `menu` asks it); whoever changes the box says the change (`changed`'s `said`); a long text that is the text before his last change again, or that arrives selected, is his undo and is not folded as a paste (`cameSelected`: what is selected is no longer than what came in, but for the one character an undo's key takes and for the very text his last cut left, `cutFrom`); a message that came back above a line of his that would run says so for as long as it stands there (`TYPED_UNDER`, `underNote`); the "/" list's third group and Enter on one of its rows (`commands`, `terminalFor`, `inTerminal`: only the person's own Enter, on a whole name, with nothing attached, not under a card, not while Claude works, not where the Enter waited for a paste; `terminalFor` asks `builtins.js` `named` and nothing else, and `submitText` asks `needsLogin` before it hands over); `cutFrom` is kept for a cut by any door of his, a paste the pane landed too; the one way a line that was taken out of the box for a terminal comes back (`lineBack(box, why, cx)`, pass 25: whole, by `giveBack` with the pastes kept before the clear; only into a box that is `free()`; the "/" list closed for it, `picks.closed`; over words he typed meanwhile only the line that says why, for a minute, `OVER_WORDS_MS`); and since pass 25's second wave the one way a line LEAVES the box for a terminal, for both doors (`toTerminal(line, typed, said, own, cx)`: Enter on a terminal's command through `inTerminal`, and "/terminal LINE" from `submitText`: the box kept as `{ text, pastes }`, `wentAs` for ↑, `openInTerminal(…, own, box)`, `lineBack` on false; `inTerminal` keeps only its own three refusals: a paste raced, a card, a turn); `submitText` hands `needsLogin` the row; the "/" list picks no row by itself where the word typed is the whole name of ANOTHER command that Enter carries out under that name (`slash`, `namesOther`); `sayNotes` says its notes BESIDE a line of the pane's that still holds; `input.js` is what the box decides with no Herdr calls (pure), among it where Enter wrote its line break and over how much, by the cursor (`enterSpan`); since pass 26, the "/" list (list26): `input.js` `matches` ranks a name typed whole, then rows whose OWN name begins with the word or has a word that does, then rows that only another name puts there, last the word inside a name, and a row carries `via`, the other name it is there for, drawn dim beside the name (`/clear (reset)`); `Picks` keeps a pick he moved to by the ROW, not its place; Tab with no row picked keeps his word and a blank (`listKey`, `keepWord`); the line under the rows says what the keys do as the list stands (`keysSay` by `onEnter`, which asks `submitText`'s questions in its order; the two tables `ENTER_ON_ROW` and `ENTER_ON_WORD`, twelve lines; `completes` is the condition under which Enter only writes the row's name); a "/" or "@" list that opens anew picks by itself (`changed`: asked where a list COMES, since Enter's own line break passes through `changed` before `submit`); and the box (term26): Enter with words under a card in its first moment answers nothing ("Not sent: what Claude asks above had only just come up when you pressed Enter. Your words are still in the box.", `asks.fresh`); the login refusal keeps the line in the box; his line is kept beside the draft from Enter until it is typed in the terminal or his again, so a pane loaded anew has it (`commandLeft`, `leftPlaced`, `takeLeft`: "Back in the box: the pane closed while this line waited to be typed in a terminal: …") |
| `mod/asks.js` | permission, question, plan approval cards: their drawing, their state and their keys; the one door of every answer (`Asks.answer`: a card that can only be denied takes no other), one door for a click on a form's choice (`Asks.pickChoice`); the one rule of an answer's doors (`Asks.waits`, pass 25: the very ask is among the asks and no answer of its id is out; asked first by `answer`, `submitForm`, `submitQuestions` and `respond`, and one that does not wait answers nothing and says nothing); the heading names an MCP tool by `tools.js` `mcpSaid`; since pass 26 (rows26): the heading names the tool by the one namer whatever the input is (`toolSaid(name, 128)`, never `display_name`); every door that changes what a card holds or sends asks `Asks.waits` FIRST (`pickOption`, `digit`, a click's guard, `pickChoice`, `answerWithText`, the arrows of `key`: a double click on a single question's option toggled the pick off under an answer on its way), and `st.sending` holds the pick while its answer is out; a question's words are kept by the texts they are made of (`askedOf`) |
| `mod/askwords.js` | the words of the cards (pure): a card's choices and the answer each one sends, a server's form, what a request holds that its card does not show, a Workflow call as its card says it, a skill an MCP server serves (`skillAsked`, `skillSays`); how much of a server's form a card holds, worked out once for a request (`FORM`: forty fields, 200 choices; `formOf`, `form.more`: a form with more fields or more choices than a card draws is listed and can only be declined, `UNSHOWN_SAYS`); what Esc does on each kind of card, for every line that names it (`escVerb`, `escSays`); what he approves is on the card, whole: a file tool's path stands whole in the heading up to 4,096 characters, and past that the card can only be denied (`pathAsked`, `choicesOf`); the heading of a server's card is the pane's sentence around the configured server's name, and all the server says stands under "Text from the server:" as plain lines (`serverAsks`); a form's field of several choices (`readForm`'s type `several`, `listedOf`, `pickedOf`), dates checked; which suggested rules "Always allow" may send (`saidSuggestions`, `suggested`, `cutRulesSay`: one the log's copy cut only where the daemon says it keeps them); why Claude Code asks, under the call (`whyLines`, `whySaid`, `whyReason`, `ruleInvolved`; since pass 25 every line is one of two: the pane's own sentence, from a closed set, or what the request says, on the line after a pane's line that ends with ":", quoted by `format.js` `quotedLine`, 600 characters of a reason and 160 of a rule's text; who says the reason by `decision_reason_type`, `WHO` and `hookNamed`, and "Claude Code says:" for a type the table lacks; the rule its `matched_ask_rule` names as "A rule from <where> is involved:", `RULE_IN`, and nothing of what the rule does; `BYPASS_TOO`, "Asked in bypass mode too.", a line by itself in bypass mode; a plugin's own call is headed by `pluginNamed` / `fromPlugin`; a plugin's or a skill's name only where it has the shape Claude Code holds one to, `NAME`, in quotation marks); how many choices a field takes as counts a person can pick, and the words where none fits (`counts`, `noPick`); `asks.js` draws from it; since w25 the "why" rows say no more than the request tells (`WHO`, nine types: `classifier` is "Auto mode's check says:", `permissionPromptTool` "Claude Code says of the permission tool:"; `other` has no row and reads as `SOMEONE`, "Claude Code says:"; a hook of the source `settings` is "A hook says:", `hookNamed`; under type `rule` with a reason, "A rule is involved." is added only where the request names where the rule stands, `whySaid`); since pass 26 (rows26): `WHO` is gone, `whySaid` reads `tools.js` `DECIDED` (one table with the refused row); `sandboxOverride`, whose only text is the bare word `dangerouslyDisableSandbox` or none, is the pane's whole sentence, "Claude Code asks because this call would run outside the sandbox.", with nothing quoted; a question card's words (`questionSays`, `ASKED`): the header (40) and each label (80) one plain line cut with a count, the question and what an option means (600 each) one plain line and past that "… (N more characters are not shown)"; `serverAsks` is also what the notification says of a server's form |
| `mod/sheet.js` | the registry of sheets: one way to open, close, draw, size and key what covers the transcript; a sheet's rows of facts, which copy their value at a click (`factRows`) |
| `mod/sheets.js` | what covers the transcript: resume, session, tasks, usage, context, rewind, file, help |
| `mod/steps.js` | an agent's earlier steps in "Background work": read by pages from the daemon, drawn like the log's own |
| `mod/screens.js`, `mod/screens-text.js` | sheets for Claude Code's terminal screens (plugins, settings, release notes, activity, …): drawing, and the pure text behind it |
| `mod/find.js`, `mod/findbar.js` | find in the conversation: matching (pure), the bar and going to a row |
| `mod/states.js`, `mod/notes.js` | limits, logins and what a stopped session says (pure), what a conversation that is not being read says, by whose fault it is (`awaySays`: only a link that is down is "Not connected"), the login card |
| `mod/clipboard.jxa`, `mod/mod.json` | reading copied files or a picture from the Mac's clipboard; the mod's manifest |
| `mod/mermaid-scenes.js` | gantt, quadrant, journey, kanban, git graph, timeline (pure); class and ER as graphs |
| `mod/agent.js`, `mod/standin.js` | the pane as one of Herdr's agents: the stand-in terminal and its block in the layout document; the script and the document's shapes (pure). `standin.js` `modPanes(doc, mod)` is the one walk over a machine's document for the mod's panes (`paneAt` is its first with that id). `agent.js` `docsFor` says which machines' documents a copy that does not know its tab asks, in order: this computer first where it is among the machines the app names (those it lists a pane of the mod on, and the tab in front's), then the other listed ones, the machine of the tab in front, Claude's machine, this computer, the others; a far machine the app calls unavailable last. The panes a copy can be are counted by their ids (`findOwn`, `whichPanes`). Since pass 24: a terminal the app's list does not have yet is asked of the core (`unlisted`); a native pane left in a place sized in px trades places with a stand-in's block, one swap for a document as read (`standin.js` `roomless`, `agent.js` `trades`), or its block loses its `size` (`cramped`); what a copy told Herdr belongs to one terminal (`toldTo`), and the oldest of two stand-ins that share a fifo is told anew once it is alone (`shared`); the stand-in's script is told the folder to the character or not at all, and a title is cut on whole characters (`standin.js` `folderLine`, `cutWhole`); a pane's blocks in the document's order (`blocksIn`); since pass 26 (a26) 25A6 IS BUILT: while a terminal's Claude Code has a conversation and Herdr lists it, nothing stands for the conversation's panes, and the stand-in is made again when it no longer does (`agent.js` `elsewhere`, `keepAway`, `awayStandIns`; `on` is the switch and the props, `wanted` is false while away; "/status": "not listed while the conversation is in a terminal: Herdr lists that terminal's Claude Code"); a copy that was away starts no stand-in until it has seen "going" for `BACK_MS` (one clock, `goingAt`; `due()` asks at each wait whether one is still due); a stand-in that has the keyboard hands it to the pane before it ends (`AWAY_HELD`, 3 s at most); the block is not moved while the pane says "going" or "there" (`heldMove`: layout writes per hand-over and back 2 → 1, by a26's count in the stand-in app); a copy that came to share a pane notes what its conversation's other copies held (`crowd`) and looks again when they hold other panes (`crowded`: 26A1); a pane gone from the list is looked into at the next look, not at the sweep (`missing`: 26A2); `attach` looks into its block's place as into its pane's (`place`: 26A4); a stand-in whose own pane is among two traded panes trades with its own (`standin.js` `traded(…, pane)`: 26A5); the order is looked into once more two seconds after the mod moved its block (26A6) |
| `mod/agentkeys.js`, `mod/agentswitch.js`, `mod/agentlists.js`, `mod/agentabsent.js` | the agent's parts: the keyboard handed over at an agent jump, the on/off switch (`/agent`), the app's lists as the agent reads them, panes that do not run. `agentlists.js` also holds the one rule for a write of the layout document that met another writer's change: read again, `WRITES` (4) writes in a row at most (`readAgain`, `rewritten`); every writer of the agent code asks it. `agentabsent.js` `tabsOwn` says which panes a tab's conversation has: those with no slot and no `new`; `ownPanes(doc, slot, tab)` beside it is the one answer to "which pane am I", by the props each block of the layout document was made with. Three ask it and no second rule stands anywhere: the Agent (`agent.js` `locate`), the keyboard (`agent.js` `whichPanes`, `main.js` `whoAmI`: only where the answer is one pane), and what stands for a tab's pane where the tab's record is gone (`main.js` `standsFor`). While herdr-core says no, `main.js` `awaitsOwn` asks for the tab's own panes further apart, a second at most (`OWN_AGAIN_MS`, `OWN_APART_MS`, `ownDue`: seven asks in its five seconds, the last in the last second). Since pass 24: `agentabsent.js` keeps the address `hc run` answered until the app's list has it (`startedFor`), and of a pane no copy holds all stand-ins but the oldest are ended at every pane's sweep (`oneTooMany`); `agentkeys.js` asks `pane.focus` once for one coming, again after 300, 600, 900 ms and then once a second, and takes the keyboard into the box only when the app names the pane and he pressed nothing in it since (`arrived`); since pass 26 (a26): `agentlists.js` `awayIn(handedOff, id)` is the ONE decider of where a conversation is while it is not here: null (here), "there" (the slot says handed off AND the app lists a live terminal that picks the conversation up, reports a state and has a pane: `commands.js` `resumedIn`, imported), "going" (handed off with no such agent); only "there" retires the stand-in; `BACK_MS` (1 s: a list that misses a terminal at one look is no end); both doors go by it: a pane that runs (`main.js` `report()`: the log's `handed_off`), and `agentabsent.js` for a pane that does not (`standFor`, `awayFor`: its daemon's `status` once, `meta.handed_off === 'terminal'` with `meta.session_id`, then the app's list every five seconds; `speakForAbsent` ends a stand-in that says "working" or waits; `Caretaker` has an `end`) |
| `mod/newpane.js` | a pane made by a split key (`new` in its props) is replaced by a pane with a conversation of its own, and never holds one itself. The panes to replace are the layout document's blocks of this mod with `new` and no slot. Each gets a pane split off it with a made-up slot, the folder and machine of the pane the person was in, and the id of the pane it replaces (`from`); the two trade places and the old one is closed. Every command is given from a fresh reading of the document; nothing is guessed by time or order. A job has one state (`found`, `asked`, `failed`, `closing`, `left`); a failed or left one is tried again at the next document (`renew`): five times in a copy's first minute, then at a later key, a reload, the app's start. Meanwhile the pane says why it has no conversation. A pane is asked for only by a document that was asked for a full second (`LAND_MS`) after the module was loaded: what the module before it asked for is in the document by then, so a key just before a reload gives one conversation. A pane left over in a tab of another space is replaced in that space's folder and on its machine (`carryOn`). Of the pane itself nothing is kept outside the module (until 2026-11-23 such a pane could "go on by its tab", and the tab's record had to remember it: deleted). Since pass 24 one thing is: where the person was at a key, for a minute, in the app's shared state (`my-claude.wants`, sixteen at most, written at a key and when the pane asked for has come, never by a clock), so a reload between the key and the ask does not lose the folder; a pane goes by the word of the key pressed in the nearest pane before it in its tab's document (`comesFrom`, `wantFor`); the two silent seconds count from the key (`Newcomer.born`); a try that learns from its own document that an ask came to nothing asks for the pane by that document (`carryOn`: `READS`' `again` against the ask's time), and a copy's clock does not stop while its last try's document is awaited (`look`, `HEARD_MS`, half a second). Since pass 25, two rules of documents, both in `read`'s and `carryOn`'s comments: a document says nothing older than its ASK and may be as old as that however late it answers ("a second after" goes by when the document was asked for); and a document asked for before the last one taken was heard says nothing (`READS`' `heardAt`: the old rule by the asks' order is its special case and is gone). And the word of a copy made anew for a pane that was there says where he is NOW: it is marked (`anew`), comes after every key's word in `wantFor`, and stays marked in what is kept for the next module; `copyOf`'s `holding` takes only a copy that knows itself in the pane's tab. Lines nothing reaches any more, listed in the ledger ("Left by a25") and not deleted: `WHY.refused` and what goes with it (a mod's `run` answers nothing) |
| `mod/ui.js`, `mod/verbs.js`, `mod/icons/` | small shared parts |
| `test/store.test.mjs`, `rows.test.mjs`, `screens.test.mjs`, `format.test.mjs`, `input.test.mjs`, `mermaid.test.mjs`, `standin.test.mjs` | the pure modules alone, on `fixtures/` |
| `test/pure.test.mjs`, `find.test.mjs`, `rowparts.test.mjs`, `asks.test.mjs`, `sheet.test.mjs`, `transport.test.mjs`, `ui.test.mjs` | UI modules loaded against stand-ins for the kit |
| `test/pane.test.mjs`, `commands.test.mjs`, `sheets.test.mjs`, `scroll.test.mjs` | the real pane over a scripted far side; each sheet's words are in `test/golden/sheets.json` |
| `test/stubs/`, `test/drive.mjs` | the stand-ins (kit, app, far side, pane); `drive.mjs` plays the app around a real pane. Among them: `mac.mjs` (the Mac and its clipboard script, one stand-in for the eight test files that pasted there), `splits.mjs` (the app's split, swap and close, with each pane's room), `core.mjs` and `a18-both.mjs` (a fake core; both writers of the layout document in one world), `herdr.mjs` (the app: `props()` of a pane made without props is null, as live; `run` answers nothing unless a test says so, `__runs`, as a mod's `run` does live), `pane.mjs` (`fakePane` has the `faults` map and `toolsOpen: false` a pane has: a stand-in that answers anything answers a boolean field too). Of pass 25: `term25.mjs` (`world`, `planOf`, `walk`, `shrunk`: THE WORLD for anything about the hand-over's timing: a stop that takes its time, a terminal listed 0 to 6.5 s later and its pane up to 1.2 s after it, lists that miss, `pane.focus` that takes time, a person who can act in the box only where he sees the pane; its clock moves a tenth of a second at a time; the file's head says what of it `ref/` or a live look backs and what nothing does); `term24.mjs` answers `stop` at once and lists the terminal in the same tick (it hid 25R1 and 25R2: it judges where a line goes, not when); `scan25-walk.mjs` (the box's own Enter for the 140 names × logins); `splits.mjs` `slow` and `core.mjs` `readLate` (a read of the layout document answered late, on its way out or back; nothing backs the times), and both refuse a command as the app does: nothing is said (`'throw'` and `'rejects'` are `'deaf'`); `fold24-walk.mjs` with the kinds `long` and `stream`, `streamed`, and its plants by `FOLD24_PLANT`; `rows24-walk.mjs` with thirteen scenes, `check` and `late` (a scene's name ends with "x"). A pane a test makes and does not close is held by `agentabsent.js` `copies`, and a hand-over belongs to its slot: a test that makes two panes on one slot closes each before the next (`v.close(cx)`). Since t25 that is one module's rule, `test/stubs/ends.mjs`: every `Session` made while a test runs is closed when that test ends (the file's root `beforeEach` / `afterEach`; one made outside any test is the file's and stays), a pane made with no word of its slot has a slot no other open pane has ("t" is a name: `named('t')` is another slot in every test, "t-7"; `own`), two open panes on one slot are for a test that asks (`realPane({ slot: 't' })`, or a slot's own name), and `allClosed()` is for a table of cases; it is imported where a test file begins (`register.mjs`, `register-tree.mjs`, `pane.mjs`, `drive.mjs`, `a16-world.mjs`), never first from inside a test; 17 test files still open a session beside an open one of its slot, each by asking (240 of 473 before). `term25.mjs` answers as `bridge.py` does (GOING to a message or a restart while being stopped, `woken`, `elsewhere`, the terminal's Claude Code a holder only `startMs` after the ask; a refused stop, `refuses`, and the daemon's `handed_off` line since w25), with the oracle's `lost` and `hidden` (`TERM25_TRACE=1|2` prints what he sees); `scan25-walk.mjs` has `early` (a "/" before Claude Code said a line); `fold24-walk.mjs` holds P1 and P2 (a click on a pager line brings rows; its count is of lines a click brings), with the plants `kinds`, `later`, `inside`, `byrows`, `onecall`, `rowcount` and `only=P1,P2` (`newer` is still written in `PLANTS`, and no test plants it since w25: the ledger calls it gone); `rows24-walk.mjs` has fourteen scenes (`broke`: a turn that fails) and reads a call's row as `toolRow` draws it; `splits.mjs` says when each read was asked and heard (`readLog`). Of pass 26: `scroll26-walk.mjs` (THE WINDOW'S WALK: a real pane, its rows through the store from a log in Claude Code's shapes, a person who reads, wheels, pages by the two lines and the keys, clicks runs and calls, presses Ctrl+O, says "/tools", finds, has the pane loaded anew; its oracle knows what he wrote and what he sees to the px and nothing of `limit`, `skip`, `floor`; eight plants); `term25.mjs` with the robustness lens' three acts (`planWith`: `reload`, `second`, `bline`, `bcontinue`, `closeb`, `closea`, `cut…`, `losestop`) and `term26-plants.mjs` (each plant the product's old behaviour put back); `list26.mjs` (the pane, the list read from its DRAWING, the oracle, eight plants) and `list26-table.mjs` (72 cells: 8 keys × 3 highlights × 3 worlds, on the recorded lists); `rows26.mjs` (the security lens' nine names through every door, expected values written by hand); `a24-walk.mjs` and `a24-keywalk.mjs` with tables of their own for a hand-over (`p26`, `twins26`, `how.away`; `PLANTS`: `left`, `crowded`, `misplaced`, `stays`, `blink`, `unswept`); `far.mjs` answers by default in the real ones' shape (`status` says `start`; a send to no daemon is `send.py`'s own sentence, `DEAD`; a read's header has `n`; `daemon: 'going'` answers `GOING` to `GOING_OPS`), held against the real `bridge.py status`, `send.py` and `tail.py` by `test_d26_far.py` through `test/d26-far-says.mjs`; `drive.mjs` had the empty pane's greeting and the top pad under one id and one height (a pane opened empty believed its view 16 px off: the stand-in's fault, put right) |
| `test/dump.mjs`, `test/rows.mjs`, `test/bench.mjs` | by hand: a fixture as the store has it, as its rows read, how long the pure parts take |
| `test/views.test.mjs`, `viewpane.test.mjs`, `viewtell.test.mjs`, `frames.test.mjs`, `pages.test.mjs`, `cardview.test.mjs` | rows as views, what a frame costs, paging in rows and cards |
| `test/<fixer>-*.test.mjs` (`rows5b-`, `pane6-`, `box23-`, `bang25-`, `keys15-`, `pane15-`, `wf17-`, `r16-`, `t16-`, `a16-`, `d16-`, `split16-`, `split17-`, `h17-`, `q17-`, `a17-`, `d17-`, `c17-`, `sl17-`, `box18-`, `a18-`, `new18-`, `tidy18-`, `tests18-`, `pane19-`, `s19-`, `b19-`, `s20-`, `b20-`, `p20-`, `a20-`, `d20-`, `t21-`, `a21-`, `d21-`, `h22-`, `b22-`, `s22-`, `t22-`, `d22-`, `card23-`, `draw23-`, `box23b-`, `thermo23-`, `w23-`, `rows24-`, `r24-`, `cards24-`, `box24-`, `fold24-`, `a24-`, `term24-`, `d24b-`, `t24-`, `a24b-`, `term24b-`, `term25-`, `scan25-`, `fold25-`, `c25-`, `a25-`, `d25-`, `fold25b-`, `term25b-`, `t25-`, `w25-`, `scroll26-`, `term26-`, `list26-`, `rows26-`, `a26-`, `d26-`, …), `test/main<pass>-*.test.mjs`, `test/keys.test.mjs`, `test/keymap.test.mjs` | each fixer's tests and the main session's, a test per finding; MORNING's key table against /help's; the mod's keys bound again after the app's keys changed and after any write of keys.json. Of pass 26's first wave: `scroll26-walk` with `stubs/scroll26-walk.mjs` (the window's walk: the suite's 80 seeds, 77 of them flagged on the tree of before; to be run with any change to `scroll.js` or to what a frame draws), and the pins it turned in `scroll.test`, `w25-page`, `fold25b-click`, `fold25-click`, `fold24-gaps`, `find.test`; `term26-facts` (23: the way back and the door by the fact; 26R1's scenario), `term26-box` (22: THE BOX'S TABLE, sixteen refusals of `submitText`, `inTerminal` and `toTerminal`'s door walked for one behaviour: the box as he pressed Enter on it, no "/" list over the sentence, nothing sent or opened), `term26-scan` (20: `gated`, `off`, the thirty-eight names against the golden scan), and `term25-walk` with the three acts; `list26-walk` (13: 400 seeds, then the same under each of eight plants), `-keys` (5: the 72 cells), `-rank` (9), `-tab` (6), `-moved` (7), `-foot` (13: the twelve lines); `rows26-names` (11), `-cards` (14), `-why` (8: the table `DECIDED`), `-tell` (4); `a26-shared` (3), `-place` (4), `-away-pane` (2), `-swaps` (3), `-left` (2), `-moved` (1), `a25-away` rewritten (14: its two `todo` are real tests), two more in `a24-walk` ("pass 26's plants"); `d26-modes` (8: the pane's `modeGiven` over the 35 rows of `test/d26-modes.json`), `d26-door` (7: the `bridge` line's `mode`), `d26-far` (5). Of pass 25's second wave and w25: `fold25b-pager` (11: a page is forty of a frame's children, by the two lines and by the keys; 25C1), `-click` (a run folded from a later page and unfolded again; `span` by itself; the page a find left), `-kinds` (2: "twelve" to the letter), `-walk` (the fold's walk with P1 and P2, about a minute alone); `term25b-named` (5: the row handed to `needsLogin`), `-pick` (9: the list picks no row for the whole name of another command), `-doors` (both doors through `toTerminal`: the box back with "/terminal " and its paste, ↑ written out), `-note` (4: `askSummary`), `-coming` (13: nothing starts here while the terminal comes up; the stand-in's daemon says `bridge.py`'s own sentences), `-lived` (8: term25's survivors; `pane.zoom` and the keyboard), with `scan25-walk` at 30 tests and `term25-walk` at 19; `t25-ends` (8: `ends.mjs`' rules), `-reads` (3) and `-copy` (2) (survivors in `newpane.js` and `store.js`), `-once` (3: a card answered once while the first answer is on its way), `rows24-walk` at 35; `w25-why` (6: the eleven "why" rows), `-page` (8: the page that does not grow under a reader), `-fold` (6: one call is no line), `-count` (the pager's lines, and its plants by directed tests), `-doors` (11: the hand-over's sentences by where his line is; GOING), `-late` (the twenty seconds, a terminal that appears late, a refused start asked again, a refused stop). Of pass 25's first wave: `term25-twice` (8: a second Enter or /terminal while one hand-over is under way), `-back` (11: a terminal that lived 300 ms, one never listed, with a line and without), `-asked` (8: the terminal that was asked for, not one listed first), `-beside` (8: the keyboard back in this pane before the open; the zoom asked only where needed), `-whole` (7: the line back with its pastes, the list closed), `-env` (3: `MY_CLAUDE_BIN` with "="), `-walk` with `stubs/term25.mjs` (13 tests, 300 seeds, 26 kinds of act, six plants found; `TERM25_FROM`, `TERM25_SEEDS`); `scan25-bin` (7), `-hint` (14, with the recorded `test/golden/ship-2.1.331.jsonl`), `-login` (20), `-alias` (7), `-walk` with `stubs/scan25-walk.mjs` (22: 1,960 Enters, where each of 140 names goes for five logins; it pins 25Q5 to the letter: a fix turns two tests), and `test/golden/scan-2.1.331.json` (the helper's answer for the real 2.1.331); `fold25-names` (7), `-open` (6), `-frames` (4: pinned by COUNT, rows that tell when they are asked), `-click` (13), `-closed` (2), and `fold24-walk` at 57 tests (about 140 s alone); `c25-once` (8: a card answered once), `-path` (4), `-why` (15: the "why" lines by `decision_reason_type`), and `rows24-walk` at 31 tests; `a25-reads` (5: documents that cross), `-anew` (5), `-away` (4, two of them `todo`, red on purpose: 25A6 as decided, not built), `agents7-standin` at 11 (5T2 judges by processes that are not zombies); `d25-mode` (9: the chip through /clear and /restart). Of pass 24, each lens' walk kept as a test beside its fixer's: `rows24-fields` (every field of every recorded call × 11 hostile values), `-stderr`, `-diff`, `-lists`, `-walk` with `stubs/rows24-walk.mjs` and `stubs/rows24-snaps.py` (the store's walk: pieces, the real `tail.py`'s snapshots, a daemon that died, mixed recordings, hostile fields; `ROWS24_SEEDS`); `r24-read` (what the real reader sends against its header, a body cut at every byte), `-doors` (nine answers at three doors), `-faults`, `-walk` with `stubs/r24-walk.mjs` (the link's walk over a seeded far side, 310 named seeds, a shrinker); `cards24-s1` to `-s4`, `-q1` to `-q3`, `-walk` with `stubs/cards24-walk.mjs` and `stubs/cards24-pane.mjs` (the cards' walk: 6,000 of the lens' cards and 6,000 wider); `box24-stub` (the stand-in's undo as the app's), `-h1` to `-h3`, `-oracle`, and `box23-walk` with a third bag of acts (`BOX23_TRACE=1` prints a walk act by act); `fold24-rows`, `-runs`, `-find`, `-look` with `stubs/fold24.mjs` (the folded tool calls; `-look` pins the lines per recording in both looks); `a24-standins`, `-room`, `-keys`, `-newpane`, `-lines`, `-walk` with `stubs/a24-walk.mjs` and `stubs/a24-keywalk.mjs`, `-newwalk` with `stubs/a24-newwalk.mjs` (the agent files' walks; `A24_SEEDS`, `A24_FROM`; `-newwalk` excuses nothing by "the app started again" any more, and its seeds that asked for a pane just gone are named, `NAMED.twice`); `term24-list`, `-enter`, `-back` with `stubs/term24.mjs` (the third group, Enter on its rows, the conversation taken back); `d24b-asleep`, `d24b-rules`. Of pass 24's second wave: `fold24-walk` with `stubs/fold24-walk.mjs` (39 tests, about 70 s: the fold's walk, by rows made by hand, through the real store line by line, and `/tools open` beside what he unfolded; five oracles of what a person expects; three faults planted in processes of their own by `FOLD24_PLANT`, their counts pinned; more seeds by `node test/stubs/fold24-walk.mjs from=N seeds=M`), `fold24-behind` (the drawing and the count of lost views hold one answer, sixteen kinds of row), `fold24-gaps` (the fold's survivors, each by the lens' number), `fold24-counts`; `term24b-ended` (the one rule for an ended terminal), `-one` (the one decider: `named`, `TERMINAL_ONLY` as its fallback, `needsLogin` first), `-typed` (`askedFor`, which is `openedFor` now, the terminal and its pane looked for together, the sentences), `-mode` (the start's mode over both resets, through the real `Session`), `-why` (the card's reason and rule), `-kills` (term24's survivors), `term24-env` (`env -u` in `terminalArgv`), `term24-cut` (a cut reading is asked again); `a24b-twice` (24A44's seeds: the app was asked for a pane just gone, and what the stand-in app still holds against the mod), `-tries`, `-words`, `-lived`; `t24-read`, `-asleep`, `-cards`, `-refused`, `-box`, `-cut`, `-w10` (the survivors in the link, the cards and the box; a landed paste's cut; a form's impossible bounds); `rows24-walk` has scenes held to what a person expects, and `cards24-walk` asks the door for a yes whatever the card drew. Of pass 23: `box23-walk` with `stubs/box23-walk.mjs` (the pane lens' random walk over the box as a test: 44 kinds of act on the Mac stand-in, an oracle after every act and send, failures shrunk and written out; `BOX23_SEEDS=5000` walks fresh seeds; to be run with any change to the box) and `box23-h1` to `box23-h10` (the prefix is also pass 12's: `box23-late`, `-line`, `-stays`), `card23-form`, `-cards`, `-throws`, `-todos`, `-lines`, `-read` (a form's bounds, a card that cannot be drawn, the fault lines' words, the reader's pause), `draw23-lines` (20: what a row of long coloured lines may cost, in every state), `draw23-axis`, `-diagrams`, `-notes`; of its second wave: `box23b-t1` (15: Enter takes a "/" list's pick only where the list is drawn), `-t2` (what an undo brings back is not folded), `-t3` (the stand-in's undo selects, as the app's does), `-c2`, `-c5`, `-w1`, `thermo23-form` (the four cells of a form's caps), `-todos`, `-clean`, `-budget`, `-fonts`, `w23-faults` (the pane's faults and `/status`), `-away` (9: what a conversation that is not read says, cell by cell through the real read loop), `-form`, `-pairs` (12: one wording for each pair), `-caps`, `-caps-colour`, `-lived`, `-lived-rows`, `-lows`, `-lows-kept` (the tests lens' survivors). Of pass 22: `h22-box`, `h22-held`, `b22-rows` (a task's ends by their run; pass 23's rows too), `s22-diagrams` (the charts that never ended), `s22-pane`, `t22-add`, `t22-box`, `t22-held`, `d22-held`, `t22d-held`. Of pass 21: `t21-box` (the box: `unbroken`'s reselects, `land`'s two ways, a line with a file at the key), `t21-rows` (a task's ends by their run, a workflow that runs again, a turn's end over many calls), `a21-far` (40: a far machine listed first), `a21-order`, `a21-twins`, `d21-held` (8: the held line drawn as news, an answer that says nothing of the build, once a minute), `t21-held` and `t21-start` (what the tests lens' daemon half asked for: `unwoken`, once a minute for each cause, the held line through the pane's real read loop). Of pass 20: `s20-box` (the box: Enter over a selected line break, two pastes over one selection, a file pasted into a "/" or a shell line), `b20-rows` (a diagram's statements on one line, a served skill's row, a task that starts again), `p20-perf` (what a key put in, every edge of a slice against the old loop), `a20-far` (16: a far machine's document that answers late or never), `a20-order`, `a20-twins` (two panes on one slot), `a20-walk` (a split key in a tab of another machine), `d20-held` (6: what the pane says of an older daemon that is held). Of pass 19: `pane19-keys` (88: the keyboard with two native panes in a tab, panes × who he is in × moments, in the two-writers world of `a18-both.mjs`), `pane19-tab`, `pane19-split`, `pane19-settle`, `s19-box` (60: a paste over a selection with Enter inside the read, by three doors; lines refused and lines added to; `enterSpan` over every span of a text), `b19-skill` (a served skill's card). Of 2026-11-23: `box18-box` (every door that sends × every state of a paste, as a table), `new18-doors`, `new18-reads`, `new18-agent`, `new18-record` (a pane by a split key), `a18-absent`, `a18-conflict`, `a18-split`, `tidy18-conflict` (the agent beside it, a write that met another's), `tests18-*` (nine files: what the tests lens' breaks asked for) |
| `test/agent*.test.mjs`, `test/test_standin_clean.py` | the stand-in agent against a fake core and app |
| `test/test_bridge.py` and the other `test/test_*.py` (`test_daemon25.py`, `test_low15.py`, `test_q16.py`, `test_d16.py`, `test_d17.py`, `test_c17.py`, `test_sl17.py`, `test_d18.py`, `test_tests18.py`, `test_d19.py`, `test_d20.py`, …) | python tests: the daemon (real `Daemon` objects over stand-ins for Claude Code), the log reader. `test_d18.py` walks every place of a conversation's file with odd values through every door of a start, and asserts which of the daemon's 35 guards the walk reaches (21) and which test holds each of the rest (14); since pass 20 by the guards' names, not by how many cases reach each. `test_d19.py` (47): a job a "!" line left running as a table through the real daemon, the one writer of JSON, a schedule's age. `test_d20.py` (39): what holds a daemon that an install leaves, the daemon's end with a job that ignores its signal, a job left without an owner, a schedule's seven days, thirty days and year, the flusher. `test_d21.py` (21): the slot's file through a "!" line's start and end, a daemon killed while it ended, what the end could not end, a line as a row names it. `test_t21.py`: `shells_ended` written behind the jobs' end, `fenced` on the "ran, but Claude was not told" row. `test_d22.py` (26): a daemon's end waits for the "!" lines whose shells it ended to write their rows' ends (`lines_say`), a group that refuses a signal for a moment (`group_refuses`), the clock's asking under a turn. `test_t22.py`: 22D1 on the real path with the real constant (a line that ignores TERM), the "ran, but Claude was not told" row at a daemon's end. `test_d23.py` (20): a stop as a "!" line begins, in a forced order (`shell_starts`, `not_run`), a line whose job outlives its shell (`lives`, `collected`, in a thread and in a daemon's own process), a Claude Code that dies while its output is held (`end_unsaid`), a log line that holds a piece's words. `test_t23.py` (11): what the tests lens' daemon half asked for (23T21 to 23T26). Of pass 24: `test_d24.py` (16): the end of a Claude Code whose last words are given up on, in the order the pane needs (`exit` before `bridge_exit`), and a holder of its output that speaks. `test_walk24.py` with `stubs/walk24.py` and `stubs/walk24-claude.py`: the daemon lens' walk, a real `Daemon.run()` against a stand-in Claude Code as a process (99 named red seeds, 27 planted, fresh ones by the clock; Linux only; `MC_WALK24_SEEDS`, `_FROM`, `_S`, `_JOBS`, `_WORDS`): to be run with a change to the daemon's end, to a "!" line or to how Claude Code's end is said. `test_d24b.py` (33): what was handed over is collected at once, the collector's bounds, the reader's `n`, the rules "Always allow" writes. `test_term24.py` (30): the scan of Claude Code's program. `test_daemon6b.py` has one class more: its four tests run below a stand-in pane's daemon, wherever the suite runs. Of pass 24's second wave: `test_term24b.py` (9): `status --cut` says `terminal.drop_env`. `test_d24c.py` (26): the markers of a Claude Code above, the thirteen names written out in the test, by each of `login_env`'s three ways; the registry, the collector behind a call that threw, the two steps of the look, the reader's `n` in bytes. `test_d24c_scan.py` (34): the scan: a FIFO or a device at a file's place, the marks' cap by memory, a reading cut short, the cache under another `SCAN` number, the four places `claude` is looked for. `test_walk24.py`'s oracle takes no word of the daemon's for a job that lives, and holds that nothing of a Claude Code stands behind its `exit` (`MC_WALK24_MOST` shortens the look's bound for two walks by hand). Of pass 25's first wave: `test_d25_last.py` (13: nothing written into the slot behind the last word; the two source rules: inside `Daemon` only `save` calls `write_json`, in `Log` only `append` and `owed` call `put`), `test_d25_mode.py` (9: the `reset` line's `mode` against the start's own words, over 24 sets of options), `test_d25_sh.py` (10: `tools/test.sh` at a signal), `test_scan25.py` (19: the program the conversation runs, a program of another version, `availability`, the real 2.1.331); `test_walk24.py`'s oracle holds HOW a thing ended (the walk asks the system by `waitid` with `WNOWAIT`, `watched`; a line that sleeps says its signal, never 0; by hand `die1`, `hold`, `long`, `killed`; the plant `takes` in `SEEN_TOO`), and a real kind walks senders that are processes through the socket (`MC_WALK24_REAL=1`: `below`, `left`, one from beside the daemon). Of pass 25's second wave (d25b): THE NET in `test_bridge.py`, which every daemon's test file imports: `threading.excepthook` keeps each throw of a thread, `Thread.start` notes the test a thread was started under, and each test's end (`_cleanups_and_daemons`) fails with what was thrown while it ran; a test that MEANS a thread to throw patches the hook itself; `test_d25b_net.py` (6: the net), `test_d25b_gone.py` (20: `/add-dir`, `stop --handoff`, `trust`, a picture and the start's mode behind the last word), `test_d25b_scan.py` (11: the version at a block's edge, the first of two versions, two lists over eight words), `test_d25b_lived.py` (9: the survivors), `test_d25b_walk.py` (2: the walk's clock starts at the class's first test), more in `test_d25_sh.py` (QUIT, `timeout -k 2`, the strays, the usage); `test_walk24.py`'s fresh walks go by `MC_WALK24_S` (50 s) from `setUpClass`, its oracle holds four clauses more (a line answered yes has its rows or one "was not run", exactly; a message taken has one row; a hand-over answered `handed_off` if and only if it is in the log and the file; nothing written behind the last word), and every walk ends with what a thread that outlived the end does (`behind`). Of pass 26's first wave (d26, term26): `test_d26_table.py` (4: THE OP TABLE: fifteen commands at four places each, before the last word, while the daemon ends through its socket, behind the last word, and held at every line its threads pass, 146 places; `MC_D26_TABLE=path` writes every row: the place to add a command), `test_d26_window.py` (6: the socket's door, with the real `send.py`), `test_d26_modes.py` (8: `mode_given` over `test/d26-modes.json`, the place to add a flag; `test_d25_mode.py` reads by the daemon's function, no third copy), `test_d26_far.py` (5: the stand-in far side against the real `bridge.py status`, `send.py`, `tail.py`), `test_d26_time.py` (6: `stop_other_holders`, and the tidying a daemon starts with), three more in `test_d25_sh.py` (a signal between the start and the keeping of its number, the sweep at every end, decoys beside the sweep); `test_term26_scan.py` (12: `gated`, `off`), `test_term26_a6.py` (3: `meta.handed_off` through a hand-over and back, pins for a26); `test_bridge.py` sets `bridge.DOOR_S` to 0 for the tests' daemons and stands in for the tidying a daemon starts with (`TIDY`, `TIDIED`: the thread says it was asked and walks nothing). THE SUITE'S TIME: 583.9 s to 434.4 s by d26's two whole runs (some 80 s either way with the load); cut: `test_d24`'s two classes (the daemon's clock at a quarter, waits in tenths: 47 s to 25 s) and `test_d17`'s walk (twenty-five odd lines in one file: 10.3 s to 5.6 s), and they hold no less: of the tests lens' thirteen mutants the cut `test_d24` kills the same seven as the uncut, and all four of d26's own die on the cut `test_d17` as on the uncut; `test_d18.EveryOddLine` and `test_d19.NumbersJsonHasNoWordFor` are NOT cut (at their floor); the rest of the gain is the daemon's (`stop_other_holders`: 56.6 s of a run to 13.5 s) and the tests' daemons that no longer tidy |
| `tools/test.sh` | everything: lint (`tools/lint.sh`), node tests with a timeout, python tests (four to five minutes alone, up to nine beside other agents' work; the suite ends itself at 900 s). Since pass 25 what it runs runs beside it in a process group of its own (made by a line of python: `set -m` wants a terminal, a Mac has no `setsid`) and is waited for with `wait`, so a signal for the script is taken at once: the group is told to end, made to after two seconds, and the script leaves with the signal's code (129, 130, 143); only that group. So `timeout N tools/test.sh …` is a bound now (N and a few seconds; it was none: 220 s under `timeout 110`). The bounded way to call it stands: `MC_NODE_LIMIT_S=… timeout -k 10 … tools/test.sh node` (`MC_TEST_LIMIT_S` for python). What the tests start in sessions of their own is not in the group. Since d25b: QUIT is trapped too (`trap 'ended 131' QUIT`: Ctrl+\ ended nothing under bash and left the run with nobody under dash); the script's own wait before it makes the group end is ONE second (`gone`), so `timeout -k 2` is a bound and `-k 5` is what its head says (`-k 1` is still too short); and once the run's group is gone, every process that WORKS in a folder of this run's own name (`/tmp/mc-t-<run>-…`) is ended, by `/proc/*/cwd` (`strays`: Linux; a "!" line's `sleep 30` of a daemon's test outlived a killed run by 25 s). Since pass 26 (d26): a signal between the start of what it runs and the keeping of its number still ends the run (`launching`, `before`: the trap takes the shell's own `$!` where it changed), and EVERY end of the script sweeps the run's strays (`sweep`, once: a run that ended at its own limit left them); the script starts one python more at every end (40 ms). Its mutants stay inside the run's own name: one that widened the sweep to `/tmp/mc-t-` ended other runs' processes for fifteen seconds (the ledger, "Left by d26") |
| `tools/reviews/` | the review loop: the reviewers' brief (`brief.md`), the lenses (`lenses.md`), the fixers' brief (`fixer.md`), what each pass's reviewers are told (`pass<N>.md`), the ledger of findings (`findings.md`), the tests lens's breaks (`mutations-pass<N>.tsv`; pass 18's in two tables, the second `mutations-pass18-daemon.tsv`) |
| `tools/sandbox.sh`, `tools/x` | sandbox Herdr on the cloudtop, fake keyboard and mouse |
| `tools/mac.sh`, `tools/install.sh` | sandbox Herdr on the Mac, install next to my-composer |
| `tools/backup.sh`, `tools/backup_filter.py` | the backup to GitHub (below): a filtered copy of the history, pushed by the session since Dor's word of 2026-11-23 (before: by Dor) |
| `tools/standin-clean.py` | takes every stand-in block out of the layout document by hand |
| `tools/my-composer-standin.patch`, `tools/my-spaces-status.patch` | two patches for Dor's own mods (MORNING.md, "Decided for you", item 10): the first not applied, the second applied in his dotfiles' working tree |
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
- [x] **P6 Rich renderers.** Bash, Read, Edit/Write diffs, search tools, web tools, subagents,
      todo and task lists, skills, MCP tools, code blocks, tables, images, mermaid. (Every
      row of FEATURES.md's sections C and D is done but C12, selection. The Workflow row
      was widened on 2026-11-22, and its card, its agents' sheet and a paused or
      resumed run after it: FB3 in the ledger.)
- [x] **P7 Sessions.** New, clear, resume picker, fork, rename, compact, context and cost,
      MCP status, model list, rewind. (All done in FEATURES.md; of the model picker's row
      only fast mode's state is not shown.)
- [~] **P8 Herdr integration.** Open commands, hand-off terminal ↔ native, notifications and
      sounds, keys, install next to my-composer. (Installed since 2026-11-19. Open: the
      pane as one of Herdr's agents is "part" in FEATURES.md; a pane by a split key
      (FB5, 2026-11-22; rebuilt on the layout document and then made simpler on
      2026-11-23) is installed and its two keys are in Dor's keys.json, and no key was
      pressed for it on the Mac yet; and what only Dor can try on the Mac's keyboard.)
- [~] **P9 Polish.** Performance on long sessions, empty and error states, MORNING.md. (The
      review loop below is this phase now; the slow opening on Dor's window is open.)

## Rules for myself

- Never test in Dor's live Herdr window. Sandbox only (`tools/sandbox.sh`); see LOG.md.
- `herdr-app check` must pass before a file set is called done.
- If the Mac or the sandbox is unreachable: keep building, add the untested items to MORNING.md.
- Track: tick phases here, feature status in FEATURES.md, findings and decisions in LOG.md.
- Commit to this repo after each working step.

## Next up (in this order)

Read MORNING.md first for the state, LOG.md for the findings that cost time to learn.

**Where the loop stands (2026-11-25; written at 7b342b2, 00:42 UTC):** PASS 26'S
FIRST WAVE IS FIXED AND MERGED; its second wave runs (thermo, the tests lens twice,
then words: by the main session's word, nothing of it in the ledger yet). The first
wave: eight lenses at b24d673, none clean, NO high, nine mediums, all in the window
of the conversation (26B1, 26B2, 26H1, 26H2), the hand-over to a terminal (26R1,
26R2, 26R3) and the box (26H3, 26H4); the ground older than two days quiet. Six
fixers, each the ONE owner of its ground (scroll26, term26, list26, rows26, d26,
a26), merged at 00:21 UTC on 2026-11-25 (57e91c9 to 0c31cc7, fc16a5f; the ledger at
7b342b2). Whole runs: node 6,020, all pass, 0 todo; python 1,764 OK in 431 s; lint
0: the first with nothing red and nothing put off. 25A6 IS BUILT (a26). THE
SIXTEENTH INSTALL (2026-11-24 14:44 UTC, commit c2e9892) is still what Dor's panes
have. THE SEVENTEENTH INSTALL STILL WAITS FOR THE MAC, which stopped answering at
about 19:40 UTC on 2026-11-24 (21:40 by its clock) and had not answered at 00:40
UTC on 2026-11-25: 23 files of `mod/` changed after c2e9892 (2,950 lines added, 608
removed). Open: 26A7 (a fresh seed of the agent's walk, once), 24A47, 24T3 (c) and
(d), what is "to judge" (three more, from list26, rows26, term26), and each "Left
by" section's own list (the last bullets below). Herdr 0.1.18 is offered by the
test app and not taken. Before it: PASS 25
IS CLOSED, not clean (about 19:45 UTC on 2026-11-24): two waves, twelve lens runs,
NO high, eleven fixers. The first wave: eight lenses, seven mediums; six fixers
(fold25, c25, a25, d25, scan25, term25), merged, and installed with the sixteenth
install. The second wave (thermo, the tests lens twice, then words): one medium
(25C1), 25C2 and 25W1 low to medium, the gaps 25T1 and 25T2, lows; five fixers
(fold25b, term25b, t25, d25b, w25), merged (main at d5d02ae; whole runs: node 5,787
with 5,785 pass, 0 fail, 2 todo; python 1,717; lint 0). Pass 26 began at its close
(`tools/reviews/pass26.md`): four rules pass 25 taught (every door; one unit; the
stand-in daemon is a claim too; a sentence says what the pane knows, no more).
(The hours of the ledger's two sections of pass 25's close, "about 19:40 UTC" for
the second wave's merge and "about 21:45 UTC" for the close, are two hours ahead of
the commits that record them, 37b15cc at 17:34 UTC and b24d673 at 19:43 UTC; the
ledger's section of pass 26 says so and puts them right. Its last section, "Pass
26's first wave merged", is headed 00:55 UTC and says "seen … 00:45 UTC" in a commit
dated 00:42 UTC: this file goes by the commits.) Before those: passes 21
to 24 are closed, none clean (pass 21: no high; pass 22: three highs, all in old
diagram code; pass 23: three findings at the weight of a high, in a row's drawing, in
Enter on a "/" line and in a server's form; pass 24: no high). Everything they found
is fixed and merged or declared with its reason: the ledger has no open item of pass
23. Pass 24 ran from about 06:30 to about 12:10 UTC, by pass 23's method (each lens
over the whole of its ground first) and one rule more (a walk with an oracle wherever
a lens has a state machine), in two waves and twelve lens runs. Its first wave: eight
lenses, seven findings at the weight of a medium, all fixed and merged by seven
fixers, each walk kept as a test. Beside it, from Dor that morning: FB11 (tool calls
folded), FB9 (Claude Code's own commands and a terminal for them, seen live), FB10
(the cards in bypass mode: the agents' half, then the pane's). Its second wave: thermo,
the tests lens in two halves, words, over what the first wave's fixers and the two
builders had made; four mediums (24C1 = 24T1, 24C2, 24T20, 24T21) and the gaps 24T2
and 24T6; all fixed and merged by five fixers (fold24b, term24b, a24b, t24, d24c) and
the main session. THE FIFTEENTH INSTALL is made (2026-11-24 12:10 UTC, commit
3348834). Open after it, all low: 24H5, 24H6, 24C3b, 24A47, 24D4, 24B3, 24S5, and
what the second wave's "Left by" sections list (24W7 and 24W8 were the root
documents' own and were mended in them by docs25); pass 25's first wave mended all
of these but 24A47 as a24b wrote it. Pass 25 (`tools/reviews/pass25.md`): the same
method, and four rules pass 24 taught. The lines below are in the order things
happened; the last ones are the newest.

- Pass 18 is closed and installed (its row in the table of passes; the thirteenth and
  the fourteenth install).
- Pass 19 is closed (about 20:45 UTC; the ledger: "Pass 19 closed"). It was NOT clean:
  one high (19H1), three mediums (19A1, 19S1, 19Q1), one medium-low (19D1), lows. Seven
  lenses ran. Every 19 item is `[x]` in the ledger; its row in the table of passes has
  the rest. Fixed by pane19, d19 and the main session. Installed only with the
  fifteenth install, a day later.
- Pass 20 is closed (about 22:00 UTC; the ledger: "Pass 20 closed"). It was NOT clean.
  Ten lenses ran over pass 19's fixes: pane, security, agent, daemon, robustness,
  words-and-docs, protocol, thermo, performance, rows. The tests lens did not: it would
  have looked at the tree pass 21 looks at, and runs there. No high. Mediums: 20S1 =
  20H4 (by class, narrow, SEEN LIVE: Enter over a selection that is exactly one line
  break sent or ran the text from before his last edit: "!echo x [y] z", Shift+Enter
  over "y", the break selected, Enter: `echo x y z` ran), 20H2 (narrow, older than
  19S1: the box put back after an Enter that was not to send counted as a text put in
  its place, and a token the break had touched lost its paste), 20D1 (a knock-on of
  19D1: an install leaves a pane whose daemon holds a "!" line's job on the older
  helper for as long as the job lives, and nothing said so), 20B1 (old, not seen in
  the app: a flowchart of 3,000 statements on one line was under the bar for "large"
  and was laid out inside the row's drawing). The rest low; the thermo lens clean by
  the pass's bar; the agent and performance lenses with lows only.
- Fixed the same evening. The main session: 20S1 to 20S4, 20H2, 20H5, 20H6, 20W1 to
  20W4, 20C4 (df01b01), 20P2, 20P3 (7ff6bd6), 20B1 to 20B4 (ab695a3). Two fixers, each
  with a "Left by …" section in the ledger: d20 (`mod/bridge.py`, and for 20D1
  `mod/transport.js` and `mod/main.js`: 20D1, 20D2, 20D3, 20R2, 20Q1, 20S5, 20C5's
  daemon half, 20P4) and a20 (20A1, 20A2, the part of 20C2 for now, 20C5's pane half;
  by tests, no live session). Declined, each with its reason in the ledger: 20H1 =
  20R1 (by the live log: no defect), 20P1, 20C1, 20C3, 20C6, the rest of 20C2 and
  20C4. Open and known: 20A3 (below). 20W5 to 20W10 were the four root documents' own
  and are mended in them (this refresh).
- 20H1, for the record: "the context meter after a restart takes a lower count" was
  two lenses' reading of their stand-in. The test slot's own log says the count was
  the same (56,953) and the WINDOW changed: the session is haiku in plan mode, this
  Claude Code answers such a turn with `claude-sonnet-5-5`, and the window is that
  model's (1,000,000, where the process before it said 200,000). The meter shows what
  Claude Code says. (It explains the "6% where it had read 28%" that this list
  carried as seen and not checked: 56,953 is 28% of 200,000 and 6% of 1,000,000.)
- The rows lens of pass 20 stood still for twenty minutes on a tool call and was
  caught by the watcher (an agent's file not written for fifteen minutes), stopped
  and resumed. ("Rules of the loop" has the watcher.)
- 17A3 is closed by a live look (`[-]`): the app's list of agents draws "space · tab"
  only, and `pane.rename` sets the head the app draws over a pane when a tab holds
  two, nothing in the list. Nothing was built.
- d19, pane19 and the security lens each stood still for about four and a half hours
  on a tool call that never answered (from 15:22 to 15:46 UTC); found at 20:11 UTC,
  stopped and resumed, nothing lost. ("Rules of the loop" has what follows from it.)
- From Dor on the way, earlier that day: FB7 (the Quote button lost its background
  under the pointer): fixed, seen live. FB8 ("the tab completions stopped working"):
  the app builds its keymap anew when keys.json changes and drops the mod's keys; the
  session's own edit of his keys file had done it. Fixed (`mod/keymap.js`), seen live;
  its rest is 19H1. And his word "dude
  just do whatever. don't ask for my approval": the two split keys are in his keys
  file, the backup is pushed (1744 commits), and the calls that were listed as his
  are the session's now, said afterwards: 17A3 is closed; 15Q2 and FB3's further parts
  stay open.
- Installed from 2026-11-23 14:46 UTC until 2026-11-24 12:10 UTC: THE FOURTEENTH
  install (commit 234e0e5, by the
  session once his two live conversations were idle: `check passed`, `errors: []`,
  every installed file equal to `mod/`). With it the Mac had all of pass 18 and nothing
  of the fixes of passes 19 to 24 (of the keys, only FB8's first half, `keysLooked`). The
  Mac stopped answering at about 15:00 UTC on 2026-11-23 (the session's link to it,
  `hc` over ssh, got no answer) and answers again since about 09:00 UTC on
  2026-11-24, by the main session's word; why it stopped is not known, and nobody
  looked at the Mac itself meanwhile. THE FIFTEENTH INSTALL replaced it (its own line
  is further down, in its place in the order). What follows here is the record of what
  the fourteenth did wrong, for whoever meets a pane or a daemon of that build: a
  daemon stays the fourteenth's until its conversation next rests. Its
  helper counts only "!" lines that still run: what a `!… &` line
  had left running under one ended with it at the fifteenth install, unsaid (whether
  one of his conversations held such a job was not looked at). On that build: a save or a `touch` of keys.json
  that changes nothing killed the pane's bound keys (Tab, ↑, Esc) until a key
  changed or the mod was loaded again; with two native panes in a tab the keyboard could
  land in the other pane's box after an install or a reload; 19S1's paste race was
  open; and what passes 22 and 23 found in old code held there too (run against the
  code of 234e0e5 on 2026-11-24, in node with the tests' stand-ins: 22S1's gantt ran out
  of memory, 22P1's xy chart did not return in 12 s, 22P2's 250 blanks took 3.1 s; a
  Write of one line of 8 KB is 11,485 kit calls (23P1); "!ls" with a paste right behind
  the "!" and Enter in the same motion ran `lx -la; rm -rf ~; ls` (23H10); the undo of
  23H8 leaves one new token; a note with a line break is markup (22S4, 23S1); a bare
  `api_retry` is the turn's retry (23B1); a word of a task that goes on ends it
  (22B1); and of pass 23's second wave, run the same way by docs24: "/cl ", "/r " and
  "/n " with a blank and Enter ran `clear`, "/e " and "/q " `exit`, "/b " `background`,
  "/mo " `mode` (23T1: `test/box23b-t1` 11 of 15 red there, by its assertions);
  fourteen lines typed by hand, deleted and undone stood in the box as "[Pasted text
  #1 +14 lines]" (23T2: `test/box23b-t2` 6 of 9 red there); read only, not run:
  `end_shells` there sends one SIGTERM to a running "!" line's group and nothing more
  (23T20's ground), and no `FORM` bounds a server's form (23R1)). MORNING.md's top
  says each in plain words, as mended. Backups on the Mac: `~/.cache/my-claude-backups/before-install-1123a.*`,
  `before-install-1123b.*` and, from before the fifteenth, `before-install-1124a.tgz`.
- The app is 0.1.17 on Dor's Mac since 2026-11-23 11:03 UTC, and in the test app. Seen
  live there with pass 19's fixes: two native panes in a tab, the mod's files saved
  with the keyboard in either: what is typed next lands in that pane; another tab
  shown, the files saved, the tab shown again: the keyboard is in the pane it was in
  (19A1); letters typed in the first moments of a split go nowhere, not to the old
  pane's box; one native pane alone: the box's Tab completes as before; a touch, a
  blank, the same bytes of keys.json: Tab completes after each (19H1); `!sleep 90 &`:
  the slot's status says `shells: 1` after the line's own end and 0 once the job
  ended (19D1); Enter over a selection in a shell line ran the whole line (19S1's
  Enter alone); `errors` stayed `[]`. The Mac's second Herdr ended with the update and
  was not started again.
- Seen live there with pass 20's fixes: "!echo x [y] z", Shift+Enter over "y", the
  break selected, Enter: `echo x ⏎ z` ran, the word taken out stays out (20S1); a
  short turn streams and ends as before (20P4's flusher); `!sleep 100 &`, then the
  helper's file changed under the pane: the daemon is not replaced (`shells: 1`,
  `jobs: ["sleep 100 &"]`, the same start) and the line over the box says so (20D1; that
  evening in the error line's red, with the words pass 21 replaced: the sentence as
  it is now stands with pass 21's live looks, below); a change of the pane's files
  alone says nothing; a split key's pane,
  the files saved, typing without a click: the letters land in that pane (a20,
  pane19); the box's Tab completes; `errors` `[]`.
- Pass 21 is closed (about midnight UTC; the ledger: from "# Pass 21" to "Pass 21
  closed"). It ran EVERY lens over pass 20's fixes (`tools/reviews/pass21.md`): pane, security, daemon, robustness, rows, agent, words,
  tests, thermo, performance, protocol. It was NOT clean. No high. Mediums: 21H1 (a
  pane that started under a held daemon said its line before the log's start was
  read, and the log's first line dropped it), 21B1 = 21S1 (20B1's fix did not hold: a
  flowchart under every limit of its source made 47,040 edges inside a row's
  drawing), 21B2 (opened by 20B3's fix: the late message of a first end ended a task
  that ran again), 21A1 = 21R4 (a20's order: a far machine listed first, its link
  hanging: a pane of THIS computer had no keyboard for 20 to 40 s), 21A2 = 21R1 (the
  back-off's last ask came 3.84 s into a wait of 5: a core that came back between was
  never asked, and the tab's pane made up a new conversation), 21W1 (MORNING told him
  to install from a folder that may be mid-edit), 21Q1 (an end's line and its message
  paired by counting them: two rows for one end, a third end's result dropped). The
  rest low. Seven findings were regressions of pass 20's own fixes (21B1, 21B3, 21B2,
  21B4, 21A1, 21A2, 21H1), two more of pass 21's own (21C1 of 21B2's, 21C3 of 21B3's).
- Fixed the same night. The main session: 21H1 to 21H4, 21B1 to 21B5, 21W1, 21W2,
  21W5, 21T1 to 21T3, 21T5 to 21T11, 21C1 to 21C4, 21P1, 21P2, 21Q1 to 21Q3. Two fixers, each
  with a "Left by …" section in the ledger: a21 (`mod/agent.js` and `awaitsOwn`: 21A1
  to 21A3; by tests) and d21 (`mod/bridge.py`, `mod/transport.js`, the held line in
  `mod/main.js`: 21R2, 21D1, 21D2, 21S3 = 21W4, 21D3 = 21R3, 21R5, 21W3; by tests).
  Left, each with its reason in the ledger: 21S4, 20A2's remainder, 21C's "Left",
  21Q3's "Left", `jobs_held`'s 400-character cut. Open: nothing of pass 21's own.
  21W6 to 21W8 were the root documents' own and are mended in them (this refresh).
- The tests lens ran in two halves, with mutants for the first time since pass 18.
  The JS half: 77 mutants over the JS fixes of passes 19 to 21, 72 killed, 5 lived
  (21T1 to 21T3; one a real fault, 21T3). The daemon half: 56 mutants (49 of the
  daemon, 7 of the pane's held line), 50 killed, 6 lived (21T6 to 21T10; 21T10 is
  21T4, the held line through the pane's real read loop). All eleven are pinned;
  21T11 made five real-clock bounds long.
- Three more agents stood still on a tool call that never answered (d21 among them);
  the watcher caught each at fifteen minutes.
- Seen live there with pass 21's fixes (the ledger: "Live looks after a21 and d21"):
  a split's pane takes a conversation of its own and the keyboard, and a reload with
  two panes in the tab leaves both drafts and the keyboard where it was (a21);
  `!sleep 600 &`, then the helper's file changed under the pane: the line over the
  box, drawn dim with the info sign, says "The pane was updated. The pane's helper
  for this conversation is updated too once the "!" command that still runs has
  ended, or after /exit, which puts the conversation to sleep and ends everything it
  still runs."; the sleep ended by a `kill`: the daemon replaced 20 to 30 s later, the
  line gone, nothing said; `!sleep 40` in the foreground, the daemon ended with
  `kill -9`, a message: a new daemon and the row "What … left running may still be
  running on Claude's machine, or ended with the pane's helper that held it: that
  helper was ended from outside, and nothing here ends the command now. If it should
  not run on, look for its process there and end it yourself." above the message
  (d21); `errors` `[]`.
- Main: lint 0, node 4373, python 1393 (at f195d74; the ledger, "Pass 21 closed").
- Pass 22 is closed (about 02:00 UTC on 2026-11-24; the ledger: from "# Pass 22" to
  "Pass 22 closed"). It ran every lens over pass 21's fixes (`tools/reviews/pass22.md`),
  in two waves: first protocol (it found pass 21's deepest fault last), rows, pane,
  daemon with its robustness, agent with its robustness, security; then, over the first
  wave's fixes, thermo, performance, tests in two halves, words. It was NOT clean, and
  found more than the two passes before it. THREE HIGH, the first since pass 19, all in
  old diagram code no pass had walked: 22S1 (the tick loops of a gantt and of an xy
  chart had no end of their own: a task of 99,000,000 days, an axis of 400 digits: the
  row's drawing never returned, and again at every start of that conversation), 22P1
  (22S1's own fix asked only whether the FIRST mark moves: an axis across a power of
  two), 22P2 (a sequence message's pattern let four of its parts take the same blanks:
  250 blanks took 3.8 s, about n⁴). Mediums: 22H1 (21H1's fix did not hold for a log
  read in pieces: the held line was dropped), 22Q1 = 22B5 (a run was learned only from
  the system's lines: a conversation read back showed one run's status over another's
  report), 22B1 (a word of a task that goes on was taken for its end), 22T1 (the xy
  half of 22S1 was not pinned), 22W1 (MORNING lacked 22S1 and 22B1). The rest low; the
  agent lens clean (22A: one option, declined).
- Fixed the same night. The main session: 22H1 to 22H4 (84320c1), 22Q1 to 22Q3 and
  22B1 to 22B5 (1669956), 22S1 (8f6b5fa), 22S2 to 22S5 (e411047), 22W1, 22W2, 22W5 to
  22W9 (099d38d), 22C1 to 22C3 and 22T1 to 22T6 (9abdb48), 22P1 to 22P4 (ba05282),
  22T7 to 22T10 (f63d8eb). One fixer, with a "Left by …" section in the ledger: d22
  (`mod/bridge.py` and one line of `mod/transport.js`: 22D1 to 22D3; merged at d843490;
  by tests). Declined, each with its reason: 22A1, 22W8's fence, 22C's "Left". Declared
  (22C3): a task's runs are told by their names; where no run is named a message is the
  task's one end; the store's count rules are deleted. 22W3 and 22W4 were PLAN's and
  FEATURES' own and are mended in them (this refresh, docs23; their ticks in the ledger
  are the main session's).
- The tests lens of pass 22, with mutants again. The JS half: 95 mutants, 45 killed, 50
  lived, many behind a second guard or equivalent (22T1 to 22T6). The daemon half, over
  d22: 39 mutants, 33 killed, 6 lived (22T7 to 22T10); 22T7 found that every test of
  22D1 patched the wait's length or held the line's thread at a gate, so with the real
  constant at 0 all 26 passed and the fix was gone: pinned on the real path.
- Seen live with pass 22's fixes (the ledger: "Live looks after pass 22's fixes and
  d22"; main at d843490): `errors` `[]`, Tab completes; the fixture tabs "diagrams" and
  "scenes" draw as before; `!sleep 300` in the foreground, then /exit: the line's row
  with "(no output)" and "exit -15", under it in red "`!sleep 300` ran, but Claude was
  not told: Claude Code is not running", then "This conversation is asleep. Send a
  message to wake it."; the slot not alive, `shells: 0`, `shells_ended: true`, no
  `.tmp` file, no `sleep` left.
- Pass 23 ran from about 01:20 to about 06:20 UTC on 2026-11-24 and is closed, NOT
  clean (`tools/reviews/pass23.md`; the ledger: "# Pass 23", "Pass 23 closed"). THE
  GROUND, NOT THE DIFF: each lens first walks its class
  of fault over the whole of its files, by program, and only then pass 22's diff. The
  first wave, six lenses: never-ends (the performance lens' class), throws (what an
  exception on content does to the pane), rows (everything in the store that has a
  life, by generated orders), pane (a random walk over the whole box with an oracle),
  security (every place untrusted text becomes more than text), protocol (every field
  read against the recordings and the binary). One HIGH: 23P1 (a coloured
  line was charged 45 to 60 kit calls whatever its length: a Write of a `.json` with
  one 30 KB line was 42,733 calls where a frame gets about 12,000: "This view could not
  be re-rendered" over the whole pane, at every opening of that conversation). High by
  the definition, narrow reach: 23R1 (a server's form of thousands of fields stopped
  the pane's drawing while its card was open). Mediums: 23B1 (a bare `api_retry` of an
  agent's request stood on the working line through the agent's steps), 23R2 (no
  boundary around what is not a row: nine sites threw at every frame for a shape that
  is off; no reachable state on 2.1.330). Low to medium: 23H1, 23H2 (a paste that lost
  its place in the box, by a slow read), 23Q1 (at a resume, one end told by a line and
  a message that both name no run drew two rows). The rest low; the security lens
  with no high and no medium (23S1, 23S2).
- The first wave, fixed and merged, each fixer with a "Left by …" section in the
  ledger. The main
  session (2487a1d): 23S1 = 23B3, 23S2, 23B1, 23B2, 23Q1. card23 (23R1 to 23R5: a
  form's bounds, `part` around every part of a frame that is no row, the fault lines'
  words, the reader's pause; merged at ebf904a). draw23 (23P1 to 23P4: a line charged
  by its pieces, the colourer's 16,000 characters a drawing; merged at 41070c0). box23
  (pass 23's fixer of the box, not pass 12's of that name: 23H1 to 23H3, the lens'
  random walk as a test, and what the walk's fresh seeds and its own reading found:
  23H4 to 23H10, of them 23H8 medium (an undo folded as a new paste, with no paste
  under way) and 23H10 of the "run unasked" class, narrow ("!ls", a paste right behind
  the "!", Enter in the same motion: `lx -la; rm -rf ~; ls` ran); merged at 1ccb696).
  Declared: 23B4 (a mid-turn snapshot's token count). All by tests.
- Seen live with them (the ledger: "Live look after card23 and draw23"; main at
  41070c0): `errors` `[]`, Tab completes; a Write of ONE line of 11,893 characters and
  the Read of it, unfolded: both rows draw, the line plain and wrapped, the pane goes
  on (23P1). After box23 (the ledger: "Live look after box23"; main at 1ccb696):
  `errors` `[]`; a LIVE FACT box23 asked for: after select-all and Backspace, ONE undo
  puts the text back in one step and SELECTED WHOLE (a letter typed next replaces it
  all), and a second undo takes off one typed letter; ctrl+shift+z did not redo. Not
  seen: the Mac's paste race, a held Enter's repeats.
- The second wave, five reports (over 41070c0 to a762c2a). The daemon lens: three
  lows, 23D1 (a "!" line answered within a millisecond of a stop starts its shell
  after the end listed them, and the command runs on unsaid), 23D2 (Claude Code's end
  is learned only at its stdout's end), 23D3 (`tail.py` takes a line for a stream
  piece by bytes anywhere in it). The daemon half of the tests lens: 273 mutants, 223
  killed, 6 killed by a hang, 44 lived, 11 of them reached by a person: one defect,
  23T20 (low to medium: `end_shells` waits for and kills a running "!" line only
  while its SHELL lives: a job in its group that ignores TERM runs on under a row
  that says "exit -15"), and six gaps (23T21 to 23T26). The thermo lens (at 1ccb696):
  one medium, 23C1 (the 200 choices are one sum over a form, but "can only be
  declined" asked about fields alone: a needed list after a 200-choice list drew no
  choice, Send was drawn and answered "… is needed" for ever), lows 23C2 (a word typed
  again over a keyed paste, with a second paste keyed at the text's end, was gone),
  23C4 (eleven patches of the box are held by hand-written tests alone, not by the
  walk), 23C5, 23C6 ("which todo is current" written three times), 23C7; and 23C3,
  declared: the box's code is not the one-sentence rule of "Left by box23", and that
  rule should NOT be built (two texts cannot tell a character he deleted from the same
  character typed elsewhere later; built directly it had 50 and 16 flags in the walk
  and 17 box tests red); the edit-by-edit ride with a memory keyed by the text is the
  right shape. The words lens (at a762c2a, over docs23; 1,165 literals read): eight
  lows, of them 23W1 low to medium (the line over a token with no paste said "press
  Enter once more to send the words as they stand" where that Enter ran a shell line
  or a command), 23W2 (a fault of the pane's own under the reading drew "Not
  connected"), 23W3, 23W7, 23W8 (pairs in two wordings), and 23W4 to 23W6 in the
  documents. The JS half of the tests lens (at 1ccb696): 239 mutants over all 44
  modules, 129 killed by the files chosen, 37 only by the whole suite, 73 lived, 30
  of them reached by a person; 23T1, HIGH by the pass's weights (run unasked): Enter
  read the box without its trailing blank and took the "/" list's pick though no list
  is drawn: "/cl ", "/r ", "/n " and Enter restarted the conversation, "/e ", "/q "
  stopped it; old code, which box23 had left "for the main session" naming /background
  alone, and which the walk's oracle had silenced; 23T2 (medium: fourteen lines typed
  by hand, select all, Backspace, one undo: the box held one token, sent whole, his
  text no longer readable); 23T3 (the stub's undo left a bare cursor where the app
  puts the selection back); 23T4 to 23T6 (statements no test held, the caps' edges,
  the reachable survivors).
- The second wave, fixed and merged, each fixer with a "Left by …" section. d23
  (23D1 to 23D3, 23T20 to 23T26; merged at 04:01, 3f8bea8): one lock, `shell_starts`,
  for a line's start and the end's lists, `not_run` the one writer of "was not run";
  `end_unsaid`; the reader asks a line's head; `end_shells` collects a line's dead
  before it asks whether its group is there (`lives`, `collected`): the lens' one line
  alone made every /exit under `!make` wait its whole second. c23 (23C1, 23C6, 23C7 a,
  b, e; merged at 04:36, 8f6fa46): `form.more` counts fields AND choices that a card
  does not draw, and such a form can only be declined (a single list of 201 choices
  too: a cost taken on purpose); one `currentTodo`; one `clean` for every diagram's
  labels. w23 (23C7 d, 23W2, 23W3, 23W7, 23W8 outside the box, 23T5, 23T6; merged at
  05:36, 73b6fdf): `faultNoted` and `/status`' "Faults", `Session.away` and
  `awaySays`, `escVerb`, `notShown`; 27 of 27 mutants red. box23b (23T1 to 23T4, 23C2,
  23C4, 23C5, 23W1; merged at 06:05, 6e9dd86): Enter takes a "/" list's pick only
  where the list is drawn; the text before EVERY edit is remembered, sixty-four of
  them, and `undone`, `into`, `same` are gone (the lens' own build of that rule had a
  hole that 2 walks of 8,000 found); the stand-in's undo selects. The main session:
  23W4 to 23W6 in the documents (fb4e218 at 04:10), the python suite's own limit, 900
  s (467235e at 04:19: 531 s beside the reviewers' mutant runs had ended it at 480),
  23W8's part in the box (dc728e0 at 06:11: "press Enter again", "a shell command"),
  and what box23b left open (dd09641 at 06:19, `cameSelected`: a long text that
  arrives selected is his undo, from however far back, and is not folded). Declared:
  23T1's cost ("/mo " with a blank and Enter no longer completes; Tab does).
- Seen live with the second wave (the ledger: "Live look after d23", "Live look after
  c23 and w23", "Live looks after box23b, and what they closed"). 23T20: `!sh -c
  'trap "" TERM; sleep 300'; echo over`, then /exit: 8 s later both processes are
  gone, the slot `shells: 0`, `shells_ended: true`, the rows "exit -15", then "`!sh -c
  …` ran, but Claude was not told: Claude Code is not running", then the asleep line.
  `/status` on a healthy pane: no "Faults" section. 23T1: "/cl " and Enter: the row
  "/cl" goes to Claude Code, which answers "The slash command /cl is not available in
  this session. Available slash commands include: …"; the same session id before and
  after. LIVE FACTS of the field's undo: a word selected and deleted, undo: it is back
  AND SELECTED; a key typed over a selection is ONE undo step, and its undo brings the
  selection back selected; all deleted, a letter typed, undo (the letter goes), undo:
  the whole text is back in one change, selected whole. Fourteen lines typed with
  Shift+Enter, all deleted, "x", two undos: the lines stand in the box, selected, no
  token. Not seen: 23D1's refused line, 23D2 (no holder of Claude Code's pipe is
  known), 23D3, a part or a row that cannot be drawn, a form over the caps, the "Not
  reading the conversation" lines, a paste in the app on this machine (`xclip` would
  set Dor's own clipboard), Claude Code's answer to other unknown names.
- Pass 23 closed (the ledger: "Pass 23 closed"; its commit 39badf1 at 06:25, the hour
  "about 06:20" is the ledger's). Eleven lens reports; three findings at the weight
  of a high (23P1, 23T1, 23R1), a dozen mediums by the ledger's count, lows in every
  lens; the box's fixer found seven more faults (23H4 to 23H10) and the main session
  one with fresh seeds after the last fix. Every 23 item is `[x]` or declined (`[-]`:
  23B4, 23C3). Open on purpose: 23B4, 23C3, 23C7 (c) (the no-budget tolerance kept as
  `?.` for seventy test draws), and what the "Left by" sections of pass 23 list.
- Pass 24 began at about 06:30 UTC (`tools/reviews/pass24.md`; the ledger:
  from "# Pass 24" on; the first wave's eight reports came between 605bfb7 at 06:36
  and 92811a1 at 06:50: security, rows, daemon, robustness, performance, pane, agent,
  protocol). The ground
  again, and a second rule
  beside it: A WALK WITH AN ORACLE wherever a lens has a state machine (the store's
  events in any order, a card's keys and answers, the daemon's requests and signals,
  the transport's reads, a diagram's source): a generator of sequences from a seed,
  an oracle that knows only what a person would expect, a few thousand runs, each
  failure shrunk; a lens that reports "clean" says how many sequences it ran. Eight
  lenses in the first wave (the pane, rows, agent, security, performance, robustness,
  protocol, the daemon); then, by the main session's word (the brief names no order),
  thermo, the tests lens in two halves, words. Its first work is what no reviewer of
  pass 23 saw, the fixes made after a lens had reported: the box (two fixers, 24
  commits by the brief's count), the daemon's end, the form's caps, the row budget,
  the faults' reader in /status, some forty sentences on screen. The agent lens walks
  its files whole: none of them changed since pass 22's agent lens was clean, and no
  lens of pass 23 walked them.
- Pass 24's first wave, what it found (the ledger: "24S" to "24Q"; each lens says
  how many sequences its walk ran). NOT clean. No high. Seven at the weight of a
  medium by the lenses' own marks: 24S1 (a card cut a file tool's path at 300
  characters in its heading, the only place the path is drawn: a path of 608
  characters showed neither `.ssh` nor `../`, and "Allow once" allowed it), 24S2 (a
  server's form was headed by the server's own `title` or `display_name`: "Claude
  Code asks", the message under it drawn as markdown), 24Q1 (a form's multi-select
  field drew a bare text field and sent a string where the server wants an array: 58
  of the walk's 6,000 sequences), 24P1 (lists with no cap by count, charged nothing
  to the row: the checklist over the box over 12,000 kit calls at 648 to-dos, a
  ReportFindings row over 6,500 at 135), 24R1 (a read whose header parses and whose
  body is cut short was taken whole: rows missing until a reload; whether the app's
  `exec` ever cuts so is unverified), and the agent lens' two, which rest on an app
  timing no live fact holds: 24A2 (a pane whose tab is not shown got two or three
  stand-ins where the app lists a terminal over a second after `hc run` answered),
  24A40 (`pane.focus` asked again at every frame: a held `agent.next` could leave
  the keyboard in the pane before). Low to medium: 24P2 (a diff made an object for
  every line of the patch before the first 28 showed). Lows: 24S3, 24S4, 24B1, 24B2,
  24D1, 24D2, 24R2 to 24R4, 24P3, 24H1 to 24H3, 24A1, 24A20 to 24A22, 24A41 to
  24A43, 24Q2, 24Q3. The rows lens, the pane lens and the daemon lens had lows only;
  d23's end of the daemon held.
- From Dor and from where the session ran (the ledger: "From Dor, and from the
  session running inside his pane"; from about 07:20 UTC the main session and its
  fixers ran below the daemon of one of his own panes, the fourteenth install's).
  FB9: "/ship" is not offered: a headless Claude Code does not list it and answers
  "… doesn't start in this kind of session. Run claude in a terminal, and type it
  there."; decided: the generic terminal fallback (below); NOT taken without his
  word: naming the pane as the VS Code host to Claude Code. FB10: two cards in bypass
  mode, both Claude Code's own check "Contains brace with quote character (expansion
  obfuscation)" on a fixer's heredoc: the agents write files with the Write tool and
  run code from files (both common briefs); the pane's half is open. FB11: tool calls
  folded by default. And what running below a pane showed: 24D3 (medium: the daemon
  collected an adopted process only at its second look, so a dead orphan stood one
  to two seconds and was alive to `kill -0`: this repo's own `agents7-standin` 5T2
  took 47 s there and 0.9 s with orphans collected at once), 24T30 (two tests not
  hermetic below a pane's daemon), 24R1b and 24Q3b (the halves 24R1 and 24Q3 left to
  the reader and to the daemon), 24R5 (a pane asleep on an older log, found by r24's
  walk).
- The first wave, fixed and merged, each with a "Left by …" section in the ledger,
  all by tests (no app, no live session): rows24 (24P1 to 24P3, 24B1, 24B2, a local
  command's stderr as plain lines, the store's walk; 2f0b524), r24 (24R1 for a live
  read, 24R2 to 24R4, the link's walk; a903163), d24 (24D1, 24D2, the daemon's walk;
  2e1685d), cards24 (24S1 to 24S4, 24Q1, 24Q2, 24Q3's pane half, the cards' walk;
  8c1c33a), box24 (24H1 to 24H3, the stand-in's undo as the app's, the oracle;
  779c192), a24 (24A1, 24A2, 24A20 to 24A22, 24A40 to 24A43, the agent files' walks;
  91c1e27), d24b (24D3, 24T30, 24R1b, 24Q3b, 24R5; 47d8237). Two builders: fold24
  (FB11; c96cd97) and term24 (FB9: `mod/builtins.py`, `mod/builtins.js`; 2da9338).
  The main session: `mod/main.js` rebuilt as the merge of its two parents after
  another repo's formatter hook had rewritten the whole file at a conflict's edit
  (953bbcb), the form's frame clock in a test (5cae0be), and what the live look of
  FB9 showed (aeffb4a, below). Several fixers judged against their lens, each said in
  its section: a card whose path is cut can only be denied (not "a warning line"),
  24Q1 built and not the fallback, 24A2 by the address `hc run` answered and not by
  fifteen seconds, 24D1's order (`unheard` first, then the end), 24R1's rule (a
  log's start and a piece of the past are shorter than `o - from` by design: the
  reader says `n`), 24D3's registry by standing in for `subprocess.Popen`, 24Q3b by
  `copy_of` and not by place.
- Seen live with them (the test app, 0.1.17). After the first five merges (the
  ledger: "Merged in pass 24's first wave"; main at 8c1c33a and after): `errors`
  `[]`, Tab completes; 24P1: 26 tasks made with TaskCreate, the checklist's head
  "5/26 step 6", opened: steps 1 to 20 and "… 6 more to-dos are not shown". After
  term24 (the ledger: "Live looks after term24"; aeffb4a, about 10:20 UTC by the
  ledger): the third group of the "/" list with Claude Code's own descriptions (115
  commands read from 2.1.331); `/statusline` and Enter: a terminal with the
  conversation over the tab, the line typed and NOT submitted; `/exit` there: the
  terminal's pane closes, the zoom ends, the native pane is back with the keyboard
  and its Claude Code started again by itself. What the app really does was other
  than term24 took from the reference, and aeffb4a mended it: a mod's `run` answers
  nothing, a pane is named `pane` in `panes()`, a terminal started through `env` has
  no `status` until the prompt is up, and twenty seconds for the prompt was short
  (two minutes now). LOG.md has the facts. Not seen: a card that can only be denied,
  a form's multi-select, the ruled "Text from the server:" block, the 24H3 line, the
  folded tool calls and `/tools`, anything of a24, d24 and d24b.
- Open at e23f7b4, before the second wave (all four are closed since: below): 24Q4 (low: the terminal's Claude Code
  inherits herdr-core's environment; where that holds a Claude Code session's
  markers the terminal says "Transcript saving is off": `terminalArgv` drops no
  name, the daemon's `DROP_ENV` does), 24H4 (low: back from a terminal the mode chip
  says "ask" for about a second), 24A44 (a fresh seed of `test/a24-newwalk.test.mjs`,
  16021470: after one split key and ten reloads with a swap that throws, the pane
  asks the app to close a pane that is none of the mod's that is there; its weight
  is for the fixer to judge), FB10's pane half (a card in bypass mode says nothing of
  why Claude Code asks).
- At e23f7b4 the code on main was aeffb4a's (e23f7b4 changed the ledger alone). Whole
  runs at aeffb4a (the ledger): node 5146 tests, 5144 pass: 24A44, and `agents7-standin`
  5T2 ended at its 30 s (the daemon the session ran under was the fourteenth install's
  and collected orphans a second late: mended by 24D3);
  lint 0. The ledger has no whole python run at aeffb4a: 1508 green in d24b's tree,
  1504 with four of `test_daemon6b` red in term24's (the four that 24T30 mends).
- Pass 24's second wave, what it found (the ledger: "24C", the two "24T", "24W"; HEAD
  e23f7b4 to 6ed3f28). Four lenses over what no reviewer had seen: the first wave's
  fixes, fold24 and term24. NOT clean. No high. Mediums: 24C1 = 24T1 (`typeInto` and
  `back` decided "the terminal's Claude Code ended" in two ways: he quit Claude Code
  at its trust question, the pane took the conversation back at about 5 s, and at
  120 s his clipboard was written over under "Type it there yourself"; the tests'
  stand-in listed an ended terminal as `state: 'exited'`, where the app unlists
  it), 24C2 (two tables of the terminal's commands, `TERMINAL_ONLY` / `terminalOnly`
  and `Builtins.named`, answered the same Enter by whichever had spoken: `/theme` in
  a pane's first seconds cleared the box with a sentence, later it opened the
  terminal; `/upgrade` without a claude.ai login ended Claude Code here once the
  scan had answered), 24T20 (no test named `DROP_ENV`: dropping the whole loop
  passed everything), 24T21 (the daemon walk's oracle accepted a live job where the
  daemon's own `stayed` row named it). Medium as gaps: 24T2 (all five conditions of
  `askedFor` lived: the stub lists one terminal), 24T6 (reachable survivors in
  `transport.js`, `builtins.js`, `composer.js`, `asks.js`, `transcript.js` and the
  agent files). Lows: 24C3 (a call that gains steps left its run: the run split and
  folded again over what he had unfolded; reach not verified), 24C4 ("stays behind
  the line" written twice), 24T3 to 24T5, 24T22 to 24T31, 24W1 to 24W10 (the
  sentences of the terminal fallback, ungrouped counts on a run's line, a form's
  impossible bounds; 24W7 and 24W8 in MORNING.md). Mutants: the daemon half 117, 65
  killed, 52 lived; the JS half 244, about 168 killed, 75 lived by its own table.
- The second wave, fixed and merged, each with a "Left by …" section in the ledger,
  all by tests (no app, no live session): fold24b (24C3, 24C4, 24W5, the fold's
  thirteen survivors, the fold's walk; bea086a), term24b (24Q4, 24H4, FB10's pane
  half, 24C1 = 24T1, 24C2, 24T2, 24T3 (a) (b), 24W1 to 24W4, 24W6, 24W9, term24's
  23 survivors; 3a05383), a24b (24A44, 24A45, 24A46, the agent files' fourteen
  survivors, 24T3 (e), 24T5's excuse; be1d798), t24 (24T4 to 24T6 for the link, the
  cards and the box, the rows' and the cards' walks, 24W10, mutant X09 as a real
  fault; e641372), d24c (24T20 to 24T31 but 24T30, which d24b had; 50fe8df). At the
  merges, by the main session: `Builtins.look` keeps both fixers' rules (no older
  version's answer: term24b; a cut reading is not known: d24c), and two pins turned
  (`t24-refused`: the sentence as 24W2 words it; `term24b-one`: a wrapper's reading
  is an asking that failed, 3348834). Judged against the lens, each said in its
  section: fold24b (the lens' fix left `counts` at "ended well", so a call with
  steps was one of the three a run folds from while never going behind the line:
  one sentence, `settled`, now says both); term24b (`drop_env` is said of the short
  `status` process's environment, which is herdr-core's as it is now, not of the
  daemon's at its start; 24W4's sentence shorter than the lens': a row of /help is
  under 90 characters); a24b (24A44 was the stand-in app, not the product: the
  measure is the time since the PANE went, not since a restart); t24 (`Math.min(1,
  took)` is needed and pinned; a closed pane is never woken: `close()` wakes the
  sleep itself; 24W10's listed form was not built: nothing of such a form is
  unshown); d24c (an answer with a reason AND commands is not known either, and
  what it read stands meanwhile). What the fixers found on the way: 24A45 and
  24A46 (a24b's narrowed walk and its test: two product lows in `newpane.js`,
  fixed), X09 (t24: `cutFrom` was kept only for a change the field says; a paste
  the pane lands never comes through the field), a count of lost views one row
  short where a run's first row is drawn under its line (fold24b's 24C4 test),
  "no command table" said of a search cut by its time (d24c), 24D4 (d24c's walk:
  open).
- Seen live with them (the test app, main at 3a05383 and after; the ledger: "Live
  look after fold24b and term24b" and the install's section): `/statusline` and
  Enter, "No, exit" at the terminal's trust question: within seconds the native
  pane is back, says "Not typed: Claude Code ended in the terminal before its
  prompt came up. Your line: /statusline", and the line stands in the box (24C1);
  the chip says "accept edits" from the first frame back (24H4); the terminal's
  Claude Code no longer says "Transcript saving is off" (24Q4: the test app's
  herdr-core was started below a Claude session); the whole way once more after
  the merges; the app's `errors` empty; `pane.close` of a pane that is not there
  answers `no pane "…"` and closes nothing (a24b's look: 24A44 stays without
  weight). And one thing seen that is open: 24H5. Not seen: FB10's card, 24C2's
  first second and login, the fold's lines, anything of t24 and d24c.
- THE FIFTEENTH INSTALL: 2026-11-24 12:10 UTC, commit 3348834 (the ledger: "The
  fifteenth install, and what pass 24's second wave came to"). Made by the main
  session with no agent running and Dor's four other conversations idle. A backup
  of the installed mod on the Mac first (`~/.cache/my-claude-backups/before-install-1124a.tgz`).
  `herdr-app check`: "check passed"; the app's `errors`: `[]`; 112 files of `mod/`
  equal by sha256 (the Mac's folder holds two more that the app writes itself:
  `gpui-kit.d.ts`, `jsconfig.json`). The reload said once "a reload stranded script
  tasks that will never settle (1 a HostModule's async function, 3
  cx.timer.after(ms, fn))": the app's own warning at a hot reload, as at earlier
  installs. The session that made it runs inside one of his panes (slot
  `p725e8204baf4`): its daemon is replaced when its turn ends, and every other
  conversation's when it next rests. The Mac now has all of passes 19 to 24, FB9,
  FB10 and FB11: no file of `mod/` changed after 3348834 (the last commit that
  changed one is the merge 50fe8df).
- Whole runs at 3348834 (the ledger): node 5,364 tests, 5,363 pass, `agents7-standin`
  5T2 at its 30 s (the daemon the session ran under was still the fourteenth
  install's: to be run again below the new one, and a finding of pass 25 if it
  still ends there); python 1,608 OK in 434 s; lint 0.
- Pass 24 is closed, not clean (the ledger's last line; 6c46559). Open lows carried
  to pass 25: 24H5 (the line put back into the box opens the "/" list over the
  sentence that says why; seen), 24H6 (in a living daemon, after /clear, /restart
  or a rewind, the chip says "ask" between the `reset` line and the start's line:
  the daemon would have to say the mode in its `reset` line), 24C3b (in `/tools
  open` a run is named by state: a late-ending row of an earlier turn renames it
  and folds again what he unfolded; 1 walk in 500, excused by name in the fold's
  walk), 24A47 (a conversation closed within 75 ms of a key, and a reload in the
  next ms: the new one starts in another conversation's folder), 24D4 (a "!"
  line's own thread saves behind `run`'s last save as the process leaves: one
  `meta.json.<pid>.<thread>.tmp` in the slot, 1 of 700 walks; smallest fix: `save`
  does nothing once the last word is said), 24B3 (a `Read` whose path is a record
  shows nothing of it), 24S5 (`Asks.answer` asked for a card already answered
  answers once more), 24T3 (c) and (d) (what the stand-ins assume of `hc` on a far
  machine and of `idle` under "resume from summary?": unseen), and 24W7, 24W8
  (mended in MORNING.md by docs25).
- Pass 25 began (`tools/reviews/pass25.md`, 438554d; `lenses.md` at 75c5edb:
  `builtins.py` is the daemon lens', `builtins.js` the pane lens'). The ground and
  the walk as before, and four rules on top, each from a fault of pass 24: THE
  STAND-IN IS A CLAIM ABOUT THE APP (list what each stand-in assumes and check it
  against `ref/` and the ledger's live facts; an assumption nothing backs is a
  finding); AN ORACLE THAT TAKES THE CODE'S WORD FINDS NOTHING (for every walk and
  every excuse, plant the fault a person would notice and see the walk find it);
  TWO DECIDERS FOR ONE THING (grep for the second place, and run the
  disagreement); A FIX MADE WHILE ANOTHER FIXER CHANGED THE SAME FILE was merged
  by lines (`mod/builtins.js`, `mod/composer.js`, `mod/bridge.py`: read whole).
  The second wave's fixes were seen by no reviewer: they are its first work.
- Pass 25's first wave (the ledger, from `# Pass 25`): eight lenses, every one at
  HEAD 75c5edb, none clean, NO high. Mediums by the lenses' marks: 25S1 (a folded
  run's line summed an MCP tool with the built-in of its name), 25B1 (a click on
  the line of a long run lost the line: the top row was call 64 of 100), 25R1 (a
  second Enter during the stop opened a second terminal), 25R2 = 25H2 (a terminal
  that ended within a second, or was never listed, left the pane "in a terminal"
  for good), 25H1 (a refused line came back without its pastes), 25A1 (narrow:
  `terminal.open` splits the pane that has the keyboard when the stop ends), 25P1
  (low to medium: every frame asked every row behind a run's line). Lows: 25S2 to
  25S5, 25B2, 25B3, 25D1, 25D2, 25R3, 25H3, 25A2 to 25A7, 25Q1 to 25Q4. The
  stand-in `term24.mjs` answered `stop` at once and listed the terminal in the
  same tick: that hid both mediums of the robustness lens (rule 1 of the pass).
- Its six fixers, each in a worktree from 293499f, by tests alone: fold25 (25S1,
  25S2, 25P1, 25B1, 25B3, 24C3b, and a closed fixture pane released), c25 (25S3 +
  25Q4 as one design of the card's "why", 25B2, 24S5, 24B3), a25 (25A3, 25A4,
  25A5, 25A7: reads that cross found three product lows in `newpane.js`; 24A47's
  reachable form; 25A6 decided, not built), d25 (25D2, 25H3, 24D4, 24H6), scan25
  (25D1, 25Q1, 25Q2, 25Q3, the walk of the list against Enter, which found 25Q5),
  term25 (25R1, 25R2 = 25H2, 25R3, 25S4, 25S5, 25H1, 25A1, 25A2, 24H5 as one
  design: `HandOver`, one record for a slot; the hand-over's walk). Merged one by
  one (0cb1a10 to 8310d37): no conflict by lines in the code, ONE BY MEANING:
  scan25's tests pressed Enter for 140 names on panes of one slot, and term25's
  record refused the second ("one is being opened for this conversation"): 17
  red in the first whole run; the tests' panes now close before the next, as
  term25 did for six older files that reuse the slot "t". And the main session
  made the one line fold25 asked for in `mod/asks.js` (the heading names an MCP
  tool by `mcpSaid`). Both at c2e9892.
- Whole runs at c2e9892 (the ledger): node 5,606 tests, 5,604 pass, 0 fail, 2 todo
  (25A6's, red on purpose): the first whole node run with nothing red (5T2 was
  the test's own fault: it counted zombies, 25A5). Python 1,661 OK in 450 s. Lint 0.
- Seen live with them (the test app on 0.1.17, main at c2e9892): a click on "26
  tool calls: TaskCreate ×26" keeps the line where it is, the rows over it
  unchanged, the run's first calls under it, a "Latest" pill; one more click folds
  it and the view is as before (25B1). `/statusline`, Enter, ↑ Enter at once: ONE
  terminal (25R1); it takes the pane's place; "Yes" at its question: the line
  typed ONCE, not submitted; `/exit`: the pane back, idle, "accept edits". The
  app's `errors` empty. While the conversation was in the terminal the status bar
  counted 8 agents, 7 after (25A6). Not seen: everything else of the wave (each
  "Left by" section has its list "To look at in the app").
- THE SIXTEENTH INSTALL: 2026-11-24 14:44 UTC, commit c2e9892 (the ledger: "Pass
  25's first wave merged; the sixteenth install"). No agent running; Dor's three
  other conversations idle. Backup on the Mac:
  `~/.cache/my-claude-backups/before-install-1124b.tgz`. "check passed", `errors:
  []`, 112 files equal by sha256 (two more on the Mac that the app writes itself).
  At 512b6ee no file of `mod/` had changed after c2e9892 (that commit holds the
  ledger and MORNING's first line of it); eleven have since: the second wave,
  below.
- Herdr 0.1.18 is offered by the test app ("Herdr 0.1.18 is ready · Restart"): not
  taken; the pane was built and seen on 0.1.17. To do before Dor's app takes it:
  read what changed, restart the TEST app on it, run the live looks again.
- Open after the first wave, before the second (low unless said; 25Q5, 25R4 and
  25D3 are closed since by the second wave's fixers: below): 25A6 (two agents listed for one
  conversation while it is in a terminal: decided, the stand-in is retired while
  `resumedIn(id)` holds; not built: it needs a look in the app first, whether a
  zoom and the keyboard survive the stand-in's end and another writer's
  `doc.set`; two `todo` tests in `test/a25-away`; the hook it needs is written
  out in "Left by a25"); 25Q5 (before Claude Code's own list arrives, "/doctor"
  with Enter on the list's pick opens a terminal for `/skill-doctor`: the fix is
  in `composer.js` / `input.js`, the walk pins it); 25R4 (a message or "Continue
  here" between `terminal.open` and the terminal's process existing starts
  Claude Code here beside it: `transport.js` `route`); 25D3 (pictures written by
  readers of the session file, and `trusted.json`, are outside the two doors of
  "nothing written after the last word"; a final `--permission-mode` among his
  own arguments that is no mode shows "ask" until the start line). Still open
  from pass 24: 24A47 as a24b wrote it (no hand reaches it), 24T3 (c) and (d).
  TO JUDGE, each kept for Dor in MORNING.md ("Questions kept for you", 6 to 10
  at that writing; 6 to 8 since docs25c, the hook's overtaken by 25W2 and the
  one of `/passes` moved to "What is next"):
  the bypass card is five small lines where it was two; a hook's `settings`
  source reads "a settings file"; type `rule` with no rule named says where the
  rule stands; `/passes`, `/privacy-settings`, `/remote-control`, `/rc` are no
  longer refused once the scan is read; for up to two seconds after the
  terminal's Claude Code ended, Enter says "in one already". And for the main
  session, if wanted: the cleaner three lines in `composer.js` `submitText` that
  hand `needsLogin` the row (then `namedAs` can go; "Left by scan25", point 3).
- Pass 25's second wave (the ledger, "Pass 25, second wave"; HEAD 512b6ee): three
  lens runs, then words; not clean, NO high. Thermo: 25C1 (MEDIUM: the pager
  turned a page by 40 ROWS while the frame draws 80 CHILDREN, and a folded run
  is one child: past a folded run of 300 calls six "Show earlier" clicks in a
  row changed nothing, past one of 1,000 about 24; the same by "Show later" and
  by the keys), 25C2 (low to medium: `/terminal LINE` cleared the box before
  `openInTerminal` and handed it no `box`: term25's one put-back covered the
  Enter door only; "/terminal /bug " with a pasted log always refused, the paste
  gone), 25C3 (`needsLogin` read a module-level row left by whichever pane's
  `named` ran last), 25C4 (`askSummary`: a third namer of a tool, and a
  request's input raw in a template), 25C5 (a note: three walks of a frame).
  Tests, the JS half: 25T1 and 25T2 (medium as gaps: the fold's walk took the
  pane's own `seen.earlier/later` for "within reach"; the rows' walk drew no
  reason, no failed turn, no error's words), 25T3 (the stand-in daemon of
  `term25.mjs` kinder than `bridge.py`), 25T4 to 25T8 (25T6: 240 of 472
  pane-making test files opened a session beside an open one of its slot).
  Tests, the daemon half: 25T20 (a thread threw `TypeError` and its test stayed
  green), 25T21 to 25T28 (QUIT not trapped in `tools/test.sh`; `timeout -k 1`
  or `-k 2` left a run alive; a version cut at an 8 MiB edge read "2.1.3";
  `/add-dir` and `stop --handoff` answered as done behind the last word).
- Its four fixers, each in a worktree from 9bf462d, by tests alone, no app:
  fold25b (25C1, 25C5's transcript part, 25T1, the two fold lines of 25T5;
  `Children`, `Scroll.held`), term25b (25C2, 25C3, 25C4, 25Q5, 25R4, 25T3,
  25T4, 25T7, 25T8; `toTerminal`, `needsLogin(name, account, row)`,
  `openedFor`, `HandOver.coming`, the stand-in made truthful: the product of
  before flagged 76 of 300 seeds under it, now 0), t25 (25T2, 25T6:
  `test/stubs/ends.mjs`; 25T5's `newpane.js` lines; no file of `mod/` changed),
  d25b (25T20 to 25T28, 25D3: the net for threads, `tools/test.sh` at QUIT and
  its strays, GOING behind the last word, `marks` at a block's edge). Merged
  (ba70521 to e79c49a): one conflict by lines, in a test (a hand-written close
  in `term25-beside` that t25 deleted and term25b had moved: resolved to t25's
  rule). Whole runs at e79c49a: node 5,723 (5,721 pass, 0 fail, 2 todo), python
  1,717 OK in 480 s with no traceback, lint 0.
- The words lens (the ledger, "25W"; HEAD 9bf462d): one low to medium, six lows.
  25W1 ("The classifier of auto mode, a model, says:" over Claude Code's own
  fixed sentences), 25W2 (two more "why" rows that said more than the request
  tells), 25W3 (the pager's counts not grouped, and of rows nobody sees), 25W4
  (the documents said "all of it low" while 25C1 and 25C2 stood, and "One way
  back for every refusal" was false at the `/terminal LINE` door: mended in the
  documents by docs25c), 25W5 (MORNING's questions 7 to 9 asked nothing: mended
  by docs25c; its box in the ledger is still `[ ]`), 25W6 (the hand-over's
  sentences said what would not help), 25W7 (thought, call, thought folded to
  "1 tool call: Bash"). Its fixer, w25 (from 37b15cc): 25W1 to 25W3, 25W6,
  25W7, and what the second wave left: the page that grew under a reader while
  calls ended (fold25b's leftover), the pane's sentences for GOING (d25b's),
  the terminal listed late and the refused stop (term25b's seeds 2135, 2269).
  Merged at d5d02ae. Whole runs (the ledger, "Pass 25 closed"): node 5,787
  tests, 5,785 pass, 0 fail, 2 todo (25A6's); python 1,717 OK; lint 0.
- Seen live after it (the test app on 0.1.17, main at d5d02ae): `/statusline` and
  Enter: the terminal over the pane, "Yes" at its question, the line typed once
  and not submitted, `/exit`: the pane back, "accept edits", idle; the app's
  `errors` empty. Nothing else of the second wave or of w25 was seen in the
  app: every "Left by" section says "no app: by tests".
- PASS 25 CLOSED, not clean (the ledger, "Pass 25 closed"; b24d673, 19:43 UTC).
  No high in either wave. Mediums: 25S1, 25B1, 25R1, 25R2, 25H1, 25A1, 25P1,
  then 25C1 (25C2 and 25W1 low to medium; 25T1, 25T2 as gaps). All fixed.
- THE SEVENTEENTH INSTALL WAITS FOR THE MAC. It stopped answering at about 19:40
  UTC (the ledger writes "21:40 UTC (23:40 by its clock: asleep)"; the commit
  that says so is dated 19:43 UTC, so the ledger's hour is two hours ahead, as
  its hour for the second wave's merge is). What waits in
  `mod/` since c2e9892 (`git diff --stat c2e9892..HEAD -- mod`: eleven files,
  807 lines added, 197 removed): `askwords.js`, `bridge.py`, `builtins.js`,
  `builtins.py`, `commands.js`, `composer.js`, `main.js`, `rowviews.js`,
  `scroll.js`, `transcript.js`, `transport.js`. MORNING.md, "What waits for the
  seventeenth install", says each as Dor would notice it.
- Open after pass 25, carried to pass 26, all low (the ledger's list at "Pass 25
  closed"): 25A6 (decided, not built: two agents listed while a conversation is
  in a terminal; it needs a look in the app; two `todo` tests); 25W5 (the
  documents: mended in MORNING.md by docs25c, the ledger's box unticked);
  `/update`'s row where 2.1.331 hides `restart` / `update` behind a gate (the
  row may open a terminal that lacks the command: for the protocol lens); the
  "to judge" list of the first wave (above; of it the hook's "a settings file"
  is overtaken by 25W2: the card says "A hook says:"); each "Left by" section's
  own list, of which the weightiest: w25: the terminal walk no longer finds
  seeds 2135 / 2269 when planted (0 of 300 each; `w25-late` plants both by
  hand), a Claude Code the list never shows that outlives the six tries leaves
  the pane "in a terminal" until his word, `openInTerminal`'s `own` is unused;
  the fold walk's `byrows` plant is found by 1 of 60 seeds (the directed tests
  of `fold25b-pager` hold 25C1); term25b: eight more mutants of `builtins.js`
  that lived (b03, b07, b10, h06, i01, i13, s04, t03); d25b: three mutants that
  live as the same program (B18, B21's cap, N26), the python suite near its
  bound at load 25; fold25b: "Show earlier" where the window is 41 to 79
  children brings 80 less that, not forty; t25: the mutant a11 of `newpane.js`
  lives (a millisecond of the stand-in's clock). Herdr 0.1.18 not yet looked
  at. Still open from pass 24: 24A47 as a24b wrote it, 24T3 (c) and (d).
- Pass 26 began (`tools/reviews/pass26.md`, b24d673). The ground and the walk
  as before, pass 24's two rules and pass 25's four, and four more, each from a
  fault of pass 25: EVERY DOOR (25H1 was fixed at Enter and stood open at
  `/terminal LINE`: for every fix, a table of all the ways a person, a line of
  the log or a reload reaches the same state, and the fix's own failing input
  through each; an uncovered door is a finding at the fix's own weight); ONE
  UNIT (25C1: where two parts hand each other a number, both mean the same
  thing by it: run the boundary); THE STAND-IN DAEMON IS A CLAIM TOO (every
  stand-in of the daemon or of Claude Code is held against `mod/bridge.py`,
  `mod/tail.py`, `mod/send.py` and the recorded logs under `test/fixtures/`); A
  SENTENCE SAYS WHAT THE PANE KNOWS, NO MORE (in each state a sentence can be
  shown in, every word of it is something the code at that line knows). The
  files that most changed hands in two passes are read WHOLE where they are a
  lens': `mod/builtins.js`, `mod/commands.js`, `mod/composer.js`,
  `mod/transcript.js`, `mod/scroll.js`, `mod/askwords.js`.
- Pass 26's first wave (the ledger, from `# Pass 26`; every lens at b24d673; in
  the ledger at 20:20 UTC on 2026-11-24, 13be713): eight lenses, none clean, NO
  high. By lens: security five lows (26S1 to 26S5); rows two mediums (26B1,
  w25's regression: the window held at 79 children, "Show earlier" dead for
  good; 26B2, came with fold25b: each streamed answer drops the page's first
  row under a reader) and three lows (26B3 to 26B5; 26B5 is the tests': no kind
  of the fold's walk had a wheel); daemon four lows (26D1 to 26D4) and three
  nits of `tools/test.sh`; robustness three mediums (26R1 a second Enter over a
  record that `stillEnding`; 26R2 a stop whose answer was lost; 26R3 the way
  back tried once) and 26R4 (low to medium: the record and the watch are one
  pane's memory), 26R5 (low); performance two lows (26P1, 26P2); pane four
  mediums (26H1 a find that draws no hit, w25's shrunk `limit`; 26H2 Ctrl+O
  takes the row read off the page; 26H3 the box's Enter answers a card in its
  first 600 ms; 26H4 the login refusal clears the box), 26H5 (low to medium:
  "/res" + Enter runs /clear) and seven lows (26H6 to 26H12); agent one low
  (26A1), a gap (26A2) and the second door for 25A6 (26A3); protocol three lows
  (26Q1 to 26Q3). The agent lens also made the look 25A6 waited for, in the
  test app (20:20 UTC): the stand-in ended by hand while the terminal is
  zoomed: the zoom and the keyboard stay on the terminal, also through the
  mod's write of the layout.
- Its six fixers, each in a worktree from 13be713, each the ONE owner of its
  ground, by tests alone, no app: scroll26 (26B1 to 26B5, 26H1, 26H2, 26H9,
  26P1: the window by one design, `start` a row and `limit` children; `whole`,
  `base`, `span` gone; the walk with a wheel), term26 (26R1 to 26R5, 26S4,
  26H3, 26H4, 26H11, 26H12, 26Q1: the hand-over BY THE FACT, NOT THE MEMORY;
  the walk with a reload, a second pane, a dropping link; "terminal?", "may
  run"), list26 (26H5 to 26H8: `via`, the order, `keepWord`, `Picks` by the
  row, `keysSay`; the list's walk), rows26 (26S1, 26S2, 26S3, 26S5, 26Q3,
  26H10, 26P2: `toolNamed` / `toolSaid`, `DECIDED`, `waits` first), d26 (26D1
  to 26D4, 26Q2, the script's three nits, the python suite's time:
  `Daemon.keeps`, the socket's door, `mode_given` / `modeGiven` by one table),
  a26 (25A6 built, 26A1 to 26A3, and 26A4 to 26A6, which its fresh walks
  found: `awayIn`). Merged at 00:21 UTC on 2026-11-25 (57e91c9 to 0c31cc7): no
  conflict by lines, one by meaning (list26's oracle did not know term26's
  mark "terminal?": 3 red in the first whole run, two of them that; the tests
  taught, fc16a5f). Whole runs after it (the ledger, "Pass 26's first wave
  merged"): node 6,020 tests, 6,020 pass, 0 fail, 0 todo; python 1,764 OK in
  431 s, no traceback; lint 0.
- What the two walks found on the tree of before (13be713), each written BEFORE
  its fixer's first fix: the window's walk flagged 77 of the suite's 80 seeds
  (229 of 240), by finding 26B2 in 51, 26H2 in 32, 26H9 in 70, 26B1 in 1 (a
  dead click) and 2 (a dead key), 26P1 in none of the 80 (its hand test holds
  it); 0 after, and 0 of the last 1,500 of 7,500 fresh seeds. The hand-over's walk
  with the three acts flagged 64 of the suite's 300 (26R4 59, 26R2 7, 26R3 4,
  26R5 1, 26R1 0: found by no seed, held by a scenario in `term26-facts`; one
  more that was none of the five) and 651 of the next 3,000; 0 and 1 after
  (seed 1052: left). The list's walk: 26H5 in 89 of 400 seeds, 26H6 26, 26H7
  25, 26H8 138, and CARRY 6 (a pick that outlived its list: found by the walk).
- Seen live after it (the test app on 0.1.17, main as merged; the ledger says
  00:45 UTC, its commit 00:42): the "/" list ("/res": `/restart`, `/resume`,
  `/deep-research`, then `/clear (reset)` last; "/up": `/update` and
  `/upgrade` marked "terminal?", `/powerup` "terminal"); `/statusline` +
  Enter, "Yes" at the question: with the terminal at its prompt ONE agent for
  the tab (25A6); a reload of the mod while the terminal has the conversation
  (26R4): the terminal stays over the tab, one agent, the slot's daemon gone;
  thirty seconds later the same; `/exit` there: the native pane focused, a new
  stand-in the tab's agent, the conversation here and idle, "accept edits";
  the app's `errors` empty throughout. Nothing else of the wave was seen:
  every "Left by" section says "no app: by tests".
- THE SEVENTEENTH INSTALL STILL WAITS FOR THE MAC (not answering at 00:40 UTC on
  2026-11-25). What waits in `mod/` since c2e9892 (`git diff --stat
  c2e9892..HEAD -- mod`: 23 files, 2,950 lines added, 608 removed): the eleven
  of before and `agent.js`, `agentabsent.js`, `agentlists.js`, `asks.js`,
  `findbar.js`, `format.js`, `input.js`, `sheets.js`, `standin.js`, `store.js`,
  `tools.js`, `workflow.js`. Which of the wave's mediums are in his panes: the
  reviewers' probes run on c2e9892's tree by docs26 (`p26f-ctrlo`,
  `p26b-slide`, `p26b-dead`) show 26H2 there (a second Ctrl+O brings the row
  back) and neither 26B2 (the page grows 40 to 70 and keeps its first row)
  nor 26B1; 26H1 and 26R1 rest on w25's code, which is not installed; 26R2 to
  26R4, 26H3, 26H4, 26H5 are in the code he runs. MORNING.md says it so.
- Open after the first wave, each one line (the ledger's "Left by" sections and
  "Pass 26's first wave merged"):
  - 26A7: `test/a24-walk.test.mjs` fresh seed 67103061, twins, 16 acts:
    "layout: a stand-in's block has room (undefined, max 0)"; in the first
    whole run after the merges, not in the second; not looked into.
  - scroll26: the last line of a page of 80 children can go behind "Show
    later" when a run's line comes over it (1 of 640 walks; the walk lets it
    pass); seed 4672: after "/tools folded" the row read stands 2 px lower;
    the next-message key with the keys on no message goes to the END; whether
    the keys or a find still hold the view after a page turned, the walk takes
    either; three faults no walk finds (`short` taken out has a hand test;
    "Show later"'s number one too many and `laid` not asking for the end again
    have none); for the performance lens: a window put around a row at the END
    of a long conversation draws 84 children where it drew 43.
  - rows26: a server's form keeps the line breaks of a field's name and a
    choice's label; a row's detail goes through `oneLine` only; `asyncAgent`
    on the CARD still says "of an agent"; `store.js` keeps `decision_reason ??
    message`, so under `sandboxOverride` Claude Code's sentence is lost;
    "Background work" writes a task's agent type as written; the caps (to
    judge).
  - list26: Enter on a row picked by a half-typed other name runs it (to
    judge; the stronger guard is one condition in `completes`); the optional
    one decider in `submitText`; Enter on an "@" list takes its pick from
    `fileLists` while the list drawn is the word before's; Tab on "/onf"
    closes the list over "/onf " (a look).
  - term26: seed 1052 (a line kept for ↑, then a reload); a reload within the
    seconds a terminal's program takes to start; with no conversation yet, a
    reload and a second line; `bare` is corrected by the list only; a way
    back the daemon refuses runs a daemon for each asking; the undrawn card
    (to judge); what the daemon does not answer (a `holder` in `status`; the
    slot's `handed_off` in the sender's `dead` answer).
  - d26: `stop` with `resting` behind the last word; `rewind` not in the op
    table; two daemons that write `trusted.json` in one moment lose one yes;
    `ensure` at a daemon that ends says "it runs, not stale"; the stand-in's
    three **left** rows (`meta` of a dead slot, a living daemon's `status`,
    a going daemon's hand-over); `holder_of` reads every process at each
    resuming start (11.9 s of a run); one state folder for the whole python
    run; six of the tests lens' mutants G03 to G13 live against `test_d24`
    alone, cut or not.
  - a26: a pane in a tab not shown with an "idle" stand-in while NO pane of
    the conversation runs keeps it beside the terminal's; a terminal's own
    pane traded into a stand-in's place has no room; the FIRST asking of a
    daemon for a pane that does not run has no second look; `term24.mjs`
    lists the terminal it opens as `working` at once; `held_by` is never
    cleared in a daemon that lives.
  - Herdr 0.1.18 not yet looked at. Still open from pass 24: 24A47, 24T3 (c)
    and (d). Closed since: 25A6 (built), `/update`'s row behind 2.1.331's gate
    (26Q1: "terminal?"), the six tries (the asking doubles).
- Next, in this order: (1) the seventeenth install, when the Mac answers and
  Dor's conversations rest; (2) pass 26 to its end: the second wave (thermo,
  the tests lens twice, then words) over the six fixers' work, its findings
  fixed in fixers' worktrees and merged, each merge looked at live, the close in
  the ledger, and again until a pass is clean; (3) Herdr 0.1.18 in the test
  app; (4) the looks the fixers asked for ("Unseen live", below), first the
  window's (nothing of scroll26 was seen), a second pane and a dropped link
  (term26), and what a terminal's Claude Code says of `/passes` and its
  kind; (5) the backup script again (`tools/backup.sh`) after a clean
  state. NOT to be built (23C3, the thermo lens' judgment): the one rule for the paste
  that "Left by box23", item 9, proposed (a paste lands by the box of its key and the
  box now, not by the way between); 23C2, the deletion to make within the shape the
  box has, is made.
- Unseen live, for a reviewer or for Dor. Of pass 26's first wave (the lists "To
  look at in the app" of its six "Left by" sections; seen of it: the list for
  "/res" and "/up", one agent in a hand-over, a reload while a terminal has
  the conversation). The window (scroll26; nothing seen): reading further up
  while an answer streams (the line at the top edge does not move, the page's
  first row does not change); Ctrl+O while reading further up, twice, and at
  the end ("Latest" appears); a find after wheeling up, then "Show later";
  "Show earlier" clicked at the page's top (NOT backed by `ref/`: the pane
  gives the row a box less tall than the view and trusts the kit to move by
  the least that shows it); a click on a run's line over a page's first row.
  The hand-over (term26): a reload between Enter and the terminal's prompt
  (his line in the new pane's box, "Back in the box: the pane closed while
  this line waited…"); a second pane on the slot, Enter on `/theme` in each,
  a message in the second right after the first one's Enter; the ssh link cut
  before the stop is answered, and the terminal's Claude Code quitting while
  it is down (how a call fails then, and whether a far terminal dies with the
  link, are the stand-in's guesses); `/version` and Enter in 2.1.331. The
  list (list26): `/clear (reset)` in both themes, "/n", "/rese", "/qui", each
  footer at the pane's width and in a narrow split, Tab on "/onf", which of
  `init` and the list a real start says first. Rows and cards (rows26; nothing
  seen drawn): a refused call's row, a card for a tool of 37 characters and
  the same call in a run's line ("…+6"), a Bash call with
  `dangerouslyDisableSandbox`, twenty parallel edits ending together, a
  question card with long option texts. The daemon (d26): a message in the
  second after /exit, a pane in "accept edits" whose daemon is put to sleep
  under it, props with `--dangerously-skip-permissions` and `"mode": "plan"`,
  /add-dir in the second of /exit. The agent (a26): the agents' count through
  a hand-over and back (N, N+1 for under a second, N, N-1 for one to two
  seconds, N), a pane in a tab not shown, whether `terminals()` ever misses a
  live terminal for a look, `/status` while away, a sidebar that reads
  `shared("my-claude.status")`, `agent.next` with the terminal zoomed and the
  stand-in gone. Of pass 25's second wave and w25 (the
  lists "To look at in the app" of their "Left by" sections; NOTHING of them was
  run against the app): above all paging past a long folded run, by "Show
  earlier" / "Show later" and by the keys (every click or press brings about
  forty children; "Show earlier (N more)" falls by what the click brought);
  reading further up while calls run and end (the page does not grow); a run
  unfolded, "Show later", folded and unfolded again (the line stays under the
  pointer); thought, one call, thought as three rows (fold25b, w25). How long
  the app takes to list a terminal after `terminal.open`, and whether its
  program can start seconds after (the twenty seconds of `LISTED_MS` are a
  guess, as the five were); whether this build's daemon ever answers a stop
  with `gone: false`; "/theme", Enter, at once a message ("Not sent: this
  conversation just went to a terminal: send that again…", ONE Claude Code);
  "/terminal /bug " and a pasted log (the sentence, the token back with its
  paste); a server's tool asking while the app is behind (the notification says
  `tool (server): …`); the pane zoomed, "/ship +bot" (both panes shown); two
  sentences in the pane's line at the pane's width; `herdr-app status` after
  `pane.zoom` on a pane that has not the keyboard (25T8: the stand-in says it
  gets it) (term25b, w25). A card under auto mode and a hook's request, never
  seen live; the card under bypass for a path outside the folder: "Claude Code
  says:" (w25). At a terminal, `tools/test.sh py` and Ctrl+\ (back in about a
  second and a half with 131, no python left), here and on the Mac, where bash
  3.2 as `sh` and BSD `kill` never ran the QUIT trap; a pane whose props end
  his arguments in `--permission-mode sometimes`, /clear (d25b). Whether a
  request ever comes again under an id whose answer is on its way; a failed
  call's row with the error's first line under it (t25). Of pass 25's first
  wave (the recipes are
  in the lists "To look at in the app" of its "Left by" sections; 25A6's look
  is MADE, by pass 26's agent lens: with the terminal zoomed, `hc kill` of the
  pane's stand-in leaves the zoom and the keyboard on the terminal, and so does
  the mod's write of the layout within two seconds): a tab switched during the stop (does `pane.focus {pane}` show
  a hidden pane's tab, is `focused()` current for it), the keyboard in a layout's
  terminal block during the stop, the pane zoomed before the hand-over (does
  `panes()` say `zoomed: true` for the new pane at once), a far machine's
  terminal in `terminals()` within five seconds with its `--resume ID` (if not,
  `LISTED_MS` is too short there), Enter right after `/exit` in the terminal, a
  pasted log behind `/bug`, a terminal that cannot start, how the app lists what
  it was asked (`env -u X claude --resume ID`: the words as asked? `askedFor`, which is `openedFor` since term25b,
  rests on it alone for the first five seconds, `SOON_MS`) (term25); a turn of a hundred calls and a
  click on its line, "Show later" twice and a fold from a later page, the same
  while Claude works, a click on a folded run's line at the very bottom of 80
  rows (where rows leave at the window's top), an MCP tool in a line (fold25);
  a card in bypass with its five lines in a short pane, a double click on "Deny"
  over ssh, a card under `--settings` with an ask rule, a hook that asks, a
  plugin's own call (c25); the chip through /clear and /restart, `tools/test.sh
  node` and Ctrl+C on the Mac (d25); the process list's `scan --version … --bin
  …`, what `account` a live Claude Code says on Dor's login, what a terminal's
  Claude Code says of `/passes`, `/privacy-settings`, `/rc`, `/update` and
  `/heapdump` (scan25); how long a `doc.get` through `hc connect` takes on a far
  machine and under load, whether a mod's `run` can throw, whether an `exec`
  that was out at a save of the mod's files still runs its `.then`, whether
  every pane of the mod is in `panes()` while a copy's `init` runs (a25). Of pass
  24's second wave (the lists "To
  look at in the app" of its "Left by" sections): above all, whether steps arrive
  under a call that is no agent's (a skill with `context: fork`: lines with
  `parent_tool_use_id` naming the Skill's own id in `tools/b show SLOT`; if none
  ever do, 24C3 was never reachable; if they do, such a call's steps are drawn by
  nothing, and which way is wanted is Dor's: MORNING.md, "Questions kept for
  you"); a run of exactly three calls of which one gets steps (a flicker?); "/tools
  open" at the conversation's end; a line of over a thousand calls (fold24b). A
  card in bypass mode with its two lines; Enter on `/theme` in a pane's first
  second; `/upgrade` on a login that is none of claude.ai's; both lists every 10 ms
  after `terminal.open` (is the pane ever listed later than the terminal, is
  `argv[0]` the word or a path: 24T3); after a "Not typed…" line, Ctrl+Q quotes
  nothing; the terminal's argv under BSD `env` on the Mac (term24b). `pane.focus`
  A then B twenty times, `focused()` every 5 ms (a24's look, still owed; a24b). ⌘V
  of a word over a selection, a key, ⌘Z, ⌘Z: is the landed paste a step of the
  field's undo (t24; Mac only). A pane whose `MY_CLAUDE_BIN` is a wrapper script:
  three short scans a minute apart, then none; `!env` in a pane below a Claude
  session with a `.zshrc` that branches on `CLAUDECODE`; a FIFO in the place of the
  TEST app's `builtins.json` (d24c). Of pass 24's first wave (the recipes are in each "Left
  by" section): the folded tool calls beside real rows, a turn at work, Ctrl+O in a
  long conversation, find from one run into another, `/tools open` and back
  (fold24); a card that can only be denied, a form's ruled block, the chips of a
  multi-select with "pick 1 to 2", a heading of 4,000 characters in a narrow pane, a
  plugin's toast (cards24); a ReportFindings row of 30, a message with over 20
  pictures, a search of 60 results paged twice (rows24); whether the app's `exec`
  hands `stdout` byte for byte (r24: if it changes a body, every read costs three
  refusals first); `kill -9` of Claude Code in a turn and /exit within three
  seconds, with a wrapper that holds its output (d24); `agents7-standin` in a pane
  after the install, about two seconds (d24b); four things only the app can settle
  for a24 (that the core answers `hc get` for a terminal the app does not list yet;
  that a `doc.set` which takes the `size` off a pane's block gives it room; that the
  app carries a mod's commands out in the order asked; that a split key's block
  stands behind the pane it was pressed in); 24H3's line and four questions of the
  field's undo and of a dropped text (box24); of term24's ten looks, those not made: a
  far machine's terminal given to `hc keys` (Dor's own setup), a line with a
  character that cannot be typed, plain /terminal's way back, the hint under a
  wrapper as `MY_CLAUDE_BIN`, the turns of the terminal read back, the scan on the
  Mac and of an npm `cli.js`. Of pass 23: a listed form of more than
  forty fields or 200 choices, its sentence, and /terminal under it; the fault lines
  in their places, the box that stands in for one that cannot be drawn, a "Faults"
  section with entries; the "Not reading the conversation" lines; a note's cut ("… 20
  more lines are not shown"); a line of 500 KB; 23D1's refused line, 23D2, 23D3; all
  of the box's fixes that need a Mac's clipboard (of box23's four live questions in
  "Left by box23", item 10, the undo's are answered: what an undo brings back comes
  as one change, selected; open: whether the kit says "change" before "submit" for a
  held Enter's repeats, where the cursor stands after ⌘Z of one typed letter, 23H2's
  A1 with a real clipboard read, whether a paste leaves a bare cursor: the rule of
  `cameSelected` rests on it, and no paste was made in the test app). Of pass 22: the three charts that never ended (by tests
  through the real row), two panes on one slot (22D2), a group that refuses a signal
  (22D3; and on the Mac, once, what `killpg` says of a group whose only member has
  ended and is not collected: d22's step 5). Of pass 21 (the ledger: "Live looks after
  a21 and d21"): a job that takes no signal (another user's process: the row "…could
  not be ended with Claude Code: it runs as another user…"); `/exit` under a running
  "!" line with a SessionEnd hook; a far machine whose link hangs (a21's steps 1 to
  3); `WITH_FILE`'s line and a paste over a moved selection (Mac only). Of pass 20: a20's steps with a far machine
  and with two panes on one slot; `/exit` with a job that ignores SIGTERM; `kill -9`
  of a daemon that holds a job, then a start (the row, the job still there); the two
  other lines of a held daemon (background work, a loop or schedule) and Send now's
  line during a turn; a served skill's card and row; a diagram of 3,000 statements on
  one line; the Mac's clipboard race. Of pass 19: 19S1's race itself (a Mac's
  clipboard read; the test app is Linux); pane19's steps 4 to 6 (a jump from Herdr's
  list to each of two panes' agents, the same with `/agent off`, the app's restart
  with the split pane focused); d19's row after `/exit` with a job left running (a
  warning since 22W8); a recurring schedule past day 7.
  From before: a split key while the layout document cannot be read (the two lines of
  a pane that waits, the line of one that gave up, the replacement at the next try:
  new18's "Only live" list, by tests only); a split in a remote space; Dor's own key,
  pressed and held; every state of a paste still being read (Mac only: on Linux a
  paste is in the box before its key returns); a damaged conversation file's three
  error rows in the pane; the agent keys followed after a change of keys.json.

**The review loop is the work now** (Dor, 2026-11-18: "run all the reviews again and again
until they are all clean"; subagents may be used to keep the main session's context small).
`tools/reviews/lenses.md` says how a pass goes and what each reviewer looks at;
`tools/reviews/brief.md` is what every reviewer reads first; `tools/reviews/findings.md`
is the ledger of every finding and what was done about it.

How a pass goes: eleven reviewers, each with one lens (bugs in the pane, in the rows, in
the daemon; robustness; security; the agent; the protocol; words and documents; thermo,
which is the code's structure; performance; tests). They only read. The tests lens runs
last and alone: it breaks each of the pass's fixes, one at a time, and looks whether a
test notices. Findings go into the ledger, fixers fix them in worktrees of their own, the
main session merges and looks at each merge live in the sandbox app. Then the next pass.
From pass 23 on each lens first walks its kind of fault over the whole of its files, by
program, and only then the last pass's changes; the tests lens breaks the code function
by function, not the last fixes alone (`tools/reviews/pass23.md`). From pass 24 on a
lens whose files hold a state machine also builds a random walk over it, with an oracle
that knows only what a person would expect (`tools/reviews/pass24.md`).
"Clean" means that no reviewer reports a real defect. A "high" is data or a conversation
lost, something sent or run that the person did not ask for, a crash or a stuck pane.

### The passes

| Pass | Date | Found | Fixed by, and what stays open |
|---|---|---|---|
| 1 | 2026-11-18 | about 110 findings (ten reviewers) | closed |
| 2 | 2026-11-18 | about 95 | closed |
| 3 | 2026-11-19 | about 170 | closed |
| 4 | 2026-11-19 | 88 | closed |
| 5 | 2026-11-19 | 8 high; about 60 findings | closed |
| 6 | 2026-11-19 to 20, night | 5 high; about 70 findings | closed; 6P1 (the helper's way to a remote machine) tried over a real ssh hop on 2026-11-21 |
| 7 | 2026-11-20 | 5 high, about 14 medium | closed; 7A3's layout document not yet compared on the Mac |
| 8 | 2026-11-21 | 2 high (8Q1: a "!" line's output attached the files it named; 8S1: the helper's folder), 1 structural high (8H1: five ways back into the box), about 8 medium, about 30 low | pane13, box14, agents14, daemon13, link14, oracle14, cut15, rows15. Open on purpose: 8D2's one line (the fixer's edits were denied by the permission classifier: for Dor), 8P3 (needs a measurement on his link), lows |
| 9 | 2026-11-21 | 2 narrow high (9C1: a message sent again was swallowed; 9S1: the slot's `meta.json` names what is started), 2 structural (9H1: one owner for what Enter does; 9H2: one owner for a message that came back) | link16, daemon16, agents16, enter17, came17, tests17. Open: 9S1 (the code step is done; the cure is Dor's sandbox write list), 9P2, half of 9P4, 9H2's step (b) |
| 10 | 2026-11-21 | 3 narrow high (10S1, 10C1, 10Q1), 1 structural (10H1: one ledger for a message's way out and back) | arm18, agents18, ledger19, tests19 |
| 11 | 2026-11-21 | 1 narrow high (11B1: a message typed ahead vanished when a killed daemon was woken by a send) | link20, box20, agents20, adrift21, marks21 (`mod/boxmarks.js`), tests22a, tests22b |
| 12 | 2026-11-21 | 2 narrow high (12H1, 12T7), 8 medium, about 30 low; 46 entries | link23, daemon23, box23, tests23, the main session |
| 13 | 2026-11-22 | 4 narrow high, all of one class: something sent or run that the person did not ask for (13H1, 13H2 in the box; 13C1, 13C2 a held Enter); 44 entries | daemon24, agents24, tests24, the main session. Two rules made one place each: composer.js `withAbove` (words the pane puts in the box are never a shell line or a command with what stands under them), asks.js `goesDown` (a key that is still down is nobody's new press) |
| 14 | 2026-11-22 | 5 high by the definition, all narrow: the same class by new doors (14C1, 14H1, 14H2, 14R1) and a cache file opened through a planted link (14S1); 44 entries. Ten lenses; the ledger has no tests lens for it | daemon25, the main session. Closed |
| 15 | 2026-11-22 | no high; 3 medium (15H1: a bound key handed on was run by the app as a command; 15H2: a "!" line under a card was the card's "no"; 15Q1: a "!" line's output with `&`, `<`, `>`), 1 medium-low, lows; 41 entries. Robustness came back clean. The tests lens came last (15T: 522 single breaks of the pass's fixes, 65 that no test noticed, no test that pins a defect) | bang25 (the "!" mark, FB1), keys15, low15, cache15, pane15, wf15 (the workflow row, FB3), the main session. wf16 (the workflow view's next parts: merged at 6378b38 and seen live). tests15 (63 of the 65 breaks have a test, two judged equivalent). The last pass that was in the twelfth install, but for its tests lens. Open on purpose: 15P2 (low); 15Q2 (the session's call since 2026-11-23) |
| 16 | 2026-11-22 | not clean. 1 high by the definition, narrow and older than pass 15 (16R1: typed words lost when a server's request that takes no words was declined); medium: 16H1 (a Workflow card cut the args at 200 characters), 16Q1 (a run started again was told from the other run's file), and two narrow ones in the rows (16B1, 16B2); low-medium: 16A1 (Herdr rang over a zoomed pane in view), 16R2, 16H2; the rest low; 32 entries. Nine lenses ran: rows, pane, daemon, security, protocol, thermo, performance, robustness, agent. The words lens and the tests lens did not run: folded into pass 17 | wf17 (the card, the agent's sheet), q16 (a resumed run), t16 (`mod/workflow.js`, `mod/tasks.js`, "paused"), r16 (words at cards), d16 (a workflow's list logged as changed rows), a16 (the agent), the main session. All fixed. Beside it: split16 (FB5, a pane by a split key: `mod/newpane.js`, its first build, rebuilt in pass 17). Declined: 16B5 (low). Installed with the thirteenth install |
| 17 | 2026-11-22 to 23 | not clean. Ten lenses ran: words, pane, daemon, rows, robustness, agent, protocol, security, thermo, performance; the tests lens did not. 2 high by the definition, both narrow (17R1: an Enter pressed while a paste was still being read sent or ran what the box held later; 17S1: a folder whose `.git` is a pipe hung the start). 1 high by consequence in the split code of the day before, its condition not met in the live look (17R2, the same as 17H3: a leftover split pane at the app's start could close another conversation's pane). Medium: 17H2 (two split keys close together crossed), 17Q1 (an opened agent's sheet lost when the agent was retried). Low-medium: 17H1 (a "/" line in the box taken as the words of a "no"), 17H4, 17R3, 17S2, 17C1. The rest low; 46 entries, three of them a finding two lenses made. Rows, agent and performance came back clean by the pass's bar | split17 (`mod/newpane.js` rebuilt on the layout document: 17H2 to 17H4, 17R2 to 17R4), h17 (the Enter after a paste, what a "no" takes from the box, the usage-limit wait), q17 ("paused" is ended, an earlier try, "Claude:" on cards), a17 (the agent), d17 (the daemon: files opened only where they are files, a workflow's lists, its end line), c17 (a line above the box asks its own reason; `mod/askwords.js`; performance), the main session (17W3 to 17W6). All fixed but 17A3 (two native panes in one tab under one name in Herdr's list: closed by a live look on 2026-11-23, nothing built: pass 19's row). Beside it: sl17 (FB6: the status line under the box removed). Installed with the thirteenth install |
| 18 | 2026-11-23 | not clean. All eleven lenses, over pass 17's fixes, FB5 as rebuilt and FB6 (`tools/reviews/pass18.md`); the app moved to 0.1.17 under it. 1 of the "run unasked" class, narrow (18S1: an Enter in one motion with a paste carried out a "/" line the paste alone made); mediums 18H1 (a split-key pane that stayed was replaced at the next reload), 18R2 (the scripted send beside the Enter's rule), 18P1 (old: a card's rows of a blankless line, quadratic), 18C1 (a count kept in a tab's record never ended); high by the letter only through a damaged file: 18D1 (a resume that raised on an odd line: nothing started); the rows lens clean; 18A1 seen live not to happen. The tests lens in two halves: 288 single breaks, 65 that no test noticed, 46 of them real gaps | box18, split18, d18, a18, new18 (the split pane by deleting the choice split18 and a18 had mended), tidy18, tests18, testsd18, the main session (18Q1, 18Q2, 18W3 to 18W6, 18S2, 18P1). All fixed; 18A1 declined. Beside it, from Dor: FB7 (the Quote button's background), FB8 (the mod's keys after a change of keys.json: `mod/keymap.js`). All of it is installed (the thirteenth and the fourteenth install) |
| 19 | 2026-11-23 | not clean. Seven lenses ran, over pass 18's fixes (`tools/reviews/pass19.md`): pane, robustness, daemon, agent, protocol, rows, security; thermo, performance, words and tests did not and run in pass 20. 1 high, by FB8's own weight (19H1 = 19R1: the mod's bound keys died at any write of keys.json, a blank or a `touch` too; FB8's fix looked at the app's keys, which read the same after such a write); mediums 19A1 (with two native panes in a tab the keyboard ended in the other pane's box after a reload), 19S1 (the "run unasked" class, narrow: a paste over a selection landed in front of it when Enter came inside the clipboard's read), 19Q1 (Claude Code 2.1.330 keeps a recurring schedule 30 days, the daemon held it 7); medium-low 19D1 (old: a job a "!" line left running counted for nothing); the rest low; the rows lens clean by the pass's bar (one low, 19B1: the card of a skill an MCP server serves) | pane19 (the keyboard with two native panes in a tab: `ownPanes`, one answer to "which pane am I"; 19A1, 19A2, 19A4, 19H2, 19H4), d19 (`mod/bridge.py`: 19D1 to 19D6, 19Q1, 19S5), the main session (19H1, 19H3, 19B1, 19S1 to 19S4). All fixed, every item `[x]`. Beside it: 17A3 closed by a live look (the app's list of agents draws "space · tab" only). Three agents stood still for four and a half hours on a tool call that never answered; nothing lost. Installed with the fifteenth install, on 2026-11-24 (the Mac did not answer from about 15:00 UTC on 2026-11-23 to about 09:00 UTC on 2026-11-24) |
| 20 | 2026-11-23 | not clean. Ten lenses ran, over pass 19's fixes (`tools/reviews/pass20.md`): pane, security, agent, daemon, robustness, words-and-docs, protocol, thermo, performance, rows; the tests lens did not and runs in pass 21. No high. Mediums 20S1 = 20H4 (the "run unasked" class, narrow, seen live: Enter over a selection that is exactly one line break sent or ran the text from before his last edit; a door 19S1's fix left), 20H2 (narrow, older than 19S1: the box put back after an Enter that was not to send cost a touched token its paste), 20D1 (a knock-on of 19D1: an install left a pane whose daemon holds a "!" line's job on the older helper, unsaid), 20B1 (old: a diagram of 3,000 statements on one line laid out inside a frame); the rest low; thermo clean by the pass's bar; 20Q1 corrected a claim pass 19's fix rested on (an answer that names no age lives 7 days in 2.1.330 too, not 30) | the main session (20S1 to 20S4, 20H2, 20H5, 20H6, 20W1 to 20W4, 20C4, 20P2, 20P3, 20B1 to 20B4), d20 (`mod/bridge.py`, and the pane's words for 20D1: 20D1 to 20D3, 20R2, 20Q1, 20S5, 20P4, 20C5's daemon half), a20 (the keyboard with a far machine and with twins, one walk of the document's panes: 20A1, 20A2, 20C2's part for now, 20C5's pane half). All fixed the same evening, or declined with its reason: 20H1 = 20R1 (by the live log: haiku in plan mode is answered by sonnet, and the window is that model's), 20P1, 20C1, 20C3, 20C6, the rest of 20C2 and 20C4. Open and known: 20A3 (low: `LAND_MS`, a full second after the module loaded; the fact that would make it exact is missing). 20W5 to 20W10 (the four root documents) mended in them. One lens stood still for twenty minutes and was caught by the watcher. Installed with the fifteenth install, on 2026-11-24 (the Mac did not answer from about 15:00 UTC on 2026-11-23 to about 09:00 UTC on 2026-11-24) |
| 21 | 2026-11-23 to 24, night | not clean. Every lens ran, over pass 20's fixes (`tools/reviews/pass21.md`): pane, security, daemon, robustness, rows, agent, words-and-docs, tests, thermo, performance, protocol; the tests lens in two halves, with mutants for the first time since pass 18 (the JS half: 77 mutants, 72 killed, 5 lived; the daemon half: 56 mutants, 50 killed, 6 lived; all eleven pinned, one of them a real fault, 21T3). No high. Mediums 21H1 (a pane that started under a held daemon said its line before the log's start, which dropped it), 21B1 = 21S1 (20B1's fix did not hold: a flowchart under every limit of its source made 47,040 edges inside a row's drawing), 21B2 (opened by 20B3's fix: a first end's late message ended a task that ran again), 21A1 = 21R4 (a far machine listed first, its link hanging: a pane of this computer had no keyboard for 20 to 40 s), 21A2 = 21R1 (a core that came back in the fifth second was never asked: the tab's pane made up a new conversation), 21W1 (MORNING told him to install from a folder that may be mid-edit), 21Q1 (an end's line and its message paired by counting them, where Claude Code names the run on both: two rows for one end, a result dropped); the rest low. Seven findings were regressions of pass 20's own fixes, two more of pass 21's own | the main session (21H1 to 21H4, 21B1 to 21B5, 21W1, 21W2, 21W5, 21T1 to 21T3, 21T5 to 21T11, 21C1 to 21C4, 21P1, 21P2, 21Q1 to 21Q3), a21 (`mod/agent.js`, `awaitsOwn`: 21A1 to 21A3), d21 (`mod/bridge.py`, and the held line in the pane: 21R2, 21D1, 21D2, 21S3 = 21W4, 21D3 = 21R3, 21R5, 21W3). All fixed the same night, or left with its reason: 21S4, 20A2's remainder, 21C's and 21Q3's "Left", `jobs_held`'s 400-character cut. Open: nothing of pass 21's own. 21W6 to 21W8 (the root documents) mended in them. Three more agents stood still on a tool call and were caught by the watcher at fifteen minutes. Installed with the fifteenth install, on 2026-11-24 |
| 22 | 2026-11-24, night | not clean, and more than the two passes before it. Every lens ran, over pass 21's fixes (`tools/reviews/pass22.md`), in two waves: protocol, rows, pane, daemon with its robustness, agent with its robustness, security; then thermo, performance, tests in two halves (the JS half: 95 mutants, 45 killed, 50 lived; the daemon half: 39 mutants, 33 killed, 6 lived), words. 3 HIGH, the first since pass 19, all in old diagram code no pass had walked: a row's drawing that never returns on three lines of an answer (22S1: the tick loops of a gantt and of an xy chart had no end of their own; 22P1: 22S1's fix asked only whether the first mark moves; 22P2: a sequence message's pattern let four of its parts take the same blanks). Mediums 22H1 (the held line dropped where the log comes in pieces), 22Q1 = 22B5 (a run learned only from the system's lines: a conversation read back showed one run's status over another's report), 22B1 (a word of a task that goes on taken for its end), 22T1 (the xy half of 22S1 not pinned), 22W1 (MORNING lacked 22S1 and 22B1); the rest low; the agent lens clean | the main session (22H1 to 22H4, 22Q1 to 22Q3, 22B1 to 22B5, 22S1 to 22S5, 22W1, 22W2, 22W5 to 22W9, 22C1 to 22C3, 22T1 to 22T10, 22P1 to 22P4), d22 (`mod/bridge.py`: 22D1 to 22D3). All fixed the same night, or declined with its reason: 22A1, 22W8's fence, 22C's "Left". Declared: 22C3 (a task's runs are told by their names; the store's count rules are deleted). 22W3 and 22W4 (PLAN, FEATURES) mended in them by docs23. Closed at about 02:00 UTC. Installed with the fifteenth install, on 2026-11-24 |
| 23 | 2026-11-24 | not clean. A new method (`tools/reviews/pass23.md`): the ground, not the diff: each lens walks its class of fault over the whole of its files first. Eleven lens reports in two waves: never-ends, throws, rows, pane by a random walk, security, protocol; then daemon, tests in two halves (the daemon half: 273 mutants, 223 killed, 6 killed by a hang, 44 lived; the JS half: 239 mutants, 166 killed, 73 lived), thermo, words. 3 at the weight of a high: 23P1 (one long coloured line cost more kit calls than a frame gets, and the app said "This view could not be re-rendered" over the pane), 23T1 (the "run unasked" class, old code: Enter took the "/" list's pick where no list was drawn: "/cl " with a blank ran /clear, "/e " stopped the conversation), 23R1 (high by the definition, narrow: a server's form of thousands of fields stopped the pane's drawing while its card was open). Mediums, a dozen by the ledger's count: 23B1 (an agent's `api_retry` on the working line), 23R2 (no boundary around what is not a row; no reachable state on 2.1.330), 23H8 (an undo folded as a new paste) and 23H10 (the "run unasked" class, narrow), both found by the box's fixer, 23C1 (a needed list behind a 200-choice list of a server's form drew no choice, and its Send could never go), 23T2 (his own typed lines folded into a token by an undo), 23T20 (a "!" line's job that ignores TERM ran on unsaid), 23W1 (a line that told him to press Enter where that Enter ran a command); low to medium 23H1, 23H2, 23Q1; the rest low | the main session (23S1 = 23B3, 23S2, 23B1, 23B2, 23Q1, 23W4 to 23W6, 23W8's part in the box, what box23b left open), card23 (23R1 to 23R5), draw23 (23P1 to 23P4), box23 (23H1 to 23H10, and the lens' random walk as a test: `test/box23-walk.test.mjs`), d23 (23D1 to 23D3, 23T20 to 23T26), c23 (23C1, 23C6, 23C7), w23 (23C7's faults, 23W2, 23W3, 23W7, 23W8, 23T5, 23T6), box23b (23T1 to 23T4, 23C2, 23C4, 23C5, 23W1). All fixed the same night and morning, every item `[x]`, or declined: 23B4, 23C3 (the box's one-sentence rule is not to be built). Declared: 23C1's cost (a single list of 201 choices can only be declined), 23T1's ("/mo " and Enter no longer completes; Tab does). Left on purpose: 23C7 (c). Closed at about 06:20 UTC. Installed with the fifteenth install, on 2026-11-24 |
| 24 | 2026-11-24 | not clean, from about 06:30 to about 12:10 UTC, in two waves and twelve lens runs; NO high. The ground again, and a walk with an oracle wherever a lens has a state machine (`tools/reviews/pass24.md`). Its first work: the fixes pass 23 made after a lens had reported, which no reviewer saw. The first wave, eight lenses (security, rows, daemon, robustness, performance, pane, agent, protocol), reported between 06:36 and 06:50 UTC: no high. Seven at the weight of a medium by the lenses' marks: 24S1 (a card cut a file tool's path in its heading and still took a yes), 24S2 (a server's form headed by the server's own name for itself, its message as markdown), 24Q1 (a form's multi-select field drew a text field and sent a string for an array), 24P1 (lists with no cap by count: the checklist over the box, a review's findings), 24R1 (a read cut short taken whole; reach unverified), 24A2 and 24A40 (two or three stand-ins for one pane; `pane.focus` asked at every frame: both rest on an app timing no live fact holds). The rest low (24P2 low to medium). From where the session ran, below a pane's daemon: 24D3 (medium: an orphan the daemon was handed stood dead and uncollected for one to two seconds), 24T30, 24R5. The second wave, four lenses over the first wave's fixes and the two things built in the middle of the pass (thermo, the tests lens in two halves, words): four mediums: 24C1 = 24T1 (two ways to know that the terminal's Claude Code ended: his clipboard written over two minutes after he quit it), 24C2 (two tables of the terminal's commands answered one Enter), 24T20 (no test named `DROP_ENV`), 24T21 (the daemon walk's oracle took the daemon's word for a job that lived); and the gaps 24T2, 24T6. The rest low: 24C3, 24C4, 24T3 to 24T5, 24T22 to 24T31, 24W1 to 24W10. Found by the fixers on the way: 24A45, 24A46 (lows in `newpane.js`), X09 (a landed paste's cut) | first wave: rows24 (24P1 to 24P3, 24B1, 24B2, the store's walk), r24 (24R1 for live reads, 24R2 to 24R4, the link's walk), d24 (24D1, 24D2, the daemon's walk), cards24 (24S1 to 24S4, 24Q1, 24Q2, 24Q3's pane half, the cards' walk), box24 (24H1 to 24H3, the stand-in's undo, the oracle), a24 (24A1, 24A2, 24A20 to 24A22, 24A40 to 24A43, the agent files' walks), d24b (24D3, 24T30, 24R1b, 24Q3b, 24R5). All of the first wave is fixed and merged. Beside it, from Dor: FB11 (tool calls folded: fold24), FB9 (Claude Code's own commands, the terminal fallback: term24, seen live, mended by the main session at aeffb4a), FB10 (the agents' half). Second wave: fold24b (24C3, 24C4, 24W5, the fold's walk), term24b (24Q4, 24H4, FB10's pane half, 24C1 = 24T1, 24C2, 24T2, 24W1 to 24W4, 24W6, 24W9), a24b (24A44: the stand-in app, not the product; 24A45, 24A46), t24 (24T4 to 24T6, the rows' and cards' walks with a person's oracle, 24W10), d24c (24T20 to 24T31). All fixed and merged the same day. Closed at about 12:10 UTC. Open lows, carried to pass 25: 24H5, 24H6, 24C3b, 24A47, 24D4, 24B3, 24S5, the rest of 24T3, and what each "Left by" lists (24W7, 24W8: the root documents, mended in them by docs25). Installed with the fifteenth install (2026-11-24 12:10 UTC, commit 3348834) |
| 25 | 2026-11-24 | not clean, from about 12:10 to about 19:45 UTC, in two waves and twelve lens runs; NO high (`tools/reviews/pass25.md`). The ground and the walk as before, and four rules pass 24 taught: the stand-in is a claim about the app; an oracle that takes the code's word finds nothing; two deciders for one thing; a fix made while another fixer changed the same file was merged by lines (`mod/builtins.js`, `mod/composer.js`, `mod/bridge.py` are read whole). Its first work: the second wave's fixes of pass 24, which no reviewer saw. The first wave, eight lenses at 75c5edb (security, rows, daemon, robustness, performance, pane, agent, protocol): none clean, NO high. Seven mediums by the lenses' marks: 25S1 (a folded run's line summed an MCP tool with the built-in of its name), 25B1 (a click on the line of a long run lost the line), 25R1 (a second Enter during the stop opened a second terminal), 25R2 = 25H2 (a terminal that ended at once or was never listed left the pane "in a terminal" for good), 25H1 (a refused line came back without its pastes), 25A1 (narrow: `terminal.open` splits the focused pane, whichever that is when the stop ends), 25P1 (low to medium: every frame asked every row behind a run's line). The rest low: 25S2 to 25S5, 25B2, 25B3, 25D1, 25D2, 25R3, 25H3, 25A2 to 25A7, 25Q1 to 25Q4. Found by a fixer's walk: 25Q5. The second wave, three lens runs at 512b6ee (thermo, the tests lens in two halves) and words at 9bf462d: one medium, 25C1 (the pager turned by rows, the frame drew children: dead "Show earlier" clicks past a folded run); 25C2 (low to medium: 25H1 again, through the `/terminal LINE` door) and 25W1 (low to medium: "a model says" over Claude Code's own sentence); the gaps 25T1 and 25T2 (medium as gaps); the rest low: 25C3 to 25C5, 25T3 to 25T8, 25T20 to 25T28, 25W2 to 25W7 | first wave: fold25 (25S1, 25S2, 25P1, 25B1, 25B3, 24C3b), c25 (25S3 + 25Q4, 25B2, 24S5, 24B3), a25 (25A3, 25A4, 25A5, 25A7, 24A47's reachable form; 25A6 decided, not built), d25 (25D2, 25H3, 24D4, 24H6), scan25 (25D1, 25Q1 to 25Q3, the walk of the list against Enter), term25 (25R1, 25R2 = 25H2, 25R3, 25S4, 25S5, 25H1, 25A1, 25A2, 24H5: `HandOver`, the hand-over's walk), and the main session at the merges (c2e9892). All merged: no conflict by lines, one by meaning (a hand-over is its slot's, and tests reuse a slot). Whole runs at c2e9892: node 5,606 (5,604 pass, 0 fail, 2 todo), python 1,661, lint 0. Installed with the sixteenth install (2026-11-24 14:44 UTC, commit c2e9892). Second wave: fold25b (25C1, 25C5, 25T1: a page is forty of a frame's children; `Children`), term25b (25C2 to 25C4, 25Q5, 25R4, 25T3, 25T4, 25T7, 25T8: both doors through `toTerminal`; the stand-in daemon made truthful), t25 (25T2, 25T6: `test/stubs/ends.mjs`; no file of `mod/`), d25b (25T20 to 25T28, 25D3), w25 (25W1 to 25W3, 25W6, 25W7, and what the four left); 25W4 and 25W5 were the root documents' own, mended in them by docs25c. Eleven fixers of the code in all. All merged (d5d02ae): one conflict by lines, in a test. Whole runs: node 5,787 (5,785 pass, 0 fail, 2 todo), python 1,717, lint 0. Closed at about 19:45 UTC (b24d673). Open lows, carried to pass 26: 25A6, `/update`'s row behind 2.1.331's gate, what is to judge, each "Left by" section's list, Herdr 0.1.18 not looked at. The second wave's fixes WAIT for the seventeenth install: the Mac stopped answering at about 19:40 UTC |
| 26 | 2026-11-24 to 25 | not closed: the first wave done, the second running (`tools/reviews/pass26.md`). The ground and the walk as before, pass 24's two rules, pass 25's four, and four that pass 25 taught: every door (a fix is run through every way into its state); one unit (two parts that hand each other a number mean the same thing by it); the stand-in daemon is a claim too (held against `bridge.py`, `tail.py`, `send.py` and the recorded logs); a sentence says what the pane knows, no more. Its first work: the fixes of pass 25's second wave and w25's, which no reviewer saw. `mod/builtins.js`, `commands.js`, `composer.js`, `transcript.js`, `scroll.js`, `askwords.js` are read whole. The first wave, eight lenses at b24d673 (in the ledger at 20:20 UTC on 2026-11-24): none clean, NO high. Nine mediums, all in the window of the conversation, the hand-over to a terminal and the box. By lens: security 5 lows (26S1 to 26S5); rows 2 mediums (26B1: "Show earlier" dead for good at exactly 79 children, w25's regression; 26B2: the page drops its first row at each streamed answer under a reader, came with fold25b) and 3 lows (26B3 to 26B5); daemon 4 lows (26D1 to 26D4) and three nits of `tools/test.sh`; robustness 3 mediums (26R1 a second Enter after a refused stop, 26R2 a stop whose answer was lost, 26R3 the way back tried once: each "in a terminal" for good with none opened), 26R4 (low to medium: the hand-over is one pane's memory), 26R5 (low); performance 2 lows (26P1, 26P2); pane 4 mediums (26H1 a find says 1 of 1 and draws no hit; 26H2 Ctrl+O takes the row read off the page; 26H3 the box's Enter answers a card in its first 600 ms; 26H4 the login refusal clears the box), 26H5 (low to medium: "/res" + Enter runs /clear by "reset"), 7 lows (26H6 to 26H12); agent 1 low (26A1), a gap (26A2), 25A6's second door (26A3); protocol 3 lows (26Q1 to 26Q3). Found by a fixer's fresh walks: 26A4 to 26A6. Found by the suite's fresh-seed walk after the merges: 26A7. The second wave (thermo, the tests lens twice, then words): running, by the main session's word; nothing in the ledger yet | first wave, six fixers, each the ONE owner of its ground, the walk first, then the design, then the fixes: scroll26 (26B1 to 26B5, 26H1, 26H2, 26H9, 26P1: the window by one design, written at the head of `mod/scroll.js`; `test/scroll26-walk`), term26 (26R1 to 26R5, 26S4, 26H3, 26H4, 26H11, 26H12, 26Q1: the hand-over by the fact, not the memory, written at the head of the hand-over's part of `mod/builtins.js`; `test/term26-*`), list26 (26H5 to 26H8; `test/list26-*`), rows26 (26S1, 26S2, 26S3, 26S5, 26Q3, 26H10, 26P2; `test/rows26-*`), d26 (26D1 to 26D4, 26Q2, `tools/test.sh`, the python suite 584 to 434 s; `test_d26_*`), a26 (25A6 BUILT, 26A1 to 26A6; `test/a26-*`). All merged at 00:21 UTC on 2026-11-25 (57e91c9 to 0c31cc7): no conflict by lines, one by meaning (the list's oracle and the mark "terminal?"). Whole runs: node 6,020 (6,020 pass, 0 fail, 0 todo), python 1,764 OK in 431 s, lint 0: the first with nothing red and nothing put off. Seen live: the list for "/res" and "/up", one agent in a hand-over, a reload while a terminal has the conversation. Open: 26A7, and each "Left by" section's list ("Where the loop stands"). All of it WAITS for the seventeenth install with pass 25's second wave: the Mac had not answered at 00:40 UTC on 2026-11-25 |

Highs per pass from the fifth on: 8, 5, 5, 2 (+1 structural), 2 (+2), 3 (+1), 1, 2, 4,
5, 0, 1, 2, 1, 1, 0, 0, 3, 2 (+1 by the letter), 0, 0 (pass 18: 18S1; 18D1 and 18P1 are high
by the letter in a state only a damaged file or a megabyte line with no blank makes;
pass 19: 19H1; passes 20 and 21: none; pass 22: 22S1, 22P1, 22P2, all old diagram code;
pass 23: 23P1 and 23T1, and 23R1 high by the letter with a narrow reach: the ledger's
close counts the three "at the weight of a high"; pass 24: none, in either wave's
reports and in what running below a pane showed; pass 25: none in either wave).

Open items of a pass, here for pass 24 (the number behind `{0,2}` is the pass; an item's
line begins `[ ] 9S1` in the ledger's first passes and `- [ ] **23D1` in the later ones,
and this fits both):

```bash
grep -nE '^(- )?\[[ ~]\] \*{0,2}24[A-Z]' tools/reviews/findings.md
```

At b24d673 it prints two lines for pass 24, both low: 24T3 (its parts (a), (b) and (e)
are done; (c) and (d) are unseen) and 24A47 (as a24b wrote it: no hand reaches it;
its reachable form is mended by a25). The seven it printed besides at 75c5edb are
ticked: 24W7 and 24W8 by docs25, 24H5, 24C3b, 24D4, 24H6, 24B3 and 24S5 by pass
25's fixers. With 25 for the 24 it prints three lines: 25A6 (open); "25T27, 25T28"
(its box in the lens section is unticked, and the line "done by the four" under
25W ticks them: d25b killed or explained every one); 25W5 (mended in MORNING.md
by docs25c, which may not write the ledger). The boxes of 25Q5, 25R4 and 25D3 in
"Pass 25's first wave merged" and 25Q5's under scan25's section are still `[ ]`
though all three are done by the second wave's fixers (the same line under 25W;
`grep -n '\[ \] \*\*25' tools/reviews/findings.md` prints eight lines: 25Q5
twice, 25R4, 25D3, 25A6 twice, and the two above). Every other item of pass 25's
lens sections is `[x]`. Dor's asks stand outside this pattern, as `FB…`: FB11 is
`[x]`; FB9 is `[x]` in "Live looks after term24" and still `[ ]` in its earlier entry
"to build"; FB10 and "FB10, the pane's half" are still `[ ]` in the ledger though the
pane's half is built (term24b's section, item 3; `askwords.js` `whyLines`). With 23 for the 24 it prints nothing
(every item is `[x]`, or `[-]` for the two that are declined, 23B4 and 23C3); with 22
it prints one line (22W8: fixed, and marked `[~]` for the half that was
declined), with 21 nothing, and with 20 two (20A3, open; 20C2, done in part).

Open on purpose and low, as pass 24's reviewers are
told (`tools/reviews/pass24.md`): 18A1 (seen live not to happen on 0.1.17), 17A3 (closed by a live look: the app's
list draws "space · tab" only), 15P2, 15Q2
(the session's call), 16B5, 14P3, 14A2, 14H5's bound and
chord, 13C4, 13H6, 12H1b, 11P6, 10H3, 10P3, 11H9's `shellLine`, 11R3 / 11C4's shared
draft, 11C8's write order, Esc held, 14B1's same-length files behind the log's cut, and
what each "Left by" section of passes 16 to 23 lists as seen and not fixed. Since pass
20 also: 20A3 (open, its fact missing) and 20P1, 20C1, 20C3, 20C6 (declined). Since
pass 21 also: 21S4 (after a refusal the box may read `!echo [Pasted text #1 +30
lines]`, and the second Enter runs all of it: the token says what it holds), 20A2's
remainder (two panes on ONE slot with `/agent off`: the mod never makes that), 21C's
"Left" and 21Q3's "Left" (`ref/protocol/` predates 2.1.330). Since pass 22 also: 22A1
(two far machines, a pane on one and the other listed ahead and hanging: 20 s without
a name after a save; a trade), 22W8's fence, 22C's "Left" (`noteOf` on the record, one
helper for the run checks, `flowchart` asked three times, the task-ends rule as pure
functions), the 44 cells of 22S's table (his own Enter on his own whole line, the
paste behind it), and what is DECLARED: 22C3 (where no run is named a message is the
task's one end; an order of several unnamed runs is on no wire this pane meets). Since
pass 23 also: 23B4 (a pane opened in mid-turn counts "↓ N tokens" from the message
being written alone, until the turn's end), 23C3 (the box's one-sentence rule is not to
be built), 23C7 (c) (the no-budget tolerance in the row's drawing, kept as `?.` for
seventy test draws), and what is DECLARED: a form any part of which the card does not
draw can only be declined, a single list of 201 choices too (23C1); "/cl " and Enter
goes to Claude Code as the words it is, and "/mo " and Enter no longer completes (23T1).
Since pass 24 also, what is DECLARED or chosen, each for Dor to turn: an agent's steps
are not folded (fold24: one condition in `toolRow`, and the pins of the rows' budget
turn with it); `/tools` holds for the pane until it is closed and is kept nowhere; the
terminal fallback is refused while Claude works, and a line that cannot be typed is
put on his clipboard unasked (term24's "Choices to judge"); a server's message cut at
forty lines leaves the form answerable (cards24); a file tool's path over 4,096
characters can only be denied (24S1). And NOT taken without his word: naming the pane
to Claude Code as the VS Code host, so that terminal-only commands start inside it
(FB9: it would misreport the client). Since pass 24's second wave also, as pass 25's
reviewers are told (`tools/reviews/pass25.md`: low, not to be reported again without
a new argument): 24H5, 24H6, 24C3b, 24A47, 24D4, 24B3, 24S5; a name with ":" or "_"
(`/ship:steward`) cannot be typed by `hc keys`, and no other way to put such a line
into a prompt is built (`hc send` presses Enter); whether steps ever arrive under a
call that is no agent's; and what is DECLARED or chosen there: a call with steps is
not one of the three rows a run folds from (fold24b); in bypass mode the card's
first line of why begins "Asked in bypass mode too" (term24b, beyond its brief: one
line of `whyLines` if unwanted); a send nobody pressed for goes to Claude Code as
typed for the terminal's names too, and once the program's list is read a name of
the old table that the program does not have goes to Claude Code (24C2's one
decider); a program with no command table is asked three times a pane's life
instead of once (d24c). MORNING.md, "Questions kept for you", has the five of
2026-11-24 that are asked of him. Since pass 25's first wave: of that list 24H5,
24H6, 24C3b, 24D4, 24B3 and 24S5 are fixed, and 24A47 in the form a person
reaches; the card's "why" is c25's design ("Asked in bypass mode too." is a line by
itself, each other line the pane's own or a quoted one). Open and low: 25A6, 25Q5,
25R4, 25D3. DECLARED or chosen, each for Dor to turn (questions 6 to 10 there): the
bypass card's five lines; a hook's source `settings` read as "a settings file"; the
type `rule` with no rule named says where the rule stands; a command's login is the
program's own word (`availability`), so `/passes`, `/privacy-settings`,
`/remote-control`, `/rc` open on every login and a login by a token of the
environment is not "none of claude.ai's"; "a terminal has the conversation" has one
rule for the door, the typing and the way back, at the price of up to two seconds of
"…is in one already" after the terminal's Claude Code ended; a plain line he typed
over is not written over by a line that comes back (the reason stands a minute).
Left on purpose: the `refused` lines of `newpane.js` nothing reaches (until a look
says whether a mod's `run` can throw). Since pass 25's second wave and w25, as pass
26's reviewers are told (`tools/reviews/pass26.md`: low, not to be reported again
without a new argument): 25Q5, 25R4 and 25D3 are fixed. Open and low: 25A6, 25W5
(mended in MORNING.md: its questions are now 6 to 8 there, the hook's is gone and
the one of `/passes` and its kind stands under "What is next"), `/update`'s row
where the program hides `restart` behind a gate, the "to judge" list, Herdr 0.1.18
not yet looked at, and what each "Left by" section of pass 25 lists as open, left
or not verified. DECLARED or chosen by the second wave's fixers and w25: a run
folds from three rows done with, two of them calls that ended well (`FOLD_FROM`,
`CALLS_FROM`: one call is never a line); the pager's two lines count LINES, grouped
(a frame cut short says no number); a page is forty of a frame's children; the app
has twenty seconds to list a terminal where a line waits to be typed and five
where waiting loses something (`LISTED_MS`, `SOON_MS`: both guesses); a start the
daemon refused is asked again six times, ten seconds apart, and no oftener
(`RETAKES`, `RETAKE_MS`); the "/" list picks no row where the word typed is the
whole name of another command (`namesOther`: against "Enter takes no pick" as a
condition in Enter); a message refused with GOING comes back ABOVE a line the door
put back, both kept; pictures by a reader of the session's file and `trusted.json`
MAY be written behind the last word (d25b says why); `/add-dir` and `stop
--handoff` behind the last word are answered GOING, not by the `STARTING` door.

Of pass 24's second wave, in short (the ledger's "Left by fold24b", "Left by term24b",
"Left by a24b", "Left by t24", "Left by d24c"):

- The fold (fold24b). 24C3b, open. The walk draws no agent's row, no workflow, no
  card over the box, no find, no pager click; its rows through the store end well
  or fail. The steps of a call that is no agent's are drawn by nothing (`rowparts.js`
  makes a `steps` part only for Task and Agent): two ways out, not chosen blind
  (draw them as an agent's, or give such a call no special standing). A run of
  exactly three of which one gets steps shows its three rows again until the next
  call ends.
- The terminal fallback (term24b). 24H6, open (it needs `bridge.py`: the mode in the
  `reset` line; the status sheet's "Mode" row and the debug file are empty for that
  second too). Not verified: that `hc exec` gives a process the same environment a
  terminal gets; BSD `env` with `-u` before `K=V` (GNU's ran). `Object.hasOwn(SCOPES,
  s.destination)` takes a list of one text for that text ("Always allow" for a
  suggestion whose `destination` is `["userSettings"]` is said "everywhere" and
  sent as it stands): seen, not changed. Mutant B14 never met; P11's dead line went
  with t24.
- The agent (a24b). 24A47, open, with no small fix (no copy can tell a first key's
  copy from one made anew). Two keys of one millisecond say the same word, and the
  mark "placed" of one marks both: not run. The stand-in app's excuse for a pane HE
  closed has no bound in time; `a24-newwalk`'s other excuses are still by scenario,
  not by event. Not certain: whether an act of HIS can land before a command the
  mod asked earlier, and how long `pane.focus` takes. Three mutants live, each
  with its reason (A02, A04, A09).
- The box, the link, the cards (t24). 24B3 and 24S5, open. Eleven mutants live, each
  equal or unreachable by its reason in the section's table (K25, K32, K33, X01,
  X10, R15, R17, R21, R23, S03, S08; `!this.closed` in `transport.js` is a second
  lock). The box's walk makes no undo of a landed paste. The lens' other walk
  plants (WK02, WK10, WX03, WX05, WX08, WR02, WR12, WR22) still live against their
  walks; each is killed by a table test.
- The daemon and the scan (d24c). 24D4, open. `HC_TERMINAL…` and `HC_SCOPE` are
  still in the asked shell's start (herdr-core's own) and taken out of the answer
  as before. W5 (a Claude Code given up on is still listened to) is found by no
  random seed, only by two walks made by hand. Three mutants live, doubled or equal
  (B06, B07, B26). A link to a file at `builtins.json` is still read. Not verified:
  macOS (a FIFO with `O_NONBLOCK`, `sh -l` and `~/.profile` there); the pane's
  three askings in the app.

Of pass 24's first wave, in short (the ledger's "Left by rows24", "Left by r24", "Left
by d24", "Left by cards24", "Left by box24", "Left by fold24", "Left by a24", "Left by
term24", "Left by d24b"):

- Rows (rows24, fold24). A field of the wire that is no call's can still say "[object
  Object]" (a piece of an answer whose `text` is a record; a task line's
  `description`). An AGENT's TodoWrite replaces the conversation's checklist. Live,
  Claude Code sends a command's error with no tag: such a line cannot be told from
  what the command printed and is markup still. A permission CARD of a Write of
  50,000 lines still makes every line (`diffLines`). The files of one message and
  the questions of an AskUserQuestion row have no cap by count; paged pictures have
  no box to a page; `screens.js` `todoRows` draws `state.todos` too, not walked. A
  run of 5,000 calls is read whole at each call that joins it (0.65 ms). A frame's
  limit may end inside a folded run with many rows in sight.
- The link (r24, d24b). A reader without `n` (the one that is installed, until the
  next install): a log's start or a piece of the past cut on a line's end is still
  taken. The helper's other commands (`sessions`, `files`, `stats`, …) are held to "a
  record", not to a shape each. `states.js` `awaySays` ends "/status lists the
  fault." whether or not the fault was kept. A message the pane said "may have run"
  is restored to the box by a reload with no word of that any more. That the app's
  `exec` hands `stdout` byte for byte is assumed, not seen. Not walked: a reload
  around a card's answer and around a "!" line. A pane that sleeps in view over a
  slot with no daemon makes one short read more at each look (two a minute).
- The daemon (d24, d24b). A Claude Code that outlives every signal is written off
  with no `exit`. A reader that stands in one line for longer than `GIVEN_UP_S` and
  comes back writes that line behind `exit`. That anything holds or feeds that pipe
  in a real Claude Code is not verified. macOS hands nothing over. The SIGCHLD
  handler was not seen in a live daemon. The button's "N characters are not shown"
  counts the log's copy of a rule, not the rule.
- Cards (cards24). Bash's `description` is cut at 200 characters on its line with no
  count (Claude's words about the call; nothing runs by them). A tool's NAME over 300
  characters is cut in the heading and can be allowed. A needed multi-select with
  `minItems: 0` cannot be answered "none". No key picks a form's choice. A long
  default scrolls out of a one-line field's sight. Nothing of the pass's cards was
  seen drawn.
- The box (box24). An arrival that leaves exactly its own text selected is his undo
  by `cameSelected`'s rule (the two cannot be told apart); two cuts back with more
  than one shared letter is folded still. Where a card is gone, `asks.js` `wordsBack`
  says its own line right after `giveBack` and 24H3's line is replaced. Not seen in
  the app: whether the field says "change" for a letter typed over the same letter,
  whether a paste is a step of the field's undo, a dropped text, a redo. A ring of
  texts would end `cameSelected`'s guessing.
- The agent (a24), each excused by name in a walk's head (`known`): the room of a
  pane goes to a later key's pane where that stands between it and the pane in its
  place; the other tab shown and the mod loaded anew twice: 2.3 s blank by the
  stub's count; a pane with no copy in a stand-in's place waits for its tab;
  `settle`'s older write under a document that changes at every write is tried four
  times every eleven seconds for good; the stub is not the app in two places the
  walks lean on (which terminal a label's fifo feeds, which pane a split is made
  off). 24A44 is closed since (the stand-in app, not the product: below).
- The terminal fallback (term24, the live look). What herdr-core cannot type (`: _ +
  # " ! ( ) < > ? @ { | } ~ $ % & * ^`, a letter of another script): the line is
  opened and not typed. Seventeen commands whose name is a constant defined
  elsewhere are not named by the scan; `/loop` is named by its alias. (The login
  refusals are asked before the fallback since 24C2: `needsLogin`.) A pane that never
  saw the terminal (the app started again after it ended) waits as before. That the
  daemon's start reads what was said in the terminal is by the code
  (`replay_history`), not seen. 24Q4 and 24H4 are closed since (term24b).

Of pass 23's, in short (the ledger's "Left by card23", "Left by draw23", "Left by
box23", "Left by d23", "Left by c23", "Left by w23", "Left by box23b", and "Live looks
after box23b, and what they closed"):

- The box (box23, box23b). A text put in by ONE step over a selection that begins as
  it does (dictation, a text replacement) is read as words put in behind it. A key
  that wrote what stood there, and its undo: the text is the same three times and the
  paste goes in before the blank. The memory holds sixty-four texts (thirty-two edits
  back and the way forward again). The one rule box23 proposed for a pass of its own
  (item 9: a paste lands by the box of its key and the box now, not by the way
  between) was built by the thermo lens and is NOT to be built (23C3). Eleven patches
  of the box are held by hand-written tests alone and not by the walk, and no act of
  the walk makes the undo of a landed paste, a redo, a long text through the field, an
  "@" list, the search, a quote or a message the log gives back: the walk's head says
  so (23C4). `input.js` `messageOnEnter` has no caller in `mod/` any more. `picked`
  keeps one check that no test holds. What box23b left open (an undo from further
  back folded his lines) is closed by `cameSelected`; that rule rests on a paste
  leaving a bare cursor, which was not seen (no paste was made in the test app).
- Cards and parts (card23, c23, w23). The box's controls have no boundary of their
  own (a box that throws is its field alone); a card made of a `control_request` with
  no `request_id` draws and nothing can answer it by an id; a list of more than 200
  choices can only be declined (the way back for long lists would be a field to type
  the choice into, checked against the list); a default that is none of the listed
  choices is dropped without a word in a form that is answered here; a reader that
  answers `rewound` every time goes round with no pause. The pane's faults: the count
  of a part is frames, not events, and the open sheet is not drawn again for a new
  fault. A conversation that is not read for a fault of the pane's own still has
  "offline" beside the header's dot and in `/status`' "Link" (`STANDS`, five readers).
  Not verified: what a real Claude Code 2.1.330 in the terminal does with the form's
  interrupted call after /terminal. The tasks screen tells `todoText`'s rule once more
  (`screens.js`), and the open checklist over the box draws each line's `content`
  where the row draws `todoText`.
- Drawing (draw23). Thirty blocks of one answer each paged by hand are 28,091 kit
  calls ("Fold it" is the way back); a line of 8 KB costs the colourer 13 to 20 ms
  once per row; to-do lists, findings and questions draw every item, with no cap by
  count (not walked).
- The daemon (d23). A "!" line whose start hangs (the folder of a mount that is gone)
  holds `shell_starts`: other lines' starts wait behind it, and the end lists without
  it after its second. A line whose thread comes to its look after the daemon's last
  word says nothing. `end_unsaid` does not cover one message that takes the reader
  longer than `LAST_WORDS_S` by itself; that anything in a real Claude Code 2.1.330
  holds that pipe is not verified. Inside a line that IS a stream piece the event's
  kind is still asked anywhere in it. A job that outlives SIGKILL is counted
  (`shells: 1` beside `shells_ended`) and has no row. `left_runs` still counts a group
  whose members have all ended and that nobody collected while something outside the
  group holds the line's output (`!setsid server & make`).

Of pass 22's, in short (the ledger's "Left by d22" and the lenses' "Not got to"):

- The daemon (d22). With the row's end always written, the row behind it is too
  ("`!make` ran, but Claude was not told: Claude Code is not running"), also at /exit:
  true, and kept (22T8). 22D3's premise is not checked: on Linux a group whose only
  member has ended and is not collected takes the signal; of macOS it is the lens'
  memory. `left_runs` still reads EPERM as "there".
- Not got to by the lenses: Esc, a switch of conversation and a card during a read
  together with edits; the kit's real undo; whether a workflow's task id starts again;
  a diff with hunk headers of 1e9 (pass 23's lens did not get to it either); whether
  /exit ends a schedule that Claude Code
  keeps on disk (the held line's third sentence says it does).

Of pass 20's, in short:

- 20A3, open (a20): a pane is asked for only by a document that was asked for a full
  second after the module loaded (`mod/newpane.js` `LAND_MS`), where the lens named a
  fact in its place: a key's pane is not in `panes()` while its `init` runs, a pane
  from before the load is listed at every `init`. The second half was seen only for
  panes older than the 65 to 85 ms the app takes to list a pane. MISSING: whether a
  pane made less than 85 ms before a hot reload is in `panes()` when its new copy's
  `init` runs (and whether a `pane.split` the old module asked for in its last
  milliseconds is still carried out). If it is not, the rule would take it for a pane
  of this module's life and ask at once: one key, two conversations (19H2 again).
  Until that is seen the second stays: it costs a blank pane for up to a second where
  a split key is pressed within a second of a save. (a20's step 9 would decide it.)
- Declined, each a change of its own and not one beside a pass's fixes:
  - 20P1 (low): `mod/markdown.js` `segments` cuts the answer being written up whole at
    every frame; it grows with the ONE answer (300 KB: up to 9.75 ms, worst 41; a
    usual 10 to 30 KB answer: 0.4 to 1.4 ms). The tried fix keeps a state per
    streaming row and has a trap the lens itself met (a fence line that stops being
    one). Taken up again if a frame is seen to drag while an answer streams.
  - 20C1: Enter's break is taken out in two ways (`unbroken`, `submitText`). Every
    Enter through `unbroken` ran as a mutant with two real reds.
  - 20C3: `mod/keymap.js` has two mechanisms and four timing numbers for one fact; its
    two narrow holes are fixed (20H5, 20H6). The smaller true thing (keys.json's
    mtime) needs `fs.stat` in the kit's runtime and a live look: after a clean pass.
  - 20C6: the card's chain of nine arms beside `DRAWN`: a table when the next arm
    comes.
  - The rest of 20C2 (one reader per machine for "which pane am I": pane19's 82 cells
    are the net) and of 20C4 (one predicate per paste; `were` and `spans` as one
    memory): not now.
- The keyboard (a20). A pane JUST MADE whose first read comes before its block is in
  its document still goes on to Claude's machine: with that link hanging, 20 s (in
  the model, a document 40 ms or more behind the pane's making; 14 ms was seen live).
  With `/agent off` nothing reads the document a second time, so a second pane given
  a slot another pane has keeps the other's name, and a press does not mend it. With
  the Agent on, the first pane's sure name is lost at its Agent's next look once a
  pane like it is in the document: it goes by its Agent's pane from then on. After a
  "no" from herdr-core a pane begins up to 250 ms later than it did.
- The daemon (d20). A schedule for one time is held until its `nextFireAt`, whatever
  that is. (Mended since, and no longer open: the pane's clock asked `ensure --replace`
  up to every 15 minutes over a daemon that holds a job: once a minute since 21R5,
  through a turn too since 22D2; `store.js` drew the `left` job row as an error: a
  warning since 22W8, the `orphaned` and `stayed` rows are errors still; a running
  "!" line whose shell leaves at SIGTERM and whose children do not was not made to
  end: found again by pass 23 as 23T20, fixed by d23 and seen live.) `maxAgeMs: null`
  is named and no age: 30 days. The pane says
  "the "!" command that still runs" and does not name the line, which `meta.jobs`
  has.
- The box (20S, 20P2). "/m" typed and "ode bypass" pasted with Enter in one motion
  goes, as pass 18 left "/mode " + "bypass". A line break in a paste behind a shell
  line runs the second line. `mentionAt`'s pattern runs over the text before the
  cursor at every key.
- Seen by the rows lens, no reach (Claude Code's own integers as null): "for 0ms", a
  patch's line "0", "0 minutes", a goal's notice dropped. (Mended in pass 21, and no
  longer open: a "!" command with a line break made its "left running" note draw as
  markdown; the row names the line on one line now, 21S3.)

Of pass 19's, in short:

- The keys (19H1): a keymap the app builds anew with no write of keys.json at all is
  not covered (none is known).
- The keyboard with two native panes in a tab (pane19): two panes opened alike (two
  with one slot, two without props in a tab) get the keyboard after a save only once
  an Agent holds one of them (some seconds), or by a press with the Agent off: before,
  the last copy to start took it 80 ms on. A copy opened with a slot whose document
  cannot be read at its start, and that does not know its tab, gets the keyboard when
  it learns the tab (one to two and a half seconds; it was 80 ms). Letters typed in the
  first moments of a split go nowhere (seen live). A recording without a slot beside
  the tab's pane is still one of "the tab's own": neither is sure of its pane then.
- A pane by a split key (pane19): a key within a second of a save waits the second
  out (20A3, above: still open); a document more than a second behind still gives two
  panes (never seen: 14 ms).
- The box (19S1, 19S4): assumed, not seen on a Mac: the kit's Enter writes its break
  over what is selected and leaves the cursor behind it (the stub does).
- The skill card (19B1, 19S2): whether such an ask reaches him at all is unverified
  (it needs an MCP server that serves skills); the card was not seen live.
- The daemon (d19): a job that left its line's group (`!setsid server &`) is counted
  by nothing; one whose output is not attached (`!server >/dev/null 2>&1 &`) outlives
  the daemon, as before. Closing the pane is not a word to end a job: a daemon that
  holds one stays a day unread, its pane closed or not (decided by d19; five minutes
  for a closed pane is one word in `should_reap`). A schedule that says "0 = never" is
  given 30 days. (Mended in pass 20, and no longer open: an answer with no `maxAgeMs`,
  as 2.1.328 writes it, was held 30 days though Claude Code ends it after 7; it is 7
  now, and an age named is a year at most: 20Q1, 20D3. `test_d18`'s header reads 580
  starts.) Unverified: the server config
  `tengu_kairos_cron_config` may override the 30 days. `Cut.flags()` passes no `at`
  that begins with a dash, silently: the cut is then not told to Claude Code. The
  values of `--model`, `--name`, `--permission-mode`, `--effort` are unchecked for a
  leading dash (each takes a value). `store.js` "reaped" says "Its schedule ended with
  it" and nothing of a job (the daemon's own line does).

Of pass 18's, in short:

- The box (box18): "/mode " typed, "bypass" pasted and Enter in one motion is carried
  out, and "!echo " with a paste runs with what the paste brought (the same kind, by
  the rule); a path with words pasted into an empty box with Enter in one motion is
  held back once; a read the app dropped keeps a "no" with words from going for up to
  12 s; the three lines open "Not sent:" over a shell line and a "/" line too.
- A pane by a split key (new18): a document over a second behind the layout with a key
  pressed in that second gives one empty conversation too many (never seen: 14 ms); a
  leftover `new` pane in another machine's tab waits out its minute; after a reload a
  pane that said a line is blank for 2 s again; in a space whose document can never be
  read a split key gives only the pane that says so.
- The daemon (d18, testsd18): a slot's own `meta.json` that is a list raises. (Mended
  in pass 19, and no longer open: a NaN, an Infinity or a `1e999` that went into the
  log as a word that is no JSON, 19D2; `read_history` raising on a compaction whose
  `preservedMessages.uuids` is a number, 19D3; `replay_workflows` on a run's answer
  whose `message` is a word, 19D4.)
- The agent (a18, after new18): a recording that stands before a propless pane in its
  tab is still taken for the tab's pane; with a split pane in the middle of a tab,
  `pane.go` past the edge pane lands on its block (AG1's limit).
- The tests (tidy18): `keys15-handed`'s `execs` is always empty, so its check cannot
  fail.
- FB8: the installed fix looks at the app's keys, so a keymap the app builds anew with
  the keys unchanged is not covered. One such case is known since the evening of
  2026-11-23: a write of keys.json that changes no key (the same bytes, a `touch`). It
  became 19H1. The mend (`keysWatched`: each pane waits for a write in the app's
  folder; seen live: a touch, a blank, the same bytes: Tab still completes) is
  committed (28dc13d) and installed with the fifteenth install.

Of pass 17's, in short:

- The box and cards (h17, c17): Esc on the pane with the "/" list open says "no" to a
  card at once (the box's own Esc closes the list first); a "!" line whose paste brings
  a file goes to Claude as words; a card nested 100,000 deep takes 2.2 s for its first
  frame; a line above the box that was dropped does not return if its reason does.
- The workflow view (q17, c17): an earlier try stays only if it was open when its id
  changed, and after "Open the new try" there is no way back; the line of a waiting
  run's row takes no click; a waiting agent's dot keeps its state's colour.
- Whose words a card shows (q17): a form's head takes a server's own title over the
  configured server's name; `decision_reason` is drawn like the pane's "Path:" line;
  the heading "Allow <subagent_type>?" takes the model's word.
- The agent (a17): a turn cut off in the second after he left a zoomed pane is told
  "working, idle" where "blocked" would be the word.
- The daemon (d17, the robustness lens): `read_history` was fuzzed on plain lines only;
  a turn that begins by itself (a Monitor's event) may want the watcher's wake too; an
  end said only by `task_updated` keeps its list (bounded by rows); `watch_file`'s plain
  open is unverified on macOS; `run_status` reads a run file of an unknown status as
  "completed" (read only).
- A pane by a split key (split17), unseen live: a remote machine's layout document,
  Dor's own key held down.
- The status line's leftovers (sl17): fields of the store with no reader left,
  `tools/trimfixture.py` still names `statusline`.

The tests on main, 2026-11-24, by the main session's runs: lint clean, node 4709 green
and python 1454 green at dd09641 (the ledger, "Pass 23 closed"); at aeffb4a node 5146
with two not green (24A44; `agents7-standin` 5T2, which ends at its 30 s below a
daemon of the fourteenth install: 24D3), lint clean, and no whole python run in the
ledger (1508 green in d24b's tree, in 498 s at load 19; `test_walk24.py` and
`test_d24.py` make the suite about 100 s longer); at 3348834, the installed build,
node 5,364 with one not green (`agents7-standin` 5T2 again, the daemon above the
session still the fourteenth install's), python 1,608 green in 434 s, lint clean;
at c2e9892, the sixteenth install's build, node 5,606 with 5,604 pass, 0 fail and
2 todo (25A6's, red on purpose: the summary lists them under "failing tests" with
a ⚠ and they do not fail the suite), the first whole node run with nothing red
(5T2 was the test's own fault, 25A5), python 1,661 OK in 450 s, lint 0; at
e79c49a, the second wave merged, node 5,723 with 5,721 pass, 0 fail, 2 todo,
python 1,717 OK in 480 s with no traceback, lint 0; and with w25 merged (the
ledger, "Pass 25 closed": the build that waits for the seventeenth install) node
5,787 with 5,785 pass, 0 fail and the same 2 todo, python 1,717 OK (481 s in
w25's tree), lint 0; and with pass 26's first wave merged (the ledger, "Pass
26's first wave merged") node 6,020 with 6,020 pass, 0 fail and 0 todo (a26
made 25A6's two real tests), python 1,764 OK in 431 s with no traceback, lint
0: the first whole runs with nothing red and nothing put off.
**The bounded way to call the suites now** (`tools/reviews/pass26.md`):
`MC_NODE_LIMIT_S=560 H17_SEEDS=40 timeout -k 10 580 tools/test.sh node` (about
6,020 tests, five to six minutes); `MC_TEST_LIMIT_S=1500 timeout -k 10 598
tools/test.sh py` (about 1,764; seven to eight minutes, some 150 s shorter
since d26, and some 80 s either way with the machine's load); `timeout 200
tools/lint.sh`; a
single file by `timeout -k 5 N node --test FILE`. A `timeout` in front of the
script is a bound since 25H3, and since d25b: `-k 5` is what the script's head
says (`-k 2` at the least: the script's own wait is one second; `-k 1` leaves a
run that takes no TERM alive); QUIT (Ctrl+\) ends the run as INT and TERM do,
with 131; and what a run that was ended left working in a folder of its own name
(`/tmp/mc-t-<run>-…`: a "!" line's `sleep 30` of a daemon's test) is ended by
`/proc/*/cwd` (Linux only). The python suite stands near its bound at load 25: a
run that ends at its limit under load is run again alone before it is a finding. A fixer whose session runs in a pane of
my-claude itself met five reds whatever it changed: four of `test_daemon6b` (mended
by 24T30) and 5T2 (thought to go with a daemon that has 24D3; it ended at its 30 s
below the new daemon too, and was the test's own fault: its `lives` counted
processes that had ended and waited to be collected, which a pane's daemon above
the session collects up to two seconds later: 25A5, mended). Python takes four to
five minutes alone (279 s and 281 s in two fixers' trees); beside the reviewers' mutant
runs a run took 531 s and was ended by the suite's own limit of 480 s with no test red:
the limit is 900 s since (467235e).

### Rules of the loop

- From 2026-11-21 every Bash command of the session ran in an OS sandbox (the
  machine's managed settings), until Dor switched it off on the afternoon of
  2026-11-22: since then only these rules keep a command in its place. The repo, the
  worktrees and `~/.local/state/my-claude` were added to what may be written; the last
  is to be taken out again before the sandbox is on again (8S1, 9S1: Dor's to do,
  MORNING.md has the command). The whole suite was green in the sandbox and is green
  without it.
- Fixers work in worktrees of their own, by tests alone (brief in
  `tools/reviews/fixer.md`, its first section). Live looks are the main session's, in
  the one sandbox app, in a pane opened fresh, after every merge.
- **Two agents at a time at most**, since the machine's memory guard ended one of Dor's
  conversations (the ledger: "What ended Dor's wz-141213 turn", "The machine's memory
  comes and goes by itself", "The balloon again, seen whole"). Every agent bounds every
  command, reports after forty minutes, and looks at the available memory before a
  whole test run.
- **An agent that stands still says nothing.** On 2026-11-23 d19, pane19 and the
  security lens each waited about four and a half hours on a tool call that never
  answered (from 15:22 to 15:46 UTC until 20:11 UTC); they were stopped and resumed,
  and nothing was lost but the time. Since then the main session keeps a check in the
  background of how long ago each agent last wrote, every twenty to forty minutes,
  and the briefs say "one step per command". Since pass 20 a watcher exits when an
  agent's transcript has not been written for fifteen minutes: it caught the fourth
  stalled agent (pass 20's rows lens) in twenty minutes, where the first three cost
  four and a half hours. In pass 21 it caught three more, at fifteen minutes.
- Fixers are merged into `main` one by one, each merge a command of its own or chained
  with `&&`: a `git merge … ; next` went on after a conflict and committed the
  conflict marks (LOG.md, 2026-11-22, second half). The backup (`tools/backup.sh`) is
  pushed by the session since Dor's word of 2026-11-23.
- The Mac's live app has the build of 14:44 UTC on 2026-11-24 (commit c2e9892, the
  sixteenth install: all of the fixes of passes 19 to 24 and of pass 25's first
  wave; the fifteenth was 3348834, at 12:10 UTC that day; the fourteenth 234e0e5,
  at 14:46 UTC on 2026-11-23; the thirteenth, at 13:18 UTC that day, was made at
  Dor's word before a pass came back clean). The fifteenth waited for the Mac, which
  did not answer from about 15:00 UTC on 2026-11-23 to about 09:00 UTC on
  2026-11-24. What is fixed after it goes in with the next install, which
  the session makes without asking after each clean state: the tests green, a clean
  tree, his conversations at rest. The seventeenth waits so: the second wave's
  fixes of pass 25, w25's and pass 26's first wave are merged and green, and the
  Mac stopped answering at about 19:40 UTC on 2026-11-24 (still silent at 00:40
  UTC on 2026-11-25).
- **Herdr itself: 0.1.17, and 0.1.18 is offered** (the test app: "Herdr 0.1.18 is
  ready · Restart"; not taken). The pane was built and seen on 0.1.17. Before Dor's
  app takes it: read what changed, restart the TEST app on it, run the live looks
  again. MORNING.md says so to him at its top, as a caution.
- **An install, as the fifteenth and the sixteenth were made** (the ledger, "The
  fifteenth install, and what pass 24's second wave came to" and "Pass 25's first
  wave merged; the sixteenth install"): with no agent running and his other
  conversations idle; a backup of the installed mod on the Mac first
  (`~/.cache/my-claude-backups/before-install-1124a.tgz`, `…-1124b.tgz`); after it three checks,
  each written into the ledger: `herdr-app check` says "check passed", the app's
  `errors` is `[]`, and the files of `mod/` are equal on both sides by sha256 (112;
  the Mac's folder holds two more that the app writes itself, `gpui-kit.d.ts` and
  `jsconfig.json`, which are no difference). The reload's "stranded script tasks
  that will never settle" is the app's own warning at a hot reload. Then the
  install's line at the top of MORNING.md, and the documents after it. The rule
  beside it stands: `tools/install.sh` copies `mod/` as the folder stands, so an
  install is made from a clean tree, never while a fixer's branch is half merged.
- **No command that asks the person** (FB10, 2026-11-24). Claude Code stops and asks
  for every Bash command that holds a brace together with a quote character (its
  check "Contains brace with quote character (expansion obfuscation)"), in bypass
  mode too: two cards reached Dor from a fixer's `cat > file <<'EOF'` with JS in it.
  Every agent writes files with the Write tool and runs code from files; the rule is
  in both common briefs.
- **This repo's JS is changed by scripts, never by the Edit tool, in a session that
  starts in the wiz repo** (the ledger, "Seen on the way"): an Edit of `mod/main.js`
  by the main session was rewritten whole by another repo's formatter hook, and the
  file was rebuilt from its two parents (953bbcb).
- **A fixer that runs below a pane's daemon** (the session since about 07:20 UTC on
  2026-11-24) gets reds that are not its own: the four of `test_daemon6b` until
  24T30, and `agents7-standin` 5T2, which ended at its 30 s below the fifteenth
  install's daemon too: the finding it was promised to be (25A5: the test's
  `lives` counted zombies that the daemon above, a subreaper, collects about two
  seconds late; it judges by processes in a state other than Z now, and the whole
  node run at c2e9892 has nothing red). Both suites want one run from a
  terminal's Claude Code after such a merge.
- Dor's word of 2026-11-23 ("dude just do whatever. don't ask for my approval"): a call
  that was listed as his is made by the main session and said afterwards, in
  MORNING.md's "Decided for you, say if you want otherwise". Whatever is overwritten
  for it gets a backup first (his keys file: `keys.before-1123.json`).
- What pass 17 taught, for every fixer and reviewer from now on:
  - **A rule that rests on timing or on order is suspect.** Look for the fact that
    makes it exact. The split pane's first build told births apart by when and in
    what order they came, and two lenses broke it. The layout document names every
    pane with its props: built on that, nothing is guessed.
  - **A line on screen asks its own reason.** A line above the box that waits for
    someone else to take it down stays too long. Now each line carries the question
    "does my reason still hold" and is asked at every reading.
  - **A claim about Claude Code is checked against the binary's text before anything
    is built on it.** "paused" was taken for "held, will go on" and a rule was built
    on that; the text says it has ended.
  - An Enter, and any key, is for the state it was pressed on. Where the act comes
    later (after a paste, a wait), compare with the moment of the press, or do nothing
    and say so.
- What pass 18 and its day taught, as pass 19's reviewers are told
  (`tools/reviews/pass19.md`):
  - **A narrow door opened by the fix before it.** Since pass 12 nearly every serious
    finding was that, or an old hole in a corner no lens had walked (18S1: the fix of
    17R1 guarded "!" and not "/"; 18P1: a loop nobody had timed). For each fix, ask
    what it changed for the callers and the states it was not written for.
  - **A count is a guess.** A rule that rests on timing, on order or on a count is
    suspect: look for the fact that would make it exact, and where the code already
    has that fact, a guess beside it is a finding. `unknown` counted copies against
    documents and never ended; the whole choice it served was deleted.
  - **State kept to make a choice safe is a cost.** Ask of every remembered thing what
    would break if it were not kept, and whether the choice that needs it buys
    anything. "A pane that could not be replaced goes on by its tab" needed `r.kept`,
    `stay`, `unknown` and `staysAs`, and bought nothing: where the document cannot be
    read, no conversation can be started either.
  - **A claim never seen live.** A claim about Claude Code or about the app that was
    never checked against the binary's text or seen live was wrong twice: "paused",
    and "the app drops every copy's calls when one closes" (not so on 0.1.17).
  - **What the app does by itself between the mod's steps** was the day's worst miss:
    the app builds its keymap anew when keys.json changes and drops what the mod bound
    (FB8). No test and no lens had the app's side of it. So list what the app or
    Claude Code can do by itself between two of the mod's steps (a file of the app's
    changing, a reload, a copy closing, an update, a restart, a document written by
    another writer), and what the mod holds that such a moment makes stale.
  - A finding is confirmed by running where the code can be run; a lens that comes
    back clean says what it ran.
- What pass 19 taught, as pass 20's reviewers are told (`tools/reviews/pass20.md`):
  - **An old hole in a function three passes had read.** 19S1 was the Enter's own
    line break over a SELECTION. The texts before and after cannot always say which of
    two line breaks Enter wrote; the cursor can. Where the code already has the fact,
    a guess beside it is a finding.
  - **A claim true of one build is a claim about that build.** A schedule's seven days
    were read from 2.1.328's text, and were false of 2.1.330 two days later (19Q1). It
    is the third claim about Claude Code or the app that was wrong, after "paused" and
    "the app drops every copy's calls when one closes".
  - **What the app does at a moment the mod does not control** was the pass's worst
    again: the app builds its keymap anew at EVERY write of keys.json (FB8, 19H1).
  - **A reviewer's fix is walked before it is taken.** The security lens' fix for 19S4
    was "the box still begins with the line of the press". It broke `!echo ⌘V x⏎`, a
    paste at the cursor inside his line with words typed behind it, which 17R1's walk
    has going. The rule kept: each paste only added, behind what he began the line
    with (`addedTo`).
  - State kept to make a choice safe is a cost, and pass 19 added some: `boxmarks.js`
    `spans`, what a copy knows of its own pane (`keyboard.js`), the daemon's
    `shells_held`. Pass 20 is told to ask of each what would break if it were not kept.
- What pass 20 taught (the ledger, "# Pass 20"; LOG.md, the evening of 2026-11-23):
  - **The fix before it, again.** 20S1 was a door in 19S1's own fix (the one selection
    it did not hold: exactly one line break), and 20D1 followed from 19D1: once a job
    counts as work, an install leaves its pane on the older helper, and nothing said
    so.
  - **A reviewer's smallest fix can break what an earlier pass pinned as right.** The
    lens' fix for 19S4 broke a case 17R1's walk has going. And 20S3 turned that walk's
    oracle on purpose (a file pasted into a shell line stops the Enter).
  - **The session's own claim, unchecked.** "30 days when no age is named" was the
    main session's reading in pass 19, and false: the protocol lens read in the
    binary's text that an absent `maxAgeMs` is seven days in 2.1.330 too (20Q1).
  - **A stand-in's number is not the live number.** Two lenses called the context
    meter wrong from their stand-in (20H1); the live log settled it.
  - **What the field says, and in what order**, was found by writing it down: an
    event log from the test app's copy of the mod (20S1; LOG.md has the facts).
- What pass 21 taught, as pass 22's reviewers are told (`tools/reviews/pass22.md`;
  LOG.md, the night of 2026-11-23 to 24):
  - **The fix before it, seven times.** Seven of pass 21's findings were regressions
    of pass 20's own fixes (21B1, 21B3, 21B2, 21B4, 21A1, 21A2, 21H1), and two more
    were regressions of pass 21's fixes, found later the same night (21C1, 21C3).
  - **Three fixes in a row mended a COUNT where the wire names the fact** (21Q1).
    20B3, 21B2 and 21C1 each mended how a task's ends and their messages are counted
    against each other. Claude Code names the run on both (`run_id`,
    `origin.runId`), and not every end has both a line and a message. The same with
    21B1: a diagram's size was guessed from its source's lines where the parse's own
    count was a call away. The protocol lens ran last and found the fact; it should
    have run first.
  - **A fifth claim about Claude Code that was never checked**: "the system's line
    comes first, one message an end". A stand-in is not Claude Code.
  - **A mutant that lives is a finding of its own kind**: 5 of 77 lived in the JS
    and 6 of 56 in the daemon and the held line; each was a branch a person can
    reach, and one was a real fault (21T3).
  - State kept to make a choice safe is a cost, and pass 21 added some: the store's
    `run`, `runs`, `noteOf` and `open`; the box's `mark.was`; the daemon's
    `shells_ended`, `shell_lines`, `jobs`; the pane's `heldTold` and `failed.news`.
- What pass 22 taught, as pass 23's reviewers are told (`tools/reviews/pass23.md`;
  LOG.md, 2026-11-24):
  - **The ground, not the diff.** Every lens of passes 12 to 21 looked at what the
    last pass had changed, and the three highs of pass 22 stood in code nobody had
    changed since it was written. They were found by two reviewers who walked a CLASS
    of fault over the whole of `mod/` by program (numbers at their ends in every kind
    of diagram; every loop and pattern whose bound comes from content: 361 patterns
    and 192 sources, each run in a process of its own). So from pass 23 on every lens
    spends its first half on its class of fault over all of its files.
  - **A fix of a "never ends" is suspect until every iteration is bounded by a
    count.** 22S1's fix guarded the first step only; 22P1 was found in that fix and
    mended half an hour after its commit (8f6b5fa at 00:29 UTC, ba05282 at 00:59).
  - **A count three passes had mended was deleted** (22C3): a task's runs are told by
    their names alone.
  - **A test that patches the thing it pins pins nothing** (22T7): every test of 22D1
    set the wait's length or held the thread at a gate.
  - State kept to make a choice safe is a cost, and pass 22 added some: the box's
    `undone` and `rewritten`; the store's `runs` as a set and the rows' keys by run;
    the daemon's `lines_say` wait and its second look at a group that refuses a signal.
- What pass 23 taught, as pass 24's reviewers are told (`tools/reviews/pass24.md`; the
  ledger, "# Pass 23" and its "Left by" sections):
  - **The ground gave a high in everyday content** (23P1): one long line in a Write.
    Twenty-two passes had drawn files of usual code. And the daemon's 23T20 was found
    by mutants over the whole file, not over the last fixes.
  - **A walk with an oracle finds what a table does not.** box23 made the
    pane lens' walk over the box a test (`test/box23-walk.test.mjs`: 44 kinds of act,
    an oracle after every act and send, failures shrunk and written out), and its
    fresh seeds found six more faults after the lens' three; a seventh (23H10) was
    found by reading, and no walk drew it. Walks of 60 acts found what 30 did not. The
    main session found one more with fresh seeds after the last fix. So in pass 24
    every lens with a state machine builds such a walk.
  - **Read the oracle.** 23T1, a command run unasked, was a flag of the walk that the
    fixer had silenced as "on purpose" and left "for the main session"; the tests lens
    found it by reading what the oracle forgives.
  - **Who makes the change says the change** (23H2): the pane read from two texts a
    splice it had made itself, and shared characters folded it short.
  - **A reviewer's fix is judged, not taken**: card23 against the lens (a form with
    more fields is listed, not drawn to forty: fields he could type into and never
    send would be a lie), draw23 against the lens (a cap per block bounds no row). And
    a reviewer's smallest fix was WRONG three times: 23T20's one line made every /exit
    under `!make` wait a second (on Linux a group's dead are "there" until somebody
    collects them); the thermo lens' own build of "every text remembered" had a hole
    that 2 walks of 8,000 found; 22S1's fix guarded only the first step.
  - **The stand-in is not the app.** The test stub's undo left a bare cursor; the
    app's puts the selection back (seen live). A rule was then built on that fact
    (`cameSelected`). A claim about the kit that no live look holds is "unverified".
  - A random generator for a differential check must step in whole numbers: the
    sequence pattern's check of pass 22 drew 15 of its 28 pieces (draw23 did it again
    with a sound one: 2,000,000 lines, none read differently).
  - **A rule a fixer proposes is built and walked before it is taken** (23C3): the
    thermo lens built box23's one-sentence rule for the paste directly: 50 and 16
    flags in the walk, 17 box tests red. The walk that the fixer left made that
    judgment cheap.
  - State kept to make a choice safe is a cost, and pass 23 added some: the box's
    sixty-four remembered texts, `lineWas`, `limbo`, `cameSelected`; the daemon's
    `shell_starts` lock and `end_unsaid`'s three guards; the row budget's second sum;
    `faultNoted`'s map.
- What pass 24's first wave taught (the ledger, "# Pass 24" and its "Left by"
  sections; LOG.md, the morning of 2026-11-24):
  - **A walk kept as a test goes on finding.** Every lens' walk is in the suite now
    (the store, the link, the daemon, the cards, the box's third bag, the agent
    files). Once a24's items were in, its walks found five more faults; r24's walk
    found 24R5; a fresh seed in a whole run found 24A44. And a walk's own flags are
    read before they are believed: ten of the box lens' eleven "24H1" seeds were the
    stand-in's, and one of the daemon lens' 101 red walks was the walk's own thread.
  - **The lens' fix was judged, and often not taken**: seven times in this wave
    ("Where the loop stands" names them). The commonest reason: the fix named a time
    or a count (fifteen seconds, "byte length is not `o - from`") where a fact was at
    hand (the address `hc run` answered, the bytes the reader says it sent).
  - **The stand-in is not the app, twice more.** A key that writes what stood there
    is no undo step in the app (seen live; the lens' fix assumed it was). And term24
    built on the app's reference: the live look showed that a mod's `run` answers
    nothing, that `panes()` names a pane `pane`, and that a terminal started through
    `env` has no `status` until the prompt is up.
  - **A claim about Claude Code is read in the binary before a design rests on it.**
    The terminal fallback's scan was designed around a `type:"…"` mark; `/ship`'s
    literal has none (a bundled skill's descriptor). The scan reads six marks.
  - **Where the session runs is a test bed of its own.** Running below one of Dor's
    panes showed 24D3, which no lens had: the daemon collected what it was handed a
    second late. It also showed FB10: what a fixer writes on a command line reaches
    Dor as a card.
  - State kept to make a choice safe is a cost, and this wave added some: the
    daemon's `Own` registry and `flying`, `suggested`; the agent's `startedFor`,
    `trades`, `toldTo` and the shared `my-claude.wants`; the box's `cutFrom`; the
    pane's `toolsOpen` and the runs' names in `v.open`; the scan's `builtins.json`.
- What pass 24's second wave taught, as pass 25's reviewers are told
  (`tools/reviews/pass25.md`; the ledger's "Left by" sections of fold24b, term24b,
  a24b, t24, d24c):
  - **The stand-in is a claim about the app.** Three faults of the pass lived
    because a test's stand-in answered what the app does not: it answered a mod's
    `run` with an object (the app answers nothing), named a pane `id` (the app says
    `pane`), listed an ended terminal with `state: 'exited'` (the app unlists it).
    Each was found only in the app. And once the other way round: 24A44 was the
    stand-in app holding against the mod what the real app shrugs off (an ask to
    close a pane that has just gone: `no pane "…"`, nothing closed). So every
    stand-in's assumptions are listed and checked against `ref/` and the ledger's
    live facts; one that nothing backs is a finding, with the look that settles it.
  - **An oracle that takes the code's word finds nothing.** `rows24-walk` compared
    the code with itself (five plants lived); the daemon's walk believed the
    daemon's own "stayed" row; the split key's walk excused every close after any
    restart, and the seed it then failed on had been excused for hours. The cure
    each time was a person's sentence: a list that was refused is not the
    checklist; a job of the walk's own that lives behind the end is red whatever
    the file says; the measure is the time since the PANE went. For every walk and
    every excuse: plant the fault a person would notice, and see the walk find it
    within the seeds the suite runs (the fold's walk pins its plants' counts).
  - **Two deciders for one thing.** 24C1 (two ways to know that a terminal ended),
    24C2 (two tables of the terminal's commands), 24C4 ("stays behind the line"
    written twice: the test of the refactor found a real disagreement in the count
    of lost views), the mode lost at two resets (24H4: the store alone would have
    fixed one). The second place is looked for by grep, and the disagreement RUN.
  - **A merge by lines is not a merge by meaning.** Two fixers changed
    `Builtins.look` for two reasons, and `mod/composer.js` and `mod/bridge.py`
    were each changed by two; the main session kept both rules by hand and turned
    two pins. Files that two fixers changed in one wave are read whole by the next
    pass.
  - **A mutant can be right.** X09 was a mutation the box's tests did not notice
    because the code it removed was the fault (`person &&` before `cutFrom`). And
    a guard that no mutant kills may be dead: `askedFor !== version` compared a
    value with itself (B33), and the line of `composer.js`'s `suggestion` that
    asked `terminalFor` changed no answer (P11).
  - **A walk's plant in the pane's code needs a process of its own** (the pane is
    loaded once: `FOLD24_PLANT`), and in the stand-in pane `d.run(ms)` draws a
    frame only behind a timer that came due: after a command that only asks for a
    frame, `d.draw()` (fold24b).
  - State kept to make a choice safe is a cost, and this wave added some: the
    store's `startMode` and `sleeps`; the watch of `endedBy` (`there`, `gone`) in
    two holders; the reading's `whole`; the stand-in app's `again`; the daemon
    walk's `rests`.
- What pass 25's first wave taught (the ledger's "Left by" sections of fold25, c25,
  a25, d25, scan25, term25, and its last section):
  - **Six fixers, no conflict by lines, one by meaning.** A hand-over belongs to
    its slot (term25's `HandOver`), and tests reuse the slot "t": scan25's walk
    pressed Enter for 140 names on panes of one slot, and the second was refused,
    rightly: 17 red in the first whole run after the merges, none of them in
    either fixer's own tree. It showed only in the whole run after the merge. A
    test that makes two panes on one slot closes each before the next.
  - **A stand-in that answers at once hides what takes time.** `term24.mjs`
    answered `stop` at once and listed the terminal in the same tick: both
    mediums of the robustness lens lived behind it. `term25.mjs` gives every
    step its time, and says in its head what backs each time and what nothing
    does; where nothing does, the pane is made safe either way.
  - **A reviewer's fix is one half.** 25B1's proposed fix (push the run's line
    over the oldest drawn row) drew the line and left the view somewhere in the
    run's last third; the fix is that and the window that keeps its first row.
    25S4's fallback as proposed still typed into another terminal; 25R3 could
    not be reached under the daemon's rule. Each fixer says so in its section
    ("Against the lens", "Against the reviewer's fix as the whole fix").
  - **A walk finds what its fixer made.** term25's walk found three faults in
    its own fix; a25's found the stand-in's one module taking the old module's
    answers (a state no app has), a fault of the life walk itself (`jump`) and
    24A47's reachable form; fold25's a run unfolded at a frame's last child;
    scan25's 25Q5. Each is pinned by hand too.
  - **A count pins what a clock cannot.** 25P1 is held by how often the rows and
    `v.open` are asked (rows as Proxies that tell), since `test/drive.mjs` holds
    the clock still.
  - **A fresh-seed test that reddens by itself is a finding either way.** 25A3
    and the life walk's `jump` were the walks' own (the walk's person acted
    before a command already asked had landed; `jump` showed a tab and began no
    pane of it); 25A4 was the product's, in a state no hand reaches. The seed is
    named, and the plants still die on their seeds.
  - `session.nap(ms)` ends at the pane's next second whatever `ms` is: a look
    "every 100 ms" is a look a second in the app (LOG.md).
- What pass 25's second wave taught, as pass 26's reviewers are told
  (`tools/reviews/pass26.md`; the ledger's "Left by" sections of fold25b2,
  term25b2, t25, d25b, w25; LOG.md, the evening of 2026-11-24):
  - **Every door.** 25H1 was fixed at Enter on a terminal row and stood open at
    `/terminal LINE` (25C2); 24C1's "ended" was fixed in the typing and stood
    open in `back` (25R2); the put-back, the refusals, the record: each was
    first mended at one of two doors. A fix is run through every way a person,
    a line of the log or a reload reaches its state. `composer.js` `toTerminal`
    is the one way a line leaves the box for a terminal now.
  - **One unit.** The pager turned by rows, the frame drew children, and the
    counts on the two lines counted a third thing (25C1, 25W3). A page is forty
    of a frame's children wherever the window moves (`Scroll.held`), and the
    counts are lines by the same walk (`Children`, `linesOf`).
  - **The stand-in daemon is a claim too.** `test/stubs/term25.mjs` took a
    message while being stopped and answered a `restart` beside a live holder
    with `ok`; `bridge.py` does neither. Made truthful, the product of the day
    was flagged in 76 of 300 seeds; once it also drew a refused stop, 8 of 300
    left the pane "in a terminal" with none opened.
  - **A sentence says what the pane knows, no more.** "a model says" where no
    model spoke; "took it back" where the pane could only try; "send that
    again" where nothing was sent; "Try /terminal again" where a bare /terminal
    types nothing. What a sentence tells him to do goes by where his line is
    (`commands.js` `again`).
  - **A reviewer's fix is one half, again.** 25C1's proposed fix changed `page`,
    which the keys do not call: `turn` is what the two lines and the keys both
    go through. 25T6's "the maker takes `t` and closes, or a slot for each
    pane": both, in one module (`ends.mjs`), by no edit of each caller. 25T26
    "as the starting ops are answered": not by that door, which is asked while
    the daemon is only ENDING and a folder is still written.
  - **A test pane is closed with its test, and "t" is a name, not a slot.** A
    test that wants two panes of one conversation asks (`realPane({ slot: 't'
    })`); one that names the slot outside the pane asks `named('t')` or reads
    `v.slot`. `ends.mjs` is imported where a test file begins, never first
    from inside a test.
  - **A thread that throws is a red test.** The net in `test/test_bridge.py`
    caught one traceback in 1,661 tests, a stand-in's signature; a test that
    means a thread to throw patches `threading.excepthook` itself.
  - **A loop the pane spawns holds every test that waits for what was
    spawned.** w25's look of its own for plain /terminal, a tenth of a second
    apart, sent 18 older tests into their thirty seconds, and was taken out.
  - **A count walks the same number at any load; a clock gives what the file
    has.** The daemon walk's fresh seeds go by `MC_WALK24_S` from the class's
    first test (16 fresh walks of a whole run before, 91 and 98 after).
- What pass 26's first wave taught (the ledger's six "Left by" sections and
  "Pass 26's first wave merged"; LOG.md, the night of 2026-11-24 to 25):
  - **One owner for a ground.** The window and the hand-over had been patched
    by five to seven fixers each in two passes, and four of the wave's nine
    mediums were made by the last patches (26B1, 26H1 and 26R1 by w25, 26B2 by
    fold25b). This wave gave each ground to ONE fixer, and each section says
    which lines it touched outside its own files (rows26: two of
    `workflow.js`; term26: three places of `composer.js` for 26H12) and that
    none was needed in another fixer's.
  - **The walk first.** Each of the two wrote the walk that plays a person
    before any fix, and ran it on the tree of before: the window's walk (a
    wheel, the pager, the fold, Ctrl+O, a find, a reload) flagged 77 of its 80
    seeds; the hand-over's with a reload, a second pane and a dropping link, 64
    of its 300 (651 of the next 3,000). Wider walks, not more patches, said
    how much was wrong: the fold's walk had no wheel, and 26B1 and 26B2 lived
    500 of its fresh walks.
  - **The design written down, then the fixes.** Nine symptoms of one way of
    counting were fixed in one place and one commit (scroll26: `start` a row,
    `limit` children, `skip` never kept); four ways to be stuck "in a terminal"
    by one rule (term26: the app's list and the daemon judge, not a pane's
    memory). Each design is five lines in the ledger and whole at the head of
    its file; a change to either file begins there.
  - **An oracle that reads the screen.** The window's oracle knows what he wrote
    and what he sees and nothing of `limit`, `skip`, `floor`; the list's reads
    the list's DRAWING, never `menu()`'s pick. Two of scroll26's five batches
    of fresh seeds flagged the oracle itself, and it was put right.
  - **A plant no walk finds is not kept as a plant.** scroll26 took three out
    (one has a hand test, two have none: said in its section); a26's `blink`
    lived 305 walks because two guards hid each other's plant: they are one
    clock now.
  - **One table for two deciders.** `mode_given` (the daemon) and `modeGiven`
    (the pane) read one file of 35 argument lists (`test/d26-modes.json`);
    `onEnter` says before the key what `submitText` does at it, and the list's
    walk and its 72 cells hold the two together; `DECIDED` is the one table for
    the card's "why" and the refused row.
  - **A reviewer's fix is one half, a third time.** 26H5's "name matches first
    within a rank" still ran /clear for "/rese"; 26H2's first reading (go on
    with the end) lost to F41; 26A1's "lets go once at `sweep`" cost two
    windows a look each; 26Q3's sentence named Claude where a plugin's call is
    not Claude's. Each fixer says so ("Against the lens").
  - **Never plant a mutant that reaches outside the run.** d26's own word: a
    mutant in a copy of `tools/test.sh` widened the sweep's prefix to every
    run's folder (`/tmp/mc-t-`) and for fifteen seconds ended whatever worked
    under any `/tmp/mc-t-*` (21:26 UTC on 2026-11-24). A red run of that minute
    is run again. Mutants of a sweep stay inside the run's own name. And two
    mutants of one length planted in one second run the first one's bytecode.
  - **A merge's conflict by meaning shows only in the whole run**, again:
    list26's oracle did not know term26's mark "terminal?" (3 red, two of them
    that).

### The list

Done since this list was last written: pass 26's first wave and its fixes (six
fixers: scroll26, term26, list26, rows26, d26, a26), 25A6 built, the look in the
app that 25A6 waited for. Before it: pass 25's second wave and its fixes (five
fixers: fold25b, term25b, t25, d25b, w25), the close of pass 25, pass 26's brief.
Before that: pass 25's first wave and its fixes (six
fixers: fold25, c25, a25, d25, scan25, term25), THE SIXTEENTH INSTALL (2026-11-24
14:44 UTC, commit c2e9892), pass 24's second wave and its fixes (five
fixers: fold24b, term24b, a24b, t24, d24c), FB10's pane half (the card says why
Claude Code asks), THE FIFTEENTH INSTALL (2026-11-24 12:10 UTC, commit 3348834), the
close of pass 24. They are in the table of passes and in "Where the
loop stands". Not done: THE SEVENTEENTH INSTALL (the Mac stopped answering at about
19:40 UTC on 2026-11-24 and had not answered at 00:40 UTC on 2026-11-25), pass
26's second wave and its close.

1. The seventeenth install, when the Mac answers and Dor's conversations rest:
   item 6 below says what the installs brought and what the next one needs. What
   waits is in "Where the loop stands" and, in his words, in MORNING.md.
2. Pass 26 to its end (`tools/reviews/pass26.md` is what its reviewers are told
   besides the brief, `pass24.md` and `pass25.md`): the first wave is fixed and
   merged; the second wave (thermo, the tests lens twice, then words) runs over
   the six fixers' work, which no reviewer saw; fix what it shows, in fixers'
   worktrees, one owner for a ground; the open items (26A7: the seed is in the
   ledger; each "Left by" section's list, in "Where the loop stands"; the three
   "to judge" of list26, rows26 and term26, kept for Dor; 24A47 has no small
   fix); Herdr 0.1.18 in the test app; look at
   each merge live; close the pass in the ledger. Then pass 27 by the same method,
   and again until a pass is clean. 15P2 stays queued (low, behind a server
   flag). 20A3 stays open until its fact is seen. Decided by the main session in pass
   23 (23T1): Enter takes the pick of a "/" list only where the list is drawn.
3. The calls that were Dor's and are the session's since his word of 2026-11-23, said
   afterwards in MORNING.md ("Decided for you, say if you want otherwise"): 17A3 is
   closed (looked at live: `pane.rename` changes nothing in Herdr's list; nothing
   built). Open: 15Q2 (whether a "!" line makes Claude answer) and the workflow view's
   further parts (a `/workflows` sheet, Stop from the row).
4. To look at live, where the test window can make it (pass 24's looks are under
   "Unseen live", in "Where the loop stands"): a split key with herdr-core
   stopped (new18's "Only live" list: the two lines, the replacement at the next try,
   the last line after a minute); a resume of a conversation with one line damaged by
   hand (d18: how the three lines read as rows); a line above the box leaving with its
   file; a failed "Read again"; Esc in a form's field under a sheet; the lines of r16
   other than the form's. Of pass 23 (the lists "To look at live" of its "Left by" sections): a
   server's form of more than forty fields or 200 choices (the list, its sentence,
   Decline alone, /terminal under it): it needs an MCP server with such a form; the
   fault lines in their places, the box that stands in for one that cannot be drawn
   and a "Faults" section in /status (they need a shape that throws); a note of 60
   lines from a watch ("… 20 more lines are not shown"); a Bash permission with a
   command over 300 characters in the heading ("⋯ N characters are not shown ⋯");
   `/continue` in a folder with one conversation; an Edit of a `.min.js` and a fence
   of forty lines of 2,000 characters, paged; how long the kit takes to lay out ONE
   text of 500 KB; `!sleep 300 | cat`, then /exit (no slower than before); an MCP tool
   given `{"type":"stream_event"}` as its input (its row after the tab is closed and
   opened); where the cursor stands after ⌘Z of one typed letter. Of pass 22 (d22's list): `kill -TERM`
   of the daemon under `!sleep 300`; two panes on one slot under an older helper
   (22D2); seen since, with d23: `!sh -c 'trap "" TERM; sleep 300'; echo over`, then
   /exit.
   Of pass 20 (d20's and a20's lists in the ledger): an install
   over a pane with a loop set, and Send now's line during a turn over a held daemon
   (the line for `!sleep 100 &` was seen); `/exit` with `!sh -c "trap '' TERM; sleep
   600" &`: the row, and the job gone; `kill -9` of a daemon that holds `!sleep 600
   &`, then a message: the row behind the conversation, the sleep still there; with a
   second machine the app knows: a pane in a tab of this computer whose Claude runs
   far off takes typed letters at once after a `sync` (a20's steps 1 to 3); two panes
   on one slot with the Agent on: `stats` in the second names its own pane (step 4);
   20A3's fact (step 9). Of pass 19: the row "What `!sleep 300 &` left running ended
   with Claude Code." after `/exit` (a warning row since 22W8, and again behind its
   message after the next wake); a recurring CronCreate under 2.1.330 (`status`
   says `scheduled` on day 8); pane19's steps 4 to 6 (a jump from Herdr's list to each
   of two panes' agents, `/agent off`, the app's restart with the split pane focused)
   and its step 10 (the tab's entry removed from `shared("my-claude.tabs")`: the tab's
   pane shows its own conversation). Not makeable at will: "paused", an amber "blocked", an
   "earlier try", "waiting · resets in …". Not makeable on Linux at all: the states of
   a paste still being read (the three "Not sent: the paste …" lines, "Not answered: the
   paste is still being read …"), 19S1's race, two pastes over one selection inside a
   read (20S2), a served skill's card and row (they need an MCP server that serves
   skills). The Mac's own, for Dor (MORNING.md, "Only you can do
   or see"): the split keys pressed and held, a split in a remote space, Cmd+V of a
   large screenshot then Enter, the same file pasted twice, "/mode bypass" pasted with
   Enter in one motion, a zoomed pane and Herdr's ring; and, new with the fifteenth
   install: a word selected in the box, Cmd+V over it and Enter in one motion (19S1),
   two native panes in a tab after an install (type without clicking; a jump from
   Herdr's list to each pane's agent), "/ship" and Enter with the app and Claude
   Code on two machines, the folded tool calls in a turn at work, a permission
   card in bypass mode with its lines of why (five since the sixteenth install);
   and, new with the sixteenth: a click on the line of a long run, `/ship` with
   Enter and at once ↑ Enter, a double click on "Deny", and whether a terminal on
   another machine is in the app's list within five seconds.
5. With the Mac: the Mac's keys nobody could press in the sandbox (Cmd+V in a field of
   a form or of a sheet, and in the find bar); 7A3's and 8A1's layout documents in the
   second Herdr (`tools/mac.sh up` starts it again: it ended with the app's update on
   2026-11-23); of the remote helper's trial what was not tried on 2026-11-21: a paste,
   a picture, a "!" line, a dropped link.
6. The fifteenth install is made (2026-11-24 12:10 UTC, commit 3348834; MORNING.md's
   top has its line, "Rules of the loop" how it was made): the Mac did not answer
   from about 15:00 UTC on 2026-11-23 to about 09:00 UTC on 2026-11-24, which is
   why it came a day late. It brought all of the
   fixes of passes 19 to 24 and Dor's asks of 2026-11-24 (FB9, FB10's pane half,
   FB11). With it the daemons
   behind his panes get 24D3 and the reader its `n`, each from the moment its
   conversation next rests. THE SIXTEENTH is made too (2026-11-24 14:44 UTC, commit
   c2e9892): the fixes of pass 25's first wave; with it the daemons get the two
   doors of "nothing written after the last word" and the `reset` line's `mode`,
   each from the moment its conversation next rests. THE SEVENTEENTH WAITS FOR
   THE MAC (it stopped answering at about 19:40 UTC on 2026-11-24): the fixes of
   pass 25's second wave, w25's and pass 26's first wave, 23 files of `mod/`
   (2,950 lines added, 608 removed: the biggest since the fifteenth); with it
   the daemons get GOING for `/add-dir` and a hand-over behind the last word, a
   picture put in its place whole, `builtins.py`'s version at a block's edge
   and its `gated` and `off` (`SCAN` 3), and of pass 26: `Daemon.keeps`, the
   socket's door, `mode_given` by the program's rules, the `bridge` line's
   `mode`. It, and each
   after it, after a clean state:
   the tests green, the tree
   clean (never while a fixer's branch is half merged: the install takes whatever
   `mod/` holds) and Dor's running conversations at rest by Claude Code's own word.
   Made by the session without asking, as the fourteenth to the sixteenth were; a
   backup of the installed
   mod on the Mac first (`~/.cache/my-claude-backups/before-install-<date>*`). The
   daemons behind his panes were the fourteenth install's until the fifteenth: they
   counted no job a "!" line left running, so the fifteenth install's reload still
   ended such a job unsaid where one ran (19D1 as it was). From now on, an install
   leaves a pane whose
   daemon holds such a job on the older helper until the job ends, and the pane says
   so over the box (20D1). After an
   install's reload a conversation whose tab is not shown has no pane looking at it,
   and its resting daemon ends itself after half an hour: by design, it starts again
   with the same conversation when the tab is shown. Still owed after a restart of the
   app: read `shared.json` (`my-claude.tabs`) and the slots' list for a conversation
   nobody asked for (the app restarted on 2026-11-23 at its update; not read since).
7. The backup again (`tools/backup.sh`) after a clean state: it was last pushed on
   2026-11-23, at 1744 commits.
8. The slow opening of a pane without props on his window (5I2): each pane writes how
   its opening went (`~/.config/herdr-app/data/my-claude/opening-<slot>.json` on the
   Mac); read it after the next time one of his claude tabs was shown following an
   install or a start of the app, and fix what it shows.
9. For Dor: nothing holds the work up. MORNING.md says what was decided for him,
   what only he can do or see, and, under "Questions kept for you", the questions
   that wait for his word: of 2026-11-24, whether an agent's steps fold too, whether
   `/tools` is remembered, whether the pane may name itself to Claude Code as
   the VS Code host (not taken), whether `/tools open` typed at the conversation's
   end should go on following the end (F41's test pins that it does not), and what
   to do with steps under a call that is no agent's (to be looked at in the app
   first: do they ever arrive); and, of the sixteenth install, three "to judge"
   (questions 6 to 8 there since docs25c: the bypass card's five lines, the type
   `rule` with no rule named, the two seconds of "…is in one already"; the
   hook's "a settings file" is overtaken by 25W2, and `/passes` and its kind wait
   under "What is next" for a look); and, of pass 26's first wave, three more
   (questions 9 to 11 there since docs26: Enter on a row picked by a half-typed
   other name, "/qui" runs /exit; the caps of a tool's name, 32 in a line and
   128 in a row's head and a card's heading; Enter with words under a card
   that was never drawn, refused at any age). Every question there ends in a
   question a word answers (25W5). One thing he can
   act on: Herdr 0.1.18 is offered, and the pane was not seen on it yet. The ledger
   has the "For Dor", "to tell Dor" and "From Dor" entries.

Backup (asked by Dor, 2026-11-19): `tools/backup.sh` pushes a copy of the history to the
private github.com/dorshinar/native-claude-herdr (main, never forced, and the agents'
branches). The copy has one identity on every commit (Dor Shinar <dors718@gmail.com>;
this repository's own commits up to that day carry the machine's default one) and leaves
out the screenshots early commits carried under shots/. This repository has no remote on
purpose: a plain `git push` would send the history as it is. It was run after every merge
until 2026-11-21; from then the session could not push (ssh was denied in its sandbox),
and after the sandbox went off on 2026-11-22 it did not push without Dor's word. That
word came on 2026-11-23: the backup was pushed that day (1744 commits), and the session
pushes it itself since.
New commits here are made under the personal identity (the repository's own git config).
Names (the repository's, `my-claude`) are to be changed later, his word.

Also from Dor's hands on it (2026-11-18): the key `cmd-shift-j` opens a native tab; a pane
starts in the folder of the terminal he was in, in auto mode, on his settings' model;
`my-spaces` shows the pane's status (applied on the Mac on his word). Things only he can
try: Cmd+V of a picture, typing on the Mac itself, the agent keys from his keyboard.

From Dor on 2026-11-22 (the ledger's "From Dor" entries): FB1 the "!" as a mark beside
the box, FB2 a sheet's text that took no selection, FB3 the workflow view, FB4
selecting by double click and drag, FB5 "open it like any other pane in herdr, for
example like cmd+d or cmd+shift+d": a pane by a split key. On 2026-11-23: FB6 "we can
remove the claude statusline from our ui": the status line under the box is gone. FB7
"the quote button loses background on hover": it keeps it. "when you get a chance,
install the latest build on my mac": the thirteenth install. "dude just do whatever.
don't ask for my approval you're on bypass permissions": the two keys for FB5 went into
his keys.json (`cmd-alt-j`, `cmd-alt-shift-j`), the backup was pushed, and the calls
that were his are the session's. FB8 "I think the tab completions stopped working, check
that": that edit of his keys file had dropped the mod's keys; fixed in `mod/keymap.js`.
On 2026-11-24, from inside his own pane, where he had restarted the session: FB9 "Claude
code now includes a new /ship command, why don't I have it available?" and "I want my
claude to support everything claude supports without having to reimplement everything":
the "/" list shows the commands of Claude Code's own program, and Enter on one that only
a terminal's Claude Code has opens that terminal on the conversation with the line typed
(`mod/builtins.py`, `mod/builtins.js`). FB10 "you're on bypass mode, don't ask me every
second … for permissions i mean": the agents no longer write commands that Claude Code
asks about, and a card says why Claude Code asks and which rule is involved, in bypass
mode with "Asked in bypass mode too" before it (`mod/askwords.js` `whyLines`). FB11 "also let's fold tool calls by
default, it's just taking a lot of vertical space and mostly not very interesting": every
tool call is one line, a run of them one line, `/tools open` gives the look before.
