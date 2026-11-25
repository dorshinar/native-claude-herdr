// tools/test.sh node test/agents8-feedback.test.mjs
// 6C7: a "no" with words is noted on the call's row at once ("You said: …"), before the
// answer is sent. An answer that did not get through brings the card back, and the words
// stayed on the row: answered again with a plain "no" (the words, back in the box, were
// taken out), the row went on saying what was never sent, for good (the log's own word
// for a denial does not replace one that is there). The words of an answer that failed
// are the row's no longer.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { askingPane, holdClock, logged, settled } from './stubs/pane.mjs';

const { headNotes } = await import('../mod/rowparts.js');

holdClock();

const WORDS = 'no: do it in smaller steps';
const REFUSED = { ok: false, error: 'the socket closed' };
// The log's word on a call the person refused: what Claude was told, as Claude Code
// writes it (`said`: the words that went with the "no", when there were any).
const refusal = (toolId, said = null) => ({
  type: 'user',
  message: {
    role: 'user',
    content: [
      {
        type: 'tool_result',
        tool_use_id: toolId,
        is_error: true,
        content: said
          ? `The user doesn't want to proceed with this tool use. The tool use was rejected. The user said:\n${said}`
          : "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.",
      },
    ],
  },
  tool_result_meta: {
    non_execution_kind: 'denied',
    ...(said ? { user_feedback: said } : {}),
  },
});

// A pane at a card whose answer the test lets through or not: `answer(reply)`.
async function asking() {
  let answer = null;
  const pane = await askingPane({
    far: { ops: { respond: () => new Promise(resolve => (answer = resolve)) } },
  });
  pane.draw();
  pane.cx.elapse(1000); // (the card's first moment is over)
  const tool = pane.v.session.state.tools.get(pane.ask.toolId);
  return Object.assign(pane, {
    tool,
    async answer(reply) {
      for (let i = 0; i < 300 && !answer; i += 1) await settled(1);
      answer?.(reply);
      answer = null;
      await pane.cx.settle();
      await settled();
    },
  });
}

test('6C7: a "no" with words that did not get through leaves its words off the call\'s row; the plain "no" that follows says none', async () => {
  const pane = await asking();
  const { v, cx, tool } = pane;
  const c = v.composer;
  c.setText(WORDS, cx);
  const going = c.submit(cx, { person: true });
  await settled();
  assert.equal(tool.feedback, WORDS, 'noted at once, as before');
  await pane.answer(REFUSED);
  await going;
  assert.equal(pane.open(), true, 'the card is back');
  assert.equal(tool.state, 'asking');
  assert.equal(
    tool.feedback ?? null,
    null,
    'and its row says nothing of words'
  );
  // He takes the words out of the box and says a plain no.
  c.setText('', cx);
  const clicked = pane.click('deny');
  await pane.answer({ ok: true });
  await clicked;
  assert.equal(pane.answers().length, 2);
  assert.doesNotMatch(pane.answers()[1].message, /smaller steps/);
  // The log says the call was refused: its row says no words of the person's.
  logged(v, cx, 'c', refusal(pane.ask.toolId));
  assert.equal(tool.state, 'denied');
  assert.equal(headNotes(tool).said, '', 'what was never sent is not shown');
});

test('6C7: answered again with other words, the row says those; and words that got through stay', async () => {
  const pane = await asking();
  const { v, cx, tool } = pane;
  const c = v.composer;
  c.setText(WORDS, cx);
  const going = c.submit(cx, { person: true });
  await pane.answer(REFUSED);
  await going;
  // (The card is back, and its first moment starts again: 26H3, Enter with words
  // answers no card in it.)
  pane.draw();
  cx.elapse(1000);
  c.setText('no: ask me first', cx);
  c.submit(cx, { person: true });
  await pane.answer({ ok: true });
  assert.equal(tool.feedback, 'no: ask me first');
  logged(v, cx, 'c', refusal(pane.ask.toolId, 'no: ask me first'));
  assert.equal(headNotes(tool).said, 'You said: no: ask me first');
});

test('6C7: a "no" with words that got through at once is on the row as before', async () => {
  const pane = await asking();
  const { v, cx, tool } = pane;
  v.composer.setText(WORDS, cx);
  const going = v.composer.submit(cx, { person: true });
  await pane.answer({ ok: true });
  await going;
  assert.equal(tool.feedback, WORDS);
});
