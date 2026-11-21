// tools/test.sh node test/box20-box.test.mjs
// Pass 11, the box and its copies: a message the pane sent, the copy of it that came
// back into the box, and what is kept of it beside the draft. Each state is made as a
// person makes it (typed words, Enter, "no answer", the log's lines) and read where he
// reads it (the box's text, the frame, what Enter then sends).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  flush,
  holdClock,
  lifecycle,
  realPane,
  storage,
} from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';
const { appHome } = await import('herdr');

await import('../mod/main.js');
const { apply } = await import('../mod/store.js');

holdClock();

const types = (v, cx, text) => {
  v.composer.input.text = text;
  v.composer.input.set_selected_range({ start: text.length, end: text.length });
  v.composer.changed(cx);
};
// Lines arrive in the pane's log, in one read.
const reads = (v, cx, ...lines) => {
  const s = v.session.state;
  for (const [k, d] of lines) apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.session.settle();
  v.changed(cx);
};
async function moment(cx) {
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
}
// A frame and the moment after it: what it says.
const drawn = (v, cx) => {
  const said = texts(cx.frame(v));
  cx.elapse(0);
  return said;
};
const u = (uuid, text) => [
  'u',
  { type: 'user', uuid, text, images: [], files: [] },
];
const started = uuid => ['c', lifecycle(uuid, 'started')];
const cancelled = uuid => ['c', lifecycle(uuid, 'cancelled')];
const red = said =>
  said.filter(x => /^Not sent|^Not run|^Back in the box/.test(x));
const keptIn = st => JSON.parse(st.get('sending:t') ?? '[]');
const BUSY = { fixture: 'interrupt.jsonl', until: 172 }; // a turn runs

// A far side whose every send waits until the test answers it.
function world(t, ops = ['user']) {
  const st = storage();
  t.after(() => st.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const calls = [];
  const op = cmd => new Promise(resolve => calls.push({ cmd, resolve }));
  farSide({ ops: Object.fromEntries(ops.map(name => [name, op])) });
  const h = {
    st,
    calls,
    fail: i => calls[i].resolve({ ok: false, error: 'no answer (sending)' }),
    ok: i => calls[i].resolve({ ok: true }),
    async asked(n) {
      for (let i = 0; i < 80 && calls.length < n; i += 1) await flush();
      assert.equal(calls.length, n, 'the far side was asked');
    },
    // Typed and Enter; over when the far side has the send.
    async enter({ v, cx }, text) {
      if (text !== null) types(v, cx, text);
      const n = calls.length;
      const going = v.composer.submit(cx, { person: true });
      await cx.settle();
      await h.asked(n + 1);
      return { going, uuid: calls[n].cmd.uuid, n };
    },
    // …and that send gets no answer.
    async noAnswer({ cx }, sent) {
      h.fail(sent.n);
      await sent.going;
      await cx.settle();
    },
  };
  return h;
}

test('11C1: two messages typed behind a turn, both "no answer", both arrived: their copies leave the box, and a Stop gives each back once', async t => {
  const h = world(t);
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'first one');
  const b = await h.enter(pane, 'second one');
  await h.noAnswer(pane, a);
  await h.noAnswer(pane, b);
  assert.equal(
    v.composer.text(),
    'second one\nfirst one',
    'both back in the box'
  );
  reads(v, cx, u(a.uuid, 'first one'), u(b.uuid, 'second one'));
  drawn(v, cx);
  assert.equal(
    v.composer.text(),
    '',
    'the log shows both waiting: neither copy stays'
  );
  assert.deepEqual(
    red(drawn(v, cx)),
    [],
    'and nothing says "Not sent" of them'
  );
  reads(v, cx, cancelled(a.uuid), cancelled(b.uuid));
  drawn(v, cx);
  await moment(cx);
  assert.equal(
    v.composer.text(),
    'first one\nsecond one',
    'a Stop gave both back: each once'
  );
});

test('11C1: one of two copies arrived: its lines leave the box, the other stays under its name', async t => {
  const h = world(t);
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'first one');
  const b = await h.enter(pane, 'second one');
  await h.noAnswer(pane, a);
  await h.noAnswer(pane, b);
  reads(v, cx, u(b.uuid, 'second one'));
  drawn(v, cx);
  assert.equal(v.composer.text(), 'first one');
  assert.equal(
    v.session.sendsAs({ text: 'first one', images: [], files: [] }),
    a.uuid
  );
  assert.deepEqual(
    keptIn(h.st).map(m => m.uuid),
    [a.uuid]
  );
});

