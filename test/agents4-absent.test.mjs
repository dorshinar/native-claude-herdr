// Panes that do not run (their tab was not shown since the app started) and have no
// stand-in: a pane that runs makes it (mod/agentabsent.js, 3G2), under the rules of every
// write to a layout. And the watch after a write, for a block that was only moved.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  OWN,
  SLOT,
  SWITCH,
  absent,
  bare,
  blockOf,
  layoutWrites,
  native,
  pane,
  shell,
  standIn,
  standIns,
  told,
} from './stubs/agents.mjs';
import { ids, shared, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const { LABEL } = await import('../mod/standin.js');

// A pane in a tab not shown, with no stand-in: `props` as it was opened.
const unshown = (machine, n, props = {}, blocks = [native(n, props)]) => ({
  ...world.open(machine, n, { blocks }),
  machine,
});
const daemon = (state, more = {}) => ({
  alive: true,
  meta: { state, pending: [], ...more },
});
const runs = () => world.log.filter(e => e.what === 'hc run');

beforeEach(() => {
  forgetAll();
  world.reset();
  world.machine('far');
});

// 3G2
test('after /agent on, a pane whose tab was not shown since the app started is listed again: a pane that runs makes its stand-in', async () => {
  const a = pane(null, 1);
  // One opened with a slot of its own; one known by its tab, in a space of another
  // machine, its Claude on this computer.
  const own = absent(null, 3, 'slot-3', {
    said: 'idle',
    props: { slot: 'slot-3', cwd: '/work/three' },
  });
  const byTab = absent('far', 4, 'slot-4', { said: 'idle', props: {} });
  told(byTab.tab, {
    slot: 'slot-4',
    cwd: '/home/me/four',
    machine: null,
  });
  await world.advance(3000);
  assert.equal(world.live().length, 3);
  await a.agent.turn('off');
  await world.advance(5000);
  assert.equal(world.live().length, 0);
  assert.equal(
    world.children(own.tab).length,
    1,
    'the app took the blocks out'
  );
  // Meanwhile one conversation works on, the other rests.
  world.daemons.set(
    '|slot-3',
    daemon('running', { title: 'three', cwd: '/work/three' })
  );
  world.daemons.set(
    '|slot-4',
    daemon('idle', { title: 'four', cwd: '/home/me/four' })
  );
  // On again: within seconds, not at the next minute's look.
  await a.agent.turn('on');
  await world.advance(20000);
  assert.equal(a.agent.speaks, true);
  for (const [p, slot, lines, folder] of [
    [
      own,
      'slot-3',
      ['s state=working:app=claude-code', 't three', 'd /work/three'],
      '/work/three',
    ],
    // Claude's folders are not this machine's: the space's own folder, and none told.
    [byTab, 'slot-4', ['s state=idle:app=claude-code', 't four'], '/work'],
  ]) {
    assert.equal(standIns(p).length, 1);
    const made = standIn(p);
    assert.equal(made.labels[SLOT], slot);
    assert.equal(made.machine, p.machine);
    assert.deepEqual(made.heard, lines);
    assert.equal(runs().find(e => e.address === made.address).cwd, folder);
    // One block of no room, and nothing else in the tab moved.
    assert.deepEqual(
      world.children(p.tab).map(b => [b.id, b.size ?? null, b.max ?? null]),
      [
        [bare(p.pane), null, null],
        [blockOf(p, made).id, { px: 0 }, 0],
      ]
    );
  }
  // Each daemon was asked where its Claude runs: on this computer, both.
  assert.deepEqual(
    world.log
      .filter(e => e.what === 'status')
      .map(e => `${e.machine ?? 'here'} ${e.slot}`)
      .sort(),
    ['here slot-3', 'here slot-4']
  );
  // The one that works is asked after once a minute, as any stand-in of a pane that
  // does not run; its turn ends, and it is told.
  world.daemons.set('|slot-3', daemon('idle', { title: 'three' }));
  await world.advance(120000);
  assert.equal(
    standIn(own).heard.findLast(line => line.startsWith('s ')),
    's state=idle:app=claude-code'
  );
  // And that is all: nothing more is asked, started, read or written.
  const calls = world.log.length;
  await world.advance(600000);
  assert.equal(world.log.length, calls);
});

test('a pane that never had a stand-in gets one too (its machine started anew), once a pane runs whose own block the app shows', async () => {
  const c = unshown(null, 3, { slot: 'slot-3' });
  const a = pane(null, 1);
  a.view.session.snapshotAt = undefined;
  await world.advance(120000);
  assert.deepEqual(
    world.log,
    [],
    'a pane that is no agent itself stands for nobody'
  );
  a.view.session.snapshotAt = 1;
  await world.advance(30000);
  assert.equal(standIns(c).length, 1);
  // Its daemon does not run: nothing works there.
  assert.deepEqual(standIn(c).heard, [
    's state=idle:app=claude-code',
    't Claude Code',
  ]);
  assert.ok(blockOf(c, standIn(c)));
  // The block's end of the tab is the same as for a pane that runs: in front of a
  // native pane that is the first of several.
  const d = unshown(null, 4, { slot: 'slot-4' }, [
    native(4, { slot: 'slot-4' }),
    shell(44, 't44'),
  ]);
  await world.advance(90000);
  assert.deepEqual(
    world.children(d.tab).map(b => b.content.terminal ?? 'native'),
    [bare(standIn(d).address), 'native', 't44']
  );
});

test('nothing is made for a pane that is to have none, or that cannot be stood for; and it is asked for ever more rarely', async () => {
  const a = pane(null, 1);
  // No agent by its props; a recording; one known by a tab that wrote nothing down.
  unshown(null, 3, { slot: 'slot-3', agent: false });
  unshown(null, 4, { fixture: '/tmp/x.jsonl' });
  unshown(null, 5, {});
  // One on a machine that is switched off in its own core.
  world.machine('far').others[OWN] = {
    value: { agent: { off: true, why: 'cleaned', at: 5 } },
    version: 1,
  };
  unshown('far', 6, { slot: 'slot-6' });
  // One in a tab of a make this code does not know.
  unshown(null, 7, { slot: 'slot-7' }, [
    {
      type: 'stack',
      id: `s${'7'.repeat(32)}`,
      children: [native(7, { slot: 'slot-7' })],
    },
  ]);
  // One whose daemon's machine does not answer.
  world.machine('gone');
  world.away('gone', true);
  unshown(null, 8, { slot: 'slot-8', machine: 'gone' });
  // (One that runs and has not found its place yet: test/agents5-reload.test.mjs.)
  const before = structuredClone(world.machine(null).doc.value);
  await world.advance(3000);
  const mine = blockOf(a, standIn(a));
  await world.advance(3600000, 5000);
  assert.equal(runs().length, 1, 'the one of the pane that runs');
  assert.equal(layoutWrites(), 1);
  before.spaces[0].tabs[0].root.children.push(mine);
  assert.deepEqual(world.machine(null).doc.value, before);
  assert.equal(world.live().length, 1);
  const reads = world.count('doc.get');
  assert.ok(reads <= 60, `${reads} reads of a document in an hour`);
});

test('a block written for a pane that does not run is watched like its own: one the app cannot read comes out, and the switch goes off', async () => {
  const a = pane(null, 1);
  const c = unshown(null, 3, { slot: 'slot-3' });
  // An app that cannot read a block of no room in that tab.
  world.cannotRead = doc =>
    doc.spaces[0].tabs
      .find(t => t.id === bare(c.tab))
      .root.children.some(b => b.size?.px === 0);
  await world.advance(8000);
  assert.equal(world.children(c.tab).length, 2, 'written');
  assert.equal(world.machine(null).layout, 'unavailable');
  assert.equal(shared(SWITCH), null, 'not at the first sight of it');
  await world.advance(30000);
  assert.equal(world.children(c.tab).length, 1);
  assert.equal(world.machine(null).layout, 'ready');
  assert.deepEqual(
    { off: shared(SWITCH).off, app: shared(SWITCH).app },
    { off: true, app: world.version }
  );
  await world.advance(5000);
  assert.equal(world.live().length, 0);
  assert.equal(a.agent.speaks, false);
  const writes = layoutWrites();
  await world.advance(600000);
  assert.equal(layoutWrites(), writes);
});

test('one at a time: the next pane is stood for when the app shows the block of the one before', async () => {
  const a = pane(null, 1);
  const c = unshown(null, 3, { slot: 'slot-3' });
  const d = unshown(null, 4, { slot: 'slot-4' });
  await world.advance(1000);
  assert.equal(layoutWrites(), 1, "the pane's own");
  // From here on the app is slow to read what others write.
  world.appLag = 20000;
  await world.advance(15000);
  assert.equal(runs().length, 2, 'one of the two');
  assert.equal(layoutWrites(), 2);
  assert.equal(a.agent.speaks, true, 'and the pane goes on speaking for itself');
  await world.advance(60000);
  assert.equal(runs().length, 3);
  assert.equal(standIns(c).length + standIns(d).length, 2);
  assert.equal(layoutWrites(), 3);
});

test('two panes that run make one stand-in at a time between them', async () => {
  pane(null, 1);
  pane(null, 2);
  const c = unshown(null, 3, { slot: 'slot-3' });
  const d = unshown(null, 4, { slot: 'slot-4' });
  await world.advance(1000);
  assert.equal(runs().length, 2, 'their own');
  const own = layoutWrites();
  const release = world.hold('hc run');
  await world.advance(20000);
  assert.equal(runs().length, 3, 'one is being started, the other waits its turn');
  release();
  await world.advance(60000);
  assert.equal(runs().length, 4);
  assert.equal(standIns(c).length + standIns(d).length, 2);
  assert.equal(layoutWrites(), own + 2, 'and neither write met the other');
});

test('a write that meets a newer document is not made again on the spot: the stand-in that was started is placed at the next look', async () => {
  pane(null, 1);
  const c = unshown(null, 3, { slot: 'slot-3' });
  await world.advance(1000);
  const release = world.hold('hc run');
  await world.advance(2000);
  assert.equal(runs().length, 2, 'the stand-in for the other pane is being started');
  // Meanwhile the person opens another tab: the document moves on.
  world.open(null, 5, { blocks: [shell(50, 't50')] });
  release();
  await world.advance(1000);
  assert.equal(
    world.count('doc.set', e => e.name === 'herdr-app' && !e.value),
    1,
    'its one write found the layout changed'
  );
  assert.equal(world.children(c.tab).length, 1);
  await world.advance(60000);
  assert.equal(runs().length, 2, 'the same stand-in');
  assert.ok(blockOf(c, standIn(c)));
  assert.equal(world.children(c.tab).length, 2);
});

test('the pane that stood for another closes while its write is out: a pane that runs takes the watch', async () => {
  const a = pane(null, 1);
  const b = pane(null, 2);
  const c = unshown(null, 3, { slot: 'slot-3' });
  await world.advance(1000);
  const write = world.hold('doc.set');
  await world.advance(2000);
  assert.equal(a.agent.busy, true, 'the first to look stands for it');
  assert.equal(b.agent.busy, false);
  // That copy of the mod is closed (its pane stays).
  const closing = a.agent.close(a.cx);
  await world.advance(300, 50);
  write();
  await closing;
  await world.advance(100, 50);
  const block = blockOf(c, standIn(c));
  assert.ok(block);
  assert.equal(b.agent.written?.block, block.id);
  await world.advance(5000);
  assert.equal(b.agent.written, null, 'which ends when the app shows the block');
});

// The mod's old storage (the app's own, for a mod), where a tab's record is from before
// panes told it: the app keeps a store for each set of props and gives each copy its own
// view of it, so a copy reads `items` only if it is among `readers`. Which copy reads is
// the one whose clock runs at that moment (`tabRecord` is asked nowhere else).
function oldStorage(items) {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = { readers: new Set(), turn: null, reads: [] };
  store.of = agent => {
    const tick = agent.tick;
    agent.tick = (...how) => {
      store.turn = agent;
      try {
        return tick.apply(agent, how);
      } finally {
        store.turn = null;
      }
    };
  };
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem(key) {
        store.reads.push(key);
        return store.readers.has(store.turn) ? items[key] : undefined;
      },
    },
  });
  store.end = () => Object.defineProperty(globalThis, 'localStorage', was);
  return store;
}

