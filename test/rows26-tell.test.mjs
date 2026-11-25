// tools/test.sh node test/rows26-tell.test.mjs
// 26P2: `Rows.tell` (mod/rowviews.js) spends a frame's worth of drawing (22 ms) on the
// views that are behind, each counted by what its LAST drawing took. A call that runs
// is one line, drawn in under a millisecond; when it ends it is its whole answer. So
// 23 edits under way that all end in one read of the log were all told at once, a
// millisecond each: one paint of 42,090 calls of the kit (a frame takes about 12,000).
// Now a view whose row is in another STATE than its last drawing drew counts as
// unknown (8 ms): three of them a frame, and the others the frames after.
// By count, as the performance lens measured it (/tmp/mc-p26-p/hostile.mjs, its
// `paints` of clock.mjs): how many views one paint draws, how many calls of the kit,
// and that every view is drawn within a bounded number of paints (nothing starves).
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import { edit } from './stubs/heavy.mjs';
import { stateOf } from './stubs/views.mjs';

// Every paint of the rows' own views (an app frame's worth of views that were told):
// how many views drew in it, and their calls of the kit.
function paints(d) {
  const list = [];
  let now = null;
  const describe = d.kit.describe;
  d.kit.describe = (entity, inside) => {
    const r = describe(entity, inside);
    if (now) {
      now.views += 1;
      now.calls += stateOf(entity).calls.length;
    }
    return r;
  };
  const inner = d.kit.paint;
  d.kit.paint = (held, inside) => {
    now = { views: 0, calls: 0 };
    const r = inner(held, inside);
    list.push(now);
    now = null;
    return r;
  };
  return list;
}

// `n` edits under way in the look that unfolds every call (each a line while it runs),
// drawn and at rest: { d, rows, list }.
function running(t, n) {
  const rows = [{ id: 'u0', kind: 'user', rev: 1, text: 'go' }];
  for (let i = 0; i < n; i += 1) {
    const row = edit(`r${i}`, {}, 60);
    row.kept = row.result;
    row.result = undefined;
    row.state = 'running';
    rows.push(row);
  }
  const d = drive([]);
  t.after(() => {
    try {
      d.v.close(d.cx);
    } catch {
      // (the test's own tidying)
    }
  });
  d.v.session.state.items.push(...rows);
  d.v.toolsOpen = true;
  const list = paints(d);
  d.v.changed();
  d.draw();
  d.run(5000);
  list.length = 0;
  return { d, rows, list };
}
// A read of the log changed every such row: `patch(row)`.
function changedAll(d, rows, patch) {
  for (const row of rows) {
    if (!row.kept) continue;
    patch(row);
    row.rev += 1;
  }
  d.v.session.state.rev = (d.v.session.state.rev ?? 0) + 1;
  d.v.changed();
  d.draw();
  d.run(5000);
}
const ended = row => {
  row.result = row.kept;
  row.state = 'done';
};
const max = (list, of) => list.reduce((most, p) => Math.max(most, of(p)), 0);

// What a frame can take in calls of the kit (rowviews.js, its head).
const FRAME = 12_000;
const UNKNOWN_MS = 8;
const BUDGET_MS = 22;
// How many views that changed state one `tell` gets to: it goes on while what is
// spent is no more than the budget.
const A_FRAME = Math.floor(BUDGET_MS / UNKNOWN_MS) + 1;

