// tools/test.sh node
// A click answers a card no sooner than a key does. A card arrives where the last rows of
// the conversation were, and the next card where the one before stood: a click aimed at a
// fold, or the second click of two, landed on "Allow once". In a card's first moment
// (asks.js FRESH_MS) a click on what says yes is not taken; its "no" always is. The folder
// question is answered the same way. On a real pane: only clicks and what goes out.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, holdClock, realPane } from './stubs/pane.mjs';
import { click } from './stubs/tree.mjs';

const { apply, applyLines } = await import('../mod/store.js');

holdClock();

const RULE = {
  type: 'addRules',
  behavior: 'allow',
  destination: 'localSettings',
  rules: [{ toolName: 'Bash', ruleContent: 'echo one > a.txt' }],
};

// A pane whose card was drawn `shown` ms ago.
async function asking({ shown = 10, ...which } = {}) {
  const pane = await askingPane(which);
  pane.draw();
  pane.cx.elapse(shown);
  // A click on anything of the pane, by its whole id.
  pane.at = async id => {
    await click(pane.draw(), id, pane.cx);
    await pane.cx.settle();
  };
  return pane;
}

test('a click in the first moment: "Allow once" and "Always allow" are not taken, 600 ms later they are', async () => {
  for (const key of ['allow', 'always']) {
    const pane = await asking({ request: { permission_suggestions: [RULE] } });
    await pane.click(key);
    assert.deepEqual(pane.answers(), [], `${key}, 10 ms after the card came`);
    assert.equal(pane.open(), true, 'the card still waits');
    pane.cx.elapse(588);
    await pane.click(key);
    assert.deepEqual(pane.answers(), [], `${key}, at 598 ms`);
    pane.cx.elapse(2);
    await pane.click(key);
    assert.equal(pane.answers().length, 1, `${key}, at 600 ms`);
    assert.equal(pane.answers()[0].behavior, 'allow');
  }
});

test('a click in the first moment: "Deny" is taken at once', async () => {
  const pane = await asking({ request: { permission_suggestions: [RULE] } });
  await pane.click('deny');
  assert.equal(pane.answers().length, 1);
  assert.equal(pane.answers()[0].behavior, 'deny');
});

test('a click in the first moment: a plan is not approved, and the mode is not changed; "Keep planning" is taken', async () => {
  for (const key of ['approve', 'accept-edits']) {
    const pane = await asking({ fixture: 'plan.jsonl', until: 89 });
    await pane.click(key);
    assert.deepEqual(pane.answers(), [], key);
    pane.cx.elapse(600);
    await pane.click(key);
    assert.equal(pane.answers().length, 1, key);
  }
  const no = await asking({ fixture: 'plan.jsonl', until: 89 });
  await no.click('deny');
  assert.equal(no.answers()[0].behavior, 'deny');
});

test('a click in the first moment: no option of a question is picked and no answer sent; "Skip" is taken', async () => {
  const pane = await asking({ fixture: 'question.jsonl', until: 117 });
  const { v, ask } = pane;
  const option = (qi, oi) => `${v.key}-q-${ask.id}-${qi}-${oi}`;
  await pane.at(option(0, 0));
  assert.deepEqual(v.asks.state(ask).picked.get(0) ?? [], [], 'nothing picked');
  pane.cx.elapse(600);
  await pane.at(option(0, 0));
  await pane.at(option(1, 0));
  assert.deepEqual(v.asks.state(ask).picked.get(0), [0]);
  // The keyboard brought to it starts its first moment again: "Answer" waits as well.
  v.asks.focus(ask);
  await pane.click('submit');
  assert.deepEqual(pane.answers(), []);
  pane.cx.elapse(600);
  await pane.click('submit');
  assert.equal(pane.answers().length, 1);
  assert.equal(pane.answers()[0].behavior, 'allow');
  // One question with one choice is answered by the click on it: not in its first moment.
  const one = await asking({ fixture: 'question.jsonl', until: 117 });
  one.ask.request.input.questions.length = 1;
  await one.at(`${one.v.key}-q-${one.ask.id}-0-1`);
  assert.deepEqual(one.answers(), []);
  await one.click('skip');
  assert.equal(one.answers().length, 1);
  assert.equal(one.answers()[0].behavior, 'deny');
});

