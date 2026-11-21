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
const { apply, isBusy } = await import('../mod/store.js');

holdClock();

const TEXT = 'deploy it once';
// (Either of its two lines: of one a pane closed over, and of one whose words the draft
// held already, 11W1.)
const BACK = /^(Back in the box: the pane closed while this was being sent|Still in the box: this was sent, and nothing said that it arrived)/;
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
const DIFFERS = {};
// What it held, and what each row is now:
//   'waiting / shown / out'  kept ['flight'], next KNOWN (arm18: the file's entry lasted
//     until the daemon's answer, whatever the log said: the next pane said of a message
//     the log shows that it may not have arrived). Now nothing is kept once the log spoke.
//   'waiting / back / out', 'waiting / back / in'  kept ['flight'], next KNOWN, in the
//     second the words twice (10C's open note: the next pane took the name of a message
//     the log gave back; sent again the daemon answered "already have it").
//   'none / back / in'  the words twice in the box (8B4).
//   two panes on  kept [], not known, no line (arm18, left open: found once).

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
  v.session.settle();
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

// -- 10T1: "given back" two ways, each alone, and a waiting message end to end ---------------
// A pane with a turn running, and a message typed into it: what the log says of that one
// is that it waits behind the turn (the queue: no row). Its send is answered when the
// test says so, with "no answer".
async function behind(t) {
  const st = storage();
  t.after(() => st.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  let fail = null;
  const far = farSide({
    ops: {
      user: () => new Promise(resolve => (fail = () => resolve({ ok: false, error: 'no answer (sending)' }))),
    },
  });
  // (Up to where its turn runs and nothing waits yet.)
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 172 });
  t.after(() => v.session.close());
  assert.deepEqual([isBusy(v.session.state), v.session.state.queue.length], [true, 0]);
  const c = v.composer;
  types(v, cx, TEXT);
  const going = c.submit(cx, { person: true });
  await cx.settle();
  const uuid = await named(far);
  const at = {
    st,
    v,
    cx,
    c,
    uuid,
    queued: ['u', { type: 'user', uuid, text: TEXT, images: [], files: [] }],
    stopped: ['c', lifecycle(uuid, 'cancelled')],
    // One read of the log, as the loop that reads it does (transport.js `stream`).
    reads(...lines) {
      for (const [k, d] of lines) feed(v, k, d);
      v.session.settle();
      v.changed(cx);
    },
    async noAnswer() {
      fail();
      await going;
      await cx.settle();
    },
    // What a frame draws, and the moment after it.
    drawn() {
      cx.frame(v);
      cx.elapse(0);
    },
    // How the message stands for the person: how often its words are in the box, the
    // name they would go out under, what is kept, and whether a row says them too.
    stands: () => ({
      box: count(c.text(), TEXT),
      as: v.session.sendsAs({ text: TEXT, images: [], files: [] }) === uuid ? 'same' : 'new',
      kept: JSON.parse(st.get('sending:t') ?? '[]').length,
      row: v.session.state.byId.has(`user:${uuid}`),
    }),
  };
  return at;
}
const ONCE = { box: 1, as: 'new', kept: 0, row: false };

// It waited (the log shows it in the queue), its send got no answer, and a Stop gave it
// back: its words stand in the box once, under a new name, in whatever order the three
// were heard and wherever a frame fell between them.
for (const [order, steps] of [
  ['the copy gone before the Stop', ['queued', 'noAnswer', 'drawn', 'stopped']],
  ['the Stop right after "no answer"', ['queued', 'noAnswer', 'stopped']],
  ['a frame, and the Stop before the moment after it', ['queued', 'noAnswer', 'frame', 'stopped']],
  ['"no answer" first, queued and stopped in one read', ['noAnswer', 'drawn', 'both']],
])
  test(`10T1: a message that waited, got no answer and was given back by a Stop (${order}): once, a new name`, async t => {
    const at = await behind(t);
    const { v, cx } = at;
    for (const step of steps) {
      if (step === 'queued') at.reads(at.queued);
      else if (step === 'stopped') at.reads(at.stopped);
      else if (step === 'both') at.reads(at.queued, at.stopped);
      else if (step === 'noAnswer') await at.noAnswer();
      else if (step === 'frame') cx.frame(v);
      else at.drawn();
    }
    assert.deepEqual(at.stands(), ONCE, 'as the Stop was read');
    at.drawn();
    await moment(cx);
    at.drawn();
    assert.deepEqual(at.stands(), ONCE, 'and it stays so');
  });

// (11C2: it was put back and cleared a moment after the next frame, under a red "Not
// sent" until then; with a draft typed since, the copy stayed above it.)
test('10T1: a waiting message whose send got no answer is not put back in the box: the log shows it, and nothing is red', async t => {
  const at = await behind(t);
  at.reads(at.queued);
  await at.noAnswer();
  assert.equal(at.c.text(), '', 'at once');
  assert.equal(texts(at.cx.frame(at.v)).some(text => /^Not sent/.test(text)), false);
  at.cx.elapse(0);
  assert.deepEqual(at.stands(), { box: 0, as: 'new', kept: 0, row: false });
  assert.equal(texts(at.cx.frame(at.v)).some(text => /^Not sent/.test(text)), false);
});

// Given back by `returned` alone: Claude Code ended with the message waiting and a new
// conversation began, in one read of the log (/clear with a message typed ahead): the
// row that said "Not sent" went with the conversation.
test('10T1: given back with no row left (Claude Code ended, a new conversation, in one read): once, a new name', async t => {
  const at = await behind(t);
  at.reads(at.queued);
  await at.noAnswer();
  at.drawn();
  assert.equal(at.c.text(), '', 'the copy went: the message waits behind the turn');
  at.reads(['b', { type: 'exit', code: 0 }], ['b', { type: 'reset', reason: 'clear' }]);
  assert.deepEqual(at.stands(), ONCE);
  at.drawn();
  await moment(at.cx);
  at.drawn();
  assert.deepEqual(at.stands(), ONCE, 'the words the log gave back are not taken for a copy of one that arrived');
});

