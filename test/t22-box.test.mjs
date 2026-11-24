// 22H2, 22H3, 22H4: what he does between a paste's key (⌘V over a selection) and its
// landing, where the two texts or the mark's span said something else than he did.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { onMac as paneOnMac } from './stubs/mac.mjs';
import { holdClock } from './stubs/pane.mjs';

await import('../mod/main.js');
holdClock();

const turns = async () => {
  for (let i = 0; i < 30; i += 1) await new Promise(r => setImmediate(r));
};

async function onMac(t) {
  const mac = await paneOnMac(t, {
    far: { ops: { respond: { ok: true }, user: { ok: true }, bash: { ok: true } } },
  });
  const { c, cx } = mac;
  cx.elapse(3000);
  const keys = text => {
    c.input.replace(text);
    c.input.say('change', {});
  };
  return Object.assign(mac, {
    keys,
    del: () => keys(''),
    sel: (start, end = start) => c.setRange({ start, end }),
    // The field's undo: the text as it was, said as a change.
    undoTo(text, at) {
      c.input.set_value(c.bang ? text.slice(1) : text);
      c.setRange({ start: at, end: at });
      c.input.say('change', {});
    },
  });
}

// The box after: the text, `sel` selected, ⌘V of `clip`, `act` before the read answers.
async function raced(t, { text, sel, clip, act }) {
  const mac = await onMac(t);
  const { c, cx } = mac;
  mac.put(text);
  mac.sel(sel[0], sel[1]);
  await mac.paste(clip);
  await act(mac);
  await turns();
  while (c.pasting && mac.runs.length) await mac.lands('');
  await turns();
  await cx.settle();
  return c.text();
}

const CASES = [
  // B7: a key that wrote what stood there, somewhere else than the paste's place.
  ['22T: the same letter typed over a letter elsewhere: the paste still takes the selected word', 'fix foo and bar', [4, 7], 'P', m => (m.sel(12, 13), m.keys('b')), 'fix P and bar'],
  // B3, B4: an undo that leaves the cursor somewhere else than behind what it put back.
  ['22T: deleted the selection, undo, the cursor left at the text\'s end', 'fix foo and bar', [4, 7], 'P', m => (m.del(), m.undoTo('fix foo and bar', 15)), 'fix P and bar'],
  ['22T: deleted the selection, undo, the cursor left at the text\'s start', 'fix foo and bar', [4, 7], 'P', m => (m.del(), m.undoTo('fix foo and bar', 0)), 'fix P and bar'],
  ['22T: a word typed at the end, then undone with the cursor left at the start', 'fix foo and bar', [4, 7], 'P', m => (m.sel(15), m.type('!'), m.undoTo('fix foo and bar', 0)), 'fix P and bar'],
  ['22T: the first of two "foo " deleted, undo with what came back selected', 'a foo foo b', [2, 6], 'BAR', m => (m.del(), m.undoTo('a foo foo b', 2)), 'a BARfoo b'],
  ['22T: three "foo ", the third deleted with a bare cursor, undo leaves the cursor at its start', 'a foo foo foo b', [2, 6], 'BAR', m => (m.sel(10, 14), m.del(), m.undoTo('a foo foo foo b', 10)), 'a BARfoo foo b'],
];

for (const [name, text, sel, clip, act, want] of CASES)
  test(name, async t => {
    assert.equal(await raced(t, { text, sel, clip, act }), want);
  });
