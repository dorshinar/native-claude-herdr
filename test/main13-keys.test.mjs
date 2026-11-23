// tools/test.sh node test/main13-keys.test.mjs
// Pass 13: a key that picked a row of a sheet may still be down when the box has the
// keyboard (13H2); the scripted send waits for a paste under way before it asks what
// the box holds (13H4).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');
const { openSheet, sheetKey } = await import('../mod/sheet.js');
const { SCRIPTED } = await import('../mod/commands.js');

holdClock();

const FIRST = 400; // a held key's first repeat comes about this long after it went down
const NEXT = 33; // and the ones after it this far apart
// The kit's own Enter in the box: a line break, "change", "submit".
async function enter({ v, cx }) {
  const box = v.composer.input;
  box.replace('\n');
  box.say('change', {});
  box.say('submit', {});
  await cx.settle();
}
const sent = far => far.asked.filter(a => a.op === 'user' || a.op === 'bash').map(a => a.text ?? a.command);

test('13H2: Enter on a row of the earlier conversations, held: its repeats in the box send nothing of the draft', async t => {
  const far = farSide();
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  c.setText('half a thought, not meant to go yet', cx);
  v.render(cx);
  cx.elapse(1000);
  const sessions = [{ id: 'another-conversation', title: 'x', mtime: 1 }];
  openSheet(v, 'resume', { data: true, sessions }, cx);
  v.sheet.sessions = sessions;
  v.render(cx);
  cx.elapse(1000);
  sheetKey(v, { key: 'enter', modifiers: {} }, cx);
  await cx.settle();
  assert.equal(v.sheet ?? null, null, 'the list closed: the row was picked');
  cx.elapse(FIRST);
  for (let i = 0; i < 3; i += 1) {
    await enter(pane);
    cx.elapse(NEXT);
  }
  assert.deepEqual(sent(far), []);
  assert.equal(c.text(), 'half a thought, not meant to go yet');
});

test('13H4: the scripted send while a paste is under way waits for it, and sends no shell line the paste brought', async t => {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  c.input.focus();
  let land;
  c.pasting = new Promise(resolve => (land = resolve)).then(() => {
    c.input.replace('!touch /tmp/ran-by-send');
    c.changed(cx);
    c.pasting = null;
  });
  const going = SCRIPTED.send(v, null, cx);
  await cx.settle();
  land();
  await going;
  await cx.settle();
  assert.deepEqual(sent(far), []);
  // (18R2: the send is for the box as its turn found it, with the paste: a box that
  // became a shell line meanwhile is not that box, as for an Enter that waited. 17R1's
  // line; before, the box was read anew and refused as a shell line.)
  assert.equal(v.error, 'Not sent: the paste was still being read. Look at the box, then press Enter again.');
  assert.equal(c.text(), '!touch /tmp/ran-by-send');
});

// 13C1, 13C2 and what `goesDown` closed besides (asks.js): every place that acts on a
// key going down asks whether it is a new press and says that it is down, in one act.
const { keysOn } = await import('../mod/commands.js');
const { askingPane } = await import('./stubs/pane.mjs');
const { given } = await import('./stubs/tree.mjs');
const ctrlEnter = (v, cx) => keysOn('box', 'linux').find(k => k.keystroke === 'ctrl-enter').run(v, cx);
const went = far => far.asked.filter(a => a.op === 'user' || a.op === 'bash').map(a => `${a.op}: ${a.text ?? a.command}`);