test('11C1: a copy the pane put above a draft: when the log shows the message the copy goes and the draft stays, the cursor in it', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  types(v, cx, 'and then tell me');
  v.composer.input.set_selected_range({ start: 3, end: 3 });
  await h.noAnswer(pane, a);
  assert.equal(v.composer.text(), 'deploy it once\nand then tell me');
  types(v, cx, 'deploy it once\nand then tell me more');
  reads(v, cx, u(a.uuid, 'deploy it once'), started(a.uuid));
  const said = drawn(v, cx);
  assert.equal(
    v.composer.text(),
    'and then tell me more',
    'what he typed is left, the copy is not'
  );
  assert.deepEqual(red(drawn(v, cx)), [], String(said));
});

test('11C1: a copy he typed at is his own words: left as it stands when the message arrives; made as it was again, it is the copy', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  types(v, cx, 'and then tell me');
  await h.noAnswer(pane, a);
  types(v, cx, 'deploy it once, now\nand then tell me');
  types(v, cx, 'deploy it once\nand then tell me more');
  reads(v, cx, u(a.uuid, 'deploy it once'), started(a.uuid));
  drawn(v, cx);
  assert.equal(
    v.composer.text(),
    'deploy it once\nand then tell me more',
    'he rewrote the line: nothing of the box is taken'
  );
});

test('11C1: …and his undo of what he typed at the copy brings the mark back', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  types(v, cx, 'and then tell me');
  await h.noAnswer(pane, a);
  types(v, cx, 'deploy it once, now\nand then tell me');
  types(v, cx, 'deploy it once\nand then tell me');
  reads(v, cx, u(a.uuid, 'deploy it once'), started(a.uuid));
  drawn(v, cx);
  assert.equal(v.composer.text(), 'and then tell me');
});

test('11C1: the mod loaded again while the copy of a message the log shows still stood: the next pane takes it out, and says no line of it', async t => {
  const h = world(t);
  const one = await realPane(BUSY);
  const a = await h.enter(one, 'first one');
  const b = await h.enter(one, 'second one');
  await h.noAnswer(one, a);
  await h.noAnswer(one, b);
  reads(one.v, one.cx, u(b.uuid, 'second one'));
  one.cx.frame(one.v); // (the copy goes a moment after the frame: the mod is saved before that)
  one.v.session.close();
  const { v, cx } = await realPane(BUSY);
  t.after(() => v.session.close());
  reads(v, cx, u(b.uuid, 'second one'));
  drawn(v, cx);
  assert.equal(v.composer.text(), 'first one');
  reads(v, cx, cancelled(b.uuid));
  drawn(v, cx);
  await moment(cx);
  assert.equal(
    v.composer.text(),
    'second one\nfirst one',
    'given back after that: once'
  );
});

test('11C2: the answer is slow, the log shows the message, he types the next one, then "no answer": nothing comes back into the box, nothing is red', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  reads(v, cx, u(a.uuid, 'deploy it once'), started(a.uuid));
  drawn(v, cx);
  types(v, cx, 'and then tell me');
  await h.noAnswer(pane, a);
  assert.equal(await a.going, a.uuid, 'it went: Enter answers its name');
  assert.equal(v.composer.text(), 'and then tell me');
  assert.equal(v.composer.error ?? null, null);
  assert.deepEqual(red(drawn(v, cx)), []);
  // Enter sends his words alone.
  const b = await h.enter(pane, null);
  assert.equal(b.uuid === a.uuid, false);
  assert.equal(h.calls[b.n].cmd.text, 'and then tell me');
});

test('11C3: "ok" got no answer and the box was written over with words that hold "ok" inside a word: given back by the log, it lands', async t => {
  const h = world(t);
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'ok');
  await h.noAnswer(pane, a);
  types(v, cx, 'look at the token count');
  reads(v, cx, u(a.uuid, 'ok'), cancelled(a.uuid));
  drawn(v, cx);
  await moment(cx);
  assert.equal(
    v.composer.text(),
    'ok\nlook at the token count',
    'the words are in the box, not nowhere'
  );
});

test('11C3: …and after the clock kept that draft nothing is kept of "ok": the next pane says no "Back in the box"', async t => {
  const h = world(t);
  const one = await realPane();
  const a = await h.enter(one, 'ok');
  await h.noAnswer(one, a);
  assert.deepEqual(
    keptIn(h.st).map(m => m.uuid),
    [a.uuid]
  );
  types(one.v, one.cx, 'look at the token count');
  one.v.composer.saveDraft();
  await moment(one.cx);
  assert.deepEqual(keptIn(h.st), []);
  one.v.session.close();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  assert.equal(v.composer.text(), 'look at the token count');
  assert.deepEqual(red(drawn(v, cx)), []);
});

