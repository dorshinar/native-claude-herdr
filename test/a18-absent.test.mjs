// tools/test.sh node test/a18-absent.test.mjs
// 18A2, case by case against the fake core: which panes without a slot are a tab's
// conversation's (agentabsent.js `tabsOwn`), for a pane that runs and stands for those
// that do not (`standFor`) and for a copy that looks for its own pane (agent.js
// `locate`). A pane a split key made (`new`) counts by what newpane.js keeps of it in
// its tab's record (kept.js `stays`): 'left' never, none kept (it is being replaced) not
// now, 'tab' only in a tab with no pane opened without props, and there one of them.
// The real pane and the real newpane.js together: test/a18-stays.test.mjs.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  SLOT,
  bare,
  blockOf,
  native,
  pane,
  standIn,
  standIns,
  told,
} from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { tabsOwn } = await import('../mod/agentabsent.js');
const { keepStays } = await import('../mod/kept.js');

const NEW = { new: true };
// A tab not shown since the app started: `blocks` as its panes were opened, and what
// the tab's conversation goes by.
const unshown = (n, blocks, slot = `slot-${n}`) => {
  const at = world.open(null, n, { blocks });
  told(at.tab, { slot });
  return { ...at, machine: null };
};
// What newpane.js keeps of the tab's panes made with `new`: { n: 'tab' | 'left' }.
const stay = (at, how) =>
  keepStays({
    [at.tab]: {
      stay: Object.fromEntries(
        Object.entries(how).map(([n, as]) => [ids.pane(n), as])
      ),
    },
  });
const of = n => ({ machine: null, pane: ids.pane(n) });
const runs = () => world.log.filter(e => e.what === 'hc run').length;
const docOf = () => world.machine(null).doc.value;

beforeEach(() => {
  forgetAll();
  world.reset();
});

test("a pane that went on by its tab and does not run is stood for, by the tab's conversation", async () => {
  pane(null, 1);
  const c = unshown(3, [native(3, NEW)]);
  stay(c, { 3: 'tab' });
  await world.advance(90000);
  assert.equal(standIns(of(3)).length, 1);
  assert.equal(standIn(of(3)).labels[SLOT], 'slot-3');
  assert.ok(blockOf(c, standIn(of(3))));
});

test('a pane whose place is taken holds no conversation: nothing stands for it, and it is not asked about again', async () => {
  pane(null, 1);
  const c = unshown(3, [
    native(3, NEW),
    native(9, { slot: 'slot-9', from: ids.pane(3) }),
  ]);
  stay(c, { 3: 'left' });
  await world.advance(120000);
  assert.equal(standIns(of(3)).length, 0);
  assert.equal(standIns(of(9)).length, 1, 'the pane in its place has its own');
  const reads = world.count('doc.get');
  await world.advance(3600000, 5000);
  assert.equal(standIns(of(3)).length, 0);
  assert.equal(world.count('doc.get'), reads);
});

test('a pane that is being replaced is not stood for; one that then comes to stay by its tab is', async () => {
  pane(null, 1);
  const c = unshown(3, [native(3, NEW)]);
  await world.advance(60000);
  assert.equal(runs(), 1, 'the one of the pane that runs');
  assert.equal(standIns(of(3)).length, 0);
  stay(c, { 3: 'tab' });
  await world.advance(120000);
  assert.equal(standIns(of(3)).length, 1);
  assert.equal(standIn(of(3)).labels[SLOT], 'slot-3');
});

test('two panes that went on by one tab, neither running: one stand-in, for the first', async () => {
  pane(null, 1);
  const c = unshown(3, [native(3, NEW), native(4, NEW)]);
  stay(c, { 3: 'tab', 4: 'tab' });
  await world.advance(600000, 5000);
  assert.deepEqual([standIns(of(3)).length, standIns(of(4)).length], [1, 0]);
  assert.equal(runs(), 2);
});

test("beside a pane opened without props, one that went on by the tab says it has no conversation: only the tab's own pane is stood for", async () => {
  pane(null, 1);
  const c = unshown(3, [native(4, NEW), native(3)]);
  stay(c, { 4: 'tab' });
  await world.advance(600000, 5000);
  assert.deepEqual([standIns(of(3)).length, standIns(of(4)).length], [1, 0]);
  assert.equal(runs(), 2);
});

