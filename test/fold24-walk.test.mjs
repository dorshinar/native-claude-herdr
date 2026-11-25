// tools/test.sh node test/fold24-walk.test.mjs
// 24C3: a call was of a run of calls "by its name and by its steps" (mod/tools.js
// `plainCall`), so a call that got steps of its own left its run: the run split, its
// second half had a new name, and the rows the person had unfolded there folded again.
// A call is of a run by its name alone now (`runCall`); one with steps keeps its row in
// sight under the run's line and is none of the three rows a run folds from.
// First the cases by hand, then the walk (test/stubs/fold24-walk.mjs: the acts of the
// log and of the person at random, judged by what a person expects of the screen): the
// lens' seeds, the rows through the store one line at a time, the two looks beside what
// he unfolded by hand, long turns with the pager, logs in Claude Code's own stream
// shapes, and faults planted in the code to see that the walk finds them.
// (fold25, 25B3: the oracle knows Ctrl+O, "a line only from three rows that are done
// with", and all the line says: pass 25's three plants lived through every kind.)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { drive } from './drive.mjs';
import { LOG, told, walk, walks } from './stubs/fold24-walk.mjs';
import {
  call,
  change,
  kids,
  lineSays,
  person,
  thought,
  words,
} from './stubs/fold24.mjs';

const { plainCall, runCall } = await import('../mod/tools.js');
const { foldRuns } = await import('../mod/transcript.js');

const step = (n, of) => call(n, 'Read', { parent: of });

test('a call of an unfolded run gets steps of its own: the run is the run it was, its line counts every call, and what he unfolded stays in sight', () => {
  const rows = [
    person(0),
    call(1),
    call(2, 'Skill'),
    call(3, 'Read'),
    call(4),
    call(5),
    words(99),
  ];
  const d = drive(rows);
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1', 'a99']);
  d.click('fold:tool:c1');
  const open = [
    'u0',
    'fold:tool:c1',
    'tool:c1',
    'tool:c2',
    'tool:c3',
    'tool:c4',
    'tool:c5',
    'a99',
  ];
  assert.deepEqual(kids(d), open);
  change(d, rows[2], { children: [step(100, 'c2')] });
  // (It was: u0, tool:c1, tool:c2, fold:tool:c3, a99: three rows he was reading gone
  // behind a line of another name.)
  assert.deepEqual(kids(d), open);
  assert.equal(
    lineSays(d, 'fold:tool:c1'),
    '5 tool calls: Bash ×3, Skill, Read'
  );
  // He folds the run: the call with steps keeps its row under the line, as one that
  // failed does.
  d.click('fold:tool:c1');
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1', 'tool:c2', 'a99']);
  assert.equal(
    lineSays(d, 'fold:tool:c1'),
    '5 tool calls: Bash ×3, Skill, Read'
  );
});

test('the same in a folded run: one line before and after, the call with steps under it', () => {
  const rows = [
    person(0),
    call(1),
    call(2),
    call(3, 'Skill'),
    call(4),
    call(5),
    call(6),
  ];
  const d = drive(rows);
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1']);
  change(d, rows[3], { children: [step(100, 'c3')] });
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1', 'tool:c3']);
  assert.equal(lineSays(d, 'fold:tool:c1'), '6 tool calls: Bash ×5, Skill');
  // More steps, and calls after it: still the one run.
  change(d, rows[3], { children: [step(100, 'c3'), step(101, 'c3')] });
  d.news([call(7), call(8)]);
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1', 'tool:c3']);
  assert.equal(lineSays(d, 'fold:tool:c1'), '8 tool calls: Bash ×7, Skill');
  // The first call of the run is the one that gets steps: the run keeps its name.
  const first = [person(0), call(1, 'Skill'), call(2), call(3), call(4)];
  const e = drive(first);
  e.click('fold:tool:c1');
  change(e, first[1], { children: [step(100, 'c1')] });
  assert.deepEqual(kids(e), [
    'u0',
    'fold:tool:c1',
    'tool:c1',
    'tool:c2',
    'tool:c3',
    'tool:c4',
  ]);
});

