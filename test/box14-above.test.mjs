// tools/test.sh node test/box14-above.test.mjs
// 8H1 (a): words that left the box and come back above what it holds go in one way
// (composer.js `above`), from five places: a start that finds a message on its way
// (`init`), such a message read late (`takeAside`), a send that failed ("Not sent"), a
// card's answer that did not get through (`giveBack`), a message a Stop gave back
// (`takeReturned`). Each joined the lines by hand and let the count of pastes find out
// by a text diff what had stayed. Pinned here for each of the five: the box holds a
// draft with a paste in it and a selection; a message goes above it that begins with
// "[", that holds the draft's very token as words, or that has a paste of its own. The
// box's paste is still filled in, the one that came back is, no two tokens have one
// number, the kept files hold both at once, and what was selected is still selected.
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
  until,
} from './stubs/pane.mjs';

await import('../mod/main.js');
const { pasteTokens } = await import('../mod/input.js');
const { appHome } = await import('herdr');

holdClock();

const lines = word =>
  Array.from({ length: 20 }, (_, i) => `${word} ${i}`).join('\n');
const A = lines('alpha');
const B = lines('beta');
const T = n => `[Pasted text #${n} +20 lines]`;
// A pasted log whose first line reads as a shell line: as a message it stood in the box
// as a token, and comes back as one.
const LOG = `!ls -la\n${lines('log')}`;
const LOG_TOKEN = n => `[Pasted text #${n} +21 lines]`;
const BRACKET = '[WIP] look at this first';
const WORDS = `what does "${T(1)}" stand for?`;
const SAID = `look at ${A} and say why`; // the draft as it goes out
const SELECTED = 'and say';

// One change of the box's text, as the field says it.
const types = (v, cx, text) => {
  v.composer.input.text = text;
  v.composer.changed(cx);
};
// The draft: words, a paste, words; "and say" selected.
function drafted(v, cx) {
  const c = v.composer;
  types(v, cx, 'look at ');
  types(v, cx, `look at ${A}`);
  types(v, cx, `${c.text()} and say why`);
  assert.equal(c.said(), SAID);
  select(c);
}
function select(c) {
  const start = c.text().indexOf(SELECTED);
  c.input.set_selected_range({ start, end: start + SELECTED.length });
}
const selected = c => {
  const { start, end } = c.input.selected_range();
  return c.text().slice(start, end);
};
const keptPastes = kept => new Map(JSON.parse(kept.get('pastes:t') ?? '[]'));
// The box after `above` went in over the draft.
function stands(c, kept, above, { selection = true } = {}) {
  assert.equal(c.said(), `${above}\n${SAID}`);
  const numbers = pasteTokens(c.text()).map(t => t.n);
  assert.equal(
    new Set(numbers).size,
    numbers.length,
    `one number twice: ${c.text()}`
  );
  assert.equal(kept.get('draft:t'), c.text(), 'the kept draft, at once');
  assert.deepEqual(keptPastes(kept), c.pastes, 'the kept pastes, at once');
  if (selection) assert.equal(selected(c), SELECTED);
  else
    assert.deepEqual(c.input.selected_range(), {
      start: c.text().length,
      end: c.text().length,
    });
}

async function pane(t, more = {}) {
  const kept = storage();
  t.after(() => kept.end());
  // (The stand-in for kept files hides the helper's sources from a file's first send.)
  globalThis.__disk?.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const far = farSide(more.far ?? {});
  const { v, cx } = await realPane(more.pane ?? {});
  t.after(() => v.session.close());
  return { v, cx, c: v.composer, kept, far };
}

// -- a card's answer that did not get through (`giveBack`) ---------------------------------

async function givenBack(t, typed) {
  const p = await pane(t);
  typed(p);
  const taken = p.c.taken();
  p.c.clearText(p.cx);
  drafted(p.v, p.cx);
  p.c.giveBack(taken, p.cx);
  return p;
}

test('giveBack: words that begin with "[" above a draft with a paste and a selection', async t => {
  const { c, kept } = await givenBack(t, p => types(p.v, p.cx, BRACKET));
  stands(c, kept, BRACKET);
});

test('giveBack: words that hold a token as words', async t => {
  const { c, kept } = await givenBack(t, p => types(p.v, p.cx, WORDS));
  stands(c, kept, WORDS);
  assert.equal(c.pastes.size, 1, "only the draft's paste");
});

test('giveBack: words with a paste of their own', async t => {
  const { c, kept } = await givenBack(t, p => {
    types(p.v, p.cx, 'no, read this: ');
    types(p.v, p.cx, `no, read this: ${B}`);
  });
  stands(c, kept, `no, read this: ${B}`);
  assert.equal(c.pastes.size, 2);
  assert.equal(c.text(), `no, read this: ${T(1)}\nlook at ${T(2)} and say why`);
});

test('giveBack: a paste that comes back under a number the box has given to another takes a new one', async t => {
  const p = await pane(t);
  drafted(p.v, p.cx);
  assert.equal(p.c.text(), `look at ${T(1)} and say why`);
  // (What was taken before this pane counted its pastes anew.)
  p.c.giveBack(
    { text: `no, read this: ${T(1)}`, pastes: new Map([[1, B]]) },
    p.cx
  );
  stands(p.c, p.kept, `no, read this: ${B}`);
  assert.equal(p.c.pastes.size, 2);
});

