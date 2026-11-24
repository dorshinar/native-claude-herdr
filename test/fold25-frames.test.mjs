// tools/test.sh node test/fold25-frames.test.mjs
// 25P1: every frame asked, for every row behind a run's line, whether the row stays
// behind it, and once anything was unfolded (the usual state) built a name for the row
// and asked where the folds are kept: 20,000 rows behind lines were 23 ms of every frame,
// before the frame's budget was looked at. What he unfolded himself is read once a frame
// now, and a run keeps which of its rows stay in sight under its line: a frame that
// follows no change looks at no row behind a line.
// No test sees time (test/drive.mjs holds the clock): these count what a frame asks.
import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import { LOG } from './stubs/fold24-walk.mjs';
import {
  call,
  change,
  kids,
  lineSays,
  person,
  thought,
  words,
} from './stubs/fold24.mjs';

const { foldRuns } = await import('../mod/transcript.js');

const HIDDEN = 3000;
// (The conversation's last row is asked by every frame: what the frame holds, in a
// word, ends with it.)
const LAST = `tool:c${10 + HIDDEN - 1}`;

// Rows that tell when anything is asked of them: how often, and which of them.
function telling(row, seen) {
  return new Proxy(row, {
    get(target, key) {
      seen.reads += 1;
      seen.rows.add(target.id);
      return target[key];
    },
  });
}
const none = seen => {
  seen.reads = 0;
  seen.rows.clear();
};

// Where the folds are kept, telling how often it is asked for one name.
class Asked extends Map {
  asks = 0;
  get(key) {
    this.asks += 1;
    return super.get(key);
  }
  has(key) {
    this.asks += 1;
    return super.has(key);
  }
}

// A first turn of two calls (two rows: no run), then a turn of HIDDEN calls under way.
function long(seen) {
  const rows = [person(0), call(1), call(2), words(3), person(4)];
  for (let n = 0; n < HIDDEN; n += 1)
    rows.push(telling(call(10 + n, n % 2 ? 'Bash' : 'Read'), seen));
  const d = drive(rows);
  d.run(3000);
  return d;
}
const FOLDED = ['u0', 'tool:c1', 'tool:c2', 'a3', 'u4', 'fold:tool:c10'];

test('25P1: a frame that follows no change looks at no row behind a line, with nothing unfolded and with a call unfolded by hand', () => {
  const seen = { reads: 0, rows: new Set() };
  const d = long(seen);
  assert.deepEqual(kids(d), FOLDED);
  assert.equal(
    lineSays(d, 'fold:tool:c10'),
    '3,000 tool calls: Read ×1,500, Bash ×1,500'
  );
  d.draw();
  none(seen);
  d.draw();
  // (It was every row behind the line, three times each: 9,003.)
  assert.deepEqual([...seen.rows], [LAST], 'with nothing unfolded');
  assert.ok(seen.reads <= 4, `${seen.reads} asks of the rows`);
  // He unfolds a call of the first turn by its own line: the usual state.
  d.clickOn(`${d.v.key}-tool-tool:c1`);
  d.run(1000);
  assert.equal(d.v.open.get(`${d.v.key}-tool-tool:c1`), true);
  d.draw();
  const folds = new Asked(d.v.open);
  d.v.open = folds;
  d.draw();
  none(seen);
  folds.asks = 0;
  d.draw();
  // (It was every row behind the line, five times each: 15,003.)
  assert.deepEqual([...seen.rows], [LAST], 'with a call unfolded by hand');
  assert.ok(seen.reads <= 4, `${seen.reads} asks of the rows`);
  // (It was two for each row behind the line: 6,000. It is one.)
  assert.ok(folds.asks < 40, `${folds.asks} asks of where the folds are kept`);
  assert.deepEqual(kids(d), FOLDED);
});

