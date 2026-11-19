// The cards, fourth pass: on a real pane at a recorded request (as cards.test.mjs), with
// the request's input replaced. Only keys, clicks, what is drawn and what goes to Claude
// Code.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { click, given, ids, texts } from './stubs/tree.mjs';

holdClock();

// A pane at the card of a recording, drawn a second ago, the keyboard in its empty box
// before the card took it.
async function asking({
  fixture = 'permission.jsonl',
  until = 86,
  request = {},
} = {}) {
  const side = farSide();
  const { v, cx } = await realPane({ fixture, until });
  v.composer.hasFocus = true;
  v.changed(cx);
  const ask = v.session.state.asks[0];
  Object.assign(ask.request, request);
  const pane = {
    v,
    cx,
    ask,
    side,
    id: `${v.key}-ask-${ask.id}`,
    draw: () => v.render(cx),
    // The words on the card (not the conversation's over it).
    said: () => texts(given(v.render(cx), `${v.key}-asks`, 'child')[0]),
    answers: () =>
      side.asked.filter(a => a.op === 'respond').map(a => a.response),
    async click(name) {
      await click(pane.draw(), `${pane.id}${name}`, cx);
      await cx.settle();
    },
    // A key on the card, or on the pane itself (`on`: "root").
    async key(key, { on = 'asks', shift = false } = {}) {
      const e = {
        key,
        key_char: key.length === 1 ? key : undefined,
        modifiers: { shift },
      };
      given(pane.draw(), `${v.key}-${on}`, 'on_key_down')[0](e, cx);
      await cx.settle();
    },
    has: name => ids(pane.draw()).includes(`${pane.id}${name}`),
  };
  pane.draw();
  cx.elapse(1000);
  return pane;
}

const numbered = n =>
  Array.from({ length: n }, (_, i) => `step${i + 1}`).join('\n');

// -- paging a card ----------------------------------------------------------------------------------

test('paging a card leaves the conversation where it is: the view goes on following its end', async () => {
  const pane = await asking({
    request: { tool_name: 'Bash', input: { command: numbered(400) } },
  });
  const { v } = pane;
  assert.equal(v.pos.following, true);
  assert.equal(v.pos.chasing, true);
  for (const line of [':all:more', ':all:more', ':all:less']) {
    await pane.click(line);
    assert.equal(
      v.pos.chasing,
      true,
      `after ${line}: the end is still asked for`
    );
    assert.equal(v.pos.latest, false, `after ${line}: no "Latest" button`);
  }
  // A fold of the conversation itself is the person's hand on it: the view stays there.
  v.userScrolled();
  assert.equal(v.pos.chasing, false);
});

// -- a "no" with words ------------------------------------------------------------------------------

const PASTED = Array.from({ length: 20 }, (_, i) => `pasted line ${i + 1}`).join('\n');

// The box holds words, a paste that was folded into a token, and an attached file.
function fillBox(pane) {
  const c = pane.v.composer;
  c.pastes = new Map([[1, PASTED]]);
  c.reattach({ there: '/far/shot.png', path: '/w/shot.png' });
  c.input.text = 'no, run this instead: [Pasted text #1 +20 lines]';
  c.typed = [c.input.text, c.input.text];
  return c;
}

test('a "no" by the button, Esc or a digit sends the words in the box whole: a folded paste goes out in full', async () => {
  const ways = [
    ['the Deny button', pane => pane.click('-deny')],
    ['Esc on the card', pane => pane.key('escape')],
    ['Esc on the pane', pane => pane.key('escape', { on: 'root' })],
    ['its digit', pane => pane.key('2')],
  ];
  for (const [how, deny] of ways) {
    const pane = await asking();
    const c = fillBox(pane);
    await deny(pane);
    const [answer] = pane.answers();
    assert.equal(answer?.behavior, 'deny', how);
    assert.ok(answer.message.includes(PASTED), `${how}: the pasted lines are in the reason`);
    assert.ok(!/\[Pasted text #1/.test(answer.message), `${how}: not the token`);
    assert.ok(answer.message.includes('no, run this instead:'), how);
    // The words are used; what was attached is not lost with them.
    assert.equal(c.text(), '', how);
    assert.deepEqual(c.files.map(f => f.path), ['/w/shot.png'], `${how}: the file stays attached`);
  }
});

test('a "no" with words by Enter in the box keeps what was attached for the next message, and says so', async () => {
  const pane = await asking();
  const c = fillBox(pane);
  await c.submit(pane.cx);
  await pane.cx.settle();
  const [answer] = pane.answers();
  assert.equal(answer.behavior, 'deny');
  assert.ok(answer.message.includes(PASTED));
  assert.equal(c.text(), '');
  assert.deepEqual(c.files.map(f => f.path), ['/w/shot.png']);
  assert.match(pane.v.error, /stays? in the box/);
  // An answer of one's own to a question: the same.
  const question = await asking({ fixture: 'question.jsonl', until: 117 });
  const q = fillBox(question);
  await q.submit(question.cx);
  await question.cx.settle();
  const st = question.v.asks.state(question.ask);
  assert.ok(st.other.get(0).includes(PASTED));
  assert.equal(q.text(), '');
  assert.deepEqual(q.files.map(f => f.path), ['/w/shot.png']);
  // A yes takes no words: the box is left as it is.
  const yes = await asking();
  const y = fillBox(yes);
  await yes.click('-allow');
  assert.equal(yes.answers()[0].behavior, 'allow');
  assert.match(y.text(), /\[Pasted text #1 \+20 lines\]$/);
  assert.equal(y.pastes.get(1), PASTED);
  assert.equal(y.files.length, 1);
});

test("a server's form takes no words from the box: they stay there as typed, the paste still folded", async () => {
  const pane = await asking({ fixture: 'elicitation.jsonl', until: Infinity });
  const c = fillBox(pane);
  await c.submit(pane.cx);
  await pane.cx.settle();
  assert.deepEqual(pane.answers(), []);
  assert.equal(c.text(), 'no, run this instead: [Pasted text #1 +20 lines]');
  assert.equal(c.pastes.get(1), PASTED);
  assert.equal(c.files.length, 1);
  assert.match(pane.v.error, /Fill in the form/);
});
