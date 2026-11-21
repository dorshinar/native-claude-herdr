// tools/test.sh node test/main9-taken.test.mjs
// 9C3: the "Not sent" row of a Stop's message goes when a box takes the message back
// (store.js `takenBack`): it stood on for a command of the pane that had waited (it
// comes back into the empty box as typed) and for a message of files alone (they are
// attached again), and stayed above the same thing when it was sent again.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, lifecycle, logged, realPane, storage } from './stubs/pane.mjs';

await import('../mod/main.js');
const { apply } = await import('../mod/store.js');

holdClock();

// The recorded conversation up to the moment a message waits behind the turn.
const UNTIL = 174;
const said = (state, uuid, text, more = {}) =>
  apply(state, {
    s: state.seq + 1,
    t: 1000,
    k: 'u',
    d: { type: 'user', uuid, text, images: [], files: [], ...more },
  });

async function busy(t) {
  const kept = storage();
  t.after(() => kept.end());
  farSide();
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: UNTIL });
  t.after(() => v.session.close());
  // (The words that wait in the recording are taken first: the box is empty for the case.)
  logged(v, cx, 'c', lifecycle(v.session.state.queue[0].uuid, 'cancelled'));
  cx.elapse(0);
  v.composer.clear(cx);
  return { v, cx, s: v.session.state };
}

test('a command of the pane that waited comes back into the empty box, and no row says it a second time', async t => {
  const { v, cx, s } = await busy(t);
  said(s, 'u-cmd', '/rename new name');
  logged(v, cx, 'c', lifecycle('u-cmd', 'cancelled'));
  cx.elapse(0);
  assert.equal(v.composer.text(), '/rename new name');
  assert.equal(s.byId.has('user:u-cmd'), false);
});

test('one that could not go into the box (it holds a draft) keeps its row: that is where it is seen', async t => {
  const { v, cx, s } = await busy(t);
  v.composer.setText('a draft', cx);
  said(s, 'u-cmd', '/rename new name');
  logged(v, cx, 'c', lifecycle('u-cmd', 'cancelled'));
  cx.elapse(0);
  assert.equal(v.composer.text(), 'a draft');
  assert.equal(s.byId.get('user:u-cmd')?.delivery, 'cancelled');
});

test('a message of files alone: they are attached again, and its row goes', async t => {
  const { v, cx, s } = await busy(t);
  said(s, 'u-files', '', { files: ['/x/trace.log'] });
  logged(v, cx, 'c', lifecycle('u-files', 'cancelled'));
  cx.elapse(0);
  assert.deepEqual(await Promise.all(v.composer.files.map(f => f.there)), ['/x/trace.log']);
  assert.equal(s.byId.has('user:u-files'), false);
});
