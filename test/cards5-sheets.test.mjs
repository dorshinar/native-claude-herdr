// tools/test.sh node
// Where the keyboard is left when something closes or is answered: a sheet that is
// dropped while it has the keyboard gives it to the box (it stayed on a sheet that was
// drawn no more, and no key reached the pane); the name in /rename takes no Enter that
// is still down; Ctrl+Enter in the prompt search is the search's Enter; the file that is
// shown is a field of the pane; and an answer that arrives while the person is elsewhere
// brings the keyboard back to nothing.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  askingPane,
  elsewhere,
  holdClock,
  keyboardAt,
  realPane,
} from './stubs/pane.mjs';
import { BRIDGE } from './stubs/sheet-data.mjs';
import { elements, given } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');
const { keysOn } = await import('../mod/commands.js');
const { sheetKey } = await import('../mod/sheet.js');

holdClock();

const keyUp = ({ v, cx }, key) =>
  given(v.render(cx), `${v.key}-root`, 'on_key_up')[0](
    { key, modifiers: {} },
    cx
  );
const flush = () => new Promise(resolve => setImmediate(resolve));

// -- a sheet dropped while it has the keyboard ---------------------------------------------------------

test('"Trust and move" by Enter, and the move refused: the keyboard is in the box, not on a question that is gone', async () => {
  farSide({
    ops: {
      cd: cmd =>
        cmd.trusted
          ? {
              ok: true,
              result: { status: 'error', message: 'No such folder: /x' },
            }
          : {
              ok: true,
              result: {
                status: 'needs_trust',
                directory: '/x',
                trust_root: '/x',
              },
            },
    },
  });
  const pane = await realPane();
  const { v, cx } = pane;
  v.composer.input.focus();
  v.composer.input.text = '/cd /x';
  await v.composer.submit(cx);
  await cx.settle();
  keyUp(pane, 'enter');
  assert.equal(v.sheet?.what, 'trust');
  assert.equal(v.keyboard.where(), 'sheet');
  cx.elapse(700);
  given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0](
    { key: 'enter', modifiers: {} },
    cx
  );
  await cx.settle();
  assert.equal(v.sheet, null);
  assert.equal(v.error, 'No such folder: /x');
  assert.equal(v.keyboard.where(), 'box');
  assert.equal(keyboardAt(), v.composer.input);
});

test('a conversation picked by Enter in /resume: the keyboard is in the box while the daemon is asked, not on the list that is gone', async () => {
  let answer;
  farSide({
    bridge: { sessions: BRIDGE.sessions },
    ops: {
      restart: () =>
        new Promise(resolve => {
          answer = resolve;
        }),
    },
  });
  const pane = await realPane();
  const { v, cx } = pane;
  v.composer.input.focus();
  await v.runLocal('resume', '', cx);
  await cx.settle();
  assert.equal(v.sheet?.what, 'resume');
  assert.equal(v.keyboard.where(), 'sheet');
  cx.elapse(700);
  sheetKey(v, { key: 'enter', modifiers: {} }, cx);
  for (let i = 0; i < 5 && !answer; i += 1) await flush();
  assert.ok(answer, 'the daemon was asked for that conversation');
  assert.equal(v.sheet, null);
  assert.equal(v.keyboard.where(), 'box', 'while the answer is on its way');
  // What is typed meanwhile is the next message.
  given(v.render(cx), `${v.key}-root`, 'on_key_down')[0](
    { key: 'h', key_char: 'h', modifiers: {} },
    cx
  );
  assert.equal(v.composer.text(), 'h');
  // Off to a terminal before the answer comes: the keyboard is not pulled back.
  elsewhere();
  answer({ ok: true });
  await cx.settle();
  assert.equal(keyboardAt(), null);
});

// -- the name in /rename --------------------------------------------------------------------------------

