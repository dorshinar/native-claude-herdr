// tools/test.sh node test/a26b-gone.test.mjs
// 26A9: what a fresh walk found once every order of a tab was looked into (two panes
// of one conversation, seed 82100139: calls held, a swap, the mod loaded anew, the
// calls let go). A copy that closed while its look into the order was out went on
// with the answer when it came: it asked the app for its trade all the same. Two
// such copies (the stand-in's own, and the pane's that sat in its place) asked for
// the same trade, one after the other: the one swap that is asked "once for a
// document, whoever of the copies asks" is counted by the copy that asked, and a
// copy that is gone no longer counts (agent.js `trades`). The second swap traded
// the two the wrong way again. `attach` and `left` let go of their answer when the
// copy has closed; `settle` and the watch of a written block (`probe`) did not.
// (Whether the app lets a closed pane's calls answer at all is not known: at a
// reload of the mod its own words are that it strands the old module's tasks. The
// walk has both: the calls of a closed pane never answer on its even seeds.)
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  SLOT,
  layoutWrites,
  native,
  pane,
  unreadable,
} from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { LABEL, MADE, MAKE } = await import('../mod/standin.js');

beforeEach(() => {
  forgetAll();
  world.reset();
});

const P = n => ids.pane(n);
const own = (n, terminal) => ({
  type: 'block',
  id: P(n),
  content: { terminal },
  size: { px: 0 },
  max: 0,
});
function standsFor(n, address, slot) {
  world.terms.set(address, {
    address,
    machine: null,
    state: 'live',
    labels: { [LABEL]: P(n), [SLOT]: slot, [MADE]: String(MAKE) },
    created_ms: world.now,
    heard: ['s state=idle:app=claude-code', 't Claude Code'],
    fifo: true,
  });
}
function copyOf(tab, slot) {
  world.paneProps = { slot };
  const view = world.view({ tab, slot });
  world.paneProps = {};
  const cx = world.cx();
  const agent = new Agent(view, cx);
  world.agents.push(agent);
  return { view, agent, cx };
}
const closed = copy => {
  world.agents.splice(world.agents.indexOf(copy.agent), 1);
  void copy.agent.close(copy.cx);
};
const shape = tab =>
  world
    .children(tab)
    .map(
      b =>
        `${b.content.terminal ?? b.id.slice(-1)}${b.size ? JSON.stringify(b.size) : ''}${b.max === 0 ? ' max0' : ''}`
    );
const swaps = () => world.ran.filter(([name]) => name === 'pane.swap').length;

test('26A9: two copies that closed while their looks into the order were out ask no trade when the answers come; the copies made anew trade the two back, once', async () => {
  standsFor(1, 't5', 'one');
  standsFor(2, 't6', 'two');
  const at = world.open(null, 1, {
    blocks: [
      own(905, 't5'),
      native(1, { slot: 'one' }),
      native(2, { slot: 'two' }),
      own(906, 't6'),
    ],
  });
  const first = [copyOf(at.tab, 'one'), copyOf(at.tab, 'two')];
  await world.advance(10000);
  assert.deepEqual(
    first.map(c => c.agent.address),
    ['t5', 't6']
  );
  // The core does not answer a read, and he trades pane 2 with the block of pane 1's
  // stand-in: both copies look into the order (the stand-in's own, and the pane's).
  const release = world.hold('doc.get');
  world.swap(P(2), P(905));
  const his = ['2{"px":0}', '1', 't5 max0', 't6{"px":0} max0'];
  assert.deepEqual(shape(at.tab), his);
  await world.advance(1000);
  assert.deepEqual(
    first.map(c => c.agent.busy),
    [true, true]
  );
  // The mod's files are saved: both copies close. Then the core answers.
  first.forEach(closed);
  forgetAll();
  release();
  await world.advance(5000);
  assert.equal(swaps(), 0, 'no trade by a copy that is gone');
  assert.deepEqual(shape(at.tab), his);
  // The copies made anew look into the first order they see.
  copyOf(at.tab, 'one');
  copyOf(at.tab, 'two');
  await world.advance(10000);
  assert.equal(swaps(), 1);
  assert.deepEqual(shape(at.tab), [
    't5{"px":0} max0',
    '1',
    '2',
    't6{"px":0} max0',
  ]);
});

test('26A9: nor does the watch of a block it wrote: a copy that closed while its read was out takes no block out of a layout the app cannot read', async () => {
  world.machine('far');
  const p = pane('far', 1);
  await world.advance(1000);
  assert.equal(layoutWrites(), 1);
  // The app can no longer read that machine's layout, and the machine answers: after
  // ten seconds of that the block would come out (agent.js `probe`).
  unreadable('far');
  await world.advance(8000);
  assert.equal(layoutWrites(), 1);
  const release = world.hold('doc.get');
  await world.advance(4000);
  assert.equal(p.agent.busy, true, 'a read of the watch is out');
  closed(p);
  release();
  await world.advance(5000);
  assert.equal(layoutWrites(), 1, 'no write by a copy that is gone');
});
