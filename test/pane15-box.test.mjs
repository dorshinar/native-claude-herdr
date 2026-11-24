// tools/test.sh node test/pane15-box.test.mjs
// 15H2: a shell line entered while a card waits (the box shows the mark and "shell
// command") was the card's "no" with the line as his words: "The user said: !git status",
// and nothing ran. It runs, as a "/" line does there and as it does while Claude works
// (the daemon runs it and writes what came of it to Claude Code, which keeps it until
// the turn goes on), and the card waits on: a permission card, a question, a form. One
// with a file runs nothing and is no answer either: it stays, with a line. Nor does the
// line go with the "no" of a click or of Esc.
// 15H3: a printable key typed in the box reaches the pane's root first and goes in
// through `type()`, which read the change without saying whose it was: the cards never
// heard that he typed (asks.js `typed`).
// 15C2: a text that goes into the field at a place the pane names goes through one
// door (`insert`), which knows the mark.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, holdClock, realPane } from './stubs/pane.mjs';
import { elements, given } from './stubs/tree.mjs';

await import('../mod/main.js');
const { SCRIPTED } = await import('../mod/commands.js');

holdClock();

// A key of the person's as the kit's field takes it: the text at the cursor, then the
// field's word of the change.
const keys = (c, text) => {
  c.input.replace(text);
  c.input.say('change', {});
};
const enter = async (c, cx) => {
  keys(c, '\n');
  c.input.say('submit', {});
  await cx.settle();
};
const ops = (side, op) => side.asked.filter(a => a.op === op);
const withId = (root, id) =>
  elements(root).find(el =>
    el.calls.some(([n, a]) => n === 'id' && a[0] === id)
  );
const boxKey = (v, cx, name) =>
  withId(v.render(cx), `${v.key}-field`)
    .calls.filter(([n, a]) => n === 'on_action' && a[0] === name)
    .map(([, a]) => a[1])[0];
// The card of a fixture, past its first moment, the keyboard in the box.
async function waiting(over) {
  const pane = await askingPane(over);
  const { v, cx } = pane;
  v.composer.prompts = [];
  v.composer.input.focus();
  pane.draw();
  cx.elapse(3000);
  return pane;
}

for (const [what, over] of [
  ['a permission card', {}],
  ['a question', { fixture: 'question.jsonl', until: 117 }],
  ["a server's form", { fixture: 'elicitation.jsonl', until: Infinity }],
])
  test(`15H2: a shell line entered under ${what} runs, and answers nothing: the card waits on`, async () => {
    const pane = await waiting(over);
    const { v, cx, side, ask } = pane;
    const c = v.composer;
    keys(c, '!git status');
    assert.equal(c.mode, 'bash', 'the box shows a shell line');
    await enter(c, cx);
    assert.deepEqual(
      ops(side, 'bash').map(a => a.command),
      ['git status']
    );
    assert.deepEqual(pane.answers(), [], 'no answer went to Claude Code');
    assert.equal(ops(side, 'user').length, 0);
    assert.equal(v.session.state.asks[0]?.id, ask.id, 'the card still waits');
    assert.equal(c.text(), '', 'the line left the box, as with no card');
    assert.equal(v.error ?? c.error ?? null, null, 'and nothing is said');
    // (A question holds no word of it as a typed answer.)
    assert.deepEqual([...(v.asks.state(ask).other?.values() ?? [])], []);
  });

test('15H2: words entered under a permission card are still its "no" with those words', async () => {
  const pane = await waiting();
  const { v, cx } = pane;
  const c = v.composer;
  keys(c, 'not that file');
  await enter(c, cx);
  const [answer] = pane.answers();
  assert.equal(answer.behavior, 'deny');
  assert.match(answer.message, /The user said:\nnot that file$/);
  assert.equal(c.text(), '');
});

