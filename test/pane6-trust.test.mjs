// tools/test.sh node
// The folder question and the keyboard. It takes the keyboard for the person's own press
// only (his Enter in the box, his click on the send button): never for a message a
// command sent, wherever the keyboard is then. And what comes after a wait (the answer to
// /cd, a "trust" that did not get there) takes the keyboard only while it is still in
// this pane: the person may be in a terminal by then.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { elsewhere, holdClock, keyboardAt, realPane } from './stubs/pane.mjs';
import { given, texts } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');

holdClock();

const FOLDER = '/w/clone';
const flush = () => new Promise(resolve => setImmediate(resolve));
const logged = (v, cx, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k: 'b', d });
  v.changed(cx);
};
const keyUp = (v, cx, key) =>
  given(v.render(cx), `${v.key}-root`, 'on_key_up')[0](
    { key, modifiers: {} },
    cx
  );
const sheetEnter = async (v, cx) => {
  given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0](
    { key: 'enter', modifiers: {} },
    cx
  );
  await cx.settle();
};

// A pane whose folder waits for a word, the person typing in its box.
async function typing(far = {}) {
  const side = farSide(far);
  const { v, cx } = await realPane();
  v.composer.input.focus();
  v.composer.input.text = 'fix the te';
  logged(v, cx, { type: 'untrusted', cwd: FOLDER });
  return {
    v,
    cx,
    far: side,
    trusted: () => side.asked.filter(a => a.op === 'trust').map(a => a.cwd),
  };
}

test("a message sent by a command never hands the folder question the keyboard, though the keyboard is in this pane's box", async () => {
  const { v, cx, trusted } = await typing();
  // (Someone typing keeps the keyboard when the question opens by itself.)
  assert.equal(v.sheet?.what, 'trust');
  assert.equal(v.keyboard.where(), 'box');
  cx.elapse(5000);
  for (const command of ['send', 'sendnow']) {
    await v.command(command, cx);
    await cx.settle();
    assert.equal(v.sheet?.what, 'trust', command);
    assert.equal(
      v.keyboard.where(),
      'box',
      `${command}: the keyboard stays where he types`
    );
    assert.equal(keyboardAt(), v.composer.input, command);
    // Its button promises no Enter it would not get.
    assert.equal(
      texts(v.render(cx)).includes('Trust and start  ⏎'),
      false,
      command
    );
    assert.equal(v.composer.text(), 'fix the te', 'the words are kept');
  }
  // His Enter a moment later is the box's: it trusts nothing.
  cx.elapse(700);
  v.composer.input.text = 'fix the tests';
  v.composer.input.say('submit', {});
  await cx.settle();
  assert.deepEqual(trusted(), []);
  // That one was his own: the question has the keyboard now, and takes no Enter at once.
  assert.equal(v.keyboard.where(), 'sheet');
  keyUp(v, cx, 'enter');
  await sheetEnter(v, cx);
  assert.deepEqual(trusted(), []);
  cx.elapse(600);
  await sheetEnter(v, cx);
  assert.deepEqual(trusted(), [FOLDER]);
});

test("a command's message does not start the first moment of a question that has the keyboard again, nor move the keyboard to it", async () => {
  const side = farSide();
  const { v, cx } = await realPane();
  v.composer.input.focus();
  logged(v, cx, { type: 'untrusted', cwd: FOLDER });
  assert.equal(v.keyboard.where(), 'sheet');
  const shownAt = v.sheet.shownAt;
  cx.elapse(5000);
  // He clicked into the box and typed; a command sends it.
  v.composer.input.focus();
  v.composer.input.text = 'hello';
  await v.command('send', cx);
  await cx.settle();
  assert.equal(v.sheet.shownAt, shownAt);
  assert.equal(keyboardAt(), v.composer.input);
  assert.deepEqual(side.sent(), []);
});

test('the send button is his press: the question takes the keyboard for it', async () => {
  const { v, cx } = await typing();
  await v.composer.submit(cx, { person: true });
  await cx.settle();
  assert.equal(v.keyboard.where(), 'sheet');
});

test('/cd answered while the person is in a terminal: neither the box nor the folder question pulls the keyboard back', async () => {
  for (const [how, result, sheet] of [
    ['moved', { status: 'ok' }, null],
    [
      'asks first',
      { status: 'needs_trust', directory: '/x', trust_root: '/x' },
      'trust',
    ],
  ]) {
    let answer;
    farSide({ ops: { cd: () => new Promise(resolve => (answer = resolve)) } });
    const { v, cx } = await realPane();
    v.composer.input.focus();
    v.composer.input.text = '/cd /x';
    v.composer.input.say('submit', {});
    for (let i = 0; i < 5 && !answer; i += 1) await flush();
    assert.ok(answer, 'the daemon was asked');
    assert.equal(v.keyboard.where(), 'box', 'while the answer is on its way');
    elsewhere();
    answer({ ok: true, result });
    await cx.settle();
    assert.equal(v.sheet?.what ?? null, sheet, how);
    assert.equal(keyboardAt(), null, how);
    assert.equal(v.keyboard.where(), null, how);
    if (sheet)
      assert.equal(texts(v.render(cx)).includes('Trust and move  ⏎'), false);
  }
});

