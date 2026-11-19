// The session's reading and sending where one broken line used to leave the tests green
// (tools/reviews/mutations-pass3.tsv): a loop that was replaced, a log nobody writes that
// takes more than one read, a pane that shows a recording, a look at a conversation that
// sleeps, a picture's path. The far side is scripted (far.mjs); every read of the log is
// answered by hand.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { LOST, farSide, piece } from './stubs/far.mjs';
import { context, holdClock } from './stubs/pane.mjs';

const { Session, fetchBlob, tail } = await import('../mod/transport.js');

holdClock();

// Lines of a log, as the daemon writes them; a note is a row that says its text.
let seq = 0;
const line = (k, d) => ({ s: (seq += 1), t: 1, k, d });
const said = text => line('c', { type: 'tool_use_summary', summary: text });
const INIT = line('c', { type: 'system', subtype: 'init' });
const WORKING = line('c', {
  type: 'stream_event',
  event: { type: 'message_start', message: { id: 'm' } },
});
const notes = s =>
  s.state.items.filter(row => row.kind === 'notice').map(row => row.text);

async function until(what, holds) {
  for (let turn = 0; turn < 300; turn += 1) {
    if (holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail(`it never came: ${what}`);
}
const settled = async () => {
  for (let turn = 0; turn < 30; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};

const AWAKE = {
  alive: true,
  log: true,
  meta: { state: 'idle', session_id: 'S' },
};

// A session over a far side whose every read of the log waits in `reads` until the test
// answers it (`read.answer(piece(…))`). The loop is not started.
function session(side = {}) {
  const reads = [];
  const far = farSide({
    bridge: { status: AWAKE, ensure: { started: false, meta: {} } },
    ...side,
    tail: call =>
      new Promise(resolve => reads.push({ ...call, answer: resolve })),
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  return { far, reads, s, cx: context() };
}

// -- a loop that was replaced ---------------------------------------------------------------------

test('a loop that was replaced does not apply the read it still waited for', async () => {
  const { reads, s, cx } = session();
  s.run(cx);
  await until('the first loop reads', () => reads.length === 1);
  s.run(cx); // the pane's clock took it for deaf
  await until('the second loop reads', () => reads.length === 2);
  const second = piece(0, [INIT, said('as the new loop read it')]);
  reads[1].answer(second);
  await until('it reads on', () => reads.length === 3);
  assert.deepEqual(notes(s), ['as the new loop read it']);
  // The old loop's answer comes after all, with a log as it was earlier.
  reads[0].answer(piece(0, [INIT, said('stale'), said('and more of it')]));
  await settled();
  assert.deepEqual(notes(s), ['as the new loop read it']);
  assert.equal(s.offset, second[0].o);
  assert.equal(reads.length, 3, 'and it reads nothing more');
  s.close();
});

test('a loop that was replaced does not say the link is lost when its read fails', async () => {
  const { reads, s, cx } = session();
  s.run(cx);
  await until('the first loop reads', () => reads.length === 1);
  s.run(cx);
  await until('the second loop reads', () => reads.length === 2);
  reads[1].answer(piece(0, [INIT, said('one')]));
  await until('it reads on', () => reads.length === 3);
  reads[0].answer(new Error('ssh: connection reset'));
  await settled();
  assert.deepEqual([s.link, s.error], ['live', null]);
  s.close();
});

// -- a log nobody writes --------------------------------------------------------------------------

// A turn under way, and a message of the person that waited behind it.
const QUEUED = line('u', {
  type: 'user',
  uuid: 'queued-1',
  text: 'and then the tests',
});

test('a log nobody writes that takes two reads: one reader at a time, and nothing of it is given back to the box', async () => {
  const { far, reads, s, cx } = session({
    daemon: 'dead',
    bridge: { status: { ...AWAKE, alive: false } },
  });
  s.resume = 'S'; // (a pane told which conversation: it does not ask whether it sleeps)
  s.run(cx);
  await until('the snapshot is asked for', () => reads.length === 1);
  // The daemon died while Claude worked: its log says nothing of an end.
  const first = piece(0, [INIT, WORKING], { alive: false, more: true });
  reads[0].answer(first);
  await until('it reads on', () => reads.length === 2);
  await settled();
  // Claude "works", going by the log: still one read, and none that waits there.
  assert.equal(reads.length, 2);
  assert.deepEqual(
    [reads[1].offset, reads[1].wait, reads[1].max],
    [first[0].o, 0, 4000000]
  );
  const rest = piece(first[0].o, [QUEUED], { alive: false });
  reads[1].answer(rest);
  await until('it looks once more', () => reads.length === 3);
  assert.equal(s.state.queue.length, 1);
  reads[2].answer(piece(rest[0].o, [], { alive: false }));
  await until('it sleeps', () => s.link === 'stopped');
  // What was under way is over; the message that waited then was given back then.
  assert.deepEqual([s.state.run.state, s.state.queue.length], ['stopped', 0]);
  assert.deepEqual(s.state.returned, []);
  assert.equal(far.started(), true); // (the pane named a conversation: it was started for it)
  s.close();
});

test('a log that says Claude Code exited is left saying so when its daemon is found gone', async () => {
  const { reads, s, cx } = session();
  s.run(cx);
  await until('the snapshot is asked for', () => reads.length === 1);
  reads[0].answer(
    piece(0, [INIT, line('b', { type: 'exit', code: 1 })], { alive: false })
  );
  await until('it sleeps', () => s.link === 'stopped');
  assert.equal(s.state.run.state, 'exited');
  assert.equal(s.state.run.daemonEnded ?? false, false);
  s.close();
});

test('"not your turn" while a long log is caught up with does not end the catching up', async () => {
  const { reads, s, cx } = session();
  s.run(cx);
  await until('the snapshot is asked for', () => reads.length === 1);
  const first = piece(0, [INIT, said('the first four megabytes')], {
    more: true,
  });
  reads[0].answer(first);
  await until('it reads on', () => reads.length === 2);
  assert.equal(reads[1].max, 4000000);
  // Another reader of this pane was ahead in the line, and the wait is over.
  reads[1].answer({ from: null, o: null, alive: true });
  await until('the next read', () => reads.length === 3);
  assert.equal(s.behind, true);
  assert.deepEqual([reads[2].offset, reads[2].max], [first[0].o, 4000000]);
  s.close();
});

// -- a conversation that sleeps is looked at again --------------------------------------------------

test('one look at a time: a second one asked for meanwhile asks nothing', async () => {
  const { far, s } = session({ bridge: { status: LOST } });
  s.link = 'stopped';
  const first = s.lookAgain();
  assert.equal(await s.lookAgain(), false);
  await settled();
  assert.deepEqual(far.ran(), ['status t']);
  s.tick(Date.now() + 60000); // the lost call ends at its deadline
  assert.equal(await first, false);
});

test('a look that finds the conversation in a terminal says so once', async () => {
  const { s } = session({
    bridge: {
      status: {
        alive: false,
        log: true,
        meta: { session_id: 'S', handed_off: 'terminal' },
      },
    },
  });
  s.link = 'stopped';
  assert.equal(await s.lookAgain(), true);
  assert.equal(s.handedOff, true);
  // Known already: nothing new to draw.
  assert.equal(await s.lookAgain(), false);
  assert.equal(s.handedOff, true);
});

// -- sending, reading, pictures -------------------------------------------------------------------

test('a pane that shows a recording sends nothing, whatever is asked of it', async () => {
  const { far, s } = session();
  s.recorded = true;
  assert.deepEqual(await s.send({ op: 'user', uuid: 'u1', text: 'hello' }), {
    ok: true,
    recorded: true,
  });
  assert.deepEqual(await s.send({ op: 'stop' }, 1000, { revive: false }), {
    ok: true,
    recorded: true,
  });
  await s.user({ text: 'hello' });
  assert.deepEqual(far.asked, []);
});

test('a read from the start of the log names no generation: there is no place in an older log to lose', async () => {
  const asked = [];
  globalThis.__exec = async (_cmd, args) => {
    asked.push(args.slice(4));
    return {
      code: 0,
      stdout: '{"from":0,"o":0,"alive":true,"g":3}\n',
      stderr: '',
    };
  };
  await tail(null, 't', 0, { wait: 0, gen: 3 });
  await tail(null, 't', 120, { wait: 12, client: 'c1', gen: 3 });
  assert.deepEqual(asked, [
    ['t', '0', '--wait', '0'],
    ['t', '120', '--wait', '12', '--client', 'c1', '--gen', '3'],
  ]);
});

test('a picture is fetched only from where the daemon keeps pictures, by a path that goes nowhere else', async () => {
  const far = farSide();
  const calls = [];
  const exec = globalThis.__exec;
  globalThis.__exec = async (...call) => {
    calls.push(call);
    return exec(...call);
  };
  const state = '/home/u/.local/state/my-claude';
  for (const path of [
    '/etc/passwd',
    `${state}/slots/t/events.jsonl`,
    `${state}/slots/t/blobs/../../../../../.ssh/my-claude/uploads/id_rsa`,
    `${state}/uploads/../uploads/x.png`,
  ])
    await assert.rejects(
      fetchBlob('cloudtop', path),
      /not a picture of this conversation/,
      path
    );
  assert.deepEqual(calls, []);
  assert.deepEqual(far.asked, []);
});
