// tools/test.sh node test/low15-agent.test.mjs
// 15A1: a pane that runs makes the stand-in of one that does not (agentabsent.js
// `standFor`). The switch was asked once, when the look began, and then came five waits:
// the layout, the machine's own switch, the daemon's word, the start, the block. `/agent
// off` ends the stand-ins the app lists at that moment, once for every copy that runs
// (agent.js `retire`): one that a copy was still making was started after that list, and
// was nobody's to end. It stood in Herdr's list for good ("working", where its daemon
// said so), or lived on with no block. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { SWITCH, layoutWrites, native, pane } from './stubs/agents.mjs';
import { shared, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');

beforeEach(() => {
  forgetAll();
  world.reset();
});

const LABEL = 'my-claude.agent';
const standIns = () => world.live(null).filter(t => t.labels[LABEL]);
const listed = () =>
  world
    .panes()
    .filter(p => p.terminal)
    .map(p => p.terminal);
const starts = () => world.count('hc run');

// Two panes that run, each with its stand-in, and a third whose tab was never shown.
async function scene(said) {
  const one = pane(null, 1);
  const two = pane(null, 2);
  await world.advance(30000);
  assert.equal(one.agent.seen && two.agent.seen, true);
  assert.equal(standIns().length, 2);
  const third = world.open(null, 3, {
    blocks: [native(3, { slot: 'conv-3' })],
  });
  if (said) world.daemons.set('|conv-3', said);
  return { one, two, third };
}

// Until one of the two is at making the third's stand-in: [that one, the other].
async function making({ one, two }) {
  for (let n = 0; n < 200 && !(one.agent.busy || two.agent.busy); n += 1)
    await world.advance(1000);
  assert.equal(one.agent.busy || two.agent.busy, true, 'a copy looks after it');
  return one.agent.busy ? [one, two] : [two, one];
}

// The daemon's word, held until the function this answers is called.
function holdStatus() {
  const exec = world.exec.bind(world);
  let release;
  const gate = new Promise(resolve => {
    release = resolve;
  });
  world.exec = async (command, args, options) => {
    if (command === 'python3' && args.includes('status')) await gate;
    return exec(command, args, options);
  };
  return release;
}

test('15A1: the scene: with the switch on, the pane that does not run gets its stand-in and its block', async () => {
  const pair = await scene();
  const release = world.hold('hc run');
  await making(pair);
  release();
  await world.advance(60000);
  assert.equal(standIns().length, 3);
  assert.equal(listed().length, 3);
});

test('15A1: /agent off while the daemon’s word is awaited: nothing is started', async () => {
  const pair = await scene();
  const release = holdStatus();
  const [, other] = await making(pair);
  const before = starts();
  await other.agent.turn('off');
  await world.advance(3000);
  release();
  await world.advance(600000);
  assert.equal(Boolean(shared(SWITCH)?.off), true);
  assert.equal(starts(), before, 'no stand-in started with the switch off');
  assert.deepEqual(standIns(), []);
});

test('15A1: /agent off while the stand-in is being started: it ends, and no block is written for it', async () => {
  const pair = await scene();
  const release = world.hold('hc run');
  const [, other] = await making(pair);
  await other.agent.turn('off');
  await world.advance(3000);
  const written = layoutWrites();
  release();
  await world.advance(600000);
  assert.deepEqual(
    standIns().map(t => t.address),
    [],
    'what was started here ended here'
  );
  assert.equal(layoutWrites(), written, 'no block for it');
  assert.deepEqual(listed(), []);
});

test('15A1: …and where the ends of the others land late, and its daemon says "working": none in Herdr’s list an hour on', async () => {
  const pair = await scene({
    alive: true,
    meta: { state: 'running', title: 'a long turn' },
  });
  const run = world.hold('hc run');
  const [, other] = await making(pair);
  const kill = world.hold('hc kill');
  await other.agent.turn('off');
  await world.advance(1000);
  run();
  await world.advance(2000);
  kill();
  await world.advance(3600000);
  assert.deepEqual(
    standIns().map(t => t.address),
    []
  );
  assert.deepEqual(listed(), []);
});

// (The app's list of terminals comes after the core's: the one just started is not in
// it yet when the switch ends what the list has.)
test('15A1: /agent off while its block is being written, the app not listing it yet: it ends', async () => {
  const pair = await scene();
  world.onRun = terminal => {
    terminal.listed = false;
  };
  const release = world.hold('doc.set');
  const [, other] = await making(pair);
  await world.advance(2000);
  assert.equal(standIns().length, 3, 'started, its block on the way');
  await other.agent.turn('off');
  await world.advance(3000);
  assert.equal(standIns().length, 1, 'the two the list had ended');
  release();
  await world.advance(600000);
  assert.deepEqual(
    standIns().map(t => t.address),
    []
  );
  assert.deepEqual(listed(), []);
});

test('15A1: …and with its block written (the ends of the others land late, the layout is as it was): it ends', async () => {
  const pair = await scene();
  world.onRun = terminal => {
    terminal.listed = false;
  };
  const release = world.hold('doc.set');
  const [, other] = await making(pair);
  await world.advance(2000);
  assert.equal(standIns().length, 3, 'started, its block on the way');
  const kill = world.hold('hc kill');
  await other.agent.turn('off');
  await world.advance(3000);
  const written = layoutWrites();
  release();
  await world.advance(2000);
  assert.equal(layoutWrites(), written + 1, 'its block is written');
  kill();
  await world.advance(600000);
  assert.deepEqual(
    standIns().map(t => t.address),
    []
  );
  assert.deepEqual(listed(), []);
});
