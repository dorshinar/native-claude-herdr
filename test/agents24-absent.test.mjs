// tools/test.sh node test/agents24-absent.test.mjs
// 13A4: a pane opened without props that never told what it goes by cannot be stood
// for by a pane that runs (agentabsent.js `standFor`: "not counted as a try"): that
// pane's Agent is noted with the untold pane, so that it does not ask again. The note
// was a Set: an Agent that closed stayed in it, with its whole view, for as long as the
// app ran (the untold pane's entry goes only when a stand-in is made for it, or at
// `/agent on`). On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import { native, pane } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');

setFlagsFromString('--expose-gc');
const collect = runInNewContext('gc');

beforeEach(() => {
  forgetAll();
  world.reset();
});

const untold = n => world.open(null, n, { blocks: [native(n)] });
const asked = () => world.count('doc.get');

// A pane that runs, beside one that was never shown and told nothing: the one that
// runs asks the layout about it once, and is noted as one that cannot know. Then its
// own pane closes. Answers a weak word on its Agent, and nothing else of it.
async function ranAndClosed() {
  const here = pane(null, 1);
  untold(2);
  await world.advance(90000);
  assert.equal(here.agent.seen, true);
  const before = asked();
  await world.advance(600000);
  assert.equal(
    asked(),
    before,
    'noted: the untold pane is not asked about again'
  );
  world.closePane(here.pane);
  here.agent.close(here.cx);
  world.agents.splice(world.agents.indexOf(here.agent), 1);
  await world.advance(1000);
  return new WeakRef(here.agent);
}

test('13A4: an Agent that could not know an untold pane’s conversation is not kept after it closed', async () => {
  const closed = await ranAndClosed();
  // (A weak word holds what it names until the turn that read it is over.)
  for (let i = 0; i < 5 && closed.deref(); i += 1) {
    await new Promise(resolve => setImmediate(resolve));
    collect();
  }
  assert.equal(closed.deref(), undefined);
});

test('13A4: the note still holds for an Agent that runs: another pane that runs asks for itself, once', async () => {
  const here = pane(null, 1);
  untold(2);
  await world.advance(90000);
  const one = asked();
  const beside = pane(null, 3);
  await world.advance(90000);
  assert.equal(beside.agent.seen, true);
  const two = asked();
  assert.ok(two > one, 'the second pane looked for itself');
  await world.advance(600000);
  assert.equal(asked(), two, 'and neither asks again');
  assert.equal(here.agent.seen, true);
});
