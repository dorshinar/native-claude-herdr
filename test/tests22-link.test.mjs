// tools/test.sh node test/tests22-link.test.mjs
// Pass 11, the tests lens: single breaks of the session's ledger, of the store's word on
// a log that started over and of the `sending` file's writer that no test noticed
// (tools/reviews/mutations-pass11.tsv). The others of this lens for these files are in
// the files of their fixes: 11T3 test/main11-terminal.test.mjs, 11T7
// test/link20-rewound.test.mjs, 11T9 test/link20-taken.test.mjs, t02
// test/adrift21-chars.test.mjs.
// `cutLoose`: what the old log gave back by its own word is given back at once (t18); a
// message of another pane goes on the ledger with its picture and its file (t27); a
// name that was given back before stays given back, and what comes under it again is
// given back at once (t14, t25). store.js `readBack`: a folder nobody trusted reads nothing back (s03).
// A "!" line: one that runs is not kept as a message on its way (t17); one a pane
// before left is a line here too, by the kept word or without it (t46, t48). `found`
// leaves an entry the ledger has (t44). kept.js `sendingOf`: an entry two panes hold is
// written once (k04); a start with no file writes nothing (k11).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import {
  context,
  flush,
  holdClock,
  lifecycle,
  outgoing,
  storage,
  until,
} from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const store = await import('../mod/store.js');
const { sendingOf } = await import('../mod/kept.js');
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
const BUSY = [
  ['c', INIT],
  ['c', WORKING],
];
const typed = (uuid, text, more = {}) => [
  'u',
  {
    type: 'user',
    ...(uuid ? { uuid } : {}),
    text,
    images: [],
    files: [],
    ...more,
  },
];
const BRIDGE = ['b', { type: 'bridge', version: 1, pid: 9, cwd: '/w' }];
const SPAWN = ['b', { type: 'spawn', cwd: '/w' }];
const UNTRUSTED = ['b', { type: 'untrusted', cwd: '/w', root: '/w' }];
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
// in the test's hand, as test/link20-rewound.test.mjs has it: `more(lines)` the log goes
// on, `over(lines)` it starts over (the waiting read answers `rewound`, the next one is
// given the new log's start). `given`: what the box was given, as main.js `changed`
// takes it at every read (`box: false`: a pane whose box has not come by).
async function reading(first, { box = true } = {}) {
  const cx = context();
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
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  const given = [];
  if (box) s.onChange = () => given.push(...s.takeReturned());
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
let named = 0;
const name = () => `u-t22-${(named += 1)}`;

// -- what a log that starts over cuts loose ---------------------------------------------

test("t18: what the old log gave back by its own word and no box took yet is the box's at once, before the new log has read anything back, and is never adrift", async () => {
  const U = name();
  const { s, more, over } = await reading(BUSY, { box: false });
  await more([typed(U, 'do this next'), ['c', lifecycle(U, 'cancelled')]]);
  assert.equal(s.state.returned.length, 1);
  // (Its first line alone: adrift, it waited here for the conversation to be read back,
  // and came with the line of a helper started again, which no Stop's give-back has.)
  await over([BRIDGE]);
  assert.equal(s.sent.has(U), false, 'not on the ledger as one cut loose');
  assert.deepEqual(s.unsettled(), []);
  const back = s.takeReturned();
  assert.deepEqual(
    back.map(r => [r.uuid, r.text, r.anew ?? false]),
    [[U, 'do this next', false]]
  );
  assert.deepEqual(ledger(s, U), { back: 'cancelled', maybeRan: false });
  s.close();
});

// (A message with no name is never cut loose: store.js takes a typed message only with
// its name, and gives back by name. `cutLoose`'s `!r.uuid` guards nothing reachable: t21.)

test('t14, t25: a name the log gave back once, and that waits in the log again when it starts over: given back at once, and still given back on the ledger', async () => {
  const U = name();
  const { s, given, more, over } = await reading(BUSY);
  outgoing(s, { uuid: U, text: 'do this next', answer: 'had', box: false });
  await more([typed(U, 'do this next'), ['c', lifecycle(U, 'cancelled')]]);
  assert.equal(given.length, 1);
  assert.deepEqual(ledger(s, U), { back: 'cancelled', maybeRan: false });
  // (The box took the words: its "Not sent" row goes. Then another pane of the
  // conversation, which holds the words by their name, sends them: they wait.)
  store.takenBack(s.state, U);
  await more([typed(U, 'do this next')]);
  assert.deepEqual(s.state.queue.map(q => q.uuid), [U]);
  assert.deepEqual(ledger(s, U), { back: 'cancelled', maybeRan: false }, 'given back stays so');
  await over([BRIDGE]);
  // (The ledger does not take it adrift, so nothing would give it back later: now.)
  assert.deepEqual(ledger(s, U), { back: 'cancelled', maybeRan: false });
  assert.deepEqual(s.unsettled(), []);
  assert.deepEqual(given.map(r => [r.uuid, r.text]), [
    [U, 'do this next'],
    [U, 'do this next'],
  ]);
  await more([...readBack([EARLIER]), SPAWN]);
  assert.equal(given.length, 2);
  s.close();
});

test("t27: a message of another pane that waited goes on this pane's ledger with its picture and its file, as the file beside the draft is written from it", async () => {
  const U = name();
  const { s, given, more, over } = await reading(BUSY);
  await more([
    typed(U, 'look at this', {
      images: ['/far/p.png'],
      files: ['/far/f.txt'],
      local: { images: ['/near/p.png'] },
    }),
  ]);
  assert.equal(s.sent.has(U), false);
  await over([BRIDGE]);
  assert.deepEqual(
    s
      .unsettled()
      .map(m => [m.uuid, m.text, m.images, m.files, m.answer, m.log]),
    [[U, 'look at this', ['/far/p.png'], ['/far/f.txt'], 'had', 'adrift']]
  );
  await more([...readBack([EARLIER]), SPAWN]);
  assert.deepEqual(
    given.map(r => [r.images, r.files]),
    [[[{ path: '/far/p.png', local: '/near/p.png' }], ['/far/f.txt']]]
  );
  s.close();
});

test('s03: the new daemon asks whether the folder is trusted and reads nothing back: what was cut loose comes back then, as "may have run"', async () => {
  const U = name();
  const { s, given, more, over } = await reading(BUSY);
  outgoing(s, { uuid: U, text: 'do this next', answer: 'had', box: false });
  await more([typed(U, 'do this next')]);
  await over([BRIDGE]);
  assert.deepEqual([given, store.readBack(s.state)], [[], null]);
  await more([UNTRUSTED]);
  assert.deepEqual(store.readBack(s.state), { id: null, whole: false });
  assert.deepEqual(
    given.map(r => [r.text, r.maybeRan]),
    [['do this next', true]]
  );
  assert.deepEqual(ledger(s, U), { back: 'discarded', maybeRan: true });
  s.close();
});

// -- a "!" line, and what a pane before left ---------------------------------------------

const PENDING = () => new Promise(() => {});
// A session over a far side whose daemon answers as `ops` say; `told`: how often the
// keeper was.
function sending(ops) {
  const far = farSide({ ops });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  s.link = 'live';
  const told = { times: 0 };
  s.keeper = () => (told.times += 1);
  return { far, s, told };
}
async function asked(far, op) {
  for (let i = 0; i < 50 && !far.asked.some(a => a.op === op); i += 1) await flush();
  return far.asked.find(a => a.op === op);
}

test('t17: a "!" line that runs is no message on its way: not drawn as one, and kept for the pane after as the line it is', async () => {
  const { far, s } = sending({ bash: PENDING });
  const entry = s.line('!make test');
  assert.equal((await asked(far, 'bash')).command, 'make test');
  // (12C4: typed in the box and sent from it, as a message is: `false`. It was `null`,
  // the word for what no box has to do with, and `unsettled` had a clause for it.)
  assert.deepEqual([entry.line, entry.answer, entry.box, entry.log], [true, 'waiting', false, null]);
  // (Kept as a message, the pane after had the line's words in its box as one that never
  // went. Kept as a line since 12R2, and a line in that box: test/link23-back.test.mjs.)
  assert.deepEqual([s.outbox, s.unsettled().map(m => [m.uuid, m.line])], [[], [[entry.uuid, true]]]);
  s.close();
});

test("t46: a \"!\" line a pane before left with no answer is a line on this pane's ledger too, by the kept word", async () => {
  const { far, s, told } = sending({ bash: PENDING });
  s.found({ uuid: 'u-line', text: '!make test', line: true });
  assert.deepEqual(
    s.unsettled().map(m => [m.uuid, m.text, m.line, m.answer, m.box]),
    [['u-line', '!make test', true, 'none', true]],
    'as the file beside the draft is written from it'
  );
  assert.equal(told.times, 1);
  // Sent again as it stands it is the same line, under its name.
  const entry = s.line('!make test');
  assert.equal(entry, s.sent.get('u-line'));
  assert.deepEqual(
    [(await asked(far, 'bash')).uuid, entry.line, entry.box, s.sent.size],
    ['u-line', true, false, 1]
  );
  assert.deepEqual([s.outbox, s.unsettled().map(m => [m.uuid, m.line])], [[], [['u-line', true]]]);
  s.close();
});

test('t48: …and one kept by a build that did not keep that word is a line once it is sent again', async () => {
  const { far, s } = sending({ bash: PENDING });
  s.found({ uuid: 'u-old', text: '!make test' });
  assert.equal(s.sent.get('u-old').line, false);
  const entry = s.line('!make test');
  assert.deepEqual([(await asked(far, 'bash')).uuid, entry.line, entry.answer], ['u-old', true, 'waiting']);
  // (No line, it was drawn as a message on its way under the rows.)
  assert.deepEqual([s.outbox, s.unsettled().map(m => [m.uuid, m.line])], [[], [['u-old', true]]]);
  s.close();
});

test('t44: `found` leaves an entry the ledger has as it is, and tells nobody', () => {
  const { s, told } = sending({});
  const out = outgoing(s, { uuid: 'u-had', text: 'arrived', answer: 'had', box: false });
  s.found({ uuid: 'u-had', text: 'arrived' });
  assert.equal(s.sent.get('u-had'), out);
  assert.deepEqual([out.answer, out.box, told.times], ['had', false, 0]);
  assert.deepEqual(s.unsettled(), [], 'not a message with no answer whose words a box has');
  s.found({ text: 'no name' });
  assert.deepEqual([s.sent.size, told.times], [1, 0]);
  s.close();
});

// -- the one writer of a conversation's `sending` file ------------------------------------

// A box as the composer joins it: what it holds out, whether its pane closed.
const box = (held = []) => {
  const b = {
    held,
    over: false,
    entries: () => b.held,
    closed: () => b.over,
    knows: m => b.held.some(mine => mine.uuid === m.uuid),
  };
  return b;
};

test('k04: an entry two panes of a conversation hold (kept for its name: the draft is one for both) is written once', t => {
  const st = storage();
  t.after(() => st.end());
  const all = sendingOf('k-t22');
  const named = { uuid: 'u-both', text: 'in the draft', drafted: true };
  const nameless = { text: 'left by an old build' };
  const [one, two] = [box([named, { ...nameless }]), box([{ ...named }, { ...nameless }, { uuid: 'u-two', text: 'its own' }])];
  assert.deepEqual(all.take([]), []);
  all.join(one);
  all.join(two);
  all.write();
  assert.deepEqual(JSON.parse(st.get('sending:k-t22')), [named, nameless, { uuid: 'u-two', text: 'its own' }]);
  // …and so where one of them closed with it and the other still holds it.
  one.over = true;
  two.held = [{ ...named }];
  all.write();
  assert.deepEqual(JSON.parse(st.get('sending:k-t22')), [named, nameless]);
});

test('k11: a conversation that starts with no file and nothing held writes nothing, and takes nothing away', async t => {
  const st = storage();
  t.after(() => st.end());
  const all = sendingOf('k-t22-empty');
  const one = box();
  assert.deepEqual(all.take([]), []);
  all.join(one);
  all.write();
  await st.app.settled();
  // (Not remembered as said, every pane's start took a file away that was not there.)
  assert.deepEqual(
    st.app.disk.calls.filter(([, file]) => file.includes('k-t22-empty')),
    []
  );
  // Where the file held something, the first write of the pane that took it is made:
  // it holds nothing of it, and the file goes.
  const left = [{ uuid: 'u-left', text: 'left by a pane before' }];
  st.set('sending:k-t22-left', JSON.stringify(left));
  const next = sendingOf('k-t22-left');
  assert.deepEqual(next.take(left), left);
  next.join(box());
  next.write();
  assert.equal(st.get('sending:k-t22-left'), undefined, 'the taker holds nothing of it: gone');
});
