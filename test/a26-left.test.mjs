// tools/test.sh node test/a26-left.test.mjs
// 26A2: a copy whose pane is gone from the app's list and from the document (agent.js
// `left`: two panes of one conversation, taken in the order their copies looked; he
// closes the one this copy took, and what the closing pane's own copy asked in its
// last quarter second did not land). With `left()` made a no-op every walk of pass
// 25 was green: any other conversation's copy ends the orphan at its sweep, and the
// closing copy ends it itself where its asks land. The walk's clause is `strand`
// (stubs/a24-walk.mjs; the plant `left` dies on it in test/a24-walk.test.mjs); here
// the same by hand, with the time it takes: the copy's next look, not its next sweep
// (`missing`: for twenty seconds the pane that was left had nobody to tell its
// stand-in, and a jump to its agent left the keyboard there). On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { native, standIns } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { LABEL } = await import('../mod/standin.js');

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
const alive = () =>
  world
    .live(null)
    .filter(t => t.labels[LABEL])
    .map(t => t.labels[LABEL].slice(-1))
    .sort()
    .join(' ');
const said = pane =>
  standIns({ machine: null, pane }).map(
    t => t.heard.findLast(l => l.startsWith('s state=')).match(/state=(\w+)/)[1]
  );
// Two panes of the slot alone in the app; the right pane's copy looks first: each
// holds the other's pane, with a stand-in for it. Rested past the first sweep.
async function crossed() {
  const at = world.open(null, 1, {
    blocks: [native(1, { slot: SLOT }), native(2, { slot: SLOT })],
  });
  const left = { tab: at.tab, pane: at.pane };
  const right = { tab: at.tab, pane: ids.pane(2) };
  const inRight = copyOf(at.tab);
  await world.advance(3000);
  const inLeft = copyOf(at.tab);
  await world.advance(30000);
  assert.equal(inRight.agent.paneId, left.pane, 'the test: crossed');
  assert.equal(inLeft.agent.paneId, right.pane);
  assert.equal(alive(), '1 2');
  return { left, right, inLeft, inRight };
}
// He closes the left pane: its copy (which holds the right pane) closes with it, and
// what it asks in its last quarter second does not land.
function closedLost({ left, inLeft }) {
  world.closePane(left.pane);
  inLeft.agent.end = () => Promise.resolve(null);
  world.agents.splice(world.agents.indexOf(inLeft.agent), 1);
  void inLeft.agent.close(inLeft.cx);
}

test('26A2: the copy that is left held the pane he closed: within five looks nothing stands for the closed pane, the copy holds the pane that is left, and that pane’s stand-in says how it stands', async () => {
  const at = await crossed();
  closedLost(at);
  at.inRight.view.status = 'working';
  let looks = 0;
  while (looks < 30 && said(at.right.pane)[0] !== 'working') {
    await world.advance(1000);
    looks += 1;
  }
  assert.ok(looks <= 5, `${looks} looks until the pane that is left says how it stands`);
  assert.equal(alive(), '2', 'what stood for the closed pane ended');
  assert.equal(at.inRight.agent.paneId, at.right.pane);
  assert.deepEqual(said(at.right.pane), ['working']);
  // …and at rest nothing is asked.
  await world.advance(30000);
  const before = world.log.length;
  await world.advance(300000);
  assert.equal(world.log.length, before, 'at rest');
  assert.equal(alive(), '2');
});

test('26A2: a list that is without the pane while its machine’s document has it says nothing: no stand-in ends, and it is looked into ever more rarely', async () => {
  const at = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const only = copyOf(at.tab);
  await world.advance(30000);
  assert.equal(alive(), '1', 'the test: a pane alone with its stand-in');
  // (The app's list without the pane, its stand-in's block still in it: a list that
  // is late, or wrong. With another copy on the machine that copy's sweep judges
  // orphans by the list alone, as ever: a pane alone is asked after here.)
  const model = world.machine(null).model;
  const root = model.spaces[0].tabs[0].root;
  root.children = root.children.filter(b => b.id !== at.pane);
  const reads = world.count('doc.get');
  await world.advance(300000);
  assert.equal(world.count('hc kill'), 0);
  assert.equal(alive(), '1');
  assert.equal(only.agent.paneId, at.pane, 'it holds what it held');
  const asked = world.count('doc.get') - reads;
  assert.ok(asked >= 3 && asked <= 26, `${asked} reads in five minutes`);
});