test('25P1: what he unfolded himself in the middle of a long run stands under its line, and goes behind it when he folds it', () => {
  const seen = { reads: 0, rows: new Set() };
  const d = long(seen);
  // By what a click on its head writes where the folds are kept (the row is behind the
  // line: there is no head to click).
  const name = `${d.v.key}-tool-tool:c1500`;
  d.v.open.set(name, true);
  d.draw();
  assert.deepEqual(kids(d).slice(-2), ['fold:tool:c10', 'tool:c1500']);
  d.draw();
  none(seen);
  d.draw();
  // (The row in sight and the last one, no other.)
  assert.deepEqual([...seen.rows].sort(), ['tool:c1500', LAST].sort());
  assert.ok(seen.reads <= 24, `${seen.reads} asks of the rows`);
  d.clickOn(name);
  assert.equal(d.v.open.get(name), false);
  assert.deepEqual(kids(d).slice(-2), ['u4', 'fold:tool:c10']);
  // A thought he unfolded, the same.
  const rows = [
    person(0),
    call(1),
    thought(2),
    call(3),
    call(4),
    thought(5),
    words(9),
  ];
  const e = drive(rows);
  assert.deepEqual(kids(e), ['u0', 'fold:tool:c1', 'a9']);
  e.v.open.set(`${e.v.key}-think-think:5`, true);
  e.draw();
  assert.deepEqual(kids(e), ['u0', 'fold:tool:c1', 'think:5', 'a9']);
});

test('25P1: a row of a run that changes with nothing of the line changing is in sight, or behind the line, by what it is now', () => {
  // A thought being thought stands under the line; thought, it goes behind it. (The
  // line counts and names calls: it says the same before and after.)
  const rows = [
    person(0),
    call(1),
    call(2),
    call(3),
    thought(4, { streaming: true }),
  ];
  const d = drive(rows);
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1', 'think:4']);
  const said = lineSays(d, 'fold:tool:c1');
  change(d, rows[4], { streaming: false });
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1']);
  assert.equal(lineSays(d, 'fold:tool:c1'), said);
  // Through the store, where the runs are brought up from what the log changed: a call
  // behind the line gets steps of its own, and stands under the line.
  const e = drive([]);
  const s = e.state;
  const drawn = () => {
    e.v.changed();
    e.draw();
  };
  LOG.person(s, 0);
  LOG.asked(s, ['Read', 'Skill', 'Read', 'Read'], 1);
  for (const id of ['c1', 'c1-1', 'c1-2', 'c1-3']) LOG.answered(s, id, false);
  drawn();
  const [mine] = kids(e);
  assert.deepEqual(kids(e), [mine, 'fold:tool:c1']);
  const was = foldRuns(s.items, s);
  LOG.asked(s, ['Read'], 50, 'c1-1');
  drawn();
  assert.deepEqual(kids(e), [mine, 'fold:tool:c1', 'tool:c1-1']);
  const now = foldRuns(s.items, s);
  assert.notEqual(now[0], was[0], 'the run was found anew');
  assert.deepEqual(
    [now[0].count, now[0].what],
    [was[0].count, was[0].what],
    'and its line says what it said'
  );
  assert.deepEqual(
    foldRuns(s.items, s),
    foldRuns(
      s.items.map(row => ({ ...row })),
      null
    )
  );
});

test('25P1: a run says which of its rows stay in sight under its line', () => {
  const rows = [
    person(0),
    call(1),
    call(2, 'Bash', { state: 'error' }),
    call(3),
    thought(4, { streaming: true }),
    call(5, 'Skill', { children: [call(100, 'Read', { parent: 'c5' })] }),
    call(6),
    call(7, 'Bash', { state: 'running', result: null }),
  ];
  const [run] = foldRuns(rows, null);
  assert.deepEqual([run.start, run.end], [1, 7]);
  assert.deepEqual(run.seen, [2, 4, 5, 7]);
  // In the look before every row of a run is behind its line.
  const before = [
    person(0),
    call(1, 'Read'),
    call(2, 'Read'),
    call(3, 'Read'),
    words(8),
    person(9),
  ];
  assert.deepEqual(foldRuns(before, null, true)[0].seen, []);
});
