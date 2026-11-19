// tools/test.sh node test/agents7-close.test.mjs
// A pane that closes: when it looks whether it has left the app's list (5G1). The stand-in
// ends with a pane the person closed, and stays when the app quits or the mod is loaded
// anew: the app closes its panes then too, and they stay listed. The pane used to look
// once, 200 ms into the call. Seen in the app (0.1.16, by the fixer of the kept files):
// a closed pane was out of the list 5 ms in, the closing pane's timers of 130 to 200 ms
// came at 230, and the copy was ended at 250: what that one look asked for did not land,
// and the stand-in outlived its pane. Now it looks as the kept files do, at 0, 60, 120
// and 200 ms, and ends its stand-in at the first look that finds the pane gone. Against
// the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { pane, standIn } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const { leftLooks } = await import('../mod/agentlists.js');

const kills = () =>
  world.log.filter(e => e.what === 'hc kill').map(e => e.address);
// A pane that runs, with its stand-in shown: { ...pane, own: the stand-in's address }.
async function running(n = 1) {
  const p = pane(null, n);
  await world.advance(3000);
  return { ...p, own: standIn(p).address };
}

beforeEach(() => {
  forgetAll();
  world.reset();
});

test('5G1: a closed pane is off the list a few ms into the call: its stand-in is ended at the look 60 ms in, not at one 200 ms in', async () => {
  const p = await running();
  let gone = null;
  const closing = p.agent.close(p.cx);
  p.agent.gone.then(said => (gone = said));
  await world.advance(5, 5);
  world.closePane(p.pane);
  assert.deepEqual(kills(), [], 'listed at the first look: not yet');
  await world.advance(55, 5);
  assert.deepEqual(kills(), [p.own], '60 ms in');
  assert.equal(gone, true, 'and an attach that is out knows it is the pane');
  await world.advance(300, 5);
  await closing;
  assert.deepEqual(kills(), [p.own], 'once');
  assert.deepEqual(world.live(), []);
});

test('5G1: a pane that leaves the list later (some 100 ms in, as an earlier build did) is found gone at the next look', async () => {
  const p = await running();
  void p.agent.close(p.cx);
  await world.advance(100, 5);
  world.closePane(p.pane);
  assert.deepEqual(kills(), []);
  await world.advance(20, 5);
  assert.deepEqual(kills(), [p.own]);
});

test('5G1: a pane off the list when its close() begins is ended at the first look', async () => {
  const p = await running();
  world.closePane(p.pane);
  void p.agent.close(p.cx);
  await world.advance(1, 1);
  assert.deepEqual(kills(), [p.own]);
});

test('5G1: the app quits, or the mod is loaded anew: the pane is listed at every look, its stand-in stays, and that is known after the last look', async () => {
  const p = await running();
  let gone = null;
  const quitting = p.agent.close(p.cx);
  p.agent.gone.then(said => (gone = said));
  await world.advance(195, 5);
  assert.equal(gone, null, 'not before the last look');
  await world.advance(5, 5);
  await quitting;
  assert.equal(gone, false);
  await world.advance(5000);
  assert.deepEqual(kills(), []);
  assert.equal(world.live().length, 1);
});

test("5G1: the app's timers come late while a pane closes (those of 20 to 100 ms at 117, those of 130 to 200 at 230) and the copy ends at 250: the stand-in's end is asked for at 117 ms", async () => {
  const p = await running();
  // The closing pane's clock as it was seen.
  const late = ms => (ms >= 130 ? 230 : ms >= 20 ? 117 : ms);
  const cx = {
    ...p.cx,
    timer: {
      ...p.cx.timer,
      after: (ms, fn) => p.cx.timer.after(late(ms), fn),
    },
  };
  const began = world.now;
  let asked = null;
  const hc = world.hc.bind(world);
  world.hc = args => {
    if (args[0] === 'kill') asked ??= world.now - began;
    return hc(args);
  };
  try {
    void p.agent.close(cx);
    await world.advance(5, 5);
    world.closePane(p.pane);
    await world.advance(245, 1);
    assert.deepEqual(kills(), [p.own]);
    assert.equal(asked, 117, 'well before the copy is ended');
  } finally {
    delete world.hc;
  }
});

test('5G1: the looks are the same for the stand-in and for the kept files: at 0, 60, 120 and 200 ms, and the first look that finds the pane gone is the answer', async () => {
  const at = [];
  const began = world.now;
  let said;
  leftLooks(world.cx(), () => {
    at.push(world.now - began);
    return at.length >= 3;
  }).then(value => (said = value));
  await world.advance(119, 1);
  assert.equal(said, undefined);
  await world.advance(1, 1);
  assert.equal(said, true, 'at the third look');
  await world.advance(200, 1);
  assert.deepEqual(
    at,
    [0, 60, 120, 200],
    'the later looks are made all the same'
  );
  // Never gone: said after the last look.
  let never;
  leftLooks(world.cx(), () => false).then(value => (never = value));
  await world.advance(199, 1);
  assert.equal(never, undefined);
  await world.advance(1, 1);
  assert.equal(never, false);
});
