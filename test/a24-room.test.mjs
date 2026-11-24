// tools/test.sh node test/a24-room.test.mjs
// 24A1. pane.swap trades two blocks' places and the size stays with the place: a
// native pane that traded with a stand-in's block sits in a place of no room
// (`size: { px: 0 }`). The stand-in's own copy trades them back (agent.js `settle`,
// standin.js `traded`). Where that stand-in ends first (its pane was closed a moment
// before the swap; it was ended), the app takes its block out, and the pane was left
// with no room for good: nobody looked at the pane's own block. Now the pane does
// (standin.js `roomless`): it trades with a stand-in's block that nobody trades for,
// and with none left it gives up the size (a block with no `size` is what the app
// writes for a pane it sized by nothing: test/standin.test.mjs has its documents).
// Against the fake core; the walk that found it: test/a24-walk.test.mjs.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { native, pane, standIn } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { copies } = await import('../mod/agentabsent.js');
const { keepTabRecord } = await import('../mod/kept.js');
const { roomless } = await import('../mod/standin.js');

// The tab's blocks in order, each by what it is and the size its place has.
const drawn = tab =>
  world
    .children(tab)
    .map(
      k =>
        `${k.content.terminal ?? `pane${Number.parseInt(k.id.slice(-2), 16)}`}${k.size ? JSON.stringify(k.size) : ''}`
    )
    .join('  ');
const blockOf = (tab, id) => world.children(tab).find(k => k.id === id);
const hasRoom = (tab, n) => {
  const block = blockOf(tab, ids.pane(n));
  return Boolean(block) && block.size?.px !== 0 && block.max !== 0;
};
// A: the tab's own pane (no props); B: a pane with a slot of its own beside it, as a
// split key leaves it. Both run, each with its stand-in.
async function two() {
  const a = pane(null, 1, {
    open: { blocks: [native(1, {}), native(2, { slot: 'b' })] },
  });
  keepTabRecord(a.tab, { slot: 'slot-1', cwd: null, machine: null });
  world.paneProps = { slot: 'b' };
  const view = world.view({ tab: a.tab, slot: 'b' });
  world.paneProps = null;
  const cx = world.cx();
  const agent = new Agent(view, cx);
  world.agents.push(agent);
  await world.advance(30000);
  const b = { tab: a.tab, pane: ids.pane(2), machine: null, view, agent, cx };
  const sB = world
    .children(a.tab)
    .find(k => k.content.terminal === standIn(b).address);
  return { a, b, sB };
}
const closes = p => {
  world.closePane(p.pane);
  world.agents.splice(world.agents.indexOf(p.agent), 1);
  void p.agent.close(p.cx);
};
const writes = () => world.count('doc.set', e => e.name === 'herdr-app');
const swaps = () =>
  world.ran.filter(([name]) => name === 'pane.swap').map(([, args]) => args);

beforeEach(() => {
  forgetAll();
  world.reset();
});

test('he closes B and swaps A toward the edge while the stand-in of B still has its block: A has room again within seconds', async () => {
  const { a, b, sB } = await two();
  assert.equal(
    drawn(a.tab),
    't1{"px":0}  pane1  pane2  t2{"px":0}',
    'the test: at rest'
  );
  closes(b);
  assert.ok(world.children(a.tab).includes(sB), 'the test: still there');
  world.swap(ids.pane(1), sB.id);
  assert.ok(!hasRoom(a.tab, 1), 'the test: A sits in a place of no room');
  await world.advance(10000, 250);
  assert.ok(hasRoom(a.tab, 1), drawn(a.tab));
  assert.equal(standIn(a).address, 't1', 'and its stand-in is as it was');
  const before = world.log.length;
  await world.advance(600000);
  assert.ok(hasRoom(a.tab, 1));
  assert.equal(world.log.length, before, 'nothing is asked at rest');
});

test('he swaps A with the block of the stand-in of B and that stand-in ends in the same moment: A has room, B has a new stand-in of no room', async () => {
  const { a, b, sB } = await two();
  world.swap(ids.pane(1), sB.id);
  standIn(b).state = 'gone';
  await world.advance(120000, 250);
  assert.ok(hasRoom(a.tab, 1), drawn(a.tab));
  assert.ok(hasRoom(a.tab, 2), drawn(a.tab));
  for (const block of world.children(a.tab).filter(k => k.content.terminal))
    assert.deepEqual([block.size, block.max], [{ px: 0 }, 0], drawn(a.tab));
  assert.equal(world.children(a.tab).length, 4, drawn(a.tab));
});