test('a click in the first moment: a server\'s form is not sent; "Decline" is taken', async () => {
  const pane = await asking({ fixture: 'elicitation.jsonl', until: Infinity });
  const { v, ask } = pane;
  // (Whatever the form needs is in it: only the moment decides.)
  const sent = v.asks.submitForm;
  let forms = 0;
  v.asks.submitForm = (...args) => {
    forms += 1;
    return sent.apply(v.asks, args);
  };
  await pane.at(`${v.key}-el-${ask.id}-send`);
  assert.equal(forms, 0);
  pane.cx.elapse(600);
  await pane.at(`${v.key}-el-${ask.id}-send`);
  assert.equal(forms, 1);
  const no = await asking({ fixture: 'elicitation.jsonl', until: Infinity });
  await no.at(`${no.v.key}-el-${no.ask.id}-decline`);
  assert.deepEqual(no.answers(), [{ action: 'decline' }]);
});

test('the second click of two does not answer the card that came under the first', async () => {
  const pane = await asking({ shown: 1000 });
  await pane.click('allow');
  assert.equal(pane.answers().length, 1);
  // The recording goes on to its next request (permission.jsonl: line 104), which is
  // drawn where the first card stood.
  applyLines(
    pane.v.session.state,
    fs
      .readFileSync(
        new URL('../fixtures/permission.jsonl', import.meta.url),
        'utf8'
      )
      .split('\n')
      .filter(line => {
        const s = Number(/^\{"s":(\d+)/.exec(line)?.[1] ?? 0);
        return s > 86 && s <= 104;
      })
      .join('\n')
  );
  pane.v.changed(pane.cx);
  const next = pane.v.session.state.asks[0];
  assert.ok(next && next.id !== pane.ask.id, 'another card waits');
  const allow = `${pane.v.key}-ask-${next.id}-allow`;
  pane.draw();
  pane.cx.elapse(150);
  await pane.at(allow);
  assert.equal(pane.answers().length, 1, 'the second click, 150 ms later');
  pane.cx.elapse(600);
  await pane.at(allow);
  assert.equal(pane.answers().length, 2);
});

test('a form that waited behind another card is in its first moment when it comes on show', async () => {
  const form = await askingPane({ fixture: 'elicitation.jsonl', until: Infinity });
  const pane = await asking({ shown: 1000 });
  const { v, cx } = pane;
  // The form arrives behind the card (its fields are made then), and waits there a while,
  // a draft in the box: the keyboard goes to the draft when the card is answered.
  v.session.state.asks.push(form.ask);
  v.changed(cx);
  v.composer.input.focus();
  v.composer.input.set_value('wait');
  pane.draw();
  cx.elapse(5000);
  let forms = 0;
  v.asks.submitForm = async () => {
    forms += 1;
  };
  await pane.click('allow');
  assert.equal(pane.answers().length, 1);
  assert.equal(v.session.state.asks[0], form.ask, 'the form is on show');
  // The second click of two, on the "Send" that came under "Allow once".
  pane.draw();
  cx.elapse(150);
  await pane.at(`${v.key}-el-${form.ask.id}-send`);
  assert.equal(forms, 0);
  cx.elapse(600);
  await pane.at(`${v.key}-el-${form.ask.id}-send`);
  assert.equal(forms, 1);
});

// -- the folder question ----------------------------------------------------------------------------

const FOLDER = '/w/clone';

async function untrusted() {
  const far = farSide();
  const { v, cx } = await realPane();
  v.composer.input.focus();
  const s = v.session.state;
  apply(s, {
    s: s.seq + 1,
    t: Date.now(),
    k: 'b',
    d: { type: 'untrusted', cwd: FOLDER },
  });
  v.changed(cx);
  const at = async id => {
    await click(v.render(cx), `${v.key}-${id}`, cx);
    await cx.settle();
  };
  return {
    v,
    cx,
    at,
    trusted: () => far.asked.filter(a => a.op === 'trust').map(a => a.cwd),
  };
}

test('"Trust and start" takes no click in the question\'s first moment; "Cancel" does', async () => {
  const pane = await untrusted();
  assert.equal(pane.v.sheet?.what, 'trust');
  pane.cx.elapse(10);
  await pane.at('trust-yes');
  assert.deepEqual(pane.trusted(), []);
  assert.equal(pane.v.sheet?.what, 'trust', 'the question still waits');
  pane.cx.elapse(590);
  await pane.at('trust-yes');
  assert.deepEqual(pane.trusted(), [FOLDER]);

  const no = await untrusted();
  no.cx.elapse(10);
  await no.at('trust-no');
  assert.equal(no.v.sheet, null);
  assert.deepEqual(no.trusted(), []);
});
