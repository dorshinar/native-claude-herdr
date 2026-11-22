// The question about a folder nobody trusted yet ("Trust and start" lets Claude Code read
// and run what the folder holds). It opens by itself, so it is answered only by a key
// meant for it: it takes the keyboard as a card does, takes no Enter in its first moment,
// and is there again when it was closed without an answer. On a real pane; only keys,
// clicks and what goes to the daemon.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { elsewhere, holdClock, letGo, realPane } from './stubs/pane.mjs';
import { click, given, texts } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');

holdClock();

const FOLDER = '/w/clone';
const logged = (v, cx, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k: 'b', d });
  v.changed(cx);
};

// A pane whose daemon just said the folder waits for a word. `box`: what is typed in the
// box at that moment; `focus`: whether the box has the keyboard.
async function waiting({ box = '', focus = true, prepare, ...far } = {}) {
  const side = farSide(far);
  const { v, cx } = await realPane();
  if (focus) v.composer.input.focus();
  else elsewhere();
  v.composer.input.text = box;
  await prepare?.(v, cx);
  logged(v, cx, { type: 'untrusted', cwd: FOLDER });
  const pane = {
    v,
    cx,
    far: side,
    shown: () => v.sheet?.what === 'trust',
    hasKeyboard: () => v.keyboard.where() === 'sheet',
    said: () => texts(v.render(cx)),
    // A key on the question itself.
    async key(key) {
      const e = { key, key_char: key.length === 1 ? key : undefined, modifiers: {} };
      given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0](e, cx);
      await cx.settle();
      letGo(v, cx, key);
    },
    // Enter in the box, pressed and let go (the pane hears a key let go wherever the
    // keyboard is; one that stays down: cardkeys.test.mjs).
    async send(text) {
      if (text !== undefined) v.composer.input.text = text;
      await v.composer.submit(cx, { person: true });
      await cx.settle();
      given(v.render(cx), `${v.key}-root`, 'on_key_up')[0]({ key: 'enter', modifiers: {} }, cx);
    },
    trusted: () => side.asked.filter(a => a.op === 'trust').map(a => a.cwd),
  };
  return pane;
}

test('the question opens by itself, and takes the keyboard only from the empty box of its own pane', async () => {
  const empty = await waiting();
  assert.equal(empty.shown(), true);
  assert.equal(empty.hasKeyboard(), true);
  assert.ok(empty.said().includes('Trust and start  ⏎'));
  // Someone typing keeps the keyboard, and so does someone in a terminal or another pane,
  // in the find bar, in the prompt search: the question is shown and waits.
  const finding = (v, cx) => v.command('find', cx);
  const searching = (v, cx) => v.composer.openSearch(cx);
  for (const [why, options] of [
    ['typing', { box: 'fix the te' }],
    ['elsewhere', { focus: false }],
    ['finding', { prepare: finding }],
    ['searching', { prepare: searching }],
  ]) {
    const pane = await waiting(options);
    assert.equal(pane.shown(), true, why);
    assert.equal(pane.hasKeyboard(), false, why);
    // Its button does not promise a key it would not get.
    assert.ok(pane.said().includes('Trust and start'), why);
    assert.equal(pane.said().includes('Trust and start  ⏎'), false, why);
  }
});

test('it takes no Enter in its first 600 ms; Esc is always taken', async () => {
  const pane = await waiting();
  pane.cx.elapse(599);
  await pane.key('enter');
  assert.deepEqual(pane.trusted(), []);
  assert.equal(pane.shown(), true);
  pane.cx.elapse(1);
  await pane.key('enter');
  assert.deepEqual(pane.trusted(), [FOLDER]);
  assert.equal(pane.shown(), false);

  const no = await waiting();
  await pane.cx.settle();
  await no.key('escape');
  assert.equal(no.shown(), false);
  assert.deepEqual(no.far.sent(), []);
});

test('the Enter that ends a message being typed is not the answer', async () => {
  // Typing when it opened: the question waits beside the words.
  const pane = await waiting({ box: 'fix the te' });
  await pane.send('fix the tests');
  // The message is not sent (the daemon takes none yet) and not lost; the question has
  // the keyboard now, and still takes no Enter at once.
  assert.deepEqual(pane.far.sent(), []);
  assert.equal(pane.v.composer.text(), 'fix the tests');
  assert.equal(pane.shown(), true);
  assert.equal(pane.hasKeyboard(), true);
  await pane.key('enter');
  assert.deepEqual(pane.trusted(), []);
  pane.cx.elapse(600);
  await pane.key('enter');
  assert.deepEqual(pane.trusted(), [FOLDER]);
  assert.equal(pane.v.composer.text(), 'fix the tests');

  // In the empty box when it opened, typing without looking: the words go to the box, as
  // from a card, and their Enter is the box's.
  const blind = await waiting();
  blind.cx.elapse(2000);
  for (const key of 'go') await blind.key(key);
  assert.equal(blind.v.composer.text(), 'go');
  assert.equal(blind.v.composer.input.focused, true);
  await blind.send();
  assert.deepEqual(blind.far.sent(), []);
  assert.equal(blind.shown(), true);
});

