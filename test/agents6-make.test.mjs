// tools/test.sh node test/agents6-make.test.mjs
// A stand-in outlives installs: it runs the script it was started with, and carries the
// conversation's name it was started for. A pane that attaches to a listed stand-in of
// an older make of the script (5A3), or of another conversation (5A5), ends it and makes
// a new one: once, one layout write, and never one pane's copies in turn. And what a
// pane was opened with is kept from the moment its copy was made (5A4). Against the fake
// core.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { beforeEach, test } from 'node:test';

import {
  SLOT,
  absent,
  blockOf,
  layoutWrites,
  pane,
  standIn,
  standIns,
  takeOut,
} from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { LABEL, MADE, MAKE, SCRIPT } = await import('../mod/standin.js');

const kills = () =>
  world.log.filter(e => e.what === 'hc kill').map(e => e.address);
const runs = () => world.log.filter(e => e.what === 'hc run');
const lastState = terminal =>
  terminal.heard.findLast(line => line.startsWith('s '));
// The pane of a tab whose stand-in is there from before starts (its tab is shown): a
// pane known by its tab, which goes by `slot`.
function starts(p, slot, more = {}) {
  const view = world.view({ tab: p.tab, slot, ...more });
  const agent = new Agent(view, world.cx());
  world.agents.push(agent);
  return { ...p, view, agent };
}

beforeEach(() => {
  forgetAll();
  world.reset();
  world.machine('far');
});

// 5A3
test('the make is a number raised by hand: the script as it stands is the one the number was last raised for', () => {
  // The script changed? Raise MAKE in mod/standin.js by one and put its mark here: the
  // stand-ins that run the script of before are then made anew.
  const marks = { 1: 'b94e79a785f9', 2: 'ee0dd6219305' };
  assert.equal(
    createHash('sha256').update(SCRIPT).digest('hex').slice(0, 12),
    marks[MAKE]
  );
  assert.equal(Number.isInteger(MAKE) && MAKE > 0, true);
});

test('every stand-in is started with the make of its script on its terminal', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  assert.equal(standIn(p).labels[MADE], String(MAKE));
});

test('a stand-in of an older make (none on its terminal: the script of before) is ended and made anew when its pane next attaches: one layout write, once', async () => {
  const old = absent('far', 3, 'slot-3', { said: 'idle', make: null });
  const p = starts(old, 'slot-3', { machine: 'far' });
  p.view.status = 'working';
  await world.advance(20000);
  assert.deepEqual(kills(), [old.terminal.address]);
  assert.equal(old.terminal.state, 'gone');
  assert.equal(standIns(p).length, 1);
  assert.equal(standIn(p).labels[MADE], String(MAKE));
  assert.equal(standIn(p).labels[SLOT], 'slot-3');
  assert.equal(runs().length, 1);
  assert.equal(layoutWrites(), 1);
  assert.ok(blockOf(p, standIn(p)));
  assert.equal(world.children(p.tab).length, 2, 'the old block went with it');
  assert.equal(p.agent.address, standIn(p).address);
  assert.equal(p.agent.speaks, true);
  assert.equal(lastState(standIn(p)), 's state=working:app=claude-code');
  assert.equal(p.agent.error, null);
  // And that was all.
  const calls = world.log.length;
  await world.advance(600000);
  assert.equal(world.log.length, calls);
});

test('a stand-in of this make is kept: nothing is ended, started or written', async () => {
  const same = absent(null, 3, 'slot-3', { said: 'idle' });
  const p = starts(same, 'slot-3');
  await world.advance(20000);
  assert.deepEqual(kills(), []);
  assert.equal(runs().length, 0);
  assert.equal(layoutWrites(), 0);
  assert.equal(p.agent.address, same.terminal.address);
  assert.equal(p.agent.speaks, true);
});

test('a stand-in of a newer make (a newer build looks after the same pane from another app) is kept', async () => {
  const newer = absent(null, 3, 'slot-3', { said: 'idle', make: MAKE + 1 });
  const p = starts(newer, 'slot-3');
  await world.advance(20000);
  assert.deepEqual(kills(), []);
  assert.equal(runs().length, 0);
  assert.equal(p.agent.address, newer.terminal.address);
});

