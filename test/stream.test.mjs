// The read loop: Session.run and what keeps it alive, against a log that is read by hand.
// A sleeping conversation is shown and not started; what arrives out of order is applied
// in order; a log that started over is read again; a loop that went deaf is replaced by
// the pane's clock, which never replaces the loop of a conversation that sleeps.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { LOST, farSide, piece } from './stubs/far.mjs';
import { context, holdClock, realPane } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');

holdClock();

// Lines of a log, as the daemon writes them. A note is a row that says its text: the
// order of the rows is the order the lines were applied in.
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

// What is already answered runs through: the loop takes several turns of the event loop
// for one read. (No time passes: the clock is held.)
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

// What a start answers, and what herdr-core is then asked for.
const START = {
  start: { argv: ['python3', 'bridge.py', 'daemon', 't'] },
  name: 'mc-t',
  cwd: '/w',
  meta: {},
};
const RUN = ['run', '--bg', '--json', '--no-parent', '--rm', '--name', 'mc-t'];
const TAKEN = {
  code: 1,
  stdout: '',
  stderr: 'a terminal with that name exists',
};
const verbs = far => far.hc.map(args => args[0]);

const ASLEEP = {
  alive: false,
  log: true,
  meta: { state: 'stopped', session_id: 'S' },
};
const AWAKE = {
  alive: true,
  log: true,
  meta: { state: 'idle', session_id: 'S' },
};

// A far side whose log is read by hand. A read from the beginning answers the next of
// `snapshots`; every other read is a long poll that waits in `open` until the test
// answers it (`poll.answer(piece(…))`).
function logSide({ snapshots = [], ...side } = {}) {
  const open = [];
  const far = farSide({
    bridge: { status: () => (far.daemon === 'live' ? AWAKE : ASLEEP) },
    ...side,
    tail: call => {
      if (call.offset === 0 && snapshots.length) return snapshots.shift();
      return new Promise(resolve => open.push({ ...call, answer: resolve }));
    },
  });
  return { far, open };
}

// A session whose loop runs over that far side.
function reading(side) {
  const { far, open } = logSide(side);
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  const cx = context();
  const news = [];
  s.onChange = () => news.push(notes(s).length);
  const done = s.run(cx);
  return { far, open, s, cx, news, done };
}

test('a sleeping conversation is read and not started; the first message starts it, once', async () => {
  const snapshot = piece(0, [INIT, said('yesterday')], { alive: false });
  const { far, open, s, done } = reading({
    daemon: 'dead',
    bridge: { ensure: START, status: () => (far.daemon === 'live' ? AWAKE : ASLEEP) },
    snapshots: [snapshot],
  });
  await until('it sleeps', () => s.link === 'stopped');
  // Asked whether it runs, then read once from the beginning without waiting. No start.
  assert.deepEqual(far.ran(), ['status t']);
  assert.deepEqual(far.tails, [{ offset: 0, wait: 0, client: null, gen: null }]);
  assert.deepEqual(far.hc, []);
  assert.deepEqual(notes(s), ['yesterday']);
  assert.equal(s.state.run.state, 'stopped');
  await settled();
  assert.deepEqual(open, [], 'no long poll waits on a daemon that is gone');

  await s.send({ op: 'user', text: 'good morning' }, 1000);
  await until('it reads on', () => open.length === 1);
  assert.equal(s.link, 'live');
  // The message started the daemon. The loop does not ask again a moment later: a daemon
  // that has not written its pid yet would be started a second time.
  assert.deepEqual(far.ran(), ['status t', 'ensure t --cwd /w']);
  assert.deepEqual(verbs(far), ['run']);
  // It reads on from where the snapshot ended, waiting for news, as a reader that takes turns.
  assert.equal(open[0].offset, snapshot[0].o);
  assert.equal(open[0].wait, 12);
  assert.equal(open[0].gen, 1);
  assert.match(open[0].client, /^[0-9a-f]{16}$/);

  s.close();
  open[0].answer(piece(open[0].offset));
  await done;
});

test('a conversation whose daemon runs is not asked twice: started if need be, then read', async () => {
  const { far, open, s } = reading({
    snapshots: [piece(0, [INIT, said('one')])],
  });
  await until('it reads on', () => open.length === 1);
  assert.deepEqual(far.ran(), ['status t', 'ensure t --cwd /w']);
  assert.equal(s.link, 'live');
  s.close();
});

