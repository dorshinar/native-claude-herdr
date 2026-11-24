// tools/test.sh node test/a24-standins.test.mjs
// 24A2. A pane whose tab is not shown is stood for by the panes that run
// (agentabsent.js `standFor`). Herdr's list names it ONCE, whatever the app's own
// timing is: how long after `hc run` answered the app's list has the new terminal was
// never measured, so every case here runs at several such lags (0 to 30 s: no rule
// counts on a time). What it met before:
// - the terminal started was known by the app's list alone: a second copy's look, up
//   to a second after the first had written the block, found none listed and started
//   another, with a block of its own (two or three names in Herdr's list until the
//   tab was shown);
// - a block's write that met another writer's change forgot the terminal it was for;
// - after a reload (the module begins anew) the terminal a block was written for was
//   not looked for in the document;
// - a stand-in that nobody placed (an `hc run` that answered after its asker was
//   gone: a reload, a close) lived on with no block beside the pane's own, until the
//   pane's tab was shown: only a pane's own copy ended what was one too many.
// Against the fake core; the walk that found them: test/a24-walk.test.mjs.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { native, pane, standIns, told } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const { LABEL } = await import('../mod/standin.js');

const LAGS = [0, 800, 1100, 5000, 30000];
// The app's list has a terminal `lag` ms after `hc run` answered.
const late = lag => {
  world.onRun = t => {
    if (!lag) return;
    t.listed = false;
    world.timers.push({
      at: world.now + lag,
      cx: null,
      fn: () => (t.listed = true),
    });
  };
};
// A tab not shown since the app started, with its own pane.
const unshown = n => {
  const at = world.open(null, n, { blocks: [native(n)] });
  told(at.tab, { slot: `slot-${n}` });
  return { ...at, machine: null };
};
const runsFor = n =>
  world.count('hc run', e => e.labels[LABEL] === ids.pane(n));
// The blocks that stand for a pane in its tab: one for each stand-in that lives.
const blocksFor = p => {
  const theirs = new Set(standIns(p).map(t => t.address));
  return world.children(p.tab).filter(b => theirs.has(b.content.terminal));
};
// Whoever looks at the pane's stand-ins, a quarter of a second at a time: the most
// that lived at one moment, and the most that had a block.
async function watched(p, ms) {
  const most = { lived: 0, placed: 0 };
  for (let at = 0; at < ms; at += 250) {
    await world.advance(250, 250);
    most.lived = Math.max(most.lived, standIns(p).length);
    most.placed = Math.max(most.placed, blocksFor(p).length);
  }
  return most;
}
// The mod's files saved: every copy made anew, the module's state new, and the copies
// of the panes that ran start again.
const reload = running => {
  for (const p of running) {
    world.agents.splice(world.agents.indexOf(p.agent), 1);
    void p.agent.close(p.cx);
  }
  forgetAll();
  return running.map((p, i) => {
    const again = pane(null, 50 + i, {
      view: { tab: p.tab, slot: p.view.slot },
    });
    // (`pane` opens a tab of its own for the new copy: not wanted here.)
    const doc = world.machine(null).doc.value;
    doc.spaces[0].tabs = doc.spaces[0].tabs.filter(
      t => t.id !== ids.tab(50 + i)
    );
    world.changed(world.machine(null), true);
    return again;
  });
};

beforeEach(() => {
  forgetAll();
  world.reset();
});

for (const lag of LAGS) {
  test(`a pane that does not run, two panes that do: one stand-in started, one block, at every moment (the list ${lag} ms late)`, async () => {
    late(lag);
    pane(null, 1);
    pane(null, 2);
    const p = unshown(3);
    const most = await watched(p, 120000);
    assert.equal(runsFor(3), 1, 'started once');
    assert.deepEqual(most, { lived: 1, placed: 1 });
    assert.equal(blocksFor(p).length, 1);
  });

  test(`its block's write meets another writer's change: the same stand-in is placed at the next look (the list ${lag} ms late)`, async () => {
    late(lag);
    pane(null, 1);
    pane(null, 2);
    const p = unshown(3);
    // Another writer saves the layout ahead of the first write of a block for it.
    let met = 0;
    world.before = (method, params) => {
      if (method !== 'doc.set' || params.name !== 'herdr-app' || met) return;
      const mine = standIns(p)[0]?.address;
      if (
        !mine ||
        !JSON.stringify(params.value).includes(`"terminal":"${mine}"`)
      )
        return;
      met += 1;
      const m = world.machine(null);
      m.doc.value.spaces[0].name = 'work again';
      world.changed(m, true);
    };
    const most = await watched(p, 120000);
    assert.equal(met, 1, 'the test: its first write was refused');
    assert.equal(runsFor(3), 1, 'started once');
    assert.deepEqual(most, { lived: 1, placed: 1 });
    assert.equal(blocksFor(p).length, 1);
  });

  test(`a reload a moment after its block was written: the stand-in is found by its block, none is started (the list ${lag} ms late)`, async () => {
    late(lag);
    const running = [pane(null, 1), pane(null, 2)];
    const p = unshown(3);
    // (Until the block is in the document: a quarter of a second at a time.)
    for (let i = 0; i < 480 && !blocksFor(p).length; i += 1)
      await world.advance(250, 250);
    assert.equal(blocksFor(p).length, 1, 'the test: its block is written');
    reload(running);
    const most = await watched(p, 120000);
    assert.equal(runsFor(3), 1, 'started once, before the reload');
    assert.deepEqual(most, { lived: 1, placed: 1 });
  });

  test(`an \`hc run\` that answers after a reload leaves a stand-in nobody placed: it ends within a sweep of being listed (the list ${lag} ms late)`, async () => {
    late(lag);
    const running = [pane(null, 1), pane(null, 2)];
    const p = unshown(3);
    await world.advance(120000);
    assert.equal(standIns(p).length, 1, 'the test: it is stood for');
    // The one that was asked for before the reload and answered after it: nobody
    // has its address.
    await world.hc([
      'run',
      '--label',
      `${LABEL}=${ids.pane(3)}`,
      '--label',
      'my-claude.slot=slot-3',
      '--label',
      'my-claude.make=2',
      '--',
      'sh',
      '-c',
      'script',
      'sh',
      ids.pane(3),
    ]);
    reload(running);
    assert.equal(standIns(p).length, 2, 'the test: two live');
    // Listed `lag` ms on; a sweep comes every 20 s; the app takes a second.
    await world.advance(lag + 20000 + 5000, 250);
    assert.equal(standIns(p).length, 1, 'the one too many has ended');
    await world.advance(120000);
    assert.equal(standIns(p).length, 1);
    assert.equal(blocksFor(p).length, 1, 'and what is left has its block');
    assert.equal(runsFor(3), 2, 'none was started for it since');
  });
}

