// tools/test.sh node test/main11-box.test.mjs
// Pass 11, the main session's small fixes in the box: a send that fails while its
// message is adrift (the log started over under it: adrift21's open note), and a kept
// entry that names another file on Claude's machine than its chip shows (11S5).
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
const { apply, reset } = await import('../mod/store.js');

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
const red = said =>
  said.filter(x => /^Not sent|^Not run|^Back in the box/.test(x));
const started = uuid => ['c', lifecycle(uuid, 'started')];
// Lines the log holds by the time a frame is drawn: read, and nobody told yet but the
// ledger (the frame itself asks what arrived: composer.js `takeReturned(cx, true)`).
const shows = (v, ...lines) => {
  const s = v.session.state;
  for (const [k, d] of lines) apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.session.settle();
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

test('a send fails while its message is adrift: no "Not sent", a line that says where it is, and the words land once when the log does not show it', async t => {
  const h = world(t);
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  reads(v, cx, u(a.uuid, 'deploy it once'));
  drawn(v, cx);
  // The log starts over under the pane: what waited is cut loose, and the new log
  // has nothing yet (transport.js `run`).
  const given = v.session.cutLoose();
  reset(v.session.state);
  v.session.state.returned = given;
  v.changed(cx);
  assert.equal(v.session.sent.get(a.uuid).log, 'adrift');
  await h.noAnswer(pane, a);
  assert.equal(v.composer.text(), '', 'not put back by the failed send: the ledger has it');
  assert.equal(v.composer.error ?? null, null);
  assert.equal(v.composer.failed ?? null, null);
  assert.match(drawn(v, cx).join('\n'), /The pane's helper was started again while this was being sent/);
  assert.deepEqual(red(drawn(v, cx)), []);
  // The new log is read back and does not show it: back to the box, once.
  v.session.ashore(true);
  v.session.settle();
  v.changed(cx);
  await moment(cx);
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'deploy it once');
  assert.doesNotMatch(drawn(v, cx).join('\n'), /while this was being sent/);
});

test('11S5: a kept entry whose file on Claude\'s machine has another name than its chip is shown by that name', async t => {
  const h = world(t);
  const { v } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  // As the pane itself keeps them: the same name, or the upload's own for it.
  c.reattach({ there: '/far/shot.png', path: '/w/shot.png' });
  c.reattach({ there: '/state/uploads/3f9a1c2e-my-notes.txt', path: '/w/my notes.txt' });
  // Planted: the chip would say "notes.txt", and Enter names a key to Claude Code.
  c.reattach({ there: '/home/x/.ssh/id_rsa', path: '/w/notes.txt' });
  assert.deepEqual(
    c.files.map(f => [f.name, f.path]),
    [
      ['shot.png', '/w/shot.png'],
      ['my notes.txt', '/w/my notes.txt'],
      ['id_rsa', '/home/x/.ssh/id_rsa'],
    ]
  );
  assert.equal(await c.files[2].there, '/home/x/.ssh/id_rsa');
  assert.equal(h.calls.length, 0);
});

// 12T6 (o55), found writing it (12T9): `reattach` asked whether the name on Claude's
// machine ends in "-" and the last 100 characters of the file's own. Behind a "-"
// stands the whole name or nothing, so a name of more than 100 characters never
// matched as the upload's own: the chip took the upload's name.
test("12T6: a kept file whose name has more than 100 characters, under the name its upload gave it: the chip says the file's own name", async t => {
  const h = world(t);
  const { v } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  const name = `${'meeting_notes_'.repeat(7)}_final_copy.txt`;
  assert.equal(name.length, 113);
  // As transport.js `upload` names it there (composer.js `attach`).
  const far = `1732230000000-7-${name}`.replace(/[^A-Za-z0-9._-]+/g, '-').slice(-120);
  assert.ok(far.endsWith(`-${name}`), 'the upload kept the whole name');
  c.reattach({ there: `/state/uploads/${far}`, path: `/w/${name}` });
  assert.deepEqual(
    c.files.map(f => [f.name, f.path]),
    [[name, `/w/${name}`]]
  );
  assert.equal(await c.files[0].there, `/state/uploads/${far}`);
  assert.equal(h.calls.length, 0);
});

test("…and one whose name is longer than the upload keeps (120 characters, of those a path takes): the chip says the file's own name", async t => {
  world(t);
  const { v } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  const name = `${'quarterly report '.repeat(8)}final.txt`;
  assert.equal(name.length, 145);
  const far = `1732230000000-7-${name}`.replace(/[^A-Za-z0-9._-]+/g, '-').slice(-120);
  c.reattach({ there: `/state/uploads/${far}`, path: `/w/${name}` });
  assert.deepEqual(c.files.map(f => f.name), [name]);
  // Not a file of another name that only ends alike.
  c.reattach({ there: '/home/x/.ssh/final.txt', path: `/w/also ${name}` });
  assert.deepEqual(c.files.map(f => f.name), [name, 'final.txt']);
});

test('11T6: two sends got no answer, and the log shows the first within a frame: its copy goes and the red line, which is the second\'s, stays; then it goes with its own', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'first one');
  const b = await h.enter(pane, 'second one');
  await h.noAnswer(pane, a);
  await h.noAnswer(pane, b);
  assert.equal(v.composer.text(), 'second one\nfirst one');
  assert.deepEqual(red(drawn(v, cx)), ['Not sent: no answer (sending)']);
  assert.equal(v.composer.failed.uuid, b.uuid, 'the line is about the second');
  shows(v, u(a.uuid, 'first one'), started(a.uuid));
  drawn(v, cx);
  assert.equal(v.composer.text(), 'second one', 'the first arrived: its copy is gone');
  assert.deepEqual(red(drawn(v, cx)), ['Not sent: no answer (sending)'], 'the second did not: its line stands');
  shows(v, u(b.uuid, 'second one'), started(b.uuid));
  drawn(v, cx);
  assert.equal(v.composer.text(), '');
  assert.deepEqual(red(drawn(v, cx)), []);
  assert.equal(v.composer.error ?? null, null);
});