test('pieces that arrive out of order are applied in order', async () => {
  const snapshot = piece(0, [INIT, WORKING, said('zero')]);
  const { open, s, news } = reading({ snapshots: [snapshot] });
  // While Claude works several reads wait at once: each piece leaves with one of them.
  await until('five reads wait', () => open.length === 5);
  const at = snapshot[0].o;
  assert.deepEqual(
    open.map(poll => poll.offset),
    [at, at, at, at, at]
  );
  assert.equal(new Set(open.map(poll => poll.client)).size, 1);
  const one = piece(at, [said('one')]);
  const two = piece(one[0].o, [said('two'), said('three')]);
  const four = piece(two[0].o, [said('four')]);

  // The later pieces are here first: they wait for the one before them.
  open[2].answer(four);
  open[1].answer(two);
  await until('a read was sent in their place', () => open.length === 7);
  assert.deepEqual(notes(s), ['zero']);
  assert.equal(s.offset, at);
  // A reader whose turn never came says nothing.
  open[3].answer([{ from: null, o: null, alive: true, c: 'x' }]);
  await until('and one for that', () => open.length === 8);
  assert.deepEqual(notes(s), ['zero']);

  open[0].answer(one);
  await until('all of it is in', () => s.offset === four[0].o);
  assert.deepEqual(notes(s), ['zero', 'one', 'two', 'three', 'four']);
  // Said to the pane once for the snapshot and once for the three pieces together.
  assert.deepEqual(news, [1, 5]);
  // A piece that comes again (its answer was sent twice) is not applied again.
  open[4].answer(two);
  await until('one more read', () => open.length === 10);
  assert.deepEqual(notes(s), ['zero', 'one', 'two', 'three', 'four']);
  assert.equal(open.at(-1).offset, four[0].o);
  s.close();
});

test('a log that started over is read from its beginning again', async () => {
  const { far, open, s } = reading({
    snapshots: [
      piece(0, [INIT, said('before')]),
      piece(
        0,
        [INIT, said('after'), said('the restart'), line('u', { type: 'user', uuid: 'typed-here', text: 'x' })],
        { g: 2 }
      ),
    ],
  });
  await until('it reads on', () => open.length === 1);
  assert.equal(open[0].gen, 1);
  s.outbox.push(
    { uuid: 'typed-here', text: 'x', at: Date.now(), failed: null },
    { uuid: 'not-there-yet', text: 'y', at: Date.now(), failed: null }
  );
  // The daemon started with a new log: the reader's offset is into the one before.
  open[0].answer([{ from: 0, o: 0, alive: true, g: 2, rewound: true }]);
  await until('it reads the new one', () => open.length > 1);
  assert.deepEqual(far.tails.map(t => t.offset).slice(0, 3), [
    0,
    open[0].offset,
    0,
  ]);
  // Nothing of the old conversation is left, and the new generation is the reader's.
  assert.deepEqual(notes(s), ['after', 'the restart']);
  assert.equal(open[1].gen, 2);
  assert.equal(open[1].offset, s.offset);
  // A message typed here that the new log holds is no longer waiting to be shown.
  assert.deepEqual(s.outbox.map(m => m.uuid), ['not-there-yet']);
  s.close();
});

test('messages given back in the past are not given back again by a snapshot', async () => {
  const uuid = 'a-queued-message';
  const { open, s } = reading({
    snapshots: [
      piece(0, [
        INIT,
        WORKING,
        line('u', { type: 'user', uuid, text: 'typed long ago' }),
        line('c', {
          type: 'command_lifecycle',
          command_uuid: uuid,
          state: 'cancelled',
        }),
      ]),
    ],
  });
  await until('it reads on', () => open.length > 0);
  assert.deepEqual(s.state.returned, []);
  s.close();
});

