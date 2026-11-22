// tools/test.sh node test/pane12-sheetkeys.test.mjs
// 7C2: when the app gives the pane the keyboard with no press (the terminal beside it
// ended, its tab is shown again: `keyboardCame`), an open sheet got it with its first
// moment long over, and whether it takes the keyboard at all was not asked: the folder
// question had stood there for a minute, and an Enter 60 ms after the app named the pane
// was its "yes". A sheet that is handed the keyboard so begins its first moment again
// (as a card: asks.js `focus`); one that takes no keyboard gets none; and the first
// moment is asked in one place for every sheet (sheet.js `sheetKey`, `freshSheet`): no
// Enter and no digit picks anything in it.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { elsewhere, holdClock, logged, realPane, released } from './stubs/pane.mjs';
import { given } from './stubs/tree.mjs';

await import('../mod/main.js');
const { FRESH_MS } = await import('../mod/asks.js');
const { openSheet } = await import('../mod/sheet.js');
const { openChoice } = await import('../mod/sheets.js');
const { openRename } = await import('../mod/screens.js');

holdClock();

const MINE = 'pane-mine';
const says = pane => {
  globalThis.__focused = {
    space: 'sp',
    tab: 'tab-1',
    pane,
    terminal: pane ? null : 't5',
  };
};
// The pane knows its own name, and the keyboard is in the terminal beside it.
function beside(v, cx) {
  v.keyboard.paneId = MINE;
  globalThis.__panes = [{ pane: MINE, mod: 'my-claude', tab: 'tab-1' }];
  says(null);
  elsewhere();
  cx.elapse(1000); // (the clock looks: the app names another)
}
// The terminal ends: the app names the pane, the pane's clock sees it, and the keyboard
// is taken to where it belongs a moment later.
function handed(cx) {
  says(MINE);
  cx.elapse(1000);
  cx.elapse(60);
}
test.afterEach(() => {
  globalThis.__focused = undefined;
  globalThis.__panes = undefined;
});

// A key on the open sheet, as the kit hands it over: pressed anew each time (it was
// let go since: a key that only goes down again is the same key still held, asks.js
// `goesDown`).
const key = async (v, cx, name) => {
  released(v, name);
  given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0](
    { key: name, modifiers: {} },
    cx
  );
  await cx.settle();
};
const trusts = far => far.asked.filter(a => a.op === 'trust');

test('the folder question, open for a minute, is handed the keyboard by the app: an Enter on its way is no yes', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  v.composer.input.focus();
  logged(v, cx, 'b', { type: 'untrusted', cwd: '/w/clone' });
  assert.equal(v.sheet?.what, 'trust');
  assert.equal(
    v.keyboard.where(),
    'sheet',
    'it took the keyboard from the empty box'
  );
  cx.elapse(60000);
  beside(v, cx);
  handed(cx);
  assert.equal(v.keyboard.where(), 'sheet');
  await key(v, cx, 'enter');
  assert.deepEqual(trusts(far), [], 'the Enter was meant for the terminal');
  // Past its first moment the question is answered as ever.
  cx.elapse(FRESH_MS);
  await key(v, cx, 'enter');
  assert.equal(trusts(far).length, 1);
  v.session.close();
});

test('the question that opened while the keyboard was in a terminal took none, and gets none when the app names the pane', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  beside(v, cx);
  logged(v, cx, 'b', { type: 'untrusted', cwd: '/w/clone' });
  assert.equal(v.sheet?.what, 'trust');
  assert.equal(v.sheet.keyboard, false);
  cx.elapse(30000);
  handed(cx);
  assert.equal(
    v.keyboard.where(),
    'box',
    "the box has it: an Enter there is the box's"
  );
  assert.deepEqual(trusts(far), []);
  v.session.close();
});

test('the side question keeps no keyboard: handed to the pane, it is in the box, where a follow-up is typed', async () => {
  farSide();
  const { v, cx } = await realPane();
  v.composer.input.focus();
  openSheet(v, 'btw', { data: {} }, cx);
  assert.equal(v.keyboard.where(), 'box');
  beside(v, cx);
  handed(cx);
  assert.equal(v.keyboard.where(), 'box');
  v.session.close();
});

