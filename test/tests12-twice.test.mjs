// tools/test.sh node test/tests12-twice.test.mjs
// 6T8, the rules of a question that is asked a second time (transport.js `twice`) and of
// what a read of the past gives back (`arrived`), each broken with every test passing:
// of two askings that fail the first's reason is said; an answer that is not sure
// gives way only to one that is; patience is given back only with time to spare.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { allClosed } from './stubs/ends.mjs';
import { farSide } from './stubs/far.mjs';
import { settled } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');

// A question asked twice: each asking is answered when the test says (`answer(n, value)`,
// `fail(n, text)`). The first pause, after which the second asking goes out, is over at
// once; any later pause (the wait for the other answer) never ends by itself.
function asking(sure) {
  farSide();
  allClosed(); // (one asking at a time: the one before is over)
  const s = new Session({ slot: 't', cwd: '/w' });
  const out = [];
  let pauses = 0;
  s.nap = () =>
    (pauses += 1) === 1 ? Promise.resolve() : new Promise(() => {});
  const ask = () =>
    new Promise((resolve, reject) => out.push({ resolve, reject }));
  const result = s.twice(ask, 1000, 'a question', sure, () => 500);
  return {
    s,
    out,
    result,
    answer: (n, value) => out[n].resolve(value),
    fail: (n, text) => out[n].reject(new Error(text)),
  };
}

test('of two askings that fail, the first one’s reason is said, whichever failed first', async () => {
  for (const order of [
    [0, 1],
    [1, 0],
  ]) {
    const q = asking();
    const refused = assert.rejects(q.result, /the first one’s reason/, `failed in the order ${order}`);
    await settled();
    assert.equal(q.out.length, 2, 'asked a second time');
    for (const n of order) {
      q.fail(n, n === 0 ? 'the first one’s reason' : 'the second one’s reason');
      await settled();
    }
    await refused;
  }
});

test('where one fails and the other answers, the answer is taken', async () => {
  for (const failed of [0, 1]) {
    const q = asking();
    await settled();
    q.fail(failed, 'no answer');
    await settled();
    q.answer(1 - failed, 'answered');
    assert.equal(await q.result, 'answered');
  }
});

test('an answer that is not sure gives way to the other only where that one is', async () => {
  const sure = value => value.sure;
  // The other is no surer: the one at hand stays.
  let q = asking(sure);
  await settled();
  q.answer(0, { sure: false, of: 'first' });
  await settled();
  q.answer(1, { sure: false, of: 'second' });
  assert.equal((await q.result).of, 'first');
  // The other is sure: taken.
  q = asking(sure);
  await settled();
  q.answer(1, { sure: false, of: 'second' });
  await settled();
  q.answer(0, { sure: true, of: 'first' });
  assert.equal((await q.result).of, 'first');
  // One that is sure is the answer at once: the other is not waited for.
  q = asking(sure);
  await settled();
  q.answer(1, { sure: true, of: 'second' });
  assert.equal((await q.result).of, 'second');
});

// The slot's `ensure`, each asking answered when the test says.
function ensuring() {
  farSide();
  const asked = [];
  const exec = globalThis.__exec;
  globalThis.__exec = (program, args, options) => {
    if (args[4] !== 'ensure') return exec(program, args, options);
    return new Promise(resolve =>
      asked.push(reply => resolve({ code: 0, stdout: JSON.stringify(reply), stderr: '' }))
    );
  };
  allClosed(); // (as `asking`)
  const s = new Session({ slot: 't', cwd: '/w' });
  s.link = 'live';
  let pauses = 0;
  s.nap = () => ((pauses += 1) === 1 ? Promise.resolve() : new Promise(() => {}));
  const got = [];
  s.ensure().then(reply => got.push(reply));
  return { asked, got };
}

test('`ensure` asked twice: the word of a daemon of this build is the answer at once, one of an older build waits for the other', async () => {
  // "It runs, and it is this build's": nothing the other asking could say is better.
  const own = { started: false, stale: false, meta: { state: 'idle' } };
  let e = ensuring();
  await settled();
  assert.equal(e.asked.length, 2, 'asked a second time');
  e.asked[0](own);
  await settled();
  assert.deepEqual(e.got, [own]);
  // "It stays, an older build's": the other asking may have had it replaced meanwhile,
  // and says how to start the next one. Waited for.
  const older = { started: false, stale: true, meta: { state: 'idle' } };
  e = ensuring();
  await settled();
  e.asked[0](older);
  await settled();
  assert.deepEqual(e.got, []);
});
