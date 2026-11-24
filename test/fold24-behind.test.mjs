// tools/test.sh node test/fold24-behind.test.mjs
// "Stays behind its run's line" is asked twice in a frame (mod/transcript.js
// `recentRows`): by the drawing, which leaves such a row out, and by the count of the
// rows whose view was lost, which share what the frame has (a row counted and not drawn
// takes a share nobody uses; one drawn and not counted leaves the last of them with a
// share of nothing). 24C4: it was written twice, and the next rule of what stays in
// sight had to land in both. Here the two are held to one answer for every kind of row,
// through what both ask of the rows' views: the drawing asks for a row's view (`mount`)
// and whether it was lost (`plain`), the count asks `plain` once more for each row it
// takes as drawn.
import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import { call, failed, person, thought, words } from './stubs/fold24.mjs';

const { recentRows } = await import('../mod/transcript.js');
const { ids } = await import('../mod/rowparts.js');

// Every kind of row a run can hold, by what the person is to see of it under the run's
// line: `shown` or behind the line.
const KINDS = [
  ['a call that ended well', () => call(1), false],
  ['one more', () => call(2, 'Read'), false],
  ['and a third', () => call(3, 'Edit'), false],
  ['a call that failed', () => failed(4), true],
  [
    'one that was refused',
    () => call(5, 'Edit', { state: 'denied', deniedBy: 'user_reject' }),
    true,
  ],
  [
    'one that was cut short',
    () => call(6, 'Bash', { state: 'interrupted', result: null }),
    true,
  ],
  [
    'one that runs',
    () => call(7, 'Bash', { state: 'running', result: null }),
    true,
  ],
  [
    'one that waits its turn',
    () => call(8, 'Read', { state: 'pending', result: null }),
    true,
  ],
  [
    'one that asks him',
    () => call(9, 'Edit', { state: 'asking', result: null }),
    true,
  ],
  [
    'one that ended well and has steps of its own',
    () =>
      call(10, 'Skill', { children: [call(110, 'Read', { parent: 'c10' })] }),
    true,
  ],
  ['a thought that was thought', () => thought(11), false],
  ['a thought being thought', () => thought(12, { streaming: true }), true],
  ['a call he unfolded himself', () => call(13), true, 'hand'],
  ['a thought he unfolded himself', () => thought(14), true, 'hand'],
  [
    'an answer of no word',
    () => ({ id: 'a15', kind: 'text', rev: 1, text: '\n\n', streaming: false }),
    false,
  ],
  ['a last call that ended well', () => call(16), false],
];

// One frame of rows that all lost their view: which the drawing asked a view for, and
// how often each was asked whether its view was lost.
function frame(v, rows, limit = 400) {
  const mounted = [];
  const asked = new Map();
  const views = {
    mount(row) {
      mounted.push(row.id);
      return null;
    },
    plain(row) {
      asked.set(row.id, (asked.get(row.id) ?? 0) + 1);
      return true;
    },
    want: () => false,
  };
  const view = recentRows(v, rows, {
    limit,
    budget: Infinity,
    calls: 200_000,
    views,
  });
  globalThis.__kit.calls.length = 0;
  return { mounted, asked, names: view.names };
}

// A pane in which he unfolded the rows of `rows` that are his to unfold (`HAND`).
const HAND = new WeakSet();
function pane(rows) {
  const d = drive([person(0)]);
  for (const row of rows) {
    if (!HAND.has(row)) continue;
    const id =
      row.kind === 'tool' ? ids.tool(d.v.key, row) : ids.thinking(d.v.key, row);
    d.v.open.set(id, true);
  }
  return d;
}

function one([what, make, shown, how]) {
  const row = make();
  if (how === 'hand') HAND.add(row);
  return { what, row, shown };
}
const made = () => KINDS.map(one);