test('a second look does not replace again: a make that cannot be read costs one stand-in, not one at every look', async () => {
  const old = absent(null, 3, 'slot-3', { said: 'idle', make: 'x' });
  // The core keeps no such label on what is started now, either.
  world.onRun = terminal => {
    delete terminal.labels[MADE];
  };
  const p = starts(old, 'slot-3');
  await world.advance(20000);
  assert.deepEqual(kills(), [old.terminal.address]);
  assert.equal(runs().length, 1);
  const made = standIn(p);
  assert.equal(made.labels[MADE], undefined);
  // Its block is taken out (another screen's older document): the pane attaches again.
  for (let n = 0; n < 3; n += 1) {
    takeOut(p, blockOf(p, standIn(p)));
    await world.advance(400000);
  }
  assert.deepEqual(kills(), [old.terminal.address]);
  assert.equal(runs().length, 1);
  assert.equal(standIn(p), made);
  assert.equal(p.agent.address, made.address);
  assert.equal(layoutWrites(), 4, 'its block was put back, no more');
});

test('where no new one could be made now (a tab this code does not write to), the old one stays and is told', async () => {
  const old = absent(null, 3, 'slot-3', { said: 'idle', make: null });
  // A node of a make this code does not know: no block is written into such a tab.
  world.children(old.tab).push({ type: 'stack', id: 'x1', children: [] });
  world.changed(world.machine(null), true);
  const p = starts(old, 'slot-3');
  p.view.status = 'working';
  await world.advance(20000);
  assert.deepEqual(kills(), []);
  assert.equal(runs().length, 0);
  assert.equal(p.agent.address, old.terminal.address);
  assert.equal(lastState(old.terminal), 's state=working:app=claude-code');
});

test('a stand-in the app does not list yet, found by its block in the tab: one of an older make is made anew all the same, one of this make is taken', async () => {
  const old = absent(null, 3, 'slot-3', { said: 'idle', make: null });
  const same = absent(null, 4, 'slot-4', { said: 'idle' });
  old.terminal.listed = false;
  same.terminal.listed = false;
  const a = starts(old, 'slot-3');
  const b = starts(same, 'slot-4');
  await world.advance(30000);
  assert.equal(world.count('hc get'), 2, 'each asked of the core');
  assert.deepEqual(kills(), [old.terminal.address]);
  assert.equal(standIn(a).labels[MADE], String(MAKE));
  assert.equal(a.agent.address, standIn(a).address);
  assert.equal(b.agent.address, same.terminal.address);
  assert.equal(runs().length, 1);
  assert.equal(layoutWrites(), 1);
});

test('panes that start at the same moment (panes with props, after an install), each with a stand-in of an older make: replaced one after the other, not all at once', async () => {
  const when = [];
  world.onRun = () => when.push(world.now);
  const panes = [3, 4, 5].map(n =>
    starts(
      absent(null, n, `slot-${n}`, { said: 'idle', make: null }),
      `slot-${n}`
    )
  );
  await world.advance(60000);
  assert.equal(kills().length, 3);
  assert.equal(when.length, 3);
  assert.equal(
    when.slice(1).every((at, i) => at - when[i] >= 5000),
    true,
    `started at ${when.map(at => at - when[0])}`
  );
  assert.equal(layoutWrites(), 3);
  for (const p of panes) {
    assert.equal(standIns(p).length, 1);
    assert.equal(standIn(p).labels[MADE], String(MAKE));
    assert.equal(p.agent.speaks, true);
  }
});

// 5A5
test("a listed stand-in that carries another conversation's name is ended and made anew for this pane's, once", async () => {
  const other = absent(null, 3, 'slot-old', { said: 'idle' });
  const p = starts(other, 'slot-3');
  await world.advance(20000);
  assert.deepEqual(kills(), [other.terminal.address]);
  assert.equal(standIns(p).length, 1);
  assert.equal(standIn(p).labels[SLOT], 'slot-3');
  assert.equal(layoutWrites(), 1);
  assert.equal(p.agent.speaks, true);
  const calls = world.log.length;
  await world.advance(600000);
  assert.equal(world.log.length, calls);
});

test('a stand-in with no conversation on its terminal is made anew; one that carries this conversation is kept', async () => {
  const bare = absent(null, 3, 'slot-3', { said: 'idle' });
  delete bare.terminal.labels[SLOT];
  const kept = absent(null, 4, 'slot-4', { said: 'idle' });
  const a = starts(bare, 'slot-3');
  const b = starts(kept, 'slot-4');
  await world.advance(20000);
  assert.deepEqual(kills(), [bare.terminal.address]);
  assert.equal(standIn(a).labels[SLOT], 'slot-3');
  assert.equal(b.agent.address, kept.terminal.address);
});

