// tools/test.sh node test/daemon13-resume.test.mjs
// 8D1: the conversation the pane has open is in the /resume list too, marked "open
// here", and it could be picked (and `/resume <its id>` typed): the pane asked the daemon
// for it as for any other conversation, and the daemon ended the turn under way, dropped
// the cut "Go back" had made and left a copy that had not begun for its original. To
// resume what is open here is to do nothing: the list closes and nothing is sent.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

const { sheetKey } = await import('../mod/sheet.js');

holdClock();

const OWN = 'sess-own';
const LIST = {
  sessions: [
    { id: 'sess-other', title: 'another', mtime: 1760000000, lines: 12 },
    { id: OWN, title: 'this one', mtime: 1760000100, lines: 30 },
  ],
};

async function pane() {
  const far = farSide({ bridge: { sessions: LIST } });
  const { v, cx } = await realPane({ fixture: 'tools.jsonl' });
  v.session.state.session.id = OWN;
  return { far, v, cx };
}
// What of the conversation is drawn: forgotten when another one is resumed.
const drawn = v => [v.open.size, v.cache.size];

test('the row marked "open here", picked by Enter: the list closes and the daemon is asked nothing', async () => {
  const { far, v, cx } = await pane();
  v.open.set('a-row', true);
  v.cache.set('a-row', {});
  await v.runLocal('resume', '', cx);
  await cx.settle();
  assert.equal(v.sheet?.what, 'resume');
  cx.elapse(700);
  v.sheet.pick = LIST.sessions.findIndex(item => item.id === OWN);
  sheetKey(v, { key: 'enter', modifiers: {} }, cx);
  await cx.settle();
  assert.equal(v.sheet, null);
  assert.deepEqual(far.sent(), []);
  assert.equal(far.started(), false);
  assert.equal(v.error, null);
  // Nothing of how the conversation is drawn was forgotten: it is the same one.
  assert.deepEqual(drawn(v), [1, 1]);
  assert.equal(v.keyboard.where(), 'box');
});

test('/resume with the id of the conversation that is open here sends nothing; with another id it does', async () => {
  const { far, v, cx } = await pane();
  v.open.set('a-row', true);
  v.cache.set('a-row', {});
  await v.runLocal('resume', OWN, cx);
  await cx.settle();
  assert.deepEqual(far.sent(), []);
  assert.deepEqual([v.error, ...drawn(v)], [null, 1, 1]);
  await v.runLocal('resume', 'sess-other', cx);
  await cx.settle();
  assert.deepEqual(far.sent(), ['restart {"resume":"sess-other","reason":"resume"}']);
  assert.deepEqual(drawn(v), [0, 0]);
});
