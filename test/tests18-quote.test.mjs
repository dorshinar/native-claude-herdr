// tools/test.sh node test/tests18-quote.test.mjs
// Pass 18's table of single breaks (tools/reviews/mutations-pass18.tsv), 18T12 (q02):
// the hint that floats over the rows after a selection ("Ctrl+C, then type or press
// Quote") and the word after a quote take no click, and so do not light under the
// pointer: only the Quote button does, on the layer inside its pill (FB7). FB7's test
// looks at the button alone: with the hover on that layer for every chip it stayed
// green.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';
import { click, elements } from './stubs/tree.mjs';

holdClock();

const { UNNAMED } = await import('../mod/quote.js');
const { HINT, chipWords, drag, offered, talked } = await import('./quote7-pane.mjs');

const NAMES = 'The key is in @~/.ssh/id_ed25519 as before.\n\nThe second one.';
const named = (el, id) => el.calls.some(([n, a]) => n === 'id' && a[0] === id);
// The pill as drawn, and everything in it: which of them say `call`, by their ids.
function chip(t) {
  const { v } = t;
  const pill = elements(t.draw()).find(el => named(el, `${v.key}-quote`));
  assert.ok(pill, 'a chip is drawn');
  const all = [pill, ...elements(pill.calls.filter(([n]) => n === 'child').map(([, a]) => a))];
  const idOf = el => String(el.calls.find(([n]) => n === 'id')?.[1][0] ?? el.kind).replace(`${v.key}-`, '');
  return { saying: call => all.filter(el => el.calls.some(([n]) => n === call)).map(idOf) };
}

test('18T12 (q02): the hint after a selection takes no click and does not light under the pointer: no hover on the pill or on anything in it', async () => {
  const t = await talked({ answer: NAMES });
  // A selection, nothing copied yet.
  t.cx.clipboard = 'old';
  drag(t);
  assert.equal(t.v.quote.chip?.kind, 'hint');
  assert.deepEqual(chipWords(t), [HINT]);
  const hint = chip(t);
  assert.deepEqual(hint.saying('hover'), []);
  assert.deepEqual(hint.saying('on_click'), []);
  assert.deepEqual(hint.saying('cursor_pointer'), []);
  assert.deepEqual(hint.saying('bg'), ['quote'], 'the pill has its own colour');
});

test('18T12 (q02): the button lights on the layer inside the pill and nowhere else; the word it leaves after a quote lights nowhere', async () => {
  const t = await talked({ answer: NAMES });
  const { v, cx } = t;
  offered(t, 'key is in @~/.ssh/id_ed25519 as');
  const offer = chip(t);
  assert.deepEqual(offer.saying('hover'), ['quote-inside']);
  assert.deepEqual(offer.saying('on_click'), ['quote']);
  assert.deepEqual(offer.saying('cursor_pointer'), ['quote']);
  // Pressed: the quote is in the box, and the chip is a word about it.
  click(t.draw(), `${v.key}-quote`, cx);
  assert.equal(v.quote.chip?.kind, 'said');
  assert.deepEqual(chipWords(t), [UNNAMED]);
  const said = chip(t);
  assert.deepEqual(said.saying('hover'), []);
  assert.deepEqual(said.saying('on_click'), []);
  assert.deepEqual(said.saying('cursor_pointer'), []);
});
