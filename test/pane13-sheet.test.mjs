// tools/test.sh node test/pane13-sheet.test.mjs
// 8C4: no key picks anything in a sheet's first moment: the Enter on its way was meant
// for what was there before (sheet.js `freshSheet`). The moment was counted from the
// sheet's opening. A sheet that reads its rows first shows its waiting words meanwhile,
// and the rows a while later, over a slow link seconds later: an Enter that landed as
// they appeared picked the first of them, which nobody had seen. The moment begins
// again when the rows are shown. A sheet that shows its choices from the start (the
// rewind of one message, while its files are looked at) is as it was.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, letGo, logged, realPane, settled } from './stubs/pane.mjs';
import { OPS } from './stubs/sheet-data.mjs';
import { given, texts } from './stubs/tree.mjs';

await import('../mod/main.js');
const { FRESH_MS } = await import('../mod/asks.js');
const { askSheet, openSheet } = await import('../mod/sheet.js');

holdClock();

// A key on the open sheet, as the kit hands it over. (Turns of the event loop, not the
// pane's own `settle`: that one waits for the read that is still out.)
const key = async (v, cx, name) => {
  given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0]({ key: name, modifiers: {} }, cx);
  await settled();
  letGo(v, cx, name);
};
const SESSIONS = [
  { id: 'aaaa1111-0000-4000-8000-000000000001', title: 'The newest one', modified: 1700000000 },
  { id: 'aaaa1111-0000-4000-8000-000000000002', title: 'An older one', modified: 1690000000 },
];
// A pane whose list of conversations is read for as long as the test says.
async function reading(t) {
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const resumed = [];
  v.resumeSession = async id => void resumed.push(id);
  let arrive = null;
  const far = v.session.far.bind(v.session);
  v.session.far = (cmd, ...rest) =>
    cmd[0] === 'sessions'
      ? new Promise(resolve => (arrive = () => resolve({ data: { sessions: SESSIONS } })))
      : far(cmd, ...rest);
  openSheet(v, 'resume', {}, cx);
  await settled();
  return { v, cx, resumed, arrive: () => arrive() };
}

test('/resume over a slow link: an Enter that lands as the rows appear resumes nothing', async t => {
  const { v, cx, resumed, arrive } = await reading(t);
  assert.ok(texts(v.render(cx)).includes('Reading the conversations…'));
  // Three seconds of waiting, and an Enter of impatience: nothing to pick yet.
  cx.elapse(3000);
  await key(v, cx, 'enter');
  assert.deepEqual(resumed, []);
  assert.equal(v.sheet?.what, 'resume');
  arrive();
  await settled();
  assert.ok(texts(v.render(cx)).some(text => text.includes('The newest one')), 'the rows are shown');
  cx.elapse(60);
  await key(v, cx, 'enter');
  assert.deepEqual(resumed, [], 'the first row, which nobody had seen yet, is not picked');
  assert.equal(v.sheet?.what, 'resume');
  // Past the rows' first moment Enter picks as ever.
  cx.elapse(FRESH_MS);
  await key(v, cx, 'down');
  await key(v, cx, 'enter');
  assert.deepEqual(resumed, [SESSIONS[1].id]);
});

test('…the arrows walk the rows at once: only a pick waits', async t => {
  const { v, cx, arrive } = await reading(t);
  cx.elapse(3000);
  arrive();
  await settled();
  await key(v, cx, 'down');
  assert.equal(v.sheet.pick, 1);
});

test('a sheet that asks Claude Code again (woken) begins its first moment when the answer is shown', async t => {
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  let answer = null;
  v.session.ask = () => new Promise(resolve => (answer = resolve));
  const sheet = openSheet(v, 'usage', {}, cx);
  await settled();
  cx.elapse(5000);
  answer({ ok: true, data: {} });
  await settled();
  assert.equal(sheet.loading, false);
  assert.equal(sheet.shownAt, Date.now());
  cx.elapse(5000);
  const again = askSheet(v, cx, sheet, true);
  cx.elapse(4000);
  answer({ ok: true, data: {} });
  await again;
  assert.equal(sheet.shownAt, Date.now());
});

test('the rewind of one message shows its choices from the start: a digit picks while its files are still looked at, and right after', async t => {
  let files = null;
  farSide({
    ops: {
      rewind: cmd => (cmd.dry ? new Promise(resolve => (files = () => resolve(OPS.rewind))) : { ok: true }),
    },
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  logged(v, cx, 'u', { type: 'user', uuid: 'u1', text: 'first', images: [], files: [] });
  const went = [];
  v.doRewind = async what => void went.push(what);
  const sheet = openSheet(v, 'rewind', { uuid: 'u1', text: 'first' }, cx);
  await settled();
  assert.equal(sheet.loading, false, 'no waiting words: the choices are drawn');
  const opened = sheet.shownAt;
  cx.elapse(2000);
  files();
  await settled();
  assert.equal(sheet.shownAt, opened, 'its first moment is the one of its opening');
  cx.elapse(60);
  await key(v, cx, '2');
  assert.deepEqual(went, ['conversation']);
});