test('closed without an answer, it is there again at the next message', async () => {
  const closings = {
    Esc: pane => pane.key('escape'),
    Cancel: pane => click(pane.v.render(pane.cx), `${pane.v.key}-trust-no`, pane.cx),
    'a click beside it': pane =>
      given(pane.v.render(pane.cx), `${pane.v.key}-veil`, 'on_mouse_down')[1]({}, pane.cx),
    'another sheet': pane => pane.v.runLocal('help', '', pane.cx),
  };
  for (const [how, close] of Object.entries(closings)) {
    const pane = await waiting();
    await close(pane);
    assert.equal(pane.shown(), false, how);
    await pane.send('hello');
    assert.equal(pane.shown(), true, how);
    assert.equal(pane.hasKeyboard(), true, how);
    // Nothing went to the daemon, which would have refused it, and the words are kept.
    assert.deepEqual(pane.far.sent(), [], how);
    assert.equal(pane.v.composer.text(), 'hello', how);
  }
  // The pane's own commands need no trusted folder: they run.
  const pane = await waiting();
  await pane.key('escape');
  await pane.send('/help');
  assert.equal(pane.v.sheet?.what, 'help');
});

test('a "trust" that did not reach the daemon puts the question back', async () => {
  const pane = await waiting({ ops: { trust: { ok: false, error: 'the socket closed' } } });
  pane.cx.elapse(1000);
  await pane.key('enter');
  assert.deepEqual(pane.trusted(), [FOLDER]);
  assert.equal(pane.shown(), true);
  assert.equal(pane.v.error, 'Not started: the socket closed');
});

test('a folder inside a repository: the question names the repository, and the yes is for it', async () => {
  const pane = await waiting();
  assert.equal(pane.said().some(line => line.includes('whole repository')), false);
  // The daemon names the repository in a later word (the folder was moved under one).
  logged(pane.v, pane.cx, { type: 'spawn', cwd: FOLDER });
  logged(pane.v, pane.cx, { type: 'untrusted', cwd: FOLDER, root: '/w' });
  assert.ok(pane.said().includes('Trusting it trusts the whole repository at /w.'));
  pane.cx.elapse(1000);
  await pane.key('enter');
  assert.deepEqual(pane.trusted(), ['/w']);

  // Refused: the question that comes back says the same, and asks for the same.
  const again = await waiting({ ops: { trust: { ok: false, error: 'the socket closed' } } });
  logged(again.v, again.cx, { type: 'spawn', cwd: FOLDER });
  logged(again.v, again.cx, { type: 'untrusted', cwd: FOLDER, root: '/w' });
  again.cx.elapse(1000);
  await again.key('enter');
  assert.equal(again.shown(), true);
  assert.ok(again.said().includes('Trusting it trusts the whole repository at /w.'));
  again.cx.elapse(1000);
  await again.key('enter');
  assert.deepEqual(again.trusted(), ['/w', '/w']);
});

test('a message sent by a command opens the question without handing it the keyboard', async () => {
  // The pane is alone in its tab and the person types in a terminal beside it.
  const pane = await waiting({ focus: false });
  await pane.key('escape');
  elsewhere(); // (closed, the keyboard would be in the box: they went on in the terminal)
  pane.v.composer.input.text = 'hello';
  await pane.v.command('send', pane.cx);
  await pane.cx.settle();
  assert.equal(pane.shown(), true);
  assert.equal(pane.hasKeyboard(), false);
  assert.deepEqual(pane.far.sent(), []);
});

test('once Claude Code starts the question goes, and a later one is asked by itself again', async () => {
  const pane = await waiting({ box: 'typing' });
  // Trusted from somewhere else (another pane of this conversation).
  logged(pane.v, pane.cx, { type: 'spawn', cwd: FOLDER });
  assert.equal(pane.shown(), false);
  logged(pane.v, pane.cx, { type: 'untrusted', cwd: FOLDER });
  assert.equal(pane.shown(), true);
});

test('the question of a move (/cd) is the person\'s own: it has the keyboard, and the same first moment', async () => {
  const far = farSide({
    ops: {
      cd: cmd =>
        cmd.trusted
          ? { ok: true, result: { status: 'ok' } }
          : { ok: true, result: { status: 'needs_trust', directory: '/x', trust_root: '/x' } },
    },
  });
  const { v, cx } = await realPane();
  v.composer.input.focus();
  v.composer.input.text = '/cd /x';
  await v.composer.submit(cx);
  await cx.settle();
  // (The Enter of the command is let go.)
  given(v.render(cx), `${v.key}-root`, 'on_key_up')[0]({ key: 'enter', modifiers: {} }, cx);
  assert.equal(v.sheet?.what, 'trust');
  assert.equal(v.keyboard.where(), 'sheet');
  const enter = async () => {
    given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0]({ key: 'enter', modifiers: {} }, cx);
    await cx.settle();
  };
  const moves = () => far.asked.filter(a => a.op === 'cd').map(a => a.trusted);
  await enter();
  assert.deepEqual(moves(), [null]);
  cx.elapse(600);
  await enter();
  assert.deepEqual(moves(), [null, '/x']);
});
