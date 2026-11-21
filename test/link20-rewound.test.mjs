// tools/test.sh node test/link20-rewound.test.mjs
// 11B1: a log that starts over under a pane that reads along (tail.py answers `rewound`:
// a new daemon's log in place of one that was killed, the same daemon's at rest) with no
// word of the old one's end read first. The pane began again at the log's start and
// dropped what it held: a message that waited behind a turn, a row still "Sending…".
// Nothing gave them back, and the session's ledger went on saying the message arrived:
// the words were nowhere but ↑.
// Now they are held until the new log has said what its conversation holds (a daemon
// writes its first line, then the conversation from its file, then starts Claude Code:
// a reader comes between any two). One the new log shows arrived and is not given back
// (in the box as well it would be sent twice); any other goes back to the box, once, and
// "may have run" only where the new log could not have shown it.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import {
  context,
  holdClock,
  lifecycle,
  outgoing,
  realPane,
  until,
} from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
holdClock();

const INIT = { type: 'system', subtype: 'init', session_id: 'S' };
const WORKING = {
  type: 'stream_event',
  event: { type: 'message_start', message: { id: 'm' } },
};
const AWAKE = {
  alive: true,
  log: true,
  meta: { state: 'idle', session_id: 'S' },
};
const typed = (uuid, text) => [
  'u',
  { type: 'user', uuid, text, images: [], files: [] },
];
// A new daemon's log, as it writes it: its first line, the conversation `of` from its
// file (`has`: the messages that file holds, [uuid, text]), Claude Code's start.
const BRIDGE = ['b', { type: 'bridge', version: 1, pid: 9, cwd: '/w' }];
const SPAWN = ['b', { type: 'spawn', cwd: '/w' }];
const readBack = (has, of = 'S') => [
  ['b', { type: 'history_begin', session_id: of, count: has.length }],
  ...has.map(([uuid, text]) => [
    'h',
    { type: 'user', uuid, message: { role: 'user', content: text } },
  ]),
  ['b', { type: 'history_end', session_id: of }],
];
const EARLIER = ['u-earlier', 'what was said before'];

// A session that reads a log (`first`: its lines so far), with the far side's long poll
// in the test's hand: `more(lines)` the log goes on, `over(lines, header)` it starts over
// (the waiting read answers `rewound`, the next one is given the new log's start).
// `given`: what the box was given, as main.js `changed` takes it at every read.
async function reading(first, session = null, cx = context()) {
  let seq = 0;
  let gen = 1;
  const lines = list => list.map(([k, d]) => ({ s: (seq += 1), t: 1, k, d }));
  const open = [];
  const starts = [piece(0, lines(first))];
  farSide({
    bridge: { status: () => AWAKE },
    tail: call => {
      if (call.offset === 0 && starts.length) return starts.shift();
      return new Promise(resolve => open.push({ ...call, answer: resolve }));
    },
  });
  const s = session ?? new Session({ slot: 't', machine: null, cwd: '/w' });
  const given = [];
  if (!session) s.onChange = () => given.push(...s.takeReturned());
  s.run(cx);
  await until('it reads on', () => open.length >= 1);
  // (While Claude works several reads wait at once; those of a place the log has left
  // are answered by nobody.)
  const here = () => open.findIndex(read => read.offset === s.offset);
  const next = async () => {
    await until('a read waits', () => here() >= 0);
    return open.splice(here(), 1)[0];
  };
  return {
    s,
    cx,
    given,
    // (`header`: `more: true` where the log holds more of the past than this piece.)
    async more(list, header = {}) {
      const read = await next();
      const before = s.polls;
      read.answer(piece(read.offset, lines(list), { g: gen, ...header }));
      await until('the lines are read', () => s.polls > before);
    },
    async over(list, header = {}) {
      const read = await next();
      const before = s.polls;
      gen += 1;
      seq = 0;
      starts.push(piece(0, lines(list), { g: gen, ...header }));
      open.length = 0;
      read.answer([{ from: 0, o: 0, alive: true, g: gen, rewound: true }]);
      await until(
        'the new log is read',
        () => s.polls > before && starts.length === 0 && (open.length >= 1 || s.link === 'stopped')
      );
    },
  };
}

// What became of a message: where the store has it, what the box was given, and what
// the ledger says.
const stands = (s, uuid) => ({
  waits: s.state.queue.some(q => q.uuid === uuid),
  row: s.state.byId.get(`user:${uuid}`)?.delivery ?? null,
  ledger: s.sent.get(uuid)?.log ?? null,
});
const back = given => given.map(r => [r.text, r.maybeRan]);
// (A name is one message's: what came back under it is taken by one pane of a slot, once.)
let named = 0;
const name = () => `u-ahead-${(named += 1)}`;

