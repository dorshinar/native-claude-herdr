// tools/test.sh node test/c25-once.test.mjs
// 24S5: a card is answered ONCE. `Asks.answer` (and a form's Send, a question card's
// Submit, the decline of a server's request) asked for a card that waits no more, or
// whose answer is on its way, answers nothing and says nothing.
// The paths a person reaches it by: a double click (the second click lands on the
// drawing of before the answer: the frame after it has no card), two presses of a key
// spawned before the first ran, a click on a card that another pane of the same
// conversation answered a moment ago (the log closed it, the frame has not come), a
// click on the drawing of a request that was taken back while a new one came under
// its id.
// What the second answer did: the daemon had the question no more and said so
// (bridge.py `op_respond`: `{ok: false, error: ANSWERED, over: true}`: the stand-in
// below answers exactly that to a second `respond` of one id), and the pane wrote
// "Not answered: the question was already answered (or taken back)." over his own
// answer that had counted; after a "no" with words it also put the words, which
// Claude had, back in the box.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { cardPane, form } from './stubs/cards24-pane.mjs';
import { logged, settled } from './stubs/pane.mjs';
import { click } from './stubs/tree.mjs';

const BASH = {
  subtype: 'can_use_tool',
  tool_name: 'Bash',
  input: { command: 'ls -la', description: 'List' },
  tool_use_id: 'toolu_once',
};
// The daemon's side: the first `respond` of a request is taken, any further one is
// told that the question waits no more (bridge.py `op_respond`, `ANSWERED`).
// `slow`: the first answer is on its way until `far.arrive()` (a link that takes a
// second: the second click of two lands while it is out).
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
// What stands above the box, and everything drawn.
const wrong = pane =>
  [pane.v.error ?? '', ...pane.said()].filter(text =>
    /Not answered|already answered|back in the box|no longer waits|not sent/i.test(
      String(text)
    )
  );
const idOf = (pane, tail) => pane.ids().find(x => x.endsWith(tail));

test('a double click on "Allow once": one answer, and no line says it was not answered', async t => {
  const far = once({ slow: true });
  const pane = await cardPane(t, BASH, { far });
  const drawn = pane.draw();
  const at = idOf(pane, '-allow');
  // (Both clicks on the one drawing: no frame comes between them, and the first
  // answer is still on its way at the second.)
  const first = click(drawn, at, pane.cx);
  await pane.cx.settle();
  const second = click(drawn, at, pane.cx);
  await pane.cx.settle();
  far.arrive();
  await Promise.all([first, second]);
  await calm(pane);
  assert.deepEqual(pane.answers(), [{ behavior: 'allow' }]);
  assert.deepEqual(wrong(pane), []);
  assert.equal(
    pane.side.asked.filter(a => a.op === 'respond').length,
    1,
    'nothing was asked of the daemon a second time'
  );
});

test('a "no" with words, clicked twice: the words go once and are not back in the box', async t => {
  const pane = await cardPane(t, BASH, { far: once() });
  pane.v.composer.setText('not in this folder', pane.cx);
  await pane.cx.settle();
  const drawn = pane.draw();
  const at = idOf(pane, '-deny');
  await click(drawn, at, pane.cx);
  await click(drawn, at, pane.cx);
  await calm(pane);
  const answers = pane.answers();
  assert.equal(answers.length, 1, JSON.stringify(answers));
  assert.equal(answers[0].behavior, 'deny');
  assert.ok(
    JSON.stringify(answers[0]).includes('not in this folder'),
    JSON.stringify(answers[0])
  );
  assert.equal(pane.v.composer.text(), '');
  assert.deepEqual(wrong(pane), []);
});

test('the door asked twice before the first answer ran (two presses, both spawned): one answer', async t => {
  const pane = await cardPane(t, BASH, { far: once() });
  const { v, cx, ask } = pane;
  const both = [
    v.asks.answer(ask, 'allow', cx),
    v.asks.answer(ask, 'deny', cx),
  ];
  await Promise.all(both);
  await calm(pane);
  assert.deepEqual(pane.answers(), [{ behavior: 'allow' }]);
  assert.deepEqual(wrong(pane), []);
  // And asked again once everything is over: nothing.
  await v.asks.answer(ask, 'allow', cx);
  await v.asks.digit(ask, 1, cx);
  await calm(pane);
  assert.equal(pane.answers().length, 1);
  assert.deepEqual(wrong(pane), []);
});

