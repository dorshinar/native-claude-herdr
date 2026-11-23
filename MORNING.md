# Where it stands

Last written 2026-11-23: the seventeenth review pass is done and fixed, the eighteenth
follows. The first section is the state in one screen. Everything under it is
reference.

The other files: PLAN.md (how it works, the files, the passes, what is next), FEATURES.md
(every feature with its status: 109 done, 7 partly, 4 n/a), LOG.md (what was learned
about the app's UI kit and about Claude Code), `tools/reviews/findings.md` (the ledger:
every review finding and what was done about it).

Words used here. The **pane** is the native Claude view in a Herdr tab. The **mod** is
the code the Herdr app runs to draw it. The **helper** (in the code: the daemon) is a
small program on Claude's machine that runs Claude Code for one conversation and
writes all it says to a **log**, from which the pane is drawn. A **card**
is the box in which Claude asks you something (a permission, a question). A **sheet**
covers the conversation for a while (`/resume`, `/help`, "Background work"). A **slot**
is the name a pane's conversation is kept under; **props** are the settings a pane is
opened with. The **layout document** is the app's own record of a machine's tabs and
panes; it names every pane with its props. A **review pass** is one round of
reviewers, each looking for one kind of defect (its "lens"). A **fixer** is an agent
that fixes a set of their findings in a copy of the repo. A **run** is one go of Claude
Code's Workflow tool: a script that starts several agents, shown in the pane as one row.

## Today in one screen

### What is installed where

| Where | What it has |
|---|---|
| The Mac's live Herdr: the pane you use | **The thirteenth install: commit 6c2235f, installed 2026-11-23 at 13:18 UTC (15:18 by the Mac's clock), at your word ("when you get a chance, install the latest build on my mac"), before a review pass came back clean.** Herdr itself is 0.1.17 there since that morning. Everything under "What changed since the installed build" below is IN your panes now, with pass 18's fixes and the Quote button's background (your note of that day); the sections below still speak of the twelfth install and are brought up when pass 18's last fixes are merged |
| The helpers behind your panes on the cloudtop | The new build from a pane's next start on. Your three conversations were idle at the install; the one in front was started again into the new helper with the same conversation, the other two follow when their tabs are shown |
| The repo (`~/Code/herdr-my-claude` on the cloudtop, branch `main`) | A few commits past the thirteenth install: three fixers of pass 18 are still at work (a pane by a split key made simpler, leftovers removed, tests added) |
| The test app on the cloudtop (`tools/sandbox.sh`) | The repo's build. Only I look at it |
| The second test window on the Mac (`tools/mac.sh`) | Not running: it ended when Herdr updated itself on 2026-11-23 |
| The backup on GitHub | Only what you pushed yourself: the session has not pushed since 2026-11-21 |

The Mac was unreachable until the afternoon of 2026-11-22 and answers again since. Beyond
the twelfth install itself, nothing of that day or of 2026-11-23 has been looked at
there yet.
The tests pass on the cloudtop: node 3937, python 1260, all green, lint clean.

Review pass 17 ran ten of its eleven lenses (not the tests lens) and was not clean: two
high findings by the definition, both narrow (an Enter pressed while a paste was still
being read; a start that hung on a folder whose `.git` is a pipe), the rest medium and
low. All are fixed but one that is your call (two panes under one name: item 6 of
"Waiting for you"); pass 18 follows, with all eleven lenses.

### What changed since the installed build

All of this is in the repo (`main`) and NOT in your panes: about 145 commits since the
twelfth install. It waits for the thirteenth install.

What you asked for:

- **A native pane by a split key (FB5).** A key opens a new conversation beside the
  pane you are in, in the same tab, as `cmd-d` and `cmd-shift-d` open a terminal. It
  starts in that pane's folder, on its machine: a terminal's folder, or the folder of
  a native pane's conversation.
  - It was built on 2026-11-22 and built again on 2026-11-23, on a better footing. The
    app's layout document lists every pane with the props it was made with. So the mod
    finds its new pane there and replaces it by a pane with a conversation of its own.
    Nothing is guessed by time or by order any more.
  - N presses give N conversations, at any key-repeat speed (by tests: 2,000 keys of
    2,000). Each pane keeps its conversation across a reload.
  - Seen in the test window, opened by command: one split beside a terminal (the new
    pane took half the tab); four splits started at once (five panes, five
    conversations, all in the folder of the pane the keyboard was in); a reload (the
    same five, nothing made or closed). No key was pressed for it.
  - The two keys to add are under "How to try it" (the chords are a suggestion), and
    item 3 of "Waiting for you".
- **No status line under the box (FB6, 2026-11-23).** The pane no longer runs your
  `statusLine` command and draws nothing of it. `/config` (also `/settings`) still
  lists the setting, and `/statusline` says that the pane shows none. Your panes show
  it until the next install.