test('a message typed here leaves the outbox when the log shows it', async () => {
  const { far, open, s } = reading({ snapshots: [piece(0, [INIT])] });
  await until('it reads on', () => open.length === 1);
  const uuid = await s.user({ text: 'hello' });
  assert.deepEqual(
    s.outbox.map(m => m.uuid),
    [uuid]
  );
  // News that is not about it leaves it there.
  open[0].answer(piece(open[0].offset, [said('something else')]));
  await until('the next read', () => open.length === 2);
  assert.deepEqual(
    s.outbox.map(m => m.uuid),
    [uuid]
  );
  open[1].answer(
    piece(open[1].offset, [line('u', { type: 'user', uuid, text: 'hello' })])
  );
  await until('the echo is in', () => s.state.byId.has(`user:${uuid}`));
  assert.deepEqual(s.outbox, []);
  // One that waits in Claude Code's queue is in the log too; one that failed is the
  // box's again, not a bubble.
  const queued = await s.user({ text: 'next' });
  far.daemon = 'dead';
  s.handedOff = true; // so the failed send is not a start
  await assert.rejects(() => s.user({ text: 'lost' }));
  assert.equal(s.outbox.length, 2);
  await until('reads wait', () => open.length >= 3);
  const echo = line('u', { type: 'user', uuid: queued, text: 'next' });
  for (const poll of open.slice(2)) poll.answer(piece(poll.offset, [echo]));
  await until('it is queued', () => s.state.queue.some(q => q.uuid === queued));
  assert.deepEqual(s.outbox, []);
  s.close();
});

test('a daemon that went away while the pane read: the conversation sleeps', async () => {
  const { far, open, s, done } = reading({
    snapshots: [piece(0, [INIT, WORKING, said('one')])],
  });
  await until('reads wait', () => open.length === 5);
  // News with the daemon gone is still news: it is taken first.
  const last = piece(open[0].offset, [said('its last words')], {
    alive: false,
  });
  open[0].answer(last);
  await until('the news is in', () => notes(s).length === 2);
  assert.equal(s.link, 'live');
  // Then a read with nothing new and nobody alive.
  open[1].answer(piece(last[0].o, [], { alive: false }));
  await until('it sleeps', () => s.link === 'stopped');
  assert.equal(s.state.run.state, 'stopped');
  assert.equal(far.started(), true); // once, at the beginning
  assert.equal(far.ran().filter(c => c.startsWith('ensure')).length, 1);
  s.close();
  await done;
});

test('a daemon that was just started is given time: its first read waits, "not alive" is not believed yet', async () => {
  const start = {
    start: { argv: ['python3', '-c', 'daemon'] },
    name: 'mc-t',
    cwd: '/w',
    meta: {},
  };
  const { far, open, s } = reading({
    bridge: { ensure: start, status: AWAKE },
    // It has not written its pid yet.
    snapshots: [piece(0, [INIT], { alive: false })],
  });
  await until('it reads on', () => open.length === 1);
  assert.deepEqual(far.hc, [
    [
      'run',
      '--bg',
      '--json',
      '--no-parent',
      '--rm',
      '--name',
      'mc-t',
      '--cwd',
      '/w',
      '--',
      'python3',
      '-c',
      'daemon',
    ],
  ]);
  assert.equal(far.tails[0].wait, 3);
  assert.equal(s.link, 'live');
  open[0].answer(piece(open[0].offset, [], { alive: false }));
  await until('and reads on', () => open.length === 2);
  assert.equal(s.link, 'live');
  s.close();
});

test('a read that fails: the link is offline and says why, and the loop comes back by itself', async () => {
  const { far, open, s, cx } = reading({
    snapshots: [piece(0, [INIT, said('one')])],
  });
  await until('it reads on', () => open.length === 1);
  open[0].answer(
    new Error('ssh: connect to host cloudtop: Connection timed out')
  );
  await until('offline', () => s.link === 'offline');
  assert.equal(s.error, 'ssh: connect to host cloudtop: Connection timed out');
  const asked = far.ran().length;
  cx.elapse(999);
  await settled();
  assert.equal(far.ran().length, asked, 'not before a second passed');
  cx.elapse(1);
  await until('it reads on', () => open.length === 2);
  assert.equal(s.link, 'live');
  assert.equal(s.error, null);
  // From where it was: what is shown stays, nothing is read twice.
  assert.equal(open[1].offset, open[0].offset);
  assert.deepEqual(notes(s), ['one']);
  s.close();
});

