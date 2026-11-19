// A sound and a toast when Claude needs the person or finished and the pane is not looked
// at: what is rung, when, and when nothing is. (The app's `notify` and `playSound` are
// kept by the stand-in in __notified.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

const { apply } = await import('../mod/store.js');

holdClock();

const rung = () => globalThis.__notified;
const sounds = () =>
  rung()
    .filter(([what]) => what === 'sound')
    .map(([, name]) => name);
const toasts = () =>
  rung()
    .filter(([what]) => what === 'notify')
    .map(([, toast]) => toast);

async function pane() {
  globalThis.__shared = {};
  globalThis.__notified = [];
  globalThis.__window = undefined;
  farSide();
  const { v, cx } = await realPane();
  const state = v.session.state;
  const logged = (k, d) => {
    apply(state, { s: state.seq + 1, t: Date.now(), k, d });
    v.changed(cx);
  };
  const card = (id = 'q1') =>
    logged('c', {
      type: 'control_request',
      request_id: id,
      request: {
        subtype: 'can_use_tool',
        tool_name: 'Bash',
        input: { command: 'make clean' },
      },
    });
  const said = text =>
    logged('c', {
      type: 'assistant',
      message: {
        id: `m${state.seq}`,
        role: 'assistant',
        content: [{ type: 'text', text }],
      },
    });
  const begins = () =>
    logged('c', {
      type: 'stream_event',
      event: { type: 'message_start', message: { id: `m${state.seq}` } },
    });
  const ends = (more = {}) =>
    logged('c', {
      type: 'result',
      subtype: 'success',
      num_turns: 1,
      duration_api_ms: 10,
      ...more,
    });
  // The pane is on screen from now on (a frame draws it more often than this is asked).
  const watched = () => {
    v.lastRender = Date.now() + 3_600_000;
  };
  return { v, cx, state, logged, card, said, begins, ends, watched };
}

test('a card that comes while nobody looks rings once, the better part of a second later', async () => {
  const { cx, card, logged } = await pane();
  cx.elapse(500);
  card();
  assert.deepEqual(rung(), [], 'not at once');
  // The pane's clock ticks half a second on: the card is not a second old yet.
  cx.elapse(500);
  assert.deepEqual(
    rung(),
    [],
    'not before the person had the time to see it come'
  );
  cx.elapse(1000);
  assert.deepEqual(rung(), [
    ['sound', 'blocked'],
    [
      'notify',
      { title: 'w needs you', body: 'Bash: make clean', level: 'warning' },
    ],
  ]);
  // The same card still waits, and more is logged meanwhile: it rang.
  logged('b', { type: 'branch', name: 'main' });
  cx.elapse(5000);
  assert.equal(rung().length, 2);
});

test('a card that waits behind another rings when it becomes the one to answer', async () => {
  const { cx, card, logged, state } = await pane();
  card('q1');
  cx.elapse(2000);
  assert.deepEqual(sounds(), ['blocked']);
  // A second question comes while the first still waits: the pane shows the first.
  card('q2');
  cx.elapse(2000);
  assert.deepEqual(sounds(), ['blocked']);
  // The first is answered: the second is what waits now, and nobody looks.
  logged('u', {
    type: 'control_response',
    response: { subtype: 'success', request_id: 'q1', response: { behavior: 'allow' } },
  });
  assert.deepEqual(
    state.asks.map(a => a.id),
    ['q2']
  );
  cx.elapse(2000);
  assert.deepEqual(sounds(), ['blocked', 'blocked']);
});

test('nothing rings for a pane that is looked at, then or later', async () => {
  const { v, cx, card, watched } = await pane();
  watched();
  card();
  cx.elapse(3000);
  assert.deepEqual(rung(), []);
  // Looked away afterwards: the card was seen as it came.
  v.lastRender = 0;
  cx.elapse(5000);
  assert.deepEqual(rung(), []);
});

test('a pane drawn in a window that is behind another is not looked at', async () => {
  const { v, cx, card, watched } = await pane();
  watched();
  globalThis.__window = { active: false };
  assert.equal(v.looking(), false);
  card();
  cx.elapse(2000);
  assert.deepEqual(sounds(), ['blocked']);
  globalThis.__window = undefined;
});

test('what a pane reads as it opens rings for nothing; what comes after does', async () => {
  const { v, cx, card, begins, ends, logged } = await pane();
  // A snapshot of the log, a moment ago: a card that waits in it, a turn that ended in it.
  v.session.snapshotAt = Date.now();
  begins();
  ends();
  card('old');
  logged('c', { type: 'system', subtype: 'ui_toast', text: 'from before' });
  cx.elapse(2500);
  assert.deepEqual(rung(), []);
  // Seconds later it is level with the daemon: that card answered, the next one is news.
  cx.elapse(1000);
  logged('u', {
    type: 'control_response',
    response: { subtype: 'success', request_id: 'old', response: { behavior: 'allow' } },
  });
  card('new');
  cx.elapse(2000);
  assert.deepEqual(sounds(), ['blocked']);
});

test('a pane Herdr hears as an agent is rung for by Herdr, not here', async () => {
  const { v, cx, card } = await pane();
  v.agent.address = 't9';
  v.agent.seen = true;
  assert.equal(v.agent.speaks, true);
  card();
  cx.elapse(3000);
  assert.deepEqual(rung(), []);
});

test('a turn that ends unseen says that it finished, with its last words', async () => {
  const { v, cx, begins, said, ends } = await pane();
  begins();
  said('All green: 12 tests pass.');
  cx.elapse(3000);
  assert.deepEqual(rung(), [], 'working rings for nothing');
  ends();
  cx.elapse(2000);
  assert.deepEqual(rung(), [
    ['sound', 'done'],
    [
      'notify',
      {
        title: 'w finished',
        body: 'All green: 12 tests pass.',
        level: 'success',
      },
    ],
  ]);
  assert.equal(v.standing(), 'done');
});

test('a turn the person stopped is not said as finished', async () => {
  const { v, cx, state, begins, said, ends } = await pane();
  begins();
  said('Half way thr');
  state.run.stopping = true; // Stop was pressed
  ends({ subtype: 'error_during_execution', is_error: true });
  cx.elapse(3000);
  assert.deepEqual(rung(), []);
  assert.equal(v.standing(), 'idle');
});

test('a turn that ends on a card rings for the card alone', async () => {
  const { cx, begins, card, ends } = await pane();
  begins();
  card();
  cx.elapse(2000);
  ends(); // a subagent's turn, while the question still waits
  cx.elapse(2000);
  assert.deepEqual(sounds(), ['blocked']);
});

test("Claude Code's own notification goes to Herdr's toasts at once, one for later when it is due", async () => {
  const { cx, logged } = await pane();
  logged('c', { type: 'system', subtype: 'ui_toast', text: 'Build ready' });
  assert.deepEqual(toasts(), [
    { title: 'Claude Code', body: 'Build ready', level: 'info', timeout: 6000 },
  ]);
  logged('c', {
    type: 'system',
    subtype: 'ui_notify',
    text: 'Tea',
    delay_ms: 5000,
    plugin: 'timer',
  });
  cx.elapse(4000);
  assert.equal(toasts().length, 1);
  cx.elapse(2000);
  assert.deepEqual(toasts()[1], {
    title: 'Plugin timer',
    body: 'Tea',
    level: 'info',
    timeout: 6000,
  });
  assert.deepEqual(sounds(), []);
});
