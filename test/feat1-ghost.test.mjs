// tools/test.sh node
// The dim words after a command typed in the box ("/cd" then "<folder>"): which words,
// when, and that they are never part of the text. Typing still costs no frame of the
// pane: the words come with one frame and go with one.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane, storage } from './stubs/pane.mjs';
import { elements } from './stubs/tree.mjs';

holdClock();

const { ghostFor } = await import('../mod/input.js');

const COMMANDS = [
  { name: 'cd', aliases: [], hint: '<folder>' },
  { name: 'model', aliases: [], hint: '[model]' },
  { name: 'mode', aliases: [], hint: '[mode]' },
  { name: 'agent', aliases: [], hint: '<on|off>' },
  { name: 'help', aliases: [], hint: '' },
  { name: 'rename', aliases: ['name'], hint: '[name]' },
  { name: 'add-dir', aliases: [], hint: '<folder>' },
  { name: 'review', aliases: [], hint: '[pr number]' },
];
const row = name => COMMANDS.find(c => c.name === name);

test('ghost: a command typed whole is followed by what it takes', () => {
  assert.equal(ghostFor('/cd', null, COMMANDS), ' <folder>');
  assert.equal(ghostFor('/cd ', null, COMMANDS), '<folder>');
  assert.equal(ghostFor('/model ', null, COMMANDS), '[model]');
  assert.equal(ghostFor('/agent', null, COMMANDS), ' <on|off>');
  // A skill of Claude Code's, by the hint it came with.
  assert.equal(ghostFor('/review ', null, COMMANDS), '[pr number]');
  // By another of its names too.
  assert.equal(ghostFor('/name ', null, COMMANDS), '[name]');
});

test('ghost: nothing once anything follows the name, and nothing for what takes nothing', () => {
  for (const text of [
    '',
    '/',
    '/cd  ',
    '/cd x',
    '/cd\n',
    '/cd \n',
    ' /cd',
    '/help',
    '/help ',
    '/nosuch',
    '/nosuch ',
    '/c',
    '!cd',
    'cd',
    'say /cd ',
  ])
    assert.equal(ghostFor(text, null, COMMANDS), '', JSON.stringify(text));
});

test("ghost: while the list has its pick on a row, the rest of that row's name comes first", () => {
  assert.equal(ghostFor('/mo', row('model'), COMMANDS), 'del [model]');
  assert.equal(ghostFor('/c', row('cd'), COMMANDS), 'd <folder>');
  assert.equal(ghostFor('/he', row('help'), COMMANDS), 'lp');
  // The pick moved to another row than the name typed whole: Tab and Enter take the pick.
  assert.equal(ghostFor('/mode', row('model'), COMMANDS), 'l [model]');
  assert.equal(ghostFor('/mode', row('mode'), COMMANDS), ' [mode]');
  // Typed in capitals, the list finds it all the same.
  assert.equal(ghostFor('/MO', row('model'), COMMANDS), 'del [model]');
  // A row found by the middle of its name, or by another name, has no rest to show…
  assert.equal(ghostFor('/dir', row('add-dir'), COMMANDS), '');
  // …but a name typed whole still says what it takes.
  assert.equal(ghostFor('/name', row('rename'), COMMANDS), ' [name]');
  // "/" alone names nothing yet.
  assert.equal(ghostFor('/', row('cd'), COMMANDS), '');
});

