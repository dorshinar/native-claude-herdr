// tools/test.sh node test/c17-perf.test.mjs
// Three costs found by the performance lens of pass 17, each held by a count, never by
// a time.
// 17P1: store.js `laidOver` named every row of a workflow's list for every line of
// changed rows: a pane that opens on a run of 2,000 agents is given one whole list and
// then thousands of such lines in one stretch (five seconds). Where each name stands is
// kept with the list now: a line of k rows names k rows.
// 17P2: asks.js wrote a Workflow card's `args` out as JSON at every frame (7 ms a frame
// at 859 KB, and every key typed under the card is a frame). Kept per card now.
// 17P3: agent.js `say` read the app's list of panes a third time each second at rest;
// `tick` hands it the list it read.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { apply, createState } = await import('../mod/store.js');

// -- 17P1 -----------------------------------------------------------------------------------------

// The rule as it was written before the places were kept: the test's own copy, plain.
function laidPlainly(had, changed) {
  const name = row => `${row?.type}:${row?.index}`;
  const now = new Map(changed.map(row => [name(row), row]));
  const rows = (Array.isArray(had) ? had : []).map(row => {
    const said = now.get(name(row));
    return now.delete(name(row)) ? said : row;
  });
  return [...rows, ...now.values()];
}

// A conversation with one workflow, fed its lists a line at a time.
function run() {
  const state = createState();
  let seq = 0;
  const log = d =>
    apply(state, { s: (seq += 1), t: 1_800_000_000_000 + seq, k: 'c', d });
  log({
    type: 'system',
    subtype: 'task_started',
    task_id: 'w1',
    tool_use_id: 't1',
    task_type: 'local_workflow',
    description: 'd',
  });
  const progress = more =>
    log({
      type: 'system',
      subtype: 'task_progress',
      task_id: 'w1',
      tool_use_id: 't1',
      ...more,
    });
  return {
    state,
    whole: rows => progress({ workflow_progress: rows }),
    rows: changed => progress({ workflow_progress_delta: changed }),
    list: () => state.tasks.get('w1').workflow,
  };
}

