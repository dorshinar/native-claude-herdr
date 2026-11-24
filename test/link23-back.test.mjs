// tools/test.sh node test/link23-back.test.mjs
// 12R1: what a read of the past gives back is not given to the box again: it was given
// back then (`returned` was emptied after a new log's first read, after each piece of a
// log that still opens, and when a pane goes to sleep on a log it opened on). That also
// dropped the give-back of a message this session itself had sent into what was being
// read: one that woke a conversation asleep here and whose Claude Code died at its
// start, one a Stop took while a long log still opened. The row said "Not sent", the
// box stayed empty, no line said anything. Now one rule says what of the past is the
// pane's all the same (transport.js `asPast`): a message this session sent of which
// its ledger has no word yet that it came back, and one its ledger holds adrift.
// 12R2: a "!" line whose send hangs was kept nowhere (the box is cleared, and the line
// is no box's): a reload left the next pane with no words and no name, and typed again
// it ran a second time. Now `unsettled()` keeps it, and the next pane has it in its box
// as it was typed, under its name.
// 12R3: a message that waited, which the ledger had let go of (`LEDGER_CHARS`), was
// entered anew by `cutLoose` with the log's cut copy of its words.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import {
  context,
  flush,
  holdClock,
  lifecycle,
  logged,
  outgoing,
  realPane,
  settled,
  storage,
  until,
} from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const { appHome } = await import('herdr');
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
const ASLEEP = {
  alive: false,
  log: true,
  meta: { state: 'stopped', session_id: 'S' },
};
const typed = (uuid, text) => [
  'u',
  { type: 'user', uuid, text, images: [], files: [] },
];
const stopped = uuid => ['c', lifecycle(uuid, 'cancelled')];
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
const BUSY = [
  ['c', INIT],
  ['c', WORKING],
];
// Claude Code's end, as its daemon says it; and a log whose daemon ended after it.
const DIED = ['b', { type: 'exit', code: 1 }];
const RESTED = [
  ['c', INIT],
  ['b', { type: 'exit', code: 0 }],
  ['b', { type: 'bridge_exit' }],
];
// herdr-core's answer to a run that started (transport.js `launch`).
const STARTED_AS = {
  code: 0,
  stdout:
    '{"ok":true,"terminal":{"name":"mc-t","id":"t-1","exists":true,"unique":true}}',
  stderr: '',
};

// A session that reads a log (`first`: its lines so far, `header`: what the read says
// beside them), with the far side's long poll in the test's hand, as
// test/link20-rewound.test.mjs has it: `more(lines, header)` the log goes on,
// `over(lines, header)` it starts over (the waiting read answers `rewound`, the next one
// is given the new log's start). `given`: what the box was given, as main.js `changed`
// takes it at every read. `daemon`: 'dead' for a conversation that sleeps (a message
// starts its daemon: far.mjs).
async function reading(
  first,
  {
    session = null,
    cx = context(),
    header = {},
    daemon = 'live',
    ops = {},
  } = {}
) {
  let seq = 0;
  let gen = 1;
  const lines = list => list.map(([k, d]) => ({ s: (seq += 1), t: 1, k, d }));
  const open = [];
  const starts = [piece(0, lines(first), header)];
  const far = farSide({
    daemon,
    ops,
    bridge: { status: () => (far.daemon === 'dead' ? ASLEEP : AWAKE) },
    hc: async args => (args[0] === 'run' ? STARTED_AS : null),
    tail: call => {
      if (call.offset === 0 && starts.length) return starts.shift();
      return new Promise(resolve => open.push({ ...call, answer: resolve }));
    },
  });
  const s = session ?? new Session({ slot: 't', machine: null, cwd: '/w' });
  const given = [];
  s.onChange ??= () => given.push(...s.takeReturned());
  s.run(cx);
  await until(
    'it reads on, or sleeps',
    () => open.length >= 1 || s.link === 'stopped'
  );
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
    far,
    given,
    // (`header`: `more: true` where the log holds more of the past than this piece,
    // `alive: false` where nobody writes it any more.)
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
        () =>
          s.polls > before &&
          starts.length === 0 &&
          (open.length >= 1 || s.link === 'stopped')
      );
    },
  };
}

