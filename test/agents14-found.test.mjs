// tools/test.sh node test/agents14-found.test.mjs
// 8A2: a stand-in the app does not list yet is found by `hc get`, whose answer has no
// word for what the stand-in says. That read as "idle": with the conversation cut off
// while the app was closed the pane was not told that what stood for it still said a
// turn ran (main.js `stoodBusy`), and told "idle": the working-to-Done ring 7A2 removed.
// 8A3: a log nobody writes whose link dropped before the word on its turn counted as
// read to its end. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { absent, pane, standIn } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { mayBeBusy } = await import('../mod/standin.js');
const { readToEnd } = await import('../mod/states.js');

beforeEach(() => {
  forgetAll();
  world.reset();
});
const states = terminal =>
  terminal.heard.filter(line => line.startsWith('s ')).map(line => line.match(/state=(\w+)/)[1]);

// The app starts on a conversation that was cut off meanwhile: the pane's own word is
// "idle" (no news of a cut it did not see) unless it hears that its stand-in still said
// a turn ran (main.js `stoodBusy`: "blocked" where nobody looks).
function restarted(a) {
  const view = world.view({ tab: a.tab, slot: 'slot-1' });
  view.drawnAt = -100000; // not looked at
  view.stoodBusy = () => {
    view.stood += 1;
    view.status = 'blocked';
  };
  const agent = new Agent(view, world.cx());
  world.agents.push(agent);
  return view;
}

for (const late of [false, true])
  test(`8A2: a stand-in that says "working" over a conversation cut off while the app was closed is heard of, the app's list of terminals ${late ? 'coming late' : 'being there'}`, async () => {
    const a = absent(null, 1, 'slot-1', { said: 'working' });
    if (late) a.terminal.listed = false;
    const view = restarted(a);
    await world.advance(4000);
    if (late) assert.ok(world.count('hc get') > 0, 'found by asking the core');
    a.terminal.listed = true;
    await world.advance(30000);
    assert.equal(view.stood, 1);
    assert.deepEqual(states(a.terminal), ['working', 'blocked'], 'never "idle"');
    assert.equal(world.count('hc run'), 0);
  });

test('8A2: a stand-in the app lists as saying "idle" is at rest: nothing is heard of', async () => {
  const a = absent(null, 1, 'slot-1', { said: 'idle' });
  const view = restarted(a);
  await world.advance(30000);
  assert.equal(view.stood, 0);
  assert.deepEqual([...new Set(states(a.terminal))], ['idle']);
});

test('8A2: a state nobody said is not "idle"', () => {
  assert.equal(mayBeBusy(undefined), true);
  assert.equal(mayBeBusy(null), true);
  assert.equal(mayBeBusy('working'), true);
  assert.equal(mayBeBusy('blocked'), true);
  assert.equal(mayBeBusy('idle'), false);
  assert.equal(mayBeBusy('done'), false);
});

test('8A3: a log nobody writes is read to its end only once the session said what became of its turn', () => {
  const session = link => ({ snapshotAt: 1, behind: false, deadLog: true, link });
  assert.equal(readToEnd(session('live')), false);
  // The read after its last piece failed: the link dropped with the word still out.
  assert.equal(readToEnd(session('offline')), false);
  assert.equal(readToEnd(session('connecting')), false);
  assert.equal(readToEnd(session('stopped')), true);
  // A log somebody writes: whatever the link says.
  for (const link of ['live', 'offline', 'connecting', 'stopped'])
    assert.equal(readToEnd({ ...session(link), deadLog: false }), true, link);
});

test('8A3: the link drops over a log nobody writes whose last piece ends in a turn: "working" is not told', async () => {
  const p = pane(null, 1);
  await world.advance(8000);
  const terminal = standIn(p);
  assert.deepEqual(states(terminal), ['idle']);
  Object.assign(p.view.session, { deadLog: true, link: 'offline' });
  p.view.status = 'working';
  await world.advance(20000);
  assert.deepEqual(states(terminal), ['idle']);
  // The link is back, and the session says what became of the turn: cut off, unseen.
  p.view.session.link = 'stopped';
  p.view.status = 'blocked';
  await world.advance(5000);
  assert.deepEqual(states(terminal), ['idle', 'blocked']);
});
