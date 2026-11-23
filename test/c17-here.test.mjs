import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/c17-here.test.mjs
// 17C3: main.js `looking` held "a frame of the pane in the last second and a half", and
// its comment said "the person can see this pane". The two differ both ways: no frame
// before a pane that rests in view (a16: `inView`), and a frame for a second and a half
// after he left. a17 mended the second for Herdr's own ring only. With the agent off the
// pane rings itself, by `looking`: a turn that ended 200 ms after he changed tab, with a
// frame 300 ms before the end, rang nothing and left no note; a turn cut off in that
// time was taken for seen.
// Now `looking` also needs the app's word where the pane knows its tab (`inFront`), and
// one `here` (looking, or at rest in view) is asked by what asks whether he is away.
// The real pane with its real Agent, in the fake core's world.
import {
  FRAMES,
  feed,
  frame,
  fresh,
  logged,
  pane,
  rang,
  seconds,
  shared,
  showTab,
  standIn,
  told,
  world,
} from './stubs/a16-world.mjs';

const asked = FRAMES['frames when the pane asks'];
const OFF = { off: true, app: '*', why: 'test', at: 1 };

// A pane at rest in the tab the app shows, drawn when it asks to be: it knows its tab.
async function atRest() {
  fresh();
  const p = pane(1, { fixture: 'workflow.jsonl', until: 440 });
  showTab(p.tab);
  frame(p);
  await seconds(p, 20, asked);
  feed(p, 441, 476);
  await seconds(p, 60, asked);
  assert.equal(p.v.p.tab, p.tab, 'the pane knows its tab');
  globalThis.__notified = [];
  return p;
}
// A terminal beside the pane in its tab, as the app names its pane.
function beside(p) {
  world.terms.set('t77', {
    address: 't77',
    machine: null,
    state: 'live',
    labels: {},
    heard: [],
  });
  world.children(p.tab).push({
    type: 'block',
    id: 'p-shell',
    content: { terminal: 't77' },
  });
  world.changed(world.machine(null), true);
  return 'p-shell';
}

// -- the three words --------------------------------------------------------------------------

// [looking, inFront, here] in each place he may be. `now`: asked at once (within the
// second and a half of the pane's last frame), else five seconds later.
const PLACES = {
  'at rest in view': { set: () => {}, is: [false, true, true] },
  'at rest in view, the pane zoomed': {
    set: p => {
      beside(p);
      world.zoomed = p.pane;
    },
    is: [false, true, true],
  },
  'another pane fills its tab': {
    set: p => {
      world.zoomed = beside(p);
    },
    is: [false, true, false],
  },
  'another tab shown': {
    set: () => showTab(world.open(null, 2).tab),
    is: [false, false, false],
  },
  'the window not in front': {
    set: () => {
      world.active = false;
    },
    is: [false, false, false],
  },
  'just drawn, its tab still shown': {
    set: p => frame(p),
    now: true,
    is: [true, true, true],
  },
  // (The frame alone said "looking" here, for a second and a half.)
  'just drawn, then another tab shown': {
    set: p => {
      frame(p);
      showTab(world.open(null, 2).tab);
    },
    now: true,
    is: [false, false, false],
  },
  'just drawn, then the window left': {
    set: p => {
      frame(p);
      world.active = false;
    },
    now: true,
    is: [false, false, false],
  },
  'just drawn, then another pane fills its tab': {
    set: p => {
      const other = beside(p);
      frame(p);
      world.zoomed = other;
    },
    now: true,
    // (A frame of a moment ago and its tab in front: it may still be what he sees.)
    is: [true, true, true],
  },
};

for (const [place, { set, now, is }] of Object.entries(PLACES))
  test(`17C3: ${place}: looking ${is[0]}, in front ${is[1]}, here ${is[2]}`, async () => {
    const p = await atRest();
    set(p);
    if (!now) await seconds(p, 5);
    const v = p.v;
    assert.deepEqual([v.looking(), v.inFront(v.p.tab), v.here()], is);
    v.session.close?.();
  });

test('17C3: a pane that does not know its tab yet goes by its frame and the window, as before', async () => {
  fresh();
  const p = pane(1, { fixture: 'workflow.jsonl', until: 440 });
  showTab(p.tab);
  const v = p.v;
  assert.equal(v.p.tab ?? null, null);
  frame(p);
  assert.equal(v.looking(), true);
  world.active = false;
  assert.equal(v.looking(), false);
  v.session.close?.();
});

// -- the turn's end just after he left, with the agent off -------------------------------------