- **The workflow view, its later rounds (FB3).**
  - The permission card of a Workflow call shows the script and, under it, everything
    the call hands the script (its args), whole. PgDn reads on through both.
  - An agent's sheet in "Background work": when "Read again" fails, a line beside the
    button says so, and the steps say that they are as of the last read that worked. A
    running agent that has written nothing yet reads "Nothing written yet: the agent
    has only begun."
  - An agent that Claude Code starts again (a retry) gets a new name inside the run.
    Its open sheet used to lose its steps. Now the sheet stays open as an "earlier
    try": it says what became of the agent and has a button "Open the new try".
  - "paused" means ended, as Claude Code itself means it: a paused run never goes on,
    and Claude Code refuses to stop it. So the row and "Background work" say "paused",
    with no Stop and no clock, and the run's agents read stopped. (By tests: no real
    run was paused. Only Claude Code's terminal can pause one.)
  - A run that waits for the usage limit says until when: "waits for the usage limit ·
    resets in 1h 30m", counting down. Its agents read "waiting" and no clock counts.
    "Background work" says "waiting · resets in 1h 30m". (By tests.)
  - A run that was started again (resumed) shows its own result. The first run's row
    keeps its own answer.
  - Also: a run's clocks go on while Claude rests or a card waits; the line of the
    run's end stands before Claude's answer; a blocked agent's word is amber, as its dot.

What the reviews found and fixed, which you could have met. From pass 17:

- **An Enter pressed while a paste was still being read could send, or run, what the
  box held seconds later.** On the Mac a paste is read from the clipboard, and that
  read can be slow or fail. The Enter waited for it, up to 12 seconds, and then took
  whatever the box held by then: other words, or a "!" line you were still typing,
  which ran. Now an Enter is for the box as it was when you pressed it, plus that
  paste. If the box changed, the read failed or it took more than 1.5 seconds, nothing
  is sent or run, the box stays as it is, and a line says so: "Not sent: the paste was
  still being read. Press Enter again." The cost: Cmd+V of a large screenshot and
  Enter at once may need a second Enter. (A high finding, narrow: 17R1; by tests.)
- **A command line in the box was taken as the words of a "no".** With `/model opus`
  or a half-typed `/he` in the box, Esc or Deny on a card sent that line to Claude as
  your reason and emptied the box. Now a "no" takes from the box only what Enter there
  would give the card: words that begin with neither "/" nor "!". A command or a "!"
  line stays in the box. (17H1; seen in the test window.)
- **A folder whose `.git` is a pipe hung the pane's start.** No trust question came
  and the pane said nothing. An unpacked archive or a script can leave such a file.
  The list of conversations and the earlier prompts could hang the same way. Now
  these files are read only where they are plain files. (The other high finding,
  narrow: 17S1; by tests.)
- **A permission card drew Claude's description like the pane's own notes.** Claude
  could write "Runs in the sandbox. Already allowed by your settings." and it read as
  the pane's word. Now Claude's description is one line that begins "Claude:", on a
  command's card and on a Workflow's. (17S4; seen in the test window on a command's
  card: "Claude: Create empty file".)
- **Lines above the box stayed after their reason was gone**: "Pick an answer for
  every question first" after the card was answered, a line about an attached file
  after the file was taken off. Now such a line asks whether its reason still holds
  each time it is read, and goes when it does not. (17C1, 17C2; by tests.)
- **An opened agent's sheet was lost when the agent was retried.** It stays open now,
  as an "earlier try": see the workflow view above. (17Q1; by tests.)
- **Herdr rang, or did not ring, wrongly around a zoomed pane.** A turn that ended
  within a second after you left a zoomed pane brought no ring, no toast and no Done
  mark, ever. With the agent switched off, a notice could be raised over the pane you
  sat at. Now Herdr is told the turn and its end when the ring is due, and "you can
  see this pane" also asks the app whether the window is in front and the tab shown.
  (17A1, 17A2, 17C3; by tests.)
- **The line of a workflow's end landed up to a second late**, so Claude's answer
  could begin before it. Now it lands a tenth of a second after the news. (17D1; by
  tests.)

From pass 16:

- **Typed words lost at a "no".** A server's request that takes no words (a link to
  open, a request with no fields) was declined by Esc, by its Decline button or by
  Enter, and the words in the box were gone: not sent, not kept. Now such a "no"
  leaves the box alone, and Enter there says why nothing went. (The high finding: 16R1.)
- **Answers dropped at Skip.** On a card with two questions, an answer typed in the
  box and held on the card was dropped when the card was then skipped. Now the typed
  answers come back to the box, with a line that says so. (16R2)
- **A Workflow card cut the args at 200 characters**, with nothing to open the rest:
  you approved a run whose inputs you could not read. They show whole now. (16H1)
- **A run started again showed the other run's result**: the first run's row took the
  resumed run's result when read back, and the resumed run's end could show the first
  run's. Each row is now told only from what its own run left. (16Q1)
- **Herdr rang "done" over a zoomed pane you were looking at**, with a toast and a Done
  mark, where the pane was at rest or a card waited. Now a zoomed pane tells Herdr
  nothing while its window is in front and its tab is shown. (16A1; by tests.)
- **A run's log grew with the square of its agents** (16 MB at 150 agents, 65 MB at
  300), and a pane opened during the run was sent all of it. Now the helper logs only
  the rows that changed: 0.67 MB at 300 agents. (16P1)

The rest of pass 17, in a sentence: a run of thousands of agents keeps its list whole
and a pane opens on it fast, a Workflow card with very large or very deeply nested args
stays quick, an agent's file with broken lines still opens its other steps, a name the
pane has no word for stands in quotes on a card, an entry with no start reads "queued"
where it read "running 0ms", and the words of the cards got a file of their own
(`mod/askwords.js`).

The rest of pass 16, one line each:

