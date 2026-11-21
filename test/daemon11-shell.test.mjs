// tools/test.sh node test/daemon11-shell.test.mjs
// 6D4: a "!" line whose answer was lost on the way read "Not run: no answer" although it
// ran, and Enter ran it a second time. It goes out under a uuid now, kept as a message's
// is when the send fails (`Session.unsent`): the same line sent again is the same line
// (the daemon answers `again`), and the box's copy goes when the log shows the line.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, LOST } from './stubs/far.mjs';
import { holdClock, logged, realPane, settled, unsent } from './stubs/pane.mjs';

holdClock();

const lines = far => far.asked.filter(a => a.op === 'bash');
// A frame of the app (the box looks at the log when the pane is drawn), and the moment after.
const frame = (v, cx) => {
  v.render(cx);
  cx.elapse(0);
};

// Enter on a "!" line whose answer never comes: the box as the pane leaves it.
async function lost(text = '!make test') {
  const said = { answer: LOST };
  const far = farSide({ ops: { bash: () => said.answer } });
  const { v, cx } = await realPane();
  v.composer.input.text = text;
  const enter = v.composer.submit(cx, { person: true });
  await settled();
  v.session.tick(Date.now() + 60000); // the call's own deadline: no answer
  await enter;
  return { far, v, cx, said };
}

test('a "!" line goes out under a name of its own, and comes back with it when no answer came', async () => {
  const { far, v } = await lost();
  assert.equal(lines(far).length, 1);
  assert.match(
    lines(far)[0].uuid,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/
  );
  assert.equal(lines(far)[0].command, 'make test');
  assert.equal(v.composer.text(), '!make test');
  assert.match(v.composer.error, /^Not run: no answer/);
  const { uuid, text, images, files } = unsent(v.session);
  assert.deepEqual({ uuid, text, images, files }, {
    uuid: lines(far)[0].uuid,
    text: '!make test',
    images: [],
    files: [],
  });
});

test('Enter on the same line sends the same one: the daemon that has it does not run it twice', async () => {
  const { far, v, cx, said } = await lost();
  said.answer = { ok: true, again: true };
  await v.composer.submit(cx, { person: true });
  const [first, second] = lines(far);
  assert.equal(second.uuid, first.uuid);
  assert.deepEqual(
    [v.composer.text(), v.composer.error, unsent(v.session)],
    ['', null, null]
  );
  // The next line is another one.
  v.composer.input.text = '!make test';
  await v.composer.submit(cx, { person: true });
  assert.notEqual(lines(far)[2].uuid, first.uuid);
});

test('a line that was changed since is another line', async () => {
  const { far, v, cx, said } = await lost();
  said.answer = { ok: true };
  v.composer.input.text = '!make test2';
  await v.composer.submit(cx, { person: true });
  assert.notEqual(lines(far)[1].uuid, lines(far)[0].uuid);
  assert.equal(lines(far)[1].command, 'make test2');
});

test('when the log shows the line, the box\'s copy and its "Not run" go', async () => {
  const { far, v, cx } = await lost();
  const uuid = lines(far)[0].uuid;
  // Another line's row changes nothing.
  logged(v, cx, 'u', {
    type: 'bash',
    uuid: 'another',
    out: 'o0',
    command: 'ls',
  });
  frame(v, cx);
  assert.equal(v.composer.text(), '!make test');
  logged(v, cx, 'u', { type: 'bash', uuid, out: 'o1', command: 'make test' });
  frame(v, cx);
  assert.deepEqual(
    [v.composer.text(), v.composer.error, unsent(v.session)],
    ['', null, null]
  );
  assert.equal(lines(far).length, 1);
});

test('typed on since, the box keeps its words: only the name is forgotten', async () => {
  const { far, v, cx } = await lost();
  v.composer.input.text = '!make test && echo done';
  assert.equal(unsent(v.session).uuid, lines(far)[0].uuid);
  logged(v, cx, 'u', {
    type: 'bash',
    uuid: lines(far)[0].uuid,
    out: 'o1',
    command: 'make test',
  });
  frame(v, cx);
  assert.deepEqual(
    [v.composer.text(), unsent(v.session)],
    ['!make test && echo done', null]
  );
});

test('a line the daemon refused did not run, and is sent again under the same name', async () => {
  const said = {
    answer: {
      ok: false,
      error:
        'this folder is not trusted yet: answer the question in the pane first',
    },
  };
  const far = farSide({ ops: { bash: () => said.answer } });
  const { v, cx } = await realPane();
  v.composer.input.text = '!ls';
  await v.composer.submit(cx, { person: true });
  assert.match(v.composer.error, /^Not run: this folder is not trusted yet/);
  said.answer = { ok: true };
  await v.composer.submit(cx, { person: true });
  assert.ok(lines(far)[0].uuid);
  assert.equal(lines(far)[1].uuid, lines(far)[0].uuid);
  assert.equal(v.composer.text(), '');
});

test('a message of the same words is no "!" line, and a "!" line no message', async () => {
  // (One `unsent` for both: told apart by their words, the "!" among them.)
  const { far, v, cx, said } = await lost('!ls');
  said.answer = { ok: true };
  v.composer.input.text = 'ls';
  await v.composer.submit(cx, { person: true });
  const message = far.asked.find(a => a.op === 'user');
  assert.equal(message.text, 'ls');
  assert.ok(lines(far)[0].uuid);
  assert.notEqual(message.uuid, lines(far)[0].uuid);
});
