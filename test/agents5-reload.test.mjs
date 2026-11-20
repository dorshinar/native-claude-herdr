// After the mod is loaded anew (an install: every copy is made again, and only the one
// in the tab being shown is drawn and starts), and wherever else a pane has no copy that
// looks after its stand-in: who stands for it (4A9). Against the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  SLOT,
  absent,
  blockOf,
  layoutWrites,
  native,
  pane,
  standIn,
  standIns,
  told,
} from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');

const unshown = (machine, n, props = {}, blocks = [native(n, props)]) => ({
  ...world.open(machine, n, { blocks }),
  machine,
});
const daemon = (state, more = {}) => ({
  alive: true,
  meta: { state, pending: [], ...more },
});
const runs = () => world.log.filter(e => e.what === 'hc run');
const lastState = terminal =>
  terminal.heard.findLast(line => line.startsWith('s '));
// A pane known by its tab: what it goes by there, as the pane told it when it began.
const known = (p, slot, machine = p.machine) =>
  told(p.tab, { slot, cwd: `/w/${slot}`, machine });
// A copy of the mod goes away while its pane stays (the app made the copy anew: the new
// one starts when its tab is next shown).
const copyEnds = async p => {
  world.agents.splice(world.agents.indexOf(p.agent), 1);
  void p.agent.close(p.cx);
  await world.advance(300, 50);
};

beforeEach(() => {
  forgetAll();
  world.reset();
  world.machine('far');
});

test('the mod loaded anew, three panes without props in spaces of another machine: the one shown runs; one asleep and one with a live daemon are not shown: all three are agents within the minute', async () => {
  const a = pane('far', 1);
  const asleep = unshown('far', 2, {});
  const live = unshown('far', 3, {});
  known(asleep, 'slot-2');
  known(live, 'slot-3');
  world.daemons.set('far|slot-3', daemon('idle', { title: 'three' }));
  await world.advance(60000);
  assert.equal(a.agent.speaks, true);
  for (const [p, slot] of [
    [asleep, 'slot-2'],
    [live, 'slot-3'],
  ]) {
    assert.equal(standIns(p).length, 1);
    assert.equal(standIn(p).labels[SLOT], slot);
    assert.ok(blockOf(p, standIn(p)));
    assert.equal(lastState(standIn(p)), 's state=idle:app=claude-code');
  }
  assert.equal(layoutWrites(), 3);
  // And that is all there is to do.
  const calls = world.log.length;
  await world.advance(600000);
  assert.equal(world.log.length, calls);
});

test('a pane whose copy runs and never gets to look (its log is not read) is stood for by another after a while; when it gets going it takes that stand-in', async () => {
  const a = pane('far', 1);
  // It connected to its conversation, and that is as far as it got.
  const c = pane('far', 3);
  c.view.session.snapshotAt = undefined;
  known(c, 'slot-3');
  world.daemons.set('far|slot-3', daemon('running', { title: 'three' }));
  await world.advance(30000);
  assert.equal(standIns(c).length, 0, 'it is given its while');
  await world.advance(90000);
  assert.equal(a.agent.speaks, true);
  assert.equal(standIns(c).length, 1);
  assert.equal(standIn(c).labels[SLOT], 'slot-3');
  assert.ok(blockOf(c, standIn(c)));
  assert.equal(lastState(standIn(c)), 's state=working:app=claude-code');
  // Its conversation comes to rest: the stand-in hears it from the daemon, through the
  // pane that runs.
  world.daemons.set('far|slot-3', daemon('idle', { title: 'three' }));
  await world.advance(120000);
  assert.equal(lastState(standIn(c)), 's state=idle:app=claude-code');
  // The copy reads its log at last: the stand-in is its own from here on, and no
  // second one is started or placed.
  const [started, written] = [runs().length, layoutWrites()];
  c.view.session.snapshotAt = 1;
  c.view.status = 'blocked';
  await world.advance(20000);
  assert.equal(c.agent.address, standIn(c).address);
  assert.equal(c.agent.speaks, true);
  assert.equal(lastState(standIn(c)), 's state=blocked:app=claude-code');
  assert.deepEqual([runs().length, layoutWrites()], [started, written]);
  assert.equal(standIns(c).length, 1);
});

test('a copy that ran goes away while its pane stays: the pane is stood for like any that does not run', async () => {
  pane(null, 1);
  const c = pane(null, 3);
  c.view.session.snapshotAt = undefined;
  known(c, 'slot-3');
  // The pane that runs has looked at it meanwhile, and left it to its own copy.
  await world.advance(20000);
  assert.equal(runs().length, 1);
  await copyEnds(c);
  await world.advance(60000);
  assert.equal(standIns(c).length, 1);
  assert.ok(blockOf(c, standIn(c)));
});

test('two panes on one conversation: the one that runs speaks for itself alone, the other is spoken and stood for', async () => {
  // Opened with the same slot of their own.
  world.paneProps = { slot: 'both' };
  const props = { slot: 'both' };
  const a = pane(null, 1, { open: { props }, view: { slot: 'both' } });
  // One with a stand-in from before, which says "working"; one that never had any.
  const had = absent(null, 3, 'both', { said: 'working', props });
  const none = unshown(null, 4, props);
  world.daemons.set('|both', daemon('idle'));
  await world.advance(90000);
  assert.equal(a.agent.paneId, a.pane);
  assert.equal(lastState(had.terminal), 's state=idle:app=claude-code');
  assert.equal(standIns(none).length, 1);
  assert.ok(blockOf(none, standIn(none)));
  // Each pane has one, and each block is in its own tab.
  for (const p of [a, had, none]) {
    assert.equal(standIns(p).length, 1);
    assert.equal(world.children(p.tab).length, 2);
  }
});