test('13C1: Ctrl+Enter held in the search of earlier prompts picks one, and its repeats send nothing', async t => {
  const far = farSide({ ops: { user: { ok: true }, bash: { ok: true } } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  c.prompts = ['!rm -rf build', 'earlier words'];
  c.input.focus();
  v.render(cx);
  cx.elapse(1000);
  c.openSearch(cx);
  await cx.settle();
  cx.elapse(50);
  await cx.settle();
  v.render(cx);
  cx.elapse(1000);
  ctrlEnter(v, cx);
  await cx.settle();
  assert.equal(Boolean(c.search), false, 'the pick is in the box');
  assert.notEqual(c.text(), '');
  cx.elapse(FIRST);
  for (let i = 0; i < 3; i += 1) {
    ctrlEnter(v, cx);
    await cx.settle();
    cx.elapse(NEXT);
  }
  assert.deepEqual(went(far), []);
});

test('13C2: Enter held in the rename field sends the name, and its repeats in the box send nothing of the draft', async t => {
  const far = farSide();
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  c.setText('half a thought, not meant to go yet', cx);
  v.render(cx);
  cx.elapse(1000);
  SCRIPTED.sheet(v, 'rename', cx);
  await cx.settle();
  v.render(cx);
  cx.elapse(1000);
  const field = v.sheet.kept.input;
  field.set_value('a name');
  field.say('submit', {});
  await cx.settle();
  cx.elapse(FIRST);
  for (let i = 0; i < 3; i += 1) {
    await enter(pane);
    cx.elapse(NEXT);
  }
  assert.deepEqual(went(far), ['user: /rename a name']);
  assert.equal(c.text(), 'half a thought, not meant to go yet');
});

test("an Enter that went down in a card's first moment and is still held answers nothing when the moment is over (where the kit calls no key held)", async t => {
  farSide();
  const pane = await askingPane({ fixture: 'permission.jsonl', until: 86, request: {} });
  const { v, cx } = pane;
  t.after(() => v.session.close());
  v.composer.input.focus();
  const key = async () => {
    given(pane.draw(), `${v.key}-asks`, 'on_key_down')[0]({ key: 'enter', modifiers: {}, is_held: false }, cx);
    await cx.settle();
  };
  cx.elapse(100);
  await key();
  assert.deepEqual(pane.answers(), [], 'in the first moment');
  cx.elapse(FIRST);
  for (let i = 0; i < 20; i += 1) {
    await key();
    cx.elapse(NEXT);
  }
  assert.deepEqual(pane.answers(), [], 'held for a second: its repeats are no answer');
  assert.equal(pane.open(), true);
});

// 13T4. The same of a sheet: the key is said to be down before the first moment is
// asked about (asked the other way round, nobody knew it for held once the moment
// was over, and its next repeat picked).
test("13T4: an Enter that went down in the first moment of the earlier conversations' list and is still held picks no row when the moment is over", async t => {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  v.composer.input.focus();
  v.render(cx);
  cx.elapse(1000);
  const sessions = [{ id: 'another-conversation', title: 'x', mtime: 1 }];
  openSheet(v, 'resume', { data: true, sessions }, cx);
  v.sheet.sessions = sessions;
  v.render(cx);
  const key = async () => {
    sheetKey(v, { key: 'enter', modifiers: {}, is_held: false }, cx);
    await cx.settle();
  };
  const before = far.asked.length;
  cx.elapse(100);
  await key();
  assert.equal(v.sheet?.what, 'resume', 'in the first moment');
  cx.elapse(FIRST);
  for (let i = 0; i < 20; i += 1) {
    await key();
    cx.elapse(NEXT);
  }
  assert.equal(v.sheet?.what, 'resume', 'held for a second: its repeats pick nothing');
  assert.deepEqual(far.asked.slice(before), []);
});

test("13T4: an Enter that went down in the rename field's first moment and is still held sends no name when the moment is over", async t => {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  v.composer.input.focus();
  v.render(cx);
  cx.elapse(1000);
  SCRIPTED.sheet(v, 'rename', cx);
  await cx.settle();
  v.render(cx);
  cx.elapse(100);
  const field = v.sheet.kept.input;
  field.set_value('a name');
  const key = async () => {
    field.say('submit', {});
    await cx.settle();
  };
  await key();
  assert.equal(v.sheet?.what, 'rename', 'in the first moment');
  cx.elapse(FIRST);
  for (let i = 0; i < 20; i += 1) {
    await key();
    cx.elapse(NEXT);
  }
  assert.equal(v.sheet?.what, 'rename', 'held for a second: its repeats send nothing');
  assert.deepEqual(went(far), []);
});

// 13T6. Ctrl+Enter is said as a key that only may be down (the kit says nothing of it
// let go where the keyboard went elsewhere meanwhile), and with its chord: said as
// surely down, the next one was its repeat for good; said with no chord, so was the
// plain Enter behind it, for as long as a held key may wait before it repeats.
test('13T6: Ctrl+Enter, and Ctrl+Enter again three seconds later with no word that the first was let go: both send', async t => {
  const far = farSide({ ops: { user: { ok: true } } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  c.setText('first', cx);
  ctrlEnter(v, cx);
  await cx.settle();
  assert.deepEqual(went(far), ['user: first']);
  cx.elapse(3000);
  c.setText('second', cx);
  ctrlEnter(v, cx);
  await cx.settle();
  assert.deepEqual(went(far), ['user: first', 'user: second']);
});

test('13T6: Ctrl+Enter, then a plain Enter 300 ms later with no word that the first was let go: both send', async t => {
  const far = farSide({ ops: { user: { ok: true } } });
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  c.setText('first', cx);
  ctrlEnter(v, cx);
  await cx.settle();
  cx.elapse(300);
  c.setText('second', cx);
  await enter(pane);
  assert.deepEqual(went(far), ['user: first', 'user: second']);
  assert.equal(c.text(), '');
});