for (const [how, first, was] of [
  [
    'waited behind a turn',
    [
      ['c', INIT],
      ['c', WORKING],
    ],
    { waits: true, row: null },
  ],
  ['was being sent', [['c', INIT]], { waits: false, row: 'sending' }],
])
  test(`a message that ${how} when a new daemon's log took the old one's place, and the conversation's file does not have it: back to the box once, and not as "may have run"`, async () => {
    const U = name();
    const { s, given, more, over } = await reading(first);
    outgoing(s, {
      uuid: U,
      text: 'do this next',
      answer: 'had',
      box: false,
    });
    await more([typed(U, 'do this next')]);
    assert.deepEqual(stands(s, U), { ...was, ledger: 'shown' });
    await over([BRIDGE, ...readBack([EARLIER]), SPAWN]);
    // (Nothing came back, and the ledger said 'shown' of a message no log held.)
    assert.deepEqual(back(given), [['do this next', false]]);
    assert.deepEqual(stands(s, U), {
      waits: false,
      row: null,
      ledger: { back: 'discarded', maybeRan: false },
    });
    // Sent again as it stands it is a new message: the name it had is over.
    assert.notEqual(s.sendsAs({ text: 'do this next' }), U);
    assert.deepEqual([s.outbox, s.unsettled(), s.state.returned], [[], [], []]);
    // …and what the log brings next gives nothing back a second time.
    await more([['c', INIT]]);
    assert.equal(given.length, 1);
    s.close();
  });

test("the conversation's file has the message (Claude Code took it after the pane last read): it is not given back", async () => {
  const U = name();
  const { s, given, more, over } = await reading([
    ['c', INIT],
    ['c', WORKING],
  ]);
  outgoing(s, {
    uuid: U,
    text: 'do this next',
    answer: 'had',
    box: false,
  });
  await more([typed(U, 'do this next')]);
  await over([
    BRIDGE,
    ...readBack([EARLIER, [U, 'do this next']]),
    SPAWN,
  ]);
  assert.deepEqual(given, []);
  assert.deepEqual(stands(s, U), {
    waits: false,
    row: 'delivered',
    ledger: 'shown',
  });
  await more([['c', INIT]]);
  assert.deepEqual([given, s.state.returned], [[], []]);
  s.close();
});

test('the pane reads the new log before the daemon has read the conversation back: nothing comes back until it has, and then by what the file holds', async () => {
  const { s, given, more, over } = await reading([
    ['c', INIT],
    ['c', WORKING],
  ]);
  outgoing(s, {
    uuid: 'u-taken',
    text: 'this one ran',
    answer: 'had',
    box: false,
  });
  outgoing(s, {
    uuid: 'u-lost',
    text: 'this one did not',
    answer: 'had',
    box: false,
  });
  await more([
    typed('u-taken', 'this one ran'),
    typed('u-lost', 'this one did not'),
  ]);
  // (Its first line alone: the daemon is still ending what the one before left.)
  await over([BRIDGE]);
  assert.deepEqual(given, [], 'not yet: the file may have it');
  const [begin, ...rest] = readBack([EARLIER, ['u-taken', 'this one ran']]);
  await more([begin, rest[0]]);
  assert.deepEqual(given, [], 'nor in the middle of the file');
  await more(rest.slice(1));
  assert.deepEqual(back(given), [['this one did not', false]]);
  assert.deepEqual(stands(s, 'u-taken'), {
    waits: false,
    row: 'delivered',
    ledger: 'shown',
  });
  assert.deepEqual(stands(s, 'u-lost').ledger, {
    back: 'discarded',
    maybeRan: false,
  });
  await more([SPAWN, ['c', INIT]]);
  assert.equal(given.length, 1);
  s.close();
});

for (const [what, log] of [
  // (/clear typed while the tail had not learned of the daemon's end: a new conversation.)
  ['is another conversation, a new one', [BRIDGE, SPAWN]],
  [
    'is another conversation, resumed',
    [BRIDGE, ...readBack([EARLIER], 'S2'), SPAWN],
  ],
  [
    "is the file's last entries only",
    [
      BRIDGE,
      ['b', { type: 'history_begin', session_id: 'S', count: 2 }],
      [
        'h',
        {
          type: 'system',
          subtype: 'history_cut',
          count: 700,
          uuid: 'history-cut',
        },
      ],
      [
        'h',
        {
          type: 'user',
          uuid: EARLIER[0],
          message: { role: 'user', content: EARLIER[1] },
        },
      ],
      ['b', { type: 'history_end', session_id: 'S' }],
      SPAWN,
    ],
  ],
])
  test(`what the new log reads back ${what}: it could not show the message had it run, and the message comes back as "may have run"`, async () => {
    const U = name();
    const { s, given, more, over } = await reading([
      ['c', INIT],
      ['c', WORKING],
    ]);
    outgoing(s, {
      uuid: U,
      text: 'do this next',
      answer: 'had',
      box: false,
    });
    await more([typed(U, 'do this next')]);
    await over(log);
    assert.deepEqual(back(given), [['do this next', true]]);
    assert.deepEqual(stands(s, U).ledger, {
      back: 'discarded',
      maybeRan: true,
    });
    s.close();
  });

