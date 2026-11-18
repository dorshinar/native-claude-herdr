// The card of a call that waits for a yes or a no, on a real pane at the moment a recorded
// conversation asks: what a click on each button and each key sends to Claude Code. Only
// what a person can do is done here (a click on the drawn card, a key on it or in the box)
// and only what leaves the pane is read: the code between the two may move.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { field, holdClock, realPane } from './stubs/pane.mjs';
import { click, given, ids } from './stubs/tree.mjs';

holdClock();

// Line 86 of the recording: Claude Code asks whether Bash may run `echo one > a.txt`.
const ASKS_AT = 86;
const INPUT = {
  command: 'echo one > a.txt',
  description: 'Write "one" to a.txt',
};
const RULE = {
  type: 'addRules',
  behavior: 'allow',
  destination: 'localSettings',
  rules: [{ toolName: 'Bash', ruleContent: 'echo one > a.txt' }],
};
// What Claude Code adds to a call that auto mode's check held back.
const GUARDED = { default_to_no: true, suppress_always_allow_rule: true };

const ALLOW = { behavior: 'allow', updatedInput: INPUT };
const ALWAYS = { ...ALLOW, updatedPermissions: [RULE] };
const NO = /^The user doesn't want to proceed with this tool use/;

// A pane with the card open. `request`: what this case adds to the recorded request (the
// recording has neither a rule to suggest nor a guarded call). `shown`: how long ago.
async function asking({
  request = { permission_suggestions: [RULE] },
  shown = 1000,
  ...far
} = {}) {
  const side = farSide(far);
  const { v, cx } = await realPane({
    fixture: 'permission.jsonl',
    until: ASKS_AT,
  });
  const ask = v.session.state.asks[0];
  Object.assign(ask.request, request);
  const pane = {
    v,
    cx,
    id: `${v.key}-ask-${ask.id}`,
    draw: () => v.render(cx),
    // The answers that went to Claude Code, in order.
    answers: () =>
      side.asked.filter(a => a.op === 'respond').map(a => a.response),
    sent: () => side.sent(),
    async click(key) {
      await click(pane.draw(), `${pane.id}-${key}`, cx);
      await cx.settle();
    },
    // A key on the card (it has the keyboard), or on the pane itself.
    async key(key, on = 'asks') {
      const e = {
        key,
        key_char: key.length === 1 ? key : undefined,
        modifiers: {},
      };
      given(pane.draw(), `${v.key}-${on}`, 'on_key_down')[0](e, cx);
      await cx.settle();
    },
    async type(text) {
      v.composer.input.text = text;
      await v.composer.submit(cx);
      await cx.settle();
    },
    open: () => ids(pane.draw()).includes(pane.id),
  };
  // The card appears, and some time passes before the person acts.
  pane.draw();
  cx.elapse(shown);
  return pane;
}

test('the recording stands at the question, and the card shows its three buttons', async () => {
  const pane = await asking();
  assert.deepEqual(
    ids(pane.draw()).filter(id => id.startsWith(`${pane.id}-`)),
    ['allow', 'always', 'deny'].map(key => `${pane.id}-${key}`)
  );
  assert.deepEqual(pane.answers(), []);
});

test('each button sends its own answer', async () => {
  const once = await asking();
  await once.click('allow');
  assert.deepEqual(once.answers(), [ALLOW]);

  const always = await asking();
  await always.click('always');
  assert.deepEqual(always.answers(), [ALWAYS]);

  const no = await asking();
  await no.click('deny');
  assert.equal(no.answers().length, 1);
  assert.equal(no.answers()[0].behavior, 'deny');
  assert.match(no.answers()[0].message, NO);
  // What the pane keeps for its own row is not Claude Code's to read.
  assert.deepEqual(Object.keys(no.answers()[0]), ['behavior', 'message']);

  // Answered: the card is gone, and nothing else was sent.
  for (const pane of [once, always, no]) {
    assert.equal(pane.open(), false);
    assert.deepEqual(pane.sent(), ['respond']);
  }
});

