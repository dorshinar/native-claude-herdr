// tools/test.sh node test/tests3-queue.test.mjs
// Between two turns of a queue (see daemon5.test.mjs): the mark "a turn ended with a
// message behind it that has not begun" must go when that message begins, and a message
// taken back ends the work only when nothing else waits and nothing is asked.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

const { apply, isBusy } = await import('../mod/store.js');

holdClock();

const rung = () => globalThis.__notified;

async function pane() {
  globalThis.__shared = {};
  globalThis.__notified = [];
  globalThis.__window = undefined;
  farSide();
  const { v, cx } = await realPane();
  const state = v.session.state;
  // One line of the log, and the pane drawn with it (a read ended here).
  const logged = (k, d) => {
    apply(state, { s: state.seq + 1, t: Date.now(), k, d });
    v.changed(cx);
  };
  const lifecycle = (uuid, how) =>
    logged('c', { type: 'command_lifecycle', command_uuid: uuid, state: how });
  // A message typed while Claude works: it waits its turn.
  const typed = (uuid, text) => {
    logged('u', { type: 'user', uuid, text, images: [], files: [] });
    lifecycle(uuid, 'queued');
  };
  const said = text =>
    logged('c', {
      type: 'assistant',
      message: {
        id: `m${state.seq}`,
        role: 'assistant',
        content: [{ type: 'text', text }],
      },
    });
  const ends = () =>
    logged('c', {
      type: 'result',
      subtype: 'success',
      num_turns: 1,
      duration_api_ms: 10,
    });
  const session = how =>
    logged('c', {
      type: 'system',
      subtype: 'session_state_changed',
      state: how,
    });
  // A turn under way, up to its answer.
  logged('u', { type: 'user', uuid: 'u1', text: 'one', images: [], files: [] });
  session('running');
  lifecycle('u1', 'queued');
  lifecycle('u1', 'started');
  logged('c', { type: 'system', subtype: 'status', status: 'requesting' });
  said('answer one');
  return { v, cx, state, logged, lifecycle, typed, said, ends, session };
}

test('once a queued turn has started, a later message typed and taken back does not end it', async () => {
  const { v, cx, state, logged, lifecycle, typed, said, ends, session } =
    await pane();
  typed('u2', 'two');
  ends();
  lifecycle('u1', 'completed');
  lifecycle('u2', 'started');
  logged('c', { type: 'system', subtype: 'status', status: 'requesting' });
  said('answer two, so far');
  const since = state.run.since;
  assert.ok(since > 0);
  // Another one typed while the second turn runs, and taken back with its ×.
  typed('u3', 'three');
  assert.equal(state.queue.length, 1);
  lifecycle('u3', 'cancelled');
  assert.equal(state.queue.length, 0);
  // (Back in the box: the pane takes it when the log says so, keep12-returned.)
  assert.equal(v.composer.text(), 'three');
  assert.deepEqual(state.returned, []);
  // The second turn is still under way: for the pane, for Herdr, for the person's ears.
  assert.equal(isBusy(state), true);
  assert.equal(state.run.since, since, "the turn's clock runs on");
  assert.equal(v.standing(), 'working');
  assert.equal(v.report().status, 'working');
  cx.elapse(3000);
  assert.deepEqual(rung(), []);
  assert.equal(v.unseenDone, false);
  // And its real end is rung for, once.
  ends();
  lifecycle('u2', 'completed');
  session('idle');
  assert.equal(v.standing(), 'idle');
  cx.elapse(2000);
  assert.deepEqual(
    rung()
      .filter(([what]) => what === 'sound')
      .map(([, name]) => name),
    ['done']
  );
});

test('two messages wait between the turns and one is taken back: the other still stands behind', async () => {
  const { v, cx, state, lifecycle, typed, ends } = await pane();
  typed('u2', 'two');
  typed('u3', 'three');
  ends();
  lifecycle('u1', 'completed');
  assert.equal(v.standing(), 'working');
  lifecycle('u2', 'cancelled');
  assert.deepEqual(
    state.queue.map(m => m.text),
    ['three']
  );
  assert.equal(isBusy(state), true);
  assert.equal(v.standing(), 'working');
  cx.elapse(3000);
  assert.deepEqual(rung(), []);
  // The last one taken back too: now nothing is under way.
  lifecycle('u3', 'cancelled');
  assert.equal(isBusy(state), false);
  assert.equal(v.standing(), 'idle');
});

test('the last waiting message is taken back between the turns while a card waits: the card still asks', async () => {
  const { state, lifecycle, typed, ends, session } = await pane();
  typed('u2', 'two');
  ends();
  lifecycle('u1', 'completed');
  // Something asks the person (an agent in the background wants a permission).
  session('requires_action');
  lifecycle('u2', 'cancelled');
  assert.equal(state.queue.length, 0);
  assert.equal(state.run.state, 'requires_action');
  assert.equal(isBusy(state), true);
});
