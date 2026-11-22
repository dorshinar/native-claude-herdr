// A message given back to the box that is still the log's cut copy (5D7): one over
// 500,000 characters, or one an older helper logged, in a pane that did not send it (the
// pane that sent it has its own whole copy: transport.js `wholes`). It entered the box
// with the line "characters cut" in its middle and no word above the box; the line that
// "Go back" says of such a text is said here too, while the cut text is in the box.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');
const { apply, cutOut } = await import('../mod/store.js');

holdClock();

const NOT_WHOLE = /too long to bring back whole/;
const MAYBE = /may have run already/;

// What the daemon writes of a string longer than `limit` (bridge.py `shrink`).
const shrunk = (text, limit) =>
  text.length > limit
    ? `${text.slice(0, limit / 2)}\n… [${text.length - limit} characters cut] …\n${text.slice(-limit / 2)}`
    : text;
const WHOLE = Array.from(
  { length: 5000 },
  (_, i) => `row ${i} of what was pasted`
).join('\n');
const CUT = shrunk(WHOLE, 60000);

const logged = (v, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed();
};
const frame = (v, cx) => {
  v.render(cx);
  cx.elapse(0);
};
const queued = (v, uuid, text) =>
  logged(v, 'u', { type: 'user', uuid, text, images: [], files: [] });
const cancelled = (v, uuid) =>
  logged(v, 'c', {
    type: 'command_lifecycle',
    command_uuid: uuid,
    state: 'cancelled',
  });

// A pane while Claude works, with nothing waiting: what is queued next is another pane's.
async function busy() {
  farSide();
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
  v.session.state.queue = [];
  return { v, cx, c: v.composer };
}

test('a message given back cut to a pane that did not send it: the line says that it is not whole, while it is in the box', async () => {
  assert.equal(cutOut(CUT), WHOLE.length - 60000);
  const { v, cx, c } = await busy();
  queued(v, 'elsewhere-1', CUT);
  cancelled(v, 'elsewhere-1');
  frame(v, cx);
  assert.equal(c.text(), CUT);
  assert.match(v.error, NOT_WHOLE);
  assert.ok(
    v.error.includes(
      `about ${Math.round((WHOLE.length - 60000) / 1000)}k characters are missing from its middle`
    ),
    v.error
  );
  assert.doesNotMatch(v.error, MAYBE);
  // Whatever the conversation does meanwhile, the line stays with the text.
  logged(v, 'b', { type: 'spawn', pid: 7, session_id: 's', argv: [] });
  frame(v, cx);
  assert.match(v.error, NOT_WHOLE);
  c.setValue(c.text() + '\nand one more thing');
  c.changed(cx);
  assert.match(v.error, NOT_WHOLE);
  // Mended by hand, or thrown away: nothing left to warn of.
  c.setText('the part that matters', cx);
  assert.equal(v.error, null);
  v.session.close();
});

test('the same line as "Go back" says of a text it could not bring back whole', async () => {
  const { v, cx } = await busy();
  queued(v, 'elsewhere-2', CUT);
  cancelled(v, 'elsewhere-2');
  frame(v, cx);
  const said = v.error;
  v.session.close();
  const main = await import('node:fs').then(fs =>
    fs.readFileSync(new URL('../mod/main.js', import.meta.url), 'utf8')
  );
  const composer = await import('node:fs').then(fs =>
    fs.readFileSync(new URL('../mod/composer.js', import.meta.url), 'utf8')
  );
  // One place has the words: the box's, which "Go back" (main.js) reads.
  assert.equal(
    (main + composer).split('too long to bring back whole').length - 1,
    1
  );
  assert.equal(
    said,
    'This message was too long to bring back whole: about 79k characters are missing from its middle. Fill the gap marked "characters cut" before you send it.'
  );
});