test('11C7: a file he attached after the failed send stays when the copy goes', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  await h.noAnswer(pane, a);
  v.composer.reattach({ there: '/w/shot.png' });
  reads(v, cx, u(a.uuid, 'deploy it once'), started(a.uuid));
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), '');
  assert.deepEqual(
    v.composer.files.map(f => f.path),
    ['/w/shot.png']
  );
});

test('11C7: …and the files that went with the message go with its copy', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  v.composer.reattach({ there: '/w/notes.txt' });
  const a = await h.enter(pane, 'read this');
  await h.noAnswer(pane, a);
  assert.deepEqual(
    v.composer.files.map(f => f.path),
    ['/w/notes.txt'],
    'back with its words'
  );
  v.composer.reattach({ there: '/w/shot.png' });
  reads(
    v,
    cx,
    [
      'u',
      {
        type: 'user',
        uuid: a.uuid,
        text: 'read this',
        images: [],
        files: ['/w/notes.txt'],
      },
    ],
    started(a.uuid)
  );
  drawn(v, cx);
  assert.equal(v.composer.text(), '');
  assert.deepEqual(
    v.composer.files.map(f => f.path),
    ['/w/shot.png']
  );
});

test('11R2: a message of a file alone that got no answer, and the file taken off: nothing is kept of it, and no later pane attaches it again', async t => {
  const h = world(t);
  const one = await realPane();
  one.v.composer.reattach({ there: '/w/notes.txt' });
  const a = await h.enter(one, null);
  await h.noAnswer(one, a);
  assert.deepEqual(
    one.v.composer.files.map(f => f.path),
    ['/w/notes.txt']
  );
  assert.deepEqual(
    keptIn(h.st).map(m => m.uuid),
    [a.uuid],
    'kept while the file is attached'
  );
  // He takes the file off (the chip's x) and writes something else.
  one.v.composer.detach(one.v.composer.files[0].id, one.cx);
  assert.deepEqual(keptIn(h.st), [], 'as the file goes');
  types(one.v, one.cx, 'hello');
  one.v.composer.saveDraft();
  await moment(one.cx);
  assert.deepEqual(keptIn(h.st), []);
  one.v.session.close();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  assert.deepEqual(v.composer.files, []);
  assert.deepEqual(red(drawn(v, cx)), []);
});

test('11R2: …and the log shows that it arrived: its file leaves the box, his words and a file put on since stay', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  v.composer.reattach({ there: '/w/notes.txt' });
  const a = await h.enter(pane, null);
  await h.noAnswer(pane, a);
  types(v, cx, 'typed since');
  v.composer.reattach({ there: '/w/shot.png' });
  reads(
    v,
    cx,
    [
      'u',
      {
        type: 'user',
        uuid: a.uuid,
        text: '',
        images: [],
        files: ['/w/notes.txt'],
      },
    ],
    started(a.uuid)
  );
  drawn(v, cx);
  assert.equal(v.composer.text(), 'typed since');
  assert.deepEqual(
    v.composer.files.map(f => f.path),
    ['/w/shot.png']
  );
});

test('11R5: a "!" line that got no answer, the mod loaded again, Enter on it: a line still, never drawn as a message on its way', async t => {
  const h = world(t, ['user', 'bash']);
  const one = await realPane();
  const a = await h.enter(one, '!make test');
  await h.noAnswer(one, a);
  assert.equal(one.v.composer.text(), '!make test');
  one.v.session.close();
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  assert.equal(v.composer.text(), '!make test');
  const b = await h.enter(pane, null);
  assert.equal(h.calls[b.n].cmd.op, 'bash');
  assert.equal(b.uuid, a.uuid, 'the same line');
  assert.deepEqual(v.session.outbox, []);
  assert.deepEqual(
    v.session.waiting().map(m => m.text),
    []
  );
  types(v, cx, 'something else');
  await h.noAnswer(pane, b);
  assert.deepEqual(
    v.session.outbox,
    [],
    'no red bubble beside the "Not run" line'
  );
  assert.equal(
    drawn(v, cx).some(x => /^Not sent/.test(x)),
    false
  );
});

