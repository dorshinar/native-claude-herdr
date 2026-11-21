// tools/test.sh node test/agents20-close.test.mjs
// 11A5: what `close` answers (`gone`: true when it is the pane that closes, not the
// app) went by the pane the copy holds, and for a copy that holds none by the pane of
// the first stand-in of its conversation in the app's list: another pane's, with two
// panes of one conversation. The answer is acted on only where an attach that was out
// comes back with a stand-in (`leave`), and that is past the look that set the copy's
// pane: so it goes by the pane the copy holds alone, and a copy that holds none says
// nothing of a pane it never found. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { absent, native, pane, standIn, standIns } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { LABEL } = await import('../mod/standin.js');

beforeEach(() => {
  forgetAll();
  world.reset();
});

const SLOT = 'both';
function copyOf(tab = null) {
  world.paneProps = { slot: SLOT };
  const view = world.view({ tab, slot: SLOT });
  world.paneProps = {};
  const cx = world.cx();
  const agent = new Agent(view, cx);
  world.agents.push(agent);
  return { view, agent, cx };
}
const alive = () =>
  world
    .live(null)
    .filter(t => t.labels[LABEL])
    .map(t => t.labels[LABEL].slice(-1))
    .sort()
    .join(' ');

test('11A5: the app quits under a copy that never looked, while another pane of its conversation is gone from the list: what stood for that pane ends, and the answer is not "this pane closed"', async () => {
  // Two panes of the conversation in two tabs, each with its stand-in from before; the
  // first was closed while no copy ran, and what stood for it is still there.
  const first = absent(null, 1, SLOT, { said: 'idle', props: { slot: SLOT } });
  const second = absent(null, 2, SLOT, { said: 'idle', props: { slot: SLOT } });
  await world.advance(1500);
  world.closePane(first.pane);
  const copy = copyOf(second.tab);
  copy.view.session.behind = true; // its log is being read: it has not looked
  await world.advance(2000);
  assert.equal(copy.agent.paneId, null);
  assert.equal(alive(), '1 2');
  world.agents.splice(world.agents.indexOf(copy.agent), 1);
  const gone = copy.agent.close(copy.cx);
  await world.advance(300, 20);
  assert.equal(await gone, false, 'its own pane is listed: the app closes');
  assert.equal(alive(), '2', 'the other pane’s, which is gone, ended all the same');
  assert.equal(world.count('hc kill'), 1);
});

test('11A5: a copy that closes with its pane while its first look is out starts nothing when the look comes back; one whose stand-in is being started ends it', async () => {
  for (const held of ['doc.get', 'hc run']) {
    forgetAll();
    world.reset();
    const at = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
    await world.advance(1500);
    const release = world.hold(held);
    const copy = copyOf(at.tab);
    await world.advance(3000);
    assert.equal(copy.agent.busy, true, 'the look is out');
    assert.equal(Boolean(copy.agent.paneId), held === 'hc run');
    world.closePane(at.pane);
    world.agents.splice(world.agents.indexOf(copy.agent), 1);
    const gone = copy.agent.close(copy.cx);
    await world.advance(300, 20);
    assert.equal(await gone, held === 'hc run', held);
    release();
    await world.advance(5000);
    assert.equal(world.count('hc run'), held === 'hc run' ? 1 : 0, held);
    assert.equal(standIns({ machine: null, pane: ids.pane(1) }).length, 0, held);
  }
});

// g25, g26 (tools/reviews/mutations-pass11.tsv).
test('the app quits under a copy that holds its pane: the pane is still listed at every look, the answer is "not this pane", and its stand-in stays; a pane that closes answers yes', async () => {
  const stays = pane(null, 1);
  const closes = pane(null, 2);
  await world.advance(30000);
  assert.ok(stays.agent.paneId && closes.agent.paneId);
  const [kept, ended] = [standIn(stays), standIn(closes)];
  world.agents.length = 0;
  const quit = stays.agent.close(stays.cx);
  world.closePane(closes.pane);
  const closed = closes.agent.close(closes.cx);
  await world.advance(300, 20);
  assert.deepEqual([await quit, await closed], [false, true]);
  assert.deepEqual([kept.state, ended.state], ['live', 'gone']);
});

test('a copy that holds nothing and has nothing out answers at once: no look is waited for', async () => {
  const at = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  await world.advance(1500);
  const copy = copyOf(at.tab);
  copy.view.session.behind = true; // its log is being read: it has not looked
  await world.advance(2000);
  assert.deepEqual([copy.agent.paneId, copy.agent.address, copy.agent.busy], [null, null, false]);
  world.closePane(at.pane);
  world.agents.splice(world.agents.indexOf(copy.agent), 1);
  let said;
  void copy.agent.close(copy.cx).then(answer => (said = answer));
  // (The clock stands: the app gives a closing pane a quarter of a second.)
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(said, false);
});
