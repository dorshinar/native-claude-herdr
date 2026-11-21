// tools/test.sh node test/keep12-pastes.test.mjs
// 7S2: a long text pasted into the box is folded into "[Pasted text #1 +N lines]" and
// kept aside until the message goes. Deleting the token did not drop the paste: it
// stayed in memory and in its kept file, and any text that held the same token and
// reached the box later was sent with it filled in (a quote of Claude's words, the
// suggested prompt, an earlier prompt from ↑): a key pasted by mistake and deleted went
// to Claude inside the next message. A paste goes with its token; only an undo of the
// very change that took the token out brings it back; a token that came from anywhere
// else is words, never one of this box's pastes; and a token with no paste behind it is
// said before it is sent as words.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  holdClock,
  lifecycle,
  logged,
  realPane,
  storage,
} from './stubs/pane.mjs';

await import('../mod/main.js');
const { quoteText } = await import('../mod/quote.js');
const { expandPastes } = await import('../mod/input.js');

holdClock();

const SECRET = [
  '-----BEGIN KEY-----',
  ...Array.from({ length: 20 }, (_, i) => `secret${i}`),
  '-----END KEY-----',
].join('\n');
const TOKEN = '[Pasted text #1 +22 lines]';
const OTHER = Array.from({ length: 22 }, (_, i) => `other ${i}`).join('\n');

// The box as the person fills it: each step is one change of its text, as the field
// says it (a long one in one step is a paste; `at`: where the cursor is left).
const types = (v, cx, text, at) => {
  v.composer.input.text = text;
  if (at !== undefined)
    v.composer.input.set_selected_range({ start: at, end: at });
  v.composer.changed(cx);
};
// Words typed, then the long text pasted behind them.
const pastes = (v, cx, words, text) => {
  types(v, cx, words);
  types(v, cx, `${words}${text}`);
};
const enter = async (v, cx) => {
  await v.composer.submit(cx, { person: true, enter: true });
  await cx.settle();
};
const sent = far => far.asked.filter(a => a.op === 'user').map(a => a.text);

async function pane(t) {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  return { far, v, cx, c: v.composer };
}
// …with the secret pasted and its token deleted again.
async function deleted(t) {
  const p = await pane(t);
  types(p.v, p.cx, SECRET);
  assert.equal(p.c.text(), TOKEN);
  assert.equal(p.c.pastes.get(1), SECRET);
  types(p.v, p.cx, '');
  return p;
}

