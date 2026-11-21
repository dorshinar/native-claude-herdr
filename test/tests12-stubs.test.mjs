// tools/test.sh node test/tests12-stubs.test.mjs
// 6T11, the tests' own stand-ins. The far side (stubs/far.mjs) made a dead daemon a
// starting one at every `ensure`, whatever was answered: after "it sleeps, nothing is
// started" a message still reached a daemon nobody had started, so no test could tell a
// pane that sends into nothing. And `until` (stubs/pane.mjs) counted turns of the event
// loop for what a real disk or a real process brings: on a slow disk, and under an OS
// sandbox at every run, the file "never came" (test/link12-helper.test.mjs, six tests).
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { until } from './stubs/pane.mjs';

const { bridgeJson, sendTo } = await import('../mod/transport.js');

const ASLEEP = {
  started: false,
  stale: true,
  asleep: true,
  meta: { state: 'exited' },
};
const ensure = () => bridgeJson(null, ['ensure', 't']);
const status = how => sendTo(null, 't', { op: 'status' }, how);

test('an `ensure` that starts nothing leaves a dead daemon dead: a send finds nobody, waiting for a socket or not', async () => {
  for (const answer of [
    ASLEEP,
    { started: false, gone: true },
    { error: 'no such folder: /w' },
  ]) {
    const far = farSide({ daemon: 'dead', bridge: { ensure: answer } });
    assert.deepEqual(await ensure(), answer);
    assert.equal(far.daemon, 'dead');
    assert.equal((await status()).dead, true);
    assert.equal((await status({ waitSock: 20 })).dead, true);
    assert.equal(far.daemon, 'dead');
  }
});

test('one that says how to start a daemon has one on its way: reached only by a send that waits for its socket', async () => {
  // (Without an answer of the test's own, a dead daemon is answered with a start.)
  const far = farSide({ daemon: 'dead' });
  const reply = await ensure();
  assert.ok(Array.isArray(reply.start?.argv), JSON.stringify(reply));
  assert.equal(far.daemon, 'starting');
  assert.equal((await status()).dead, true);
  assert.deepEqual(await status({ waitSock: 20 }), { ok: true });
  assert.equal(far.daemon, 'live');
  // A daemon that lives is not started: "it runs already".
  farSide();
  assert.deepEqual(await ensure(), { started: false, meta: {} });
});

test('`until` waits for what takes the machine time, not only turns of the loop', async () => {
  // (As a file on a slow disk: there after 60 ms, which 300 turns do not last.)
  let there = false;
  const began = performance.now();
  setTimeout(() => (there = true), 60);
  await until('the file is there', () => there);
  assert.ok(performance.now() - began >= 55);
  // What never comes still fails, by its name, once its time is over.
  await assert.rejects(
    until('nothing of the kind', () => false, 50),
    /it never came: nothing of the kind/
  );
});
