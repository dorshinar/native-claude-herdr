// tools/test.sh node test/sheet7-open.test.mjs
// "Background work": which entry is open is worked out from the list and what the sheet
// keeps (`openEntry`), by the sheet's body and by its head alike. The body used to tell
// the head through fields it set while it was drawn (`kept.shows`, `kept.going`): a head
// drawn without the body before it had nothing to offer.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { elements, texts, theme } from './stubs/tree.mjs';

holdClock();

await import('../mod/main.js');
const { SHEETS, sheetView } = await import('../mod/sheet.js');

// The recorded background agent (background.jsonl): running at line 1139.
const AGENT = 'ab724c41ed5f5ebbb';
async function watching(until = 1139) {
  farSide();
  const { v, cx } = await realPane({ fixture: 'background.jsonl', until });
  v.openTasks(cx, AGENT);
  await cx.settle();
  return { v, cx };
}
// What the sheet's head offers, asked alone: no body is drawn for it.
const head = v => texts(SHEETS.tasks.actions(v, theme));

test("the sheet's head knows the open agent without the body being drawn first", async () => {
  const { v } = await watching();
  // (Nothing was drawn yet: the sheet opened, and its reading is over.)
  const words = head(v);
  assert.ok(words.includes('Show in conversation'), words.join(' | '));
  assert.ok(
    words.includes('Stop'),
    'it runs in the background: its Stop is there'
  );
  assert.ok(
    words.some(word => /^running /.test(word)),
    'and for how long'
  );
  v.session.close();
  // An agent Claude waits for runs too, with nothing to stop by itself.
  farSide();
  const waited = await realPane({ fixture: 'subagent.jsonl', until: 276 });
  waited.v.openTasks(waited.cx, 'aa18e0c7afa892c05');
  await waited.cx.settle();
  const said = head(waited.v);
  assert.ok(
    said.some(word => /^running /.test(word)),
    said.join(' | ')
  );
  assert.ok(!said.includes('Stop'));
  assert.ok(said.includes('Show in conversation'));
  waited.v.session.close();
});

test('the head follows what is open now, not what a drawing left behind', async () => {
  const { v } = await watching();
  sheetView(v, theme);
  assert.ok(head(v).includes('Show in conversation'));
  // A sheet that says why it could not be read shows no entry: nothing is offered of one.
  v.sheet.error = 'it broke';
  assert.deepEqual(head(v), []);
  v.sheet.error = null;
  // The entry is folded (its own button does that): the head offers nothing at once,
  // before any frame.
  v.kept.tasks.open = null;
  assert.deepEqual(head(v), []);
  // Open again on the agent after it ended: no clock, no Stop, still the way to its row.
  const ended = await watching(Infinity);
  const words = head(ended.v);
  assert.ok(words.includes('Show in conversation'));
  assert.ok(!words.includes('Stop'));
  assert.ok(!words.some(word => /^running /.test(word)));
  v.session.close();
  ended.v.session.close();
});

test('a drawing and a turn of the wheel leave no word for another part of the sheet behind', async () => {
  const { v, cx } = await watching();
  sheetView(v, theme);
  // The wheel is turned up over the list, with nothing said of where the list stands.
  elements(sheetView(v, theme))
    .find(el =>
      el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-tasks`)
    )
    .calls.filter(([n]) => n === 'on_scroll_wheel')
    .pop()[1][0]({ delta: { y: 30 } }, cx);
  assert.equal(v.kept.tasks.follow, false, "the view is the person's");
  sheetView(v, theme);
  const kept = Object.keys(v.kept.tasks);
  for (const field of ['shows', 'going', 'wheeled'])
    assert.ok(!kept.includes(field), `kept.${field} is set`);
  // A turn down that says nothing of the place leaves the view as it is.
  elements(sheetView(v, theme))
    .find(el =>
      el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-tasks`)
    )
    .calls.filter(([n]) => n === 'on_scroll_wheel')
    .pop()[1][0]({ delta: { y: -30 } }, cx);
  assert.equal(v.kept.tasks.follow, false);
  v.session.close();
});