test('a pane known by its tab is stood for by a pane that can read what it goes by: the others leave it to that one', async () => {
  // It has not told what it goes by (it did not run since panes tell that): that is in
  // the old storage, as a pane without props wrote it down there.
  const c = unshown(null, 3, {});
  const store = oldStorage({
    [`tab:${c.tab}`]: JSON.stringify({ slot: 'slot-3', machine: null }),
  });
  try {
    // This pane, opened with props of its own, has another store: it does not read that.
    const a = pane(null, 1);
    store.of(a.agent);
    await world.advance(300000);
    assert.equal(runs().length, 1, 'not by guessing a name');
    assert.equal(shared('my-claude.tabs'), null);
    const reads = world.count('doc.get');
    await world.advance(600000);
    assert.equal(world.count('doc.get'), reads, 'and it does not ask again');
    // A pane opened like the absent one runs: it knows, and tells every copy.
    const b = pane(null, 2);
    store.of(b.agent);
    store.readers.add(b.agent);
    await world.advance(90000);
    assert.equal(standIns(c).length, 1);
    assert.equal(standIn(c).labels[SLOT], 'slot-3');
    assert.ok(blockOf(c, standIn(c)));
    assert.equal(b.agent.speaks, true);
    assert.equal(shared('my-claude.tabs')[c.tab].slot, 'slot-3');
  } finally {
    store.end();
  }
});

