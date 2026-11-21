// tools/test.sh node test/box23-stays.test.mjs
// 12P2: a message that came back with "Not sent" and arrived all the same, whose copy
// he has typed at and made whole again, with words of his own beside it: the copy has no
// mark and is not all of the box, so it stays, and the message stays in the session's
// list of those to settle for as long as the box holds those words. Every frame and
// every read of the log asked again whether it goes (composer.js `settleUnsent`), and
// each asking wrote the whole box out with every paste. Asked once for a box now, and
// again when the box changed.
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
// Lines arrive in the pane's log, in one read (none: a read that brought nothing new
// for the box).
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

// A pane whose send of "deploy it once" got no answer, the copy typed at and made whole
// again under a line of his own, and then the log shows that the message arrived.
async function arrivedUnmarked(t) {
  const st = storage();
  t.after(() => st.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const calls = [];
  farSide({
    ops: { user: cmd => new Promise(resolve => calls.push({ cmd, resolve })) },
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  types(v, cx, 'deploy it once');
  const going = v.composer.submit(cx, { person: true });
  await cx.settle();
  for (let i = 0; i < 80 && !calls.length; i += 1) await flush();
  const { uuid } = calls[0].cmd;
  calls[0].resolve({ ok: false, error: 'no answer (sending)' });
  await going;
  await cx.settle();
  assert.equal(v.composer.text(), 'deploy it once');
  types(v, cx, 'deploy it once!');
  types(v, cx, 'and first\ndeploy it once');
  reads(v, cx, u(uuid, 'deploy it once'), started(uuid));
  drawn(v, cx);
  await moment(cx);
  assert.equal(
    v.composer.text(),
    'and first\ndeploy it once',
    'his words now: nothing is cut'
  );
  // How often the box is written out (`said`), and the field asked for its text.
  const c = v.composer;
  const count = { said: 0, text: 0 };
  const said = c.said.bind(c);
  c.said = () => ((count.said += 1), said());
  const value = c.input.value.bind(c.input);
  c.input.value = () => ((count.text += 1), value());
  return { v, cx, c, calls, count };
}

test('12P2: fifty frames and fifty reads of the log over a copy that stays: the box is not written out for any of them', async t => {
  const { v, cx, count } = await arrivedUnmarked(t);
  for (let i = 0; i < 50; i += 1) v.composer.takeReturned(cx, true);
  assert.equal(count.said, 0, `frames wrote the box out ${count.said} times`);
  assert.equal(
    count.text <= 50,
    true,
    `frames asked the field for its text ${count.text} times`
  );
  count.said = 0;
  count.text = 0;
  for (let i = 0; i < 50; i += 1) v.composer.takeReturned(cx);
  assert.equal(count.said, 0, `reads wrote the box out ${count.said} times`);
  assert.equal(
    count.text <= 50,
    true,
    `reads asked the field for its text ${count.text} times`
  );
  await moment(cx);
  assert.equal(v.composer.text(), 'and first\ndeploy it once');
});

test('12P2: …and it is asked again when the box changed: his other words go, and the copy goes with the next frame', async t => {
  const { v, cx, calls } = await arrivedUnmarked(t);
  for (let i = 0; i < 3; i += 1) drawn(v, cx);
  // Another change that leaves it one of two lines: it stays.
  types(v, cx, 'and second\ndeploy it once');
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'and second\ndeploy it once');
  // The box is the message's words and nothing else: that is its copy.
  types(v, cx, 'deploy it once');
  drawn(v, cx);
  await moment(cx);
  assert.equal(
    v.composer.text(),
    '',
    'the copy of the message that arrived is out of the box'
  );
  v.composer.submit(cx, { person: true });
  await cx.settle();
  for (let i = 0; i < 20; i += 1) await flush();
  assert.equal(calls.length, 1, 'and Enter says nothing a second time');
});

test('12P2: …by a read of the log as by a frame', async t => {
  const { v, cx } = await arrivedUnmarked(t);
  reads(v, cx);
  types(v, cx, 'deploy it once');
  reads(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), '');
});
