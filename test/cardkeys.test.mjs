// Only the person's own, deliberate key answers a card or the folder question: not a key
// held down, not one that was on its way when the keyboard came. And a plain yes sends
// nothing of the call back. On a real pane at a recorded request (as cards.test.mjs): only
// keys, clicks and what goes to Claude Code.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { field, holdClock, realPane } from './stubs/pane.mjs';
import { click, elements, given, ids } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');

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
  const side = farSide();
  const { v, cx } = await realPane({ fixture, until });
  v.composer.hasFocus = focus;
  const ask = v.session.state.asks[0];
  Object.assign(ask.request, request);
  const pane = {
    v,
    cx,
    ask,
    id: `${v.key}-ask-${ask.id}`,
    draw: () => v.render(cx),
    answers: () =>
      side.asked.filter(a => a.op === 'respond').map(a => a.response),
    async click(key) {
      await click(pane.draw(), `${pane.id}-${key}`, cx);
      await cx.settle();
    },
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
    open: () => ids(pane.draw()).includes(pane.id),
  };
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
    await pane.key(key);
    assert.equal(pane.answers().length, 1, `${key} pressed`);
  }
  // A digit held with the keyboard on the pane itself: no answer, and not typed either.
  const root = await asking();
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
  await pane.key('1');
  await pane.key('4');
  await pane.key('enter', { held: true });
  assert.deepEqual(pane.answers(), [], 'picked, and Enter still held');
  await pane.key('enter');
  assert.equal(pane.answers().length, 1);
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
    await pane.key(key);
    assert.deepEqual(pane.answers(), [], `${key} at once`);
    pane.cx.elapse(599);
    await pane.key(key);
    assert.deepEqual(pane.answers(), [], `${key} at 599 ms`);
    pane.cx.elapse(1);
    await pane.key(key);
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
  const drawn = v.render(cx);
  // What Enter in a field does: the kit's own "submit" of that field.
  const enter = elements(drawn)
    .find(el => el.kind === 'InputState.new')
    .calls.find(([name, args]) => name === 'on' && args[0] === 'submit')[1][1];
  const st = v.asks.state(ask);
  for (const key of [...st.inputs.keys()])
    st.inputs.set(key, field(values[key] ?? ''));
  return {
    v,
    cx,
    ask,
    answers: () =>
      side.asked.filter(a => a.op === 'respond').map(a => a.response),
    async enter() {
      enter({}, cx);
      await cx.settle();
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
  pane.cx.elapse(1);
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
  // The keyboard brought to it later.
  const later = await form({ summary: 'the build is red' });
  later.cx.elapse(5000);
  later.v.takeKeyboard();
  await later.enter();
  assert.deepEqual(later.answers(), []);
  later.cx.elapse(600);
  await later.enter();
  assert.equal(later.answers().length, 1);
  // Its button is a click: the person's own, at any moment.
  const clicked = await form({ summary: 'the build is red' });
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
  v.composer.hasFocus = true;
  v.composer.input.text = box;
  const s = v.session.state;
  apply(s, {
    s: s.seq + 1,
    t: Date.now(),
    k: 'b',
    d: { type: 'untrusted', cwd: FOLDER },
  });
  v.changed(cx);
  return {
    v,
    cx,
    far: side,
    async key(key, held = false) {
      const e = { key, modifiers: {}, is_held: held };
      given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0](e, cx);
      await cx.settle();
    },
    async send() {
      await v.composer.submit(cx);
      await cx.settle();
    },
    trusted: () => side.asked.filter(a => a.op === 'trust').map(a => a.cwd),
  };
}

test('Enter held down is no "Trust and start": the repeat of the Enter that ended a message', async () => {
  // Typing in a folder nobody trusted: the Enter that ends the message brings the
  // question the keyboard, and stays down. Its repeats go on past the first moment.
  const pane = await untrusted({ box: 'fix the tests' });
  await pane.send();
  assert.equal(pane.v.sheetFocus.focused, true);
  pane.cx.elapse(600);
  await pane.key('enter', true);
  pane.cx.elapse(30);
  await pane.key('enter', true);
  assert.deepEqual(pane.trusted(), []);
  assert.equal(pane.v.sheet?.what, 'trust');
  // Let go and pressed again: the person's answer.
  await pane.key('enter');
  assert.deepEqual(pane.trusted(), [FOLDER]);
});

test('the question was open a while without the keyboard: the Enter in the box is not followed by a yes at once', async () => {
  // It opened by itself while the person typed, a second ago. Enter in the box hands it
  // the keyboard: its first moment starts then, not when it opened.
  const pane = await untrusted({ box: 'fix the te' });
  assert.equal(pane.v.sheetFocus.focused, false);
  pane.cx.elapse(1000);
  await pane.send();
  assert.equal(pane.v.sheetFocus.focused, true);
  await pane.key('enter');
  assert.deepEqual(pane.trusted(), []);
  pane.cx.elapse(599);
  await pane.key('enter');
  assert.deepEqual(pane.trusted(), []);
  pane.cx.elapse(1);
  await pane.key('enter');
  assert.deepEqual(pane.trusted(), [FOLDER]);
});