// A message this session sends, as its box does: the daemon has it (`sent` is over).
async function sends(s, text, cx = null) {
  const out = s.post({ text, box: false, person: true, takeBack: true });
  let over = false;
  out.going.then(() => (over = true));
  // (A daemon that is started for it takes a moment of the pane's clock.)
  for (let i = 0; i < 40 && !over; i += 1) {
    await settled();
    if (over || !cx) continue;
    cx.elapse(500);
    s.tick();
  }
  assert.equal(out.answer, 'had', out.why ?? 'the daemon has it');
  return out;
}

// What became of a message: where the store has it, and what the ledger says.
const stands = (s, uuid) => ({
  waits: s.state.queue.some(q => q.uuid === uuid),
  row: s.state.byId.get(`user:${uuid}`)?.delivery ?? null,
  ledger: s.sent.get(uuid)?.log ?? null,
});
const back = given => given.map(r => [r.text, r.maybeRan]);
let named = 0;
const name = () => `u-other-${(named += 1)}`;

// -- 12R1: this session's own message, given back by what is read as the past ---------------------

test('a message that wakes a conversation asleep here, whose Claude Code dies at its start: back to the box once (it was dropped as the past)', async () => {
  const { s, cx, far, given, more, over } = await reading(RESTED, {
    header: { alive: false },
    daemon: 'dead',
  });
  assert.deepEqual(
    [s.link, s.opening],
    ['stopped', true],
    'asleep: what it read is the past'
  );
  const out = await sends(s, 'wake up and do this', cx);
  assert.equal(far.started(), true, 'a daemon was started for it');
  // The new daemon's log, read from its start: the message, and Claude Code's end.
  await over([
    BRIDGE,
    ...readBack([EARLIER]),
    SPAWN,
    typed(out.uuid, 'wake up and do this'),
    DIED,
  ]);
  assert.deepEqual(back(given), [['wake up and do this', false]]);
  assert.deepEqual(stands(s, out.uuid), {
    waits: false,
    row: 'discarded',
    ledger: { back: 'discarded', maybeRan: false },
  });
  assert.deepEqual(s.state.returned, []);
  // …and what the log brings next gives nothing back a second time.
  await more([SPAWN]);
  assert.equal(given.length, 1);
  s.close();
});

for (const [when, header] of [
  ['and holds more still', { more: true }],
  ['and is level with that piece', {}],
])
  test(`a Stop while a long log still opens ${when}: the message it took comes back to the box once`, async () => {
    const { s, given, more } = await reading(BUSY, { header: { more: true } });
    assert.deepEqual([s.behind, s.opening], [true, true]);
    const out = await sends(s, 'do this next');
    await more([typed(out.uuid, 'do this next'), stopped(out.uuid)], header);
    assert.deepEqual(back(given), [['do this next', false]]);
    assert.deepEqual(stands(s, out.uuid).ledger, {
      back: 'cancelled',
      maybeRan: false,
    });
    await more([['c', WORKING]], header);
    await more([['c', WORKING]]);
    assert.deepEqual(
      [given.length, s.state.returned, s.opening],
      [1, [], false]
    );
    s.close();
  });

test('a daemon killed while a long log still opens, a message of this session waiting in it: back as the pane goes to sleep, as "may have run"', async () => {
  const { s, given, more } = await reading(BUSY, { header: { more: true } });
  const out = await sends(s, 'do this next');
  // (The log's last piece, and nobody writes it: no word of the daemon's end.)
  await more([typed(out.uuid, 'do this next')], { alive: false });
  await more([], { alive: false });
  await until('it sleeps', () => s.link === 'stopped');
  assert.deepEqual(back(given), [['do this next', true]]);
  assert.deepEqual(stands(s, out.uuid).ledger, {
    back: 'discarded',
    maybeRan: true,
  });
  s.close();
});

