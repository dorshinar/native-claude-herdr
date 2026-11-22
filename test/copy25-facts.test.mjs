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
  v.session.state.session.id = '628877ef-3165-43fc-8527-e065abfad166';
  SCRIPTED.sheet(v, 'status', cx);
  await cx.settle();
  assert.equal(v.sheet?.what, 'status');
  const copied = [];
  const click = new Proxy(cx, {
    get: (o, k) => (k === 'write_to_clipboard' ? text => copied.push(text) : o[k]),
  });
  given(v.render(cx), `${v.key}-facts-fact-0`, 'on_click')[0]({}, click);
  assert.deepEqual(copied, ['628877ef-3165-43fc-8527-e065abfad166']);
  assert.ok(texts(v.render(cx)).includes('Copied'));
  cx.elapse(1500);
  assert.equal(texts(v.render(cx)).includes('Copied'), false);
});