test('a message given back whole says nothing; the pane that sent a long one gets its own copy, and no line', async () => {
  const plain = await busy();
  queued(plain.v, 'elsewhere-3', 'a short one');
  cancelled(plain.v, 'elsewhere-3');
  frame(plain.v, plain.cx);
  assert.equal(plain.c.text(), 'a short one');
  assert.equal(plain.v.error, null);
  plain.v.session.close();
  // Sent from here: the log's copy is cut, the box gets the words as they were sent.
  const own = await busy();
  const entry = own.v.session.post({ text: WHOLE, person: true });
  await entry.sent.catch(() => {});
  queued(own.v, entry.uuid, CUT);
  cancelled(own.v, entry.uuid);
  frame(own.v, own.cx);
  assert.equal(own.c.text(), WHOLE);
  assert.equal(own.v.error, null);
  own.v.session.close();
});

test('what was in the box already is not what the line speaks of: only what came back cut', async () => {
  const { v, cx, c } = await busy();
  c.setValue('half a thought');
  queued(v, 'elsewhere-4', 'a short one');
  cancelled(v, 'elsewhere-4');
  frame(v, cx);
  assert.equal(c.text(), 'a short one\nhalf a thought');
  assert.equal(v.error, null);
  // Of two given back, one cut is enough; the count is of what is missing in all of them.
  queued(v, 'first', CUT);
  queued(v, 'second', shrunk(WHOLE, 16000));
  cancelled(v, 'first');
  cancelled(v, 'second');
  frame(v, cx);
  assert.match(v.error, NOT_WHOLE);
  const lacks = 2 * WHOLE.length - 60000 - 16000;
  assert.ok(
    v.error.includes(`about ${Math.round(lacks / 1000)}k characters`),
    v.error
  );
  v.session.close();
});

test('cut, and it may have run already: both are said, and the line stays while either holds', async () => {
  const { v, cx, c } = await busy();
  queued(v, 'elsewhere-5', CUT);
  // The daemon dies without a word: nobody saw whether Claude Code took the message.
  logged(v, 'b', { type: 'bridge_exit' });
  frame(v, cx);
  assert.equal(c.text(), CUT);
  assert.match(v.error, MAYBE);
  assert.match(v.error, NOT_WHOLE);
  // The cut mended by hand, the message's words gone with it: nothing left of either.
  c.setText('the part that matters', cx);
  assert.equal(v.error, null);
  v.session.close();
  // One that may have run, whole: only that is said, as before.
  const whole = await busy();
  queued(whole.v, 'elsewhere-5', 'still waiting when it died');
  logged(whole.v, 'b', { type: 'bridge_exit' });
  frame(whole.v, whole.cx);
  assert.match(whole.v.error, MAYBE);
  assert.doesNotMatch(whole.v.error, NOT_WHOLE);
  assert.equal(
    whole.v.error,
    'Back in the box, but it may have run already: Claude Code was cut off. Wake the conversation to see.'
  );
  whole.v.session.close();
});

test('the two lines in their order, and each is said for as long as what it speaks of is in the box', async () => {
  // One cancelled by hand that came back cut, one that waited when the daemon died.
  const { v, cx, c } = await busy();
  queued(v, 'by-hand-6', CUT);
  queued(v, 'at-its-death-6', 'still waiting when it died');
  cancelled(v, 'by-hand-6');
  logged(v, 'b', { type: 'bridge_exit' });
  frame(v, cx);
  assert.equal(c.text(), `${CUT}\nstill waiting when it died`);
  const both =
    'Back in the box, but it may have run already: Claude Code was cut off. Wake the conversation to see. ' +
    'This message was too long to bring back whole: about 79k characters are missing from its middle. Fill the gap marked "characters cut" before you send it.';
  assert.equal(v.error, both);
  // The cut one thrown away: the other is still in the box, and its line with it.
  // (14W2: its line alone: the whole of it stood while either half held.)
  c.setText('still waiting when it died', cx);
  assert.equal(v.error, both.split(' This message was too long')[0]);
  c.setText('', cx);
  assert.equal(v.error, null);
  v.session.close();
});

test('a cut text the box held already is not what came back: a whole message over it brings no line', async () => {
  const { v, cx, c } = await busy();
  c.setValue(CUT);
  queued(v, 'short-7', 'a short one');
  cancelled(v, 'short-7');
  frame(v, cx);
  assert.equal(c.text(), `a short one\n${CUT}`);
  assert.equal(v.error, null);
  v.session.close();
});