test('the Enter of /rename, still down, renames nothing: the name is sent by an Enter pressed for it', async () => {
  const far = farSide();
  const pane = await realPane();
  const { v, cx } = pane;
  v.session.state.session.title = 'old name';
  v.composer.input.focus();
  v.composer.input.text = '/rename';
  // The box's own word of its Enter going down.
  v.composer.input.say('submit', {});
  await cx.settle();
  cx.elapse(40);
  const name = v.sheet.kept.input;
  assert.equal(keyboardAt(), name);
  // The key repeats into the field that took the keyboard.
  cx.elapse(400);
  for (let i = 0; i < 5; i += 1) {
    name.say('submit', {});
    cx.elapse(47);
  }
  await cx.settle();
  assert.deepEqual(far.sent(), []);
  assert.equal(v.sheet?.what, 'rename', 'the field still waits for a name');
  // Let go; a name typed; Enter.
  keyUp(pane, 'enter');
  cx.elapse(300);
  name.set_value('new name');
  name.say('submit', {});
  await cx.settle();
  assert.deepEqual(far.sent(), ['user /rename new name']);
  assert.equal(v.sheet, null);
});

// -- Ctrl+Enter in the prompt search ----------------------------------------------------------------------

const logged = (v, cx, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed(cx);
};
const lifecycle = (uuid, state) => ({
  type: 'command_lifecycle',
  command_uuid: uuid,
  state,
});

// A pane whose Claude works on "t1", with "t2" typed behind it, and earlier prompts to
// look through.
async function working() {
  const far = farSide({
    control: { interrupt: { still_queued: [], send_now: 'delivering' } },
    bridge: { prompts: { prompts: ['fix the login bug', 'add the tests'] } },
  });
  const pane = await realPane();
  const { v, cx } = pane;
  logged(v, cx, 'u', { type: 'user', uuid: 't1', text: 'run the long one' });
  logged(v, cx, 'c', lifecycle('t1', 'started'));
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    model: 'm',
    capabilities: [
      'interrupt_receipt_v1',
      'interrupt_cancel_queued_v1',
      'interrupt_send_now_v1',
    ],
  });
  logged(v, cx, 'u', { type: 'user', uuid: 't2', text: 'say t2' });
  logged(v, cx, 'c', lifecycle('t2', 'queued'));
  v.composer.input.focus();
  return { ...pane, far };
}
const sendNow = pane =>
  keysOn('box', 'linux')
    .find(k => k.keystroke === 'ctrl-enter')
    .run(pane.v, pane.cx);
const interrupts = far => far.asked.filter(a => a.op === 'interrupt').length;

test('Ctrl+Enter while the prompt search is open picks the prompt, as Enter does: the draft under it and what waits are not sent now', async () => {
  // (What the key does over an empty box: the waiting message is asked for.)
  const plain = await working();
  sendNow(plain);
  await plain.cx.settle();
  assert.equal(interrupts(plain.far), 1);

  for (const draft of ['', 'half a thought']) {
    const pane = await working();
    const { v, cx, far } = pane;
    v.composer.input.set_value(draft);
    v.composer.openSearch(cx);
    await cx.settle();
    assert.ok(v.composer.search);
    sendNow(pane);
    await cx.settle();
    assert.equal(interrupts(far), 0, `"${draft}": nothing is asked for now`);
    assert.deepEqual(
      far.sent().filter(what => what.startsWith('user ')),
      [],
      `"${draft}": nothing is sent`
    );
    assert.equal(v.composer.search, null, 'the search took its pick');
    // The same prompt Enter puts in the box there.
    const twin = await working();
    twin.v.composer.input.set_value(draft);
    twin.v.composer.openSearch(twin.cx);
    await twin.cx.settle();
    await twin.v.composer.submit(twin.cx);
    assert.ok(twin.v.composer.text() && twin.v.composer.text() !== draft);
    assert.equal(v.composer.text(), twin.v.composer.text());
  }
});

// -- the file that is shown --------------------------------------------------------------------------------

// The kit's word to what a code view was wired with (`on(name, …)`).
const say = (state, name, cx) => {
  for (const [call, args] of elements(state)[0].calls)
    if (call === 'on' && args[0] === name) args[1]({}, cx);
};