test('a paste whose token is deleted is gone: from the box, and from its kept file', async t => {
  const kept = storage();
  t.after(() => kept.end());
  const { v, cx, c } = await pane(t);
  pastes(v, cx, 'look: ', SECRET);
  assert.equal(c.text(), `look: ${TOKEN}`);
  assert.deepEqual(JSON.parse(kept.get('pastes:t')), [[1, SECRET]]);
  types(v, cx, 'look: ');
  assert.equal(c.pastes.size, 0);
  assert.equal(kept.get('pastes:t'), undefined, 'not kept for the next start');
  // One key into the token is enough: it is a token no more.
  pastes(v, cx, 'look: ', SECRET);
  const again = c.text();
  assert.match(again, /^look: \[Pasted text #2 \+22 lines\]$/);
  types(v, cx, again.slice(0, -1));
  assert.equal(c.pastes.size, 0);
  assert.equal(kept.get('pastes:t'), undefined);
});

test("a quote of Claude's words that holds the token of a deleted paste is sent as words", async t => {
  const { far, v, cx, c } = await deleted(t);
  assert.equal(quoteText(v, `as you said in ${TOKEN} before`, cx), true);
  types(v, cx, `${c.text()}ok go on`);
  assert.equal(c.said().includes('secret7'), false);
  await enter(v, cx);
  assert.deepEqual(
    sent(far),
    [],
    'held back once: the token has no paste behind it'
  );
  assert.match(v.composer.error, /is only these words/);
  await enter(v, cx);
  assert.equal(sent(far).length, 1);
  assert.ok(sent(far)[0].includes(TOKEN), 'the words as they stood');
  assert.equal(sent(far)[0].includes('secret7'), false);
});

test('the suggested prompt that holds such a token is sent as words', async t => {
  const { far, v, cx, c } = await deleted(t);
  v.session.state.suggestion = `Summarize ${TOKEN} please`;
  c.acceptSuggestion(cx);
  assert.equal(c.text(), `Summarize ${TOKEN} please`);
  await enter(v, cx);
  await enter(v, cx);
  assert.deepEqual(sent(far), [`Summarize ${TOKEN} please`]);
});

test('an earlier prompt from ↑ that holds such a token is sent as words, and Enter says so first', async t => {
  const { far, v, cx, c } = await deleted(t);
  c.prompts = [`${TOKEN} summarize this log`];
  c.walkHistory(1, cx);
  assert.equal(c.text(), `${TOKEN} summarize this log`);
  await enter(v, cx);
  assert.deepEqual(sent(far), []);
  assert.equal(c.text(), `${TOKEN} summarize this log`, 'still in the box');
  assert.equal(
    c.error,
    `"${TOKEN}" is only these words: the text that was pasted is not in the box. Paste it again, or press Enter once more to send the words as they stand.`
  );
  await enter(v, cx);
  assert.deepEqual(sent(far), [`${TOKEN} summarize this log`]);
});

test('…also where the earlier prompt is the very text the deletion took out: no text the pane puts in is an undo', async t => {
  const { far, v, cx, c } = await deleted(t);
  c.prompts = [TOKEN];
  c.walkHistory(1, cx);
  assert.equal(c.text(), TOKEN);
  assert.equal(c.pastes.size, 0);
  await enter(v, cx);
  await enter(v, cx);
  assert.deepEqual(sent(far), [TOKEN]);
});

test('the token typed by hand after its paste was deleted is words', async t => {
  const { far, v, cx, c } = await deleted(t);
  // Key by key: no step of it is the undo of the deletion.
  for (let n = 1; n <= TOKEN.length; n += 1) types(v, cx, TOKEN.slice(0, n));
  assert.equal(c.text(), TOKEN);
  assert.equal(c.pastes.size, 0);
  await enter(v, cx);
  await enter(v, cx);
  assert.deepEqual(sent(far), [TOKEN]);
});

test('an undo of the deletion brings the paste back with its token', async t => {
  const kept = storage();
  t.after(() => kept.end());
  const { far, v, cx, c } = await pane(t);
  pastes(v, cx, 'look at this: ', SECRET);
  const whole = c.text();
  // Ctrl+A, Backspace; then Ctrl+Z: the field holds what it held, in one step.
  types(v, cx, '');
  assert.equal(c.pastes.size, 0);
  assert.equal(kept.get('pastes:t'), undefined);
  types(v, cx, whole);
  assert.equal(c.pastes.get(1), SECRET, 'back with its token');
  assert.deepEqual(
    JSON.parse(kept.get('pastes:t')),
    [[1, SECRET]],
    'and kept again'
  );
  await enter(v, cx);
  assert.deepEqual(sent(far), [`look at this: ${SECRET}`]);
});

test('…also of one stray Backspace in the token, and of a cut that is pasted elsewhere', async t => {
  const { v, cx, c } = await pane(t);
  pastes(v, cx, 'a ', SECRET);
  const whole = c.text();
  types(v, cx, whole.slice(0, -1));
  assert.equal(c.pastes.size, 0);
  types(v, cx, whole);
  assert.equal(c.pastes.get(1), SECRET);
  // Cut the token, paste it before the "a": the next change puts in what the last took out.
  types(v, cx, 'a ');
  types(v, cx, `${TOKEN}a `);
  assert.equal(c.said(), `${SECRET}a `);
});

test('an undo that comes after another change brings back a token with no paste: Enter says so, and sends nothing by itself', async t => {
  const { far, v, cx, c } = await pane(t);
  types(v, cx, SECRET);
  types(v, cx, '');
  types(v, cx, 'x');
  types(v, cx, '');
  types(v, cx, TOKEN); // (the second Ctrl+Z)
  assert.equal(
    c.pastes.size,
    0,
    'the paste went with the change after its deletion'
  );
  await enter(v, cx);
  assert.deepEqual(sent(far), []);
  assert.match(
    c.error,
    /is only these words: the text that was pasted is not in the box/
  );
  assert.equal(c.text(), TOKEN);
  // Changed, it is asked again; pasted anew, it goes with its paste.
  types(v, cx, '');
  types(v, cx, OTHER);
  await enter(v, cx);
  assert.deepEqual(sent(far), [OTHER]);
});

test('what a deletion took out is not there for an undo for ever: after a minute it is gone', async t => {
  const { v, cx, c } = await deleted(t);
  assert.notEqual(c.limbo, null);
  cx.elapse(61000);
  assert.equal(c.limbo, null, "the pane's clock let go of it");
  types(v, cx, TOKEN);
  assert.equal(c.pastes.size, 0);
});

test('a token that comes from outside while the box holds a paste of that number is not filled with it', async t => {
  const { far, v, cx, c } = await pane(t);
  types(v, cx, OTHER);
  assert.equal(
    c.text(),
    TOKEN,
    'the paste of this box: the same token as the one quoted'
  );
  c.input.set_selected_range({ start: 0, end: 0 });
  assert.equal(quoteText(v, `you pasted ${TOKEN} twice`, cx), true);
  const own = '[Pasted text #2 +22 lines]';
  assert.ok(c.text().endsWith(own), "the box's own paste took another number");
  assert.ok(
    c.text().includes(`you pasted ${TOKEN} twice`),
    'the quoted token is as it was'
  );
  assert.equal(c.said().split(OTHER).length, 2, 'the paste goes once');
  await enter(v, cx);
  await enter(v, cx);
  assert.equal(sent(far).length, 1);
  assert.ok(sent(far)[0].includes(`you pasted ${TOKEN} twice`));
  assert.ok(sent(far)[0].endsWith(OTHER));
});

test("a message of another pane that a Stop gives back with such a token in it is words above the box's own paste", async t => {
  const far = farSide();
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
  t.after(() => v.session.close());
  v.session.state.queue = [];
  const c = v.composer;
  types(v, cx, OTHER);
  assert.equal(c.text(), TOKEN);
  logged(v, cx, 'u', {
    type: 'user',
    uuid: 'elsewhere',
    text: `see ${TOKEN}`,
    images: [],
    files: [],
  });
  logged(v, cx, 'c', lifecycle('elsewhere', 'cancelled'));
  assert.equal(c.text(), `see ${TOKEN}\n[Pasted text #2 +22 lines]`);
  assert.equal(c.said(), `see ${TOKEN}\n${OTHER}`);
  assert.equal(far.asked.filter(a => a.op === 'user').length, 0);
});

test('a kept paste whose token the kept draft does not hold is not taken by the next pane', async t => {
  const kept = storage();
  t.after(() => kept.end());
  kept.set('draft:t', 'only words');
  kept.set('pastes:t', JSON.stringify([[1, SECRET]]));
  const { v, cx, c } = await pane(t);
  assert.equal(c.text(), 'only words');
  assert.equal(c.pastes.size, 0);
  assert.equal(kept.get('pastes:t'), undefined, 'and its file goes');
  types(v, cx, `only words ${TOKEN}`);
  assert.equal(c.said(), `only words ${TOKEN}`);
});

test("a token is its paste only with the paste's own count of lines", () => {
  const pastes = new Map([[1, SECRET]]);
  assert.equal(expandPastes(`a ${TOKEN} b`, pastes), `a ${SECRET} b`);
  assert.equal(
    expandPastes('a [Pasted text #1 +3 lines] b', pastes),
    'a [Pasted text #1 +3 lines] b'
  );
});

test('Enter with the cursor inside the token still sends the paste: its line break is no deletion', async t => {
  const { far, v, cx, c } = await pane(t);
  pastes(v, cx, 'look: ', SECRET);
  const whole = c.text();
  // The field writes the line break where the cursor is, then says Enter.
  types(v, cx, `${whole.slice(0, 12)}\n${whole.slice(12)}`, 13);
  await enter(v, cx);
  assert.deepEqual(sent(far), [`look: ${SECRET}`]);
});
