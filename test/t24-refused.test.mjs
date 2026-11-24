// tools/test.sh node test/t24-refused.test.mjs
// 24T6 (pass 24's tests lens): Enter on a command of the terminal's Claude Code clears
// the box and asks the far side to end Claude Code here; where that is refused, his
// line is his again (composer.js `inTerminal`). The asking takes as long as the far
// side takes, and the box is his meanwhile: what he typed there by the time the
// refusal comes stays, and the refused line is where ↑ finds it. With the one
// condition gone his new words were replaced by the line that was refused.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { terminalPane } from './stubs/term24.mjs';

// (25W6: it ended "Try again in a moment.")
const STILL =
  'Not opened in a terminal: Claude Code is still running here. Press Enter again in a moment.';
// (25W6: where he typed something else meanwhile, "Press Enter" would be over other
// words: the sentence says where his line is.)
const KEPT =
  'Not opened in a terminal: Claude Code is still running here. Your line is kept: ↑ in an empty box brings it back.';

// A pane whose far side answers the hand-over when the test lets it.
async function asked(t) {
  let answer;
  const m = await terminalPane(t, {
    far: { ops: { stop: () => new Promise(resolve => (answer = resolve)) } },
  });
  m.type('/ship high');
  await m.enter();
  await m.over();
  // (The box is empty while the far side is asked, and nothing is opened yet.)
  assert.equal(m.c.text(), '');
  assert.deepEqual(m.asked(), ['status', 'stop']);
  assert.deepEqual(m.app, []);
  return { m, refuse: () => answer({ ok: true, gone: false }) };
}

test('24T6: refused while the box is still empty: his line is back in it, under the sentence', async t => {
  const { m, refuse } = await asked(t);
  refuse();
  await m.over();
  assert.equal(m.c.text(), '/ship high');
  assert.equal(m.line(), STILL);
  assert.deepEqual(m.app, []);
});

test('24T6: he typed something while the far side was asked, and the refusal comes: what he typed stays, the sentence is said, and nothing is opened', async t => {
  const { m, refuse } = await asked(t);
  m.type('and then the tests');
  refuse();
  await m.over();
  assert.equal(m.c.text(), 'and then the tests');
  assert.equal(m.line(), KEPT);
  assert.deepEqual(m.app, []);
  assert.deepEqual(m.hc(), []);
  // (The refused line is not lost: it is the newest of what ↑ walks.)
  assert.equal(m.c.sent[0], '/ship high');
});
