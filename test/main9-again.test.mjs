// tools/test.sh node test/main9-again.test.mjs
// 9C1: a message that the log gave back (a Stop took it while it waited) is never the
// "same message" again. The pane remembers a send that failed by its uuid (`unsent`), so
// that the same words sent again are not handed to Claude twice; but a uuid the log gave
// back is one the daemon will not hand to Claude Code at all any more. Where the send's
// "no answer" came after the log had given the message back (its row gone with the
// words into the box), nothing let go of that memory: Enter sent the words under the old
// uuid, the daemon answered "again", the box emptied, and Claude never got them.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, lifecycle, logged, realPane, storage } from './stubs/pane.mjs';

await import('../mod/main.js');

holdClock();

const WORDS = 'queued while busy: say hi after you finish';
// The recorded conversation up to the moment the message waits behind the turn.
const UNTIL = 174;

async function waiting(t) {
  const kept = storage();
  t.after(() => kept.end());
  farSide();
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: UNTIL });
  t.after(() => v.session.close());
  const { uuid, text } = v.session.state.queue[0];
  assert.equal(text, WORDS);
  return { v, cx, uuid };
}

test('the log gives the message back, then its send says "no answer": it is not remembered as unsent, and sent again it is a new message', async t => {
  const { v, cx, uuid } = await waiting(t);
  logged(v, cx, 'c', lifecycle(uuid, 'cancelled'));
  assert.equal(v.composer.text(), WORDS);
  assert.equal(v.session.came.has(uuid), true);
  // (What `hand`'s and `shell`'s failure do.)
  v.session.arm({ uuid, text: WORDS, images: [], files: [] });
  assert.equal(v.session.unsent, null);
  assert.notEqual(v.session.sendsAs({ text: WORDS, images: [], files: [] }), uuid);
});

test('the other order: "no answer" first, then the log gives it back: the memory goes', async t => {
  const { v, cx, uuid } = await waiting(t);
  v.session.arm({ uuid, text: WORDS, images: [], files: [] });
  assert.equal(v.session.unsent?.uuid, uuid);
  // (Until the log speaks, the same words are the same message.)
  assert.equal(v.session.sendsAs({ text: WORDS, images: [], files: [] }), uuid);
  logged(v, cx, 'c', lifecycle(uuid, 'cancelled'));
  assert.equal(v.session.unsent, null);
  assert.notEqual(v.session.sendsAs({ text: WORDS, images: [], files: [] }), uuid);
});

test('a send that failed and that the log never gave back is still the same message', async t => {
  const { v } = await waiting(t);
  v.session.arm({ uuid: 'u-other', text: 'hello', images: [], files: [] });
  assert.equal(v.session.sendsAs({ text: 'hello', images: [], files: [] }), 'u-other');
  assert.notEqual(v.session.sendsAs({ text: 'hello!', images: [], files: [] }), 'u-other');
});
