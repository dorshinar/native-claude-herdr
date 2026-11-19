// tools/test.sh node test/tests8-quote.test.mjs
// mod/quote.js `say`: the line `this.wait = null` was listed as never needed (5T1: what
// is said was quoted into the box, the draft changed, and a changed draft ends the wait
// at the clock's next look). It is needed until that look: the pane's own copy key may
// still be out, and when it comes back unpressed it puts the hint up again for whatever
// is still waited for.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

holdClock();

const { keysOn } = await import('../mod/commands.js');
const { UNNAMED } = await import('../mod/quote.js');
const { chipWords, copier, drag, talked } = await import('./quote7-pane.mjs');

const NAMES = 'The key is in @~/.ssh/id_ed25519 as before.\n\nThe second one.';
const quoteKey = (v, cx) =>
  keysOn('pane', 'linux')
    .find(k => k.keystroke === 'ctrl-q')
    .run(v, cx);

test("a quote the pane says something of ends the wait for a copy at once, as any quote does: the pane's own copy key coming back unpressed brings no hint over those words", async () => {
  const t = await talked({ answer: NAMES });
  const { v, cx } = t;
  cx.clipboard = 'old';
  // The pane's key is out, and long in coming back (macOS asks the person first).
  let back = null;
  const keys = copier(t, () => new Promise(resolve => (back = resolve)));
  drag(t);
  assert.equal(keys.length, 1);
  assert.equal(v.quote.report().waiting, true);
  // His own copy and the quote key, before the pane's next look at the clipboard.
  cx.clipboard = 'key is in @~/.ssh/id_ed25519 as';
  quoteKey(v, cx);
  assert.equal(v.composer.text(), '> key is in `@~/.ssh/id_ed25519` as\n\n');
  assert.deepEqual(chipWords(t), [UNNAMED]);
  assert.equal(
    v.quote.report().waiting,
    false,
    'no copy is waited for after a quote'
  );
  // The key's script comes back: another program was in front, nothing was pressed.
  globalThis.__window = { active: false };
  try {
    back(false);
    await cx.settle();
  } finally {
    delete globalThis.__window;
  }
  assert.deepEqual(chipWords(t), [UNNAMED], 'no hint in their place');
  assert.equal(v.error, null);
});
