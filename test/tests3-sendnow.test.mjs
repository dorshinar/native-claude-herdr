// tools/test.sh node test/tests3-sendnow.test.mjs
// Send now, one waiting message among several: the rows over the box say of each message
// what is true of that one (which is being asked for, which is not, which failed), on a
// real view over a scripted far side (see feat2-pane.test.mjs).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { outgoing, realPane } from './stubs/pane.mjs';
import { click, texts, theme } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');

const KNOWS = [
  'interrupt_receipt_v1',
  'interrupt_cancel_queued_v1',
  'interrupt_send_now_v1',
];
const logged = (v, cx, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed(cx);
};
const lifecycle = (uuid, state) => ({
  type: 'command_lifecycle',
  command_uuid: uuid,
  state,
});
const flush = () => new Promise(resolve => setImmediate(resolve));

// A pane whose Claude works on "t1", with these messages typed behind it.
async function working(waiting = ['t2']) {
  const { v, cx } = await realPane();
  logged(v, cx, 'u', { type: 'user', uuid: 't1', text: 'run the long one' });
  logged(v, cx, 'c', lifecycle('t1', 'started'));
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    model: 'm',
    capabilities: KNOWS,
  });
  for (const uuid of waiting) {
    logged(v, cx, 'u', { type: 'user', uuid, text: `say ${uuid}` });
    logged(v, cx, 'c', lifecycle(uuid, 'queued'));
  }
  return { v, cx };
}
// The log says the turn took a waiting message in.
const taken = (v, cx, uuid) => logged(v, cx, 'c', lifecycle(uuid, 'started'));
const toDaemon = far => far.asked.filter(a => a.to === 'daemon');
// What each row over the box says: [its text, "sending" | "send now" | "nothing"], read
// from the words drawn (each row begins with "Waiting").
const rows = v => {
  const drawn = v.queue(theme);
  if (!drawn) return [];
  const out = [];
  for (const word of texts(drawn)) {
    if (word === 'Waiting') out.push([null, 'nothing']);
    else if (word === 'Sending now…') out.at(-1)[1] = 'sending';
    else if (word === 'Send now') out.at(-1)[1] = 'send now';
    else out.at(-1)[0] ??= word;
  }
  return out;
};
// The daemon's answer to a Send now, given when the test says so.
function held(send_now, still_queued = []) {
  const said = {
    ok: true,
    request_id: 'mc-1-1',
    response: { subtype: 'success', response: { still_queued, send_now } },
  };
  let answer;
  const gate = new Promise(resolve => (answer = () => resolve(said)));
  return { ops: { interrupt: () => gate }, answer };
}

test('a click on one waiting row marks that row as being sent, not the others', async () => {
  const { ops, answer } = held('delivering');
  const far = farSide({ ops });
  const { v, cx } = await working(['t2', 't3', 't4']);
  const pressed = click(v.queue(theme), `${v.key}-queued-now-1`, cx);
  await flush();
  // Claude Code is being asked, for that one alone.
  assert.deepEqual(
    toDaemon(far).map(cmd => [cmd.op, cmd.message_uuid]),
    [['interrupt', 't3']]
  );
  assert.deepEqual(rows(v), [
    ['say t2', 'send now'],
    ['say t3', 'sending'],
    ['say t4', 'send now'],
  ]);
  answer();
  await pressed;
  await cx.settle();
  // Its answer lists nothing else as taken along: the others are still to be pressed.
  assert.deepEqual(rows(v), [
    ['say t2', 'send now'],
    ['say t3', 'sending'],
    ['say t4', 'send now'],
  ]);
});

test('"Nothing was waiting" is about the message that was asked for: said of no other row', async () => {
  const { ops, answer } = held('nothing_waiting');
  farSide({ ops });
  const { v, cx } = await working(['t2', 't3']);
  const asked = v.sendNow('t2', cx);
  await flush();
  // While Claude Code is asked, the log catches up: the turn had taken t2 in.
  taken(v, cx, 't2');
  answer();
  await asked;
  // Nothing of t2 is left to speak of; t3 waits as it did, and no line is about it.
  assert.equal(v.error, null);
  assert.deepEqual(rows(v), [['say t3', 'send now']]);
});

test('a message whose send failed is not listed as waiting: no row, nothing to send now', async () => {
  const far = farSide();
  const { v, cx } = await working([]);
  // One on its way to the daemon waits behind the turn…
  outgoing(v.session, {
    uuid: 'x1',
    text: 'on its way',
    at: Date.now(),
    failed: null,
  });
  assert.deepEqual(rows(v), [['on its way', 'send now']]);
  // …and one that did not get there does not (the box has its words again).
  Object.assign(v.session.outbox[0], { answer: 'none', why: 'no link' });
  assert.deepEqual(v.session.waiting(), []);
  assert.equal(v.queue(theme), null);
  await v.sendNowKey(cx);
  assert.deepEqual(toDaemon(far), []);
});