test('a far side that stays away is tried ever more rarely, up to every 15 seconds', async () => {
  const { far, s, cx } = reading({
    bridge: { status: new Error('ssh: connection refused') },
  });
  const tries = () => far.ran().filter(c => c === 'status t').length;
  await until('offline', () => s.link === 'offline');
  const waits = [];
  for (let n = 0; n < 7; n += 1) {
    const before = tries();
    let waited = 0;
    while (tries() === before && waited < 60000) {
      cx.elapse(500);
      waited += 500;
      await settled();
    }
    waits.push(waited);
  }
  assert.deepEqual(waits, [1000, 2000, 4000, 8000, 15000, 15000, 15000]);
  s.close();
});

test('only the newest loop of a session goes on', async () => {
  const { open, s, cx, done } = reading({
    snapshots: [piece(0, [INIT, said('one')])],
  });
  await until('it reads on', () => open.length === 1);
  // The pane's clock starts another (the first one's call may be lost for good).
  const second = s.run(cx);
  await until('the second reads', () => open.length === 2);
  assert.notEqual(open[1].client, open[0].client);
  // The first one's read comes back after all: it ends there, and applies nothing.
  const news = piece(open[0].offset, [said('two')]);
  open[0].answer(news);
  await done;
  assert.deepEqual(notes(s), ['one']);
  await settled();
  assert.equal(open.length, 2, 'the old loop sent no read of its own');
  open[1].answer(news);
  await until('the news is in', () => notes(s).length === 2);
  s.close();
  open.at(-1).answer(piece(s.offset));
  await second;
});

test('stalled: a loop that should have heard from the far side by now and has not', async () => {
  const { open, s, cx } = reading({ snapshots: [piece(0, [INIT])] });
  await until('it reads on', () => open.length === 1);
  // Every read answers within 12 seconds, news or none; twice that is silence.
  cx.elapse(24000);
  assert.equal(s.stalled(), false);
  cx.elapse(1);
  assert.equal(s.stalled(), true);
  open[0].answer(piece(open[0].offset));
  await until('the next read', () => open.length === 2);
  assert.equal(s.stalled(), false, 'an answer without news is still an answer');

  // A message sent from here is echoed at once: four seconds without it and without any
  // answer, and the loop may be deaf.
  await s.user({ text: 'anyone there?' });
  cx.elapse(4000);
  assert.equal(s.stalled(), false);
  cx.elapse(1);
  assert.equal(s.stalled(), true);
  // Not for ever: a message that never shows must not restart the loop every few seconds.
  open[1].answer(piece(open[1].offset));
  await until('the next read', () => open.length === 3);
  assert.equal(s.stalled(), false);
  cx.elapse(56000);
  open[2].answer(piece(open[2].offset));
  await until('the next read', () => open.length === 4);
  cx.elapse(5000);
  assert.equal(s.stalled(), false);

  // A conversation that sleeps, and a pane that closed, have no loop to miss.
  cx.elapse(60000);
  assert.equal(s.stalled(), true);
  s.link = 'stopped';
  assert.equal(s.stalled(), false);
  s.link = 'live';
  s.close();
  assert.equal(s.stalled(), false);
});

// -- starting the daemon ---------------------------------------------------------------------------

test("a start runs the daemon as a terminal of herdr-core, on the session's machine", async () => {
  const far = farSide({ bridge: { ensure: START } });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  await s.ensure();
  assert.deepEqual(far.hc, [
    [
      ...RUN,
      '--on',
      'cloudtop',
      '--cwd',
      '/w',
      '--',
      'python3',
      'bridge.py',
      'daemon',
      't',
    ],
  ]);
  // A daemon that runs already is not started.
  const running = farSide();
  await new Session({ slot: 't', machine: null, cwd: '/w' }).ensure();
  assert.deepEqual(running.hc, []);
});

test('the name is taken by a daemon that lives: it is left alone', async () => {
  const far = farSide({
    bridge: { ensure: START, status: AWAKE },
    hc: () => TAKEN,
  });
  await new Session({ slot: 't', machine: null, cwd: '/w' }).ensure();
  assert.deepEqual(verbs(far), ['run']);
});

