// tools/test.sh node test/tests22-box.test.mjs
// Pass 11's tests lens in the box (11T2, 11T10, 11T11, and the lows of 11T12 and 11T13
// that are the composer's): what could be taken out of mod/composer.js and
// mod/boxmarks.js with everything green. Each state is made as he makes it (typed
// words, Enter, "no answer", the log's lines, a pane that closes) and read where he
// reads it (the box's text, the frame, what Enter then sends, the file beside the draft).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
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
const { apply, reset } = await import('../mod/store.js');
const { tokenOf } = await import('../mod/input.js');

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
// A key he pressed that the field has not said yet: the kit holds the new text and says
// "change" a moment later (the stand-in field says nothing by itself: stubs/focus.mjs).
// What asks the box in between must read his change first (composer.js `placed`).
const keyed = (v, text, at = text.length) => {
  v.composer.input.text = text;
  v.composer.input.set_selected_range({ start: at, end: at });
};
// …and now the field says it.
const reported = v => v.composer.input.say('change', {});
// What a pane before this one left: the draft, and the file beside it.
const left = (h, draft, sending) => {
  h.st.set('draft:t', draft);
  h.st.set('sending:t', JSON.stringify(sending));
};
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

test('11T2: two copies, the second above the first, a character typed inside the lower one, then the log shows the lower one arrived: his changed line stays', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'first one');
  const b = await h.enter(pane, 'second one');
  await h.noAnswer(pane, a);
  await h.noAnswer(pane, b);
  assert.equal(v.composer.text(), 'second one\nfirst one', 'the later one above');
  types(v, cx, 'second one\nfirst Xone');
  reads(v, cx, u(a.uuid, 'first one'), started(a.uuid));
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'second one\nfirst Xone', 'his words now: nothing is cut');
  // The upper one arrives too: its copy goes, his line stays.
  reads(v, cx, u(b.uuid, 'second one'), started(b.uuid));
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'first Xone');
  const c = await h.enter(pane, null);
  assert.equal(h.calls[c.n].cmd.text, 'first Xone');
  assert.equal([a.uuid, b.uuid].includes(c.uuid), false, 'a message of its own');
});

// -- a key the field has not said yet (11T13: `placed()` before anyone asks) --------------

test('11T13: a line typed above a copy that the field has not said yet, and the ledger writes its file: the file says where the copy stands in the box now', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const b = await h.enter(pane, 'an earlier one');
  const a = await h.enter(pane, 'deploy it once');
  await h.noAnswer(pane, a);
  assert.equal(v.composer.text(), 'deploy it once');
  keyed(v, 'x\ndeploy it once');
  // The earlier one's answer comes in: the ledger changed, the file is written.
  h.ok(b.n);
  await b.going;
  await moment(cx);
  assert.deepEqual(keptIn(h.st).map(m => [m.uuid, m.at, m.end]), [[a.uuid, 2, 16]]);
  reported(v);
  assert.equal(v.composer.copyOf(a.uuid)?.at, 2);
});

test('11T13: a key inside a copy that the field has not said yet is his: the text before it is remembered, and his undo makes it the copy again', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const b = await h.enter(pane, 'an earlier one');
  const a = await h.enter(pane, 'deploy it once');
  await h.noAnswer(pane, a);
  types(v, cx, 'deploy it once\nmy draft');
  keyed(v, 'deploy it once!\nmy draft', 15);
  // (What asks the box before the field speaks: the earlier one's answer writes the file.)
  h.ok(b.n);
  await b.going;
  await moment(cx);
  assert.deepEqual(keptIn(h.st).map(m => [m.uuid, m.at ?? null]), [[a.uuid, null]], 'no copy now: his words hold the message\'s no more');
  reported(v);
  // His undo: the very text.
  types(v, cx, 'deploy it once\nmy draft');
  assert.equal(v.composer.copyOf(a.uuid)?.end, 14);
  reads(v, cx, u(a.uuid, 'deploy it once'), started(a.uuid));
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'my draft', 'the copy of a message that arrived goes');
});