test('two stand-ins for a pane that does not run, the older without a block: the older is placed and the younger ends, as a pane that runs does for its own', async () => {
  const running = [pane(null, 1), pane(null, 2)];
  const p = unshown(3);
  await world.advance(120000);
  const [younger] = standIns(p);
  // An older one, with no block (started by an app before this one, never placed).
  world.terms.set('t90', {
    address: 't90',
    machine: null,
    state: 'live',
    labels: { ...younger.labels },
    created_ms: younger.created_ms - 60000,
    heard: ['s state=idle:app=claude-code'],
    fifo: true,
  });
  void running;
  await world.advance(180000, 250);
  assert.deepEqual(
    standIns(p).map(t => t.address),
    ['t90'],
    'the oldest stays, for everyone who looks'
  );
  assert.equal(blocksFor(p).length, 1);
});

test('at rest nothing is asked for a pane that does not run and has its one stand-in', async () => {
  late(5000);
  pane(null, 1);
  pane(null, 2);
  unshown(3);
  await world.advance(600000);
  const before = world.log.length;
  await world.advance(600000);
  assert.equal(world.log.length, before);
});

test('the stand-in a pane told ends, and another is found in its place that somebody else made: it is told how the pane stands, not left saying what its maker said', async () => {
  const p = pane(null, 1);
  p.view.status = 'blocked';
  await world.advance(10000);
  const [first] = standIns(p);
  assert.equal(first.heard.findLast(l => l.startsWith('s ')), 's state=blocked:app=claude-code');
  // It ends, and in the same moment another one for this pane is there, with its
  // block: one that says "idle" (made for the pane by a pane that runs, by what the
  // conversation's daemon said then).
  first.state = 'gone';
  world.terms.set('t90', {
    address: 't90',
    machine: null,
    state: 'live',
    labels: { ...first.labels },
    created_ms: world.now,
    heard: ['s state=idle:app=claude-code', 't Claude Code'],
    fifo: true,
  });
  world.children(p.tab).push({
    type: 'block',
    id: ids.pane(990),
    content: { terminal: 't90' },
    size: { px: 0 },
    max: 0,
  });
  world.changed(world.machine(null), true);
  await world.advance(30000);
  assert.deepEqual(standIns(p).map(t => t.address), ['t90']);
  assert.equal(p.agent.address, 't90');
  assert.equal(
    world.terms.get('t90').heard.findLast(l => l.startsWith('s ')),
    's state=blocked:app=claude-code'
  );
});

test('two stand-ins for a pane that runs share its fifo: what was told while both lived may have reached the one that ended, and the one that is left is told anew', async () => {
  const p = pane(null, 1);
  p.view.status = 'blocked';
  await world.advance(10000);
  const [mine] = standIns(p);
  // An older one for this pane that the app lists now (an `hc run` that answered
  // late): it says what it was started with. The oldest stays, for everyone.
  world.terms.set('t90', {
    address: 't90',
    machine: null,
    state: 'live',
    labels: { ...mine.labels },
    created_ms: mine.created_ms - 60000,
    heard: ['s state=idle:app=claude-code', 't Claude Code'],
    fifo: true,
  });
  // (Its machine is slow to end the younger one: what is told meanwhile it hears.)
  const free = world.hold('hc kill');
  await world.advance(30000, 250);
  assert.equal(standIns(p).length, 2, 'the test: both live still');
  assert.equal(
    world.terms.get('t90').heard.findLast(l => l.startsWith('s ')),
    's state=idle:app=claude-code',
    'the test: what was told went to the other one'
  );
  free();
  await world.advance(60000, 250);
  assert.deepEqual(standIns(p).map(t => t.address), ['t90']);
  assert.equal(
    world.terms.get('t90').heard.findLast(l => l.startsWith('s ')),
    's state=blocked:app=claude-code',
    'the one left says how the pane stands'
  );
  const before = world.log.length;
  await world.advance(600000);
  assert.equal(world.log.length, before, 'and nothing is asked at rest');
});
