// tools/test.sh node test/d26-door.test.mjs
// 26D2 (the daemon lens' probe, /tmp/mc-p26-d/src/test/p26d-mode.test.mjs, taken in):
// EVERY DOOR for the mode the next start is given. The door here: the daemon LIVED
// when the pane began to read, in "accept edits"; it then ended under the open pane (put
// to sleep by its clock, ended by a signal, killed, replaced), and the pane wakes a new
// one before its rare look (`lookAgain`) came. The oracle is a person's: the conversation
// was in "accept edits" and its next start is given "accept edits" (the slot says so, the
// start's own line says so): the box never says "ask" on the way.
// The pane has no word of its own there (`asleep` is said by its look at a slot that
// sleeps): the new daemon's first line says the mode (`bridge`, `mode`: bridge.py `run`;
// test_d26_modes.py holds the real line), and the pane takes it. The stand-in's first
// line is the mended daemon's; the twin below is an older daemon's, which names none.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const { shownMode } = await import('../mod/store.js');

holdClock();

let seq = 0;
const row = (k, d) => ({ s: (seq += 1), t: 1, k, d });
const BRIDGE = { type: 'bridge', version: 1, pid: 7, cwd: '/w' };
const spawn = (...argv) => ({
  type: 'spawn',
  argv: ['--output-format', 'stream-json', ...argv, '--verbose'],
  cwd: '/w',
  resume: 'S',
  claude: '/bin/claude',
});
const GIVEN = spawn('--permission-mode', 'acceptEdits');
const HELLO = {
  type: 'control_request',
  request_id: 'mc-1-1',
  request: { subtype: 'initialize' },
};
const hello = (mode, id = 'mc-1-1') => ({
  type: 'control_response',
  response: {
    subtype: 'success',
    request_id: id,
    response: { commands: [], models: [], current_permission_mode: mode },
  },
});

async function until(what, holds) {
  for (let turn = 0; turn < 400; turn += 1) {
    if (holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail(`it never came: ${what}`);
}

async function door(ending, look, first = { ...BRIDGE, mode: 'acceptEdits' }) {
  const reads = [];
  const far = farSide({
    daemon: 'live',
    bridge: {
      // (As `bridge.py status` says it: `start` is what the next start is given.)
      status: () => ({
        alive: far.daemon !== 'dead',
        log: true,
        meta: {
          state: far.daemon === 'dead' ? 'stopped' : 'idle',
          session_id: 'S',
        },
        start: { mode: 'acceptEdits' },
      }),
    },
    tail: call =>
      new Promise(resolve => reads.push({ ...call, answer: resolve })),
  });
  const s = new Session({
    slot: 't',
    machine: null,
    cwd: '/w',
    opts: { mode: 'acceptEdits' },
  });
  s.run(context());
  await until('the log is asked for', () => reads.length === 1);
  const lived = piece(
    0,
    [
      row('b', BRIDGE),
      row('b', GIVEN),
      row('u', HELLO),
      row('c', hello('acceptEdits')),
      row('c', {
        type: 'system',
        subtype: 'init',
        session_id: 'S',
        permissionMode: 'acceptEdits',
      }),
    ],
    { alive: true, g: 1 }
  );
  reads[0].answer(lived);
  await until('the first lines are read', () => s.offset === lived[0].o);
  const seen = [`running: ${shownMode(s.state)}`];
  // The daemon ends under the open pane.
  far.daemon = 'dead';
  await until('the next read', () => reads.length === 2);
  const last = piece(
    lived[0].o,
    ending.map(d => row('b', d)),
    { alive: false, g: 1 }
  );
  reads[1].answer(last);
  await until('it sleeps', () => s.link === 'stopped');
  seen.push(`asleep: ${shownMode(s.state)}`);
  let asked = 2;
  if (look) {
    await s.lookAgain();
    seen.push(`looked again: ${shownMode(s.state)}`);
    // (The look asks the reader once whether the log started over, transport.js
    // `startedOver`: it did not. That read is the look's, not the wake's.)
    await until('the look asks whether the log started over', () => reads.length === 3);
    reads[2].answer([{ from: last[0].o, o: last[0].o, alive: false, g: 1 }, '']);
    asked = 3;
  }
  const woken = s.wakeHere();
  await woken;
  seen.push(`woken: ${shownMode(s.state)}`);
  const fresh = [
    row('b', first),
    row('b', { type: 'history_begin', session_id: 'S', count: 0 }),
    row('b', { type: 'history_end', session_id: 'S' }),
    row('b', GIVEN),
    row('u', { ...HELLO, request_id: 'mc-2-1' }),
    row('c', hello('acceptEdits', 'mc-2-1')),
  ];
  let at = 0;
  let began = false;
  for (let step = 0; step < 40 && fresh.length; step += 1) {
    await until('the next read', () => reads.length > asked);
    const read = reads[asked];
    asked += 1;
    if (!began) {
      read.answer([{ from: 0, o: 0, alive: true, g: 2, rewound: true }, '']);
      began = true;
      continue;
    }
    const next = fresh.shift();
    const part = piece(at, [next], { g: 2 });
    at = part[0].o;
    read.answer(part);
    await until('the line is read', () => s.offset === at && s.gen === 2);
    seen.push(`${next.d.type}: ${shownMode(s.state)}`);
  }
  s.close();
  return seen;
}

const ENDS = {
  'put to sleep by its clock (reaped)': [
    { type: 'reaped', quiet_s: 1800 },
    { type: 'exit', code: 0 },
    { type: 'bridge_exit' },
  ],
  'ended by a signal or replaced at an install': [
    { type: 'exit', code: 0 },
    { type: 'bridge_exit' },
  ],
  'killed: no last word': [],
};

for (const [name, ending] of Object.entries(ENDS)) {
  for (const look of [false, true]) {
    test(`a daemon that lived when the pane connected, ${name}, ${look ? 'the rare look came first' : 'woken before the rare look'}: never "ask"`, async () => {
      const seen = await door(ending, look);
      assert.deepEqual(
        seen.filter(line => !line.endsWith(': acceptEdits')),
        []
      );
    });
  }
}

test('the twin, a new daemon of an older build (its first line names no mode), woken before the rare look: "ask" while the history is read back, as it was', async () => {
  const seen = await door(ENDS['put to sleep by its clock (reaped)'], false, BRIDGE);
  assert.deepEqual(
    seen.filter(line => !line.endsWith(': acceptEdits')),
    ['bridge: default', 'history_begin: default', 'history_end: default']
  );
});
