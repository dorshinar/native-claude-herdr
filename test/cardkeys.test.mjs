// Only the person's own, deliberate key answers a card or the folder question: not a key
// held down, not one that was on its way when the keyboard came. And a plain yes sends
// nothing of the call back. On a real pane at a recorded request (as cards.test.mjs): only
// keys, clicks and what goes to Claude Code.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, elsewhere, holdClock, realPane, released } from './stubs/pane.mjs';
import { click, given } from './stubs/tree.mjs';

const { apply, applyLines } = await import('../mod/store.js');

holdClock();

const RULE = {
  type: 'addRules',
  behavior: 'allow',
  destination: 'localSettings',
  rules: [{ toolName: 'Bash', ruleContent: 'echo one > a.txt' }],
};

// A pane at the card of a recording. `shown`: how long ago it was drawn first; `focus`:
// whether the box had the keyboard then (the card takes it only from there).
async function asking({
  fixture = 'permission.jsonl',
  until = 86,
  request = {},
  shown = 1000,
  focus = true,
} = {}) {
  const pane = await askingPane({ fixture, until, request });
  const { v, cx } = pane;
  if (focus) v.composer.input.focus();
  else elsewhere();
  Object.assign(pane, {
    // A key on the card, or on the pane itself (`on`: "root"). `held`: the key is down and
    // repeats.
    async key(key, { held = false, on = 'asks' } = {}) {
      const e = {
        key,
        key_char: key.length === 1 ? key : undefined,
        modifiers: {},
        is_held: held,
      };
      given(pane.draw(), `${v.key}-${on}`, 'on_key_down')[0](e, cx);
      await cx.settle();
    },
    // A key is let go: the pane hears it wherever the keyboard is.
    up(key) {
      given(pane.draw(), `${v.key}-root`, 'on_key_up')[0]({ key, modifiers: {} }, cx);
    },
    // …and the person presses it anew (`key` alone is a key going down, which the pane
    // takes for the same key still down until it hears it let go: asks.js `goesDown`).
    async press(key, opts) {
      released(v, key);
      await this.key(key, opts);
    },
    // The recording goes on to its next request (permission.jsonl: line 104).
    next() {
      applyLines(
        v.session.state,
        fs
          .readFileSync(new URL(`../fixtures/${fixture}`, import.meta.url), 'utf8')
          .split('\n')
          .filter(line => {
            const s = Number(/^\{"s":(\d+)/.exec(line)?.[1] ?? 0);
            return s > until && s <= 104;
          })
          .join('\n')
      );
      v.changed(cx);
      return v.session.state.asks[0];
    },
  });
  pane.draw();
  cx.elapse(shown);
  return pane;
}

// -- a yes sends nothing back ---------------------------------------------------------------------

test('a plain yes sends no input back: Claude Code runs the call as it asked about it', async () => {
  // The pane holds the log's copy of the input after a trip through JavaScript: a whole
  // number over 2^53 (a 64-bit id of a server's call) comes back another number.
  const once = await asking({ request: { permission_suggestions: [RULE] } });
  await once.click('allow');
  assert.deepEqual(once.answers(), [{ behavior: 'allow' }]);
  const always = await asking({ request: { permission_suggestions: [RULE] } });
  await always.click('always');
  assert.deepEqual(always.answers(), [
    { behavior: 'allow', updatedPermissions: [RULE] },
  ]);
  const key = await asking();
  await key.key('enter');
  assert.deepEqual(key.answers(), [{ behavior: 'allow' }]);
  // A plan approved, too.
  const plan = await asking({ fixture: 'plan.jsonl', until: 89 });
  await plan.click('approve');
  assert.deepEqual(plan.answers(), [{ behavior: 'allow' }]);
  // The answers to a question are part of the input: that one goes back, with them.
  const question = await asking({ fixture: 'question.jsonl', until: 117 });
  await question.key('1');
  await question.key('4');
  await question.key('enter');
  const [answer] = question.answers();
  assert.equal(answer.behavior, 'allow');
  assert.deepEqual(answer.updatedInput.answers, {
    'What is your favourite colour?': 'Red',
    'Which fruits do you like?': 'Apple',
  });
  assert.equal(answer.updatedInput.questions.length, 2);
});

// -- a key held down --------------------------------------------------------------------------------

test('a key held down answers nothing: not Enter, not a digit, on the card or on the pane', async () => {
  for (const key of ['enter', '1', '2']) {
    const pane = await asking({ request: { permission_suggestions: [RULE] } });
    await pane.key(key, { held: true });
    await pane.key(key, { held: true });
    assert.deepEqual(pane.answers(), [], `${key} held`);
    assert.equal(pane.open(), true);
    // Let go and pressed: the person's own key.
    await pane.press(key);
    assert.equal(pane.answers().length, 1, `${key} pressed`);
  }
  // A digit held with the keyboard on the pane itself: no answer, and not typed either.
  // (In the box it is a letter of the message: boxdigit.test.mjs.)
  const root = await asking({ focus: false });
  root.v.keyboard.pane.focus();
  await root.key('1', { held: true, on: 'root' });
  assert.deepEqual(root.answers(), []);
  assert.equal(root.v.composer.text(), '');
  // Esc is a "no" however it comes.
  const esc = await asking();
  await esc.key('escape', { held: true });
  assert.equal(esc.answers()[0].behavior, 'deny');
});

test('a held key picks no option of a question and does not send its answers', async () => {
  const pane = await asking({ fixture: 'question.jsonl', until: 117 });
  await pane.key('1', { held: true });
  await pane.key('enter', { held: true });
  assert.deepEqual(pane.answers(), []);
  await pane.press('1');
  await pane.press('4');
  await pane.key('enter', { held: true });
  assert.deepEqual(pane.answers(), [], 'picked, and Enter still held');
  await pane.press('enter');
  assert.equal(pane.answers().length, 1);
});

test('the key that answered one card, still down, does not answer the next, also where the kit does not call it held', async () => {
  // On X11 every repeat of a held key is a key-down like any other (is_held false), one
  // every 47 ms from 650 ms after the press on; the key-up comes when it is let go.
  // (`after`: when the next card has the keyboard. A key the pane heard go down is down
  // until it hears it let go, however long: its repeats meanwhile went to the box.)
  for (const [key, after] of [
    ['enter', 3000],
    ['1', 650],
  ]) {
    const pane = await asking();
    await pane.key(key);
    assert.deepEqual(
      pane.answers().map(a => a.behavior),
      ['allow']
    );
    // Claude Code asks again at once (the recording's next request), and the card takes
    // the keyboard from the empty box.
    const next = pane.next();
    assert.notEqual(next.id, pane.ask.id);
    pane.draw();
    pane.cx.elapse(after);
    for (let i = 0; i < 70; i += 1) {
      await pane.key(key);
      pane.cx.elapse(47);
    }
    assert.equal(pane.answers().length, 1, `${key} held for four seconds`);
    // A key-up in the middle of the repeats, its next repeat 2 ms behind (seen on X11).
    pane.up(key);
    pane.cx.elapse(2);
    for (let i = 0; i < 10; i += 1) {
      await pane.key(key);
      pane.cx.elapse(47);
    }
    assert.equal(pane.answers().length, 1, `${key}: a key-up among the repeats`);
    // Let go, and pressed: the answer to the second card.
    pane.up(key);
    pane.cx.elapse(200);
    await pane.key(key);
    assert.equal(pane.answers().length, 2, `${key} pressed again`);
  }
  // Pressed and let go on one card, pressed again on the next: both count.
  const twice = await asking();
  await twice.key('1');
  twice.up('1');
  twice.next();
  twice.draw();
  twice.cx.elapse(700);
  await twice.key('1');
  assert.equal(twice.answers().length, 2);
});

// -- the keyboard comes to a card later ---------------------------------------------------------------

test("a card's first moment starts again when the keyboard comes to it", async () => {
  // The person was in a terminal when the card appeared: it has been on screen a while.
  // An agent key brings the keyboard, and the Enter or digit on its way is not an answer.
  for (const key of ['enter', '1']) {
    const pane = await asking({ focus: false, shown: 5000 });
    const handle = given(pane.draw(), `${pane.v.key}-asks`, 'track_focus')[0];
    assert.equal(
      handle.is_focused(),
      false,
      'the card did not take the keyboard by itself'
    );
    pane.v.takeKeyboard();
    assert.equal(handle.is_focused(), true);
    await pane.press(key);
    assert.deepEqual(pane.answers(), [], `${key} at once`);
    pane.cx.elapse(599);
    await pane.press(key);
    assert.deepEqual(pane.answers(), [], `${key} at 599 ms`);
    pane.cx.elapse(1);
    await pane.press(key);
    assert.equal(pane.answers().length, 1, `${key} at 600 ms`);
  }
});

// -- a server's form ----------------------------------------------------------------------------------

// A pane at the recorded form of a server, its text fields holding `values`.
async function form(values = {}) {
  const side = farSide();
  const { v, cx } = await realPane({ fixture: 'elicitation.jsonl' });
  v.changed(cx);
  const ask = v.session.state.asks[0];
  v.render(cx);
  const st = v.asks.state(ask);
  for (const [key, input] of st.inputs) input.set_value(values[key] ?? '');
  // What Enter in a field does: the kit's own "submit" of that field.
  const enter = e => [...st.inputs.values()][0].say('submit', e);
  return {
    v,
    cx,
    ask,
    answers: () =>
      side.asked.filter(a => a.op === 'respond').map(a => a.response),
    async enter() {
      enter({});
      await cx.settle();
    },
    // Enter is let go (the same key still down is its repeat, and sends no form:
    // keys7-enter.test.mjs).
    up() {
      given(v.render(cx), `${v.key}-root`, 'on_key_up')[0]({ key: 'enter', modifiers: {} }, cx);
    },
    async key(key) {
      given(v.render(cx), `${v.key}-asks`, 'on_key_down')[0](
        { key, modifiers: {} },
        cx
      );
      await cx.settle();
    },
    async click(key) {
      await click(v.render(cx), `${v.key}-el-${ask.id}-${key}`, cx);
      await cx.settle();
    },
  };
}

test('a form takes no Enter in its first moment, nor in the moment the keyboard comes to it', async () => {
  const pane = await form({ summary: 'the build is red' });
  pane.cx.elapse(599);
  await pane.enter();
  assert.deepEqual(pane.answers(), []);
  // Let go and pressed anew, the moment over.
  pane.up();
  pane.cx.elapse(100);
  await pane.enter();
  assert.deepEqual(pane.answers(), [
    {
      action: 'accept',
      content: {
        summary: 'the build is red',
        priority: 'medium',
        notify: true,
      },
    },
  ]);
  // (The moment is 600 ms to the millisecond.)
  const exact = await form({ summary: 'the build is red' });
  exact.cx.elapse(600);
  await exact.enter();
  assert.equal(exact.answers().length, 1);
  // The keyboard brought to it later.
  const later = await form({ summary: 'the build is red' });
  later.cx.elapse(5000);
  later.v.takeKeyboard();
  await later.enter();
  assert.deepEqual(later.answers(), []);
  later.up();
  later.cx.elapse(600);
  await later.enter();
  assert.equal(later.answers().length, 1);
  // Its button is a click: the person's own, once the form's first moment has passed
  // (cards5-clicks.test.mjs).
  const clicked = await form({ summary: 'the build is red' });
  await clicked.click('send');
  assert.deepEqual(clicked.answers(), []);
  clicked.cx.elapse(600);
  await clicked.click('send');
  assert.equal(clicked.answers().length, 1);
});

// -- what a "no" to a server is ------------------------------------------------------------------------

test('a server that asks for input: Decline is "decline", Esc on its form is "cancel"', async () => {
  const declined = await form();
  await declined.click('decline');
  assert.deepEqual(declined.answers(), [{ action: 'decline' }]);
  const cancelled = await form();
  await cancelled.key('escape');
  assert.deepEqual(cancelled.answers(), [{ action: 'cancel' }]);
  // One that only shows a link has the two buttons of a card: each sends its own word.
  const link = async () => {
    const pane = await asking({
      fixture: 'elicitation.jsonl',
      until: 6,
      shown: 1000,
    });
    return pane;
  };
  const url = {
    mode: 'url',
    url: 'https://example.com/sign-in',
    message: 'Sign in first.',
  };
  const no = await link();
  Object.assign(no.ask.request, url);
  await no.click('deny');
  assert.deepEqual(no.answers(), [{ action: 'decline' }]);
  const esc = await link();
  Object.assign(esc.ask.request, url);
  await esc.key('escape');
  assert.deepEqual(esc.answers(), [{ action: 'decline' }]);
  const yes = await link();
  Object.assign(yes.ask.request, url);
  await yes.click('allow');
  assert.deepEqual(yes.answers(), [{ action: 'accept', content: {} }]);
});

// -- the folder question --------------------------------------------------------------------------------

const FOLDER = '/w/clone';

// A pane whose daemon just said the folder waits for a word, with `box` typed in the box.
async function untrusted({ box = '' } = {}) {
  const side = farSide();
  const { v, cx } = await realPane();
  v.composer.input.focus();
  v.composer.input.text = box;
  const s = v.session.state;
  apply(s, {
    s: s.seq + 1,
    t: Date.now(),
    k: 'b',
    d: { type: 'untrusted', cwd: FOLDER },
  });
  v.changed(cx);
  const pane = {
    v,
    cx,
    far: side,
    async key(key, held = false) {
      const e = { key, modifiers: {}, is_held: held };
      given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0](e, cx);
      await cx.settle();
    },
    // The key was let go, and the person presses it anew.
    async press(key) {
      released(v, key);
      await this.key(key);
    },
    // Enter in the box, pressed and let go; `down`: still down afterwards.
    async send({ down = false } = {}) {
      await v.composer.submit(cx, { person: true });
      await cx.settle();
      if (!down) pane.up('enter');
    },
    // A key is let go: the pane hears it wherever the keyboard is.
    up(key) {
      given(v.render(cx), `${v.key}-root`, 'on_key_up')[0]({ key, modifiers: {} }, cx);
    },
    trusted: () => side.asked.filter(a => a.op === 'trust').map(a => a.cwd),
  };
  return pane;
}