- The line of a task's end and a long text a run returned show `&`, `<`, `>` and line breaks as they were written.
- Esc on a card under an open sheet closes the sheet first; it used to say "no" to the card and leave the sheet.
- On the Mac, an Enter pressed while a paste was still being read no longer answers a card that arrived in that wait.
- "Finished" rings only where a turn ended, not where a card went away by itself. A stand-in terminal that could not be ended (its machine was away) is ended later.
- A run of thousands of agents draws its row fast; a run's file over 4 MB is not read.
- Nothing to see: the workflow's rules got files of their own (`mod/workflow.js`, `mod/tasks.js`); the tests lens of pass 15 found 65 breaks that no test noticed, and 63 of them have a test now.

### What the twelfth install brought

All of it is in your panes since the twelfth install (2026-11-22). One line each; the longer
list is under "More that came with the twelfth install".

The text box and the "!" shell line:

- The "!" you type first is a mark beside the box now, not a character in it. Backspace or Esc in an empty shell line leaves it; Enter in an empty one sends nothing.
- A "!" line entered while a card waits runs, and the card keeps waiting. It used to be the card's "no" with those words, and ran nothing.
- What a "!" line printed shows `&`, `<` and `>` as they were, also after a reload and in a terminal that resumes the conversation.
- A long paste that begins with "!" or with a command's name is a message. It never runs.
- Words the pane itself puts back in the box above what you typed since stand there as a folded token, with a line that says so. They can no longer run as a shell line or a command together with your words.
- A command or a "!" line that could not go while you typed something else is kept: ↑ in an empty box brings it back, also after a reload.
- A message whose sending got no answer comes back to the box. When the log shows it arrived after all, only its own lines leave the box, and nothing goes twice.
- A paste you deleted from the box is gone. It could ride out in a later message.

Keys in forms and sheets:

- In a field of a form or of a sheet (a server's form, `/rename`) the pane's own keys no longer act behind the field. Shift+Tab goes to the form's field before; it used to change the permission mode.
- With a sheet open, Ctrl+O and PgUp / PgDn pressed in the box no longer unfold or move the conversation behind the sheet.
- Enter after Shift+Enter sends at the first press.
- A key that is still held down answers nothing new: not after Ctrl+Enter, not after naming the conversation, not in a sheet that just opened.
- Digits typed fast in `/rename`'s field all arrive.

Cards:

- Esc or a click on "no" no longer takes a shell line that stands in the box for the words of the "no".
- A "no" whose answer could not be sent brings your typed words back, also across a reload.
- A Write that changed nothing says "no change"; one over a large file whose changes Claude Code could not work out says "N lines written".

The workflow row:

- The row of a Workflow call shows how each agent stands and what it does now, each phase's count, the run's totals and its script; an ended run stays in "Background work". Also: what the run returned shows as it ends, the permission card of the call shows the script as code, and a click on an agent's line opens that agent in "Background work". All seen with real runs on 2026-11-22.

Quoting and selection:

- After a double click on a word the Quote button comes up at that word. It came up where the pointer was let go.
- In the "Conversation" sheet (`/status`) and the other lists of facts, a click on a row copies its value and says "Copied". Such text takes no selection.
- A quote never attaches a file through an "@" in it, and is refused while the box holds a command or a "!" line.

The helper and its files:

- Claude Code's file tools and its sandboxed commands cannot write in my-claude's own folder (`~/.local/state/my-claude`). A red line says so at a start where Claude Code does not hold that rule.
- Where one of its own files or folders is a symlink, a pipe or a second name of another file, the helper refuses it and says what to remove.
- A conversation read back shows its earlier history also behind a compaction made in the middle of a turn. It was cut there.
- After a reload the pane asks its first calls again after a few seconds instead of waiting them out: 3 to 6 s where it was 11 to 67 s.
- `/terminal` hands the pane's model, mode and config to the terminal's Claude Code, and is refused where the terminal would show or change the wrong conversation.
- A "!" line is ended whole at its limit, with everything it started, and says "(stopped after 120s)". Of a huge output only the start and the end are kept.

### Waiting for you

Each item says what happens if you say nothing ("By default").

1. **The twelfth install is in your panes (2026-11-22, 14:45): look at it.** You asked
   for it before a review pass came back clean. `herdr-app check` passed and the live
   app's `errors` stayed empty. What you may meet first is under "What the twelfth
   install brought" above. By default it stays. If something is off, the build before
   it is commit e282bf2.
2. **The thirteenth install.** It brings everything under "What changed since the
   installed build". By default it is made after a review pass came back clean, with
   the repo's tree clean and your conversations at rest (the install reloads open
   panes). Pass 17 was not clean, so it waits for pass 18 at least. At your word it is
   made sooner, as the twelfth was.
3. **Two keys for a native pane by a split key (FB5).** keys.json is your file: the
   session does not edit it without your word. The suggestion is `cmd-alt-j` (beside,
   to the right) and `cmd-alt-shift-j` (below): the block is under "How to try it",
   and was checked again against the rebuilt code on 2026-11-23. Not `cmd-alt-d`:
   macOS hides the Dock with it. Any free chord will do. The keys work only after the
   thirteenth install. By default no key is added, and such a pane opens only by
   command.
