# Where it stands

Last written on 2026-11-25, with the repo at commit 7b342b2 (00:42 UTC): your panes
have the sixteenth install; the first wave of review pass 26 is done, fixed and
merged; what it fixed, and what pass 25's second wave fixed before it, is in the
repo and waits for the seventeenth install; the Mac has not answered the session
since about 19:40 UTC on 2026-11-24; pass 26's second wave runs. This first screen
and "Today in one screen" are as of that hour.

**Do you need to do anything? No.** You can go on working in your panes: they have
the sixteenth install (the line below). The repo holds a newer build, and it is not
on the Mac yet: the Mac is asleep, by the main session's word (it stopped answering
at about 19:40 UTC on 2026-11-24, 21:40 by its clock, and had not answered at 00:40
UTC on 2026-11-25; nobody looked at the Mac itself). The seventeenth install is
made when the Mac answers and your conversations rest, without asking, as the
sixteenth was. It will be the biggest since the fifteenth: 23 files of the mod
changed. Nothing is to be done by hand. Until then your panes do what "What waits
for the seventeenth install" says, below. One thing to know before you act on it:
the line about Herdr 0.1.18, below. The questions that are kept for you are under
"Questions kept for you"; none needs an answer now.

**Where things stand, plainly.** The older parts of the pane have been quiet for
two passes: pass 26's first wave found only lows there (five in security, four in
the helper, two in performance, one in the agent, three in the protocol), but for
one medium in the box (your next message taken as the answer to a question card
that comes up as you press Enter). What you asked for on 2026-11-24 is another
matter. The folded tool calls with their paging, and Claude Code's own commands
with the terminal, were built in a day and have been mended four times since:
by pass 24's second wave, by both waves of pass 25, and by pass 26's first wave.
Each of the first three mendings fixed what was found and left or made something
else: eight of the nine mediums of pass 26's first wave are in those two things,
and four of them were made by the mending before it. So the last mending went
another way. Each part had ONE fixer. The two parts that kept breaking were
rewritten, each around one design that is written down: the window of the
conversation (which rows a frame draws), and the hand-over to a terminal, which
now goes by what the app lists and the helper says, not by what a pane
remembers. And each got a random walk that plays a person, written BEFORE any
fix: for the window a walk with a mouse wheel; for the hand-over a walk with a
reload of the mod, a second pane and a link that drops. On the code as it stood
they flagged 77 of 80 walks and 64 of 300; after the fixes, none. The test suites
have nothing red and nothing put off, for the first time: node 6,020 tests,
python 1,764. What this does not say: no reviewer has seen these fixes yet
(pass 26's second wave looks at them now), most of it rests on tests and not on
the app, and all of it is in the repo, not in your panes.

**The sixteenth install: made 2026-11-24 at 14:44 UTC (16:44 by the Mac's clock), commit c2e9892.** It brings the fixes of review pass 25's first wave, above all in what you asked for that day (the terminal for `/ship` and its kind; the folded tool calls): a second Enter while a terminal is being opened no longer opens a second one; a terminal whose Claude Code dies at once no longer leaves the pane "in a terminal"; a line that is refused comes back with its pasted text; a click on the line of a long run of tool calls keeps that line in place and one more click folds it back; a run's line tells a server's tool from a built-in of the same name; a permission card says WHO gives the reason it shows. The main session made it without asking, as the fifteenth: your three other conversations idle, no agent running, the build before it saved on the Mac (`~/.cache/my-claude-backups/before-install-1124b.tgz`), `herdr-app check` passed, the app's `errors` empty, the 112 installed files equal to the repo's `mod/`. The helper behind a conversation is replaced when that conversation next rests: until then it runs the fifteenth install's.

**The seventeenth install waits for the Mac.** The repo is ahead of your panes by what pass 25's second wave and pass 26's first wave fixed: 23 files of `mod/` changed after c2e9892 (2,950 lines added, 608 taken out), and the whole test runs are green. What you would notice in your panes until it is made, the heaviest: Ctrl+O while you read further up throws the row you read off the page; the pane can stay "in a terminal" with no terminal open, for good; your next message is taken as the answer to a question card that comes up as you press Enter; "/res" and Enter runs `/clear`; paging up past a long folded run of tool calls, "Show earlier" clicks that do nothing for a while; `/terminal /bug …` with a pasted log is refused and the paste is gone. Each of these, and the rest by weight, is under "What waits for the seventeenth install", in "Today in one screen".

**Herdr 0.1.18 is offered. A caution, not a ban.** The test app shows "Herdr 0.1.18 is ready · Restart"; your app on the Mac may show the same. The pane was built and seen on Herdr 0.1.17. The main session has not yet read what 0.1.18 changes and has not run its looks on it: it will take it in the test app first. If you take it before that, the pane has not been tried on it; say what you see.

The installs before the sixteenth, in short: the fifteenth on 2026-11-24 at 12:10 UTC (commit 3348834: the fixes of passes 19 to 24 and what you asked for that morning), the fourteenth on 2026-11-23 at 14:46 UTC (commit 234e0e5), the thirteenth the same day at 13:18 UTC (commit 6c2235f).

- **Which build your panes have: the sixteenth install** (commit c2e9892, see the line
  above). It has the fixes of passes 19 to 24, the first wave of pass 25, and what
  you asked for on 2026-11-24 (the folded tool calls, Claude Code's own commands in
  the "/" list, a permission card that says why Claude Code asks: all below). The
  repo holds a newer build (commit 7b342b2: 23 files of `mod/` changed after
  c2e9892): it waits for the seventeenth install.
  Nothing in the pane names its build: `/status` names the helper and Claude Code's
  version, not the mod's. To tell, on the Mac:

  ```bash
  grep -c lineBack ~/Code/dotfiles/herdr-app/mods/my-claude/composer.js
  ```

  It prints 4 for the sixteenth install (0 for the fifteenth). The same command
  with `toTerminal` for `lineBack` prints 0 for the sixteenth, and more than 0 once
  the seventeenth is made.
- **New in your panes with the sixteenth install.** By what you notice; each is said
  in full under "What the sixteenth install brought". The sentences quoted here are
  the ones your panes show today; where the seventeenth install changes one, "What
  waits for the seventeenth install" has it before and after.
  - **The terminal for `/ship` and its kind.**
    - A second Enter (or `/terminal`) while the terminal is still being opened opens
      nothing: "Not opened in a terminal: one is being opened for this
      conversation." Before, Enter on `/ship high` cleared the box and showed
      nothing for a second or more; a second Enter then opened a second terminal,
      two Claude Codes on one conversation, with your line twice in the first
      one's prompt. Seen in the test app: `/statusline`, Enter, ↑ Enter at once:
      one terminal, the line typed once.
    - A terminal whose Claude Code ends at once (it is not found, a flag is refused),
      or one the app never lists: the pane takes the conversation back by itself,
      within some twelve seconds of your Enter, and your line is in the box again
      with a sentence that says what happened. Before, the pane
      stayed "in a terminal" for good; after a plain `/terminal` it said nothing.
    - A line that comes back to the box comes back whole: a pasted log behind
      `/bug` is still behind its "[Pasted text …]" token (the token came back as
      words and the pasted text was gone). And the "/" list no longer opens over
      the sentence that says why the line came back; your next key opens it.
    - The terminal opens beside the pane you pressed Enter in, also when you went
      to another tab while Claude Code was still ending here. (It opened over
      whichever pane had the keyboard by then, with your line typed.)
    - `/update` has a row in the "/" list now: "Claude Code's own /restart", marked
      "terminal". Enter opens the terminal with `/update` typed. (It had no row,
      and with the list drawn Enter picked and sent `/update-config`.)
    - Four more commands are refused where the conversation has not the login
      Claude Code offers them to, as `/upgrade` was: `/access`,
      `/install-slack-app` and `/use-case` (a claude.ai login) and `/autofix-pr` (a
      claude.ai login or a Console profile). The pane says so and ends nothing.
      And a login with a Console profile is no longer refused `/teleport` and
      `/remote-env`. The pane now goes by what Claude Code's own program says of
      each command, once it has read it, and by its own table only until then.
    - Where Claude Code itself answers a "/" line that a command is not available
      in this kind of session ("/NAME isn't available in this environment.", and
      its other wordings), the pane's line follows: "/NAME runs only in a
      terminal's Claude Code. /terminal /NAME opens one on this conversation with
      that typed, for you to press Enter there." For every such command: before,
      the pane said so only for `/ship` and the three other names that share its
      sentence. (Not where Claude Code says a setting turned the command off.)
  - **The folded tool calls.**
    - A click on the line of a long run keeps that line where it is. The run's
      first calls come under it, what does not fit is behind "Show later (N
      newer)" under the page, and one more click folds the run back with the view
      as it was. Before, a click on a run of a hundred calls put you at call 64,
      with the line you had clicked gone. Seen in the test app, on "26 tool calls:
      TaskCreate ×26".
    - A run's line names a server's tool with its server: "notion search (notion)
      ×2". So a server's tool that is called "Read" reads "Read (server) ×2" and is
      counted apart from the built-in Read (the two were summed as "Read ×3"). A
      line names twelve kinds at most, then "… N more".
  - **Cards.**
    - A permission card says WHO gives the reason. Under the command, the pane's
      own line first ("A check of Claude Code's own says:", "A hook of the plugin
      "x" says:", "The classifier of auto mode, a model, says:"), then the reason
      on a line of its own, in quotation marks. In bypass mode "Asked in bypass
      mode too." stands before them as a line by itself. A rule reads "A rule from
      your user settings is involved:" and, under it, ""Bash(rm:*)"". A call that
      is a plugin's own is headed "The plugin "tidy" asks: …".
    - A card is answered once. A double click on "Deny" no longer writes "Not
      answered: the question was already answered (or taken back)." over an answer
      that had counted, and no longer puts the words of your "no" back in the box.
  - **The mode chip stays right through `/clear` and `/restart`.** It said "ask" for
    about a second where the conversation is in another mode, and a Shift+Tab in
    that second went on from the wrong mode. This one is the helper's: it holds
    for a conversation once its helper is replaced, which is when it next rests.
  - Smaller: a `Read`, Write or Edit whose path arrives in a shape the pane does not
    expect shows that path as text (the row showed nothing of it); in the old look
    (`/tools open`) a group you unfolded stays unfolded when a slow call of the
    turn before ends late.
  - Nothing you would see unless you run the tests: a test of the suite that walks
    fresh random seeds no longer goes red by itself (about one run in forty did),
    one test no longer ends at its 30 seconds below a pane's helper, and
    `tools/test.sh` now ends what it runs when it is told to end.
  - By tests, but for the two looks named above. Not seen in the app: the refusals'
    sentences, a line coming back with its paste, `/update`, a login that lacks,
    the card's new lines, the chip through `/clear`.
- **From the fifteenth install (2026-11-24, 12:10 UTC), as it stands now.** Each is
  said in full under "What the fifteenth install brought".
  - **Tool calls are folded (your ask, FB11).** Every plain tool call is one line,
    and none opens by itself. (A plan to approve, a question, a workflow's run and
    an agent's steps show as they did.) Three or more calls and thoughts in a row,
    with none of Claude's words or yours between them, become one line: "14 tool
    calls, 1 failed: Bash ×8, Read ×4, Edit ×2". The counts are grouped: "5,000
    tool calls". A call that runs, one that failed and one that waits for you stay
    in sight. A click unfolds a line, Ctrl+O all of them. `/tools open` gives the
    old look back, `/tools folded` the new one. By tests; seen drawn in the test
    app: one run's line and the click on it, no more.
  - **Claude Code's own commands are in the "/" list (your ask, FB9: "/ship").** The
    pane reads them from Claude Code's program and shows those that only a terminal's
    Claude Code has as a third group, marked "terminal". Enter on one hands the
    conversation to a terminal that takes the pane's place, with your line typed into
    its prompt and NOT submitted: press Enter there. When you quit Claude Code there,
    the pane takes the conversation back by itself. What it is NOT: such a command
    does not run inside the pane. Claude Code itself refuses that in the kind of
    session the pane runs. Seen in the test app, with `/statusline`. With it:
    - You quit Claude Code in the terminal at its question (trust in a folder),
      before its prompt came up: the pane is back within seconds, your line is in
      the box again, and the clipboard is as it was. The line over the box says
      "Not typed: Claude Code ended in the terminal before its prompt came up. Your
      line: /statusline". Seen in the test app.
    - Enter on `/theme` and the like opens the terminal in a pane's first seconds
      too, before the pane has read Claude Code's commands. By tests.
    - `/upgrade` and its kind need a claude.ai login. Without one the pane says so
      ("/upgrade needs a claude.ai login; this conversation has none.") and ends
      nothing. By tests.
    - A name with ":" or "_" in it (`/ship:steward`) cannot be typed for you: Herdr
      cannot press those keys in a terminal. The terminal opens, and the pane says
      the line for you to type there.
    - The terminal no longer inherits the markers of a Claude Code session ("Transcript
      saving is off"), and the mode chip is right from the first frame when the pane
      is back. Both seen in the test app.
  - **Why you were asked for permission in bypass mode (FB10).** Two cards, both for a
    command of one of the session's agents that wrote a file from the command line
    (`cat > file <<'EOF'`, with code in it). Claude Code has a check of its own for a
    command that holds a brace beside a quote character, and bypass mode does not
    skip it. The agents are told to stop writing such commands: they write files with
    the Write tool and run code from files. And the card says why. As it reads since
    the sixteenth install, under the command, five small lines: "Asked in bypass
    mode too.", "A check of Claude Code's own says:", ""Contains brace with quote
    character (expansion obfuscation)"", "A rule from your user settings is
    involved:", ""Bash(rm:*)"". The card names the rule and says nothing of what the
    rule does. By tests; such a card was not seen drawn.
- **What your panes did wrong until the fifteenth install, and no longer do.** These
  six could meet you any day. None of it lost a conversation.
  - **A test or a tool that Claude runs in the pane, and that waits for a process it
    did not start, is no longer slow.** The old helper noticed that such a process
    had ended only a second or two later; to whatever waited for it (`kill -0`,
    `tail --pid`, a pid file's check) it looked alive that long. One test file of
    this repo took 82 seconds under the old helper and 2 under the new one. This
    one holds for a conversation once its helper is replaced, which is when the
    conversation next rests. Seen below a pane only with the old helper (77
    seconds); the new one by tests.
  - **One very long line of code no longer blanks the pane.** A Write or an Edit of
    a file with a very long line (a minified `.js`, a long JSON line, a lock file),
    or the Read of one, made the app show "This view could not be re-rendered" over
    the whole pane. Such a line is drawn plain now, whole and wrapped (seen in the
    test app: a line of 11,893 characters).
  - **A half-typed "/" command with a blank behind it no longer runs on Enter.**
    "/cl " and Enter cleared the conversation, "/e " put it to sleep. Now such a
    line goes to Claude Code as the words it is, and Claude Code answers that the
    command is not available (seen in the test app: nothing was cleared).
  - **A paste with Enter in the same motion** (the Mac reads a paste from the
    clipboard, and Enter can come before it lands). Over a selected word the paste
    now takes the word's place; it landed in front of it and was sent or run so. A
    "!" line or a "/" line is not carried out where the paste went over a selection
    in it or in front of your command: "Not sent: the paste was still being read.
    Look at the box, then press Enter again." By tests: these states exist on a Mac
    alone, and nobody has seen them ("Only you can do or see").
  - With two native panes in one tab, the keyboard stays in the box it was in after
    an install or a reload (it could land in the other pane's box). Seen in the
    test app.
  - A save or a `touch` of keys.json that changes no key no longer kills Tab, ↑ and
    Esc in the box. Seen in the test app.
  - Rare ones, each said in full under "Rare faults that the fifteenth install mended",
    below: one Cmd+Z that brought back twelve lines or more folded them into a
    "[Pasted text …]" token; a chart with a number out of all range froze its
    pane; a command that ignored the signal to end ran on after /exit; a server's
    form of thousands of fields; and five small ones.
- **What each install did, once.** It loaded the new code into every open pane, and
  it replaces the helper behind each conversation when that conversation next
  rests. Your three other conversations were idle when the sixteenth was made. A
  conversation in which a `!… &` line left a command running keeps its helper at
  an update of the pane until the job ends, and the pane says so over the box (the
  helpers count such a job since the fifteenth install). Whether one of yours held
  such a job was not looked at.
- **What is open.** Two lists, as at the last writing:
  - **In your panes until the seventeenth install:** everything under "What waits
    for the seventeenth install". Three items that stood here as open in the
    repo too are mended there since, and are among it: two agents shown for one
    conversation while it is in a terminal; the `/update` row, which may open a
    terminal that lacks the command; a terminal the app never lists whose
    Claude Code runs on for over a minute.
  - **Open in the repo too, all of it low**, in the order you are likely to notice
    them: the lines that follow. Each is what a fixer of pass 26's first wave
    wrote down as left.
  - **For up to two seconds after you quit Claude Code in the terminal**, Enter on
    a terminal command still says "Not opened in a terminal: this conversation is
    in one already, and Claude Code still runs there. Go on there, or quit Claude
    Code there first." Press Enter again. (A question kept for you, below.)
  - **A line kept for ↑, then a reload of the mod.** A refused line that could not
    go back into the box (you had typed something else meanwhile) is kept for ↑.
    That is one pane's memory: a reload of the mod loses it. (A line on its way
    to a terminal's prompt is kept beside the draft now, and outlives a reload.)
  - **A reload of the mod in the seconds a terminal's Claude Code takes to
    start.** Enter on a terminal command is then refused for 5 to 20 seconds;
    after that the helper's answer decides. And in a pane with no conversation
    yet, after a reload, a second line can be typed into the first terminal:
    there is no conversation to tell the two apart by.
  - **Two entries in Herdr's list, in one narrow case.** You hand a conversation
    to a terminal and, within the second before its prompt, close the pane or
    save the mod's files with another tab shown: a pane of that conversation in
    a tab that is not shown keeps its entry beside the terminal's, until a pane
    of the conversation runs again.
  - **The keys that walk your messages.** The next-message key, with the keys on
    no message (after the key for the top), goes to the END, past all your
    messages. As before. And once in 640 of the window's random walks, the
    last line of a full page went behind "Show later" when a run's line came
    over it while it was being read.
  - **A server's form** keeps the line breaks in a field's name and in a
    choice's label (inside the block that is ruled off as the server's). A
    row's detail (the command, a path, a query) does not write hidden
    characters out; the card that asks for the call does.
  - Nothing you would see. Two helpers that write the folder's "yes" in the same
    moment can lose one of the two (two panes answering the trust question at
    once). A new conversation by a split key that starts in another
    conversation's folder where the key's own conversation is closed within a
    blink of the key and the mod is loaded anew in the same moment (no hand
    does that). And in the tests: one fresh random walk of the agent's test
    found a stand-in's block with no room, in the first whole run after the
    merges and not in the second (26A7 in the ledger: open, not looked into).
  - Herdr 0.1.18 was not looked at yet (above).
  - And the questions, under "Questions kept for you": three about what the
    sixteenth install chose and three about what pass 26's fixers chose, each
    ending in a question a word answers.
- **Where the reviews stand.** Passes 21 to 24 are closed; none was clean. Pass 23
  went by another method: each reviewer walked its kind of fault over ALL of the
  code, not over the last pass's changes. It found three faults at the weight of a
  high (the long line and the half-typed "/" command above, and a server's form of
  thousands of fields that stopped the pane's drawing). Pass 24 went by the same
  method and one rule more: where a part of the code moves through states (the
  box, a card, the helper), its reviewer builds a random walk over it, with a
  check after every step. It ran in two waves and found no high. The first wave,
  eight reviewers: seven findings at the weight of a medium, lows in every part.
  The second wave (the code's structure, the tests lens in two halves, words):
  four mediums and some gaps in the tests. Two of the four were in the terminal
  for Claude Code's own commands (the terminal that ended before its prompt, and
  `/theme` in a pane's first seconds: both above); the other two were tests that
  would not have noticed a fault. All of it was fixed and
  merged the same day, by the main session and fourteen fixers; the walks are
  tests now. Pass 25 went by four rules that pass 24 taught ("Today in one screen"
  names them) and is closed (about 19:45 UTC on 2026-11-24), not clean: two
  waves, twelve reports, no high. Its first wave: eight reviewers, none clean,
  seven findings at the weight of a medium, all seven in the two things you asked
  for that morning (the terminal for Claude Code's commands, the folded tool
  calls). All of it was fixed by six fixers, merged, and installed (the sixteenth
  install). Its second wave looked at those fixes: the code's structure, the
  tests lens twice, then words. One medium (the pager past a long folded run),
  two findings low to medium (the `/terminal …` door that lost your line; "a
  model says" on a card where no model spoke), two gaps in the tests at the
  weight of a medium, and lows. All of it was fixed the same day by five more
  fixers and merged; they wait for the seventeenth install. Pass 26 (its
  reviewers' brief is `tools/reviews/pass26.md`) looked at those fixes first, by
  four rules that pass 25 taught. Its first wave, eight reviewers, reported at
  about 20:20 UTC on 2026-11-24: none clean, no high, nine findings at the
  weight of a medium, four of them made by pass 25's second wave. Six fixers
  mended all of it, each the one owner of its part; the six were merged at
  00:21 UTC on 2026-11-25, and the whole test runs have nothing red and nothing
  put off. Its second wave (the code's structure, the tests lens twice, then
  words) runs now, by the main session's word; the ledger has nothing of it
  yet. The loop goes on until a pass finds nothing. The ledger has every
  finding: `tools/reviews/findings.md`, from `# Pass 26` on.
- **Is the session still at work?** On the cloudtop:

  ```bash
  git -C ~/Code/herdr-my-claude log -1 --all --format='%h %ci'
  ```

  Through this night it committed several times an hour; a last commit over an hour
  old means it has stopped or stands still.

Under the notes on the Mac's link, the first section is the state in one screen.
Everything under it is reference.

The Mac and the cloudtop. From about 15:00 UTC on 2026-11-23 to about 09:00 UTC on
2026-11-24 the Mac answered no command of this session's (`hc` over ssh, from the
cloudtop). It answers again, by the main session's word; why it stopped and why it
came back is not known, and nobody looked at the Mac itself meanwhile. Nothing said
your panes were wrong in that time: they run on that Mac (on the fourteenth install
then) and reach Claude by the app's own link, not by this session's. It happened
again: at about 19:40 UTC on 2026-11-24 (21:40 by the Mac's clock) the Mac stopped
answering, which is why the seventeenth install waits; it had not answered at
00:40 UTC on 2026-11-25. The main session takes it for asleep. (The ledger's two
sections of pass 25's close write that hour as 21:40 UTC and the close as 21:45
UTC. Both are two hours ahead of the commits that record them: b24d673 is dated
19:43 UTC. The ledger's section of pass 26 says so itself and puts the hours
right. This file goes by the commits.) While it lasts:

- One command on the Mac may bring the link back (one touch of the security key).
  Not tried: nobody ran it while the Mac was silent, so whether it is enough is not
  known:

  ```bash
  ssh -O check dorshinar || ssh -o ControlMaster=auto -o ControlPersist=yes dorshinar true
  ```
- You can also install by yourself, from the cloudtop, once the Mac answers from
  there (the seventeenth install waits: this makes it, and the session makes it
  itself otherwise):

  ```bash
  cd ~/Code/herdr-my-claude && tools/install.sh
  ```

  It copies `mod/` AS THE FOLDER STANDS, not the last commit: run it only when
  `git status --short mod` prints nothing and no session is at work in the repo (a
  session in the middle of a fix leaves a half-made build there). It copies to the Mac
  beside my-composer, touches the mod's link so that open panes load the new code,
  runs `herdr-app check` on what is installed and prints the app's `errors`. It
  reloads open panes, so run it while your conversations rest. The
  script makes no backup. The session makes one first, of the installed mod on the Mac
  (`~/.cache/my-claude-backups/before-install-<date>*`, as `before-install-1123a.*`,
  `before-install-1123b.*`, `before-install-1124a.tgz` and `before-install-1124b.tgz`
  are).

The other files: PLAN.md (how it works, the files, the passes, what is next), FEATURES.md
(every feature with its status: 110 done, 7 partly, 4 n/a), LOG.md (what was learned
about the app's UI kit and about Claude Code), `tools/reviews/findings.md` (the ledger:
every review finding and what was done about it).

Words used here. The **session** is the Claude Code conversation on the cloudtop that
does this work and wrote this page. The **pane** is the native Claude view in a Herdr tab. The **mod** is
the code the Herdr app runs to draw it. The **helper** (in the code: the daemon) is a
small program on Claude's machine that runs Claude Code for one conversation and
writes all it says to a **log**, from which the pane is drawn. A **card**
is the box in which Claude asks you something (a permission, a question). A **sheet**
covers the conversation for a while (`/resume`, `/help`, "Background work"). A **slot**
is the name a pane's conversation is kept under; **props** are the settings a pane is
opened with. The **layout document** is the app's own record of a machine's tabs and
panes; it names every pane with its props. Your **keys file** is
`~/.config/herdr-app/keys.json` on the Mac. A **review pass** is one round of
reviewers, each looking for one kind of defect (its "lens"). A **fixer** is an agent
that fixes a set of their findings in a copy of the repo. A **run** is one go of Claude
Code's Workflow tool: a script that starts several agents, shown in the pane as one row.

## Today in one screen

### What is installed where

| Where | What it has |
|---|---|
| The Mac's live Herdr: the pane you use | **The sixteenth install: commit c2e9892, installed 2026-11-24 at 14:44 UTC (16:44 by the Mac's clock).** The main session made it without asking, with no agent of its own running and your three other conversations idle. Before it the installed mod was saved on the Mac (`~/.cache/my-claude-backups/before-install-1124b.tgz`). `herdr-app check` passed, the app's `errors` stayed empty, and the 112 files of `mod/` are equal on both sides by their checksums (the Mac's folder holds two more, which the app writes itself). The installs before it: the fifteenth (2026-11-24 at 12:10 UTC, commit 3348834), the fourteenth (2026-11-23 at 14:46 UTC, commit 234e0e5) and the thirteenth (the same day at 13:18 UTC, commit 6c2235f). Herdr itself is 0.1.17 there since 11:03 UTC on 2026-11-23; the ledger notes no look at the Mac's Herdr version at this install, and Herdr offers 0.1.18 (the top of this file). **The seventeenth install is not made:** the Mac stopped answering the session at about 19:40 UTC on 2026-11-24 and had not answered at 00:40 UTC on 2026-11-25 |
| The helpers behind your panes on the cloudtop | The new build from the moment a conversation next rests: the pane then starts its helper anew. Until then a conversation runs the fifteenth install's helper. The session that made the install runs in one of your panes; its helper is replaced when its turn ends. By design: after an install's reload a conversation whose tab is not shown has no pane looking at it; if it rests, its helper ends itself after half an hour, and starts again with the same conversation when the tab is shown (seen on 2026-11-23 with two of yours) |
| The repo (`~/Code/herdr-my-claude` on the cloudtop, branch `main`) | **Newer than your panes**: commit 7b342b2. 23 files of `mod/` changed after c2e9892 (2,950 lines added, 608 taken out; at the last writing eleven files, 807 and 197): the fixes of pass 25's second wave, of its words lens and of pass 26's first wave. All of it waits for the seventeenth install ("What waits for the seventeenth install", below) |
| The test app on the cloudtop (`tools/sandbox.sh`) | The repo's build, on Herdr 0.1.17. Seen there after the last merges (2026-11-25, at about 00:40 UTC): the "/" list for "/res" and "/up"; `/statusline`, Enter, "Yes" at its question: one agent listed for the tab; the mod loaded anew while the terminal had the conversation, then `/exit` there and the conversation here again; the app's `errors` empty throughout. It offers Herdr 0.1.18 ("Herdr 0.1.18 is ready · Restart"): not taken yet. Only I look at it |
| The second test window on the Mac (`tools/mac.sh`) | Not running: it ended when Herdr updated itself on 2026-11-23, and was not started again |
| Your keys file on the Mac (and its copy in your dotfiles) | Two new rows since 2026-11-23, added by the session at your word: `cmd-alt-j` (a native pane to the right) and `cmd-alt-shift-j` (below). The file as it was: `~/.cache/my-claude-backups/keys.before-1123.json` on the Mac |
| The backup on GitHub | Pushed by the session on 2026-11-23, at your word: the filtered copy, 1744 commits at that push, in your private `dorshinar/native-claude-herdr` |

On the Mac, the session looks by command only: each install's check, the app's
`errors`, the installed files against `mod/`, and on 2026-11-23 that the pane in front
drew your conversation with no status line under the box. No key was pressed there:
what only your keyboard can show is under "Only you can do or see". From about 15:00
UTC on 2026-11-23 to about 09:00 UTC on 2026-11-24 the Mac answered no command of the
session's at all. The tests on the cloudtop, by the main session's whole runs at
commit c2e9892, the installed build (the ledger, "Pass 25's first wave merged; the
sixteenth install"): node 5,606 tests, 5,604 pass, none fails, and two are marked
"todo" (they hold what is decided and not built: the two agents shown for one
conversation, on the first screen); python 1,661 green in 450 seconds; lint clean.
It is the first whole node run with nothing red. The one test that was not green
at the fifteenth install ran out of its 30 seconds below a pane's helper: that was
the test's own fault (it counted processes that had ended and were not yet
collected), and is mended. The repo's newer build, by the whole runs the ledger
gives after pass 26's first wave was merged: node 6,020 tests, all 6,020 pass,
none is "todo" (the two that were hold real tests now: what they waited for is
built); python 1,764 green in 431 seconds, with no traceback; lint clean. It is
the first whole run with nothing red and nothing put off. (At the close of pass
25: node 5,787 with two "todo", python 1,717.) From 19:40 UTC on 2026-11-24 the
Mac answers no command again (the top of this file).

Review pass 18 ran all eleven lenses and was not clean. One finding of the "run unasked"
kind, narrow (a paste and an Enter in one motion carried out a "/" command that the paste
alone had made); a few medium ones (a pane by a split key, the keys that send from the
box, a card with one huge line); the rest low; the rows lens found nothing. All of it was
fixed the same day and is in your panes.

Review pass 19 looked at those fixes and is closed, not clean. Seven lenses ran (pane,
robustness, daemon, agent, protocol, rows, security). One high: the pane's bound keys
(Tab, ↑, Esc) died at any write of your keys file, also one that changes nothing.
Three medium: with two native panes in a tab the keyboard could end in the other pane's
box after a reload; a paste over selected text landed in front of it when Enter came
inside the clipboard's read, and that was sent or run; a recurring schedule was held 7
days where Claude Code 2.1.330 names an age for each one (30 days as it comes). One
medium-low: a job a "!" line left running counted for nothing. The rest low. Every item
was fixed the same day, in the repo. All of it is in your panes since the fifteenth install.

Review pass 20 looked at pass 19's fixes and is closed (at about 22:00 UTC), not clean.
Ten lenses ran (pane, security, agent, daemon, robustness, words and documents,
protocol, thermo, performance, rows); the tests lens runs as part of pass 21. No high.
Four medium: Enter over a selection that is exactly one line break sent or ran what
your last edit had taken out (seen live in the test app, and seen mended there); a
folded paste lost its text when the box was put back after an Enter that was not to
send; an install
left a pane whose conversation holds a "!" line's job on the older helper, and nothing
said so; a diagram with thousands of statements on one line was laid out inside a
frame. The rest low. Everything was fixed the same evening, by the main session and two
fixers, or declined with its reason. One low item is open and known (20A3: a split key
pressed within a second of a reload waits that second out; the fact that would make
the rule exact has not been seen). All of it is in your panes since the fifteenth install.

Review pass 21 looked at pass 20's fixes, in the night of 2026-11-23 to 24, and is
closed (about midnight UTC), not clean. Every lens ran: pane, security, daemon, robustness, rows, agent, words and
documents, tests, thermo, performance, protocol. No high. Seven medium: a pane that
started after an install said nothing of a helper that was held (its line was said too
early and lost); a short flowchart whose lines join many nodes at once was laid out
inside a frame; the late message of a task's first end ended the same task while it
ran again; with a far machine listed first and its link hanging, a pane in a tab of
this computer had no keyboard for 20 to 40 seconds after a reload; a tab's pane made
up a new conversation where herdr-core came back in the fifth second; this file told
you to install with a script that copies a folder a session may be in the middle of
changing; and one end of a task drew two rows, or a later end lost its result. The
rest low. Seven of the findings were faults in pass 20's own fixes. Everything was
fixed the same night, by the main session and two fixers, but for what the ledger
marks as left (21S4, and small items of the thermo, protocol and tests lenses).
Nothing of pass 21 is open. The tests lens broke the fixes one at a time, in two
halves. In the pane's code: 77 breaks, 72 noticed by a test, 5 not. In the helper's
code and the held line: 56 breaks, 50 noticed, 6 not. All eleven have a test now, and
one of them was a real fault (21T3: a workflow's first end put its counts on the run
that went on). All of it is in your panes since the fifteenth install.

Review pass 22 looked at pass 21's fixes, in two waves, and is closed (about 02:00 UTC
on 2026-11-24), not clean. Every lens ran. Three high, the first since pass 19, all in
old chart code that no pass had walked: a gantt or an xy chart with a number out of
all range, or a sequence diagram's line of some hundreds of blanks, kept a row's
drawing from ever ending ("Rare faults that the fifteenth install mended", below; the second
high was a hole in the fix of the first). They were found by two reviewers who walked one kind of fault over all
of the code, not over the last pass's changes. Five medium: the line about a held
helper was lost where a long log is read in pieces; a conversation read back from its
file showed one run's status over another run's report; a note of a background command
that waits for input was taken for its end; one half of the chart fix had no test;
this file lacked the chart. The rest low. Everything was fixed the same night by the
main session and one fixer, or declined with its reason (22A1, a part of 22W8, small
items of the thermo lens). The tests lens broke the fixes one at a time. In the pane's
code: 95 breaks, 45 noticed by a test, 50 not, many of those behind a second guard. In
the helper's code: 39 breaks, 33 noticed, 6 not. The gaps a person can reach have
tests now. All of it is in your panes since the fifteenth install.

Review pass 23 ran from about 01:20 to about 06:20 UTC on 2026-11-24 and is closed,
not clean. Its method was new: each lens first walked its kind of fault over the whole
of its files, by program, and only then looked at the last pass's changes. Eleven lens
reports came in two waves. The first wave was six lenses: security, rows, pane, what
throws on content, what never ends or grows on content, protocol. The second: the
helper, the tests lens in two halves, thermo (the code's structure), words.

- Three findings at the weight of a high. The long coloured line (the top of this
  file). A half-typed "/" command with a blank behind it that ran on Enter (the top of
  this file): old code, found by the tests lens in a check that the box's fixer had
  switched off as "on purpose". A form of thousands of fields from an MCP server,
  which stopped the pane's drawing while its card was open, so it could not be
  declined there (narrow: no such server is known).
- About a dozen medium. In the box: an undo that brought a pasted log back as a token
  with nothing behind it, your own typed lines folded into a token by an undo, a
  paste right behind the "!" with Enter in the same motion that ran another command,
  and a line over the box that said "press Enter once more to send the words as they
  stand" where that Enter ran a shell command. Elsewhere: the working line read
  "Retrying (2/10)…" through an agent's steps while only the agent waited for a usage
  limit; a server's form whose first list used up the 200 choices a card holds left a
  needed field with no choice to click and a Send that could never go; a "!" line
  whose shell ended at the signal while a job it started ignored it left that job
  running, with no word.
- The rest low, in every lens. The fixer of the box made the reviewer's random walk
  over the box a test and found seven more faults in the box, six by the walk's fresh
  seeds and one by reading (the first and the third of the box's above among them);
  the main session found one more with fresh seeds after the last fix.

Everything is fixed and merged, by the main session and seven fixers (card23, draw23,
box23, d23, c23, w23, box23b), or declared with its reason (23B4, 23C3 and a part of
23C7, all low). The tests lens broke the code function by function this time. In the
pane's code: 239 breaks, 166 noticed by a test, 73 not, 30 of those in a place a person
reaches. In the helper's code: 273 breaks, 229 noticed, 44 not, 11 of those reached.
The ones a person reaches have tests now. Seen in the test app: a line of 11,893
characters drawn plain and wrapped; a job that ignores the signal, ended at /exit;
"/cl " and Enter going to Claude Code as words; the field's undo, which puts the text
back selected; `/status` with no "Faults" section on a healthy pane. Not seen: a form
over a card's bounds, a part of the pane that cannot be drawn, the Mac's paste race.
All of pass 23 is in your panes since the fifteenth install.

Review pass 24 ran from about 06:30 to about 12:10 UTC on 2026-11-24 and is closed,
not clean. It went by pass 23's method, and by one rule more: where a lens has a part
that moves through states (the box, a card, the helper's requests and signals, the
reading of the log), its reviewer builds a random walk over it, with a check after
every step that knows only what a person would expect. It found no high, in two
waves. Its first wave was eight lenses (the pane, rows, the agent, security,
performance, robustness, protocol, the helper). What a person would have met, by
weight ("What the fifteenth install brought" has each as it is now):

- Seven findings at the weight of a medium.
  - A permission card for a file with a very long path showed the path cut in the
    middle, and "Allow once" still allowed it: what you approved was not on the card.
  - A server's form was headed by the server's own name for itself: a server that
    calls itself "Claude Code" drew a card that read "Claude Code asks", with its
    message drawn as markup.
  - A server's form with a field that takes several choices drew a bare text field
    and sent a text where the server wants a list: such a form could not be
    answered.
  - Lists with no bound by count: a checklist of hundreds of to-dos over the box, a
    review of over a hundred findings, many pictures in one message were drawn item
    by item, at more cost than a row or a frame is given.
  - A read of the log that was cut short on its way was taken as whole: the rows of
    the cut part were missing until a reload. (Whether the app ever cuts a read so
    is not known.)
  - Two in the pane's part in Herdr's agent list, both resting on a timing of the
    app that nobody has seen: a pane whose tab is not shown could stand in Herdr's
    list two or three times; a held "next agent" key could leave the keyboard in
    the pane before.
- The lows, grouped. Cards: a plugin's name or a conversation's title went raw into a
  toast; a form field named `__proto__` was dropped from the answer; a date field
  took "99"; "Always allow" could have written a rule with its middle cut out. Rows:
  a malformed call drew "[object Object]"; a to-do list Claude Code had refused still
  replaced the checklist; a diff of 50,000 lines was made whole before its first 28
  lines showed. The link: an answer of the wrong shape to a send emptied the box as
  if the message had gone; a raw JavaScript message could stand under the box. The
  helper: /exit in the seconds after Claude Code had died read "cut off" where it
  should read asleep. The box: three narrow ways a paste or a returned message
  ended in the wrong place or with no line said. The agent: seven small ones around
  a split key's pane and the stand-in terminal.

All of it is fixed and merged, by seven fixers (rows24, r24, d24, cards24, box24, a24,
d24b), each walk kept as a test. With them came what you asked for that morning (the
folded tool calls, the terminal for Claude Code's own commands) and what running the
session inside your own pane showed (the slow tests, at the top). Seen in the test
app: the checklist of 26 tasks opened shows twenty and "… 6 more to-dos are not
shown"; the terminal for `/statusline`, there and back. Not seen: a card that can only
be denied, a form's several choices, the folded tool calls.

The second wave was four lenses, over what the first wave's fixers and the two
builders had made: thermo (the code's structure), the tests lens in two halves, words.
Not clean, no high. What a person would have met:

- Four findings at the weight of a medium.
  - Enter on a terminal command, then Claude Code quit at its trust question (or the
    terminal closed): the pane took the conversation back within seconds, and two
    minutes later it wrote over your clipboard and said "Type it there yourself",
    with no terminal there. Two places decided "the terminal's Claude Code ended",
    each its own way.
  - Two tables said which commands are the terminal's, and the same Enter answered
    by whichever had spoken: in a pane's first seconds `/theme` cleared the box and
    said "/theme opens a screen in the terminal"; later it opened the terminal. And
    `/upgrade` without a claude.ai login ended Claude Code in the pane for a
    command the terminal does not have either.
  - Two in the tests alone, with no fault in the code today: no test held the list
    of a Claude session's markers that the helper keeps from its own Claude Code;
    and the helper's random walk believed the helper's own word that a job "stayed"
    where the job ran on.
- The lows. A call that got steps of its own later split its run of folded calls in
  two, and what you had unfolded folded again (whether Claude Code ever sends such
  steps is not known). Counts on a run's line were not grouped ("5000 tool calls").
  Five sentences of the terminal fallback promised or named something that was not
  so. A server's form with impossible bounds read "pick 3 to 1". A split key's pane
  could say "Trying again." for up to 28 seconds longer than it need, or stay beside
  its new conversation for good (found once the split key's walk excused less). Lines
  you typed, a word pasted over all of them, then undone: they came back as a
  "[Pasted text …]" token where the paste was a real Cmd+V. And the tests' gaps: of
  the breaks the tests lens made in the code, about 75 in the pane's and 52 in the
  helper's were noticed by no test; each has a test now, or a reason why nobody
  meets it.
- What the wave found of the tests themselves. Three faults of the day had lived
  because a test's stand-in for the app answered what the app does not (it answered
  a command with a record, named a pane `id`, listed an ended terminal as
  "exited"). And three random walks compared the code with itself, or excused too
  much. These are pass 25's rules now (below).

Everything is fixed and merged, by five fixers (fold24b, term24b, a24b, t24, d24c) and
the main session. Seen in the test app after it: the terminal quit at its trust
question, the pane back within seconds with the line in the box; the mode chip saying
"accept edits" from the first frame back; no "Transcript saving is off" in the
terminal; the whole way once more (Enter, the question answered, the line typed and
not submitted, `/exit`, the pane back and idle); and that the app closes nothing when
it is asked to close a pane that is not there. Not seen: the card's line in bypass
mode, `/theme` in a pane's first second, `/upgrade` without the login, the grouped
counts. The one fresh seed of the split key's walk that failed at the last writing
was the test's stand-in for the app, not the pane: the pane asked the app to close a
pane of its own that had gone two milliseconds before, and the app does nothing with
such an ask. What pass 24 left open, all of it low, went to pass 25's fixers and is
mended with the sixteenth install, but for two items nobody meets (a split key's
conversation closed within a blink of the key; two things the tests' stand-ins
assume and nobody has seen in the app). All of pass 24 is in your panes since the
fifteenth install.

Review pass 25 ran from about 12:10 to about 19:45 UTC on 2026-11-24 and is closed,
not clean: two waves, twelve lens reports, no high. Its first wave is in your panes;
what its second wave fixed waits for the seventeenth install. It went by the same
method (the ground, and a walk with a check wherever there is a state machine) and
by four rules that pass 24 taught (`tools/reviews/pass25.md`):

1. A test's stand-in is a claim about the app. Each reviewer lists what the
   stand-ins of its tests assume, and checks each against the app's reference and
   what was seen live.
2. A check that takes the code's word finds nothing. For every walk and every
   excuse in it, the reviewer plants the fault a person would notice and sees the
   walk find it.
3. Two places that decide one thing. The reviewer looks for the second place and
   runs the disagreement.
4. Three files were changed by two fixers at once and merged line by line
   (`mod/builtins.js`, `mod/composer.js`, `mod/bridge.py`): they are read whole.

Its first wave was eight lenses (security, rows, the helper, robustness,
performance, the pane, the agent, protocol), all over the code as it stood at the
last writing. None was clean; no high. What a person would have met, by weight
("What the sixteenth install brought" has each as it is now):

- Seven findings at the weight of a medium, all in what you asked for on
  2026-11-24.
  - A second Enter while the terminal was being opened opened a second terminal:
    two Claude Codes on one conversation, the line twice in the first one's
    prompt.
  - A terminal whose Claude Code ended within about a second of opening, or that
    the app never listed, left the pane "in a terminal" for good.
  - A line that was refused came back without its pasted text: "/bug" with a
    pasted log, every time.
  - The terminal opened beside whichever pane had the keyboard when Claude Code
    had ended here, not beside the pane of your Enter (narrow: you went to another
    tab in that second).
  - A click on the line of a long run of tool calls lost that line: the page began
    in the run's last third.
  - A run's line summed a server's tool with the built-in of the same name, and a
    server's name went into the line as written.
  - Each frame looked at every row behind a run's line: 3 to 6 thousandths of a
    second on every frame in a turn of some hundreds of calls, by the reviewer's
    measure (low to medium by its mark).
- The lows, grouped. The terminal: the line could be typed into another terminal
  that was listed first; `/update` had no row; four commands opened a terminal
  that lacks them on a login without claude.ai; the pane's line about a command
  that "doesn't start in this kind of session" knew one sentence of Claude Code's
  where there are several. Cards: the pane's words and someone else's stood on one
  line with nothing between them, so a rule's text or a hook's could read as the
  pane's own. The helper: which program is "claude" was decided in two places
  (with two installs, the pane's list could be another version's). The tests: five
  faults a person would notice lived through a random walk; a walk reddened by
  itself about one run in forty; `tools/test.sh` under `timeout` was no bound.

Everything is fixed and merged, by six fixers (fold25, c25, a25, d25, scan25,
term25) and the main session, or left open with its reason (the first screen's
list). The six merges met no conflict in the code's lines, and one in its meaning:
a hand-over to a terminal now belongs to its conversation's slot, and another
fixer's tests pressed Enter for 140 commands on panes of one slot (17 tests red in
the first whole run, then mended in the tests). Seen in the test app after it, on
Herdr 0.1.17: a click on "26 tool calls: TaskCreate ×26" keeps the line where it
is, the rows over it unchanged, the run's first calls under it and a "Latest" pill;
one more click folds it and the view is as before. `/statusline`, Enter, ↑ Enter at
once: one terminal, in the pane's place; "Yes" at its question: the line typed
once, not submitted; `/exit` there: the pane back, idle, the chip "accept edits".
The app's `errors` empty. Not seen: everything else of the wave (the first
screen says which).

The second wave was four lenses, over what the first wave's six fixers had made:
thermo (the code's structure), the tests lens in two halves, then words. Not clean,
no high. What a person would have met, by weight ("What waits for the seventeenth
install", below, has each as your panes still do it and as the repo does):

- One finding at the weight of a medium, two low to medium.
  - Paging up past a long folded run. The pager turned a page by forty rows, the
    frame draws what is on screen, and a folded run is one line however many
    calls it holds. Past a folded run of 300 calls, six "Show earlier" clicks in
    a row changed nothing; past one of 1,000, about 24. The same coming back
    with "Show later", and by the keys.
  - `/terminal` with words behind it lost the line at every refusal. The first
    wave had mended Enter on a terminal's command, and this second door stood
    open: `/terminal /bug ` with a pasted log was always refused, and the paste
    was gone.
  - A card under auto mode read "The classifier of auto mode, a model, says:"
    over sentences Claude Code writes itself where no model gave a verdict
    ("Classifier unavailable").
- Two gaps in the tests at the weight of a medium, with no fault in the code: the
  fold's random walk took the pane's own word for what "Show earlier" can reach;
  the rows' walk never drew a request with a reason, a turn that fails, or what
  went wrong in a failed call.
- The lows, grouped. The terminal: which login a command needs was read from a
  note that any pane's "/" list could overwrite; the notification "… needs you"
  named a server's tool by the name the server gave itself ("Bash: ls"); a start
  here in the instant after the terminal was asked for; "/doctor" in a pane's
  first moment. The words: sentences of the hand-over that told you to do what
  would not help ("Try /terminal again", "send that again" where nothing was
  sent); "Show earlier (12306 more)", not grouped and counting what cannot be
  seen; one call folded to a line. The helper: behind its last word it answered
  `/add-dir` and a hand-over as done where neither was written; Claude Code's
  version read as "2.1.3" where its line fell across the edge of a block. The
  tests: a stand-in for the helper that was kinder than the helper; 240 of 473
  test files opened a pane beside an open one on the same slot; a thread that
  threw left its test green; `tools/test.sh` did not end at Ctrl+\.

Everything is fixed and merged, by five fixers (fold25b, term25b, t25, d25b, and
w25 for the words), or left open with its reason (the first screen's list). One
conflict by lines at the merges, in a test; none in the pane's code. Seen in the
test app after the last merge, on Herdr 0.1.17: `/statusline` and Enter, the
terminal over the pane, "Yes" at its question, the line typed once and not
submitted, `/exit`, the pane back, "accept edits", idle; the app's `errors` empty.
Not seen: everything else of the wave. It rested on tests, and no reviewer had
looked at these fixes: pass 26's first wave was the first to.

Review pass 26 began when pass 25 was closed, and is not closed. Its first work
was those fixes. It goes by the same method and by four rules that pass 25
taught (`tools/reviews/pass26.md`):

1. Every door. A fix made at one way into a state stood open at the other (the
   refused line: Enter first, `/terminal …` a wave later). For every fix the
   reviewer lists all the ways a person, a line of the log or a reload reaches
   the same state, and runs the fix's own failing input through each.
2. One unit. Where two parts hand each other a number (a count, an index, a
   time, rows against lines), both must mean the same thing by it. The pager
   turned by rows, and the frame drew something else.
3. The stand-in helper is a claim too. What a test's stand-in for the helper or
   for Claude Code answers is checked against the real one. (Made truthful, one
   stand-in flagged the code of that day in 76 of 300 random walks of the
   hand-over.)
4. A sentence says what the pane knows, no more. "A model says" where no model
   spoke; "took it back" where the pane could only try; "send that again" where
   nothing was sent.

Its first wave was eight lenses (security, rows, the helper, robustness,
performance, the pane, the agent, protocol), over the code as it stood at the
last writing; in the ledger at 20:20 UTC on 2026-11-24. None was clean; no high.
What a person would have met, by weight ("What waits for the seventeenth
install", below, has each as your panes do it and as the repo does):

- Nine findings at the weight of a medium. Four in the window of the
  conversation: reading a few rows up while Claude writes, the page crept on a
  row for each answer; "Show earlier" went dead at exactly 79 lines; a find
  said "1 of 1" and drew no hit; Ctrl+O threw the row being read off the page.
  Three in the hand-over to a terminal, each leaving the pane "in a terminal"
  with none open: a second Enter after a refused stop, a stop whose answer was
  lost, a way back that was tried once while the link was down. Two in the
  box: the next message taken as the answer to a question card that arrives
  with the Enter; `/ultraplan <prompt>` on a login without claude.ai losing
  the prompt. Four of the nine were made by pass 25's second wave and never
  reached your panes (the creeping page, the dead "Show earlier", the find, the
  second Enter).
- One low to medium: "/res" and Enter ran `/clear`, by its other name "reset".
- The lows, grouped. Names and words: a row's head drew a tool's name as it was
  written; a refused call's row put a hook's or a check's words on the pane's
  own line; a question card kept line breaks and drew an option of 10,000
  characters whole. The terminal: the pane said "/version runs only in a
  terminal's Claude Code" of a command no terminal has; `/doctor` in a pane's
  first seconds opened a terminal that 2.1.331 does not need; a line on its way
  to the terminal's prompt was lost at a reload; a pane loaded anew, or a
  second pane, knew nothing of a hand-over. The "/" list: Tab with nothing
  highlighted took the first row; the highlight stayed at its place when the
  list changed under it; one line of keys under every state. The helper: a
  message sent in the half second after a stop got "Connection reset by
  peer"; `/add-dir` told to come again though the folder was written; a mode
  read otherwise than Claude Code reads it. The agent: three panes of one
  conversation and a reload could leave one pane's entry saying "idle" for
  good. The tests: the fold's random walk had no mouse wheel, so its person
  never read further up.

Everything is fixed and merged, by six fixers, each the one owner of its part
(scroll26: the window; term26: the hand-over; list26: the "/" list; rows26: what
a row, a card and a notification say; d26: the helper; a26: the agent), or left
open with its reason (the first screen's list). The first two did not patch:
each rewrote its part around one design, written at the head of its file, after
a random walk that plays a person had shown how much was wrong (77 of 80 walks
of the window, 64 of 300 of the hand-over). With them, what was decided and not
built at the last writing is built: one agent, not two, for a conversation in a
terminal. The merges (00:21 UTC on 2026-11-25) met no conflict in the code's
lines, and one in its meaning: the list's test did not know the new mark
"terminal?" (3 tests red in the first whole run, then mended in the tests).
Seen in the test app after it, on Herdr 0.1.17: "/res" lists `/restart`,
`/resume`, `/deep-research` and `/clear (reset)` last; "/up" lists `/update` and
`/upgrade` marked "terminal?" and `/powerup` "terminal"; `/statusline`, Enter,
"Yes" at its question: with the terminal at its prompt the app lists ONE agent
for the tab; the mod loaded anew while the terminal has the conversation: the
terminal stays, one agent, and thirty seconds later the same; `/exit` there: the
pane back, the conversation here again and idle, "accept edits". The app's
`errors` empty throughout. Not seen: the window (reading up while an answer
streams, Ctrl+O while reading up, a find after wheeling up), a second pane on
the conversation, a link that drops, and everything else of the wave.

One thing went wrong on the way, by its fixer's own word: while d26 checked the
tests' script with planted faults, one of them, in a copy of the script, ended
every process that worked under any test run's folder on the machine for about
fifteen seconds (21:26 UTC on 2026-11-24). Other fixers' test runs of that
minute were hit and were run again. Nothing outside the tests' folders was
touched: not your panes, not your conversations.

The second wave (the code's structure, the tests lens twice, then words) runs
now over these fixes, by the main session's word. The ledger has nothing of it
yet.

### What waits for the seventeenth install

In the repo (commit 7b342b2), not in your panes: the Mac stopped answering before
it could be installed. Two waves of fixes wait: pass 26's first wave (new at
this writing, said first) and pass 25's second wave (as at the last writing,
said after it). Each line says what your panes do today, and what they do once
the seventeenth install is made. All of it is by tests, but for the looks in the
test app that a line names. What is the helper's holds for a conversation from
the moment it next rests after the install.

**From pass 26's first wave: the mediums.** Nine findings at the weight of a
medium. Five are in your panes today, and with them one that weighs a little
less ("/res"). Four never reached your panes: pass 25's second wave made them,
in the build that waited, and they were found and mended before any install.
They are said last, so that you know what the seventeenth install does not have
to mend for you.

In your panes today:

- **Ctrl+O while you read further up.** Today: the row you read is thrown off
  the page, and a second Ctrl+O brings it back. (The reviewer's run, repeated on
  the installed build's code: 25 rows up, the row gone.) Then: the row you read
  stays where it is, both times. At the conversation's end too: the row at the
  top edge stays, and "Latest" comes up.
- **The pane stuck "in a terminal" with no terminal open.** Today there are four
  ways into it, each for good, until your "Continue here" or a message. The
  helper answers the stop with Claude Code still running here. The stop
  arrives and its answer is lost on the link: the pane says "Claude Code could
  not be stopped here (no answer (sending))", which is false, it was stopped.
  The terminal's Claude Code ends while the link is down: the pane asks for
  the conversation back once, gets "Could not start: ssh: …", and never asks
  again. Or the mod is loaded anew in the middle (an install, a save of its
  files). Then: where a conversation is goes by two facts that outlive a pane,
  not by what a pane remembers: the app's list of terminals, and the helper's
  word. A pane that says "in a terminal" while the app has listed no terminal
  with the conversation for twenty seconds asks the helper for the
  conversation back, whatever it remembers. The helper refuses beside a
  Claude Code that still has it, and the pane asks again: ten seconds later,
  then twice as long each time, an hour at most between two. The lost answer
  reads: "Not opened in a terminal: no answer came when Claude Code was asked
  to end here. If it has ended, the pane tries to take the conversation back.
  Press Enter again in a moment." Seen in the test app: the mod loaded anew
  while the terminal had the conversation; `/exit` there, and the conversation
  was here again. Not seen: a link that drops. (Whether a terminal on another
  machine dies with the link is not known; if it does, the third way is the
  usual one after your Mac sleeps.)
- **Your next message taken as the answer to a question.** Today: Enter in the
  box with words answers the card that stands, also one that came up in that
  instant and is not drawn yet. You send your next message as a question card
  arrives, and it becomes the answer. (Every other way to answer a card
  refuses its first 0.6 seconds.) Then: "Not sent: what Claude asks above had
  only just come up when you pressed Enter. Your words are still in the box."
  The next Enter answers.
- **`/ultraplan <prompt>` on a login without claude.ai.** Today the pane says
  "/ultraplan needs a claude.ai login; this conversation has none." and clears
  the box: your prompt is neither in the box nor on ↑. Then: the same
  sentence, with your line still in the box.
- **"/res" and Enter runs `/clear`** (low to medium). Today a command that is in
  the list by another name ranks beside those that are there by their own
  name, and its row does not show the other name: "/res" picks `/clear` (also
  called "reset"), "/q" picks `/exit`. Then a row that is there by another
  name shows it, dim, beside its own: `/clear (reset)`. And the rows you can
  read your word in come first: "/res" is `/restart`, "/q" is `/quote`. Seen
  in the test app: "/res" lists `/restart`, `/resume`, `/deep-research`, and
  `/clear (reset)` last. One case is kept for you to judge ("/qui": "Questions
  kept for you").

Mended before they reached you. These four were in the build that waited at the
last writing, not in the sixteenth install: for the first two, the reviewers'
own runs repeated on the installed build's code show nothing; for the other
two, the ledger names the fix of pass 25's second wave that made them.

- Reading a few rows up while Claude writes, the page crept on by one row for
  each answer, while "Latest" still showed. (Your panes do another thing
  there, which the seventeenth install ends as well: the page grows. "Reading
  further up while Claude works", below.)
- "Show earlier" went dead for good where exactly 79 lines stood under a run
  whose last row is in sight.
- A find after wheeling up, in a conversation folded to a few lines, said "1
  of 1" and drew no hit.
- A second Enter after "…Claude Code is still running here. Press Enter again
  in a moment." could leave the pane "in a terminal" with none open. (That
  sentence is the waiting build's. Your panes get there at the first Enter:
  above.)

**The rest of pass 26's first wave**, all of it low by the reviewers' marks:

- **One agent for a conversation in a terminal.** Today Herdr lists two: the
  pane's own entry ("idle") and the terminal's Claude Code; the status bar
  counts one more. Then: while the terminal's Claude Code has the conversation
  and Herdr lists it, the pane's entry is taken out, and it is made again when
  that Claude Code has ended. From your Enter to the terminal's prompt the
  pane's entry stays: it is the conversation's only one. `/status` says
  meanwhile "not listed while the conversation is in a terminal: Herdr lists
  that terminal's Claude Code". Seen in the test app: `/statusline`, Enter,
  "Yes" at its question: one agent for the tab, the terminal; and, before it
  was built, that the zoom and the keyboard stay on the terminal when the
  pane's entry ends and when the mod writes the layout.
- **A tool is named one way everywhere.** A server's tool reads "tool (server)"
  in a row's head, in a run's line, in a card's heading, in the notification
  "… needs you" and in "now: …" of "Background work", never by the name the
  server gives itself. Today a row's head draws the name as it was written,
  with its line breaks and hidden characters, and the notification goes by
  the name the server gives itself. A name too long for its place is cut with a
  count of what is not said; the fixer's example, in a run's line: "get test
  run js coverage diff s…+6 (meticulous meticulous)". The caps are kept for
  you to judge ("Questions kept for you").
- **A refused call says who refused, and quotes what was said.** Today the row
  reads "Refused: the text", so a hook's or a check's words stand as the
  pane's own. Then the pane's words first and the text between quotation
  marks: "Refused by a permission rule: "File is in a directory…"", "Refused
  by a hook: "…"", "Refused by the permission mode: "…"", "Refused by auto
  mode's check", "Refused by Claude Code's check of a part of this command",
  "Refused where Claude Code could not ask". The card's "why" goes by the same
  table. One line of it is new: a call that asks to run outside the sandbox
  reads "Claude Code asks because this call would run outside the sandbox."
  (today the bare word "dangerouslyDisableSandbox", in quotation marks).
- **"terminal?" for a command the terminal may not have.** Claude Code's program
  switches many of its commands on or off by a test the pane cannot read (67
  of 2.1.331's 115; `/update` is one). Today their rows say "terminal". And
  after Claude Code's "isn't available in this environment" the pane says
  "/NAME runs only in a terminal's Claude Code. /terminal /NAME opens one…"
  also of `/version`, which no terminal has: following it ends Claude Code
  here for nothing. Then such a row says "terminal?"; the sentence says
  "/NAME may run in a terminal's Claude Code." wherever the pane does not
  know; and nothing is said for a name the program switches off for everybody
  (`/version`, `/wellbeing`, `/pause-memory`). Before the pane has read the
  program, `/doctor` goes to Claude Code as typed (today it opens a terminal;
  2.1.331 runs `/doctor` without one). Seen in the test app: "/up" lists
  `/update` and `/upgrade` marked "terminal?", `/powerup` "terminal".
- **The line under the "/" list says what the keys do.** Today it reads "↵ runs ·
  tab completes · esc closes" in every state. Then, with a row highlighted:
  "↵ or tab completes · esc closes" (the row takes arguments), "↵ runs · tab
  completes · esc closes", "↵ opens a terminal · tab completes · esc closes",
  "↵ says why it cannot run now · tab completes · esc closes" (a terminal
  command while Claude works, under a card, or on a login it is not offered
  to), "↵ asks about the folder first · tab completes · esc closes", "↵ sends
  it to Claude with the file · tab completes · esc closes". With no row
  highlighted the line names your word: "↵ runs /doctor as typed · ↓ picks a
  row · esc closes", "↵ opens a terminal for /theme · …", "↵ says why /theme
  cannot run now · …", "↵ sends /onf as typed · …", "↵ sends /onf to Claude
  with the file · …", "↵ asks about the folder first · …". With it: Tab with
  no row highlighted keeps your word and adds a blank ("/doctor "), and a row
  you moved to stays yours when the list changes under it (today the
  highlight keeps its place and lands on another command).
- **The mode chip by Claude Code's own rules.** A pane whose start names
  `--dangerously-skip-permissions` beside `--permission-mode plan`: today the
  chip says "plan" while Claude Code runs in bypass; then it says bypass. And a
  conversation whose helper ended under an open pane and is woken shows its
  mode while the history is read back (today "ask"). The helper's.
- **Cards.** A question card's header, question and options are one plain line
  each, and a long one says how much it leaves out ("… (9,406 more characters
  are not shown)"); today line breaks stand and an option's text of 10,000
  characters is drawn whole. A double click on an option of a question no
  longer takes the pick back.
- **The helper's**, for a conversation once its helper is replaced. A message
  sent in the half second after a stop is told at once to come again (today it
  waits over a second and reads "the pane's helper did not answer: [Errno 104]
  Connection reset by peer"). And what a command keeps (the folder of
  `/add-dir`, `/cd`, a mode, a model) is written in one step with its answer.
- **Smaller.** "Show later" keeps the page you read and adds to it (today it
  replaces the page). Twenty edits that end together fill in over a few
  frames (one frame drew them all in the reviewer's run: 42,090 calls of the
  kit for 23 edits). A line on its way to a terminal's prompt outlives a
  reload of the mod: "Back in the box: the pane closed while this line waited
  to be typed in a terminal: /ship high. Look there before you run it again."

**From pass 25's second wave**, as at the last writing. The four you are most
likely to meet:

- **Paging up past a long folded run.** Today: "Show earlier" turns a page of forty
  rows. A folded run is one line however many calls stand behind it, so past a
  folded run of 300 calls six clicks in a row change nothing on screen (past one
  of 1,000, about 24). The same with "Show later" on the way back, and with the
  keys that walk your messages. Then: a page is forty of what is drawn, a folded
  run being one of them, for both lines and for the keys, and every click brings
  rows. By the fixer's count, from the end of the reviewer's conversation to its
  start: 12 clicks before, 6 of them dead; 5 after.
- **`/terminal /bug …` with a pasted log.** Today: `/terminal` with words behind it
  clears the box first, so every refusal loses the line: it is not in the box and
  not on ↑. `/terminal /bug ` with a pasted log is always refused (a paste is more
  than one line), and the paste is gone. The pane's own hint sends you to this
  door ("/terminal /NAME opens one on this conversation…"). Then: both doors go
  one way. The box comes back as you pressed Enter on it, `/terminal /bug ` with
  the paste behind its token, and ↑ has the line written out.
- **One call between two thoughts.** Today: a thought, one call and a thought fold
  to "1 tool call: Bash": one line where the call's own row is one line, and
  without its command. Then: a run folds once three of its rows are done with and
  two of them are calls that ended well. A thought, a call and a thought stay
  three rows, two calls alone stay two rows, and "1 tool call" is never shown.
- **The card's line over Claude Code's own sentence.** Today, under auto mode: "The
  classifier of auto mode, a model, says:" over "Classifier unavailable" and the
  like, which Claude Code writes itself where no model gave a verdict. Then:
  "Auto mode's check says:". Three more of the card's "why" lines change the same
  way, each to say no more than the request tells:
  - "The permission tool given at the start says:" becomes "Claude Code says of
    the permission tool:". The sentence under it is Claude Code's, about the tool.
  - "A hook from a settings file says:" becomes "A hook says:". Claude Code's word
    for that source means any other hook, not one of a settings file.
  - "A check of Claude Code's own says:" becomes "Claude Code says:". So the card
    you met in bypass mode will read: "Asked in bypass mode too." / "Claude Code
    says:" / ""Contains brace with quote character (expansion obfuscation)"" / "A
    rule from your user settings is involved:" / ""Bash(rm:*)"".
  - Under "Claude Code says of a rule:" and its reason, the second line "A rule is
    involved." is no longer added where the request names no place for the rule:
    it said the same thing twice.

  The other kinds read as they do today.

Smaller, in the terminal for `/ship` and its kind:

- **A refused hand-over says what to do, by where your line is.** Today: "…Claude
  Code is still running here. Try again in a moment.", and at the `/terminal …`
  door "Try /terminal again in a moment" (a bare `/terminal` types nothing).
  Then the sentence ends in one of three ways: "Press Enter again in a moment."
  (your line is in the box), "Run /terminal again in a moment." (you typed only
  `/terminal`), "Your line is kept: ↑ in an empty box brings it back." (you typed
  something else meanwhile). The keyboard's sentence ends so too: "…The pane
  takes the conversation back. Press Enter again."
- **"One is being opened" tells its two states apart.** Today a second Enter reads
  "Not opened in a terminal: one is being opened for this conversation." also for
  the two minutes in which that terminal is open and waits at a question of its
  own. Then, once the terminal is in the app's list: "Not opened in a terminal:
  one was opened for this conversation and waits for its prompt."
- **Twenty seconds for the app to list the terminal, where a line of yours waits
  to be typed** (five today). Nothing is lost by the wait but time, and only
  where the app made no terminal. And the sentence no longer says the pane
  "takes" what it can only try for: "Not typed in the terminal: no terminal with
  this conversation appeared in the app's list within 20 seconds. The pane tries
  to take the conversation back. Your line: /ship high". After a plain
  `/terminal` the wait stays five seconds, and the sentence is "No terminal with
  this conversation appeared in the app's list within 5 seconds. The pane tries
  to take the conversation back." (today: "The terminal did not open, or closed
  again at once: … The pane takes the conversation back."). The price: while the
  pane waits its twenty seconds for a terminal the app did not make, a message
  or "Continue here" is told to come again, fifteen seconds longer than today.
  The twenty are a guess, as the five were: nothing has shown how long the app
  can take.
- **A terminal that appears after the pane said none did** is said (today:
  nothing). Where the conversation is there: "A terminal with this conversation
  appeared in the app's list after all: the conversation is there. Your line was
  not typed there." Where the pane has the conversation again, two Claude Codes
  have it, and the pane closes no terminal: "A terminal with this conversation
  appeared in the app's list after the pane took the conversation back. Quit
  Claude Code there: this pane has the conversation again.", for as long as that
  terminal is listed. And after a terminal that never was in the list, nothing
  else opens for the conversation until it is here again: "Not opened in a
  terminal: the one asked for before is not in the app's list, and the pane has
  not got the conversation back. Press Enter again in a moment." (Today a second
  terminal can open beside a first that the app listed late.)
- **The pane no longer stays "in a terminal" with none opened.** This stood here
  as two ways mended (a refused start asked again six times; a stop answered
  with Claude Code still running here). Pass 26's first wave found more ways
  and replaced the rule: "The pane stuck "in a terminal" with no terminal
  open", above, is what the seventeenth install brings. The six tries are
  gone: the pane asks again for as long as it takes, ever more rarely.
- **A message, or "Continue here", in the moment after the terminal was asked
  for** starts no second Claude Code here (today it can, beside the terminal's).
  It is told to come again: "Not sent: this conversation just went to a
  terminal: send that again to bring it back (quit Claude Code there first)".
- **"/doctor" typed whole, in a pane's first moment.** Today: before Claude Code's
  own list has come, the "/" list picks `/skill-doctor`, and Enter ends Claude
  Code here and opens a terminal for it. Then: where you typed the whole name of
  a command, the list highlights no row that is another command's, and Enter
  does what the name says. `/theme` beside a skill named `theme-factory`, the
  same: the terminal opens for `/theme` (today the skill runs). And the
  `/schedule` row no longer carries the name "routines", which is a command of
  its own.
- **The login a command needs** is no longer read from a note that any pane's "/"
  list could have left. `/access` on a login without claude.ai is refused
  whatever another pane asked in between; today that holds only because the two
  steps run back to back.
- **A line that cannot be typed, in a pane you had zoomed.** Today the new
  terminal stays alone on screen, with "Type it there yourself (it is on the
  clipboard)" in the pane behind it. Then both panes show again. And a note about
  the box that comes in the same moment no longer takes that sentence's place:
  the pane's line can hold two sentences.
- **The notification "… needs you"** names a server's tool as the card does, "run
  (evil): ls" (today by the name the server gives itself: "Bash: ls"), and a
  value that is a record as text (today "[object Object]").

Smaller, in the folded tool calls and the pager:

- **"Show earlier (12,306 more)".** The pager's two lines count lines, grouped:
  what a click can bring that the page does not show, a folded run being one.
  The number falls by what a click brought. Today they count rows, not grouped:
  forty lines on screen under "Show earlier (1917 more)", and the number falls
  by 300 at one click and by 40 at the next. A frame whose time was cut short
  says no number.
- **Reading further up while Claude works.** Today, with a page of 40 to 79 lines
  and the view a little above the end, every call that ends brings one more row
  over the top of the page: thirty calls, and forty lines are seventy, the view
  sent back to your row thirty times. Then the page keeps its first row.
- **A run folded from a later page of it, and unfolded again**, no longer sends
  the view to a call some thousands of pixels away: the line stays under the
  pointer. And "Show later (30 newer)" over thirty calls that all stand behind a
  line the page already draws, where a click brings nothing, is gone.

The helper's, for a conversation once its helper is replaced:

- Behind its last word the helper no longer answers `/add-dir` and a hand-over to
  a terminal as done where neither was written. The pane's sentences for it:
  "Not added: this conversation is being put to sleep: run /add-dir again."
  (today "…send that again", where nothing was sent) and "Not opened in a
  terminal: this conversation is being put to sleep here. Press Enter again in a
  moment."
- Claude Code's version is read whole where its line in the program falls across
  the edge of a block the helper reads (17 or 18 bytes before an edge of 8 MiB).
  Today it reads as "2.1.3" or "2.1.33" there, that program is refused at every
  asking, and the pane goes by its own table of commands. No installed version
  is known to fall so.
- A picture taken out of a conversation's file is written whole or not at all (a
  writer that went away in the middle left the first part of a picture for
  good). And through `/clear` the chip shows the last mode the start's arguments
  name that is a mode; where the last one named no mode it showed "ask" until
  Claude Code had started.

Nothing you would see unless you run the tests: every pane a test makes closes
with its test and has a slot of its own (240 of 473 test files opened a pane beside
an open one on the same slot; 17 now, each on purpose); a thread that throws in a
python test makes that test red (one did, unseen); the stand-in for the helper in
the hand-over's random walk answers as the helper does; `tools/test.sh` ends at
Ctrl+\ too, and ends what a killed run left behind. And of pass 26's first wave:
the window of the conversation and the "/" list each have a random walk of
their own that plays a person and reads only what he sees; the hand-over's walk
has a reload of the mod, a second pane and a link that drops; the python suite
is about 150 seconds shorter (584 to 434 by its fixer's two runs, which the
machine's load also moves); the script sweeps a run's leftovers at every end.

### Rare faults that the fifteenth install mended

Each was true of the fourteenth install and is mended in your panes since the
fifteenth; none lost a conversation. The first screen names them in one line.

- **One Cmd+Z that brought back twelve lines or more.** Twelve lines or 1,600
  characters or more in the box, all deleted and brought back by one undo: the box
  showed them as one token, "[Pasted text #1 +14 lines]". Lines you had typed
  yourself were still sent whole, but you could no longer read or change them in the
  box; with a folded paste among them Claude got the words "[Pasted text #1 +14
  lines]" where the log was. Now what an undo brings back stays as it stood: the
  app's undo puts a text back selected, and the pane takes a long text that arrives
  selected for your undo, not for a paste. (Seen in the test app: fourteen lines
  typed, all deleted, a letter typed, two undos: the lines stand in the box,
  selected, no token.)
- **A chart in Claude's answer with a number out of all range froze its pane.** A
  gantt task of 99,000,000 days, a duration or an axis bound of hundreds of digits,
  an axis that crosses 2^53 (`gantt` or `xychart-beta`, three lines of mermaid); or a
  sequence diagram's message line with some hundreds of blanks in a row and no colon:
  the row's drawing never ended, the pane stood still, and it did so again each time
  that conversation was opened. Nobody has met it; pass 22's reviewers made it on
  purpose. Now such a chart shows as its source. By tests.
- **A command that ignored the signal to end ran on after /exit.** A "!" line that
  still ran when its conversation was put to sleep (`/exit`, a move to a terminal):
  the old helper sent the signal to end once and did nothing more. The new helper
  makes such a command end a second later, and the row says how it ended (seen in
  the test app: `!sh -c 'trap "" TERM; sleep 300'; echo over`, then /exit: both
  processes gone, the row "exit -15"). For a conversation that has not rested since
  the install the old helper still holds.
- **A server's form of thousands of fields stopped the pane's drawing** while its
  card was open, so it could not be declined there. It needed an MCP server that
  asks with such a form; none is known. Now such a form is listed, and you can
  decline it. By tests.
- Small ones: a note of someone else's words (a hook's output, what a watch saw,
  another agent's message) with a line break in it was drawn as markup, so it could
  show a heading or a link that read like the pane's own (it ran and approved
  nothing); the working line could read "Retrying (2/10)…" all through an agent's
  steps while that agent waited for a usage limit; a command Claude runs in the
  background that stops to ask for input read "finished" in its row while it still
  waited, and its real end got no row; a short flowchart whose lines join many nodes
  at once (`a & b & … --> c & d & …`) was laid out while its row was drawn (thirteen
  such lines: 47,040 edges, 1.4 s in the reviewer's run); a message of your own that
  begins "Base directory for this skill: " had no row when the conversation was
  read back. Each is mended ("What the fifteenth install brought", below).

### What the sixteenth install brought

The fixes of pass 25's first wave. All of it is IN your panes since 2026-11-24 at
14:44 UTC; what is the helper's holds for a conversation from the moment it next
rests. By tests, but for the two looks in the test app that are named; on the Mac
nobody has pressed a key for any of it.

- **One hand-over to a terminal at a time.** From your Enter on a terminal command (or `/terminal`) until the line is typed there or given back to you, a second Enter or `/terminal` opens nothing and ends nothing: "Not opened in a terminal: one is being opened for this conversation." (in a pane with no conversation yet: "…one is being opened from this pane."). After a plain `/terminal`: until its terminal is in the app's list, or five seconds. Seen in the test app: `/statusline`, Enter, ↑ Enter at once: one terminal, the line typed once.
- **A terminal that never came, or ended at once, gives the conversation back by itself.** With a line: "Not typed in the terminal: no terminal with this conversation appeared in the app's list within 5 seconds. The pane takes the conversation back. Your line: /ship high", the line in the box, and nothing on the clipboard (it said "If one opened, type the line there yourself (it is on the clipboard)"). After a plain `/terminal`: "The terminal did not open, or closed again at once: the app listed none with this conversation within 5 seconds. The pane takes the conversation back.", for a minute. Before, the pane stayed "in a terminal" for good: it waited for "Continue here" or a message.
- **A line that comes back is whole, and its reason is in sight.** One way back for every refusal and every failure of Enter on a terminal's command (NOT for `/terminal` with words behind it, as this line claimed at the last writing: that door loses the line until the seventeenth install): the box as you pressed Enter on it, a paste still behind its token (`/bug` with a pasted log: take the name off, Enter, and the log goes to Claude whole). Only into an empty box: over words you typed meanwhile nothing is put, the sentence stands for a minute, and ↑ has the line. The "/" list stays closed over the line that came back, as after Esc; your next key opens it.
- **The terminal opens beside the pane of your Enter.** The app splits whichever pane has the keyboard, and that is asked a second or more after your Enter, when Claude Code has ended here. Where you went elsewhere meanwhile, the pane first asks the keyboard back, then opens the terminal. Where the keyboard does not come: "Not opened in a terminal: this pane did not get the keyboard back, and the terminal would open beside another pane. The pane takes the conversation back.", the line in the box, nothing opened. Whether the app shows the pane's tab again for that was not seen.
- **The line is typed into the terminal that was asked for.** Another terminal that names the same conversation and was listed first no longer gets it. And where you had the native pane zoomed, the pane no longer un-zooms the new terminal.
- **Where the conversation is here again before the terminal was asked for or typed into** ("Continue here" in that moment): "Not opened in a terminal: the conversation is here again.", or "Not typed in the terminal: the conversation is here again. Your line: …".
- **A `MY_CLAUDE_BIN` with "=" in its path** is refused before anything ends: "Not opened in a terminal: the pane's options name a program a terminal cannot be started with (MY_CLAUDE_BIN: "/opt/a=b/claude")".
- **Which commands are the terminal's, and for which login, by Claude Code's own program.** The pane hands the reading the very program its helper started (two installed versions could give the list of the other one), and a program of another version than the conversation runs is not read. Each command comes with the logins Claude Code offers it to, and the pane refuses only where it knows the conversation has none of them. New refusals: `/access`, `/install-slack-app`, `/use-case` ("/access needs a claude.ai login; this conversation has none."), `/autofix-pr` ("/autofix-pr needs a claude.ai login or a Console profile; this conversation has neither."). No longer refused: `/teleport`, `/tp` and `/remote-env` with a Console profile; and for every login `/passes`, `/privacy-settings`, `/remote-control`, `/rc` (Claude Code's program names no login for them: a look the session owes, under "What is next"). What your own login is, the session has not looked at.
- **`/update` has a row**: "/update", "Claude Code's own /restart", "terminal". Enter opens the terminal with `/update` typed. What the terminal's Claude Code makes of it was not seen.
- **The pane says how to run every command that Claude Code says is not available here.** After Claude Code's own row ("/NAME isn't available in this environment.", "/NAME opens an interactive panel and isn't available in this environment. Run it from the Claude Code terminal instead.", or `/ship`'s "… doesn't start in this kind of session …"), the pane's line: "/NAME runs only in a terminal's Claude Code. /terminal /NAME opens one on this conversation with that typed, for you to press Enter there." Not after "… is turned off while … is set.": there Claude Code's sentence stands alone.
- **A click on a run's line opens the run in place.** The line stays where it is on screen, with every row over it as it was; the run's first calls come under it; what a page has no room for is left out at the newest end, behind "Show later (N newer)", and "Latest" shows. One more click on the line: everything as it was, the end followed again where it was followed. On every later page of a long run its line stands over the page's first call, under "Show earlier (N more)", and a click there folds the run from where you are. Seen in the test app, on "26 tool calls: TaskCreate ×26": the line in place, the first calls under it, "Latest"; one more click and the view is as before.
- **A run's line names a server's tool with its server**, as the card that asks for it does: "notion search (notion) ×2". A server's tool and a built-in of one name are two entries: "Read, Read (files) ×2". Each name is one plain line of 64 characters at most, and a line names the first twelve kinds, then "… N more".
- **A permission card says whose words each line of its "why" is.** Every line is either the pane's own sentence or, on the line after one that ends with ":", what the request says, between quotation marks. The pane's line says who speaks: "A check of Claude Code's own says:", "A safety check of Claude Code's says:", "The classifier of auto mode, a model, says:", "A hook of the plugin "x" (PreToolUse) says:", "A hook from a settings file says:", "Claude Code says:". A rule: "A rule from your user settings is involved:" and under it ""Bash(rm:*)"" (the places: your user settings, this project's settings, this project's local settings, your organization's settings, settings given at the start, an argument of the start, this conversation). In bypass mode "Asked in bypass mode too." is a line by itself before them. The card you met reads: "Asked in bypass mode too." / "A check of Claude Code's own says:" / ""Contains brace with quote character (expansion obfuscation)"" / "A rule from your user settings is involved:" / ""Bash(rm:*)"". Before, the pane's words and the reason stood on one line ("Asked in bypass mode too: …"), so a rule's text or a hook's could read as the pane's. A call that is a plugin's own, not Claude's, is headed "The plugin "tidy" asks: Run this command?". The buttons are as they were. Not seen drawn; no hook's request and no plugin's call was at hand.
- **A card is answered once.** A second click on the drawing of before the answer, two presses of a key, another pane's answer a frame earlier: the second answers nothing and says nothing. Before: "Not answered: the question was already answered (or taken back)." over your own answer, which had counted; after a "no" with words, the words Claude already had were put back in the box; a form's answer went twice.
- **The mode chip through `/clear` and `/restart`.** The helper now says the mode of the start that follows, and the chip shows it until Claude Code names its own (it said "ask" for about a second; Shift+Tab right after went on from the wrong mode). For a conversation once its helper is the new one.
- **Smaller.** A Read, a Write or an Edit whose path is a record where a word should stand shows that record as text on its row. In `/tools open`, what you unfolded stays unfolded when a call of an earlier turn ends late. A recording opened in the app (a test's pane) is let go of when its pane closes: it was held for as long as the app ran; your conversations never were.
- **Nothing to see.** The helper writes nothing into a conversation's own files behind its last word (a half-written `meta.json.….tmp` could stay, 5 of 240 runs of one test walk). A split key's pane takes a document of the layout only by when it was asked for, so answers that cross on a slow link no longer give two conversations for one key (it needs herdr-core's answers over half a second late: never seen). Each frame of a long turn looks at no row behind a run's line.

### What the fifteenth install brought

The fixes of passes 19 to 24 and what you asked for on 2026-11-24. All of it is IN
your panes since 2026-11-24 at 12:10 UTC; what is the helper's holds for a
conversation from the moment it next rests. One line each: first what was new on
2026-11-24, then the newest older one you are likely to meet, then pass 19's fixes
as they stand after the passes since, then what passes 20 to 23 added. "By tests"
and "seen in the test app" say how each was checked before the install; on the Mac
nobody has pressed a key for any of it. Where the sixteenth install changed a
sentence or a rule since, the line says so.

- **Tool calls are folded to a line each, a run of them to one line** (your ask of 2026-11-24: "let's fold tool calls by default, it's just taking a lot of vertical space and mostly not very interesting"). Every plain tool call is one line, and none opens by itself: a command with its output, a Write, an Edit, a review's findings. A call that failed keeps its one line of why under it. A run is calls and thoughts in a row with none of Claude's words, yours, a note or an agent's row between them; once three of its steps are done, a call that ended well among them, the run is one line: "14 tool calls, 1 failed:" and then the kinds by number, "Bash ×8, Read ×4, Edit ×2". Under that line stay, each as its own row: the call that runs, one that failed, was denied or interrupted, one that waits for you, and a call you unfolded yourself. A click on a line unfolds it; Ctrl+O unfolds every run, call and thought, and folds them back; find opens what it stops in and puts it back; "Show in conversation" unfolds the run its call is in.
  - `/tools open` gives the look from before, exactly; `/tools folded` the new one; `/tools` alone the other one. A notification says which ("Tool calls are folded", "Tool calls show what they did"). The choice holds for that pane until it is closed, also across /clear; it is not kept over a restart of the app (a question kept for you, below).
  - Shown as they were: a plan to approve, a question, a workflow's run, and the steps inside an agent's row and in "Background work" (a question kept for you, below).
  - What it saves: a turn of 100 commands with ten lines of output each was 1,101 lines of rows and is 2; the recorded test conversations went from 288 lines to 210.
  - Since pass 24's second wave: the counts on a run's line are grouped ("5,000 tool calls: Bash ×5,000", ", 1,200 failed"). And a call that gets steps of its own stays in its run and keeps its row in sight under the run's line, as a call that failed does (it left its run, the run split in two, and what you had unfolded folded again). Whether Claude Code ever sends steps under a call that is no agent's is not known (a question kept for you, below). The cost: a run of exactly three calls of which one then gets steps shows its three rows again, and is one line again at the next call that ends.
  - Since the sixteenth install: a click on a run's line opens the run in place, and a server's tool is named with its server ("What the sixteenth install brought", above).
  - By tests. Seen drawn in the test app, with the sixteenth install's build: one run's line ("26 tool calls: TaskCreate ×26") and the click on it. How the line reads beside other real rows, and whether three rows becoming one looks like a jump, is for the eye.
- **Claude Code's own commands in the "/" list, and a terminal for them** (your ask of 2026-11-24: "Claude code now includes a new /ship command, why don't I have it available?", "I want my claude to support everything claude supports without having to reimplement everything").
  - Why you did not have it: `/ship` is in Claude Code 2.1.330 and 2.1.331, but a Claude Code without a terminal (the kind the pane runs) does not list it and answers it with "Nothing started. Claude Code's built-in /ship doesn't start in this kind of session. Run claude in a terminal, and type it there." The pane cannot change that from outside.
  - What the pane does now: it reads the commands out of Claude Code's own program (115 of them in 2.1.331; about two seconds once for each version, then kept). The "/" list shows first the pane's commands, then the ones the Claude Code inside it offers, then a third group marked "terminal": the program's commands that neither of the two has, each with Claude Code's own description (for your own start: 56 rows by the recorded lists, 57 with `/update` since the sixteenth install; `/ship`, `/ship:steward`, `/statusline` among those seen).
  - Enter on such a command: the pane's Claude Code ends, a terminal with the same conversation opens and takes the pane's place (it fills the tab), and your line stands typed in Claude Code's prompt there, NOT submitted. Press Enter there. When you quit Claude Code there (`/exit`), the terminal closes, the pane is back with the keyboard, and it starts its Claude Code again by itself.
  - `/terminal` with words after it does the same for any line: `/terminal /ship high`. `/terminal` alone is as before: beside the pane, nothing typed. New for it too: when Claude Code ends in that terminal, the pane takes the conversation back by itself (it waited for "Continue here" or a message).
  - What it is NOT: the command does not run inside the pane. Claude Code itself refuses that in the kind of session the pane runs (the sentence above), so it runs in the terminal's Claude Code, after your Enter there.
  - Where it says no, the line stays in the box with the reason: while Claude works ("… Claude Code would end here in the middle of its work. Stop Claude or wait, then press Enter again."), under a card that waits, and where a paste was still being read at the Enter.
  - What cannot be typed there: Herdr can press only small letters, digits, capitals, blanks and `' , - . / ; = [ \ ]` and the backtick in a terminal. A line with any other character (`:`, `_`, `+`, `#`, a quote, a letter of another script: "/ship:steward", "/ship +bot") opens the terminal and is not typed: both panes show again, the line over the box says "Not typed in the terminal: it has a character the pane cannot type there (:). Type it there yourself (it is on the clipboard): /ship:steward", and the pane puts your line on the clipboard.
  - It waits up to two minutes for Claude Code's prompt in the terminal. A question of Claude Code's own before the prompt (trust in a folder) stands that long: answer it, and the line is typed right after.
  - Where Claude Code ends in the terminal before its prompt came up (you answered "No, exit" at its question, or closed the terminal): the pane takes the conversation back within seconds and says "Not typed: Claude Code ended in the terminal before its prompt came up. Your line: /statusline". Your line is put back into the box where the box is empty, never over what you typed meanwhile, and the clipboard is not touched. (Pass 24's second wave: two minutes later the clipboard was written over, under "Type it there yourself", with no terminal there.) Since the sixteenth install the line comes back with its pastes, and with the "/" list closed over it.
  - One place now says which commands are the terminal's: Claude Code's own list once the pane has read it, and until then (a pane's first seconds, or where the program is a wrapper script) a table of forty-one names the pane carries, `/theme`, `/login`, `/statusline` among them. So Enter on `/theme` opens the terminal from the first second. Before that question comes the login: some commands (`/upgrade`, `/desktop`, `/voice`, `/install-github-app`, …) are offered only to some logins, and without that login the pane says so and ends nothing: "/upgrade needs a claude.ai login; this conversation has none." Until the sixteenth install the pane went by a table of fourteen names of its own; now by what Claude Code's program says of each command, and by that table only while the program is not read.
  - The terminal's Claude Code does not inherit a Claude Code session's markers. Where Herdr's core was itself started from inside a Claude Code session, the terminal said "Transcript saving is off", and what you said there was not saved. The pane now starts the terminal's Claude Code without those names.
  - Back from a terminal, the mode chip shows the mode the conversation is started with from the first frame (it said "ask" for about a second, and a Shift+Tab in that second went on from the wrong mode).
  - Smaller: where no terminal showed up in the app's list, the line says so (since the sixteenth install: "Not typed in the terminal: no terminal with this conversation appeared in the app's list within 5 seconds. The pane takes the conversation back. Your line: …", with the line in the box and nothing on the clipboard); "Not opened in a terminal: Claude Code is still running here. Try again in a moment." names `/terminal` only where you typed it; `/help` says of `/terminal` "Continue in a terminal beside the pane; with words: over the pane, typed there, not sent"; and a line the pane put on the clipboard is not offered as a quote by Ctrl+Q.
  - Seen in the test app (Herdr 0.1.17, Claude Code 2.1.331 on the same machine): the third group; `/statusline` and Enter: the terminal over the tab, the line typed and not submitted; `/exit` there: the pane back with the keyboard, its Claude Code started again, mode and model as before. Seen too, in the first two tries, when the wait for the prompt was still twenty seconds and a question of Claude Code's stood before it: the "Not typed in the terminal: …" line, both panes shown again, the line on the clipboard. Seen after pass 24's second wave: "No, exit" at the terminal's trust question: the pane back within seconds with its sentence and the line in the box; the chip saying "accept edits" from the first frame back; no "Transcript saving is off" in the terminal. Not seen: a pane whose Claude Code runs on another machine than the app (yours: the app on the Mac, Claude on the cloudtop), the turns of the terminal read back in the pane, a line with a character that cannot be typed, `/theme` in a pane's first second, `/upgrade` without the login.
  - The two that were known and open here are mended with the sixteenth install: the line put back into the box no longer opens the "/" list over the sentence that says why; after `/clear`, `/restart` or a rewind the mode chip no longer says "ask" for a second.
- **A permission card says why Claude Code asks, and names the rule involved** (your ask, FB10; pass 24's second wave). Under the call, where Claude Code's request says it: its reason, then the rule involved. The rule is named with where it stands (your user settings, this project's settings, this project's local settings, your organization's settings, settings given at the start, an argument of the start, this conversation), and nothing is said of what it does: Claude Code calls it the rule that matched, and the one seen here stands under `allow` in your settings. The buttons and their answers are as they were. The lines as they read since the sixteenth install are under "What the sixteenth install brought", above: the pane's own line first, the reason or the rule quoted on the line after it. (With the fifteenth they read "Asked in bypass mode too: Contains brace with quote character (expansion obfuscation)" and "The rule involved: Bash(rm:*) (user settings)".) By tests; such a card was not seen drawn.
- **A test or a tool that waits for a process it did not start is no longer slow in the pane** (the top of this file). The helper takes a process that was handed to it the moment it ends (it looked once a second, and took it at the second look). One test file of this repo: 82 seconds under the old helper, 1.9 under the new one. On a Mac nothing is handed to the helper, as before. By tests; it holds for a conversation once its helper is the new one, which is from the moment it next rests.
- **A permission card shows the whole path of the file it asks for** (pass 24). The path of a Write, an Edit, a NotebookEdit or a Read stands whole in the card's heading, wrapped, up to 4,096 characters. A longer one shows its two ends and the count, and such a card can only be denied: "This path has more characters than are shown (N): the call can only be denied here. Deny it; to allow it, go on in a terminal with /terminal and have Claude ask again." Before, a path of 608 characters was cut in its middle, and "Allow once" allowed what was not on the card. By tests; not seen in the app.
- **A server's card says which server asks, in the pane's own words** (pass 24). The heading is always "The server "name" asks for input", with the name Claude Code knows the server by. Everything the server itself says (its title, its message, its fields) stands under a line of the pane's, "Text from the server:" (or "Text from the server, which calls itself "X":"), in one block ruled on its left, as plain lines and never as markup. Before, a server that calls itself "Claude Code" drew "Claude Code asks". By tests; not seen in the app.
- **A server's form with a field of several choices can be answered** (pass 24). The choices are chips with a box each, "pick any" or the bounds beside the field's name ("pick 1 to 2"), and the answer is the list the server asked for. A date field and a field for a date and a time are checked ("… takes a date, like 2024-03-15"). A list whose choices the pane cannot read can only be declined. By tests; not seen in the app.
- **A long list in a row shows its first items and pages** (pass 24): a review's findings (25, then "Show 50 more findings (… not shown)"), the to-dos of a call (40), the pictures of a message (20), a search's results (10). The checklist over the box shows the to-dos around the current one, twenty at most, with "… N more to-dos are not shown" above and below; its heading counts the whole list. Seen in the test app: 26 tasks, the head "5/26 step 6", opened: steps 1 to 20 and "… 6 more to-dos are not shown".
- **A read of the log that was cut short is read again, not taken** (pass 24). The reader now says how many bytes it sent, and the pane holds each answer to that. A read that does not fit is asked again from the same place; if it goes on, the note reads "Not reading the conversation: the log reader answered something unexpected: …. Trying again; …". By tests. Not known: whether the app ever hands a read on cut short.
- The rest of pass 24, by tests:
  - Cards: "Always allow" writes a long rule whole (a rule over 60,000 characters would have been written with its middle cut out), and the card says "Of what "Always allow" would write, N characters in the middle are not shown here. It is written whole."; a form's answer keeps a field named `__proto__`; a line of the pane's that names a server's field has the name in quotes (""Name" is needed"); an empty field's hint is the pane's words ("an e-mail address", "a whole number"); a plugin's name and a conversation's title in a notification show their hidden characters written out, on one line.
  - Rows: a call whose field holds a record where a word should stand is drawn with its text ("[object Object]" stood there, or the row could not be drawn); a to-do list that Claude Code refused, or that you refused, leaves the checklist as it was; what a local command printed as its error, where Claude Code marks it as an error, is plain lines and never markup; a diff of 50,000 lines makes only the lines that show.
  - The link: an answer of the wrong shape to a send leaves the message in the box, with "Not sent: the pane's helper answered something unexpected: …" (the box was emptied and the message was in no log); the line of a part that cannot be drawn ends "/status lists the fault." only where /status does list it; a pane asleep on an older log reads the newer one when the conversation was woken and ended again from elsewhere.
  - The helper: /exit or /terminal in the seconds after Claude Code died while something still held its output reads asleep, not "cut off" (Herdr: not "blocked"); such a Claude Code is said to be over after thirty seconds at the most, however often the holder speaks.
  - The box: a message that a Stop gives back above a "!" line or a "/" line you had typed gets a line: "What came back stands above what you typed: Enter here says all of it to Claude as words, and does not take your line for a command or a shell command." (the shell mark went, and nothing said so); two more narrow faults around a paste and an undo are mended.
  - The pane in Herdr's agent list: a pane whose tab is not shown has one stand-in, not two or three; a jump from agent to agent asks for the keyboard once for each jump, and does not take it from a pane you pressed a key in meanwhile; a split key's pane starts in the folder of the pane the key was pressed in also where two keys are pressed close together or the mod is reloaded right after the key; a folder with two blanks in a row in its name reaches the stand-in whole.
  - From the second wave. A split key's pane that could not be made at first is asked for again by the same try that learns of the failure (it said "The new conversation could not be opened yet: the app made no pane for it. Trying again." for 4 to 28 seconds longer than it need, and for good where that try was the last), and after its last try it does not stay beside its new conversation saying "This pane has no conversation of its own. Close it, or press the key again.". A server's form whose bounds no number of choices fits says "pick none" beside the field where the field is not needed and "no pick fits: decline the form" where it is ("pick 3 to 1" stood there), and bounds that are no whole numbers are read as counts you can pick. Lines of yours that a real Cmd+V of a word replaced come back as lines by an undo, not as one "[Pasted text …]" token. Where Herdr's core was started from inside a Claude Code session, the shell the helper asks for your environment starts without that session's markers (a start file that branches on `CLAUDECODE` gave the pane's commands another PATH). And nothing to see: the reading of Claude Code's commands stops at a file that is no file and holds its memory to a cap, and a reading that ran out of its time is asked again instead of being taken as the whole list.

- **A half-typed "/" command no longer runs on Enter** (pass 23; the top of this file). Enter takes the pick of the "/" list only while the list is drawn. With a blank or a line break behind the letters no list is drawn, and the line goes as it is: a command where the name is whole ("/clear " runs as before), else to Claude Code as words, as a name nobody knows always went. Seen in the test app: "/cl " and Enter: the row "/cl" goes to Claude Code, which answers "The slash command /cl is not available in this session. Available slash commands include: …"; the conversation is the same one. What it costs: "/mo " with a blank and Enter no longer completes to "/mode "; Tab completes, and Enter on "/mo" with the list open takes its pick as before.

- **The mod's keys survive any write of your keys file.** The app builds its keymap anew at every write of keys.json: a key changed, a blank line added, the same bytes saved again, a bare `touch`. Each drops what the mod bound. The fourteenth install mended the first kind only (it looked at the app's keys, and those read the same after a write that changes nothing): there a save or a `touch` of keys.json that changed nothing killed Tab, ↑ and Esc in the box. Now each pane waits for the write of the file itself and binds its keys again. Seen in the test app: a touch, a blank, the same bytes: Tab completes after each.
  - Since pass 20: each pane keeps a timer of its own for the second binding, which is still made once for all panes (the timer was the one pane's that heard of the write first: where that pane closed, nobody bound again), and a watch the app let go is asked for again after 30 seconds (it ended for good).
  - One set of keys that cannot be bound no longer leaves the sets behind it unbound for good.
- **Two native panes in one tab: the keyboard stays in the box it was in.** Before: after an install or a reload (anything that loads the mod anew) the keyboard could land in the other pane's box while the app still named yours. What you typed next, and its Enter, went to the other conversation, and it did not mend itself. Now each pane asks the app's layout document which pane it is, and takes the keyboard only where the app's focused pane is its own.
  - Seen in the test app, two native panes in a tab: the mod's files saved with the keyboard in either pane, and what is typed next lands in that pane; another tab shown, the files saved, the tab shown again: the keyboard is in the pane it was in. A single native pane behaves as before.
  - Not seen: a jump from Herdr's list to each of the two panes' agents, the same with `/agent off`, the app's restart.
  - What it costs: letters typed in the first moments of a split go nowhere (not to the old pane's box; seen). Two panes opened alike (two on one slot, two without props in a tab) get the keyboard after a reload only some seconds later (with `/agent off`: at the next press).
  - Since pass 20, by tests (not seen live: it needs a second machine, or two panes on one slot): a pane in a tab of this computer whose Claude runs on a far machine no longer waits for the far machine's answer before it takes the keyboard (with the far link hanging: 20 seconds); a second pane opened with a slot another pane has no longer goes by the other pane's name for good.
  - Since pass 21, by tests: among the machines the app names, a pane asks this computer's layout document first, and a far machine the app calls unavailable last (pass 20's own fix had put a far machine first where the app listed it first: with its link hanging, a pane in a tab of this computer had no keyboard for 20 to 40 seconds after a reload). While herdr-core says no, a tab's pane asks for its own panes seven times in five seconds, a second apart at most (one that came back in the fifth second was never asked, and the pane made up a new conversation and kept it).
- **A paste over selected text replaces it, also when Enter comes inside the clipboard's read.** Before: with a word selected in the box, Cmd+V over it and Enter before the read answered, the paste landed in front of the word it was to replace. "fix the bug in [foo]" with "bar" pasted sent "fix the bug in barfoo"; "!rm -rf [build]" with "dist" pasted ran `rm -rf distbuild`. Now the paste takes the place of what was selected.
  - And a "/" line or a "!" line runs after such an Enter only where the paste added to what you typed. A paste over a selection in such a line, one in front of your command, or one behind a bare "/" or "!" is not carried out: "Not sent: the paste was still being read. Look at the box, then press Enter again.", with the box as the paste made it. (Until the fifteenth install the line ended "Press Enter again.")
  - Since pass 20: two Cmd+V over one selection, the second before the first has landed, land one behind the other (the second landed inside the first). A file pasted into a "/" line or a "!" line stops the Enter ("!cat" went to Claude as words, with the file). A folded paste keeps its text when the box is put back after an Enter that was not to send (a token the Enter's line break had touched lost its paste).
  - Since pass 21: that stopped Enter has a line of its own: "Not sent: the paste attached a file, and with a file this line goes to Claude as words. Take the file off to run it." (It said "…press Enter again", and that Enter sent the line to Claude as words, with the file.) A line that had a file attached at the key already takes one more and is sent. And a paste takes the place of what was selected at its key for as long as those words still stand there, wherever the cursor went meanwhile; where you typed over them, nothing gives way; the cursor, or what you selected meanwhile, stays with its words (a word selected for a second paste was selected no more, and the second paste went in before it).
  - Since pass 22: a file that a slow read attached to a "/" line or a "!" line gets that same line (it said "Press Enter again once it is in the box", and that Enter sent the line to Claude as words, with the file). A paste keeps its place where you deleted one of two equal stretches beside it, where your key wrote what already stood there, and where you typed a letter right in front of the selected word ("!rm -rf distxbuild"). Enter over the whole selected command of a "!" line runs it (nothing ran, and nothing said so).
  - Since pass 23: the box was walked at random by program (44 kinds of act, a check after every act and every send), and ten more ways a paste lost its place are mended. Among them: a paste right behind the "!" or the "/" of your line, with Enter in the same motion, is not carried out where it put its words in front of your command ("!ls" ran `lx -la; rm -rf ~; ls`): "Not sent: the paste was still being read. Look at the box, then press Enter again." A long paste that begins with "!", with "!" typed before it landed, is words and never a shell line. A held Enter leaves the line over the box standing. The walk is a test now and runs with every change to the box. In the pass's second wave the box's memory was made one rule: the text before every edit is remembered (the last sixty-four), and a text that stands in the box again has the places it had, thirty-two edits back and the way forward again.
  - Since pass 23 too: what an undo brings back is not folded as a new paste, your own typed lines and a pasted log alike, from however far back the undo reaches ("Rare faults that the fifteenth install mended", above). The pane knows an undo by what the app does: it puts the text back selected. Seen in the test app: fourteen lines typed with Shift+Enter, all deleted, "x" typed, two undos: the fourteen lines stand in the box, selected, no token.
  - Since pass 23 too: the line over a token that has no paste behind it says what Enter does with every kind of line: ""[Pasted text #1 +14 lines]" is only these words: the text that was pasted is not in the box. Paste it again, or press Enter again to go on with these words in its place." (It ended "press Enter once more to send the words as they stand", also over a "!" line, which that Enter ran.)
  - By tests only: these states exist on a Mac alone. Yours to try: "Only you can do or see".
- **Enter over a selected line break no longer sends what your last edit took out.** Found by pass 20 in pass 19's fix, and seen live in the test app: "!echo x y z" with "y" selected, Shift+Enter over it, the new line break selected, Enter: `echo x y z` ran, with the "y" you had just taken out. Seen mended there: the word taken out stays out.
- **A permission card of its own for a skill an MCP server serves.** Claude Code 2.1.330 asks before it loads such a skill. The card's heading is "Load this skill?", the skill's name stands in the card's box, and a skill whose files are not the ones you allowed before gets "This skill changed since it was allowed." as a warning line of its own. Under it, each only where it has something to say: "The skill that loads is not the one named above: "…"." as a second warning, where the skill that loads is not the one the call asked for; "From the server "…", version …." (or "Its version is …." where only the version is left to say), where Claude Code's own sentence does not hold them already; what Claude Code says of the skill; "Text from the server: "…"" for what the server itself says of it. Before, the card read "Allow Skill?" and drew nothing of what Claude Code says of the skill, so a changed skill could be asked with no word of the change. By tests only: no such ask was seen (it needs an MCP server that serves skills).
- **A recurring schedule is held for the age its answer names.** Claude Code 2.1.330 names an age for each schedule that comes again (30 days as it comes); the helper held every one 7 days. From day 7 the helper took itself for one that wakes for nothing: it could end itself half an hour after its tab was last shown, and the schedule's turns were missed until the tab was shown again. Now exactly: the age its answer names, a year at most; seven days where the answer names none (as Claude Code does); thirty days for a job that never ages and for one first heard of in a list.
- **A job a "!" line left running counts as work.** After `!npm run dev &` the helper does not rest while the job lives: it is not replaced at an install and not put to sleep for being unread (up to a day with nobody looking). Before, such a job ended with the helper and nothing said so: at every install's reload, half an hour after its tab was last shown, five minutes after the pane closed. Where the helper ends all the same (`/exit`, a move to a terminal, the day), a line says which job ended: "What `!npm run dev &` left running ended with Claude Code." Since pass 22 that row is drawn as a warning, not as a failure: /exit did what the line over the box said it would. Seen in the test app: the helper counts `!sleep 90 &` until the job is over. The line itself: by tests.
  - The fifteenth install itself still ended such a job, unsaid, where one ran: the helpers behind your panes were the fourteenth install's, which did not count it. Your conversations were idle at the install; whether one of them held such a job was not looked at.
  - From now on, a pane whose conversation holds such a job keeps the older helper at the next update of the pane, until the job ends. The pane now says so, once for each thing that holds the helper, in the line over the box: "The pane was updated. The pane's helper for this conversation is updated too once the "!" command that still runs has ended, or after /exit, which puts the conversation to sleep and ends everything it still runs." The line is drawn dim, with the info sign, not as an error: nothing went wrong. Seen in the test app (`!sleep 600 &`, then the helper's file changed under the pane: the line, dim, with the info sign; the sleep ended by hand: the helper was replaced 20 to 30 seconds later, the line was gone, nothing was said). The same sentence stands for the other two things that hold an older helper: "…once Claude's work in the background has ended, or after /exit, which puts the conversation to sleep and ends everything it still runs." and "…once no loop or schedule is left, or after /exit, which puts the conversation to sleep and ends everything it still runs." While something holds the older helper the pane asks once a minute, since pass 22 through a turn and under a card too, so the update comes within about a minute of the job's end (it could take a quarter of an hour). A pane that starts under such a helper says the line too (pass 21: it was said before the log's start was read, and lost; pass 22: it was lost again where a long log is read in pieces, and now waits for the whole log). Send now's line names it too: "Send now comes once the "!" command that still runs has ended (or after /exit): the conversation was started before the pane was updated". By tests: the other two lines and Send now's.
  - Where the helper ends and says a job ended, the job has ended: one that ignores the first signal is made to leave a second later (it ran on under a row that said it ended). By tests.
  - Since pass 21, a job the helper may not end (it runs as another user) has a row of its own, and is not waited for: "What `!sudo -n sleep 600 &` left running could not be ended with Claude Code: it runs as another user. If it should not run on, look for its process on Claude's machine and end it yourself." By tests.
  - A helper that was killed from outside while it held such a job says so at the next start, and ends nothing: "What `!npm run dev &` left running may still be running on Claude's machine, or ended with the pane's helper that held it: that helper was ended from outside, and nothing here ends the command now. If it should not run on, look for its process there and end it yourself." Since pass 21 the same row names a "!" line that still ran when the helper was killed. Seen in the test app: `!sleep 40` running, the helper ended with `kill -9`, a message sent: a new helper, the row above the message in the error's colour, and the answer came.
  - Since pass 22, a "!" line that still runs when the helper ends (/exit during `!make`, an install) keeps its row's end. Seen in the test app, `!sleep 300` and then /exit: the line's row with "(no output)" and "exit -15", under it in red "`!sleep 300` ran, but Claude was not told: Claude Code is not running", then "This conversation is asleep. Send a message to wake it.", and nothing left running. Before, most times, the row read "The pane's helper stopped before this command ended: what it printed is not known." (that row, where it still comes, now goes on: "The command ended with the helper, or runs on if the helper was killed.").
  - Since pass 23: where such a line's shell ends at the signal and a job the line started ignores it (`!sh -c 'trap "" TERM; sleep 300'; echo over`), the job is made to end too, and the helper's file says that nothing is left (the row said "exit -15" and the job ran on, with no word at the next start). Seen in the test app, that line and then /exit: 8 seconds later both processes are gone; the rows read "exit -15", then "`!sh -c …` ran, but Claude was not told: Claude Code is not running", then "This conversation is asleep. Send a message to wake it.". And a "!" line entered in the same millisecond as the helper's end is not started behind it; its row says "`!make` was not run: this conversation is being put to sleep: send that again" (by tests: it cannot be made by hand).
  - How such a row names your line: its first 200 characters on one line, a line break as "⏎", a character that does not show by its number (`\u{202E}`), between more backticks than the line itself has in a row: ``` ``!echo `date` &`` ```. (A backtick of the line's own ended the quote early; a line break made the pane draw the whole row as markdown.) The backticks show as written.
- **A session id that begins with a dash is refused.** A file in the projects folder named like an option of Claude Code's (`--dangerously-skip-permissions.jsonl`) is not listed by `/resume` and not found, and a start that names it is refused.
- The rest of pass 19, by tests: a split key pressed within a second of a reload gives one conversation, up to a second later (a slow layout document could give two, one empty); a leftover split pane in a tab of another space is replaced in that space's folder, not the one in front's; a tab whose record is gone no longer takes the conversation of the split pane beside it; a number the log has no word for (NaN, an infinity) no longer costs its row; a conversation file with a damaged compaction no longer makes the helper forget its schedules; a conversation file in which a workflow run's row holds a bare word for its message is read back all the same; a log that cannot start over is tried again at growing waits, not every ten seconds; writes of the layout document that met another writer's change count as a failure only where they come in a row (four with quiet looks between them added up to one). Nothing to see: where the helper passes over something that raised, its own terminal now says where it was raised (`hc read mc-<slot>`), with no control character of a file's in it.
- The rest of pass 20, by tests:
  - A skill an MCP server serves: its row opens to the skill's words (it opened to "Launching skill: …").
  - A flowchart with very many statements on one line counts as large and stays source until "Draw it anyway" (it was laid out inside the row's drawing). Since pass 21 a flowchart is also large by what its parse makes, 240 nodes and edges or more: thirteen lines of `a & b & … --> c & d & …` made 47,040 edges under every limit of the source. One that would make 5,000 or more is shown as its source. A ";" counts as a statement's end in a flowchart only, and a line of over 500 characters alone no longer makes a diagram large (pass 20's rule counted every ";" and any such line: 8 of 28 table sources were no longer drawn).
  - A background task that starts again after it ended shows nothing of its first end (the row read "background" over the first run's report, or "failed" over it). Since pass 21 the pane tells a task's ends apart by the run Claude Code names on the task's lines and on its message, not by counting them (the late message of a first end ended the running task; one end drew two rows; a later end lost its result).
  - Typing in a very large box costs less (2.6 ms a key at 200 KB, now 0.4); a card whose reason is very long no longer slows each key typed under it.
  - A resting helper no longer wakes 28 times a second. Seen in the test app after it: a short turn streams and ends as before.
  - While herdr-core says no, a pane asks for its tab's panes seven times in five seconds (every look asked: 42 processes; pass 20 made it five, pass 21 seven).
- The rest of pass 21, by tests:
  - A message of your own that begins as a skill's words do ("Base directory for this skill: …") has its row when the conversation is read back (it had none, or stood under a Skill call).
  - A Skill call that brought no words does not take the words of a later skill.
  - A start over a very long conversation is faster: 12,000 short turns took 2.4 s, now 0.17.
  - The card of a served skill reads "Its version is …." where the server is named already (it read "From version ….").
- **A chart with a number out of all range no longer freezes its pane** (pass 22's three highs; "Rare faults that the fifteenth install mended", above). Every loop that draws a chart's marks ends by a count of its own; a gantt whose times no date holds and an xy chart whose axis has no sound step make no chart, and the source is shown; a sequence diagram's line of hundreds of blanks is read at once (250 blanks took 3.8 s). By tests through the pane's real row, each red before; not seen in the app: it would need an answer that writes such a chart.
  - With it: a diagram with a line of over 1,000 characters counts as large in every kind but a flowchart, and stays source until "Draw it anyway"; a layout that holds a number that is none shows as its source, under "mermaid (shown as source)" (pass 23).
- **A very long or very dense line of code is drawn plain** (pass 23's high; the top of this file). A coloured line is charged by its pieces, and a block the row cannot pay for draws its lines plain: one piece a line, the whole text, behind the same line number and sign. In a Write, an Edit, a Read, a code block and a text figure. Usual code looks as before (every row of the recordings draws the same). Seen in the test app: a Write of one line of 11,893 characters and the Read of it, both rows drawn, the line plain and wrapped. Not seen: a line of 500 KB.
- **A server's form the card cannot draw whole can only be declined** (pass 23). A card holds so much of an MCP server's form: forty fields, and 200 choices to click over all its fields. A form with more of either is listed, its first forty fields by name, with no field to type in, no choice to click and no Send, and under it: "This form has more fields or choices than are shown: it can only be declined here. Decline it; to fill it in, go on in a terminal with /terminal and have Claude ask again." Decline and Esc answer it; words sent from the box under it get "Not sent: the form above can only be declined here (Esc cancels it)." On a permission card, a call with very many fields shows forty lines and "N more fields of this call are not shown. Allowing covers them too." Before, a form of thousands of fields stopped the pane's drawing while its card was open; and the first fix had a hole, found by the pass's thermo lens and mended: where one long list used up the 200 choices, a needed field after it drew no choice, and Send was drawn and could never go. What it costs: a single list of 201 choices could be answered from its first 200 and can only be declined now. By tests; not seen: no server with such a form was at hand.
- **A part of the pane that cannot be drawn leaves a line in its place** (pass 23), and the conversation and the box are still drawn. A card: "This card could not be drawn: what it shows has a shape my-claude does not know. Esc denies it. /status lists the fault."; nothing approves or picks on such a card ("Not answered: the card above could not be drawn, so nothing is approved or picked on it. Esc denies it."). Esc is named by what it does on that kind of card: it denies a permission, keeps planning on a plan, skips a question, cancels a server's form, declines a server's other request. The box: "The box's controls could not be drawn: …. Typing and Enter still work. /status lists the fault." A row: "This row could not be drawn (text): …. /status lists the fault." A line of the log: "my-claude could not read one of Claude Code's lines (system/hook_response): it has a shape my-claude does not know. The lines after it are read." These lines name the kind of thing and the kind of fault ("what it shows has a shape my-claude does not know", "what it shows is too large or nested too deep", "my-claude ran into a fault of its own"), not the JavaScript message. The message is kept for a report: `/status` has a "Faults" section where there is any, one line for each part that could not be drawn with how often it happened, and a click on a line copies it with its trace. By tests; not seen in the app (such a part cannot be made by hand; seen: `/status` on a healthy pane shows no "Faults").
- **A conversation that is not being read says whose fault it is** (pass 23). Only a link that is down reads "Not connected: …. Trying again; what Claude does meanwhile shows when the link is back.", as before. Where Claude's machine answered and the log could not be read, the note reads "Not reading the conversation: the log reader answered something unexpected: no place in the log. Trying again; what Claude does meanwhile shows once it is read again."; where the pane's own code failed under the reading, "Not reading the conversation: my-claude ran into a fault of its own. /status lists the fault. Trying again; what Claude does meanwhile shows once it is read again." (It read "Not connected: my-claude could not go on reading the log: …" with the retry said twice.) An empty pane is headed "Cannot read the conversation" in those two states. The dot in the pane's head still says "offline" in all three. By tests; not seen in the app.
- The rest of pass 22, by tests:
  - A conversation read back from its file shows each run of an agent with its own status and report (the second run's status stood over the first run's report).
  - A word from a background command that goes on (it waits for input) is a note and no end: the row no longer reads "finished" while the command waits, and its real end has its row.
  - A note whose words nobody here wrote (a plugin's, what a watch saw, another agent's message, a task's sentence) is plain lines, never markup. Pass 23 turned the rule round: only notes whose words are Claude Code's, Claude's or the helper's are markup; a hook's words and a failed plugin install are plain too. A plain note longer than forty lines says how much it leaves out, with the count grouped: "… 99,960 more lines are not shown".
  - What a card keeps of its request is that one request's (a second request under the same id drew the first one's command and reason).
- The rest of pass 23, by tests:
  - The words on screen say one thing one way (some forty sentences changed). A cut says "… are not shown" everywhere ("⋯ 2,655 characters are not shown ⋯", "… (800 more characters are not shown)"). What the "!" starts is "a shell command" in every line, as in `/help` ("Not quoted: the box holds a shell command, and the quote would run as part of it. Clear the box first."). A line that asks for a second Enter says "press Enter again". `/continue` and `/resume` both say "No earlier conversation in this folder." Esc is named by what it does on that kind of card (above).
  - A to-do list's row and the checklist over the box name the same item as the current one (where the item in progress came without its "doing" wording and a waiting item stood before it, the row named the waiting one).
  - A Claude Code that dies while something else still holds its output is shown as ended within about five seconds, and the next message starts it again (the pane went on showing it as at work; nothing that holds the output so is known in Claude Code 2.1.330).
  - A tool call whose input holds the words of a stream piece keeps its row when the pane is opened again (the row showed live and was gone at the next opening).
  - The working line says "Retrying (2/10)…" only for a retry of Claude's own request, and the word goes when Claude's message has arrived or a new turn begins.
  - The end of background work that a Claude Code that died had left is told once at the next start (it drew two rows for the one end, in two wordings of Claude Code's).
  - A conversation's title shows its hidden characters written out, in the pane's head, in Herdr's toast and in its list of agents (a title could turn its letters around).
  - A checklist with an item that is no item no longer costs the whole message its row.
  - A log that answers "nothing" at once, again and again, is read at most twice a second after the third time (each read was a new process on Claude's machine).

### What the thirteenth and the fourteenth install brought

Everything since the twelfth install (2026-11-22): about 215 commits, the fixes of review
passes 16, 17 and 18 and what you asked for. All of it is IN your panes now. One line
each. Only the fourteenth brought: the simpler pane by a split key, the keys that
survive a change of your keys file, and the fix for a cost that is no number.

What you asked for:

- **A native pane by a split key (FB5).** `cmd-alt-j` opens a new conversation to the right of the pane you are in, `cmd-alt-shift-j` below it, in the same tab, as `cmd-d` and `cmd-shift-d` open a terminal. It starts in that pane's folder, on its machine, and takes half of that pane's room.
  - How: the pane the key makes holds no conversation. The mod finds it in the app's layout document and replaces it, within a moment, by a pane with a conversation of its own. Nothing is guessed by time or by order: N presses give N conversations at any key-repeat speed (by tests), and each pane keeps its conversation across a reload.
  - If the app's layout cannot be read, the pane says so after two seconds ("The new conversation could not be opened yet: the app's layout could not be read." and under it "Trying again."). It tries again five times in its first minute, and at the next split key, reload or start of the app. After the last try it says "This pane has no conversation of its own. Close it, or press the key again."
  - It never shows the tab's conversation. The build of the thirteenth install could (a pane that could not be replaced "went on by its tab"); the reviewers found six defects in that one choice, and it was deleted.
  - Seen in the test app, with the builds before that deletion: one split beside a terminal, four splits started at once, a reload, two splits in the middle of a turn. Since it: by tests only, the lines above too. Never seen: your own key on the Mac.
- **No status line under the box (FB6).** The pane no longer runs your `statusLine` command and draws nothing of it. `/config` (also `/settings`) still lists the setting. `/statusline` is Claude Code's own command for the terminal's status line: since the fifteenth install Enter on it opens Claude Code in a terminal (it said that the pane shows none).
- **The Quote button keeps its background (FB7).** Under the pointer the pill went see-through and the rows behind it showed. Seen mended in the test app.
- **The mod's keys survive a change of your keys file (FB8).** What happened to you: after the session added the two split keys to your keys file, Tab, ↑ and Esc in the box did nothing (the "/" list stayed open, nothing was completed). Why: the app builds its whole keymap anew whenever keys.json changes, drops what a mod had bound, and says nothing; the mod bound its keys once. Your mod was reloaded at once, which brought them back. Now the pane looks every second whether the app's keys changed and binds its own again (`mod/keymap.js`): a key added, moved or taken out cannot do this again. Seen in the test app: the keys file changed, Tab still completes. Found since: the app does the same at a save of the keys file that changes no key (the same bytes, a `touch`), and that look cannot see it. The mend (the pane waits for the write of the file itself) came with the fifteenth install: "What the fifteenth install brought", above.
- **The workflow view, its later rounds (FB3).**
  - The permission card of a Workflow call shows the script and, under it, everything the call hands the script (its args), whole; they were cut at 200 characters. PgDn reads on through both.
  - A run that waits for the usage limit says until when: "waits for the usage limit · resets in 1h 30m", counting down; "Background work" says "waiting · resets in 1h 30m". An agent that waits its turn reads "waiting", with no clock. An agent still at work in such a run keeps its word and its clock.
  - A run held because the login changed says "the login changed: continue it from the terminal" on its row, and "waiting · login changed" in "Background work".
  - An agent that Claude Code starts again (a retry) gets a new name inside the run. Its open sheet used to lose its steps; now it stays open as an "earlier try", says what became of the agent and has a button "Open the new try".
  - "paused" means ended, as Claude Code itself means it: the row and "Background work" say "paused", with no Stop and no clock, and the run's agents read stopped.
  - An agent's sheet: when "Read again" fails, a line beside the button says so. A running agent that has written nothing yet reads "Nothing written yet: the agent has only begun."
  - A run that was started again (resumed) shows its own result, and the first run's row keeps its own answer; each took the other's.
  - A run's clocks go on while Claude rests or a card waits; the line of the run's end stands before Claude's answer; a blocked agent's word is amber, as its dot.
  - By tests only, no real run has shown them: "paused", "blocked", an earlier try, the wait for the usage limit, the login hold.

An Enter and a paste (on the Mac a paste is read from the clipboard, and that read can be slow or fail):

- **The one rule: what a key acts on is the box as it was when you pressed it, plus a paste that was already on its way.** And a paste never turns the Enter into another kind of act: words stay words, and what a paste alone made into a "/" command or a "!" line is not carried out. Where that does not hold, nothing is sent or run, the box stays as it is, and a line says why:
  - "Not sent: the paste is still being read. Press Enter again once it is in the box." (after 1.5 seconds the read still goes on; also over an empty box)
  - "Not sent: the paste was still being read. Look at the box, then press Enter again." (the box is no longer the one you pressed Enter on: you typed on, or the paste made a command of it; until the fifteenth install the line ended "Press Enter again.")
  - "Not sent: the paste could not be read. Press Enter again to go on without it." (the read failed or brought nothing)
- Before: such an Enter waited up to 12 seconds and then took whatever the box held by then, other words or a "!" line you were still typing, which ran (pass 17). The first mend left a door: "/mode bypass" pasted into an empty box with Enter in the same motion was carried out, with no question (pass 18).
- The rule holds by every door that sends from the box: Enter, the send button, Ctrl+Enter, and a key of your own bound to `my-claude.send` or `my-claude.sendnow`.
- Under a card: a "no" that would take the box's words while a paste is still being read is not answered, and a line by the card says "Not answered: the paste is still being read. Answer again once it is in the box."
- A file pasted a second time, then Enter: the message goes (it was told "the paste could not be read"). Ctrl+Enter over an empty box takes a paste that is on its way, as Enter does.
- An Enter that waited for a paste answers no card that arrived in that wait, and none that was answered meanwhile: the words stay, with a line.
- The cost: Cmd+V of a large screenshot and Enter at once may need a second Enter.

Cards:

- A command line in the box is no longer taken as the words of a "no": with `/model opus` or a half-typed `/he` in the box, Esc or Deny sent that line to Claude as your reason and emptied the box. A "no" now takes only what Enter there would give the card.
- A "no" to a server's request that takes no words (a link to open, a request with no fields) leaves the box alone; your typed words were lost. Enter there says "Not sent: the card above takes no words. Accept or decline it first (Esc declines it)."
- On a card with two questions, an answer typed in the box comes back to the box when the card is then skipped, with a line ("Skipped: what you typed as an answer did not go. Your words are back in the box.").
- A card with one huge line that has no blanks (base64, a data URI, hex) no longer freezes the pane: a megabyte took 1.7 seconds inside one frame, and each retry ended at the same place.
- Hidden characters in what a card asks a yes for are written out (as `\u{202E}`): more of them now, the braille blank among them.
- Claude's own description of a call is one line that begins "Claude:", on a command's card and on a Workflow's. It read like the pane's own notes.
- A field the pane has no word for is named in quotes on a card.
- Esc on a card under an open sheet closes the sheet first; it said "no" to the card and left the sheet.
- A line above the box goes when its reason is gone: "Pick an answer for every question first" stayed after the card was answered, a line about an attached file after the file was taken off.

Starting, and reading a conversation back:

- A damaged conversation file no longer keeps a resume stuck: one odd line in the file left the pane at "starting" and no Claude Code began. Now the start goes on, and one of three lines says what is missing: "A message of this conversation could not be read back from its file and is missing here; Claude has it all the same.", "A part of this conversation could not be read from its file, and something may be missing here; Claude has it all the same.", or "This conversation could not be read back from its file and is not shown here; Claude has it all the same."
- One odd file in a folder no longer empties `/resume`'s list ("Could not list the conversations") or fails `/continue`: that file is left out and the others are listed.
- A conversation whose file holds a cost that is no number opens; the pane stayed at reading the history, at every start.
- A folder whose `.git` is a pipe no longer hangs the pane's start; no trust question came and the pane said nothing.

Herdr's ring and its list of agents:

- A zoomed pane you are looking at brings no ring, no toast and no Done mark; Herdr rang "done" over it. A turn that ends within a second after you left such a pane is told to Herdr when the ring is due; it brought no ring at all.
- "Finished" rings only where a turn ended, not where a card went away by itself.
- A split beside a single native pane could, rarely, leave Herdr deaf to that pane for some seconds (the pane then rang for itself). It no longer does.

Runs with many agents:

- A run's log no longer grows with the square of its agents (65 MB at 300 agents, now 0.67 MB), and a pane that opens during the run is no longer sent all of it.
- A run of thousands of agents keeps its list whole and draws its row fast; a run's file over 4 MB is not read.
- The line of a workflow's end lands a tenth of a second after the news; it came up to a second late, after Claude's answer had begun.

The rest, one line each:

- The line of a task's end and a long text a run returned show `&`, `<`, `>` and line breaks as they were written.
- An entry of "Background work" with no start reads "queued"; it read "running 0ms".
- `/help` says which "/" commands do not go to Claude Code (its screens that only the terminal has).
- A stand-in terminal that could not be ended (its machine was away) is ended later.
- Nothing to see: the rules of a workflow, the words of the cards and the mod's keys got files of their own (`mod/workflow.js`, `mod/tasks.js`, `mod/askwords.js`, `mod/keymap.js`). The tests lens of pass 18 broke the fixes of passes 16 to 18 one at a time, 288 breaks: 46 real gaps in the tests, all filled.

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

### Questions kept for you

None of these holds anything up: each says what the pane does meanwhile. You said
you would answer them all later; they are kept here until then. Each ends in a
question that a word answers. (The words lens of pass 25 found that three of them
asked nothing. Two that stood here are gone from the list: the one about "A hook
from a settings file says:" is overtaken, since the repo's card says "A hook
says:", in your panes with the seventeenth install; and the one about `/passes`
and its kind waits on a look the session has not made, so it is under "What is
next" until there is something to ask.)

New on 2026-11-24:

1. **Should the steps inside an agent's row fold too?** Tool calls of the conversation
   are one line each now. The steps inside an agent's row, and in "Background work",
   show as they did: the newest ones with their output and diffs. They can be one line
   each as well: it is one condition in the code. Fold them too?
2. **Should `/tools open` be remembered?** Today the choice holds for that pane until
   it is closed; a new pane, and the app after a restart, begin folded. It can be kept
   for good, as `/quote auto off` is. Keep it for good?
3. **May the pane name itself to Claude Code as the VS Code host?** Claude Code starts
   a command like `/ship` only in its terminal, or where the program that runs it
   says it is VS Code or the desktop app. If the pane said so, such commands could
   start inside the pane, with no terminal. NOT taken: it would tell Claude Code, and
   whatever Claude Code reports, that you use another client than you do. So the
   terminal it is, until you say otherwise. May it?
4. **`/tools open` typed at the conversation's end stops following the end: wanted?**
   The view stays on the row at its top edge, so what you were reading does not
   move, and the end leaves the view ("Latest" comes up). It can follow the end
   there instead. By tests; not seen in the app. Should it follow the end?
5. **Steps under a call that is no agent's.** The pane draws the steps of an agent
   (Task, Agent) inside its row. Should Claude Code ever send steps under another
   call (a skill that works in a context of its own), nothing draws them today: the
   skill's row shows the skill's text and no step. Whether Claude Code sends such
   steps at all is not known; the session looks at it in the test app first
   ("What is next"). If they do come: draw them as an agent's steps are drawn?

New with the sixteenth install (2026-11-24, afternoon). Each is a choice a fixer
made and the main session kept for you to judge; the pane does what the line says
until you say otherwise. Where the ledger gives a reason for the choice, it is
said; the main session wrote down no lean of its own beyond keeping them.

6. **The card's "why" in bypass mode is five small lines where it was two.** Built
   so because each line is either the pane's or a quoted one, never both. Not
   seen drawn yet: the session looks at it in the test app first. Too many?
7. **Where Claude Code says only that a rule decided, and names none, the card says
   where the rule stands** ("A rule from settings given at the start is
   involved."). Beyond what was asked for; one line of code if unwanted. Keep it?
8. **For up to two seconds after you quit Claude Code in a terminal, Enter on a
   terminal command says "…is in one already".** The price of one rule for "a
   terminal has the conversation". Is that price all right?

New with pass 26's first wave (2026-11-25). Each is a choice a fixer made and
left to judge. They are in the repo, and in your panes with the seventeenth
install. (No question about the two agents for one conversation ever stood
here: it waited on a look in the app, the look was made, and it is built.)

9. **Enter on a half-typed OTHER name of a command.** "/qui" names no command
   by its own name; `/exit` is also called "quit". The list's first row is then
   `/exit (quit)`, highlighted, and Enter runs `/exit`, as "/ex" and Enter
   does. The other way: Enter there only writes "/exit " into the box, and a
   second Enter runs it. It is one condition in the code. Keep it as it is?
10. **How much of a tool's name is shown.** In a line where the name is one of
    several things (a run's line, the notification, "now: …"), each part of a
    server's tool is cut at 32 characters and a name alone at 64. In a row's
    head and in a card's heading the name has 128, so that no name Claude Code
    can call is cut there. What is cut says how many characters are missing
    ("…+6"). Fine?
11. **Enter with words under a question card that is not drawn yet.** A card's
    first 0.6 seconds count from when it comes on show. So under a card that
    has arrived and was never drawn, Enter with words is refused however old
    the card is ("Not sent: what Claude asks above had only just come up…"),
    and the next Enter answers. Fine?

From before, still yours:

12. The machine's memory guard, which cut one of your turns on 2026-11-19 ("The turn
    that was cut", below). Raise its limit, or keep herdr-core's units out of its
    way: which?
13. You said that selecting by double click and drag behaves weird ("Only you can
    do or see", under the kit's limits). Was it the word-only drag that is
    described there?
14. The two patches for your own mods, and the sandbox's write list (item 10 of
    "Decided for you", below). Should any of the three change?

### Decided for you, say if you want otherwise

On 2026-11-23 you said: "dude just do whatever. don't ask for my approval you're on bypass
permissions". So nothing here waits for an answer any more. Each line says what the
session did, will do, or leaves as it is. Say so where you want it otherwise.

Done:

1. **The two split keys are in your keys file** (2026-11-23): `cmd-alt-j` (a native pane
   to the right) and `cmd-alt-shift-j` (below). Both chords were free there; the app's
   `errors` stayed empty. The edit cost you the box's keys for a while (FB8, above). To
   be rid of them, delete the two rows; the file as it was is
   `~/.cache/my-claude-backups/keys.before-1123.json` on the Mac.
2. **The backup to GitHub is pushed** (2026-11-23: 1744 commits, the filtered copy, to
   your private `dorshinar/native-claude-herdr`). The session no longer waits for your
   word to run `tools/backup.sh`. The scratch repo still has no remote on purpose: a
   plain `git push` from it would send the history as it is.
3. **The installs.** The thirteenth was made at your word, the fourteenth by the session
   once your conversations rested. The fifteenth waited for the Mac, which did not
   answer from about 15:00 UTC on 2026-11-23 to about 09:00 UTC on 2026-11-24; the
   main session made it on 2026-11-24 at 12:10 UTC, with your other conversations
   idle and a backup of the installed mod first. The sixteenth followed the same
   day at 14:44 UTC, the same way, once pass 25's first wave was merged and the
   tests were green (its line is at the top of this file, which also says how to
   install by yourself). The next ones are made the same way, after each clean
   state: the tests green, the tree clean, none of your conversations running (an
   install reloads open panes). The seventeenth waits for one thing only: the
   Mac stopped answering at about 19:40 UTC on 2026-11-24, with the whole test
   runs green. If something is off: the Mac has the installed
   mod from before each of the last four installs
   (`~/.cache/my-claude-backups/before-install-1123a.*`, `before-install-1123b.*`,
   `before-install-1124a.tgz` and `before-install-1124b.tgz`, the mod as it stood
   before the sixteenth, which is the fifteenth's build), the fifteenth install's
   build is commit 3348834, the fourteenth's 234e0e5, and the twelfth's 123717d.

4. **Two native panes in one tab share a name in Herdr's list of agents: looked at
   live on 2026-11-23, and left as it is.** The plan was to tell them apart with
   `pane.rename`, which Herdr 0.1.17 has. It cannot: the app's list of agents draws the
   space and the tab and nothing else ("probe · live3" twice, in the test app), and a
   name given to the pane or to its stand-in changes nothing in it. What a name does:
   once a tab holds two panes the app draws a head over each ("my-claude" by default),
   and a pane's name replaces that word. Nothing was built: a title the mod wrote there
   would write over a name you gave the pane yourself, and the pane's own head already
   names the conversation. Your list on the Mac is `my-spaces`, your own mod: what it
   draws is yours to change. (17A3 in the ledger, closed.)

To be done, without asking:

5. **Should a "!" line make Claude answer afterwards?** The terminal's does by default
   (Claude Code's setting `respondToBashCommands`); the pane's starts no turn. The
   session makes this call itself and says so here afterwards. Not changed yet. (15Q2.)
6. **The workflow view's further parts**: a `/workflows` sheet of the conversation's past
   runs, and Stop from the row. The session decides and builds them without asking.
   Neither is built yet. (FB3.)

Left as it is:

7. **How long an Enter waits for a paste: 1.5 seconds, kept.** A slow read, as of a large
   screenshot, then costs a second Enter. Ask for another number if it gets in your way.
8. **A run of an hour reads "Idle" in Herdr's sidebar while Claude itself rests.** No
   defect: Herdr's status has four words and none for background work. Herdr's author
   is not asked for one.
9. **A pane whose props name no `machine`** runs its helper on the computer the app is
   on, even inside another machine's tab (a pane opened without props takes the space's
   machine). A change would move where existing panes of that shape look for their
   conversation.
10. **Older items, unchanged.**
    - `tools/my-composer-standin.patch` is not applied. Right after an agent jump to the
      pane, the first one or two characters can go into a box of my-composer that nobody
      sees (under the unseen terminal that stands in for the pane in Herdr's agent
      list). The patch makes that box pass them on to the pane. It changes your own mod.
    - `tools/my-spaces-status.patch` is applied to the working tree of `~/Code/dotfiles`
      on the Mac (your word, 2026-11-18), not committed. It shows a pane's status in the
      sidebar. Herdr itself knows the pane's state since the pane is one of its agents,
      so it can go. Revert it there with `git apply -R` of that patch, never with
      `git checkout`, which would drop your own changes in the file.
    - `~/.local/state/my-claude` is still on the Claude Code sandbox's write list. It was
      added for this work. While it is there, a sandboxed command of a Claude Code
      session may write into the folder your panes' helpers run from. You switched the
      command sandbox off on 2026-11-22, so this matters only when it is on again. The
      command that takes it off:

      ```bash
      t=$(mktemp) && jq '.sandbox.filesystem.allowWrite -= ["~/.local/state/my-claude"]' ~/.claude/settings.json > "$t" && cp "$t" ~/.claude/settings.json && rm "$t"
      ```
    - Leftovers are deleted when the work is done: `/tmp/mc-*` and `/tmp/p9-*` to
      `/tmp/p24-*` on the cloudtop, and the test slots (`sbx-*`, and the fixers' own,
      which the ledger lists) under `~/.local/state/my-claude/slots/`.
    - Renaming the project (the repository, `my-claude`): later.

### Only you can do or see

On the Mac's keyboard; nobody could press these for you. All of it is in your panes;
the last seven came with the fifteenth and the sixteenth install.

- **The two split keys**, beside a terminal and beside a native pane: a new conversation
  in half of that pane's room, in its folder, with the keyboard in its box.
- **A split key held down.** Whether the app repeats a bound chord while it is held was
  never seen. By tests each repeat gives one conversation.
- **A split in a remote space** (a tab whose machine is the cloudtop). The mod then reads
  that machine's layout document, which was not tried in the app.
- **Cmd+V of a large screenshot, then Enter at once.** Either the message goes with the
  picture, or the line "Not sent: the paste is still being read. Press Enter again once
  it is in the box." stands until the picture is attached, and the next Enter sends.
- **The same file pasted twice, then Enter.** The message should go, with the file once.
- **"/mode bypass" copied; then, in an empty box, Cmd+V and Enter in one motion.** It
  must NOT change the mode. It must say "Not sent: the paste was still being read. Look
  at the box, then press Enter again." with "/mode bypass" standing in the box. (A
  second Enter would carry it out: empty the box instead. And an Enter pressed after
  the paste has landed is an Enter on a command you can see: it is carried out.)
- **Esc under a card, with words in the box, while a screenshot is still being read.**
  The line "Not answered: the paste is still being read. Answer again once it is in the
  box." should stand by the card until the picture is attached.
- **A zoomed pane and Herdr's ring.** While you look at the pane it stays silent toward
  Herdr: a card that comes, or a run that ends, should bring no ring, no toast and no
  Done mark. A change of tab tells Herdr. When you leave the pane just before its turn
  ends, Herdr should ring once ("working", then "idle", about a second apart).
- **Cmd+V in a field of a form or of a sheet, and in the find bar.**
- If a run ever shows them: "paused" on a workflow's row, an amber "blocked" beside an
  agent, "earlier try" on a retried agent's sheet, "waiting · resets in …" on a run that
  waits for the usage limit. No real run has shown any of them here.
- New with the fifteenth install: **a word selected in the box, then Cmd+V over it and
  Enter in one motion.** The paste should replace the word: the message goes with the
  pasted text in the word's place, never in front of it. (In a "/" line or a "!" line
  it must not run: "Not sent: the paste was still being read. Look at the box, then
  press Enter again.") And Cmd+V twice over one selected word, the second before the
  first has landed: the two pastes should stand one behind the other. These states
  exist on a Mac alone, where a paste is read from the clipboard: they rest on tests,
  and nobody has seen them.
- New with the fifteenth install: **two native panes in one tab, after an install or a
  reload of the mod.** Type on without clicking: the letters should land in the box
  they were in, not in the other pane's. And a jump from Herdr's list to the agent of
  each of the two panes: the keyboard should be in that pane's box.
- New with the fifteenth install: **"/ship" in the "/" list, and Enter on it.** The row
  should end in "terminal". Enter (while Claude rests): a terminal takes the pane's
  place, and "/ship" should stand in Claude Code's prompt there, not submitted. Then
  `/exit` there: the pane should be back, with the keyboard, and go on by itself. On
  your Mac the app and Claude Code are on two machines; the session saw it only with
  both on one. If the line is not typed, the pane says so over the box, and the
  line is back in the box (or, for a line with a character that cannot be typed,
  on your clipboard): say that it happened, and what the sentence was. Since the
  sixteenth install: if five seconds after the Enter the pane says "…no terminal
  with this conversation appeared in the app's list within 5 seconds", or after a
  plain `/terminal` "The terminal did not open, or closed again at once…", while
  a terminal did open, say so: then five seconds are too short for a terminal on
  another machine. (With the seventeenth install the wait is twenty seconds where
  a line waits to be typed, and a terminal that shows up after it is said.)
- New with the fifteenth install: **the folded tool calls**, in a turn at work. Seen
  in the test app: one run's line and a click on it; on the Mac, nothing. How the
  one line of a run reads, whether three rows becoming one line looks like a jump,
  and whether you miss what a command printed: say so, or `/tools open`.
- New with the fifteenth install: **a permission card in bypass mode.** Under the
  command there should be small lines, since the sixteenth install five for the
  card you met: "Asked in bypass mode too.", then "A check of Claude Code's own
  says:" with the reason quoted under it, then "A rule from your user settings is
  involved:" with the rule quoted under it. Nobody has seen them drawn: say
  whether they read right, whether five are too many, and whether the buttons
  stay in sight in a short pane.
- New with the sixteenth install: **a click on the line of a long run of tool
  calls** (a turn of a hundred calls and more). The line should stay under the
  pointer, the run's first calls come under it, and "Show later (N newer)" end the
  page; one more click should put everything back. Whether the line moves by a
  pixel between the two frames is for the eye.
- New with the sixteenth install: **`/ship`, Enter, and at once ↑ Enter.** One
  terminal should open, with the line typed once. (The second Enter is refused
  with "Not opened in a terminal: one is being opened for this conversation.";
  the terminal then covers the pane.) And a double click on "Deny" with words in
  the box: one answer, the box empty, no "Not answered".

Limits that are the UI kit's. The pane cannot mend them; only Herdr's author can.

- Backspace at the start of a shell line that has a command does not leave the shell
  line, as Claude Code's own box does: the kit does not say where the cursor is. Today:
  empty the line, then Backspace or Esc. (FB1.)
- A double click held and dragged on selects no more than the word: the app's text view
  does not carry a double click's selection on with the drag (a plain drag selects
  rightly). The pane's misplaced Quote button is fixed. If "weird" meant something
  else, say what and where: Claude's text, your own message, a code block, the box. (FB4.)

Yours alone to decide: the machine's memory guard, which cut one of your turns on
2026-11-19 (see "The turn that was cut" below).

### What is next

1. The seventeenth install, as soon as the Mac answers: made as the sixteenth
   was, after a clean state (the tests green, a clean tree in the repo, since
   the install copies whatever `mod/` holds; none of your conversations
   running), with a backup first, without asking. Its line goes to the top of
   this file.
2. Pass 26 to its end (`tools/reviews/pass26.md` is what its reviewers are told).
   Its first wave is done, fixed and merged. Its second wave runs: the code's
   structure, the tests lens twice, then words, over the first wave's fixes,
   which no reviewer has seen; its findings fixed and merged, each merge looked
   at live in the test app; the pass closed in the ledger. Then pass 27, and so
   on until a pass is clean. (PLAN.md has the table of passes.)
3. Herdr 0.1.18 in the test app: read what it changes, restart the test app on it,
   run the live looks again. Before your app on the Mac takes it, if you wait.
4. The looks in the test app that the fixers asked for and that were not made.
   - What a terminal's Claude Code says of `/passes`, `/privacy-settings`,
     `/remote-control` and `/rc` on a login without claude.ai. They open the
     terminal on every login since the sixteenth install: Claude Code's program
     names no login for them, and the pane's own table had refused them without
     claude.ai. If the terminal says "Unknown command", the refusal was kinder,
     and whether it comes back is a question for you then. (It stood under
     "Questions kept for you" before there was anything to ask.)
   - Of pass 26's first wave, first the window, of which nothing was seen:
     reading further up while an answer streams (the line at the top edge
     should not move); Ctrl+O while reading further up, twice; a find after
     wheeling up, then "Show later"; "Show earlier" clicked at the page's top
     (whether the row under the button stays rests on how the app scrolls,
     which nothing backs). Then: a second pane on the conversation, Enter on
     `/theme` in each; a link dropped for a minute in the middle of a
     hand-over; `/version` and Enter (Claude Code's own sentence, no line of
     the pane's); a refused call's row and whether its quoted line is too long;
     a card for a tool with a long name; each line under the "/" list in a
     narrow pane; the agents' count through a hand-over and back, with the
     pane's tab not shown.
   - (Made since the last writing: the look that the two agents for one
     conversation waited for. The zoom and the keyboard stay on the terminal
     when the pane's entry ends. It is built.)
   - Of what pass 25's second wave left for the seventeenth install: paging past a long folded run,
     by the two lines and by the keys; how long the app takes to list a terminal
     (the twenty seconds are a guess); whether the helper ever answers a stop
     with Claude Code still running here; a card under auto mode and a hook's
     request (neither was ever seen live); a thought, one call, a thought as
     three rows; two sentences in the pane's line at the pane's width.
   - Of the sixteenth install: a tab switched while Claude Code ends here; a pane
     zoomed before the hand-over; a terminal on another machine in the app's
     list; the card's lines in bypass mode, a plugin's call; the chip through
     `/clear` and `/restart`. Of the fifteenth: `/theme` in a pane's first
     second, `/upgrade` without the login, whether steps ever arrive under a
     call that is no agent's.
5. The backup to GitHub again (`tools/backup.sh`), after a clean state.
6. Items 5 and 6 of "Decided for you". (Item 4, the names of two panes in one tab, is
   closed.) Your answers to "Questions kept for you", whenever they come.

## How to try it

Installed at `~/Code/dotfiles/herdr-app/mods/my-claude`, linked into
`~/.config/herdr-app/mods/`. my-composer and your layout files are untouched; keys.json
has three new bindings (below). Nothing shows until you open a pane with it; an open pane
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
more keys, in your keys.json since 2026-11-23 (the session added them at your word). Any
chord that is free there will do in their place. Not `cmd-alt-d`: macOS hides the Dock
with it.

```json
"cmd-alt-j": { "command": "pane.split", "args": { "direction": "right", "mod": "my-claude", "props": { "new": true } } },
"cmd-alt-shift-j": { "command": "pane.split", "args": { "direction": "down", "mod": "my-claude", "props": { "new": true } } }
```

Each press opens a new conversation beside the pane you are in, starting in its folder
(a terminal's folder, or the folder of the conversation in a native pane). Several
presses give several conversations. The pane the key makes holds no conversation: it is
replaced within a moment by a pane with a slot of its own. Where that cannot be done (the
app's layout cannot be read, the app refuses the split or makes no pane for it), the
pane says so and it is tried again: see "What the thirteenth and the fourteenth install
brought" at the top.

With explicit props (scripts, a second native pane in the same tab, continuing a session):

```bash
herdr-app do tab.new --name claude --mod my-claude \
  --props '{"slot":"wz-123","cwd":"/path/on/that/machine","machine":"dorshinar-herdr","resume":"<session id>"}'
```

- `slot`: a name of your choice (a-z 0-9 - _, up to 28), one per pane. A pane opened without
  props is known by its tab, so only one prop-less native pane per tab; more panes in a
  tab come by the two split keys above (a pane made with `"new": true` is replaced by
  one with a slot of its own).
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
  `hc wait mc-<slot>` waits for the turn. It stops itself when Claude is idle, no
  question waits and nobody looked for 30 minutes (5 after its pane closed). It is
  given a day where the conversation has a schedule or a loop, and where work would end
  with it, its pane closed or not: Claude's work in the background, and (since the
  fifteenth install) a job a "!" line left running. After a day without a look it stops
  whatever it is doing. A pane that opens on a sleeping conversation shows it as it was
  and starts nothing; the next message wakes it.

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

This is the table `/help` draws in your panes. The fixes of passes 19 to 24 and of
pass 25's first wave changed no row of it. What changed with the fifteenth install
is under two rows. Enter takes a "/" list's pick only while the list is drawn (the
top of this file), and Enter on a command marked "terminal" opens a terminal.
Ctrl+O also unfolds the runs of tool calls.

The pane's own commands (`/help` lists them): `/clear /resume /model /mode /plan /context
/usage /copy /export /rewind /fork /continue /tasks /background /diff /mcp /permissions /hooks
/memory /skills /agents /output-style /cd /add-dir /worktree /btw /terminal /status /stop
/exit /restart /plugin /config /stats /release-notes /todos /sandbox /chrome /color /rename
/agent /quote /tools`. Everything else that starts with `/` goes to Claude Code. A
command that only its terminal has (`/statusline`, `/login`, `/theme`, …) is marked
"terminal" in the "/" list, and Enter opens Claude Code in a terminal with your line
typed ("What the fifteenth install brought"). `/copy 2` copies
the answer before the last, `/export name.md` writes to that file, `/marketplace` is
`/plugin`.

Keys of your own (keys.json: `"<key>": "my-claude.<name>"`; they act on the native pane that
has the keyboard; `focus`, `scroll`, `details` and `file` on every native pane of the tab
shown). A change of keys.json, one of Herdr's agent keys moved among them, is followed
within a second or so: the pane binds its keys again when the app's keys change (since
the fourteenth install; by the code and by a test, the agent keys not tried in the app;
a key the agent commands moved away from stays the pane's until the app's next keymap).
`focus`, `send` (words for Claude; a `/` command or a `!` line needs
Enter in the pane; while a paste is being read it goes by the Enter's rule, as `sendnow`
does), `stop`, `new`, `resume`, `mode`, `mode:<name>` (never bypass),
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
that came with the twelfth install" list. The thirteenth and the fourteenth (both
2026-11-23, commits 6c2235f and 234e0e5) added what "What the thirteenth and the
fourteenth install brought" lists at the top. The fifteenth (2026-11-24, commit
3348834) added what "What the fifteenth install brought" lists there, and the
sixteenth (the same day, commit c2e9892) what "What the sixteenth install brought"
lists. What you notice
in it since 2026-11-19:

- **The pane is in Herdr's Agents list** (working, needs you, done, idle). The app's
  list names it by its space and its tab, not by the conversation's title (seen in the
  test app on Herdr 0.1.17).
- **Which conversation a tab has is kept safely.** The app's storage for a mod loses
  records (two of your four tabs were no longer in its file). The records now live in
  the app's shared state (`shared.json`, `my-claude.tabs`); all four are there. Drafts,
  long pasted texts (what "[Pasted text #1 +16 lines]" stands for) and a message on its
  way are kept one file each under `data/my-claude/kept/`. The app started anew on
  2026-11-23 (its update to 0.1.17) and your three conversations were there afterwards.
  Not compared since: the records in `shared.json`, and whether a conversation was made
  that nobody asked for.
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
  it anyway"; a row too slow to draw has "Fold it" / "Try again".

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
  on, and is refused right after "Go back" or `/fork` ("Send a message here first.") and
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
  skip or restart one agent, pause a run. Since the installs of 2026-11-23: the card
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
  blocked, idle), named there by its space and its tab; the keys for the next agent, the one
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

The newest things for your keyboard (the split keys, a paste and an Enter in one motion)
are at the top, under "Only you can do or see". The older ones:

- **Typing and keys on the Mac in your real window.** Everything keyboard-driven was
  exercised on Linux only. PgUp / PgDn are fn+↑ / fn+↓ on a Mac keyboard.
- **Cmd+V of a screenshot**, and dropping a file on the pane; Cmd+V with the keyboard on
  the pane or on a card, not in the box.
- **The first drag-select in Claude's text**: macOS asks once to allow Herdr to press the
  copy key (Privacy & Security → Accessibility, and Automation for System Events). Only
  you can see what it asks and whether it names Herdr.
- **Ctrl+Enter** (Send now): since macOS 15 the system may take that key itself ("Show
  Contextual Menu"); if nothing happens, say so.
- **Herdr's next start**: the native tabs should show their conversations, and no new
  conversation should appear. (Herdr started anew on 2026-11-23, at its update to
  0.1.17, and your three conversations were there afterwards; whether a new one
  appeared was not checked.)
- **A long real session** (`/resume` one of yours): the app interrupts a view that takes over
  about 50 ms to draw, so the transcript draws 40 rows and pages older ones. If you ever
  see "This view could not be re-rendered", tell me (one cause was known, a very long
  line of code, and is mended since the fifteenth install: the top of this file). The
  pane's own line for a row the app cut twice is "This row took too long to draw." with
  "Fold it" or "Try again".

## Known gaps

- The shell line: Backspace at the start of a shell line that has
  a command does not leave it (empty the line, then Backspace or Esc); the placeholder
  "Ask Claude…" stands beside the mark in an empty shell line; ↑ does not walk the
  earlier prompts from an empty one; a "!" line with a file attached goes to Claude as
  words; a "!" line makes Claude answer nothing (the session's call now: item 5 of
  "Decided for you"). A job a "!" line left running (`!npm run dev &`) counts as
  work since the fifteenth install (before it, such a job ended with the pane's
  helper, with no line). Still so: a job that left
  its line's group (`!setsid server &`) is counted by nothing; one whose output goes
  elsewhere (`!server >/dev/null 2>&1 &`) outlives the helper, as before. A
  conversation that holds a counted job keeps the older helper
  at the next update of the pane until the job ends (the pane says so over the box:
  "What the fifteenth install brought"); `/exit` ends the job and lets the
  conversation take the new helper. A command that ignores the signal to end is
  ended a second later (pass 23; "Rare faults that the fifteenth install mended", under
  "Today in one screen"). Left in the
  helper, each rare (the ledger, "Left by d23"): a job that outlives even the
  second, harder signal is counted in the helper's file and has no row; a "!" line
  whose start hangs (the folder of a mount that is gone) keeps other "!" lines
  waiting behind it.
- A paste and an Enter in one motion (the Mac): what you typed and what the paste brings
  are one kind of thing to the rule, so "/mode " typed, "bypass" pasted and Enter at
  once is carried out, and "!echo " with a paste runs with what the paste brought. A
  path with words pasted into an empty box with Enter in one motion is held back once
  (it begins with "/"). A read the app dropped keeps a "no" with words from going for
  up to 12 seconds (the line says why; emptying the box lets it go). A paste over a
  selected word, with Enter inside the clipboard's read, takes the word's place since
  the fifteenth install (it landed in front of the word and was sent or run so; by
  tests, not seen on a Mac). Left
  after pass 23's work on the box (the ledger, "Left by box23", item 8, and "Left by
  box23b"): a text that arrives in one step over a selection that begins as it does
  (dictation, a text replacement) can be read as words put in behind the selection;
  a key that writes what already stood there (a blank over a selected blank), and
  its undo, leave the box's text the same three times, and a paste keyed meanwhile
  goes in before that blank; the box remembers sixty-four texts (thirty-two edits back, and the way forward
  again), so a paste's place is not brought back by an undo further back than
  that. Decided, and a change you may notice since the fifteenth install: "/mo "
  with a blank and Enter no longer completes a command's name (Tab does); it goes to
  Claude Code as the words it is.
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
  (`statusOf(w)`, 13 lines: the patch of "Decided for you", item 10). A run that goes on in the
  background while Claude rests reads "Idle": Herdr's status has no word for
  background work.
- Workflow runs: a run read back without its file (the file removed, over 4 MB, a
  copied conversation) is missing from "Background work", and a failed one shows no
  error line; the row itself still reads right. After a reload the first of two runs
  (one started again) has no list of its agents. Not from this pane: skip or restart
  one agent, pause a run. An agent's earlier try stays only if
  its sheet was open when the agent was started again, and after "Open the new try"
  there is no way back to it.
- Several native panes in one tab (the split keys): since the fifteenth install only
  one copy takes the keyboard after a reload (seen live in the test app with two
  panes: the keyboard stays in the pane it was in; before, both boxes looked focused
  and the keyboard could be in the other pane's box). Two native panes in one tab read the same in
  the app's list of agents, titled or not: it draws the space and the tab only (left
  so; item 4 of "Decided for you"). A pane the key
  made that could not be replaced yet is empty for two seconds after every reload, then
  says its line again. In a space whose layout document can never be read, a split key
  gives only that pane and its line (`tab.new` still opens a conversation there; no
  such space is known). With a split pane in the middle of a tab, `pane.go` past the
  tab's edge pane lands on its stand-in. Not tried in the app: your own key held down,
  a split in a remote space, a split while the app's layout cannot be read (by tests
  only).
- The mod's keys: they come back after the app builds its keymap anew at any write of
  keys.json, one that changes no key too (the same bytes, a `touch`): the pane waits
  for the write itself since the fifteenth install (seen in the test app). Not covered:
  a keymap the app builds anew with no write of keys.json at all (none is known).
- Claude Code's own commands in a terminal, and the folded tool calls (both in your
  panes since the fifteenth install). A line with a character Herdr cannot press
  in a terminal (`:`, `_`, `+`, `#`, a quote, a letter of another script) is not
  typed: the pane says so and puts it on the clipboard. `/ship:steward` is such a
  line; no other way to type it is built. Some seventeen commands
  whose name the program holds elsewhere are not in the third group (most are skills
  the "/" list has anyway; `/terminal /name` reaches the others), and `/loop` is
  listed there by its other name, "proactive", where the live list does not name
  it. Where a question of Claude Code's own stands before its prompt for over two
  minutes, the line is not typed, and the pane says so. With Claude Code on
  another machine than the app, the typing was not seen, and whether such a
  terminal is in the app's list within the five seconds the pane gives it is not
  known. Open and low (the first screen): while a
  conversation is in a terminal Herdr lists two agents for it; for up to two
  seconds after the terminal's Claude Code ended, Enter on a terminal command
  says "…is in one already". In your panes until the seventeenth install, mended
  in the repo: `/terminal` with words behind it loses the line when it is
  refused; "/doctor" and Enter on the list's pick in a pane's
  first moment; a message or "Continue here" in the instant after the terminal
  was asked for. A reload of the mod in the middle of a hand-over forgets it, and
  the pane then waits for "Continue here" as it did before. The folded tool
  calls: the steps inside an agent's row are not folded, and `/tools open` is not
  remembered ("Questions kept for you"); the files of one message and the
  questions of a question row have no bound by count; after a run was folded from
  one of its later pages the view does not follow the conversation's end until
  "Latest", "Show earlier" or the end is reached, as after a find. In your panes
  until the seventeenth install: "Show earlier" clicks that change nothing past a
  long folded run, and one call between two thoughts folded to "1 tool call".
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
  the node tests with a timeout and the python tests (2026-11-24, the main session's
  whole runs at commit c2e9892: node 5,606, of which 5,604 pass, none fails and
  two are marked "todo", named under "Today in one screen"; python 1,661, all
  green in 450 s; on 2026-11-25, after pass 26's first wave was merged, for the
  build that waits: node 6,020, all of which pass, none "todo"; python 1,764,
  all green in 431 s; the python ones take four to nine minutes, and the suite
  ends itself at 900 s). Since pass 25 the script ends what it runs when
  it is told to end (Ctrl+C, Ctrl+\, or `timeout -k 5`), within a second or two. The
  python tests also passed
  on the Mac's Python 3.9 on 2026-11-19; today's were not run there.
  `tools/install.sh` copies `mod/` to the Mac and touches the link so open panes reload.
- The test app on the cloudtop: `tools/sandbox.sh up|shot|sync|down`, keys with `tools/x`.
  It is running (display :97, core session `mc-sandbox`) with a live test session in
  `/tmp/mc-fx` and fixture tabs; `tools/sandbox.sh down` stops it.
- The second Herdr window for tests on the Mac: `tools/mac.sh up` starts it,
  `tools/mac.sh down` closes it (its home is `~/.cache/herdr-my-claude-test` there). It
  ended on 2026-11-23, when Herdr updated itself, and was not started again.
  `/tmp/herdr-my-claude-test` on the Mac is an older leftover, safe to delete.
- The backup: `tools/backup.sh` (pushed on 2026-11-23: item 2 of "Decided for you").
- Backups on the Mac, under `~/.cache/my-claude-backups/`: your keys file from before
  the two split keys (`keys.before-1123.json`), the installed mod from before the
  thirteenth, the fourteenth, the fifteenth and the sixteenth install
  (`before-install-1123a.*`, `before-install-1123b.*`, `before-install-1124a.tgz`,
  `before-install-1124b.tgz`).