test("only the pane's clock stands for another pane: the mod's storage is read there, never from a task that waited", async () => {
  const a = pane(null, 1);
  await world.advance(3000);
  const c = unshown(null, 3, {});
  const key = `tab:${c.tab}`;
  const store = oldStorage({ [key]: JSON.stringify({ slot: 'slot-3' }) });
  try {
    store.of(a.agent);
    store.readers.add(a.agent);
    const reads = () => store.reads.filter(read => read === key).length;
    // A minute on, the pane's state changes: its reader's task tells the agent.
    world.now += 61000;
    a.agent.tick();
    await world.drain();
    assert.equal(reads(), 0);
    assert.equal(runs().length, 1);
    a.agent.tick(true);
    await world.drain();
    assert.equal(reads(), 1);
    assert.equal(runs().length, 2);
  } finally {
    store.end();
  }
});

test('a pane that closed writes no block for another: nobody would watch it', async () => {
  const a = pane(null, 1);
  const c = unshown(null, 3, { slot: 'slot-3' });
  await world.advance(1000);
  const release = world.hold('hc run');
  await world.advance(2000);
  assert.equal(runs().length, 2);
  // The app quits: the pane is told to close.
  const closing = a.agent.close(a.cx);
  await world.advance(300, 50);
  release();
  await closing;
  await world.advance(5000);
  assert.equal(layoutWrites(), 1, "the pane's own, from before");
  assert.equal(world.children(c.tab).length, 1);
});

