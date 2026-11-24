# Where it stands

Last written 2026-11-24 at about 12:30 UTC (the repo at commit 75c5edb): the fifteenth
install is made, review pass 24 is closed, and pass 25 has begun. This first screen
and "Today in one screen" are as of that hour.

**Do you need to do anything? No.** Your panes have the newest build (the fifteenth
install, the line below), and you can go on working in them. One thing happens by
itself, once: the helper behind each conversation is replaced when that conversation
next rests. Nothing is to be done by hand. The questions that are kept for you are
under "Questions kept for you"; none needs an answer now.

**The sixteenth install: made 2026-11-24 at 14:44 UTC (16:44 by the Mac's clock), commit c2e9892.** It brings the fixes of review pass 25's first wave, above all in what you asked for that day (the terminal for `/ship` and its kind; the folded tool calls): a second Enter while a terminal is being opened no longer opens a second one; a terminal whose Claude Code dies at once no longer leaves the pane "in a terminal"; a line that is refused comes back with its pasted text; a click on the line of a long run of tool calls keeps that line in place and one more click folds it back; a run's line tells a server's tool from a built-in of the same name; a permission card says WHO gives the reason it shows. Made as the fifteenth was: your three other conversations idle, no agent running, the build before it saved on the Mac (`~/.cache/my-claude-backups/before-install-1124b.tgz`), `herdr-app check` passed, the app's `errors` empty, the 112 installed files equal to the repo's `mod/`. **Where this document below says "the fifteenth install", read "the sixteenth": it was written between the two.**

**The fifteenth install: made 2026-11-24 at 12:10 UTC (14:10 by the Mac's clock), commit 3348834.** The main session made it without asking, at your word ("when you get a chance, install the latest build on my mac"), while your four other conversations were idle and no agent of its own ran. Before it the installed build was saved on the Mac (`~/.cache/my-claude-backups/before-install-1124a.tgz`). `herdr-app check` passed, the app's `errors` stayed empty, and each of the 112 installed files equals the repo's `mod/`. The helper behind a conversation is replaced when that conversation next rests: until then it runs the fourteenth install's.

- **Which build your panes have: the fifteenth install** (commit 3348834, see the line
  above). It has the fixes of passes 19 to 24, both waves of pass 24, and what you
  asked for on 2026-11-24 (the folded tool calls, Claude Code's own commands in the
  "/" list, a permission card that says why Claude Code asks: all below). The repo
  holds nothing newer for the pane: no file of `mod/` changed after that commit.
  Nothing in the pane names its build: `/status` names the helper and Claude Code's
  version, not the mod's. To tell, on the Mac:

  ```bash
  grep -c WITH_FILE ~/Code/dotfiles/herdr-app/mods/my-claude/composer.js
  ```

  It prints 4 for the fifteenth install (0 for the fourteenth).
- **New in your panes with this install.** Each is said in full under "What the
  fifteenth install brought".
  - **Tool calls are folded (your ask, FB11).** Every plain tool call is one line,
    and none opens by itself. (A plan to approve, a question, a workflow's run and
    an agent's steps show as they did.) Three or more calls and thoughts in a row,
    with none of Claude's words or yours between them, become one line: "14 tool
    calls, 1 failed: Bash ×8, Read ×4, Edit ×2". The counts are grouped: "5,000
    tool calls". A call that runs, one that failed and one that waits for you stay
    in sight. A click unfolds a line, Ctrl+O all of them. `/tools open` gives the
    old look back, `/tools folded` the new one. By tests; not seen drawn in the
    app.
  - **Claude Code's own commands are in the "/" list (your ask, FB9: "/ship").** The
    pane reads them from Claude Code's program and shows those that only a terminal's
    Claude Code has as a third group, marked "terminal". Enter on one hands the
    conversation to a terminal that takes the pane's place, with your line typed into
    its prompt and NOT submitted: press Enter there. When you quit Claude Code there,
    the pane takes the conversation back by itself. What it is NOT: such a command
    does not run inside the pane. Claude Code itself refuses that in the kind of
    session the pane runs. Seen in the test app, with `/statusline`. Since the
    last writing:
    - You quit Claude Code in the terminal at its question (trust in a folder),
      before its prompt came up: the pane is back within seconds, your line is in
      the box again, and the clipboard is as it was. The line over the box says
      "Not typed: Claude Code ended in the terminal before its prompt came up. Your
      line: /statusline". (Before, two minutes later, your clipboard was written
      over and a line told you to type in a terminal that was gone.) Seen in the
      test app.
    - Enter on `/theme` and the like opens the terminal in a pane's first seconds
      too, before the pane has read Claude Code's commands. (It said "/theme opens
      a screen in the terminal" and cleared the box.) By tests.
    - `/upgrade` and its kind need a claude.ai login. Without one the pane says so
      ("/upgrade needs a claude.ai login; this conversation has none.") and ends
      nothing, whatever the list says. By tests.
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
    the Write tool and run code from files. And the card now says why: under the
    command, "Asked in bypass mode too: Contains brace with quote character
    (expansion obfuscation)", and where Claude Code names a rule of your settings,
    "The rule involved: Bash(rm:*) (user settings)". The card names the rule and
    says nothing of what the rule does. By tests; such a card was not seen drawn.
- **What your panes did wrong until this install, and no longer do.** These six could
  meet you any day. None of it lost a conversation.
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
  - Rare ones, each said in full under "Rare faults that this install mended",
    below: one Cmd+Z that brought back twelve lines or more folded them into a
    "[Pasted text …]" token; a chart with a number out of all range froze its
    pane; a command that ignored the signal to end ran on after /exit; a server's
    form of thousands of fields; and five small ones.
- **What the install did, once.** It loaded the new code into every open pane, and
  it replaces the helper behind each conversation when that conversation next
  rests. Your four other conversations were idle when it was made. Had a `!… &`
  line left a command running in one of them, that command ended with the old
  helper and nothing said so: the old helper did not count such a job. The new one
  does: from now on a conversation with such a job keeps its helper at an update
  of the pane until the job ends, and the pane says so over the box.
- **What is open, all of it low.** None loses or runs anything. In the order you
  are likely to notice them:
  - After the "Not typed: Claude Code ended in the terminal…" line, your line is
    back in the box, and because it begins with "/" the "/" list opens over the
    sentence that says why. You see your line and a list; Esc closes the list and
    shows the sentence. (Seen in the test app.)
  - After `/clear`, `/restart` or a rewind, the mode chip can say "ask" for about a
    second where the conversation is in another mode, until Claude Code has
    started again.
  - In the old look only (`/tools open`): a group of quiet steps you unfolded can
    fold again when a slow call of the turn before ends late.
  - A `Read` call whose path arrives in a shape the pane does not expect shows
    "Read" and its error, and nothing of the path.
  - A click on a card's button in the instant between its answer and the next
    frame sends the answer a second time.
  - Nothing you would see: a small leftover file of the helper's beside a
    conversation's own files, about once in 700 of the test's random walks; and a
    new conversation by a split key that starts in another conversation's folder
    where the key's own conversation is closed within a blink of the key and the
    mod is loaded anew in the same moment. No hand does that.
  - And two questions, under "Questions kept for you": `/tools open` typed at the
    conversation's end, and the steps under a call that is no agent's.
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
  tests now. What is left is the list above. Pass 25 has begun, with four rules
  that pass 24 taught ("Today in one screen" names them). The loop goes on until
  a pass finds nothing. The ledger has every finding: `tools/reviews/findings.md`,
  from `# Pass 24` on.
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
then) and reach Claude by the app's own link, not by this session's. Should it
happen again:

- One command on the Mac may bring the link back (one touch of the security key).
  Not tried: nobody ran it while the Mac was silent, so whether it is enough is not
  known:

  ```bash
  ssh -O check dorshinar || ssh -o ControlMaster=auto -o ControlPersist=yes dorshinar true
  ```
- You can also install by yourself, from the cloudtop, while the Mac answers from
  there (nothing waits for an install now: the fifteenth has all the repo holds):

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
  `before-install-1123b.*` and `before-install-1124a.tgz` are).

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
| The Mac's live Herdr: the pane you use | **The fifteenth install: commit 3348834, installed 2026-11-24 at 12:10 UTC (14:10 by the Mac's clock).** The main session made it without asking, with no agent of its own running and your four other conversations idle. Before it the installed mod was saved on the Mac (`~/.cache/my-claude-backups/before-install-1124a.tgz`). `herdr-app check` passed, the app's `errors` stayed empty, and the 112 files of `mod/` are equal on both sides by their checksums (the Mac's folder holds two more, which the app writes itself: `gpui-kit.d.ts`, `jsconfig.json`). The reload said once that it "stranded script tasks that will never settle": the app's own warning at a hot reload, as at earlier installs. The installs before it: the fourteenth (2026-11-23 at 14:46 UTC, commit 234e0e5, by the session at your word "dude just do whatever") and the thirteenth (the same day at 13:18 UTC, commit 6c2235f, at your word "when you get a chance, install the latest build on my mac"). Herdr itself is 0.1.17 there since 11:03 UTC on 2026-11-23. The Mac answered no command of the session's from about 15:00 UTC that day to about 09:00 UTC on 2026-11-24, which is why the fifteenth came a day after the fixes it brings |
| The helpers behind your panes on the cloudtop | The new build from the moment a conversation next rests: the pane then starts its helper anew. Until then a conversation runs the fourteenth install's helper. The session that made the install runs in one of your panes; its helper is replaced when its turn ends. By design: after an install's reload a conversation whose tab is not shown has no pane looking at it; if it rests, its helper ends itself after half an hour, and starts again with the same conversation when the tab is shown (seen on 2026-11-23 with two of yours) |
| The repo (`~/Code/herdr-my-claude` on the cloudtop, branch `main`) | The same build as your panes: no file of `mod/` changed after 3348834 (the last commit that changed one is 50fe8df, just before it). The commits after it hold the ledger, what pass 25's reviewers are told, and this file. So nothing waits for an install as this is written; what pass 25 finds and fixes will wait for the sixteenth |
| The test app on the cloudtop (`tools/sandbox.sh`) | The repo's build, on Herdr 0.1.17. Only I look at it |
| The second test window on the Mac (`tools/mac.sh`) | Not running: it ended when Herdr updated itself on 2026-11-23, and was not started again |
| Your keys file on the Mac (and its copy in your dotfiles) | Two new rows since 2026-11-23, added by the session at your word: `cmd-alt-j` (a native pane to the right) and `cmd-alt-shift-j` (below). The file as it was: `~/.cache/my-claude-backups/keys.before-1123.json` on the Mac |
| The backup on GitHub | Pushed by the session on 2026-11-23, at your word: the filtered copy, 1744 commits at that push, in your private `dorshinar/native-claude-herdr` |

