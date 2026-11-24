import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box24-h3.test.mjs
// 24H3 (pass 24's pane lens): "!make test" typed, and words come back into the box
// above it (a Stop gives a queued message back; a send got no answer; a card's answer
// did not get through): the box is "fix the bug⏎!make test", words, the shell mark
// gone, and Enter says his command to Claude. The same for a "/" line and for a name
// under a drawn "/" list. Nothing said so; the reverse case (the words that come back
// begin with "!") has had its line since pass 13. A line now, for as long as his line
// stands under other words (composer.js `TYPED_UNDER`, `underNote`).
// Red before: 7 of 10 (green: the two where the line goes, and no such line over plain
// words).
import { FAR, line, over, went } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';
import { lifecycle, logged } from './stubs/pane.mjs';

const UNDER =
  'What came back stands above what you typed: Enter here says all of it to Claude as words, and does not take your line for a command or a shell command.';
const TOKEN =
  'What you typed with "!" stands in the box as a paste\'s token: Enter here says it to Claude as words, not as a shell command.';
let names = 0;
// A Stop gives a queued message back.
const back = async (m, text) => {
  const uuid = `h3-${(names += 1)}`;
  logged(m.v, m.cx, 'u', { type: 'user', uuid, text, images: [], files: [] });
  logged(m.v, m.cx, 'c', lifecycle(uuid, 'cancelled'));
  await over(m);
};
const typedOver = (m, range, text) => {
  m.c.setRange(range);
  m.c.input.replace(text);
  m.c.input.say('change', {});
};

for (const [typed, what] of [
  ['!make test', 'a shell line'],
  ['/clear', 'a command'],
  ['/cl', 'a name under the drawn "/" list'],
  ['!', 'a shell line with nothing typed yet'],
])
  test(`24H3: ${what} ("${typed}"), a Stop gives a message back above it: the box is words, and a line says so`, async t => {
    const m = await onMac(t, FAR);
    m.type(typed);
    await back(m, 'fix the bug');
    assert.equal(m.c.text(), `fix the bug\n${typed}`);
    assert.equal(m.c.bang, false);
    assert.equal(line(m), UNDER);
  });

test('24H3: the line stands while his line stands under the words (he types in the first line, and behind his own), and Enter then says all of it to Claude', async t => {
  const m = await onMac(t, FAR);
  m.type('!make test');
  await back(m, 'fix the bug');
  typedOver(m, { start: 0, end: 0 }, 'now ');
  assert.equal(line(m), UNDER);
  typedOver(m, { start: m.c.text().length, end: m.c.text().length }, 's');
  assert.equal(m.c.text(), 'now fix the bug\n!make tests');
  assert.equal(line(m), UNDER);
  await m.enter();
  await over(m);
  assert.deepEqual(went(m, 'user'), ['now fix the bug\n!make tests']);
  assert.deepEqual(went(m, 'bash'), []);
});

test('24H3: the line goes when he takes the words above away: the box is his shell line again, and Enter runs it', async t => {
  const m = await onMac(t, FAR);
  m.type('!make test');
  await back(m, 'fix the bug');
  typedOver(m, { start: 0, end: 'fix the bug\n'.length }, '');
  assert.equal(m.c.text(), '!make test');
  assert.equal(m.c.bang, true);
  assert.equal(line(m), null);
  await m.enter();
  await over(m);
  assert.deepEqual(went(m, 'bash'), ['make test']);
});

test('24H3: the line goes when he takes his own line away', async t => {
  const m = await onMac(t, FAR);
  m.type('/clear');
  await back(m, 'fix the bug');
  typedOver(m, { start: 'fix the bug'.length, end: m.c.text().length }, '');
  assert.equal(m.c.text(), 'fix the bug');
  assert.equal(line(m), null);
});

test('24H3: both ways at once ("!ls" comes back above "!make test"): each line is said, each for as long as it holds', async t => {
  const m = await onMac(t, FAR);
  m.type('!make test');
  await back(m, '!ls');
  assert.equal(m.c.text(), '[Pasted text #1 +1 lines]\n!make test');
  assert.equal(line(m), `${TOKEN} ${UNDER}`);
  // (The token goes, his line stays under a word.)
  typedOver(m, { start: 0, end: '[Pasted text #1 +1 lines]'.length }, 'x');
  assert.equal(line(m), UNDER);
});

test("24H3: a card's answer that did not get through comes back above his shell line: the line", async t => {
  const m = await onMac(t, FAR);
  m.type('no, use printf');
  const taken = m.c.taken();
  m.c.clearText(m.cx);
  m.type('!make test');
  m.c.giveBack(taken, m.cx);
  assert.equal(m.c.text(), 'no, use printf\n!make test');
  assert.equal(line(m), UNDER);
});

test('24H3: words that come back above plain words: no such line', async t => {
  const m = await onMac(t, FAR);
  m.type('plain words');
  await back(m, 'fix the bug');
  assert.equal(m.c.text(), 'fix the bug\nplain words');
  assert.equal(line(m), null);
});
