// node --test test/
// The tests' own clock (drive.mjs) must not loop for ever when the pane does: a loop that
// never waits is not ended by --test-timeout, and the whole suite stood still on one (a
// break in rowviews.js `tell` that set the pane's timer of no delay again after every frame).
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';

// What gives up by itself after `most` runs, so that a clock without its bound ends too
// (and the test fails instead of standing still).
const MOST = 1000;

test('a timer of no delay that every frame sets again ends in an error, not in a loop for ever', () => {
  const d = drive(conversation(4));
  let runs = 0;
  // The pane's own shape of it: the timer asks for a frame, and is set again with it.
  const again = own => {
    runs += 1;
    own.notify();
    if (runs < MOST) d.cx.timer.after(0, again);
  };
  d.cx.timer.after(0, again);
  assert.throws(() => d.draw(), /the pane never stops asking its clock/);
  assert.ok(runs < MOST, `given up after ${runs} runs`);
});

test('the same from run(): the clock moved on to where the timer was, and there it stood', () => {
  const d = drive(conversation(4));
  let runs = 0;
  const again = () => {
    runs += 1;
    if (runs < MOST) d.cx.timer.after(0, again);
  };
  d.cx.timer.after(40, again);
  assert.throws(() => d.run(100), /the pane never stops asking its clock/);
  assert.ok(runs < MOST, `given up after ${runs} runs`);
});

test('timers that follow each other in time are not counted against it, however many', () => {
  const d = drive(conversation(4));
  let runs = 0;
  // One that sets itself again a millisecond later, and frames between.
  const tick = own => {
    runs += 1;
    own.notify();
    if (runs < MOST) d.cx.timer.after(1, tick);
  };
  d.cx.timer.after(1, tick);
  d.run(2 * MOST);
  assert.equal(runs, MOST);
  // And many at one moment that are not set again.
  let once = 0;
  for (let n = 0; n < 150; n += 1) d.cx.timer.after(5, () => (once += 1));
  d.run(5);
  assert.equal(once, 150);
});