test('the file that is shown is a field of the pane: clicked into, the keyboard is in the pane, and gone with the sheet', async () => {
  farSide();
  const { v, cx } = await realPane();
  v.openFile(cx, 'a.js', null);
  await cx.settle();
  const editor = v.sheet.state;
  assert.ok(editor, 'the file is shown');
  // A click into the text: the kit's code view has the keyboard, no handle of the pane.
  elsewhere();
  assert.equal(v.keyboard.where(), null);
  say(editor, 'focus', cx);
  assert.equal(v.keyboard.where(), 'field');
  assert.equal(v.hasKeyboard(), true);
  say(editor, 'blur', cx);
  assert.equal(v.keyboard.where(), null);
  // Closed: its word counts no more, said or not.
  say(editor, 'focus', cx);
  v.sheet = null;
  assert.equal(v.keyboard.where(), null);
  // The next file lets the view before go, and the keyboard's word with it.
  v.openFile(cx, 'b.js', null);
  await cx.settle();
  assert.notEqual(v.sheet.state, editor);
  assert.equal(v.keyboard.typing, null);
});

// -- an answer that arrives while the person is elsewhere ----------------------------------------------------

// A pane with two cards waiting, whose answers arrive when the test lets them.
async function twoCards() {
  const answers = [];
  const pane = await askingPane({
    far: {
      ops: {
        respond: () =>
          new Promise(resolve => {
            answers.push(resolve);
          }),
      },
    },
  });
  const { v, cx } = pane;
  v.session.state.asks.push({ ...pane.ask, id: 'second' });
  v.changed(cx);
  pane.draw();
  given(pane.draw(), `${v.key}-asks`, 'track_focus')[0].focus();
  cx.elapse(1000);
  pane.card = () => given(pane.draw(), `${v.key}-asks`, 'track_focus')[0];
  // The first card answered by its key; the answer is on its way.
  pane.answer = async () => {
    given(pane.draw(), `${v.key}-asks`, 'on_key_down')[0](
      { key: 'enter', key_char: undefined, modifiers: {} },
      cx
    );
    for (let i = 0; i < 5 && !answers.length; i += 1) await flush();
    assert.equal(answers.length, 1, 'the answer went out');
  };
  pane.arrives = async () => {
    answers.shift()({ ok: true });
    await cx.settle();
  };
  return pane;
}

test('an answer that arrives while the person is in a terminal leaves the keyboard there: the next card does not pull it back', async () => {
  const pane = await twoCards();
  const { v } = pane;
  await pane.answer();
  assert.equal(v.session.state.asks[0].id, 'second');
  assert.equal(
    keyboardAt(),
    pane.card(),
    'the next card has the keyboard at once'
  );
  // Off to a terminal while the answer is on its way.
  elsewhere();
  await pane.arrives();
  assert.equal(keyboardAt(), null);
  assert.equal(v.keyboard.where(), null);
});

test('an answer that arrives while the find bar or a sheet has the keyboard leaves it there too', async () => {
  const finding = await twoCards();
  await finding.answer();
  finding.v.command('find', finding.cx);
  const bar = finding.v.find.input;
  assert.equal(keyboardAt(), bar);
  await finding.arrives();
  assert.equal(keyboardAt(), bar);

  const reading = await twoCards();
  await reading.answer();
  await reading.v.runLocal('help', '', reading.cx);
  assert.equal(reading.v.keyboard.where(), 'sheet');
  await reading.arrives();
  assert.equal(reading.v.keyboard.where(), 'sheet');
});

test('an answer that arrives while the person stayed: the next card keeps the keyboard, and from the box with a draft nothing moves', async () => {
  const stayed = await twoCards();
  await stayed.answer();
  await stayed.arrives();
  assert.equal(keyboardAt(), stayed.card());

  // The answer failed: the card is back, and takes the keyboard from the empty box.
  const answers = [];
  const failed = await askingPane({
    far: {
      ops: {
        respond: () =>
          new Promise(resolve => {
            answers.push(resolve);
          }),
      },
    },
  });
  failed.draw();
  given(failed.draw(), `${failed.v.key}-asks`, 'track_focus')[0].focus();
  failed.cx.elapse(1000);
  given(failed.draw(), `${failed.v.key}-asks`, 'on_key_down')[0](
    { key: 'enter', modifiers: {} },
    failed.cx
  );
  for (let i = 0; i < 5 && !answers.length; i += 1) await flush();
  assert.equal(keyboardAt(), failed.v.composer.input, 'no card left: the box');
  answers.shift()({ ok: false, error: 'the link dropped' });
  await failed.cx.settle();
  assert.equal(failed.open(), true, 'the card is back');
  assert.equal(
    keyboardAt(),
    given(failed.draw(), `${failed.v.key}-asks`, 'track_focus')[0]
  );
});