On the Mac, the session looks by command only: each install's check, the app's
`errors`, the installed files against `mod/`, and on 2026-11-23 that the pane in front
drew your conversation with no status line under the box. No key was pressed there:
what only your keyboard can show is under "Only you can do or see". From about 15:00
UTC on 2026-11-23 to about 09:00 UTC on 2026-11-24 the Mac answered no command of the
session's at all. The tests on the cloudtop, by the main session's whole runs at
commit 3348834, the installed build (the ledger, "The fifteenth install, and what
pass 24's second wave came to"): node 5,364 tests, 5,363 green; python 1,608 green
in 434 seconds; lint clean. The one that is not green runs out of its 30 seconds
only below a pane's helper of the fourteenth install (the slow tests at the top: the
session itself ran in one of your panes, under the old helper). It is to be run
again below the new helper.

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
drawing from ever ending ("Rare faults that this install mended", below; the second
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
such an ask. What is open is the list on the first screen, all of it low. All of pass
24 is in your panes since the fifteenth install.

Review pass 25 has begun. It goes by the same method (the ground, and a walk with a
check wherever there is a state machine) and by four rules that pass 24 taught
(`tools/reviews/pass25.md`):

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

The second wave's fixes were seen by no reviewer yet; they are pass 25's first work.

### Rare faults that this install mended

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

### What the fifteenth install brought

The fixes of passes 19 to 24 and what you asked for on 2026-11-24. All of it is IN
your panes since 2026-11-24 at 12:10 UTC; what is the helper's holds for a
conversation from the moment it next rests. One line each: first what is new since
2026-11-24, then the newest older one you are likely to meet, then pass 19's fixes
as they stand after the passes since, then what passes 20 to 23 added. "By tests"
and "seen in the test app" say how each was checked before the install; on the Mac
nobody has pressed a key for any of it.

- **Tool calls are folded to a line each, a run of them to one line** (your ask of 2026-11-24: "let's fold tool calls by default, it's just taking a lot of vertical space and mostly not very interesting"). Every plain tool call is one line, and none opens by itself: a command with its output, a Write, an Edit, a review's findings. A call that failed keeps its one line of why under it. A run is calls and thoughts in a row with none of Claude's words, yours, a note or an agent's row between them; once three of its steps are done, a call that ended well among them, the run is one line: "14 tool calls, 1 failed:" and then the kinds by number, "Bash ×8, Read ×4, Edit ×2". Under that line stay, each as its own row: the call that runs, one that failed, was denied or interrupted, one that waits for you, and a call you unfolded yourself. A click on a line unfolds it; Ctrl+O unfolds every run, call and thought, and folds them back; find opens what it stops in and puts it back; "Show in conversation" unfolds the run its call is in.
  - `/tools open` gives the look from before, exactly; `/tools folded` the new one; `/tools` alone the other one. A notification says which ("Tool calls are folded", "Tool calls show what they did"). The choice holds for that pane until it is closed, also across /clear; it is not kept over a restart of the app (a question kept for you, below).
  - Shown as they were: a plan to approve, a question, a workflow's run, and the steps inside an agent's row and in "Background work" (a question kept for you, below).
  - What it saves: a turn of 100 commands with ten lines of output each was 1,101 lines of rows and is 2; the recorded test conversations went from 288 lines to 210.
  - Since pass 24's second wave: the counts on a run's line are grouped ("5,000 tool calls: Bash ×5,000", ", 1,200 failed"). And a call that gets steps of its own stays in its run and keeps its row in sight under the run's line, as a call that failed does (it left its run, the run split in two, and what you had unfolded folded again). Whether Claude Code ever sends steps under a call that is no agent's is not known (a question kept for you, below). The cost: a run of exactly three calls of which one then gets steps shows its three rows again, and is one line again at the next call that ends.
  - By tests. Nothing of it was seen drawn in the app: how the line reads beside real rows, and whether three rows becoming one looks like a jump, is for the eye.
- **Claude Code's own commands in the "/" list, and a terminal for them** (your ask of 2026-11-24: "Claude code now includes a new /ship command, why don't I have it available?", "I want my claude to support everything claude supports without having to reimplement everything").
  - Why you did not have it: `/ship` is in Claude Code 2.1.330 and 2.1.331, but a Claude Code without a terminal (the kind the pane runs) does not list it and answers it with "Nothing started. Claude Code's built-in /ship doesn't start in this kind of session. Run claude in a terminal, and type it there." The pane cannot change that from outside.
  - What the pane does now: it reads the commands out of Claude Code's own program (115 of them in 2.1.331; about two seconds once for each version, then kept). The "/" list shows first the pane's commands, then the ones the Claude Code inside it offers, then a third group marked "terminal": the program's commands that neither of the two has, each with Claude Code's own description (for your own start: 56 rows by the recorded lists; `/ship`, `/ship:steward`, `/statusline` among those seen).
  - Enter on such a command: the pane's Claude Code ends, a terminal with the same conversation opens and takes the pane's place (it fills the tab), and your line stands typed in Claude Code's prompt there, NOT submitted. Press Enter there. When you quit Claude Code there (`/exit`), the terminal closes, the pane is back with the keyboard, and it starts its Claude Code again by itself.
  - `/terminal` with words after it does the same for any line: `/terminal /ship high`. `/terminal` alone is as before: beside the pane, nothing typed. New for it too: when Claude Code ends in that terminal, the pane takes the conversation back by itself (it waited for "Continue here" or a message).
  - What it is NOT: the command does not run inside the pane. Claude Code itself refuses that in the kind of session the pane runs (the sentence above), so it runs in the terminal's Claude Code, after your Enter there.
  - Where it says no, the line stays in the box with the reason: while Claude works ("… Claude Code would end here in the middle of its work. Stop Claude or wait, then press Enter again."), under a card that waits, and where a paste was still being read at the Enter.
  - What cannot be typed there: Herdr can press only small letters, digits, capitals, blanks and `' , - . / ; = [ \ ]` and the backtick in a terminal. A line with any other character (`:`, `_`, `+`, `#`, a quote, a letter of another script: "/ship:steward", "/ship +bot") opens the terminal and is not typed: both panes show again, the line over the box says "Not typed in the terminal: it has a character the pane cannot type there (:). Type it there yourself (it is on the clipboard): /ship:steward", and the pane puts your line on the clipboard.
  - It waits up to two minutes for Claude Code's prompt in the terminal. A question of Claude Code's own before the prompt (trust in a folder) stands that long: answer it, and the line is typed right after.
  - Where Claude Code ends in the terminal before its prompt came up (you answered "No, exit" at its question, or closed the terminal): the pane takes the conversation back within seconds and says "Not typed: Claude Code ended in the terminal before its prompt came up. Your line: /statusline". Your line is put back into the box where the box is empty, never over what you typed meanwhile, and the clipboard is not touched. (Pass 24's second wave: two minutes later the clipboard was written over, under "Type it there yourself", with no terminal there.)
  - One place now says which commands are the terminal's: Claude Code's own list once the pane has read it, and until then (a pane's first seconds, or where the program is a wrapper script) a table of forty-one names the pane carries, `/theme`, `/login`, `/statusline` among them. So Enter on `/theme` opens the terminal from the first second. Before that question comes the login: fourteen commands (`/upgrade`, `/desktop`, `/voice`, `/install-github-app`, …) are offered only to some logins, and without that login the pane says so and ends nothing: "/upgrade needs a claude.ai login; this conversation has none."
  - The terminal's Claude Code does not inherit a Claude Code session's markers. Where Herdr's core was itself started from inside a Claude Code session, the terminal said "Transcript saving is off", and what you said there was not saved. The pane now starts the terminal's Claude Code without those names.
  - Back from a terminal, the mode chip shows the mode the conversation is started with from the first frame (it said "ask" for about a second, and a Shift+Tab in that second went on from the wrong mode).
  - Smaller: where no terminal showed up in the app's list, the line says so ("Not typed in the terminal: no terminal with this conversation appeared in the app's list within 5 seconds. If one opened, type the line there yourself (it is on the clipboard): …"); "Not opened in a terminal: Claude Code is still running here. Try again in a moment." names `/terminal` only where you typed it; `/help` says of `/terminal` "Continue in a terminal beside the pane; with words: over the pane, typed there, not sent"; and a line the pane put on the clipboard is not offered as a quote by Ctrl+Q.
  - Seen in the test app (Herdr 0.1.17, Claude Code 2.1.331 on the same machine): the third group; `/statusline` and Enter: the terminal over the tab, the line typed and not submitted; `/exit` there: the pane back with the keyboard, its Claude Code started again, mode and model as before. Seen too, in the first two tries, when the wait for the prompt was still twenty seconds and a question of Claude Code's stood before it: the "Not typed in the terminal: …" line, both panes shown again, the line on the clipboard. Seen after pass 24's second wave: "No, exit" at the terminal's trust question: the pane back within seconds with its sentence and the line in the box; the chip saying "accept edits" from the first frame back; no "Transcript saving is off" in the terminal. Not seen: a pane whose Claude Code runs on another machine than the app (yours: the app on the Mac, Claude on the cloudtop), the turns of the terminal read back in the pane, a line with a character that cannot be typed, `/theme` in a pane's first second, `/upgrade` without the login.
  - Known and open, both low: the line put back into the box opens the "/" list, and the list covers the sentence that says why until Esc (seen in the test app); after `/clear`, `/restart` or a rewind the mode chip can say "ask" for about a second.
- **A permission card says why Claude Code asks, and names the rule involved** (your ask, FB10; pass 24's second wave). Under the call, where Claude Code's request says it: its reason on one plain line, then "The rule involved: Bash(rm:*) (user settings)". In bypass mode the first of the two lines begins "Asked in bypass mode too:" (the reason was drawn in the card's smallest letters, with nothing to say that bypass mode does not skip this). The rule is named with where it stands (user settings, project settings, local settings, organization's settings, settings given at the start, an argument of the start, this conversation), and nothing is said of what it does: Claude Code calls it the rule that matched, and the one seen here stands under `allow` in your settings. The buttons and their answers are as they were. By tests; such a card was not seen drawn.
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
  - Since pass 23 too: what an undo brings back is not folded as a new paste, your own typed lines and a pasted log alike, from however far back the undo reaches ("Rare faults that this install mended", above). The pane knows an undo by what the app does: it puts the text back selected. Seen in the test app: fourteen lines typed with Shift+Enter, all deleted, "x" typed, two undos: the fourteen lines stand in the box, selected, no token.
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
- **A chart with a number out of all range no longer freezes its pane** (pass 22's three highs; "Rare faults that this install mended", above). Every loop that draws a chart's marks ends by a count of its own; a gantt whose times no date holds and an xy chart whose axis has no sound step make no chart, and the source is shown; a sequence diagram's line of hundreds of blanks is read at once (250 blanks took 3.8 s). By tests through the pane's real row, each red before; not seen in the app: it would need an answer that writes such a chart.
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
you would answer them all later; they are kept here until then.

New on 2026-11-24:

1. **Should the steps inside an agent's row fold too?** Tool calls of the conversation
   are one line each now. The steps inside an agent's row, and in "Background work",
   show as they did: the newest ones with their output and diffs. They can be one line
   each as well: it is one condition in the code.
2. **Should `/tools open` be remembered?** Today the choice holds for that pane until
   it is closed; a new pane, and the app after a restart, begin folded. It can be kept
   for good, as `/quote auto off` is.
3. **May the pane name itself to Claude Code as the VS Code host?** Claude Code starts
   a command like `/ship` only in its terminal, or where the program that runs it
   says it is VS Code or the desktop app. If the pane said so, such commands could
   start inside the pane, with no terminal. NOT taken: it would tell Claude Code, and
   whatever Claude Code reports, that you use another client than you do. So the
   terminal it is, until you say otherwise.
4. **`/tools open` typed at the conversation's end stops following the end: wanted?**
   The view stays on the row at its top edge, so what you were reading does not
   move, and the end leaves the view ("Latest" comes up). It can follow the end
   there instead. By tests; not seen in the app.
5. **Steps under a call that is no agent's.** The pane draws the steps of an agent
   (Task, Agent) inside its row. Should Claude Code ever send steps under another
   call (a skill that works in a context of its own), nothing draws them today: the
   skill's row shows the skill's text and no step. Whether Claude Code sends such
   steps at all is not known; the session looks at it in the test app first. Then
   it is your word: draw them as an agent's steps are drawn, or treat such a call
   as any other one-line call.

From before, still yours:

6. The machine's memory guard, which cut one of your turns on 2026-11-19 ("The turn
   that was cut", below): its limit, or herdr-core's units kept out of its way.
7. What "weird" meant when you said that selecting by double click and drag behaves
   weird ("Only you can do or see", under the kit's limits).
8. The two patches for your own mods, and the sandbox's write list (item 10 of
   "Decided for you", below).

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
   idle and a backup of the installed mod first (its line is at the top of this
   file, which also says how to install by yourself). The next ones are made the
   same way, after each clean state: the tests green, the tree clean, none of your
   conversations running (an install reloads open panes). If something is off: the
   Mac has the installed mod from before each of the last three installs
   (`~/.cache/my-claude-backups/before-install-1123a.*`, `before-install-1123b.*`
   and `before-install-1124a.tgz`, the mod as it stood before the fifteenth), the
   fourteenth install's build is commit 234e0e5, and the twelfth's is 123717d.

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
the last five came with the fifteenth install.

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
  both on one. If the line is not typed, the pane says so over the box and the line
  is on your clipboard: say that it happened.
- New with the fifteenth install: **the folded tool calls**, in a turn at work. Nobody
  has seen them drawn. How the one line of a run reads, whether three rows becoming
  one line looks like a jump, and whether you miss what a command printed: say so,
  or `/tools open`.
- New with the fifteenth install: **a permission card in bypass mode.** Under the
  command there should be one small line that begins "Asked in bypass mode too:"
  with Claude Code's reason, and where a rule of your settings is involved a second
  one, "The rule involved: …". Nobody has seen the two lines drawn: say whether you
  notice them and whether they read right.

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

1. Pass 25 (`tools/reviews/pass25.md` is what its reviewers are told): its lenses
   over the whole of the code and over pass 24's second-wave fixes, which no
   reviewer has seen; their findings fixed and merged, each merge looked at live in
   the test app; the open items on the first screen; the pass closed in the ledger.
   Then pass 26, and so on until a pass is clean. (PLAN.md has the table of passes.)
2. The looks in the test app that the second wave's fixers asked for and that were
   not made: the card's two lines in bypass mode, `/theme` in a pane's first
   second, `/upgrade` without the login, whether steps ever arrive under a call
   that is no agent's, the folded tool calls beside real rows.
3. The sixteenth install, once pass 25's fixes are merged, made as the fifteenth
   was: after a clean state (the tests green, a clean tree in the repo, since the
   install copies whatever `mod/` holds; none of your conversations running), with
   a backup first, without asking. Its line goes to the top of this file.
4. The backup to GitHub again (`tools/backup.sh`), after a clean state.
5. Items 5 and 6 of "Decided for you". (Item 4, the names of two panes in one tab, is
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

This is the table `/help` draws in your panes. The fixes of passes 19 to 24 changed no
row of it. What changed with the fifteenth install is under two rows. Enter takes a
"/" list's pick only while the list is drawn (the top of this file), and Enter on a
command marked "terminal" opens a terminal. Ctrl+O also unfolds the runs of tool
calls.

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
3348834) added what "What the fifteenth install brought" lists there. What you notice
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
  ended a second later (pass 23; "Rare faults that this install mended", under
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
  minutes, the line is not typed, and the pane says so. The line put back into the
  box after a terminal that ended early opens the "/" list over the sentence that
  says why (open, low; the first screen). With Claude Code on
  another machine than the app, the typing was not seen. The folded tool calls: the
  steps inside an agent's row are not folded, and `/tools open` is not remembered
  ("Questions kept for you"); the files of one message and the questions of a
  question row have no bound by count; in `/tools open` a group you unfolded can
  fold again when a call of the turn before ends late (open, low).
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
  whole runs at commit 3348834: node 5,364, of which 5,363 pass and one does not,
  named under "Today in one screen"; python 1,608, all green; the python ones take
  four to nine minutes, and the suite ends itself at 900 s). The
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
  thirteenth, the fourteenth and the fifteenth install (`before-install-1123a.*`,
  `before-install-1123b.*`, `before-install-1124a.tgz`).