// Every text the file beside the draft was given on the disk, in order (null: removed).
function writes() {
  const disk = globalThis.__disk;
  const seen = [];
  const name = path => String(path).endsWith('/kept/sending-t');
  const { writeText, unlink } = disk;
  disk.writeText = function (path, text, ...more) {
    if (name(path)) seen.push(String(text));
    return writeText.call(this, path, text, ...more);
  };
  disk.unlink = function (path, ...more) {
    if (name(path)) seen.push(null);
    return unlink.call(this, path, ...more);
  };
  return seen;
}

test('11R6: the next pane does not empty the kept file before it writes it again', async t => {
  const h = world(t);
  const one = await realPane();
  const a = await h.enter(one, 'deploy it once');
  await h.noAnswer(one, a);
  await h.st.app.settled();
  one.v.session.close();
  const seen = writes();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  await moment(cx);
  await h.st.app.settled();
  assert.equal(
    v.session.sendsAs({ text: 'deploy it once', images: [], files: [] }),
    a.uuid
  );
  assert.deepEqual(
    seen.filter(text => !text?.includes(a.uuid)),
    [],
    'every state of the file names the message'
  );
});

test('11C8: between "no answer" and the words standing in the box again the file is not written without the message', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  await h.st.app.settled();
  const seen = writes();
  await h.noAnswer(pane, a);
  await moment(cx);
  await h.st.app.settled();
  assert.equal(v.composer.text(), 'deploy it once');
  assert.deepEqual(
    seen.filter(text => !text?.includes(a.uuid)),
    []
  );
});

test('11B2: the next pane knows a message by the kept file, and the log it opens on gave it back: no "Not sent" row above a box that holds its words', async t => {
  const h = world(t);
  const one = await realPane(BUSY);
  const a = await h.enter(one, 'ship it');
  await h.noAnswer(one, a);
  one.v.session.close();
  const { v, cx } = await realPane(BUSY);
  t.after(() => v.session.close());
  assert.equal(v.composer.text(), 'ship it');
  // (Read as the past: what it gave back is given to no box again, transport.js `run`.)
  const s = v.session.state;
  for (const [k, d] of [u(a.uuid, 'ship it'), cancelled(a.uuid)])
    apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  s.returned = [];
  v.session.settle();
  v.changed(cx);
  drawn(v, cx);
  assert.equal(
    s.byId.has(`user:${a.uuid}`),
    false,
    'the row went: the box says the words'
  );
  assert.equal(v.composer.text(), 'ship it');
  assert.equal(
    v.session.sendsAs({ text: 'ship it', images: [], files: [] }) === a.uuid,
    false,
    'and they go under a new name'
  );
});

test('11R3: two panes of one conversation, each with a message on its way: the file holds both, and one answer takes out its own alone', async t => {
  const h = world(t);
  const one = await realPane();
  const two = await realPane();
  t.after(() => one.v.session.close());
  t.after(() => two.v.session.close());
  const a = await h.enter(one, 'from A');
  const b = await h.enter(two, 'from B');
  assert.deepEqual(
    keptIn(h.st)
      .map(m => m.text)
      .sort(),
    ['from A', 'from B']
  );
  h.ok(a.n);
  await a.going;
  await moment(one.cx);
  assert.deepEqual(
    keptIn(h.st).map(m => m.uuid),
    [b.uuid],
    'B is still out'
  );
});

test('11R3: a second pane opened while the first has a message on its way does not take it into its box', async t => {
  const h = world(t);
  const one = await realPane();
  t.after(() => one.v.session.close());
  const a = await h.enter(one, 'from A');
  const two = await realPane();
  t.after(() => two.v.session.close());
  await moment(two.cx);
  assert.equal(two.v.composer.text(), '');
  assert.equal(two.v.error ?? null, null);
  assert.deepEqual(
    keptIn(h.st).map(m => m.uuid),
    [a.uuid],
    'kept for the pane that has it'
  );
});

test('11R3: a pane that closed with a message on its way: another pane of the conversation keeps it in the file, and the pane after takes it', async t => {
  const h = world(t);
  const one = await realPane();
  const two = await realPane();
  t.after(() => two.v.session.close());
  const a = await h.enter(one, 'from A');
  one.v.session.close();
  const b = await h.enter(two, 'from B');
  h.ok(b.n);
  await b.going;
  await moment(two.cx);
  assert.deepEqual(
    keptIn(h.st).map(m => m.uuid),
    [a.uuid]
  );
  const { v } = await realPane();
  t.after(() => v.session.close());
  assert.equal(v.composer.text(), 'from A');
  assert.equal(
    v.session.sendsAs({ text: 'from A', images: [], files: [] }),
    a.uuid
  );
});
