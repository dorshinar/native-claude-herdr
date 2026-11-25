// tools/test.sh node test/d26-modes.test.mjs
// 26Q2 and 26D2, the pane's half: the mode a start is given.
//
// 26Q2: the pane reads a start's own line (`spawn`, its `argv`) by the PROGRAM's rules
// (2.1.331): `--dangerously-skip-permissions` is bypass and wins over any
// `--permission-mode` (the box said "plan" over a conversation that ran in bypass);
// `manual` is the program's word for "default"; of two modes the last; a value that is
// no mode, or none: the program does not start and no mode is named; behind `--` is the
// prompt. ONE table of argument lists (test/d26-modes.json) for the two functions that
// read such words: this file runs it through the pane's (store.js `modeGiven`, by the
// real store: a `spawn` line and what the box then reads), test_d26_modes.py runs the
// same rows through the daemon's (bridge.py `mode_given`).
//
// 26D2: a daemon's first line (`bridge`) names the mode the next start is given, as its
// `reset` does (test_d26_modes.py holds the real daemon's line, its fields and what
// follows it), and the pane takes it as it takes what `spawn` names.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const { apply, createState, shownMode } = await import('../mod/store.js');

const { rows: ROWS } = JSON.parse(
  readFileSync(new URL('./d26-modes.json', import.meta.url), 'utf8')
);

const line = (s, k, d) => apply(s, { s: s.seq + 1, t: 1, k, d });
const BRIDGE = { type: 'bridge', version: 1, pid: 7, cwd: '/w' };
const spawn = argv => ({
  type: 'spawn',
  argv,
  cwd: '/w',
  resume: 'S',
  claude: '/bin/claude',
});

function walk(steps, state = createState()) {
  const seen = [];
  for (const [k, d] of steps) {
    line(state, k, d);
    seen.push(
      `${d.type}${d.subtype ? `.${d.subtype}` : ''}: ${shownMode(state)}`
    );
  }
  return seen;
}

test("the table is the lens' nine and more, and names only modes the pane knows", () => {
  assert.equal(ROWS.filter(row => row.by === 'read').length, 9);
  assert.ok(ROWS.length >= 30);
  for (const row of ROWS)
    assert.ok(
      row.mode === null || typeof row.mode === 'string',
      JSON.stringify(row)
    );
});

test("every row by the pane's function: what a start's line names is what the box reads", () => {
  const wrong = [];
  for (const row of ROWS) {
    const s = createState();
    line(s, 'b', BRIDGE);
    line(s, 'b', spawn(row.words));
    // (Given none: the start's line names none, and the box reads "ask" until Claude Code says.)
    if (
      s.session.startMode !== row.mode ||
      shownMode(s) !== (row.mode ?? 'default')
    )
      wrong.push({
        words: row.words,
        pane: s.session.startMode,
        program: row.mode,
        why: row.why,
      });
  }
  assert.deepEqual(wrong, [], `${wrong.length} of ${ROWS.length} rows`);
});

test("a start given none leaves the word that stood, as before (the daemon's first line; the pane's own)", () => {
  for (const row of ROWS.filter(one => one.mode === null)) {
    const s = createState();
    line(s, 'b', { ...BRIDGE, mode: 'acceptEdits' });
    line(s, 'b', spawn(row.words));
    assert.equal(shownMode(s), 'acceptEdits', JSON.stringify(row.words));
  }
});

test('words that are no words change nothing and throw nothing', () => {
  for (const argv of [
    null,
    undefined,
    'plan',
    7,
    {},
    [null, 7, {}, ['--permission-mode'], '--permission-mode', 7],
    ['--permission-mode', null],
  ]) {
    const s = createState();
    line(s, 'b', BRIDGE);
    line(s, 'b', spawn(argv));
    assert.equal(s.session.startMode, null, JSON.stringify(argv));
  }
});

// -- 26D2: the daemon's first line ---------------------------------------------------------

const history = [
  ['b', { type: 'history_begin', session_id: 'S', count: 0 }],
  ['b', { type: 'history_end', session_id: 'S' }],
];
const GIVEN = spawn([
  '--output-format',
  'stream-json',
  '--permission-mode',
  'acceptEdits',
  '--verbose',
]);

test('a daemon\'s first line that names the mode: "accept edits" from that line on, never "ask"', () => {
  assert.deepEqual(
    walk([['b', { ...BRIDGE, mode: 'acceptEdits' }], ...history, ['b', GIVEN]]),
    [
      'bridge: acceptEdits',
      'history_begin: acceptEdits',
      'history_end: acceptEdits',
      'spawn: acceptEdits',
    ]
  );
});

test("a daemon in place of another that ran in another mode: the new one's line is the word", () => {
  // (term24b's pin "a daemon in place of another… nothing is carried over its first
  // line" still holds for what the PANE carries; what turned is that the line itself
  // now says the mode.)
  const before = [
    ['b', BRIDGE],
    ['b', GIVEN],
    [
      'c',
      {
        type: 'system',
        subtype: 'status',
        permissionMode: 'bypassPermissions',
      },
    ],
  ];
  assert.deepEqual(
    walk([
      ...before,
      ['b', { ...BRIDGE, mode: 'acceptEdits' }],
      ...history,
    ]).slice(-3),
    [
      'bridge: acceptEdits',
      'history_begin: acceptEdits',
      'history_end: acceptEdits',
    ]
  );
  // The twin, an older daemon's line (it names none): as before, nothing is carried.
  assert.deepEqual(walk([...before, ['b', BRIDGE], ...history]).slice(-3), [
    'bridge: default',
    'history_begin: default',
    'history_end: default',
  ]);
});

test("the daemon's word over the pane's own word for a sleeping conversation, where the two differ", () => {
  assert.deepEqual(
    walk([
      ['b', { type: 'asleep', mode: 'plan' }],
      ['b', { ...BRIDGE, mode: 'acceptEdits' }],
    ]),
    ['asleep: plan', 'bridge: acceptEdits']
  );
  // The twins: a line that names none leaves the pane's word; one that names no mode too.
  assert.deepEqual(
    walk([
      ['b', { type: 'asleep', mode: 'plan' }],
      ['b', BRIDGE],
    ]),
    ['asleep: plan', 'bridge: plan']
  );
  for (const mode of ['sometimes', '', 7, null, {}, 'manual', 'toString'])
    assert.deepEqual(
      walk([
        ['b', { type: 'asleep', mode: 'plan' }],
        ['b', { ...BRIDGE, mode }],
      ]),
      ['asleep: plan', 'bridge: plan'],
      JSON.stringify(mode)
    );
});

test("the mode Claude Code then says itself stands over the line's, and the next daemon's line over that", () => {
  assert.deepEqual(
    walk([
      ['b', { ...BRIDGE, mode: 'acceptEdits' }],
      ['b', GIVEN],
      ['c', { type: 'system', subtype: 'status', permissionMode: 'plan' }],
      ['b', { ...BRIDGE, mode: 'acceptEdits' }],
    ]),
    [
      'bridge: acceptEdits',
      'spawn: acceptEdits',
      'system.status: plan',
      'bridge: acceptEdits',
    ]
  );
});
