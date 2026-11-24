// The read loop: Session.run and what keeps it alive, against a log that is read by hand.
// A sleeping conversation is shown and not started; what arrives out of order is applied
// in order; a log that started over is read again; a loop that went deaf is replaced by
// the pane's clock, which never replaces the loop of a conversation that sleeps.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { LOST, farSide, passes, piece } from './stubs/far.mjs';
import { context, holdClock, outgoing, realPane } from './stubs/pane.mjs';
import { texts, theme } from './stubs/tree.mjs';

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

// How a log ends when the conversation went on in a terminal.
const HANDED_OVER = [
  { s: 9001, t: 1, k: 'b', d: { type: 'exit', code: 143 } },
  { s: 9002, t: 1, k: 'b', d: { type: 'handed_off', to: 'terminal', session_id: 'S' } },
  { s: 9003, t: 1, k: 'b', d: { type: 'bridge_exit' } },
];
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
  // The message started the daemon (asked for by the person: `--wake`). The loop does not
  // ask again a moment later: a daemon that has not written its pid yet would be started
  // a second time.
  assert.deepEqual(far.ran(), ['status t', 'ensure t --cwd /w --wake']);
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
  outgoing(s, { uuid: 'typed-here', text: 'x' });
  outgoing(s, { uuid: 'not-there-yet', text: 'y' });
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
  // One that waits in Claude Code's queue is in the log too.
  const queued = await s.user({ text: 'next' });
  far.daemon = 'dead';
  s.wentToTerminal(); // so the failed send is not a start
  await assert.rejects(() => s.user({ text: 'lost' }));
  assert.equal(s.outbox.length, 2);
  await until('reads wait', () => open.length >= 3);
  const echo = line('u', { type: 'user', uuid: queued, text: 'next' });
  for (const poll of open.slice(2)) poll.answer(piece(poll.offset, [echo]));
  await until('it is queued', () => s.state.queue.some(q => q.uuid === queued));
  // (The one that failed stays until its words are in a box again, or the next send:
  // dropped at the next line of the log, a command's red bubble went with no word.)
  assert.deepEqual(
    s.outbox.map(m => m.text),
    ['lost']
  );
  s.inBox(s.outbox[0]);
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

test("a conversation on another machine: every call runs there, and the start carries its folder, options and the conversation to resume", async () => {
  const far = farSide({
    daemon: 'dead',
    bridge: { ensure: START, status: { alive: false, log: false, meta: {} } },
    tail: () => new Promise(() => {}),
  });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w', opts: { model: 'haiku' }, resume: 'R' });
  s.run(context());
  await until('it reads', () => far.tails.length === 1);
  // The daemon has no socket in its first moment: the message waits for it.
  await s.user({ text: 'hello' });
  const opts = Buffer.from('{"model":"haiku"}').toString('base64');
  assert.equal(
    far.ran().find(call => call.startsWith('ensure')),
    `ensure t --cwd /w --opts ${opts} --resume R`
  );
  // The helper's copy, the start, the read and the message: none on this computer.
  assert.ok(far.on.length >= 4, String(far.on.length));
  assert.deepEqual([...new Set(far.on)], ['cloudtop']);
  assert.deepEqual(far.tails.map(t => t.on), ['cloudtop']);
  assert.deepEqual(far.asked.map(a => a.on), far.asked.map(() => 'cloudtop'));
  assert.deepEqual(far.hc[0].slice(0, 9), [...RUN, '--on', 'cloudtop']);
  // Sent a moment too early, then again to the socket it waits for.
  assert.deepEqual(far.asked.filter(a => a.op === 'user').map(a => a.waitSock), [undefined, 20]);
  s.close();
});