test('the name is taken by a terminal with a dead daemon inside: it goes, and the start is tried again', async () => {
  let runs = 0;
  const far = farSide({
    bridge: { ensure: START, status: ASLEEP },
    hc: args => (args[0] === 'run' && (runs += 1) === 1 ? TAKEN : null),
  });
  await new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' }).ensure();
  assert.deepEqual(verbs(far), ['run', 'kill', 'rm', 'run']);
  assert.deepEqual(far.hc[1], ['kill', '--json', 'cloudtop/mc-t']);
  assert.deepEqual(far.hc[2], ['rm', '--json', 'cloudtop/mc-t']);
  assert.deepEqual(far.hc[3], far.hc[0]);
});

test('a start that fails says why, in the words herdr-core gave', async () => {
  farSide({
    bridge: { ensure: START },
    hc: () => ({
      code: 1,
      stdout: '{"error":{"message":"no such machine: cloudtop"}}',
      stderr: '',
    }),
  });
  await assert.rejects(
    () => new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' }).ensure(),
    /could not start the conversation's terminal: no such machine: cloudtop/
  );
  farSide({
    bridge: { ensure: START },
    hc: () => ({ code: 2, stdout: '', stderr: 'usage\nhc: bad flag' }),
  });
  await assert.rejects(
    () => new Session({ slot: 't', machine: null, cwd: '/w' }).ensure(),
    /could not start the conversation's terminal: hc: bad flag/
  );
});

// -- the pane's clock ------------------------------------------------------------------------------

// A pane whose loop runs, as the app would have started it.
async function watching(side) {
  const { far, open } = logSide(side);
  const { v, cx } = await realPane();
  v.session.link = 'connecting';
  const loop = v.session.run(cx);
  return { far, open, v, cx, loop };
}
const copies = n => {
  globalThis.__panes = Array.from({ length: n }, () => ({ mod: 'my-claude' }));
};

test("the pane's clock replaces a loop that went silent, once", async () => {
  const { far, open, v, cx } = await watching({
    snapshots: [piece(0, [INIT, said('one')])],
  });
  await until('it reads on', () => open.length === 1);
  cx.elapse(24000);
  await settled();
  assert.equal(v.kicks, undefined);
  assert.equal(open.length, 1);
  // The read never comes back (the app dropped the call): at the next second a new loop.
  cx.elapse(1000);
  await until('a new loop reads', () => open.length === 2);
  assert.deepEqual(
    v.kicks.map(k => k.why),
    ['silent']
  );
  assert.equal(open[1].offset, open[0].offset);
  // The new loop asks nothing about the daemon again: the link was never lost.
  assert.deepEqual(
    far.ran().filter(c => /^(status|ensure) /.test(c)),
    ['status t', 'ensure t --cwd /w']
  );
  // The new one is given its own time.
  cx.elapse(20000);
  await settled();
  assert.equal(v.kicks.length, 1);
  v.session.close();
});

test('the app may start the new loop a moment later: the clock does not ask for a second one meanwhile', async () => {
  const { open, v, cx } = await watching({ snapshots: [piece(0, [INIT, said('one')])] });
  await until('it reads on', () => open.length === 1);
  const later = [];
  cx.spawn = task => later.push(task);
  cx.elapse(27000);
  assert.equal(later.length, 1);
  assert.equal(v.kicks.length, 1);
  v.session.close();
});

test("the pane's clock ends a call the app dropped, at the call's own deadline", async () => {
  farSide({ bridge: { sessions: LOST } });
  const { v, cx } = await realPane();
  let got = null;
  v.session.far(['sessions', '--limit', '5'], 15000).then(answer => (got = answer));
  await settled();
  cx.elapse(20000);
  await settled();
  assert.equal(got, null, 'not before its deadline: the timeout and a little more');
  cx.elapse(2000);
  await until('it ended', () => got !== null);
  assert.deepEqual(got, { error: 'no answer (sessions)' });
});

test('a copy of the mod that closes takes the pending calls with it: the loop starts again at once', async () => {
  copies(2);
  try {
    const { open, v, cx } = await watching({
      snapshots: [piece(0, [INIT, said('one')])],
    });
    await until('it reads on', () => open.length === 1);
    cx.elapse(3000);
    await settled();
    assert.equal(v.kicks, undefined);
    copies(1);
    cx.elapse(1000);
    await until('a new loop reads', () => open.length === 2);
    assert.deepEqual(
      v.kicks.map(k => k.why),
      ['a copy closed']
    );
    // One more opening is no reason.
    copies(3);
    cx.elapse(2000);
    await settled();
    assert.equal(v.kicks.length, 1);
    v.session.close();
  } finally {
    globalThis.__panes = [];
  }
});

