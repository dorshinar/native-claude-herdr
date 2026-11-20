// tools/test.sh node test/agents12-agent.test.mjs
// The pane's own half as one of Herdr's agents (mod/agent.js), against the fake core:
// 7A1 (nothing is told while the log is being read), 7A2 (what stood for the pane says a
// turn runs: a copy that opens on a conversation that broke off is told so), 7A3 (two
// panes opened with one slot).
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { pane, standIn, standIns } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');

const states = terminal => terminal.heard.filter(line => line.startsWith('s '));
const said = (state, kind) =>
  `s state=${state}:app=claude-code${kind ? `:kind=${kind}` : ''}`;
const feeds = () => world.count('feed');

beforeEach(() => {
  forgetAll();
  world.reset();
});

// -- 7A1 ---------------------------------------------------------------------------------------

test('7A1: while the log is read anew in pieces the stand-in is told nothing of where a piece ends, and nothing after it that it has not heard', async () => {
  const p = pane(null, 1);
  await world.advance(8000);
  const terminal = standIn(p);
  assert.deepEqual(states(terminal), [said('idle')]);
  const before = feeds();
  // The log started over and is longer than one answer: its first piece ends in a turn.
  p.view.session.behind = true;
  p.view.status = 'working';
  await world.advance(20000);
  assert.deepEqual(states(terminal), [said('idle')]);
  assert.equal(feeds(), before);
  // Read to its end: the conversation is at rest, as the stand-in says.
  p.view.session.behind = false;
  p.view.status = 'idle';
  await world.advance(5000);
  assert.equal(feeds(), before);
});

test('7A1: a log nobody writes whose last piece ends in a turn: nothing is told until the session said what became of it', async () => {
  const p = pane(null, 1);
  await world.advance(8000);
  const terminal = standIn(p);
  Object.assign(p.view.session, { deadLog: true, link: 'live' });
  p.view.status = 'working';
  await world.advance(10000);
  assert.deepEqual(states(terminal), [said('idle')]);
  p.view.session.link = 'stopped';
  p.view.status = 'idle';
  await world.advance(5000);
  assert.deepEqual(states(terminal), [said('idle')]);
});

test('7A1: the log is read anew while the pane looks for its place: no stand-in is started on a word of the past', async () => {
  const release = world.hold('doc.get');
  const p = pane(null, 1);
  await world.advance(1000);
  assert.equal(p.agent.busy, true, 'the look is out');
  p.view.session.behind = true;
  p.view.status = 'working';
  release();
  await world.advance(4000);
  assert.equal(standIns(p).length, 0);
  assert.equal(world.count('hc run'), 0);
  p.view.session.behind = false;
  p.view.status = 'idle';
  await world.advance(8000);
  assert.deepEqual(states(standIn(p)), [said('idle')]);
});