// Given back by its row alone: the pane after reads the log as the past, and what the
// past gave back is given to no box again (transport.js `run` empties `returned`).
test('10T1: given back by a "Not sent" row alone (the pane after, reading the past): once, a new name', async t => {
  const at = await reach(t, 'waiting', null, 'out');
  at.v.session.close();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  assert.equal(v.session.sendsAs({ text: TEXT, images: [], files: [] }), at.uuid, 'the pane after knows it');
  feed(v, 'u', { type: 'user', uuid: at.uuid, text: TEXT, images: [], files: [] });
  feed(v, 'c', lifecycle(at.uuid, 'cancelled'));
  v.session.state.returned = [];
  v.session.settle();
  v.changed(cx);
  const stands = () => ({
    box: count(v.composer.text(), TEXT),
    as: v.session.sendsAs({ text: TEXT, images: [], files: [] }) === at.uuid ? 'same' : 'new',
    row: v.session.state.byId.get(`user:${at.uuid}`)?.delivery,
  });
  // (11B2: the row goes, as where the words land: the box below it says them.)
  assert.deepEqual(stands(), { box: 1, as: 'new', row: undefined });
  cx.frame(v);
  await moment(cx);
  cx.frame(v);
  assert.deepEqual(stands(), { box: 1, as: 'new', row: undefined }, 'a row that said "Not sent" showed no arrival');
});

// 10T2: shown stays shown once its row is gone (a new conversation in the pane): the
// same words typed again are a new message, never the old name the daemon would drop.
test('10T2: none / shown, then a new log (the row gone): the same words go under a new name', async t => {
  const at = await reach(t, 'none', 'shown', 'in');
  const { v, cx, uuid } = at;
  assert.equal(v.session.sent.get(uuid).log, 'shown');
  feed(v, 'b', { type: 'reset', reason: 'clear' });
  v.session.settle();
  v.changed(cx);
  await moment(cx);
  assert.equal(v.session.state.byId.has(`user:${uuid}`), false, 'its row went with the conversation');
  assert.equal(v.session.sent.get(uuid).log, 'shown');
  assert.notEqual(v.session.sendsAs({ text: TEXT, images: [], files: [] }), uuid);
});

// 10T9: a message found after the log was read (the kept files answered late:
// composer.js `late`) is read against the log that stands, not at the next line of it.
test('10T9: found after the log was read: what the log shows of it counts at once', async t => {
  const st = storage();
  t.after(() => st.end());
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  feed(v, 'u', { type: 'user', uuid: 'u-left', text: TEXT, images: [], files: [] });
  feed(v, 'c', lifecycle('u-left', 'started'));
  v.session.settle();
  v.changed(cx);
  v.composer.late(
    { draft: null, pastes: null, sending: JSON.stringify([{ text: TEXT, uuid: 'u-left', files: [] }]) },
    cx
  );
  assert.equal(v.session.sent.get('u-left').log, 'shown', 'read at once, with no new line of the log');
  cx.frame(v);
  await moment(cx);
  assert.equal(v.composer.text(), '', 'the copy of a message the log shows leaves the box');
  assert.notEqual(v.session.sendsAs({ text: TEXT, images: [], files: [] }), 'u-left');
});

// 10T10: the "third pane" with a file and a picture: what was attached is kept on by the
// pane that found the message, as where each is on Claude's machine (nothing is copied
// again), and sent again with them it is the same message.
test('10T10: a message with a file and a picture, two panes on: the third pane has them as the second did', async t => {
  const { st, far } = world(t, 'waiting');
  const one = await realPane();
  one.v.composer.reattach({ there: '/w/notes.txt' });
  one.v.composer.reattach({ there: '/w/shot.png' });
  types(one.v, one.cx, TEXT);
  one.v.composer.submit(one.cx, { person: true });
  await one.cx.settle();
  const uuid = await named(far);
  const THERE = ['/w/notes.txt', '/w/shot.png'];
  const kept = () =>
    JSON.parse(st.get('sending:t') ?? '[]').map(m => [m.uuid, m.text, Boolean(m.drafted), m.files.map(f => f.there)]);
  const same = v => v.session.sendsAs({ text: TEXT, images: ['/w/shot.png'], files: ['/w/notes.txt'] }) === uuid;
  assert.deepEqual(kept(), [[uuid, TEXT, false, THERE]]);
  one.v.session.close();
  const asked = far.asked.length + far.hc.length;
  const two = await realPane();
  await two.cx.settle();
  assert.deepEqual(kept(), [[uuid, TEXT, true, THERE]], 'the second pane keeps it with what was attached');
  const files = [];
  for (const f of two.v.composer.files) files.push([f.path, await f.there.catch(() => null), f.picture, f.error]);
  assert.deepEqual(files, [
    ['/w/notes.txt', '/w/notes.txt', false, null],
    ['/w/shot.png', '/w/shot.png', true, null],
  ]);
  assert.equal(far.asked.length + far.hc.length, asked, 'nothing is copied a second time');
  assert.equal(same(two.v), true, 'the second pane: the same message with its file and picture');
  two.v.session.close();
  const three = await realPane();
  t.after(() => three.v.session.close());
  assert.deepEqual(
    three.v.composer.files.map(f => f.path),
    THERE
  );
  assert.equal(count(three.v.composer.text(), TEXT), 1);
  assert.equal(same(three.v), true, 'the third pane: the same message with its file and picture');
});
