// tools/test.sh node test/pane13-pastes.test.mjs
// 8C1: which of the box's pastes a change left alone was told from one reading of the
// change, the front first: what both texts begin with, then what both end with. Where
// what was put in or taken out begins as the text after it does ("[Pasted text #", or
// only "["), the common beginning ran into the next token, the token counted as changed,
// and its paste was deleted, from memory and from its kept file. The change is read from
// the end as well: a token of the box's own stays when either reading leaves it whole.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane, storage } from './stubs/pane.mjs';

await import('../mod/main.js');
const { changedSpan, pasteTokens, tokenOf } = await import('../mod/input.js');

holdClock();

const A = Array.from({ length: 20 }, (_, i) => `alpha ${i}`).join('\n');
const B = Array.from({ length: 20 }, (_, i) => `beta ${i}`).join('\n');
const T1 = '[Pasted text #1 +20 lines]';
const T2 = '[Pasted text #2 +20 lines]';

// One change of the box's text, as the field says it (`at`: where the cursor is left).
const types = (v, cx, text, at) => {
  v.composer.input.text = text;
  if (at !== undefined)
    v.composer.input.set_selected_range({ start: at, end: at });
  v.composer.changed(cx);
};
const enter = async (v, cx) => {
  await v.composer.submit(cx, { person: true });
  await cx.settle();
};
const sent = far => far.asked.filter(a => a.op === 'user').map(a => a.text);

async function pane(t) {
  const kept = storage();
  t.after(() => kept.end());
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  return { v, cx, c: v.composer, kept };
}
// Two pastes in the box with `sep` between them.
async function two(t, sep) {
  const p = await pane(t);
  types(p.v, p.cx, A);
  assert.equal(p.c.text(), T1);
  types(p.v, p.cx, `${T1}${sep}`);
  types(p.v, p.cx, `${T1}${sep}${B}`);
  assert.equal(p.c.text(), `${T1}${sep}${T2}`);
  assert.equal(p.c.pastes.size, 2);
  return p;
}
const keptPastes = kept => JSON.parse(kept.get('pastes:t') ?? '[]');

test('P1: two pastes on two lines, the first deleted with its line break: the second is still a paste', async t => {
  const { v, cx, c, kept } = await two(t, '\n');
  types(v, cx, T2, 0);
  assert.deepEqual([...c.pastes], [[2, B]]);
  assert.deepEqual(keptPastes(kept), [[2, B]], 'and in its kept file');
});

test('…and Enter sends it whole, with no word about a token', async t => {
  // (No kept files of the test's own here: the stand-in for them hides the helper's
  // sources from the first send of a test file.)
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  types(v, cx, A);
  types(v, cx, `${T1}\n`);
  types(v, cx, `${T1}\n${B}`);
  types(v, cx, T2, 0);
  await enter(v, cx);
  assert.equal(v.composer.error, null);
  assert.deepEqual(sent(far), [B]);
});

test('P2: two pastes with a blank between, the first and the blank deleted', async t => {
  const { v, cx, c, kept } = await two(t, ' ');
  types(v, cx, T2, 0);
  assert.equal(c.said(), B);
  assert.deepEqual(keptPastes(kept), [[2, B]]);
});

test('…and the undo of that deletion brings the first back beside the second', async t => {
  const { v, cx, c, kept } = await two(t, '\n');
  types(v, cx, T2, 0);
  types(v, cx, `${T1}\n${T2}`);
  assert.equal(c.said(), `${A}\n${B}`);
  assert.deepEqual(
    new Map(keptPastes(kept)),
    new Map([
      [1, A],
      [2, B],
    ])
  );
});

test('…the second deleted with the line break before it: the first is still a paste', async t => {
  const { v, cx, c } = await two(t, '\n');
  types(v, cx, T1);
  assert.deepEqual([...c.pastes], [[1, A]]);
});

test('P3: "[" typed right before a token', async t => {
  const { v, cx, c, kept } = await pane(t);
  types(v, cx, A);
  types(v, cx, `[${T1}`, 1);
  assert.equal(c.said(), `[${A}`);
  assert.deepEqual(keptPastes(kept), [[1, A]]);
  // …and "]" right behind one (the same from the other end).
  types(v, cx, `[${T1}]`);
  assert.equal(c.said(), `[${A}]`);
});

