// tools/test.sh node test/arm18-arm.test.mjs
// 10R2: only the send that was armed disarms. Two things on their way at once: the first
// gets no answer (it arrived all the same, its words are back in the box), the second is
// answered a moment later. The second's answer says nothing of the first: sent again as
// it stands the first is the same message, and the log showing it clears the box.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, logged, realPane, unsent } from './stubs/pane.mjs';

await import('../mod/main.js');

holdClock();

const types = (v, cx, text, at = text.length) => {
  v.composer.input.text = text;
  v.composer.input.set_selected_range({ start: at, end: at });
  v.composer.changed(cx);
};
const users = far => far.asked.filter(a => a.op === 'user');
const lines = far => far.asked.filter(a => a.op === 'bash');
const LOST = { ok: false, error: 'no answer (sending)' };

// A pane whose sends wait for their answers: `answers[i]` gives the i-th its answer.
async function held(t) {
  const answers = [];
  const wait = () => new Promise(resolve => answers.push(resolve));
  const far = farSide({ ops: { user: wait, bash: wait } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const send = async text => {
    types(v, cx, text);
    const going = v.composer.submit(cx, { person: true });
    await cx.settle();
    // (In a list: an async function that answers a promise waits for it.)
    return [going];
  };
  return { answers, far, v, cx, c: v.composer, send };
}

test('A gets no answer while B is on its way; B is answered: A sent again is the same message', async t => {
  const { answers, far, v, cx, c, send } = await held(t);
  const [a] = await send('message A');
  const [b] = await send('message B');
  assert.equal(answers.length, 2, 'both are on their way');
  const [first, second] = users(far).map(x => x.uuid);
  answers[0](LOST);
  await a;
  await cx.settle();
  assert.equal(c.text(), 'message A');
  assert.equal(unsent(v.session).uuid, first);
  answers[1]({ ok: true });
  await b;
  await cx.settle();
  assert.equal(
    unsent(v.session)?.uuid,
    first,
    'the answer to B says nothing of A'
  );
  const again = c.submit(cx, { person: true });
  await cx.settle();
  answers[2]({ ok: true });
  await again;
  assert.deepEqual(
    users(far).map(x => [x.uuid, x.text]),
    [
      [first, 'message A'],
      [second, 'message B'],
      [first, 'message A'],
    ]
  );
  // Its own answer lets go of it.
  assert.equal(unsent(v.session), null);
});

test('…and when the log shows A instead, the copy in the box goes', async t => {
  const { answers, far, v, cx, c, send } = await held(t);
  const [a] = await send('message A');
  const [b] = await send('message B');
  const [first] = users(far).map(x => x.uuid);
  answers[0](LOST);
  await a;
  answers[1]({ ok: true });
  await b;
  await cx.settle();
  assert.equal(c.text(), 'message A');
  logged(v, cx, 'u', {
    type: 'user',
    uuid: first,
    text: 'message A',
    images: [],
    files: [],
  });
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
  assert.equal(c.text(), '', 'Enter here would have sent it a second time');
  assert.equal(unsent(v.session), null);
});

test('a "!" line that ran lets go of no message, and a message that went of no "!" line', async t => {
  const { answers, far, v, cx, c, send } = await held(t);
  const [a] = await send('message A');
  const [line] = await send('!make deploy');
  assert.equal(answers.length, 2);
  const first = users(far)[0].uuid;
  answers[0](LOST);
  await a;
  answers[1]({ ok: true });
  await line;
  await cx.settle();
  assert.equal(
    unsent(v.session)?.uuid,
    first,
    'the line ran: A is still the message that got no answer'
  );
  // The other way round: the line gets no answer, a message beside it is answered.
  c.clear(cx);
  const [again] = await send('!make deploy');
  const [b] = await send('message B');
  const ran = lines(far).at(-1).uuid;
  answers[2](LOST);
  await again;
  answers[3]({ ok: true });
  await b;
  await cx.settle();
  assert.equal(unsent(v.session)?.uuid, ran);
  assert.equal(
    v.session.sendsAs({ text: '!make deploy' }),
    ran,
    'the same line again runs under its name'
  );
});

test('other words sent and answered while A is armed: A keeps its name until it is sent again', async t => {
  const { answers, far, v, cx, c, send } = await held(t);
  const [a] = await send('message A');
  const first = users(far)[0].uuid;
  answers[0](LOST);
  await a;
  await cx.settle();
  // The person sends something else first.
  const [b] = await send('something else');
  answers[1]({ ok: true });
  await b;
  await cx.settle();
  assert.equal(unsent(v.session)?.uuid, first);
  const [again] = await send('message A');
  answers[2]({ ok: true });
  await again;
  assert.equal(users(far).at(-1).uuid, first);
  assert.equal(unsent(v.session), null);
  assert.equal(c.text(), '');
});
