// node --test test/
// The stand-ins' clocks and their wait for the pane's tasks (stubs/pane.mjs, stubs/core.mjs)
// end in an error where the code under test never stops asking: a loop that never waits for
// anything real is not ended by --test-timeout, and the suite would stand still on it.
// (pane.mjs loads a module of the mod, which asks for the app's: the stand-ins.)
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { world } from './stubs/core.mjs';
import { context, holdClock } from './stubs/pane.mjs';

// What gives up by itself after `most` runs, so that a clock without its bound ends too
// (and the test fails instead of standing still).
const MOST = 2000;

test('elapse: a timer of no delay that sets itself again ends in an error', () => {
  holdClock();
  const cx = context();
  let runs = 0;
  const again = () => {
    runs += 1;
    if (runs < MOST) cx.timer.after(0, again);
  };
  cx.timer.after(10, again);
  assert.throws(() => cx.elapse(50), /the pane never stops asking its clock/);
  assert.ok(runs < MOST, `given up after ${runs} runs`);
});

test('elapse: timers that follow each other in time are not counted against it', () => {
  const clock = holdClock();
  const cx = context();
  const from = clock.now;
  let ticks = 0;
  cx.timer.every(1, () => (ticks += 1));
  let once = 0;
  for (let n = 0; n < 150; n += 1) cx.timer.after(7, () => (once += 1));
  cx.elapse(MOST);
  assert.equal(ticks, MOST);
  assert.equal(once, 150);
  assert.equal(clock.now, from + MOST);
});

test('settle: a task that starts another every time ends in an error', async () => {
  const cx = context();
  cx.started = true;
  let runs = 0;
  // No task waits for anything real: without the bound nothing else would ever run.
  const more = async own => {
    runs += 1;
    await null;
    if (runs < 3 * MOST) own.spawn(more);
  };
  cx.spawn(more);
  await assert.rejects(cx.settle(), /the pane never stops starting tasks/);
  assert.ok(runs < 3 * MOST, `given up after ${runs} tasks`);
  // A few that end are waited for, each of them.
  const calm = context();
  calm.started = true;
  let done = 0;
  const some = async own => {
    await null;
    done += 1;
    if (done < 20) own.spawn(some);
  };
  calm.spawn(some);
  await calm.settle();
  assert.equal(done, 20);
});

test("advance: an agent's timer of no delay that sets itself again ends in an error", async () => {
  world.reset();
  const cx = world.cx();
  let runs = 0;
  const again = () => {
    runs += 1;
    if (runs < MOST) cx.timer.after(0, again);
  };
  cx.timer.after(100, again);
  await assert.rejects(
    world.advance(1000),
    /the agent never stops asking its clock/
  );
  assert.ok(runs < MOST, `given up after ${runs} runs`);
  // One that follows itself in time runs as often as it fits.
  world.reset();
  const calm = world.cx();
  let ticks = 0;
  const tick = () => {
    ticks += 1;
    calm.timer.after(2, tick);
  };
  calm.timer.after(2, tick);
  await world.advance(1000);
  assert.equal(ticks, 500);
});
