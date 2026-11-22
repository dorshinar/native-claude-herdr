// tools/test.sh node test/a16-retire.test.mjs
// What a switch that goes off ends (agent.js `retire`), where once was not enough:
// 16A2: each stand-in's end was asked once. `/agent off` while a remote space's machine
//   is away: the kill fails, and when the machine is back its stand-in is in Herdr's
//   list, saying "working", for as long as the switch is off. An end that did not land
//   is asked again while the app lists the stand-in, ever more rarely (`backoff`).
// 16A5: a pane that makes a stand-in for a pane that does not run closes while `hc run`
//   is out, and `/agent off` lands in that moment: the app's list did not have the
//   terminal yet, the pane that closed ends nothing, and it lived on with its label and
//   no block, nobody's. The list is read again after the switch went off.
// On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { native, pane, SWITCH } from './stubs/agents.mjs';
import { shared, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const { LABEL } = await import('../mod/standin.js');

beforeEach(() => {
  forgetAll();
  delete world.hc;
  world.reset();
});

const standIns = () =>
  world
    .live()
    .filter(t => t.labels[LABEL])
    .map(t => t.address);
const listed = () =>
  world
    .panes()
    .filter(x => x.terminal)
    .map(x => x.terminal);
// When the end of that stand-in was asked, in seconds since `from`.
const killsOf = (address, from) =>
  world.log
    .filter(e => e.what === 'hc kill' && e.address === address)
    .map(e => Math.round((e.at - from) / 1000));
// (The world's log has no time: noted as each kill is asked.)
function timed() {
  const hc = world.hc.bind(world);
  world.hc = async args => {
    const before = world.log.length;
    const answer = hc(args);
    for (const entry of world.log.slice(before)) entry.at = world.now;
    return answer;
  };
}
// `hc kill` of that stand-in does not land (the core answers 1) the first `times` times.
function killFails(address, times) {
  const hc = world.hc.bind(world);
  let left = times;
  world.hc = async args => {
    if (args[0] !== 'kill' || !args.includes(address) || left <= 0)
      return hc(args);
    left -= 1;
    world.log.push({ what: 'hc kill', address, at: world.now });
    return { code: 1, stdout: '{"error":{"kind":"unavailable"}}', stderr: '' };
  };
}

// A pane here and one in a remote space, both with their stand-ins; the remote one works.
async function hereAndFar() {
  timed();
  const here = pane(null, 1);
  const far = pane('far', 2);
  far.view.status = 'working';
  await world.advance(30000);
  assert.deepEqual(standIns(), ['t1', 'far/t1']);
  assert.deepEqual(listed(), ['t1', 'far/t1']);
  return { here, far };
}

test("16A2: /agent off while a remote space's machine is away: its stand-in ends once the machine is back", async () => {
  const { here } = await hereAndFar();
  world.away('far', true);
  await world.advance(5000);
  const from = world.now;
  await here.agent.turn('off');
  await world.advance(60000);
  assert.deepEqual(standIns(), ['far/t1'], 'the kill cannot land there');
  assert.ok(killsOf('far/t1', from).length > 1, 'and is asked again meanwhile');
  await world.advance(3600000);
  world.away('far', false);
  // Within what `backoff` waits at most (five minutes), not at the next start of the app.
  await world.advance(301000);
  assert.deepEqual(standIns(), [], 'ended');
  assert.deepEqual(listed(), [], "and out of Herdr's list");
  assert.equal(shared(SWITCH).off, true);
  // Nothing more is asked once it has ended.
  const kills = world.count('hc kill');
  await world.advance(3600000);
  assert.equal(world.count('hc kill'), kills);
});

test("16A2: …also where the app's list has nothing of a machine that is away: its stand-in ends when the list has it again", async () => {
  const { here } = await hereAndFar();
  world.away('far', true);
  world.terms.get('far/t1').listed = false;
  await world.advance(5000);
  const from = world.now;
  await here.agent.turn('off');
  await world.advance(3600000);
  // Its own pane's copy asked, in vain; nobody asks for what no list has.
  assert.deepEqual(killsOf('far/t1', from), [1]);
  world.away('far', false);
  world.terms.get('far/t1').listed = true;
  await world.advance(301000);
  assert.deepEqual(standIns(), []);
  assert.deepEqual(listed(), []);
});

test('16A2: the kill fails five times and then answers: the stand-in is gone after that, and nothing more is asked', async () => {
  const { here } = await hereAndFar();
  killFails('far/t1', 5);
  const from = world.now;
  await here.agent.turn('off');
  await world.advance(3600000);
  assert.deepEqual(standIns(), []);
  assert.deepEqual(listed(), []);
  const asked = killsOf('far/t1', from);
  assert.equal(asked.length, 6, 'five in vain, and the one that landed');
  // The first when the switch went off, then twice as long each time (`backoff`, from
  // 4 s): the looks after the switch went off (3 s, 45 s) ask none beside them.
  assert.deepEqual(asked, [1, 5, 13, 29, 61, 125]);
  assert.equal(killsOf('t1', from).length, 1, 'one that landed is asked once');
});

test('16A2: the kill never lands: asked again as `backoff` says, at most every five minutes in the end', async () => {
  const { here } = await hereAndFar();
  killFails('far/t1', Infinity);
  const from = world.now;
  await here.agent.turn('off');
  await world.advance(3 * 3600000);
  const asked = killsOf('far/t1', from);
  const gaps = asked.slice(1).map((at, i) => at - asked[i]);
  assert.deepEqual(
    gaps.slice(0, 7),
    [4, 8, 16, 32, 64, 128, 256],
    'twice as long each time'
  );
  assert.ok(gaps.length > 20, 'and on, for as long as the switch is off and it is listed');
  assert.ok(
    gaps.slice(7).every(gap => gap === 300),
    `then every five minutes: ${gaps.slice(7)}`
  );
  assert.ok(
    asked.length <= 8 + (3 * 3600) / 300,
    `${asked.length} in three hours`
  );
  assert.deepEqual(standIns(), ['far/t1']);
  // On again: the stand-in is the pane's as before, and nobody asks for its end.
  await here.agent.turn('on');
  const kills = world.count('hc kill');
  await world.advance(3600000);
  assert.equal(killsOf('far/t1', from).length, asked.length);
  assert.equal(world.count('hc kill'), kills);
  assert.deepEqual(standIns().sort(), ['far/t1', 't2']);
});

test('16A2: an end whose answer is still out is not asked beside it; one that never answers (its asker closed) is asked again after 20 s', async () => {
  const { here } = await hereAndFar();
  const release = world.hold('hc kill');
  const from = world.now;
  await here.agent.turn('off');
  await world.advance(15000);
  assert.deepEqual(
    killsOf('far/t1', from),
    [1],
    'not at the looks that came meanwhile'
  );
  await world.advance(45000);
  assert.deepEqual(killsOf('far/t1', from), [1, 32]);
  release();
  await world.advance(5000);
  assert.deepEqual(standIns(), []);
});

// 16A5. Two panes that run, and one that does not and has no stand-in: one of the two
// makes it, and is at `hc run` when it closes and `/agent off` lands.
for (const [took, ms] of [
  ['a second', 1000],
  ['ten seconds', 10000],
]) {
  test(`16A5: the pane that makes another's stand-in closes while hc run is out, /agent off lands, and hc run takes ${took}: no labelled terminal lives on`, async () => {
    const a = pane(null, 1);
    const b = pane(null, 2);
    await world.advance(30000);
    world.open(null, 3, { blocks: [native(3, { slot: 'conv-3' })] });
    world.daemons.set('|conv-3', { alive: true, meta: { state: 'running' } });
    const release = world.hold('hc run');
    for (let n = 0; n < 300 && world.count('hc run') < 3; n += 1)
      await world.advance(1000);
    assert.equal(world.count('hc run'), 3, 'the third is being started');
    const maker = a.agent.busy ? a : b;
    const other = maker === a ? b : a;
    assert.equal(maker.agent.busy, true);
    world.closePane(maker.pane);
    maker.agent.close(world.cx());
    await other.agent.turn('off');
    await world.advance(ms);
    release();
    await world.advance(3000);
    assert.equal(
      world.terms.get('t3')?.labels[LABEL],
      native(3).id,
      'it was started'
    );
    await world.advance(60000);
    assert.deepEqual(
      standIns(),
      [],
      'and ended at a look after the switch went off'
    );
    assert.deepEqual(listed(), []);
  });
}
