// tools/test.sh node test/marks21-box.test.mjs
// Pass 11's thermo items in the box, as a person meets them (11H3, 11H4): one rule for
// "did his change touch these lines" (a mark holds while its lines still stand whole),
// and "these words stand in the box" asked in one place. Each state is made as he makes
// it (typed words, Enter, "no answer", the log's lines) and read where he reads it.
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

test('11H3: a line typed under a copy that arrived: the copy goes, his line stays with the cursor in it, and Enter sends his line alone', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  await h.noAnswer(pane, a);
  assert.equal(v.composer.text(), 'deploy it once');
  types(v, cx, 'deploy it once\n');
  types(v, cx, 'deploy it once\nand then tell me');
  v.composer.input.set_selected_range({ start: 22, end: 22 }); // …and the|n tell me
  reads(v, cx, u(a.uuid, 'deploy it once'), started(a.uuid));
  drawn(v, cx);
  assert.equal(v.composer.text(), 'and then tell me', 'the copy is no words of his');
  assert.deepEqual(v.composer.input.selected_range(), { start: 7, end: 7 });
  assert.deepEqual(red(drawn(v, cx)), []);
  const b = await h.enter(pane, null);
  assert.equal(h.calls[b.n].cmd.text, 'and then tell me', 'the message is not said a second time');
  assert.equal(b.uuid === a.uuid, false);
});

test('11H3: a line typed above a copy leaves it the copy too; a character changed inside its line makes it his', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  await h.noAnswer(pane, a);
  types(v, cx, 'first this\ndeploy it once');
  v.composer.saveDraft();
  await moment(cx);
  assert.deepEqual(keptIn(h.st).map(m => [m.uuid, m.at, m.end]), [[a.uuid, 11, 25]]);
  types(v, cx, 'first this\ndeploy it twice');
  v.composer.saveDraft();
  await moment(cx);
  assert.deepEqual(keptIn(h.st), [], 'his words: nothing of the message is in the box');
  reads(v, cx, u(a.uuid, 'deploy it once'), started(a.uuid));
  drawn(v, cx);
  assert.equal(v.composer.text(), 'first this\ndeploy it twice');
});

test('11H3: Enter\'s own line break at the end of a lone copy takes no mark: the same message goes, under the name it had', async t => {
  const h = world(t);
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'deploy it once');
  await h.noAnswer(pane, a);
  // The kit writes the line break and says the change, then the submit.
  types(v, cx, 'deploy it once\n');
  assert.equal(v.composer.marks.were, null, 'nothing to bring back: no mark went');
  assert.equal(v.composer.copyOf(a.uuid)?.end, 14);
  v.composer.input.say('submit', {});
  await h.asked(2);
  assert.equal(h.calls[1].cmd.uuid, a.uuid);
  assert.equal(h.calls[1].cmd.text, 'deploy it once');
});

test('11H3: a line typed under what the log gave back: the next message it gives back still goes below those, above his line', async t => {
  const h = world(t);
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'first one');
  const b = await h.enter(pane, 'second one');
  h.ok(a.n);
  h.ok(b.n);
  await a.going;
  await b.going;
  reads(v, cx, u(a.uuid, 'first one'), u(b.uuid, 'second one'), cancelled(a.uuid));
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'first one');
  types(v, cx, 'first one\nand my own line');
  assert.equal(v.composer.cameEnd, 9, 'what came back stands as it came');
  reads(v, cx, cancelled(b.uuid));
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'first one\nsecond one\nand my own line');
  assert.deepEqual(v.composer.input.selected_range(), { start: 36, end: 36 }, 'the cursor in his line');
  // Written on at the end of what came back: his words, and the next goes above them.
  types(v, cx, 'first one\nsecond one, no\nand my own line');
  assert.equal(v.composer.cameEnd, 9);
  types(v, cx, 'first one!\nsecond one, no\nand my own line');
  assert.equal(v.composer.cameEnd, 0);
});