test('Enter held down is no "Trust and start": the repeat of the Enter that ended a message', async () => {
  // Typing in a folder nobody trusted: the Enter that ends the message brings the
  // question the keyboard, and stays down. Its repeats go on past the first moment.
  const pane = await untrusted({ box: 'fix the tests' });
  await pane.send({ down: true });
  assert.equal(pane.v.keyboard.sheet.focused, true);
  pane.cx.elapse(600);
  await pane.key('enter', true);
  pane.cx.elapse(30);
  await pane.key('enter', true);
  assert.deepEqual(pane.trusted(), []);
  assert.equal(pane.v.sheet?.what, 'trust');
  // Let go and pressed again: the person's answer.
  pane.up('enter');
  pane.cx.elapse(200);
  await pane.key('enter');
  assert.deepEqual(pane.trusted(), [FOLDER]);
  // A question that took the keyboard by itself, from the empty box, while Enter was
  // down there: what the kit calls held is no answer.
  const alone = await untrusted();
  assert.equal(alone.v.keyboard.sheet.focused, true);
  alone.cx.elapse(700);
  await alone.key('enter', true);
  assert.deepEqual(alone.trusted(), []);
  await alone.press('enter');
  assert.deepEqual(alone.trusted(), [FOLDER]);
});

test('nor where the kit does not say that a key is held: Enter counts once it was let go', async () => {
  // On X11 every repeat of a held key is a key-down like any other (is_held false,
  // measured: the first 650 ms after the press, then one every 47 ms), and the one
  // key-up comes when the key is let go.
  const pane = await untrusted({ box: 'fix the tests' });
  await pane.send({ down: true });
  pane.cx.elapse(650);
  for (let i = 0; i < 70; i += 1) {
    await pane.key('enter');
    pane.cx.elapse(47);
  }
  assert.deepEqual(pane.trusted(), [], 'held for four seconds');
  assert.equal(pane.v.sheet?.what, 'trust');
  // Now and then the kit says of a key that is still down that it was let go, and brings
  // its next repeat 2 ms later (measured on X11): no person presses again that soon.
  pane.up('enter');
  pane.cx.elapse(2);
  for (let i = 0; i < 10; i += 1) {
    await pane.key('enter');
    pane.cx.elapse(47);
  }
  assert.deepEqual(pane.trusted(), [], 'a key-up in the middle of the repeats');
  // Let go for good, and pressed again: the answer.
  pane.up('enter');
  pane.cx.elapse(200);
  await pane.key('enter');
  assert.deepEqual(pane.trusted(), [FOLDER]);

  // Sent with the button under the box: no key is down, and none is let go. An Enter
  // soon after is taken for a repeat once; the next one is the answer.
  const clicked = await untrusted({ box: 'fix the tests' });
  await clicked.send({ down: true });
  clicked.cx.elapse(1000);
  await clicked.key('enter');
  assert.deepEqual(clicked.trusted(), []);
  clicked.cx.elapse(80);
  clicked.up('enter');
  clicked.cx.elapse(300);
  await clicked.key('enter');
  assert.deepEqual(clicked.trusted(), [FOLDER]);
  // And one that comes later than any held key takes to repeat is the answer at once.
  const later = await untrusted({ box: 'fix the tests' });
  await later.send({ down: true });
  later.cx.elapse(2500);
  await later.key('enter');
  assert.deepEqual(later.trusted(), [FOLDER]);
});

