# Pass 25 (2026-11-24): what a reviewer of this pass is told besides the brief

Read `tools/reviews/pass24.md` first for everything that stands (read-only; a `git archive`
copy of the HEAD you start at in a folder of your own; every command under `timeout`, one
step per command; the live facts of the app; what is open or declined on purpose and not to
be reported again; the bounds of the suites). This file says only what pass 24 found, what
it taught, and what changed since its lenses looked.

## What pass 24 came to

Not clean. Two waves, twelve lens runs, NO high. Mediums: 24S1, 24S2, 24Q1, 24P1, 24R1,
24A2 / 24A40 (first wave); 24C1 = 24T1, 24C2, 24T20, 24T21 and the gaps 24T2, 24T6 (second
wave); 24D3 from running below a live daemon. Everything was fixed the same day by the main
session and fourteen fixers; each has a "Left by …" section in the ledger
(`tools/reviews/findings.md`, from `# Pass 24` to the end). Two things were BUILT in the
middle of the pass at Dor's word and reviewed only by the second wave's four lenses
(thermo, tests twice, words): the folded tool calls (fold24, fold24b) and Claude Code's own
commands with the terminal fallback (term24, term24b). The SECOND wave's fixes were seen by
no reviewer at all: fold24b, term24b, a24b, t24, d24c, and three merges' pins the main
session turned. `git log --oneline --first-parent 39badf1..HEAD` is everything since pass
24's first lenses; `git log --oneline --first-parent e23f7b4..HEAD` since its second wave.

Open and known (low; do not report again without a new argument): 24H5 (the line put back
into the box opens the "/" list over the sentence that says why), 24H6 (the chip says "ask"
between a living daemon's `reset` and its start line), 24C3b (in `/tools open` a run is
named by state), 24A47, 24D4 (a `meta.json.<pid>.<thread>.tmp` left once in 700 walks),
24B3, 24S5, 24W7, 24W8; a name with ":" or "_" (`/ship:steward`) cannot be typed by
`hc keys`; whether steps ever arrive under a call that is no agent's; and what each
"Left by" section of pass 24 lists as open or left.

## What pass 24 taught (this pass's rules, on top of "the ground, not the diff" and "a walk with an oracle")

1. **THE STAND-IN IS A CLAIM ABOUT THE APP.** Three of this pass's faults lived because a
   test's stand-in answered what the app does not: it answered a mod's `run` an object
   (the app answers nothing), named a pane `id` (the app says `pane`), listed an ended
   terminal with `state: 'exited'` (the app unlists it). Each was found only in the app.
   So for every stand-in your lens' tests lean on: list what it assumes (what a list's
   item holds, what happens at once and what a look later, what an error looks like) and
   check each against `ref/gpui-kit.d.ts`, `ref/`, and the ledger's live facts ("Live
   looks …" sections). An assumption nothing backs is a finding (low), with the one look
   in the app that would settle it; a product line that only works because the stand-in
   is kind is a finding at the weight of what the person meets.
2. **AN ORACLE THAT TAKES THE CODE'S WORD FINDS NOTHING.** `rows24-walk` compared the code
   with itself; the daemon's walk believed the daemon's own "stayed" row; the split key's
   walk excused every close after any restart, and the seed it then failed on had been
   excused for hours. For every walk and every "excuse" in your lens' tests: plant the
   fault a person would notice and see the walk find it within the seeds the suite runs.
3. **TWO DECIDERS FOR ONE THING.** 24C1 (two ways to know a terminal ended), 24C2 (two
   tables of the terminal's commands), 24C4 ("stays behind the line" written twice), the
   merge of `Builtins.look` (two fixers changed the same four lines for two reasons). In
   your files: grep for the second place that re-derives what a first place decides, and
   RUN the disagreement.
4. **A FIX MADE WHILE ANOTHER FIXER CHANGED THE SAME FILE** was merged by lines, not by
   meaning: `mod/builtins.js` (term24b, d24c), `mod/composer.js` (term24b, t24),
   `mod/bridge.py` (term24b, d24c). Read those three whole where they are your lens'.

## Live facts added since pass24.md (seen in the test app, 2026-11-24)

- A mod's `run(name, args)` answers nothing (null); `herdr-app do` answers `{pane, terminal}`.
  An item of `panes()` names its pane `pane`. A terminal started as `env … claude` lists
  as `agent: "env"` with NO `status` until Claude Code's prompt is up (then `claude-code`,
  `idle`); a question of Claude Code's own before the prompt (trust in a folder: asked at
  EVERY start for an added folder) gives no status while it stands. An ended terminal is
  no longer listed, its pane closes, a zoom ends, and the native pane has the keyboard.
- `hc keys ADDRESS key…` presses keys and no Enter: `a-z`, digits, `space`, `shift+letter`,
  `' , - . / ; = [ \ ]`, backtick, `enter`, `down`, `ctrl+u`; it refuses
  `! " # $ % & ( ) * + : < > ? @ ^ _ { | } ~`. `hc send` pastes AND presses Enter.
- `pane.close` of a pane that is not there answers `no pane "…"` and closes nothing.
- Claude Code 2.1.331: a headless session answers `/ship` with "Nothing started. Claude
  Code's built-in /ship doesn't start in this kind of session…"; a permission request in
  bypass mode carries `decision_reason` ("Contains brace with quote character (expansion
  obfuscation)") and `matched_ask_rule` (here a rule that stands under `allow` in his
  settings: the card claims nothing of what the rule does).
- The field: a key that writes what stood there is no undo step.
- The fifteenth install (commit 3348834) is on the Mac since 2026-11-24 12:10 UTC.

## The suites

`H17_SEEDS=40 timeout 580 tools/test.sh node` (about 5,364 tests, nine minutes);
`MC_TEST_LIMIT_S=1500 timeout 595 tools/test.sh py` (about 1,608, seven minutes);
`timeout 200 tools/lint.sh`. Other agents run beside you: a whole suite that ends at its
limit under load is run again alone before it is a finding. `agents7-standin` 5T2 ended at
its 30 s in whole runs while this session ran below the fourteenth install's daemon: if it
still does, say so (it is then a finding, not the environment).
