// tools/test.sh node test/d26-far.test.mjs
// 26D4, and pass 26's rule 3 (the stand-in daemon is a claim too): what the far side of
// the pane's tests (test/stubs/far.mjs) answers BY DEFAULT has the shape of the real
// `bridge.py status`, `send.py` and `tail.py`. test/test_d26_far.py runs the real ones
// beside it (a dead slot, a slot that never was, a daemon that is going) and holds the
// two against each other; this file pins the stand-in's side, and what the pane does
// with it: on a dead far side whose `status` says `start` (the real one always does) the
// pane says its own word for a conversation that sleeps (`asleep`), which the default
// far side never let it say.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { DEAD, GOING, farSide, piece } from './stubs/far.mjs';
import { context, holdClock } from './stubs/pane.mjs';

const { Session, going } = await import('../mod/transport.js');

holdClock();

const payload = cmd => Buffer.from(JSON.stringify(cmd)).toString('base64');
const sent = async cmd =>
  JSON.parse(
    (
      await globalThis.__exec(
        'python3',
        ['-I', '-S', '-c', 'src', 't', payload(cmd)],
        {}
      )
    ).stdout
  );
const status = async () =>
  JSON.parse(
    (
      await globalThis.__exec(
        'python3',
        ['-I', '-c', 'runner', '/x/bridge_abc.py', 'status', 't'],
        {}
      )
    ).stdout
  );

async function until(what, holds) {
  for (let turn = 0; turn < 400; turn += 1) {
    if (holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail(`it never came: ${what}`);
}

test('the default status says what the next start is given, as the real one always does', async () => {
  farSide({ daemon: 'dead' });
  assert.deepEqual(await status(), {
    alive: false,
    meta: {},
    log: true,
    start: {},
  });
  farSide({ daemon: 'live' });
  assert.deepEqual(await status(), {
    alive: true,
    meta: {},
    log: true,
    start: {},
  });
  // (A test's own answer stands as it is.)
  farSide({
    daemon: 'dead',
    bridge: { status: { alive: false, log: false, meta: null, start: {} } },
  });
  assert.deepEqual(await status(), {
    alive: false,
    log: false,
    meta: null,
    start: {},
  });
});

test("a send to nobody is said in send.py's own words, which are not those of a daemon that is going", async () => {
  farSide({ daemon: 'dead' });
  assert.deepEqual(await sent({ op: 'user', text: 'hello' }), DEAD);
  assert.match(DEAD.error, /^the pane's helper is not running: /);
  assert.equal(going(DEAD.error), false);
  // …and the pane knows the going daemon's sentence.
  assert.equal(going(GOING.error), true);
});

test('a daemon that is going takes every caller: what would start or drive Claude Code is told to come again', async () => {
  const far = farSide({ daemon: 'going' });
  for (const op of [
    'user',
    'bash',
    'cd',
    'control',
    'trust',
    'restart',
    'rewind',
    'interrupt',
  ])
    assert.deepEqual(
      await sent({ op, request: { subtype: 'set_permission_mode' } }),
      GOING,
      op
    );
  for (const op of ['status', 'detach', 'stop'])
    assert.deepEqual(await sent({ op }), { ok: true }, op);
  assert.deepEqual(await status(), {
    alive: true,
    meta: { stopping: true },
    log: true,
    start: {},
  });
  // A test's own answer for a command stands (a hand-over that is told to come again).
  farSide({
    daemon: 'going',
    ops: { stop: cmd => (cmd.handoff ? GOING : { ok: true }) },
  });
  assert.deepEqual(await sent({ op: 'stop', handoff: 'terminal' }), GOING);
  // Then it is gone: the test says when.
  far.daemon = 'dead';
  farSide({ daemon: 'dead' });
  assert.deepEqual(await sent({ op: 'user', text: 'hello' }), DEAD);
  assert.equal((await status()).alive, false);
});

test("a read's header says how many bytes its body has", () => {
  const [header, body] = piece(10, [
    { s: 1, t: 1, k: 'b', d: { type: 'bridge' } },
    'é',
  ]);
  assert.equal(header.n, Buffer.byteLength(body));
  assert.equal(header.o, 10 + header.n);
  assert.deepEqual(piece(0)[0], { from: 0, o: 0, n: 0, alive: true, g: 1 });
  // (What a test says of a header stands: a reader of an older build says no `n`.)
  assert.equal(piece(0, [], { n: undefined })[0].n, undefined);
});

test('on the default dead far side the pane says its own word for a conversation that sleeps', async () => {
  // A daemon that lived when the pane began to read ends under it; the pane's rare look
  // asks the slot, whose `status` is the stand-in's default. (Red before: the default
  // said no `start`, and the pane said nothing: `asleep` was never said on the default
  // dead far side, whatever a test walked there.)
  let seq = 0;
  const row = (k, d) => ({ s: (seq += 1), t: 1, k, d });
  const reads = [];
  const far = farSide({
    daemon: 'live',
    tail: call =>
      new Promise(resolve => reads.push({ ...call, answer: resolve })),
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w', opts: {} });
  s.run(context());
  await until('the log is asked for', () => reads.length === 1);
  const lived = piece(
    0,
    [
      row('b', { type: 'bridge', version: 1, pid: 7, cwd: '/w' }),
      row('b', {
        type: 'spawn',
        argv: ['--verbose'],
        cwd: '/w',
        resume: 'S',
        claude: '/bin/claude',
      }),
      row('c', {
        type: 'system',
        subtype: 'init',
        session_id: 'S',
        permissionMode: 'plan',
      }),
    ],
    { alive: true, g: 1 }
  );
  reads[0].answer(lived);
  await until('the first lines are read', () => s.offset === lived[0].o);
  assert.equal(s.state.session.sleeps ?? null, null);
  far.daemon = 'dead';
  await until('the next read', () => reads.length === 2);
  reads[1].answer(
    piece(
      lived[0].o,
      [row('b', { type: 'exit', code: 0 }), row('b', { type: 'bridge_exit' })],
      { alive: false, g: 1 }
    )
  );
  await until('it sleeps', () => s.link === 'stopped');
  assert.equal(s.state.session.sleeps ?? null, null);
  await s.lookAgain();
  assert.deepEqual(s.state.session.sleeps, { mode: null });
  s.close();
});