test('a run folds from three rows that go behind its line: a call with steps is none of them, nor the call a run must have', () => {
  const stepped = n => call(n, 'Skill', { children: [step(100 + n, `c${n}`)] });
  // Two that ended well and one with steps: every row as it is (as with one that failed).
  const few = drive([person(0), stepped(1), call(2), call(3), words(99)]);
  assert.deepEqual(kids(few), ['u0', 'tool:c1', 'tool:c2', 'tool:c3', 'a99']);
  // Three and it: one line, which counts it, and its row.
  const more = drive([
    person(0),
    stepped(1),
    call(2),
    call(3),
    call(4),
    words(99),
  ]);
  assert.deepEqual(kids(more), ['u0', 'fold:tool:c1', 'tool:c1', 'a99']);
  assert.equal(lineSays(more, 'fold:tool:c1'), '4 tool calls: Skill, Bash ×3');
  // Three thoughts and a call with steps: no call would go behind the line.
  const thoughts = drive([
    person(0),
    thought(1),
    thought(2),
    stepped(3),
    thought(4),
    words(99),
  ]);
  assert.deepEqual(kids(thoughts), [
    'u0',
    'think:1',
    'think:2',
    'tool:c3',
    'think:4',
    'a99',
  ]);
  // A run of exactly three, one of which then gets steps: its rows show again, and
  // fold again, under the same name, with the next call that ends.
  const rows = [person(0), call(1), call(2, 'Skill'), call(3)];
  const d = drive(rows);
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1']);
  change(d, rows[2], { children: [step(100, 'c2')] });
  assert.deepEqual(kids(d), ['u0', 'tool:c1', 'tool:c2', 'tool:c3']);
  d.news([call(4)]);
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1', 'tool:c2']);
});

test('through the store: steps that come under a call of a run (a line with its parent) leave the run its name, and what is read of the log is what every row gives', () => {
  const d = drive([]);
  const s = d.state;
  const drawn = () => {
    d.v.changed();
    d.draw();
    assert.deepEqual(
      foldRuns(s.items, s),
      foldRuns(
        s.items.map(row => ({ ...row })),
        null
      ),
      `at line ${s.seq}`
    );
  };
  LOG.person(s, 0);
  LOG.asked(s, ['Read', 'Skill', 'Read', 'Read'], 1);
  for (const id of ['c1', 'c1-1', 'c1-2', 'c1-3']) LOG.answered(s, id, false);
  drawn();
  const [mine] = kids(d);
  assert.deepEqual(kids(d), [mine, 'fold:tool:c1']);
  d.click('fold:tool:c1');
  const open = [
    mine,
    'fold:tool:c1',
    'tool:c1',
    'tool:c1-1',
    'tool:c1-2',
    'tool:c1-3',
  ];
  assert.deepEqual(kids(d), open);
  for (let n = 0; n < 3; n += 1) {
    LOG.asked(s, ['Read'], 50 + n, 'c1-1');
    drawn();
    LOG.answered(s, `c${50 + n}`, false, 'c1-1');
    drawn();
    assert.deepEqual(kids(d), open, `at step ${n + 1}`);
  }
  const skill = s.items.find(row => row.id === 'tool:c1-1');
  assert.equal(
    skill.children.length,
    3,
    'the store hung the steps on the call'
  );
  assert.deepEqual(
    foldRuns(s.items, s).map(run => run.id),
    ['fold:tool:c1']
  );
  assert.equal(lineSays(d, 'fold:tool:c1'), '4 tool calls: Read ×3, Skill');
});

test('which calls are of a run is told by the name alone; which are one line, by the steps too', () => {
  const skill = call(1, 'Skill');
  const withSteps = call(2, 'Skill', { children: [step(100, 'c2')] });
  assert.deepEqual([runCall(skill), plainCall(skill)], [true, true]);
  assert.deepEqual([runCall(withSteps), plainCall(withSteps)], [true, false]);
  for (const name of [
    'Task',
    'Agent',
    'Workflow',
    'AskUserQuestion',
    'ExitPlanMode',
  ])
    assert.deepEqual(
      [runCall(call(3, name)), plainCall(call(3, name))],
      [false, false],
      name
    );
  assert.equal(runCall(thought(4)), false);
});

test("the lens' seed 1000: what he unfolded by a run's line is still in sight when a call before it gets steps", () => {
  // (It said: tool:c7, think:9, tool:c10 were in sight by his click and are gone.)
  assert.equal(walk(1000, { kids: true }), null);
});

// -- the walk -------------------------------------------------------------------------------------

// Fifty walks to a test: a test has thirty seconds, and other suites run beside this.
// (`each`: fewer of the kinds whose walks are longer.)
const EACH = 50;
function clean(what, from, to, how, each = EACH) {
  for (let at = from; at <= to; at += each)
    test(`the folding's walk, seeds ${at} to ${at + each - 1}: ${what}`, () => {
      const result = walks(at, each, how);
      assert.equal(result.failures.length, 0, told(result));
    });
}

clean(
  'calls, thoughts, words, messages, clicks on the runs’ lines',
  1,
  600,
  {}
);
clean('and calls that get steps of their own', 1000, 1499, { kids: true });
clean(
  'the rows through the store line by line, steps under their call by its id, both looks',
  2000,
  2199,
  { kids: true, wide: true, log: true }
);
clean(
  '"/tools open" and back, Ctrl+O, calls and thoughts unfolded by their own line, a call that asks, an answer of no word',
  3000,
  3199,
  { kids: true, wide: true }
);
clean(
  'long turns: bursts of calls, the pager’s two lines, clicks on the lines of runs longer than a frame',
  4000,
  4099,
  { long: true },
  25
);
clean(
  'a log in Claude Code’s stream shapes, line by line through the store, his acts between the lines',
  5000,
  5074,
  { stream: true },
  25
);
clean(
  'the same logs with no act of his, then read anew: every line at once, and as history',
  6000,
  6074,
  { stream: true, quiet: true },
  25
);

