// tools/test.sh node test/t25-once.test.mjs
// 25T5, the two lines of `Asks` (mod/asks.js) whose mutants lived every test of 24S5
// (test/c25-once.test.mjs): "a card is answered once" has two halves there, and each
// was held only where the other also held.
//
// `answer`'s own look at `waits` (the lens' c05, "the least sure"). `respond` asks
// `waits` too, so without the first look no second answer leaves; but BEFORE `respond`
// is asked, `answer` has done this with a "no": taken the box's words of that moment
// (`forNo`), emptied the box of them and kept them beside the draft as words on their
// way with the card (`wordsUsed`); and AFTER `respond` refused it gives back every
// word kept for the card (`wordsHome`): the ones it just took, and the ones the FIRST
// "no" took, which are on their way to Claude or with it. So:
//   - a "no" with words clicked twice over a link that takes a moment: the words Claude
//     is getting are back in the box under "This question no longer waits for an
//     answer. Your words are back in the box." (Enter then sends them a second time);
//   - another pane answered the card, he typed on, and a "no" lands on the drawing
//     that still stands: his draft is taken, put back, and the same line is said of it.
// c25's test of the double "no" let the first answer arrive before the second click.
//
// `waits`' second clause, "no answer of its id is on its way" (c01). An answer drops
// its card from the asks at once, so the clause is asked only of ANOTHER card under
// the same id: the request taken back and asked again under its id (c25-once's last
// path), or the log read anew, while the first answer is still out. Without it a
// second answer leaves for the id; the daemon takes one and tells the other "already
// answered", and the pane writes that over an answer that counted.
// NOTHING LIVE BACKS that a request comes again under an id whose answer is on its
// way; the stand-in daemon here takes every answer and only counts them.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { cardPane } from './stubs/cards24-pane.mjs';
import { logged, settled } from './stubs/pane.mjs';
import { click } from './stubs/tree.mjs';

const BASH = {
  subtype: 'can_use_tool',
  tool_name: 'Bash',
  input: { command: 'ls -la', description: 'List' },
  tool_use_id: 'toolu_t25',
};
// The daemon's side, as bridge.py `op_respond` has it: the first `respond` of a request
// is taken, any further one is told that the question waits no more. `slow`: the first
// answer is on its way until `arrive()`.
const once = ({ slow = false } = {}) => {
  const taken = new Set();
  let arrive = null;
  const there = slow ? new Promise(done => (arrive = done)) : null;
  return {
    arrive: () => arrive?.(),
    ops: {
      respond: async cmd => {
        if (taken.has(cmd.request_id))
          return {
            ok: false,
            error: 'the question was already answered (or taken back)',
            over: true,
          };
        taken.add(cmd.request_id);
        await there;
        return { ok: true };
      },
    },
  };
};
const calm = async pane => {
  await pane.cx.settle();
  await settled();
  await pane.cx.settle();
};
// What stands above the box, and everything drawn, that says an answer went wrong.
const wrong = pane =>
  [pane.v.error ?? '', ...pane.said()].filter(text =>
    /Not answered|already answered|back in the box|no longer waits|not sent/i.test(
      String(text)
    )
  );
const idOf = (pane, tail) => pane.ids().find(x => x.endsWith(tail));

test('a "no" with words, clicked twice while the first answer is still on its way: the words go once, are not back in the box, and no line says they are', async t => {
  const far = once({ slow: true });
  const pane = await cardPane(t, BASH, { far });
  pane.v.composer.setText('not in this folder', pane.cx);
  await pane.cx.settle();
  const drawn = pane.draw();
  const at = idOf(pane, '-deny');
  // (Both clicks on the one drawing; the first answer is out at the second.)
  const first = click(drawn, at, pane.cx);
  await pane.cx.settle();
  assert.equal(
    pane.v.composer.text(),
    '',
    'the test: the first "no" took the words'
  );
  const second = click(drawn, at, pane.cx);
  await pane.cx.settle();
  assert.equal(
    pane.v.composer.text(),
    '',
    'the words of a "no" that is on its way are in the box again'
  );
  assert.deepEqual(wrong(pane), []);
  far.arrive();
  await Promise.all([first, second]);
  await calm(pane);
  const answers = pane.answers();
  assert.equal(answers.length, 1, JSON.stringify(answers));
  assert.ok(
    JSON.stringify(answers[0]).includes('not in this folder'),
    JSON.stringify(answers[0])
  );
  assert.equal(pane.v.composer.text(), '');
  assert.deepEqual(wrong(pane), []);
});

test('another pane answered the card and he typed on: a "no" on the drawing that still stands takes nothing from the box and says nothing of it', async t => {
  const pane = await cardPane(t, BASH, { far: once() });
  const { v, cx } = pane;
  const drawn = pane.draw();
  const no = idOf(pane, '-deny');
  // The log's copy of the other pane's answer (store.js `fromPane`).
  logged(v, cx, 'u', {
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: pane.id,
      response: { behavior: 'allow' },
    },
  });
  v.composer.setText('and then run the tests', cx);
  await cx.settle();
  // What the box is given from here on: nothing may empty it, even for a moment.
  const texts = [];
  const set = v.composer.setText.bind(v.composer);
  v.composer.setText = (text, ...rest) => {
    texts.push(text);
    return set(text, ...rest);
  };
  const clear = v.composer.clearText.bind(v.composer);
  v.composer.clearText = (...rest) => {
    texts.push('');
    return clear(...rest);
  };
  await click(drawn, no, cx);
  await calm(pane);
  assert.deepEqual(pane.answers(), []);
  assert.equal(v.composer.text(), 'and then run the tests');
  assert.deepEqual(texts, [], 'the box was emptied and filled again');
  assert.deepEqual(wrong(pane), []);
});

test('a request comes again under the id of an answer that is still on its way: its card is not answered while that answer is out, and is once it is in', async t => {
  // (A daemon that takes every answer: how many leave is what is asked.)
  let arrive = null;
  let asked = 0;
  const far = {
    ops: {
      respond: async () => {
        asked += 1;
        if (asked === 1) await new Promise(done => (arrive = done));
        return { ok: true };
      },
    },
  };
  const pane = await cardPane(t, BASH, { far });
  const { v, cx } = pane;
  const first = pane.click('-allow');
  await cx.settle();
  assert.equal(asked, 1, 'the test: the first answer is out');
  // The request is taken back and asked again under its id (as c25-once has it), the
  // first answer still on its way.
  logged(v, cx, 'c', { type: 'control_cancel_request', request_id: pane.id });
  logged(v, cx, 'c', {
    type: 'control_request',
    request_id: pane.id,
    request: { ...BASH, tool_use_id: 'toolu_t25_again' },
  });
  cx.elapse(1000); // (past the new card's first moment)
  assert.ok(pane.has('-allow'), 'the test: the card stands again');
  await click(pane.draw(), idOf(pane, '-allow'), cx);
  await cx.settle();
  await settled();
  assert.equal(
    asked,
    1,
    'a second answer left for an id whose answer is on its way'
  );
  assert.ok(pane.has('-allow'), 'and its card still waits');
  // The first answer is in: the card is answered by its own button.
  arrive();
  await first;
  await calm(pane);
  cx.elapse(1000);
  await pane.click('-allow');
  await calm(pane);
  assert.equal(asked, 2);
  assert.deepEqual(wrong(pane), []);
});
