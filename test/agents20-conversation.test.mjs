// tools/test.sh node test/agents20-conversation.test.mjs
// 11A3: a pane is told its name by a press (keyboard.js `pressed`: the pane the app
// names as focused 120 ms later), and where the focus moved within that moment the
// name is another pane's: one of ANOTHER conversation here. `holder`, `anothersOwn`
// and the keyboard's `standsFor` asked no conversation: the copy with the wrong name
// made that pane's own and only copy let go (`reclaim`, `giveBack`), and that copy
// handed no keyboard on from its stand-in while the other "knew the pane for its own":
// a jump to that agent left the keys in the zero-size terminal until the copy with
// the wrong name next looked (its log being read, a failure's five minutes). A name
// counts among the copies of one conversation only; and a name whose pane a copy of
// another conversation holds is not this pane's. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { native, shown, standIn } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');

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
function jumpTo(pane) {
  const standsIn = shown(pane);
  world.focus = { pane: standsIn.pane, terminal: standsIn.terminal };
}
async function seconds(n, copies) {
  for (let second = 0; second < n; second += 1) {
    await world.advance(1000);
    for (const copy of copies) copy.agent.keys.frame(copy.cx);
    await world.advance(200, 10);
  }
}
const focuses = () => world.ran.filter(([name]) => name === 'pane.focus');
const calls = () =>
  ['doc.get', 'feed', 'hc run', 'hc kill'].map(w => world.count(w));
// A pane of conversation "z" in one tab and one of conversation "a" in another.
function twoTalks() {
  const z = world.open(null, 1, { blocks: [native(1, { slot: 'z' })] });
  const a = world.open(null, 2, { blocks: [native(2, { slot: 'a' })] });
  return { z, a };
}

test('11A3: a copy that holds no pane, may not look, and was told the name of a pane of another conversation: that pane’s own copy is not made to let go, and hands the keyboard on from its stand-in', async () => {
  const { z, a } = twoTalks();
  const o = copyOf(z.tab, 'z');
  await world.advance(30000);
  assert.equal(o.agent.paneId, z.pane);
  const held = o.agent.at;
  const n = copyOf(a.tab, 'a');
  n.agent.retryAt = world.now + 240000; // a failure put its next look off
  n.view.keyboard = { paneId: z.pane }; // the press that named it the other pane
  const before = calls();
  await world.advance(3000);
  assert.equal(o.agent.at, held, 'never let go of');
  assert.equal(o.agent.address, standIn(z).address);
  assert.deepEqual(calls(), before, 'and nothing looked for again');
  jumpTo(z);
  await seconds(5, [n, o]);
  assert.ok(o.view.took > 0, 'into the pane that is meant');
  assert.equal(n.view.took, 0);
  assert.ok(focuses().every(([, to]) => to.pane === z.pane));
  // The name is not the pane's own, from that tick on; its look finds its own pane.
  assert.equal(n.agent.own, null);
  n.agent.retryAt = 0;
  await world.advance(20000);
  assert.equal(n.agent.paneId, a.pane);
  assert.equal(o.agent.at, held);
  assert.equal(world.count('hc kill'), 0);
  assert.equal(world.count('hc run'), 2);
});

test('11A3: a copy that holds its own pane and is told the name of a pane of another conversation keeps its pane and its stand-in, and neither copy lets go', async () => {
  const { z, a } = twoTalks();
  const o = copyOf(z.tab, 'z');
  const n = copyOf(a.tab, 'a');
  await world.advance(30000);
  const [heldO, heldN] = [o.agent.at, n.agent.at];
  assert.equal(n.agent.paneId, a.pane);
  n.agent.retryAt = world.now + 240000;
  n.view.keyboard = { paneId: z.pane };
  const before = calls();
  await world.advance(3000);
  assert.equal(o.agent.at, heldO);
  assert.equal(
    n.agent.at,
    heldN,
    'its own pane is not let go of for that name'
  );
  assert.equal(n.agent.address, standIn(a).address);
  assert.deepEqual(calls(), before);
  for (const [pane, copy, other] of [
    [z, o, n],
    [a, n, o],
  ]) {
    const took = [copy.view.took, other.view.took];
    jumpTo(pane);
    await seconds(4, [n, o]);
    assert.ok(copy.view.took > took[0], 'each agent into its own pane');
    assert.equal(other.view.took, took[1]);
  }
  // A press that names it rightly after that is taken.
  n.view.keyboard = { paneId: a.pane };
  assert.equal(n.agent.own, a.pane);
  await world.advance(300000);
  assert.equal(n.agent.at, heldN);
  assert.equal(world.count('hc kill'), 0);
  assert.equal(world.count('hc run'), 2);
});

test('11A3: the other conversation’s copy looks only after that press: it takes its pane, and hands the keyboard on; the copy with the wrong name hands its own agent on again as soon as that pane is held', async () => {
  const { z, a } = twoTalks();
  const n = copyOf(a.tab, 'a');
  await world.advance(30000);
  assert.equal(n.agent.paneId, a.pane);
  const o = copyOf(z.tab, 'z');
  o.view.session.behind = true; // its log is being read: it has not looked
  n.agent.retryAt = world.now + 240000;
  n.view.keyboard = { paneId: z.pane };
  await world.advance(3000);
  assert.equal(o.agent.paneId, null);
  o.view.session.behind = false;
  await world.advance(8000);
  assert.equal(o.agent.paneId, z.pane);
  jumpTo(z);
  await seconds(4, [n, o]);
  assert.ok(o.view.took > 0, 'into the pane that is meant');
  assert.equal(n.view.took, 0);
  assert.equal(n.agent.own, null, 'the name was another conversation’s pane');
  jumpTo(a);
  await seconds(4, [o, n]);
  assert.ok(n.view.took > 0, 'its own agent, though it may not look yet');
  assert.equal(world.count('hc kill'), 0);
});

test('11A3: two conversations with two panes each in one tab: a wrong name from the other conversation steers no copy to another pane of its own', async () => {
  const z = world.open(null, 1, {
    blocks: [native(1, { slot: 'z' }), native(3, { slot: 'z' })],
  });
  const a = world.open(null, 2, { blocks: [native(2, { slot: 'a' })] });
  const n = copyOf(a.tab, 'a');
  await world.advance(30000);
  n.agent.retryAt = world.now + 240000;
  n.view.keyboard = { paneId: z.pane }; // the first pane of the other conversation
  await world.advance(2000);
  // The first copy of "z" to look takes its first pane, as it would have.
  const first = copyOf(z.tab, 'z');
  await world.advance(8000);
  assert.equal(first.agent.paneId, z.pane);
});
