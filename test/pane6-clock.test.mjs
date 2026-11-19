// tools/test.sh node
// What the pane's clock does each second (main.js `everySecond`), one thing at a time:
// the parts of it that no test asked about, found by taking its lines out one by one.
// A real pane over a scripted far side; the clock is held and moved by hand.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { LOST, farSide, piece } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

const { apply } = await import('../mod/store.js');

holdClock();

const toasts = () =>
  globalThis.__notified
    .filter(([what]) => what === 'notify')
    .map(([, toast]) => toast.body);

async function pane(far = {}) {
  globalThis.__shared = {};
  globalThis.__notified = [];
  globalThis.__window = undefined;
  const side = farSide(far);
  const { v, cx } = await realPane();
  const state = v.session.state;
  const logged = (k, d) => {
    apply(state, { s: state.seq + 1, t: Date.now(), k, d });
    v.changed(cx);
  };
  // A notification asked for in `ms` from now.
  const later = (text, ms, more = {}) =>
    logged('c', {
      type: 'system',
      subtype: 'ui_notify',
      text,
      delay_ms: ms,
      ...more,
    });
  // Whether somebody looks at the pane (a frame draws it more often than the clock asks).
  const watched = yes => {
    v.lastRender = yes ? Date.now() + 3_600_000 : 0;
  };
  return { v, cx, state, logged, later, watched, far: side };
}

// -- notifications asked for later ----------------------------------------------------------------------

test('a notification for later is raised when it is due, once', async () => {
  const { cx, later, v } = await pane();
  later('Tea', 3000);
  cx.elapse(2000);
  assert.deepEqual(toasts(), []);
  assert.equal(v.held.length, 1);
  cx.elapse(1000);
  assert.deepEqual(toasts(), ['Tea']);
  // Raised: it is not kept, and the seconds that follow do not raise it again.
  assert.equal(v.held.length, 0);
  cx.elapse(5000);
  assert.deepEqual(toasts(), ['Tea']);
});

test('one meant for a person who is away ("until back") is raised when nobody looked before it was due', async () => {
  const { cx, later, watched } = await pane();
  watched(false);
  later('Still running', 3000, { until_back: true });
  cx.elapse(5000);
  assert.deepEqual(toasts(), ['Still running']);
});

test('…is dropped when the person is here at the moment it is due', async () => {
  const { cx, later, watched, v } = await pane();
  watched(true);
  later('Still running', 3000, { until_back: true });
  cx.elapse(2000);
  assert.equal(v.held.length, 1, 'kept until then: he may leave');
  cx.elapse(3000);
  assert.deepEqual(toasts(), []);
  assert.equal(v.held.length, 0);
});

test('…and when the person came back before it was due, though he is away again by then', async () => {
  const { cx, later, watched, v } = await pane();
  watched(false);
  later('Still running', 5000, { until_back: true });
  cx.elapse(1000);
  watched(true); // back, long before it is due
  cx.elapse(1000);
  assert.equal(v.held.length, 0, 'dropped at once');
  watched(false);
  cx.elapse(5000);
  assert.deepEqual(toasts(), []);
});

test('…while one that is not for a person who is away is raised whoever looks', async () => {
  const { cx, later, watched } = await pane();
  watched(true);
  later('Tea', 3000);
  cx.elapse(3000);
  assert.deepEqual(toasts(), ['Tea']);
});

// The pane's clock for `ms`, a second at a time, with what follows each tick.
async function pass(cx, ms) {
  for (let at = 0; at < ms; at += 1000) {
    cx.elapse(1000);
    for (let turn = 0; turn < 30; turn += 1)
      await new Promise(resolve => setImmediate(resolve));
  }
}

// -- a daemon whose process is stopped --------------------------------------------------------------------

test('a process that was found stopped is asked whether it goes on every ten seconds, not every second', async () => {
  const { v, cx, far } = await pane({ ops: { status: LOST } });
  v.session.frozen = { pid: 4242 };
  const asked = () => far.asked.filter(a => a.op === 'status').length;
  await pass(cx, 1000);
  assert.equal(asked(), 1, 'at the first look');
  await pass(cx, 9000);
  assert.equal(asked(), 1);
  await pass(cx, 1000);
  assert.equal(asked(), 2);
  await pass(cx, 14000);
  assert.equal(asked(), 3);
  v.session.close();
});

// -- the pane's place among Herdr's agents ----------------------------------------------------------------

test("the clock comes to the pane's Agent each second, and says that it is the clock", async () => {
  const { v, cx, logged } = await pane();
  const came = [];
  v.agent.tick = clock => came.push(clock ?? false);
  cx.elapse(3000);
  assert.deepEqual(came, [true, true, true]);
  // (A change of the conversation comes to it too, as no clock.)
  logged('b', { type: 'branch', name: 'main' });
  assert.deepEqual(came, [true, true, true, false]);
});

// -- the person's status line ---------------------------------------------------------------------------