test('a copy closing, or silence, starts no sleeping conversation', async () => {
  copies(2);
  try {
    const { far, open, v, cx } = await watching({
      daemon: 'dead',
      snapshots: [piece(0, [INIT, said('yesterday')], { alive: false })],
    });
    await until('it sleeps', () => v.session.link === 'stopped');
    cx.elapse(1000); // the clock has counted the copies
    await settled();
    const asked = () => [far.ran(), far.tails.length, far.sent(), far.hc.length];
    const before = asked();
    copies(1);
    cx.elapse(1000);
    await settled();
    cx.elapse(120000);
    await settled();
    assert.deepEqual(asked(), before);
    assert.equal(v.kicks, undefined);
    assert.equal(v.session.link, 'stopped');
    assert.deepEqual(open, []);
    v.session.close();
  } finally {
    globalThis.__panes = [];
  }
});

test('the status line is asked of a daemon that runs, and never starts one for it', async () => {
  const far = farSide({ daemon: 'dead' });
  const { v } = await realPane();
  v.session.state.settings = {
    statusLine: { type: 'command', command: 'my-status' },
  };
  v.changed();
  await until('it was asked', () => far.sent().includes('statusline'));
  await settled();
  assert.equal(far.started(), false);
  assert.deepEqual(far.sent(), ['statusline']);
});

test('a pane that closes tells its daemon nobody is looking, and never starts one to say so', async () => {
  const far = farSide({ daemon: 'dead' });
  const { v, cx } = await realPane();
  await v.close(cx);
  assert.deepEqual(far.sent(), ['detach']);
  assert.equal(far.started(), false);
  assert.equal(v.session.closed, true);
});

// -- a conversation that went to a terminal --------------------------------------------------------

const { apply, isBusy } = await import('../mod/store.js');

// The end of a daemon that was stopped for a terminal, as it writes it.
const HANDED = [
  line('b', { type: 'exit', code: 143 }),
  line('b', { type: 'handed_off', to: 'terminal', session_id: 'S' }),
  line('b', { type: 'bridge_exit' }),
];

test('a pane that opens on a conversation that went to a terminal knows it from the log, and starts nothing beside it', async () => {
  const { far, s } = reading({
    daemon: 'dead',
    bridge: { ensure: START, status: () => (far.daemon === 'live' ? AWAKE : ASLEEP) },
    snapshots: [piece(0, [INIT, said('before'), ...HANDED], { alive: false })],
  });
  await until('it sleeps', () => s.link === 'stopped');
  assert.equal(s.handedOff, true);
  // A mode, a model, a sheet's question: none starts a second Claude Code on the same file.
  assert.deepEqual(await s.ask({ subtype: 'set_permission_mode', mode: 'plan' }, { wake: true }), {
    asleep: true,
    handedOff: true,
  });
  await assert.rejects(() => s.send({ op: 'restart', resume: true }, 1000), /in a terminal/);
  assert.equal(far.started(), false);
  assert.deepEqual(far.hc, []);
  // The person's own message brings it back.
  await s.user({ text: 'back here', takeBack: true });
  assert.equal(far.started(), true);
  assert.equal(s.handedOff, false);
  s.close();
});

test("a hand-over stands through the dying turn's last events, until Claude Code is started here again", async () => {
  farSide();
  const { v } = await realPane();
  const state = v.session.state;
  const logged = (k, d) => {
    apply(state, { s: state.seq + 1, t: 1, k, d });
    v.changed();
  };
  logged('b', { type: 'spawn', cwd: '/w' });
  logged('c', WORKING.d);
  // /terminal was answered: Claude Code is gone here. What its turn still wrote arrives after.
  v.session.handedOff = true;
  logged('c', {
    type: 'stream_event',
    event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  });
  assert.equal(isBusy(state), true);
  assert.equal(v.session.handedOff, true);
  for (const end of HANDED) logged(end.k, end.d);
  assert.equal(v.session.handedOff, true);
  logged('b', { type: 'spawn', cwd: '/w' });
  assert.equal(v.session.handedOff, false);
});
