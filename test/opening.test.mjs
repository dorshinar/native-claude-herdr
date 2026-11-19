// tools/test.sh node
// The record a pane writes of its own opening (main.js `opening`): when it came to each
// step, written once the log has been read to its end. It is how a slow opening on
// somebody's own window is looked into afterwards, with nobody watching the pane.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

const { apply } = await import('../mod/store.js');

holdClock();

const line = (v, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: 1, k: 'b', d });
};

test('nothing is written before the log has been read to its end, then once', async () => {
  farSide({});
  const { v } = await realPane();
  const session = v.session;
  session.snapshotAt = 0;
  session.at('snapshot', true);
  assert.equal(v.opening(), null, "the log's start has not arrived");
  // It arrives, and the log holds more than one answer.
  globalThis.__held.now += 700;
  line(v, { type: 'spawn', argv: [] });
  session.snapshotAt = globalThis.__held.now;
  session.behind = true;
  assert.equal(v.opening(), null, 'the log holds more than was read');
  assert.equal(v.marks.first, session.snapshotAt);
  session.at('stream');
  session.behind = false;
  globalThis.__held.now += 300;
  const said = v.opening();
  assert.equal(said.end - said.first, 300);
  assert.ok(said.made <= said.started && said.started <= said.first);
  assert.deepEqual(
    said.phases.map(p => p[0]),
    ['snapshot', 'stream']
  );
  assert.equal(said.lines, 1);
  assert.equal(v.opening(), null, 'once');
});

test('a log nobody writes is at its end with its first answer, whatever the phase says', async () => {
  farSide({});
  const { v } = await realPane();
  // (As the loop leaves it for a conversation that sleeps: transport.js `run`.)
  v.session.at('snapshot', true);
  line(v, { type: 'spawn', argv: [] });
  v.session.snapshotAt = globalThis.__held.now;
  assert.ok(v.opening());
});

test('while the link is down the opening is not over', async () => {
  farSide({});
  const { v } = await realPane();
  line(v, { type: 'spawn', argv: [] });
  v.session.snapshotAt = globalThis.__held.now;
  v.session.link = 'offline';
  assert.equal(v.opening(), null);
  v.session.link = 'stopped';
  assert.ok(v.opening());
});

test('written once more when the pane stands at the end, or when the person went elsewhere first', async () => {
  farSide({});
  const a = (await realPane()).v;
  assert.equal(a.stood(), null, 'the log is not read yet');
  line(a, { type: 'spawn', argv: [] });
  a.session.snapshotAt = globalThis.__held.now;
  a.opening();
  globalThis.__held.now += 1000;
  assert.equal(a.stood(), null, 'no frame has drawn it since: it stands nowhere');
  globalThis.__held.now += 1000;
  a.lastRender = globalThis.__held.now;
  const said = a.stood();
  assert.equal(said.stood - said.end, 2000);
  assert.equal(a.stood(), null, 'once');
  // Another pane, whose person scrolled away while it was still being put in place.
  farSide({});
  const b = (await realPane()).v;
  line(b, { type: 'spawn', argv: [] });
  b.session.snapshotAt = globalThis.__held.now;
  b.opening();
  b.lastRender = globalThis.__held.now;
  b.pos.leave();
  const left = b.stood();
  assert.ok(left.away && !left.stood);
  assert.equal(b.stood(), null);
  // A third, whose view is still being put in place a third of a minute on.
  farSide({});
  const c = (await realPane()).v;
  line(c, { type: 'spawn', argv: [] });
  c.session.snapshotAt = globalThis.__held.now;
  c.opening();
  c.pos.pinned = true;
  // (First shown half a minute after its log was read: the twenty seconds count from
  // the first look at a drawn pane, not from the log's end.)
  globalThis.__held.now += 30000;
  c.lastRender = globalThis.__held.now;
  assert.equal(c.stood(), null, 'only now shown');
  globalThis.__held.now += 19000;
  c.lastRender = globalThis.__held.now;
  assert.equal(c.stood(), null, 'not yet given up');
  globalThis.__held.now += 1000;
  const gave = c.stood();
  assert.equal(gave.gave - gave.shown, 20000);
  assert.ok(gave.gave && !gave.stood);
  assert.equal(gave.how.pinned, true);
  assert.equal(gave.how.settled, false);
  assert.equal(c.stood(), null);
});

test('the loop names each phase once in a row, and no more than forty', async () => {
  farSide({});
  const { v } = await realPane();
  const session = v.session;
  session.at('a');
  session.at('a');
  session.at('b');
  assert.deepEqual(
    session.phases.map(p => p[0]),
    ['a', 'b']
  );
  for (let n = 0; n < 60; n += 1) session.at(`p${n}`);
  assert.equal(session.phases.length, 40);
});