test('A sits in the place of a stand-in whose copy is gone: the two are traded back by the command of the app, and nothing is written', async () => {
  const { a, b, sB } = await two();
  // The copy of B is gone and its pane stays (its copy was made anew and has not
  // started): nobody else trades for its stand-in.
  world.agents.splice(world.agents.indexOf(b.agent), 1);
  b.agent.closed = true;
  copies.delete(b.agent);
  world.swap(ids.pane(1), sB.id);
  const before = writes();
  await world.advance(10000, 250);
  assert.ok(hasRoom(a.tab, 1), drawn(a.tab));
  assert.deepEqual(swaps(), [{ pane: sB.id, target: ids.pane(1) }]);
  assert.deepEqual([sB.size, sB.max], [{ px: 0 }, 0]);
  assert.equal(writes(), before);
});

test('the stand-in of B is in the place of A and both copies run: traded back by one swap, not two', async () => {
  const { a, sB } = await two();
  world.swap(ids.pane(1), sB.id);
  await world.advance(10000, 250);
  assert.ok(hasRoom(a.tab, 1), drawn(a.tab));
  assert.equal(swaps().length, 1, 'two would trade them back and forth');
  const before = world.log.length;
  await world.advance(600000);
  assert.equal(world.log.length, before, 'nothing is asked at rest');
});

test('the mod is loaded anew with A in the place of the stand-in of B: neither copy saw the swap, and A has its room back by one swap', async () => {
  const { a, b, sB } = await two();
  // Every copy made anew: the module's state is new.
  for (const p of [a, b]) {
    world.agents.splice(world.agents.indexOf(p.agent), 1);
    void p.agent.close(p.cx);
  }
  forgetAll();
  world.swap(ids.pane(1), sB.id);
  const again = (view, own) => {
    world.paneProps = own ? { slot: view.slot } : null;
    const next = world.view({ tab: a.tab, slot: view.slot });
    world.paneProps = null;
    world.agents.push(new Agent(next, world.cx()));
  };
  again(a.view, false);
  again(b.view, true);
  await world.advance(30000, 250);
  assert.ok(hasRoom(a.tab, 1), drawn(a.tab));
  assert.equal(swaps().length, 1, drawn(a.tab));
  assert.equal(
    drawn(a.tab),
    't1{"px":0}  pane1  pane2  t2{"px":0}',
    'as it was before the swap'
  );
});

test('the app does not carry the swap out: asked again by the copy that asked, ever more rarely, and by the count', async () => {
  const { a, sB } = await two();
  world.ignores.add('pane.swap');
  world.swap(ids.pane(1), sB.id);
  await world.advance(3600000, 1000);
  assert.ok(!hasRoom(a.tab, 1), 'the test: never carried out');
  const asked = swaps().length;
  assert.ok(asked >= 4 && asked <= 40, `${asked} swaps asked in an hour`);
  world.ignores.delete('pane.swap');
  await world.advance(600000, 1000);
  assert.ok(hasRoom(a.tab, 1), drawn(a.tab));
});

test("the write that gives A its room meets another writer's change: read again, and A has room", async () => {
  const { a, b, sB } = await two();
  closes(b);
  world.swap(ids.pane(1), sB.id);
  let left = 2;
  world.before = (method, params) => {
    if (method !== 'doc.set' || params.name !== 'herdr-app' || left <= 0)
      return;
    left -= 1;
    const m = world.machine(null);
    m.doc.value.spaces[0].name = `work ${left}`;
    world.changed(m, true);
  };
  await world.advance(30000, 250);
  assert.equal(left, 0, 'the test: two writes were refused');
  assert.ok(hasRoom(a.tab, 1), drawn(a.tab));
  assert.equal(a.agent.error, null);
});

