// tools/test.sh node test/link16-within.test.mjs
// 9R3: the pane tells every `ensure` how long it has (`--within`), and gave the call
// that very time. The far side takes its waits out of what it is told and keeps five
// seconds for python's start and the answer's way back; what the link costs it cannot
// know. Over a link where one call takes seven seconds, an answer given at the far
// side's last moment ("still ending": a daemon that does not end) arrived after the app
// had ended the call: the pane saw no answer, and every try told the daemon to end again
// and waited a minute (8R2 again). Now the call has the way on top of what is told.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, passes } from './stubs/far.mjs';
import { holdClock, settled } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const clock = holdClock();

const WAY = 7000; // a call there and back over the slowest link on record (LOG.md)
const ENDING = { started: false, ending: true, meta: {} };
const RUNS = { started: false, stale: false, meta: {} };

// A far side behind a slow link, with the app's own rule for a call: `said(n)` is what
// the n-th `ensure` answers, at the last moment of what it was told it has; the answer
// is back `WAY` ms later, unless the app has ended the call by then (`exec` rejects at
// its `timeout`). `calls`: each asking, with how it ended.
function slowLink(said) {
  farSide({});
  const calls = [];
  const exec = globalThis.__exec;
  globalThis.__exec = (program, args, options) => {
    if (args[4] !== 'ensure') return exec(program, args, options);
    const within = Number(args[args.indexOf('--within') + 1]) * 1000;
    const call = {
      within,
      timeout: options.timeout,
      back: clock.now + within - 100 + WAY,
      ended: clock.now + options.timeout,
      answer: said(calls.length),
      how: null,
    };
    calls.push(call);
    return new Promise((resolve, reject) => {
      call.arrive = () => {
        call.how = 'answered';
        resolve({ code: 0, stdout: JSON.stringify(call.answer), stderr: '' });
      };
      call.end = () => {
        call.how = 'ended by the app';
        reject(new Error('exec: timed out'));
      };
    });
  };
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  // A second goes by: what is due on the link happens, and the pane's clock ticks.
  const second = async () => {
    passes(1000);
    for (const call of calls.filter(c => !c.how)) {
      if (call.ended <= clock.now && call.ended < call.back) call.end();
      else if (call.back <= clock.now) call.arrive();
    }
    s.tick();
    await settled();
  };
  return { s, calls, second };
}

test('an answer given at the far side’s last moment over a slow link is still in time for the call', async () => {
  // A daemon that does not end, said at the last moment; asked again, it has gone.
  const { s, calls, second } = slowLink(() =>
    clock.now - began < 30000 ? ENDING : RUNS
  );
  const began = clock.now;
  let reply = null;
  let failed = null;
  s.ensure('wake').then(
    value => (reply = value),
    error => (failed = error)
  );
  for (let sec = 0; sec < 240 && !reply && !failed; sec += 1) await second();
  assert.equal(failed, null, failed?.message);
  assert.equal(reply?.stale, false);
  // No call of this conversation's start was ended by the app (one asked a second
  // time beside the answer that was taken may still be out), and the answer "still
  // ending" was read: the far side was asked again.
  assert.deepEqual(
    calls.map(c => c.how).filter(how => how === 'ended by the app'),
    []
  );
  assert.ok(calls.filter(c => c.how === 'answered').length >= 2);
  assert.ok(
    calls.some(c => c.answer === ENDING) && calls.some(c => c.answer === RUNS),
    JSON.stringify(calls.map(c => c.answer))
  );
  s.close();
});

test('every asking of a start has its way there and back on top of what the far side is told', async () => {
  for (const as of ['open', 'renew', 'wake', 'fresh', 'hold']) {
    const { s, calls, second } = slowLink(() => RUNS);
    let done = false;
    s.ensure(as).then(
      () => (done = true),
      () => (done = true)
    );
    for (let sec = 0; sec < 120 && !done; sec += 1) await second();
    assert.ok(done && calls.length >= 1, as);
    for (const call of calls) {
      // (Twice the slowest call on record, or more; and no more than half a minute:
      // a call the app dropped is waited out for as long.)
      const room = call.timeout - call.within;
      assert.ok(room >= 2 * WAY && room <= 30000, `${as}: ${room}`);
    }
    s.close();
  }
});
