// Send now in the reducer (mod/store.js): the lines are those Claude Code 2.1.328 wrote
// when a waiting message was sent now (`delivering`, `stopped`, `nothing_waiting`), cut
// to what the store reads.
import assert from 'node:assert/strict';
import test from 'node:test';

import { apply, canSendNow, createState } from '../mod/store.js';

let seq = 0;
const put = (state, k, d) =>
  apply(state, { s: (seq += 1), t: 1000 + seq, k, d });
const SENDS_NOW = 'interrupt_send_now_v1';
const init = (capabilities = ['interrupt_receipt_v1', SENDS_NOW]) => ({
  type: 'system',
  subtype: 'init',
  session_id: 'S',
  model: 'm',
  capabilities,
});
const lifecycle = (uuid, state) => ({
  type: 'command_lifecycle',
  command_uuid: uuid,
  state,
});
const echo = (uuid, text) => ({
  type: 'user',
  uuid,
  isReplay: true,
  message: { role: 'user', content: [{ type: 'text', text }] },
});
const said = (uuid, text) => ({
  type: 'user',
  uuid,
  message: { role: 'user', content: [{ type: 'text', text }] },
});
const now = (id, uuid) => ({
  type: 'control_request',
  request_id: id,
  request: {
    subtype: 'interrupt',
    send_now: true,
    ...(uuid ? { message_uuid: uuid } : {}),
  },
});
const answer = (id, response) => ({
  type: 'control_response',
  response: { subtype: 'success', request_id: id, response },
});

// A turn for "t1" under way, and "t2" typed behind it.
function waiting(capabilities) {
  const state = createState();
  put(state, 'u', { type: 'user', uuid: 't1', text: 'run the long one' });
  put(state, 'c', lifecycle('t1', 'queued'));
  put(state, 'c', lifecycle('t1', 'started'));
  put(state, 'c', init(capabilities));
  put(state, 'c', echo('t1', 'run the long one'));
  put(state, 'u', { type: 'user', uuid: 't2', text: 'say hi' });
  put(state, 'c', lifecycle('t2', 'queued'));
  return state;
}
const rows = state => state.items.map(row => row.kind);
const queued = state => state.queue.map(q => q.uuid);

test('only a Claude Code that says it knows Send now can be asked for it', () => {
  assert.equal(canSendNow(waiting()), true);
  assert.equal(
    canSendNow(waiting(['interrupt_receipt_v1', 'interrupt_cancel_queued_v1'])),
    false
  );
  // Before any turn it has said nothing of what it can do.
  assert.equal(canSendNow(createState()), false);
});

test('Send now is no Stop: the turn is not shown as stopping, and the message waits until the log says it was taken', () => {
  const state = waiting();
  put(state, 'u', now('mc-1-3', 't2'));
  assert.equal(state.run.stopping ?? false, false);
  assert.deepEqual(queued(state), ['t2']);
  // A Stop's own line still says the turn is being stopped.
  const stopped = waiting();
  put(stopped, 'u', {
    type: 'control_request',
    request_id: 'mc-1-3',
    request: { subtype: 'interrupt', cancel_queued: true },
  });
  assert.equal(stopped.run.stopping, true);
});

test('delivering: the turn goes on, takes the message in, and nothing is said of a stop', () => {
  const state = waiting();
  put(state, 'u', now('mc-1-3', 't2'));
  put(
    state,
    'c',
    answer('mc-1-3', { still_queued: ['t2'], send_now: 'delivering' })
  );
  // (The answer alone moves nothing: Claude Code is still at it.)
  assert.deepEqual(
    [queued(state), state.run.stopping ?? false],
    [['t2'], false]
  );
  put(state, 'c', echo('t2', 'say hi'));
  put(state, 'c', lifecycle('t2', 'started'));
  assert.deepEqual(queued(state), []);
  assert.deepEqual(rows(state), ['user', 'user']);
  put(state, 'c', {
    type: 'result',
    subtype: 'success',
    is_error: false,
    num_turns: 2,
    duration_ms: 900,
  });
  const turn = state.items.at(-1);
  assert.deepEqual(
    [turn.kind, turn.interrupted, turn.failed],
    ['turn', false, false]
  );
});

test('stopped: the turn was cut for the message, and the conversation says that, not "interrupted"', () => {
  const state = waiting();
  put(state, 'u', now('mc-1-3', 't2'));
  put(
    state,
    'c',
    answer('mc-1-3', { still_queued: ['t2'], send_now: 'stopped' })
  );
  // Its result follows: until then the turn is one that is being stopped.
  assert.equal(state.run.stopping, true);
  assert.deepEqual(queued(state), ['t2']);
  put(state, 'c', said('m1', '[Request interrupted by user for tool use]'));
  put(state, 'c', {
    type: 'result',
    subtype: 'error_during_execution',
    is_error: true,
    num_turns: 3,
  });
  put(state, 'c', lifecycle('t1', 'cancelled'));
  put(state, 'c', lifecycle('t2', 'started'));
  put(state, 'c', echo('t2', 'say hi'));
  assert.deepEqual(rows(state), ['user', 'interrupted', 'turn', 'user']);
  const [, mark, turn] = state.items;
  assert.equal(mark.forMessage, true);
  // An interrupted turn, not a failed one: no red box under it.
  assert.deepEqual([turn.interrupted, turn.failed], [true, false]);
  assert.deepEqual(queued(state), []);
  // The turn that was stopped for the message is the only one marked: a Stop of the
  // next turn is the person's own.
  put(state, 'u', {
    type: 'control_request',
    request_id: 'mc-1-4',
    request: { subtype: 'interrupt', cancel_queued: true },
  });
  put(state, 'c', answer('mc-1-4', { still_queued: [], cancelled: [] }));
  put(state, 'c', said('m2', '[Request interrupted by user]'));
  put(state, 'c', {
    type: 'result',
    subtype: 'error_during_execution',
    is_error: true,
    num_turns: 1,
  });
  const stop = state.items.filter(row => row.kind === 'interrupted').at(-1);
  assert.equal(stop.forMessage ?? false, false);
});

test('nothing waiting: the answer changes nothing', () => {
  const state = waiting();
  const before = JSON.stringify([state.run, queued(state), rows(state)]);
  put(state, 'u', now('mc-1-3', 't2'));
  put(
    state,
    'c',
    answer('mc-1-3', { still_queued: [], send_now: 'nothing_waiting' })
  );
  assert.equal(JSON.stringify([state.run, queued(state), rows(state)]), before);
});

test('the answer is read for what it says even when its request was not seen', () => {
  // (The daemon writes its request's line after the request: the answer can be first.)
  const state = waiting();
  put(
    state,
    'c',
    answer('mc-1-3', { still_queued: ['t2'], send_now: 'stopped' })
  );
  put(state, 'u', now('mc-1-3', 't2'));
  put(state, 'c', said('m1', '[Request interrupted by user]'));
  assert.equal(state.items.at(-1).forMessage, true);
});
