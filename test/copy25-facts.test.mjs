// tools/test.sh node test/copy25-facts.test.mjs
// A fact of a sheet (the conversation's id, a folder) is copied by a click on its row:
// what the pane draws itself takes no selection.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { given, texts } from './stubs/tree.mjs';

await import('../mod/main.js');
const { SCRIPTED } = await import('../mod/commands.js');

holdClock();

test("a click on a row of the session's facts copies its value, and the row says so for a moment", async t => {
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  v.session.state.session.id = 'f1c7f1c7-f1c7-4f1c-8f1c-f1c7f1c7f1c7';
  SCRIPTED.sheet(v, 'status', cx);
  await cx.settle();
  assert.equal(v.sheet?.what, 'status');
  const copied = [];
  const click = new Proxy(cx, {
    get: (o, k) => (k === 'write_to_clipboard' ? text => copied.push(text) : o[k]),
  });
  given(v.render(cx), `${v.key}-facts-fact-0`, 'on_click')[0]({}, click);
  assert.deepEqual(copied, ['f1c7f1c7-f1c7-4f1c-8f1c-f1c7f1c7f1c7']);
  assert.ok(texts(v.render(cx)).includes('Copied'));
  // (15T9, e39: the row that was clicked says so, and no other of the sheet's rows.)
  assert.ok(given(v.render(cx), `${v.key}-facts-fact-1`, 'on_click').length > 0, 'a second row');
  assert.equal(texts(v.render(cx)).filter(text => text === 'Copied').length, 1);
  cx.elapse(1500);
  assert.equal(texts(v.render(cx)).includes('Copied'), false);
});
