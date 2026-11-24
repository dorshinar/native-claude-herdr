// What a pane says of itself to the rest of Herdr. Under the shared key
// ("my-claude.status") only while Herdr does not hear it as one of its agents: an agent's
// state, and whether the end of its turn was seen, are Herdr's own to keep.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, named, realPane, settled } from './stubs/pane.mjs';

const { apply } = await import('../mod/store.js');

holdClock();

// The pane's word under the shared key, or null when it has none there.
const word = () =>
  globalThis.__shared?.['my-claude.status']?.[named('t')]?.status ?? null;

async function pane() {
  globalThis.__shared = {};
  farSide();
  const { v, cx } = await realPane();
  // (Its log was read to its end: of a conversation still being read nothing is said.)
  v.session.snapshotAt = 1;
  const state = v.session.state;
  const logged = (k, d) => {
    apply(state, { s: state.seq + 1, t: Date.now(), k, d });
    v.changed(cx);
  };
  // A turn from its first word to its end.
  const turn = () => {
    logged('c', {
      type: 'stream_event',
      event: { type: 'message_start', message: { id: `m${state.seq}` } },
    });
    logged('c', {
      type: 'result',
      subtype: 'success',
      num_turns: 1,
      duration_api_ms: 10,
    });
  };
  // Herdr lists the pane through its stand-in, or does not.
  const listed = on => {
    v.agent.address = on ? 't9' : null;
    v.agent.seen = on;
  };
  return { v, cx, logged, turn, listed };
}

test('looking: the pane was drawn a moment ago', async () => {
  const { v, cx } = await pane();
  assert.equal(v.looking(), false, 'never drawn');
  v.lastRender = Date.now();
  assert.equal(v.looking(), true);
  cx.elapse(1400);
  assert.equal(v.looking(), true);
  cx.elapse(200);
  assert.equal(v.looking(), false);
});

test('a pane that is no agent of Herdr says how it stands, and a turn that ended unseen is done until it is looked at', async () => {
  const { v, cx, logged, turn } = await pane();
  v.changed(cx);
  assert.equal(word(), 'idle');
  logged('c', {
    type: 'stream_event',
    event: { type: 'message_start', message: { id: 'm' } },
  });
  assert.equal(word(), 'working');
  logged('c', {
    type: 'result',
    subtype: 'success',
    num_turns: 1,
    duration_api_ms: 10,
  });
  assert.equal(word(), 'idle');
  // Nobody looked: a second later it is said as done.
  cx.elapse(1000);
  assert.equal(word(), 'done');
  cx.elapse(60000);
  assert.equal(word(), 'done');
  // Looked at: not news any more.
  v.lastRender = Date.now();
  cx.elapse(1000);
  assert.equal(word(), 'idle');
  // A turn that ends while the pane is looked at was seen.
  v.lastRender = Date.now() + 1000;
  turn();
  cx.elapse(1000);
  assert.equal(word(), 'idle');
});

test('a pane Herdr hears as an agent has no word under the shared key, and keeps no "done until seen" of its own', async () => {
  const { v, cx, turn, listed } = await pane();
  v.changed(cx);
  assert.equal(word(), 'idle');
  // The stand-in is listed: within a second the pane's own word is gone.
  listed(true);
  assert.equal(v.agent.speaks, true);
  cx.elapse(1000);
  assert.equal(word(), null);
  // A turn ends unseen: Herdr knows, the pane notes nothing beside it.
  turn();
  cx.elapse(2000);
  assert.equal(word(), null);
  assert.ok(!v.unseenDone);
  assert.equal(v.report().status, 'idle');
  // The stand-in is gone: the pane speaks for itself again.
  listed(false);
  cx.elapse(1000);
  assert.equal(word(), 'idle');
});

test('a pane that closes takes its word with it', async () => {
  const { v, cx } = await pane();
  v.changed(cx);
  assert.equal(word(), 'idle');
  // (Its Agent's first look for its pane has come back: a close waits for one that is out.)
  await settled();
  await v.close(cx);
  assert.equal(word(), null);
});
