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
import { appHome } from './stubs/herdr.mjs';
import { holdClock, lifecycle, logged, realPane, settled, storage, unsent } from './stubs/pane.mjs';

await import('../mod/main.js');

holdClock();

const WORDS = 'queued while busy: say hi after you finish';
// The recorded conversation up to the moment the message waits behind the turn.
const UNTIL = 174;
// Words of the test's own, sent while that one waits, and how a send fails.
const AGAIN = 'and say it twice';
const NO_ANSWER = { ok: false, error: 'no answer' };
const message = text => ({ text, images: [], files: [] });

// `ops`: how the daemon answers a command (far.mjs): the sends here fail as a real one
// does, through the far side, so that what remembers them is the session's own code
// (`hand`, `shell`), not the test's hand.
async function waiting(t, ops = {}) {
  const kept = storage();
  t.after(() => kept.end());
  // (The sender's text is read from the app's folder, which the storage stands in for.)
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  farSide({ ops });
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: UNTIL });
  t.after(() => v.session.close());
  const { uuid, text } = v.session.state.queue[0];
  assert.equal(text, WORDS);
  return { v, cx, uuid };
}

test('the log gives the message back, then its send says "no answer": it is not remembered as unsent, and sent again it is a new message', async t => {
  let fail = null;
  const { v, cx } = await waiting(t, {
    user: () => new Promise(resolve => (fail = () => resolve(NO_ANSWER))),
  });
  // The send is on its way, the daemon has the message (it waits behind the turn), a
  // Stop takes it back: its words are in the box by the log's word.
  const entry = v.session.post(message(AGAIN));
  await settled();
  const { uuid } = entry;
  logged(v, cx, 'u', { type: 'user', uuid, ...message(AGAIN) });
  logged(v, cx, 'c', lifecycle(uuid, 'cancelled'));
  assert.equal(v.composer.text(), AGAIN);
  assert.equal(Boolean(v.session.sent.get(uuid).log?.back), true);
  // Only now the send says that it got no answer.
  fail();
  await entry.going;
  assert.equal(entry.failed, 'no answer');
  assert.equal(v.session.sent.get(uuid).answer, 'none', 'the failed send was remembered');
  assert.equal(unsent(v.session), null);
  assert.notEqual(v.session.sendsAs(message(AGAIN)), uuid);
});

test('the other order: "no answer" first, then the log gives it back: the memory goes', async t => {
  const { v, cx } = await waiting(t, { user: () => NO_ANSWER });
  const entry = v.session.post(message(AGAIN));
  await entry.going;
  const { uuid } = entry;
  assert.equal(unsent(v.session)?.uuid, uuid);
  // (Until the log speaks, the same words are the same message.)
  assert.equal(v.session.sendsAs(message(AGAIN)), uuid);
  // It had arrived all the same and waited behind the turn: a Stop gives it back.
  v.session.state.queue.push({ uuid, ...message(AGAIN), at: 1 });
  logged(v, cx, 'c', lifecycle(uuid, 'cancelled'));
  assert.equal(Boolean(v.session.sent.get(uuid).log?.back), true);
  assert.equal(unsent(v.session), null);
  assert.notEqual(v.session.sendsAs(message(AGAIN)), uuid);
});

test('a send that failed and that the log never gave back is still the same message', async t => {
  let fails = true;
  const answer = () => (fails ? NO_ANSWER : { ok: true });
  const { v } = await waiting(t, { user: answer, bash: answer });
  const s = v.session;
  const entry = s.post(message('hello'));
  await entry.going;
  const { uuid } = entry;
  assert.equal(s.sendsAs(message('hello')), uuid);
  assert.notEqual(s.sendsAs(message('hello!')), uuid);
  // (The same words with a picture or a file they did not have are another message.)
  assert.notEqual(s.sendsAs({ ...message('hello'), images: [{ path: '/x/a.png' }] }), uuid);
  assert.notEqual(s.sendsAs({ ...message('hello'), files: ['/x/a.log'] }), uuid);
  // Sent again it goes under the same name, and once it has its answer nothing is unsent.
  fails = false;
  assert.equal(await s.user(message('hello')), uuid);
  assert.equal(unsent(s), null);
  assert.notEqual(s.sendsAs(message('hello')), uuid);
  // A "!" line likewise: remembered when it got no answer, forgotten when it ran.
  fails = true;
  await assert.rejects(s.line('!ls -la').sent, /no answer/);
  const line = unsent(s)?.uuid;
  assert.equal(unsent(s)?.text, '!ls -la');
  assert.equal(s.sendsAs({ text: '!ls -la' }), line);
  fails = false;
  await s.line('!ls -la').sent;
  assert.equal(unsent(s), null);
  assert.notEqual(s.sendsAs({ text: '!ls -la' }), line);
});
