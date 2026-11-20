// tools/test.sh node test/agents8-address.test.mjs
// 6A2 (hardening; herdr-core 0.1.21 was seen never to give an address twice): a pane
// ended its stand-in by the address it remembered alone. Should that address ever be
// another terminal's (the person's shell, a conversation's daemon in mid-turn), `hc
// kill` would end that one: after lines that found no fifo, when the pane closes, when
// the switch goes off. Now an address the app's list has under another label, or under
// none, is let go of and never ended. An address the list does not have (yet) ends as
// before: a list that is late leaves no stand-in behind. Against the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { pane, standIn, standIns } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');

const kills = () =>
  world.log.filter(e => e.what === 'hc kill').map(e => e.address);
// A pane that runs, with its stand-in shown: { ...pane, own: the stand-in's address }.
async function running(n = 1) {
  const p = pane(null, n);
  await world.advance(20000);
  const own = standIn(p).address;
  assert.equal(p.agent.address, own);
  assert.equal(p.agent.seen, true);
  return { ...p, own };
}
// The stand-in's address is another terminal's from here on: the person's shell, or a
// conversation's daemon (the stand-in itself is gone).
function taken(p, more = {}) {
  const other = {
    address: p.own,
    machine: null,
    state: 'live',
    labels: {},
    heard: [],
    ...more,
  };
  world.terms.set(p.own, other);
  return other;
}

beforeEach(() => {
  forgetAll();
  world.reset();
});

test('6A2: lines that find no fifo, at an address that is another terminal by now: that terminal is not ended, and the pane makes a new stand-in', async () => {
  const p = await running();
  const other = taken(p, { name: 'mc-other' });
  p.view.status = 'working';
  await world.advance(30000);
  assert.deepEqual(kills(), []);
  assert.equal(other.state, 'live');
  const made = standIn(p);
  assert.ok(made, 'a new stand-in for the pane');
  assert.notEqual(made.address, p.own);
  assert.equal(p.agent.address, made.address);
  assert.equal(
    made.heard.findLast(line => line.startsWith('s ')),
    's state=working:app=claude-code'
  );
});

test('6A2: with nothing new to say, the pane lets go of such an address at its next look around (20 s), and makes a new stand-in', async () => {
  const p = await running();
  const other = taken(p);
  await world.advance(60000);
  assert.deepEqual(kills(), []);
  assert.equal(other.state, 'live');
  assert.equal(standIns(p).length, 1);
  assert.equal(p.agent.address, standIn(p).address);
});

test('6A2: the pane is closed after its address went to another terminal: that terminal is not ended', async () => {
  const p = await running();
  const other = taken(p);
  world.closePane(p.pane);
  void p.agent.close(p.cx);
  await world.advance(1000, 20);
  assert.deepEqual(kills(), []);
  assert.equal(other.state, 'live');
});

test('6A2: the pane is taken out of Herdr\'s agents (`agent: false`) after its address went to another terminal: that terminal is not ended', async () => {
  const p = await running();
  const other = taken(p);
  p.view.p.agent = false;
  await world.advance(5000);
  assert.deepEqual(kills(), []);
  assert.equal(other.state, 'live');
  assert.equal(p.agent.address, null);
});

test("6A2: another pane's stand-in at that address is not this pane's to end either", async () => {
  const p = await running(1);
  const q = await running(2);
  // (As if the two addresses had been given the other way round.)
  const mine = world.terms.get(p.own);
  world.terms.delete(p.own);
  const theirs = taken(p, { labels: { ...world.terms.get(q.own).labels } });
  world.closePane(p.pane);
  void p.agent.close(p.cx);
  await world.advance(1000, 20);
  assert.equal(kills().includes(p.own), false);
  assert.equal(theirs.state, 'live');
  void mine;
});

// The list is late: none of this may leave a stand-in behind.
test('6A2: a stand-in the app does not list yet ends with its pane all the same', async () => {
  const p = await running();
  world.terms.get(p.own).listed = false;
  world.closePane(p.pane);
  void p.agent.close(p.cx);
  await world.advance(1000, 20);
  assert.deepEqual(kills(), [p.own]);
  assert.deepEqual(world.live(), []);
});

test('6A2: …and when the pane is taken out of Herdr\'s agents, and after lines that found no fifo', async () => {
  const p = await running(1);
  world.terms.get(p.own).listed = false;
  p.view.p.agent = false;
  await world.advance(5000);
  assert.deepEqual(kills(), [p.own]);
  forgetAll();
  world.reset();
  const q = await running(1);
  const deaf = world.terms.get(q.own);
  deaf.listed = false;
  deaf.fifo = false;
  q.view.status = 'working';
  await world.advance(3000);
  assert.deepEqual(kills(), [q.own], 'the deaf one ends, as before');
});

test('6A2: at rest the pane asks nothing of the core for it: ten minutes, no call', async () => {
  await running();
  const calls = world.log.length;
  await world.advance(600000);
  assert.equal(world.log.length, calls);
});
