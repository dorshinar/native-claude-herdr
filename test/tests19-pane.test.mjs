// tools/test.sh node test/tests19-pane.test.mjs
// Pass 10, the tests lens: single breaks of the session's ledger and of the box that no
// test noticed (tools/reviews/mutations-pass10.tsv).
// 10T3: a "!" line on its way is no message on its way (a29, a66).
// 10T12: a failed command does not wait behind the turn (a70); a command in no box is
// not kept as words for the pane after (a35); past its bound the ledger lets go of what
// the log spoke of, never of an open message (a07, a09); words left beside a card's
// answer are said as a message (c31); a message whose file was not copied is not kept
// beside the draft for good (c43).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  flush,
  holdClock,
  outgoing,
  realPane,
  storage,
} from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';
const { appHome } = await import('herdr');

await import('../mod/main.js');

holdClock();

const PENDING = () => new Promise(() => {});
const REFUSED = () => ({ ok: false, error: 'no answer (sending)' });

// A pane over a far side that answers a send as `ops` say. `busy`: a turn runs in it.
async function pane(t, ops, { busy = false } = {}) {
  const st = storage();
  t.after(() => st.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const far = farSide({ ops });
  const { v, cx } = await realPane(
    busy ? { fixture: 'interrupt.jsonl', until: 172 } : {}
  );
  t.after(() => v.session.close());
  return { st, far, v, cx, c: v.composer };
}
async function asked(far, op) {
  for (let i = 0; i < 50 && !far.asked.some(a => a.op === op); i += 1)
    await flush();
  return far.asked.find(a => a.op === op);
}
const kept = st => JSON.parse(st.get('sending:t') ?? '[]');

test('10T3: a "!" line on its way is not drawn as a message on its way, and does not wait behind the turn', async t => {
  const { far, v, cx, c } = await pane(t, { bash: PENDING }, { busy: true });
  c.setText('!make test', cx);
  c.submit(cx, { person: true });
  assert.equal((await asked(far, 'bash')).command, 'make test');
  const [line] = [...v.session.sent.values()];
  assert.deepEqual(
    [line.text, line.answer, line.line],
    ['!make test', 'waiting', true]
  );
  assert.deepEqual(v.session.outbox, []);
  assert.deepEqual(v.session.waiting(), []);
  assert.equal(
    texts(cx.frame(v)).includes('!make test'),
    false,
    'no bubble of it under the rows'
  );
});

test('10T12: a command that did not go is drawn red, and is not counted as waiting behind the turn', async t => {
  const { v, cx } = await pane(t, { user: REFUSED }, { busy: true });
  assert.equal(await v.say('/compact', cx), false);
  assert.deepEqual(
    v.session.outbox.map(m => [m.text, m.failed]),
    [['/compact', 'no answer (sending)']]
  );
  assert.deepEqual(v.session.waiting(), []);
});

test('10T12: a command the pane sent for the person is not kept beside the draft while it is on its way', async t => {
  const { st, far, v, cx } = await pane(t, { user: PENDING });
  v.say('/compact', cx);
  assert.equal((await asked(far, 'user')).text, '/compact');
  assert.deepEqual(
    v.session.outbox.map(m => [m.text, m.answer, m.box]),
    [['/compact', 'waiting', null]]
  );
  assert.deepEqual(
    kept(st),
    [],
    'nothing for the pane after: it was in no box'
  );
  v.session.close();
  const next = await realPane();
  t.after(() => next.v.session.close());
  assert.equal(next.v.composer.text(), '');
  assert.equal(next.v.error ?? null, null);
});

test('10T12: past 400 entries the ledger lets go of the oldest the log spoke of, never of a message still open', async t => {
  const { v } = await pane(t, {});
  const open = { text: 'deploy it once', images: [], files: [] };
  outgoing(v.session, { uuid: 'u-open', ...open, failed: 'no answer' });
  for (let i = 0; i < 400; i += 1) {
    const out = outgoing(v.session, { uuid: `u-${i}`, text: `message ${i}` });
    out.answer = 'had';
    out.log = 'shown';
  }
  assert.equal(v.session.sent.size, 400);
  assert.equal(
    v.session.sendsAs(open),
    'u-open',
    'the open one is still the same message'
  );
  assert.deepEqual(
    [
      v.session.sent.has('u-0'),
      v.session.sent.has('u-1'),
      v.session.sent.has('u-399'),
    ],
    [false, true, true],
    'the oldest settled one went'
  );
});

test("10T12: words that were an answer to a card, left beside a message on its way: said as a message's", async t => {
  const st = storage();
  t.after(() => st.end());
  farSide();
  st.set(
    'sending:t',
    JSON.stringify([
      { text: 'yes, the second one', card: true, files: [] },
      { text: 'ship it', uuid: 'u-flight', files: [] },
    ])
  );
  const { v } = await realPane();
  t.after(() => v.session.close());
  assert.match(
    v.error,
    /^Back in the box: the pane closed while this was being sent\./
  );
  assert.equal(
    v.session.sendsAs({ text: 'ship it', images: [], files: [] }),
    'u-flight'
  );
});

test('12T6: a "!" line left beside a message on its way: said as a message that may have arrived, not as a line that may have run', async t => {
  const st = storage();
  t.after(() => st.end());
  farSide();
  st.set(
    'sending:t',
    JSON.stringify([
      { text: '!make test', uuid: 'u-line', files: [], line: true },
      { text: 'ship it', uuid: 'u-flight', files: [] },
    ])
  );
  const { v } = await realPane();
  t.after(() => v.session.close());
  // (The line stands behind a token above the message: Enter sends both as words.)
  assert.equal(v.composer.said(), '!make test\nship it');
  assert.notEqual(v.composer.mode, 'bash');
  assert.equal(
    v.error,
    // (13W1: and what the token above is, which he did not paste.)
    'Back in the box: the pane closed while this was being sent. It may or may not have arrived: look above before sending it again. What you typed with "!" stands in the box as a paste\'s token: Enter here says it to Claude as words, not as a shell command.'
  );
});

test('10T12: a message whose file was not copied comes back, and nothing of it stays kept beside the draft', async t => {
  const { st, far, cx, c } = await pane(t, { user: REFUSED });
  c.reattach({ there: '/w/notes.txt' });
  Object.assign(c.files[0], { there: Promise.resolve(null), error: 'no room' });
  c.setText('read this', cx);
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.equal(
    c.error,
    "Not sent: notes.txt was not copied to Claude's machine (no room)"
  );
  assert.equal(c.text(), 'read this');
  assert.equal(
    far.asked.some(a => a.op === 'user'),
    false,
    'it was never sent'
  );
  assert.deepEqual(kept(st), [], 'the words are the draft: nothing beside it');
});