test('the status line asked for again too soon is asked for by the clock once its moment has passed, once', async () => {
  const { v, cx, far } = await pane();
  const asked = () => far.asked.filter(a => a.op === 'statusline').length;
  v.refreshStatusLine();
  await pass(cx, 1000);
  assert.equal(asked(), 1);
  // A turn ends a second after the line was asked for: too soon for another asking.
  v.refreshStatusLine();
  assert.equal(asked(), 1);
  await pass(cx, 1000);
  assert.equal(asked(), 1, 'two seconds: still too soon, kept for the next look');
  await pass(cx, 1000);
  assert.equal(asked(), 2, 'asked by the clock');
  await pass(cx, 6000);
  assert.equal(asked(), 2, 'and not again');
  v.session.close();
});

// -- the read loop that the clock watches ---------------------------------------------------------------

const AWAKE = {
  alive: true,
  log: true,
  meta: { state: 'idle', session_id: 'S' },
};
const INIT = { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } };
async function until(what, holds) {
  for (let turn = 0; turn < 300; turn += 1) {
    if (holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail(`it never came: ${what}`);
}
// A pane whose loop runs, as the app would have started it, over a log that is read by
// hand: its start is answered, every later read waits in `open`.
async function watching(side = {}) {
  const open = [];
  let start = piece(0, [INIT]);
  const made = await pane({
    bridge: { status: AWAKE },
    ...side,
    tail: call => {
      if (call.offset === 0 && start) {
        const first = start;
        start = null;
        return first;
      }
      return new Promise(resolve => open.push({ ...call, answer: resolve }));
    },
  });
  made.v.session.link = 'connecting';
  made.v.session.run(made.cx);
  await until('it reads on', () => open.length === 1);
  return { ...made, open };
}

test('a far side that stopped answering without failing: the pane is drawn at the second it says so', async () => {
  let hangs = false;
  const { v, cx } = await watching({
    bridge: { status: () => (hangs ? LOST : AWAKE) },
  });
  hangs = true;
  await pass(cx, 25000);
  assert.deepEqual(
    v.session.kicks.map(k => k.why),
    ['silent']
  );
  // The loop that took its place hears nothing either: at that second the clock says
  // the link is gone, and asks for the frame that shows it (nothing else would).
  for (let s = 0; s < 40; s += 1) {
    const before = cx.notified;
    cx.elapse(1000);
    if (v.session.link === 'offline') {
      assert.ok(cx.notified > before, 'a frame is asked for');
      break;
    }
    for (let turn = 0; turn < 30; turn += 1)
      await new Promise(resolve => setImmediate(resolve));
  }
  assert.equal(v.session.link, 'offline');
  v.session.close();
});

test('of the loops that were replaced the last twenty are kept', async () => {
  const { v, cx } = await watching();
  // A copy of the mod closes each second, and the app drops every copy's calls each time.
  const copies = n => {
    globalThis.__panes = Array.from({ length: n }, () => ({
      mod: 'my-claude',
    }));
  };
  try {
    copies(30);
    await pass(cx, 1000);
    assert.deepEqual(v.session.kicks, []);
    const began = Date.now();
    for (let n = 29; n >= 5; n -= 1) {
      copies(n);
      await pass(cx, 1000);
    }
    assert.equal(v.session.kicks.length, 20, 'twenty-five were replaced');
    assert.deepEqual(
      [...new Set(v.session.kicks.map(k => k.why))],
      ['a copy closed']
    );
    assert.deepEqual(
      [v.session.kicks[0].at - began, v.session.kicks.at(-1).at - began],
      [6000, 25000],
      'the newest'
    );
  } finally {
    globalThis.__panes = undefined;
    v.session.close();
  }
});

// -- the second as a whole --------------------------------------------------------------------------------

test('each thing the clock does has its name, and they come in one order', async () => {
  const { v, cx } = await pane();
  const came = [];
  const named = (owner, name, as = name) => {
    const real = owner[name];
    assert.equal(typeof real, 'function', as);
    owner[name] = (...args) => {
      came.push(as);
      return real.apply(owner, args);
    };
  };
  for (const name of [
    'ringDue',
    'raiseHeld',
    'askThawed',
    'learnTab',
    'seenAgain',
    'publish',
    'refreshStatusLine',
    'watchLoop',
    'lookAgain',
    'countSeconds',
  ])
    named(v, name);
  named(v.session, 'tick', 'session.tick');
  named(v.session, 'renew', 'session.renew');
  named(v.agent, 'tick', 'agent.tick');
  named(v.agent.keys, 'frame', 'agent.keys.frame');
  named(v.composer, 'saveDraft', 'composer.saveDraft');
  const SECOND = [
    'ringDue',
    'raiseHeld',
    'session.tick',
    'askThawed',
    'agent.tick',
    'agent.keys.frame',
    'session.renew',
    'composer.saveDraft',
    'learnTab',
    'seenAgain',
    'publish',
    'watchLoop',
    'lookAgain',
    'countSeconds',
  ];
  cx.elapse(1000);
  assert.deepEqual(came, SECOND);
  // The status line is asked for again in its place when one is due (and is not yet:
  // it was asked for this very second).
  came.length = 0;
  v.refreshStatusLine();
  v.refreshStatusLine();
  came.length = 0;
  cx.elapse(1000);
  assert.deepEqual(came, [
    ...SECOND.slice(0, 11),
    'refreshStatusLine',
    ...SECOND.slice(11),
  ]);
  v.session.close();
});
