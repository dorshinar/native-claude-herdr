// tools/test.sh node
// One of each: what the pane's JavaScript had two copies of, read from the code itself
// and from what each copy drew or answered.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { elements, theme } from './stubs/tree.mjs';

const { SCROLLBAR, bubbleAction, overScrollbar, porter } =
  await import('../mod/ui.js');
const { chipAt, quoteAction } = await import('../mod/quote.js');

const MOD = new URL('../mod/', import.meta.url);
const sources = Object.fromEntries(
  fs
    .readdirSync(MOD)
    .filter(name => name.endsWith('.js'))
    .map(name => [name, fs.readFileSync(new URL(name, MOD), 'utf8')])
);
// The files whose text matches `what`.
const having = what =>
  Object.keys(sources)
    .filter(name => what.test(sources[name]))
    .sort();

// -- the small control under a message --------------------------------------------------------------------

// What an element was told, without the functions it was given.
const told = el =>
  elements(el)[0].calls.map(([name, args]) => [
    name,
    args.map(a => (typeof a === 'function' ? 'fn' : a)),
  ]);

test('the control that quotes a message is the one beside it with the quote icon, and keeps its width', () => {
  const v = { t: theme };
  const quote = quoteAction(
    v,
    'q',
    'Quote this message',
    () => 'text',
    () => {}
  );
  const plain = bubbleAction(v, 'q', 'quote', 'Quote this message', () => {});
  assert.deepEqual(told(quote), [...told(plain), ['flex_none', []]]);
  assert.deepEqual(
    told(plain).map(([name]) => name),
    [
      'id',
      'size',
      'flex',
      'items_center',
      'justify_center',
      'rounded',
      'cursor_pointer',
      'text_color',
      'hover',
      'tooltip',
      'on_click',
      'child',
    ]
  );
  // (Its look is written once.)
  assert.deepEqual(having(/function bubbleAction/), ['ui.js']);
});

// -- the scrollbar ----------------------------------------------------------------------------------------

test("how wide a scroll area's scrollbar is, is said once, and what is on it is asked in one place", () => {
  assert.deepEqual(having(/\bSCROLLBAR = /), ['ui.js']);
  assert.deepEqual(having(/- SCROLLBAR &&/), ['ui.js']);
  const box = { x: 100, y: 50, width: 600, height: 400 };
  const on = (x, y) => overScrollbar(box, { x, y });
  assert.deepEqual(
    [
      on(700 - SCROLLBAR, 60),
      on(700 - SCROLLBAR + 1, 60),
      on(700, 60),
      on(701, 60),
    ],
    [false, true, true, false]
  );
  assert.deepEqual(
    [on(690, 49), on(690, 50), on(690, 450), on(690, 451)],
    [false, true, true, false]
  );
  assert.equal(overScrollbar(null, { x: 690, y: 60 }), false);
  assert.equal(overScrollbar(box, undefined), false);
  // The element along an area's edge hears a press as a hold of the thumb by the same test.
  const heard = [];
  const port = porter(kind => heard.push(kind));
  port.grabs({ bounds: box, position: { x: 690, y: 60 } }, {});
  port.grabs({ bounds: box, position: { x: 600, y: 60 } }, {});
  port.grabs({ position: { x: 690, y: 60 } }, {});
  assert.deepEqual(heard, ['grab']);
  // …and the quote's chip stays clear of it.
  assert.equal(
    chipAt({ x: 690, y: 100 }, box, 96).left,
    600 - 96 - SCROLLBAR - 8
  );
});
