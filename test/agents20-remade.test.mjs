// tools/test.sh node test/agents20-remade.test.mjs
// 11A2: a copy makes a stand-in it finds anew once (an older make of the script, after
// an install that raises MAKE). With two panes of one conversation the copy that looked
// first took the other's pane, spent that one time there, and was then made to let go
// (`reclaim`, `giveBack`): on its own pane it found the old make and kept it, until the
// mod was next loaded anew. Once for each pane a copy holds, now. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { native } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { LABEL, MADE, MAKE } = await import('../mod/standin.js');

beforeEach(() => {
  forgetAll();
  world.reset();
});

const SLOT = 'both';
function copyOf(tab) {
  world.paneProps = { slot: SLOT };
  const view = world.view({ tab, slot: SLOT });
  world.paneProps = {};
  const cx = world.cx();
  const agent = new Agent(view, cx);
  world.agents.push(agent);
  return { view, agent, cx };
}
// Each stand-in that lives: the last letter of its pane and the make it says.
const makes = () =>
  world
    .live()
    .filter(t => t.labels[LABEL])
    .map(t => `${t.labels[LABEL].slice(-1)}:${t.labels[MADE] ?? 'none'}`)
    .sort()
    .join(' ');
// Two panes of the slot in one tab, each with a stand-in of the make before this one.
async function twoOld() {
  const m = world.machine(null);
  const old = n => {
    const address = `t${m.count++}`;
    world.terms.set(address, {
      address,
      machine: null,
      state: 'live',
      labels: {
        [LABEL]: ids.pane(n),
        'my-claude.slot': SLOT,
        [MADE]: String(MAKE - 1),
      },
      created_ms: world.now,
      heard: ['s state=idle:app=claude-code'],
      fifo: true,
    });
    return {
      type: 'block',
      id: ids.pane(900 + n),
      content: { terminal: address },
      size: { px: 0 },
      max: 0,
    };
  };
  const at = world.open(null, 1, {
    blocks: [
      native(1, { slot: SLOT }),
      native(2, { slot: SLOT }),
      old(1),
      old(2),
    ],
  });
  await world.advance(1500);
  return { tab: at.tab, left: at.pane, right: ids.pane(2) };
}

test('11A2: the copy that made the other pane’s stand-in anew and was then made to let go of that pane (the other knows it by name and may not look yet) makes its own pane’s anew too', async () => {
  const { tab, left, right } = await twoOld();
  const inRight = copyOf(tab); // looks first: takes the left pane
  await world.advance(2500);
  assert.equal(inRight.agent.paneId, left);
  assert.equal(world.count('hc kill'), 1, 'the left pane’s is made anew');
  const inLeft = copyOf(tab);
  inLeft.agent.retryAt = world.now + 30000;
  inLeft.view.keyboard = { paneId: left }; // a press in the left pane
  await world.advance(600000, 5000);
  assert.equal(inLeft.agent.paneId, left);
  assert.equal(inRight.agent.paneId, right);
  assert.equal(makes(), `1:${MAKE} 2:${MAKE}`);
  assert.equal(world.count('hc kill'), 2);
  assert.equal(world.count('hc run'), 2);
});

test('11A2: the same where both let go at once (a press in the left pane while its copy holds the right one, whose old stand-in still waits for its turn)', async () => {
  const { tab, left, right } = await twoOld();
  const inRight = copyOf(tab);
  await world.advance(2500);
  const inLeft = copyOf(tab);
  await world.advance(1500);
  assert.equal(inLeft.agent.paneId, right, 'crossed');
  assert.equal(makes(), `1:${MAKE} 2:${MAKE - 1}`, 'one at a time');
  inLeft.view.keyboard = { paneId: left };
  await world.advance(600000, 5000);
  assert.equal(inLeft.agent.paneId, left);
  assert.equal(inRight.agent.paneId, right);
  assert.equal(makes(), `1:${MAKE} 2:${MAKE}`);
  assert.equal(world.count('hc kill'), 2);
  assert.equal(world.count('hc run'), 2);
});

test('11A2: still once for a pane, whatever the labels say after: a copy that comes back to a pane whose stand-in it made anew keeps what is there', async () => {
  const { tab, left, right } = await twoOld();
  // What is started says no make at all (labels that cannot be read): outdated for good.
  world.onRun = terminal => {
    delete terminal.labels[MADE];
  };
  const x = copyOf(tab);
  await world.advance(8000);
  assert.equal(x.agent.paneId, left);
  assert.equal(world.count('hc kill'), 1);
  // The left pane's own copy knows it by name and may not look: x is made to let go,
  // takes the right pane, and makes that one's anew.
  const y = copyOf(tab);
  y.agent.retryAt = world.now + 3600000;
  y.view.keyboard = { paneId: left };
  await world.advance(30000);
  assert.equal(x.agent.paneId, right);
  assert.equal(world.count('hc kill'), 2);
  // The right pane's own copy the same: x has no pane left but one it shares, the
  // left one again, with the stand-in it made there.
  const z = copyOf(tab);
  z.agent.retryAt = world.now + 3600000;
  z.view.keyboard = { paneId: right };
  await world.advance(600000, 5000);
  assert.equal(x.agent.paneId, left);
  assert.equal(makes(), '1:none 2:none');
  assert.equal(world.count('hc kill'), 2, 'not a third time');
  assert.equal(world.count('hc run'), 2);
});
