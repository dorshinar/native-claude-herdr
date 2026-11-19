// tools/test.sh node
// "Show later (N newer)" is the last line of the rows a pane draws when newer ones are
// left out, and "Latest" (or "New output") floats over the bottom of the same area
// whenever the view is not at the conversation's end: with the view at the bottom of the
// rows the button sat on the line, and hid its words. The line has room under it now, so
// that it ends above the button.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';

// What the frame says of where the two are, in px from the bottom edge of the area with
// the view at the bottom of the rows: the line's lower edge, the button's upper one.
function edges(d) {
  const { calls } = d.seen;
  const key = d.v.key;
  const idAt = id => calls.findIndex(([n, a]) => n === 'id' && a[0] === id);
  // The line: what it is given from its id to its click.
  const line = idAt(`${key}-later`);
  assert.ok(line >= 0, 'the line is drawn');
  const click = calls.findIndex(([n], i) => i > line && n === 'on_click');
  const own = calls.slice(line, click);
  const under = own.find(([n]) => n === 'mb')?.[1][0] ?? 0;
  // The button: how far over the bottom edge it floats (said just before its id), and
  // how high it is.
  const button = idAt(`${key}-latest`);
  assert.ok(button >= 0, 'the button is drawn');
  const floats = calls.slice(0, button).findLast(([n]) => n === 'bottom')[1][0];
  const high = d.seen.after(`${key}-latest`, 'h')[0];
  return { line: d.seen.end + under, button: floats + high };
}

test('"Show later" ends above the "Latest" button with the view at the bottom of the rows', () => {
  const d = drive(conversation(300));
  d.run(2000);
  d.scroll(100000);
  d.click('earlier');
  d.click('earlier');
  assert.equal(d.seen.later, 40, 'newer rows are left out');
  d.scroll(-100000);
  assert.equal(d.seen.latest, true, 'and the button shows');
  const at = edges(d);
  // (The line ended 20 px over the edge and the button reached 36.)
  assert.ok(
    at.line >= at.button + 4,
    `the line ends ${at.line} px over the edge, the button reaches ${at.button}`
  );
});

test('…and "Show earlier" has no such room under it', () => {
  const d = drive(conversation(300));
  d.run(2000);
  d.scroll(100000);
  d.click('earlier');
  d.click('earlier');
  const { calls } = d.seen;
  const from = calls.findIndex(
    ([n, a]) => n === 'id' && a[0] === `${d.v.key}-earlier`
  );
  const click = calls.findIndex(([n], i) => i > from && n === 'on_click');
  assert.deepEqual(
    calls.slice(from, click).find(([n]) => n === 'mb')?.[1],
    [8]
  );
});
