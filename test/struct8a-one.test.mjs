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

// -- fields that are made where their owner is made -------------------------------------------------------

// The text of a class: from its first line to the `}` that ends it.
function classOf(file, head) {
  const text = sources[file];
  const at = text.indexOf(head);
  assert.ok(at >= 0, `${file} has ${head}`);
  return text.slice(at, text.indexOf('\n}\n', at));
}
// The fields a class makes with something in them (not null, not "maybe nothing"), as its
// constructor's lines say: `this.name = value; // what it holds`.
const made = text =>
  [...text.matchAll(/^ {4}this\.(\w+) = ([^;]+);/gm)]
    .filter(([, , value]) => !/^(null|undefined)$|\?\? null$/.test(value.trim()))
    .map(([, name]) => name);
// The reads in `text` that give such a field a value for when it is not there.
const defaulted = (text, names) =>
  [
    ...text.matchAll(
      new RegExp(`\\(?this\\.(${names.join('|')})(\\?\\.| \\?\\?=? |\\) \\?\\? )`, 'g')
    ),
  ].map(match => match[0]);

test('no read gives a field another value for when it is missing: the pane and its session make every one of theirs', () => {
  const pane = classOf('main.js', 'export default class MyClaude');
  const fields = made(pane.slice(0, pane.indexOf('\n  lookSoon(')));
  assert.ok(fields.includes('held') && fields.includes('lean') && fields.includes('p'), fields.join());
  assert.ok(!fields.includes('copies') && !fields.includes('trace'));
  assert.deepEqual(defaulted(pane, fields), []);
  const session = classOf('transport.js', 'export class Session');
  const theirs = made(session.slice(0, session.indexOf('\n  nap(')));
  assert.ok(theirs.includes('generation') && theirs.includes('kicks'), theirs.join());
  assert.ok(!theirs.includes('machine') && !theirs.includes('lastPollAt'));
  assert.deepEqual(defaulted(session, theirs), []);
});

test('a key on the pane and what "Background work" lists are asked by one name each', async () => {
  assert.deepEqual(having(/\bpaneKey\b/), []);
  assert.deepEqual(having(/\btaskList\b/), []);
  const commands = await import('../mod/commands.js');
  const key = commands.keyAt('pane', { key: 'o', modifiers: { control: true } }, 'linux');
  assert.equal(key.action, 'my_claude_details');
});

// -- the dim words after a command ------------------------------------------------------------------------

test('which text may have dim words after it is said once (input.js), and the box asks that before it lists the commands', async () => {
  const { ghostFor, ghosted } = await import('../mod/input.js');
  assert.deepEqual(having(/\\S\+\)?\(? \?\)?\$\//), ['input.js']);
  const commands = [{ name: 'cd', aliases: [], hint: '<folder>' }];
  const texts = ['/cd', '/cd ', '/x', '/', '/cd  ', '/cd s', ' /cd', 'cd', '', '!ls', '/cd\n'];
  assert.deepEqual(
    texts.filter(ghosted),
    ['/cd', '/cd ', '/x']
  );
  // (No words for a text that may have none, whatever the list holds.)
  for (const text of texts.filter(t => !ghosted(t)))
    assert.equal(ghostFor(text, commands[0], commands), '', JSON.stringify(text));
  assert.equal(ghostFor('/cd', null, commands), ' <folder>');
  // The box: the commands are listed for a text that may have the words, and for no other.
  const { Composer } = await import('../mod/composer.js');
  let listed = 0;
  const box = (text, search = null) => ({
    search,
    text: () => text,
    commands: () => {
      listed += 1;
      return commands;
    },
  });
  const ghost = (text, search) => Composer.prototype.ghost.call(box(text, search), null);
  assert.equal(ghost('hello'), '');
  assert.equal(ghost('/cd s'), '');
  assert.equal(ghost('/cd', { query: '' }), '');
  assert.equal(listed, 0);
  assert.equal(ghost('/cd '), '<folder>');
  assert.equal(listed, 1);
});