// A turn under way in a pane kept out of Herdr's agents, drawn each second; the turn
// ends in two seconds, exactly at a tick. `frameBefore`: the pane's last frame comes so
// many ms before the end; `leaveBefore`: he changes tab so many ms before it (null: he
// stays).
async function endsSoon(
  frameBefore,
  leaveBefore,
  end = p => feed(p, 465, 468)
) {
  fresh();
  const p = pane(1, { fixture: 'workflow.jsonl', until: 440 });
  world.sharedState.set('my-claude.agent', OFF);
  showTab(p.tab);
  await seconds(p, 20, () => true);
  feed(p, 441, 461);
  await seconds(p, 3, () => true);
  assert.equal(p.v.agent.speaks, false, 'the pane rings for itself');
  assert.equal(p.v.p.tab, p.tab);
  globalThis.__notified = [];
  const other = world.open(null, 2).tab;
  p.cx.elapse(2000 - frameBefore);
  world.app();
  await world.drain();
  frame(p);
  if (leaveBefore === null) p.cx.elapse(frameBefore);
  else {
    p.cx.elapse(frameBefore - leaveBefore);
    showTab(other);
    p.cx.elapse(leaveBefore);
  }
  world.app();
  await world.drain();
  // (No frame from here on where he left: the tab is not shown.)
  end(p);
  await seconds(p, 30, leaveBefore === null ? () => true : undefined);
  return p;
}
const DONE = ['done', 'toast "w finished"'];

for (const [frameBefore, leaveBefore] of [
  [300, 200], // (nothing was rung: the frame of 300 ms before still said "looking")
  [550, 100],
  [700, 200],
  [1200, 200],
])
  test(`17C3: the agent off: he left ${leaveBefore} ms before the turn's end, a frame ${frameBefore} ms before it: rung once, and the end is kept as unseen`, async () => {
    const p = await endsSoon(frameBefore, leaveBefore);
    assert.deepEqual(rang(), DONE);
    assert.equal(shared(), 'done');
    assert.equal(p.v.unseenDone, true);
    p.v.session.close?.();
  });

test('17C3: the agent off: he stayed: nothing is rung, nothing is unseen', async () => {
  const p = await endsSoon(300, null);
  assert.deepEqual(rang(), []);
  assert.equal(shared(), 'idle');
  assert.equal(p.v.unseenDone, false);
  p.v.session.close?.();
});

// (The ring is due a moment after the end, "whoever is to be rung for had a moment to
// look first": it goes by where he is when it is due, as what Herdr is told does.)
test('17C3: the agent off: the end drawn before him, and he leaves before the ring is due: rung once; leaving three seconds later: nothing', async () => {
  for (const [after, rung] of [
    [0, DONE],
    [3, []],
  ]) {
    fresh();
    const p = pane(1, { fixture: 'workflow.jsonl', until: 440 });
    world.sharedState.set('my-claude.agent', OFF);
    showTab(p.tab);
    await seconds(p, 20, () => true);
    feed(p, 441, 461);
    await seconds(p, 3, () => true);
    globalThis.__notified = [];
    feed(p, 465, 468);
    frame(p);
    await seconds(p, after, () => true);
    showTab(world.open(null, 2).tab);
    await seconds(p, 30);
    assert.deepEqual(rang(), rung, `left ${after} s after the end`);
    p.v.session.close?.();
  }
});

test('17C3: the agent off: a turn cut off 200 ms after he left is not taken for seen: rung, and "Needs you" until he looks', async () => {
  const p = await endsSoon(300, 200, p => {
    p.v.session.link = 'stopped';
    logged(p.v, p.cx, 'b', { type: 'bridge_exit' });
  });
  assert.deepEqual(rang(), ['blocked', 'toast "w was cut off"']);
  assert.equal(p.v.unseenBreak, true);
  assert.equal(shared(), 'blocked');
  // Back at the pane: he has seen it.
  showTab(p.tab);
  await seconds(p, 2, () => true);
  assert.equal(p.v.unseenBreak, false);
  assert.equal(shared(), 'idle');
  p.v.session.close?.();
});

// -- a break, where he is before a pane that rests ---------------------------------------------

test('17C3: the agent on: a turn cut off while he sits at the pane is told idle, in view with a frame or without one', async () => {
  for (const draws of [asked, FRAMES['no frame']]) {
    const p = await atRest();
    const from = standIn(p).heard.length;
    logged(p.v, p.cx, 'c', {
      type: 'system',
      subtype: 'session_state_changed',
      state: 'running',
    });
    await seconds(p, 10, asked);
    p.v.session.link = 'stopped';
    logged(p.v, p.cx, 'b', { type: 'bridge_exit' });
    await seconds(p, 20, draws);
    assert.equal(p.v.unseenBreak, false);
    assert.deepEqual(told(standIn(p), from), ['working', 'idle']);
    p.v.session.close?.();
  }
});

test('17C3: …and in another tab it is "Needs you", whether or not a frame of the pane was drawn there', async () => {
  for (const draws of [asked, FRAMES['no frame']]) {
    const p = await atRest();
    const from = standIn(p).heard.length;
    showTab(world.open(null, 2).tab);
    await seconds(p, 5, draws);
    logged(p.v, p.cx, 'c', {
      type: 'system',
      subtype: 'session_state_changed',
      state: 'running',
    });
    await seconds(p, 10, draws);
    p.v.session.link = 'stopped';
    logged(p.v, p.cx, 'b', { type: 'bridge_exit' });
    await seconds(p, 20, draws);
    assert.equal(p.v.unseenBreak, true);
    assert.deepEqual(told(standIn(p), from), ['working', 'blocked']);
    p.v.session.close?.();
  }
});