test('a list of choices that is handed the keyboard takes no pick in that moment', async () => {
  farSide();
  const { v, cx } = await realPane();
  const picked = [];
  openChoice(
    v,
    'Model',
    [
      { key: 'a', label: 'A' },
      { key: 'b', label: 'B' },
    ],
    row => picked.push(row.key),
    cx
  );
  cx.elapse(60000);
  beside(v, cx);
  handed(cx);
  assert.equal(v.keyboard.where(), 'sheet');
  await key(v, cx, 'enter');
  await key(v, cx, '2');
  assert.deepEqual(picked, []);
  cx.elapse(FRESH_MS);
  await key(v, cx, '2');
  assert.deepEqual(picked, ['b']);
  v.session.close();
});

// Every sheet that has a key which picks something: what the key would do, right after
// the sheet opened and once its first moment is over.
const PICKS = {
  'the folder question: Enter': async (v, cx) => {
    const done = [];
    v.acceptTrust = async () => void done.push('trust');
    openSheet(
      v,
      'trust',
      { path: '/w/x', directory: '/w/x', root: null, start: true },
      cx
    );
    return { done, press: () => key(v, cx, 'enter') };
  },
  'a list of choices: Enter': async (v, cx) => {
    const done = [];
    const rows = [
      { key: 'a', label: 'A' },
      { key: 'b', label: 'B' },
    ];
    openChoice(v, 'Model', rows, row => done.push(row.key), cx);
    return { done, press: () => key(v, cx, 'enter') };
  },
  'a list of choices: a digit': async (v, cx) => {
    const done = [];
    openChoice(
      v,
      'Model',
      [
        { key: 'a', label: 'A' },
        { key: 'b', label: 'B' },
      ],
      row => done.push(row.key),
      cx
    );
    return { done, press: () => key(v, cx, '2') };
  },
  'earlier conversations: Enter': async (v, cx) => {
    const done = [];
    v.resumeSession = async id => void done.push(id);
    openSheet(
      v,
      'resume',
      { data: null, sessions: [{ id: 's1', title: 'one', mtime: 1 }] },
      cx
    );
    return { done, press: () => key(v, cx, 'enter') };
  },
  'the messages to go back to: Enter': async (v, cx) => {
    const done = [];
    logged(v, cx, 'u', {
      type: 'user',
      uuid: 'u1',
      text: 'first',
      images: [],
      files: [],
    });
    v.openRewind = (_cx, row) => void done.push(row?.uuid);
    openSheet(v, 'rewind', { data: null }, cx);
    return { done, press: () => key(v, cx, 'enter') };
  },
  'what to go back to: a digit': async (v, cx) => {
    const done = [];
    v.doRewind = async what => void done.push(what);
    openSheet(
      v,
      'rewind',
      { data: null, uuid: 'u1', text: 'first', files: { canRewind: false } },
      cx
    );
    return { done, press: () => key(v, cx, '2') };
  },
};

for (const [name, make] of Object.entries(PICKS))
  test(`${name} picks nothing in the sheet's first moment, and picks after it`, async () => {
    farSide();
    const { v, cx } = await realPane();
    const { done, press } = await make(v, cx);
    await cx.settle();
    cx.elapse(FRESH_MS - 1);
    await press();
    assert.deepEqual(done, [], 'in the first moment');
    cx.elapse(1);
    await press();
    assert.equal(done.length, 1, 'after it');
    v.session.close();
  });

test("the name of the conversation: Enter in its field sends no name in the sheet's first moment", async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  openRename(v, cx);
  cx.elapse(40);
  const field = v.sheet.kept.input;
  assert.equal(field.focused, true);
  field.say('submit', {});
  await cx.settle();
  assert.equal(v.sheet?.what, 'rename', 'still open');
  assert.deepEqual(far.sent(), []);
  cx.elapse(FRESH_MS);
  released(v, 'enter');
  field.say('submit', {});
  await cx.settle();
  assert.equal(v.sheet, null);
  assert.deepEqual(far.sent(), ['user /rename']);
  v.session.close();
});