test('the new daemon is gone before it said anything of the conversation: back as the pane goes to sleep, as "may have run"', async () => {
  const U = name();
  const { s, given, more, over } = await reading([
    ['c', INIT],
    ['c', WORKING],
  ]);
  outgoing(s, {
    uuid: U,
    text: 'do this next',
    answer: 'had',
    box: false,
  });
  await more([typed(U, 'do this next')]);
  await over([BRIDGE], { alive: false });
  await until('it sleeps', () => s.link === 'stopped');
  assert.deepEqual(back(given), [['do this next', true]]);
  assert.deepEqual(stands(s, U).ledger, {
    back: 'discarded',
    maybeRan: true,
  });
  s.close();
});

test('in the order typed, a "!" line among them: only what Claude Code never took comes back', async () => {
  const { s, given, more, over } = await reading([['c', INIT]]);
  await more([
    typed('u-first', 'first'),
    ['u', { type: 'bash', uuid: 'u-line', out: 'o-line', command: 'ls' }],
    ['c', WORKING],
    typed('u-second', 'second'),
    typed('u-third', 'third'),
  ]);
  assert.deepEqual(
    ['u-first', 'u-line', 'u-second', 'u-third'].map(
      uuid => stands(s, uuid).row ?? 'waits'
    ),
    ['sending', 'delivered', 'waits', 'waits']
  );
  await over([BRIDGE, ...readBack([EARLIER, ['u-second', 'second']]), SPAWN]);
  assert.deepEqual(back(given), [
    ['first', false],
    ['third', false],
  ]);
  assert.equal(stands(s, 'u-second').row, 'delivered');
  s.close();
});

test('what the old log itself gave back and no box had taken yet stays given back', async () => {
  const U = name();
  const { s, more, over } = await reading([
    ['c', INIT],
    ['c', WORKING],
  ]);
  s.onChange = null; // (a pane whose box has not come by)
  await more([
    typed(U, 'do this next'),
    ['c', lifecycle(U, 'cancelled')],
  ]);
  assert.deepEqual(back(s.state.returned), [['do this next', false]]);
  await over([BRIDGE, ...readBack([EARLIER]), SPAWN]);
  assert.deepEqual(back(s.takeReturned()), [['do this next', false]]);
  s.close();
});