test('11T6: …and read outside a frame, the same: the first\'s copy goes, the second\'s line stays until its own message shows', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'first one');
  const b = await h.enter(pane, 'second one');
  await h.noAnswer(pane, a);
  await h.noAnswer(pane, b);
  shows(v, u(a.uuid, 'first one'), started(a.uuid));
  v.changed(cx);
  assert.equal(v.composer.text(), 'second one');
  assert.equal(v.composer.error, 'Not sent: no answer (sending)');
  shows(v, u(b.uuid, 'second one'), started(b.uuid));
  v.changed(cx);
  assert.equal(v.composer.text(), '');
  assert.equal(v.composer.error ?? null, null);
});

test('11T6: a frame finds the red line\'s message arrived, and its copy is no copy any more by a change the field has not said yet: the line goes a moment after the frame, his words stay', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  await h.noAnswer(pane, a);
  assert.deepEqual(red(drawn(v, cx)), ['Not sent: no answer (sending)']);
  // He pasted over it: words that hold the message's own on a line of theirs. The kit
  // holds the new text and says "change" a moment later: until then no change of the
  // box has taken the red line off, and the box still has the message (by its words).
  v.composer.input.text = 'deploy it once, I said\ndeploy it once';
  shows(v, u(a.uuid, 'deploy it once'), started(a.uuid));
  const within = texts(cx.frame(v));
  assert.deepEqual(red(within), ['Not sent: no answer (sending)']);
  assert.equal(v.composer.copyOf(a.uuid), null);
  cx.elapse(0);
  assert.deepEqual(red(drawn(v, cx)), [], 'it arrived: "Not sent" is not true of it');
  assert.equal(v.composer.text(), 'deploy it once, I said\ndeploy it once', 'his words: nothing is cut');
});

test('a send got no answer, and a Stop gives another message back above it: the red line, which is not about that one, stays', async t => {
  const h = world(t);
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  // One waits behind the turn, taken by the daemon; the next gets no answer.
  const a = await h.enter(pane, 'waits behind the turn');
  h.ok(a.n);
  await a.going;
  reads(v, cx, u(a.uuid, 'waits behind the turn'));
  const b = await h.enter(pane, 'never answered');
  await h.noAnswer(pane, b);
  assert.equal(v.composer.text(), 'never answered');
  assert.deepEqual(red(drawn(v, cx)), ['Not sent: no answer (sending)']);
  // A Stop: the one that waited comes back, above.
  reads(v, cx, ['c', lifecycle(a.uuid, 'cancelled')]);
  await moment(cx);
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'waits behind the turn\nnever answered');
  assert.deepEqual(red(drawn(v, cx)), ['Not sent: no answer (sending)'], 'the second was not sent: still said');
  assert.equal(v.composer.failed.uuid, b.uuid);
});
