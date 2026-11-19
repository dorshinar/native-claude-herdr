// The switch (mod/agentswitch.js) against the fake core and app: a machine's own switch is
// for the panes of that machine, the app's for every pane (3G3).
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  OWN,
  SWITCH,
  absent,
  blockOf,
  pane,
  standIn,
  takeOut,
} from './stubs/agents.mjs';
import { setShared, shared, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const { agentSwitch } = await import('../mod/agentswitch.js');

const WHY = 'stand-in blocks taken out with tools/standin-clean.py';
// As tools/standin-clean.py leaves a machine: its own switch off.
const switchOff = (machine, at = 1795000000000) => {
  const m = world.machine(machine);
  const had = m.others[OWN] ?? { value: null, version: 0 };
  m.others[OWN] = {
    value: { agent: { off: true, why: WHY, at } },
    version: had.version + 1,
  };
  return m.others[OWN];
};

beforeEach(() => {
  forgetAll();
  world.reset();
  world.machine('far');
});

test('a machine switched off in its own core: its panes are no agents, the panes of other machines are', async () => {
  switchOff('far');
  const far = pane('far', 1);
  const here = pane(null, 2);
  await world.advance(600000);
  assert.equal(
    world.count('hc run', e => e.machine === 'far'),
    0
  );
  assert.equal(
    world.count('doc.set', e => e.machine === 'far'),
    0
  );
  assert.equal(far.agent.wanted, false);
  assert.match(
    far.agent.offWords,
    /^off on far since .+: stand-in blocks taken out with tools\/standin-clean\.py\. \/agent on turns it on again$/
  );
  // This computer's pane is listed as before.
  assert.equal(here.agent.wanted, true);
  assert.equal(here.agent.speaks, true);
  assert.ok(blockOf(here, standIn(here)));
  // The app's own switch is not off; what it knows of the machine is kept beside it.
  assert.equal(agentSwitch(), null);
  assert.equal(agentSwitch(null), null);
  assert.deepEqual(agentSwitch('far'), {
    off: true,
    machine: 'far',
    why: WHY,
    at: 1795000000000,
  });
});

test("a machine's switch found off ends the stand-ins of that machine, also of its panes that do not run, and no others", async () => {
  const far = pane('far', 1);
  const farAbsent = absent('far', 3, 'slot-3', { said: 'idle' });
  const here = pane(null, 2);
  const hereAbsent = absent(null, 4, 'slot-4', { said: 'idle' });
  await world.advance(3000);
  assert.equal(far.agent.speaks && here.agent.speaks, true);
  // tools/standin-clean.py on far while the app runs: the switch, then the blocks.
  switchOff('far');
  takeOut(far, blockOf(far, standIn(far)));
  await world.advance(20000);
  assert.equal(world.live('far').length, 0);
  assert.equal(far.agent.speaks, false);
  assert.equal(farAbsent.terminal.state, 'gone');
  assert.equal(world.count('hc kill'), 2, 'each once');
  assert.equal(here.agent.speaks, true);
  assert.equal(hereAbsent.terminal.state, 'live');
  await world.advance(600000);
  assert.equal(world.count('hc kill'), 2);
  assert.equal(
    world.count('hc run'),
    2,
    'nothing is started there while it is off'
  );
  assert.equal(here.agent.speaks, true);
});

test("/agent on in a pane of another machine takes that machine's own switch away too", async () => {
  const own = switchOff('far');
  const far = pane('far', 1);
  const here = pane(null, 2);
  await world.advance(30000);
  assert.equal(far.agent.wanted, false);
  // The machine is away when the person turns it on: said, and it is found off again.
  world.away('far', true);
  assert.match(
    await here.agent.turn('on'),
    /Still switched off on far \(.*unreachable/
  );
  world.away('far', false);
  await world.advance(600000);
  assert.equal(far.agent.wanted, false);
  assert.equal(here.agent.speaks, true);
  // Reached: the machine's switch is gone, and its panes are agents again.
  assert.equal(await here.agent.turn('on'), null);
  assert.equal(own.value, null);
  assert.equal(shared(SWITCH), null);
  await world.advance(600000);
  assert.equal(far.agent.speaks && here.agent.speaks, true);
});

test('/agent off is for every pane and keeps what is known of machines, so that /agent on reaches them', async () => {
  const own = switchOff('far');
  const far = pane('far', 1);
  const here = pane(null, 2);
  await world.advance(30000);
  assert.equal(await here.agent.turn('off'), null);
  assert.equal(far.agent.wanted || here.agent.wanted, false);
  assert.match(
    here.agent.offWords,
    /^off since .+: turned off with \/agent off\./
  );
  await world.advance(5000);
  assert.equal(world.live().length, 0);
  assert.equal(await here.agent.turn('on'), null);
  assert.equal(own.value, null);
  await world.advance(600000);
  assert.equal(far.agent.speaks && here.agent.speaks, true);
});

test('a layout the app could not read turns every pane off, whatever is known of machines', async () => {
  switchOff('far');
  const far = pane('far', 1);
  await world.advance(30000);
  world.cannotRead = doc => JSON.stringify(doc).includes('"px":0');
  const here = pane(null, 2);
  await world.advance(60000);
  assert.equal(agentSwitch()?.app, world.version);
  assert.equal(here.agent.wanted || far.agent.wanted, false);
  assert.equal(world.live().length, 0);
  assert.equal(
    agentSwitch('far').machine,
    undefined,
    "the app's own switch comes first"
  );
});

test('a switch as an earlier build stored it (one machine off, the whole app off) holds for every pane until /agent on', async () => {
  const own = switchOff('far');
  setShared(SWITCH, {
    off: true,
    app: '*',
    why: WHY,
    at: 1795000000000,
    machines: ['far'],
  });
  const far = pane('far', 1);
  const here = pane(null, 2);
  await world.advance(30000);
  assert.equal(world.count('hc run'), 0);
  assert.equal(await here.agent.turn('on'), null);
  assert.equal(own.value, null, 'the machine it names was reached');
  await world.advance(30000);
  assert.equal(far.agent.speaks && here.agent.speaks, true);
});
