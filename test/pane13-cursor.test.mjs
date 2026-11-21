// tools/test.sh node test/pane13-cursor.test.mjs
// 8C3: words that come back into the box by themselves are put above what the box
// holds, the moment the log brings them (a message a Stop gives back), a send fails or
// a card's answer does not get through. The box's text was set with no cursor, which
// puts it at the text's end: a person typing in the middle of a draft at that moment
// went on typing at its end. The cursor stays where it was in the person's own text.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, lifecycle, logged, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');

holdClock();

// One change of the box's text, as the field says it, with the cursor left at `at`.
const types = (v, cx, text, at = text.length) => {
  v.composer.input.text = text;
  v.composer.input.set_selected_range({ start: at, end: at });
  v.composer.changed(cx);
};
const cursor = c => c.input.selected_range().start;
// What the person's next key does: it goes in where the cursor is.
const key = (v, cx, char) => {
  const c = v.composer;
  const at = cursor(c);
  types(v, cx, c.text().slice(0, at) + char + c.text().slice(at), at + 1);
};
const DRAFT = 'look at the tests in this folder';
const MID = 'look at the'.length;

async function busy(t) {
  const far = farSide();
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
  t.after(() => v.session.close());
  v.session.state.queue = [];
  return { far, v, cx, c: v.composer };
}
const givenBack = (v, cx, text, uuid = 'elsewhere-1') => {
  logged(v, cx, 'u', { type: 'user', uuid, text, images: [], files: [] });
  logged(v, cx, 'c', lifecycle(uuid, 'cancelled'));
};

test('a message a Stop gives back while the person types in the middle of a draft: the cursor stays in the draft', async t => {
  const { v, cx, c } = await busy(t);
  types(v, cx, DRAFT, MID);
  givenBack(v, cx, 'first, run the linter');
  assert.equal(c.text(), `first, run the linter\n${DRAFT}`);
  assert.equal(
    c.text().slice(0, cursor(c)),
    'first, run the linter\nlook at the'
  );
  key(v, cx, '!');
  assert.equal(
    c.text(),
    'first, run the linter\nlook at the! tests in this folder'
  );
});

test("…with the cursor at the draft's start, and at its end", async t => {
  const one = await busy(t);
  types(one.v, one.cx, DRAFT, 0);
  givenBack(one.v, one.cx, 'first');
  assert.equal(cursor(one.c), 'first\n'.length);
  const two = await busy(t);
  types(two.v, two.cx, DRAFT);
  givenBack(two.v, two.cx, 'first', 'elsewhere-2');
  assert.equal(two.c.text(), `first\n${DRAFT}`);
  assert.equal(cursor(two.c), `first\n${DRAFT}`.length);
});

test('…in an empty box the cursor is at the end of what came back', async t => {
  const { v, cx, c } = await busy(t);
  givenBack(v, cx, 'first, run the linter');
  assert.equal(c.text(), 'first, run the linter');
  assert.equal(cursor(c), c.text().length);
});

test('…and where the message comes back folded, or two of them do', async t => {
  const { v, cx, c } = await busy(t);
  types(v, cx, DRAFT, MID);
  givenBack(v, cx, '!ls -la', 'one');
  givenBack(v, cx, 'and then this', 'two');
  // (In the order they were typed, the second below the first: 9B1.)
  assert.equal(c.said(), `!ls -la\nand then this\n${DRAFT}`);
  assert.ok(c.text().slice(0, cursor(c)).endsWith('\nlook at the'));
  assert.equal(c.text().slice(cursor(c)), ' tests in this folder');
});

test('a message that is not sent and comes back a while later, above what is being typed since', async t => {
  let fail = null;
  farSide({
    ops: {
      user: () =>
        new Promise(
          resolve =>
            (fail = () => resolve({ ok: false, error: 'the socket closed' }))
        ),
    },
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  types(v, cx, 'first, run the linter');
  const sending = c.submit(cx, { person: true });
  await cx.settle();
  assert.equal(c.text(), '');
  types(v, cx, DRAFT, MID);
  fail();
  await sending;
  await cx.settle();
  assert.equal(c.error, 'Not sent: the socket closed');
  assert.equal(c.text(), `first, run the linter\n${DRAFT}`);
  assert.equal(
    c.text().slice(0, cursor(c)),
    'first, run the linter\nlook at the'
  );
});

test('words a card took and gives back, above what is being typed since', async t => {
  const { v, cx, c } = await busy(t);
  types(v, cx, 'no, use the other file');
  const taken = c.taken();
  c.clearText(cx);
  types(v, cx, DRAFT, MID);
  c.giveBack(taken, cx);
  assert.equal(c.text(), `no, use the other file\n${DRAFT}`);
  assert.equal(
    c.text().slice(0, cursor(c)),
    'no, use the other file\nlook at the'
  );
});
