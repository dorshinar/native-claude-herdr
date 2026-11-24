# Pass 26 (2026-11-24): what a reviewer of this pass is told besides the brief

Read `tools/reviews/pass24.md` (everything that stands: read-only; a `git archive` copy of
the HEAD you start at in a folder of your own; every command bounded, one step per
command; what is open or declined on purpose) and `tools/reviews/pass25.md` (its four
rules and the live facts of the app) first. This file says only what pass 25 found, what
it taught, and what changed since its lenses looked.

## What pass 25 came to

Not clean. Two waves, twelve lens runs, NO high. Mediums of the first wave: 25S1 (a run's
line summed a server's tool with a built-in of the same name), 25B1 (a click on a long
run's line threw him into its last third), 25R1 (a second Enter during a hand-over opened
a second terminal: two Claude Codes on one conversation), 25R2 (a terminal that died at
once left the pane "in a terminal" for good), 25H1 (a refused line came back without its
pasted text), 25A1 (the terminal opened beside whichever pane had the keyboard), 25P1.
Second wave: 25C1 (the pager counted rows, the frame children: dead clicks past a folded
run), 25C2 (25H1 again, through the second door), and the gaps 25T1, 25T2. Everything was
fixed the same day by eleven fixers; each has a "Left by …" section in the ledger
(`tools/reviews/findings.md`, from `# Pass 25` to the end; the last section, "Pass 25
closed", says what is open). The second wave's fixes and w25's were seen by NO reviewer:
fold25b (the pager by children; one walk of a frame, `Children`), term25b (both doors
through `toTerminal`; the row handed to `needsLogin`; `askSummary`; the list's pick; the
record asked by `transport.js` `route`; the stand-in daemon made truthful), t25
(`test/stubs/ends.mjs`: every test pane closes with its test on a slot of its own), d25b
(a thread that throws is red; `tools/test.sh` at QUIT and its strays; GOING behind the
last word; `builtins.py`'s version at a block's edge), w25 (the card's "why" rows; the
pager's counts; the hand-over's sentences by where his line is; a run folds from three
rows done with, two of them calls that ended well; the page that no longer grows under
him; twenty seconds for the app to list a terminal; a refused start asked again; a
refused stop). `git log --oneline --first-parent 75c5edb..HEAD` is everything since pass
25's first lenses looked; `git log --oneline --first-parent 512b6ee..HEAD` since its
second wave.

The files that MOST changed hands in two passes (five to seven fixers each, none of whom
read the file whole): `mod/builtins.js`, `mod/commands.js` (`openInTerminal` and its
sentences), `mod/composer.js` (`submitText`, `toTerminal`, `lineBack`, the list's pick),
`mod/transcript.js` (the fold, the pager, `Children`), `mod/scroll.js`, `mod/askwords.js`.
Read them WHOLE where they are your lens'.

Open and known (low; not to be reported again without a new argument): 25A6 (two agents
listed while a conversation is in a terminal: decided, not built, two `todo` tests),
25W5, `/update`'s row where the program hides `restart` behind a gate, the "to judge"
list of "Pass 25's first wave merged", a name with ":" or "_" that `hc keys` cannot type,
whether steps ever arrive under a call that is no agent's, Herdr 0.1.18 not yet looked
at, and what each "Left by" section of pass 25 lists as open, left or not verified.

## What pass 25 taught (this pass's rules, on top of pass 24's two and pass 25's four)

1. **EVERY DOOR.** 25H1 was fixed at Enter on a terminal row and stood open at
   `/terminal LINE` (25C2); 24C1's "ended" was fixed in the typing and stood open in
   `back` (25R2); the hand-over's put-back, its refusals, its record: each was first
   mended at one of two doors. For every fix of pass 25 in your lens: list ALL the ways a
   person (or a line of the log, or a reload) reaches the same state, in a table, and
   run the fix's own failing input through each. A door the fix does not cover is a
   finding at the fix's own weight.
2. **ONE UNIT.** 25C1: the pager turned by rows, the frame drew children, the counts on
   the buttons counted a third thing. Where two parts of your files hand each other a
   number (a count, an index, a time, bytes against characters, rows against lines),
   check that both mean the same thing by it, by running the boundary.
3. **THE STAND-IN DAEMON IS A CLAIM TOO.** `test/stubs/term25.mjs` took a message while
   being stopped and answered a `restart` beside a live holder with `ok`; `mod/bridge.py`
   does neither; made truthful, the product of the day flagged 76 of 300 seeds. For every
   stand-in of the DAEMON or of Claude Code that your lens' tests lean on (what `send`,
   `stop`, `restart`, `status`, `tail` answer; what Claude Code writes and in which
   order): check each answer against `mod/bridge.py`, `mod/tail.py`, `mod/send.py` and
   the recorded logs under `test/fixtures/`.
4. **A SENTENCE SAYS WHAT THE PANE KNOWS, NO MORE.** "a model says" where no model spoke;
   "took it back" where the pane could only try; "send that again" where nothing was
   sent. Every sentence pass 25 wrote: in each state it can be shown in, is every word
   of it something the code at that line knows?

## The suites

`MC_NODE_LIMIT_S=560 H17_SEEDS=40 timeout -k 10 580 tools/test.sh node` (about 5,787
tests, five to six minutes; 2 `todo` on purpose); `MC_TEST_LIMIT_S=1500 timeout -k 10 598
tools/test.sh py` (about 1,717, eight minutes: near its bound at load 25: a run that ends
at its limit under load is run again alone before it is a finding); `timeout 200
tools/lint.sh`. Single files: `timeout -k 5 N node --test FILE`. Other agents run beside
you.