test('P4: words given back above a box that begins with a paste of its own', async t => {
  const { v, cx, c, kept } = await pane(t);
  types(v, cx, A);
  const taken = c.taken();
  c.clearText(cx);
  types(v, cx, B);
  assert.equal(c.text(), T2);
  c.giveBack(taken, cx);
  assert.equal(c.text(), `${T1}\n${T2}`);
  assert.equal(c.said(), `${A}\n${B}`);
  assert.deepEqual(
    new Map(keptPastes(kept)),
    new Map([
      [1, A],
      [2, B],
    ])
  );
});

test('P5: a text that begins with "[" put above a box that begins with a paste', async t => {
  const { v, cx, c, kept } = await pane(t);
  types(v, cx, A);
  c.setText(`[WIP] look at this\n${c.text()}`, cx);
  assert.equal(c.said(), `[WIP] look at this\n${A}`);
  assert.deepEqual(keptPastes(kept), [[1, A]]);
});

test('a second paste put right before the first: both are pastes', async t => {
  const { v, cx, c } = await pane(t);
  types(v, cx, A);
  types(v, cx, `${B}${T1}`);
  assert.equal(c.text(), `${T2}${T1}`);
  assert.equal(c.said(), `${B}${A}`);
});

test('a token that is edited is still gone with its paste, whichever end the change is read from', async t => {
  const { v, cx, c, kept } = await two(t, '\n');
  // One character out of the first token's number, of its middle, its last "]".
  for (const broken of [
    `[Pasted text # +20 lines]\n${T2}`,
    `[Pasted text #1 +2 lines]\n${T2}`,
    `[Pasted text #1 +20 lines\n${T2}`,
  ]) {
    types(v, cx, broken);
    assert.deepEqual([...c.pastes], [[2, B]], broken);
    assert.deepEqual(keptPastes(kept), [[2, B]]);
    types(v, cx, `${T1}\n${T2}`); // (the undo)
    assert.equal(c.pastes.size, 2);
  }
  // The second token's number typed over with the first's: no paste of this box has
  // that token there, and the first is not sent twice.
  types(v, cx, `${T1}\n${T1}`);
  assert.equal(c.said().split(A).length, 2, 'the first paste once');
  assert.ok(!c.said().includes('beta 7'), 'the second is gone');
});

test('a token deleted and its neighbour kept: only the deleted one is there for the undo', async t => {
  const { v, cx, c } = await two(t, '\n');
  types(v, cx, T2, 0);
  assert.deepEqual([...c.limbo.pastes.keys()], [1]);
});

