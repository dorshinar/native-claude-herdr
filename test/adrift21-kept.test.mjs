// tools/test.sh node test/adrift21-kept.test.mjs
// 11H9: kept.js `sendingOf(slot)` is the one writer of a conversation's `sending` file
// (box20, 11R3). It made its three closures anew at every call (the composer asks at
// every write), and what it kept per conversation (`sendings`) was never let go of: one
// entry for every conversation a pane ever opened in this run of the app.
// Now it is one object per conversation, made when the first pane asks and dropped when
// the conversation's last pane has closed and nothing is held for the pane after it.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { storage } from './stubs/pane.mjs';

const { sendingOf } = await import('../mod/kept.js');

// A box as the composer joins it: what it holds out, whether its pane closed.
const box = (held = []) => {
  const b = {
    held,
    over: false,
    entries: () => b.held,
    closed: () => b.over,
    knows: m => b.held.some(mine => mine.uuid === m.uuid),
  };
  return b;
};
const fileOf = (st, slot) => JSON.parse(st.get(`sending:${slot}`) ?? '[]');

test('one object per conversation for as long as a pane of it runs or something is held, and none after that', t => {
  const st = storage();
  t.after(() => st.end());
  const all = sendingOf('k-one');
  assert.equal(sendingOf('k-one'), all, 'made anew at every call');
  assert.notEqual(sendingOf('k-other'), all);
  const first = box([{ uuid: 'u-1', text: 'on its way' }]);
  assert.deepEqual(all.take([]), []);
  all.join(first);
  all.write();
  assert.deepEqual(fileOf(st, 'k-one'), first.held);
  assert.equal(sendingOf('k-one'), all);
  // The pane closes with the message still out: held for the pane that starts next.
  first.over = true;
  sendingOf('k-one').write();
  assert.equal(
    sendingOf('k-one'),
    all,
    'what the closed pane held is in no other place'
  );
  assert.deepEqual(fileOf(st, 'k-one'), first.held);
  // That pane takes it, and the message arrives: nothing is held, but the pane runs.
  const second = box();
  assert.deepEqual(sendingOf('k-one').take(fileOf(st, 'k-one')), first.held);
  sendingOf('k-one').join(second);
  sendingOf('k-one').write(true);
  assert.deepEqual(fileOf(st, 'k-one'), []);
  assert.equal(sendingOf('k-one'), all);
  // It closes too, with nothing out: nothing is kept of the conversation.
  second.over = true;
  sendingOf('k-one').write();
  assert.notEqual(
    sendingOf('k-one'),
    all,
    'kept for every conversation ever opened'
  );
  assert.equal(st.get('sending:k-one'), undefined);
});

test("a conversation opened again after that begins as the first time: what its file holds is the starting pane's", t => {
  const st = storage();
  t.after(() => st.end());
  const one = box();
  sendingOf('k-two').take([]);
  sendingOf('k-two').join(one);
  one.over = true;
  sendingOf('k-two').write();
  // (Another run's pane left this in the file; nobody of this run holds it.)
  const left = [{ uuid: 'u-left', text: 'left by a pane before' }];
  st.set('sending:k-two', JSON.stringify(left));
  const two = box();
  assert.deepEqual(sendingOf('k-two').take(left), left);
  sendingOf('k-two').join(two);
  two.held = left;
  sendingOf('k-two').write(true);
  assert.deepEqual(fileOf(st, 'k-two'), left);
  // Two panes of one conversation: the second takes nothing the first holds.
  assert.deepEqual(sendingOf('k-two').take(left), []);
});