// The control: the same three reads, of a message this session did not send (a pane
// before it, another computer): it was given back then, and is not now.
test("what the past gave back of a message this session did not send is not given again: at a log's first read, in a piece of one that opens, and going to sleep on it", async () => {
  const X = name();
  const first = await reading([...BUSY, typed(X, 'said before'), stopped(X)]);
  assert.deepEqual([first.given, first.s.state.returned], [[], []]);
  assert.equal(
    first.s.state.byId.get(`user:${X}`).delivery,
    'cancelled',
    'its row says so'
  );
  first.s.close();

  const Y = name();
  const pieces = await reading(BUSY, { header: { more: true } });
  await pieces.more([typed(Y, 'said before'), stopped(Y)], { more: true });
  await pieces.more([['c', WORKING]]);
  assert.deepEqual([pieces.given, pieces.s.state.returned], [[], []]);
  pieces.s.close();

  const Z = name();
  const dead = await reading([...BUSY, typed(Z, 'said before')], {
    header: { alive: false },
  });
  await until('it sleeps', () => dead.s.link === 'stopped');
  assert.deepEqual([dead.given, dead.s.state.returned], [[], []]);
  assert.equal(dead.s.state.byId.get(`user:${Z}`).delivery, 'discarded');
  dead.s.close();
});

// `senders` lasts as long as the pane does, and a log can be read again from its start
// under it: what that log says once more of a give-back the box took long ago is the past.
for (const [how, header] of [
  ['in its first read', {}],
  ['in a later piece of it', { more: true }],
])
  test(`a log that starts over and says a give-back again that the box took then (${how}): not a second time`, async () => {
    const { s, given, more, over } = await reading(BUSY);
    const out = await sends(s, 'do this next');
    await more([typed(out.uuid, 'do this next'), stopped(out.uuid)]);
    assert.deepEqual(back(given), [['do this next', false]]);
    const again = [typed(out.uuid, 'do this next'), stopped(out.uuid)];
    await over([BRIDGE, ...BUSY, ...(header.more ? [] : again)], header);
    if (header.more) await more(again);
    await more([['c', WORKING]]);
    assert.deepEqual(
      [given.length, s.state.returned],
      [1, []],
      'its words stood in the box twice'
    );
    assert.equal(s.state.byId.get(`user:${out.uuid}`).delivery, 'cancelled');
    s.close();
  });

test('…nor one that no box has taken yet: it waits there once, whatever the log says again', async () => {
  const { s, more, over } = await reading(BUSY);
  s.onChange = null; // (a pane whose box has not come by)
  const out = await sends(s, 'do this next');
  await more([typed(out.uuid, 'do this next'), stopped(out.uuid)]);
  assert.equal(s.state.returned.length, 1);
  await over([
    BRIDGE,
    ...BUSY,
    typed(out.uuid, 'do this next'),
    stopped(out.uuid),
  ]);
  assert.deepEqual(back(s.takeReturned()), [['do this next', false]]);
  assert.deepEqual(s.takeReturned(), []);
  s.close();
});

test('…and so does one a log that still opened gave back, when that log starts over before a box came by', async () => {
  const { s, more, over } = await reading(BUSY, { header: { more: true } });
  s.onChange = null;
  const out = await sends(s, 'do this next');
  await more([typed(out.uuid, 'do this next'), stopped(out.uuid)], { more: true });
  assert.deepEqual([s.opening, s.state.returned.length], [true, 1]);
  await over([BRIDGE, ...readBack([EARLIER]), SPAWN]);
  assert.deepEqual(back(s.takeReturned()), [['do this next', false]]);
  s.close();
});