test('11T13: he wrote the box over, the field has not said so yet, and the log shows the message and gives it back in one read: its words land above his, once', async t => {
  const h = world(t);
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  await h.noAnswer(pane, a);
  assert.equal(v.composer.text(), 'deploy it once');
  drawn(v, cx);
  keyed(v, 'something else');
  reads(v, cx, u(a.uuid, 'deploy it once'), cancelled(a.uuid));
  await moment(cx);
  reported(v);
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'deploy it once\nsomething else', 'the box had it no more: given back, it is in no other place');
});

test('11T13: ⌘V on a Mac right behind letters the field has not said yet: the paste lands where the key found the cursor', async t => {
  const h = world(t);
  const base = globalThis.__exec;
  const runs = [];
  globalThis.__window = { platform: 'macos', active: true };
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-tests22-box-`);
  globalThis.__exec = (cmd, args, options) =>
    cmd === 'osascript' ? new Promise(resolve => runs.push(resolve)) : base(cmd, args, options);
  t.after(() => {
    rmSync(globalThis.__appHome, { recursive: true, force: true });
    globalThis.__appHome = undefined;
    globalThis.__window = undefined;
    globalThis.__exec = base;
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  types(v, cx, 'hello world');
  keyed(v, 'hello big world', 9); // " big" typed at "hello|", the cursor behind it
  const pasting = c.paste(cx, 'PASTED');
  reported(v);
  for (let i = 0; i < 2000 && !runs.length; i += 1) await flush();
  assert.equal(runs.length, 1, 'the clipboard script was asked');
  runs[0]({ code: 0, stdout: '', stderr: '' });
  await pasting;
  assert.equal(c.text(), 'hello bigPASTED world');
  assert.equal(h.calls.length, 0);
});

// -- 11T11 ---------------------------------------------------------------------------------

test('11T11: he typed at a copy, the clock kept that draft, and his undo brings the copy back: the box has the message again, by name', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  await h.noAnswer(pane, a);
  types(v, cx, 'deploy it once\nmy draft');
  types(v, cx, 'deploy it once!\nmy draft');
  v.composer.saveDraft();
  await moment(cx);
  assert.deepEqual(keptIn(h.st), [], 'his words: nothing is kept of the message');
  types(v, cx, 'deploy it once\nmy draft');
  v.composer.saveDraft();
  await moment(cx);
  assert.deepEqual(keptIn(h.st).map(m => [m.uuid, m.at, m.end]), [[a.uuid, 0, 14]], 'kept for the next pane under its name');
  reads(v, cx, u(a.uuid, 'deploy it once'), started(a.uuid));
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'my draft', 'and its copy goes when it arrived');
});

// A message on its way when its pane closed, and the pane after it.
async function closedOver(t, h, text, busy = false) {
  const one = await realPane(busy ? BUSY : {});
  const a = await h.enter(one, text);
  await h.st.app.settled();
  one.v.session.close();
  const pane = await realPane(busy ? BUSY : {});
  t.after(() => pane.v.session.close());
  assert.equal(pane.v.composer.text(), text);
  assert.match(String(pane.v.error), /^Back in the box: the pane closed while this was being sent/);
  return { ...pane, a };
}

test('11T11: "Back in the box: the pane closed…" goes once the log shows the message, though he has written on at its words', async t => {
  const h = world(t);
  const { v, cx, a } = await closedOver(t, h, 'deploy it once');
  types(v, cx, 'deploy it once, and more');
  assert.match(String(v.error), /^Back in the box/, 'its words are still to be seen');
  reads(v, cx, u(a.uuid, 'deploy it once'), started(a.uuid));
  assert.equal(v.error ?? null, null, 'it arrived: nothing to look for above');
  assert.equal(v.composer.text(), 'deploy it once, and more');
  assert.deepEqual(red(drawn(v, cx)), []);
});

test('11T11: …and once the log gives it back: the words stand in the box once, with no line that it may have arrived', async t => {
  const h = world(t);
  const { v, cx, a } = await closedOver(t, h, 'deploy it once', true);
  reads(v, cx, u(a.uuid, 'deploy it once'), cancelled(a.uuid));
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'deploy it once');
  assert.equal(v.error ?? null, null);
  assert.deepEqual(red(drawn(v, cx)), []);
});

test('11T11: a send failed while its message was adrift, and the new log shows it: the line that said where it is goes', async t => {
  const h = world(t);
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  reads(v, cx, u(a.uuid, 'deploy it once'));
  drawn(v, cx);
  // The log starts over under the pane (transport.js `run`): what waited is cut loose.
  const given = v.session.cutLoose();
  reset(v.session.state);
  v.session.state.returned = given;
  v.changed(cx);
  await h.noAnswer(pane, a);
  assert.match(drawn(v, cx).join('\n'), /The pane's helper was started again while this was being sent/);
  // The new log's history has the message: it arrived.
  reads(v, cx, u(a.uuid, 'deploy it once'), started(a.uuid));
  v.session.ashore(true);
  v.changed(cx);
  await moment(cx);
  assert.equal(v.session.sent.get(a.uuid).log, 'shown');
  assert.doesNotMatch(drawn(v, cx).join('\n'), /helper was started again/);
  assert.equal(v.error ?? null, null);
  assert.equal(v.composer.text(), '');
});

// -- 11T10 ---------------------------------------------------------------------------------

test('11T10: a copy he typed at and made whole again, with a line break behind it: the box is the message\'s words alone, and the copy goes when it arrived', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  await h.noAnswer(pane, a);
  types(v, cx, 'deploy it once!');
  types(v, cx, 'deploy it once\n');
  assert.equal(v.composer.copyOf(a.uuid), null, 'no mark: he typed at it');
  assert.equal(v.composer.alone(v.session.sent.get(a.uuid)), true);
  reads(v, cx, u(a.uuid, 'deploy it once'), started(a.uuid));
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), '');
});

test('11T10: a copy that stands in the box as a paste\'s token, kept without a mark: the box has the message by the words the token stands for', async t => {
  const h = world(t);
  // (Words that begin as a shell line come back folded: composer.js `asMessage`.)
  const words = ['!grep -rn "x" .', ...Array.from({ length: 14 }, (_, i) => `line ${i}`)].join('\n');
  const token = tokenOf(1, words);
  left(h, token, [{ text: words, uuid: 'u-1', files: [], drafted: true }]);
  h.st.set('pastes:t', JSON.stringify([[1, words]]));
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  assert.equal(v.composer.text(), token);
  drawn(v, cx);
  types(v, cx, `${token}\n`);
  v.composer.saveDraft();
  await moment(cx);
  assert.deepEqual(keptIn(h.st).map(m => m.uuid), ['u-1'], 'still the message: kept by its name');
  assert.equal(v.session.sent.get('u-1').box, true);
  reads(v, cx, u('u-1', words), started('u-1'));
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), '', 'it arrived: the copy goes');
});

// -- what a pane before left (11T12) -------------------------------------------------------

test('11T12: a kept mark whose lines the kept draft no longer has as lines of their own is no mark: nothing is said, nothing is cut', async t => {
  const h = world(t);
  // (The two files are written at different moments: the draft has "more" already.)
  left(h, 'deploy it once more', [{ text: 'deploy it once', uuid: 'u-1', files: [], drafted: true, at: 0, end: 14 }]);
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  assert.equal(v.composer.copyOf('u-1'), null);
  assert.equal(v.error ?? null, null);
  await moment(cx);
  assert.deepEqual(keptIn(h.st), []);
  reads(v, cx, u('u-1', 'deploy it once'), started('u-1'));
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'deploy it once more');
});

test('11T12: a kept name whose words the kept draft holds only inside other words is over: no line, nothing kept', async t => {
  const h = world(t);
  left(h, 'look at the token count', [{ text: 'ok', uuid: 'u-1', files: [], drafted: true }]);
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  assert.equal(v.error ?? null, null);
  assert.equal(v.session.sent.has('u-1'), false);
  await moment(cx);
  assert.deepEqual(keptIn(h.st), []);
  assert.deepEqual(red(drawn(v, cx)), []);
});

test('11T12: two kept names of the same words and one copy in the draft: the copy is the one\'s that has the mark, and Enter sends as that one', async t => {
  const h = world(t);
  left(h, 'same words', [
    { text: 'same words', uuid: 'u-1', files: [], drafted: true, at: 0, end: 10 },
    { text: 'same words', uuid: 'u-2', files: [], drafted: true },
  ]);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  assert.equal(v.session.sent.has('u-2'), false, 'the lines of a copy are that message\'s alone');
  await moment(cx);
  assert.deepEqual(keptIn(h.st).map(m => m.uuid), ['u-1']);
  const sent = await h.enter(pane, null);
  assert.equal(sent.uuid, 'u-1');
});

test('11T12: one message whose send had failed and one the pane closed over: "Back in the box: the pane closed…", not "Still in the box"', async t => {
  const h = world(t);
  left(h, 'first one', [
    { text: 'first one', uuid: 'u-1', files: [], drafted: true, at: 0, end: 9 },
    { text: 'second one', uuid: 'u-2', files: [] },
  ]);
  const { v } = await realPane();
  t.after(() => v.session.close());
  assert.equal(v.composer.text(), 'second one\nfirst one');
  assert.match(String(v.error), /^Back in the box: the pane closed while this was being sent/);
});

test('11T12: the kept file is written once at a start, with every message the pane before left: never with one of two', async t => {
  const h = world(t);
  left(h, 'first one\nsecond one', [
    { text: 'first one', uuid: 'u-1', files: [], drafted: true, at: 0, end: 9 },
    { text: 'second one', uuid: 'u-2', files: [], drafted: true, at: 10, end: 20 },
  ]);
  await h.st.app.settled();
  // Every text the file is given on the disk (null: removed).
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
  t.after(() => Object.assign(disk, { writeText, unlink }));
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  await moment(cx);
  await h.st.app.settled();
  assert.deepEqual([...v.session.sent.keys()], ['u-1', 'u-2']);
  assert.deepEqual(seen.filter(text => !(text?.includes('u-1') && text.includes('u-2'))), [], 'every state of the file names both');
  assert.deepEqual(keptIn(h.st).map(m => m.uuid), ['u-1', 'u-2']);
});

test('11T12: a file two kept messages name is attached once; a file whose name on Claude\'s machine only ends as the chip\'s is shown by its own', async t => {
  const h = world(t);
  left(h, '', [
    { text: '', uuid: 'u-1', files: [{ path: '/w/notes.txt', there: '/far/notes.txt' }] },
    { text: '', uuid: 'u-2', files: [{ path: '/w/notes.txt', there: '/far/notes.txt' }] },
  ]);
  const { v } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  assert.deepEqual(c.files.map(f => f.path), ['/w/notes.txt']);
  // (An upload is "…-<its name>": transport.js `upload`. "xnotes.txt" is another file.)
  c.reattach({ there: '/home/x/.ssh/xnotes.txt', path: '/w/notes2.txt' });
  c.reattach({ there: '/home/x/.ssh/secret-notes3.txt', path: '/w/notes3.txt' });
  c.reattach({ there: '/home/x/.ssh/id_notes4.txt', path: '/w/notes4.txt' });
  assert.deepEqual(
    c.files.slice(1).map(f => [f.name, f.path]),
    [
      ['xnotes.txt', '/home/x/.ssh/xnotes.txt'],
      ['notes3.txt', '/w/notes3.txt'],
      ['id_notes4.txt', '/home/x/.ssh/id_notes4.txt'],
    ]
  );
});

// -- the lines of what the log gave back (11T12: c70, c71, c72) ----------------------------

// A message of this pane that waited behind a turn, given back as transport.js `ashore`
// gives it back (`anew`), with what else the store says of it.
async function givenBack(t, h, more) {
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  h.ok(a.n);
  await a.going;
  reads(v, cx, u(a.uuid, 'deploy it once'));
  v.session.state.returned.push({ uuid: a.uuid, text: 'deploy it once', images: [], files: [], anew: true, ...more });
  v.changed(cx);
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'deploy it once');
  return pane;
}

test('11T12: "the pane\'s helper was started again" is said of a plain give-back, and goes with the words', async t => {
  const h = world(t);
  const { v, cx } = await givenBack(t, h, {});
  assert.equal(v.error, "Back in the box: the pane's helper was started again before Claude Code took this.");
  types(v, cx, 'deploy it once\nand a line of my own');
  v.errorPassed(cx);
  assert.match(String(v.error), /helper was started again/);
  types(v, cx, 'a line of my own');
  v.errorPassed(cx);
  assert.equal(v.error ?? null, null);
});

test('11T12: …not beside "it may have run already", and not of one Claude Code refused', async t => {
  const h = world(t);
  const ran = await givenBack(t, h, { maybeRan: true });
  assert.equal(
    ran.v.error,
    "Back in the box: the pane's helper was started again, and what it read back cannot say whether Claude Code took this. Look above before sending it again."
  );
  ran.v.session.close();
  const refused = await givenBack(t, h, { reason: 'refused' });
  assert.equal(
    refused.v.error,
    'Not sent: Claude Code refused this message, and will not run it in this conversation. It is back in the box.'
  );
});

// -- the "!" line across a reload, as one chain (11T13: 11R5) -------------------------------

test('11T13: a "!" line that got no answer is kept as a line, found as a line by the pane after, kept so again, and found so by the third', async t => {
  const h = world(t, ['user', 'bash']);
  const one = await realPane();
  const a = await h.enter(one, '!make test');
  await h.noAnswer(one, a);
  assert.equal(one.v.composer.text(), '!make test');
  await moment(one.cx);
  assert.deepEqual(keptIn(h.st).map(m => [m.uuid, m.line]), [[a.uuid, true]], 'the file says it is a line');
  one.v.session.close();
  const two = await realPane();
  assert.equal(two.v.session.sent.get(a.uuid).line, true, 'known as a line before any Enter');
  await moment(two.cx);
  assert.deepEqual(keptIn(h.st).map(m => [m.uuid, m.line]), [[a.uuid, true]]);
  two.v.session.close();
  const three = await realPane(BUSY);
  t.after(() => three.v.session.close());
  assert.equal(three.v.session.sent.get(a.uuid).line, true);
  assert.equal(three.v.composer.text(), '!make test');
});

test('11T13: …and one kept by a build that did not say so is a line from the Enter that runs it: never drawn as a message on its way', async t => {
  const h = world(t, ['user', 'bash']);
  left(h, '!make test', [{ text: '!make test', uuid: 'u-old', files: [], drafted: true }]);
  const pane = await realPane(BUSY);
  const { v } = pane;
  t.after(() => v.session.close());
  const b = await h.enter(pane, null);
  assert.equal(h.calls[b.n].cmd.op, 'bash');
  assert.equal(b.uuid, 'u-old', 'the same line');
  assert.deepEqual(v.session.outbox, []);
  assert.deepEqual(v.session.waiting().map(m => m.text), []);
});

// -- 11T12: ↑ ------------------------------------------------------------------------------

test('11T12: a message that waits behind a turn, shown by the log before its send got no answer: it went, and ↑ in the empty box brings it back', async t => {
  const h = world(t);
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  v.composer.prompts = []; // (the folder's earlier prompts: read, and none)
  const a = await h.enter(pane, 'deploy it once');
  // (It waits: the log has it in the queue, and no row of the conversation yet.)
  reads(v, cx, u(a.uuid, 'deploy it once'));
  await h.noAnswer(pane, a);
  assert.equal(v.composer.text(), '', 'it arrived: nothing comes back');
  assert.equal(await a.going, a.uuid, 'and Enter answers its name');
  v.composer.walkHistory(1, cx);
  assert.equal(v.composer.text(), 'deploy it once');
});
