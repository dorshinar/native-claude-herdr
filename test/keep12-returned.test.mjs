// tools/test.sh node test/keep12-returned.test.mjs
// 7R1: a message typed ahead (it waits behind a turn) is given back when Claude Code
// ends. The box took it only when a frame drew the pane: with the tab hidden the words
// were in memory alone (no draft file, no row), and a reload of the mod or an app that
// started again before the tab was shown lost them; a pane that opened on the log later
// found no word of the message at all. What is given back is taken when the log brings
// it, is the kept draft at once, and the conversation keeps a row that says "Not sent".
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import {
  context,
  holdClock,
  lifecycle,
  logged,
  realPane,
  settled,
  storage,
} from './stubs/pane.mjs';

await import('../mod/main.js');
const { Session } = await import('../mod/transport.js');
const { applyLines, createState } = await import('../mod/store.js');
const { world } = await import('./robust5-world.mjs');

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

// A pane while Claude works with that message waiting, and an app that keeps files.
async function waiting(t) {
  const kept = storage();
  t.after(() => kept.end());
  farSide();
  const pane = await realPane({ fixture: 'interrupt.jsonl', until: UNTIL });
  t.after(() => pane.v.session.close());
  assert.deepEqual(
    pane.v.session.state.queue.map(q => q.text),
    [WORDS]
  );
  return { ...pane, kept, c: pane.v.composer };
}

test('Claude Code ends with a message waiting and the pane is not drawn: the words are in the box and the kept draft when the log says so', async t => {
  const { v, cx, c, kept } = await waiting(t);
  // (No frame, and the pane's clock stands: the tab is hidden.)
  logged(v, cx, 'b', { type: 'exit', code: 1 });
  assert.equal(c.text(), WORDS, 'in the box without a frame');
  assert.equal(
    kept.get('draft:t'),
    WORDS,
    'and the kept draft, before the clock comes by'
  );
  await kept.app.settled();
  assert.equal(kept.app.file(`draft-${v.slot}`), WORDS, 'which is its file');
  assert.deepEqual(v.session.state.returned, [], 'taken once');
  // A frame later takes nothing a second time.
  v.render(cx);
  cx.elapse(0);
  assert.equal(c.text(), WORDS);
});

test('the daemon died without a word, the pane not drawn: the same, and the line that it may have run', async t => {
  const { v, cx, c, kept } = await waiting(t);
  logged(v, cx, 'b', { type: 'bridge_exit' });
  assert.equal(c.text(), WORDS);
  assert.equal(kept.get('draft:t'), WORDS);
  assert.match(v.error, /may have run already/);
});

test('a Stop gives a waiting message back to a pane that is not drawn: in the box and the kept draft at once, above what was typed', async t => {
  const { v, cx, c, kept } = await waiting(t);
  c.setText('and one more thing', cx);
  const { uuid } = v.session.state.queue[0];
  logged(v, cx, 'c', lifecycle(uuid, 'cancelled'));
  assert.equal(c.text(), `${WORDS}\nand one more thing`);
  assert.equal(kept.get('draft:t'), `${WORDS}\nand one more thing`);
});

test('a message that comes back so and begins as a shell line is a message again: folded, its paste kept with the draft', async t => {
  const { v, cx, c, kept } = await waiting(t);
  const line = '!rm -rf build';
  logged(v, cx, 'u', {
    type: 'user',
    uuid: 'u-shell',
    text: line,
    images: [],
    files: [],
  });
  logged(v, cx, 'b', { type: 'exit', code: 1 });
  const token = '[Pasted text #1 +1 lines]';
  assert.equal(c.text(), `${WORDS}\n${token}`);
  assert.equal(c.mode, null, 'no shell line in the box');
  assert.equal(kept.get('draft:t'), `${WORDS}\n${token}`);
  assert.deepEqual(JSON.parse(kept.get('pastes:t')), [[1, line]]);
  assert.equal(c.said(), `${WORDS}\n${line}`);
});

test('the conversation keeps a row for a message that waited and was never taken: "Not sent"', () => {
  for (const ending of [{ type: 'exit', code: 1 }, { type: 'bridge_exit' }]) {
    const state = createState();
    applyLines(state, recorded().join('\n'));
    assert.deepEqual(rowsWith(state, WORDS), [], 'while it waits it is no row');
    applyLines(
      state,
      JSON.stringify({ s: UNTIL + 1, t: 1, k: 'b', d: ending })
    );
    const rows = rowsWith(state, WORDS);
    assert.deepEqual(
      rows.map(row => [row.text, row.delivery]),
      [[WORDS, 'discarded']],
      ending.type
    );
    // Under what Claude Code did before it ended. Where the daemon ended without a word
    // of Claude Code's end, "Not sent" is not known: a line under the row says so.
    const after = state.items.slice(state.items.indexOf(rows[0]) + 1);
    assert.deepEqual(
      after.map(row => [row.kind, row.level, row.text]),
      ending.type === 'exit'
        ? []
        : [
            [
              'notice',
              'warning',
              'What says "Not sent" above was waiting when Claude Code was cut off, and may have run all the same: wake the conversation to see before you send it again.',
            ],
          ],
      ending.type
    );
    assert.equal(state.queue.length, 0);
    // (Said twice, by Claude Code's end and then the daemon's: one row.)
    const rowsThen = state.items.length;
    applyLines(
      state,
      JSON.stringify({ s: UNTIL + 2, t: 2, k: 'b', d: { type: 'bridge_exit' } })
    );
    assert.equal(rowsWith(state, WORDS).length, 1);
    assert.equal(state.items.length, rowsThen, 'and nothing said a second time');
  }
});

test('a pane that opens on the log of a daemon that died with a message waiting shows that row, and is not given the message for its box', async () => {
  farSide({
    daemon: 'dead',
    bridge: {
      status: {
        alive: false,
        log: true,
        meta: { state: 'running', session_id: 'S' },
      },
    },
    tail: call =>
      call.offset === 0
        ? piece(0, recorded(), { alive: false })
        : piece(call.offset, [], { alive: false }),
  });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const cx = context();
  s.run(cx);
  for (let i = 0; i < 5; i += 1) {
    await settled();
    cx.elapse(1000);
    s.tick();
  }
  assert.equal(s.link, 'stopped');
  assert.deepEqual(
    rowsWith(s.state, WORDS).map(row => row.delivery),
    ['discarded'],
    'the row says what became of it'
  );
  assert.deepEqual(
    s.state.returned,
    [],
    'given back then, not at every opening'
  );
  s.close();
});

test('the mod is loaded again (an install) before the tab was ever shown: the next pane has the words in its box', async () => {
  const app = world();
  try {
    const a = await app.pane(app.copy(), 'A');
    const { v, cx } = a;
    applyLines(v.session.state, recorded().join('\n'));
    v.changed(cx);
    assert.equal(v.composer.text(), '');
    // Claude Code ends; no frame of this pane follows, and its clock does not come by.
    logged(v, cx, 'b', { type: 'exit', code: 1 });
    await app.settled();
    app.again();
    const back = await app.pane(app.copy(), 'A');
    assert.equal(back.v.slot, v.slot);
    assert.equal(back.v.composer.text(), WORDS);
  } finally {
    app.over();
  }
});
