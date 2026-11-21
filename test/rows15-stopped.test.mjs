// tools/test.sh node test/rows15-stopped.test.mjs
// 7R7: a message that waits behind a turn is in the log alone (the daemon has it; the
// file kept beside the draft let go of it). A Stop takes it back: Claude Code says
// `cancelled`, and the pane that reads that line puts the words in its box. Where the
// mod was loaded again (an install) between the Stop and the reading of that line, the
// next pane read the line as the past: nothing for its box, and no row: the words the
// person had sent were nowhere. The conversation keeps a row for such a message now, as
// it does for one Claude Code's end gave back: "Not sent", with its words, which can be
// copied from there.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { LOST, farSide, piece } from './stubs/far.mjs';
import {
  context,
  holdClock,
  lifecycle,
  logged,
  realPane,
  settled,
  storage,
} from './stubs/pane.mjs';
import { click, elements, ids, texts } from './stubs/tree.mjs';

await import('../mod/main.js');
const { Session } = await import('../mod/transport.js');
const { apply, applyLines, createState, isBusy } =
  await import('../mod/store.js');
const { rewindTargets } = await import('../mod/sheets.js');
const { userBubble } = await import('../mod/transcript.js');

holdClock();

const WORDS = 'queued while busy: say hi after you finish';
// The recorded conversation up to the moment the message waits behind the turn.
const UNTIL = 174;
const recorded = () =>
  fs
    .readFileSync(
      new URL('../fixtures/interrupt.jsonl', import.meta.url),
      'utf8'
    )
    .split('\n')
    .filter(
      line => line && Number(/^\{"s":(\d+)/.exec(line)?.[1] ?? 0) <= UNTIL
    );
const rowsWith = (state, words) =>
  state.items.filter(
    row => row.kind === 'user' && (row.text ?? '').includes(words)
  );
const waitingIn = lines => {
  const state = createState();
  applyLines(state, lines.join('\n'));
  return state.queue[0].uuid;
};
// The Stop as the log has it: the pane's request, then Claude Code's word of the message.
const stopLines = uuid => [
  {
    s: UNTIL + 1,
    t: 1,
    k: 'u',
    d: {
      type: 'control_request',
      request_id: 'stop-1',
      request: { subtype: 'interrupt', cancel_queued: true },
    },
  },
  { s: UNTIL + 2, t: 2, k: 'c', d: lifecycle(uuid, 'cancelled') },
];

const feed = (state, d, k = 'c') =>
  apply(state, { s: (state.seq ?? 0) + 1, t: 1000, k, d });
const said = (state, uuid, text, more = {}) =>
  feed(
    state,
    { type: 'user', uuid, text, images: [], files: [], ...more },
    'u'
  );
function turnWith(waiting) {
  const state = createState();
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  feed(state, {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'idle',
  });
  said(state, 'u1', 'first');
  for (const [uuid, text, more] of waiting) said(state, uuid, text, more);
  return state;
}

test('a waiting message that Claude Code will not take leaves a row that says so, with its words and what was attached', () => {
  for (const word of ['cancelled', 'discarded', 'refused']) {
    const state = turnWith([
      ['u2', 'second', { images: ['/x/shot.png'], files: ['/x/trace.log'] }],
    ]);
    assert.equal(state.byId.has('user:u2'), false, 'while it waits: no row');
    feed(state, lifecycle('u2', word));
    const row = state.byId.get('user:u2');
    assert.deepEqual(
      [row?.kind, row?.text, row?.delivery, row?.files, row?.images.length],
      ['user', 'second', word, ['/x/trace.log'], 1],
      word
    );
    assert.equal(state.items.at(-1), row, 'under what was there by then');
    assert.deepEqual(
      state.returned.map(r => [r.uuid, r.text, r.reason]),
      [['u2', 'second', word]],
      'and it is given back, as before'
    );
    assert.deepEqual(state.queue, []);
    assert.equal(isBusy(state), true, 'the turn it waited behind goes on');
    // Said a second time: one row, given back once.
    const rows = state.items.length;
    feed(state, lifecycle('u2', word));
    assert.equal(state.items.length, rows);
    assert.equal(state.returned.length, 1);
    // Nobody can go back to before it: the conversation's file does not hold it.
    assert.deepEqual(
      rewindTargets(state).map(r => r.uuid),
      ['u1']
    );
  }
});

test('two that waited: their rows stand in the order they were typed', () => {
  const state = turnWith([
    ['u2', 'second', {}],
    ['u3', 'third', {}],
  ]);
  feed(state, lifecycle('u2', 'cancelled'));
  feed(state, lifecycle('u3', 'cancelled'));
  assert.deepEqual(
    state.items.filter(r => r.kind === 'user').map(r => [r.text, r.delivery]),
    [
      ['first', 'sending'],
      ['second', 'cancelled'],
      ['third', 'cancelled'],
    ]
  );
});

test('the reviewer\'s sequence: a Stop, the mod loaded again before the cancel line was read: the next pane shows the row "Not sent" with the words', async () => {
  const lines = recorded();
  const uuid = waitingIn(lines);
  const all = [...lines, ...stopLines(uuid)];
  farSide({
    tail: call => (call.offset === 0 ? piece(0, all) : LOST),
  });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const cx = context();
  s.run(cx);
  for (let i = 0; i < 5; i += 1) {
    await settled();
    cx.elapse(1000);
    s.tick();
  }
  assert.equal(s.opening, false, 'the log is read to its end');
  assert.deepEqual(
    rowsWith(s.state, WORDS).map(row => [row.text, row.delivery]),
    [[WORDS, 'cancelled']],
    'the words are in the conversation'
  );
  assert.deepEqual(s.state.queue, []);
  // (Given back then, to a pane that is gone: this one is not given them for its box,
  // where they would stand a second time at every opening.)
  assert.deepEqual(s.takeReturned(), []);
  s.close();
});

test('the row of a message that was not sent: "Not sent", its words can be copied, and there is no way back to before it', async t => {
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const copied = [];
  v.copy = (key, text) => copied.push([key, text]);
  const row = {
    id: 'user:u2',
    kind: 'user',
    uuid: 'u2',
    text: 'second',
    images: [],
    files: [],
  };
  for (const word of ['cancelled', 'discarded', 'refused']) {
    const drawn = userBubble(v, { ...row, delivery: word });
    assert.ok(texts(drawn).includes('Not sent'), word);
    assert.ok(ids(drawn).includes(`${v.key}-ucopy-user:u2`), word);
    assert.ok(!ids(drawn).includes(`${v.key}-urewind-user:u2`), word);
    assert.ok(!ids(drawn).includes(`${v.key}-uquote-user:u2`), word);
    copied.length = 0;
    await click(drawn, `${v.key}-ucopy-user:u2`, cx);
    assert.deepEqual(copied, [['u:user:u2', 'second']], word);
  }
  // One on its way or waiting has no such thing under it, as before.
  for (const how of [{ pending: true }, { queued: true }])
    assert.ok(!ids(userBubble(v, row, how)).includes(`${v.key}-ucopy-user:u2`));
  // A message that arrived: all three, as before.
  const there = ids(userBubble(v, { ...row, delivery: 'delivered' }));
  for (const name of ['ucopy', 'uquote', 'urewind'])
    assert.ok(there.includes(`${v.key}-${name}-user:u2`), name);
});

// The colour of the words under a message's bubble.
const noteColour = drawn =>
  elements(drawn)
    .filter(el =>
      el.calls.some(([n, a]) => n === 'child' && a[0] === 'Not sent')
    )
    .map(el => el.calls.filter(([n]) => n === 'text_color').pop()?.[1][0]);

test("what the person's own Stop took back says so quietly; what Claude Code refused, or a send that failed, in the colour of what went wrong", async t => {
  farSide();
  const { v } = await realPane();
  t.after(() => v.session.close());
  const row = {
    id: 'user:u2',
    kind: 'user',
    uuid: 'u2',
    text: 'second',
    images: [],
    files: [],
  };
  const colour = more => noteColour(userBubble(v, { ...row, ...more }));
  assert.deepEqual(colour({ delivery: 'cancelled' }), ['dim']);
  assert.deepEqual(colour({ delivery: 'discarded' }), ['dim']);
  assert.deepEqual(colour({ delivery: 'refused' }), ['bad']);
  // (main.js draws a send that failed as a row of its own, with why it failed.)
  assert.deepEqual(
    colour({ id: 'out-u2', delivery: 'cancelled', failed: 'no answer' }),
    ['bad']
  );
});

test('in the pane, read as it happens: the words are in the box at once, and no row says them a second time', async t => {
  const kept = storage();
  t.after(() => kept.end());
  farSide();
  const { v, cx } = await realPane({
    fixture: 'interrupt.jsonl',
    until: UNTIL,
  });
  t.after(() => v.session.close());
  const s = v.session.state;
  const { uuid } = s.queue[0];
  v.composer.setText('and one more thing', cx);
  logged(v, cx, 'c', lifecycle(uuid, 'cancelled'));
  assert.equal(v.composer.text(), `${WORDS}\nand one more thing`);
  assert.equal(kept.get('draft:t'), `${WORDS}\nand one more thing`);
  // (The box that took the words has them: a "Not sent" bubble beside it said them
  // twice, and stayed above the message when it was sent again. The row is for where
  // nobody took them: the next pane's, above.)
  assert.deepEqual(rowsWith(s, WORDS), []);
  // Sent again from the box, it is another message.
  said(s, 'u-again', WORDS);
  assert.deepEqual(rowsWith(s, WORDS), []);
  assert.deepEqual(
    s.queue.map(q => q.text),
    [WORDS]
  );
  v.render(cx); // (and the pane draws)
});

// A send that "failed" (no answer came) puts the words back in the box, and the pane
// remembers the message (`unsent`): when the log shows that it arrived after all, the
// box's copy goes. A row that says "Not sent" shows no such thing: its message is given
// back too, above the copy, and the copy's going took both (the timer cleared the box).
test('a message that came back from a failed send, and then from the log as not sent: the box keeps the words', async t => {
  for (const ending of [
    ['c', lifecycle('u9', 'cancelled')],
    ['b', { type: 'exit', code: 1 }],
  ]) {
    farSide();
    const { v, cx } = await realPane({
      fixture: 'interrupt.jsonl',
      until: UNTIL,
    });
    const s = v.session.state;
    v.composer.setText('hello again', cx);
    v.session.unsent = { uuid: 'u9', text: 'hello again', images: [], files: [] };
    // One read of the log brings both: it had arrived and waited, and was taken back.
    said(s, 'u9', 'hello again');
    apply(s, { s: s.seq + 1, t: Date.now(), k: ending[0], d: ending[1] });
    v.changed(cx);
    cx.elapse(0);
    assert.match(v.composer.text(), /hello again/, ending[1].type);
    v.session.close();
  }
  t.diagnostic('both endings');
});

test('…and ↑ in the empty box of that next pane brings the words back', async t => {
  const lines = recorded();
  const uuid = waitingIn(lines);
  farSide();
  const { v } = await realPane();
  t.after(() => v.session.close());
  applyLines(
    v.session.state,
    [...lines, ...stopLines(uuid).map(line => JSON.stringify(line))].join('\n')
  );
  v.session.state.returned = []; // (read as the past: transport.js `run`)
  assert.equal(v.composer.text(), '');
  assert.equal(v.composer.earlier()[0], WORDS);
  assert.equal(v.composer.recalled(WORDS), WORDS, 'as words, as they were sent');
});