// Adrift (the log started over under a message that waited: link20, adrift21), and the
// new log gives it back by its own word: the send that was under way reached the new
// daemon, whose Claude Code died. `ashore` leaves what the log speaks of, and the
// log's own give-back was dropped as the past: nobody gave it back.
for (const [how, header] of [
  ["in the new log's first read", {}],
  ['in a later piece of a new log that is long', { more: true }],
])
  test(`a message adrift that the new log gives back by its own word (${how}): to the box once, by that word`, async () => {
    const { s, given, more, over } = await reading(BUSY);
    const out = await sends(s, 'do this next');
    await more([typed(out.uuid, 'do this next')]);
    assert.equal(stands(s, out.uuid).waits, true);
    const word = [typed(out.uuid, 'do this next'), DIED];
    await over(
      [BRIDGE, ...readBack([EARLIER]), SPAWN, ...(header.more ? [] : word)],
      header
    );
    if (header.more) {
      assert.deepEqual([given, stands(s, out.uuid).ledger], [[], 'adrift']);
      await more(word);
    }
    assert.deepEqual(
      given.map(r => [r.text, r.maybeRan, r.anew ?? false]),
      [['do this next', false, false]]
    );
    assert.deepEqual(stands(s, out.uuid).ledger, {
      back: 'discarded',
      maybeRan: false,
    });
    await more([SPAWN]);
    assert.deepEqual(
      [given.length, s.state.returned, s.unsettled()],
      [1, [], []]
    );
    s.close();
  });

test('…and one adrift that this pane did not send (it is on its ledger from the cut on): once as well', async () => {
  const X = name();
  const { s, given, more, over } = await reading(BUSY);
  await more([typed(X, 'from the other pane')]);
  await over([
    BRIDGE,
    ...readBack([EARLIER]),
    SPAWN,
    typed(X, 'from the other pane'),
    DIED,
  ]);
  assert.deepEqual(back(given), [['from the other pane', false]]);
  await more([SPAWN]);
  assert.deepEqual([given.length, s.state.returned], [1, []]);
  s.close();
});

test('a second pane of the conversation that did not send the message is given nothing of it; the pane that sent it is, once', async () => {
  // (The far side answers the send: no loop of the first pane's reads yet.)
  farSide({});
  const a = new Session({ slot: 't', machine: null, cwd: '/w' });
  const out = await sends(a, 'do this next');
  const log = [typed(out.uuid, 'do this next'), stopped(out.uuid)];
  // The other pane opens on the log, long as it is: the give-back in a piece of it…
  const b = await reading(BUSY, { header: { more: true } });
  await b.more(log, { more: true });
  await b.more([['c', WORKING]]);
  assert.deepEqual(
    [b.given, b.s.state.returned, b.s.sent.has(out.uuid)],
    [[], [], false]
  );
  b.s.close();
  // …or in its first read.
  const c = await reading([...BUSY, ...log]);
  assert.deepEqual([c.given, c.s.state.returned], [[], []]);
  c.s.close();
  const mine = await reading([...BUSY, ...log], { session: a });
  assert.deepEqual(back(mine.given), [['do this next', false]]);
  a.close();
});

// (Its words are in this pane's box already, under its name: composer.js `takeLeft`.
// Whoever sent it, it was not this session.)
test('a message a pane before this one left on its way, which the log it opens on gave back: nothing is handed to the box a second time, and the ledger says it came back', async () => {
  const X = name();
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  s.found({ uuid: X, text: 'left on its way' });
  const { given } = await reading([...BUSY, typed(X, 'left on its way'), stopped(X)], { session: s });
  assert.deepEqual([given, s.state.returned], [[], []]);
  assert.deepEqual(
    [s.sent.get(X).log, s.sent.get(X).box],
    [{ back: 'cancelled', maybeRan: false }, true]
  );
  s.close();
});

// -- 12R1, the real pane ---------------------------------------------------------------------------