4. **Run the backup, or say that the session may.** The session has NOT run it since
   2026-11-21. For most of 2026-11-22 it could not push (ssh was denied in its
   sandbox). The sandbox was switched off that afternoon; the session has not pushed
   without your word. By default nothing is pushed, and GitHub has only what you
   pushed yourself.

   ```bash
   ~/Code/herdr-my-claude/tools/backup.sh
   ```

   It pushes a filtered copy of the history to your private GitHub repo
   `dorshinar/native-claude-herdr`. The scratch repo has no remote on purpose: a plain
   `git push` from it would send the history as it is.
5. **Take `~/.local/state/my-claude` off the Claude Code sandbox's write list.** It was
   added for this work. While it is there, a sandboxed command of a Claude Code session
   may write into the folder your panes' helpers run from. You switched the command
   sandbox off on 2026-11-22, so this matters only when it is on again: run it before
   then. By default the entry stays.

   ```bash
   t=$(mktemp) && jq '.sandbox.filesystem.allowWrite -= ["~/.local/state/my-claude"]' ~/.claude/settings.json > "$t" && cp "$t" ~/.claude/settings.json && rm "$t"
   ```
6. **Seven decisions.**
   - Two native panes in one tab have one name in Herdr's list of agents: the space and
     the tab ("probe · 1" twice, seen in the test window). Both read "Claude Code" and
     the same folder until each conversation has a title. If you want, a conversation
     without a title could show the opening words of its first message there. By
     default it is left as it is. (17A3 in the ledger. Not verified: what Herdr draws
     from that line.)
   - How long an Enter waits for a paste: 1.5 seconds. An Enter pressed while a paste
     is still being read goes if the paste lands within that time. Past it nothing is
     sent, and a line says "Not sent: the paste is still being read. Press Enter again
     once it is in the box." A slow read, as of a large screenshot, then costs a second
     Enter. By default 1.5 seconds stays. You can ask for another number.
   - Should a "!" line make Claude answer afterwards? The terminal's does by default
     (Claude Code's setting `respondToBashCommands`). By default the pane's goes on
     starting no turn. (15Q2 in the ledger.)
   - The workflow view's further parts: a `/workflows` sheet of the conversation's past
     runs, and Stop from the row. By default neither is built. (FB3.)
   - What exactly was "weird" in selecting by double click and drag, and where: Claude's
     text, your own message, a code block, the box? And is `/quote auto` on there?
     Found so far: the app's text view does not carry a double click's selection on
     with the drag (a plain drag selects rightly), and the pane's misplaced Quote
     button is fixed. By default nothing more changes. (FB4.)
   - Backspace at the start of a shell line that has a command does not leave the shell
     line, as Claude Code's own box does. It cannot be done in the UI kit: the kit does
     not say where the cursor is. Today: empty the line, then Backspace or Esc. By
     default it stays so. (FB1.)
   - A run of an hour reads "Idle" in Herdr's sidebar while Claude itself rests. No
     defect: Herdr's status has four words and none for background work. Whether to
     ask Herdr's author for one is your call. By default nobody is asked and it stays
     "Idle".
7. **Things only you can look at.** By default each stays unseen, and stays on this list.
   - The Mac's keys that nobody could press for you: Cmd+V in a field of a form or of a
     sheet, and Cmd+V in the find bar.
   - After the thirteenth install, with the two keys added: your own key held down for
     a split. Whether the app repeats a bound chord while it is held was never seen.
     By tests each repeat gives one conversation.
   - After the thirteenth install: a split in a remote space (a tab whose machine is
     the cloudtop). The mod then reads that machine's layout document, which was not
     tried in the app.
   - After the thirteenth install: Cmd+V of a large screenshot, then Enter at once.
     Does the message go, or does a line ask for a second Enter? (The 1.5 seconds of
     item 6.)
   - After the thirteenth install: a zoomed pane and Herdr's ring. While you look at
     the pane it stays silent toward Herdr: a card that comes, or a run that ends,
     should bring no ring, no toast and no Done mark. A change of tab tells Herdr.
     When you leave the pane just before its turn ends, Herdr should ring once
     ("working", then "idle", about a second apart).
   - After the thirteenth install: lines above the box that were seen by tests only.
     "Not sent: the card above takes no words. Accept or decline it first (Esc
     declines it)." (Enter on words under a server's request that takes none.)
     "Skipped: what you typed as an answer did not go. Your words are back in the
     box." (Skip on a two-question card after a typed answer.) "Not sent: the paste
     was still being read. Press Enter again." and "Not sent: the paste could not be
     read. Press Enter again to send without it." (Mac: Enter during a slow or failed
     paste.) "Not sent: what Claude asks above arrived after you pressed Enter, while
     the paste was being read. Your words are still in the box." (Mac: a card came in
     that wait.)
   - After the thirteenth install, if a run ever shows them: "paused" on a workflow's
     row, an amber "blocked" beside an agent, "earlier try" on a retried agent's
     sheet, "waiting · resets in …" on a run that waits for the usage limit. No real
     run has shown any of them here.
   - The second test window on the Mac is still open, as far as known (it was last
     looked at on 2026-11-21). It has a tab "real" with a Claude Code of yours in a
     terminal; it was left alone. `tools/mac.sh down` closes the window.
   - A pane whose props name no `machine` runs its helper on the computer the app is
     on, even inside another machine's tab (a pane opened without props takes the
     space's machine). Whether that should change is yours to say: it would move where
     existing panes of that shape look for their conversation. By default it stays.
