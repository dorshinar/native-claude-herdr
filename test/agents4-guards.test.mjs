// The Agent class against the fake core and app (stubs/core.mjs): one test for each line
// of mod/agent.js that could be broken with every other test still green (its rows in
// tools/reviews/mutations-pass3.tsv, 3Y2), and 3X6. Each was seen to fail with its line
// broken.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  SWITCH,
  bare,
  blockOf,
  layoutWrites,
  native,
  pane,
  readable,
  shell,
  standIn,
  standIns,
  takeOut,
  unreadable,
} from './stubs/agents.mjs';
import { ids, setShared, shared, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const { agentSwitch } = await import('../mod/agentswitch.js');
const { LABEL, MADE, MAKE } = await import('../mod/standin.js');

beforeEach(() => {
  forgetAll();
  world.reset();
  world.machine('far');
});

// The watch after a write.

// 3X6 (G06)
test('a layout the app cannot read, and the block already out of it: nothing is written, least of all a document of nothing', async () => {
  const p = pane('far', 1);
  await world.advance(1000);
  assert.equal(layoutWrites(), 1);
  // The block goes out by another hand, and the app can no longer read that machine.
  takeOut(p, blockOf(p, standIn(p)));
  unreadable('far');
  const before = structuredClone(world.machine('far').doc.value);
  await world.advance(30000);
  assert.equal(world.machine('far').layout, 'unavailable');
  assert.equal(layoutWrites(), 1, 'no write was even tried');
  assert.deepEqual(world.machine('far').doc.value, before);
  assert.equal(shared(SWITCH), null);
});

test('the fake core takes no layout that is not a list of spaces', () => {
  const m = world.machine(null);
  const before = structuredClone(m.doc);
  for (const value of [null, {}, { spaces: 'no' }]) {
    const reply = world.rpc({
      method: 'doc.set',
      params: { name: 'herdr-app', value, version: m.doc.version },
    });
    assert.equal(reply.error.data.kind, 'invalid');
  }
  assert.deepEqual(m.doc, before);
  assert.equal(
    world.count('doc.set', e => e.refused),
    3
  );
});

// G05
test('with the block out, a layout the app is still reading says nothing yet: the switch waits for one it has read', async () => {
  const p = pane('far', 1);
  await world.advance(1000);
  // Someone else's doing, right after the pane's write.
  unreadable('far');
  await world.advance(15000);
  assert.equal(world.children(p.tab).length, 1, 'the block was taken out');
  // The app tries again: neither read nor given up.
  world.machine('far').layout = 'loading';
  await world.advance(3000);
  assert.equal(shared(SWITCH), null);
  world.machine('far').layout = 'unavailable';
  await world.advance(60000);
  assert.equal(shared(SWITCH), null);
  assert.ok(standIn(p), 'and the stand-in waits for a layout the app reads');
});

// G07
test('a layout the app reads again while the pane was asking its machine: the block stays in', async () => {
  const p = pane('far', 1);
  await world.advance(1000);
  unreadable('far');
  // Unreadable for so long that the machine's next answer would be the last one needed.
  await world.advance(11000);
  const release = world.hold('doc.get');
  await world.advance(3000);
  assert.equal(p.agent.busy, true, 'the machine is being asked');
  // Whoever broke the layout put it right meanwhile: the app reads it.
  readable('far');
  await world.advance(2000);
  assert.equal(world.machine('far').layout, 'ready');
  release();
  await world.advance(30000);
  assert.equal(layoutWrites(), 1);
  assert.ok(blockOf(p, standIn(p)));
  assert.equal(shared(SWITCH), null);
  assert.equal(p.agent.speaks, true);
});

// G08
test('the count of an unreadable layout starts anew once the app was reading it in between', async () => {
  const p = pane('far', 1);
  await world.advance(1000);
  unreadable('far');
  await world.advance(9000);
  // Eight seconds unreadable. Then the app is at it again, for two.
  world.machine('far').layout = 'loading';
  await world.advance(2000);
  // Unreadable once more, for five seconds: on their own no proof of anything.
  world.machine('far').layout = 'unavailable';
  await world.advance(5000);
  readable('far');
  await world.advance(30000);
  assert.equal(layoutWrites(), 1);
  assert.ok(blockOf(p, standIn(p)));
  assert.equal(shared(SWITCH), null);
  assert.equal(p.agent.speaks, true);
});

// The switch.

// G11
test('a switch that an app of another version turned off does not hold under this one', async () => {
  setShared(SWITCH, {
    off: true,
    app: '0.0.0-before',
    why: 'the app could not read a layout with a stand-in block in it',
    at: world.now,
  });
  const p = pane(null, 1);
  await world.advance(3000);
  assert.equal(agentSwitch(), null);
  assert.equal(p.agent.wanted, true);
  assert.ok(standIn(p));
  assert.equal(p.agent.speaks, true);
});

// G15
test('a pane taken out of the agents by its props ends its stand-in once, also one that could not be ended', async () => {
  const p = pane('far', 1);
  await world.advance(3000);
  assert.ok(standIn(p));
  // Its machine is away: whatever is asked, the stand-in stays in the app's list.
  world.away('far', true);
  p.view.p.agent = false;
  await world.advance(30000);
  assert.equal(world.count('hc kill'), 1);
  assert.equal(p.agent.speaks, false);
});

// Who speaks for the pane.

// G13
test('a pane whose stand-in did not take its lines rings for itself until it does', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  assert.equal(p.agent.speaks, true);
  world.feedFails = true;
  p.view.status = 'working';
  await world.advance(1000);
  assert.match(p.agent.error, /did not take its lines \(1\)/);
  assert.equal(p.agent.speaks, false);
  world.feedFails = false;
  await world.advance(10000);
  assert.equal(p.agent.speaks, true);
  assert.ok(standIn(p).heard.includes('s state=working:app=claude-code'));
});

