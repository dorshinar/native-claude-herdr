// tools/test.sh node test/agents24-keys.test.mjs
// 13A2: since 12A1 a copy that holds a stand-in answers for a focused terminal by the
// address it holds alone (the labels were the list of every machine's terminals, read
// at every frame). Lost with that: a stand-in of its pane that is not the one it
// holds. The one it holds ended and another was made for the pane (another screen's
// app on the same core), while the copy may not look (its log is read anew: never
// handed on in 400 s; a failure put its next look off: after 300 s); or a second,
// younger one that the next sweep ends (within 20 s). The labels are asked again for
// such a terminal, of the app's list, once for all the panes there are: until the list
// has the terminal once a second at most, and never again once it has (a terminal's
// labels are its own for its life), for as long as it is asked about. On the fake core.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { native, shell, shown, standIn } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { MAKE } = await import('../mod/standin.js');

// How often the app's list of terminals was read (the mod's `terminals()`; the fake
// core's own reads, and this file's, name a machine).
let reads = 0;
beforeEach(() => {
  forgetAll();
  world.reset();
  reads = 0;
  const live = world.live.bind(world);
  world.live = (...of) => {
    if (!of.length) reads += 1;
    return live(...of);
  };
});
afterEach(() => {
  delete world.live;
});

const SLOT = 'one';
function copyOf(tab, slot = SLOT) {
  world.paneProps = { slot };
  const view = world.view({ tab, slot });
  world.paneProps = {};
  const cx = world.cx();
  const agent = new Agent(view, cx);
  world.agents.push(agent);
  return { view, agent, cx };
}
const focuses = () =>
  world.ran.filter(([name]) => name === 'pane.focus').map(([, to]) => to.pane);
// A frame of each copy; answers how often the list was read for them.
function frames(copies) {
  const before = reads;
  for (const copy of copies) copy.agent.keys.frame(copy.cx);
  return reads - before;
}
// A stand-in for a pane made by someone else (another screen's app), with its block.
function another(at, n, address, slot = SLOT) {
  world.terms.set(address, {
    address,
    machine: null,
    state: 'live',
    labels: {
      'my-claude.agent': at.pane,
      'my-claude.slot': slot,
      'my-claude.make': String(MAKE),
    },
    created_ms: world.now,
    heard: ['s state=idle:app=claude-code'],
    fifo: true,
  });
  world.children(at.tab).push({
    type: 'block',
    id: ids.pane(n),
    content: { terminal: address },
    size: { px: 0 },
    max: 0,
  });
  world.changed(world.machine(null), true);
  return { pane: ids.pane(n), terminal: address };
}
// One pane of the conversation, its copy with its stand-in.
async function one(named) {
  const at = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const copy = copyOf(at.tab);
  await world.advance(90000);
  if (named) copy.view.keyboard = { paneId: at.pane };
  assert.equal(copy.agent.address, standIn(at).address);
  return { at, copy };
}

for (const named of [true, false])
  for (const gate of [
    'none',
    'the log is read anew',
    'a failure put its next look off',
  ])
    test(`13A2: the stand-in a copy holds ended and another stands for its pane (${named ? 'the pane knows its name' : 'it knows no name'}; ${gate}): a jump to that agent goes into the pane at once`, async () => {
      const { at, copy } = await one(named);
      if (gate === 'the log is read anew') copy.view.session.snapshotAt = 0;
      if (gate === 'a failure put its next look off')
        copy.agent.retryAt = world.now + 300000;
      standIn(at).state = 'gone';
      const fresh = another(at, 901, 't77');
      world.focus = fresh;
      frames([copy]);
      await world.advance(200, 10);
      assert.deepEqual(focuses(), [at.pane]);
      assert.ok(copy.view.took > 0, 'into its box');
      // And what was typed under it meanwhile.
      assert.equal(copy.agent.keys.typed('t77 1 hello', copy.cx), true);
      assert.equal(copy.view.box, 'hello');
    });

test('13A2: a second, younger stand-in of the pane (the next sweep ends it) is answered for meanwhile, by the copy that knows its name and holds the older one', async () => {
  const { at, copy } = await one(true);
  const younger = another(at, 901, 't77');
  world.focus = younger;
  frames([copy]);
  await world.advance(200, 10);
  assert.deepEqual(focuses(), [at.pane]);
  assert.ok(copy.view.took > 0);
  await world.advance(30000);
  assert.equal(world.terms.get('t77').state, 'gone', 'the oldest stays');
  assert.equal(copy.agent.address, standIn(at).address);
});

