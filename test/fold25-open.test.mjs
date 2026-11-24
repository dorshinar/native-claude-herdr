// tools/test.sh node test/fold25-open.test.mjs
// 24C3b: in the look before ("/tools open") a row is of a run by its STATE (a quiet step
// that ended well), and the run was named by its first row: a call or a thought of an
// earlier turn that ended late joined the run after it, the run had another name, and
// what he had unfolded by its line folded again. A run's fold is kept there under what
// does not change: the first row of the stretch of rows that are quiet steps by their
// kind and name, whatever state each is in.
import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import {
  call,
  change,
  failed,
  kids,
  lineSays,
  person,
  thought,
  words,
} from './stubs/fold24.mjs';

const { foldRuns } = await import('../mod/transcript.js');

// A pane in the look before, with these rows.
function before(rows) {
  const d = drive(rows);
  d.v.showTools(true, d.cx);
  d.draw();
  return d;
}
const lines = d => kids(d).filter(id => id.startsWith('fold:'));
const read = n => call(n, 'Read');
const step = (n, of) => call(n, 'Read', { parent: of });

test('24C3b: a thought before an unfolded run stops being thought: the run is the run it was, and what he unfolded stays in sight', () => {
  const rows = [
    person(0),
    thought(2, { streaming: true }),
    read(3),
    read(4),
    read(5),
    words(98),
    person(99),
  ];
  const d = before(rows);
  const [line] = lines(d);
  assert.deepEqual(kids(d), ['u0', 'think:2', line, 'a98', 'u99']);
  d.click(line);
  assert.deepEqual(
    kids(d).filter(id => !id.startsWith('fold:')),
    ['u0', 'think:2', 'tool:c3', 'tool:c4', 'tool:c5', 'a98', 'u99']
  );
  change(d, rows[1], { streaming: false });
  // (It was: u0, fold:think:2, a98, u99: three calls he was reading gone behind a line of
  // another name.)
  assert.deepEqual(
    kids(d).filter(id => !id.startsWith('fold:')),
    ['u0', 'think:2', 'tool:c3', 'tool:c4', 'tool:c5', 'a98', 'u99']
  );
  assert.equal(lines(d).length, 1);
  assert.equal(lineSays(d, lines(d)[0]), '4 steps thought, Read ×3');
  // He folds it by its line: all four go behind it.
  d.click(lines(d)[0]);
  assert.deepEqual(kids(d), ['u0', lines(d)[0], 'a98', 'u99']);
});

test('24C3b: a call before the run that ends late, the run folded: one line before and after, under one name for its fold', () => {
  const rows = [
    person(0),
    call(2, 'Grep', { state: 'running', result: null }),
    read(3),
    read(4),
    read(5),
    words(98),
    person(99),
  ];
  const d = before(rows);
  const was = foldRuns(rows, null, true);
  assert.deepEqual(
    was.map(run => [run.start, run.end]),
    [[2, 4]]
  );
  change(d, rows[1], { state: 'done', result: { content: 'found' } });
  const now = foldRuns(rows, null, true);
  assert.deepEqual(
    now.map(run => [run.start, run.end]),
    [[1, 4]]
  );
  assert.equal(now[0].id, was[0].id, 'what the fold is kept under');
  assert.equal(now[0].id, 'fold:tool:c2');
});

test('24C3b: a call between two runs ends late and they are one: what he unfolded of either stays in sight', () => {
  const rows = [
    person(0),
    read(1),
    read(2),
    read(3),
    call(4, 'WebFetch', { state: 'running', result: null }),
    read(5),
    read(6),
    read(7),
    words(98),
    person(99),
  ];
  const d = before(rows);
  assert.equal(lines(d).length, 2);
  assert.equal(new Set(lines(d)).size, 2, 'two lines, two names');
  // He unfolds the second.
  d.click(lines(d)[1]);
  for (const id of ['tool:c5', 'tool:c6', 'tool:c7'])
    assert.ok(kids(d).includes(id), id);
  change(d, rows[4], { state: 'done', result: { content: 'fetched' } });
  assert.equal(lines(d).length, 1);
  for (const id of ['tool:c5', 'tool:c6', 'tool:c7'])
    assert.ok(kids(d).includes(id), `${id} after the two are one`);
  assert.equal(lineSays(d, lines(d)[0]), '7 steps Read ×6, WebFetch');
});

test('24C3b: a step of an unfolded run gets steps of its own and the run is two: both halves stay unfolded', () => {
  const rows = [
    person(0),
    read(1),
    read(2),
    read(3),
    call(4, 'Skill'),
    read(5),
    read(6),
    read(7),
    words(98),
    person(99),
  ];
  const d = before(rows);
  assert.equal(lines(d).length, 1);
  d.click(lines(d)[0]);
  const open = kids(d).filter(id => !id.startsWith('fold:'));
  assert.equal(open.length, 10);
  change(d, rows[4], { children: [step(100, 'c4')] });
  assert.deepEqual(
    kids(d).filter(id => !id.startsWith('fold:')),
    open
  );
  assert.equal(lines(d).length, 2);
});

test('24C3b: the look before is the look it was where every row has ended: a failed step stands between two lines of two names', () => {
  const rows = [
    person(0),
    read(1),
    read(2),
    read(3),
    failed(4, 'Read'),
    read(5),
    read(6),
    read(7),
    words(98),
    person(99),
  ];
  const d = before(rows);
  const [first, second] = lines(d);
  assert.deepEqual(kids(d), ['u0', first, 'tool:c4', second, 'a98', 'u99']);
  assert.notEqual(first, second);
  assert.equal(lineSays(d, first), '3 steps Read ×3');
  assert.equal(lineSays(d, second), '3 steps Read ×3');
  // The runs as the list says them: where they are and what they say is what it was;
  // the two are kept under one name, and the second's line has a name of its own.
  const runs = foldRuns(rows, null, true);
  assert.deepEqual(
    runs.map(run => [run.start, run.end, run.count, run.what]),
    [
      [1, 3, '3 steps', 'Read ×3'],
      [5, 7, '3 steps', 'Read ×3'],
    ]
  );
  assert.equal(runs[0].id, 'fold:tool:c1');
  assert.equal(runs[1].id, 'fold:tool:c1');
  assert.equal(runs[0].name ?? runs[0].id, first);
  assert.equal(runs[1].name, second);
  // One click unfolds both (the cost of a name that no row's end changes).
  d.click(second);
  assert.equal(
    kids(d).filter(id => id.startsWith('tool:')).length,
    7,
    kids(d).join(' ')
  );
});

test('24C3b: read from what the log changed, the runs and their names are those of every row', () => {
  const d = before([person(0)]);
  const s = d.state;
  const same = what =>
    assert.deepEqual(
      foldRuns(s.items, s, true),
      foldRuns(
        s.items.map(row => ({ ...row })),
        null,
        true
      ),
      what
    );
  const rows = [
    read(1),
    read(2),
    read(3),
    failed(4, 'Read'),
    read(5),
    call(6, 'Grep', { state: 'running', result: null }),
    read(7),
    read(8),
    read(9),
    words(98),
    person(99),
  ];
  for (const row of rows) {
    d.news([row]);
    same(`after ${row.id}`);
  }
  assert.equal(foldRuns(s.items, s, true).length, 2);
  change(d, s.items[6], { state: 'done', result: { content: 'found' } });
  same('the call between ended');
  const runs = foldRuns(s.items, s, true);
  assert.deepEqual(
    runs.map(run => [run.start, run.end, run.id]),
    [
      [1, 3, 'fold:tool:c1'],
      [5, 9, 'fold:tool:c1'],
    ]
  );
});