test('26P2: 23 edits under way that end in one read of the log are not drawn in one paint', t => {
  const { d, rows, list } = running(t, 23);
  changedAll(d, rows, ended);
  const drew = list.filter(p => p.views > 0);
  // (Before: one paint, 23 views, 42,090 calls.)
  assert.ok(
    max(drew, p => p.views) <= A_FRAME,
    `${max(drew, p => p.views)} views in one paint`
  );
  assert.ok(
    max(drew, p => p.calls) < FRAME,
    `${max(drew, p => p.calls)} calls of the kit in one paint`
  );
  // Every one of them is drawn, each once, within the paints it takes at three a paint.
  assert.equal(
    drew.reduce((sum, p) => sum + p.views, 0),
    23
  );
  assert.ok(
    drew.length <= Math.ceil(23 / A_FRAME) + 1,
    `${drew.length} paints`
  );
  assert.equal(d.v.rows.left, false, 'no view is left behind');
  for (const row of rows.filter(r => r.kept)) {
    const rec = d.v.rows.views.get(row);
    assert.equal(rec.was, 'done', row.id);
    assert.equal(d.v.rows.stale(rec), 0, `${row.id} shows what it is`);
  }
  assert.equal(d.v.rows.count.cut, 0);
  assert.equal(d.v.rows.count.lost, 0);
});

test('26P2: nothing starves: 60 of them are all drawn within a bounded number of paints', t => {
  const { d, rows, list } = running(t, 60);
  const held = rows.filter(r => r.kept && d.v.rows.views.has(r));
  assert.ok(held.length >= 30, `${held.length} rows have a view`);
  changedAll(d, rows, ended);
  const drew = list.filter(p => p.views > 0);
  assert.ok(max(drew, p => p.views) <= A_FRAME);
  assert.ok(max(drew, p => p.calls) < FRAME);
  assert.ok(
    drew.length <= Math.ceil(held.length / A_FRAME) + 2,
    `${drew.length} paints for ${held.length} views`
  );
  for (const row of held) {
    const rec = d.v.rows.views.get(row);
    if (!rec) continue; // (the frame holds it no more)
    assert.equal(d.v.rows.stale(rec), 0, `${row.id} shows what it is`);
  }
  assert.equal(d.v.rows.left, false);
});

test('26P2: a view whose row changed and is in the state it was drawn in counts by its last drawing, as before', t => {
  const { d, rows, list } = running(t, 23);
  // Each of them wrote a little more (no state changed: a line of output, a clock).
  changedAll(d, rows, row => {
    row.input = { ...row.input, new_string: 'c' };
  });
  const drew = list.filter(p => p.views > 0);
  // One paint for all of them: each took under a millisecond the last time, and is
  // still the one line it was.
  assert.equal(drew.length, 1);
  assert.equal(drew[0].views, 23);
  assert.ok(drew[0].calls < FRAME, `${drew[0].calls} calls`);
});

test('26P2: `tell` counts a view by the row’s state: unknown where it changed, its last drawing where it did not', async () => {
  // The rule by itself, with views that are no kit's: thirty views behind, each drawn
  // in no time the last time.
  const { Rows } = await import('../mod/rowviews.js');
  const pane = { open: new Map(), session: { state: {} } };
  const behind = (was, now) => {
    const rows = new Rows(pane, BUDGET_MS);
    const told = [];
    rows.cx = { notify: entity => told.push(entity) };
    rows.globals = rows.around();
    for (let i = 0; i < 30; i += 1)
      rows.held.add({
        row: { id: `r${i}`, kind: 'tool', rev: 2, state: now },
        entity: i,
        told: false,
        stamp: `1|${rows.globals}`,
        around: rows.globals,
        reads: new Map(),
        ms: 0,
        began: null,
        cost: 0,
        was,
        since: null,
      });
    return { count: rows.tell(), left: rows.left, told };
  };
  // In the state they were drawn in: a millisecond each, 23 of them a frame.
  const same = behind('running', 'running');
  assert.equal(same.count, BUDGET_MS + 1);
  assert.equal(same.left, true);
  // In another state: unknown, three a frame, the newest first.
  const ended = behind('running', 'done');
  assert.equal(ended.count, A_FRAME);
  assert.deepEqual(ended.told, [0, 1, 2]);
  assert.equal(ended.left, true);
  // A row with no state (an answer, a thought) is in the state it was.
  assert.equal(behind(undefined, undefined).count, BUDGET_MS + 1);
});