// -- a send that failed ("Not sent") ----------------------------------------------------------

// A pane whose next message does not get through: `sent()` is the box's Enter, the
// message then on its way; `fails()` ends that with "the socket closed".
async function failing(t) {
  let fail = null;
  const p = await pane(t, {
    far: {
      ops: {
        user: () =>
          new Promise(
            resolve =>
              (fail = () => resolve({ ok: false, error: 'the socket closed' }))
          ),
      },
    },
  });
  let sending = null;
  return {
    ...p,
    async sent() {
      sending = p.c.submit(p.cx, { person: true });
      await until('the message is on its way', () => fail);
      assert.equal(p.c.text(), '');
    },
    async fails() {
      fail();
      await sending;
      await p.cx.settle();
      assert.equal(p.c.error, 'Not sent: the socket closed');
    },
  };
}
async function notSent(t, typed, held = false) {
  const p = await failing(t);
  typed(p);
  // (A token with no paste behind it holds Enter once: the second sends the words.)
  if (held) await p.c.submit(p.cx, { person: true });
  await p.sent();
  drafted(p.v, p.cx);
  await p.fails();
  return p;
}

test('Not sent: words that begin with "[" above a draft with a paste and a selection', async t => {
  const { c, kept } = await notSent(t, p => types(p.v, p.cx, BRACKET));
  stands(c, kept, BRACKET);
});

test('Not sent: words that hold a token as words', async t => {
  const { c, kept } = await notSent(t, p => types(p.v, p.cx, WORDS), true);
  stands(c, kept, WORDS);
  assert.equal(c.pastes.size, 1);
});

