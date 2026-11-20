// Between two turns of a queue. A message typed ahead starts the next turn the moment a
// turn ends: after the turn's `result` Claude Code says the queued message `started`, and
// `idle` only after the last one (seen with 2.1.328: `result`, 14 ms later `started`, 47 ms
// later the next turn's first status). A read of the log can end right behind `result`:
// what the pane, its stand-in among Herdr's agents and the person's ears get there.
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
  const typed = (uuid, text) =>
    logged('u', { type: 'user', uuid, text, images: [], files: [] });
  const said = text =>
    logged('c', {
      type: 'assistant',
      message: {
        id: `m${state.seq}`,
        role: 'assistant',
        content: [{ type: 'text', text }],
      },
    });
  const ends = (more = {}) =>
    logged('c', {
      type: 'result',
      subtype: 'success',
      num_turns: 1,
      duration_api_ms: 10,
      ...more,
    });
  const session = how =>
    logged('c', {
      type: 'system',
      subtype: 'session_state_changed',
      state: how,
    });
  return { v, cx, state, logged, lifecycle, typed, said, ends, session };
}

// A turn under way with a second message typed ahead, up to the first turn's end.
// `tells`: Claude Code says how its session stands (it does, told to by the daemon).
async function queued({ tells = true } = {}) {
  const p = await pane();
  p.typed('u1', 'one');
  if (tells) p.session('running');
  p.lifecycle('u1', 'queued');
  p.lifecycle('u1', 'started');
  p.logged('c', { type: 'system', subtype: 'status', status: 'requesting' });
  p.said('answer one');
  p.typed('u2', 'two');
  p.lifecycle('u2', 'queued');
  assert.equal(p.state.queue.length, 1);
  p.ends();
  return p;
}

test('a turn that ends with a message typed ahead behind it is not the end of the work', async () => {
  const { v, cx, state, logged, lifecycle, said, ends, session } =
    await queued();
  // The read ended right behind `result`.
  assert.equal(isBusy(state), true);
  assert.equal(v.standing(), 'working');
  assert.equal(v.report().status, 'working'); // what the stand-in tells Herdr
  assert.deepEqual(
    state.items.map(row => row.kind),
    ['user', 'text', 'turn']
  );
  // However late the next read comes: no sound, no "finished".
  cx.elapse(3000);
  assert.deepEqual(rung(), []);
  assert.equal(v.unseenDone, false);
  lifecycle('u1', 'completed');
  lifecycle('u2', 'started');
  logged('c', { type: 'system', subtype: 'status', status: 'requesting' });
  // The second turn counts its own time.
  const since = state.run.since;
  assert.ok(since > 0);
  said('answer two');
  ends();
  lifecycle('u2', 'completed');
  session('idle');
  assert.equal(v.standing(), 'idle');
  assert.deepEqual(
    state.items.map(row => row.kind),
    ['user', 'text', 'turn', 'user', 'text', 'turn']
  );
  // The last turn's end is the one that is rung for, once.
  cx.elapse(2000);
  assert.deepEqual(
    rung()
      .filter(([what]) => what === 'sound')
      .map(([, name]) => name),
    ['done']
  );
});

test('a queued message that is taken back between the turns leaves the pane at rest', async () => {
  // With Claude Code's own word on it, and without (a log from before it said so).
  for (const tells of [true, false]) {
    const { v, state, lifecycle, session } = await queued({ tells });
    assert.equal(v.standing(), 'working', `tells: ${tells}`);
    lifecycle('u1', 'completed');
    lifecycle('u2', 'cancelled');
    if (tells) session('idle');
    assert.equal(isBusy(state), false, `tells: ${tells}`);
    assert.equal(v.standing(), 'idle', `tells: ${tells}`);
    assert.equal(state.queue.length, 0);
    // (Back in the box: the pane takes it when the log says so, keep12-returned.)
    assert.equal(v.composer.text(), 'two');
    assert.deepEqual(state.returned, []);
    v.session.close(); // (the next pane is of the same conversation: this one took the message)
  }
});

test('a turn that ends with nothing behind it ends the work, as it did', async () => {
  const { v, cx, state, typed, lifecycle, said, ends, session, logged } =
    await pane();
  typed('u1', 'one');
  session('running');
  lifecycle('u1', 'started');
  logged('c', { type: 'system', subtype: 'status', status: 'requesting' });
  said('answer one');
  ends();
  assert.equal(isBusy(state), false);
  assert.equal(v.standing(), 'idle');
  cx.elapse(2000);
  assert.equal(rung().filter(([what]) => what === 'sound').length, 1);
});
