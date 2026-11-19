// tools/test.sh node test/kept8-look.test.mjs
// How a pane opened without props looks for its tab (mod/main.js `lookSoon`, `lookNow`).
// 5P8: its look was a clock of 120 ms that ran from the moment the copy was made until it
// started: a copy never drawn (another tab; every copy after the mod's files were saved)
// woke 8 times a second for as long as the app ran.
// 5X1: while the app named no tab ("none") the pane asked for a frame at every look,
// 8 a second, with no end.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const clock = holdClock();
const { show, turns, world } = await import('./robust5-world.mjs');
const { keepTabRecord } = await import('../mod/kept.js');

const SLOT = 'p00000000kept';

// How often the pane's clock called it, from here on.
function calls(cx) {
  let n = 0;
  for (const name of ['after', 'every']) {
    const real = cx.timer[name];
    cx.timer[name] = (ms, f) =>
      real(ms, cx => {
        n += 1;
        return f(cx);
      });
  }
  return () => n;
}
// A pane of a copy without props, made and not drawn yet; its clock's calls are counted.
function made(app, tab = 'A') {
  const { context } = made;
  const cx = context();
  cx.started = true;
  const copy = app.copy();
  const count = calls(cx);
  let v = null;
  globalThis.__props = undefined;
  show(tab);
  copy.run(() => {
    v = new made.MyClaude();
    v.init({}, cx);
  });
  const pane = {
    v,
    cx,
    count,
    frames: 0,
    drawn: cx.notified, // how often it had asked for a frame when the app last drew it
    frame() {
      pane.frames += 1;
      pane.drawn = cx.notified;
      copy.run(() => v.render(cx));
    },
    // The app as it draws: a frame for a pane that asked for one, and no other; the
    // clock goes on by `ms`, in steps of 10.
    runs(ms) {
      for (let at = 0; at < ms; at += 10) {
        if (cx.notified > pane.drawn) pane.frame();
        copy.run(() => cx.elapse(10));
      }
    },
  };
  return pane;
}
made.context = (await import('./stubs/pane.mjs')).context;
made.MyClaude = (await import('../mod/main.js')).default;

test('5P8: a copy without props that is never drawn has no clock for looking: in ten seconds only the one by which it speaks for stand-ins calls it', async () => {
  const app = world();
  try {
    const a = made(app);
    assert.deepEqual(a.cx.every(), [1000]);
    a.cx.elapse(10_000);
    assert.equal(a.count(), 10, 'calls of its clock in ten seconds');
    assert.equal(a.v.ready, false);
  } finally {
    app.over();
  }
});

test('5P8: a frame asks for the look, 120 ms after it; the pane begins at that look and no clock of 120 ms is left', async () => {
  const app = world();
  try {
    keepTabRecord('A', { slot: SLOT, cwd: '/w', machine: null });
    const a = made(app);
    a.frame();
    a.cx.elapse(119);
    assert.equal(a.v.began, false, 'not before the look');
    a.cx.elapse(1);
    assert.equal(a.v.began, true, 'at the look, 120 ms after the frame');
    await app.settled();
    await turns();
    assert.equal(a.v.ready, true);
    assert.equal(a.v.slot, SLOT);
    assert.equal(a.cx.every().includes(120), false);
  } finally {
    app.over();
  }
});

test('5P8: frames that come while the kept files are read ask for no second look: the pane starts once', async () => {
  const app = world();
  try {
    keepTabRecord('A', { slot: SLOT, cwd: '/w', machine: null });
    const a = made(app);
    let starts = 0;
    const start = a.v.start.bind(a.v);
    a.v.start = (...call) => {
      starts += 1;
      return start(...call);
    };
    a.frame();
    a.cx.elapse(120);
    for (let frame = 0; frame < 5; frame += 1) {
      a.frame();
      assert.equal(a.v.lookDue, null, 'no look is asked for once it began');
      a.cx.elapse(120);
    }
    await app.settled();
    await turns();
    a.frame();
    a.cx.elapse(1000);
    await turns();
    assert.equal(starts, 1);
  } finally {
    app.over();
  }
});

test('5P8: a look that comes late (the frame it was asked by is too old to go by) asks for another frame: the pane is not left on its spinner', async () => {
  const app = world();
  try {
    keepTabRecord('A', { slot: SLOT, cwd: '/w', machine: null });
    const a = made(app);
    a.frame();
    clock.now += 600; // (the app was busy: no timer ran meanwhile)
    const asked = a.cx.notified;
    a.cx.elapse(0);
    assert.equal(a.v.began, false, 'not by a frame that old');
    assert.equal(a.cx.notified, asked + 1);
    a.runs(200);
    assert.equal(a.v.began, true);
  } finally {
    app.over();
  }
});

test('5X1: while the app names no tab the pane asks for frames quickly at first, then once a second, then every five: about 45 in a minute, not 500', async () => {
  const app = world();
  try {
    keepTabRecord('A', { slot: SLOT, cwd: '/w', machine: null });
    const a = made(app, null);
    a.frame();
    a.runs(1000);
    const quick = a.frames;
    assert.ok(quick >= 6 && quick <= 9, `${quick} frames in the first second`);
    a.runs(29_000);
    const slow = a.frames - quick;
    assert.ok(slow >= 25 && slow <= 31, `${slow} frames in the next 29 s`);
    a.runs(30_000);
    const slower = a.frames - quick - slow;
    assert.ok(slower >= 5 && slower <= 9, `${slower} frames in the 30 s after`);
    assert.equal(a.v.began, false, 'it did not begin under "none"');

    // The tab is named, and nothing else draws the pane: it begins at its own next frame.
    show('A');
    a.runs(5200);
    assert.equal(a.v.began, true);
    await app.settled();
    await turns();
    assert.equal(a.v.slot, SLOT);
    assert.equal(a.v.p.tab, 'A');
  } finally {
    app.over();
  }
});

test('5X1: a frame the app draws for its own reasons is looked at 120 ms later, however long the pane itself waits to ask: a pane that is shown does not wait for the back-off', async () => {
  const app = world();
  try {
    keepTabRecord('A', { slot: SLOT, cwd: '/w', machine: null });
    const a = made(app, null);
    a.frame();
    a.runs(40_000); // (asking every five seconds by now)
    assert.equal(a.v.began, false);
    show('A');
    a.frame(); // the app draws it: its lists changed
    a.cx.elapse(120);
    assert.equal(a.v.began, true);
    // And what it had still asked for under "none" starts nothing more.
    const frames = a.frames;
    await app.settled();
    await turns();
    a.runs(10_000);
    assert.ok(
      a.frames - frames <= 12,
      `${a.frames - frames} frames in ten seconds at rest`
    );
  } finally {
    app.over();
  }
});

test('5X1: frames the app draws while no tab is named do not each start a chain of asking: one frame is asked for at a time', async () => {
  const app = world();
  try {
    const a = made(app, null);
    a.frame();
    a.runs(40_000);
    // Twenty frames of the app's own, a quarter of a second apart.
    for (let frame = 0; frame < 20; frame += 1) {
      a.frame();
      a.runs(250);
    }
    const before = a.frames;
    a.runs(20_000);
    assert.ok(
      a.frames - before <= 5,
      `${a.frames - before} frames asked in 20 s`
    );
  } finally {
    app.over();
  }
});