const frame = (v, cx) => {
  v.render(cx);
  cx.elapse(0);
};
// A real pane that opens on a long log while Claude works (what it reads is the past),
// and the far side of its sends: `said()` is what the daemon answers a message.
async function opening(t) {
  const st = storage();
  t.after(() => st.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  v.session.link = 'connecting';
  const said = { user: () => ({ ok: true }) };
  const read = await reading(BUSY, {
    session: v.session,
    cx,
    header: { more: true },
    ops: { user: cmd => said.user(cmd) },
  });
  const typedHere = async text => {
    v.composer.setText(text, cx);
    const going = v.composer.submit(cx, { person: true });
    await until('it was sent', () =>
      read.far.asked.some(a => a.op === 'user' && a.text === text)
    );
    await going;
    return read.far.asked.findLast(a => a.op === 'user' && a.text === text)
      .uuid;
  };
  return { st, v, cx, c: v.composer, s: v.session, said, typedHere, ...read };
}

test('the real pane, a Stop while its long log still opens: the words are in the box once, and their "Not sent" row is gone', async t => {
  const { v, cx, c, s, typedHere, more } = await opening(t);
  const U = await typedHere('do this next');
  assert.equal(c.text(), '');
  await more([typed(U, 'do this next'), stopped(U)], { more: true });
  frame(v, cx);
  assert.equal(
    c.text(),
    'do this next',
    'the box stayed empty under a row that said "Not sent"'
  );
  assert.equal(s.state.byId.has(`user:${U}`), false);
  assert.equal(s.sent.get(U).box, true);
  // A frame, and what the log brings next: once.
  await more([['c', WORKING]]);
  frame(v, cx);
  assert.equal(c.text(), 'do this next');
});

// (A guard, green before: its copy is in the box already, by the send that got no
// answer. `settle` takes the row, and the box does not take the words a second time.)
test('the real pane, the same of a message whose send got no answer and whose words the box has again: once', async t => {
  const { v, cx, c, s, said, typedHere, more } = await opening(t);
  said.user = () => ({ ok: false, error: 'no answer (sending)' });
  const U = await typedHere('do this next');
  assert.equal(c.text(), 'do this next');
  assert.deepEqual([s.sent.get(U).answer, s.sent.get(U).box], ['none', true]);
  c.setText('do this next\ntyped since', cx);
  await more([typed(U, 'do this next'), stopped(U)], { more: true });
  frame(v, cx);
  assert.equal(c.text(), 'do this next\ntyped since');
  assert.equal(
    s.state.byId.has(`user:${U}`),
    false,
    'the row that says "Not sent" above that box goes'
  );
  assert.deepEqual(s.sent.get(U).log, { back: 'cancelled', maybeRan: false });
  await more([['c', WORKING]]);
  frame(v, cx);
  assert.equal(c.text(), 'do this next\ntyped since');
  assert.deepEqual(s.state.returned, []);
});

// -- 12R2: a "!" line whose send hangs, across a reload --------------------------------------------

const BACK = /^Back in the box: the pane closed while this was being sent/;
const keptIn = st => JSON.parse(st.get('sending:t') ?? '[]');
const PENDING = () => new Promise(() => {});

// The far side of a conversation at rest whose daemon answers a "!" line as `said()`
// says at that moment (test/adrift21-ledger.test.mjs); `open()`: a pane of it (the
// first, or the one after a reload).
function lines(t) {
  const st = storage();
  t.after(() => st.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const far = farSide({
    ops: { bash: () => far.said(), user: () => ({ ok: true }) },
    bridge: { status: () => AWAKE },
    tail: call =>
      call.offset === 0
        ? piece(0, [{ s: 1, t: 1, k: 'c', d: INIT }])
        : new Promise(() => {}),
  });
  far.said = PENDING;
  const open = async () => {
    const { v, cx } = await realPane();
    t.after(() => v.session.close());
    return { v, cx, c: v.composer, s: v.session };
  };
  const of = op => far.asked.filter(a => a.op === op);
  const asked = async (n, op = 'bash') => {
    for (let i = 0; i < 100 && of(op).length < n; i += 1) await flush();
    return of(op)[n - 1];
  };
  return { st, far, open, asked, of };
}
// A pane whose "!" line is on its way, the daemon's answer not there.
async function hanging(t, { draft = '' } = {}) {
  const far = lines(t);
  const first = await far.open();
  first.c.setText('!make test', first.cx);
  first.c.submit(first.cx, { person: true });
  const sent = await far.asked(1);
  assert.equal(sent.command, 'make test');
  if (draft) {
    first.c.setText(draft, first.cx);
    first.c.saveDraft();
  }
  frame(first.v, first.cx);
  return { ...far, first, sent };
}

test('a "!" line whose send hangs is kept beside the draft, as a line under its name; the answer takes it out again', async t => {
  const far = lines(t);
  let answer = null;
  far.far.said = () => new Promise(resolve => (answer = resolve));
  const { v, cx, c, s } = await far.open();
  c.setText('!make test', cx);
  const going = c.submit(cx, { person: true });
  const sent = await far.asked(1);
  assert.equal(c.text(), '');
  assert.deepEqual(
    s.unsettled().map(m => [m.uuid, m.line, m.answer]),
    [[sent.uuid, true, 'waiting']]
  );
  assert.deepEqual(
    keptIn(far.st).map(m => [m.uuid, m.text, m.line, m.drafted ?? false]),
    [[sent.uuid, '!make test', true, false]],
    'a reload here left no words and no name'
  );
  answer({ ok: true });
  await going;
  frame(v, cx);
  assert.deepEqual([s.unsettled(), keptIn(far.st)], [[], []]);
});

test('…and so does the log, where it shows the line while the answer is still out', async t => {
  const { st, first, sent } = await hanging(t);
  assert.equal(keptIn(st).length, 1);
  logged(first.v, first.cx, 'u', {
    type: 'bash',
    uuid: sent.uuid,
    out: 'o-1',
    command: 'make test',
  });
  assert.deepEqual([first.s.unsettled(), keptIn(st)], [[], []]);
});

test('the pane after a reload has the line in its box as it was typed, a line on its ledger, and says so; sent from there it is the same line under its name', async t => {
  const { far, open, asked, of, first, sent } = await hanging(t);
  first.s.close();
  const { v, cx, c, s } = await open();
  assert.equal(c.text(), '!make test', 'as it was typed: no token of a paste');
  assert.equal(c.mode, 'bash');
  assert.match(v.error, BACK);
  assert.match(v.error, /It may or may not have run: look above before running it again\.$/, '12W2: a line runs');
  const entry = s.sent.get(sent.uuid);
  assert.deepEqual(
    [entry.line, entry.answer, entry.box, entry.log],
    [true, 'none', true, null]
  );
  frame(v, cx);
  assert.equal(c.text(), '!make test');
  far.said = PENDING;
  c.submit(cx, { person: true });
  const again = await asked(2);
  // (Typed again in a pane that knew nothing of it, it ran under a new name: twice.)
  assert.deepEqual([again.uuid, again.command], [sent.uuid, 'make test']);
  assert.deepEqual(of('user'), [], 'never to Claude as words');
  assert.deepEqual(
    [entry.line, entry.answer, s.sent.size],
    [true, 'waiting', 1]
  );
  frame(v, cx);
  s.close();
});

test('…and where the log shows that the line ran, its copy leaves that box, the line under it goes, nothing is kept', async t => {
  const { st, open, first, sent } = await hanging(t);
  first.s.close();
  const { v, cx, c, s } = await open();
  assert.equal(c.text(), '!make test');
  logged(v, cx, 'u', {
    type: 'bash',
    uuid: sent.uuid,
    out: 'o-1',
    command: 'make test',
  });
  frame(v, cx);
  assert.equal(c.text(), '', 'Enter here ran it a second time');
  assert.equal(s.sent.get(sent.uuid).log, 'shown');
  assert.equal(v.error ?? null, null);
  assert.deepEqual(keptIn(st), []);
});

// (Words typed under a "!" line run as part of it: `shellLine` does not join one that
// did not run to what was typed since, and neither does the pane after a reload.)
test('the pane after a reload whose kept draft holds words typed since: the line is not joined to them as a shell line', async t => {
  const { open, asked, of, first, sent } = await hanging(t, {
    draft: 'typed since',
  });
  first.s.close();
  const { v, cx, c, s } = await open();
  assert.match(c.text(), /\ntyped since$/);
  assert.equal(c.text().startsWith('!'), false);
  assert.notEqual(c.mode, 'bash');
  assert.equal(
    c.said(),
    '!make test\ntyped since',
    'its words, behind a token'
  );
  assert.match(v.error, BACK);
  assert.match(v.error, /Enter here says it to Claude as words, not as a shell command\.$/, '12W2: said, where nothing in the box shows it');
  assert.equal(s.sent.get(sent.uuid).box, true);
  c.submit(cx, { person: true });
  const words = await asked(1, 'user');
  assert.equal(words.text, '!make test\ntyped since');
  assert.notEqual(words.uuid, sent.uuid);
  assert.equal(of('bash').length, 1, 'nothing of the draft ran in a shell');
  frame(v, cx);
  s.close();
});

test('…nor are two lines that were on their way joined to each other: the second would run as part of the first', async t => {
  const { open, asked, first } = await hanging(t);
  first.c.setText('!make lint', first.cx);
  first.c.submit(first.cx, { person: true });
  await asked(2);
  frame(first.v, first.cx);
  first.s.close();
  const { v, c, s } = await open();
  assert.equal(c.said(), '!make test\n!make lint');
  assert.equal(c.text().includes('!'), false, 'each behind a token');
  assert.notEqual(c.mode, 'bash');
  assert.match(v.error, BACK);
  s.close();
});

// -- 12R3: cut loose after the ledger let go of it ---------------------------------------------------

test("a long message that waits, which the ledger let go of, cut loose by a log that starts over: adrift with its words as they were sent, not the log's cut copy", async () => {
  const { s, given, more, over } = await reading(BUSY);
  const whole = `${'first '.repeat(1700)}middle ${'last '.repeat(1900)}`;
  // (The log's copy of a long string, cut in its middle: bridge.py `shrink`.)
  const cut = `${whole.slice(0, 8000)}\n… [${whole.length - 16000} characters cut] …\n${whole.slice(-8000)}`;
  const out = await sends(s, whole);
  await more([typed(out.uuid, cut)]);
  assert.equal(stands(s, out.uuid).waits, true);
  // Two million characters of messages that are over, and the bound lets go of it.
  for (let i = 0; i < 5; i += 1)
    outgoing(s, {
      uuid: `u-fill-${i}`,
      text: 'x'.repeat(500000),
      answer: 'had',
      box: false,
    });
  await more([0, 1, 2, 3, 4].map(i => typed(`u-fill-${i}`, 'x')));
  outgoing(s, { uuid: 'u-fill-5', text: 'x', answer: 'had', box: false });
  assert.equal(s.sent.has(out.uuid), false, 'the ledger let go of it');
  await over([BRIDGE]);
  assert.deepEqual(
    s
      .unsettled()
      .filter(m => m.uuid === out.uuid)
      .map(m => [m.log, m.text === whole]),
    [['adrift', true]],
    'the file beside the draft is written from this'
  );
  await more([...readBack([EARLIER]), SPAWN]);
  assert.deepEqual(
    given.filter(r => r.uuid === out.uuid).map(r => r.text === whole),
    [true]
  );
  s.close();
});
