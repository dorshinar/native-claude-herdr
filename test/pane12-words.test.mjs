// tools/test.sh node test/pane12-words.test.mjs
// 7C7: a "no" with words whose answer "did not get through" gives the words back to the
// box (pane11-words). Often it did get through and only its reply was lost: the log then
// shows the call denied with those words, and the box's copy stayed. Sent from there,
// Claude got the words a second time. The copy goes once the log shows what Claude Code
// made of the call with the answer, as long as nobody changed it: as a message's copy
// does (composer.js `settleUnsent`).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { askingPane, holdClock, logged, settled } from './stubs/pane.mjs';

holdClock();

const WORDS = 'no: do it in smaller steps, first the parser, then the tests';
const REFUSED = { ok: false, error: 'the socket closed' };

// A pane at a card whose answer the test lets through or not: `answer(reply)`.
async function asking() {
  let answer = null;
  const pane = await askingPane({
    far: { ops: { respond: () => new Promise(resolve => (answer = resolve)) } },
  });
  pane.v.changed(pane.cx);
  pane.draw();
  pane.cx.elapse(1000); // (the card's first moment is over)
  return Object.assign(pane, {
    async answer(reply) {
      for (let i = 0; i < 300 && !answer; i += 1) await settled(1);
      answer?.(reply);
      answer = null;
      await pane.cx.settle();
      await settled();
    },
    // A frame of the app (the box looks at the log when the pane is drawn), and the
    // moment after.
    frame() {
      pane.v.render(pane.cx);
      pane.cx.elapse(0);
    },
  });
}

// A "no" with the words, whose answer fails: the card is back, the words are in the box.
async function givenBack() {
  const pane = await asking();
  const { v, cx } = pane;
  v.composer.setText(WORDS, cx);
  const going = v.composer.submit(cx, { person: true });
  await settled();
  await pane.answer(REFUSED);
  await going;
  assert.equal(pane.open(), true, 'the card is back');
  assert.equal(v.composer.text(), WORDS, 'with the words');
  assert.match(v.error, /^Answer not sent: /);
  return pane;
}

// The log's own copies: the answer that arrived after all, and what Claude Code made of
// the call (`said`: the words it was refused with; null: it ran).
function arrived({ v, cx, ask }, said) {
  logged(v, cx, 'u', {
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: ask.id,
      response: { behavior: said === null ? 'allow' : 'deny' },
    },
  });
  logged(v, cx, 'c', {
    type: 'user',
    message: {
      role: 'user',
      content: [
        said === null
          ? { type: 'tool_result', tool_use_id: ask.toolId, content: 'done' }
          : {
              type: 'tool_result',
              tool_use_id: ask.toolId,
              is_error: true,
              content: `The user doesn't want to proceed with this tool use. The tool use was rejected. The user said:\n${said}`,
            },
      ],
    },
  });
}

test("the words were given back, and the log then shows the call denied with them: the box's copy goes", async () => {
  const pane = await givenBack();
  const { v } = pane;
  arrived(pane, WORDS);
  pane.frame();
  assert.equal(pane.open(), false);
  assert.equal(v.session.state.tools.get(pane.ask.toolId).feedback, WORDS);
  assert.equal(
    v.composer.text(),
    '',
    'Claude has the words: not a second time from the box'
  );
  assert.equal(
    v.error,
    null,
    'and the line that said they did not get through'
  );
});

test('…with what was typed under them since: only the words that arrived go', async () => {
  const pane = await asking();
  const { v, cx } = pane;
  const c = v.composer;
  c.setText(WORDS, cx);
  const going = c.submit(cx, { person: true });
  await settled();
  c.setText('and then the docs', cx); // (typed while the answer was out)
  await pane.answer(REFUSED);
  await going;
  assert.equal(c.text(), `${WORDS}\nand then the docs`);
  arrived(pane, WORDS);
  pane.frame();
  assert.equal(c.text(), 'and then the docs');
});

test('…changed since they came back, the box keeps its words', async () => {
  const pane = await givenBack();
  const { v, cx } = pane;
  v.composer.setText(`${WORDS}, and the docs last`, cx);
  arrived(pane, WORDS);
  pane.frame();
  assert.equal(v.composer.text(), `${WORDS}, and the docs last`);
});

test('the card that came back is answered with a yes: the words never arrived, and stay', async () => {
  const pane = await givenBack();
  const { v, cx } = pane;
  cx.elapse(1000); // (the card that came back is past its first moment)
  const yes = pane.click('allow');
  await pane.answer({ ok: true });
  await yes;
  assert.equal(pane.answers().at(-1).behavior, 'allow');
  arrived(pane, null);
  pane.frame();
  assert.equal(v.composer.text(), WORDS);
});

test('the call ran after all (allowed from elsewhere): the words reached nobody, and stay', async () => {
  const pane = await givenBack();
  arrived(pane, null);
  pane.frame();
  assert.equal(pane.v.composer.text(), WORDS);
});

test('Claude Code ended before it had the answer: the words stay in the box', async () => {
  const pane = await givenBack();
  const { v, cx } = pane;
  logged(v, cx, 'b', { type: 'exit', code: 1 });
  pane.frame();
  assert.equal(v.composer.text(), WORDS);
});