test('a pane that has no conversation name yet replaces nothing for its name', async () => {
  const there = absent(null, 3, 'slot-3', { said: 'idle' });
  const p = starts(there, '');
  await world.advance(20000);
  assert.deepEqual(kills(), []);
  assert.equal(p.agent.address, there.terminal.address);
});

test('two copies that know one pane by different conversations (two apps): each replaces what it finds once at most, then both keep what is there', async () => {
  const first = absent(null, 3, 'slot-a', { said: 'idle' });
  const a = starts(first, 'slot-a');
  await world.advance(20000);
  assert.deepEqual(kills(), []);
  const b = starts(first, 'slot-b');
  await world.advance(600000);
  // (Whichever looks first after one was ended makes the next: one or two, never more.)
  assert.equal(kills().length >= 1 && kills().length <= 2, true, `${kills()}`);
  assert.equal(runs().length <= 2, true);
  assert.equal(standIns(first).length, 1);
  assert.equal(a.agent.address, standIn(first).address);
  assert.equal(b.agent.address, standIn(first).address);
  const calls = world.log.filter(e => e.what !== 'feed').length;
  await world.advance(1200000);
  assert.equal(world.log.filter(e => e.what !== 'feed').length, calls);
});

test('…and where the second copy comes while the first is away (its app was closed), three looks later all is as still', async () => {
  const first = absent(null, 3, 'slot-a', { said: 'idle' });
  // The app that knows the pane by another conversation runs alone for a while.
  const b = starts(first, 'slot-b');
  await world.advance(60000);
  assert.deepEqual(kills(), [first.terminal.address]);
  assert.equal(standIn(first).labels[SLOT], 'slot-b');
  // The first app starts: its pane finds the other's, and replaces it once.
  const a = starts(first, 'slot-a');
  await world.advance(600000);
  assert.equal(kills().length, 2);
  assert.equal(standIns(first).length, 1);
  assert.equal(a.agent.address, standIn(first).address);
  assert.equal(b.agent.address, standIn(first).address);
  const writes = layoutWrites();
  await world.advance(1200000);
  assert.equal(kills().length, 2);
  assert.equal(layoutWrites(), writes);
});

test("two stand-ins listed for the pane, and the oldest, which stays, is another conversation's: it is made anew too", async () => {
  const p = pane(null, 1);
  await world.advance(70000);
  const own = standIn(p);
  // Another screen made one for this pane before, for another conversation, with its
  // block in the tab, and this app lists it only now.
  world.children(p.tab).push({
    type: 'block',
    id: `p${'9'.repeat(32)}`,
    content: { terminal: 't90' },
    size: { px: 0 },
    max: 0,
  });
  world.changed(world.machine(null), true);
  world.terms.set('t90', {
    address: 't90',
    machine: null,
    state: 'live',
    labels: {
      [LABEL]: own.labels[LABEL],
      [SLOT]: 'slot-old',
      [MADE]: String(MAKE),
    },
    created_ms: own.created_ms - 5000,
    heard: [],
    fifo: true,
  });
  await world.advance(120000);
  assert.deepEqual(kills().sort(), [own.address, 't90'].sort());
  assert.equal(standIns(p).length, 1);
  assert.equal(standIn(p).labels[SLOT], 'slot-1');
  assert.equal(p.agent.address, standIn(p).address);
  assert.equal(p.agent.speaks, true);
  assert.equal(world.children(p.tab).length, 2);
});

// 5A4
test('whether a pane was given a slot of its own is what its copy was made with, not what the app says of props when the pane starts', async () => {
  // Made with a slot of its own; by the time it starts (its kept files were read
  // first) the app's word on props is another copy's.
  world.paneProps = { slot: 'mine' };
  const at = world.open(null, 1, { props: { slot: 'mine' } });
  const view = world.view({ tab: 'none', slot: 'mine' });
  world.paneProps = {};
  const agent = new Agent(view, world.cx());
  world.agents.push(agent);
  assert.equal(agent.ownSlot, true);
  await world.advance(5000);
  assert.equal(
    agent.paneId,
    at.pane,
    'found by its slot, in no tab of its own'
  );
  // And the other way round: a pane known by its tab stays one.
  const p = world.open(null, 2);
  const plain = world.view({ tab: p.tab, slot: 'slot-2' });
  world.paneProps = { slot: 'another' };
  const second = new Agent(plain, world.cx());
  assert.equal(second.ownSlot, false);
});