test('the question was open a while without the keyboard: the Enter in the box is not followed by a yes at once', async () => {
  // It opened by itself while the person typed, a second ago. Enter in the box hands it
  // the keyboard: its first moment starts then, not when it opened.
  const pane = await untrusted({ box: 'fix the te' });
  assert.equal(pane.v.keyboard.sheet.focused, false);
  pane.cx.elapse(1000);
  await pane.send();
  assert.equal(pane.v.keyboard.sheet.focused, true);
  await pane.press('enter');
  assert.deepEqual(pane.trusted(), []);
  pane.cx.elapse(599);
  await pane.press('enter');
  assert.deepEqual(pane.trusted(), []);
  pane.cx.elapse(1);
  await pane.press('enter');
  assert.deepEqual(pane.trusted(), [FOLDER]);
});

test('the question of a move: the Enter of the /cd, still down, is no yes either', async () => {
  const far = farSide({
    ops: {
      cd: cmd =>
        cmd.trusted
          ? { ok: true, result: { status: 'ok' } }
          : { ok: true, result: { status: 'needs_trust', directory: '/x', trust_root: '/x' } },
    },
  });
  const { v, cx } = await realPane();
  v.composer.input.text = '/cd /x';
  await v.composer.submit(cx);
  await cx.settle();
  assert.equal(v.sheet?.what, 'trust');
  const enter = async () => {
    given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0]({ key: 'enter', modifiers: {} }, cx);
    await cx.settle();
  };
  const moves = () => far.asked.filter(a => a.op === 'cd').map(a => a.trusted);
  cx.elapse(650);
  for (let i = 0; i < 10; i += 1) {
    await enter();
    cx.elapse(47);
  }
  assert.deepEqual(moves(), [null]);
  given(v.render(cx), `${v.key}-root`, 'on_key_up')[0]({ key: 'enter', modifiers: {} }, cx);
  cx.elapse(200);
  await enter();
  assert.deepEqual(moves(), [null, '/x']);
});
