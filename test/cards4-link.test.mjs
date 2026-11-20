// The link to the daemon, fourth pass: a log's first read asks for less after a miss, and
// a conversation whose process is stopped is said to be so.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { LOST, farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

holdClock();

const AWAKE = { alive: true, log: true, meta: { state: 'idle', session_id: 'S' } };

// What is already answered runs through; no time passes (the clock is held).
async function until(what, holds) {
  for (let turn = 0; turn < 300; turn += 1) {
    if (holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail(`it never came: ${what}`);
}

// The pane's clock for `ms`, a second at a time, with what follows each tick.
async function pass(cx, ms) {
  for (let at = 0; at < ms; at += 1000) {
    cx.elapse(1000);
    for (let turn = 0; turn < 30; turn += 1) await new Promise(resolve => setImmediate(resolve));
  }
}

test("a log's first read asks for as much once more after one that did not arrive in time, then for half as much each time, down to a quarter megabyte", async () => {
  // (The very first try fails at once, the link dropped: that says nothing about size.)
  let dropped = false;
  const far = farSide({
    bridge: { status: AWAKE },
    tail: () => (dropped ? LOST : ((dropped = true), new Error('ssh: connection lost'))),
  });
  const { v, cx } = await realPane();
  v.session.link = 'connecting';
  v.session.run(cx);
  await until('the first read is asked', () => far.tails.length === 1);
  for (let s = 0; s < 60 && far.tails.length === 1; s += 1) await pass(cx, 1000);
  const sizes = () => far.tails.map(call => call.max);
  assert.deepEqual(sizes(), [undefined, undefined], 'a whole answer, also after a drop');
  // Each try asks twice (a second time beside the first, for the smallest piece: a call
  // that vanished would not answer at all). One miss may be such a call: the next try
  // asks for as much. From the second miss in a row the link is taken for a slow one.
  for (const size of [undefined, 2000000, 1000000, 500000, 250000, 250000]) {
    const asked = far.tails.length;
    for (let s = 0; s < 400 && far.tails.length < asked + 2; s += 1) await pass(cx, 1000);
    assert.equal(far.tails.length, asked + 2, 'asked again');
    assert.deepEqual(sizes().slice(-2), [250000, size], sizes().join(' '));
    assert.equal(far.tails.at(-1).offset, 0);
  }
  v.session.close();
});

// -- a process that is stopped -----------------------------------------------------------------------------

const { piece } = await import('./stubs/far.mjs');

test("a conversation whose process is stopped: the pane says so and what continues it, until the process answers again", async () => {
  // `kill -STOP` on the daemon (or a debugger): it holds the slot, the log can be read,
  // and nothing sent to it is answered. A start finds it so and leaves it as it is.
  let stopped = true;
  const far = farSide({
    bridge: {
      status: AWAKE,
      ensure: () => ({
        started: false,
        frozen: true,
        meta: { pid: 4242, session_id: 'S', state: 'running' },
      }),
    },
    ops: { status: () => (stopped ? LOST : { ok: true, meta: {} }) },
    tail: call =>
      call.offset === 0
        ? piece(0, [{ s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } }])
        : new Promise(() => {}),
  });
  const { v, cx } = await realPane();
  const said = () => texts(v.render(cx));
  assert.ok(!said().some(text => /is stopped/.test(text)), 'nothing of it before');
  v.session.link = 'connecting';
  v.session.run(cx);
  await until('the log is read', () => v.session.offset > 0);
  assert.equal(far.started(), true);
  const note = said().find(text => /is stopped/.test(text));
  assert.equal(
    note,
    "This conversation's process is stopped (pid 4242 on Claude's machine): nothing reaches it until it is continued. There: kill -CONT 4242"
  );
  // It stays while the process does not answer: asked now and then, of the daemon itself.
  await pass(cx, 25000);
  assert.ok(said().some(text => /is stopped/.test(text)));
  assert.ok(far.asked.filter(a => a.op === 'status').length >= 1);
  assert.equal(far.asked.filter(a => a.verb === 'ensure').length, 1, 'nothing is started beside it');
  // Continued: its next answer takes the note away.
  stopped = false;
  await pass(cx, 15000);
  assert.ok(!said().some(text => /is stopped/.test(text)), said().join(' | '));
  v.session.close();
});
