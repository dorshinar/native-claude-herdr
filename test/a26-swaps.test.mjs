// tools/test.sh node test/a26-swaps.test.mjs
// What a fresh walk of pass 26 found (two panes of one conversation, the new table's
// seed 80, shrunk to: newTab, pair, wait, swap, swap; on main at 13be713 too): two
// panes traded into two stand-ins' places in one moment, before either was traded
// back. A pane in a stand-in's place has no room and cannot be seen; the stand-in's
// copy trades the two back (standin.js `traded`), and it knew whom to trade with by
// there being ONE pane in a place sized in px. With two, each copy found "not clear
// who has that place", and both panes had no room for good. Now a stand-in whose own
// pane is among them trades with its own pane: whoever had whose place, every pane
// ends with room and every stand-in's block with none. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { once } from './stubs/a24-walk.mjs';
import { native, standIn } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { traded } = await import('../mod/standin.js');

beforeEach(() => {
  forgetAll();
  world.reset();
});

function copyOf(tab, slot) {
  world.paneProps = { slot };
  const view = world.view({ tab, slot });
  world.paneProps = {};
  const cx = world.cx();
  const agent = new Agent(view, cx);
  world.agents.push(agent);
  return { view, agent, cx };
}
// Every pane of the tab has room, and every stand-in's block has none.
function sound(tab) {
  for (const block of world.children(tab)) {
    if (block.content.mod)
      assert.ok(
        block.size?.px !== 0 && block.max !== 0,
        `pane ${block.id.slice(-1)} has room: ${JSON.stringify(block.size)}`
      );
    else
      assert.deepEqual(
        [block.size, block.max],
        [{ px: 0 }, 0],
        `the block of ${block.content.terminal} has none`
      );
  }
}

test('26A5: the walk that found it (two swaps on end, shrunk to five acts): every pane has room', async () => {
  const fails = await once(
    [
      ['newTab', 0],
      ['pair', 1685420079],
      ['wait', 1587764086],
      ['swap', 818699980],
      ['swap', 1628290358],
    ],
    { drop: true, lag: null }
  );
  assert.deepEqual(fails, []);
});

test('26A5: `traded`: with two panes in places sized in px the stand-in trades with its own pane; with one, with that one as before; with two and its own not among them, with nobody', () => {
  const pane = (n, size) => ({
    type: 'block',
    id: ids.pane(n),
    content: { mod: 'my-claude', props: {} },
    ...(size ? { size } : {}),
  });
  const block = (n, terminal, size) => ({
    type: 'block',
    id: ids.pane(900 + n),
    content: { terminal },
    max: 0,
    ...(size ? { size } : {}),
  });
  const doc = kids => ({
    spaces: [
      {
        id: 's',
        tabs: [{ id: 't', root: { type: 'row', id: 't', children: kids } }],
      },
    ],
  });
  const both = doc([
    pane(1, { px: 0 }),
    block(1, 't1'),
    pane(2, { px: 0 }),
    block(2, 't2'),
  ]);
  const all = ['t1', 't2'];
  assert.deepEqual(traded(both, 't', 't1', all, ids.pane(1)), {
    standIn: ids.pane(901),
    other: ids.pane(1),
  });
  assert.deepEqual(traded(both, 't', 't2', all, ids.pane(2)), {
    standIn: ids.pane(902),
    other: ids.pane(2),
  });
  assert.equal(traded(both, 't', 't1', all), null, 'no pane named: as before');
  assert.equal(
    traded(both, 't', 't1', all, ids.pane(7)),
    null,
    'not among them'
  );
  const one = doc([
    pane(1),
    block(1, 't1'),
    pane(2, { px: 0 }),
    block(2, 't2', { px: 0 }),
  ]);
  assert.deepEqual(traded(one, 't', 't1', all, ids.pane(1)), {
    standIn: ids.pane(901),
    other: ids.pane(2),
  });
});

test('26A5: two panes are traded into stand-ins’ places in one moment (one into its own stand-in’s, one into another pane’s): both have room again, and at rest nothing is asked', async () => {
  const at = world.open(null, 1, {
    blocks: [1, 2, 3].map(n => native(n, { slot: `c${n}` })),
  });
  for (const n of [1, 2, 3]) copyOf(at.tab, `c${n}`);
  await world.advance(12000);
  const blockOf = n =>
    world
      .children(at.tab)
      .find(
        b =>
          b.content.terminal ===
          standIn({ machine: null, pane: ids.pane(n) }).address
      );
  assert.ok(
    blockOf(1) && blockOf(2) && blockOf(3),
    'the test: three stand-ins'
  );
  sound(at.tab);
  world.swap(ids.pane(1), blockOf(1).id);
  world.swap(ids.pane(3), blockOf(2).id);
  await world.advance(90000);
  sound(at.tab);
  const before = world.log.length;
  await world.advance(180000);
  assert.equal(world.log.length, before, 'at rest');
});