// The watch, for a block that was moved to the tab's other end: it was shown before the
// write too, which proved nothing about the app's reading of what was written.
test('a block that was moved is watched until the app has read the layout with it at its new end', async () => {
  const p = pane(null, 1, { open: { blocks: [native(1), shell(41, 't41')] } });
  await world.advance(90000);
  const first = () => world.children(p.tab)[0];
  assert.equal(first().max, 0, 'the block is first');
  // An app that cannot read a block of no room at the end of a tab.
  world.cannotRead = doc =>
    doc.spaces[0].tabs.some(t => t.root.children.at(-1).size?.px === 0);
  // The person swaps the native pane with its neighbour: the block belongs last now.
  // The app takes three seconds to read what was written, and lists the block all the
  // while (where it was).
  world.appLag = 3000;
  world.swap(p.pane, ids.pane(41));
  await world.advance(3000);
  assert.equal(layoutWrites(), 2, 'moved');
  assert.equal(world.machine(null).layout, 'ready', 'not read yet');
  assert.ok(p.agent.written, 'still watched');
  await world.advance(3000);
  assert.equal(world.machine(null).layout, 'unavailable');
  await world.advance(30000);
  assert.equal(world.machine(null).layout, 'ready');
  assert.equal(
    world.children(p.tab).some(b => b.max === 0),
    false,
    'the block came out'
  );
  assert.equal(shared(SWITCH)?.off, true);
});

void LABEL;