test('13A2: no list is read at a frame: a shell has the focus, and three panes are drawn sixty times a second for ten seconds: read once in all, when the focus came', async () => {
  const tab = world.open(null, 1, {
    blocks: [native(1, { slot: SLOT }), shell(50, 't50')],
  });
  const here = copyOf(tab.tab);
  const others = [2, 3].map(n => {
    const at = world.open(null, n, {
      blocks: [native(n, { slot: `other-${n}` })],
    });
    return copyOf(at.tab, `other-${n}`);
  });
  await world.advance(90000);
  here.view.keyboard = { paneId: tab.pane };
  world.focus = { pane: ids.pane(50), terminal: 't50' };
  let read = 0;
  for (let frame = 0; frame < 600; frame += 1) {
    read += frames([here, ...others]);
    await world.advance(16, 16);
  }
  assert.equal(read, 1);
  assert.deepEqual(focuses(), []);
  // Its own stand-in in front: by the address it holds, no list at all.
  world.focus = shown(tab);
  assert.equal(frames([here]), 0);
});

test('13A2: a terminal the list does not have (yet) is asked about once a second at most, for all the panes together; once it is listed, never again', async () => {
  const { at, copy } = await one(true);
  const beside = copyOf(
    world.open(null, 2, { blocks: [native(2, { slot: 'two' })] }).tab,
    'two'
  );
  await world.advance(30000);
  copy.view.session.snapshotAt = 0;
  standIn(at).state = 'gone';
  const fresh = another(at, 901, 't77');
  world.terms.get('t77').listed = false;
  world.focus = fresh;
  let read = 0;
  for (let frame = 0; frame < 50; frame += 1) {
    read += frames([copy, beside]);
    await world.advance(100, 100);
  }
  assert.ok(read >= 4 && read <= 6, `${read} reads in five seconds`);
  assert.deepEqual(focuses(), [], 'not known for a stand-in yet');
  world.terms.get('t77').listed = true;
  await world.advance(1000);
  read = frames([copy, beside]);
  await world.advance(200, 10);
  assert.equal(read, 1);
  assert.deepEqual(focuses(), [at.pane], 'handed on within the second');
  assert.ok(copy.view.took > 0);
  assert.equal(beside.view.took, 0);
  world.focus = fresh;
  read = 0;
  for (let frame = 0; frame < 50; frame += 1) {
    read += frames([copy, beside]);
    await world.advance(100, 100);
  }
  assert.equal(read, 0);
});

test('13A2: the answer is the terminal’s, not the moment’s: the focus moves to another terminal and that one is asked about; the copy closed answers nothing', async () => {
  const { at, copy } = await one(false);
  copy.view.session.snapshotAt = 0;
  standIn(at).state = 'gone';
  const fresh = another(at, 901, 't77');
  world.children(at.tab).push(shell(50, 't50'));
  world.changed(world.machine(null), true);
  world.focus = { pane: ids.pane(50), terminal: 't50' };
  frames([copy]);
  await world.advance(200, 10);
  assert.deepEqual(focuses(), [], 'a shell stands for no pane');
  world.focus = fresh;
  frames([copy]);
  await world.advance(200, 10);
  assert.deepEqual(focuses(), [at.pane]);
  const took = copy.view.took;
  world.closePane(at.pane);
  world.agents.splice(world.agents.indexOf(copy.agent), 1);
  void copy.agent.close(copy.cx);
  world.focus = fresh;
  frames([copy]);
  await world.advance(200, 10);
  assert.deepEqual(focuses(), [at.pane]);
  assert.equal(copy.view.took, took);
});

test('13A2: what the list said of a terminal is kept while it is asked about, and no longer: an address nobody asked about for a while is asked anew', async () => {
  const { at, copy } = await one(false);
  copy.view.session.snapshotAt = 0;
  world.children(at.tab).push(shell(50, 't50'));
  world.changed(world.machine(null), true);
  world.focus = { pane: ids.pane(50), terminal: 't50' };
  assert.equal(frames([copy]), 1);
  // The focus is elsewhere for a while, and the address is a stand-in's when it is
  // back (herdr-core was not seen to give an address twice: should it ever).
  world.focus = { pane: at.pane, terminal: null };
  await world.advance(10000);
  standIn(at).state = 'gone';
  world.terms.delete('t50');
  const kids = world.children(at.tab);
  kids.splice(
    kids.findIndex(b => b.content.terminal === 't50'),
    1
  );
  const again = another(at, 902, 't50');
  world.focus = again;
  assert.equal(frames([copy]), 1);
  await world.advance(200, 10);
  assert.deepEqual(focuses(), [at.pane]);
});