const seeded = seed => n =>
  (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;

test('17P1: rows laid over a list give the list the plain rule gives: odd names, two of a name, null rows, no list yet, rows put behind', () => {
  const rnd = seeded(7);
  const row = () => ({
    type: ['workflow_agent', 'workflow_phase', undefined][rnd(3)],
    index: [rnd(12), rnd(12), undefined, '3', 1.5, -0][rnd(6)],
    x: rnd(1000),
  });
  const rows = most =>
    Array.from({ length: rnd(most) }, () => (rnd(20) ? row() : null));
  let layings = 0;
  for (let c = 0; c < 3000; c += 1) {
    const w = run();
    // (With a list first, or the rows of a daemon before any list: nothing to lay them over.)
    let want = null;
    if (rnd(8)) {
      want = rows(15);
      w.whole(want);
    }
    for (let step = 0; step < 8; step += 1) {
      if (!rnd(10)) {
        // A whole list again, in the middle: it is the list from here on.
        want = rows(15);
        w.whole(want);
        continue;
      }
      const changed = rows(6);
      want = laidPlainly(want, changed);
      w.rows(changed);
      layings += 1;
      assert.deepEqual(w.list(), want, `case ${c}, step ${step}`);
    }
  }
  assert.ok(layings > 15000, String(layings));
});

test('17P1: each laying gives a new list, and the one before is as it was', () => {
  const w = run();
  const A = index => ({ type: 'workflow_agent', index, state: 'start' });
  w.whole([A(1), A(2)]);
  const first = w.list();
  w.rows([{ ...A(2), state: 'done' }, A(3)]);
  const second = w.list();
  assert.notEqual(second, first);
  assert.deepEqual(first, [A(1), A(2)]);
  assert.deepEqual(second, [A(1), { ...A(2), state: 'done' }, A(3)]);
  // The first list once more, from a second holder of it: laid over as it stands, not
  // by the places of the list that grew out of it.
  w.state.tasks.get('w1').workflow = first;
  w.rows([{ ...A(3), state: 'error' }]);
  assert.deepEqual(w.list(), [A(1), A(2), { ...A(3), state: 'error' }]);
});

// Each row of a list counts how often its name is read (its `type` or its `index`).
function counting(rows, reads) {
  return rows.map(
    row =>
      new Proxy(row, {
        get(target, key) {
          if (key === 'type' || key === 'index') reads.n += 1;
          return target[key];
        },
      })
  );
}

test('17P1: a line of k changed rows over a list of n names k rows, not n', () => {
  const N = 2000;
  const A = (index, state = 'start') => ({
    type: 'workflow_agent',
    index,
    state,
  });
  const w = run();
  const listed = { n: 0 };
  w.whole(
    counting(
      Array.from({ length: N }, (_, i) => A(i)),
      listed
    )
  );
  // The first line after a whole list finds where each name stands: once.
  w.rows([A(5, 'progress')]);
  const first = listed.n;
  assert.ok(first <= 2 * N, `the list is named once: ${first} reads`);
  // Every line after it: the rows it brings, and none of the list.
  let brought = 0;
  for (let line = 0; line < 500; line += 1) {
    const reads = { n: 0 };
    const changed = counting(
      [A(line % N, 'progress'), A((line * 7) % N, 'done'), A(N + line)],
      reads
    );
    w.rows(changed);
    brought += reads.n;
  }
  assert.equal(listed.n, first, 'no row of the list is named again');
  assert.ok(brought <= 500 * 3 * 2, `${brought} reads for 1,500 rows`);
  assert.equal(w.list().length, N + 500);
  assert.equal(w.list()[5].state, 'progress');
  assert.equal(w.list().at(-1).index, N + 499);
});

// -- 17P2 -----------------------------------------------------------------------------------------

const { askingPane, holdClock, logged } = await import('./stubs/pane.mjs');
const { texts } = await import('./stubs/tree.mjs');
await import('../mod/main.js');

holdClock();

// What a call hands its script, counting how often it is written out: whoever writes an
// object out asks for its keys.
function counted(args, walks) {
  return new Proxy(args, {
    ownKeys(target) {
      walks.n += 1;
      return Reflect.ownKeys(target);
    },
  });
}
const workflowCard = (args, walks) =>
  askingPane({
    far: { ops: { respond: { ok: true } } },
    request: {
      tool_name: 'Workflow',
      display_name: 'Workflow',
      input: { script: 'export default async () => 1', args: counted(args, walks) },
      description: 'Review the change',
    },
  });

test('17P2: a Workflow card writes what the call hands the script out once, not at every frame', async () => {
  const walks = { n: 0 };
  const pane = await workflowCard({ first: 'alpha', deep: { list: [1, 2, 3] } }, walks);
  const { v, cx } = pane;
  const shown = () => texts(pane.draw()).join('\n');
  assert.match(shown(), /Run this workflow\?/);
  const once = walks.n;
  assert.ok(once > 0, 'the test: the first frame wrote them out');
  for (let frame = 0; frame < 20; frame += 1) pane.draw();
  // (A key typed in the box under the card is a frame too.)
  v.composer.input.replace('a word');
  v.composer.input.say('change', {});
  pane.draw();
  cx.elapse(1000);
  pane.draw();
  assert.equal(walks.n, once, 'twenty-two frames later: not written again');
  v.session.close?.();
});

test('17P2: a second Workflow card with other args shows its own, and a new folder gives the title its path anew', async () => {
  const walks = { n: 0 };
  const pane = await workflowCard({ first: 'alpha' }, walks);
  const { v, cx, ask } = pane;
  // (What the frame draws, its code's coloured runs joined again.)
  const all = () => texts(pane.draw()).join('');
  // (The folder from the start: what the pane keeps of its rows goes when it changes.)
  v.session.state.session.cwd = '/w';
  pane.draw();
  assert.match(all(), /"first": "alpha"/);
  // The first is answered, and a second asks: the same tool, other args.
  cx.elapse(3000);
  await pane.click('allow');
  assert.equal(v.session.state.asks.length, 0);
  logged(v, cx, 'c', {
    type: 'control_request',
    request_id: 'r-second',
    request: {
      subtype: 'can_use_tool',
      tool_name: 'Workflow',
      display_name: 'Workflow',
      input: { scriptPath: '/w/flows/review.js', args: { second: 'beta' } },
      tool_use_id: 'toolu_second',
    },
  });
  assert.notEqual(v.session.state.asks[0].id, ask.id);
  pane.draw();
  assert.match(all(), /"second": "beta"/);
  assert.doesNotMatch(all(), /alpha/);
  assert.match(all(), /Run the workflow in flows\/review\.js\?/);
  // The folder is another: the path in the title is said from there.
  v.session.state.session.cwd = '/elsewhere';
  pane.draw();
  assert.match(all(), /Run the workflow in \/w\/flows\/review\.js\?/);
  v.session.close?.();
});