for (const how of [null, 'left', 'tab']) {
  test(`a copy known by its tab passes over a pane made with \`new\` that stands before its own (kept as: ${how})`, async () => {
    const p = pane(null, 3, { open: { blocks: [native(4, NEW), native(3)] } });
    told(p.tab, { slot: 'slot-3' });
    if (how) stay(p, { 4: how });
    await world.advance(5000);
    assert.equal(p.agent.paneId, ids.pane(3));
    assert.equal(p.agent.speaks, true);
    assert.equal(standIns(of(4)).length, 0);
  });
}

test('a press named the spare pane before its own: that name is not gone by', async () => {
  for (const how of [null, 'left', 'tab']) {
    forgetAll();
    world.reset();
    const p = pane(null, 3, { open: { blocks: [native(4, NEW), native(3)] } });
    told(p.tab, { slot: 'slot-3' });
    if (how) stay(p, { 4: how });
    p.view.keyboard = { paneId: ids.pane(4) };
    await world.advance(10000);
    assert.equal(p.agent.paneId, ids.pane(3), `kept as: ${how}`);
    assert.equal(p.agent.speaks, true);
    assert.equal(standIns(of(4)).length, 0);
  }
});

test('a copy that went on by its tab finds no pane until its tab says which stays so; then that one', async () => {
  const p = pane(null, 3, { open: { blocks: [native(3, NEW)] } });
  told(p.tab, { slot: 'slot-3' });
  await world.advance(5000);
  assert.equal(p.agent.paneId, null);
  assert.equal(runs(), 0);
  assert.equal(p.agent.speaks, false, 'the pane rings for itself meanwhile');
  stay(p, { 3: 'tab' });
  await world.advance(30000);
  assert.equal(p.agent.paneId, ids.pane(3));
  assert.equal(p.agent.speaks, true);
  assert.equal(standIns(of(3)).length, 1);
});

test('a second pane comes to stay by the tab, before the first: the stand-in stays where it is, and is found there when every copy is made anew', async () => {
  const other = pane(null, 1);
  const p = pane(null, 3, { open: { blocks: [native(3, NEW)] } });
  told(p.tab, { slot: 'slot-3' });
  stay(p, { 3: 'tab' });
  await world.advance(5000);
  assert.equal(p.agent.paneId, ids.pane(3));
  const first = standIn(of(3)).address;
  // The second, as the split key leaves it: before the first in the tab, on no agent list.
  world.children(p.tab).unshift(native(4, NEW));
  world.changed(world.machine(null), true);
  stay(p, { 3: 'tab', 4: 'tab' });
  await world.advance(600000, 5000);
  assert.deepEqual([standIns(of(3)).length, standIns(of(4)).length], [1, 0]);
  assert.deepEqual(
    tabsOwn(docOf(), null, p.tab),
    [ids.pane(3)],
    'the one a copy holds'
  );
  // (Held, whatever the app's list has of its stand-in: one just started is not in it.)
  world.terms.get(first).listed = false;
  assert.deepEqual(tabsOwn(docOf(), null, p.tab), [ids.pane(3)]);
  world.terms.get(first).listed = true;
  // The mod's files are saved: no copy holds a pane, and the stand-in lives.
  forgetAll();
  world.agents.length = 0;
  assert.deepEqual(
    tabsOwn(docOf(), null, p.tab),
    [ids.pane(3)],
    'the one a stand-in lives for'
  );
  const again = new Agent(p.view, world.cx());
  world.agents.push(again, new Agent(other.view, world.cx()));
  const before = runs();
  await world.advance(600000, 5000);
  assert.equal(again.paneId, ids.pane(3));
  assert.equal(again.address, first);
  assert.equal(again.speaks, true);
  assert.equal(runs(), before, 'none started');
  assert.equal(standIns(of(4)).length, 0);
  // That stand-in is gone with its machine's last start: the first of them, then.
  forgetAll();
  world.agents.length = 0;
  world.terms.delete(first);
  assert.deepEqual(tabsOwn(docOf(), null, p.tab), [ids.pane(4)]);
});

test('what a tab without any such pane has is as before: every pane opened without a slot, none with one', () => {
  const at = world.open(null, 3, {
    blocks: [
      native(3),
      native(5, { slot: 'x' }),
      native(6),
      native(7, { slot: 'y', from: ids.pane(8) }),
    ],
  });
  assert.deepEqual(tabsOwn(docOf(), null, at.tab), [ids.pane(3), ids.pane(6)]);
  assert.deepEqual(tabsOwn(docOf(), null, bare(at.tab)), [
    ids.pane(3),
    ids.pane(6),
  ]);
});