test('15H2: a "/" line entered under a card still runs, and answers nothing', async () => {
  const pane = await waiting();
  const { v, cx } = pane;
  const c = v.composer;
  keys(c, '/help');
  await enter(c, cx);
  assert.equal(v.sheet?.what, 'help');
  assert.deepEqual(pane.answers(), []);
});

test('15H2: a "!" line with a file attached under a card runs nothing and answers nothing: it stays as typed, and a line says why', async () => {
  const pane = await waiting();
  const { v, cx, side, ask } = pane;
  const c = v.composer;
  c.reattach({ there: '/w/notes.txt' });
  keys(c, '!cat notes.txt');
  await enter(c, cx);
  assert.deepEqual(pane.answers(), []);
  assert.equal(ops(side, 'bash').length + ops(side, 'user').length, 0);
  assert.equal(c.text(), '!cat notes.txt');
  assert.equal(c.files.length, 1);
  assert.equal(v.session.state.asks[0]?.id, ask.id);
  assert.match(
    String(v.error),
    /^Not sent: a shell command with a file attached runs nothing/
  );
  // 15W1: the line stands for as long as it is so: the file taken off, it goes.
  c.detach(c.files[0].id, cx);
  v.changed(cx);
  assert.equal(v.error ?? null, null, 'the file is off: nothing to say');
});

for (const how of ['Esc in the box', 'a click on its "no"'])
  test(`15H2: the "no" of ${how} goes without the shell line in the box, which stays there`, async () => {
    const pane = await waiting();
    const { v, cx, side } = pane;
    const c = v.composer;
    keys(c, '!git status');
    if (how.startsWith('Esc')) {
      boxKey(v, cx, 'my_claude_escape')({}, cx);
      await cx.settle();
    } else await pane.click('deny');
    const [answer] = pane.answers();
    assert.equal(answer.behavior, 'deny');
    assert.doesNotMatch(answer.message, /git status|The user said/);
    assert.equal(c.text(), '!git status');
    assert.equal(c.bang, true);
    assert.equal(ops(side, 'bash').length, 0, 'nobody entered it');
  });

test('15H2: words in the box still go with the "no" of a click', async () => {
  const pane = await waiting();
  const c = pane.v.composer;
  keys(c, 'use the other branch');
  await pane.click('deny');
  assert.match(
    pane.answers()[0].message,
    /The user said:\nuse the other branch$/
  );
  assert.equal(c.text(), '');
});

// -- 15H3 --------------------------------------------------------------------------------------------

// A printable key as the pane hears it with no sheet open: going down it reaches the
// pane's root first (`rootKey` → `type`), and the field's own word of the change comes
// after that call.
const typedLive = ({ v, cx }, text) => {
  for (const ch of text) {
    given(v.render(cx), `${v.key}-root`, 'on_key_down')[0](
      { key: ch, key_char: ch, modifiers: {} },
      cx
    );
    v.composer.input.say('change', {});
  }
};

test('15H3: a key typed the way the pane hears it says that he typed, while an Enter counts as down', async t => {
  farSide();
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  cx.elapse(5000);
  typedLive(pane, 'one');
  assert.equal(c.text(), 'one', 'each key once');
  keys(c, '\n');
  c.input.say('submit', { shift: true });
  await cx.settle();
  assert.equal(v.asks.down?.key, 'enter');
  assert.equal(
    v.asks.down?.typed,
    undefined,
    'its own line break is no typing'
  );
  typedLive(pane, 't');
  assert.equal(v.asks.down?.typed, true);
  assert.equal(
    v.asks.down?.key,
    'enter',
    'and the key is not said to be up by it'
  );
});

test('15H3: a letter typed on a card goes to the box as his own key too', async () => {
  const pane = await askingPane();
  const { v, cx } = pane;
  pane.draw();
  cx.elapse(3000);
  v.asks.pressed('enter', true);
  v.asks.key({ key: 'n', key_char: 'n', modifiers: {} }, cx);
  assert.equal(v.composer.text(), 'n');
  assert.equal(v.asks.down?.typed, true);
});