test('a pane that was still reading the past when the log started over is given nothing, as before', async () => {
  const U = name();
  const cx = context();
  let seq = 0;
  const lines = list => list.map(([k, d]) => ({ s: (seq += 1), t: 1, k, d }));
  const open = [];
  // (The log's start says there is more of it: what is read is the past.)
  const starts = [
    piece(
      0,
      lines([['c', INIT], ['c', WORKING], typed(U, 'do this next')]),
      { more: true }
    ),
  ];
  farSide({
    bridge: { status: () => AWAKE },
    tail: call => {
      if (call.offset === 0 && starts.length) return starts.shift();
      return new Promise(resolve => open.push({ ...call, answer: resolve }));
    },
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  const given = [];
  s.onChange = () => given.push(...s.takeReturned());
  s.run(cx);
  await until('it reads on', () => open.length >= 1);
  assert.deepEqual([s.opening, s.state.queue.length], [true, 1]);
  starts.push(
    piece(0, lines([BRIDGE, ...readBack([EARLIER]), SPAWN]), { g: 2 })
  );
  open.shift().answer([{ from: 0, o: 0, alive: true, g: 2, rewound: true }]);
  await until('the new log is read', () =>
    s.state.items.some(r => r.text === EARLIER[1])
  );
  await until('it reads on', () => open.length >= 1);
  assert.deepEqual([given, s.state.returned, s.state.queue], [[], [], []]);
  s.close();
});

// 11T7: a new log longer than one answer is read in pieces (`more`), and until the pane
// is level what it has read is not all the log says: the conversation read back in the
// first piece does not have the message, and a later piece shows it (the send that was
// under way reached the new daemon). Given back at the first piece, the words stood in
// the box and in the conversation.
test('a new log read in pieces, whose later piece shows the message: nothing comes back while it is read, and nothing after', async () => {
  const U = name();
  const { s, given, more, over } = await reading([['c', INIT]]);
  outgoing(s, { uuid: U, text: 'do this next', answer: 'had', box: false });
  await more([typed(U, 'do this next')]);
  await over([BRIDGE, ...readBack([EARLIER]), SPAWN], { more: true });
  assert.deepEqual([s.behind, s.opening], [true, true]);
  assert.deepEqual(given, [], 'not yet: the log holds more than was read');
  assert.deepEqual(stands(s, U), { waits: false, row: null, ledger: 'adrift' });
  assert.deepEqual(s.unsettled().map(m => m.uuid), [U], 'kept meanwhile');
  await more([['c', INIT]], { more: true });
  assert.deepEqual([given, stands(s, U).ledger], [[], 'adrift'], 'nor at the next piece');
  await more([typed(U, 'do this next'), ['c', WORKING]]);
  assert.deepEqual([s.behind, s.opening], [false, false]);
  assert.deepEqual(given, []);
  assert.deepEqual(stands(s, U), { waits: false, row: 'sending', ledger: 'shown' });
  assert.deepEqual(s.state.returned, []);
  s.close();
});

test('…and whose pieces never show it: back once, when the pane is level', async () => {
  const U = name();
  const { s, given, more, over } = await reading([
    ['c', INIT],
    ['c', WORKING],
  ]);
  outgoing(s, { uuid: U, text: 'do this next', answer: 'had', box: false });
  await more([typed(U, 'do this next')]);
  await over([BRIDGE, ...readBack([EARLIER]), SPAWN], { more: true });
  assert.deepEqual(given, []);
  await more([['c', INIT]], { more: true });
  assert.deepEqual(given, []);
  await more([['c', WORKING]]);
  assert.deepEqual(back(given), [['do this next', false]]);
  assert.deepEqual(stands(s, U).ledger, { back: 'discarded', maybeRan: false });
  await more([['c', WORKING]]);
  assert.equal(given.length, 1);
  s.close();
});

// -- the box -----------------------------------------------------------------------------------

async function pane(first) {
  const { v, cx } = await realPane();
  v.session.link = 'connecting';
  const far = await reading(first, v.session, cx);
  return { v, cx, c: v.composer, ...far };
}

test('the real pane: the words are in the box once, with the line that says why and no "may have run" where the file shows it did not; sent again it is a new message', async () => {
  const U = name();
  const { v, cx, c, more, over } = await pane([
    ['c', INIT],
    ['c', WORKING],
  ]);
  const s = v.session;
  c.setText('typed since', cx);
  outgoing(s, {
    uuid: U,
    text: 'do this next',
    answer: 'had',
    box: false,
  });
  await more([typed(U, 'do this next')]);
  await over([BRIDGE, ...readBack([EARLIER]), SPAWN]);
  assert.equal(c.text(), 'do this next\ntyped since');
  // (11W4: he pressed no Stop, and the words stand above what he typed since: said.)
  assert.equal(v.error, "Back in the box: the pane's helper was started again before Claude Code took this.");
  assert.equal(s.sent.get(U).box, true);
  // A frame, and what the log brings next: once.
  v.render(cx);
  cx.elapse(0);
  await more([['c', INIT]]);
  assert.equal(c.text(), 'do this next\ntyped since');
  assert.notEqual(s.sendsAs({ text: 'do this next\ntyped since' }), U);
  s.close();
});

test('the real pane: one the file shows stays out of the box', async () => {
  const U = name();
  const { v, cx, c, more, over } = await pane([
    ['c', INIT],
    ['c', WORKING],
  ]);
  const s = v.session;
  outgoing(s, {
    uuid: U,
    text: 'do this next',
    answer: 'had',
    box: false,
  });
  await more([typed(U, 'do this next')]);
  await over([BRIDGE]);
  v.render(cx);
  cx.elapse(0);
  assert.equal(c.text(), '');
  await more([...readBack([EARLIER, [U, 'do this next']]), SPAWN]);
  v.render(cx);
  cx.elapse(0);
  assert.equal(c.text(), '');
  assert.equal(s.state.byId.get(`user:${U}`).delivery, 'delivered');
  s.close();
});

test('the real pane: where nobody can know (the new log is another conversation) the line says so, and not to wake what is awake (12W1)', async () => {
  const U = name();
  const { v, c, more, over } = await pane([
    ['c', INIT],
    ['c', WORKING],
  ]);
  const s = v.session;
  outgoing(s, {
    uuid: U,
    text: 'do this next',
    answer: 'had',
    box: false,
  });
  await more([typed(U, 'do this next')]);
  await over([BRIDGE, SPAWN]);
  assert.equal(c.text(), 'do this next');
  assert.equal(
    v.error,
    "Back in the box: the pane's helper was started again, and what it read back cannot say whether Claude Code took this. Look above before sending it again."
  );
  s.close();
});
