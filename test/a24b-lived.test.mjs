// tools/test.sh node test/a24b-lived.test.mjs
// 24T6: the faults pass 24's tests lens planted in mod/agentkeys.js and
// mod/agentabsent.js that no test and neither walk met (its table: A14, A17, A18, A19,
// A25; "kills A25" names the plant a test is for). Against the fake core, as
// test/a24-keys.test.mjs and test/a24-standins.test.mjs are.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  native,
  pane,
  shell,
  standIn,
  standIns,
  told,
} from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');

// Panes that run, each with its stand-in shown, and where each took the keyboard into
// its box: `takes` holds the pane the app named at that moment.
async function panesOf(n) {
  const ps = [];
  for (let i = 1; i <= n; i += 1) ps.push(pane(null, i));
  await world.advance(6000);
  for (const p of ps) {
    p.takes = [];
    p.view.takeKeyboard = () => p.takes.push(world.focus?.pane ?? null);
    p.shown = world.panes().find(x => x.terminal === standIn(p).address);
    assert.ok(p.shown, 'the test: its stand-in is shown');
  }
  return ps;
}
// He goes to a pane's agent: the app gives the keyboard to its stand-in, at once.
const jump = p => {
  world.focus = { pane: p.shown.pane, terminal: p.shown.terminal };
};
// The app draws every pane each 10 ms.
async function pass(ps, ms) {
  for (let at = 0; at < ms; at += 10) {
    for (const p of ps) p.agent.keys.frame(p.cx);
    await world.advance(10, 10);
  }
}
const focuses = from =>
  world.ran.slice(from).filter(([name]) => name === 'pane.focus');
// One more stand-in for a pane, that lives; with `block`, shown in the pane's tab.
const another = (p, address, age, block = false) => {
  const [first] = standIns(p);
  world.terms.set(address, {
    address,
    machine: null,
    state: 'live',
    labels: { ...first.labels },
    created_ms: first.created_ms + age,
    heard: ['s state=idle:app=claude-code', 't Claude Code'],
    fifo: true,
  });
  if (!block) return;
  world.children(p.tab).push({
    type: 'block',
    id: ids.pane(990),
    content: { terminal: address },
    size: { px: 0 },
    max: 0,
  });
  world.changed(world.machine(null), true);
};

beforeEach(() => {
  forgetAll();
  world.reset();
});

test('the keyboard is taken into the box when it has come and once more a moment later, not at every frame after that: where he puts it by a key (the find bar, a card’s field) it stays (kills A25)', async () => {
  const [p] = await panesOf(1);
  jump(p);
  await pass([p], 500);
  assert.equal(world.focus?.pane, p.pane, 'the test: it has landed');
  assert.deepEqual(p.takes, [p.pane, p.pane]);
  await pass([p], 3000);
  assert.equal(p.takes.length, 2, 'not taken again while he stays in the pane');
});

test('the first command went nowhere and he comes again by another terminal that stands for the pane: a coming of its own, asked for at once (kills A19)', async () => {
  const [p] = await panesOf(1);
  // (A second, younger stand-in lives until the next sweep ends it, with its block.)
  another(p, 't90', 1000, true);
  world.ignores.add('pane.focus');
  const from = world.ran.length;
  jump(p);
  p.agent.keys.frame(p.cx);
  assert.equal(focuses(from).length, 1);
  await pass([p], 50);
  assert.equal(
    focuses(from).length,
    1,
    'the test: not asked again within a moment'
  );
  const other = world.panes().find(x => x.terminal === 't90');
  world.focus = { pane: other.pane, terminal: other.terminal };
  p.agent.keys.frame(p.cx);
  assert.equal(focuses(from).length, 2);
});

test('a copy that knows its own pane by a name the app lists, and holds no stand-in at the moment, leaves the stand-in of another pane of its conversation alone (kills A18)', async () => {
  const [p, other] = await panesOf(2);
  // Both of one conversation; the copy of `other` knows itself by its own name, and
  // its stand-in has ended: it has not looked again.
  other.view.slot = p.view.slot;
  other.view.keyboard = { paneId: other.pane, sure: true, unsure() {} };
  other.agent.address = null;
  const from = world.ran.length;
  jump(p);
  other.agent.keys.frame(other.cx);
  assert.equal(
    focuses(from).length,
    0,
    'not its own pane: not handed on by it'
  );
  await pass([p, other], 500);
  assert.equal(world.focus?.pane, p.pane, 'the pane’s own copy handed it on');
  assert.deepEqual(
    other.takes,
    [],
    'and the other pane took nothing into its box'
  );
});

// A tab not shown since the app started, with its own pane (and what else is given).
const unshown = (n, more = []) => {
  const at = world.open(null, n, { blocks: [native(n), ...more] });
  told(at.tab, { slot: `slot-${n}` });
  return { ...at, machine: null };
};
// The blocks that stand for a pane in its tab: one for each stand-in that lives.
const blocksFor = p => {
  const theirs = new Set(standIns(p).map(t => t.address));
  return world.children(p.tab).filter(b => theirs.has(b.content.terminal));
};

test('two stand-ins for a pane that does not run, the older without a block, and a machine slow to end the younger: the older has its block while the younger still lives (kills A14)', async () => {
  pane(null, 1);
  pane(null, 2);
  const p = unshown(3);
  await world.advance(120000);
  assert.equal(blocksFor(p).length, 1, 'the test: it is stood for');
  another(p, 't90', -60000);
  const free = world.hold('hc kill');
  await world.advance(120000, 250);
  assert.equal(standIns(p).length, 2, 'the test: both live still');
  assert.ok(
    world.children(p.tab).some(b => b.content.terminal === 't90'),
    'the oldest, which stays, has its block'
  );
  free();
  await world.advance(60000, 250);
  assert.deepEqual(
    standIns(p).map(t => t.address),
    ['t90']
  );
  assert.equal(blocksFor(p).length, 1);
});

test('a pane that does not run, in a tab with a shell of his own: the shell, which the app lists, is not asked of the core for it (kills A17)', async () => {
  pane(null, 1);
  pane(null, 2);
  const p = unshown(3, [shell(31, 't300')]);
  await world.advance(120000);
  assert.equal(standIns(p).length, 1, 'the test: it is stood for');
  assert.equal(
    world.count('hc get', e => e.address === 't300'),
    0
  );
});