// A fault planted in mod/transcript.js (the stand-in's PLANTS), in a process of its own
// (the pane is loaded once in a process): how many of sixty walks flag it, and how many
// by each of the oracle's sentences.
function planted(plant, from, how) {
  const out = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL('./stubs/fold24-walk.mjs', import.meta.url)),
      `from=${from}`,
      'seeds=60',
      ...how,
    ],
    {
      env: { ...process.env, FOLD24_PLANT: plant },
      encoding: 'utf8',
      timeout: 27_000,
    }
  );
  assert.equal(out.status, 0, out.stderr);
  return JSON.parse(out.stdout);
}

const FAULTS = [
  // [the plant, what it is, the first seed, the walk, flagged of 60, by which sentence]
  // (O2: two lines over one stretch of calls, or a line that says other than the calls
  // that ended; O3: what he had unfolded is gone; O7: a line where three rows are not
  // done with, or none where they are; O9: a row done with under a folded line.)
  [
    'steps',
    '24C3 as it was: a call that gets steps of its own leaves its run',
    1000,
    ['kids=1'],
    14,
    { O3: 1, O2: 8, O7: 6, P2: 1, O9: 1 },
  ],
  [
    'failed',
    'a call that failed, was refused or cut short goes behind the line',
    1,
    [],
    58,
    { P2: 38, O7: 40, O1: 20 },
  ],
  // (24C4: "stays behind the line" stood twice in `recentRows`, and this plant, laid in
  // the one of the two that had a name, changed a count and no drawing: 0 of 60.)
  [
    'hand',
    'a call or a thought he unfolded himself goes behind its run’s line',
    3000,
    ['kids=1', 'wide=1'],
    15,
    { O4: 13, P2: 2 },
  ],
  // (Pass 25's three, 25B3: each was 0 of 1,500 at the suite's seeds.)
  [
    'ctrlo',
    'Ctrl+O unfolds no run',
    3000,
    ['kids=1', 'wide=1'],
    19,
    { O8: 17, P2: 8 },
  ],
  ['fromtwo', 'two calls fold to a line', 1, [], 54, { O7: 54 }],
  // (25W7 as it was.)
  ['onecall', 'a run with one call folds: "1 tool call: Bash"', 1, [], 20, { O7: 20 }],
  [
    'nofail',
    'the line of a run with a failed call does not say so',
    1,
    [],
    35,
    { O2: 35 },
  ],
  // (The same two by the logs in Claude Code's stream shapes, judged by the lines' notes.)
  // (26C5: the streamed log is the walks' one stream, stubs/stream26.mjs: other lines,
  // so other frames and other acts. `ctrlo` was 40, by O8 34 and P2 9; `nofail` 45.)
  [
    'ctrlo',
    'Ctrl+O unfolds no run, in a streamed log',
    5000,
    ['stream=1'],
    32,
    { O8: 28, P2: 6 },
  ],
  [
    'nofail',
    'the line does not say a failed call, in a streamed log read with no act of his',
    6000,
    ['stream=1', 'quiet=1'],
    47,
    { O2: 47 },
  ],
  // (25B1 as it was, in its two halves. fold25b: they were 30 and 36: a page of the
  // long walks is forty children since 25C1, so their pages are other pages, and O6
  // asks what stands under the line that was clicked. The plants of pass 25's second
  // wave are in test/fold25b-walk.test.mjs.)
  [
    'pushed',
    'a run’s line is drawn only by the page that reaches the run’s first row',
    4000,
    ['long=1'],
    27, // (scroll26: 31 before the window began at a row and stayed there)
    { P2: 27, O7: 27 },
  ],
  [
    'stay',
    'a click on a run’s line leaves the window the conversation’s last rows: the line he clicked goes, or the rows over it',
    4000,
    ['long=1'],
    // (scroll26: 48 before. The window stays where it begins at any fold now, scroll.js
    // rule 2: what `turnRun` adds is the run's own page, which fewer walks reach.)
    10,
    { O6: 10 },
  ],
  // (24C3b as it was: one walk of the sixty, seed 3000, the one that was excused.)
  [
    'open',
    'in the look before a run is named by its own first row',
    3000,
    ['kids=1', 'wide=1'],
    1,
    { O3: 1 },
  ],
];

for (const [plant, what, from, how, flagged, kinds] of FAULTS)
  test(`a planted fault is found: ${what} (${flagged} of 60 walks from seed ${from})`, () => {
    const found = planted(plant, from, how);
    assert.deepEqual(
      { flagged: found.flagged, kinds: found.kinds },
      { flagged, kinds }
    );
  });
