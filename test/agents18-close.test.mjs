// tools/test.sh node test/agents18-close.test.mjs
// 10A2: two panes of one conversation whose copies hold each other's pane (8A1), and
// the person closes one. The copy that closed with it judged by the pane it HELD: the
// other one, still listed, so nothing ended; the stand-in of the pane that was closed
// was left to the surviving copy's next sweep (up to 20 s). With the second pane closed
// before that, the survivor ended what it held and its own pane's stand-in lived on
// with nobody: an agent in Herdr's list for a pane that is gone. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { native, standIn, standIns, unreadable } from './stubs/agents.mjs';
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
// The pane closes, with the copy that is really in it.
function closes(pane, copy) {
  world.closePane(pane.pane);
  world.agents.splice(world.agents.indexOf(copy.agent), 1);
  return copy.agent.close(copy.cx);
}
// The app quits (or loads the mod anew): every copy closes, every pane stays listed.
function quits(copies) {
  for (const copy of copies) {
    world.agents.splice(world.agents.indexOf(copy.agent), 1);
    void copy.agent.close(copy.cx);
  }
}
const alive = () =>
  world
    .live(null)
    .filter(t => t.labels[LABEL])
    .map(t => t.labels[LABEL].slice(-1))
    .sort()
    .join(' ');
// Two panes of the slot side by side in one tab; the right pane's copy looks first:
// each holds the other's pane, with a stand-in for it. Rested past the first sweep.
async function crossed() {
  const at = world.open(null, 1, {
    blocks: [native(1, { slot: SLOT }), native(2, { slot: SLOT })],
  });
  const left = { tab: at.tab, pane: at.pane };
  const right = { tab: at.tab, pane: ids.pane(2) };
  const inRight = copyOf(at.tab);
  await world.advance(3000);
  const inLeft = copyOf(at.tab);
  await world.advance(8000);
  assert.equal(inRight.agent.paneId, left.pane);
  assert.equal(inLeft.agent.paneId, right.pane);
  await world.advance(25000);
  assert.equal(alive(), '1 2');
  return { left, right, inLeft, inRight };
}

for (const gap of [300, 2000, 15000, 30000])
  test(`10A2: both panes closed, ${gap / 1000} s apart: no stand-in is left`, async () => {
    const { left, right, inLeft, inRight } = await crossed();
    void closes(left, inLeft);
    await world.advance(gap, 20);
    void closes(right, inRight);
    await world.advance(300, 20);
    assert.equal(
      alive(),
      '',
      'both ended a moment after the second pane closed'
    );
    await world.advance(600000);
    assert.equal(alive(), '');
    assert.equal(world.count('hc run'), 2, 'and none was made meanwhile');
  });

test('10A2: the copy that closes with its pane ends what stands for that pane, though it held the other; the pane that is left keeps its own', async () => {
  const { left, right, inLeft, inRight } = await crossed();
  const kept = standIn(right).address;
  void closes(left, inLeft);
  await world.advance(300, 20);
  assert.equal(alive(), '2', 'at once, not at the next sweep');
  assert.equal(standIn(right).address, kept);
  // The copy that is left held the closed pane: it finds its own, and what stands there.
  await world.advance(60000);
  assert.equal(inRight.agent.paneId, right.pane);
  assert.equal(inRight.agent.address, kept);
  assert.equal(inRight.agent.error, null);
  assert.equal(alive(), '2');
  assert.equal(world.count('hc run'), 2, 'nothing made anew');
  assert.equal(
    world.count('hc kill'),
    1,
    'and one end asked for: by the pane that closed'
  );
});

test('10A2: an app that quits keeps every pane listed: no stand-in ends, of the pane a copy holds or of the other', async () => {
  const { inLeft, inRight } = await crossed();
  quits([inLeft, inRight]);
  await world.advance(300, 20);
  await world.advance(60000);
  assert.equal(alive(), '1 2');
  assert.equal(world.count('hc kill'), 0);
});

test('10A2: a copy that never found a stand-in of its own goes by the list as before: what stands for the pane that closed ends, the other stays', async () => {
  const { left, right, inLeft, inRight } = await crossed();
  // The mod is loaded anew, and the left pane is closed before its new copy has looked.
  quits([inLeft, inRight]);
  await world.advance(300, 20);
  forgetAll();
  const anew = copyOf(left.tab);
  assert.equal(anew.agent.address, null);
  void closes(left, anew);
  await world.advance(300, 20);
  assert.equal(alive(), '2');
  void right;
});

test('10A2: what stands for another pane is judged only by a list the app reads now: a pane another window made since is not in it, and its stand-in stays', async () => {
  const { left, inLeft, inRight } = await crossed();
  // The app cannot read the layout: its list of panes stays as it was.
  unreadable(null);
  await world.advance(2000);
  // Another window splits a third pane of the conversation off, and its copy there
  // makes a stand-in for it.
  const m = world.machine(null);
  world.children(left.tab).push(native(3, { slot: SLOT }));
  m.doc.version += 1;
  const address = `t${m.count++}`;
  world.terms.set(address, {
    address,
    machine: null,
    state: 'live',
    labels: { [LABEL]: ids.pane(3), 'my-claude.slot': SLOT },
    created_ms: world.now,
    heard: ['s state=idle:app=claude-code'],
    fifo: true,
  });
  assert.equal(alive(), '1 2 3');
  assert.ok(
    !world.panes().some(p => p.pane === ids.pane(3)),
    'not listed here'
  );
  quits([inLeft, inRight]);
  await world.advance(300, 20);
  assert.equal(alive(), '1 2 3');
  assert.equal(world.count('hc kill'), 0);
  assert.equal(standIns({ machine: null, pane: ids.pane(3) }).length, 1);
});