test("the same token standing twice: the box's own is the paste, once, under a number of its own", async t => {
  const { v, cx, c } = await pane(t);
  types(v, cx, A);
  // The token's own text put directly before it by the pane (an earlier prompt, a quote).
  c.setText(`${T1}${T1}`, cx);
  assert.equal(c.pastes.size, 1);
  assert.equal(c.said().split(A).length, 2, 'filled in once');
  assert.match(
    c.text(),
    /^(\[Pasted text #1 \+20 lines\]\[Pasted text #2 \+20 lines\]|\[Pasted text #2 \+20 lines\]\[Pasted text #1 \+20 lines\])$/
  );
  // …and between two of them the same.
  c.setText(`${T1}${c.text()}`, cx);
  assert.equal(c.pastes.size, 1);
  assert.equal(c.said().split(A).length, 2);
  await enter(v, cx);
  assert.match(c.error, /is only these words/, 'Enter says it first');
});

test('a paste given back above the same token as words: the paste is the one that came', async t => {
  const { v, cx, c } = await pane(t);
  types(v, cx, A);
  const taken = c.taken();
  c.clearText(cx);
  // (Typed by hand since: words.)
  types(v, cx, `${T1}\nxyz`);
  assert.equal(c.pastes.size, 0);
  c.giveBack(taken, cx);
  assert.equal(c.pastes.size, 1);
  assert.equal(c.said().split(A).length, 2, 'filled in once');
  assert.ok(c.said().startsWith(A), 'above what was typed since');
  assert.equal(c.said(), `${A}\n${T1}\nxyz`);
});

test('a message folded at a start above a kept draft that holds its very token as words', async t => {
  const kept = storage();
  t.after(() => kept.end());
  // A draft with a token nobody has a paste for, and a "!" line of a pasted log that
  // was on its way: folded, it takes the number the draft's words have.
  kept.set('draft:t', '[Pasted text #1 +1 lines] rest');
  kept.set('sending:t', JSON.stringify([{ text: '!ls', files: [] }]));
  farSide();
  const { v } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  assert.equal(c.pastes.size, 1, 'the message is a paste of the box');
  assert.equal(
    c.said(),
    '!ls\n[Pasted text #1 +1 lines] rest',
    'above the draft, whose words are as they were'
  );
});

test('changedSpan from the end first: the same change, what both end with taken whole', () => {
  assert.deepEqual(changedSpan(`${T1}\n${T2}`, T2), {
    head: 14,
    tail: 12,
    removed: `1 +20 lines]\n[Pasted text #`,
    inserted: '',
  });
  assert.deepEqual(changedSpan(`${T1}\n${T2}`, T2, true), {
    head: 0,
    tail: T2.length,
    removed: `${T1}\n`,
    inserted: '',
  });
  // A change that is no pure putting in or taking out reads the same from both ends.
  assert.deepEqual(
    changedSpan('abcXdef', 'abcYYdef', true),
    changedSpan('abcXdef', 'abcYYdef')
  );
  assert.deepEqual(changedSpan('aaa', 'aa', true), {
    head: 0,
    tail: 2,
    removed: 'a',
    inserted: '',
  });
  assert.deepEqual(changedSpan('', 'x', true), {
    head: 0,
    tail: 0,
    removed: '',
    inserted: 'x',
  });
});

test('no change of the box takes a paste whose token it left alone (2,000 made-up changes)', async t => {
  const { v, cx, c } = await pane(t);
  // (A generator with a seed: a failure names its round.)
  let seed = 13;
  const rnd = n => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  const long = k =>
    Array.from({ length: 12 + (k % 3) }, (_, i) => `paste${k} line ${i}`).join('\n');
  const WORDS = ['', '[', ']', 'x', ' ', '\n', '[Pasted text #', ' +12 lines]', '[WIP] '];
  let k = 0;
  let tried = 0;
  for (let round = 0; round < 2000; round += 1) {
    c.clearText(cx);
    // A box of two to four pieces, pastes and words.
    for (let i = 2 + rnd(3); i > 0; i -= 1) {
      const had = c.text();
      if (rnd(3)) types(v, cx, had + long((k += 1)));
      else types(v, cx, had + WORDS[1 + rnd(WORDS.length - 1)]);
    }
    const before = c.text();
    // The box's own tokens, each with its paste.
    const own = pasteTokens(before)
      .filter(found => c.pastes.has(found.n) && tokenOf(found.n, c.pastes.get(found.n)) === found.token)
      .map(found => ({ ...found, whole: c.pastes.get(found.n) }));
    // One change: a stretch out, and words in (or the very text of a token of the box).
    const a = rnd(before.length + 1);
    const b = a + rnd(Math.min(40, before.length - a) + 1);
    const put = rnd(5) || !own.length ? WORDS[rnd(WORDS.length)] : own[rnd(own.length)].token;
    const now = before.slice(0, a) + put + before.slice(b);
    if (now === before) continue;
    if (rnd(2)) types(v, cx, now, a + put.length);
    else c.setText(now, cx);
    for (const { at, end, whole } of own) {
      // (Put in at a token's middle: the token is no more.)
      if (!(end <= a || at >= b)) continue;
      tried += 1;
      assert.equal(
        c.said().split(whole).length,
        2,
        `round ${round}: ${JSON.stringify(before)} -> ${JSON.stringify(now)}`
      );
    }
  }
  assert.ok(tried > 1500, `${tried} tokens left alone`);
});
