// tools/test.sh node test/a26-moved.test.mjs
// What a fresh walk of pass 26 found at its end (the new life table's seed 28400383,
// shrunk to old acts alone: newTab, split, wait, close, swap, wait, swap; on main at
// 13be713 too): the mod moves its stand-in's block to the tab's other end (a write
// of the layout), and before the app has read that write he trades the pane with the
// block (pane.swap toward the tab's edge). The app's list then has the order it had
// before the move: nothing "moved" for the copy (agent.js `astray` goes by the
// list's order), and the pane sat in the block's place with no room for good. Now
// the order is looked into once more, two seconds after a move (`settle`).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { once } from './stubs/a24-walk.mjs';

test('26A6: the walk that found it (seven acts): a pane traded with its stand-in’s block in the second after the mod moved that block gets its room back', async () => {
  const fails = await once(
    [
      ['newTab', 0],
      ['split', 1823969640],
      ['wait', 485802161],
      ['close', 45500301],
      ['swap', 633539815],
      ['wait', 1517928855],
      ['swap', 1389596463],
    ],
    { drop: true, lag: null }
  );
  assert.deepEqual(fails, []);
});
