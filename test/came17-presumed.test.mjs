// tools/test.sh node test/came17-presumed.test.mjs
// 9H3: "this run is the pane's presumption until Claude Code speaks" was two fields with
// two lifecycles (`run.next`, `run.own`): Claude Code's `running` took one and left the
// other, so a waiting message discarded under a turn Claude Code had just named put the
// pane at rest. One field, `run.presumed`, which every word of Claude Code's takes.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { lifecycle } from './stubs/pane.mjs';

const { apply, createState, isBusy } = await import('../mod/store.js');

const feed = (state, d, k = 'c') =>
  apply(state, { s: (state.seq ?? 0) + 1, t: 1000, k, d });
const said = (state, uuid, text) =>
  feed(state, { type: 'user', uuid, text, images: [], files: [] }, 'u');
const state_changed = word => ({
  type: 'system',
  subtype: 'session_state_changed',
  state: word,
});
const result = () => ({
  type: 'result',
  subtype: 'success',
  is_error: false,
  usage: {},
  total_cost_usd: 0,
});
function atRest() {
  const state = createState();
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  feed(state, state_changed('idle'));
  return state;
}
// A turn ended with a message typed ahead behind it: the pane presumes the next turn.
function behindATurn() {
  const state = atRest();
  said(state, 'u1', 'first');
  feed(state, lifecycle('u1', 'started'));
  said(state, 'u2', 'typed ahead');
  feed(state, result());
  assert.equal(
    isBusy(state),
    true,
    'the message typed ahead is presumed to begin'
  );
  assert.equal(state.run.presumed, 'queue');
  return state;
}

test('9H3: a waiting message discarded under a turn Claude Code says is running: the pane goes on', () => {
  const state = behindATurn();
  feed(state, state_changed('running'));
  assert.equal(
    state.run.presumed,
    null,
    "Claude Code's word takes the presumption"
  );
  feed(state, lifecycle('u2', 'discarded'));
  assert.equal(isBusy(state), true);
  assert.notEqual(state.run.since, 0);
  feed(state, state_changed('idle'));
  assert.equal(isBusy(state), false);
});

test('9H3: with no word of Claude Code between, the waiting message taken back ends the presumed run', () => {
  const state = behindATurn();
  feed(state, lifecycle('u2', 'cancelled'));
  assert.equal(isBusy(state), false);
  assert.equal(state.run.presumed, null);
});

test('9H3: the presumption names its message, and each of `started`, `running`, the end takes it', () => {
  for (const word of [
    lifecycle('u1', 'started'),
    state_changed('running'),
    state_changed('idle'),
  ]) {
    const state = atRest();
    said(state, 'u1', 'first');
    assert.equal(state.run.presumed, 'u1');
    feed(state, word);
    assert.equal(state.run.presumed, null);
  }
  const state = behindATurn();
  feed(state, lifecycle('u2', 'started'));
  assert.equal(state.run.presumed, null);
  assert.equal(isBusy(state), true);
});

test('9H3: a message sent is put behind whatever `isBusy` calls a turn', () => {
  const state = atRest();
  feed(state, state_changed('requires_action'));
  assert.equal(isBusy(state), true);
  said(state, 'u1', 'while a card waits');
  assert.deepEqual(
    state.queue.map(q => q.uuid),
    ['u1']
  );
  assert.equal(state.run.presumed, null);
});