// G55
test('while a stand-in that hears nothing is being ended, the pane rings for itself', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  const deaf = standIn(p);
  deaf.fifo = false;
  const release = world.hold('hc kill');
  p.view.status = 'working';
  await world.advance(1000);
  assert.equal(world.count('hc kill'), 1, 'its end is under way');
  assert.equal(p.agent.speaks, false);
  release();
  await world.advance(60000);
  assert.equal(deaf.state, 'gone');
  assert.equal(p.agent.speaks, true);
  assert.ok(standIn(p).heard.includes('s state=working:app=claude-code'));
});

// G50
test('told as working, a zoomed pane goes on being told as it is, watched or not', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  const terminal = standIn(p);
  const said = () => terminal.heard.findLast(line => line.startsWith('s '));
  world.zoomed = p.pane;
  // The turn starts while nobody looks (16A1: by the app's word, another tab shown,
  // not by a pane without a frame): told.
  world.shown = 'another tab';
  p.view.status = 'working';
  await world.advance(1000);
  assert.equal(said(), 's state=working:app=claude-code');
  // The person comes back to the zoomed pane mid-turn: for Herdr nothing ends.
  world.shown = null;
  const feeds = world.count('feed');
  await world.advance(3000);
  assert.equal(said(), 's state=working:app=claude-code');
  assert.equal(world.count('feed'), feeds);
  // And a question that comes then is told as one.
  p.view.status = 'blocked';
  await world.advance(1000);
  assert.equal(said(), 's state=blocked:app=claude-code');
});

// A pane that closes while its attach is out. The tab of the first two has a shell
// beside the native pane: a terminal of the tab that might be a stand-in the app's
// list does not have yet, so it is asked of the core.
const withShell = n => ({
  open: { blocks: [native(n), shell(90 + n, `t9${n}`)] },
});

// G21
test('a pane closed while its place is being read asks the core nothing more', async () => {
  const p = pane(null, 1, withShell(1));
  const release = world.hold('doc.get');
  await world.advance(1000);
  assert.equal(p.agent.busy, true);
  // The app quits: the pane is in the document as before.
  const closing = p.agent.close(p.cx);
  await world.advance(300, 50);
  release();
  await closing;
  await world.advance(5000);
  assert.deepEqual(
    world.log.map(e => e.what),
    ['doc.get']
  );
});

// G22
test('a pane closed while its stand-in is looked for reads nothing more', async () => {
  const p = pane(null, 1, withShell(1));
  const release = world.hold('hc get');
  await world.advance(1000);
  assert.equal(world.count('hc get'), 1);
  const closing = p.agent.close(p.cx);
  await world.advance(300, 50);
  release();
  await closing;
  await world.advance(5000);
  assert.deepEqual(
    world.log.map(e => e.what),
    ['doc.get', 'hc get']
  );
});

