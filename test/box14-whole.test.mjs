// tools/test.sh node test/box14-whole.test.mjs
// 8P2: while a message stands in the box as the log's cut copy, the line above the box
// says that it is not whole, for as long as that is so. Whether it still is was worked
// out anew at every change of the box and twice at every read of the log that was
// applied: the box's words written out, and every character of them walked (half a
// million, 33 ms in the app). The answer is kept for the text it was worked out for.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, lifecycle, logged, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');
const { tokenOf } = await import('../mod/input.js');

holdClock();

const NOT_WHOLE = /too long to bring back whole/;
// What the daemon writes of a string longer than `limit` (bridge.py `shrink`).
const shrunk = (text, limit) =>
  `${text.slice(0, limit / 2)}\n… [${text.length - limit} characters cut] …\n${text.slice(-limit / 2)}`;
const WHOLE = Array.from({ length: 5000 }, (_, i) => `row ${i} of what was pasted`).join('\n');
const CUT = shrunk(WHOLE, 60000);

// A pane while Claude works, a cut message of another pane's given back to its box.
async function cut(t) {
  farSide();
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
  t.after(() => v.session.close());
  v.session.state.queue = [];
  logged(v, cx, 'u', { type: 'user', uuid: 'elsewhere-1', text: CUT, images: [], files: [] });
  logged(v, cx, 'c', lifecycle('elsewhere-1', 'cancelled'));
  const c = v.composer;
  assert.equal(c.text(), CUT);
  assert.match(v.error, NOT_WHOLE);
  return { v, cx, c };
}

test('reads of the log while a cut message stands in the box do not count its characters again', async t => {
  const { v, cx, c } = await cut(t);
  // What was worked out for the text the box holds, the first time the line asks: { said, lacks }.
  v.errorPassed(cx);
  const kept = c.lacking;
  assert.equal(kept?.lacks, WHOLE.length - 60000);
  for (let i = 0; i < 50; i += 1) {
    logged(v, cx, 'c', { type: 'system', subtype: 'status', status: 'requesting' });
    v.errorPassed(cx);
  }
  assert.match(v.error, NOT_WHOLE);
  assert.equal(c.lacking, kept, 'the same answer, not one worked out again');
});

test('a change of the box is counted once, and the line goes when the text is whole', async t => {
  const { v, cx, c } = await cut(t);
  v.errorPassed(cx);
  const first = c.lacking;
  assert.ok(first);
  // Typed under it: still cut.
  c.input.text = `${CUT}\nand one more thing`;
  c.changed(cx);
  assert.match(v.error, NOT_WHOLE);
  const second = c.lacking;
  assert.notEqual(second, first);
  assert.equal(second.lacks, WHOLE.length - 60000);
  v.errorPassed(cx);
  v.errorPassed(cx);
  assert.equal(c.lacking, second);
  // The gap filled by hand: the mark is gone.
  c.input.text = WHOLE;
  c.changed(cx);
  assert.equal(v.error, null);
  assert.equal(c.lacks(), 0);
});

test('what is kept is kept for the words as they go out: the same text with no paste behind its token lacks nothing', async t => {
  const { cx, c } = await cut(t);
  const token = tokenOf(1, CUT);
  c.setText(token, cx);
  assert.equal(c.lacks(), 0, 'a token nobody pasted is words');
  c.pastes.set(1, CUT);
  assert.equal(c.said(), CUT);
  assert.equal(c.lacks(), WHOLE.length - 60000);
  c.pastes.delete(1);
  assert.equal(c.lacks(), 0);
});