test('another pane answered it; a click on the drawing that still stands answers nothing and says nothing', async t => {
  const pane = await cardPane(t, BASH, { far: once() });
  const drawn = pane.draw();
  const at = idOf(pane, '-allow');
  const no = idOf(pane, '-deny');
  // The log's copy of the other pane's answer (store.js `fromPane`).
  logged(pane.v, pane.cx, 'u', {
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: pane.id,
      response: { behavior: 'deny', message: 'no' },
    },
  });
  await click(drawn, at, pane.cx);
  await click(drawn, no, pane.cx);
  await calm(pane);
  assert.deepEqual(pane.answers(), []);
  assert.deepEqual(wrong(pane), []);
});

test('a request that came under the id of one taken back is not answered by the old card', async t => {
  const pane = await cardPane(t, BASH, { far: once() });
  const { v, cx } = pane;
  const drawn = pane.draw();
  const at = idOf(pane, '-allow');
  const no = idOf(pane, '-deny');
  logged(v, cx, 'c', { type: 'control_cancel_request', request_id: pane.id });
  logged(v, cx, 'c', {
    type: 'control_request',
    request_id: pane.id,
    request: {
      ...BASH,
      input: { command: 'rm -rf /w', description: 'Clean' },
      tool_use_id: 'toolu_other',
    },
  });
  // (The old drawing: its buttons hold the request that was taken back.)
  await click(drawn, at, cx);
  await click(drawn, no, cx);
  await calm(pane);
  assert.deepEqual(pane.answers(), []);
  assert.deepEqual(wrong(pane), []);
  // The new card is there, and its own button answers it.
  assert.ok(pane.said().join('\n').includes('rm -rf /w'));
  // (Past its first moment, in which a card takes no yes.)
  cx.elapse(1000);
  await pane.click('-allow');
  assert.deepEqual(pane.answers(), [{ behavior: 'allow' }]);
});

test("a form's Send pressed twice: one answer, and what was typed is not back in the box", async t => {
  const pane = await cardPane(
    t,
    form({ name: { type: 'string', title: 'Name' } }, { required: ['name'] }),
    { far: once() }
  );
  pane.type('name', 'Dor');
  const { v, cx, ask } = pane;
  await Promise.all([v.asks.submitForm(ask, cx), v.asks.submitForm(ask, cx)]);
  await calm(pane);
  assert.deepEqual(pane.answers(), [
    { action: 'accept', content: { name: 'Dor' } },
  ]);
  assert.equal(v.composer.text(), '');
  assert.deepEqual(wrong(pane), []);
  // Nor is it declined or cancelled after it was sent.
  await v.asks.respond(ask, { action: 'decline' }, cx);
  v.asks.deny(ask, cx);
  await calm(pane);
  assert.equal(pane.answers().length, 1);
  assert.deepEqual(wrong(pane), []);
});

test("a question card's answer sent twice: one answer", async t => {
  const pane = await cardPane(
    t,
    {
      subtype: 'can_use_tool',
      tool_name: 'AskUserQuestion',
      input: {
        questions: [
          {
            question: 'Which?',
            header: 'Pick',
            multiSelect: true,
            options: [
              { label: 'One', description: 'the first' },
              { label: 'Two', description: 'the second' },
            ],
          },
        ],
      },
      tool_use_id: 'toolu_q',
    },
    { far: once() }
  );
  const { v, cx, ask } = pane;
  v.asks.pickOption(ask, 0, 1, cx);
  await Promise.all([
    v.asks.submitQuestions(ask, cx),
    v.asks.submitQuestions(ask, cx),
  ]);
  await calm(pane);
  assert.equal(pane.answers().length, 1, JSON.stringify(pane.answers()));
  assert.deepEqual(wrong(pane), []);
});

test('an answer that did not get through leaves the card open, and it is answered once more', async t => {
  let failed = false;
  const pane = await cardPane(t, BASH, {
    far: {
      ops: {
        respond: () => {
          if (failed) return { ok: true };
          failed = true;
          return { ok: false, error: 'the link dropped' };
        },
      },
    },
  });
  await pane.click('-allow');
  await calm(pane);
  // (Asked of the daemon once, refused: the card is back, with its line.)
  assert.equal(pane.side.asked.filter(a => a.op === 'respond').length, 1);
  assert.ok(pane.has('-allow'), pane.ids().join(' '));
  pane.cx.elapse(1000);
  await pane.click('-allow');
  await calm(pane);
  assert.equal(pane.side.asked.filter(a => a.op === 'respond').length, 2);
  assert.ok(!pane.has('-allow'));
});