test('a layout that every write meets a change of: the writes for its room are counted, ever rarer, and it has room once one lands', async () => {
  const { a, b, sB } = await two();
  closes(b);
  world.swap(ids.pane(1), sB.id);
  // (The writes that would give the pane its room: the document without its size.)
  let tried = 0;
  world.before = (method, params) => {
    if (method !== 'doc.set' || params.name !== 'herdr-app') return;
    const mine = params.value.spaces[0].tabs[0].root.children.find(
      k => k.id === ids.pane(1)
    );
    if (mine && !mine.size) tried += 1;
    const m = world.machine(null);
    m.doc.value.spaces[0].name = `work ${world.now}`;
    world.changed(m, true);
  };
  await world.advance(3600000, 1000);
  assert.ok(!hasRoom(a.tab, 1), 'the test: no write landed');
  assert.ok(tried >= 8, `${tried} writes`);
  assert.ok(tried <= 80, `${tried} writes in an hour`);
  world.before = null;
  await world.advance(600000, 1000);
  assert.ok(hasRoom(a.tab, 1), drawn(a.tab));
});

// The pure half.
const P = n => ids.pane(n);
const doc = children => ({
  spaces: [
    {
      id: ids.space(1),
      tabs: [
        { id: ids.tab(1), root: { type: 'row', id: ids.tab(1), children } },
      ],
    },
  ],
});
const mod = (n, more = {}) => ({
  type: 'block',
  id: P(n),
  content: { mod: 'my-claude', props: {} },
  ...more,
});
const term = (n, terminal, more = {}) => ({
  type: 'block',
  id: P(n),
  content: { terminal },
  ...more,
});
const own = (n, terminal) => term(n, terminal, { size: { px: 0 }, max: 0 });

test('roomless: a pane sized by weight or by nothing is left alone', () => {
  for (const size of [undefined, { weight: 0.5 }]) {
    const d = doc([mod(1, size ? { size } : {}), own(9, 't1')]);
    assert.equal(roomless(d, ids.tab(1), P(1), ['t1']), null);
  }
});

test('roomless: one stand-in is in a place not its own: the two to trade', () => {
  const d = doc([
    own(9, 't1'),
    term(8, 't2', { max: 0 }),
    mod(1, { size: { px: 0 } }),
  ]);
  assert.deepEqual(roomless(d, ids.tab(1), P(1), ['t1', 't2']), {
    standIn: P(8),
    terminal: 't2',
  });
  // (One the list names and whose block has no `max`: a stand-in all the same.)
  const e = doc([own(9, 't1'), term(8, 't2'), mod(1, { size: { px: 0 } })]);
  assert.deepEqual(roomless(e, ids.tab(1), P(1), ['t2']), {
    standIn: P(8),
    terminal: 't2',
  });
});

test('roomless: no stand-in to trade with and no room at all: the document with the size of that one block gone, and nothing else changed', () => {
  const d = doc([
    own(9, 't1'),
    mod(2, { size: { weight: 0.5 } }),
    mod(1, { size: { px: 0 } }),
  ]);
  const before = JSON.stringify(d);
  const got = roomless(d, ids.tab(1), P(1), ['t1']);
  assert.equal(JSON.stringify(d), before, 'what was read is not changed');
  const want = JSON.parse(before);
  delete want.spaces[0].tabs[0].root.children[2].size;
  assert.deepEqual(got, { doc: want });
});

test('roomless: not clear, or not certain: nothing', () => {
  const tab = ids.tab(1);
  // A little room (a drag in the gap gave that place a size): his to drag.
  assert.equal(
    roomless(doc([own(9, 't1'), mod(1, { size: { px: 37 } })]), tab, P(1), []),
    null
  );
  // Two stand-ins in places not their own: whose place is it.
  assert.equal(
    roomless(
      doc([
        term(8, 't2', { max: 0 }),
        term(7, 't3', { max: 0 }),
        mod(1, { size: { px: 0 } }),
      ]),
      tab,
      P(1),
      []
    ),
    null
  );
  // Two panes in such places and one stand-in to trade with: which of them.
  assert.equal(
    roomless(
      doc([
        term(8, 't2', { max: 0 }),
        mod(2, { size: { px: 0 } }),
        mod(1, { size: { px: 0 } }),
      ]),
      tab,
      P(1),
      []
    ),
    null
  );
  // A stand-in's own block is no pane.
  assert.equal(roomless(doc([own(9, 't1'), mod(1)]), tab, P(9), ['t1']), null);
  // A tree with a node of no known make is never written to.
  assert.equal(
    roomless(
      doc([{ type: 'stack', id: 'x' }, mod(1, { size: { px: 0 } })]),
      tab,
      P(1),
      []
    ),
    null
  );
  assert.equal(roomless(null, tab, P(1), []), null);
  assert.equal(roomless(doc([mod(1)]), ids.tab(2), P(1), []), null);
});