// -- 15C2 --------------------------------------------------------------------------------------------

test('15C2: `insert` is the one door for a text at a place: at the start of a shell line the words stand before the "!", and the box is words', async t => {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  keys(c, '!ls');
  assert.equal(c.bang, true);
  c.insert({ start: 0, end: 0 }, 'see ');
  c.changed(cx);
  assert.equal(c.text(), 'see !ls');
  assert.equal(c.bang, false);
  assert.equal(c.mode, null);
  // In place of the "!" itself.
  c.setText('!ls', cx);
  c.insert({ start: 0, end: 1 }, 'run ');
  c.changed(cx);
  assert.equal(c.text(), 'run ls');
  assert.equal(c.bang, false);
  // Behind the mark it is the shell line's own.
  c.setText('!ls', cx);
  c.insert({ start: 3, end: 3 }, ' -l');
  c.changed(cx);
  assert.equal(c.text(), '!ls -l');
  assert.equal(c.bang, true);
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.deepEqual(
    far.asked.filter(a => a.op === 'bash').map(a => a.command),
    ['ls -l']
  );
});

// 15T10: the test under this one reads the source for `this.input.replace(` and for
// `this.insert(` in `put` and `land`: another spelling (the field under another name)
// is not seen by it. This one holds the same by what runs: whatever `put` and `land`
// write into the field, they write inside `insert`.
test('15C2, by what runs: every text `put` and `land` write into the field goes through `insert`, at the start of a shell line too', async t => {
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  keys(c, '!ls');
  let within = 0;
  const written = [];
  const insert = c.insert.bind(c);
  c.insert = (...args) => {
    within += 1;
    try {
      return insert(...args);
    } finally {
      within -= 1;
    }
  };
  const replace = c.input.replace.bind(c.input);
  c.input.replace = text => {
    written.push([text, within > 0]);
    return replace(text);
  };
  c.put({ start: 0, end: 0 }, 'see ', cx);
  assert.deepEqual([c.text(), c.bang], ['see !ls', false]);
  c.put({ start: 7, end: 7 }, ' -l', cx);
  assert.equal(c.text(), 'see !ls -l');
  c.setText('!ls', cx);
  assert.equal(c.bang, true);
  c.land('look: ', { start: 0, end: 0 }, cx);
  assert.deepEqual([c.text(), c.bang], ['look: !ls', false]);
  c.land(' -a', { start: 9, end: 9 }, cx);
  assert.equal(c.text(), 'look: !ls -a');
  assert.deepEqual(written, [
    ['see ', true],
    [' -l', true],
    ['look: ', true],
    [' -a', true],
  ]);
});