8. **Older items, still open.**
   - `tools/my-composer-standin.patch`, not applied. Right after an agent jump to the
     pane, the first one or two characters can go into a box of my-composer that nobody
     sees (under the unseen terminal that stands in for the pane in Herdr's agent
     list). The patch makes that box pass them on to the pane. Changing your mod needs
     your word.
   - `tools/my-spaces-status.patch`, applied to the working tree of `~/Code/dotfiles`
     on the Mac on your word (2026-11-18), not committed. It shows a pane's status in
     the sidebar. Herdr itself knows the pane's state since the pane is one of its
     agents, so it can go. Revert it there with `git apply -R` of that patch, never
     with `git checkout`, which would drop your own changes in the file.
   - Leftovers that may be deleted when the work is done: `/tmp/mc-*` and `/tmp/p9-*`
     to `/tmp/p17-*` on the cloudtop (and what pass 18's reviewers leave under `/tmp`),
     and the test slots (`sbx-*`, and the fixers' own, which the ledger lists) under
     `~/.local/state/my-claude/slots/`.
   - The machine's memory guard, which cut one of your turns on 2026-11-19: see "The
     turn that was cut" below. What to do about it is the machine's, and yours to decide.
   - Renaming the project (the repository, `my-claude`): later, your word.

### What is next

1. Pass 18. It looks at what pass 17's fixers changed, which no reviewer has seen
   since: the rebuilt pane by a split key, the Enter after a paste, the removed status
   line. All eleven lenses run. The tests lens runs last and alone, and covers the
   fixes of passes 16 and 17: it ran in neither. (PLAN.md has the table of passes.)
2. The thirteenth install, on three conditions: a pass that came back clean; a clean
   tree in the repo (the install copies whatever `mod/` holds, so never with a fixer's
   branch half merged); none of your conversations running (the install reloads open
   panes). Or sooner, at your word.
3. Your answers to "Waiting for you", all at once, as you asked.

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

A native pane in the same tab, as `cmd-d` and `cmd-shift-d` make a terminal (FB5): two
more keys to add there. The chords are a suggestion: take any chord that is free in your
keys.json. Not `cmd-alt-d`: macOS hides the Dock with it. keys.json is yours: the session
does not add them without your word.

```json
"cmd-alt-j": { "command": "pane.split", "args": { "direction": "right", "mod": "my-claude", "props": { "new": true } } },
"cmd-alt-shift-j": { "command": "pane.split", "args": { "direction": "down", "mod": "my-claude", "props": { "new": true } } }
```

Each press opens a new conversation beside the pane you are in, starting in its folder
(a terminal's folder, or the folder of the conversation in a native pane). Several
presses give several conversations. They need the thirteenth install. The installed
build does not know `"new": true`: there such a pane goes by its tab, as a pane without
props does, and beside a native pane it shows that pane's conversation a second time.

With explicit props (scripts, a second native pane in the same tab, continuing a session):

```bash
herdr-app do tab.new --name claude --mod my-claude \
  --props '{"slot":"wz-123","cwd":"/path/on/that/machine","machine":"dorshinar-herdr","resume":"<session id>"}'
```

- `slot`: a name of your choice (a-z 0-9 - _, up to 28), one per pane. A pane opened without
  props is known by its tab, so only one prop-less native pane per tab; more panes in a
  tab come by the two split keys above (`"new": true` makes the pane a slot of its own;
  from the thirteenth install on).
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

This is the repo's table, which `/help` draws. The installed build has the same rows.
One key does something else there: Esc with the keyboard on a card, under an open
sheet, says "no" to the card and leaves the sheet; in the repo it closes the sheet
first.

The pane's own commands (`/help` lists them): `/clear /resume /model /mode /plan /context
/usage /copy /export /rewind /fork /continue /tasks /background /diff /mcp /permissions /hooks
/memory /skills /agents /output-style /cd /add-dir /worktree /btw /terminal /status /stop
/exit /restart /plugin /config /stats /release-notes /todos /sandbox /chrome /color /rename
/agent /quote`. Everything else that starts with `/` goes to Claude Code, except its
screens that only the terminal has (`/statusline`, `/login`, …: the pane says so). `/copy 2` copies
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

## What the installed build has

The mod was installed eleven times on 2026-11-19 (`tools/install.sh`), each time at a
moment all your conversations rested; each time `herdr-app check` passed and the live
app's `errors` stayed empty. The last build of that day (22:59, commit e282bf2) has the
first five review passes' fixes and what you asked for that day. The twelfth install
(2026-11-22, commit 123717d) added what "What the twelfth install brought" and "More
that came with the twelfth install" list. What you notice in it since 2026-11-19:

- **The pane is in Herdr's Agents list** (working, needs you, done, idle, with the
  conversation's title).
- **Which conversation a tab has is kept safely.** The app's storage for a mod loses
  records (two of your four tabs were no longer in its file). The records now live in
  the app's shared state (`shared.json`, `my-claude.tabs`); all four are there. Drafts,
  long pasted texts (what "[Pasted text #1 +16 lines]" stands for) and a message on its
  way are kept one file each under `data/my-claude/kept/`. Not yet seen live: a start
  of the app with this build; after your next restart the three tabs that still exist
  should show their conversations.
- **"of 600k"** on the context meter is your own `autoCompactWindow` setting, not the
  model's window: `/context` says so, and the meter keeps that one number.
- **Quote**, **Send now** (Ctrl+Enter), **the agents' steps** in "Background work",
  **ghost text**: see "Asked for on 2026-11-19" below. **Ctrl+G** takes the keyboard to
  a waiting card and back.
- **Keys answer only what you meant.** A digit answers a card only while the keyboard is
  on the card (Ctrl+G brings it there past a draft), or on the pane with the box empty;
  typed in the box it is a letter. Enter answers a card only when pressed alone. Enter
  held down does not send what it only picked.
- **Restarts are quiet.** A restart brings no old drafts and no "Back in the box" for a
  sent message; a sleeping conversation is not woken by the pane's own clock; a pane
  does not make up a new conversation when the app's lists are late; closing a pane
  removes its draft's files (a quit and a reload keep them).
- **Long texts are whole**: your words and Claude's up to 500,000 characters, and a
  message or an answer over 16,000 characters also after a restart of the helper.
- Also: a command run by a Claude Code in a terminal cannot drive a pane's helper;
  "Show earlier steps" in an agent's steps; a loop that stopped with its Claude Code
  says so, with the /loop line to send again; a large diagram stays source until "Draw
  it"; a row too slow to draw has "Fold it" / "Try again".

The layout document got one zero-size block per native tab (two writes, nothing else
changed; compared block by block). Backups from before: on the Mac
`~/.cache/my-claude-backups/before-install-1119.HfX3po/` (the mod folder, layouts, keys),
on the cloudtop `~/.cache/my-claude-backups/doc-{cloudtop,mac}-20261119-121235.json`.
`/agent off` in any native pane takes the stand-ins out; `tools/standin-clean.py` cleans
by hand. One line was changed in the Mac's build that day without waiting for you (a
digit typed in the box answered a waiting permission card); the file as it was is
`~/.cache/my-claude-backups/main.js.before-digit-hotfix` on the Mac.

## More that came with the twelfth install

Beyond the short list at the top ("What the twelfth install brought"), in the words of
what you see. All of it is in your panes. The ledger has
every item, pass by pass (passes 5 to 15).

- **Sending, and what comes back.** Messages a Stop gives back stand in the box in the
  order you typed them, and sent again they go (one was swallowed). A message you typed
  ahead comes back to the draft when Claude Code ends, tab shown or not, and also when
  the helper is killed and started again. A message never goes to a Claude Code started
  after the one it was written for ("Not sent: Claude Code was started again
  meanwhile", the words back). A word you type again after its message arrived is
  yours. A sentence that begins with a path ("/tmp/out.png looks wrong") is always
  words. A blank before a pane command or before "!" makes it words (" /clear").
- **"!" lines.** One whose answer was lost is not run a second time. One on its way
  when the pane is reloaded comes back as a line and runs once. A failed one no longer
  overwrites what you typed meanwhile; ↑ recalls it. Its output attaches none of the
  files it names with "@". With a file attached it is not run under a card: it stays
  as typed, with a line that says why.
- **Commands.** `/terminal` hands no old "bypass permissions" of a sleeping conversation
  on, and is refused right after "Go back" or `/fork` ("send a message here first") and
  when the conversation is already open in a terminal whose Claude Code still runs. A
  "Go back" whose point no longer holds is dropped with a line; the Rewind list shows
  the messages from before the last compaction dimmed (only code can be restored
  there). `/fork` says that the pane goes on in a copy. `/add-dir` no longer holds the
  pane while Claude Code is slow to answer.
- **Lists and rows.** The "@" list leaves out files whose names Claude Code would read
  as two files and says how many. The mode control shows what the next start will get.
- **Herdr's agents list.** A turn cut off from outside is "Needs you" until you show
  its tab, and the pane rings no "done" for it. Closing both of two panes on one
  conversation leaves no agent behind. An agent for a closed pane on another machine
  leaves the list within a minute. Each native pane replaces its stand-in once more
  when its tab is next shown (two layout writes).
- **The helper.** Its source reaches the cloudtop by file (it rode in one command
  argument and was 16 KB short of the size Linux refuses, after which no conversation
  would have started). It survives a disk that is full for a moment. The rule that
  keeps Claude Code out of my-claude's own folder goes on top of your own `--settings`,
  which reach Claude Code exactly as you wrote them; a command outside the sandbox or
  an MCP tool can still write there, where your mode and rules let it through.

The new way the helper reaches a remote machine (pass 6) was tried over a real ssh hop
on 2026-11-21, in the Mac's second Herdr: the helper was placed on the cloudtop, a turn
ran and streamed back, no red line. Not tried there: a paste, a picture, a "!" line, a
dropped link. From 2026-11-21 until the afternoon of 2026-11-22 every command of this
session ran in an OS sandbox (the machine's managed settings): the tests were green in
it. You switched it off that afternoon.

## The turn that was cut on 2026-11-19, and the machine's memory

At 20:27 your wz-141213 turn was cut, and not by the pane. The machine's memory guard
(`systemd-oomd`) killed the herdr-core unit that held the pane's helper, its Claude
Code, six of your own terminals and three stand-ins; my fixers' test runs were beside
it. Since then at most two agents work at a time, and a test run uses six processes.
The cloudtop's memory balloon makes the same pressure many times a day, so it can
happen with your type check alone. Yours to decide: the guard's limit for your user
service (50% for 20 s now), herdr-core's holder units marked to be avoided by the
guard, or the balloon itself. The ledger has the journal lines and the numbers ("What
ended Dor's wz-141213 turn", "The balloon again, seen whole"). In the installed build
the pane says of such a turn that it was cut off, and the header's cost goes on.

## Known and not yet fixed: the slow opening after a reload

After the mod loads anew (an install, a start of the app) your pane of a long
conversation stood on the bare mark for a quarter of a minute and more, and was at the
conversation's end only after about a minute. It is not the log's size and not the
link: a copy of the wz-6174 log (3.9 MB) in a pane with props is at its end in 0.6 s on
the cloudtop and in 1.4 s on the Mac through ssh. What is slow is particular to a pane
without props on your window, which I may not start in a sandbox. So each pane writes
how its own opening went (`~/.config/herdr-app/data/my-claude/opening-<slot>.json` on
the Mac). The first record (2026-11-21, 08:41, the installed build): a log of 1.74 MB
stood at its end in 2.2 s, nothing slow, no call dropped. The likeliest cause is fixed
since the twelfth install (the first calls asked again: at the top). The records your
panes wrote since then have not been read yet.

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
  it returned, its script. Seen with live runs of three agents, and with the second of
  them: what the run returned shows as it ends, not only after a reload; the permission
  card of the call shows the script as code; a click on an agent's line opens that agent
  in Background work, with what it was told, its steps and its last words read from its
  own file ("Read again" while it works: by tests, not seen live). Not from this pane:
  skip or restart one agent, pause a run. In the repo since, not installed: the card
  shows the args whole, a failed "Read again" says so, a paused run says "paused", a
  retried agent's sheet stays open as an "earlier try", a run that waits for the usage
  limit says until when.)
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
- **MCP elicitation** is a real form (text, number, choice, yes/no).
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
  copies it and a Quote button comes by the pointer for half a minute (since the
  twelfth install, after a double click: at the word). Typing then puts the quote into the box
  first, as `> …` at the cursor, then what you type; the button, Ctrl+Q and `/quote` do
  the same without typing; nothing is sent. A code block: its Copy button, then Ctrl+Q.
  A whole message: the quote icon under yours, or at the end of the line under Claude's
  answer. Esc, a scroll or a click in the conversation drop the offer; Cmd+Z in the box
  takes a quote out. Selecting copies, as in the terminal: the app does not tell a mod
  what is selected, so the pane has macOS press Cmd+C, and **macOS asks once to allow
  Herdr under Privacy & Security → Accessibility** (and Automation for System Events).
  Not allowed: the hint says to press Cmd+C yourself, and the rest is the same.
  `/quote auto off` stops the copying, `/quote auto` tries again.
- **Send now.** A message waiting while Claude works has "Send now" beside its ×, and
  Ctrl+Enter (Ctrl on a Mac too) sends what waits, or the words in the box, at once. What
  Claude waits for (a long command) goes on in the background, as in the terminal; an
  answer it is writing is cut where it stands. Other waiting messages and background work
  are left alone.

## From the second and third review passes (in the installed build)

Eleven reviewers each time, each with one lens: about 95 findings, then about 170, all
fixed with a test that fails without the fix. PLAN.md has the table of all passes.

- **Only your own key approves, trusts or changes the mode.** No command answers a card;
  a `mode` sent from outside (`herdr-app do my-claude.mode`) needs the keyboard in the
  pane; bypass cannot be bound to a key. A key held down answers nothing: not the Enter
  that sent a message and is still down when a card or the trust question appears, not
  a digit that repeats.
- **The card shows what you approve.** A long command or diff opens 50 lines at a time
  on a card, 100 in a row, with line numbers and colours, and always says how much it
  does not show; the card's buttons stay on screen. A call that runs outside the
  sandbox, in the background, or replaces every occurrence says so; a file's whole path
  is named; hidden characters in a command (a right-to-left override, zero width) are
  written out; the "Always allow" rule is bounded; PgUp PgDn read a long card; a "no"
  carries pasted text whole and keeps what was attached.
- **One Claude Code per conversation.** /clear or /resume in a sleeping pane used to start
  two; /terminal hands over only once the first is gone; a pane told to resume asks
  first; nothing starts beside a terminal's Claude Code.
- **Trust.** "Trust and start" tells Claude Code in a short start of its own, so the
  project's servers and plugins are there in the first conversation; that start runs none
  of the project's servers or hooks itself.
- **Sleeping and broken links.** A long sleeping conversation is shown whole. A link that
  hangs says "Not connected". A helper that died leaves no stale card; one that was
  frozen (the machine slept) goes on where it was, a question still waiting. A message
  on its way when the pane closes comes back to the box with a line saying it may have
  arrived; a cancelled queued message returns to the pane that sent it, with its
  attachments.
- **Rows.** Each row is a view of its own, drawn again only when it changed (a frame on
  a conversation of 40 diffs takes 2 ms instead of 24). Long output opens in pages and
  find reaches all of it; an agent with fifteen open edits shows the newest whole and
  "Show N more lines" on the rest; a picture in a tool's result shows; paths under the
  home folder show as `~`; nested secrets in /config are hidden.
- **Speed and scroll.** Idle and waiting panes stop redrawing; "@" file search is three
  to eight times faster in a large repository; a conversation's log starts over at a
  turn's end once it is past 30 MB (the pane shows the same rows). Opening a fold at the
  end keeps following; "Show earlier" and PgUp keep your place; "Latest" shows exactly
  when the end is out of view.
- **The helper.** Claude's own commands cannot reach it, even through a child left
  running (Linux); git is run with hooks and fetching off, and not at all in a folder
  nobody trusted.
- **The agent stand-in.** `/agent off` (and `on`) turns the stand-ins off for every pane
  and `/status` says since when and why. In a tab whose first pane is a native one an
  agent jump lands in the pane you pressed for. A pane whose tab is not shown turns Done
  within seconds of its turn's end. If the layout ever goes wrong because of the
  stand-in: `tools/standin-clean.py` takes every stand-in block out (`--dry-run` first).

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
| File view, `/diff` sheet | yes | yes, over ssh (file read from the cloudtop) |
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
  conversation should appear (best after the next install).
- **A long real session** (`/resume` one of yours): the app interrupts a view that takes over
  about 50 ms to draw, so the transcript draws 40 rows and pages older ones. If you ever
  see "This view could not be re-rendered", tell me. The pane's own line for a row the app
  cut twice is "This row took too long to draw." with "Fold it" or "Try again".

## Known gaps

- The shell line: Backspace at the start of a shell line that has
  a command does not leave it (empty the line, then Backspace or Esc); the placeholder
  "Ask Claude…" stands beside the mark in an empty shell line; ↑ does not walk the
  earlier prompts from an empty one; a "!" line with a file attached goes to Claude as
  words; a "!" line makes Claude answer nothing (your decision, at the top).
- Selection: Claude's text takes a selection. Your own messages, code blocks, tool
  output and sheets are the pane's own drawing and take none (a code block has its Copy
  button; a sheet's fact copies by a click). A double click held
  and dragged on selects no more than the word: that is the app's text view.
- With a sheet open and the keyboard in the box (the help sheet, the side question) the
  box's own keys stay the box's (Shift+Tab, Ctrl+R): on purpose.
- Sidebar status: Herdr itself knows a pane that is one of its agents; only a pane that is
  not (`"agent": false`, or `/agent off`) publishes `shared("my-claude.status")[slot] =
  { status, space, tab, … }` in Herdr's own words (working, blocked, done until looked at,
  idle) and takes it back when it closes. Your `my-spaces` reads it since 2026-11-18
  (`statusOf(w)`, 13 lines: the patch of "Waiting for you"). A run that goes on in the
  background while Claude rests reads "Idle": Herdr's status has no word for
  background work.
- Workflow runs: a run read back without its file (the file removed, over 4 MB, a
  copied conversation) is missing from "Background work", and a failed one shows no
  error line; the row itself still reads right. After a reload the first of two runs
  (one started again) has no list of its agents. Not from this pane: skip or restart
  one agent, pause a run. In the repo's build: an agent's earlier try stays only if
  its sheet was open when the agent was started again, and after "Open the new try"
  there is no way back to it.
- Several native panes in one tab (the split keys, in the repo's build): after a reload
  both boxes look focused. Two such panes have one name in Herdr's list of agents
  until each conversation has a title (your call: "Waiting for you"). A split pane
  that could not get a conversation of its own says "This pane has no conversation of
  its own. Close it, or press the key again." Not tried in the app: your own key held
  down, a split in a remote space, the app's start with such a pane half made (by
  tests only).
- Vim mode: not wanted. No list of MCP resources in `@` (the protocol gives a host none;
  `@server:uri` typed by hand works, Claude reads it with its tool). Plan rate limits could
  not be tried (they show in `/usage` when the account has them).
- Scroll keys go by your messages, not by screenfuls: the UI kit can only bring an element
  into view.
- The agent: its stand-in is a real terminal (`hc ls` shows it); `pane.go` stops on it for a
  moment; 8 px gap at the tab's edge; after an app restart a tab not yet shown follows its
  conversation within seconds once any native pane is shown; with none shown it stays as
  it was. Tried on the Mac in a second Herdr (2026-11-19), and in your window since the
  first install. Herdr drops what is typed in the first 50 ms or so after an agent jump
  (one to three characters at a script's speed).
- In your layout the pane frame is my-composer, which draws its head line ("my-claude") in a
  60 px band under the pane.

## Where things are

- Source and tests: `~/Code/herdr-my-claude` on the cloudtop. `tools/test.sh` runs lint,
  the node tests with a timeout and the python tests; all pass there (2026-11-23: node
  3737, python 1229; the python ones take two to four minutes). The
  python tests also passed
  on the Mac's Python 3.9 on 2026-11-19; today's were not run there.
  `tools/install.sh` copies `mod/` to the Mac and touches the link so open panes reload.
- The test app on the cloudtop: `tools/sandbox.sh up|shot|sync|down`, keys with `tools/x`.
  It is running (display :97, core session `mc-sandbox`) with a live test session in
  `/tmp/mc-fx` and fixture tabs; `tools/sandbox.sh down` stops it.
- The second Herdr window for tests on the Mac: `tools/mac.sh up` starts it,
  `tools/mac.sh down` closes it (its home is `~/.cache/herdr-my-claude-test` there). It
  was started again on 2026-11-21 and left open, with your tab "real" in it.
  `/tmp/herdr-my-claude-test` on the Mac is an older leftover, safe to delete.
- The backup: `tools/backup.sh` (see "Waiting for you").