test('a pane made to resume a conversation, opened again when its slot has one of its own and no daemon: nothing is started', async () => {
  for (const [how, ending, handed] of [
    ['asleep', [line('b', { type: 'bridge_exit' })], false],
    ['in a terminal', HANDED_OVER, true],
  ]) {
    const far = farSide({
      daemon: 'dead',
      bridge: { ensure: START, status: () => (far.daemon === 'dead' ? ASLEEP : AWAKE) },
      tail: call => (call.offset === 0 ? piece(0, [INIT, said('since'), ...ending], { alive: false }) : new Promise(() => {})),
    });
    // (An app start, a save of the mod: the pane is made again with the props it had.)
    const s = new Session({ slot: 't', machine: null, cwd: '/w', resume: 'R' });
    s.run(context());
    await until(`it sleeps (${how})`, () => s.link === 'stopped');
    assert.deepEqual(far.ran(), ['status t'], how);
    assert.deepEqual(far.hc, [], how);
    assert.equal(s.handedOff, handed, how);
    // The person's message wakes the slot's own conversation, not the prop's.
    await s.user({ text: 'go on', takeBack: true });
    assert.equal(far.ran().find(call => call.startsWith('ensure')), 'ensure t --cwd /w --wake', how);
    s.close();
  }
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

test("a loop that was replaced while it waited for the log's start applies nothing when that comes after all", async () => {
  const reads = [];
  farSide({
    bridge: { status: AWAKE },
    tail: call => new Promise(resolve => reads.push({ ...call, answer: resolve })),
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  const cx = context();
  const first = s.run(cx);
  await until('the first loop reads', () => reads.length === 1);
  s.run(cx);
  await until('the second loop reads', () => reads.length === 2);
  reads[1].answer(piece(0, [INIT, said('now')]));
  await until('it reads on', () => reads.length === 3);
  const stood = [s.offset, s.snapshotAt, s.lastPollAt];
  cx.elapse(5000);
  // What the first loop asked for arrives late, and is older than what is shown.
  reads[0].answer(piece(0, [INIT, said('then'), said('and then')]));
  await first;
  assert.deepEqual(notes(s), ['now']);
  assert.deepEqual([s.offset, s.snapshotAt, s.lastPollAt], stood);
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

// Whether the loop should have heard from the far side by now and has not.
const stalled = s => Boolean(s.stall());

test('stalled: a loop that should have heard from the far side by now and has not', async () => {
  const { open, s, cx } = reading({ snapshots: [piece(0, [INIT])] });
  await until('it reads on', () => open.length === 1);
  // Every read answers within 12 seconds, news or none; twice that is silence.
  cx.elapse(24000);
  assert.equal(stalled(s), false);
  cx.elapse(1);
  assert.equal(stalled(s), true);
  open[0].answer(piece(open[0].offset));
  await until('the next read', () => open.length === 2);
  assert.equal(stalled(s), false, 'an answer without news is still an answer');

  // A message sent from here is echoed at once: four seconds without it and without any
  // answer, and the loop may be deaf.
  await s.user({ text: 'anyone there?' });
  cx.elapse(4000);
  assert.equal(stalled(s), false);
  cx.elapse(1);
  assert.equal(stalled(s), true);
  // Not for ever: a message that never shows must not restart the loop every few seconds.
  open[1].answer(piece(open[1].offset));
  await until('the next read', () => open.length === 3);
  assert.equal(stalled(s), false);
  cx.elapse(56000);
  open[2].answer(piece(open[2].offset));
  await until('the next read', () => open.length === 4);
  cx.elapse(5000);
  assert.equal(stalled(s), false);

  // A conversation that sleeps, and a pane that closed, have no loop to miss.
  cx.elapse(60000);
  assert.equal(stalled(s), true);
  s.link = 'stopped';
  assert.equal(stalled(s), false);
  s.link = 'live';
  s.close();
  assert.equal(stalled(s), false);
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
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const started = s.ensure();
  // (Only once the slot has said so for a few seconds: a daemon that is starting says
  // the same in its first moment, see test/link16-taken.test.mjs.)
  for (let sec = 0; sec < 5; sec += 1) {
    await settled();
    passes(1000);
    s.tick();
  }
  await started;
  // (`get`: at the first "no daemon" herdr-core is asked what is under the name, see
  // test/arm18-taken.test.mjs.)
  assert.deepEqual(verbs(far), ['run', 'get', 'kill', 'rm', 'run']);
  assert.deepEqual(far.hc[1], ['get', '--json', 'cloudtop/mc-t']);
  assert.deepEqual(far.hc[2], ['kill', '--json', 'cloudtop/mc-t']);
  assert.deepEqual(far.hc[3], ['rm', '--json', 'cloudtop/mc-t']);
  assert.deepEqual(far.hc[4], far.hc[0]);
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
  assert.deepEqual(v.session.kicks, []);
  assert.equal(open.length, 1);
  // The read never comes back (the app dropped the call): at the next second a new loop.
  cx.elapse(1000);
  await until('a new loop reads', () => open.length === 2);
  assert.deepEqual(
    v.session.kicks.map(k => k.why),
    ['silent']
  );
  assert.equal(open[1].offset, open[0].offset);
  // The new loop asks nothing about the daemon again: the link was never lost.
  assert.deepEqual(
    far.ran().filter(c => /^(status|ensure) /.test(c)),
    [`status ${v.slot}`, `ensure ${v.slot} --cwd /w`]
  );
  // The new one is given its own time.
  cx.elapse(20000);
  await settled();
  assert.equal(v.session.kicks.length, 1);
  v.session.close();
});

test('the app may start the new loop a moment later: the clock does not ask for a second one meanwhile', async () => {
  const { open, v, cx } = await watching({ snapshots: [piece(0, [INIT, said('one')])] });
  await until('it reads on', () => open.length === 1);
  const later = [];
  cx.spawn = task => later.push(task);
  cx.elapse(27000);
  assert.equal(later.length, 1);
  assert.equal(v.session.kicks.length, 1);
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
    assert.deepEqual(v.session.kicks, []);
    copies(1);
    cx.elapse(1000);
    await until('a new loop reads', () => open.length === 2);
    assert.deepEqual(
      v.session.kicks.map(k => k.why),
      ['a copy closed']
    );
    // One more opening is no reason.
    copies(3);
    cx.elapse(2000);
    await settled();
    assert.equal(v.session.kicks.length, 1);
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
    assert.deepEqual(v.session.kicks, []);
    assert.equal(v.session.link, 'stopped');
    assert.deepEqual(open, []);
    v.session.close();
  } finally {
    globalThis.__panes = [];
  }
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

// What `status` answers for a slot a pane marked: /terminal there found no daemon, so no
// log line says where the conversation went.
const MARKED = { ...ASLEEP, meta: { ...ASLEEP.meta, handed_off: 'terminal' } };

test('a terminal took a conversation whose daemon was gone already: a pane that opens later knows it from the slot', async () => {
  const { far, open, s, cx } = reading({
    daemon: 'dead',
    bridge: { ensure: START, status: () => (far.daemon === 'live' ? AWAKE : MARKED) },
    snapshots: [
      piece(0, [INIT, said('before')], { alive: false }),
      piece(0, [INIT, said('before'), said('back')], { g: 2 }),
    ],
  });
  await until('it sleeps', () => s.link === 'stopped');
  assert.equal(s.handedOff, true);
  await assert.rejects(() => s.send({ op: 'restart', resume: true }, 1000), /in a terminal/);
  assert.equal(far.started(), false);
  // The person's own message brings it back; when that daemon ends later the
  // conversation only sleeps: the word of the slot was about the time before.
  await s.user({ text: 'back here', takeBack: true });
  assert.equal(s.handedOff, false);
  await until('it reads again', () => open.length === 1);
  open[0].answer([{ from: 0, o: 0, alive: true, g: 2, rewound: true }]);
  await until('it reads the new log', () => open.length === 2);
  cx.elapse(60000); // (a daemon just started is not believed dead)
  far.daemon = 'dead';
  open[1].answer(piece(open[1].offset, [line('b', { type: 'bridge_exit' })], { alive: false, g: 2 }));
  await until('it sleeps again', () => s.link === 'stopped');
  assert.equal(s.handedOff, false);
  s.close();
});

test('the slot says "in a terminal" and its log is longer than one answer: the pane knows it once the log is read to its end', async () => {
  const first = piece(0, [INIT, said('before')], { alive: false, more: true });
  const { far, open, s } = reading({
    daemon: 'dead',
    bridge: { ensure: START, status: () => (far.daemon === 'live' ? AWAKE : MARKED) },
    snapshots: [first],
  });
  await until('it reads on', () => open.length === 1);
  assert.equal(s.link, 'live');
  // The rest of the log holds the start of the time before: read after the slot's word,
  // it does not undo it.
  open[0].answer(
    piece(first[0].o, [line('b', { type: 'spawn', cwd: '/w' }), said('more of it')], { alive: false })
  );
  await until('the rest is read', () => open.length === 2);
  open[1].answer(piece(open[1].offset, [], { alive: false }));
  await until('it sleeps', () => s.link === 'stopped');
  assert.deepEqual(notes(s), ['before', 'more of it']);
  assert.equal(s.handedOff, true);
  assert.equal(far.started(), false);
  s.close();
});

test('a pane still reading the log of a conversation in a terminal when another pane took it back: when that daemon ends later, the conversation only sleeps', async () => {
  // The slot said "in a terminal" when this pane connected, and its log is longer than
  // one answer: the pane has not come to its end, and does not sleep yet.
  const { far, open, s, cx } = reading({
    daemon: 'dead',
    bridge: { status: () => (far.daemon === 'live' ? AWAKE : MARKED) },
    snapshots: [
      piece(0, [INIT, said('before')], { alive: false, more: true }),
      piece(0, [INIT, said('before'), said('back')], { g: 2 }),
    ],
  });
  await until('it reads on', () => open.length === 1);
  // Another pane sent the person's message meanwhile: a daemon lives, the log starts over.
  far.daemon = 'live';
  open[0].answer([{ from: 0, o: 0, alive: true, g: 2, rewound: true }]);
  await until('it reads the new log', () => open.length === 2);
  assert.deepEqual(notes(s), ['before', 'back']);
  assert.equal(s.handedOff, false);
  cx.elapse(60000);
  far.daemon = 'dead';
  open[1].answer(piece(open[1].offset, [line('b', { type: 'bridge_exit' })], { alive: false, g: 2 }));
  await until('it sleeps', () => s.link === 'stopped');
  assert.equal(s.handedOff, false, 'what the slot said was about the time before');
  s.close();
});

test('a pane that sleeps beside the one that sent its conversation to a terminal learns it when it looks again', async () => {
  let marked = false;
  const { far, v, cx } = await watching({
    daemon: 'dead',
    bridge: { status: () => (marked ? MARKED : ASLEEP) },
    snapshots: [piece(0, [INIT, said('yesterday')], { alive: false })],
  });
  await until('it sleeps', () => v.session.link === 'stopped');
  assert.equal(v.session.handedOff, false);
  marked = true;
  v.lastRender = Date.now();
  const drawn = cx.notified;
  await pass(cx, 1000);
  assert.equal(v.session.handedOff, true);
  assert.ok(cx.notified > drawn, 'and says so');
  assert.equal(v.session.link, 'stopped');
  assert.equal(far.started(), false);
  v.session.close();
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
  v.session.wentToTerminal();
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

// -- a daemon that is being put to sleep -------------------------------------------------------------

const GOING = { ok: false, error: 'this conversation is being put to sleep: send that again' };

test('a daemon that is ending takes no message: it is sent again from here once the daemon is gone', async () => {
  let taken = 0;
  const far = farSide({
    bridge: { ensure: START, status: () => (far.daemon === 'live' ? AWAKE : ASLEEP) },
    ops: {
      user() {
        taken += 1;
        if (taken > 1) return { ok: true };
        far.daemon = 'dead'; // it ends a moment after it said so
        return GOING;
      },
    },
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  let sent = null;
  s.user({ text: 'one more thing' }).then(uuid => (sent = uuid));
  await settled();
  assert.equal(sent, null, 'not at once: the daemon is still ending');
  assert.deepEqual(far.ran(), []);
  s.tick(Date.now() + 2000); // the pane's clock
  await until('it was sent', () => sent !== null);
  // Asked whether the daemon is gone; a new one started; the same message sent to it.
  assert.deepEqual(far.ran(), ['status t', 'ensure t --cwd /w --wake']);
  const tries = far.asked.filter(a => a.op === 'user');
  assert.deepEqual(
    tries.map(a => a.uuid),
    [sent, sent, sent] // refused, nobody there, taken
  );
  assert.equal(taken, 2);
});

test('a message sent while the daemon ends for a terminal starts nothing beside it; the next one, sent on purpose, brings the conversation back', async () => {
  // Enter was pressed while /terminal (in this pane or another of the slot) was ending
  // the daemon: the box sends it as the person's own message, which may take a
  // conversation back from a terminal. This one was not meant to.
  const handed = { ...ASLEEP, meta: { ...ASLEEP.meta, handed_off: 'terminal' } };
  let taken = 0;
  const far = farSide({
    bridge: { ensure: START, status: () => (far.daemon === 'dead' ? handed : AWAKE) },
    ops: {
      user() {
        if ((taken += 1) > 1) return { ok: true };
        far.daemon = 'dead';
        return GOING;
      },
    },
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  let failed = null;
  s.user({ text: 'one more thing', takeBack: true }).catch(e => (failed = e));
  await settled();
  s.tick(Date.now() + 2000); // the pane's clock
  await until('it was refused', () => failed !== null);
  assert.match(failed.message, /went to a terminal/);
  assert.equal(far.started(), false);
  assert.deepEqual(far.hc, []);
  assert.equal(s.handedOff, true);
  // Enter again: the person saw where the conversation is.
  await s.user({ text: 'one more thing', takeBack: true });
  assert.equal(far.started(), true);
  assert.equal(s.handedOff, false);
});

test('a daemon that does not end is asked once more, and then its word is the answer', async () => {
  let taken = 0;
  farSide({
    bridge: { status: AWAKE },
    ops: {
      restart() {
        taken += 1;
        return GOING;
      },
    },
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  let failed = null;
  s.restart({ resume: true }).catch(e => (failed = e));
  for (let round = 0; round < 20 && !failed; round += 1) {
    await settled();
    s.tick(Date.now() + 2000);
  }
  await until('it gave up', () => failed !== null);
  assert.match(failed.message, /being put to sleep/);
  assert.equal(taken, 2);
});

// -- a log longer than one answer --------------------------------------------------------------------

test('a log longer than one answer is read on in large pieces; what it holds was given back and rung for long ago', async () => {
  const cancelled = uuid => [
    line('u', { type: 'user', uuid, text: `typed ${uuid}` }),
    line('c', { type: 'command_lifecycle', command_uuid: uuid, state: 'cancelled' }),
  ];
  const snapshot = piece(0, [INIT, WORKING, said('one')], { more: true });
  const { open, s, cx } = reading({ snapshots: [snapshot] });
  // One large read at a time, turn or no turn: five at once would be 20 MB on the way.
  await until('it reads on', () => open.length === 1);
  await settled();
  assert.deepEqual(open.map(poll => poll.max), [4000000]);
  cx.elapse(5000);
  const two = piece(open[0].offset, [said('two'), ...cancelled('a')], { more: true });
  open[0].answer(two);
  await until('the next read', () => open.length === 2);
  await settled();
  assert.deepEqual(open.map(poll => poll.max), [4000000, 4000000]);
  // Still what the pane reads as it opens: nothing to give back, nothing to ring for.
  assert.deepEqual(s.state.returned, []);
  assert.equal(Date.now() - s.snapshotAt, 0);
  cx.elapse(5000);
  const three = piece(two[0].o, [said('three')]);
  open[1].answer(three);
  await until('the next reads', () => open.length === 7);
  // Level with the log: reads are as small as ever, several wait while Claude works,
  // and what comes now is news.
  assert.deepEqual(open.slice(2).map(poll => poll.max), [undefined, undefined, undefined, undefined, undefined]);
  cx.elapse(5000);
  open[2].answer(piece(three[0].o, cancelled('b')));
  await until('it came back', () => s.state.returned.length === 1);
  assert.deepEqual(
    s.state.returned.map(r => r.text),
    ['typed b']
  );
  assert.equal(Date.now() - s.snapshotAt, 5000);
  assert.deepEqual(notes(s), ['one', 'two', 'three']);
  s.close();
});

test('a sleeping conversation with a long log is read to its end, then sleeps; nothing is started', async () => {
  const snapshot = piece(0, [INIT, said('one')], { alive: false, more: true });
  const { far, open, s, done } = reading({
    daemon: 'dead',
    snapshots: [snapshot],
  });
  await until('it reads on', () => open.length === 1);
  // Nobody writes this log any more: a read has nothing to wait for.
  assert.deepEqual(
    { offset: open[0].offset, wait: open[0].wait, max: open[0].max },
    { offset: snapshot[0].o, wait: 0, max: 4000000 }
  );
  const two = piece(open[0].offset, [said('two')], { alive: false, more: true });
  open[0].answer(two);
  await until('the next read', () => open.length === 2);
  const three = piece(two[0].o, [said('three')], { alive: false });
  open[1].answer(three);
  await until('the last read', () => open.length === 3);
  assert.equal(s.link, 'live');
  assert.deepEqual({ wait: open[2].wait, max: open[2].max }, { wait: 0, max: undefined });
  open[2].answer(piece(three[0].o, [], { alive: false }));
  await until('it sleeps', () => s.link === 'stopped');
  assert.deepEqual(notes(s), ['one', 'two', 'three']);
  assert.deepEqual(far.ran(), ['status t']);
  assert.deepEqual(far.hc, []);
  await settled();
  assert.equal(open.length, 3);
  s.close();
  await done;
});

// -- what must not start a conversation that sleeps --------------------------------------------------

test('Stop and an answer to a card start nothing on a conversation that sleeps: the answer says its request is gone', async () => {
  const far = farSide({ daemon: 'dead' });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  assert.equal((await s.interrupt()).dead, true);
  await assert.rejects(() => s.respond('ask-1', { behavior: 'allow' }), /the request is gone/);
  assert.deepEqual(far.sent(), ['interrupt', 'respond']);
  assert.deepEqual(far.ran(), []);
  assert.deepEqual(far.hc, []);
});

test('/stop in a pane whose conversation sleeps starts nothing and stops nothing', async () => {
  const far = farSide({ daemon: 'dead' });
  const { v, cx } = await realPane();
  await v.runLocal('stop', '', cx);
  assert.deepEqual(far.sent(), ['interrupt']);
  assert.deepEqual(far.ran(), []);
  assert.equal(v.session.state.run.stopping, false);
  assert.equal(v.error, null);
});

test("a conversation another pane woke: a send that went through wakes this pane's reading too", async () => {
  const { far, open, s } = reading({
    daemon: 'dead',
    snapshots: [
      piece(0, [INIT, said('yesterday')], { alive: false }),
      piece(0, [INIT, said('yesterday'), said('today')], { g: 2 }),
    ],
  });
  await until('it sleeps', () => s.link === 'stopped');
  // Another pane of the slot sent a message: the daemon runs again.
  far.daemon = 'live';
  await s.user({ text: 'me too' });
  await until('it reads again', () => open.length === 1);
  assert.deepEqual(far.hc, [], 'the daemon was there: none was started from here');
  // Its reader holds an offset into the log of the daemon before: it begins again.
  open[0].answer([{ from: 0, o: 0, alive: true, g: 2, rewound: true }]);
  await until('it reads the new log', () => notes(s).includes('today'));
  assert.equal(s.link, 'live');
  s.close();
});

test('a daemon told to stop, or told that nobody looks, does not wake the reading of a conversation that sleeps', async () => {
  const { far, open, s } = reading({
    daemon: 'dead',
    snapshots: [piece(0, [INIT, said('yesterday')], { alive: false })],
  });
  await until('it sleeps', () => s.link === 'stopped');
  far.daemon = 'live';
  await s.send({ op: 'stop' }, 1000);
  await s.send({ op: 'detach' }, 1000);
  await settled();
  assert.equal(s.link, 'stopped');
  assert.deepEqual(open, []);
  s.close();
});

// -- a daemon found dead without a word ----------------------------------------------------------------

// A turn in which Claude Code asks for a yes, and a message of the person waits behind it.
const ASKING = [
  INIT,
  WORKING,
  line('c', {
    type: 'assistant',
    uuid: 'A1',
    message: { id: 'm', content: [{ type: 'tool_use', id: 'toolu_1', name: 'Bash', input: { command: 'make' } }] },
  }),
  line('c', {
    type: 'control_request',
    request_id: 'ask-1',
    request: { subtype: 'can_use_tool', tool_name: 'Bash', tool_use_id: 'toolu_1', input: { command: 'make' } },
  }),
  line('u', { type: 'user', uuid: 'queued-1', text: 'and then the tests' }),
];
const under = s => ({
  asks: s.state.asks.length,
  queue: s.state.queue.length,
  call: s.state.tools.get('toolu_1')?.state,
  run: s.state.run.state,
});

test('a daemon that died while the pane read: its card, its queue and its running call are over, and the queue goes back to the box', async () => {
  const { open, s, news } = reading({ snapshots: [piece(0, ASKING)] });
  await until('reads wait', () => open.length === 5);
  assert.deepEqual(under(s), { asks: 1, queue: 1, call: 'asking', run: 'requires_action' });
  const told = news.length;
  // kill -9: no `exit`, no `bridge_exit`. A read finds nobody alive and nothing new.
  open[0].answer(piece(open[0].offset, [], { alive: false }));
  await until('it sleeps', () => s.link === 'stopped');
  assert.deepEqual(under(s), { asks: 0, queue: 0, call: 'interrupted', run: 'stopped' });
  assert.deepEqual(
    s.state.returned.map(r => r.text),
    ['and then the tests']
  );
  assert.equal(news.length, told + 1, 'the pane is told: its card and its status follow');
  s.close();
});

test('a pane that opens on such a log shows none of it as going on, and gives nothing back a second time', async () => {
  const { far, s, news } = reading({
    daemon: 'dead',
    snapshots: [piece(0, ASKING, { alive: false })],
  });
  await until('it sleeps', () => s.link === 'stopped');
  assert.deepEqual(under(s), { asks: 0, queue: 0, call: 'interrupted', run: 'stopped' });
  assert.deepEqual(s.state.returned, []);
  assert.equal(news.length, 2, 'told of the log, and of its end');
  assert.deepEqual(far.ran(), ['status t']);
  s.close();
});

// -- a far side that hangs -----------------------------------------------------------------------------

// Time passes a second at a time, and what was answered meanwhile runs through.
async function pass(cx, ms) {
  for (let at = 0; at < ms; at += 1000) {
    cx.elapse(1000);
    await settled();
  }
}

test('a far side that stops answering without failing: the loop is replaced once, then the pane says it is not connected', async () => {
  let hangs = false;
  const { far, open, v, cx } = await watching({
    bridge: { status: () => (hangs ? LOST : AWAKE) },
    snapshots: [piece(0, [INIT, said('one')])],
  });
  await until('it reads on', () => open.length === 1);
  hangs = true; // ssh hangs: no call fails, none answers
  await pass(cx, 25000);
  assert.deepEqual(
    v.session.kicks.map(k => k.why),
    ['silent']
  );
  assert.equal(open.length, 2, 'a new loop reads');
  assert.equal(v.session.link, 'live');
  // The new loop hears nothing either: this is no lost call.
  await pass(cx, 25000);
  assert.deepEqual(
    v.session.kicks.map(k => k.why),
    ['silent', 'silent']
  );
  assert.equal(v.session.link, 'offline');
  assert.match(v.session.error, /no answer/);
  assert.ok(
    texts(v.stoppedNote(theme)).some(text => /^Not connected: /.test(text)),
    texts(v.stoppedNote(theme)).join(' | ')
  );
  // While it is known to be away the loop itself tries again: the clock replaces nothing.
  const asked = far.ran().length;
  await pass(cx, 60000);
  assert.equal(v.session.kicks.length, 2);
  assert.equal(v.session.link, 'offline');
  assert.ok(far.ran().length > asked);
  // It answers again: the link is back, and reads on from where it was.
  hangs = false;
  await pass(cx, 30000);
  assert.equal(v.session.link, 'live');
  assert.equal(v.session.error, null);
  assert.equal(open[open.length - 1].offset, open[0].offset);
  v.session.close();
});

test('a loop replaced for silence that then hears from the far side is not taken for a lost link', async () => {
  const { open, v, cx } = await watching({ snapshots: [piece(0, [INIT, said('one')])] });
  await until('it reads on', () => open.length === 1);
  // Every word the link is given from here on: a loop that starts would set a link said
  // to be lost back to "live" at once, and how it stands at the end would not tell.
  const words = [];
  let link = v.session.link;
  Object.defineProperty(v.session, 'link', {
    get: () => link,
    set: next => {
      words.push(next);
      link = next;
    },
  });
  await pass(cx, 25000);
  assert.equal(v.session.kicks.length, 1);
  // The new loop's read comes back with nothing new: the far side is there.
  open[1].answer(piece(open[1].offset));
  await until('the next read', () => open.length === 3);
  // …and then a call is lost again, much later.
  await pass(cx, 25000);
  assert.deepEqual(
    v.session.kicks.map(k => k.why),
    ['silent', 'silent']
  );
  assert.equal(v.session.link, 'live');
  assert.deepEqual(words, [], 'never said to be away');
  v.session.close();
});

test('a message that is slow to show replaces the loop, and is never taken for a lost link', async () => {
  const { open, v, cx } = await watching({ snapshots: [piece(0, [INIT, said('one')])] });
  await until('it reads on', () => open.length === 1);
  await v.session.user({ text: 'anyone there?' });
  await pass(cx, 12000);
  assert.ok(v.session.kicks.length >= 2, `${v.session.kicks.length} kicks`);
  assert.deepEqual([...new Set(v.session.kicks.map(k => k.why))], ['no echo']);
  assert.equal(v.session.link, 'live');
  v.session.close();
});

test("the daemon's last line puts the pane to sleep at once: no read is left waiting for nobody", async () => {
  const { open, s } = reading({ snapshots: [piece(0, [INIT, WORKING, said('one')])] });
  await until('reads wait', () => open.length === 5);
  // Its end arrives while it still holds its lock: "alive", and about to be gone.
  open[0].answer(
    piece(open[0].offset, [line('b', { type: 'exit', code: 0 }), line('b', { type: 'bridge_exit' })])
  );
  await until('it sleeps', () => s.link === 'stopped');
  await settled();
  assert.equal(open.length, 5, 'no further read was sent');
  assert.equal(s.state.run.state, 'stopped');
  s.close();
});

test('a daemon just started from here is waited for, whatever the log before it ends with', async () => {
  const start = { start: { argv: ['python3', '-c', 'daemon'] }, name: 'mc-t', cwd: '/w', meta: {} };
  const { open, s } = reading({
    bridge: { ensure: start, status: AWAKE },
    // The new daemon has not begun its log: what is there is the end of the one before.
    snapshots: [piece(0, [INIT, said('before'), line('b', { type: 'bridge_exit' })], { alive: false })],
  });
  await until('it reads on', () => open.length === 1);
  assert.equal(s.link, 'live');
  assert.equal(open[0].wait, 12);
  s.close();
});

test('a pane that slept on a daemon that lives after all reads on once it is woken', async () => {
  // "Nobody alive" was a wrong word (the slot's lock could not be looked at for a moment).
  const { far, open, s } = reading({ snapshots: [piece(0, [INIT, WORKING, said('one')])] });
  await until('reads wait', () => open.length === 5);
  open[0].answer(piece(open[0].offset, [], { alive: false }));
  await until('it sleeps', () => s.link === 'stopped');
  // A message goes through to the daemon that was there all along: the reading is woken,
  // and what the same log brings next is read like any news.
  await s.user({ text: 'still there?' });
  await until('it reads again', () => open.length > 5);
  const next = open[open.length - 1];
  open[open.length - 1].answer(piece(next.offset, [said('two')]));
  await until('the news is in', () => notes(s).includes('two'));
  await settled();
  assert.equal(s.link, 'live');
  assert.equal(far.hc.length, 0);
  s.close();
});

// -- a conversation woken from elsewhere ---------------------------------------------------------------

// A pane in view, left alone: the app draws it when it asks to be drawn, not otherwise.
// A second at a time.
async function inView(v, cx, ms) {
  let drawn = cx.notified;
  for (let at = 0; at < ms; at += 1000) {
    cx.elapse(1000);
    await settled();
    if (cx.notified !== drawn) v.lastRender = Date.now();
    drawn = cx.notified;
  }
}
const slept = () => ({
  daemon: 'dead',
  snapshots: [piece(0, [INIT, said('yesterday')], { alive: false })],
});
const statusAsked = far => far.ran().filter(call => call.startsWith('status')).length;

test('a sleeping pane in view asks now and then whether its conversation was woken elsewhere; out of view it asks nothing', async () => {
  const { far, open, v, cx } = await watching(slept());
  await until('it sleeps', () => v.session.link === 'stopped');
  const before = statusAsked(far);
  // Another tab is shown: nothing is asked, however long that lasts.
  await pass(cx, 300000);
  assert.equal(statusAsked(far), before);
  // In view: no more than two questions a minute, and nothing else but, for each
  // question that found no daemon, one read from the pane's place that waits for
  // nothing (24R5: whether the log started over while nobody here ran the
  // conversation; test/d24b-asleep.test.mjs).
  const others = () => [far.sent(), far.hc.length, far.started()];
  const quiet = others();
  const reads = far.tails.length;
  await inView(v, cx, 120000);
  const asked = statusAsked(far) - before;
  assert.ok(asked >= 3 && asked <= 4, `${asked} questions in two minutes`);
  assert.deepEqual(others(), quiet);
  const looked = far.tails.slice(reads);
  assert.ok(looked.length <= asked, `${looked.length} reads for ${asked} questions`);
  assert.ok(
    looked.every(read => read.wait === 0 && read.client === null && read.offset > 0),
    JSON.stringify(looked)
  );
  assert.equal(v.session.link, 'stopped');
  // Another pane of the slot sent a message: the daemon runs, and this pane reads on.
  // (The look's own reads wait on this far side, which answers none: each ended at its
  // deadline. The read that says "it reads again" is the loop's.)
  open.length = 0;
  far.daemon = 'live';
  let waited = 0;
  for (; !open.length && waited < 60000; waited += 1000) await inView(v, cx, 1000);
  assert.ok(waited <= 32000, `it read again after ${waited / 1000} s`);
  assert.equal(v.session.link, 'live');
  assert.deepEqual(far.hc, [], 'nothing was started from here');
  // Awake, it has no such question to ask.
  const awake = statusAsked(far);
  await inView(v, cx, 20000);
  assert.equal(statusAsked(far), awake);
  v.session.close();
});

test('a sleeping pane whose tab is shown again asks at once', async () => {
  const { far, open, v, cx } = await watching(slept());
  await until('it sleeps', () => v.session.link === 'stopped');
  await pass(cx, 300000);
  const before = statusAsked(far);
  far.daemon = 'live';
  v.lastRender = Date.now(); // the app draws the tab it shows
  cx.elapse(1000);
  await until('it reads again', () => open.length === 1);
  assert.equal(statusAsked(far) > before, true);
  v.session.close();
});

test('a pane that just fell asleep does not ask at once: the daemon may still be on its way out', async () => {
  const { far, open, v, cx } = await watching({ snapshots: [piece(0, [INIT, said('one')])] });
  await until('it reads on', () => open.length === 1);
  // Awake and in view for half a minute (its reads are answered: nothing new).
  await inView(v, cx, 15000);
  open[0].answer(piece(open[0].offset));
  await until('it reads on', () => open.length === 2);
  await inView(v, cx, 15000);
  far.daemon = 'dead';
  open[1].answer(piece(open[1].offset, [], { alive: false }));
  await until('it sleeps', () => v.session.link === 'stopped');
  const before = statusAsked(far);
  v.lastRender = Date.now();
  await inView(v, cx, 20000);
  assert.equal(statusAsked(far), before);
  await inView(v, cx, 15000);
  assert.equal(statusAsked(far), before + 1);
  v.session.close();
});

// -- a long log over a slow link -------------------------------------------------------------------------

test('a read of the past is not taken for silence: it has until its own deadline, and no second loop asks for the same bytes', async () => {
  // The first read (the log's start, megabytes of it) is still on its way after 30 s.
  let first = null;
  const far = farSide({
    bridge: { status: AWAKE },
    tail: call =>
      call.offset === 0
        ? new Promise(resolve => (first = resolve))
        : new Promise(resolve => later.push({ ...call, answer: resolve })),
  });
  const later = [];
  const { v, cx } = await realPane();
  v.session.link = 'connecting';
  v.session.run(cx);
  await until('the first read is asked', () => far.tails.length === 1);
  await pass(cx, 30000);
  assert.deepEqual(v.session.kicks, [], 'no loop was replaced');
  // (The same loop asked once more beside it, for the log's first quarter megabyte: a
  // call that vanished would not answer at all. Whichever answers is the log's start:
  // here the second asking, once the megabytes of the first are out of their time. By
  // the 24 s the quarter megabyte took they may take minutes: 7P1.)
  assert.deepEqual(
    far.tails.map(read => read.max),
    [undefined, 250000]
  );
  assert.equal(v.session.link, 'live');
  first(piece(0, [INIT, WORKING, said('one')], { more: true }));
  await settled();
  await pass(cx, 9000);
  await until('it reads on', () => later.length === 1);
  // So is the next piece of a log longer than one answer, mid-turn or not; a message
  // typed meanwhile shows only when the reading is level, and is no sign of deafness.
  outgoing(v.session, { uuid: 'typed-meanwhile', text: 'hello' });
  await pass(cx, 40000);
  assert.deepEqual(v.session.kicks, [], 'no loop was replaced');
  // (The same loop asked for the piece once more beside it, plainly and small, as for
  // the log's start: 6P7. The first answers after all, and is the one taken.)
  assert.deepEqual(
    later.map(read => [read.max, Boolean(read.client)]),
    [
      [4000000, true],
      [250000, false],
    ]
  );
  assert.equal(v.session.link, 'live');
  later[0].answer(piece(later[0].offset, [said('two')]));
  await until('it is level', () => later.length === 7);
  assert.deepEqual(notes(v.session), ['one', 'two']);
  // Level with the log, silence is silence again.
  v.session.sent.clear();
  await pass(cx, 25000);
  assert.equal(v.session.kicks.length, 1);
  v.session.close();
});

test('a read of the past that misses its deadline is asked again as it was, once, and then at half the size each time, down to a quarter megabyte', async () => {
  const { far, open, v, cx } = await watching({
    snapshots: [piece(0, [INIT, said('one')], { more: true })],
  });
  await until('it reads on', () => open.length === 1);
  // (Each piece is asked for a second time beside the first when it is late, plainly
  // and small: 6P7. Here neither is ever answered. The pieces are the first askings.)
  const pieces = () => open.filter(poll => poll.client);
  const sizes = () => pieces().map(poll => poll.max);
  // A read that failed at once (the link dropped) says nothing about the size.
  open[0].answer(new Error('ssh: connection lost'));
  for (let s = 0; s < 60 && open.length === 1; s += 1) await pass(cx, 1000);
  assert.deepEqual(sizes(), [4000000, 4000000]);
  // (One miss may be a call that vanished: the link is taken for a slow one from the second in a row.)
  for (const size of [4000000, 2000000, 1000000, 500000, 250000, 250000]) {
    const asked = pieces().length;
    for (let s = 0; s < 120 && pieces().length === asked; s += 1) await pass(cx, 1000);
    assert.equal(sizes().at(-1), size, sizes().join(' '));
    assert.equal(pieces().length, asked + 1, 'one piece at a time');
  }
  assert.deepEqual(
    [...new Set(open.filter(poll => !poll.client).map(poll => poll.max))],
    [250000],
    'each second asking is for the smallest piece'
  );
  assert.equal(far.started(), true); // (asked to go on after each miss; it ran all along)
  v.session.close();
});

test('the first read of a log is given twice the time after a miss, up to four minutes', async () => {
  // (The very first try fails at once, the link dropped: that is no reason for more time.)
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
  assert.deepEqual(far.waits, [30000, 30000]);
  far.tails.shift();
  far.waits.shift();
  // (Each try asks twice: a second time beside the first, six seconds on, with what is
  // left of the time. Neither is answered here.)
  const firsts = () => far.waits.filter((_, n) => n % 2 === 0);
  for (let tries = 1; tries <= 6; tries += 1) {
    const began = Date.now();
    let said = null;
    for (let s = 0; s < 400 && far.tails.length < 2 * tries + 1; s += 1) {
      await pass(cx, 1000);
      said = v.session.error ?? said;
    }
    assert.equal(far.tails.length, 2 * tries + 1, 'asked again');
    // Each try had all of its time; then the pane said that it is not connected, and why.
    assert.ok(Date.now() - began >= firsts()[tries - 1], `try ${tries}`);
    assert.equal(said, 'no answer (reading the log)');
  }
  assert.deepEqual(firsts(), [30000, 60000, 120000, 240000, 240000, 240000, 240000]);
  assert.deepEqual(
    far.waits.filter((_, n) => n % 2 === 1),
    [24000, 54000, 114000, 234000, 234000, 234000]
  );
  v.session.close();
});

test('a log nobody writes is read one piece at a time, to its end, though it stops mid-turn', async () => {
  const { far, open, s } = reading({
    daemon: 'dead',
    snapshots: [piece(0, [INIT, WORKING, said('one')], { more: true, alive: false })],
  });
  await until('it reads on', () => open.length === 1);
  open[0].answer(piece(open[0].offset, [said('two')], { alive: false }));
  // Its end is found by one more read that brings nothing: one, not five.
  await until('it looks for more', () => open.length === 2);
  await settled();
  assert.equal(open.length, 2);
  open[1].answer(piece(open[1].offset, [], { alive: false }));
  await until('it sleeps', () => s.link === 'stopped');
  assert.equal(far.tails.length, 3);
  s.close();
});