test('a folded run: the rows the frame draws are the rows the count of lost views takes as drawn, for every kind of row', () => {
  const kinds = made();
  const rows = [person(0), ...kinds.map(k => k.row), words(99)];
  const d = pane(rows);
  const { mounted, asked, names } = frame(d.v, rows);
  assert.equal(names[1], 'fold:tool:c1', 'the run is folded: its line stands');
  for (const { what, row, shown } of kinds) {
    assert.equal(mounted.includes(row.id), shown, `${what}: drawn`);
    // (Once by the drawing, once by the count; a row behind the line by neither.)
    assert.equal(asked.get(row.id) ?? 0, shown ? 2 : 0, `${what}: counted`);
  }
  // The person's message and Claude's words, which are of no run: both, as ever.
  assert.equal(asked.get('u0'), 2);
  assert.equal(asked.get('a99'), 2);
  assert.equal(mounted.length, kinds.filter(k => k.shown).length + 2);
});

test('the same run unfolded by its line, and with everything open (Ctrl+O): every row is drawn and counted', () => {
  for (const how of ['line', 'ctrl+o']) {
    const kinds = made();
    const rows = [person(0), ...kinds.map(k => k.row), words(99)];
    const d = pane(rows);
    if (how === 'line') d.v.open.set('fold:tool:c1', true);
    else d.v.allOpen = true;
    const { mounted, asked } = frame(d.v, rows);
    for (const { what, row } of kinds) {
      assert.equal(mounted.includes(row.id), true, `${how}, ${what}: drawn`);
      assert.equal(asked.get(row.id), 2, `${how}, ${what}: counted`);
    }
  }
});

test('each kind alone among calls that ended well, in the middle of the run and as its first row: drawn and counted alike, and so where the frame has room for only some of the rows', () => {
  for (const kind of KINDS) {
    for (const first of [false, true]) {
      const { what, row, shown } = one(kind);
      // (Ids of their own, apart from the kinds'.)
      const rest = [call(201), call(202), call(203), call(204)];
      const rows = [
        person(0),
        words(200),
        ...(first
          ? [row, ...rest]
          : [...rest.slice(0, 2), row, ...rest.slice(2)]),
        words(98),
        words(99),
      ];
      const d = pane(rows);
      // (The room is in elements, a run's line one of them: the count stops where the
      // drawing does. The line was not counted where the run's first row is drawn.)
      for (const limit of [400, 6, 5, 4, 3, 2, 1]) {
        const { mounted, asked } = frame(d.v, rows, limit);
        const where = `${what}${first ? ', first of its run' : ''}, room for ${limit}`;
        for (const each of rows) {
          const drawn = mounted.includes(each.id);
          assert.equal(
            asked.get(each.id) ?? 0,
            drawn ? 2 : 0,
            `${where}: ${each.id} ${drawn ? 'is drawn' : 'is not drawn'}`
          );
        }
        // (An answer of no word begins no run: before the run it is a row of its own,
        // which shows nothing.)
        if (limit === 400)
          assert.equal(
            mounted.includes(row.id),
            shown || (first && row.kind === 'text'),
            `${where}: drawn`
          );
      }
    }
  }
});

test('the look before ("/tools open"): a quiet step he unfolded himself is drawn and counted, the others behind their line by neither', () => {
  const rows = [
    person(0),
    call(1, 'Read'),
    call(2, 'Grep'),
    call(3, 'Read'),
    thought(4),
    words(5),
    person(6),
  ];
  const d = drive([person(0)]);
  d.v.toolsOpen = true;
  d.v.open.set(ids.tool(d.v.key, rows[2]), true);
  const { mounted, asked, names } = frame(d.v, rows);
  assert.deepEqual(names, ['u0', 'fold:tool:c1', 'tool:c2', 'a5', 'u6']);
  assert.deepEqual(mounted.toSorted(), ['a5', 'tool:c2', 'u0', 'u6']);
  for (const row of rows)
    assert.equal(
      asked.get(row.id) ?? 0,
      mounted.includes(row.id) ? 2 : 0,
      row.id
    );
});
