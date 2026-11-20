// tools/test.sh node test/agents12-agent.test.mjs
// The pane's own half as one of Herdr's agents (mod/agent.js), against the fake core:
// 7A1 (nothing is told while the log is being read), 7A2 (what stood for the pane says a
// turn runs: a copy that opens on a conversation that broke off is told so), 7A3 (two
// panes opened with one slot).
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { absent, pane, standIn, standIns } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');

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

// -- 7A2 ---------------------------------------------------------------------------------------

// A pane whose stand-in is there from before this copy of it (the app was closed, the
// mod's files were saved), saying `was`; the copy starts now. `broke`: its conversation
// was cut off meanwhile, and the pane says so once it hears that nobody saw it.
function reopened(was, { broke = false, kind = null } = {}) {
  const a = absent(null, 1, 'slot-1', { said: was });
  if (kind) a.terminal.heard.push(said(was, kind));
  const view = world.view({ tab: a.tab, slot: 'slot-1' });
  view.stoodBusy = () => {
    view.stood += 1;
    if (broke) view.status = 'blocked';
  };
  const agent = new Agent(view, world.cx());
  world.agents.push(agent);
  return { ...a, view, agent };
}

test('7A2: a copy that finds its stand-in saying "working" over a conversation that broke off says "blocked", never "idle"', async () => {
  const p = reopened('working', { broke: true });
  await world.advance(8000);
  assert.equal(p.view.stood, 1, 'the pane was told once');
  assert.deepEqual(states(p.terminal), [said('working'), said('blocked')]);
  await world.advance(120000);
  assert.equal(p.view.stood, 1);
});

test('7A2: a stand-in found saying "blocked" (a card that waited, or a cut nobody saw) is told to the pane too', async () => {
  const p = reopened('blocked', { broke: true, kind: 'permission' });
  await world.advance(8000);
  assert.equal(p.view.stood, 1);
  assert.equal(states(p.terminal).at(-1), said('blocked'));
});

test('7A2: a stand-in found saying "idle" is nothing to tell: the end of that turn was said before', async () => {
  const p = reopened('idle', { broke: true });
  await world.advance(8000);
  assert.equal(p.view.stood, 0);
  assert.ok(states(p.terminal).every(line => line === said('idle')));
});

test('7A2: a stand-in the pane started itself, or one it has told before, is not asked about', async () => {
  const p = pane(null, 1);
  p.view.status = 'working';
  await world.advance(8000);
  assert.equal(p.view.stood, 0);
  // Its block is taken out and put back: the pane finds its own stand-in again.
  const terminal = standIn(p);
  const kids = world.children(p.tab);
  kids.splice(
    kids.findIndex(b => b.content.terminal === terminal.address),
    1
  );
  world.changed(world.machine(null), true);
  await world.advance(90000);
  assert.equal(standIns(p).length, 1);
  assert.equal(p.view.stood, 0);
});
