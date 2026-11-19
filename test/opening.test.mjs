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
  v.session.at('reading the log', true);
  assert.equal(v.opening(), null, 'nothing read yet');
  line(v, { type: 'spawn', argv: [] });
  globalThis.__held.now += 700;
  assert.equal(v.opening(), null, 'the start of the log is still on its way');
  assert.equal(v.marks.first, globalThis.__held.now);
  v.session.at('reading on', false);
  v.session.behind = true;
  assert.equal(v.opening(), null, 'the log holds more than was read');
  v.session.behind = false;
  globalThis.__held.now += 300;
  const said = v.opening();
  assert.equal(said.end - said.first, 300);
  assert.ok(said.made <= said.started && said.started <= said.first);
  assert.deepEqual(
    said.phases.map(p => p[0]),
    ['reading the log', 'reading on']
  );
  assert.equal(said.lines, 1);
  assert.equal(v.opening(), null, 'once');
});

test('while the link is down the opening is not over', async () => {
  farSide({});
  const { v } = await realPane();
  line(v, { type: 'spawn', argv: [] });
  v.session.link = 'offline';
  assert.equal(v.opening(), null);
  v.session.link = 'stopped';
  assert.ok(v.opening());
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
