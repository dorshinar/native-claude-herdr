// tools/test.sh node test/ledger19-states.test.mjs
// 10H1: the states of one message the pane sent, as a table. A message has three things
// said of it, each by one party:
//   answer  what the daemon answered to the send: 'waiting' | 'had' | 'none'
//   log     what the log says of it: null | 'shown' (it arrived) | 'back' (given back)
//   box     whether its words are in this pane's box again: 'in' | 'out'
// and for each of the 18 combinations the table says what must be true:
//   as      the name a send of the same words takes: the 'same' message, or a 'new' one
//   red     a "Not sent" is drawn beside the box
//   box     how often the words stand in the box
//   kept    what the file beside the draft holds of it: [] | ['flight'] | ['drafted']
//   next    what the pane after this one (the mod loaded again) does with it:
//           { box: how often its words stand there, armed: it knows the message's name,
//             line: it says "Back in the box: the pane closed while this was being sent" }
// `null`: no way leads there (the pane puts a message's words in a box only after the
// log gave it back or its send got no answer). `DIFFERS`: what the code before the
// ledger did in a row where it was wrong by the ledger's own entries, with the entry.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { flush, holdClock, lifecycle, realPane, storage } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';
const { appHome } = await import('herdr');

await import('../mod/main.js');
const { apply } = await import('../mod/store.js');

holdClock();

const TEXT = 'deploy it once';
const BACK = /^Back in the box: the pane closed while this was being sent/;
const NOTHING = { box: 0, armed: false, line: false };
const DRAFT = { box: 1, armed: false, line: false };
const KNOWN = { box: 1, armed: true, line: true };

// [answer, log, box, what must be true]
const TABLE = [
  [
    'waiting',
    null,
    'out',
    { as: 'new', red: false, box: 0, kept: ['flight'], next: KNOWN },
  ],
  ['waiting', null, 'in', null],
  [
    'waiting',
    'shown',
    'out',
    { as: 'new', red: false, box: 0, kept: [], next: NOTHING },
  ],
  ['waiting', 'shown', 'in', null],
  [
    'waiting',
    'back',
    'out',
    { as: 'new', red: false, box: 0, kept: [], next: NOTHING },
  ],
  [
    'waiting',
    'back',
    'in',
    { as: 'new', red: false, box: 1, kept: [], next: DRAFT },
  ],
  [
    'had',
    null,
    'out',
    { as: 'new', red: false, box: 0, kept: [], next: NOTHING },
  ],
  ['had', null, 'in', null],
  [
    'had',
    'shown',
    'out',
    { as: 'new', red: false, box: 0, kept: [], next: NOTHING },
  ],
  ['had', 'shown', 'in', null],
  [
    'had',
    'back',
    'out',
    { as: 'new', red: false, box: 0, kept: [], next: NOTHING },
  ],
  [
    'had',
    'back',
    'in',
    { as: 'new', red: false, box: 1, kept: [], next: DRAFT },
  ],
  [
    'none',
    null,
    'out',
    { as: 'same', red: false, box: 0, kept: [], next: NOTHING },
  ],
  [
    'none',
    null,
    'in',
    { as: 'same', red: false, box: 1, kept: ['drafted'], next: KNOWN },
  ],
  [
    'none',
    'shown',
    'out',
    { as: 'new', red: false, box: 0, kept: [], next: NOTHING },
  ],
  // (The copy is taken out of the box: the message arrived.)
  [
    'none',
    'shown',
    'in',
    { as: 'new', red: false, box: 0, kept: [], next: NOTHING },
  ],
  [
    'none',
    'back',
    'out',
    { as: 'new', red: false, box: 0, kept: [], next: NOTHING },
  ],
  [
    'none',
    'back',
    'in',
    { as: 'new', red: false, box: 1, kept: [], next: DRAFT },
  ],
];

// What the code did before the ledger, where that was wrong: by the row's name.
const DIFFERS = {
  // arm18: the file's entry lasts until the daemon's answer, whatever the log said
  // meanwhile: the next pane says of a message the log shows that it may not have arrived.
  'waiting / shown / out': { kept: ['flight'], next: KNOWN },
  // 10C (its open note): …and of one the log gave back it takes the name: sent again
  // from there the daemon answers "already have it"; the words stand twice.
  'waiting / back / out': { kept: ['flight'], next: KNOWN },
  'waiting / back / in': { kept: ['flight'], next: { box: 2, armed: true, line: true } },
  // 8B4: a send that got no answer and is then given back by the log stands twice.
  'none / back / in': { box: 2, next: { box: 2, armed: false, line: false } },
  // arm18 (left open): a message in flight is found once: the pane after the next has
  // the words as a plain draft.
  twice: { kept: [], armed: false, line: false },
};

const types = (v, cx, text) => {
  v.composer.input.text = text;
  v.composer.input.set_selected_range({ start: text.length, end: text.length });
  v.composer.changed(cx);
};
const count = (hay, needle) => hay.split(needle).length - 1;
const feed = (v, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
};
async function moment(cx) {
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
}

