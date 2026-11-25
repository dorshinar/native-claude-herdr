// tools/test.sh node test/scroll26b-mem.test.mjs
// 26T9: the window's walk run long (`node test/stubs/scroll26-walk.mjs from=81
// seeds=480`) ended at 768 MB after seven minutes, 4 of 4. What held it was the walk's
// world, not the pane: a closed pane is let go by the mod (nothing of it is in the heap
// after a collection). Two things of the tests' own kept every pane of every walk:
//   - the walks awaited only what was answered already, so a run of them was ONE job of
//     the engine, and what a WeakRef is made of or asked for in a job is held until that
//     job ends (stubs/ends.mjs notes every session by a WeakRef);
//   - stubs/ends.mjs noted a closed session for good and asked every WeakRef it had at
//     every pane made: a closed pane was asked for at the start of each walk after it,
//     and so held through that walk too.
// Measured by hand, `from=81 seeds=480 firsts=0` under /usr/bin/time: before, the heap
// reached 768 MB at about seed 460 and the process ended; after: see "Left by scroll26b"
// in tools/reviews/findings.md.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import * as ends from './stubs/ends.mjs';
import { walks } from './stubs/scroll26-walk.mjs';

test('26T9: twelve walks more keep no heap: what is in use after a collection is what it was after the first three', () => {
  const out = spawnSync(
    process.execPath,
    [
      '--expose-gc',
      '--max-old-space-size=512',
      fileURLToPath(new URL('./stubs/scroll26b-heap.mjs', import.meta.url)),
    ],
    { encoding: 'utf8', timeout: 60_000 }
  );
  assert.equal(out.status, 0, out.stderr);
  const { before, after, flagged } = JSON.parse(out.stdout);
  assert.equal(flagged, 0);
  // (Every pane kept: about 2 MB a walk, 24 MB and more here.)
  assert.ok(
    after - before < 10,
    `the heap in use went from ${before} MB to ${after} MB over twelve walks`
  );
});

test('26T9: a walk’s closed panes are noted no longer when the next pane is made', async () => {
  const result = await walks(1, 6);
  assert.equal(result.failures.length, 0);
  // (Six walks and the panes they loaded anew: every one of them was still noted.)
  assert.equal(typeof ends.noted, 'function', 'stubs/ends.mjs says how many');
  assert.ok(
    ends.noted() <= 2,
    `${ends.noted()} sessions are still noted after six walks`
  );
});