test('a copy made a moment ago is left to make its own: nobody starts a second stand-in for its pane', async () => {
  pane(null, 1);
  await world.advance(3000);
  const c = pane(null, 3);
  c.view.session.snapshotAt = undefined;
  known(c, 'slot-3');
  // The pane that runs looks for panes without a stand-in every few seconds.
  await world.advance(20000);
  assert.equal(runs().length, 1);
  c.view.session.snapshotAt = 1;
  await world.advance(60000);
  assert.equal(runs().length, 2);
  assert.equal(standIns(c).length, 1);
  assert.equal(c.agent.address, standIn(c).address);
  assert.equal(world.children(c.tab).length, 2);
});

test("while another pane is making its stand-in, a pane's own copy starts none: one stand-in, one block", async () => {
  pane(null, 1);
  const c = pane(null, 3);
  c.view.session.snapshotAt = undefined;
  known(c, 'slot-3');
  await world.advance(58000);
  assert.equal(runs().length, 1, "the other pane's own");
  const release = world.hold('hc run');
  await world.advance(30000);
  assert.equal(runs().length, 2, 'the one for this pane is being started');
  // Now of all moments its log is read.
  c.view.session.snapshotAt = 1;
  await world.advance(10000);
  assert.equal(runs().length, 2, 'it waits for the one being made');
  release();
  await world.advance(30000);
  assert.equal(runs().length, 2);
  assert.equal(standIns(c).length, 1);
  assert.equal(c.agent.address, standIn(c).address);
  assert.equal(world.children(c.tab).length, 2);
  assert.equal(c.agent.speaks, true);
});

// What was behind 4A9 on the person's window. The app gives each copy of a mod its own
// view of the mod's storage, as the storage was when the copy was made (seen with a
// probe mod, 0.1.16): what a pane opened later wrote down there is not in it, so the
// pane that runs could not know that pane's conversation, and left it for good.
test('a pane known by its tab that wrote down what it goes by after the pane that runs was made: read from what it told every copy', async () => {
  // It ran once (and so told what it goes by, as it began), and its copy is gone since:
  // the mod was loaded anew, and its tab is not the one shown.
  const c = pane('far', 3);
  c.view.session.snapshotAt = undefined;
  known(c, 'slot-3');
  await copyEnds(c);
  world.daemons.set('far|slot-3', daemon('idle', { title: 'three' }));
  // (The storage as this copy has it holds nothing of that tab: none is there.)
  const a = pane('far', 1);
  await world.advance(60000);
  assert.equal(a.agent.speaks, true);
  assert.equal(standIns(c).length, 1);
  assert.equal(standIn(c).labels[SLOT], 'slot-3');
  assert.ok(blockOf(c, standIn(c)));
  assert.deepEqual(
    world.log.filter(e => e.what === 'status').map(e => `${e.machine} ${e.slot}`),
    ['far slot-3']
  );
});

// What a tab's pane goes by is told in one place, by the pane as it begins (main.js
// `identity`: test/small10-record.test.mjs has what it tells, and when). The pane's
// Agent told it a second time once the pane had started.
test('an Agent tells nothing of a tab: not for a pane with a slot of its own, not for one known by its tab', async () => {
  const { shared } = await import('./stubs/core.mjs');
  world.paneProps = { slot: 'mine' };
  pane(null, 1, { open: { props: { slot: 'mine' } }, view: { slot: 'mine' } });
  world.paneProps = {};
  pane(null, 2, { view: { tab: 'none' } });
  pane('far', 3);
  await world.advance(5000);
  assert.equal(shared('my-claude.tabs'), null);
  // And what the pane told stays as it was told, whatever its Agent's view says.
  const p = pane('far', 4, { view: { cwd: '/elsewhere' } });
  known(p, 'slot-4');
  const before = shared('my-claude.tabs');
  pane('far', 4, { view: { cwd: '/elsewhere' } });
  await world.advance(5000);
  assert.equal(shared('my-claude.tabs'), before);
});

test("a pane known by its tab, in a space of another machine: its stand-in is spoken for by the daemon on that machine, where its Claude runs", async () => {
  // Opened without props: its conversation is on the machine of its space.
  const c = absent('far', 3, 'slot-3', { said: 'working', props: {} });
  world.daemons.set('far|slot-3', daemon('running'));
  pane(null, 1);
  await world.advance(130000);
  assert.deepEqual(
    [...new Set(world.log.filter(e => e.what === 'status').map(e => `${e.machine} ${e.slot}`))],
    ['far slot-3']
  );
  assert.equal(lastState(c.terminal), 's state=working:app=claude-code');
  world.daemons.set('far|slot-3', daemon('requires_action', { pending: ['r'] }));
  await world.advance(60000);
  // (A daemon that waits, waits at a card: "permission" where no terminal of its own names one.)
  assert.equal(lastState(c.terminal), 's state=blocked:app=claude-code:kind=permission');
});
