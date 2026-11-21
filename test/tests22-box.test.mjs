// tools/test.sh node test/tests22-box.test.mjs
// Pass 11's tests lens in the box (11T2, 11T10, 11T11, and the lows of 11T12 and 11T13
// that are the composer's): what could be taken out of mod/composer.js and
// mod/boxmarks.js with everything green. Each state is made as he makes it (typed
// words, Enter, "no answer", the log's lines, a pane that closes) and read where he
// reads it (the box's text, the frame, what Enter then sends, the file beside the draft).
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