test('/cd answered while he is still in the pane: the box keeps the keyboard, the folder question takes it', async () => {
  for (const [result, where] of [
    [{ status: 'ok' }, 'box'],
    [{ status: 'needs_trust', directory: '/x', trust_root: '/x' }, 'sheet'],
  ]) {
    farSide({ ops: { cd: { ok: true, result } } });
    const { v, cx } = await realPane();
    v.composer.input.focus();
    v.composer.input.text = '/cd /x';
    v.composer.input.say('submit', {});
    await cx.settle();
    assert.equal(v.keyboard.where(), where);
  }
});

test('a "trust" that did not reach the daemon puts the question back, with the keyboard only while it is still in this pane', async () => {
  for (const away of [false, true]) {
    let answer;
    const side = farSide({
      ops: { trust: () => new Promise(resolve => (answer = resolve)) },
    });
    const { v, cx } = await realPane();
    v.composer.input.focus();
    logged(v, cx, { type: 'untrusted', cwd: FOLDER });
    cx.elapse(1000);
    given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0](
      { key: 'enter', modifiers: {} },
      cx
    );
    for (let i = 0; i < 5 && !answer; i += 1) await flush();
    assert.ok(answer);
    assert.equal(v.sheet, null);
    if (away) elsewhere();
    answer({ ok: false, error: 'the socket closed' });
    await cx.settle();
    assert.equal(v.sheet?.what, 'trust');
    assert.equal(v.error, 'Not started: the socket closed');
    assert.equal(v.keyboard.where(), away ? null : 'sheet', `away: ${away}`);
    assert.equal(side.asked.filter(a => a.op === 'trust').length, 1);
  }
});

test('the folder question closed with Esc stays closed when the log goes on: the next line neither opens it again nor takes the keyboard', async () => {
  const side = farSide();
  const { v, cx } = await realPane();
  v.composer.input.focus();
  logged(v, cx, { type: 'untrusted', cwd: FOLDER });
  assert.equal(v.sheet?.what, 'trust');
  assert.equal(v.keyboard.where(), 'sheet');
  cx.elapse(1000);
  given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0](
    { key: 'escape', modifiers: {} },
    cx
  );
  await cx.settle();
  assert.equal(v.sheet, null);
  assert.equal(v.keyboard.where(), 'box');
  // Any line of the log (here the branch's name) while the folder still waits.
  logged(v, cx, { type: 'branch', name: 'main' });
  await cx.settle();
  assert.equal(v.session.state.run.untrusted, FOLDER, 'the folder still waits');
  assert.equal(v.sheet, null, 'asked by itself once, not at every line');
  assert.equal(v.keyboard.where(), 'box');
  assert.equal(keyboardAt(), v.composer.input);
  assert.deepEqual(side.asked.map(a => a.op).filter(op => op === 'trust'), []);
  // The daemon naming another folder is a new question; so is the same folder named
  // again after it was trusted.
  logged(v, cx, { type: 'untrusted', cwd: '/w/other' });
  assert.equal(v.sheet?.directory, '/w/other');
  logged(v, cx, { type: 'spawn', cwd: '/w/other' });
  assert.equal(v.sheet, null, 'answered elsewhere');
  logged(v, cx, { type: 'untrusted', cwd: '/w/other' });
  assert.equal(v.sheet?.directory, '/w/other');
});

// (The minor rows F11 and F14 of mutations-pass5.tsv.)
test('a "trust" that did not reach the daemon puts no question back when the folder waits no more: it was answered elsewhere meanwhile', async () => {
  let answer;
  farSide({
    ops: { trust: () => new Promise(resolve => (answer = resolve)) },
  });
  const { v, cx } = await realPane();
  v.composer.input.focus();
  logged(v, cx, { type: 'untrusted', cwd: FOLDER });
  cx.elapse(1000);
  given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0](
    { key: 'enter', modifiers: {} },
    cx
  );
  for (let i = 0; i < 5 && !answer; i += 1) await flush();
  assert.ok(answer);
  assert.equal(v.sheet, null);
  // Another pane of the conversation said yes: Claude Code starts.
  logged(v, cx, { type: 'spawn', cwd: FOLDER });
  answer({ ok: false, error: 'the socket closed' });
  await cx.settle();
  assert.equal(v.sheet, null);
  assert.equal(v.error, 'Not started: the socket closed');
});

test('the same folder named with another repository around it is a new question: its yes is for the repository named last', async () => {
  const side = farSide();
  const { v, cx } = await realPane();
  v.composer.input.focus();
  logged(v, cx, { type: 'untrusted', cwd: FOLDER, root: '/w' });
  assert.deepEqual([v.sheet?.directory, v.sheet?.root], [FOLDER, '/w']);
  // (Not asked again by itself for the same folder: the question open is the old one.)
  logged(v, cx, { type: 'untrusted', cwd: FOLDER, root: '/w/clone/..' });
  assert.equal(v.sheet?.root, '/w');
  // His next message brings the question as it stands now.
  v.composer.input.focus();
  v.composer.input.text = 'go on';
  v.composer.input.say('submit', {});
  await cx.settle();
  assert.deepEqual([v.sheet?.directory, v.sheet?.root], [FOLDER, '/w/clone/..']);
  keyUp(v, cx, 'enter');
  cx.elapse(1000);
  await sheetEnter(v, cx);
  assert.deepEqual(
    side.asked.filter(a => a.op === 'trust').map(a => a.cwd),
    ['/w/clone/..']
  );
});