test('15C2: nothing else in the box writes a text into its field at a place: `put` and `land` go through `insert`', () => {
  const code = fs.readFileSync(
    new URL('../mod/composer.js', import.meta.url),
    'utf8'
  );
  // Each method of the file that calls the field's `replace`, by name.
  const writers = new Set();
  let method = null;
  for (const line of code.split('\n')) {
    const named = /^ {2}(?:async )?(\w+)\(.*\) \{$/.exec(line);
    if (named) method = named[1];
    // (15T10: the field under any spelling of its name here: `this.input.replace(`,
    // `this.input?.replace(`, `input.replace(` of a local name, `input['replace'](`.
    // Under a name of another kind it is not seen: the test above holds that by what
    // runs.)
    if (/\binput\s*(?:\?\.|\.)\s*replace\s*\(|\binput\s*\[\s*['"`]replace['"`]\s*\]/.test(line))
      writers.add(method);
  }
  // (At the cursor: `newline`, `pasted`, the Backspace of a shell line; `type` writes
  // into whichever field is in use, the box's or the prompt search's.)
  assert.deepEqual([...writers].sort(), ['backBang', 'insert', 'newline', 'pasted']);
  const body = name =>
    code.slice(
      code.indexOf(`\n  ${name}(`),
      code.indexOf('\n  }\n', code.indexOf(`\n  ${name}(`))
    );
  for (const name of ['put', 'land'])
    assert.match(body(name), /this\.insert\(/, name);
});

// -- 15T9: the box's lows -----------------------------------------------------------------------

// (c54, c55: 15W1's test above takes the file off. The line speaks of three things.)
for (const [what, goes] of [
  ['the card was answered', async pane => pane.click('allow')],
  ['the shell line was left for words', async ({ v, cx }) => v.composer.setText('cat notes.txt', cx)],
])
  test(`15T9: the line about a "!" line with a file under a card goes when ${what}, the file still attached`, async () => {
    const pane = await waiting();
    const { v, cx } = pane;
    const c = v.composer;
    c.reattach({ there: '/w/notes.txt' });
    keys(c, '!cat notes.txt');
    await enter(c, cx);
    assert.match(String(v.error), /^Not sent: a shell command with a file attached/);
    await goes(pane);
    await cx.settle();
    v.changed(cx);
    assert.equal(c.files.length, 1);
    assert.equal(v.error ?? null, null);
  });

// (c57: decided at 5b95800: dim. A click on it sends nothing either way.)
test('15T9: the send button is dim in a shell line with nothing typed, as in an empty box, and lit once a command stands there', async t => {
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  c.input.focus();
  // (Lit: the button answers the pointer, `hover`. The stand-in theme has no colours
  // to tell the two by.)
  const lit = () =>
    withId(v.render(cx), `${v.key}-send`).calls.some(([n]) => n === 'hover');
  assert.equal(lit(), false);
  keys(c, '!');
  assert.deepEqual([c.bang, c.text()], [true, '!']);
  assert.equal(lit(), false);
  keys(c, '   ');
  assert.equal(lit(), false, 'blanks behind the mark are no command');
  keys(c, 'ls');
  assert.equal(lit(), true);
});

// (c40, c42, c45, c46: 14S5's and 15S2's class. The file is data.)
test('15T9: of a kept file of messages on their way: an entry without a text, a file that is no object, a copy whose place or end is no whole number from 0 on are left out', async t => {
  farSide();
  const { v } = await realPane();
  t.after(() => v.session.close());
  const left = v.composer.leftUnsent(
    JSON.stringify([
      { uuid: 'a' },
      { text: 5 },
      null,
      'words',
      {
        text: 'one',
        files: [5, 'x', null, { path: 7 }, { path: '/w/a.txt' }, { there: '/w/b' }],
      },
      {
        text: 'two',
        copies: [
          { at: 0, end: 3 },
          { at: 1 },
          { at: 1, end: 2.5 },
          { at: -1, end: 2 },
          { at: 1, end: -2 },
          { at: '1', end: 2 },
          'x',
          null,
        ],
      },
    ])
  );
  assert.deepEqual(left, [
    {
      text: 'one',
      files: [{ path: '/w/a.txt' }, { there: '/w/b' }],
      pastes: undefined,
      copies: undefined,
    },
    { text: 'two', files: [], pastes: undefined, copies: [{ at: 0, end: 3 }] },
  ]);
});

// (e26: commands.js `refused`. With nothing in the box a scripted send has nothing that
// could answer the card: it says nothing, as with no card.)
test('15T9: a scripted send with an empty box under a card says nothing and answers nothing; with words in the box it says to answer the card first', async () => {
  const pane = await waiting();
  const { v, cx, side } = pane;
  await SCRIPTED.send(v, null, cx);
  await cx.settle();
  assert.equal(v.error ?? null, null);
  assert.deepEqual(pane.answers(), []);
  keys(v.composer, 'do the other thing');
  await SCRIPTED.send(v, null, cx);
  await cx.settle();
  assert.equal(v.error, 'Not sent: answer what Claude asks in the pane first');
  assert.deepEqual(pane.answers(), []);
  assert.equal(ops(side, 'user').length, 0);
});
