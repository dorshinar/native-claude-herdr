// tools/test.sh node test/a18-absent.test.mjs
// 18A2, case by case against the fake core: which panes without a slot are a tab's
// conversation's (agentabsent.js `tabsOwn`), for a pane that runs and stands for those
// that do not (`standFor`) and for a copy that looks for its own pane (agent.js
// `locate`). A pane a split key made (`new`, no slot) is none, whatever became of it:
// it holds no conversation for as long as it is there (newpane.js).
// The real pane and the real newpane.js together: test/new18-agent.test.mjs.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  SLOT,
  native,
  pane,
  standIn,
  standIns,
  told,
} from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const { tabsOwn } = await import('../mod/agentabsent.js');

const NEW = { new: true };
// A tab not shown since the app started: `blocks` as its panes were opened, and what
// the tab's conversation goes by.
const unshown = (n, blocks, slot = `slot-${n}`) => {
  const at = world.open(null, n, { blocks });
  told(at.tab, { slot });
  return { ...at, machine: null };
};
const of = n => ({ machine: null, pane: ids.pane(n) });
const runs = () => world.log.filter(e => e.what === 'hc run').length;

beforeEach(() => {
  forgetAll();
  world.reset();
});

test('a pane made with `new` that does not run, alone in its tab: nothing stands for it, and it is asked about once', async () => {
  pane(null, 1);
  unshown(3, [native(3, NEW)]);
  await world.advance(120000);
  assert.equal(runs(), 1, 'the one of the pane that runs');
  assert.equal(standIns(of(3)).length, 0);
  const reads = world.count('doc.get');
  await world.advance(3600000, 5000);
  assert.equal(standIns(of(3)).length, 0);
  assert.equal(world.count('doc.get'), reads);
});

test('a pane whose place is taken: nothing stands for it, and it is not asked about again; the pane in its place has its own', async () => {
  pane(null, 1);
  unshown(3, [
    native(3, NEW),
    native(9, { slot: 'slot-9', from: ids.pane(3) }),
  ]);
  await world.advance(120000);
  assert.equal(standIns(of(3)).length, 0);
  assert.equal(standIns(of(9)).length, 1, 'the pane in its place has its own');
  const reads = world.count('doc.get');
  await world.advance(3600000, 5000);
  assert.equal(standIns(of(3)).length, 0);
  assert.equal(world.count('doc.get'), reads);
});

test('two panes made with `new` in one tab, neither running: no stand-in', async () => {
  pane(null, 1);
  unshown(3, [native(3, NEW), native(4, NEW)]);
  await world.advance(600000, 5000);
  assert.deepEqual([standIns(of(3)).length, standIns(of(4)).length], [0, 0]);
  assert.equal(runs(), 1);
});

test("beside a pane opened without props, a pane made with `new`: only the tab's own pane is stood for", async () => {
  pane(null, 1);
  unshown(3, [native(4, NEW), native(3)]);
  await world.advance(600000, 5000);
  assert.deepEqual([standIns(of(3)).length, standIns(of(4)).length], [1, 0]);
  assert.equal(standIn(of(3)).labels[SLOT], 'slot-3');
  assert.equal(runs(), 2);
});

test('a copy known by its tab passes over a pane made with `new` that stands before its own', async () => {
  const p = pane(null, 3, { open: { blocks: [native(4, NEW), native(3)] } });
  told(p.tab, { slot: 'slot-3' });
  await world.advance(5000);
  assert.equal(p.agent.paneId, ids.pane(3));
  assert.equal(p.agent.speaks, true);
  assert.equal(standIns(of(4)).length, 0);
});

test('a press named the pane made with `new` before its own: that name is not gone by', async () => {
  const p = pane(null, 3, { open: { blocks: [native(4, NEW), native(3)] } });
  told(p.tab, { slot: 'slot-3' });
  p.view.keyboard = { paneId: ids.pane(4) };
  await world.advance(10000);
  assert.equal(p.agent.paneId, ids.pane(3));
  assert.equal(p.agent.speaks, true);
  assert.equal(standIns(of(4)).length, 0);
});

test('a copy known by its tab, in a tab whose only pane of the mod was made with `new`: it finds no pane, and starts no stand-in', async () => {
  const p = pane(null, 3, { open: { blocks: [native(3, NEW)] } });
  told(p.tab, { slot: 'slot-3' });
  await world.advance(60000);
  assert.equal(p.agent.paneId, null);
  assert.equal(runs(), 0);
  assert.equal(p.agent.speaks, false, 'the pane rings for itself');
});

test("a tab's own panes, by their props: every pane opened without a slot but one made with `new`", () => {
  assert.deepEqual(
    [{}, { cwd: '/w' }, NEW, { new: true, cwd: '/w' }, { slot: 'x' }, { slot: 'y', from: ids.pane(8) }, { slot: 'z', new: true }].map(
      tabsOwn
    ),
    [true, true, false, false, false, false, false]
  );
});