// G25, G28
test('the app quits while a stand-in is being started: the stand-in stays, for the next run', async () => {
  const p = pane(null, 1);
  const release = world.hold('hc run');
  await world.advance(1000);
  assert.equal(world.count('hc run'), 1);
  // Every pane is told to close, and every pane is still in the app's list.
  const quitting = p.agent.close(p.cx);
  await world.advance(300, 50);
  release();
  await quitting;
  await world.advance(5000);
  assert.equal(world.count('hc kill'), 0);
  assert.equal(standIns(p).length, 1);
  assert.equal(layoutWrites(), 0, 'and a pane that closed writes no block');
});

// G26
test('a pane that closed tells its stand-in nothing more', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  const quitting = p.agent.close(p.cx);
  await world.advance(300, 50);
  await quitting;
  const asked = world.log.length;
  p.view.status = 'working';
  await world.advance(5000);
  assert.equal(world.log.length, asked);
  assert.equal(
    standIn(p).heard.findLast(line => line.startsWith('s ')),
    's state=idle:app=claude-code'
  );
});

// A stand-in that carries its pane's id, found by a pane that has no conversation's name
// to go by: attach finds it by the pane, close() does not by the name. (One that carries
// no conversation's name while its pane has one is made anew, see agents6-make.)
const older = (p, address) => {
  p.view.slot = '';
  world.terms.set(address, {
    address,
    machine: null,
    state: 'live',
    labels: { [LABEL]: bare(p.pane), [MADE]: String(MAKE) },
    created_ms: 1,
    heard: [],
    fifo: true,
  });
};
// The person closes a pane: it leaves the app's list at once, the document a moment later.
const unlist = p => {
  const tab = world
    .machine(p.machine)
    .model.spaces[0].tabs.find(t => t.id === bare(p.tab));
  tab.root.children = tab.root.children.filter(b => b.id !== bare(p.pane));
};

// G24
test('a pane closed while the block of a stand-in it found is being written ends that stand-in', async () => {
  const p = pane(null, 1);
  older(p, 't30');
  const write = world.hold('doc.set');
  await world.advance(1000);
  assert.equal(world.count('hc run'), 0, 'it took the one that was there');
  unlist(p);
  const closing = p.agent.close(p.cx);
  await world.advance(300, 50);
  write();
  await closing;
  await world.advance(5000);
  assert.equal(layoutWrites(), 1, 'the write went through');
  assert.equal(world.terms.get('t30').state, 'gone');
  assert.equal(
    world.children(p.tab).length,
    1,
    'and the app took its block out'
  );
});

// G31
test('and when that write fails, the stand-in ends all the same', async () => {
  const p = pane(null, 1);
  older(p, 't30');
  const write = world.hold('doc.set');
  await world.advance(1000);
  unlist(p);
  const closing = p.agent.close(p.cx);
  await world.advance(300, 50);
  world.before = method => {
    if (method === 'doc.set') throw new Error('the core is busy');
  };
  write();
  await closing;
  await world.advance(5000);
  assert.equal(
    world.count('doc.set', e => e.failed),
    1
  );
  assert.equal(world.terms.get('t30').state, 'gone');
});

// The order of a tab's panes.

// G33b. (It was "no reason to read the layout": the list showed nothing of this
// pane's that moved. Every order of the tab that a copy has not looked into is
// looked into by the document now, once and once more two seconds later: what the
// list shows was a guess at what the document says, agent.js "the layout".)
test("another pane's stand-in beyond the block: the new order is looked into twice, and nothing is written or ended", async () => {
  const p = pane(null, 1, { open: { blocks: [shell(41, 't41'), native(1)] } });
  // Another native pane, in a tab not shown: its stand-in's block was put into this tab.
  world.open(null, 7);
  await world.advance(5000);
  const reads = world.count('doc.get');
  world.terms.set('t77', {
    address: 't77',
    machine: null,
    state: 'live',
    labels: { [LABEL]: ids.pane(7) },
    heard: [],
  });
  world.children(p.tab).push({
    type: 'block',
    id: ids.pane(70),
    content: { terminal: 't77' },
    size: { px: 0 },
    max: 0,
  });
  world.changed(world.machine(null), true);
  await world.advance(600000);
  assert.equal(world.terms.get('t77').state, 'live');
  assert.equal(world.count('doc.get'), reads + 2);
  assert.equal(layoutWrites(), 1);
});
