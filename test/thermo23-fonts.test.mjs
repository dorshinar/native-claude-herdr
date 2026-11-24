// tools/test.sh node test/thermo23-fonts.test.mjs
// 23C7: the font of Claude's prose is chosen from the fonts the app lists, and the
// answer is kept (a frame asks, and the list is long). An answer made of no list (the
// app could not say, or listed none yet) was kept as well: prose stayed in the
// interface font, bold and italic looking like plain text, until the app started
// again. Such an answer is asked again now, a minute later at the soonest.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

let now = 1_700_000_000_000;
Date.now = () => now;
const { proseFont } = await import('../mod/ui.js');

const reads = () => globalThis.__fontsRead ?? 0;
const MINUTE = 60_000;

test('23C7: no list of fonts is no answer to keep: asked again after a minute, not at every frame', () => {
  globalThis.__fonts = [];
  assert.equal(proseFont('Inter'), null);
  assert.equal(reads(), 1);
  // The frames of that minute, and a pane that wants another font: nothing is asked.
  for (let i = 0; i < 500; i += 1) {
    now += 16;
    assert.equal(proseFont('Inter'), null);
    assert.equal(proseFont('Arial'), null);
    assert.equal(proseFont(''), null);
  }
  assert.equal(reads(), 1);
  // The app lists its fonts now: the answer is the old one until the minute is over…
  globalThis.__fonts = ['Arial', 'Inter', 'Comic Neue'];
  now = 1_700_000_000_000 + MINUTE - 1;
  assert.equal(proseFont('Inter'), null);
  assert.equal(reads(), 1);
  // …and then it is asked once, and kept.
  now += 1;
  assert.equal(proseFont('Inter'), 'Inter');
  assert.equal(reads(), 2);
  now += 60 * MINUTE;
  for (let i = 0; i < 500; i += 1) assert.equal(proseFont('Inter'), 'Inter');
  assert.equal(reads(), 2);
  // Each other font wanted is asked for once: the one wanted where it is installed,
  // else the first of the pane's own that is.
  assert.equal(proseFont('Comic Neue'), 'Comic Neue');
  assert.equal(proseFont(''), 'Inter');
  assert.equal(proseFont('Papyrus'), 'Inter');
  assert.equal(reads(), 5);
  for (let i = 0; i < 500; i += 1) proseFont('Papyrus');
  assert.equal(reads(), 5);
});

test('23C7: an app that fails to list its fonts is asked again a minute later too, and while it fails once a minute', () => {
  const before = reads();
  delete globalThis.__fonts;
  Object.defineProperty(globalThis, '__fonts', {
    configurable: true,
    get() {
      throw new Error('the app cannot say');
    },
  });
  // (What was answered from a list stays answered.)
  assert.equal(proseFont('Inter'), 'Inter');
  for (let minute = 0; minute < 10; minute += 1) {
    for (let i = 0; i < 100; i += 1) {
      assert.equal(proseFont('Arial'), null);
      now += MINUTE / 100;
    }
  }
  assert.equal(reads() - before, 10);
  Object.defineProperty(globalThis, '__fonts', {
    configurable: true,
    writable: true,
    value: ['Arial'],
  });
  now += MINUTE;
  assert.equal(proseFont('Arial'), 'Arial');
  assert.equal(reads() - before, 11);
});
