// tools/test.sh node test/adrift21-ledger.test.mjs
// 11H1: a message that waited behind a turn (or was being sent) when the log started
// over under the pane is adrift until the new log has read its conversation back
// (link20, 11B1). It was held in a list of the session's own, beside the ledger: the
// ledger went on saying 'shown', `unsettled()` did not have it, and the file beside the
// draft never held its words. A save of the mod or a quit of the app in those seconds
// (longer on a long resume) lost them.
// Now the ledger holds it: `settle` writes 'adrift' for it (the one writer of `log`),
// `unsettled()` keeps it, the keeper is told at the cut and when it comes ashore. The
// pane after this one finds it in the file as it finds a message that was on its way
// (it reads the log anew from its start, and knows nothing else): the words stand in
// its box once, under the name they had, and leave it again when the log shows the
// message (the conversation has it: sent from the box it would be said twice).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import {
  context,
  flush,
  holdClock,
  outgoing,
  realPane,
  storage,
  until,
} from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const store = await import('../mod/store.js');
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
const BUSY = [
  ['c', INIT],
  ['c', WORKING],
];

// A session that reads a log (`first`: its lines so far), with the far side's long poll
// in the test's hand, as test/link20-rewound.test.mjs has it: `more(lines)` the log goes
// on, `over(lines)` it starts over (the waiting read answers `rewound`, the next one is
// given the new log's start). `given`: what the box was given; `told`: how often the
// keeper was.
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
  const told = { times: 0 };
  if (!session) {
    s.onChange = () => given.push(...s.takeReturned());
    s.keeper = () => (told.times += 1);
  }
  s.run(cx);
  await until('it reads on', () => open.length >= 1);
  const here = () => open.findIndex(read => read.offset === s.offset);
  const next = async () => {
    await until('a read waits', () => here() >= 0);
    return open.splice(here(), 1)[0];
  };
  return {
    s,
    cx,
    given,
    told,
    async more(list) {
      const read = await next();
      const before = s.polls;
      read.answer(piece(read.offset, lines(list), { g: gen }));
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

const ledger = (s, uuid) => s.sent.get(uuid)?.log ?? null;
const kept = s => s.unsettled().map(m => m.uuid);
let named = 0;
const name = () => `u-adrift-${(named += 1)}`;

// A message of this pane that waits behind a turn, the log read to there.
async function waiting(U, text = 'do this next') {
  const far = await reading(BUSY);
  outgoing(far.s, { uuid: U, text, answer: 'had', box: false });
  await far.more([typed(U, text)]);
  assert.deepEqual([ledger(far.s, U), kept(far.s)], ['shown', []]);
  return far;
}

test('while a message is adrift the ledger says so, holds it as unsettled and has told the keeper; no list beside the ledger holds it', async () => {
  const U = name();
  const { s, given, told, over } = await waiting(U);
  const before = told.times;
  // (The new daemon wrote its first line only: the pane's read lands there.)
  await over([BRIDGE]);
  assert.equal(
    ledger(s, U),
    'adrift',
    'it said "shown" of a message no log held'
  );
  assert.deepEqual(
    kept(s),
    [U],
    'what the file beside the draft is written from'
  );
  assert.ok(told.times > before, 'the keeper writes that file when it is told');
  assert.equal('adrift' in s, false, 'the ledger is the one holder');
  assert.deepEqual([given, s.outbox, s.state.returned], [[], [], []]);
  // (No send of the same words takes its name meanwhile: nobody knows what became of it.)
  assert.notEqual(s.sendsAs({ text: 'do this next' }), U);
  s.close();
});

test('…the new log then shows it (the file has it): shown, kept no longer, the keeper told, nothing given back', async () => {
  const U = name();
  const { s, given, told, more, over } = await waiting(U);
  await over([BRIDGE]);
  const before = told.times;
  await more([...readBack([EARLIER, [U, 'do this next']]), SPAWN]);
  assert.deepEqual([ledger(s, U), kept(s), given], ['shown', [], []]);
  assert.ok(told.times > before);
  assert.equal(
    s.sent.get(U).loose ?? null,
    null,
    'what the old log gave back of it is let go of'
  );
  s.close();
});

test('…or the file does not have it: given back once, the ledger says given back, kept no longer (a box has it), the keeper told', async () => {
  const U = name();
  const { s, given, told, more, over } = await waiting(U);
  await over([BRIDGE]);
  const before = told.times;
  await more([...readBack([EARLIER]), SPAWN]);
  assert.deepEqual(
    given.map(r => [r.uuid, r.text, r.maybeRan]),
    [[U, 'do this next', false]]
  );
  assert.deepEqual(
    [ledger(s, U), kept(s)],
    [{ back: 'discarded', maybeRan: false }, []]
  );
  assert.ok(told.times > before);
  await more([['c', INIT]]);
  assert.equal(given.length, 1);
  s.close();
});

test('a message this pane did not send (another pane of the conversation, a pane before a reload) that waited: on the ledger while adrift, kept, and given back once as before', async () => {
  const U = name();
  const { s, given, more, over } = await reading(BUSY);
  await more([typed(U, 'from the other pane')]);
  assert.equal(s.sent.has(U), false);
  await over([BRIDGE]);
  assert.equal(ledger(s, U), 'adrift');
  assert.deepEqual(
    s.unsettled().map(m => [m.uuid, m.text]),
    [[U, 'from the other pane']]
  );
  await more([...readBack([EARLIER]), SPAWN]);
  assert.deepEqual(
    given.map(r => [r.uuid, r.text]),
    [[U, 'from the other pane']]
  );
  assert.deepEqual(kept(s), []);
  s.close();
});

test('with its picture and its file, as the log gave them back', async () => {
  const U = name();
  const { s, given, more, over } = await reading(BUSY);
  outgoing(s, {
    uuid: U,
    text: 'look at this',
    images: ['/far/p.png'],
    files: ['/far/f.txt'],
    answer: 'had',
    box: false,
  });
  await more([
    [
      'u',
      {
        type: 'user',
        uuid: U,
        text: 'look at this',
        images: ['/far/p.png'],
        files: ['/far/f.txt'],
        local: { images: ['/near/p.png'] },
      },
    ],
  ]);
  await over([BRIDGE]);
  assert.equal(ledger(s, U), 'adrift');
  await more([...readBack([EARLIER]), SPAWN]);
  assert.deepEqual(
    given.map(r => [r.images, r.files]),
    [[[{ path: '/far/p.png', local: '/near/p.png' }], ['/far/f.txt']]]
  );
  s.close();
});

// (A guard: green on the code before, where the list held it; the ledger lets go of
// its oldest entries the log has spoken of, and an adrift one is in no other place.)
test('four hundred sends while it is adrift: it is still on the ledger, and still comes back', async () => {
  const U = name();
  const { s, given, more, over } = await waiting(U);
  await over([BRIDGE]);
  for (let i = 0; i < 420; i += 1)
    outgoing(s, {
      uuid: `u-fill-${i}`,
      text: `fill ${i}`,
      answer: 'had',
      box: false,
    });
  assert.equal(ledger(s, U), 'adrift');
  await more([...readBack([EARLIER]), SPAWN]);
  assert.deepEqual(
    given.map(r => r.uuid),
    [U]
  );
  s.close();
});

test('store.js `spoken(state, uuid)`: a row, a place in the queue, or given back; nothing else', () => {
  const { spoken, createState, apply } = store;
  assert.equal(typeof spoken, 'function');
  const state = createState();
  let seq = 0;
  const line = (k, d) => apply(state, { s: (seq += 1), t: 1, k, d });
  line('c', INIT);
  line(...typed('u-row', 'first'));
  line('c', WORKING);
  line(...typed('u-waits', 'second'));
  line(...typed('u-back', 'third'));
  line('c', {
    type: 'command_lifecycle',
    command_uuid: 'u-back',
    state: 'cancelled',
  });
  // (A box took the given-back one's row with its words: the list still names it.)
  store.takenBack(state, 'u-back');
  assert.deepEqual(
    ['u-row', 'u-waits', 'u-back', 'u-nobody', null, undefined].map(uuid =>
      spoken(state, uuid)
    ),
    [true, true, true, false, false, false]
  );
  state.returned = [];
  assert.equal(spoken(state, 'u-back'), false);
});

// -- the real pane, and the pane after it ---------------------------------------------------------

const BACK = /^Back in the box: the pane closed while this was being sent/;
const keptIn = st => JSON.parse(st.get('sending:t') ?? '[]');

// A real pane with a message waiting behind a turn when the log starts over: adrift.
// `reload(log)`: the mod is loaded again (or the app started again): this copy ends,
// the next starts from what was kept, and reads `log` from its start.
async function adriftPane(t, U, { draft = '' } = {}) {
  const st = storage();
  t.after(() => st.end());
  const first = await realPane();
  t.after(() => first.v.session.close());
  first.v.session.link = 'connecting';
  const far = await reading(BUSY, first.v.session, first.cx);
  const { v, cx } = first;
  if (draft) {
    v.composer.setText(draft, cx);
    v.composer.saveDraft();
  }
  outgoing(v.session, {
    uuid: U,
    text: 'do this next',
    answer: 'had',
    box: false,
  });
  await far.more([typed(U, 'do this next')]);
  assert.deepEqual(keptIn(st), [], 'the log shows it: nothing to keep');
  await far.over([BRIDGE]);
  const reload = async log => {
    v.session.close();
    const next = await realPane();
    t.after(() => next.v.session.close());
    next.v.session.link = 'connecting';
    const read = await reading(log, next.v.session, next.cx);
    return {
      v: next.v,
      cx: next.cx,
      c: next.v.composer,
      s: next.v.session,
      ...read,
    };
  };
  return { st, v, cx, c: v.composer, s: v.session, ...far, reload };
}
const frame = (v, cx) => {
  v.render(cx);
  cx.elapse(0);
};

test('the real pane: while the message is adrift the file beside the draft holds its words and its name', async t => {
  const U = name();
  const { st, c } = await adriftPane(t, U);
  assert.deepEqual(
    keptIn(st).map(m => [m.uuid, m.text, m.drafted ?? false]),
    [[U, 'do this next', false]],
    'a save of the mod here lost the message: no file had it'
  );
  assert.equal(c.text(), '');
});

test('the real pane, no reload: back in the box by the new log, and from then on the draft holds the words, the file nothing', async t => {
  const U = name();
  const { st, v, cx, c, more } = await adriftPane(t, U);
  await more([...readBack([EARLIER]), SPAWN]);
  frame(v, cx);
  assert.equal(c.text(), 'do this next');
  assert.equal(st.get('draft:t'), 'do this next');
  assert.deepEqual(keptIn(st), []);
});

test('the real pane, no reload: the new log shows it: out of the file, never in the box', async t => {
  const U = name();
  const { st, v, cx, c, more } = await adriftPane(t, U);
  await more([...readBack([EARLIER, [U, 'do this next']]), SPAWN]);
  frame(v, cx);
  assert.equal(c.text(), '');
  assert.deepEqual(keptIn(st), []);
});

test('the pane after a reload, the new log read back and without the message: in its box once, above the draft, under its name, and said', async t => {
  const U = name();
  const { reload } = await adriftPane(t, U, { draft: 'typed since' });
  const { v, cx, c, s, more } = await reload([BRIDGE, ...readBack([EARLIER]), SPAWN]);
  assert.equal(c.text(), 'do this next\ntyped since');
  assert.match(v.error, BACK);
  // A frame, and what the log brings next: once, and the same message if sent as it stands.
  frame(v, cx);
  await more([['c', INIT]]);
  frame(v, cx);
  assert.equal(c.text(), 'do this next\ntyped since');
  assert.deepEqual(
    [s.sent.get(U).log, s.sent.get(U).box, s.sent.get(U).open],
    [null, true, true]
  );
});

test('…and the pane after that one finds it by its name alone: the words once', async t => {
  const U = name();
  const { st, reload } = await adriftPane(t, U);
  const one = await reload([BRIDGE, ...readBack([EARLIER]), SPAWN]);
  assert.deepEqual(
    keptIn(st).map(m => [m.uuid, m.drafted]),
    [[U, true]]
  );
  assert.equal(st.get('draft:t'), 'do this next');
  one.v.session.close();
  const two = await realPane();
  t.after(() => two.v.session.close());
  assert.equal(two.v.composer.text(), 'do this next');
  assert.equal(two.v.session.sent.get(U).box, true);
});

test('the pane after a reload, the new log shows the message (the conversation has it): its copy leaves the box, the line goes, nothing is kept', async t => {
  const U = name();
  const { st, reload } = await adriftPane(t, U, { draft: 'typed since' });
  const { v, cx, c, s } = await reload([
    BRIDGE,
    ...readBack([EARLIER, [U, 'do this next']]),
    SPAWN,
  ]);
  frame(v, cx);
  assert.equal(
    c.text(),
    'typed since',
    'Enter here said the message a second time'
  );
  assert.equal(s.sent.get(U).log, 'shown');
  assert.equal(v.error ?? null, null);
  assert.deepEqual(keptIn(st), []);
});

test('the pane after a reload opens while the new log has only its first line: the words wait in its box, and go or stay by what the conversation then holds', async t => {
  for (const [has, text] of [
    [[EARLIER, null], ''],
    [[EARLIER], 'do this next'],
  ]) {
    const U = name();
    const { st, reload } = await adriftPane(t, U);
    const { v, cx, c, s, more } = await reload([BRIDGE]);
    assert.equal(c.text(), 'do this next');
    assert.match(v.error, BACK);
    assert.deepEqual(
      keptIn(st).map(m => [m.uuid, m.drafted]),
      [[U, true]],
      'kept on by its name: the draft has the words'
    );
    await more([...readBack(has.map(m => m ?? [U, 'do this next'])), SPAWN]);
    frame(v, cx);
    assert.equal(c.text(), text);
    assert.equal(s.sent.get(U).log, text ? null : 'shown');
    frame(v, cx);
    await more([['c', INIT]]);
    frame(v, cx);
    assert.equal(c.text(), text, 'once, or not at all');
    s.close();
    st.end();
  }
});


// -- a "!" line across a reload (11R5; t46, t48 of tools/reviews/mutations-pass11.tsv) -----------
// A "!" line whose send got no answer is kept as a line, found as a line by the pane
// after, and sent again from its box it is the same line under its name: four writers
// of that one word (composer.js `entries` and `takeLeft`, `Session.found`,
// `Session.line`), here asked as the chain they are.

// The far side of a conversation at rest whose daemon answers a "!" line as `said()`
// says at that moment; `open()`: a pane of it (the first, or the one after a reload).
function lines(t) {
  const st = storage();
  t.after(() => st.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const far = farSide({
    ops: { bash: () => far.said() },
    bridge: { status: () => AWAKE },
    tail: call =>
      call.offset === 0 ? piece(0, [{ s: 1, t: 1, k: 'c', d: INIT }]) : new Promise(() => {}),
  });
  far.said = () => ({ ok: false, error: 'no answer (sending)' });
  const open = async () => {
    const { v, cx } = await realPane();
    t.after(() => v.session.close());
    return { v, cx, c: v.composer, s: v.session };
  };
  const bashes = () => far.asked.filter(a => a.op === 'bash');
  const asked = async n => {
    for (let i = 0; i < 100 && bashes().length < n; i += 1) await flush();
    return bashes()[n - 1];
  };
  return { st, far, open, asked };
}
const PENDING = () => new Promise(() => {});

test('a "!" line whose send got no answer, across a reload: kept as a line, a line on the next pane\'s ledger, and sent again from its box the same line under its name', async t => {
  const { st, far, open, asked } = lines(t);
  const first = await open();
  first.c.setText('!make test', first.cx);
  first.c.submit(first.cx, { person: true });
  const sent = await asked(1);
  assert.equal(sent.command, 'make test');
  await until('it got no answer', () => first.s.sent.get(sent.uuid)?.answer === 'none');
  frame(first.v, first.cx);
  assert.equal(first.c.text(), '!make test');
  assert.deepEqual(
    keptIn(st).map(m => [m.uuid, m.text, m.line]),
    [[sent.uuid, '!make test', true]]
  );
  first.s.close();
  // The pane after it.
  const { v, cx, c, s } = await open();
  assert.equal(c.text(), '!make test');
  const entry = s.sent.get(sent.uuid);
  assert.deepEqual([entry.line, entry.answer, entry.box], [true, 'none', true]);
  assert.deepEqual(
    s.unsettled().map(m => [m.uuid, m.line]),
    [[sent.uuid, true]],
    'kept on as a line'
  );
  far.said = PENDING;
  c.submit(cx, { person: true });
  const again = await asked(2);
  assert.deepEqual([again.uuid, again.command], [sent.uuid, 'make test']);
  assert.deepEqual([entry.line, entry.answer, s.sent.size], [true, 'waiting', 1]);
  assert.deepEqual([s.outbox, s.waiting()], [[], []], 'no message on its way');
  frame(v, cx);
  s.close();
});

test('…and one kept without that word (an older build wrote the file) is a line from the moment it is sent again', async t => {
  const { st, far, open, asked } = lines(t);
  const first = await open();
  first.c.setText('!make test', first.cx);
  first.c.submit(first.cx, { person: true });
  const sent = await asked(1);
  await until('it got no answer', () => first.s.sent.get(sent.uuid)?.answer === 'none');
  frame(first.v, first.cx);
  first.s.close();
  // (The file as that build left it: the entry as it is, without the word.)
  st.set('sending:t', JSON.stringify(keptIn(st).map(({ line, ...m }) => m)));
  far.said = PENDING;
  const { v, cx, c, s } = await open();
  assert.equal(c.text(), '!make test');
  const entry = s.sent.get(sent.uuid);
  assert.deepEqual([entry.line, entry.answer, entry.box], [false, 'none', true]);
  c.submit(cx, { person: true });
  const again = await asked(2);
  assert.deepEqual([again.uuid, again.command], [sent.uuid, 'make test']);
  assert.deepEqual([entry.line, entry.answer], [true, 'waiting']);
  // (No line, it stood under the rows as a message on its way, and waited behind the turn.)
  assert.deepEqual([s.outbox, s.waiting()], [[], []]);
  frame(v, cx);
  s.close();
});
