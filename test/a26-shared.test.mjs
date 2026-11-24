// tools/test.sh node test/a26-shared.test.mjs
// 26A1: three panes of one conversation in one tab. A copy that finds every pane it can
// be held by another copy shares the first (agent.js `findIn`: two windows on one pane),
// and never looked again once its stand-in was shown. "Held" is a moment's word: where
// one of those copies was on its way from the pane it had taken to its own (it learned
// its name by a press while it was at work), the pane it left was nobody's for good:
// two copies told one stand-in, and the third pane's said "idle" through every turn.
// (The lens' walk: two panes of one conversation, seed 26900230; no hand makes it on
// purpose, the suite's fresh seeds do, once in about 1,900 walks.) On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { once } from './stubs/a24-walk.mjs';
import { native, standIns } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');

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
const CALLS = ['doc.get', 'feed', 'hc run', 'hc kill', 'doc.set'];
const calls = () => CALLS.map(what => world.count(what));
// What the stand-in of that pane was last told of its state.
const said = pane =>
  standIns({ machine: null, pane }).map(
    t => t.heard.findLast(l => l.startsWith('s state=')).match(/state=(\w+)/)[1]
  );

test('26A1: the walk that found it (two panes of one conversation, seed 26900230, shrunk to ten acts): every pane’s stand-in says how its conversation stands', async () => {
  const fails = await once(
    [
      ['newTab', 0],
      ['pair', 1604134947],
      ['press', 1768700316],
      ['pair', 2101752267],
      ['reload', 492717214],
      ['hold', 1919709480],
      ['wait', 1031515510],
      ['status', 558794103],
      ['wait', 1435247145],
      ['press', 468081165],
    ],
    { drop: true, lag: null }
  );
  assert.deepEqual(fails, []);
});

test('26A1: three panes of one conversation; a copy looks while another, which knows by a press that it is the third pane, is still at work for the second: it shares the first, and once that copy has gone to its own it takes the pane that was left', async () => {
  const at = world.open(null, 1, {
    blocks: [1, 2, 3].map(n => native(n, { slot: SLOT })),
  });
  const [one, two, three] = [1, 2, 3].map(n => ids.pane(n));
  const a = copyOf(at.tab);
  await world.advance(4000);
  const b = copyOf(at.tab);
  await world.advance(4000);
  assert.deepEqual([a.agent.paneId, b.agent.paneId], [one, two], 'the test');
  // A press in the third pane names it to its copy, which is at work at that moment.
  b.agent.busy = true;
  b.view.keyboard = { paneId: three };
  const c = copyOf(at.tab);
  await world.advance(4000);
  assert.equal(
    c.agent.paneId,
    one,
    'every pane was held or another’s own: the first is shared'
  );
  b.agent.busy = false;
  await world.advance(8000);
  assert.equal(b.agent.paneId, three, 'that copy went to its own');
  assert.deepEqual(
    [a, b, c].map(x => x.agent.paneId).sort(),
    [one, two, three],
    'each pane has one copy'
  );
  for (const x of [a, b, c]) x.view.status = 'working';
  await world.advance(8000);
  for (const pane of [one, two, three])
    assert.deepEqual(
      said(pane),
      ['working'],
      `the stand-in of ${pane.slice(-1)}`
    );
  // …and at rest nothing is asked.
  const before = calls();
  await world.advance(180000);
  assert.deepEqual(calls(), before, 'at rest');
});

test('26A1: two copies of ONE pane that know no name (a second window) share it as before: one stand-in, and nothing is asked at rest', async () => {
  const at = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const first = copyOf(at.tab);
  await world.advance(8000);
  const second = copyOf(at.tab);
  await world.advance(8000);
  assert.deepEqual(
    [first.agent.paneId, second.agent.paneId],
    [at.pane, at.pane],
    'the only pane there is'
  );
  assert.equal(standIns(at).length, 1);
  assert.equal(first.agent.address, standIns(at)[0].address);
  assert.equal(second.agent.address, standIns(at)[0].address);
  const before = calls();
  await world.advance(300000);
  assert.deepEqual(calls(), before, 'at rest');
  assert.equal(world.count('hc run'), 1);
  assert.equal(world.count('hc kill'), 0);
  // What it says is still told, by whichever copy.
  first.view.status = second.view.status = 'blocked';
  await world.advance(4000);
  assert.deepEqual(said(at.pane), ['blocked']);
});
