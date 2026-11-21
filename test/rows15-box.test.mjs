// tools/test.sh node test/rows15-box.test.mjs
// 8C6, the box's three lines.
// - What Enter carries out here is told by the box's first character (8C5): " /clear"
//   and " !ls" go to Claude as words. A command that sends the box's words
//   (`composer.plain`) still read past the blank and refused them.
// - Where the pane gives a token of the box's another number, the cursor is put where
//   it was in the words (`shifted`): read as one rewritten stretch, two tokens that each
//   grew a digit left a cursor between them one character off.
// - A message Claude Code refused came back into the box with no line saying why.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, lifecycle, logged, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');

holdClock();

const users = far => far.asked.filter(a => a.op === 'user').map(a => a.text);
async function pane(t, more) {
  const far = farSide();
  const { v, cx } = await realPane(more);
  t.after(() => v.session.close());
  return { far, v, cx, c: v.composer };
}

test('a command that sends the box\'s words takes what Enter sends as words: a blank before "/" or "!"', async t => {
  for (const text of [' /clear', ' !ls', '\n/mode bypass', '  /compact now']) {
    const { far, v, cx, c } = await pane(t);
    c.input.text = text;
    c.changed(cx);
    assert.equal(c.plain(), true, JSON.stringify(text));
    await v.command('send', cx);
    await cx.settle();
    assert.deepEqual(users(far), [text], JSON.stringify(text));
    assert.equal(v.error, null);
    // Nothing was carried out here, and no shell line ran.
    assert.deepEqual(
      far.asked.filter(a => a.op !== 'user').map(a => a.op),
      [],
      JSON.stringify(text)
    );
    assert.equal(c.text(), '');
  }
});

test('…and still none of what Enter would carry out: "/" or "!" first', async t => {
  for (const text of ['/clear', '!ls', '/mode bypass', '/cle', '/compact']) {
    const { far, v, cx, c } = await pane(t);
    c.input.text = text;
    c.changed(cx);
    assert.equal(c.plain(), false, text);
    await v.command('send', cx);
    await cx.settle();
    assert.deepEqual(far.asked, [], text);
    assert.match(v.error, /press Enter in the pane/, text);
    assert.equal(c.text(), text);
  }
});

const T = (n, lines = 3) => `[Pasted text #${n} +${lines} lines]`;

test("two of the box's tokens take a longer number at once: a cursor between them, and one behind them, stay in their words", async t => {
  for (const word of ['between', 'behind', 'first']) {
    const { cx, c } = await pane(t);
    // The box holds two pastes, #8 and #9.
    c.pastes = new Map([
      [8, 'a\nb\nc'],
      [9, 'd\ne\nf'],
    ]);
    c.pasteSeq = 9;
    const had = `first ${T(9)} between ${T(8)} behind`;
    c.input.text = had;
    c.typed = [had, had];
    // A text put in the box that holds both tokens a second time, as words: the box's
    // own take new numbers, #11 and #10.
    const text = `${had}\nquoted: ${T(9)} and ${T(8)}`;
    c.setText(text, cx, text.indexOf(word));
    const now = c.text();
    assert.equal(
      now,
      `first ${T(11)} between ${T(10)} behind\nquoted: ${T(9)} and ${T(8)}`
    );
    const { start, end } = c.input.selected_range();
    assert.equal(start, end);
    assert.equal(now.slice(start, start + word.length), word, word);
  }
});

test('a cursor inside a token that takes another number stays inside that token', async t => {
  const { cx, c } = await pane(t);
  c.pastes = new Map([[9, 'd\ne\nf']]);
  c.pasteSeq = 9;
  const had = `first ${T(9)} behind`;
  c.input.text = had;
  c.typed = [had, had];
  const text = `${had}\nquoted: ${T(9)}`;
  c.setText(text, cx, had.indexOf('+3'));
  const now = c.text();
  assert.equal(now, `first ${T(10)} behind\nquoted: ${T(9)}`);
  const { start } = c.input.selected_range();
  assert.ok(
    start > now.indexOf('[') && start < now.indexOf(']'),
    `at ${start} in ${now}`
  );
});

const REFUSED =
  'Not sent: Claude Code refused this message, and will not run it in this conversation. It is back in the box.';

test('a message Claude Code refused comes back with a line that says so, for as long as it is in the box', async t => {
  const { v, cx, c } = await pane(t);
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'idle',
  });
  logged(v, cx, 'u', {
    type: 'user',
    uuid: 'u1',
    text: 'are you there',
    images: [],
    files: [],
  });
  c.input.text = 'typed since';
  c.changed(cx);
  logged(v, cx, 'c', lifecycle('u1', 'refused'));
  assert.equal(c.text(), 'are you there\ntyped since');
  assert.equal(v.error, REFUSED);
  // The words leave the box: the line goes with them.
  c.input.text = 'typed since';
  c.changed(cx);
  assert.equal(v.error, null);
});

test('one a Stop took back says nothing: the person did that', async t => {
  const { v, cx, c } = await pane(t, {
    fixture: 'interrupt.jsonl',
    until: 174,
  });
  const { uuid, text } = v.session.state.queue[0];
  logged(v, cx, 'c', lifecycle(uuid, 'cancelled'));
  assert.equal(c.text(), text);
  assert.equal(v.error, null);
});