test('13A2: a copy that knows no name and holds its pane’s stand-in answers by the labels for its own pane alone: not for the other pane of its conversation, nor for another conversation’s', async () => {
  const tab = world.open(null, 1, {
    blocks: [native(1, { slot: SLOT }), native(2, { slot: SLOT })],
  });
  const A = { tab: tab.tab, pane: tab.pane };
  const B = { tab: tab.tab, pane: ids.pane(2) };
  const inA = copyOf(tab.tab);
  const inB = copyOf(tab.tab);
  const far = world.open(null, 3, { blocks: [native(3, { slot: 'two' })] });
  const inFar = copyOf(far.tab, 'two');
  await world.advance(30000);
  assert.deepEqual([inA.agent.paneId, inB.agent.paneId], [A.pane, B.pane]);
  const forB = standIn(B).address;
  assert.equal(inA.agent.keys.standsFor(forB), null);
  assert.equal(inB.agent.keys.standsFor(forB), B.pane);
  assert.equal(inFar.agent.keys.standsFor(forB), null);
  // A second stand-in for the other pane, and one that carries another conversation's
  // name for this pane: neither is this copy's.
  another(B, 901, 't77');
  another(A, 902, 't78', 'two');
  assert.equal(inA.agent.keys.standsFor('t77'), null);
  assert.equal(inB.agent.keys.standsFor('t77'), B.pane);
  assert.equal(inA.agent.keys.standsFor('t78'), null);
  assert.equal(inFar.agent.keys.standsFor('t78'), null, 'not a pane it holds');
});

test('13A2: a pane left out of Herdr’s agents answers for no stand-in by the labels either', async () => {
  const { at, copy } = await one(false);
  copy.view.p.agent = false;
  await world.advance(5000);
  assert.deepEqual([copy.agent.wanted, copy.agent.address], [false, null]);
  const fresh = another(at, 901, 't77');
  assert.equal(copy.agent.keys.standsFor(fresh.terminal), null);
});

// 13T10 (l05, l06, l16). What the labels of a terminal say it stands for.
test('13T10: a terminal whose label is no pane’s name stands for no pane, though it carries the conversation’s name', async () => {
  const at = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const copy = copyOf(at.tab);
  // (Before its first look the copy holds nothing and knows no name: by the labels.)
  another(at, 901, 't77');
  another({ ...at, pane: 'a shell of his' }, 902, 't78');
  assert.deepEqual([copy.agent.address, copy.agent.own], [null, null]);
  assert.equal(copy.agent.keys.standsFor('t77'), at.pane);
  assert.equal(copy.agent.keys.standsFor('t78'), null);
});

test('13T10: a second stand-in of a pane on another machine is answered for by the copy that holds that pane: the label has the pane bare, and it is named for its machine', async () => {
  world.machine('far');
  const at = world.open('far', 1, { blocks: [native(1, { slot: SLOT })] });
  await world.advance(1500);
  const copy = copyOf(at.tab);
  await world.advance(30000);
  assert.equal(copy.agent.paneId, at.pane);
  assert.ok(at.pane.startsWith('far/') && copy.agent.address.startsWith('far/'));
  world.terms.set('far/t77', {
    address: 'far/t77',
    machine: 'far',
    state: 'live',
    labels: {
      'my-claude.agent': at.pane.slice('far/'.length),
      'my-claude.slot': SLOT,
      'my-claude.make': String(MAKE),
    },
    created_ms: world.now,
    heard: ['s state=idle:app=claude-code'],
    fifo: true,
  });
  assert.equal(copy.agent.keys.standsFor('far/t77'), at.pane);
});

test('13T10: a copy that knows no name and holds nothing answers by the labels for a pane of its conversation, until another copy knows that pane for its own', async () => {
  const tab = world.open(null, 1, {
    blocks: [native(1, { slot: SLOT }), native(2, { slot: SLOT })],
  });
  const B = { tab: tab.tab, pane: ids.pane(2) };
  const inB = copyOf(tab.tab);
  await world.advance(30000);
  // (The one copy took the first pane: the second's stand-in is made by hand.)
  const forB = another(B, 901, 't77').terminal;
  const late = copyOf(tab.tab);
  assert.deepEqual([late.agent.address, late.agent.own], [null, null]);
  assert.equal(late.agent.keys.standsFor(forB), B.pane);
  inB.view.keyboard = { paneId: B.pane };
  assert.equal(late.agent.keys.standsFor(forB), null, 'that copy’s to answer for');
});