function world(t, answer) {
  const st = storage();
  t.after(() => st.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const says = {
    waiting: () => new Promise(() => {}),
    had: () => ({ ok: true }),
    none: () => ({ ok: false, error: 'no answer (sending)' }),
  }[answer];
  const far = farSide({ ops: { user: says, bash: says } });
  return { st, far };
}

// What the log says of the message, in one read.
async function logs(v, cx, uuid, log, text = TEXT) {
  if (!log) return;
  feed(v, 'u', { type: 'user', uuid, text, images: [], files: [] });
  if (log === 'back') feed(v, 'c', lifecycle(uuid, 'cancelled'));
  // (As the loop that reads the log does after each read: transport.js `stream`.)
  v.session.settleOutbox();
  v.changed(cx);
  await moment(cx);
}
// The message's name, once the far side was asked.
async function named(far) {
  for (let i = 0; i < 50 && !far.asked.some(a => a.op === 'user'); i += 1) await flush();
  return far.asked.find(a => a.op === 'user').uuid;
}

// One message of the box brought to a state; null where the state cannot be reached.
async function reach(t, answer, log, box) {
  const { st, far } = world(t, answer);
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  types(v, cx, TEXT);
  const going = c.submit(cx, { person: true });
  if (answer !== 'waiting') await going;
  await cx.settle();
  const uuid = await named(far);
  await logs(v, cx, uuid, log);
  // The words are in the box by the pane's doing, or they are not.
  const there = answer === 'none' || log === 'back';
  if (box === 'in' && !there) return null;
  if (box === 'out' && there) {
    // The person took them out again: other words, and the draft kept.
    types(v, cx, '');
    c.saveDraft();
    await moment(cx);
  }
  return { st, v, cx, c, uuid };
}

async function read({ st, v, cx, c, uuid }, t, text = TEXT) {
  const kept = JSON.parse(st.get('sending:t') ?? '[]').map(m =>
    m.uuid !== uuid ? 'other' : m.drafted ? 'drafted' : 'flight'
  );
  const now = {
    as:
      v.session.sendsAs({ text, images: [], files: [] }) === uuid
        ? 'same'
        : 'new',
    red: texts(cx.frame(v)).includes('Not sent'),
    box: count(c.text(), text),
    kept,
  };
  v.session.close();
  const next = await realPane();
  t.after(() => next.v.session.close());
  now.next = {
    box: count(next.v.composer.text(), text),
    armed: next.v.session.sendsAs({ text, images: [], files: [] }) === uuid,
    line: BACK.test(next.v.error ?? ''),
  };
  return { now, next, st };
}

for (const [answer, log, box, must] of TABLE) {
  const name = `${answer} / ${log ?? 'no word'} / ${box}`;
  test(`a message: ${name}${must ? '' : ': no way there'}`, async t => {
    const at = await reach(t, answer, log, box);
    if (!must) return void assert.equal(at, null);
    assert.ok(at, 'the state is reached');
    const { now } = await read(at, t);
    assert.deepEqual(now, { ...must, ...DIFFERS[name] });
  });
}

// A command the pane sent for the person (main.js `say`) was in no box and goes into
// none: where it did not go, the red bubble is all there is of it.
for (const [log, must] of [
  [null, { as: 'same', red: true, box: 0, kept: [], next: NOTHING }],
  ['shown', { as: 'new', red: false, box: 0, kept: [], next: NOTHING }],
])
  test(`a command in no box: none / ${log ?? 'no word'}`, async t => {
    const { st, far } = world(t, 'none');
    const { v, cx } = await realPane();
    t.after(() => v.session.close());
    assert.equal(await v.say('/compact', cx), false);
    const uuid = await named(far);
    await logs(v, cx, uuid, log, '/compact');
    const { now } = await read(
      { st, v, cx, c: v.composer, uuid },
      t,
      '/compact'
    );
    assert.deepEqual(now, {
      ...must,
      ...DIFFERS[`command / ${log ?? 'no word'}`],
    });
  });

// The order the two words come in changes nothing: "no answer", then the log gives the
// message back (8B4); the log gives it back while the send is out, then "no answer" (10C4).
test('none / back / in, the log first and the answer after it: the words stand once', async t => {
  const st = storage();
  t.after(() => st.end());
  let fail = null;
  const far = farSide({
    ops: {
      user: () =>
        new Promise(
          resolve =>
            (fail = () => resolve({ ok: false, error: 'no answer (sending)' }))
        ),
    },
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  types(v, cx, TEXT);
  const going = c.submit(cx, { person: true });
  await cx.settle();
  const uuid = await named(far);
  await logs(v, cx, uuid, 'back');
  fail();
  await going;
  await moment(cx);
  const { now } = await read({ st, v, cx, c, uuid }, t);
  assert.deepEqual(now, {
    as: 'new',
    red: false,
    box: 1,
    kept: [],
    next: DRAFT,
  });
});

// A message found on its way by the pane after (waiting / no word / out, then the mod
// loaded again), and that pane is loaded again too before the log said anything.
test('waiting / no word / out, two panes on: the third pane knows the message as the second did', async t => {
  const at = await reach(t, 'waiting', null, 'out');
  const { next, st } = await read(at, t);
  const kept = JSON.parse(st.get('sending:t') ?? '[]').map(m => [
    m.uuid === at.uuid,
    Boolean(m.drafted),
  ]);
  next.v.session.close();
  const third = await realPane();
  t.after(() => third.v.session.close());
  const got = {
    kept,
    box: count(third.v.composer.text(), TEXT),
    armed:
      third.v.session.sendsAs({ text: TEXT, images: [], files: [] }) ===
      at.uuid,
    line: BACK.test(third.v.error ?? ''),
  };
  assert.deepEqual(got, {
    kept: [[true, true]],
    ...KNOWN,
    ...DIFFERS['twice'],
  });
});
