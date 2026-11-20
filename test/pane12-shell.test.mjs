// tools/test.sh node test/pane12-shell.test.mjs
// 7C3: a "!" line whose send failed was put back into the box over whatever was typed
// there during the wait (most of a minute over a link that hangs). The box that was typed
// in is the person's now: the line is not put there and not joined to it (the words
// would run as part of the line), it is where ↑ brings it back, and one line says so.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, LOST } from './stubs/far.mjs';
import { holdClock, logged, realPane, settled } from './stubs/pane.mjs';

holdClock();

const LINE = '!make test';
const WORDS = 'and then look at the failing test in foo.test.ts';
const lines = far => far.asked.filter(a => a.op === 'bash');

// Enter on a "!" line whose answer never comes, and words typed in the box meanwhile.
async function typedSince() {
  const said = { answer: LOST };
  const far = farSide({ ops: { bash: () => said.answer } });
  const { v, cx } = await realPane();
  const c = v.composer;
  c.input.text = LINE;
  const enter = c.submit(cx, { person: true });
  await settled();
  assert.equal(c.text(), '', 'the box is free while the line is on its way');
  c.input.text = WORDS;
  c.changed(cx);
  v.session.tick(Date.now() + 60000); // the call's own deadline: no answer
  await enter;
  return { far, v, cx, c, said };
}

test('a "!" line that failed leaves what was typed since as it is, and says where the line is', async () => {
  const { v, c } = await typedSince();
  assert.equal(c.text(), WORDS, 'not the line, and not the two joined');
  assert.match(v.error, /^Not run: no answer/);
  assert.match(v.error, /↑/);
  assert.equal(c.sent[0], LINE);
});

test('the line says so while the person types on, and goes with the words', async () => {
  const { v, cx, c } = await typedSince();
  c.input.text = `${WORDS} too`;
  c.changed(cx);
  assert.match(
    v.error,
    /^Not run: no answer/,
    'a key typed does not take the line away'
  );
  c.input.text = '';
  c.changed(cx);
  assert.equal(v.error, null);
});

test('↑ in the emptied box brings the line back, and Enter sends the same one', async () => {
  const { far, cx, c, said } = await typedSince();
  c.input.text = '';
  c.changed(cx);
  c.listKey('up', cx);
  await cx.settle();
  await settled();
  assert.equal(c.text(), LINE);
  said.answer = { ok: true, again: true };
  await c.submit(cx, { person: true });
  const [first, second] = lines(far);
  assert.equal(
    second.uuid,
    first.uuid,
    'a daemon that has the line does not run it twice'
  );
  assert.equal(c.text(), '');
});

test('when the log shows that the line ran after all, the words stay and the line about it goes', async () => {
  const { far, v, cx, c } = await typedSince();
  logged(v, cx, 'u', {
    type: 'bash',
    uuid: lines(far)[0].uuid,
    out: 'o1',
    command: 'make test',
  });
  v.render(cx);
  cx.elapse(0);
  assert.equal(c.text(), WORDS);
  assert.equal(v.error, null);
});

test('with a file attached since, the line is not put under it either', async () => {
  const said = { answer: LOST };
  farSide({ ops: { bash: () => said.answer } });
  const { v, cx } = await realPane();
  const c = v.composer;
  c.input.text = LINE;
  const enter = c.submit(cx, { person: true });
  await settled();
  c.reattach({ there: '/far/shot.png', path: '/w/shot.png' });
  v.session.tick(Date.now() + 60000);
  await enter;
  // (With a file the line would go to Claude as words.)
  assert.equal(c.text(), '');
  assert.equal(c.sent[0], LINE);
  assert.match(v.error, /↑/);
});

test('into a box that is still empty the line comes back as before', async () => {
  farSide({ ops: { bash: () => LOST } });
  const { v, cx } = await realPane();
  const c = v.composer;
  c.input.text = LINE;
  const enter = c.submit(cx, { person: true });
  await settled();
  v.session.tick(Date.now() + 60000);
  await enter;
  assert.equal(c.text(), LINE);
  assert.match(c.error, /^Not run: no answer/);
});