// The box of a pane, typed into as the text field would report it.
async function box() {
  farSide();
  const { v, cx } = await realPane();
  const c = v.composer;
  const type = text => {
    c.input.text = text;
    const before = cx.notified;
    c.changed(cx);
    return cx.notified - before;
  };
  const drawn = () => elements(c.render(v.t));
  // The ghost's line: [its copy of the typed text, the dim words after it].
  const ghost = () => {
    const el = drawn().find(e =>
      e.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-ghost`)
    );
    if (!el) return null;
    const line = el.calls.find(([n, a]) => n === 'child' && typeof a[0] === 'string')[1][0];
    assert.ok(line.startsWith(c.text()), line);
    return [c.text(), line.slice(c.text().length)];
  };
  return { v, cx, c, type, ghost };
}

test('ghost: one dim line under the field, the text and then the words; the text stays what was typed', async () => {
  const { v, c, type, ghost } = await box();
  type('/cd ');
  assert.deepEqual(ghost(), ['/cd ', '<folder>']);
  assert.equal(c.text(), '/cd ');
  // One run of text, so the words begin exactly where the typed text ends; drawn before
  // the field, whose own text covers the copy; and a hint longer than the box ends in
  // "…" where the box does.
  const all = elements(c.render(v.t));
  const has = (e, id) => e.calls.some(([n, a]) => n === 'id' && a[0] === id);
  const line = all.find(e => has(e, `${v.key}-ghost`));
  const names = line.calls.map(([n]) => n);
  assert.deepEqual(line.calls.find(([n]) => n === 'text_color')[1], [v.t.dim]);
  assert.ok(names.includes('truncate') && names.includes('absolute'));
  assert.ok(
    all.indexOf(line) < all.findIndex(e => has(e, `${v.key}-field`)),
    'under the field: drawn before it'
  );
  type('/cd s');
  assert.equal(ghost(), null);
  type('/model');
  assert.deepEqual(ghost(), ['/model', ' [model]']);
  type('hello');
  assert.equal(ghost(), null);
});

test("ghost: a command of Claude Code's shows the hint it came with", async () => {
  const { v, type, ghost } = await box();
  v.session.state.commands = [
    {
      name: 'review',
      description: 'Review a pull request',
      argumentHint: '[pr number]',
    },
  ];
  type('/review ');
  assert.deepEqual(ghost(), ['/review ', '[pr number]']);
});

test('ghost: with the list open, the rest of the picked row and what it takes', async () => {
  const { c, cx, type, ghost } = await box();
  type('/mod');
  const m = c.menu();
  assert.equal(m.items[m.pick].name, 'mode');
  assert.deepEqual(ghost(), ['/mod', 'e [mode]']);
  // The pick moves: so do the words.
  c.listKey('down', cx);
  assert.equal(c.menu().items[c.menu().pick].name, 'model');
  assert.deepEqual(ghost(), ['/mod', 'el [model]']);
  // Tab takes the pick, as before: the name and one space, and what it takes after it.
  c.listKey('tab', cx);
  assert.equal(c.text(), '/model ');
  assert.deepEqual(ghost(), ['/model ', '[model]']);
  // Tab again inserts nothing.
  c.listKey('tab', cx);
  assert.equal(c.text(), '/model ');
});

test('ghost: typing costs no frame of the pane; the words come with one and go with one', async () => {
  const { type } = await box();
  type('/model');
  // The space ends the list (a frame as before): the words are there with it.
  assert.equal(type('/model '), 1);
  // The next character: one frame, in which they go.
  assert.equal(type('/model o'), 1);
  for (const text of ['/model op', '/model opu', '/model opus'])
    assert.equal(type(text), 0, text);
  // Back to the name and its space: there again, with one frame.
  assert.equal(type('/model '), 1);
  // Another command that takes the same, put there in one step (an earlier prompt): the
  // words stand after another text.
  type('/rename ');
  assert.equal(type('/worktree '), 1);
  // A command that takes nothing: no frame more than before.
  type('/help');
  type('/help ');
  assert.equal(type('/help m'), 0);
});

test('ghost: the draft that is kept is the text, never the words after it', async () => {
  const kept = storage();
  try {
    const { c, type, ghost } = await box();
    type('/cd ');
    assert.deepEqual(ghost(), ['/cd ', '<folder>']);
    c.saveDraft();
    // (A pane under `herdr-app check` saves nothing: the test's is not.)
    assert.equal(kept.get('draft:t') ?? '/cd ', '/cd ');
    assert.equal(c.input.value(), '/cd ');
  } finally {
    kept.end();
  }
});