test('a plan: approve, approve with edits accepted, keep planning', async () => {
  const sent = {};
  for (const key of ['approve', 'accept-edits', 'deny']) {
    const side = farSide();
    const { v, cx } = await realPane({ fixture: 'plan.jsonl', until: 89 });
    const ask = v.session.state.asks[0];
    await click(v.render(cx), `${v.key}-ask-${ask.id}-${key}`, cx);
    sent[key] = side.asked.filter(a => a.op === 'respond').map(a => a.response);
    assert.equal(sent[key].length, 1, key);
  }
  assert.equal(sent.approve[0].behavior, 'allow');
  assert.equal(sent.approve[0].updatedPermissions, undefined);
  assert.deepEqual(sent['accept-edits'][0].updatedPermissions, [
    { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
  ]);
  assert.equal(sent.deny[0].behavior, 'deny');
  assert.match(sent.deny[0].message, /^The user wants to keep planning/);
});

test('a card that just appeared takes no key but Esc for 600 ms', async () => {
  // The Enter or the digit on its way was meant for what was there before.
  for (const key of ['enter', '1', '2']) {
    const pane = await asking({ shown: 599 });
    await pane.key(key);
    assert.deepEqual(pane.answers(), [], `${key} at 599 ms`);
    assert.equal(pane.open(), true);
    pane.cx.elapse(1);
    await pane.key(key);
    assert.equal(pane.answers().length, 1, `${key} at 600 ms`);
  }
  const pane = await asking({ shown: 0 });
  await pane.key('escape');
  assert.equal(pane.answers().length, 1);
  assert.equal(pane.answers()[0].behavior, 'deny');
});

test('a digit takes the button of that number; the arrows move and Enter takes', async () => {
  for (const [keys, answer] of [
    [['1'], ALLOW],
    [['2'], ALWAYS],
    [['enter'], ALLOW],
    [['right', 'enter'], ALWAYS],
    [['left', 'enter'], 'deny'], // from the first, around to the last
    [['down', 'down', 'up', 'enter'], ALWAYS],
  ]) {
    const pane = await asking();
    for (const key of keys) await pane.key(key);
    assert.equal(pane.answers().length, 1, keys.join(' '));
    if (answer === 'deny')
      assert.equal(pane.answers()[0].behavior, 'deny', keys.join(' '));
    else assert.deepEqual(pane.answers()[0], answer, keys.join(' '));
  }
  // A number no button has is no answer.
  const pane = await asking();
  await pane.key('4');
  assert.deepEqual(pane.answers(), []);
  await pane.key('3');
  assert.equal(pane.answers()[0].behavior, 'deny');
});

test('a guarded card takes no digit, and Enter is its "no"', async () => {
  const digit = await asking({ request: GUARDED });
  await digit.key('1');
  await digit.key('2');
  assert.deepEqual(digit.answers(), []);
  assert.equal(digit.open(), true);

  const enter = await asking({ request: GUARDED });
  await enter.key('enter');
  assert.equal(enter.answers().length, 1);
  assert.equal(enter.answers()[0].behavior, 'deny');

  // A yes is still there to give: the arrows reach it, and so does a click.
  const yes = await asking({ request: GUARDED });
  await yes.key('left');
  await yes.key('enter');
  assert.deepEqual(yes.answers(), [ALLOW]);
  const clicked = await asking({ request: GUARDED });
  await clicked.click('allow');
  assert.deepEqual(clicked.answers(), [ALLOW]);
});

test('Enter in the box with words is a "no" with them', async () => {
  const pane = await asking();
  await pane.type('not this file, use b.txt');
  assert.equal(pane.answers().length, 1);
  assert.equal(pane.answers()[0].behavior, 'deny');
  assert.match(pane.answers()[0].message, NO);
  assert.match(
    pane.answers()[0].message,
    /The user said:\nnot this file, use b\.txt$/
  );
  // The words were the answer: they are not a message as well, and the box is empty.
  assert.deepEqual(pane.sent(), ['respond']);
  assert.equal(pane.v.composer.text(), '');
  assert.equal(pane.open(), false);
});

test('words in the box go with a "no" from a button or a key, and stay for a yes', async () => {
  for (const act of [
    pane => pane.click('deny'),
    pane => pane.key('escape'),
    pane => pane.key('3'),
  ]) {
    const pane = await asking();
    pane.v.composer.input.text = 'smaller steps';
    await act(pane);
    assert.match(pane.answers()[0].message, /The user said:\nsmaller steps$/);
    assert.equal(pane.v.composer.text(), '');
  }
  const yes = await asking();
  yes.v.composer.input.text = 'and then the tests';
  await yes.click('allow');
  assert.deepEqual(yes.answers(), [ALLOW]);
  assert.equal(yes.v.composer.text(), 'and then the tests');
});

test('Esc on the pane itself is a "no"; a digit typed there answers the card', async () => {
  const esc = await asking();
  await esc.key('escape', 'root');
  assert.equal(esc.answers()[0].behavior, 'deny');
  const digit = await asking();
  await digit.key('1', 'root');
  assert.deepEqual(digit.answers(), [ALLOW]);
  assert.equal(
    digit.v.composer.text(),
    '',
    'the digit is not typed into the box as well'
  );
});

test('an answer that was not sent puts the card back, and says so', async () => {
  const pane = await asking({
    ops: { respond: { ok: false, error: 'the socket closed' } },
  });
  await pane.click('allow');
  assert.equal(pane.sent().length, 1);
  assert.equal(pane.open(), true);
  assert.equal(pane.v.error, 'Answer not sent: the socket closed');
  // It can be answered again.
  farSide();
  await pane.click('deny');
  assert.equal(pane.open(), false);
});

test('a card takes the keyboard only from the empty box of its own pane', async () => {
  // The handle the drawn card tracks: focused when the card took the keyboard.
  const took = async ({ focus = true, text = '', prepare } = {}) => {
    farSide();
    const { v, cx } = await realPane({ fixture: 'permission.jsonl', until: ASKS_AT });
    v.composer.hasFocus = focus;
    v.composer.input.text = text;
    await prepare?.(v, cx);
    const handle = given(v.render(cx), `${v.key}-asks`, 'track_focus')[0];
    cx.elapse(0);
    return handle.is_focused();
  };
  assert.equal(await took(), true);
  // Someone typing keeps the keyboard: their next key would have answered the card.
  assert.equal(await took({ text: 'half a sent' }), false);
  // So does someone in a terminal or another pane, in the find bar, in the prompt
  // search, in a field of the pane's own.
  assert.equal(await took({ focus: false }), false);
  const finding = (v, cx) => {
    v.findInput = field();
    return v.command('find', cx);
  };
  assert.equal(await took({ prepare: finding }), false);
  const searching = (v, cx) => {
    v.composer.searchInput = field();
    v.composer.openSearch(cx);
  };
  assert.equal(await took({ prepare: searching }), false);
  assert.equal(await took({ prepare: v => (v.fieldFocus = field()) }), false);
});