test('Not sent: a pasted log that begins as a shell line comes back as a paste', async t => {
  const { c, kept } = await notSent(t, p => types(p.v, p.cx, LOG));
  stands(c, kept, LOG);
  assert.equal(c.pastes.size, 2);
  assert.match(
    c.text(),
    /^\[Pasted text #\d+ \+21 lines\]\nlook at \[Pasted text #\d+ \+20 lines\] and say why$/
  );
});

test('Not sent: files alone put no empty line above the draft', async t => {
  const p = await failing(t);
  p.c.reattach({ there: '/far/notes.txt', picture: false });
  await p.sent();
  drafted(p.v, p.cx);
  const before = p.c.text();
  await p.fails();
  assert.equal(p.c.text(), before);
  assert.equal(p.c.files.length, 1, 'the file is attached again');
  assert.equal(selected(p.c), SELECTED);
});

// -- a message a Stop gave back (`takeReturned`) --------------------------------------------

async function stopped(t, text, before = () => {}) {
  const p = await pane(t, { pane: { fixture: 'interrupt.jsonl', until: 174 } });
  p.v.session.state.queue = [];
  before(p);
  drafted(p.v, p.cx);
  logged(p.v, p.cx, 'u', {
    type: 'user',
    uuid: 'elsewhere-1',
    text,
    images: [],
    files: [],
  });
  logged(p.v, p.cx, 'c', lifecycle('elsewhere-1', 'cancelled'));
  return p;
}

test('takeReturned: a message that begins with "[" above a draft with a paste and a selection', async t => {
  const { c, kept } = await stopped(t, BRACKET);
  stands(c, kept, BRACKET);
});

test('takeReturned: a message that holds the very token of the draft as words', async t => {
  const { c, kept } = await stopped(t, WORDS);
  stands(c, kept, WORDS);
  assert.equal(c.pastes.size, 1);
  assert.equal(
    c.text(),
    `${WORDS}\nlook at ${T(2)} and say why`,
    "the box's own takes the next number"
  );
});

test('takeReturned: a pasted log that begins as a shell line comes back as a paste', async t => {
  const { c, kept } = await stopped(t, LOG);
  stands(c, kept, LOG);
  assert.equal(c.text(), `${LOG_TOKEN(2)}\nlook at ${T(1)} and say why`);
});

test("takeReturned: the box's own token grows by a digit (#9 to #10): what was selected behind it still is", async t => {
  const words = `what does "${T(9)}" stand for?`;
  const { c, kept } = await stopped(t, words, p => (p.c.pasteSeq = 8));
  stands(c, kept, words);
  assert.equal(c.text(), `${words}\nlook at ${T(10)} and say why`);
});

// Read as a change of the text, this one says two things: the box's text with the same
// text put behind it, or put before it. The paste was then filled into the message's
// words, and the box's own token was the words.
test("takeReturned: a message that reads as the box's whole text does: the paste is still the box's", async t => {
  const p = await pane(t, { pane: { fixture: 'interrupt.jsonl', until: 174 } });
  p.v.session.state.queue = [];
  types(p.v, p.cx, A);
  types(p.v, p.cx, `${T(1)}\nfoo`);
  assert.equal(p.c.said(), `${A}\nfoo`);
  logged(p.v, p.cx, 'u', {
    type: 'user',
    uuid: 'elsewhere-1',
    text: `${T(1)}\nfoo`,
    images: [],
    files: [],
  });
  logged(p.v, p.cx, 'c', lifecycle('elsewhere-1', 'cancelled'));
  assert.equal(p.c.said(), `${T(1)}\nfoo\n${A}\nfoo`);
  assert.equal(p.c.text(), `${T(1)}\nfoo\n${T(2)}\nfoo`);
});

test('takeReturned: with a cursor and no selection, the cursor stays where it was', async t => {
  const p = await pane(t, { pane: { fixture: 'interrupt.jsonl', until: 174 } });
  p.v.session.state.queue = [];
  drafted(p.v, p.cx);
  const at = p.c.text().indexOf(SELECTED);
  p.c.input.set_selected_range({ start: at, end: at });
  logged(p.v, p.cx, 'u', {
    type: 'user',
    uuid: 'elsewhere-1',
    text: WORDS,
    images: [],
    files: [],
  });
  logged(p.v, p.cx, 'c', lifecycle('elsewhere-1', 'cancelled'));
  const now = p.c.input.selected_range();
  assert.equal(now.start, now.end);
  assert.equal(p.c.text().slice(now.start), 'and say why');
});

// -- a start that finds a message on its way (`init`) ----------------------------------------

async function started(t, sending) {
  const kept = storage();
  t.after(() => kept.end());
  kept.set('draft:t', `look at ${T(1)} and say why`);
  kept.set('pastes:t', JSON.stringify([[1, A]]));
  kept.set('sending:t', JSON.stringify(sending));
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  assert.equal(
    kept.get('sending:t'),
    undefined,
    'the message is in the draft from here on'
  );
  return { v, cx, c: v.composer, kept };
}

test('init: a message that begins with "[" above the kept draft and its paste', async t => {
  const { c, kept } = await started(t, [{ text: BRACKET, files: [] }]);
  stands(c, kept, BRACKET, { selection: false });
});

test('init: a message that holds the very token of the draft as words', async t => {
  const { c, kept } = await started(t, [{ text: WORDS, files: [] }]);
  stands(c, kept, WORDS, { selection: false });
  assert.equal(c.pastes.size, 1);
});

test('init: a pasted log that begins as a shell line, and a second message', async t => {
  const { c, kept } = await started(t, [
    { text: LOG, files: [] },
    { text: BRACKET, files: [] },
  ]);
  stands(c, kept, `${LOG}\n${BRACKET}`, { selection: false });
  assert.equal(c.pastes.size, 2);
});

test('init: a kept paste whose token the kept draft does not hold still goes', async t => {
  const kept = storage();
  t.after(() => kept.end());
  kept.set('draft:t', `look at ${T(1)} and say why`);
  kept.set(
    'pastes:t',
    JSON.stringify([
      [1, A],
      [2, B],
    ])
  );
  kept.set('sending:t', JSON.stringify([{ text: BRACKET, files: [] }]));
  farSide();
  const { v } = await realPane();
  t.after(() => v.session.close());
  assert.deepEqual([...v.composer.pastes], [[1, A]]);
  assert.deepEqual([...keptPastes(kept)], [[1, A]]);
});

// -- such a message read late (`takeAside`) ---------------------------------------------------

async function late(t, sending) {
  const p = await pane(t);
  p.c.late(
    {
      draft: `look at ${T(1)} and say why`,
      pastes: JSON.stringify([[1, A]]),
      sending: JSON.stringify(sending),
    },
    p.cx
  );
  assert.equal(p.c.aside, null);
  return p;
}

test('takeAside: a message that begins with "[" above the late draft and its paste', async t => {
  const { c, kept } = await late(t, [{ text: BRACKET, files: [] }]);
  stands(c, kept, BRACKET, { selection: false });
});

test('takeAside: a message that holds the very token of the draft as words', async t => {
  const { c, kept } = await late(t, [{ text: WORDS, files: [] }]);
  stands(c, kept, WORDS, { selection: false });
  assert.equal(c.pastes.size, 1);
});

test('takeAside: a pasted log that begins as a shell line', async t => {
  const { c, kept } = await late(t, [{ text: LOG, files: [] }]);
  stands(c, kept, LOG, { selection: false });
  assert.equal(c.pastes.size, 2);
});

test('takeAside: over a box that holds a draft with a selection, what was selected still is', async t => {
  const p = await pane(t);
  drafted(p.v, p.cx);
  p.c.aside = [{ text: WORDS, files: [] }];
  p.c.takeAside(p.cx);
  stands(p.c, p.kept, WORDS);
});

test('takeAside: a draft that waited aside comes back as it was typed, a "!" line too', async t => {
  const p = await pane(t);
  types(p.v, p.cx, 'typed since');
  p.c.late({ draft: '!ls -la', pastes: '[]', sending: null }, p.cx);
  assert.equal(p.c.text(), 'typed since');
  types(p.v, p.cx, '');
  p.cx.elapse(0);
  assert.equal(p.c.text(), '!ls -la');
  assert.equal(p.c.pastes.size, 0);
});
